import QtQuick
import QtQuick.Controls.Basic
import P99

Rectangle {
    id: viewer
    property int current: 0
    property var ids: []
    property bool zoomed: false
    property real pos: 0
    property bool cut: false
    property bool skims: false
    property int near: 0
    property bool open: false
    readonly property int at: ids.indexOf(current)
    readonly property bool many: ids.length > 1 && at >= 0
    readonly property var file: current > 0 ? Backend.fileOf(current) : null
    readonly property string name: file ? file.name : ""
    readonly property bool lost: file !== null && !!Backend.fileFailed[current]
    readonly property bool pictured: file !== null && file.image && !lost
    readonly property real view: cut ? at : pos
    readonly property int gutter: 18
    readonly property real stride: Math.max(1, width + gutter)
    readonly property int headroom: Nav.safeTop + Theme.fit(56)
    readonly property int footroom: Nav.safeBottom + 16 + (many ? strip.height + 14 : 0)
    readonly property bool moving: swipe.active || pad.active || glide.running || strip.held
    readonly property color ground: "#0b0c0e"
    property var player: typeof p99Video !== "undefined" ? p99Video : null
    objectName: "viewer"
    visible: opacity > 0
    opacity: open ? 1 : 0
    color: Theme.dark ? "#fa0b0c0e" : "#fa101114"
    Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }

    function show(id, beside) {
        glide.stop()
        zoomed = false
        cut = false
        skims = false
        ids = beside
        current = id
        near = at
        pos = at
        open = true
        fetch()
        forceActiveFocus()
    }

    function close() {
        glide.stop()
        open = false
        focus = false
    }

    function flip(tapped) {
        if (!pictured)
            return
        const seat = seats.itemAt(at)
        if (seat && seat.item)
            seat.item.aim(tapped)
        zoomed = !zoomed
    }

    onVisibleChanged: if (!visible) {
        current = 0
        ids = []
        zoomed = false
    }

    function fetch() {
        if (!open)
            return
        Backend.wantFirst([0, 1, -1, 2, -2].map(d => ids[near + d]).filter(id => {
            const f = id ? Backend.fileOf(id) : null
            return f && f.image
        }))
    }

    function slide(to, ms) {
        glide.stop()
        glide.to = to
        glide.duration = Theme.still ? 0 : ms
        glide.start()
    }

    function pick(i) {
        if (i === at || !many)
            return
        zoomed = false
        current = ids[i]
        if (!later.running)
            later.start()
    }

    function step(d) {
        if (!many)
            return
        const to = at + d
        if (to < 0 || to >= ids.length)
            return jump((to + ids.length) % ids.length)
        skims = false
        cut = false
        pick(to)
        slide(to, 260)
    }

    function jump(i) {
        if (!many || i < 0 || i >= ids.length)
            return
        if (Math.abs(i - at) === 1 && !cut)
            return step(i - at)
        skims = false
        cut = true
        pick(i)
        slide(i, 260)
    }

    function skim(p) {
        glide.stop()
        cut = true
        skims = true
        pos = Math.max(0, Math.min(ids.length - 1, p))
    }

    function rest(i) {
        slide(i, 220)
    }

    function held(p) {
        const last = ids.length - 1
        const over = p < 0 ? p : p > last ? p - last : 0
        const give = over === 0 ? 0 : 0.28 * (1 - 1 / (Math.abs(over) * 1.6 + 1)) * (over < 0 ? -1 : 1)
        return over === 0 ? p : (over < 0 ? 0 : last) + give
    }

    function follow(p) {
        pos = held(Math.max(at - 1, Math.min(at + 1, p)))
    }

    function letGo(speed) {
        const gone = pos - at
        const flick = Math.abs(speed) > 0.35 && speed * gone > 0
        const to = Math.abs(gone) > 1 / 3 && (speed * gone >= 0 || Math.abs(speed) < 0.35) || flick ? at + (gone < 0 ? -1 : 1) : at
        const end = Math.max(0, Math.min(ids.length - 1, to))
        const left = Math.abs(end - pos) * stride
        pick(end)
        slide(end, Math.max(140, Math.min(300, flick ? 3 * left / Math.abs(speed) : 300)))
    }

    onPosChanged: if (skims) pick(Math.max(0, Math.min(ids.length - 1, Math.round(pos))))

    Keys.onSpacePressed: flip()
    Keys.onLeftPressed: step(-1)
    Keys.onRightPressed: step(1)
    Keys.onPressed: e => {
        if (e.key === Qt.Key_Z)
            flip()
        else if (e.key === Qt.Key_Home)
            jump(0)
        else if (e.key === Qt.Key_End)
            jump(ids.length - 1)
        else
            return
        e.accepted = true
    }

    NumberAnimation {
        id: glide
        target: viewer
        property: "pos"
        easing.type: Theme.easing
        onFinished: {
            viewer.skims = false
            viewer.cut = false
        }
    }

    Timer {
        id: later
        interval: 90
        onTriggered: {
            if (viewer.at < 0)
                return
            viewer.near = viewer.at
            viewer.fetch()
        }
    }

    Connections {
        target: Backend
        function onAttachmentReady(id, url, contentType, name) {
            if (contentType.indexOf("image/") === 0) {
                if (viewer.open && viewer.ids.indexOf(id) >= 0)
                    return
                viewer.show(id, Backend.filesBeside.indexOf(id) >= 0 ? Backend.filesBeside : [id])
            } else if (viewer.player && contentType.indexOf("video/") === 0) {
                viewer.player.play(url, contentType)
            } else if (!Nav.touring) {
                Qt.openUrlExternally(url)
            }
        }
    }

    Connections {
        target: typeof p99Video !== "undefined" ? p99Video : null
        function onRefused(file) { Qt.openUrlExternally(file) }
    }

    TapHandler {
        onTapped: point => {
            const y = point.position.y
            if (!viewer.pictured || y < viewer.headroom || y > viewer.height - viewer.footroom)
                viewer.close()
        }
    }

    Item {
        id: pages
        objectName: "viewer-pages"
        anchors.fill: parent

        DragHandler {
            id: swipe
            target: null
            enabled: viewer.many && !viewer.zoomed
            yAxis.enabled: false
            property real from: 0
            property real start: 0
            property var track: []
            onActiveTranslationChanged: {
                if (!active)
                    return
                const x = activeTranslation.x
                const now = Date.now()
                track = track.filter(t => now - t.at < 90).concat([{ at: now, x: x }])
                viewer.follow(from - (x - start) / viewer.stride)
            }
            onActiveChanged: {
                if (active) {
                    glide.stop()
                    viewer.skims = false
                    viewer.cut = false
                    from = viewer.pos
                    start = activeTranslation.x
                    track = [{ at: Date.now(), x: start }]
                    return
                }
                const now = Date.now()
                const late = track.filter(t => now - t.at < 90)
                const span = late.length > 1 ? late[late.length - 1].at - late[0].at : 0
                viewer.letGo(span > 0 ? (late[0].x - late[late.length - 1].x) / Math.max(8, span) : 0)
            }
        }

        WheelHandler {
            id: pad
            target: null
            enabled: viewer.many && !viewer.zoomed
            orientation: Qt.Horizontal
            acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
            property bool follows: false
            property bool spent: false
            property real turned: 0
            property real speed: 0
            property double last: 0
            onWheel: e => {
                if (e.pixelDelta.x === 0) {
                    turned += e.angleDelta.x
                    if (Math.abs(turned) >= 120) {
                        viewer.step(turned > 0 ? -1 : 1)
                        turned = 0
                    }
                    return
                }
                if (spent)
                    return
                const now = Date.now()
                if (!follows) {
                    follows = true
                    speed = 0
                    glide.stop()
                    viewer.skims = false
                    viewer.cut = false
                } else {
                    speed = speed * 0.6 - e.pixelDelta.x / Math.max(4, now - last) * 0.4
                }
                last = now
                viewer.follow(viewer.pos - e.pixelDelta.x / viewer.stride)
                if (Math.abs(viewer.pos - viewer.at) > 0.999) {
                    spent = true
                    viewer.pick(Math.round(viewer.pos))
                }
            }
            onActiveChanged: {
                if (active)
                    return
                turned = 0
                if (follows && !spent)
                    viewer.letGo(speed)
                follows = false
                spent = false
            }
        }

        Repeater {
            id: seats
            model: viewer.ids.length
            Loader {
                id: seat
                required property int index
                readonly property real away: index - viewer.view
                active: Math.abs(index - viewer.at) <= 2 || Math.abs(away) < 1
                visible: Math.abs(away) < 1
                x: Math.round(away * viewer.stride * Screen.devicePixelRatio) / Screen.devicePixelRatio
                width: pages.width
                height: pages.height
                sourceComponent: ViewerPage {
                    viewer: pages.parent
                    index: seat.index
                    small: strip.fine
                }
            }
        }
    }

    Repeater {
        model: viewer.many ? [-1, 1] : []
        AbstractButton {
            id: arrow
            required property int modelData
            objectName: "viewer-arrow"
            width: 48
            height: 48
            x: modelData < 0 ? Nav.safeLeft + inset : viewer.width - width - Nav.safeRight - inset
            y: Math.round((viewer.headroom + viewer.height - viewer.footroom - height) / 2)
            readonly property int inset: Theme.phone ? 10 : 22
            readonly property bool aside: Theme.touch && viewer.moving
            opacity: aside ? 0 : 1
            enabled: !aside
            focusPolicy: Qt.TabFocus
            hoverEnabled: true
            Accessible.name: modelData < 0 ? "Previous file" : "Next file"
            onClicked: viewer.step(modelData)
            Behavior on opacity { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
            background: Rectangle {
                radius: Theme.pill(width)
                color: arrow.down ? "#f03a4660" : arrow.hovered ? "#f0283246" : "#db141a26"
                border.width: 1.5
                border.color: "#8cffffff"
                Behavior on color { ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
                FocusRing { shown: arrow.visualFocus }
            }
            contentItem: Item {
                Icon { x: Math.round((parent.width - width) / 2) + (arrow.modelData < 0 ? -1 : 1); anchors.verticalCenter: parent.verticalCenter; name: arrow.modelData < 0 ? "back" : "right"; size: 28; colour: "#ffffff" }
            }
            Tag { name: arrow.modelData < 0 ? "viewer:previous" : "viewer:next" }
        }
    }

    Strip {
        id: strip
        visible: viewer.many
        x: Nav.safeLeft
        width: viewer.width - Nav.safeLeft - Nav.safeRight
        y: viewer.height - Nav.safeBottom - 16 - height
        ids: viewer.many ? viewer.ids : []
        at: viewer.at
        pos: viewer.pos
        onSkimmed: p => viewer.skim(p)
        onLanded: i => viewer.rest(i)
        onPicked: i => viewer.jump(i)
        onTurned: d => viewer.step(d)
    }

    Item {
        y: Nav.safeTop
        width: parent.width
        height: Theme.fit(56)
        Words { x: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; text: viewer.name; color: "#ffffff"; strong: true; width: Math.min(implicitWidth, (viewer.many ? count.x - Theme.gap : full.visible ? full.x - 12 : shut.x) - x); id: title }
        Words { id: count; objectName: "viewer-count"; visible: viewer.many; anchors.right: full.visible ? full.left : shut.left; anchors.rightMargin: 12; elide: Text.ElideNone; anchors.verticalCenter: parent.verticalCenter; text: (viewer.at + 1) + " / " + viewer.ids.length; numbers: true; color: "#c8cbd2"; size: Theme.small + 1 }
        Words { id: full; visible: viewer.pictured; anchors.right: shut.left; anchors.rightMargin: 12; anchors.verticalCenter: parent.verticalCenter; text: viewer.zoomed ? "Fit" : "Full size"; color: "#c8cbd2"; size: Theme.small + 1; MouseArea { anchors.fill: parent; anchors.margins: -12; onClicked: viewer.flip() } }
        Btn { id: shut; look: "ghost"; glyph: "close"; text: ""; fore: "#ffffff"; anchors.right: parent.right; anchors.rightMargin: 8; anchors.verticalCenter: parent.verticalCenter; onClicked: viewer.close(); Tag { name: "viewer:close" } }
    }
}
