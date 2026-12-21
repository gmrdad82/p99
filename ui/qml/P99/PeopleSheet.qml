import QtQuick
import QtQuick.Controls.Basic
import P99
import "Moderation.js" as Mod

Item {
    id: sheet
    readonly property bool open: Nav.peopleSheet
    readonly property bool atBottom: Nav.cls === "narrow"
    readonly property string slug: Nav.peopleSpace.length ? Nav.peopleSpace : Backend.space
    readonly property bool owner: Backend.isOwner(slug)
    readonly property var members: owner ? Backend.codes.filter(c => c.state === "active") : (Backend.peopleBySpace[slug] || [])
    readonly property var pending: owner ? Backend.codes.filter(c => c.state === "pending") : []
    readonly property var projects: (Backend.projectsBySpace[slug] || []).filter(p => !p.archived).map(p => p.name)
    property bool inviting: false
    property var scope: []
    property string role: "editor"
    property var handover: null
    property bool linkShown: false
    property int expanded: -1
    property int confirming: -1
    visible: open || panel.opacity > 0

    function close() {
        Nav.peopleSheet = false
    }

    function reset() {
        inviting = false
        scope = []
        role = "editor"
        handover = null
        linkShown = false
        expanded = -1
        confirming = -1
        nameField.text = ""
        mailField.text = ""
    }

    function send() {
        Backend.inviteSomeone(slug, { name: nameField.text, email: mailField.text.trim(), role: role, projects: scope }, r => {
            nameField.text = ""
            mailField.text = ""
            scope = []
            inviting = false
            linkShown = false
            handover = r.handover ? Object.assign({ email: r.code.email }, r.handover) : null
        })
    }

    function relink(id) {
        Backend.relinkCode(slug, id, r => {
            linkShown = false
            handover = r.handover ? Object.assign({ email: r.code.email }, r.handover) : null
        })
    }

    function toggleScope(name) {
        scope = scope.indexOf(name) >= 0 ? scope.filter(p => p !== name) : scope.concat([name])
    }

    function opened() {
        reset()
        Backend.loadPeople(slug)
        Backend.loadCodes(slug)
    }

    onOpenChanged: if (open) opened()
    Component.onCompleted: if (open) opened()

    Rectangle {
        anchors.fill: parent
        color: Theme.scrim
        opacity: sheet.open ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
        MouseArea { anchors.fill: parent; enabled: sheet.open; onClicked: sheet.close() }
    }

    MenuPanel { visible: !sheet.atBottom && panel.opacity > 0; x: panel.x; y: panel.y; width: panel.width; height: panel.height; opacity: panel.opacity }

    Rectangle {
        id: panel
        width: sheet.atBottom ? sheet.width : Math.min(600, sheet.width - 48)
        height: Math.min(sheet.height - (sheet.atBottom ? Nav.safeTop + 40 : 80), body.implicitHeight + 76 + (sheet.atBottom ? Nav.lift : 0))
        x: (sheet.width - width) / 2
        y: sheet.atBottom ? (sheet.open ? sheet.height - height : sheet.height) : (sheet.height - height) / 2
        radius: Theme.radiusLarge
        color: Theme.panel
        border.width: sheet.atBottom ? 0 : 1
        border.color: Theme.hairline
        opacity: sheet.open ? 1 : 0
        Behavior on y { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
        Behavior on opacity { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
        MouseArea { anchors.fill: parent; enabled: sheet.open }
        Tag { name: "people:sheet" }

        Rectangle { visible: sheet.atBottom; width: 36; height: 5; radius: 2.5; color: Theme.lifted; anchors.horizontalCenter: parent.horizontalCenter; y: 8 }

        Words {
            x: Theme.gapLarge
            y: 22
            width: parent.width - Theme.gapLarge * 2 - 48
            text: "People of " + Backend.spaceName(sheet.slug)
            strong: true
            size: Theme.medium
            elide: Text.ElideRight
        }
        Btn {
            look: "ghost"
            glyph: "close"
            round: true
            anchors.right: parent.right
            anchors.rightMargin: Theme.gap
            y: 14
            onClicked: sheet.close()
            Tag { name: "people:close" }
        }

        Flickable {
            flickDeceleration: Theme.flickDeceleration
            maximumFlickVelocity: Theme.flickVelocity
            id: flick
            y: 60
            width: parent.width
            height: parent.height - y - (sheet.atBottom ? Nav.safeBottom : 12)
            contentHeight: body.implicitHeight
            clip: true
            boundsBehavior: Flickable.StopAtBounds
            ScrollBar.vertical: Bar {}

            Column {
                id: body
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                spacing: Theme.gap

                Words {
                    visible: !sheet.owner
                    width: parent.width
                    text: "Only an Owner of this space invites people and changes their roles."
                    tone: "faint"
                    size: Theme.small + 1
                    wrapMode: Text.WordWrap
                }

                Words {
                    visible: sheet.owner && Backend.codesError.length > 0
                    width: parent.width
                    text: Backend.codesError
                    tone: "bad"
                    wrapMode: Text.WordWrap
                }

                Btn {
                    visible: sheet.owner && !sheet.inviting
                    look: "primary"
                    glyph: "plus"
                    text: "Invite someone"
                    onClicked: { sheet.handover = null; sheet.inviting = true; nameField.forceActiveFocus() }
                    Tag { name: "people:invite" }
                }

                Rectangle {
                    id: form
                    visible: sheet.owner && sheet.inviting
                    width: parent.width
                    height: visible ? formCol.implicitHeight + Theme.gapLarge * 2 : 0
                    radius: Theme.radius
                    color: Theme.raised
                    Column {
                        id: formCol
                        x: Theme.gapLarge
                        y: Theme.gapLarge
                        width: parent.width - Theme.gapLarge * 2
                        spacing: Theme.gap
                        Words { text: "Invite someone"; strong: true }
                        Field {
                            id: nameField
                            width: parent.width
                            placeholderText: "Name, as P99 shows it"
                            maximumLength: 200
                            Tag { name: "people:name" }
                        }
                        Field {
                            id: mailField
                            width: parent.width
                            placeholderText: "E-mail"
                            inputMethodHints: Qt.ImhEmailCharactersOnly | Qt.ImhNoAutoUppercase
                            onAccepted: sheet.send()
                            Tag { name: "people:email" }
                        }
                        Segmented {
                            width: Math.min(parent.width, 320)
                            options: [{ id: "owner", name: "Owner" }, { id: "editor", name: "Editor" }, { id: "viewer", name: "Viewer" }]
                            value: sheet.role
                            tag: "people:role:"
                            onChose: v => sheet.role = v
                        }
                        Words {
                            width: parent.width
                            text: ({ owner: "Everything, and manages people.", editor: "Files, edits, moves, assigns, comments and closes cards.", viewer: "Sees every card and comments." })[sheet.role]
                            tone: "faint"
                            size: Theme.small + 1
                            wrapMode: Text.WordWrap
                        }
                        Words { visible: sheet.projects.length > 0; text: "Reaches"; tone: "faint"; size: Theme.small + 1 }
                        Flow {
                            visible: sheet.projects.length > 0
                            width: parent.width
                            spacing: 6
                            Chip {
                                text: "Whole space"
                                selected: sheet.scope.length === 0
                                onClicked: sheet.scope = []
                                Tag { name: "people:scope:*" }
                            }
                            Repeater {
                                model: sheet.projects
                                Chip {
                                    required property string modelData
                                    text: modelData
                                    selected: sheet.scope.indexOf(modelData) >= 0
                                    onClicked: sheet.toggleScope(modelData)
                                    Tag { name: "people:scope:" + modelData }
                                }
                            }
                        }
                        Row {
                            spacing: Theme.gap
                            Btn {
                                look: "primary"
                                text: "Send invite"
                                enabled: nameField.text.trim().length > 0 && mailField.text.indexOf("@") > 0
                                onClicked: sheet.send()
                                Tag { name: "people:send" }
                            }
                            Btn { look: "ghost"; face: Theme.controlLarge; text: "Cancel"; onClicked: sheet.inviting = false }
                        }
                        Words {
                            width: parent.width
                            text: "P99 mails the link to the person. It is never shown here."
                            tone: "faint"
                            size: Theme.small
                            wrapMode: Text.WordWrap
                        }
                    }
                }

                Rectangle {
                    visible: sheet.handover !== null
                    width: parent.width
                    height: visible ? handCol.implicitHeight + Theme.gapLarge * 2 : 0
                    radius: Theme.radius
                    color: Theme.tint(Theme.warn, 0.12)
                    border.width: 1
                    border.color: Theme.tint(Theme.warn, 0.4)
                    Tag { name: "people:handover" }
                    Column {
                        id: handCol
                        x: Theme.gapLarge
                        y: Theme.gapLarge
                        width: parent.width - Theme.gapLarge * 2
                        spacing: Theme.gap
                        Words {
                            width: parent.width
                            text: sheet.handover ? "No mail went to " + sheet.handover.email + ": " + sheet.handover.why + "." : ""
                            wrapMode: Text.WordWrap
                        }
                        Btn {
                            visible: !sheet.linkShown
                            text: "Show link"
                            onClicked: sheet.linkShown = true
                            Tag { name: "people:showlink" }
                        }
                        Repeater {
                            model: sheet.linkShown && sheet.handover ? sheet.handover.links : []
                            TextEdit {
                                required property string modelData
                                width: handCol.width
                                text: modelData
                                readOnly: true
                                selectByMouse: true
                                wrapMode: TextEdit.WrapAnywhere
                                color: Theme.ink
                                font.family: Theme.mono
                                font.pixelSize: Theme.small + 1
                                Tag { name: "people:link" }
                            }
                        }
                        Btn {
                            visible: sheet.linkShown
                            text: "Copy"
                            onClicked: { clip.text = sheet.handover.links.join("\n"); clip.selectAll(); clip.copy(); Backend.told("Link copied.") }
                        }
                        TextEdit { id: clip; visible: false }
                    }
                }

                Words { text: "Members · " + sheet.members.length; caps: true; size: Theme.small - 1; strong: true; tone: "faint"; height: 28; verticalAlignment: Text.AlignBottom }

                Repeater {
                    model: sheet.members
                    Person {
                        required property var modelData
                        required property int index
                        entry: modelData
                        at: index
                        width: body.width
                    }
                }

                Words {
                    visible: sheet.owner && sheet.pending.length > 0
                    text: "Invited, not yet joined · " + sheet.pending.length
                    caps: true
                    size: Theme.small - 1
                    strong: true
                    tone: "faint"
                    height: 28
                    verticalAlignment: Text.AlignBottom
                }

                Repeater {
                    model: sheet.pending
                    Person {
                        required property var modelData
                        required property int index
                        entry: modelData
                        at: 1000 + index
                        waiting: true
                        width: body.width
                    }
                }

                Item { width: 1; height: Theme.gap }
            }
        }
    }

    component Person: Rectangle {
        id: person
        property var entry: null
        property int at: 0
        property bool waiting: false
        readonly property bool open: sheet.owner && sheet.expanded === at
        readonly property bool asking: sheet.confirming === at
        readonly property string handle: entry ? (entry.username || entry.name || entry.email || "") : ""
        readonly property string key: entry ? String(entry.id !== undefined ? entry.id : entry.username) : ""
        readonly property string username: entry && entry.username ? entry.username : ""
        readonly property bool other: !waiting && username.length > 0 && username !== Backend.myUsername(sheet.slug)
        readonly property bool blocked: Backend.isBlocked(username)
        function block() {
            if (blocked)
                Backend.unblock(username)
            else
                Nav.ask("block", { space: sheet.slug, username: username, name: entry.name || username })
        }
        height: col.implicitHeight + 16
        radius: Theme.radius
        color: open ? Theme.raised : hover.hovered && sheet.owner ? Theme.tint(Theme.raised, 0.6) : "transparent"
        HoverHandler { id: hover; enabled: sheet.owner }
        Tag { name: "people:" + (person.waiting ? "pending:" : "member:") + person.handle }

        Column {
            id: col
            x: 8
            y: 8
            width: parent.width - 16
            spacing: Theme.gap
            Item {
                width: parent.width
                height: 36
                TapHandler {
                    gesturePolicy: TapHandler.WithinBounds
                    onTapped: {
                        if (!sheet.owner) {
                            if (person.other)
                                Nav.ask("person", { space: sheet.slug, username: person.username, name: person.entry.name || person.username })
                            return
                        }
                        sheet.confirming = -1
                        sheet.expanded = person.open ? -1 : person.at
                    }
                }
                Avatar {
                    id: face
                    who: person.entry && person.entry.username ? person.entry.username : ""
                    space: sheet.slug
                    url: person.entry && person.entry.avatar ? person.entry.avatar : ""
                    name: person.entry ? person.entry.name || "" : ""
                    size: Theme.control
                    anchors.verticalCenter: parent.verticalCenter
                }
                Column {
                    x: face.width + 12
                    width: parent.width - x - rolePill.width - 12
                    anchors.verticalCenter: parent.verticalCenter
                    Words { width: parent.width; text: person.entry && person.entry.username ? person.entry.username : person.entry ? person.entry.name : ""; strong: true; elide: Text.ElideRight }
                    Words {
                        width: parent.width
                        text: !person.entry ? "" : person.waiting ? person.entry.email + (person.entry.projects ? " · " + person.entry.projects.join(", ") : "") : person.entry.email || ""
                        size: Theme.small
                        tone: "faint"
                        elide: Text.ElideRight
                    }
                }
                Pill {
                    id: rolePill
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    text: person.entry ? Backend.roleName(person.entry.role) : ""
                    tone: person.entry && (person.entry.role === "owner" || person.entry.role === "manager") ? "accent" : "soft"
                }
            }
            Segmented {
                visible: person.open && !person.waiting
                width: Math.min(parent.width, 320)
                options: [{ id: "owner", name: "Owner" }, { id: "editor", name: "Editor" }, { id: "viewer", name: "Viewer" }]
                value: person.entry ? person.entry.role : ""
                tag: "people:setrole:"
                onChose: v => Backend.setCodeRole(sheet.slug, person.entry.id, v)
            }
            Flow {
                visible: person.open && !person.asking
                width: parent.width
                spacing: Theme.gap
                Btn {
                    text: person.waiting ? "Resend" : "Link again"
                    glyph: "send"
                    onClicked: sheet.relink(person.entry.id)
                    Tag { name: person.waiting ? "people:resend" : "people:relink" }
                }
                Btn {
                    visible: person.other
                    look: "ghost"
                    glyph: "block"
                    text: person.blocked ? Mod.UNBLOCK : "Block…"
                    onClicked: person.block()
                    Tag { name: "people:block" }
                }
                Btn {
                    look: "ghost"
                    text: person.waiting ? "Delete…" : "Revoke…"
                    fore: Theme.bad
                    onClicked: sheet.confirming = person.at
                    Tag { name: person.waiting ? "people:delete" : "people:revoke" }
                }
            }
            Column {
                visible: person.open && person.asking
                width: parent.width
                spacing: Theme.gap
                Words {
                    width: parent.width
                    text: !person.entry ? "" : person.waiting ? "Delete the invite to " + person.entry.email + "? Its link stops working." : "Revoke " + person.handle + "? They lose " + Backend.spaceName(sheet.slug) + " at once, on every device."
                    wrapMode: Text.WordWrap
                }
                Row {
                    spacing: Theme.gap
                    Btn {
                        look: "primary"
                        text: person.waiting ? "Delete" : "Revoke"
                        onClicked: {
                            const id = person.entry.id
                            sheet.expanded = -1
                            sheet.confirming = -1
                            if (person.waiting)
                                Backend.deleteCode(sheet.slug, id)
                            else
                                Backend.revokeCode(sheet.slug, id)
                        }
                        Tag { name: "people:confirm" }
                    }
                    Btn { look: "ghost"; text: "Keep"; onClicked: sheet.confirming = -1; Tag { name: "people:keep" } }
                }
            }
        }
    }
}
