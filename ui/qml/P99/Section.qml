import QtQuick
import P99

Column {
    id: sec
    property string title: ""
    default property alias rows: box.data
    width: parent ? parent.width : 0
    spacing: 0
    topPadding: Theme.gapWide

    Words { x: Nav.cls === "narrow" ? Theme.gapLarge : 4; text: sec.title; caps: true; size: Theme.small - 1; strong: true; tone: "faint"; height: 28 }
    Rectangle {
        width: parent.width
        height: box.height
        radius: Nav.cls === "narrow" ? 0 : Theme.radius
        color: Theme.panel
        border.width: Nav.cls === "narrow" ? 0 : 1
        border.color: Theme.hairline
        Column { id: box; width: parent.width }
    }
}
