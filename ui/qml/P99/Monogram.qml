import QtQuick
import P99

Rectangle {
    id: m
    property string text: ""
    property bool square: false
    property real size: 28
    property int textSize: Math.max(9, Math.round(size * 0.4))
    property color ink: "#ffffff"
    property bool letters: true
    width: size
    height: size
    radius: square ? Theme.spaceRadius(width) : Theme.pill(width)
    InkCentred { id: label; objectName: "letter"; visible: m.letters && m.text.length > 0; text: m.text; strong: true; size: m.textSize; color: m.ink }
}
