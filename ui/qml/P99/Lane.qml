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
    readonly property int shown: Math.max(cards.count, Backend.laneTotals[lane] || 0)
    readonly property bool empty: folds && shown === 0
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
    Accessible.name: Backend.laneLabels[lane] + ", " + shown + (shown === 1 ? " card" : " cards")
    radius: Theme.radiusLarge
    color: target ? Theme.tint(Theme.accent, Theme.dark ? 0.12 : 0.07) : Theme.lane
    border.width: target ? 1.5 : 0
    border.color: Theme.tint(Theme.accent, 0.5)
    Tag { name: "lane:" + col.variant + ":" + col.lane }

    Item {
        id: head
        x: Theme.gapMedium
        width: Math.max(parent.width, Theme.laneMin) - Theme.gapMedium * 2
        height: 44
        opacity: 1 - col.fold
        enabled: col.fold < 0.5
        Row {
            id: title
            anchors.verticalCenter: parent.verticalCenter
            spacing: 8
            Words { text: Backend.laneLabels[col.lane]; strong: true; anchors.verticalCenter: parent.verticalCenter }
            Pill { objectName: "lane-count"; readonly property int n: Math.max(col.cards.count, Backend.laneTotals[col.lane] || 0); text: Theme.short(n); Accessible.name: n; anchors.verticalCenter: parent.verticalCenter }
        }
        DonePeriod {
            id: period
            objectName: "lane-period"
            visible: col.lane === 5
            width: Math.max(0, Math.min(implicitWidth, head.width - title.width - Theme.gap))
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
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
        Pill {
            objectName: "ribbon-count"
            x: (Theme.ribbon - width) / 2
            y: (head.height - height) / 2
            width: Math.min(implicitWidth, Theme.ribbon - 8)
            height: implicitHeight
            text: Theme.short(col.shown)
            Accessible.name: col.shown
        }
        Words {
            objectName: "ribbon-name"
            text: Backend.laneLabels[col.lane]
            strong: true
            rotation: 90
            transformOrigin: Item.TopLeft
            x: (Theme.ribbon + height) / 2
            y: head.height
            width: Math.min(implicitWidth, Math.max(0, col.height - head.height - Theme.gapMedium))
        }
        TapHandler {
            enabled: col.fold === 1
            onTapped: col.open()
        }
    }

    ListView {
        flickDeceleration: Theme.flickDeceleration
        maximumFlickVelocity: Theme.flickVelocity
        id: list
        anchors.top: head.bottom
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.bottom: parent.bottom
        anchors.leftMargin: 8
        anchors.rightMargin: 8
        clip: true
        spacing: 8
        bottomMargin: 8
        reuseItems: true
        cacheBuffer: 400
        boundsBehavior: Flickable.StopAtBounds
        model: col.cards
        Tag { name: "lanelist:" + col.variant + ":" + col.lane }
        delegate: CardTile {
            required property var model
            width: ListView.view.width
            card: model
            laneIndex: col.lane
            ListView.onReused: reuse()
            ListView.onPooled: pool()
        }
        add: Transition { enabled: Theme.normal > 0; NumberAnimation { property: "enter"; from: 0; to: 1; duration: Theme.normal + 80; easing.type: Theme.easing } }
        remove: Transition { enabled: Theme.normal > 0; NumberAnimation { property: "enter"; to: 0; duration: Theme.normal; easing.type: Theme.easing } }
        move: Transition { enabled: Theme.normal > 0; NumberAnimation { properties: "x,y"; duration: Theme.normal + 80; easing.type: Theme.easing } }
        moveDisplaced: Transition { enabled: Theme.normal > 0; NumberAnimation { properties: "x,y"; duration: Theme.normal + 80; easing.type: Theme.easing } }
        displaced: Transition {
            enabled: Theme.normal > 0
            NumberAnimation { properties: "x,y"; duration: Theme.normal + 80; easing.type: Theme.easing }
            NumberAnimation { property: "enter"; to: 1; duration: Theme.normal; easing.type: Theme.easing }
        }
        function relay() {
            const was = spacing
            spacing = was + 1
            spacing = was
        }
        ScrollBar.vertical: Bar {}
        Behavior on contentY { enabled: false }

        Rectangle {
            visible: col.target && Carry.targetList === list
            x: 2
            width: list.width - 4
            height: 3
            radius: 1.5
            y: Math.max(0, Math.min(list.height - 3, Carry.lineY - 1.5))
            color: Theme.accent
        }
    }

    Words {
        visible: col.cards.count === 0 && opacity > 0
        opacity: 1 - col.fold
        anchors.horizontalCenter: parent.horizontalCenter
        y: head.height + 16
        text: Carry.active ? "Drop here" : "No cards"
        tone: "faint"
        size: Theme.small + 1
    }

    Rectangle {
        visible: list.contentHeight > list.height && !list.atYEnd
        anchors.left: list.left
        anchors.right: list.right
        anchors.bottom: list.bottom
        height: 36
        gradient: Gradient {
            GradientStop { position: 0; color: Theme.tint(col.color, 0) }
            GradientStop { position: 1; color: col.color }
        }
    }
}
