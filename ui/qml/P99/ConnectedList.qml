import QtQuick
import QtQuick.Controls.Basic
import P99

Section {
    id: conns
    objectName: "settings:connections"
    title: "Connections"
    visible: Backend.spaces.count > 0
    property string ending: ""
    property string how: ""
    readonly property bool many: Backend.spaces.count > 1

    function reason(button) { return button.visualFocus ? Qt.TabFocusReason : Qt.OtherFocusReason }

    function copy(text, said) {
        clip.text = text
        clip.selectAll()
        clip.copy()
        Backend.told(said)
    }

    component Line: Rectangle {
        anchors.bottom: parent.bottom
        x: Theme.gapLarge
        width: parent.width - x
        height: 1
        color: Theme.hairline
    }

    component Copyable: Item {
        id: copyable
        property string value: ""
        property string said: ""
        property string tag: ""
        property string about: ""
        width: parent.width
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
            onClicked: conns.copy(copyable.value, copyable.said)
            Tag { name: copyable.tag + ":copy" }
        }
    }

    TextEdit { id: clip; visible: false }
    Tag { name: "connections:list" }

    Item {
        width: parent.width
        height: help.height + Theme.gapMedium * 2
        Words { id: help; x: Theme.gapLarge; y: Theme.gapMedium; width: parent.width - x * 2; wrapMode: Text.Wrap; size: Theme.small; tone: "faint"; text: "Claude and ChatGPT read and work your cards as you, from their own apps." }
        Line {}
    }

    Repeater {
        model: Backend.spaces
        Column {
            id: room
            required property var model
            required property int index
            readonly property string slug: model.slug
            readonly property string name: model.name
            readonly property var held: Backend.connectionsBySpace[slug] || null
            readonly property bool open: conns.how === slug
            readonly property var connect: held && held.connect || null
            width: parent ? parent.width : 0
            Component.onCompleted: Backend.loadConnections(slug)
            Tag { name: "connections:" + room.slug }

            Item {
                visible: conns.many
                width: parent.width
                height: visible ? Theme.fit(48) : 0
                Row {
                    x: Theme.gapLarge
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: Theme.gapMedium
                    SpaceBadge { id: badge; space: room.slug; size: 24; anchors.verticalCenter: parent.verticalCenter }
                    Words { text: room.name; strong: true; anchors.verticalCenter: parent.verticalCenter; elide: Text.ElideRight; width: Math.min(implicitWidth, room.width - badge.width - whose.width - Theme.gapLarge * 2 - Theme.gapMedium * 2) }
                }
                Words { id: whose; anchors.right: parent.right; anchors.rightMargin: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; size: Theme.small; tone: "faint"; text: !room.held || !room.held.read ? "" : room.held.everyone ? "Everyone's" : "Yours" }
                Line {}
            }

            Item {
                visible: !room.held || !room.held.read || !room.held.list.length
                width: parent.width
                height: visible ? Math.max(Theme.fit(52), said.height + Theme.gapMedium * 2) : 0
                Words {
                    id: said
                    x: Theme.gapLarge
                    anchors.verticalCenter: parent.verticalCenter
                    width: parent.width - x * 2
                    wrapMode: Text.Wrap
                    tone: "faint"
                    text: room.held && room.held.error.length ? room.held.error : !room.held || !room.held.read ? "Reading…" : room.held.everyone ? "No one is connected through Claude or ChatGPT." : "You are not connected through Claude or ChatGPT."
                    Tag { name: "connections:said:" + room.slug }
                }
                Line {}
            }

            Repeater {
                model: room.held && room.held.read ? room.held.list : []
                Item {
                    id: row
                    required property var modelData
                    readonly property string ref: room.slug + ":" + modelData.id
                    readonly property bool ended: !!modelData.ended_at
                    readonly property bool asking: conns.ending === ref && !ended
                    readonly property string who: modelData.yours ? "You" : [modelData.person.name, modelData.person.username ? "@" + modelData.person.username : ""].filter(part => part).join(" ") || "Someone"
                    Component.onDestruction: if (conns.ending === ref) conns.ending = ""
                    width: parent ? parent.width : 0
                    height: Math.max(Theme.fit(56), body.height + Theme.gapMedium * 2)
                    Tag { name: "connection:" + row.ref }
                    Column {
                        id: body
                        x: Theme.gapLarge
                        width: parent.width - x * 2
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: Theme.gap
                        Item {
                            visible: !row.asking
                            width: parent.width
                            height: Math.max(names.height, endButton.visible ? endButton.height : 0)
                            Spark { id: mark; size: Theme.glyph(20); via: row.modelData.via || ""; anchors.verticalCenter: parent.verticalCenter }
                            Column {
                                id: names
                                x: mark.width + Theme.gapMedium
                                width: parent.width - x - (endButton.visible ? endButton.width + Theme.gap : 0)
                                anchors.verticalCenter: parent.verticalCenter
                                Words { width: parent.width; wrapMode: Text.Wrap; text: row.modelData.client + " · " + row.who; strong: true; Tag { name: "connection:who:" + row.ref } }
                                Words { width: parent.width; wrapMode: Text.Wrap; size: Theme.small; tone: "faint"; text: Backend.connectionSaid(row.modelData); Tag { name: "connection:said:" + row.ref } }
                            }
                            Btn {
                                id: endButton
                                visible: !row.ended
                                anchors.right: parent.right
                                anchors.verticalCenter: parent.verticalCenter
                                look: "ghost"
                                text: "Disconnect"
                                Accessible.name: "Disconnect " + row.modelData.client + (row.modelData.yours ? "" : " for " + row.who)
                                onClicked: { const why = conns.reason(endButton); conns.ending = row.ref; cancel.forceActiveFocus(why) }
                                Tag { name: "connection:end:" + row.ref }
                            }
                        }
                        Words {
                            visible: row.asking
                            width: parent.width
                            wrapMode: Text.Wrap
                            text: row.modelData.yours ? "Disconnect " + row.modelData.client + "? Its next call is refused. You can connect it again with a new sign-in." : "Disconnect " + row.modelData.client + " for " + row.who + "? Its next call is refused. It can be connected again with a new sign-in."
                            Tag { name: "connection:ask:" + row.ref }
                        }
                        Flow {
                            visible: row.asking
                            width: parent.width
                            spacing: Theme.gap
                            Btn {
                                id: sure
                                look: "primary"
                                text: "Disconnect"
                                onClicked: {
                                    const keys = visualFocus
                                    track(Backend.endConnection(room.slug, row.modelData.id, row.modelData.client, () => {
                                        conns.ending = ""
                                        if (keys)
                                            howRow.forceActiveFocus(Qt.TabFocusReason)
                                    }))
                                }
                                Tag { name: "connection:sure:" + row.ref }
                            }
                            Btn {
                                id: cancel
                                look: "ghost"
                                face: Theme.controlLarge
                                text: "Cancel"
                                enabled: !sure.waiting
                                onClicked: { const why = conns.reason(cancel); conns.ending = ""; endButton.forceActiveFocus(why) }
                                Tag { name: "connection:cancel:" + row.ref }
                            }
                        }
                    }
                    Line {}
                }
            }

            Item {
                id: howRow
                visible: !!room.held && room.held.read
                width: parent.width
                height: visible ? Math.max(Theme.fit(52), howText.height + Theme.gapMedium * 2) : 0
                activeFocusOnTab: visible
                function turn() { conns.how = room.open ? "" : room.slug }
                Accessible.role: Accessible.Button
                Accessible.name: howText.text
                Accessible.description: room.open ? "Open" : "Closed"
                Accessible.onPressAction: turn()
                Keys.onPressed: e => {
                    if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter || e.key === Qt.Key_Space) {
                        e.accepted = true
                        turn()
                    }
                }
                TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: howRow.turn() }
                HoverHandler { cursorShape: Qt.PointingHandCursor }
                Tag { name: "connections:how:" + room.slug }
                Words { id: howText; x: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; width: parent.width - x * 2 - 28; wrapMode: Text.Wrap; text: "Connect to Claude or ChatGPT" }
                Icon {
                    name: "down"
                    colour: Theme.faint
                    anchors.right: parent.right
                    anchors.rightMargin: Theme.gapLarge
                    anchors.verticalCenter: parent.verticalCenter
                    rotation: room.open ? 180 : 0
                    Behavior on rotation { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
                }
                Rectangle { anchors.fill: parent; anchors.margins: 2; radius: Theme.radiusSmall; color: "transparent"; border.width: 2; border.color: Theme.accent; visible: howRow.activeFocus }
                Line { visible: room.open || room.index < Backend.spaces.count - 1 }
            }

            Loader {
                active: room.open && !!room.held && room.held.read
                visible: active
                width: parent.width
                sourceComponent: Item {
                    width: room.width
                    height: steps.height + Theme.gapLarge * 2
                    Column {
                        id: steps
                        x: Theme.gapLarge
                        y: Theme.gapLarge
                        width: parent.width - x * 2
                        spacing: Theme.gapMedium
                        Words { visible: !room.connect; width: parent.width; wrapMode: Text.Wrap; tone: "faint"; text: "This space has no address of its own, so Claude and ChatGPT can't reach it."; Tag { name: "connections:nowhere:" + room.slug } }
                        Words { visible: !!room.connect; width: parent.width; wrapMode: Text.Wrap; size: Theme.small; tone: "faint"; text: room.connect ? "The address of " + room.connect.name : "" }
                        Copyable { visible: !!room.connect; value: room.connect ? room.connect.address : ""; said: "Copied the address."; about: "the address of " + room.name; tag: "connections:address:" + room.slug }
                        Repeater {
                            model: room.connect ? room.connect.ways : []
                            Column {
                                id: way
                                required property var modelData
                                width: steps.width
                                spacing: Theme.gap
                                topPadding: Theme.gap
                                Row {
                                    spacing: Theme.gap
                                    Spark { size: Theme.glyph(18); via: way.modelData.via || ""; anchors.verticalCenter: parent.verticalCenter }
                                    Words { text: way.modelData.client; strong: true; anchors.verticalCenter: parent.verticalCenter }
                                }
                                Words { visible: !!way.modelData.note; width: parent.width; wrapMode: Text.Wrap; size: Theme.small; tone: "faint"; text: way.modelData.note || "" }
                                Repeater {
                                    model: way.modelData.steps
                                    Column {
                                        id: step
                                        required property string modelData
                                        required property int index
                                        width: way.width
                                        spacing: Theme.gap
                                        Row {
                                            spacing: Theme.gap
                                            Words { id: count; text: (step.index + 1) + "."; tone: "soft"; width: Theme.fit(20) }
                                            Words { width: step.width - count.width - Theme.gap; wrapMode: Text.Wrap; text: step.modelData }
                                        }
                                        Copyable { visible: step.index === 0 && !!way.modelData.command; value: way.modelData.command || ""; said: "Copied the command."; about: "the command"; tag: "connections:command:" + room.slug }
                                    }
                                }
                            }
                        }
                    }
                    Line { visible: room.index < Backend.spaces.count - 1 }
                }
            }
        }
    }
}
