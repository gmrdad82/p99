import QtQuick
import P99

Rectangle {
    id: line
    property var card: null
    property string reason: ""
    property string highlight: ""
    property bool dismissable: false
    property bool pinned: false
    readonly property bool narrow: Nav.cls === "narrow"
    readonly property int pad: narrow ? Theme.gapLarge : Theme.gapLarge + 4
    readonly property var space: card && Backend.spacesRev >= 0 ? Backend.spaceInfo(card.space) : null

    function marked(text) {
        const safe = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;")
        const q = highlight.trim().toLowerCase()
        const at = q.length ? text.toLowerCase().indexOf(q) : -1
        if (at < 0)
            return safe(text)
        return safe(text.slice(0, at)) + "<font color=\"" + Theme.accent + "\">" + safe(text.slice(at, at + q.length)) + "</font>" + safe(text.slice(at + q.length))
    }

    implicitHeight: col.implicitHeight + 28
    color: hover.hovered ? Theme.tint(Theme.raised, 0.5) : Theme.panel

    Rectangle { width: 4; height: parent.height; color: Theme.spaceAccent(line.space ? line.space.tint : 0) }
    Rectangle { anchors.bottom: parent.bottom; x: line.pad; width: parent.width - line.pad; height: 1; color: Theme.hairline }

    Column {
        id: col
        x: line.pad
        y: 14
        width: line.width - line.pad * 2
        spacing: 7

        Item {
            width: parent.width
            height: 20
            Row {
                spacing: 7
                anchors.verticalCenter: parent.verticalCenter
                SpaceBadge { space: line.card ? line.card.space : ""; size: 18; anchors.verticalCenter: parent.verticalCenter }
                KindDot { kind: line.card ? line.card.kind : ""; anchors.verticalCenter: parent.verticalCenter }
                Words { text: line.card ? line.card.cardKey : ""; size: Theme.small; strong: true; tone: "faint"; numbers: true; anchors.verticalCenter: parent.verticalCenter }
                ProjectChip { project: line.card ? line.card.project : ""; tint: line.card ? line.card.tint : -1; long: !line.narrow; anchors.verticalCenter: parent.verticalCenter }
                Words { text: line.card ? "· " + Backend.laneLabel(line.card.lane) : ""; size: Theme.small; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
            }
            Row {
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                spacing: 8
                Icon { visible: line.pinned; name: "pin"; size: 16; colour: Theme.accent; anchors.verticalCenter: parent.verticalCenter; Tag { name: line.pinned && line.card ? "pinned:" + line.card.cardKey : "" } }
                Mark { value: line.card ? line.card.mark : ""; size: 18; anchors.verticalCenter: parent.verticalCenter }
                Words { text: line.card ? Backend.ago(line.card.lastAt) : ""; size: Theme.small; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
            }
        }

        Text {
            width: parent.width
            text: line.card ? line.marked(line.card.title) : ""
            textFormat: Text.StyledText
            wrapMode: Text.WordWrap
            maximumLineCount: 2
            elide: Text.ElideRight
            color: Theme.ink
            font.family: Theme.sans
            font.weight: Font.DemiBold
            font.pixelSize: line.narrow ? Theme.medium : Theme.body + 1
        }

        Item {
            width: parent.width
            height: Math.max(30, whyRow.height)
            Row {
                id: whyRow
                spacing: 8
                width: parent.width - (dismiss.visible ? dismiss.width + 8 : 0)
                anchors.verticalCenter: parent.verticalCenter
                Who {
                    visible: line.card !== null && (line.card.lastWho.length > 0 || line.card.assignee.length > 0)
                    person: line.card ? (line.reason.length && line.card.lastWho.length ? line.card.lastWho : line.card.assignee) : ""
                    space: line.card ? line.card.space : ""
                    agent: line.card !== null && line.reason.length > 0 && line.card.lastAgent
                    via: line.card && line.card.lastVia ? line.card.lastVia : ""
                    size: line.narrow ? 30 : 28
                    textSize: Theme.body
                    maxWidth: parent.width * 0.5
                    anchors.verticalCenter: parent.verticalCenter
                }
                Words {
                    visible: line.reason.length > 0
                    text: Backend.reasonWords(line.reason)
                    tone: line.reason === "check" ? "accent" : line.reason === "due" ? "warn" : "soft"
                    strong: line.reason === "check" || line.reason === "due"
                    width: Math.min(implicitWidth, parent.width * 0.45)
                    anchors.verticalCenter: parent.verticalCenter
                }
                Handling { via: line.card && line.card.lastAgent ? line.card.lastVia || "" : ""; mode: line.card && line.card.handling ? line.card.handling : ""; waitingOn: line.card && line.card.handlingOn ? line.card.handlingOn : ""; seed: line.card ? line.card.cardKey : ""; anchors.verticalCenter: parent.verticalCenter }
                Pill { visible: line.card !== null && line.card.due.length > 0; text: line.card ? Backend.dueLabel(line.card.due, line.card.lane) : ""; tone: line.card ? Backend.dueTone(line.card.due, line.card.lane) : "soft"; anchors.verticalCenter: parent.verticalCenter }
            }
            Words {
                id: dismiss
                visible: line.dismissable && (line.reason === "mention" || line.reason === "reply")
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                text: "Dismiss"
                size: Theme.small + 1
                tone: "faint"
                TapHandler { onTapped: Backend.dismiss(line.card.space, line.card.cardKey) }
                Tag { name: line.card ? "dismiss:" + line.card.cardKey : "" }
            }
        }
    }

    HoverHandler { id: hover; cursorShape: Qt.PointingHandCursor }
    TapHandler { onTapped: Nav.open(line.card.cardKey, line.card.space) }
    Tag { name: line.card ? "line:" + line.card.cardKey : "" }
}
