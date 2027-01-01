import QtQuick
import QtQuick.Effects
import P99

Rectangle {
    id: floater
    property bool shown: false
    property real room: 480
    radius: Math.min(Theme.pill(height), Theme.radiusBlunt)
    border.width: 1
    border.color: Theme.hairline
    opacity: shown ? 1 : 0
    visible: opacity > 0
    enabled: shown
    anchors.horizontalCenter: parent ? parent.horizontalCenter : undefined
    Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
    RectangularShadow { anchors.fill: parent; z: -1; radius: floater.radius; blur: 20; offset.y: 4; color: Theme.shadow }
}
