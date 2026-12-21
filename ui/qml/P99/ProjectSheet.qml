import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: sheet
    property bool showArchived: Backend.isArchived(Backend.project)
    property bool showForgotten: false
    readonly property bool atBottom: Nav.cls === "narrow"
    visible: Nav.projectSheet || panel.opacity > 0

    Rectangle {
        anchors.fill: parent
        color: Theme.scrim
        opacity: Nav.projectSheet ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
        MouseArea { anchors.fill: parent; enabled: Nav.projectSheet; objectName: "psheet:dim"; onClicked: Nav.projectSheet = false }
    }

    component Row99: Rectangle {
        id: row
        property string name: ""
        property string label: name.length ? name : "All projects"
        property int tint: -1
        property string count: ""
        property bool muted: false
        readonly property bool current: Backend.project === name
        x: 6
        width: list.width - 12
        height: 52
        radius: Theme.radiusSmall
        color: current || rowHover.hovered ? Theme.raised : "transparent"
        Row {
            x: Theme.gapLarge
            anchors.verticalCenter: parent.verticalCenter
            spacing: 12
            Item {
                width: 20
                height: 20
                anchors.verticalCenter: parent.verticalCenter
                Icon { visible: row.name === ""; name: "all"; colour: Theme.soft }
                Rectangle { visible: row.name !== ""; anchors.centerIn: parent; width: 12; height: 12; radius: 6; color: Theme.projectInk(row.tint) }
            }
            Words { text: row.label; strong: Backend.project === row.name; tone: row.muted ? "faint" : "ink"; size: Theme.medium; anchors.verticalCenter: parent.verticalCenter; width: Math.min(implicitWidth, list.width - 140) }
        }
        Words { anchors.right: parent.right; anchors.rightMargin: row.current ? Theme.gapLarge + 24 : Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; text: row.count; tone: "faint" }
        Icon { visible: row.current; objectName: "psheet-tick"; anchors.right: parent.right; anchors.rightMargin: 12; anchors.verticalCenter: parent.verticalCenter; name: "check"; size: 16; colour: Theme.accent; bg: row.color }
        HoverHandler { id: rowHover; cursorShape: Qt.PointingHandCursor }
        TapHandler { onTapped: { Nav.showProject(row.name); Nav.projectSheet = false } }
        Tag { name: "psheet:" + (row.name.length ? row.name : "all") }
    }

    MenuPanel { visible: !sheet.atBottom && panel.opacity > 0; x: panel.x; y: panel.y; width: panel.width; height: panel.height; opacity: panel.opacity }

    Rectangle {
        id: panel
        MouseArea { anchors.fill: parent; enabled: Nav.projectSheet }
        width: sheet.atBottom ? sheet.width : Math.min(420, sheet.width - 48)
        height: Math.min(sheet.height - Nav.safeTop - 40, list.height + 72 + (sheet.atBottom ? Nav.safeBottom : 12))
        x: (sheet.width - width) / 2
        y: sheet.atBottom ? (Nav.projectSheet ? sheet.height - height : sheet.height) : (sheet.height - height) / 2
        opacity: Nav.projectSheet ? 1 : 0
        radius: Theme.radiusLarge
        color: Theme.panel
        border.width: sheet.atBottom ? 0 : 1
        border.color: Theme.hairline
        Behavior on y { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
        Behavior on opacity { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }

        Rectangle { visible: sheet.atBottom; width: 36; height: 5; radius: 2.5; color: Theme.lifted; anchors.horizontalCenter: parent.horizontalCenter; y: 8 }
        Row {
            x: Theme.gapLarge
            y: 22
            spacing: 10
            SpaceBadge { size: 26; anchors.verticalCenter: parent.verticalCenter }
            Words { text: Backend.spaceInfo(Backend.space) ? Backend.spaceInfo(Backend.space).name : ""; strong: true; size: Theme.medium; anchors.verticalCenter: parent.verticalCenter }
            Words {
                visible: Backend.spaces.count > 1
                text: "Switch space"
                tone: "accent"
                size: Theme.small + 1
                anchors.verticalCenter: parent.verticalCenter
                TapHandler { onTapped: { Nav.projectSheet = false; Nav.spaceSheet = true } }
                Tag { name: "psheet:spaces" }
            }
        }

        Flickable {
            flickDeceleration: Theme.flickDeceleration
            maximumFlickVelocity: Theme.flickVelocity
            anchors.fill: parent
            anchors.topMargin: 60
            anchors.bottomMargin: sheet.atBottom ? Nav.safeBottom : 12
            contentHeight: list.height
            clip: true
            boundsBehavior: Flickable.StopAtBounds
            Column {
                id: list
                width: panel.width
                Row99 { name: ""; count: Backend.openCount() + " open" }
                Repeater {
                    model: Backend.projects
                    Row99 { required property var model; name: model.name; tint: model.tint; count: model.cards + " open" }
                }
                Rectangle {
                    visible: Backend.forgotten.count > 0
                    width: list.width
                    height: 48
                    color: "transparent"
                    Row {
                        x: Theme.gapLarge
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 12
                        Icon { name: "waiting"; colour: Theme.faint; anchors.verticalCenter: parent.verticalCenter }
                        Words { text: "Forgotten · " + Backend.forgotten.count; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
                        Icon { name: sheet.showForgotten ? "down" : "right"; size: 14; colour: Theme.faint; anchors.verticalCenter: parent.verticalCenter }
                    }
                    TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: sheet.showForgotten = !sheet.showForgotten }
                    Tag { name: "psheet:forgotten" }
                }
                Repeater {
                    model: sheet.showForgotten ? Backend.forgotten : null
                    Row99 { required property var model; name: model.name; tint: model.tint; muted: true }
                }
                Rectangle {
                    visible: Backend.archived.count > 0
                    width: list.width
                    height: 48
                    color: "transparent"
                    Row {
                        x: Theme.gapLarge
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 12
                        Icon { name: "archive"; colour: Theme.faint; anchors.verticalCenter: parent.verticalCenter }
                        Words { text: "Archived · " + Backend.archived.count; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
                        Icon { name: sheet.showArchived ? "down" : "right"; size: 14; colour: Theme.faint; anchors.verticalCenter: parent.verticalCenter }
                    }
                    TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: sheet.showArchived = !sheet.showArchived }
                    Tag { name: "psheet:archived" }
                }
                Repeater {
                    model: sheet.showArchived ? Backend.archived : null
                    Row99 { required property var model; name: model.name; tint: model.tint; muted: true }
                }
                Rectangle {
                    id: addRow
                    visible: Backend.canAddProject()
                    x: 6
                    width: list.width - 12
                    height: 52
                    radius: Theme.radiusSmall
                    color: addHover.hovered ? Theme.raised : "transparent"
                    Row {
                        x: Theme.gapLarge
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 12
                        Item {
                            width: 20
                            height: 20
                            anchors.verticalCenter: parent.verticalCenter
                            Icon { anchors.centerIn: parent; name: "plus"; colour: Theme.accent }
                        }
                        Words { text: "New project"; tone: "accent"; size: Theme.medium; anchors.verticalCenter: parent.verticalCenter }
                    }
                    HoverHandler { id: addHover; cursorShape: Qt.PointingHandCursor }
                    TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: { Nav.projectSheet = false; Nav.sheet = "project" } }
                    Tag { name: "psheet:newproject" }
                }
            }
        }
    }
}
