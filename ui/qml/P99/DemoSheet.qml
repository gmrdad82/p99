import QtQuick
import P99

Item {
    id: sheet
    visible: Nav.demoSheet

    Rectangle {
        anchors.fill: parent
        color: Theme.scrim
        MouseArea { anchors.fill: parent; onClicked: Nav.demoSheet = false }
    }

    Rectangle {
        id: panel
        objectName: "sample:sheet"
        readonly property bool narrow: Nav.cls === "narrow"
        width: narrow ? parent.width - Nav.safeLeft - Nav.safeRight : Math.min(parent.width - 48, 440)
        height: body.implicitHeight + Theme.gapWide * 2 + (narrow ? Nav.safeBottom : 0)
        x: (parent.width - width) / 2 + (narrow ? (Nav.safeLeft - Nav.safeRight) / 2 : 0)
        y: narrow ? parent.height - height : (parent.height - height) / 2
        radius: Theme.radiusLarge
        bottomLeftRadius: narrow ? 0 : radius
        bottomRightRadius: narrow ? 0 : radius
        color: Theme.panel
        border.width: 1
        border.color: Theme.hairline
        MouseArea { anchors.fill: parent }

        Column {
            id: body
            x: Theme.gapWide
            y: Theme.gapWide
            width: panel.width - Theme.gapWide * 2
            spacing: Theme.gapMedium
            Words { text: "Sample data"; strong: true; size: Theme.large }
            Words {
                width: parent.width
                text: Backend.demoNote
                tone: "soft"
                wrapMode: Text.Wrap
                Tag { name: "sample:said" }
            }
            Item { width: 1; height: 2 }
            Btn {
                width: parent.width
                visible: !Backend.ownSpaces
                look: "primary"
                text: "Sign in"
                onClicked: Backend.leaveDemo("door")
                Tag { name: "sample:signin" }
            }
            Btn {
                width: parent.width
                text: "Reset sample data"
                onClicked: Backend.resetDemo()
                Tag { name: "sample:reset" }
            }
            Btn {
                width: parent.width
                look: Backend.ownSpaces ? "primary" : "ghost"
                text: Backend.ownSpaces ? "Back to your spaces" : "Leave sample data"
                onClicked: Backend.leaveDemo("")
                Tag { name: "sample:leave" }
            }
        }
    }
}
