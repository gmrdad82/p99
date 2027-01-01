import QtQuick
import QtQuick.Effects
import P99

Item {
    id: strip
    property var ids: []
    property int at: 0
    property real pos: 0
    property var shapes: ({})
    readonly property int tall: Theme.phone ? 46 : 72
    readonly property int fine: Math.ceil(tall * Screen.devicePixelRatio)
    readonly property int gap: 6
    readonly property int corner: Theme.phone ? Theme.radiusMark : Theme.radiusSmall
    readonly property int most: ids.length - 1
    readonly property var row: laid(ids, shapes, tall)
    readonly property bool slides: row.wide > width - 24
    readonly property real offset: slides ? width / 2 - middle(pos) : (width - row.wide) / 2
    readonly property bool held: hand.scrubs || settle.running
    signal skimmed(real p)
    signal landed(int i)
    signal picked(int i)
    signal turned(int d)

    objectName: "viewer-strip"
    height: tall
    Accessible.role: Accessible.List
    Accessible.name: "All files, " + (at + 1) + " of " + ids.length

    function laid(list, known, h) {
        const seats = []
        let x = 0
        for (const id of list) {
            const w = Math.round(h * Math.max(0.45, Math.min(2.1, known[id] || 0.8)))
            seats.push({ x: x, w: w })
            x += w + gap
        }
        return { seats: seats, wide: Math.max(0, x - gap) }
    }

    function shaped(id, ratio) {
        if (ratio > 0 && Math.abs((shapes[id] || 0) - ratio) > 0.001)
            shapes = Object.assign({}, shapes, { [id]: ratio })
    }

    function centre(i) {
        const s = row.seats[i]
        return s ? s.x + s.w / 2 : 0
    }

    function middle(p) {
        if (most < 1)
            return centre(0)
        const i = Math.max(0, Math.min(most - 1, Math.floor(p)))
        return centre(i) + (centre(i + 1) - centre(i)) * (p - i)
    }

    function breadth(p) {
        const q = Math.max(0, Math.min(most, p))
        const i = Math.floor(q)
        const a = row.seats[i]
        const b = row.seats[Math.min(most, i + 1)]
        return a ? a.w + (b.w - a.w) * (q - i) : 0
    }

    function under(x) {
        if (most < 1 || x <= centre(0))
            return 0
        for (let i = 0; i < most; ++i)
            if (x < centre(i + 1))
                return i + (x - centre(i)) / (centre(i + 1) - centre(i))
        return most
    }

    function seatAt(x) {
        for (let i = 0; i <= most; ++i)
            if (x < row.seats[i].x + row.seats[i].w + gap / 2)
                return i
        return most
    }

    Item {
        id: film
        objectName: "viewer-film"
        x: strip.offset
        width: strip.row.wide
        height: strip.tall

        Repeater {
            model: strip.ids.length
            Item {
                id: tile
                required property int index
                readonly property int file: strip.ids[index] || 0
                readonly property var about: Backend.fileOf(file)
                readonly property var seat: strip.row.seats[index] || ({ x: 0, w: 0 })
                readonly property int shot: !about ? 0 : about.image ? file : about.video && about.frame ? -file : 0
                readonly property bool seen: strip.visible && x + width + strip.offset > -strip.width / 3 && x + strip.offset < strip.width * 4 / 3
                readonly property bool pictured: face.status === Image.Ready
                property bool near: false
                objectName: "viewer-tile"
                x: seat.x
                width: seat.w
                height: strip.tall
                visible: strip.visible && x + width + strip.offset > 0 && x + strip.offset < strip.width
                opacity: 0.55 + 0.45 * Math.max(0, 1 - Math.abs(index - strip.pos))
                Accessible.role: Accessible.Button
                Accessible.name: (about ? about.name : "File") + ", " + (index + 1) + " of " + strip.ids.length
                Accessible.onPressAction: strip.picked(index)

                function ask() {
                    if (seen)
                        near = true
                    if (near && shot !== 0 && !Backend.fileShown[shot])
                        Backend.wantFile(shot)
                }
                onSeenChanged: ask()
                onShotChanged: ask()
                Component.onCompleted: ask()

                Rectangle {
                    anchors.fill: parent
                    visible: !tile.pictured
                    radius: strip.corner
                    color: "#262c38"
                    border.width: 1
                    border.color: "#40ffffff"
                    Icon { anchors.centerIn: parent; name: tile.about && tile.about.video ? "play" : tile.about && tile.about.image ? "image" : "clip"; size: Math.round(strip.tall * 0.42); bg: "#262c38"; colour: "#c8cbd2" }
                }
                Image {
                    id: face
                    objectName: "viewer-thumb"
                    readonly property bool rounded: GraphicsInfo.api !== GraphicsInfo.Software
                    anchors.fill: parent
                    visible: tile.pictured && !rounded
                    source: tile.near && tile.shot !== 0 ? Backend.fileShown[tile.shot] || "" : ""
                    sourceSize.height: strip.fine
                    fillMode: Image.PreserveAspectCrop
                    asynchronous: true
                    smooth: true
                    onStatusChanged: if (status === Image.Ready && implicitHeight > 0) strip.shaped(tile.file, implicitWidth / implicitHeight)
                }
                Loader {
                    anchors.fill: parent
                    active: face.rounded && tile.pictured
                    sourceComponent: Item {
                        MultiEffect {
                            anchors.fill: parent
                            source: face
                            maskEnabled: true
                            maskSource: mask
                            maskThresholdMin: 0.5
                            maskSpreadAtMin: 1.0
                        }
                        Item {
                            id: mask
                            anchors.fill: parent
                            visible: false
                            layer.enabled: true
                            layer.smooth: true
                            Rectangle { anchors.fill: parent; radius: strip.corner; color: "black" }
                        }
                    }
                }
                Rectangle {
                    visible: tile.shot < 0 && tile.pictured
                    anchors.centerIn: parent
                    width: Math.round(strip.tall * 0.42)
                    height: width
                    radius: Theme.pill(width)
                    color: "#8c000000"
                    Icon { anchors.centerIn: parent; name: "play"; size: Math.round(parent.width * 0.6); bg: "#000000"; colour: "#ffffff" }
                }
            }
        }

        Rectangle {
            objectName: "viewer-frame"
            readonly property real around: 4.5
            x: strip.middle(strip.pos) - width / 2
            y: -around
            width: strip.breadth(strip.pos) + around * 2
            height: strip.tall + around * 2
            radius: strip.corner + around
            color: "transparent"
            border.width: 2.5
            border.color: "#7db0ff"
        }
    }

    NumberAnimation { id: settle; target: hand; property: "lag"; to: 0; duration: Theme.fast; easing.type: Theme.easing }

    MouseArea {
        id: hand
        objectName: "viewer-hand"
        property bool scrubs: false
        property real from: 0
        property real start: 0
        property real lag: 0
        property var track: []
        property real turns: 0
        anchors.fill: parent
        anchors.topMargin: -10
        anchors.bottomMargin: -12
        preventStealing: true
        hoverEnabled: false

        function place(x) {
            if (strip.slides)
                return strip.under(from - (x - start))
            return strip.under(x - strip.offset)
        }
        function put() {
            strip.skimmed(place(mouseX) + lag)
        }

        onLagChanged: if (scrubs) put()
        onPressed: e => {
            scrubs = false
            start = e.x
            track = [{ at: Date.now(), x: e.x }]
        }
        onPositionChanged: e => {
            const now = Date.now()
            track = track.filter(t => now - t.at < 90).concat([{ at: now, x: e.x }])
            if (!scrubs) {
                if (Math.abs(e.x - start) < 6)
                    return
                from = strip.middle(strip.pos)
                start = e.x
                settle.stop()
                lag = strip.pos - place(e.x)
                scrubs = true
                if (Theme.still)
                    lag = 0
                else
                    settle.start()
            }
            put()
        }
        onReleased: e => {
            if (!scrubs)
                return strip.picked(strip.seatAt(e.x - strip.offset))
            const now = Date.now()
            const late = track.filter(t => now - t.at < 90)
            const span = late.length > 1 ? late[late.length - 1].at - late[0].at : 0
            const speed = strip.slides && span > 0 ? (late[late.length - 1].x - late[0].x) / Math.max(8, span) : 0
            scrubs = false
            settle.stop()
            strip.landed(Math.round(Math.abs(speed) > 0.35 ? strip.under(from - (e.x - start) - speed * 160) : place(e.x)))
        }
        onCanceled: {
            if (!scrubs)
                return
            scrubs = false
            settle.stop()
            strip.landed(strip.at)
        }
        onWheel: e => {
            turns += Math.abs(e.angleDelta.x) > Math.abs(e.angleDelta.y) ? e.angleDelta.x : e.angleDelta.y
            const steps = Math.trunc(turns / 120)
            turns -= steps * 120
            if (steps !== 0)
                strip.turned(steps > 0 ? -1 : 1)
        }
    }
}
