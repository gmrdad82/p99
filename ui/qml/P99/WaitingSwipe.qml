import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: swipe
    property var card: null
    property bool selected: false
    readonly property string cardKey: card && card.cardKey ? card.cardKey : ""
    readonly property bool pinned: card !== null && !!card.pinned
    readonly property bool seenable: card !== null && !pinned
    readonly property real block: Math.round(width / 5)
    readonly property real edge: 20
    property real offset: 0
    property real base: 0
    property bool locked: false
    property real shown: 1
    property bool leaving: false

    signal acted()
    signal wasSeen(string space, string key)

    implicitHeight: line.implicitHeight
    height: implicitHeight * shown
    clip: true

    function reset() {
        settle.stop()
        collapse.stop()
        offset = 0
        shown = 1
        leaving = false
        locked = false
    }

    function settleTo(x, then) {
        settle.stop()
        settle.to = x
        settle.then = then || null
        settle.start()
    }

    function seen() {
        if (!seenable || leaving)
            return
        leaving = true
        acted()
        wasSeen(card.space, card.cardKey)
        settleTo(width, () => collapse.start())
    }

    function togglePin() {
        if (!card || leaving)
            return
        const on = !pinned
        const space = card.space, key = card.cardKey
        acted()
        settleTo(0, () => Backend.pin(space, key, on))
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

    NumberAnimation {
        id: collapse
        target: swipe
        property: "shown"
        to: 0
        duration: Theme.normal
        easing.type: Theme.easing
        onFinished: {
            const space = swipe.card.space, key = swipe.card.cardKey
            Backend.dismiss(space, key)
            Backend.offered("Seen ·", "Undo", () => Backend.undismiss(space, key))
        }
    }

    Rectangle {
        id: seenBlock
        width: Math.max(swipe.block, swipe.offset)
        height: line.height
        visible: swipe.offset > 0
        color: Theme.kind("task")
        Icon { anchors.centerIn: parent; name: "eye"; size: 34; colour: "#1b1c1f"; bg: seenBlock.color }
        TapHandler { onTapped: swipe.seen() }
        Tag { name: swipe.cardKey.length ? "swipe:seen:" + swipe.cardKey : "" }
    }

    Rectangle {
        id: pinBlock
        anchors.right: parent.right
        width: Math.max(swipe.block, -swipe.offset)
        height: line.height
        visible: swipe.offset < 0
        color: Theme.accent
        Icon { anchors.centerIn: parent; name: swipe.pinned ? "unpin" : "pin"; size: 28; colour: "#1b1c1f"; bg: pinBlock.color }
        TapHandler { onTapped: swipe.togglePin() }
        Tag { name: swipe.cardKey.length ? "swipe:pin:" + swipe.cardKey : "" }
    }

    CardLine {
        id: line
        x: swipe.offset
        width: swipe.width
        card: swipe.card
        reason: swipe.card ? swipe.card.reason : ""
        pinned: swipe.pinned
        dismissable: false
    }

    Rectangle {
        x: line.x
        width: line.width
        height: line.height
        color: "transparent"
        border.width: 2
        border.color: Theme.accent
        visible: swipe.selected
    }

    Row {
        id: tools
        x: line.x + line.width - width - line.pad
        anchors.bottom: line.bottom
        anchors.bottomMargin: 10
        spacing: 4
        visible: !Theme.touch && (hover.hovered || swipe.selected) && swipe.offset === 0 && !swipe.leaving
        Btn {
            visible: swipe.seenable
            glyph: "eye"
            look: "ghost"
            Accessible.name: "Seen"
            ToolTip.visible: hovered
            ToolTip.text: "Seen · e"
            onClicked: swipe.seen()
            Tag { name: swipe.cardKey.length ? "seen:" + swipe.cardKey : "" }
        }
        Btn {
            glyph: swipe.pinned ? "unpin" : "pin"
            look: "ghost"
            Accessible.name: swipe.pinned ? "Unpin" : "Pin"
            ToolTip.visible: hovered
            ToolTip.text: (swipe.pinned ? "Unpin" : "Pin") + " · Shift P"
            onClicked: swipe.togglePin()
            Tag { name: swipe.cardKey.length ? "pin:" + swipe.cardKey : "" }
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
}
