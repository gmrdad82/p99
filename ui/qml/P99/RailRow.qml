import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: r
    property string glyph: ""
    property string text: ""
    property string count: ""
    property string note: ""
    property bool selected: false
    property bool ringed: false
    property bool chooses: false
    property bool urgent: false
    property bool muted: false
    property string space: Backend.space
    property int tint: -1
    readonly property int face: Theme.controlLarge
    signal clicked()

    height: Theme.reach(face)
    Accessible.role: Accessible.Button
    Accessible.name: r.text
    Accessible.description: r.count.length ? r.count : r.note
    Accessible.checkable: r.chooses
    Accessible.checked: r.chooses && r.selected
    Accessible.onPressAction: r.clicked()
    activeFocusOnTab: r.chooses && !Theme.touch
    Keys.enabled: r.chooses
    Keys.onPressed: e => {
        if (e.key === Qt.Key_Space || e.key === Qt.Key_Return || e.key === Qt.Key_Enter) {
            e.accepted = true
            r.clicked()
        }
    }

    Rectangle {
        objectName: Theme.shape("pill", r.face)
        anchors.centerIn: parent
        width: parent.width
        height: r.face
        radius: Theme.corner(Theme.radiusControl, height)
        color: r.selected ? (r.ringed ? Theme.tint(Theme.accent, 0.15) : Theme.lifted) : hover.hovered ? Theme.tint(Theme.raised, 0.6) : "transparent"
        border.width: r.selected && r.ringed ? 1 : 0
        border.color: Theme.tint(Theme.accent, 0.45)
        FocusRing { shown: r.activeFocus; gap: -2 }
        Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
    }

    Row {
        anchors.left: parent.left
        anchors.leftMargin: 14
        anchors.verticalCenter: parent.verticalCenter
        spacing: 10
        Item {
            width: 18
            height: 18
            anchors.verticalCenter: parent.verticalCenter
            Icon { visible: r.glyph.length > 0; name: r.glyph; size: 18; colour: r.selected && r.ringed ? Theme.accent : r.selected ? Theme.ink : r.muted ? Theme.faint : Theme.soft; bg: r.selected ? Theme.lifted : Theme.rail }
            ProjectMark { visible: r.glyph.length === 0; anchors.centerIn: parent; dotName: "rail-dot"; project: r.glyph.length ? "" : r.text; space: r.space; tint: r.tint; dot: 10 }
        }
        Words {
            id: nameWords
            text: r.text
            size: Theme.controlText + 1
            strong: r.selected || r.urgent
            tone: r.selected ? "ink" : r.muted ? "faint" : "soft"
            width: Math.min(implicitWidth, r.width - 42 - 14 - (countWords.visible ? countWords.width + 8 : badge.visible ? badge.width + 8 : noteWords.visible ? noteWords.width + 8 : 0))
            anchors.verticalCenter: parent.verticalCenter
        }
    }

    Words {
        id: noteWords
        visible: r.note.length > 0 && r.count.length === 0
        anchors.right: parent.right
        anchors.rightMargin: 14
        anchors.verticalCenter: parent.verticalCenter
        width: Math.min(implicitWidth, r.width * 0.4)
        text: r.note
        size: Theme.small
        tone: "faint"
    }

    readonly property string said: /^[0-9]+$/.test(r.count) ? Theme.short(Number(r.count)) : r.count

    Words {
        id: countWords
        visible: r.count.length > 0 && !r.urgent
        anchors.right: parent.right
        anchors.rightMargin: 14
        anchors.verticalCenter: parent.verticalCenter
        text: r.said
        Accessible.name: r.count
        numbers: true
        size: Theme.small + 1
        tone: r.selected ? "soft" : "faint"
    }

    Pill {
        id: badge
        visible: r.count.length > 0 && r.urgent
        anchors.right: parent.right
        anchors.rightMargin: 8
        anchors.verticalCenter: parent.verticalCenter
        text: r.said
        Accessible.name: r.count
        filled: true
        tone: "accent"
    }

    ToolTip.visible: hover.hovered && nameWords.truncated
    ToolTip.text: r.text
    ToolTip.delay: 500
    HoverHandler { id: hover; cursorShape: Qt.PointingHandCursor }
    TapHandler { onTapped: r.clicked() }
}
