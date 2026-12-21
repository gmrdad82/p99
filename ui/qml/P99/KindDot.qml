import QtQuick
import P99

Rectangle {
    id: k
    property string kind: "task"
    property real size: 16
    width: size
    height: size
    objectName: "circle"
    radius: Theme.pill(height)
    color: Theme.kind(kind)
    InkCentred {
        objectName: "letter"
        text: Theme.kindLetters[k.kind] || "?"
        size: Math.round(k.size * 0.62)
        font.weight: Font.Bold
        color: Theme.dark ? "#131417" : "#ffffff"
    }
}
