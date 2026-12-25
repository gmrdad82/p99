import QtQuick
import QtQuick.Controls.Basic
import P99

AbstractButton {
    id: c
    property string kind: ""
    property string mark: ""
    property string aria: text
    property int count: -1
    property bool selected: false
    readonly property int face: Theme.chip
    readonly property real shown: Math.max(face, row.implicitWidth + Theme.chipPad * 2)
    implicitHeight: Theme.reach(face)
    implicitWidth: Math.max(Theme.reach(face), shown)
    hoverEnabled: true
    Accessible.name: aria

    background: Rectangle {
        objectName: "pill"
        anchors.centerIn: parent
        width: c.shown
        height: c.face
        radius: Theme.corner(Theme.radiusChip, height)
        color: c.selected ? Theme.toneGround("accent") : c.hovered ? Theme.raised : "transparent"
        border.width: 1
        border.color: c.selected ? Theme.accent : Theme.edge
        FocusRing { shown: c.visualFocus }
        Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
    }

    contentItem: Item {
        Row {
            id: row
            anchors.centerIn: parent
            spacing: 5
            KindDot { visible: c.kind.length > 0; kind: c.kind; size: Theme.glyph(14); anchors.verticalCenter: parent.verticalCenter }
            Mark { objectName: "chip-mark"; value: c.mark; size: Theme.glyph(18); anchors.verticalCenter: parent.verticalCenter }
            Words { objectName: "chip-text"; visible: c.text.length > 0; text: c.text; size: Theme.chipText; font.weight: Font.DemiBold; color: c.selected ? Theme.accent : Theme.soft; anchors.verticalCenter: parent.verticalCenter }
            Words { visible: c.count >= 0; text: Theme.short(c.count); Accessible.name: c.count; numbers: true; size: Theme.chipText - 1; color: c.selected ? Theme.accent : Theme.faint; anchors.verticalCenter: parent.verticalCenter }
        }
    }
}
