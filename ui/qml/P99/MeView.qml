import QtQuick
import QtQuick.Controls.Basic
import P99
import "Moderation.js" as Mod

Page {
    id: me
    maxWidth: 640
    readonly property bool narrow: Nav.cls === "narrow"
    property bool saving: false
    readonly property bool dirty: Backend.profile !== null && (nameField.text.trim() !== (Backend.profile.name || "") || userField.text.trim() !== (Backend.profile.username || ""))

    function save() {
        if (!dirty || saving)
            return
        saving = true
        Backend.setProfile(nameField.text.trim() !== Backend.profile.name ? nameField.text.trim() : "", userField.text.trim() !== Backend.profile.username ? userField.text.trim() : "")
    }

    Connections {
        target: Backend
        function onProfileChanged() { me.saving = false }
        function onFailed() { me.saving = false }
        function onPaused() { me.saving = false }
    }

    Component.onCompleted: { Backend.loadProfile(); Backend.loadDue(); Backend.loadBlocked() }

    function choosePicture() {
        if (Backend.pictureChooser) {
            const url = Backend.pictureChooser()
            if (url)
                Backend.setPicture(url)
            return
        }
        picture.active = true
        picture.item.open()
    }

    Loader {
        id: picture
        active: false
        sourceComponent: Component {
            FilePicker {
                onAccepted: if (selectedFiles.length) Backend.setPicture(String(selectedFiles[0]))
            }
        }
    }

    component MenuRow: Rectangle {
        id: menuRow
        property string text: ""
        property string tone: "ink"
        property string tag: ""
        property string glyph: ""
        signal chosen()
        width: parent ? parent.width : 0
        height: Theme.touch ? Theme.hit : 34
        radius: Theme.radiusSmall
        color: activeFocus || rowHover.hovered ? Theme.raised : "transparent"
        activeFocusOnTab: visible
        Accessible.role: Accessible.MenuItem
        Accessible.name: text
        Accessible.onPressAction: chosen()
        Keys.onPressed: e => {
            if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter || e.key === Qt.Key_Space) {
                e.accepted = true
                chosen()
            }
        }
        Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
        Icon { visible: menuRow.glyph.length > 0; x: 12; anchors.verticalCenter: parent.verticalCenter; name: menuRow.glyph; size: 16; colour: menuRow.tone === "bad" ? Theme.bad : Theme.soft; bg: menuRow.color.a > 0 ? menuRow.color : Theme.panel }
        Words { x: menuRow.glyph.length ? 38 : 12; anchors.verticalCenter: parent.verticalCenter; width: parent.width - x - 12; text: menuRow.text; tone: menuRow.tone }
        HoverHandler { id: rowHover; cursorShape: Qt.PointingHandCursor }
        TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: menuRow.chosen() }
        Tag { name: menuRow.tag }
    }

    Section {
        objectName: "settings:sample"
        title: "Sample data"
        visible: Backend.demo
        Item {
            width: parent.width
            height: sampleSaid.implicitHeight + Theme.gapMedium * 2
            Words { id: sampleSaid; x: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; width: parent.width - x * 2; text: Backend.demoSaid; tone: "soft"; wrapMode: Text.Wrap; Tag { name: "settings:sample-said" } }
        }
        Flow {
            x: Theme.gapLarge
            width: parent.width - x * 2
            spacing: Theme.gap
            bottomPadding: Theme.gapMedium
            Btn { look: "primary"; text: "Sign in"; onClicked: Backend.leaveDemo("door"); Tag { name: "settings:sample-signin" } }
            Btn { text: "Reset sample data"; onClicked: Backend.resetDemo(); Tag { name: "settings:sample-reset" } }
            Btn { look: "ghost"; face: Theme.controlLarge; text: "Leave sample data"; onClicked: Backend.leaveDemo(""); Tag { name: "settings:sample-leave" } }
        }
    }

    Section {
        title: "Profile"
        Item {
            id: card
            readonly property bool stacked: me.narrow
            readonly property int pad: stacked ? Theme.gapLarge : Theme.gapWide
            readonly property int face: stacked ? 88 : 80
            readonly property real formX: stacked ? pad : pad + face + Theme.gapWide
            readonly property real formY: stacked ? pad + face + Theme.gapLarge : pad
            width: parent.width
            height: Math.max(face + pad, footer.y + footer.height) + pad

            Item {
                id: avatarButton
                width: card.face
                height: card.face
                x: card.stacked ? (card.width - width) / 2 : card.pad
                y: card.stacked ? card.pad : card.pad + Math.max(0, (form.height - height) / 2)
                enabled: Backend.profile !== null
                activeFocusOnTab: enabled
                readonly property bool lit: enabled && (faceHover.hovered || activeFocus || pictureMenu.opened)
                Accessible.role: Accessible.Button
                Accessible.name: "Change picture"
                Accessible.onPressAction: pictureMenu.show(true)
                Keys.onPressed: e => {
                    if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter || e.key === Qt.Key_Space) {
                        e.accepted = true
                        pictureMenu.show(true)
                    }
                }
                Tag { name: "profile:avatar" }

                Avatar { anchors.fill: parent; size: card.face; who: Backend.me.username; url: Backend.me.avatar; name: Backend.me.name }
                Rectangle {
                    anchors.fill: parent
                    radius: width / 2
                    color: Theme.scrim
                    opacity: avatarButton.lit && !Theme.touch ? 0.55 : 0
                    Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
                }
                Rectangle {
                    objectName: "profile:badge"
                    readonly property int size: Theme.touch ? 30 : 26
                    width: size
                    height: size
                    radius: width / 2
                    x: parent.width - width + 2
                    y: parent.height - height + 2
                    color: Theme.accent
                    border.width: 2
                    border.color: Theme.panel
                    visible: avatarButton.enabled && opacity > 0
                    opacity: Theme.touch || avatarButton.lit ? 1 : 0
                    Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
                    Icon { anchors.centerIn: parent; name: "pencil"; size: 14; colour: Theme.accentInk }
                }
                Rectangle {
                    anchors.fill: parent
                    anchors.margins: -4
                    radius: width / 2
                    color: "transparent"
                    border.width: 2
                    border.color: Theme.accent
                    visible: avatarButton.activeFocus
                }
                HoverHandler { id: faceHover; enabled: avatarButton.enabled; cursorShape: Qt.PointingHandCursor }
                TapHandler { enabled: avatarButton.enabled; gesturePolicy: TapHandler.WithinBounds; onTapped: pictureMenu.show(false) }

                Popup {
                    id: pictureMenu
                    objectName: "profile:pictureMenu"
                    popupType: Popup.Item
                    property bool byKeys: false
                    function show(keys) {
                        byKeys = keys
                        open()
                    }
                    width: 224
                    x: card.stacked ? (avatarButton.width - width) / 2 : 0
                    y: avatarButton.height + Theme.gap
                    padding: 6
                    focus: true
                    closePolicy: Popup.CloseOnEscape | Popup.CloseOnPressOutside
                    transformOrigin: card.stacked ? Popup.Top : Popup.TopLeft
                    onOpened: if (byKeys) chooseRow.forceActiveFocus()
                    onClosed: if (byKeys) avatarButton.forceActiveFocus()
                    enter: Transition {
                        NumberAnimation { property: "opacity"; from: 0; to: 1; duration: Theme.fast; easing.type: Theme.easing }
                        NumberAnimation { property: "scale"; from: 0.96; to: 1; duration: Theme.fast; easing.type: Theme.easing }
                    }
                    exit: Transition {
                        NumberAnimation { property: "opacity"; from: 1; to: 0; duration: Theme.fast; easing.type: Theme.easing }
                    }
                    background: MenuPanel { objectName: "profile:menuPanel" }
                    contentItem: Column {
                        objectName: "profile:menu"
                        spacing: 2
                        MenuRow {
                            id: chooseRow
                            text: "Choose a picture…"
                            glyph: "image"
                            tag: "profile:picture"
                            KeyNavigation.down: removeRow.visible ? removeRow : null
                            onChosen: { pictureMenu.close(); me.choosePicture() }
                        }
                        MenuRow {
                            id: removeRow
                            visible: Backend.profile !== null && !!Backend.profile.avatar
                            text: "Remove picture"
                            glyph: "trash"
                            tone: "bad"
                            tag: "profile:nopicture"
                            KeyNavigation.up: chooseRow
                            onChosen: { pictureMenu.close(); Backend.clearPicture() }
                        }
                    }
                }
            }

            Column {
                id: form
                x: card.formX
                y: card.formY
                width: card.stacked ? card.width - card.pad * 2 : Math.min(480, card.width - card.formX - card.pad)
                spacing: Theme.gapMedium
                Words {
                    visible: Backend.profile === null
                    width: parent.width
                    wrapMode: Text.Wrap
                    tone: "faint"
                    text: Backend.signedIn.length || Backend.spaces.count ? "Your profile shows once P99 reaches the shared sign-in or one of your spaces." : "Sign in to change your name, username and picture."
                    Tag { name: "profile:unread" }
                }
                Words {
                    visible: Backend.profile !== null && Backend.profile.fresh === false
                    width: parent.width
                    wrapMode: Text.Wrap
                    tone: "faint"
                    readonly property string since: Backend.ago(Backend.profile && Backend.profile.read_at || "")
                    text: "Shown as last read" + (since === "" || since === "now" ? "" : ", " + since + " ago") + ". Changes need a connection."
                    Tag { name: "profile:kept" }
                }
                Column {
                    width: parent.width
                    spacing: 6
                    Words { text: "Name"; size: Theme.small; strong: true; tone: "soft" }
                    Field {
                        id: nameField
                        width: parent.width
                        enabled: Backend.profile !== null
                        placeholderText: "Name"
                        Accessible.name: "Name"
                        text: Backend.profile ? Backend.profile.name : Backend.me.name
                        onAccepted: me.save()
                        Tag { name: "profile:name" }
                    }
                }
                Column {
                    width: parent.width
                    spacing: 6
                    Words { text: "Username"; size: Theme.small; strong: true; tone: "soft" }
                    Field {
                        id: userField
                        width: parent.width
                        enabled: Backend.profile !== null
                        placeholderText: "Username"
                        Accessible.name: "Username"
                        inputMethodHints: Qt.ImhNoAutoUppercase | Qt.ImhPreferLowercase
                        text: Backend.profile ? Backend.profile.username : Backend.me.username
                        onAccepted: me.save()
                        Tag { name: "profile:username" }
                    }
                }
                Words {
                    readonly property string address: Backend.signedIn.length ? Backend.signedIn : Backend.me.email || ""
                    visible: address.length > 0
                    width: parent.width
                    text: address
                    size: Theme.small
                    tone: "faint"
                    Tag { name: "profile:email" }
                }
            }

            Item {
                id: footer
                x: form.x
                y: form.y + form.height
                width: form.width
                height: me.dirty ? Theme.gapLarge + saveButton.height : 0
                Behavior on height { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
                Btn {
                    id: saveButton
                    anchors.right: parent.right
                    anchors.bottom: parent.bottom
                    look: "primary"
                    text: me.saving ? "Saving…" : "Save"
                    enabled: me.dirty && !me.saving
                    opacity: !me.dirty ? 0 : me.saving ? 0.6 : 1
                    visible: opacity > 0
                    Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
                    onClicked: me.save()
                    Tag { name: "profile:save" }
                }
            }
        }
    }

    Section {
        title: "Appearance"
        Item {
            width: parent.width
            height: 64
            Segmented {
                anchors.fill: parent
                anchors.margins: 10
                options: [{ id: "light", name: "Light" }, { id: "dark", name: "Dark" }, { id: "system", name: "Match system" }]
                value: Backend.theme
                tag: "theme:"
                onChose: v => Backend.setTheme(v)
            }
        }
    }

    Section {
        title: "Notifications"
        Item {
            width: parent.width
            height: Math.max(64, notify.implicitHeight + Theme.gapMedium * 2)
            Toggle {
                id: notify
                anchors.fill: parent
                anchors.leftMargin: Theme.gapLarge
                anchors.rightMargin: Theme.gapLarge
                text: "Tell me about mentions, replies, reactions, marks, cards given to me and due days"
                checked: Backend.notifications
                onToggled: Backend.setNotifications(checked)
                Tag { name: "settings:notifications" }
            }
        }
    }

    Section {
        title: "Spaces"
        Item {
            visible: Backend.spaces.count > 1
            width: parent.width
            height: visible ? 40 : 0
            Words { x: Theme.gapLarge; anchors.bottom: parent.bottom; anchors.bottomMargin: 4; text: "Drag to set the order of your spaces."; size: Theme.small; tone: "faint"; Tag { name: "space:order-help" } }
        }
        Reorder {
            id: spaceOrder
            step: 56
            model: Backend.spaces
            keys: { const out = []; for (let i = 0; i < Backend.spaces.count; ++i) out.push(i); return out }
            onMoved: (a, b) => Backend.moveSpace(Backend.spaces.get(a).slug, b - a)
        }
        Repeater {
            model: Backend.spaces
            Item {
                id: spaceLine
                required property var model
                required property int index
                readonly property bool lifted: spaceOrder.dragging(index)
                width: parent.width
                height: 56
                z: lifted ? 2 : 0
                transform: Translate {
                    y: spaceOrder.shift(spaceLine.index)
                    Behavior on y { enabled: !spaceOrder.snap && !(spaceLine.lifted && !spaceOrder.held); NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
                }
                Rectangle {
                    anchors.fill: parent
                    anchors.leftMargin: 4
                    anchors.rightMargin: 4
                    radius: Theme.radius
                    color: Theme.raised
                    opacity: spaceLine.lifted ? 1 : 0
                    Behavior on opacity { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
                    Rectangle { anchors.fill: parent; anchors.margins: -1; anchors.topMargin: 3; z: -1; radius: Theme.radius + 1; color: Theme.shadow }
                }
                MouseArea {
                    id: spaceHold
                    objectName: "space:hold"
                    anchors.fill: parent
                    pressAndHoldInterval: Carry.hold
                    property real pressY: 0
                    property bool moved: false
                    function sceneY(m) { return mapToItem(null, m.x, m.y).y }
                    function lift() {
                        if (Backend.spaces.count < 2 || spaceOrder.active)
                            return
                        preventStealing = true
                        spaceOrder.begin(spaceLine.index)
                    }
                    onPressed: m => {
                        pressY = sceneY(m)
                        moved = false
                        const g = mapToItem(spaceGrip, m.x, m.y)
                        if (spaceGrip.visible && g.x >= 0 && g.x <= spaceGrip.width && g.y >= 0 && g.y <= spaceGrip.height)
                            lift()
                    }
                    onPressAndHold: if (!moved) lift()
                    onPositionChanged: m => {
                        const dy = sceneY(m) - pressY
                        if (Math.abs(dy) > 6)
                            moved = true
                        if (spaceLine.lifted)
                            spaceOrder.drag(dy)
                    }
                    onReleased: {
                        preventStealing = false
                        if (spaceLine.lifted)
                            spaceOrder.drop()
                        else if (!moved) {
                            Backend.selectSpace(model.slug)
                            Nav.go("board")
                        }
                    }
                    onCanceled: {
                        preventStealing = false
                        if (spaceLine.lifted)
                            spaceOrder.reset()
                    }
                }
                Grip {
                    id: spaceGrip
                    visible: Backend.spaces.count > 1
                    x: Theme.gap
                    anchors.verticalCenter: parent.verticalCenter
                    reorder: spaceOrder
                    index: spaceLine.index
                    name: model.name
                    Tag { name: "space:grip:" + model.slug }
                }
                Row {
                    x: spaceGrip.visible ? spaceGrip.x + spaceGrip.width + 4 : Theme.gapLarge
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 12
                    SpaceBadge { space: model.slug; size: 30; anchors.verticalCenter: parent.verticalCenter }
                    Column {
                        width: Math.max(40, spaceActions.x - parent.x - 42 - Theme.gap)
                        anchors.verticalCenter: parent.verticalCenter
                        Words { width: Math.min(implicitWidth, parent.width); text: model.name; strong: model.slug === Backend.space }
                        Row {
                            spacing: 6
                            Rectangle { objectName: "circle"; width: 8; height: 8; radius: Theme.pill(height); anchors.verticalCenter: parent.verticalCenter; color: model.sync === "offline" ? Theme.bad : model.sync === "connecting" ? Theme.warn : Theme.good }
                            Words { text: model.sync === "offline" ? "Offline" : model.sync === "connecting" ? "Connecting…" : model.sync === "reading" ? "Reading…" : model.sync === "polling" ? "Reading" : "Live"; size: Theme.small; tone: "faint" }
                        }
                    }
                }
                readonly property bool owns: Backend.isOwner(model.slug)
                onOwnsChanged: if (owns) Backend.loadReports(model.slug)
                Component.onCompleted: if (owns) Backend.loadReports(model.slug)
                Row {
                    id: spaceActions
                    anchors.right: parent.right
                    anchors.rightMargin: Theme.gap
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 2
                    Btn {
                        readonly property int open: Backend.reportsIn(model.slug).length
                        visible: spaceLine.owns
                        look: "ghost"
                        glyph: me.narrow ? "flag" : ""
                        text: me.narrow ? (open > 0 ? String(open) : "") : Mod.reportsButton(open)
                        Accessible.name: Mod.reportsButton(open)
                        onClicked: Nav.ask("reports", { space: model.slug })
                        Tag { name: "space:reports:" + model.slug }
                    }
                    Btn { look: "ghost"; text: "People"; onClicked: { Nav.peopleSpace = model.slug; Nav.peopleSheet = true } Tag { name: "space:people:" + model.slug } }
                    Btn { look: "ghost"; text: "Link again"; onClicked: { Nav.relinkSpace = model.slug; Nav.view = "door" } Tag { name: "space:relink:" + model.slug } }
                }
                Rectangle { visible: !spaceLine.lifted; anchors.bottom: parent.bottom; x: spaceGrip.visible ? 92 : 60; width: parent.width - x; height: 1; color: Theme.hairline }
            }
        }
        Item {
            width: parent.width
            height: 60
            Row {
                x: Theme.gapLarge
                anchors.verticalCenter: parent.verticalCenter
                spacing: Theme.gap
                Btn { text: "Join a space"; look: "plain"; onClicked: Nav.view = "door"; Tag { name: "settings:join" } }
                Btn { visible: Backend.desktop; text: "New space"; look: "plain"; onClicked: Backend.demo ? Backend.told(Backend.demoNoSpace) : Nav.go("newspace"); Tag { name: "settings:newspace" } }
                Btn { text: "Sync now"; look: "ghost"; glyph: "refresh"; onClicked: Backend.refresh() }
            }
        }
    }

    Section {
        title: "Order"
        Item {
            width: parent.width
            height: 64
            Words { x: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; text: "Spaces" }
            Segmented {
                anchors.right: parent.right
                anchors.rightMargin: 10
                anchors.verticalCenter: parent.verticalCenter
                width: Math.min(260, parent.width - 120)
                options: [{ id: "smart", name: "Smart" }, { id: "manual", name: "Manual" }]
                value: Backend.sorts.spaces
                tag: "sort:spaces:"
                onChose: v => Backend.setSorts({ sort_spaces: v })
            }
        }
        Item {
            width: parent.width
            height: 64
            Words { x: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; text: "Projects" }
            Segmented {
                anchors.right: parent.right
                anchors.rightMargin: 10
                anchors.verticalCenter: parent.verticalCenter
                width: Math.min(260, parent.width - 120)
                options: [{ id: "smart", name: "Smart" }, { id: "manual", name: "Manual" }]
                value: Backend.sorts.projects
                tag: "sort:projects:"
                onChose: v => Backend.setSorts({ sort_projects: v })
            }
        }
    }

    Section {
        title: "Projects in " + (Backend.spaceInfo(Backend.space) ? Backend.spaceInfo(Backend.space).name : "")
        Repeater {
            model: [Backend.projects, Backend.forgotten, Backend.archived]
            Repeater {
                id: group
                required property var modelData
                required property int index
                model: modelData
                Item {
                    required property var model
                    required property int index
                    width: parent ? parent.width : 0
                    height: 52
                    Row {
                        x: Theme.gapLarge
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 10
                        Rectangle { objectName: "circle"; width: 12; height: 12; radius: Theme.pill(height); color: Theme.projectInk(model.tint); anchors.verticalCenter: parent.verticalCenter }
                        Words { text: model.name; tone: group.index === 0 ? "ink" : "faint"; anchors.verticalCenter: parent.verticalCenter }
                        Pill { visible: group.index > 0; text: group.index === 1 ? "Forgotten" : "Archived"; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
                    }
                    Row {
                        anchors.right: parent.right
                        anchors.rightMargin: Theme.gap
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 2
                        Btn { look: "ghost"; glyph: "up"; text: ""; visible: group.index < 2 && Backend.sorts.projects === "manual" && Backend.canWrite(); onClicked: Backend.moveProject(model.name, -1); Tag { name: "project:up:" + model.name } }
                        Btn { look: "ghost"; glyph: "down"; text: ""; visible: group.index < 2 && Backend.sorts.projects === "manual" && Backend.canWrite(); onClicked: Backend.moveProject(model.name, 1); Tag { name: "project:down:" + model.name } }
                        Btn { look: "ghost"; text: group.index === 2 ? "Unarchive" : "Archive"; visible: Backend.myRole(Backend.space) === "owner"; onClicked: Backend.archiveProject(model.name, group.index !== 2); Tag { name: "project:archive:" + model.name } }
                    }
                    Rectangle { anchors.bottom: parent.bottom; x: 44; width: parent.width - x; height: 1; color: Theme.hairline }
                }
            }
        }
    }

    Section {
        title: "Due"
        visible: Backend.dueCards.count > 0
        Repeater {
            model: Backend.dueCards
            CardLine {
                required property var model
                width: parent ? parent.width : 0
                card: model
                reason: "due"
            }
        }
    }

    Section {
        title: "Your reader"
        visible: !Theme.touch
        Item {
            id: readerRow
            width: parent.width
            height: Math.max(56, readerText.implicitHeight + Theme.gapMedium * 2)
            TapHandler { onTapped: Nav.go("claude") }
            HoverHandler { cursorShape: Qt.PointingHandCursor }
            Tag { name: "settings:claude" }
            Row {
                x: Theme.gapLarge
                anchors.verticalCenter: parent.verticalCenter
                spacing: 12
                Spark { size: 20; anchors.verticalCenter: parent.verticalCenter }
                Column {
                    id: readerText
                    width: readerRow.width - Theme.gapLarge * 2 - 52
                    anchors.verticalCenter: parent.verticalCenter
                    Words { text: "What Claude did"; strong: true; width: parent.width }
                    Words { text: "What your reader handled on this machine"; size: Theme.small; tone: "faint"; width: parent.width; wrapMode: Text.Wrap }
                }
            }
            Icon { name: "right"; colour: Theme.faint; anchors.right: parent.right; anchors.rightMargin: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter }
        }
    }

    Section {
        visible: Backend.queued > 0
        title: "Waiting to send · " + Backend.queued
        Repeater {
            model: Backend.queue
            Item {
                required property var model
                width: parent.width
                height: Math.max(52, waitingRow.implicitHeight + Theme.gap * 2)
                Column {
                    id: waitingRow
                    x: Theme.gapLarge
                    width: parent.width - 120
                    anchors.verticalCenter: parent.verticalCenter
                    Words { text: model.what; width: parent.width; wrapMode: Text.Wrap }
                    Words { text: model.held.length ? model.held : model.space + " · " + Backend.ago(model.at); size: Theme.small; tone: "faint"; width: parent.width; wrapMode: Text.Wrap }
                }
                Btn { anchors.right: parent.right; anchors.rightMargin: Theme.gapMedium; anchors.verticalCenter: parent.verticalCenter; look: "ghost"; text: "Drop"; onClicked: Backend.dropQueued(model.n) }
            }
        }
    }

    Section {
        title: "People in " + (Backend.spaceInfo(Backend.space) ? Backend.spaceInfo(Backend.space).name : "")
        Repeater {
            model: Backend.people
            Item {
                required property var model
                required property int index
                width: parent.width
                height: 52
                Row {
                    x: Theme.gapLarge
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 10
                    Avatar { url: model.avatar; name: model.name; size: 32; anchors.verticalCenter: parent.verticalCenter }
                    Words { text: model.username; strong: true; anchors.verticalCenter: parent.verticalCenter }
                }
                Row {
                    anchors.right: parent.right
                    anchors.rightMargin: Theme.gapMedium
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: Theme.gap
                    readonly property bool blocked: Backend.isBlocked(model.username)
                    Btn {
                        visible: model.username !== Backend.myUsername(Backend.space)
                        look: "ghost"
                        text: parent.blocked ? Mod.UNBLOCK : "Block…"
                        anchors.verticalCenter: parent.verticalCenter
                        onClicked: parent.blocked ? Backend.unblock(model.username) : Nav.ask("block", { space: Backend.space, username: model.username, name: model.name })
                        Tag { name: "person:block:" + model.username }
                    }
                    Words { text: Backend.roleName(model.role); tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
                }
                Rectangle { visible: index < Backend.people.count - 1; anchors.bottom: parent.bottom; x: 60; width: parent.width - x; height: 1; color: Theme.hairline }
                TapHandler { onTapped: { Backend.setAssignee(model.username); Nav.go("board") } }
                HoverHandler { cursorShape: Qt.PointingHandCursor }
                Tag { name: "person:" + model.username }
            }
        }
    }

    Section {
        title: "Account"
        Item {
            width: parent.width
            height: Math.max(60, account.implicitHeight + Theme.gapMedium * 2)
            Words { id: account; objectName: "settings:account"; x: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; text: Backend.signedIn.length ? "Signed in as " + Backend.signedIn : "Not signed in. Your spaces still work with their codes."; tone: "soft"; width: parent.width - x - signButton.width - Theme.gapMedium - Theme.gap; wrapMode: Text.Wrap }
            Btn {
                id: signButton
                anchors.right: parent.right
                anchors.rightMargin: Theme.gapMedium
                anchors.verticalCenter: parent.verticalCenter
                look: "plain"
                text: Backend.signedIn.length ? "Sign out" : "Sign in"
                onClicked: Backend.signedIn.length ? Backend.signOut() : Nav.view = "door"
            }
        }
        Rectangle { width: parent.width - Theme.gapLarge; x: Theme.gapLarge; height: 1; color: Theme.hairline }
        Item {
            width: parent.width
            height: 56
            TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: Nav.ask("profile", {}) }
            HoverHandler { cursorShape: Qt.PointingHandCursor }
            Tag { name: "settings:delete-profile" }
            Row {
                x: Theme.gapLarge
                anchors.verticalCenter: parent.verticalCenter
                spacing: 12
                Icon { name: "trash"; size: 18; colour: Theme.bad; anchors.verticalCenter: parent.verticalCenter }
                Words { text: Mod.PROFILE_ROW; tone: "bad"; anchors.verticalCenter: parent.verticalCenter }
            }
        }
        Rectangle { width: parent.width - Theme.gapLarge; x: Theme.gapLarge; height: 1; color: Theme.hairline }
        Item {
            width: parent.width
            height: 56
            TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: Nav.ask("blocked", {}) }
            HoverHandler { cursorShape: Qt.PointingHandCursor }
            Tag { name: "settings:blocked" }
            Row {
                x: Theme.gapLarge
                anchors.verticalCenter: parent.verticalCenter
                spacing: 12
                Icon { name: "block"; size: 18; colour: Theme.soft; anchors.verticalCenter: parent.verticalCenter }
                Words { text: Mod.BLOCKED_PEOPLE; anchors.verticalCenter: parent.verticalCenter }
            }
            Words { anchors.right: chevron.left; anchors.rightMargin: Theme.gap; anchors.verticalCenter: parent.verticalCenter; text: Backend.blockedList.length; numbers: true; tone: "faint"; Tag { name: "settings:blocked-count" } }
            Icon { id: chevron; name: "right"; colour: Theme.faint; anchors.right: parent.right; anchors.rightMargin: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter }
        }
    }

    Section {
        title: "Sample data"
        visible: !Backend.demo
        Item {
            width: parent.width
            height: Math.max(64, sampleTry.implicitHeight + Theme.gapMedium * 2)
            Words { id: sampleTry; x: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; width: parent.width - x - tryButton.width - Theme.gapLarge * 2; text: "See P99 with made-up cards. Your own spaces stay as they are, and nothing you do there is saved."; tone: "soft"; wrapMode: Text.Wrap }
            Btn {
                id: tryButton
                anchors.right: parent.right
                anchors.rightMargin: Theme.gapLarge
                anchors.verticalCenter: parent.verticalCenter
                text: "Try sample data"
                onClicked: Backend.startDemo()
                Tag { name: "settings:sample-try" }
            }
        }
    }

    Section {
        objectName: "updates"
        title: "Updates"
        visible: Backend.desktop
        Item {
            width: parent.width
            height: Math.max(64, autoUpdate.implicitHeight + Theme.gapMedium * 2)
            Toggle {
                id: autoUpdate
                anchors.fill: parent
                anchors.leftMargin: Theme.gapLarge
                anchors.rightMargin: Theme.gapLarge
                text: "Download new versions by myself"
                checked: Backend.autoUpdate
                onToggled: Backend.setAutoUpdate(checked)
                Tag { name: "settings:auto-update" }
            }
        }
        Item {
            width: parent.width
            height: Math.max(64, updateWords.implicitHeight + Theme.gapMedium * 2)
            Words {
                id: updateWords
                x: Theme.gapLarge
                anchors.verticalCenter: parent.verticalCenter
                width: parent.width - x - updateButton.width - Theme.gapLarge * 2
                wrapMode: Text.Wrap
                tone: Backend.updateError.length ? "danger" : "soft"
                text: Backend.updateError.length ? Backend.updateError
                    : Backend.installNewer ? "A newer P99 is installed. Restart to use it."
                    : Backend.updateStaged.length ? "P99 " + Backend.updateStaged + " is ready."
                    : Backend.updateVersion.length ? "P99 " + Backend.updateVersion + " is available."
                    : Backend.updateChecking ? "Checking…" : "You have the latest version this P99 knows of."
            }
            Btn {
                id: updateButton
                anchors.right: parent.right
                anchors.rightMargin: Theme.gapLarge
                anchors.verticalCenter: parent.verticalCenter
                look: Backend.installNewer || Backend.updateStaged.length ? "primary" : "plain"
                text: Backend.installNewer ? "Restart" : Backend.updateStaged.length ? "Restart to update" : Backend.updateVersion.length ? "Update" : "Check for updates"
                enabled: !Backend.updateChecking
                onClicked: Backend.installNewer ? Backend.restartApp() : Backend.updateStaged.length ? Backend.restartToUpdate() : Backend.updateVersion.length ? Backend.updateNow() : Backend.checkUpdate()
                Tag { name: "settings:check-updates" }
            }
        }
    }

    Section {
        objectName: "command"
        title: "Command line"
        visible: Backend.desktop && !Theme.touch && Backend.commandSaid.length > 0
        Item {
            width: parent.width
            height: Math.max(64, commandWords.implicitHeight + Theme.gapMedium * 2)
            Tag { name: "settings:command" }
            Column {
                id: commandWords
                x: Theme.gapLarge
                anchors.verticalCenter: parent.verticalCenter
                width: parent.width - x - (commandButton.visible ? commandButton.width + Theme.gapLarge : 0) - Theme.gapLarge
                Words { text: "Install p99 and its skill"; strong: true; width: parent.width }
                Words { text: Backend.commandSaid; size: Theme.small; tone: "faint"; width: parent.width; wrapMode: Text.Wrap; Tag { name: "settings:command-said" } }
            }
            Btn {
                id: commandButton
                visible: Backend.commandAction.length > 0
                anchors.right: parent.right
                anchors.rightMargin: Theme.gapLarge
                anchors.verticalCenter: parent.verticalCenter
                look: "plain"
                text: Backend.commandBusy ? (Backend.commandAction === "update" ? "Updating…" : "Installing…") : Backend.commandAction === "update" ? "Update" : "Install"
                enabled: !Backend.commandBusy
                onClicked: Backend.installCommand()
                Tag { name: "settings:command-install" }
            }
        }
    }

    Section {
        title: "About"
        Item {
            width: parent.width
            height: 56
            TapHandler { onTapped: Nav.go("licences") }
            HoverHandler { cursorShape: Qt.PointingHandCursor }
            Tag { name: "settings:licences" }
            Words { x: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; text: "Licences"; width: parent.width - x - 48 }
            Icon { name: "right"; colour: Theme.faint; anchors.right: parent.right; anchors.rightMargin: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter }
        }
        Item {
            width: parent.width
            height: 64
            Row {
                x: Theme.gapLarge
                anchors.verticalCenter: parent.verticalCenter
                spacing: 12
                AppIcon { size: 36; anchors.verticalCenter: parent.verticalCenter }
                Column {
                    anchors.verticalCenter: parent.verticalCenter
                    Words { text: "P99"; strong: true }
                    Words { text: (Qt.application.version.length ? "Version " + Qt.application.version : "") + (Backend.runningBuild.length ? " · build " + Backend.runningBuild : "") + (Backend.mode === "fixture" ? " · sample data" : ""); size: Theme.small; tone: "faint"; Tag { name: "settings:version" } }
                }
            }
        }
    }
}
