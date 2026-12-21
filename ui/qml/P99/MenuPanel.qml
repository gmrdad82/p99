import QtQuick
import QtQuick.Effects
import P99

Item {
    id: menuPanel
    property real radius: Theme.radiusLarge
    property color colour: Theme.panel
    property bool lifted: true
    Rectangle {
        visible: menuPanel.lifted && GraphicsInfo.api === GraphicsInfo.Software
        anchors.fill: parent
        anchors.margins: -1
        anchors.topMargin: 4
        z: -1
        radius: menuPanel.radius + 1
        color: Theme.shadow
    }
    Rectangle {
        anchors.fill: parent
        radius: menuPanel.radius
        color: menuPanel.colour
        border.width: 1
        border.color: Theme.hairline
        layer.enabled: menuPanel.lifted && GraphicsInfo.api !== GraphicsInfo.Software
        layer.effect: MultiEffect {
            shadowEnabled: true
            shadowColor: Theme.shadow
            shadowBlur: 0.7
            shadowVerticalOffset: 6
            autoPaddingEnabled: true
        }
    }
}
