import QtQuick
import QtQuick.Controls.Basic
import P99

Button {
    id: b
    property string look: "plain"
    property string glyph: ""
    property string mark: ""
    property bool round: false
    readonly property bool circle: round || !text.length
    property int face: (look === "primary" || look === "danger") && !circle ? Theme.controlLarge : Theme.control

    implicitHeight: Theme.reach(face)
    implicitWidth: circle ? Theme.reach(face) : Math.max(implicitHeight, row.implicitWidth + leftPadding + rightPadding)
    leftPadding: circle ? 0 : Math.round(face * 0.43)
    rightPadding: circle ? 0 : Math.round(face * 0.43)
    focusPolicy: Qt.TabFocus
    hoverEnabled: true

    property color fore: look === "primary" || look === "danger" ? Theme.accentInk : look === "ghost" ? Theme.soft : Theme.ink

    contentItem: Item {
        implicitWidth: row.implicitWidth
        implicitHeight: row.implicitHeight
        Row {
            id: row
            anchors.centerIn: parent
            spacing: 6
            Mark { objectName: "btn-mark"; value: b.mark; size: 18; anchors.verticalCenter: parent.verticalCenter }
            Icon { visible: b.glyph.length > 0; name: b.glyph; colour: b.fore; size: b.face > Theme.control + 2 ? 18 : 16; anchors.verticalCenter: parent.verticalCenter }
            Words { visible: b.text.length > 0; text: b.text; color: b.fore; strong: true; size: b.face > Theme.control + 2 ? Theme.body : Theme.controlText; anchors.verticalCenter: parent.verticalCenter }
        }
    }

    background: Rectangle {
        objectName: Theme.shape(b.circle ? "circle" : "pill", b.face)
        anchors.centerIn: parent
        width: b.circle ? b.face : parent.width
        height: b.face
        radius: Theme.pill(height)
        color: b.look === "primary" ? (b.down ? Qt.darker(Theme.accent, 1.12) : b.hovered ? Qt.lighter(Theme.accent, 1.06) : Theme.accent)
             : b.look === "danger" ? (b.down ? Qt.darker(Theme.bad, 1.12) : b.hovered ? Qt.lighter(Theme.bad, 1.06) : Theme.bad)
             : b.look === "plain" ? (b.down ? Theme.lifted : Theme.raised)
             : (b.down ? Theme.raised : b.hovered ? Theme.tint(Theme.raised, 0.7) : "transparent")
        border.width: b.look === "plain" ? 1 : 0
        border.color: Theme.hairline
        Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
    }
}
