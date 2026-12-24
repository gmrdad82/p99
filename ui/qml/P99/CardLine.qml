import QtQuick
import P99

Rectangle {
    id: line
    property var card: null
    property string reason: ""
    property string highlight: ""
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
            height: Theme.snug(20)
            Row {
                id: headRow
                readonly property real room: parent.width - said.width - Theme.gap
                spacing: 7
                anchors.verticalCenter: parent.verticalCenter
                SpaceBadge { space: line.card ? line.card.space : ""; size: 18; anchors.verticalCenter: parent.verticalCenter }
                KindDot { kind: line.card ? line.card.kind : ""; anchors.verticalCenter: parent.verticalCenter }
                Words { text: line.card ? line.card.cardKey : ""; size: Theme.dense; strong: true; tone: "faint"; numbers: true; anchors.verticalCenter: parent.verticalCenter }
                ProjectChip { project: line.card ? line.card.project : ""; tint: line.card ? line.card.tint : -1; long: !line.narrow; textSize: Theme.dense; implicitHeight: Theme.snug(20); most: Math.min(180, headRow.room * 0.4); anchors.verticalCenter: parent.verticalCenter }
                Words { text: line.card ? "· " + Backend.laneLabel(line.card.lane) : ""; size: Theme.dense; tone: "faint"; width: Math.max(0, Math.min(implicitWidth, headRow.room - x)); visible: width > Theme.dense; anchors.verticalCenter: parent.verticalCenter }
            }
            Row {
                id: said
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                spacing: 8
                Mark { value: line.card ? line.card.mark : ""; size: 18; anchors.verticalCenter: parent.verticalCenter }
                Words { text: line.card ? Backend.ago(line.card.lastAt) : ""; size: Theme.dense; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
            }
        }

        Text {
            width: parent.width
            text: line.card ? line.marked(line.card.title) : ""
            textFormat: Text.StyledText
            wrapMode: Text.WordWrap
            maximumLineCount: Theme.share >= 1.6 ? 3 : 2
            elide: Text.ElideRight
            color: Theme.ink
            font.family: Theme.sans
            font.weight: Font.DemiBold
            font.pixelSize: line.narrow ? Theme.medium : Theme.body + 1
        }

        Item {
            width: parent.width
            height: Math.max(30, whyRow.implicitHeight)
            Row {
                id: whyRow
                spacing: 8
                width: parent.width
                anchors.verticalCenter: parent.verticalCenter
                Who {
                    id: whyWho
                    visible: line.card !== null && (line.card.lastWho.length > 0 || line.card.assignee.length > 0)
                    person: line.card ? (line.reason.length && line.card.lastWho.length ? line.card.lastWho : line.card.assignee) : ""
                    space: line.card ? line.card.space : ""
                    agent: line.card !== null && line.reason.length > 0 && line.card.lastAgent
                    via: line.card && line.card.lastVia ? line.card.lastVia : ""
                    size: Theme.glyph(line.narrow ? 30 : 28)
                    textSize: Theme.body
                    maxWidth: parent.width * 0.5
                    ground: hover.hovered ? Qt.tint(Theme.panel, Theme.tint(Theme.raised, 0.5)) : Theme.panel
                    anchors.verticalCenter: parent.verticalCenter
                }
                Words {
                    visible: line.reason.length > 0
                    text: Backend.reasonWords(line.reason)
                    tone: line.reason === "check" ? "accent" : line.reason === "due" ? "warn" : "soft"
                    strong: line.reason === "check" || line.reason === "due"
                    width: Math.min(implicitWidth, Math.max(0, whyRow.width - (whyWho.visible ? whyWho.width + 8 : 0) - (whyNow.width > 0 ? whyNow.width + 8 : 0) - (whyDue.visible ? whyDue.width + 8 : 0)))
                    fontSizeMode: Text.HorizontalFit
                    minimumPixelSize: Math.min(size, 13)
                    anchors.verticalCenter: parent.verticalCenter
                }
                Handling { id: whyNow; marked: !whyWho.agent; via: line.card && line.card.lastAgent ? line.card.lastVia || "" : ""; mode: line.card && line.card.handling ? line.card.handling : ""; waitingOn: line.card && line.card.handlingOn ? line.card.handlingOn : ""; seed: line.card ? line.card.cardKey : ""; anchors.verticalCenter: parent.verticalCenter }
                Pill { id: whyDue; textSize: Theme.dense; implicitHeight: Theme.snug(22); visible: line.card !== null && line.card.due.length > 0; text: line.card ? Backend.dueLabel(line.card.due, line.card.lane) : ""; tone: line.card ? Backend.dueTone(line.card.due, line.card.lane) : "soft"; anchors.verticalCenter: parent.verticalCenter }
            }
        }
    }

    HoverHandler { id: hover; cursorShape: Qt.PointingHandCursor }
    TapHandler { onTapped: Nav.open(line.card.cardKey, line.card.space) }
    Tag { name: line.card ? "line:" + line.card.cardKey : "" }
}
