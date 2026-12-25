import QtQuick
import QtQuick.Controls.Basic
import P99

Switch {
    id: s
    property string detail: ""
    readonly property alias label: label
    padding: 0
    topPadding: Theme.gap
    bottomPadding: Theme.gap
    implicitHeight: Math.max(Theme.reach(Theme.control), implicitContentHeight + topPadding + bottomPadding)
    indicator: Rectangle {
        implicitWidth: 42
        implicitHeight: 24
        x: s.width - width
        anchors.verticalCenter: parent.verticalCenter
        objectName: "pill"
        radius: Theme.pill(height)
        color: s.checked ? Theme.accent : Theme.lifted
        border.width: s.checked ? 0 : 1
        border.color: Theme.edge
        FocusRing { shown: s.visualFocus }
        Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
        Rectangle {
            width: 18
            height: 18
            objectName: "circle"
            radius: Theme.pill(height)
            y: 3
            x: s.checked ? parent.width - width - 3 : 3
            color: s.checked ? Theme.accentInk : Theme.faint
            Behavior on x { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
            Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
        }
    }
    contentItem: Item {
        implicitWidth: words.implicitWidth
        implicitHeight: words.implicitHeight
        Column {
            id: words
            width: parent.width
            anchors.verticalCenter: parent.verticalCenter
            spacing: 2
            Words { id: label; text: s.text; width: parent.width; rightPadding: 56; wrapMode: Text.Wrap }
            Words { visible: s.detail.length > 0; text: s.detail; width: parent.width; rightPadding: 56; size: Theme.small; tone: "faint"; wrapMode: Text.Wrap }
        }
    }
}
