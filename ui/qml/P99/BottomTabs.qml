import QtQuick
import P99

Rectangle {
    id: tabs
    height: 58 + Nav.safeBottom
    color: Theme.panel

    Rectangle { width: parent.width; height: 1; color: Theme.hairline }

    Row {
        width: parent.width
        height: 58
        Repeater {
            model: [{ id: "board", name: "Board", glyph: "board" }, { id: "waiting", name: "Waiting", glyph: "waiting" }, { id: "search", name: "Search", glyph: "search" }, { id: "me", name: "Settings", glyph: "me" }]
            Item {
                id: tab
                required property var modelData
                readonly property bool on: Nav.view === modelData.id
                width: tabs.width / 4
                height: 58
                Column {
                    anchors.centerIn: parent
                    spacing: 3
                    Item {
                        width: 24
                        height: 24
                        anchors.horizontalCenter: parent.horizontalCenter
                        Icon { anchors.centerIn: parent; name: tab.modelData.glyph; size: 24; colour: tab.on ? Theme.accent : Theme.faint }
                        UpdateDot { visible: shown && tab.modelData.id === "me"; x: 18; y: -3 }
                        Rectangle {
                            visible: tab.modelData.id === "waiting" && Backend.waiting.count > 0
                            x: 14
                            y: -5
                            width: Math.max(20, waitCount.implicitWidth + 10)
                            height: 18
                            objectName: "pill"
                            radius: Theme.pill(height)
                            color: Theme.accent
                            border.width: 2
                            border.color: Theme.panel
                            Words { id: waitCount; anchors.centerIn: parent; text: Backend.waiting.count; size: 11; strong: true; color: Theme.accentInk }
                        }
                    }
                    Words { anchors.horizontalCenter: parent.horizontalCenter; text: tab.modelData.name; size: 11; strong: tab.on; color: tab.on ? Theme.accent : Theme.faint }
                }
                TapHandler { onTapped: Nav.go(tab.modelData.id) }
                Tag { name: "tab:" + tab.modelData.id }
            }
        }
    }
}
