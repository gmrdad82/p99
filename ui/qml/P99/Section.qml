import QtQuick
import P99

Column {
    id: sec
    property string title: ""
    property bool spark: false
    property bool bare: false
    default property alias rows: box.data
    width: parent ? parent.width : 0
    spacing: 0
    topPadding: Theme.gapWide

    SparkWords { x: Nav.cls === "narrow" ? Theme.gapLarge : 4; said: sec.title; spark: sec.spark; caps: true; size: Theme.small - 1; strong: true; tone: "faint"; width: Math.min(implicitWidth, sec.width - x * 2); wrapMode: Text.WordWrap; height: Math.max(Theme.fit(28), implicitHeight) }
    Rectangle {
        width: parent.width
        height: box.height
        radius: Nav.cls === "narrow" ? 0 : Theme.radius
        color: sec.bare ? "transparent" : Theme.panel
        border.width: sec.bare || Nav.cls === "narrow" ? 0 : 1
        border.color: Theme.hairline
        Column { id: box; width: parent.width }
    }
}
