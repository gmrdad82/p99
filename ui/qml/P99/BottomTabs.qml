import QtQuick
import P99

Rectangle {
    id: tabs
    height: Theme.fit(58) + Nav.safeBottom
    color: Theme.panel
    readonly property bool writes: Backend.canWrite()
    readonly property int seats: writes ? 5 : 4

    Rectangle { width: parent.width; height: 1; color: Theme.hairline }

    Repeater {
        model: [{ id: "board", name: "Board", glyph: "board" }, { id: "waiting", name: "Waiting", glyph: "waiting" }, { id: "search", name: "Search", glyph: "search" }, { id: "me", name: "Settings", glyph: "cog" }]
        Item {
            id: tab
            required property var modelData
            required property int index
            readonly property bool on: Nav.view === modelData.id
            width: tabs.width / tabs.seats
            x: (index + (tabs.writes && index > 1 ? 1 : 0)) * width
            height: Theme.fit(58)
            Accessible.role: Accessible.PageTab
            Accessible.name: tab.modelData.name + (tab.modelData.id === "waiting" && Backend.waiting.count > 0 ? ", " + Backend.waiting.count : "")
            Accessible.selected: tab.on
            Accessible.onPressAction: Nav.go(tab.modelData.id)
            Column {
                anchors.centerIn: parent
                spacing: 3
                Item {
                    width: 24
                    height: 24
                    anchors.horizontalCenter: parent.horizontalCenter
                    Icon { anchors.centerIn: parent; name: tab.modelData.glyph; size: 24; colour: tab.on ? Theme.accent : Theme.faint }
                    Rectangle {
                        visible: tab.modelData.id === "waiting" && Backend.waiting.count > 0
                        x: 14
                        y: -5
                        width: Math.max(20, height, waitCount.implicitWidth + 10)
                        height: Math.round(waitCount.size * 1.4) + 4
                        objectName: "pill"
                        radius: Theme.corner(Theme.radiusChip, height)
                        color: Theme.accent
                        border.width: 2
                        border.color: Theme.panel
                        Words { id: waitCount; anchors.centerIn: parent; text: Theme.short(Backend.waiting.count); Accessible.name: Backend.waiting.count; size: Theme.glyph(Theme.phone ? 10 : 11); strong: true; color: Theme.accentInk }
                    }
                }
                Words { anchors.horizontalCenter: parent.horizontalCenter; width: tab.width - 6; horizontalAlignment: Text.AlignHCenter; fontSizeMode: Text.HorizontalFit; minimumPixelSize: 8; text: tab.modelData.name; size: Theme.sp(Theme.phone ? 10 : 11); strong: tab.on; color: tab.on ? Theme.accent : Theme.faint }
            }
            TapHandler { onTapped: Nav.go(tab.modelData.id) }
            Tag { name: "tab:" + tab.modelData.id }
        }
    }

    Rectangle {
        visible: tabs.writes
        anchors.centerIn: add
        width: Theme.fab + 10
        height: width
        radius: width / 2
        color: Theme.panel
    }

    Btn {
        id: add
        visible: tabs.writes
        anchors.horizontalCenter: parent.horizontalCenter
        y: Math.round((Theme.fit(58) - height) / 2) - 8
        look: "primary"
        glyph: "plus"
        text: ""
        round: true
        face: Theme.fab
        Accessible.name: "New card"
        onClicked: Nav.composing = true
        Tag { name: "fab" }
    }
}
