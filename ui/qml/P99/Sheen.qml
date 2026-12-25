import QtQuick
import P99

Item {
    id: sheen
    property color ground: Theme.panel
    property real lead: 0
    property real sweep: 0
    readonly property real at: Math.max(0, Math.min(1, sweep * 1.5 - lead))

    objectName: "sheen"
    anchors.fill: parent
    clip: true
    visible: Backend.glows

    Rectangle {
        width: Math.max(80, sheen.width * 0.6)
        height: sheen.height
        x: -width + sheen.at * (sheen.width + width)
        gradient: Gradient {
            orientation: Gradient.Horizontal
            GradientStop { position: 0; color: Theme.tint(sheen.ground, 0) }
            GradientStop { position: 0.5; color: Theme.tint(sheen.ground, 0.78) }
            GradientStop { position: 1; color: Theme.tint(sheen.ground, 0) }
        }
    }

    SequentialAnimation on sweep {
        running: sheen.visible
        loops: Animation.Infinite
        NumberAnimation { from: 0; to: 1; duration: 1500; easing.type: Easing.InOutSine }
        PauseAnimation { duration: 220 }
    }
}
