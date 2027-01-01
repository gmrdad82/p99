import QtQuick
import P99
import "KeyTable.js" as KeyTable

Item {
    id: sheet
    readonly property bool shown: Nav.keysSheet
    readonly property var table: KeyTable.load(Qt.resolvedUrl("."))
    readonly property string here: Nav.openKey.length ? "card" : Nav.view === "waiting" ? "waiting" : Nav.view === "board" ? "board" : ""
    readonly property var groups: table ? KeyTable.shown(["always", "anywhere", "chord", here]) : []
    readonly property int columnWidth: 340
    visible: opacity > 0
    opacity: shown ? 1 : 0
    Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
    Tag { name: "keys:sheet" }

    Rectangle {
        anchors.fill: parent
        color: Theme.scrim
        MouseArea { anchors.fill: parent; onClicked: Nav.keysSheet = false; Tag { name: "keys:scrim" } }
    }

    MenuPanel {
        id: panel
        anchors.centerIn: parent
        width: Math.min(parent.width - 48, cols.columns * sheet.columnWidth + (cols.columns - 1) * Theme.gapWide + Theme.gapWide * 2)
        height: Math.min(parent.height - 48, cols.implicitHeight + 92)
        scale: sheet.shown ? 1 : 0.96
        Behavior on scale { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
        Tag { name: "keys:panel" }
        MouseArea { anchors.fill: parent }

        Words { x: Theme.gapWide; y: 22; text: "Keyboard shortcuts"; strong: true; size: Theme.large; Tag { name: "keys:title" } }
        Btn {
            look: "ghost"; glyph: "close"; text: ""
            Accessible.name: "Close"
            anchors.right: parent.right; anchors.rightMargin: Theme.gapLarge; y: 16
            onClicked: Nav.keysSheet = false
            Tag { name: "keys:close" }
        }

        Flickable {
            id: scroller
            flickDeceleration: Theme.flickDeceleration
            maximumFlickVelocity: Theme.flickVelocity
            x: Theme.gapWide
            y: 68
            width: parent.width - Theme.gapWide * 2
            height: parent.height - y - Theme.gapLarge
            contentHeight: cols.implicitHeight
            clip: true
            boundsBehavior: Flickable.StopAtBounds
            Tag { name: "keys:scroll" }

            Row {
                id: cols
                readonly property int columns: Math.max(1, Math.min(2, Math.floor((sheet.width - 48 - Theme.gapWide) / (sheet.columnWidth + Theme.gapWide))))
                readonly property var split: {
                    const out = []
                    const rows = []
                    for (let c = 0; c < columns; ++c) {
                        out.push([])
                        rows.push(0)
                    }
                    for (const g of sheet.groups) {
                        const c = rows.indexOf(Math.min.apply(null, rows))
                        out[c].push(g)
                        rows[c] += g.keys.length + 2
                    }
                    return out
                }
                readonly property int columnWidth: columns > 1 ? sheet.columnWidth : scroller.width
                width: scroller.width
                spacing: Theme.gapWide
                Repeater {
                    model: cols.split
                    Column {
                        required property var modelData
                        width: cols.columnWidth
                        spacing: Theme.gapWide
                        Repeater {
                            model: modelData
                            Column {
                                required property var modelData
                                width: cols.columnWidth
                                spacing: 8
                                Tag { name: "keys:group:" + modelData.name }
                                Words { text: modelData.name; caps: true; size: Theme.small - 1; strong: true; tone: "faint" }
                                Repeater {
                                    model: modelData.keys
                                    Row {
                                        id: line
                                        required property var modelData
                                        spacing: 12
                                        Tag { name: "keys:row:" + line.modelData.id }
                                        Flow {
                                            width: 150
                                            spacing: 4
                                            anchors.verticalCenter: parent.verticalCenter
                                            Repeater {
                                                model: line.modelData.caps
                                                Row {
                                                    required property var modelData
                                                    required property int index
                                                    spacing: 4
                                                    Words {
                                                        visible: index > 0
                                                        text: line.modelData.join || ""
                                                        tone: "faint"
                                                        size: Theme.small
                                                        anchors.verticalCenter: parent.verticalCenter
                                                    }
                                                    Repeater {
                                                        model: modelData
                                                        Rectangle {
                                                            required property var modelData
                                                            objectName: "keycap"
                                                            width: Math.max(24, cap.implicitWidth + 12)
                                                            height: Theme.fit(24)
                                                            radius: Theme.radiusSmall
                                                            color: Theme.raised
                                                            border.width: 1
                                                            border.color: Theme.edge
                                                            Words { id: cap; anchors.centerIn: parent; text: parent.modelData; strong: true; size: Theme.small }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                        Flow {
                                            width: cols.columnWidth - 162
                                            spacing: 0
                                            anchors.verticalCenter: parent.verticalCenter
                                            Repeater {
                                                model: line.modelData.says.split(/([✓✗○])/).map(w => w.trim()).filter(w => w.length)
                                                Item {
                                                    required property string modelData
                                                    readonly property string sign: ({ "✓": "check", "✗": "cross", "○": "none" })[modelData] || ""
                                                    objectName: sign.length ? "keys-mark" : "keys-word"
                                                    width: sign.length ? 22 : Math.min(word.implicitWidth, cols.columnWidth - 162)
                                                    height: sign.length ? 20 : Math.max(20, word.implicitHeight)
                                                    Mark { visible: parent.sign.length > 0; value: parent.sign; size: 16; anchors.centerIn: parent }
                                                    Words { id: word; visible: !parent.sign.length; width: parent.width; text: parent.modelData; tone: "soft"; size: Theme.small + 1; wrapMode: Text.WordWrap; anchors.verticalCenter: parent.verticalCenter }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
