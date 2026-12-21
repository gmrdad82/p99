import QtQuick
import P99

Item {
    id: sheet
    visible: Nav.keysSheet
    readonly property var keys: [
        ["Board", [["← → ↑ ↓  h j k l", "choose a card"], ["Enter", "open the card"], ["1 – 6", "show that lane"], ["m", "move the card"], [".", "set ✓ on the card, or take it off"], ["Shift N", "new card"], ["/", "search"], ["p", "projects"], ["Shift P", "new project"], ["f", "filter by mark"], ["w  Shift W", "next or previous space"], [",", "settings"], ["n", "notifications on or off"], ["[", "fold or open the side panel"]]],
        ["Waiting", [["↑ ↓  j k", "choose a card"], ["Enter", "open the card"], ["e", "seen: off your list"], ["Shift P", "pin or unpin"], ["u", "take back the last seen"]]],
        ["Card", [["Esc", "close"], ["c", "comment"], ["r", "reply to the newest comment"], ["d", "due day"], ["Shift A", "assign"], ["a", "attach files"], ["e", "edit"], ["y", "copy link"], ["m", "move"], ["Ctrl Enter", "send"]]]
    ]

    Rectangle {
        anchors.fill: parent
        color: Theme.scrim
        MouseArea { anchors.fill: parent; onClicked: Nav.keysSheet = false }
    }

    Rectangle {
        anchors.centerIn: parent
        width: Math.min(parent.width - 48, 680)
        height: Math.min(parent.height - 48, cols.height + 72)
        radius: Theme.radiusLarge
        color: Theme.panel
        border.width: 1
        border.color: Theme.hairline
        MouseArea { anchors.fill: parent }
        Words { x: Theme.gapWide; y: 20; text: "Keys"; strong: true; size: Theme.large }
        Row {
            id: cols
            x: Theme.gapWide
            y: 60
            spacing: Theme.gapWide
            Repeater {
                model: sheet.keys
                Column {
                    required property var modelData
                    width: 300
                    spacing: 6
                    Words { text: modelData[0]; caps: true; size: Theme.small - 1; strong: true; tone: "faint" }
                    Repeater {
                        model: modelData[1]
                        Row {
                            required property var modelData
                            spacing: 12
                            Words { width: 110; text: modelData[0]; strong: true; size: Theme.small + 1 }
                            Words { text: modelData[1]; tone: "soft"; size: Theme.small + 1 }
                        }
                    }
                }
            }
        }
    }
}
