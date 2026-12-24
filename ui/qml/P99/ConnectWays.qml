import QtQuick
import QtQuick.Controls.Basic
import P99

Column {
    id: ways
    property var connect: null
    property string ref: ""
    property string open: ""
    signal opened(string client)

    function copy(text, said) {
        clip.text = text
        clip.selectAll()
        clip.copy()
        Backend.told(said)
    }

    component Copyable: Item {
        id: copyable
        property string value: ""
        property string said: ""
        property string tag: ""
        property string about: ""
        width: parent ? parent.width : 0
        height: Math.max(copyButton.height, copyBox.height)
        Rectangle {
            id: copyBox
            width: parent.width - copyButton.width - Theme.gap
            height: copyText.height + Theme.gap * 2
            anchors.verticalCenter: parent.verticalCenter
            radius: Theme.radiusSmall
            color: Theme.raised
            TextEdit {
                id: copyText
                x: Theme.gapMedium
                y: Theme.gap
                width: parent.width - x * 2
                text: copyable.value
                readOnly: true
                selectByMouse: true
                wrapMode: TextEdit.Wrap
                color: Theme.ink
                font.family: Theme.mono
                font.pixelSize: Theme.small + 1
                Tag { name: copyable.tag }
            }
        }
        Btn {
            id: copyButton
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            text: "Copy"
            Accessible.name: "Copy " + copyable.about
            onClicked: ways.copy(copyable.value, copyable.said)
            Tag { name: copyable.tag + ":copy" }
        }
    }

    TextEdit { id: clip; visible: false }

    Item {
        width: parent.width
        height: address.height + Theme.gapMedium
        Copyable { id: address; x: Theme.gapLarge; width: parent.width - x * 2; value: ways.connect ? ways.connect.address : ""; said: "Copied the address."; about: "the address of " + (ways.connect ? ways.connect.name : ""); tag: "connections:address:" + ways.ref }
    }

    Repeater {
        model: ways.connect ? ways.connect.ways : []
        Column {
            id: way
            required property var modelData
            readonly property bool shown: ways.open === ways.ref + ":" + modelData.client
            width: ways.width

            Item {
                id: head
                width: parent.width
                height: Theme.fit(48)
                activeFocusOnTab: true
                function turn() { ways.opened(way.shown ? "" : ways.ref + ":" + way.modelData.client) }
                Accessible.role: Accessible.Button
                Accessible.name: "How to connect " + way.modelData.client
                Accessible.description: way.shown ? "Open" : "Closed"
                Accessible.onPressAction: turn()
                Keys.onPressed: e => {
                    if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter || e.key === Qt.Key_Space) {
                        e.accepted = true
                        turn()
                    }
                }
                TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: head.turn() }
                HoverHandler { id: over; cursorShape: Qt.PointingHandCursor }
                Tag { name: "connections:how:" + ways.ref + ":" + way.modelData.client }
                Rectangle { anchors.fill: parent; anchors.bottomMargin: 1; color: over.hovered ? Theme.tint(Theme.raised, 0.5) : "transparent"; Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } } }
                Rectangle { width: parent.width - x; x: Theme.gapLarge; height: 1; color: Theme.hairline }
                Spark { id: mark; x: Theme.gapLarge; size: Theme.glyph(18); via: way.modelData.via || ""; anchors.verticalCenter: parent.verticalCenter }
                Words { x: mark.x + mark.width + Theme.gapMedium; anchors.verticalCenter: parent.verticalCenter; width: parent.width - x - Theme.gapLarge * 2 - 20; text: way.modelData.client }
                Icon {
                    name: "down"
                    colour: Theme.faint
                    anchors.right: parent.right
                    anchors.rightMargin: Theme.gapLarge
                    anchors.verticalCenter: parent.verticalCenter
                    rotation: way.shown ? 180 : 0
                    Behavior on rotation { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
                }
                Rectangle { anchors.fill: parent; anchors.margins: 2; radius: Theme.radiusSmall; color: "transparent"; border.width: 2; border.color: Theme.accent; visible: head.activeFocus }
            }

            Item {
                width: parent.width
                height: way.shown && told.item ? told.item.height : 0
                clip: true
                Behavior on height { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
                Loader {
                    id: told
                    active: way.shown || parent.height > 0
                    width: parent.width
                    sourceComponent: Column {
                        id: steps
                        width: way.width
                        leftPadding: Theme.gapLarge
                        rightPadding: Theme.gapLarge
                        bottomPadding: Theme.gapLarge
                        spacing: Theme.gap
                        readonly property real room: width - leftPadding - rightPadding
                        Words { visible: !!way.modelData.note; width: steps.room; wrapMode: Text.Wrap; size: Theme.small; tone: "faint"; text: way.modelData.note || "" }
                        Repeater {
                            model: way.modelData.steps
                            Column {
                                id: step
                                required property string modelData
                                required property int index
                                width: steps.room
                                spacing: Theme.gap
                                Row {
                                    spacing: Theme.gap
                                    Words { id: count; text: (step.index + 1) + "."; tone: "soft"; width: Theme.fit(20) }
                                    Words { width: step.width - count.width - Theme.gap; wrapMode: Text.Wrap; text: step.modelData; Tag { name: "connections:step:" + ways.ref + ":" + way.modelData.client + ":" + step.index } }
                                }
                                Copyable { visible: step.index === 0 && !!way.modelData.command; value: way.modelData.command || ""; said: "Copied the command."; about: "the command"; tag: "connections:command:" + ways.ref }
                            }
                        }
                    }
                }
            }
        }
    }
}
