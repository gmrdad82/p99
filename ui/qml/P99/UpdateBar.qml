import QtQuick
import P99

Rectangle {
    id: bar
    readonly property bool shown: Backend.desktop && Backend.updateStaged.length > 0
    height: shown ? Theme.fit(52) : 0
    visible: height > 0
    clip: true
    color: Theme.tint(Theme.accent, Theme.dark ? 0.16 : 0.08)
    Behavior on height { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
    Tag { name: "update-bar" }

    Words {
        x: Theme.gapLarge
        anchors.verticalCenter: parent.verticalCenter
        width: parent.width - x - restart.width - Theme.gapLarge * 2
        elide: Text.ElideRight
        size: Theme.small + 1
        tone: "soft"
        text: "P99 " + Backend.updateStaged + " is ready."
    }

    Btn {
        id: restart
        anchors.right: parent.right
        anchors.rightMargin: Theme.gapLarge
        anchors.verticalCenter: parent.verticalCenter
        look: "primary"
        text: "Restart to update"
        onClicked: track(Backend.restartToUpdate())
        Tag { name: "update:restart" }
    }
}
