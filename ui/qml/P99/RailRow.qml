import QtQuick
import P99

Item {
    id: r
    property string glyph: ""
    property string text: ""
    property string count: ""
    property string note: ""
    property bool selected: false
    property bool urgent: false
    property bool muted: false
    property color dot: "transparent"
    signal clicked()

    height: Theme.reach(Theme.fit(32))

    Rectangle {
        objectName: "pill"
        anchors.centerIn: parent
        width: parent.width
        height: Theme.control
        radius: Theme.corner(Theme.radiusControl, height)
        color: r.selected ? Theme.raised : hover.hovered ? Theme.tint(Theme.raised, 0.6) : "transparent"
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
            Icon { visible: r.glyph.length > 0; name: r.glyph; size: 18; colour: r.selected ? Theme.ink : Theme.soft }
            Rectangle { objectName: "rail-dot"; visible: r.glyph.length === 0; anchors.centerIn: parent; width: 10; height: 10; radius: 5; color: r.dot }
        }
        Words {
            text: r.text
            size: Theme.controlText + 1
            strong: r.selected || r.urgent
            tone: r.selected ? "ink" : r.muted ? "faint" : "soft"
            width: Math.min(implicitWidth, r.width - (r.note.length ? 60 + Math.min(noteWords.implicitWidth, r.width * 0.4) : 90))
            anchors.verticalCenter: parent.verticalCenter
        }
    }

    Words {
        id: noteWords
        visible: r.note.length > 0 && r.count.length === 0
        anchors.right: parent.right
        anchors.rightMargin: 8
        anchors.verticalCenter: parent.verticalCenter
        width: Math.min(implicitWidth, r.width * 0.4)
        text: r.note
        size: Theme.small
        tone: "faint"
    }

    Pill {
        visible: r.count.length > 0
        anchors.right: parent.right
        anchors.rightMargin: 8
        anchors.verticalCenter: parent.verticalCenter
        text: /^[0-9]+$/.test(r.count) ? Theme.short(Number(r.count)) : r.count
        Accessible.name: r.count
        filled: r.urgent
        tone: r.urgent ? "accent" : "faint"
    }

    HoverHandler { id: hover; cursorShape: Qt.PointingHandCursor }
    TapHandler { onTapped: r.clicked() }
}
