import QtQuick
import QtQuick.Controls.Basic
import P99

Rectangle {
    id: col
    property int lane: 0
    property string variant: ""
    readonly property ListModel cards: Backend.lanes[lane]
    readonly property bool target: Carry.active && Carry.targetLane === lane
    property bool folds: true
    property bool held: false
    property bool live: false
    readonly property bool tugs: Theme.phone && Nav.cls === "narrow"
    readonly property int shown: Backend.laneCount(lane)
    readonly property bool closes: lane === 5
    readonly property bool starts: lane === 0 && Backend.canWrite()
    readonly property bool marked: Backend.markable(lane)
    readonly property bool empty: folds && Backend.laneShut(lane)
    readonly property bool ribbon: empty && !target && !held
    property real fold: ribbon ? 1 : 0
    Behavior on fold { enabled: Theme.normal > 0 && col.live && !Backend.loading; NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
    Component.onCompleted: live = true

    function open() {
        if (lane !== 5 || !ribbon)
            return
        held = true
        period.popup.open()
    }

    clip: fold > 0
    Accessible.role: Accessible.Grouping
    Accessible.name: Backend.laneLabels[lane] + (Backend.boardKnown || shown > 0 ? ", " + shown + (shown === 1 ? " card" : " cards") : "")
    radius: Theme.radiusLane
    color: target ? Qt.tint(Theme.lane, Theme.tint(Theme.accent, Theme.dark ? 0.12 : 0.07)) : Theme.lane
    border.width: target ? 1.5 : 1
    border.color: target ? Theme.tint(Theme.accent, 0.5) : Theme.hairline
    Tag { name: "lane:" + col.variant + ":" + col.lane }

    Item {
        id: head
        x: Theme.gapMedium
        width: Math.max(parent.width, Theme.phone ? Theme.lanePhone : Theme.touch ? Theme.laneLeast - Theme.gap : Theme.laneFloor) - Theme.gapMedium * 2
        height: col.closes && !within ? Theme.fit(44) + period.height + Theme.gap : Theme.fit(44)
        opacity: 1 - col.fold
        enabled: col.fold < 0.5
        readonly property real least: Theme.span(100)
        readonly property bool within: col.closes && Theme.phone && title.width + 6 + least + 4 + marks.least <= width

        Row {
            id: title
            height: Theme.fit(44)
            spacing: 6
            Icon { objectName: "lane-sign"; visible: !(col.closes && Theme.phone); name: Theme.laneIcon(col.lane); size: CardShape.glyph + 2; colour: Theme.laneInk(col.lane); anchors.verticalCenter: parent.verticalCenter }
            Words { objectName: "lane-name"; text: Backend.laneLabels[col.lane]; strong: true; anchors.verticalCenter: parent.verticalCenter }
            Pill { objectName: "lane-count"; visible: Backend.boardKnown || col.shown > 0; text: Theme.short(col.shown); tone: "ink"; color: Theme.laneTint(col.lane); Accessible.name: col.shown; anchors.verticalCenter: parent.verticalCenter }
        }
        Btn {
            id: add
            objectName: "lane-plus"
            visible: col.starts
            look: "ghost"
            glyph: "plus"
            text: ""
            anchors.right: parent.right
            anchors.rightMargin: -6
            anchors.verticalCenter: title.verticalCenter
            Accessible.name: "New card"
            ToolTip.visible: hovered && !Theme.touch
            ToolTip.delay: 400
            ToolTip.text: "New card"
            onClicked: Nav.composing = true
            Tag { name: "lane:add" }
        }
        LaneMarks {
            id: marks
            visible: col.marked
            lane: col.lane
            across: head.width
            anchors.right: parent.right
            anchors.rightMargin: whole ? -4 : -6
            anchors.verticalCenter: title.verticalCenter
        }
        DonePeriod {
            id: period
            objectName: "lane-period"
            visible: col.closes
            x: head.within ? title.width + 6 : -4
            y: head.within ? (title.height - height) / 2 : title.height
            width: head.within ? head.width - x - marks.width - 4 + 6 : head.width + 8
        }
        Connections {
            target: period.popup
            function onClosed() { col.held = false }
        }
    }

    Item {
        id: rib
        objectName: "lane-ribbon"
        anchors.fill: parent
        z: 1
        opacity: col.fold
        visible: opacity > 0
        Icon {
            objectName: "ribbon-sign"
            name: Theme.laneIcon(col.lane)
            size: CardShape.glyph + 2
            colour: Theme.laneInk(col.lane)
            x: (Theme.ribbon - width) / 2
            y: (title.height - height) / 2
        }
        Pill {
            id: tally
            objectName: "ribbon-count"
            visible: Backend.boardKnown || col.shown > 0
            x: (Theme.ribbon - width) / 2
            y: title.height - 4
            width: Math.min(implicitWidth, Theme.ribbon - 8)
            height: implicitHeight
            text: Theme.short(col.shown)
            tone: "ink"
            color: Theme.laneTint(col.lane)
            Accessible.name: col.shown
        }
        Btn {
            id: thinAdd
            objectName: "ribbon-plus"
            visible: col.starts
            enabled: col.fold === 1
            look: "ghost"
            glyph: "plus"
            text: ""
            x: (Theme.ribbon - width) / 2
            y: tally.y + tally.height + 4
            Accessible.name: "New card"
            ToolTip.visible: hovered && !Theme.touch
            ToolTip.delay: 400
            ToolTip.text: "New card"
            onClicked: Nav.composing = true
            Tag { name: "ribbon:add" }
        }
        Words {
            objectName: "ribbon-name"
            text: Backend.laneLabels[col.lane]
            strong: true
            rotation: 90
            transformOrigin: Item.TopLeft
            x: (Theme.ribbon + height) / 2
            y: thinAdd.visible ? thinAdd.y + thinAdd.height + 6 : tally.y + tally.height + 10
            width: Math.min(implicitWidth, Math.max(0, col.height - y - Theme.gapMedium))
        }
        TapHandler {
            enabled: col.fold === 1
            onTapped: col.open()
        }
    }

    Item {
        id: pit
        anchors.fill: parent
        anchors.topMargin: head.height - 4
        anchors.leftMargin: 4
        anchors.rightMargin: 4
        anchors.bottomMargin: 4
        clip: true

        ListView {
            flickDeceleration: Theme.flickDeceleration
            maximumFlickVelocity: Theme.flickVelocity
            id: list
            readonly property real above: head.height + 16
            anchors.fill: parent
            anchors.topMargin: 4
            anchors.leftMargin: 4
            anchors.rightMargin: 4
            spacing: 8
            bottomMargin: 4 + (Carry.active && Carry.slotList === list && Carry.fromLane !== col.lane ? Carry.slotTall + spacing : 0)
            reuseItems: true
            cacheBuffer: Carry.active && Carry.fromLane === col.lane ? 40000 : 400
            boundsBehavior: col.tugs ? Flickable.DragOverBounds : Flickable.StopAtBounds
            flickableDirection: Flickable.VerticalFlick
            property bool pulled: false
            onContentYChanged: if (col.tugs && dragging && contentY < originY - 72) pulled = true
            onDraggingChanged: if (!dragging && pulled) { pulled = false; Backend.refresh() }
            model: col.cards
            readonly property bool hollow: Backend.boardHolds && count === 0
            opacity: hollow ? 0 : 1
            Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
            Tag { name: "lanelist:" + col.variant + ":" + col.lane }
            delegate: CardTile {
                required property var model
                width: ListView.view.width
                card: model
                laneIndex: col.lane
                spot: model.index
                home: ListView.view
                shifting: ListView.view ? ListView.view.shifting : false
                ListView.onReused: reuse()
                ListView.onPooled: pool()
                ListView.onAdd: arrive()
            }
            readonly property bool shifting: moving.running || pushed.running || aside.running
            readonly property bool quiet: !shifting && col.fold === 0
            onQuietChanged: if (quiet) Qt.callLater(list.mend)
            function mend() {
                list.spacing = 7
                list.spacing = 8
            }
            remove: Transition {
                enabled: Theme.normal > 0 && !Backend.swapping && !Carry.landing
                NumberAnimation { property: "enter"; to: 0; duration: Theme.normal; easing.type: Theme.easing }
            }
            move: Transition {
                id: moving
                enabled: Theme.normal > 0 && !Backend.swapping && !Carry.landing
                NumberAnimation { properties: "x,y"; duration: Theme.normal + 80; easing.type: Theme.easing }
            }
            moveDisplaced: Transition {
                id: pushed
                enabled: Theme.normal > 0 && !Backend.swapping && !Carry.landing
                NumberAnimation { properties: "x,y"; duration: Theme.normal + 80; easing.type: Theme.easing }
            }
            displaced: Transition {
                id: aside
                enabled: Theme.normal > 0 && !Backend.swapping && !Carry.landing
                NumberAnimation { properties: "x,y"; duration: Theme.normal + 80; easing.type: Theme.easing }
            }
            Connections {
                target: Backend
                function onLaid() { list.forceLayout() }
            }
            ScrollBar.vertical: Bar {}
            Behavior on contentY { enabled: false }

            Loader {
                active: Carry.active && Carry.slotList === list
                sourceComponent: Component { DropSpot { width: list.width; row: false } }
            }
        }

        Rectangle {
            id: pullMark
            readonly property real pull: col.tugs ? Math.max(0, list.originY - list.contentY) : 0
            z: 10
            width: 40
            height: 40
            radius: Theme.pill(height)
            color: Theme.ground
            border.width: 1
            border.color: Theme.hairline
            anchors.horizontalCenter: parent.horizontalCenter
            y: 8 + Math.min(pull, 72) * 0.25
            opacity: Math.min(1, pull / 28)
            scale: 0.7 + 0.3 * Math.min(1, pull / 72)
            visible: opacity > 0.02
            Tag { name: "lanepull:" + col.lane }
            Icon { anchors.centerIn: parent; name: "refresh"; size: 22; bg: Theme.ground; colour: list.pulled ? Theme.accent : Theme.faint; rotation: Math.min(1, pullMark.pull / 72) * 270 }
        }

        HollowCards { x: list.x; y: list.y; width: list.width; height: list.height; gap: list.spacing; from: col.lane; shown: list.hollow && col.fold < 0.5 }
    }

    Words {
        objectName: "lane-empty"
        visible: col.cards.count === 0 && Backend.boardKnown && opacity > 0 && Carry.slotList !== list
        opacity: 1 - col.fold
        anchors.horizontalCenter: parent.horizontalCenter
        y: head.height + 16
        text: Carry.active ? "Drop here" : Backend.laneMarks[col.lane].length ? "No cards with this mark" : "No cards"
        tone: "faint"
        size: Theme.small + 1
    }

    Rectangle {
        visible: list.contentHeight > list.height && !list.atYEnd
        objectName: "lane-fade"
        x: pit.x + 4
        width: pit.width - 8
        anchors.bottom: pit.bottom
        height: Theme.fit(36)
        gradient: Gradient {
            GradientStop { position: 0; color: Theme.tint(col.color, 0) }
            GradientStop { position: 0.9; color: col.color }
            GradientStop { position: 1; color: col.color }
        }
    }
}
