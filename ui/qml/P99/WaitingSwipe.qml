import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: swipe
    property var card: null
    property bool selected: false
    property real apron: 0
    readonly property string cardKey: card && card.cardKey ? card.cardKey : ""
    readonly property string reason: card && card.reason ? card.reason : ""
    readonly property var settled: reason === "ask" && card.settled ? JSON.parse(card.settled) : null
    readonly property bool pinned: card !== null && !!card.pinned
    readonly property bool seenable: card !== null && !pinned
    readonly property bool checks: reason === "check" || reason === "validating"
    readonly property bool marks: checks && Backend.canWrite(card.space)
    readonly property real block: Math.round(width / 5)
    readonly property real edge: 20
    property real offset: 0
    property real base: 0
    property bool locked: false
    property var leaving: null

    signal acted()

    implicitHeight: tile.implicitHeight
    height: implicitHeight
    clip: offset !== 0
    visible: false
    Component.onCompleted: visible = true

    function arrive() {
        tile.arrive()
    }

    function reuse() {
        reset()
        visible = true
        tile.reuse()
    }

    function pool() {
        reset()
        visible = false
        tile.pool()
    }

    function reset() {
        settle.stop()
        settle.then = null
        offset = 0
        locked = false
        const gone = leaving
        leaving = null
        if (gone)
            Qt.callLater(() => Backend.seen(gone.space, gone.key))
    }

    Component.onDestruction: if (leaving) Backend.seen(leaving.space, leaving.key)

    function settleTo(x, then) {
        settle.stop()
        settle.to = x
        settle.then = then || null
        settle.start()
    }

    function seen() {
        if (!seenable || leaving)
            return
        const space = card.space, key = card.cardKey
        acted()
        if (offset === 0) {
            Backend.seen(space, key)
            return
        }
        leaving = { space: space, key: key }
        settleTo(width, () => {
            leaving = null
            Backend.seen(space, key)
        })
    }

    function togglePin() {
        if (!card || leaving)
            return
        const on = !pinned
        const space = card.space, key = card.cardKey
        acted()
        if (offset === 0)
            Backend.pin(space, key, on)
        else
            settleTo(0, () => Backend.pin(space, key, on))
    }

    function press(id) {
        if (id === "seen")
            seen()
        else if (id === "unpin")
            togglePin()
        else if (id === "check")
            Backend.markAnswer(card.key, "check", "")
        else
            Nav.ask(id, card.key)
    }

    function release() {
        if (offset >= block && seenable)
            seen()
        else if (offset <= -block)
            togglePin()
        else if (offset > block / 2 && seenable)
            settleTo(block)
        else if (offset < -block / 2)
            settleTo(-block)
        else
            settleTo(0)
    }

    NumberAnimation {
        id: settle
        property var then: null
        target: swipe
        property: "offset"
        duration: Theme.normal
        easing.type: Theme.easing
        onFinished: { const f = settle.then; settle.then = null; if (f) f() }
    }

    Rectangle {
        id: seenBlock
        width: Math.max(swipe.block, swipe.offset)
        height: swipe.height
        radius: Theme.radiusCard
        visible: swipe.offset > 0
        color: Theme.seen
        Icon { anchors.centerIn: parent; name: "eye"; size: 34; colour: Theme.seenInk; bg: seenBlock.color }
        TapHandler { onTapped: swipe.seen() }
        Tag { name: swipe.cardKey.length ? "swipe:seen:" + swipe.cardKey : "" }
    }

    Rectangle {
        id: pinBlock
        anchors.right: parent.right
        width: Math.max(swipe.block, -swipe.offset)
        height: swipe.height
        radius: Theme.radiusCard
        visible: swipe.offset < 0
        color: Theme.accent
        Icon { anchors.centerIn: parent; name: swipe.pinned ? "unpin" : "pin"; size: 28; colour: Theme.accentInk; bg: pinBlock.color }
        TapHandler { onTapped: swipe.togglePin() }
        Tag { name: swipe.cardKey.length ? "swipe:pin:" + swipe.cardKey : "" }
    }

    CardTile {
        id: tile
        objectName: "waiting-card"
        x: swipe.offset
        width: swipe.width
        height: swipe.height
        card: swipe.card
        row: Nav.cls === "narrow"
        fixed: true
        chosen: swipe.selected
        pinned: swipe.pinned
        apron: swipe.apron

        Item {
            id: strip
            objectName: "waiting-strip"
            readonly property color colour: swipe.reason === "due" ? Theme.warn : swipe.checks || swipe.reason === "pinned" ? Theme.soft : Theme.accent
            x: tile.stripe
            y: tile.height - tile.apron
            width: tile.width - tile.stripe - tile.line
            height: tile.apron - tile.line

            Rectangle {
                anchors.fill: parent
                bottomLeftRadius: Math.max(0, tile.radius - tile.stripe - tile.line)
                bottomRightRadius: Math.max(0, tile.radius - tile.line)
                color: Qt.tint(tile.surfaceEnd, Theme.tint(strip.colour, (Theme.dark ? 0.12 : 0.06) * (strip.colour === Theme.soft ? 0.6 : 1)))
            }
            Rectangle {
                width: parent.width
                height: Theme.px(1)
                color: Theme.tint(strip.colour, Theme.dark ? 0.3 : 0.2)
            }
            Spark {
                id: asker
                visible: swipe.reason === "ask" && !swipe.settled
                x: tile.inset - tile.stripe
                anchors.verticalCenter: parent.verticalCenter
                size: Theme.small + 2
                via: swipe.card && swipe.card.lastAgent ? swipe.card.lastVia : ""
            }
            Pair {
                id: askers
                visible: swipe.settled !== null && !(answers.picks && answers.brief)
                x: tile.inset - tile.stripe
                anchors.verticalCenter: parent.verticalCenter
                agents: swipe.settled ? swipe.settled.agents : []
            }
            Words {
                id: why
                objectName: "waiting-why"
                x: tile.inset - tile.stripe + (asker.visible ? asker.width + 6 : askers.visible ? askers.width + 6 : 0)
                width: Math.max(0, (pinTool.visible ? pinTool.x : answers.visible ? answers.x : tools.x) - x - Theme.gap)
                anchors.verticalCenter: parent.verticalCenter
                readonly property string whole: swipe.card && swipe.reason.length ? Backend.whyWaits(swipe.card).replace(/\s+/g, " ") : ""
                text: answers.picks && width < Theme.span(110) ? whole.split(":")[0] : whole
                size: Theme.small
                strong: true
                color: strip.colour
                Tag { name: swipe.cardKey.length ? "why:" + swipe.cardKey : "" }
            }
            MouseArea {
                visible: swipe.reason === "ask"
                width: why.x + why.width
                height: parent.height
                cursorShape: Qt.PointingHandCursor
                Accessible.role: Accessible.Button
                Accessible.name: why.whole
                Accessible.onPressAction: Nav.ask("ask", swipe.card.key)
                onClicked: Nav.ask("ask", swipe.card.key)
                Tag { name: swipe.reason === "ask" ? "ask:" + swipe.cardKey : "" }
            }
            Btn {
                id: pinTool
                visible: !Theme.touch && (swipe.marks || !swipe.pinned) && (hover.hovered || swipe.selected)
                anchors.right: answers.visible ? answers.left : tools.left
                anchors.rightMargin: 4
                anchors.verticalCenter: parent.verticalCenter
                glyph: swipe.pinned ? "unpin" : "pin"
                look: "ghost"
                Accessible.name: swipe.pinned ? "Unpin" : "Pin"
                ToolTip.visible: hovered
                ToolTip.text: (swipe.pinned ? "Unpin" : "Pin") + " · Shift P"
                onClicked: swipe.togglePin()
                Tag { name: swipe.cardKey.length ? "pin:" + swipe.cardKey : "" }
            }
            MouseArea {
                anchors.fill: answers
                visible: answers.visible
                acceptedButtons: Qt.AllButtons
            }
            Answers {
                id: answers
                visible: swipe.settled !== null
                builders: swipe.settled ? swipe.settled.builders : []
                brief: tools.x - full - askers.width - (tile.inset - tile.stripe) < Theme.span(220)
                face: Theme.control - 2
                tag: swipe.settled ? "wait:" + swipe.cardKey + ":" : ""
                about: " on " + swipe.cardKey
                anchors.right: tools.left
                anchors.rightMargin: Theme.touch ? 4 : 6
                anchors.verticalCenter: parent.verticalCenter
                spacing: 4
                onGo: (agent, button) => button.track(Backend.answerAsk(swipe.card.key, true, "", swipe.settled ? swipe.settled.at : "", null, null, agent))
                onNo: Nav.ask("ask:note", swipe.card.key)
            }
            MouseArea {
                anchors.fill: tools
                acceptedButtons: Qt.AllButtons
            }
            MarkSwitch {
                id: tools
                objectName: "waiting-tools"
                readonly property var last: swipe.pinned
                    ? { id: "unpin", glyph: "unpin", name: "Unpin", act: true }
                    : { id: "seen", glyph: "eye", name: "Seen: off your list" + (Theme.touch ? "" : " · e"), act: true }
                anchors.right: parent.right
                anchors.rightMargin: Theme.touch ? Theme.gap : tile.pad - tile.line
                anchors.verticalCenter: parent.verticalCenter
                lively: true
                pitch: Theme.touch ? Theme.hit : dot + 4
                tag: "wait:" + swipe.cardKey + ":"
                seats: swipe.marks ? [{ id: "check", name: "Worked" }, { id: "cross", name: "Didn't work" }, { id: "drop", glyph: "archive", name: "Drop…", act: true }] : [last]
                onChose: id => swipe.press(id)
            }
        }
    }

    HoverHandler { id: hover }

    DragHandler {
        id: drag
        target: null
        xAxis.enabled: true
        yAxis.enabled: false
        acceptedDevices: Theme.touch ? PointerDevice.AllDevices : PointerDevice.TouchScreen
        enabled: !swipe.leaving
        onActiveChanged: {
            if (active) {
                const p = centroid.scenePressPosition
                const n = centroid.scenePosition
                swipe.locked = p.x < swipe.edge || Math.abs(n.y - p.y) > Math.abs(n.x - p.x)
                settle.stop()
                swipe.base = swipe.offset
            } else if (!swipe.locked) {
                swipe.release()
            }
        }
        onActiveTranslationChanged: {
            if (!active || swipe.locked)
                return
            const x = swipe.base + activeTranslation.x
            swipe.offset = Math.max(-swipe.width, Math.min(swipe.seenable ? swipe.width : 0, x))
        }
    }

    Tag { name: swipe.cardKey.length ? "waiting:row:" + swipe.cardKey : "" }
    Tag { name: swipe.pinned && swipe.cardKey.length ? "pinned:" + swipe.cardKey : "" }
}
