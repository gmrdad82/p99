import QtQuick
import QtQuick.Controls.Basic
import P99

Rectangle {
    id: tile
    property var card: null
    property bool row: false
    property bool ghost: false
    property bool slot: false
    property int spot: -1
    property Item home: null
    readonly property bool floating: ghost && !slot
    readonly property bool carried: card !== null && !ghost && !fixed && (Carry.active || Carry.flying) && Carry.keys.indexOf(key) >= 0
    property real shove: !Carry.active || ghost || fixed || spot < 0 || carried ? 0 : Carry.shove(laneIndex, spot, home)
    Behavior on shove { enabled: Carry.easing && tile.settled; NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
    property bool fixed: false
    property bool chosen: false
    property bool pinned: card !== null && Backend.isPinned(card.space, cardKey)
    property string highlight: ""
    property real apron: 0
    property int laneIndex: -1
    readonly property string key: card ? card.key : ""
    readonly property string cardKey: card ? (card.cardKey || card.key) : ""
    readonly property bool picked: card !== null && !fixed && Backend.picked.indexOf(key) >= 0
    readonly property bool writable: card !== null && Backend.canWrite(card.space)
    readonly property bool opened: card !== null && Nav.openKey === cardKey && (!fixed && !Backend.allSpaces || Backend.openSpace === card.space)
    readonly property bool selected: opened || picked
    readonly property bool current: card !== null && !ghost && (fixed ? chosen : Nav.selected === key)

    property real enter: 1
    opacity: (carried ? 0 : !ghost && !fixed && card && Nav.lifted === key ? 0.3 : 1) * enter
    scale: 0.94 + 0.06 * enter
    readonly property bool overTab: floating && Carry.active && Carry.targetTab >= 0
    transform: [
        Scale {
            origin.x: Carry.grab.x
            origin.y: Carry.grab.y
            xScale: tile.lift
            yScale: tile.lift
        },
        Translate { y: tile.overTab ? Carry.grab.y * tile.lift + 28 : 0; Behavior on y { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } } },
        Translate { y: tile.shove }
    ]
    property real lift: !floating || !Carry.active ? 1 : overTab ? 0.5 : 1.03
    Behavior on lift { enabled: tile.floating; NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
    Tag { name: tile.ghost || tile.fixed || !tile.card ? "" : "tile:" + tile.key }

    readonly property int pad: CardShape.pad(row)
    readonly property real inset: pad + 2
    readonly property real room: CardShape.room(width, row)
    readonly property real face: row ? Theme.faceLarge : Theme.face
    readonly property bool blank: card === null
    readonly property int crowd: CardShape.crowd(room)
    readonly property real marks: (due.visible ? due.width : 0) + (seal.visible ? seal.width : 0)
    readonly property real tight: CardShape.glyph + 6 + keyWords.implicitWidth + (label.visible ? CardShape.meta : 0) + marks
    readonly property int seams: (label.visible ? 1 : 0) + (due.visible ? 1 : 0) + (seal.visible ? 1 : 0)
    readonly property real breath: tight + seams * CardShape.breath > room ? CardShape.least : CardShape.breath
    readonly property bool lower: fixed || blank ? crowd > 1 : tight + seams * CardShape.least > room
    readonly property real titleTop: CardShape.top + CardShape.head + (lower ? 4 + CardShape.meta : 0) + 4
    readonly property real body: CardShape.tall(row, words, lower)
    readonly property real wanted: CardShape.words(row, Math.max(1, title.lineCount))
    readonly property string shaped: shapeNow()
    property string heldShape: ""
    property real words: 0
    property bool shifting: false
    onShiftingChanged: {
        if (shifting) {
            regrow.stop()
            fade.stop()
        } else {
            reword(false)
            status.follow(false)
        }
    }
    onWantedChanged: reword(false)
    onShapedChanged: Qt.callLater(hold)
    NumberAnimation { id: regrow; target: tile; property: "words"; duration: Theme.normal + 80; easing.type: Theme.easing }

    function shapeNow() { return [card ? card.space + "/" + (card.cardKey || card.key) : "", room, Theme.body, Theme.medium, Theme.sans, row].join(" ") }
    function hold() { heldShape = shapeNow() }
    function reword(snap) {
        const now = shapeNow()
        regrow.stop()
        if (snap || !settled || ghost || blank || Theme.normal === 0 || now !== heldShape)
            words = wanted
        else {
            regrow.from = words
            regrow.to = wanted
            if (!shifting)
                regrow.start()
        }
        heldShape = now
    }
    readonly property real strip: Math.round(CardShape.strip * status.shown)
    readonly property real natural: body + strip
    readonly property real peopleTop: Math.max(body, height - apron - strip) - CardShape.foot(face) - face
    readonly property string assigneeName: card && card.assignee ? (Backend.person(card.assignee, card.space) ? Backend.person(card.assignee, card.space).name : card.assignee) : ""
    readonly property int comments: card && card.comments !== undefined ? card.comments : -1
    readonly property string commentsSaid: comments < 0 ? "" : comments + (comments === 1 ? " comment" : " comments")
    readonly property string dueSaid: card && card.due && card.due.length ? "due " + Backend.dueLong(card.due) : ""

    property real renewed: 1
    property string saidOf: ""
    readonly property string said: card ? [key, card.title, card.due, card.mark].join("\n") : ""
    onSaidChanged: {
        const same = saidOf.length > 0 && card !== null && saidOf.split("\n")[0] === key
        saidOf = said
        renew.stop()
        renewed = 1
        if (same && settled && !ghost && !highlight.length && Theme.normal > 0)
            renew.restart()
    }
    NumberAnimation { id: renew; target: tile; property: "renewed"; from: 0.15; to: 1; duration: Theme.normal + 40; easing.type: Theme.easing }

    property bool settled: false
    implicitHeight: natural + apron
    Component.onCompleted: {
        settled = true
        reword(true)
        status.follow(true)
    }

    Accessible.role: Accessible.ListItem
    Accessible.ignored: ghost || card === null
    Accessible.name: ghost || !card ? "" : [cardKey, card.title, Theme.kindName(card.kind), card.project, dueSaid, card.mark === "check" ? "worked" : card.mark === "cross" ? "didn't work" : "", commentsSaid, card.queued === true ? "waiting to be sent" : "", pinned ? "pinned" : "", picked ? "selected" : ""].filter(x => x).join(", ")
    Accessible.onPressAction: if (card) Nav.open(cardKey, card.space)

    NumberAnimation { id: coming; target: tile; property: "enter"; from: 0; to: 1; duration: Theme.normal + 80; easing.type: Theme.easing }
    Connections {
        target: tile.ghost ? null : Backend
        function onLaid() {
            if (coming.running)
                coming.complete()
        }
    }

    function arrive() {
        if (Theme.normal > 0 && !Backend.swapping)
            coming.restart()
    }

    function reuse() {
        visible = true
        coming.stop()
        enter = 1
        settled = true
        reword(true)
        status.follow(true)
    }

    function pool() {
        coming.stop()
        visible = false
        settled = false
    }

    radius: Theme.radiusCard
    color: "transparent"
    border.width: 0
    property color surface: selected ? Theme.panelOn : hover.hovered ? Theme.panelHover : Theme.panel
    property color surfaceEnd: selected ? Theme.panelOn : hover.hovered ? Theme.panelHover : Theme.panelEnd
    Behavior on surface { enabled: tile.settled && !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
    Behavior on surfaceEnd { enabled: tile.settled && !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
    readonly property color under: Theme.toward(surface, surfaceEnd, height > 0 ? (peopleTop + face / 2) / height : 0)
    readonly property bool mixed: (fixed || Backend.allSpaces) && Backend.spaces.count > 1
    readonly property var spaceInfo: tile.card && tile.mixed && Backend.spacesRev >= 0 ? Backend.spaceInfo(tile.card.space) : null
    readonly property color edge: tile.spaceInfo ? Theme.spaceEdge(tile.spaceInfo.tint) : Theme.hairline
    readonly property real stripe: Theme.px(Theme.stripe)
    readonly property real line: Theme.px(Theme.touch ? 0.5 : 1)

    Kept {
        id: kept
        anchors.fill: parent
        wanted: tile.settled && tile.card !== null && !tile.ghost && tile.enter === 1 && tile.opacity === 1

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
            id: plate
            objectName: "card-face"
            x: tile.stripe
            y: tile.line
            width: tile.width - tile.stripe - tile.line
            height: tile.height - tile.line * 2
            topLeftRadius: tile.radius - tile.stripe - tile.line
            bottomLeftRadius: tile.radius - tile.stripe - tile.line
            topRightRadius: tile.radius - tile.line
            bottomRightRadius: tile.radius - tile.line
            gradient: Gradient {
                GradientStop { position: 0; color: tile.surface }
                GradientStop { position: 1; color: tile.surfaceEnd }
            }
        }

        Item {
            id: head
            objectName: "card-head"
            x: tile.inset
            y: CardShape.top
            width: tile.room
            height: CardShape.head
            readonly property real edge: (seal.visible ? seal.x : due.visible && !due.below ? due.x - x : width + tile.breath) - tile.breath

            Icon {
                id: sort
                objectName: "card-kind"
                name: tile.card ? "kind-" + tile.card.kind : ""
                size: CardShape.glyph
                colour: tile.card ? Theme.kind(tile.card.kind) : Theme.soft
                anchors.verticalCenter: parent.verticalCenter
            }
            Words {
                id: keyWords
                objectName: "card-key"
                x: sort.width + 6
                width: Math.min(implicitWidth, head.edge - x)
                text: tile.cardKey
                font.family: Theme.mono
                font.weight: Font.Medium
                size: Theme.dense
                tone: "soft"
                anchors.verticalCenter: parent.verticalCenter
            }
            Mark {
                id: seal
                objectName: "card-mark"
                value: tile.card ? tile.card.mark : ""
                size: CardShape.mark
                x: head.width - width - (due.visible && !due.below ? due.width + tile.breath : 0)
                anchors.verticalCenter: parent.verticalCenter
            }
        }

        Item {
            id: due
            objectName: "card-due"
            opacity: tile.renewed
            readonly property bool below: tile.lower
            readonly property string text: tile.card ? Backend.dueLabel(tile.card.due, tile.card.lane) : ""
            readonly property string tone: tile.card ? Backend.dueTone(tile.card.due, tile.card.lane) : "soft"
            visible: text.length > 0
            width: day.x + day.implicitWidth
            height: below ? CardShape.meta : CardShape.head
            x: tile.width - tile.pad - width
            y: below ? CardShape.top + CardShape.head + 4 : CardShape.top
            Icon { name: "calendar"; size: CardShape.sign; colour: Theme.tone(due.tone); anchors.verticalCenter: parent.verticalCenter }
            Words { id: day; x: CardShape.sign + 4; text: due.text; size: Theme.dense; strong: due.tone !== "soft"; tone: due.tone; numbers: true; anchors.verticalCenter: parent.verticalCenter }
            HoverHandler { id: dueHover; enabled: !tile.ghost }
            ToolTip.visible: dueHover.hovered && due.visible && !tile.ghost
            ToolTip.delay: 400
            ToolTip.text: tile.dueSaid
        }

        Item {
            x: tile.inset
            y: tile.titleTop
            width: tile.room
            height: tile.words
            clip: regrow.running
            Words {
                id: title
                objectName: "card-title"
                width: tile.room
                text: !tile.card ? "" : tile.highlight.length ? CardShape.lit(tile.card.title, tile.highlight) : tile.card.title
                textFormat: tile.highlight.length ? Text.StyledText : Text.PlainText
                wrapMode: Text.WordWrap
                maximumLineCount: CardShape.lines
                size: tile.row ? Theme.medium : Theme.body
                strong: true
                opacity: tile.renewed
                lineHeight: CardShape.leading
            }
        }

        ProjectChip {
            id: label
            objectName: "card-label"
            visible: (tile.fixed || Backend.project === "") && tile.card !== null && project.length > 0
            x: Math.round(tile.lower ? tile.inset : head.x + keyWords.x + keyWords.width + tile.breath)
            y: tile.lower ? CardShape.top + CardShape.head + 4 : CardShape.top + Math.floor((CardShape.head - height) / 2)
            width: Math.max(height, Math.min(implicitWidth, (tile.lower ? due.visible ? due.x - tile.breath : tile.inset + tile.room : head.x + head.edge) - x))
            project: tile.card ? tile.card.project : ""
            space: tile.card ? tile.card.space : Backend.space
            tint: tile.card ? tile.card.tint : -1
            dotted: true
            cut: Text.ElideRight
            textSize: Theme.dense
            implicitHeight: CardShape.meta
            Accessible.role: Accessible.StaticText
            Accessible.name: project
            HoverHandler { id: labelHover; enabled: !tile.ghost }
            ToolTip.visible: labelHover.hovered && !tile.ghost && label.shortened
            ToolTip.delay: 400
            ToolTip.text: label.project
        }

        Item {
            objectName: "card-people"
            x: tile.inset
            y: tile.peopleTop
            width: tile.room
            height: tile.face
            Faces {
                people: tile.card && tile.card.people ? tile.card.people : ""
                space: tile.card ? tile.card.space : ""
                time: tile.card ? Backend.ago(tile.card.lastAt) : ""
                comments: tile.comments
                commentsSaid: tile.commentsSaid
                size: tile.face
                room: parent.width - tile.face - Theme.gap - (signs.width > 0 ? signs.width + Theme.gap : 0)
                ground: tile.under
                hushed: tile.ghost
            }
            Row {
                id: signs
                objectName: "card-signs"
                anchors.right: seat.left
                anchors.rightMargin: Theme.gap
                anchors.verticalCenter: parent.verticalCenter
                spacing: 6
                Rectangle {
                    objectName: "card-picked"
                    visible: tile.picked && !tile.ghost
                    width: CardShape.glyph
                    height: width
                    radius: Theme.radiusMark
                    color: Theme.accent
                    anchors.verticalCenter: parent.verticalCenter
                    Icon { anchors.centerIn: parent; name: "check"; size: parent.width - 4; colour: Theme.accentInk; bg: Theme.accent }
                }
                Icon { objectName: "card-cloud"; visible: tile.card !== null && tile.card.queued; name: "cloud"; slashed: true; size: CardShape.glyph; colour: Theme.soft; bg: tile.surface; anchors.verticalCenter: parent.verticalCenter }
                Icon { objectName: "card-pin"; visible: tile.pinned; name: "pin"; size: CardShape.glyph; colour: Theme.accent; bg: tile.surface; anchors.verticalCenter: parent.verticalCenter }
            }
            Avatar {
                id: seat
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
    }

    Item {
        id: status
        objectName: "card-status"
        readonly property string now: tile.card && tile.card.handling ? tile.card.handling : ""
        readonly property string via: !tile.card ? "" : tile.card.handlingVia ? tile.card.handlingVia : tile.card.lastAgent ? tile.card.lastVia || "" : ""
        property string held: ""
        property string heldOn: ""
        property string heldVia: ""
        property string heldKey: ""
        property real shown: 0
        x: tile.stripe
        y: tile.height - (tile.apron > 0 ? tile.apron : tile.line) - height
        width: tile.width - tile.stripe - tile.line
        height: CardShape.strip
        visible: shown > 0.001
        opacity: shown
        onNowChanged: follow(false)

        function follow(snap) {
            if (now.length) {
                held = now
                heldOn = tile.card.handlingOn || ""
                heldVia = via
            }
            const to = now.length ? 1 : 0
            fade.stop()
            if (snap || !tile.settled || tile.ghost || Theme.normal === 0 || heldKey !== tile.key)
                shown = to
            else if (shown !== to) {
                fade.from = shown
                fade.to = to
                if (!tile.shifting)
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
            bottomLeftRadius: tile.apron > 0 ? 0 : Math.max(0, tile.radius - tile.stripe - tile.line)
            bottomRightRadius: tile.apron > 0 ? 0 : Math.max(0, tile.radius - tile.line)
            color: work.late ? Theme.wait : Theme.work
        }
        Rectangle {
            width: parent.width
            height: Theme.px(1)
            color: Theme.tint(work.colour, Theme.dark ? 0.38 : 0.28)
        }
        Handling {
            id: work
            lying: true
            textSize: Theme.dense
            x: tile.inset - status.x
            y: Math.round((status.height - height) / 2 + 0.5) + (1 - status.shown) * 4
            room: status.width - work.x - tile.pad
            mode: status.now.length ? status.now : status.held
            waitingOn: status.now.length ? (tile.card.handlingOn || "") : status.heldOn
            seed: tile.key
            via: status.now.length ? status.via : status.heldVia
            visible: status.visible
        }
    }

    Rectangle {
        objectName: "card-ring"
        visible: tile.selected && !tile.ghost
        z: 1
        x: plate.x
        y: plate.y
        width: plate.width
        height: plate.height
        topLeftRadius: plate.topLeftRadius
        bottomLeftRadius: plate.bottomLeftRadius
        topRightRadius: plate.topRightRadius
        bottomRightRadius: plate.bottomRightRadius
        color: "transparent"
        border.width: Theme.px(1.5)
        border.color: Theme.accent
    }

    FocusRing { objectName: "card-focus"; z: 1; around: tile; gap: 1; shown: tile.current }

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
            if (!tile.fixed && e.modifiers & (Qt.ControlModifier | Qt.MetaModifier | Qt.ShiftModifier)) {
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
            preventStealing = mouse && !tile.fixed
        }
        onPositionChanged: e => {
            const far = Math.abs(e.x - start.x) + Math.abs(e.y - start.y)
            if (dragging) {
                if (far > Carry.slop)
                    moved = true
                Carry.follow(scene(e))
                return
            }
            if (mouse && !held && !tile.fixed && tile.writable && far > 8) {
                dragging = true
                moved = true
                preventStealing = true
                Carry.lift(tile, scene(e), Qt.point(start.x, start.y))
            }
        }
        onPressAndHold: e => {
            if (mouse || held || tile.fixed)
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
            } else if (!held && !tile.fixed && Backend.picked.length)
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
        model: tile.floating && Carry.keys.length > 1 ? Math.min(2, Carry.keys.length - 1) : 0
        delegate: Rectangle {
            required property int index
            z: -1 - index
            x: 6 * (index + 1)
            y: 6 * (index + 1)
            width: tile.width
            height: tile.height
            radius: Theme.radiusCard
            color: Theme.panel
            border.width: 1
            border.color: Theme.hairline
        }
    }

    Rectangle {
        visible: tile.floating && Carry.keys.length > 1
        width: Math.max(28, many.implicitWidth + 14)
        height: Theme.fit(28)
        radius: Theme.pill(height)
        x: tile.width - width / 2 - 4
        y: -10
        color: Theme.accent
        Words { id: many; anchors.centerIn: parent; text: Carry.keys.length; color: Theme.accentInk; strong: true; numbers: true; size: Theme.small + 1 }
        Tag { name: tile.floating ? "carry:count" : "" }
    }
}
