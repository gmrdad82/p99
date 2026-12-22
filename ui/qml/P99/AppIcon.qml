import QtQuick
import QtQuick.Effects

Item {
    id: appIcon
    property real size: 64
    readonly property bool masked: GraphicsInfo.api !== GraphicsInfo.Software
    width: size
    height: size

    Image {
        id: face
        anchors.fill: parent
        visible: !appIcon.masked
        source: "marks/p99-icon.png"
        sourceSize: Qt.size(Math.ceil(appIcon.size * Screen.devicePixelRatio), Math.ceil(appIcon.size * Screen.devicePixelRatio))
        smooth: true
        fillMode: Image.PreserveAspectFit
    }

    MultiEffect {
        anchors.fill: parent
        visible: appIcon.masked && face.status === Image.Ready
        source: face
        maskEnabled: true
        maskSource: shape
        maskThresholdMin: 0.5
        maskSpreadAtMin: 1.0
    }

    Item {
        id: shape
        anchors.fill: parent
        visible: false
        layer.enabled: true
        layer.smooth: true
        Rectangle { anchors.fill: parent; radius: appIcon.size * 0.225; color: "black" }
    }
}
