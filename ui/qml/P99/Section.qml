import QtQuick
import P99

Column {
    id: sec
    property string title: ""
    default property alias rows: box.data
    readonly property real side: Nav.cls === "narrow" ? Theme.gapMedium : 0
    width: parent ? parent.width : 0
    spacing: 0
    topPadding: Theme.gapWide

    SparkWords { x: Nav.cls === "narrow" ? Theme.gapLarge : 4; said: sec.title; spark: false; caps: true; size: Theme.small - 1; strong: true; tone: "faint"; width: Math.min(implicitWidth, sec.width - x * 2); wrapMode: Text.WordWrap; height: Math.max(Theme.fit(28), implicitHeight) }
    Rectangle {
        x: sec.side
        width: parent.width - x * 2
        height: box.height
        radius: Theme.radiusCard
        color: Theme.panel
        border.width: 1
        border.color: Theme.hairline
        Column { id: box; width: parent.width }
    }
}
