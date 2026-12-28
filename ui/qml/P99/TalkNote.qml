import QtQuick
import P99

Item {
    id: note
    property var said: ({})
    property Flickable view: null
    readonly property bool plan: !!said.plan
    readonly property int pad: plan ? Theme.gapMedium : 0
    readonly property int column: Theme.glyph(28)
    objectName: "talk-note"
    implicitHeight: held.y + (held.files.length > 0 ? held.height : 0) + (reacts.visible ? reacts.height + 8 : 0) + pad
    height: implicitHeight

    Rectangle {
        objectName: "talk-plan"
        visible: note.plan
        anchors.fill: parent
        radius: Theme.radiusCard
        color: Theme.tint(Theme.accent, Theme.dark ? 0.09 : 0.05)
        border.width: 1
        border.color: Theme.tint(Theme.accent, 0.45)
    }
    Face {
        x: note.pad
        y: note.pad + Math.round((Theme.fit(22) - size) / 2)
        who: note.said.who || ""
        url: note.said.avatar || ""
        name: note.said.name || ""
        person: note.said.who || note.said.name || ""
        agent: !!note.said.agent
        via: note.said.via || ""
        size: Theme.glyph(20)
        ground: note.plan ? Qt.tint(Theme.panel, Theme.tint(Theme.accent, Theme.dark ? 0.09 : 0.05)) : Theme.panel
    }
    Flow {
        id: head
        x: note.pad + note.column
        y: note.pad
        width: note.width - x - note.pad
        spacing: 6
        readonly property int line: Theme.fit(22)
        Words { text: note.said.who || note.said.name || ""; height: head.line; size: Theme.small + 1; strong: note.plan; tone: note.plan ? "ink" : "soft" }
        Row {
            spacing: 4
            height: head.line
            Words { text: "to"; size: Theme.small + 1; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
            Spark { id: other; objectName: "talk-to-mark"; via: note.said.to || ""; size: Theme.small; anchors.verticalCenter: parent.verticalCenter }
            Words { objectName: "talk-to"; text: other.known.name; size: Theme.small + 1; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
        }
        Words { text: "· " + Backend.ago(note.said.at || ""); height: head.line; size: Theme.small; tone: "faint" }
        Words { objectName: "talk-agreed"; visible: note.plan; text: "Agreed plan"; height: head.line; size: Theme.small + 1; strong: true; tone: "accent" }
        Words { objectName: "talk-late"; visible: !!note.said.late; text: other.known.name + " hasn't answered yet"; height: head.line; size: Theme.small; tone: "warn" }
    }
    MdView {
        id: words
        x: head.x
        y: head.y + head.height + 2
        width: head.width
        size: note.plan ? Theme.body : Theme.body - 1
        tone: note.plan ? "ink" : "soft"
        sites: true
        space: Backend.openSpace
        view: note.view
        blocks: note.said.blocks || []
        files: held.files
        onFileAsked: id => Backend.openAttachment(id, held.beside)
    }
    FilePreviews {
        id: held
        x: head.x
        y: words.y + words.height + (files.length > 0 && words.height > 0 ? 8 : 0)
        width: head.width
        view: note.view
        files: note.said.files || []
    }
    Flow {
        id: reacts
        visible: (note.said.reactions || []).length > 0
        x: head.x
        y: held.y + (held.files.length > 0 ? held.height : 0) + 8
        width: head.width
        spacing: 6
        Repeater {
            model: note.said.reactions || []
            Pill { required property var modelData; text: modelData.emoji + " " + modelData.count }
        }
    }
}
