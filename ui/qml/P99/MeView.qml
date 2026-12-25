import QtQuick
import QtQuick.Controls.Basic
import P99

Page {
    id: me
    maxWidth: 640
    readonly property bool narrow: Nav.cls === "narrow"
    property string leaving: ""
    readonly property bool spaceStacks: width < Theme.span(320)
    readonly property int spaceStep: Theme.fit(56) + (spaceStacks ? Theme.reach(Theme.control) : 0)
    readonly property bool dirty: Backend.profile !== null && ((nameField.typed && nameField.text.trim() !== (Backend.profile.name || "")) || (userField.typed && userField.text.trim() !== (Backend.profile.username || "")))

    function save() {
        if (!dirty || saveButton.waiting)
            return
        const name = nameField.text, user = userField.text
        saveButton.track(Backend.setProfile(nameField.typed && name.trim() !== Backend.profile.name ? name.trim() : "", userField.typed && user.trim() !== Backend.profile.username ? user.trim() : "", () => {
            Drafts.drop("profile:name", name)
            Drafts.drop("profile:username", user)
        }))
    }

    Component.onCompleted: { Backend.loadProfile(); Backend.loadDue() }

    function choosePicture() {
        if (Backend.pictureChooser) {
            const url = Backend.pictureChooser()
            if (url)
                pictureWork.track(Backend.setPicture(url))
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
                onAccepted: if (selectedFiles.length) pictureWork.track(Backend.setPicture(String(selectedFiles[0])))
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
        radius: Theme.radiusChip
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

    Item {
        visible: Nav.cls !== "wide"
        width: parent.width
        height: visible ? Theme.fit(48) : 0
        Row {
            x: Nav.cls === "narrow" ? Theme.gapLarge : 4
            anchors.bottom: parent.bottom
            spacing: 10
            AppIcon { size: 32; anchors.verticalCenter: parent.verticalCenter }
            Words { text: "P99"; strong: true; size: Theme.large; anchors.verticalCenter: parent.verticalCenter }
        }
        Tag { name: "settings:brand" }
    }

    Section {
        objectName: "settings:sample"
        title: "Sample data"
        visible: Backend.demo
        Item {
            width: parent.width
            height: sampleSaid.implicitHeight + Theme.gapMedium * 2
            Words { id: sampleSaid; x: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; width: parent.width - x * 2; text: Backend.demoNote; tone: "soft"; wrapMode: Text.Wrap; Tag { name: "settings:sample-said" } }
        }
        Flow {
            x: Theme.gapLarge
            width: parent.width - x * 2
            spacing: Theme.gap
            bottomPadding: Theme.gapMedium
            Btn { visible: !Backend.ownSpaces; look: "primary"; text: "Sign in"; onClicked: Backend.leaveDemo("door"); Tag { name: "settings:sample-signin" } }
            Btn { text: "Reset sample data"; onClicked: Backend.resetDemo(); Tag { name: "settings:sample-reset" } }
            Btn { look: Backend.ownSpaces ? "primary" : "ghost"; face: Theme.controlLarge; text: Backend.ownSpaces ? "Back to your spaces" : "Leave sample data"; onClicked: Backend.leaveDemo(""); Tag { name: "settings:sample-leave" } }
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
                enabled: Backend.profile !== null && !pictureWork.waiting
                activeFocusOnTab: Backend.profile !== null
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

                Busy { id: pictureWork }
                Avatar { objectName: "profile:face"; anchors.fill: parent; size: card.face; who: Backend.me.username; url: Backend.me.avatar; name: Backend.me.name; opacity: pictureWork.showing ? pictureWork.breath : 1 }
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
                    onOpened: {
                        Nav.menu = pictureMenu
                        if (byKeys)
                            chooseRow.forceActiveFocus()
                    }
                    onClosed: {
                        if (Nav.menu === pictureMenu)
                            Nav.menu = null
                        if (byKeys)
                            avatarButton.forceActiveFocus()
                    }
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
                            onChosen: { pictureMenu.close(); pictureWork.track(Backend.clearPicture()) }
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
                        keep: "profile:name"
                        fresh: (Backend.profile ? Backend.profile.name : Backend.me.name) || ""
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
                        keep: "profile:username"
                        fresh: (Backend.profile ? Backend.profile.username : Backend.me.username) || ""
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
                    text: "Save"
                    enabled: me.dirty
                    opacity: me.dirty || waiting ? 1 : 0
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
            height: Theme.fit(64)
            Segmented {
                anchors.fill: parent
                anchors.leftMargin: Theme.gapLarge
                anchors.rightMargin: Theme.gapLarge
                anchors.topMargin: 10
                anchors.bottomMargin: 10
                options: [{ id: "light", name: "Light" }, { id: "dark", name: "Dark" }, { id: "system", name: "Match system" }]
                value: Backend.theme
                tag: "theme:"
                onChose: v => Backend.setTheme(v)
            }
        }
        PickRow {
            title: "Font style"
            options: [{ id: "default", name: "Default", glyph: "p99" }, { id: "system", name: "System", glyph: Theme.touch ? "handset" : "display" }]
            value: Backend.font
            tag: "font:"
            onChose: v => Backend.setFont(v)
        }
        PickRow {
            title: "Code font"
            options: [{ id: "jetbrains-mono", name: "JetBrains Mono", family: "P99 Mono" }, { id: "system", name: "System" }]
            value: Backend.codeFont
            tag: "code-font:"
            onChose: v => Backend.setCodeFont(v)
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
            height: visible ? orderHelp.implicitHeight + 25 : 0
            Words { id: orderHelp; width: parent.width - x * 2; wrapMode: Text.WordWrap; x: Theme.gapLarge; anchors.bottom: parent.bottom; anchors.bottomMargin: 4; text: "Drag to set the order of your spaces."; size: Theme.small; tone: "faint"; Tag { name: "space:order-help" } }
        }
        Reorder {
            id: spaceOrder
            step: me.spaceStep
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
                height: me.spaceStep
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
                    y: (Theme.fit(56) - height) / 2
                    spacing: 12
                    SpaceBadge { space: model.slug; size: 30; anchors.verticalCenter: parent.verticalCenter }
                    Column {
                        anchors.verticalCenter: parent.verticalCenter
                        Words { text: model.name; strong: model.slug === Backend.space; width: Math.min(implicitWidth, spaceLine.width - parent.parent.x - 42 - (me.spaceStacks ? Theme.gapLarge : spaceActs.width + Theme.gap * 2)) }
                        Row {
                            spacing: 6
                            Rectangle { objectName: "circle"; width: 8; height: 8; radius: Theme.pill(height); anchors.verticalCenter: parent.verticalCenter; color: model.sync === "offline" ? Theme.bad : model.sync === "connecting" ? Theme.warn : Theme.good }
                            Words { text: model.sync === "offline" ? "Offline" : model.sync === "connecting" ? "Connecting…" : model.sync === "reading" ? "Reading…" : model.sync === "polling" ? "Reading" : "Live"; size: Theme.small; tone: "faint" }
                        }
                    }
                }
                Row {
                    id: spaceActs
                    anchors.right: parent.right
                    anchors.rightMargin: Theme.gap
                    y: me.spaceStacks ? Theme.fit(56) - 4 : (parent.height - height) / 2
                    spacing: 2
                    Btn { look: "ghost"; text: "People"; onClicked: { Nav.peopleSpace = model.slug; Nav.peopleSheet = true } Tag { name: "space:people:" + model.slug } }
                    Btn { look: "ghost"; text: "Link again"; onClicked: { Nav.relinkSpace = model.slug; Nav.view = "door" } Tag { name: "space:relink:" + model.slug } }
                }
                Rectangle { visible: !spaceLine.lifted; anchors.bottom: parent.bottom; x: spaceGrip.visible ? 92 : 60; width: parent.width - x; height: 1; color: Theme.hairline }
            }
        }
        Repeater {
            model: Backend.doorSpaces
            Item {
                id: leaveLine
                required property var model
                readonly property bool asking: me.leaving === model.handle
                readonly property string handle: model.handle
                Component.onDestruction: if (me.leaving === handle) me.leaving = ""
                readonly property string host: Backend.hostOf(model.address)
                visible: model.linked
                width: parent.width
                height: visible ? leaveBody.height + 2 * Theme.gap : 0
                Column {
                    id: leaveBody
                    x: Theme.gapLarge
                    y: Theme.gap
                    width: parent.width - 2 * Theme.gapLarge
                    spacing: Theme.gap
                    Item {
                        visible: !leaveLine.asking
                        width: parent.width
                        height: Math.max(leaveNames.height, leaveButton.height)
                        Column {
                            id: leaveNames
                            width: parent.width - leaveButton.width - Theme.gap
                            anchors.verticalCenter: parent.verticalCenter
                            Words { width: parent.width; text: leaveLine.host; elide: Text.ElideMiddle; Tag { name: "space:accepted:address:" + leaveLine.model.handle } }
                            Words { width: parent.width; text: leaveLine.model.name + " · on the shared sign-in"; size: Theme.small; tone: "faint"; elide: Text.ElideRight }
                        }
                        Btn {
                            id: leaveButton
                            anchors.right: parent.right
                            anchors.verticalCenter: parent.verticalCenter
                            look: "ghost"
                            text: "Leave"
                            Accessible.name: "Leave " + leaveLine.host
                            onClicked: me.leaving = leaveLine.model.handle
                            Tag { name: "space:leave:" + leaveLine.model.handle }
                        }
                    }
                    Words {
                        visible: leaveLine.asking
                        width: parent.width
                        wrapMode: Text.Wrap
                        text: "Leave " + leaveLine.host + "? It goes off your list here and in the app. To come back, join it again with its link."
                        Tag { name: "space:leave:ask:" + leaveLine.model.handle }
                    }
                    Row {
                        visible: leaveLine.asking
                        spacing: Theme.gap
                        Btn {
                            id: leaveSure
                            look: "danger"
                            text: "Leave"
                            onClicked: leaveSure.track(Backend.leaveSpace(leaveLine.model.handle))
                            Tag { name: "space:leave:sure:" + leaveLine.model.handle }
                        }
                        Btn {
                            look: "ghost"
                            text: "Cancel"
                            enabled: !leaveSure.waiting
                            onClicked: me.leaving = ""
                            Tag { name: "space:leave:cancel:" + leaveLine.model.handle }
                        }
                    }
                }
                Rectangle { anchors.bottom: parent.bottom; x: Theme.gapLarge; width: parent.width - x; height: 1; color: Theme.hairline }
                Tag { name: "space:accepted:" + leaveLine.model.handle }
            }
        }
        Item {
            width: parent.width
            height: Math.max(Theme.fit(60), joins.height + 16)
            Flow {
                id: joins
                x: Theme.gapLarge
                width: parent.width - x * 2
                anchors.verticalCenter: parent.verticalCenter
                spacing: Theme.gap
                Btn { text: "Join a space"; look: "plain"; onClicked: Nav.view = "door"; Tag { name: "settings:join" } }
                Btn { visible: Backend.desktop; text: "New space"; look: "plain"; onClicked: Backend.demo ? Backend.told(Backend.demoNoSpace) : Nav.go("newspace"); Tag { name: "settings:newspace" } }
                Btn { text: "Sync now"; look: "ghost"; glyph: "refresh"; onClicked: track(Backend.refresh()); Tag { name: "settings:sync" } }
            }
        }
    }

    Section {
        title: "Order"
        Item {
            width: parent.width
            height: Theme.fit(64)
            Words { x: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; text: "Spaces" }
            Segmented {
                anchors.right: parent.right
                anchors.rightMargin: Theme.gapLarge
                anchors.verticalCenter: parent.verticalCenter
                width: Math.min(Theme.span(260), parent.width - Theme.span(120))
                options: [{ id: "smart", name: "Smart" }, { id: "manual", name: "Manual" }]
                value: Backend.sorts.spaces
                tag: "sort:spaces:"
                onChose: v => track(Backend.setSorts({ sort_spaces: v }))
            }
        }
        Item {
            width: parent.width
            height: Theme.fit(64)
            Words { x: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; text: "Projects" }
            Segmented {
                anchors.right: parent.right
                anchors.rightMargin: Theme.gapLarge
                anchors.verticalCenter: parent.verticalCenter
                width: Math.min(Theme.span(260), parent.width - Theme.span(120))
                options: [{ id: "smart", name: "Smart" }, { id: "manual", name: "Manual" }]
                value: Backend.sorts.projects
                tag: "sort:projects:"
                onChose: v => track(Backend.setSorts({ sort_projects: v }))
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
                    id: projectLine
                    required property var model
                    required property int index
                    readonly property bool last: index === group.count - 1 && [Backend.forgotten, Backend.archived].slice(group.index).every(m => m.count === 0)
                    width: parent ? parent.width : 0
                    readonly property bool stacked: projectActs.width > 0 && width - projectActs.width - Theme.gapLarge * 2 - 22 < Theme.span(90)
                    height: Math.max(Theme.fit(52), projectNames.height + (stacked ? projectActs.height + 4 : 0) + Theme.gap * 2)
                    Grid {
                        id: projectNames
                        readonly property real room: parent.width - (projectLine.stacked ? 0 : projectActs.width) - Theme.gapLarge * 2 - 22
                        columns: group.index === 0 || room > Theme.span(180) ? 3 : 2
                        verticalItemAlignment: Grid.AlignVCenter
                        x: Theme.gapLarge
                        y: projectLine.stacked ? Theme.gap + 4 : (parent.height - height) / 2
                        spacing: 10
                        Rectangle { objectName: "circle"; width: 12; height: 12; radius: Theme.pill(height); color: Theme.projectInk(model.tint) }
                        Words { text: model.name; tone: group.index === 0 ? "ink" : "faint"; width: Math.min(implicitWidth, Math.max(0, projectNames.room - (group.index === 0 || projectNames.columns === 2 ? 0 : projectState.width + 10))) }
                        Item { visible: projectNames.columns === 2; width: 12; height: 1 }
                        Pill { id: projectState; visible: group.index > 0; text: group.index === 1 ? "Forgotten" : "Archived"; tone: "faint" }
                    }
                    Row {
                        id: projectActs
                        anchors.right: parent.right
                        anchors.rightMargin: Theme.gap
                        y: projectLine.stacked ? parent.height - height - Theme.gap / 2 : (parent.height - height) / 2
                        spacing: 2
                        Btn { look: "ghost"; glyph: "up"; text: ""; visible: group.index < 2 && Backend.sorts.projects === "manual" && Backend.canWrite(); onClicked: Backend.moveProject(model.name, -1); Tag { name: "project:up:" + model.name } }
                        Btn { look: "ghost"; glyph: "down"; text: ""; visible: group.index < 2 && Backend.sorts.projects === "manual" && Backend.canWrite(); onClicked: Backend.moveProject(model.name, 1); Tag { name: "project:down:" + model.name } }
                        Btn { look: "ghost"; text: group.index === 2 ? "Unarchive" : "Archive"; visible: Backend.myRole(Backend.space) === "owner"; onClicked: track(Backend.archiveProject(model.name, group.index !== 2)); Tag { name: "project:archive:" + model.name } }
                    }
                    Rectangle { visible: !projectLine.last; anchors.bottom: parent.bottom; x: 44; width: parent.width - x; height: 1; color: Theme.hairline }
                }
            }
        }
    }

    Section {
        objectName: "due"
        title: "Due"
        bare: true
        visible: Backend.dueCards.count > 0
        CardGrid {
            readonly property int side: narrow ? Theme.gapMedium : 0
            whole: true
            tag: "due"
            x: side
            width: (parent ? parent.width : 0) - side * 2 + Theme.gap
            model: Backend.dueCards
            onStepped: tile => me.reveal(tile)
        }
    }

    Section {
        objectName: "agents"
        title: "Agents"
        visible: !Theme.touch || connected.wanted
        Item {
            id: agentsRow
            visible: !Theme.touch
            width: parent.width
            height: visible ? Math.max(64, agentsText.implicitHeight + Theme.gapMedium * 2) : 0
            TapHandler { onTapped: Nav.go("agents") }
            HoverHandler { cursorShape: Qt.PointingHandCursor }
            Tag { name: "settings:agents" }
            Row {
                x: Theme.gapLarge
                anchors.verticalCenter: parent.verticalCenter
                spacing: 12
                Icon { name: "eye"; size: 20; colour: Theme.soft; anchors.verticalCenter: parent.verticalCenter }
                Column {
                    id: agentsText
                    width: agentsRow.width - Theme.gapLarge * 2 - 52
                    anchors.verticalCenter: parent.verticalCenter
                    Words { text: "What your agents did"; strong: true; width: parent.width; Tag { name: "settings:agents-title" } }
                    Words { text: "Every change an agent made for you from this computer, and what your reader heard"; size: Theme.small; tone: "faint"; width: parent.width; wrapMode: Text.Wrap }
                }
            }
            Icon { name: "right"; colour: Theme.faint; anchors.right: parent.right; anchors.rightMargin: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter }
            Rectangle { visible: commandRow.visible || connected.wanted; anchors.bottom: parent.bottom; x: Theme.gapLarge + 32; width: parent.width - x; height: 1; color: Theme.hairline }
        }
        Item {
            id: commandRow
            objectName: "command"
            visible: Backend.desktop && !Theme.touch && Backend.commandSaid.length > 0
            width: parent.width
            height: visible ? Math.max(64, commandWords.implicitHeight + Theme.gapMedium * 2) : 0
            Tag { name: "settings:command" }
            Row {
                x: Theme.gapLarge
                anchors.verticalCenter: parent.verticalCenter
                spacing: 12
                Icon { name: "terminal"; size: 20; colour: Theme.soft; anchors.verticalCenter: parent.verticalCenter }
                Column {
                    id: commandWords
                    width: commandRow.width - Theme.gapLarge * 2 - 32 - (commandButton.visible ? commandButton.width + Theme.gapLarge : 0)
                    anchors.verticalCenter: parent.verticalCenter
                    Words { text: "Install p99 and its skill for your agents"; strong: true; width: parent.width; wrapMode: Text.Wrap; Tag { name: "settings:command-title" } }
                    Words { text: Backend.commandSaid; size: Theme.small; tone: "faint"; width: parent.width; wrapMode: Text.Wrap; Tag { name: "settings:command-said" } }
                }
            }
            Btn {
                id: commandButton
                visible: Backend.commandAction.length > 0
                anchors.right: parent.right
                anchors.rightMargin: Theme.gapLarge
                anchors.verticalCenter: parent.verticalCenter
                look: "plain"
                text: Backend.commandAction === "update" ? "Update" : "Install"
                busy: Backend.commandBusy
                onClicked: track(Backend.installCommand())
                Tag { name: "settings:command-install" }
            }
            Rectangle { visible: connected.wanted; anchors.bottom: parent.bottom; x: Theme.gapLarge; width: parent.width - x; height: 1; color: Theme.hairline }
        }
        ConnectedList { id: connected }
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
                    width: parent.width - Theme.span(120)
                    anchors.verticalCenter: parent.verticalCenter
                    Words { text: model.what; width: parent.width; wrapMode: Text.Wrap }
                    Words { text: model.held.length ? model.held : model.space + " · " + Backend.ago(model.at); size: Theme.small; tone: "faint"; width: parent.width; wrapMode: Text.Wrap }
                }
                Btn { anchors.right: parent.right; anchors.rightMargin: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; look: "ghost"; text: "Drop"; onClicked: Backend.dropQueued(model.n) }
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
                height: Theme.fit(52)
                Row {
                    x: Theme.gapLarge
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 10
                    Avatar { url: model.avatar; name: model.name; size: 32; anchors.verticalCenter: parent.verticalCenter }
                    Words { text: model.username; strong: true; width: Math.min(implicitWidth, parent.parent.width - roleWords.width - Theme.gapLarge * 3 - 42); anchors.verticalCenter: parent.verticalCenter }
                }
                Words { id: roleWords; width: Math.min(implicitWidth, parent.width * 0.55); horizontalAlignment: Text.AlignRight; elide: Text.ElideRight; anchors.right: parent.right; anchors.rightMargin: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; text: model.roleWords; tone: "faint"; Tag { name: "person:role:" + model.username } }
                Rectangle { visible: index < Backend.people.count - 1; anchors.bottom: parent.bottom; x: 60; width: parent.width - x; height: 1; color: Theme.hairline }
                TapHandler { onTapped: { Backend.setAssignee(model.username); Nav.go("board") } }
                HoverHandler { cursorShape: Qt.PointingHandCursor }
                Tag { name: "person:" + model.username }
            }
        }
    }

    Section {
        title: "Account"
        visible: !Backend.demo
        Item {
            id: whoRow
            width: parent.width
            height: Math.max(64, whoText.implicitHeight + Theme.gapMedium * 2)
            Avatar { id: whoFace; visible: Backend.known; x: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; size: 40; url: Backend.me.avatar; name: Backend.me.name || Backend.me.username || Backend.me.email; Tag { name: "account:face" } }
            Column {
                id: whoText
                x: whoFace.visible ? whoFace.x + whoFace.width + Theme.gapMedium : Theme.gapLarge
                width: parent.width - x - Theme.gapLarge - (firstSign.visible ? firstSign.width + Theme.gapLarge : 0)
                anchors.verticalCenter: parent.verticalCenter
                Words { width: parent.width; strong: true; elide: Text.ElideRight; text: !Backend.known ? "Not signed in" : Backend.me.name && Backend.me.username ? Backend.me.name + " @" + Backend.me.username : Backend.me.name || (Backend.me.username ? "@" + Backend.me.username : Backend.me.email || "Signed in"); Tag { name: "account:who" } }
                Words { objectName: "settings:account"; width: parent.width; size: Theme.small; tone: "faint"; wrapMode: Text.Wrap; text: Backend.knownThrough || "Sign in with your e-mail, or join a space with its address and your P99 code."; Tag { name: "account:through" } }
            }
            Btn {
                id: firstSign
                visible: !Backend.known
                anchors.right: parent.right
                anchors.rightMargin: Theme.gapLarge
                anchors.verticalCenter: parent.verticalCenter
                look: "plain"
                text: "Sign in"
                onClicked: Nav.view = "door"
                Tag { name: "account:signin" }
            }
            Rectangle { visible: sharedRow.visible; anchors.bottom: parent.bottom; x: whoText.x; width: parent.width - x; height: 1; color: Theme.hairline }
        }
        Item {
            id: sharedRow
            visible: Backend.known
            readonly property real room: width - whoText.x - Theme.gapLarge
            readonly property bool roomy: room - signButton.width - Theme.gapLarge >= Theme.span(150)
            readonly property real tall: sharedText.height + (roomy ? 0 : signButton.height + Theme.gap)
            width: parent.width
            height: visible ? Math.max(64, tall + Theme.gapMedium * 2) : 0
            Icon { id: sharedGlyph; name: Backend.signedIn.length ? "link" : "search"; size: 20; colour: Theme.soft; x: whoFace.x + (whoFace.width - width) / 2; anchors.verticalCenter: parent.verticalCenter }
            Column {
                id: sharedText
                x: whoText.x
                y: (parent.height - parent.tall) / 2
                width: sharedRow.room - (sharedRow.roomy ? signButton.width + Theme.gapLarge : 0)
                Words { width: parent.width; strong: true; wrapMode: Text.Wrap; text: Backend.signedIn.length ? "Shared sign-in" : "Find your spaces on another device"; Tag { name: "account:shared" } }
                Words {
                    width: parent.width
                    size: Theme.small
                    tone: "faint"
                    wrapMode: Text.Wrap
                    text: Backend.signedIn.length
                        ? "Sign out ends only the shared sign-in on this device. " + (Backend.spaces.count ? "Your spaces stay here with their keys and codes." : "Your spaces stay as they are.") + (Theme.touch ? " Notifications here stop until you open P99 again." : "")
                        : "The shared sign-in lists your spaces by your e-mail wherever you use P99. The spaces here work without it."
                    Tag { name: "account:shared-said" }
                }
            }
            Btn {
                id: signButton
                x: sharedRow.roomy ? parent.width - width - Theme.gapLarge : sharedText.x
                y: sharedRow.roomy ? (parent.height - height) / 2 : sharedText.y + sharedText.height + Theme.gap
                look: "plain"
                text: Backend.signedIn.length ? "Sign out" : "Add e-mail"
                onClicked: Backend.signedIn.length ? track(Backend.signOut()) : Nav.view = "door"
                Tag { name: "settings:sign" }
            }
        }
        SignInsList {}
    }

    Section {
        title: "Sample data"
        visible: !Backend.demo
        Item {
            width: parent.width
            readonly property real room: width - Theme.gapLarge * 2
            readonly property bool roomy: room - tryButton.width - Theme.gapLarge >= Theme.span(150)
            readonly property real tall: sampleTry.height + (roomy ? 0 : tryButton.height + Theme.gap)
            height: Math.max(64, tall + Theme.gapMedium * 2)
            Words { id: sampleTry; x: Theme.gapLarge; y: (parent.height - parent.tall) / 2; width: parent.room - (parent.roomy ? tryButton.width + Theme.gapLarge : 0); text: "See P99 with made-up cards. Your own spaces stay as they are, and nothing you do there is saved."; tone: "soft"; wrapMode: Text.Wrap }
            Btn {
                id: tryButton
                x: parent.roomy ? parent.width - width - Theme.gapLarge : sampleTry.x
                y: parent.roomy ? (parent.height - height) / 2 : sampleTry.y + sampleTry.height + Theme.gap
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
            height: Math.max(64, autoUpdate.implicitHeight + Theme.gap * 2)
            Toggle {
                id: autoUpdate
                anchors.fill: parent
                anchors.leftMargin: Theme.gapLarge
                anchors.rightMargin: Theme.gapLarge
                text: "Update automatically"
                detail: "P99 downloads a new version when one is out and installs it at the next restart."
                checked: Backend.autoUpdate
                onToggled: Backend.setAutoUpdate(checked)
                Tag { name: "settings:auto-update" }
            }
            Rectangle { anchors.bottom: parent.bottom; x: Theme.gapLarge; width: parent.width - x; height: 1; color: Theme.hairline }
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
                    : Backend.updateStaged.length ? "P99 " + Backend.updateStaged + " is downloaded. It installs when P99 restarts."
                    : Backend.updateVersion.length ? "P99 " + Backend.updateVersion + " is available." + (Backend.runningVersion.length ? " You have " + Backend.runningVersion + "." : "")
                    : Backend.updateChecking ? "Looking for a new version…"
                    : Backend.runningVersion.length ? "P99 " + Backend.runningVersion + " is up to date." : "P99 is up to date."
                Tag { name: "settings:update-words" }
            }
            Btn {
                id: updateButton
                anchors.right: parent.right
                anchors.rightMargin: Theme.gapLarge
                anchors.verticalCenter: parent.verticalCenter
                look: Backend.installNewer || Backend.updateStaged.length ? "primary" : "plain"
                text: Backend.installNewer ? "Restart" : Backend.updateStaged.length ? "Restart to update" : Backend.updateVersion.length ? "Update" : "Check for updates"
                busy: Backend.updateChecking
                onClicked: Backend.installNewer ? track(Backend.restartApp()) : Backend.updateStaged.length ? track(Backend.restartToUpdate()) : Backend.updateVersion.length ? track(Backend.updateNow()) : track(Backend.checkUpdate())
                Tag { name: "settings:check-updates" }
            }
        }
    }

    Section {
        title: "About"
        Item {
            width: parent.width
            height: Theme.fit(56)
            visible: !Theme.touch || Nav.keyboardSeen
            TapHandler { onTapped: Nav.keysSheet = true }
            HoverHandler { cursorShape: Qt.PointingHandCursor }
            Tag { name: "settings:keys" }
            Words { x: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; text: "Keyboard shortcuts"; width: parent.width - x - 80 }
            Rectangle {
                anchors.right: parent.right; anchors.rightMargin: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter
                width: height; height: Theme.fit(24); radius: 6
                color: Theme.raised; border.width: 1; border.color: Theme.hairline
                Words { anchors.centerIn: parent; text: "?"; strong: true; size: Theme.small }
            }
        }
        Item {
            width: parent.width
            height: Theme.fit(56)
            TapHandler { onTapped: Nav.go("licences") }
            HoverHandler { cursorShape: Qt.PointingHandCursor }
            Tag { name: "settings:licences" }
            Words { x: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; text: "Licences"; width: parent.width - x - 48 }
            Icon { name: "right"; colour: Theme.faint; anchors.right: parent.right; anchors.rightMargin: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter }
        }
        Item {
            id: aboutRow
            width: parent.width
            height: Math.max(56, aboutWords.implicitHeight + Theme.gapMedium * 2)
            Row {
                x: Theme.gapLarge
                anchors.verticalCenter: parent.verticalCenter
                spacing: 12
                AppIcon { size: 32; anchors.verticalCenter: parent.verticalCenter; Tag { name: "settings:app-icon" } }
                Column {
                    id: aboutWords
                    width: aboutRow.width - Theme.gapLarge * 2 - 44
                    anchors.verticalCenter: parent.verticalCenter
                    Words { text: "P99"; strong: true; width: parent.width }
                    Words { text: (Qt.application.version.length ? "Version " + Qt.application.version : "") + (Backend.runningBuild.length ? " · build " + Backend.runningBuild : "") + (Backend.mode === "fixture" ? " · sample data" : ""); size: Theme.small; tone: "faint"; width: parent.width; wrapMode: Text.Wrap; Tag { name: "settings:version" } }
                }
            }
        }
    }
}
