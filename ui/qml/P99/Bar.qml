import QtQuick
import QtQuick.Controls.Basic
import P99

ScrollBar {
    id: bar
    contentItem: Rectangle {
        implicitWidth: 6
        implicitHeight: 6
        radius: 3
        color: bar.pressed ? Theme.faint : Theme.lifted
        objectName: "thumb"
        opacity: bar.size < 1 && (bar.active || bar.hovered) ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
    }
    background: Item {}
}
