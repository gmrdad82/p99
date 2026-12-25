import QtQuick

Image {
    property real size: 64
    width: size
    height: size
    source: "marks/p99-icon-round.png"
    sourceSize: Qt.size(Math.ceil(size * Screen.devicePixelRatio), Math.ceil(size * Screen.devicePixelRatio))
    smooth: true
    fillMode: Image.PreserveAspectFit
}
