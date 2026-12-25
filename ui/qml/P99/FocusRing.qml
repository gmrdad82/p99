import QtQuick
import P99

Rectangle {
    id: ring
    property Item around: parent
    property bool shown: false
    property real gap: 2
    objectName: "focus-ring"
    x: -gap - border.width
    y: x
    width: around ? around.width - x * 2 : 0
    height: around ? around.height - y * 2 : 0
    visible: shown
    radius: (around && around.radius !== undefined ? around.radius : Theme.radiusControl) + gap + border.width
    color: "transparent"
    border.width: 2
    border.color: Theme.focus
}
