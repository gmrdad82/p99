import QtQuick
import QtQuick.Effects
import P99

Item {
    id: picture
    property string source: ""
    property real size: 24
    property real corner: Theme.pill(size)
    property string faceName: "picture"
    readonly property bool masked: GraphicsInfo.api !== GraphicsInfo.Software
    readonly property bool ready: source.length > 0 && face.status === Image.Ready
    readonly property bool broken: source.length > 0 && face.status === Image.Error
    width: size
    height: size

    Image {
        id: face
        objectName: picture.faceName
        anchors.fill: parent
        visible: picture.source.length > 0 && !picture.masked
        source: picture.source
        sourceSize: Qt.size(Math.ceil(picture.size * Screen.devicePixelRatio), Math.ceil(picture.size * Screen.devicePixelRatio))
        asynchronous: true
        cache: true
        smooth: true
        mipmap: false
        fillMode: Image.PreserveAspectCrop
    }

    MultiEffect {
        anchors.fill: parent
        visible: picture.masked && picture.ready
        source: face
        maskEnabled: true
        maskSource: shape
        maskThresholdMin: 0.5
        maskSpreadAtMin: 1.0
    }

    Item {
        id: shape
        width: picture.size
        height: picture.size
        visible: false
        layer.enabled: picture.masked
        layer.smooth: true
        Rectangle { anchors.fill: parent; radius: picture.corner; color: "black" }
    }
}
