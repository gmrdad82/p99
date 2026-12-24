import QtQuick
import P99
import "Agents.js" as Agents

Page {
    id: page

    function said(entry) {
        return Agents.agentOf(entry.agent).name + " " + deed(entry)
    }

    function deed(entry) {
        switch (entry.what) {
        case "ping": return entry.by ? "heard from @" + entry.by : "heard " + Backend.reasonWords(entry.reason || "")
        case "asked": return "asked for your go"
        case "answer": return "got your answer"
        default: return "worked on"
        }
    }

    onVisibleChanged: if (visible) Backend.loadAgentLog()
    Component.onCompleted: Backend.loadAgentLog()

    Column {
        width: parent.width
        spacing: Theme.gap
        Tag { name: "agents:page" }

        Item {
            id: head
            readonly property int side: Nav.cls === "narrow" ? Theme.gapLarge : 0
            readonly property bool beside: readerLine.implicitWidth + seg.width + side * 2 + Theme.gap <= width
            width: parent.width
            height: (beside ? Math.max(seg.height, readerLine.height) : seg.y + seg.height) + Theme.gap
            Words {
                id: readerLine
                objectName: "agents:from"
                x: head.side
                y: head.beside ? seg.y + (seg.height - height) / 2 : Theme.gap
                text: "From this computer"
                tone: "faint"
                width: parent.width - head.side * 2 - (head.beside ? seg.width + Theme.gap : 0)
                wrapMode: Text.Wrap
            }
            Segmented {
                id: seg
                objectName: "agents:spans"
                x: head.beside ? parent.width - width - head.side : head.side
                y: head.beside ? 0 : readerLine.y + readerLine.height + Theme.gap
                options: [{ id: "12h", name: "12 h" }, { id: "7d", name: "7 days" }, { id: "30d", name: "30 days" }]
                value: Backend.agentSince
                tag: "agents:since:"
                onChose: v => Backend.loadAgentLog(v)
            }
        }

        Section {
            title: Backend.agentLog.length + (Backend.agentLog.length === 1 ? " entry" : " entries")
            Repeater {
                model: Backend.agentLog
                Rectangle {
                    id: entry
                    required property var modelData
                    required property int index
                    width: parent.width
                    height: col.implicitHeight + 20
                    color: hover.hovered && modelData.key ? Theme.tint(Theme.raised, 0.6) : "transparent"
                    HoverHandler { id: hover; cursorShape: entry.modelData.key ? Qt.PointingHandCursor : Qt.ArrowCursor }
                    TapHandler { enabled: !!entry.modelData.key; onTapped: { Backend.selectSpace(entry.modelData.space); Nav.open(entry.modelData.key, entry.modelData.space) } }
                    Tag { name: "agents:entry:" + entry.index }
                    Rectangle { visible: entry.index > 0; width: parent.width - Theme.gapLarge; x: Theme.gapLarge; height: 1; color: Theme.hairline }
                    Column {
                        id: col
                        x: Theme.gapLarge
                        y: 10
                        width: parent.width - Theme.gapLarge * 2
                        spacing: 4
                        Row {
                            id: line
                            width: parent.width
                            spacing: 6
                            Spark { id: mark; objectName: "entry:mark"; via: entry.modelData.agent || ""; size: Theme.small + 2; y: (saidWords.height / saidWords.lineCount - height) / 2 }
                            Words { id: saidWords; objectName: "entry:said"; text: page.said(entry.modelData); strong: true; wrapMode: Text.Wrap; elide: Text.ElideNone; width: Math.min(implicitWidth, line.width - mark.width - (ref.visible ? ref.implicitWidth + line.spacing : 0) - when.implicitWidth - line.spacing * 2); size: Theme.small + 1 }
                            Words { id: ref; visible: !!entry.modelData.key; text: entry.modelData.key || ""; tone: "accent"; size: Theme.small + 1; anchors.baseline: saidWords.baseline }
                            Words { id: when; objectName: "entry:when"; text: "· " + Backend.ago(entry.modelData.at); tone: "faint"; size: Theme.small; anchors.baseline: saidWords.baseline }
                        }
                        Words {
                            visible: !!entry.modelData.text
                            width: parent.width
                            text: entry.modelData.text || ""
                            tone: "soft"
                            wrapMode: Text.WordWrap
                        }
                    }
                }
            }
            Words {
                visible: Backend.agentLog.length === 0
                x: Theme.gapLarge
                height: Theme.fit(52)
                verticalAlignment: Text.AlignVCenter
                text: "Your agents did nothing from here in that time."
                tone: "faint"
            }
        }
    }
}
