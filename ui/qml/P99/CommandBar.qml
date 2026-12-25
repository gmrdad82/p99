import QtQuick
import P99

Rectangle {
    id: bar
    property bool active: true
    property string tag: "command-bar"
    readonly property bool shown: active && Backend.desktop && Backend.commandOffer && Backend.updateStaged.length === 0
    height: shown ? Theme.fit(52) : 0
    visible: height > 0
    clip: true
    color: Theme.work
    Behavior on height { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
    Rectangle { anchors.bottom: parent.bottom; width: parent.width; height: 1; color: Theme.hairline }
    Tag { name: bar.tag }

    readonly property bool adding: Backend.commandAdd !== null

    SparkWords {
        id: say
        x: Theme.gapLarge
        anchors.verticalCenter: parent.verticalCenter
        width: bar.adding ? Math.min(460, parent.width * 0.45) : parent.width - x - later.width - install.width - Theme.gapLarge * 3
        elide: Text.ElideRight
        size: Theme.small + 1
        tone: "ink"
        Tag { name: "command:say" }
        said: bar.adding ? "Your shell does not search ~/.local/bin yet. Add this line to " + Backend.commandAdd.file + ":" : Backend.commandAction === "update" ? Backend.commandSaid + ". Update it and its skill" : "Install the p99 command and its skill for your agents"
    }

    TextInput {
        visible: bar.adding
        anchors.left: say.right
        anchors.leftMargin: Theme.gap
        anchors.right: later.left
        anchors.rightMargin: Theme.gap
        anchors.verticalCenter: parent.verticalCenter
        readOnly: true
        selectByMouse: true
        clip: true
        text: bar.adding ? Backend.commandAdd.line : ""
        color: Theme.ink
        selectionColor: Theme.tint(Theme.accent, 0.4)
        font.family: Theme.mono
        font.pixelSize: Theme.small + 1
        Tag { name: "command:line" }
    }

    Btn {
        id: later
        anchors.right: install.left
        anchors.rightMargin: Theme.gap
        anchors.verticalCenter: parent.verticalCenter
        look: "plain"
        text: bar.adding ? "Done" : "Not now"
        enabled: !Backend.commandBusy
        onClicked: Backend.dismissCommand()
        Tag { name: "command:later" }
    }

    Btn {
        id: install
        visible: !bar.adding
        width: visible ? implicitWidth : 0
        anchors.right: parent.right
        anchors.rightMargin: Theme.gapLarge
        anchors.verticalCenter: parent.verticalCenter
        look: "primary"
        text: Backend.commandAction === "update" ? "Update" : "Install"
        busy: Backend.commandBusy
        onClicked: track(Backend.installCommand())
        Tag { name: "command:install" }
    }
}
