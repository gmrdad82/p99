import QtQuick
import P99

Rectangle {
    id: rail
    width: Theme.iconRail
    color: Theme.rail

    Rectangle { anchors.right: parent.right; width: 1; height: parent.height; color: Theme.hairline }

    component Spot: Rectangle {
        id: spot
        property bool selected: false
        property string glyph: ""
        property string label: ""
        property int badge: 0
        property color tint: Theme.accent
        signal clicked()
        width: 44
        height: 44
        anchors.horizontalCenter: parent.horizontalCenter
        color: "transparent"
        Rectangle {
            visible: spot.label.length === 0
            objectName: "circle"
            anchors.centerIn: parent
            width: Theme.control + 2
            height: width
            radius: Theme.pill(height)
            color: spot.selected ? Theme.raised : "transparent"
        }
        Icon { visible: spot.glyph.length > 0; anchors.centerIn: parent; name: spot.glyph; size: 18; bg: spot.selected ? Theme.raised : Theme.panel; colour: spot.selected ? Theme.ink : Theme.soft }
        Rectangle {
            visible: spot.label.length > 0
            anchors.centerIn: parent
            objectName: "circle"
            width: Theme.control
            height: Theme.control
            radius: Theme.pill(height)
            color: Theme.tint(spot.tint, Theme.dark ? 0.28 : 0.16)
            border.width: spot.selected ? 2 : 0
            border.color: spot.tint
            Words { anchors.centerIn: parent; text: spot.label; strong: true; size: Theme.small; color: spot.tint }
        }
        Rectangle {
            visible: spot.badge > 0
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.margins: 4
            objectName: "circle"
            width: 16
            height: 16
            radius: Theme.pill(height)
            color: Theme.accent
            Words { anchors.centerIn: parent; text: spot.badge; size: 11; strong: true; color: Theme.accentInk }
        }
        TapHandler { onTapped: spot.clicked() }
    }

    Flickable {
        flickDeceleration: Theme.flickDeceleration
        maximumFlickVelocity: Theme.flickVelocity
        anchors.top: parent.top
        anchors.bottom: foot.top
        anchors.bottomMargin: 6
        width: parent.width
        contentHeight: spots.height + Theme.gapMedium
        clip: true
        boundsBehavior: Flickable.StopAtBounds

        Column {
            id: spots
            y: Theme.gapMedium + Nav.cornerTop
            width: parent.width
            spacing: 6

            Item {
                width: 44
                height: 44
                anchors.horizontalCenter: parent.horizontalCenter
                SpaceBadge { anchors.centerIn: parent; size: 36; all: Backend.allSpaces }
                TapHandler { onTapped: Nav.spaceSheet = !Nav.spaceSheet }
                Tag { name: "rail:space" }
            }
            Item { width: 1; height: 6 }
            Spot { glyph: "waiting"; badge: Backend.waiting.count; selected: Nav.view === "waiting"; onClicked: Nav.go("waiting"); Tag { name: "rail:waiting" } }
            Rectangle { width: 28; height: 1; color: Theme.hairline; anchors.horizontalCenter: parent.horizontalCenter }
            Spot { glyph: "all"; selected: Nav.view === "board" && Backend.project === ""; onClicked: Nav.showAll(); Tag { name: "rail:all" } }
            Repeater {
                model: Backend.allSpaces ? Backend.spaces : null
                Column {
                    id: group
                    required property var model
                    readonly property var rows: Backend.frontBySpace[group.model.slug] || []
                    visible: rows.length > 0
                    width: spots.width
                    spacing: 6
                    Item {
                        width: 44
                        height: 22
                        anchors.horizontalCenter: parent.horizontalCenter
                        SpaceBadge { anchors.centerIn: parent; space: group.model.slug; size: 18 }
                        Tag { name: "rail:space:" + group.model.slug }
                    }
                    Repeater {
                        model: group.rows
                        Spot {
                            required property var modelData
                            label: Backend.initials(modelData.name)
                            tint: Theme.projectInk(modelData.tint)
                            onClicked: Nav.showProjectIn(group.model.slug, modelData.name)
                            Tag { name: "rail:" + group.model.slug + "/" + modelData.name }
                        }
                    }
                }
            }
            Repeater {
                model: Backend.allSpaces ? null : Backend.projects
                Spot {
                    required property var model
                    label: Backend.initials(model.name)
                    tint: Theme.projectInk(model.tint)
                    selected: Nav.view === "board" && Backend.project === model.name
                    onClicked: Nav.showProject(model.name)
                    Tag { name: "rail:" + model.name }
                }
            }
            Spot {
                visible: Backend.canAddProject()
                glyph: "plus"
                onClicked: Nav.sheet = "project"
                Tag { name: "rail:newproject" }
            }
            Spot {
                visible: Backend.forgottenNow.count > 0
                glyph: "more"
                badge: 0
                onClicked: Nav.projectSheet = true
                Tag { name: "rail:forgotten" }
            }
            Spot {
                visible: Backend.archivedNow.count > 0
                glyph: "archive"
                selected: Backend.isArchived(Backend.project)
                onClicked: Nav.projectSheet = true
                Tag { name: "rail:archived" }
            }
        }
    }

    Column {
        id: foot
        anchors.bottom: parent.bottom
        anchors.bottomMargin: Theme.gapMedium
        width: parent.width
        spacing: 6
        Rectangle { width: 28; height: 1; color: Theme.hairline; anchors.horizontalCenter: parent.horizontalCenter }
        UpdateDot { compact: true; anchors.horizontalCenter: parent.horizontalCenter }
        Item {
            width: 44
            height: 44
            anchors.horizontalCenter: parent.horizontalCenter
            Rectangle {
                objectName: "circle"
                anchors.centerIn: parent
                width: Theme.control + 2
                height: width
                radius: Theme.pill(height)
                color: Nav.view === "me" ? Theme.raised : "transparent"
            }
            Avatar { anchors.centerIn: parent; who: Backend.me.username; name: Backend.me.name; size: 24 }
            TapHandler { onTapped: Nav.go("me") }
            Tag { name: "rail:me" }
        }
    }
}
