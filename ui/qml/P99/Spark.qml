import QtQuick
import P99

Image {
    property real size: 14
    width: size
    height: size
    source: "marks/claude-code.svg"
    sourceSize: Qt.size(Math.ceil(size * Screen.devicePixelRatio), Math.ceil(size * Screen.devicePixelRatio))
    smooth: true
    fillMode: Image.PreserveAspectFit
}
