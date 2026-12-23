import QtQuick
import QtQuick.Controls.Basic
import P99

Rectangle {
    id: tile
    property var card: null
    property bool row: false
    property bool ghost: false
    property int laneIndex: -1
    readonly property string key: card ? card.key : ""
    readonly property string cardKey: card ? (card.cardKey || card.key) : ""
    readonly property bool picked: card !== null && Backend.picked.indexOf(key) >= 0
    readonly property bool writable: card !== null && Backend.canWrite(card.space)
    readonly property bool selected: card !== null && ((Nav.openKey === cardKey && (!Backend.allSpaces || Backend.openSpace === card.space)) || Nav.selected === key || picked)

    property real enter: 1
    opacity: (!ghost && card && (Nav.lifted === key || (Carry.active && Carry.keys.indexOf(key) >= 0)) ? 0.3 : 1) * enter
    scale: 0.94 + 0.06 * enter
    readonly property bool overTab: ghost && Carry.active && Carry.targetTab >= 0
    transform: [
        Scale {
            origin.x: Carry.grab.x
            origin.y: Carry.grab.y
            xScale: tile.lift
            yScale: tile.lift
        },
        Translate { y: tile.overTab ? Carry.grab.y * tile.lift + 28 : 0; Behavior on y { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } } }
    ]
    property real lift: !ghost || !Carry.active ? 1 : overTab ? 0.5 : 1.03
    Behavior on lift { enabled: tile.ghost; NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
    Tag { name: tile.ghost || !tile.card ? "" : "tile:" + tile.key }
    readonly property int pad: row ? Theme.gapLarge : Theme.gapMedium

    readonly property real face: row ? 26 : 22
    readonly property string assigneeName: card && card.assignee ? (Backend.person(card.assignee, card.space) ? Backend.person(card.assignee, card.space).name : card.assignee) : ""
    readonly property string lastName: card && card.lastWho ? (card.lastName || (Backend.person(card.lastWho, card.space) ? Backend.person(card.lastWho, card.space).name : card.lastWho)) : ""

    readonly property real foot: pad - (row ? 1 : 0)
    readonly property real natural: upper.y + head.height + body.spacing + title.implicitHeight + body.spacing + face + foot
    property real shown: natural
    property bool settled: false
    property bool pending: false
    property string laidKey: ""
    property string laidLook: ""
    readonly property bool shuffling: {
        const v = ListView.view
        return !!v && [v.add, v.remove, v.move, v.moveDisplaced, v.displaced, v.addDisplaced, v.removeDisplaced].some(t => !!t && t.running)
    }
    implicitHeight: shown
    onNaturalChanged: resize()
    onWidthChanged: laidLook = look()
    onShufflingChanged: {
        if (shuffling && grow.running) {
            grow.stop()
            pending = true
        } else if (!shuffling) {
            if (pending) {
                pending = false
                ease()
            }
            const list = ListView.view
            if (list && list.relay)
                Qt.callLater(list.relay)
        }
    }
    Component.onCompleted: {
        laidKey = key
        laidLook = look()
        settled = true
        status.follow(true)
    }
    NumberAnimation { id: grow; target: tile; property: "shown"; duration: Theme.normal + 80; easing.type: Theme.easing }

    function look() {
        return card ? card.title : ""
    }

    function resize() {
        const now = look()
        const same = settled && !ghost && Theme.normal > 0 && key === laidKey && now !== laidLook
        laidKey = key
        laidLook = now
        if (!same) {
            grow.stop()
            pending = false
            shown = natural
        } else if (shuffling) {
            grow.stop()
            pending = true
        } else {
            ease()
        }
    }

    function ease() {
        grow.stop()
        grow.from = shown
        grow.to = natural
        grow.start()
    }

    function reuse() {
        enter = 1
        grow.stop()
        pending = false
        shown = natural
        laidKey = key
        laidLook = look()
        settled = true
        status.follow(true)
    }

    function pool() {
        settled = false
    }
    radius: Theme.radius
    readonly property color surface: picked ? Qt.tint(Theme.panel, Theme.tint(Theme.accent, Theme.dark ? 0.18 : 0.09)) : hover.hovered ? Qt.lighter(Theme.panel, Theme.dark ? 1.12 : 1.0) : Theme.panel
    color: "transparent"
    border.width: 0
    readonly property bool mixed: Backend.allSpaces && Backend.spaces.count > 1
    readonly property var spaceInfo: tile.card && tile.mixed && Backend.spacesRev >= 0 ? Backend.spaceInfo(tile.card.space) : null
    readonly property color edge: selected ? Theme.accent : tile.spaceInfo ? Theme.spaceEdge(tile.spaceInfo.tint) : Theme.hairline
    readonly property real stripe: Theme.px(Theme.stripe)
    readonly property real line: Theme.px(selected ? 2 : 1)

    Rectangle {
        objectName: "kind-stripe"
        width: tile.radius + tile.stripe + 2
        height: tile.height
        topLeftRadius: tile.radius
        bottomLeftRadius: tile.radius
        topRightRadius: 0
        bottomRightRadius: 0
        color: tile.card ? Theme.kind(tile.card.kind) : tile.edge
    }

    Rectangle {
        objectName: "card-edge"
        x: tile.stripe + 1
        width: tile.width - tile.stripe - 1
        height: tile.height
        topLeftRadius: tile.radius - tile.stripe - 1
        bottomLeftRadius: tile.radius - tile.stripe - 1
        topRightRadius: tile.radius
        bottomRightRadius: tile.radius
        color: tile.edge
        Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
    }

    Rectangle {
        objectName: "card-face"
        x: tile.stripe
        y: tile.line
        width: tile.width - tile.stripe - tile.line
        height: tile.height - tile.line * 2
        topLeftRadius: tile.radius - tile.stripe - tile.line
        bottomLeftRadius: tile.radius - tile.stripe - tile.line
        topRightRadius: tile.radius - tile.line
        bottomRightRadius: tile.radius - tile.line
        color: tile.surface
        Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
    }

    Item {
        id: upper
        x: tile.pad + 2
        y: tile.pad - (tile.row ? 1 : 0)
        width: tile.width - tile.pad * 2 - 2
        height: Math.max(0, tile.height - y - body.spacing - tile.face - tile.foot)
        clip: tile.shown < tile.natural - 0.5

        Column {
            id: body
            width: parent.width
            spacing: 8

            Item {
                id: head
                width: parent.width
                height: 22
                Row {
                    id: lead
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 7
                    Words { id: keyText; text: tile.cardKey; size: Theme.small; strong: true; tone: "faint"; numbers: true; anchors.verticalCenter: parent.verticalCenter }
                    ProjectChip {
                        id: label
                        objectName: "card-label"
                        readonly property real room: head.width - tail.width - (tail.width > 0 ? 8 : 0) - keyText.width - lead.spacing
                        visible: Backend.project === "" && tile.card !== null && project.length > 0 && room >= 28
                        width: Math.max(0, Math.min(implicitWidth, room))
                        project: tile.card ? tile.card.project : ""
                        tint: tile.card ? tile.card.tint : -1
                        anchors.verticalCenter: parent.verticalCenter
                    }
                }
                Row {
                    id: tail
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 6
                    Icon { visible: tile.picked && !tile.ghost; name: "check"; size: 16; colour: Theme.accent; bg: tile.surface; anchors.verticalCenter: parent.verticalCenter }
                    Icon { visible: tile.card !== null && tile.card.queued; name: "cloud"; slashed: true; size: 16; colour: Theme.faint; bg: tile.surface; anchors.verticalCenter: parent.verticalCenter }
                    Mark { value: tile.card ? tile.card.mark : ""; anchors.verticalCenter: parent.verticalCenter }
                    Pill {
                        objectName: "card-due"
                        visible: tile.card !== null && tile.card.due.length > 0
                        text: tile.card ? Backend.dueLabel(tile.card.due, tile.card.lane) : ""
                        tone: tile.card ? Backend.dueTone(tile.card.due, tile.card.lane) : "soft"
                        anchors.verticalCenter: parent.verticalCenter
                    }
                }
            }

            Words {
                id: title
                width: parent.width
                text: tile.card ? tile.card.title : ""
                wrapMode: Text.WordWrap
                maximumLineCount: 2
                size: tile.row ? Theme.medium : Theme.body
                font.weight: tile.row ? Font.DemiBold : Font.Medium
                lineHeight: 1.15
            }
        }
    }

    Item {
        objectName: "card-people"
        x: upper.x
        y: tile.height - tile.foot - tile.face
        width: upper.width
        height: tile.face
        Row {
            spacing: 6
            anchors.verticalCenter: parent.verticalCenter
            visible: tile.card !== null && tile.card.lastWho.length > 0
            Avatar {
                objectName: "card-last"
                who: tile.card ? tile.card.lastWho : ""
                space: tile.card ? tile.card.space : ""
                size: tile.face
                anchors.verticalCenter: parent.verticalCenter
                Accessible.role: Accessible.Graphic
                Accessible.name: tile.lastName
                HoverHandler { id: lastHover }
                ToolTip.visible: lastHover.hovered && tile.lastName.length > 0 && !tile.ghost
                ToolTip.delay: 400
                ToolTip.text: tile.lastName
            }
            Spark { visible: tile.card !== null && tile.card.lastAgent; via: tile.card && tile.card.lastVia ? tile.card.lastVia : ""; person: tile.lastName; opacity: 1 - status.shown; size: Theme.small + 2; anchors.verticalCenter: parent.verticalCenter }
            Words {
                objectName: "card-ago"
                opacity: 1 - status.shown
                text: tile.card ? Backend.ago(tile.card.lastAt) : ""
                size: Theme.small
                tone: "faint"
                anchors.verticalCenter: parent.verticalCenter
            }
        }
        Avatar {
            objectName: "card-assignee"
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            who: tile.card ? tile.card.assignee : ""
            space: tile.card ? tile.card.space : ""
            url: tile.card && tile.card.avatar ? tile.card.avatar : ""
            size: tile.face
            Accessible.role: Accessible.Graphic
            Accessible.name: tile.assigneeName.length ? tile.assigneeName : "No one"
            HoverHandler { id: assigneeHover }
            ToolTip.visible: assigneeHover.hovered && !tile.ghost
            ToolTip.delay: 400
            ToolTip.text: tile.assigneeName.length ? tile.assigneeName : "No one"
        }
    }

    Item {
        id: status
        objectName: "card-status"
        readonly property string now: tile.card && tile.card.handling ? tile.card.handling : ""
        readonly property color colour: work.mode === "waiting" ? Theme.warn : Theme.accent
        property string held: ""
        property string heldOn: ""
        property string heldVia: ""
        property string heldKey: ""
        property real shown: 0
        x: tile.stripe
        y: tile.height - tile.line - height
        width: tile.width - tile.stripe - tile.line
        height: Math.round(tile.foot + tile.face * 0.36)
        visible: shown > 0.001
        opacity: shown
        onNowChanged: follow(false)

        function follow(snap) {
            if (now.length) {
                held = now
                heldOn = tile.card.handlingOn || ""
                heldVia = tile.card.lastAgent ? tile.card.lastVia || "" : ""
            }
            const to = now.length ? 1 : 0
            fade.stop()
            if (snap || !tile.settled || tile.ghost || Theme.normal === 0 || heldKey !== tile.key)
                shown = to
            else if (shown !== to) {
                fade.from = shown
                fade.to = to
                fade.start()
            }
            heldKey = tile.key
        }

        NumberAnimation { id: fade; target: status; property: "shown"; duration: Theme.normal + 80; easing.type: Theme.easing }

        Rectangle {
            objectName: "card-status-strip"
            anchors.fill: parent
            topLeftRadius: 0
            topRightRadius: 0
            bottomLeftRadius: Math.max(0, tile.radius - tile.stripe - tile.line)
            bottomRightRadius: Math.max(0, tile.radius - tile.line)
            color: Qt.tint(tile.surface, Theme.tint(status.colour, Theme.dark ? 0.17 : 0.10))
        }
        Rectangle {
            width: parent.width
            height: Theme.px(1)
            color: Theme.tint(status.colour, Theme.dark ? 0.38 : 0.28)
        }
        Handling {
            id: work
            x: upper.x - status.x
            y: Math.round((status.height - height) / 2 + 1) + (1 - status.shown) * 4
            room: status.width - work.x - tile.pad
            mode: status.now.length ? status.now : status.held
            waitingOn: status.now.length ? (tile.card.handlingOn || "") : status.heldOn
            seed: tile.key
            via: status.now.length ? (tile.card.lastAgent ? tile.card.lastVia || "" : "") : status.heldVia
            visible: status.visible
        }
    }

    HoverHandler { id: hover; enabled: !tile.ghost; cursorShape: Qt.PointingHandCursor }

    MouseArea {
        id: grab
        anchors.fill: parent
        enabled: !tile.ghost && tile.card !== null
        pressAndHoldInterval: Carry.hold
        property point start
        property bool mouse: false
        property bool dragging: false
        property bool held: false
        property bool moved: false
        function scene(e) {
            return tile.mapToItem(null, e.x, e.y)
        }
        function reset() {
            dragging = false
            held = false
            moved = false
            preventStealing = false
        }
        onPressed: e => {
            if (e.modifiers & (Qt.ControlModifier | Qt.MetaModifier | Qt.ShiftModifier)) {
                Backend.togglePick(tile.key)
                e.accepted = true
                held = true
                return
            }
            start = Qt.point(e.x, e.y)
            mouse = e.source === Qt.MouseEventNotSynthesized
            dragging = false
            held = false
            moved = false
            preventStealing = mouse
        }
        onPositionChanged: e => {
            const far = Math.abs(e.x - start.x) + Math.abs(e.y - start.y)
            if (dragging) {
                if (far > Carry.slop)
                    moved = true
                Carry.follow(scene(e))
                return
            }
            if (mouse && !held && tile.writable && far > 8) {
                dragging = true
                moved = true
                preventStealing = true
                Carry.lift(tile, scene(e), Qt.point(start.x, start.y))
            }
        }
        onPressAndHold: e => {
            if (mouse || held)
                return
            held = true
            if (!tile.writable) {
                Nav.selected = tile.key
                return
            }
            start = Qt.point(e.x, e.y)
            dragging = true
            moved = false
            preventStealing = true
            Carry.lift(tile, scene(e), Qt.point(e.x, e.y))
        }
        onReleased: e => {
            if (dragging && (moved || mouse))
                Carry.drop(scene(e))
            else if (dragging) {
                Carry.cancel()
                Backend.togglePick(tile.key)
            } else if (!held && Backend.picked.length)
                Backend.togglePick(tile.key)
            else if (!held)
                Nav.open(tile.cardKey, tile.card.space)
            reset()
        }
        onCanceled: {
            if (dragging)
                Carry.cancel()
            reset()
        }
    }

    Repeater {
        model: tile.ghost && Carry.keys.length > 1 ? Math.min(2, Carry.keys.length - 1) : 0
        delegate: Rectangle {
            required property int index
            z: -1 - index
            x: 6 * (index + 1)
            y: 6 * (index + 1)
            width: tile.width
            height: tile.height
            radius: Theme.radius
            color: Theme.panel
            border.width: 1
            border.color: Theme.hairline
        }
    }

    Rectangle {
        visible: tile.ghost && Carry.keys.length > 1
        width: Math.max(28, many.implicitWidth + 14)
        height: 28
        radius: 14
        x: tile.width - width / 2 - 4
        y: -10
        color: Theme.accent
        Words { id: many; anchors.centerIn: parent; text: Carry.keys.length; color: Theme.accentInk; strong: true; numbers: true; size: Theme.small + 1 }
        Tag { name: tile.ghost ? "carry:count" : "" }
    }
}
