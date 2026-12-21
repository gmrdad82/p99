import QtQuick
import QtQuick.Controls.Basic
import P99

Switch {
    id: s
    implicitHeight: Math.max(Theme.reach(Theme.control), implicitContentHeight + topPadding + bottomPadding)
    indicator: Rectangle {
        implicitWidth: 42
        implicitHeight: 24
        x: s.width - width
        anchors.verticalCenter: parent.verticalCenter
        objectName: "pill"
        radius: Theme.pill(height)
        color: s.checked ? Theme.accent : Theme.lifted
        Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
        Rectangle {
            width: 18
            height: 18
            objectName: "circle"
            radius: Theme.pill(height)
            y: 3
            x: s.checked ? parent.width - width - 3 : 3
            color: Theme.dark && !s.checked ? Theme.soft : "#ffffff"
            Behavior on x { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
        }
    }
    contentItem: Words { text: s.text; rightPadding: 56; wrapMode: Text.Wrap }
}
