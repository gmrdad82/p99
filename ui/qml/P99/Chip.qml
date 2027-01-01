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
    property bool filled: false
    readonly property color lit: filled ? Theme.accentInk : Theme.accent
    readonly property int face: Theme.chip
    readonly property bool circle: !text.length && count < 0
    readonly property real shown: circle ? face : Math.max(face, row.implicitWidth + Theme.chipPad * 2)
    implicitHeight: Theme.reach(face)
    implicitWidth: Math.max(Theme.reach(face), shown)
    hoverEnabled: true
    Accessible.name: aria

    background: Rectangle {
        objectName: "pill"
        anchors.centerIn: parent
        width: c.shown
        height: c.face
        radius: Theme.pill(height)
        color: c.selected ? c.filled ? Theme.accent : Theme.toneGround("accent") : c.hovered ? Theme.raised : "transparent"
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
            KindDot { objectName: "chip-kind"; visible: c.kind.length > 0; kind: c.kind; size: Theme.glyph(16); anchors.verticalCenter: parent.verticalCenter }
            Mark {
                id: sign
                objectName: "chip-mark"
                value: c.mark
                size: c.circle ? Theme.centred(Theme.glyph(18), c.face) : Theme.glyph(18)
                ring: c.filled && c.selected ? Theme.ink : Theme.faint
                anchors.verticalCenter: parent.verticalCenter
                Rectangle { visible: c.filled && c.selected; z: -1; anchors.fill: parent; radius: Theme.pill(width); color: Theme.panel }
            }
            Words { objectName: "chip-text"; visible: c.text.length > 0; text: c.text; size: Theme.chipText; font.weight: Font.DemiBold; color: c.selected ? c.lit : Theme.soft; anchors.verticalCenter: parent.verticalCenter }
            Words { visible: c.count >= 0; text: Theme.short(c.count); Accessible.name: c.count; numbers: true; size: Theme.chipText - 1; color: c.selected ? c.lit : Theme.faint; anchors.verticalCenter: parent.verticalCenter }
        }
    }
}
