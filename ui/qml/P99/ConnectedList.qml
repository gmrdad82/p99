import QtQuick
import QtQuick.Controls.Basic
import P99

Column {
    id: conns
    objectName: "settings:connections"
    width: parent ? parent.width : 0
    readonly property bool wanted: Backend.spaces.count > 0 || one.state === "read"
    visible: wanted
    property string ending: ""
    property string how: ""
    property string choosing: ""
    property string refocus: ""
    readonly property var one: Backend.sharedConnections
    readonly property var linked: Object.values(Backend.connectionsBySpace).map(held => held.connect).find(connect => connect && connect.shared) || null
    readonly property var connect: one.connect || linked
    readonly property bool together: !!connect || Backend.signedIn.length > 0
    readonly property bool roomy: width >= Theme.span(460)

    Component.onCompleted: Backend.loadSharedConnections()
    Connections {
        target: Backend
        function onSignedInChanged() { Backend.loadSharedConnections() }
    }

    function reason(button) { return button.visualFocus ? Qt.TabFocusReason : Qt.OtherFocusReason }

    function shownOf(held) {
        return held && held.read ? held.list.filter(c => !(c.shared && c.yours && (conns.one.state === "read" || conns.one.state === "reading"))) : []
    }

    component Line: Rectangle {
        x: Theme.gapLarge
        width: parent ? parent.width - x : 0
        height: 1
        color: Theme.hairline
    }

    component Head: Rectangle {
        id: headRow
        property string title: ""
        property string note: ""
        property string noteTag: ""
        property string space: ""
        readonly property real room: width - Theme.gapLarge * 2 - (badge.visible ? badge.width + Theme.gapMedium : 0)
        readonly property bool stacked: note.length > 0 && titleWords.implicitWidth + Theme.gapMedium + noteWords.implicitWidth > room
        readonly property real tall: titleWords.height + (stacked ? noteWords.height : 0)
        width: parent ? parent.width : 0
        height: visible ? Math.max(Theme.fit(44), tall + Theme.gapMedium * 2) : 0
        color: Theme.tint(Theme.raised, 0.5)
        SpaceBadge { id: badge; visible: headRow.space.length > 0; space: headRow.space; size: 24; x: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter }
        Words {
            id: titleWords
            x: headRow.width - Theme.gapLarge - headRow.room
            y: (headRow.height - headRow.tall) / 2
            width: headRow.stacked ? headRow.room : headRow.room - (headRow.note.length ? noteWords.implicitWidth + Theme.gapMedium : 0)
            wrapMode: Text.Wrap
            text: headRow.title
            strong: true
            Tag { name: headRow.noteTag.length ? headRow.noteTag + ":name" : "" }
        }
        Words {
            id: noteWords
            x: headRow.stacked ? titleWords.x : headRow.width - Theme.gapLarge - width
            y: headRow.stacked ? titleWords.y + titleWords.height : (headRow.height - height) / 2
            width: Math.min(implicitWidth, headRow.room)
            wrapMode: Text.Wrap
            size: Theme.small
            tone: "faint"
            text: headRow.note
            Tag { name: headRow.noteTag }
        }
    }

    component Said: Item {
        id: saidRow
        property alias text: saidWords.text
        property string tag: ""
        property alias action: saidButton.text
        property string actionTag: ""
        signal pressed(var button)
        width: parent ? parent.width : 0
        height: visible ? Math.max(Theme.fit(56), saidWords.height + Theme.gapMedium * 2) : 0
        Line {}
        Words { id: saidWords; x: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; width: parent.width - x * 2 - (saidButton.visible ? saidButton.width + Theme.gap : 0); wrapMode: Text.Wrap; tone: "faint"; Tag { name: saidRow.tag } }
        Btn { id: saidButton; visible: text.length > 0; anchors.right: parent.right; anchors.rightMargin: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; onClicked: saidRow.pressed(saidButton); Tag { name: saidRow.actionTag } }
    }

    component Linked: Item {
        id: row
        property string ref: ""
        property var held: ({})
        property bool shared: false
        property string where: ""
        property var done: null
        readonly property bool ended: !!held.ended_at
        readonly property bool asking: conns.ending === ref && !ended
        readonly property bool open: conns.choosing === ref && !ended && !asking
        readonly property string who: shared ? "" : held.yours ? "You" : [held.person.name, held.person.username ? "@" + held.person.username : ""].filter(part => part).join(" ") || "Someone"
        readonly property bool others: !shared && !held.yours
        readonly property var live: shared ? held.spaces.filter(s => !s.ended_at) : []
        readonly property var addable: shared ? conns.one.spaces.filter(s => !live.some(l => l.space === s.space)) : []
        signal sure(var button)
        function ask(why) { conns.ending = ref; cancel.forceActiveFocus(why) }
        width: parent ? parent.width : 0
        height: body.height + Theme.gapMedium * 2
        Component.onDestruction: if (conns.ending === ref) conns.ending = ""
        Component.onCompleted: if (conns.refocus === ref) { conns.refocus = ""; (chooseButton.visible ? chooseButton : endButton).forceActiveFocus(Qt.TabFocusReason) }
        Tag { name: "connection:" + row.ref }
        Line {}
        Column {
            id: body
            x: Theme.gapLarge
            y: Theme.gapMedium
            width: parent.width - x * 2
            spacing: Theme.gapMedium

            Item {
                visible: !row.asking
                width: parent.width
                height: conns.roomy ? Math.max(names.height, acts.visible ? acts.height : 0) : names.height + (acts.visible ? acts.height + Theme.gap : 0)
                Spark { id: mark; size: Theme.glyph(20); via: row.held.via || ""; y: names.y + 2 }
                Column {
                    id: names
                    x: mark.width + Theme.gapMedium
                    width: parent.width - x - (conns.roomy && acts.visible ? acts.width + Theme.gapMedium : 0)
                    y: conns.roomy ? Math.max(0, (parent.height - height) / 2) : 0
                    spacing: 2
                    Words { width: parent.width; wrapMode: Text.Wrap; text: row.held.client + (row.who.length ? " · " + row.who : ""); strong: true; Tag { name: "connection:who:" + row.ref } }
                    Words { width: parent.width; wrapMode: Text.Wrap; size: Theme.small; tone: "faint"; text: Backend.connectionSaid(row.held); Tag { name: "connection:said:" + row.ref } }
                    Flow {
                        visible: row.live.length > 0 && !row.open
                        width: parent.width
                        topPadding: Theme.gap
                        spacing: Theme.gap
                        Tag { name: "connection:uses:" + row.ref }
                        Repeater {
                            model: row.live
                            Rectangle {
                                id: chip
                                required property var modelData
                                objectName: "pill"
                                width: Math.min(chipRow.implicitWidth + Theme.gap * 2, names.width)
                                height: Theme.fit(26)
                                radius: Theme.corner(Theme.radiusChip, height)
                                color: Theme.raised
                                Row {
                                    id: chipRow
                                    x: Theme.gap
                                    anchors.verticalCenter: parent.verticalCenter
                                    spacing: 6
                                    SpaceBadge { space: chip.modelData.slug || ""; row: chip.modelData.slug ? null : { name: chip.modelData.name, tint: 0 }; size: Theme.glyph(16); anchors.verticalCenter: parent.verticalCenter }
                                    Words { text: chip.modelData.name; size: Theme.small; tone: "soft"; width: Math.min(implicitWidth, names.width - Theme.glyph(16) - Theme.gap * 3); anchors.verticalCenter: parent.verticalCenter }
                                }
                            }
                        }
                    }
                }
                Flow {
                    id: acts
                    readonly property real whole: (row.shared ? chooseButton.width + spacing : 0) + endButton.width
                    visible: !row.ended
                    width: conns.roomy ? whole : Math.min(whole, parent.width - x)
                    x: conns.roomy ? parent.width - width : names.x - (row.shared ? 0 : endButton.leftPadding)
                    y: conns.roomy ? (parent.height - height) / 2 : names.height + Theme.gap
                    spacing: Theme.gap
                    Btn {
                        id: chooseButton
                        visible: row.shared
                        text: row.open ? "Done" : "Spaces"
                        Accessible.name: row.open ? "Done" : "Choose the spaces " + row.held.client + " may use"
                        onClicked: conns.choosing = row.open ? "" : row.ref
                        Tag { name: "connection:spaces:" + row.ref }
                    }
                    Btn {
                        id: endButton
                        look: "ghost"
                        text: "Disconnect"
                        Accessible.name: "Disconnect " + row.held.client + (row.others ? " for " + row.who : "")
                        onClicked: row.ask(conns.reason(endButton))
                        Tag { name: "connection:end:" + row.ref }
                    }
                }
            }

            Column {
                visible: row.open
                x: mark.width + Theme.gapMedium
                width: parent.width - x
                Repeater {
                    model: row.open ? row.live.map(s => Object.assign({ on: true }, s)).concat(row.addable.map(s => Object.assign({ on: false }, s))) : []
                    Item {
                        id: place
                        required property var modelData
                        required property int index
                        width: parent ? parent.width : 0
                        height: Math.max(Theme.fit(48), placeNames.height + Theme.gap * 2)
                        opacity: 0
                        Component.onCompleted: opacity = 1
                        Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
                        Rectangle { visible: place.index > 0; width: parent.width; height: 1; color: Theme.hairline }
                        SpaceBadge { id: placeBadge; space: place.modelData.slug || ""; row: place.modelData.slug ? null : { name: place.modelData.name, tint: 0 }; size: Theme.glyph(24); opacity: place.modelData.on ? 1 : 0.55; anchors.verticalCenter: parent.verticalCenter }
                        Column {
                            id: placeNames
                            x: placeBadge.width + Theme.gapMedium
                            width: parent.width - x - placeButton.width - Theme.gap
                            anchors.verticalCenter: parent.verticalCenter
                            Words { width: parent.width; text: place.modelData.name; tone: place.modelData.on ? "ink" : "soft" }
                            Words { width: parent.width; wrapMode: Text.Wrap; size: Theme.small; tone: "faint"; text: place.modelData.on ? "It may use this space" : place.modelData.slug ? "Not used" : "Join this space here first"; Tag { name: "connection:space:" + row.held.id + ":" + place.modelData.space } }
                        }
                        Btn {
                            id: placeButton
                            anchors.right: parent.right
                            anchors.verticalCenter: parent.verticalCenter
                            enabled: place.modelData.on || !!place.modelData.slug
                            visible: enabled
                            width: enabled ? implicitWidth : 0
                            look: place.modelData.on ? "ghost" : "plain"
                            text: place.modelData.on ? "Take off" : "Add"
                            Accessible.name: place.modelData.on ? "Take " + place.modelData.name + " off " + row.held.client : "Let " + row.held.client + " use " + place.modelData.name
                            onClicked: {
                                const keys = visualFocus
                                const after = ok => { if (ok && keys) conns.refocus = row.ref }
                                if (!place.modelData.on)
                                    track(Backend.addToConnection(row.held.id, place.modelData.slug, place.modelData.name, row.held.client, after))
                                else if (row.live.length > 1)
                                    track(Backend.removeFromConnection(row.held.id, place.modelData, row.held.client, after))
                                else
                                    row.ask(conns.reason(placeButton))
                            }
                            Tag { name: "connection:turn:" + row.held.id + ":" + place.modelData.space }
                        }
                    }
                }
            }

            Words {
                visible: row.asking
                width: parent.width
                wrapMode: Text.Wrap
                text: {
                    const what = "Disconnect " + row.held.client
                    if (row.shared)
                        return what + (row.live.length > 1 ? " from all " + row.live.length + " spaces?" : row.live.length ? " from " + row.live[0].name + "?" : "?") + " Its next call is refused. You can connect it again with a new sign-in."
                    if (row.held.shared)
                        return what + " from " + row.where + (row.others ? " for " + row.who : "") + "? It can no longer use this space. Its other spaces stay."
                    return what + (row.others ? " for " + row.who + "? Its next call is refused. It can be connected again with a new sign-in." : "? Its next call is refused. You can connect it again with a new sign-in.")
                }
                Tag { name: "connection:ask:" + row.ref }
            }
            Flow {
                visible: row.asking
                width: parent.width
                spacing: Theme.gap
                Btn {
                    id: sureButton
                    look: "primary"
                    text: "Disconnect"
                    onClicked: row.sure(sureButton)
                    Tag { name: "connection:sure:" + row.ref }
                }
                Btn {
                    id: cancel
                    look: "ghost"
                    face: Theme.controlLarge
                    text: "Cancel"
                    enabled: !sureButton.waiting
                    onClicked: { const why = conns.reason(cancel); conns.ending = ""; endButton.forceActiveFocus(why) }
                    Tag { name: "connection:cancel:" + row.ref }
                }
            }
        }
    }

    Tag { name: "connections:list" }

    Item {
        width: parent.width
        height: intro.height + Theme.gapLarge + Theme.gapMedium
        Column {
            id: intro
            x: Theme.gapLarge
            y: Theme.gapLarge
            width: parent.width - x * 2
            spacing: 2
            Words { width: parent.width; strong: true; wrapMode: Text.Wrap; text: "Use P99 in Claude and ChatGPT" }
            Words { width: parent.width; wrapMode: Text.Wrap; size: Theme.small; tone: "faint"; text: conns.together ? "One address for all your spaces. Add it once, sign in and tick the spaces it may use. It reads and works your cards as you." : "They read and work your cards as you, from their own apps."; Tag { name: "connections:intro" } }
        }
    }

    ConnectWays {
        visible: !!conns.connect
        width: parent.width
        connect: conns.connect
        ref: "p99"
        open: conns.how
        onOpened: client => conns.how = client
    }

    Head {
        visible: conns.together
        title: "Your connections"
    }
    Said {
        visible: conns.together && conns.one.state === "reading"
        text: "Reading…"
        tag: "connections:reading"
    }
    Said {
        visible: conns.together && conns.one.state === "out"
        text: "Sign in with your e-mail to see what is connected and choose its spaces."
        tag: "connections:out"
        action: "Sign in"
        actionTag: "connections:signin"
        onPressed: Nav.view = "door"
    }
    Said {
        visible: conns.together && conns.one.state === "failed"
        text: conns.one.error
        tag: "connections:failed"
        action: "Try again"
        actionTag: "connections:again"
        onPressed: button => button.track(Backend.loadSharedConnections())
    }
    Said {
        visible: conns.one.state === "read" && conns.one.list.length === 0
        text: "Nothing is connected yet."
        tag: "connections:none"
    }

    Repeater {
        model: conns.one.list
        Linked {
            required property var modelData
            ref: "p99:" + modelData.id
            held: modelData
            shared: true
            onSure: button => button.track(Backend.endSharedConnection(modelData.id, modelData.client, () => conns.ending = ""))
        }
    }

    Repeater {
        model: Backend.spaces
        Column {
            id: room
            required property var model
            readonly property string slug: model.slug
            readonly property string name: model.name
            readonly property var held: Backend.connectionsBySpace[slug] || null
            readonly property bool own: !!held && held.read && !(held.connect && held.connect.shared)
            readonly property var rows: conns.shownOf(held)
            readonly property bool failed: !!held && held.error.length > 0 && conns.one.state !== "failed"
            visible: own || failed || rows.length > 0
            width: parent ? parent.width : 0
            Component.onCompleted: Backend.loadConnections(slug)
            Tag { name: "connections:" + room.slug }

            Head {
                title: room.name
                space: room.slug
                note: room.failed ? "" : !room.held || !room.held.everyone ? "Yours" : !room.own && conns.one.state === "read" ? "Other people's" : "Everyone's"
                noteTag: "connections:whose:" + room.slug
            }

            Said {
                visible: room.failed || room.own && !room.rows.length
                text: room.failed ? room.held.error : room.held && room.held.everyone ? "No one is connected through Claude or ChatGPT." : "You are not connected through Claude or ChatGPT."
                tag: "connections:said:" + room.slug
            }

            Repeater {
                model: room.rows
                Linked {
                    required property var modelData
                    ref: room.slug + ":" + modelData.id
                    held: modelData
                    where: room.name
                    onSure: button => button.track(Backend.endConnection(room.slug, modelData.id, modelData.client, () => conns.ending = ""))
                }
            }

            Item {
                visible: room.own
                width: parent.width
                height: visible ? ownSaid.height + Theme.gapMedium * 2 : 0
                Line {}
                Words { id: ownSaid; x: Theme.gapLarge; y: Theme.gapMedium; width: parent.width - x * 2; wrapMode: Text.Wrap; size: Theme.small; tone: "faint"; text: room.held && room.held.connect ? "This space has a connector of its own. Its address is for this space only." : "This space has no address of its own, so Claude and ChatGPT can't reach it."; Tag { name: "connections:own:" + room.slug } }
            }
            ConnectWays {
                visible: room.own && !!room.held.connect
                width: parent.width
                connect: visible ? room.held.connect : null
                ref: room.slug
                open: conns.how
                onOpened: client => conns.how = client
            }
        }
    }
}
