import QtQuick
import P99

Rectangle {
    id: mark
    property string value: ""
    property real size: 20
    property color ring: Theme.faint
    readonly property bool none: value === "none"
    visible: value.length > 0
    width: size
    height: size
    objectName: "circle"
    radius: Theme.pill(height)
    color: none ? "transparent" : Theme.tint(value === "check" ? Theme.good : Theme.bad, Theme.dark ? 0.22 : 0.14)
    border.width: none ? Math.max(1.5, size * 0.09) : 0
    border.color: mark.ring
    Icon {
        visible: !mark.none
        anchors.centerIn: parent
        name: mark.value === "check" ? "check" : "cross"
        size: mark.size * 0.72
        colour: mark.value === "check" ? Theme.good : Theme.bad
    }
}
