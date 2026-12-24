import QtQuick
import P99

Page {
    id: page

    function said(entry) {
        switch (entry.what) {
        case "ping": return entry.by ? "heard @" + entry.by + " " + Backend.reasonWords(entry.reason || "") : "heard " + Backend.reasonWords(entry.reason || "")
        case "asked": return "asked for your go"
        case "answer": return "got your answer"
        default: return "did"
        }
    }

    onVisibleChanged: if (visible) Backend.loadAgentLog()
    Component.onCompleted: Backend.loadAgentLog()

    Column {
        width: parent.width
        spacing: Theme.gap
        Tag { name: "claude:page" }

        Item {
            width: parent.width
            height: Math.max(Theme.tap, readerLine.implicitHeight) + Theme.gap
            Words {
                id: readerLine
                x: Nav.cls === "narrow" ? Theme.gapLarge : 0
                anchors.verticalCenter: seg.verticalCenter
                text: "What your reader handled on this machine"
                tone: "faint"
                width: parent.width - seg.width - x - Theme.gap
                wrapMode: Text.Wrap
            }
            Segmented {
                id: seg
                anchors.right: parent.right
                anchors.rightMargin: Nav.cls === "narrow" ? Theme.gapLarge : 0
                options: [{ id: "12h", name: "12 h" }, { id: "7d", name: "7 days" }, { id: "30d", name: "30 days" }]
                value: Backend.agentSince
                tag: "claude:since:"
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
                    Tag { name: "claude:entry:" + entry.index }
                    Rectangle { visible: entry.index > 0; width: parent.width - Theme.gapLarge; x: Theme.gapLarge; height: 1; color: Theme.hairline }
                    Column {
                        id: col
                        x: Theme.gapLarge
                        y: 10
                        width: parent.width - Theme.gapLarge * 2
                        spacing: 4
                        Row {
                            spacing: 6
                            Spark { size: Theme.small + 2; anchors.verticalCenter: parent.verticalCenter }
                            Words { text: page.said(entry.modelData); strong: true; size: Theme.small + 1; anchors.verticalCenter: parent.verticalCenter }
                            Words { visible: !!entry.modelData.key; text: entry.modelData.key || ""; tone: "accent"; size: Theme.small + 1; anchors.verticalCenter: parent.verticalCenter }
                            Words { text: "· " + Backend.ago(entry.modelData.at); tone: "faint"; size: Theme.small; anchors.verticalCenter: parent.verticalCenter }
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
                text: "Your reader handled nothing here in that time."
                tone: "faint"
            }
        }
    }
}
