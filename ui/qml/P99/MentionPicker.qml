import QtQuick
import P99

Rectangle {
    id: picker
    property string query: ""
    property string space: Backend.space
    property string project: ""
    property string title: "People matching “" + query + "”"
    readonly property var matches: Backend.peopleMatching(query, space, project)
    signal picked(string username)

    function marked(text) {
        const at = text.toLowerCase().indexOf(query.toLowerCase())
        const safe = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;")
        if (at < 0 || !query.length)
            return safe(text)
        return safe(text.slice(0, at)) + "<b>" + safe(text.slice(at, at + query.length)) + "</b>" + safe(text.slice(at + query.length))
    }

    implicitHeight: list.height + 40
    radius: Theme.radiusMenu
    color: Theme.panel
    border.width: 1
    border.color: Theme.hairline

    Rectangle {
        anchors.fill: parent
        anchors.margins: -1
        anchors.topMargin: 3
        z: -1
        radius: Theme.radiusMenu + 1
        color: Theme.shadow
    }

    Words {
        x: Theme.gapMedium
        height: Theme.fit(36)
        text: picker.matches.length ? picker.title : "No one matches “" + picker.query + "”"
        size: Theme.small
        tone: "faint"
    }

    Column {
        id: list
        y: 36
        width: parent.width
        Repeater {
            model: picker.matches.slice(0, 6)
            Rectangle {
                id: row
                required property var modelData
                required property int index
                width: list.width
                height: Theme.touch || Nav.cls === "narrow" ? 52 : 44
                Tag { name: "mention:" + row.modelData.username }
                color: index === 0 || rowHover.hovered ? Theme.tint(Theme.accent, Theme.dark ? 0.2 : 0.1) : "transparent"
                Row {
                    x: Theme.gapMedium
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 10
                    Avatar { url: row.modelData.avatar; name: row.modelData.name; size: 32; anchors.verticalCenter: parent.verticalCenter }
                    Text {
                        anchors.verticalCenter: parent.verticalCenter
                        text: picker.marked(row.modelData.username)
                        textFormat: Text.StyledText
                        color: Theme.ink
                        font.family: Theme.sans
                        font.pixelSize: Theme.body + 1
                        font.weight: Font.DemiBold
                    }
                }
                Words {
                    visible: row.index === 0 && !Theme.touch
                    anchors.right: parent.right
                    anchors.rightMargin: Theme.gapMedium
                    anchors.verticalCenter: parent.verticalCenter
                    text: "Enter"
                    size: Theme.small - 1
                    tone: "faint"
                }
                HoverHandler { id: rowHover; cursorShape: Qt.PointingHandCursor }
                TapHandler { onTapped: picker.picked(row.modelData.username) }
            }
        }
    }
}
