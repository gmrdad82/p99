import QtQuick
import P99

Rectangle {
    id: bar
    height: Theme.fit(56) + Nav.safeTop
    color: Theme.panel

    Rectangle { anchors.bottom: parent.bottom; width: parent.width; height: 1; color: Theme.hairline; visible: Nav.view !== "board" }

    Item {
        y: Nav.safeTop
        x: Nav.cornerLeft
        width: parent.width - Nav.cornerLeft
        height: Theme.fit(56)

        Rectangle {
            visible: Nav.view === "board"
            x: 6
            anchors.verticalCenter: parent.verticalCenter
            width: Math.min(pick.width + 28, parent.width - 110 - (samplePill.visible ? samplePill.width + 10 : 0))
            height: Theme.fit(48)
            radius: Theme.radius
            color: pickTap.pressed ? Theme.raised : "transparent"
            clip: true
            Row {
                id: pick
                x: 12
                anchors.verticalCenter: parent.verticalCenter
                spacing: 10
                SpaceBadge { visible: !Backend.allSpaces; size: 30; anchors.verticalCenter: parent.verticalCenter }
                SpaceFan { visible: Backend.allSpaces; size: 30; ring: pickTap.pressed ? Theme.raised : Theme.panel; anchors.verticalCenter: parent.verticalCenter }
                Column {
                    anchors.verticalCenter: parent.verticalCenter
                    Words { objectName: "narrow-figures"; text: Backend.figuresLine; Accessible.name: Backend.figuresSaid; size: Theme.small; width: Math.min(implicitWidth, bar.width - Nav.cornerLeft - 180 - (samplePill.visible ? samplePill.width + 10 : 0)); fontSizeMode: Text.HorizontalFit; minimumPixelSize: Math.min(size, 14); tone: "faint" }
                    Row {
                        spacing: 6
                        Rectangle { visible: Backend.project.length > 0; width: 10; height: 10; radius: 5; color: Theme.projectInk(Backend.projectInfo(Backend.project) ? Backend.projectInfo(Backend.project).tint : -1); anchors.verticalCenter: parent.verticalCenter }
                        Words { text: Backend.allSpaces ? "All spaces" : Backend.project.length ? Backend.project : "All projects"; size: Theme.large - 2; strong: true; width: Math.min(implicitWidth, bar.width - 190) }
                        Icon { name: "down"; size: 16; colour: Theme.soft; anchors.verticalCenter: parent.verticalCenter }
                    }
                }
            }
            TapHandler { id: pickTap; onTapped: Nav.projectSheet = true }
            Tag { name: "ntitle:pick" }
        }
        InviteCount { where: "title"; shown: Nav.view === "board"; x: 36; y: 5 }

        SparkWords {
            visible: Nav.view !== "board"
            x: Theme.gapLarge
            anchors.verticalCenter: parent.verticalCenter
            said: Nav.view === "waiting" ? "Waiting on you" : Nav.view === "search" ? "Search" : Nav.view === "newspace" ? "New space" : Nav.view === "claude" ? "What Claude did" : Nav.view === "licences" ? "Licences" : "Settings"
            spark: Nav.view === "claude"
            Tag { name: "ntitle:view" }
            size: Theme.large
            strong: true
        }

        Row {
            anchors.right: parent.right
            anchors.rightMargin: Theme.gapLarge
            anchors.verticalCenter: parent.verticalCenter
            spacing: 10
            SamplePill { id: samplePill; anchors.verticalCenter: parent.verticalCenter }
            Item {
                visible: Nav.view === "board"
                width: 44
                height: 44
                anchors.verticalCenter: parent.verticalCenter
                Rectangle {
                    objectName: "circle"
                    anchors.centerIn: parent
                    width: Theme.knob
                    height: Theme.knob
                    radius: Theme.pill(height)
                    color: Backend.mark.length ? Theme.tint(Theme.accent, 0.14) : "transparent"
                    border.width: 1
                    border.color: Backend.mark.length ? Theme.tint(Theme.accent, 0.5) : Theme.hairline
                    Icon { visible: !Backend.mark.length; anchors.centerIn: parent; name: "check"; size: 16; colour: Theme.faint }
                    Mark { objectName: "ntitle-mark"; anchors.centerIn: parent; value: Backend.mark; size: 18 }
                }
                TapHandler { onTapped: Nav.sheet = "filters" }
                Tag { name: "ntitle:filters" }
            }
            Item {
                visible: Nav.view === "board"
                width: 44
                height: 44
                anchors.verticalCenter: parent.verticalCenter
                Avatar { anchors.centerIn: parent; who: Backend.me.username; name: Backend.me.name; size: Theme.knob }
                TapHandler { onTapped: Nav.go("me") }
            }
        }
    }
}
