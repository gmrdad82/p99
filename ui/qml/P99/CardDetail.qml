import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import P99
import "Moderation.js" as Mod

Rectangle {
    id: detail
    property string mode: "drawer"
    readonly property var typedAt: Nav.replyText.match(/(^|\s)@([\w.-]*)$/)
    readonly property bool mentioning: typedAt !== null
    readonly property var card: Backend.card
    readonly property bool writable: card !== null && Backend.canWrite(card.space)
    readonly property bool full: mode === "full"
    readonly property int side: full ? Theme.gapLarge : Theme.gapWide
    readonly property var replyRow: {
        Backend.thread.count
        for (let i = 0; i < Backend.thread.count; ++i)
            if (Backend.thread.get(i).id === Nav.replyTo)
                return Backend.thread.get(i)
        return null
    }

    color: Theme.panel

    property var shown: ({})

    Connections {
        target: Backend
        function onOpenKeyChanged() { detail.shown = {} }
    }

    function show(id) {
        const next = Object.assign({}, shown)
        next[id] = true
        shown = next
    }

    function about(username, name, extra) {
        const p = Backend.person(username, card ? card.space : "")
        return Object.assign({ space: card ? card.space : "", key: card ? card.key : "", username: username, name: p ? p.name : name || username }, extra || {})
    }

    function askPerson(username, name, blocked) {
        if (!card || !username || username === Backend.myUsername(card.space))
            return
        Nav.ask("person", about(username, name, { blocked: !!blocked }))
    }

    function send() {
        const text = Nav.replyText.trim()
        if (!text.length || !card)
            return
        Backend.comment(card.key, text, Nav.replyTo, Nav.replyInternal)
        Nav.replyText = ""
        Nav.replyTo = 0
        Nav.replyInternal = false
    }

    function pickMention(username) {
        Nav.replyText = Nav.replyText.replace(/@([\w.-]*)$/, "@" + username + " ")
        box.forceActiveFocus()
        box.cursorPosition = box.length
    }

    Keys.onEscapePressed: Nav.close()

    function copyLink() {
        if (!detail.card)
            return
        clipboard.text = Backend.cardUrl(detail.card.space, detail.card.key)
        clipboard.selectAll()
        clipboard.copy()
        copied.restart()
        Backend.told("Link copied")
    }

    function explainMark(v) {
        const key = detail.card.key
        Backend.offered("Move this card to Validating or Done first. A check or a cross says how it ended.", "Move to Done", () => {
            Backend.move(key, "done", 0)
            if (v === "cross")
                Nav.sheet = "cross"
            else
                Backend.setMarkOn(key, v, "")
        })
    }

    Timer { id: copied; interval: 1400 }
    TextEdit { id: clipboard; visible: false }

    Item {
        id: head
        objectName: "detail-head"
        width: parent.width
        y: detail.full ? Nav.safeTop : 0
        height: 48
        readonly property real button: Theme.reach(Theme.control)
        readonly property real identLeast: Math.min(keyWords.implicitWidth, keyWords.font.pixelSize * 5)
        readonly property real spare: width - shut.x - shut.width - Theme.gap * 2 - tools.anchors.rightMargin - identLeast - mark.width - (more.visible ? button + Theme.gap : 0) - Theme.gap
        readonly property bool linkShown: spare >= button + Theme.gap || !detail.writable
        readonly property bool editShown: detail.writable && spare >= (button + Theme.gap) * 2
        Tag { name: "detail:head" }
        MouseArea { anchors.fill: parent; z: -1; acceptedButtons: Qt.AllButtons }

        Btn {
            id: shut
            look: "ghost"
            glyph: detail.full ? "back" : "close"
            text: ""
            x: detail.full ? 4 : detail.side - 12
            anchors.verticalCenter: parent.verticalCenter
            Accessible.name: detail.full ? "Back" : "Close"
            onClicked: Nav.close()
            Tag { name: "detail:close" }
        }
        Row {
            id: ident
            objectName: "detail-ident"
            anchors.left: shut.right
            anchors.leftMargin: Theme.gap
            anchors.right: tools.left
            anchors.rightMargin: Theme.gap
            anchors.verticalCenter: parent.verticalCenter
            spacing: Theme.gap
            clip: true
            Words { id: keyWords; objectName: "detail-key"; width: Math.min(implicitWidth, ident.width); text: detail.card ? detail.card.key : Backend.openKey; strong: true; numbers: true; size: Theme.medium; anchors.verticalCenter: parent.verticalCenter }
            Words { id: kindWords; objectName: "detail-kind"; visible: detail.card !== null && ident.width - keyWords.implicitWidth - ident.spacing >= implicitWidth; text: detail.card ? Theme.kindName(detail.card.kind) : ""; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
        }
        Row {
            id: tools
            anchors.right: parent.right
            anchors.rightMargin: detail.full ? Theme.gap : detail.side - 12
            anchors.verticalCenter: parent.verticalCenter
            spacing: Theme.gap
            MarkSwitch {
                id: mark
                objectName: "detail-mark"
                visible: detail.card !== null
                anchors.verticalCenter: parent.verticalCenter
                value: detail.card ? detail.card.mark : ""
                editable: detail.writable
                allowed: detail.card !== null && (detail.card.lane === "validating" || detail.card.lane === "done")
                onRefused: v => detail.explainMark(v)
                onChose: v => {
                    if (v === "cross")
                        Nav.sheet = "cross"
                    else
                        Backend.setMarkOn(detail.card.key, v, "")
                }
            }
            Btn {
                visible: head.editShown
                look: "ghost"
                glyph: "pencil"
                text: ""
                Accessible.name: "Edit"
                onClicked: Nav.editing = !Nav.editing
                Tag { name: "detail:edit" }
            }
            Btn {
                visible: head.linkShown
                look: "ghost"
                glyph: copied.running ? "check" : "link"
                text: ""
                Accessible.name: copied.running ? "Link copied" : "Copy link"
                ToolTip.visible: hovered && !Theme.touch
                ToolTip.text: copied.running ? "Link copied" : "Copy link"
                onClicked: detail.copyLink()
                Tag { name: "detail:link" }
            }
            Btn {
                id: more
                visible: detail.card !== null
                look: "ghost"
                glyph: "more"
                text: ""
                Accessible.name: "Card actions"
                ToolTip.visible: hovered && !Theme.touch
                ToolTip.text: "Card actions"
                onClicked: {
                    Nav.sheetFrom = more
                    Nav.sheetFromFor = "manage"
                    Nav.sheet = "manage"
                }
                Tag { name: "detail:more" }
            }
        }
        Rectangle { anchors.bottom: parent.bottom; width: parent.width; height: 3; objectName: "detail-kind-line"; color: detail.card ? Theme.kind(detail.card.kind) : Theme.hairline }
    }

    Flickable {
        flickDeceleration: Theme.flickDeceleration
        maximumFlickVelocity: Theme.flickVelocity
        id: scroller
        anchors.top: head.bottom
        anchors.bottom: detail.writable ? reply.top : detail.bottom
        width: parent.width
        contentHeight: content.height + Theme.gapWide
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        ScrollBar.vertical: Bar {}
        Tag { name: "detail:scroll" }
        Tag { name: "detail:leap" }

        function leap() {
            const at = activityHead.mapToItem(content, 0, 0).y
            contentY = contentY + 4 < at ? Math.max(0, Math.min(at - 8, contentHeight - height)) : 0
        }

        function scrollPage(d) {
            contentY = Math.max(0, Math.min(contentHeight - height, contentY + d * (height - 60)))
        }

        Column {
            id: content
            x: detail.side
            y: Theme.gapLarge
            width: detail.width - detail.side * 2
            spacing: Theme.gapLarge

            Words {
                visible: !Nav.editing
                width: parent.width
                text: detail.card ? detail.card.title : "Opening " + Backend.openKey + "…"
                wrapMode: Text.WordWrap
                size: detail.full ? 22 : 24
                strong: true
                lineHeight: 1.12
            }

            Field {
                id: titleEdit
                visible: Nav.editing
                width: parent.width
                font.pixelSize: Theme.large
                text: detail.card ? detail.card.title : ""
                Tag { name: "edit:title" }
            }

            Flow {
                objectName: "detail-place"
                visible: detail.card !== null && (chip.project.length > 0 || Backend.spaces.count > 1)
                width: parent.width
                spacing: Theme.gap
                ProjectChip { id: chip; objectName: "detail-chip"; project: detail.card ? detail.card.project : ""; tint: detail.card ? detail.card.tint : -1; long: true; most: content.width - (place.visible ? Math.min(place.implicitWidth, content.width * 0.4) + Theme.gap : 0); implicitHeight: 26; textSize: Theme.small + 1 }
                Rectangle {
                    id: place
                    objectName: "detail-space"
                    readonly property var info: detail.card && Backend.spaces.count >= 0 && Backend.spacesRev >= 0 ? Backend.spaceInfo(detail.card.space) : null
                    readonly property color ink: Theme.spaceAccent(info ? info.tint : 0)
                    visible: Backend.spaces.count > 1 && info !== null
                    implicitWidth: spaceName.implicitWidth + 34
                    width: Math.min(implicitWidth, content.width)
                    height: 26
                    radius: Theme.pill(height)
                    color: "transparent"
                    border.width: 1
                    border.color: Theme.tint(ink, 0.7)
                    Rectangle { x: 10; anchors.verticalCenter: parent.verticalCenter; width: 8; height: 8; radius: 4; color: place.ink }
                    Words { id: spaceName; x: 24; width: parent.width - 34; anchors.verticalCenter: parent.verticalCenter; text: place.info ? place.info.name : ""; size: Theme.small + 1; tone: "soft"; elide: Text.ElideMiddle }
                }
            }

            Flow {
                visible: detail.card !== null
                width: parent.width
                spacing: 6
                Words { text: "Filed by"; size: Theme.small + 1; tone: "faint"; height: 22 }
                Who {
                    person: detail.card ? detail.card.reporter : ""
                    space: detail.card ? detail.card.space : ""
                    fallback: detail.card ? detail.card.reporterName : ""
                    agent: detail.card ? detail.card.reporterAgent : false
                    size: 22
                    textSize: Theme.small + 1
                    tone: "soft"
                    HoverHandler { cursorShape: Qt.PointingHandCursor }
                    TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: detail.askPerson(detail.card.reporter, detail.card.reporterName, false) }
                    Tag { name: "detail:filer" }
                }
                Words { text: detail.card ? "· " + Backend.shortDay(detail.card.created) : ""; size: Theme.small + 1; tone: "faint"; height: 22 }
                Words { visible: detail.card !== null && detail.card.page.length > 0; text: detail.card ? "· " + detail.card.page : ""; size: Theme.small + 1; tone: "faint"; height: 22; width: Math.min(implicitWidth, content.width); elide: Text.ElideMiddle }
                Handling {
                    readonly property var h: detail.card ? Backend.handlingOf(detail.card.space, detail.card.key) : null
                    mode: h ? h.mode : ""
                    waitingOn: h ? h.on : ""
                    textSize: Theme.small + 1
                    height: 22
                }
            }

            GridLayout {
                visible: detail.card !== null
                width: parent.width
                columns: 2
                columnSpacing: Theme.gapLarge
                rowSpacing: Theme.gap

                Words { text: "Lane"; tone: "faint"; Layout.preferredWidth: 72 }
                Combo {
                    Layout.preferredWidth: 200
                    dots: Backend.laneIds.map((_, i) => Theme.laneInk(i))
                    model: Backend.laneLabels
                    currentIndex: detail.card ? Backend.laneIndex(detail.card.lane) : 0
                    enabled: detail.writable
                    onActivated: i => Backend.move(detail.card.key, Backend.laneIds[i], 0)
                    Tag { name: "detail:lane" }
                }

                Words { text: "Assignee"; tone: "faint" }
                Item {
                    Layout.preferredWidth: Math.max(Theme.reach(Theme.control), assignee.width + 20)
                    Layout.preferredHeight: Theme.reach(Theme.control)
                    Rectangle {
                        objectName: "pill"
                        anchors.centerIn: parent
                        width: parent.width
                        height: Theme.control
                        radius: Theme.pill(height)
                        color: assignHover.hovered ? Theme.lifted : Theme.raised
                        border.width: 1
                        border.color: Theme.hairline
                    }
                    Who { id: assignee; x: 4; anchors.verticalCenter: parent.verticalCenter; person: detail.card ? detail.card.assignee : ""; space: detail.card ? detail.card.space : ""; size: 20; textSize: Theme.controlText }
                    HoverHandler { id: assignHover; cursorShape: Qt.PointingHandCursor }
                    TapHandler { enabled: detail.writable; onTapped: Nav.sheet = "assign" }
                    Tag { name: "detail:assign" }
                }

                Words { text: "Due"; tone: "faint" }
                Item {
                    readonly property bool dated: detail.card !== null && detail.card.due.length > 0
                    Layout.preferredWidth: Math.max(Theme.reach(Theme.control), dueRow.implicitWidth + 12 + (dated && detail.writable ? Theme.control - 4 : 12))
                    Layout.preferredHeight: Theme.reach(Theme.control)
                    Rectangle {
                        objectName: "pill"
                        anchors.centerIn: parent
                        width: parent.width
                        height: Theme.control
                        radius: Theme.pill(height)
                        color: dueHover.hovered ? Theme.lifted : Theme.raised
                        border.width: 1
                        border.color: Theme.hairline
                    }
                    Row {
                        id: dueRow
                        x: 4
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 6
                        Pill { objectName: "detail-due-pill"; visible: parent.parent.dated && detail.card.lane !== "done"; text: detail.card ? Backend.dueLabel(detail.card.due, detail.card.lane) : ""; tone: detail.card ? Backend.dueTone(detail.card.due, detail.card.lane) : "soft"; implicitHeight: 20; anchors.verticalCenter: parent.verticalCenter }
                        Words { objectName: "detail-due-day"; leftPadding: parent.parent.dated && detail.card.lane !== "done" ? 0 : 8; text: parent.parent.dated ? Backend.dueLong(detail.card.due) : "No due day"; size: Theme.controlText; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
                    }
                    HoverHandler { id: dueHover; cursorShape: Qt.PointingHandCursor }
                    TapHandler { enabled: detail.writable; onTapped: Nav.sheet = "due" }
                    Tag { name: "detail:due" }
                    Rectangle {
                        visible: parent.dated && detail.writable
                        objectName: "circle"
                        width: Theme.control - 8
                        height: width
                        radius: Theme.pill(height)
                        anchors.right: parent.right
                        anchors.rightMargin: 4
                        anchors.verticalCenter: parent.verticalCenter
                        color: clearHover.hovered ? Theme.panel : "transparent"
                        Icon { anchors.centerIn: parent; name: "close"; size: 12; colour: Theme.faint }
                        HoverHandler { id: clearHover; cursorShape: Qt.PointingHandCursor }
                        TapHandler { gesturePolicy: TapHandler.WithinBounds; margin: 8; onTapped: Backend.setDue(detail.card.key, null) }
                        Tag { name: "detail:due:clear" }
                    }
                }
            }

            Rectangle {
                visible: detail.card !== null && detail.card.mark.length > 0 && detail.card.markNote.length > 0
                width: parent.width
                height: noteText.height + 20
                radius: Theme.radius
                color: Theme.tint(detail.card && detail.card.mark === "check" ? Theme.good : Theme.bad, Theme.dark ? 0.14 : 0.08)
                Mark { x: 10; y: 10; value: detail.card ? detail.card.mark : ""; size: 18 }
                Words {
                    id: noteText
                    x: 36
                    y: 10
                    width: parent.width - 46
                    text: detail.card ? detail.card.markNote : ""
                    wrapMode: Text.Wrap
                    size: Theme.body
                }
            }

            Rectangle { width: parent.width; height: 1; color: Theme.hairline }

            MdView {
                visible: !Nav.editing
                width: parent.width
                blocks: detail.card ? detail.card.blocks : []
            }

            Words { visible: !Nav.editing && detail.card !== null && detail.card.body.trim().length === 0; text: "No details yet."; tone: "faint" }

            Area {
                id: bodyEdit
                visible: Nav.editing
                width: parent.width
                height: Math.max(200, implicitHeight)
                text: detail.card ? detail.card.body : ""
                placeholderText: "What happened, and what done means. Markdown works."
            }

            Row {
                visible: Nav.editing
                spacing: Theme.gap
                Combo {
                    id: kindEdit
                    width: 170
                    kinds: true
                    textRole: "name"
                    model: Theme.kinds.map(k => ({ id: k, name: Theme.kindName(k) }))
                    currentIndex: detail.card ? Math.max(0, Theme.kinds.indexOf(detail.card.kind)) : 0
                }
                Combo {
                    id: projectEdit
                    readonly property var names: Backend.allProjects.filter(p => detail.card && p.space === detail.card.space).map(p => p.name)
                    width: 220
                    model: names
                    currentIndex: detail.card ? Math.max(0, names.indexOf(detail.card.project)) : 0
                }
            }

            Row {
                visible: Nav.editing
                spacing: Theme.gap
                Btn { look: "primary"; text: "Save"; onClicked: { const k = Theme.kinds[kindEdit.currentIndex]; const p = projectEdit.names[projectEdit.currentIndex]; Backend.edit(detail.card.key, { title: titleEdit.text, body: bodyEdit.text, kind: k !== detail.card.kind ? k : undefined, project: p && p !== detail.card.project ? p : undefined }); Nav.editing = false } Tag { name: "edit:save" } }
                Btn { look: "ghost"; face: Theme.controlLarge; text: "Cancel"; onClicked: Nav.editing = false }
            }

            Flow {
                visible: Backend.attachments.count > 0 || detail.card !== null
                width: parent.width
                spacing: Theme.gap
                Repeater {
                    model: Backend.attachments
                    Rectangle {
                        required property var model
                        width: 180
                        height: 64
                        radius: Theme.radius
                        readonly property bool pickedNow: Nav.picking === JSON.stringify({ kind: "file", id: model.id })
                        color: fileHover.hovered ? Theme.raised : Theme.ground
                        border.width: pickedNow ? 2 : 1
                        border.color: pickedNow ? Theme.accent : Theme.hairline
                        Rectangle {
                            x: 10
                            anchors.verticalCenter: parent.verticalCenter
                            width: 44
                            height: 44
                            radius: 6
                            clip: true
                            color: model.image ? Theme.tint(Theme.accent, 0.14) : Theme.raised
                            Icon { anchors.centerIn: parent; name: model.image ? "image" : "clip"; size: 20; bg: parent.color; colour: Theme.soft; visible: !thumb.visible }
                            Image {
                                id: thumb
                                anchors.fill: parent
                                visible: model.image && model.url.length > 0 && status === Image.Ready
                                source: model.image ? model.url : ""
                                sourceSize: Qt.size(88, 88)
                                fillMode: Image.PreserveAspectCrop
                                asynchronous: true
                            }
                        }
                        Column {
                            x: 64
                            anchors.verticalCenter: parent.verticalCenter
                            width: parent.width - 72
                            Words { width: parent.width; text: model.name; strong: true; size: Theme.small + 1 }
                            Words { text: model.bytes > 0 ? (model.bytes >= 1048576 ? (model.bytes / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(model.bytes / 1024)) + " KB") : "Sending…"; size: Theme.small; tone: "faint" }
                        }
                        HoverHandler { id: fileHover; cursorShape: Qt.PointingHandCursor }
                        TapHandler { onTapped: Backend.openAttachment(model.id) }
                        Tag { name: "file:" + model.name }
                    }
                }
                Btn {
                    visible: detail.writable
                    look: "plain"
                    glyph: "clip"
                    text: "Attach"
                    onClicked: Nav.sheet = "attach"
                    Tag { name: "detail:attach" }
                }
            }

            Column {
                width: parent.width
                spacing: 6
                visible: detail.card !== null && (detail.card.links.length > 0 || detail.card.duplicateOf.length > 0)
                Words { text: "Links"; strong: true; size: Theme.medium }
                Words {
                    visible: detail.card !== null && detail.card.duplicateOf.length > 0
                    text: detail.card ? "Duplicate of " + detail.card.duplicateOf : ""
                    tone: "accent"
                    TapHandler { onTapped: Nav.open(detail.card.duplicateOf, detail.card.space) }
                    Tag { name: "detail:duplicate" }
                }
                Repeater {
                    model: detail.card ? detail.card.links : []
                    Words {
                        required property var modelData
                        width: parent.width
                        elide: Text.ElideRight
                        text: (modelData.kind ? modelData.kind + ": " : "") + (modelData.title || modelData.url)
                        tone: "accent"
                        font.underline: Nav.picking === JSON.stringify({ kind: "link", url: modelData.url })
                        TapHandler { onTapped: Qt.openUrlExternally(modelData.url) }
                        Tag { name: "link:" + modelData.url }
                    }
                }
            }

            Item {
                width: parent.width
                height: activityHead.implicitHeight
                Words {
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    text: Backend.newestFirst ? "Newest first" : "Oldest first"
                    size: Theme.small + 1
                    tone: "faint"
                    TapHandler { onTapped: Backend.setNewestFirst(!Backend.newestFirst) }
                    Tag { name: "detail:order" }
                }
            Words { id: activityHead; text: "Activity · " + (detail.card ? detail.card.comments : 0) + ((detail.card ? detail.card.comments : 0) === 1 ? " comment" : " comments"); strong: true; size: Theme.medium }
            }

            Repeater {
                model: Backend.thread
                Item {
                    id: entry
                    required property var model
                    required property int index
                    readonly property int indent: model.depth > 0 ? 50 : 0
                    width: content.width
                    height: model.type === "event" ? 30 : note.height

                    Row {
                        visible: entry.model.type === "event"
                        x: 8
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 8
                        Who { person: entry.model.who; fallback: entry.model.name; url: entry.model.avatar; agent: entry.model.agent; size: 20; textSize: Theme.small + 1; tone: "soft" }
                        Words { text: entry.model.said + " · " + Backend.ago(entry.model.at); size: Theme.small + 1; tone: "faint"; anchors.verticalCenter: parent.verticalCenter; width: Math.min(implicitWidth, content.width - 160) }
                    }

                    Item {
                        id: note
                        visible: entry.model.type === "comment"
                        readonly property bool hidden: entry.model.blocked === true && !detail.shown[entry.model.id]
                        x: entry.indent
                        width: parent.width - entry.indent
                        height: entry.model.type !== "comment" ? 0 : hidden ? 34 : Math.max(40, words.y + words.height + reacts.height + 8)

                        Row {
                            visible: note.hidden
                            x: 8
                            anchors.verticalCenter: parent.verticalCenter
                            spacing: 8
                            Icon { name: "block"; size: 15; colour: Theme.faint; anchors.verticalCenter: parent.verticalCenter }
                            Words { text: Mod.BLOCKED_LINE; size: Theme.small + 1; tone: "faint"; anchors.verticalCenter: parent.verticalCenter; Tag { name: note.hidden ? "comment:blocked:" + entry.model.id : "" } }
                            Words {
                                text: "Show"
                                size: Theme.small + 1
                                tone: "accent"
                                anchors.verticalCenter: parent.verticalCenter
                                HoverHandler { cursorShape: Qt.PointingHandCursor }
                                TapHandler { margin: 8; onTapped: detail.show(entry.model.id) }
                                Tag { name: note.hidden ? "comment:show:" + entry.model.id : "" }
                            }
                        }

                        Rectangle {
                            visible: entry.model.internal && !note.hidden
                            x: -8
                            y: -6
                            width: parent.width + 16
                            height: parent.height + 4
                            radius: Theme.radius
                            color: Theme.tint(Theme.warn, Theme.dark ? 0.1 : 0.07)
                        }

                        Avatar {
                            visible: !note.hidden
                            who: entry.model.who
                            url: entry.model.avatar
                            name: entry.model.name
                            size: entry.model.depth > 0 ? 30 : 38
                            HoverHandler { cursorShape: Qt.PointingHandCursor }
                            TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: detail.askPerson(entry.model.who, entry.model.name, entry.model.blocked) }
                            Tag { name: "comment:avatar:" + entry.model.id }
                        }
                        Row {
                            visible: !note.hidden
                            x: entry.model.depth > 0 ? 40 : 50
                            spacing: 6
                            height: 22
                            Words {
                                text: entry.model.who.length ? entry.model.who : entry.model.name
                                strong: true
                                anchors.verticalCenter: parent.verticalCenter
                                HoverHandler { cursorShape: Qt.PointingHandCursor }
                                TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: detail.askPerson(entry.model.who, entry.model.name, entry.model.blocked) }
                                Tag { name: "comment:name:" + entry.model.id }
                            }
                            Spark { visible: entry.model.agent; size: 14; anchors.verticalCenter: parent.verticalCenter }
                            Words { text: "· " + Backend.ago(entry.model.at); size: Theme.small; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
                            Pill { visible: entry.model.internal; text: "Internal"; tone: "warn"; anchors.verticalCenter: parent.verticalCenter }
                        }
                        MdView {
                            id: words
                            visible: !note.hidden
                            x: entry.model.depth > 0 ? 40 : 50
                            y: 24
                            width: parent.width - x
                            size: Theme.body
                            blocks: entry.model.type === "comment" ? JSON.parse(entry.model.blocks) : []
                        }
                        Flow {
                            id: reacts
                            visible: !note.hidden
                            x: words.x
                            y: words.y + words.height + 8
                            width: parent.width - x
                            spacing: 6
                            Repeater {
                                model: entry.model.type === "comment" ? JSON.parse(entry.model.reactions) : []
                                Rectangle {
                                    required property var modelData
                                    width: rx.implicitWidth + 16
                                    height: 28
                                    objectName: "pill"
                                    radius: Theme.pill(height)
                                    color: modelData.mine ? Theme.tint(Theme.accent, Theme.dark ? 0.22 : 0.1) : Theme.raised
                                    border.width: 1
                                    border.color: modelData.mine ? Theme.tint(Theme.accent, 0.55) : Theme.hairline
                                    Words { id: rx; anchors.centerIn: parent; text: modelData.emoji + " " + modelData.count; size: Theme.small + 1; numbers: true; color: modelData.mine ? Theme.accent : Theme.soft }
                                    TapHandler { onTapped: Backend.react(detail.card.key, entry.model.id, modelData.emoji, !modelData.mine) }
                                    ToolTip.visible: reactHover.hovered && (modelData.by || []).length > 0
                                    ToolTip.text: (modelData.by || []).join(", ")
                                    HoverHandler { id: reactHover }
                                }
                            }
                            Rectangle {
                                objectName: "pill"
                                width: 36
                                height: 28
                                radius: Theme.pill(height)
                                color: "transparent"
                                border.width: 1
                                border.color: Theme.hairline
                                Icon { anchors.centerIn: parent; name: "smile"; size: 16; colour: Theme.faint }
                                TapHandler { onTapped: Nav.sheet = "react:" + entry.model.id }
                                Tag { name: "react:" + entry.index }
                            }
                            Rectangle {
                                objectName: "pill"
                                width: replyLabel.implicitWidth + 40
                                height: 28
                                radius: Theme.pill(height)
                                color: "transparent"
                                Row {
                                    anchors.centerIn: parent
                                    spacing: 4
                                    Icon { name: "reply"; size: 15; colour: Theme.faint; anchors.verticalCenter: parent.verticalCenter }
                                    Words { id: replyLabel; text: "Reply"; size: Theme.small + 1; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
                                }
                                TapHandler { onTapped: { Nav.replyTo = entry.model.id; box.forceActiveFocus() } }
                                Tag { name: "reply:" + entry.model.id }
                            }
                            Rectangle {
                                id: dots
                                objectName: "pill"
                                width: 36
                                height: 28
                                radius: Theme.pill(height)
                                color: dotsHover.hovered ? Theme.raised : "transparent"
                                Accessible.role: Accessible.Button
                                Accessible.name: Mod.COMMENT_ACTIONS
                                Icon { anchors.centerIn: parent; name: "more"; size: 16; colour: Theme.faint; bg: dots.color.a > 0 ? dots.color : Theme.panel }
                                HoverHandler { id: dotsHover; cursorShape: Qt.PointingHandCursor }
                                TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: Nav.ask("comment", detail.about(entry.model.who, entry.model.name, { comment: entry.model.id, blocked: entry.model.blocked }), dots) }
                                Tag { name: "comment:more:" + entry.model.id }
                            }
                        }
                    }
                }
            }
        }
    }

    MentionPicker {
        visible: detail.mentioning
        z: 3
        space: detail.card ? detail.card.space : Backend.space
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.bottom: reply.top
        anchors.leftMargin: detail.full ? Theme.gap : detail.side - 8
        anchors.rightMargin: detail.full ? Theme.gap : detail.side - 8
        anchors.bottomMargin: -4
        query: detail.typedAt ? detail.typedAt[2] : ""
        onPicked: username => detail.pickMention(username)
    }

    Rectangle {
        id: reply
        visible: detail.writable
        anchors.bottom: parent.bottom
        anchors.bottomMargin: detail.full ? Nav.lift - pad : Nav.keyboard
        readonly property real pad: detail.full && Nav.keyboard <= 0 ? Nav.safeBottom : 0
        width: parent.width
        height: replyHead.height + box.height + Theme.gapMedium * 2 + pad
        color: Theme.panel
        Rectangle { width: parent.width; height: 1; color: Theme.hairline }

        Item {
            id: replyHead
            x: detail.full ? Theme.gapMedium : detail.side - 4
            y: Theme.gapMedium
            width: parent.width - x * 2
            height: Nav.replyTo > 0 || Nav.replyInternal ? 28 : 0
            visible: height > 0
            Row {
                spacing: 8
                anchors.verticalCenter: parent.verticalCenter
                Icon { visible: Nav.replyTo > 0; name: "reply"; size: 14; colour: Theme.faint; anchors.verticalCenter: parent.verticalCenter }
                Words { visible: Nav.replyTo > 0; text: detail.replyRow ? "Replying to " + (detail.replyRow.who || detail.replyRow.name) : ""; size: Theme.small; tone: "soft"; anchors.verticalCenter: parent.verticalCenter }
                Words { visible: Nav.replyTo > 0; text: "Cancel"; size: Theme.small; tone: "accent"; anchors.verticalCenter: parent.verticalCenter; TapHandler { onTapped: Nav.replyTo = 0 } }
                Pill { visible: Nav.replyInternal; text: "Internal note: not mailed to whoever filed it"; tone: "warn"; anchors.verticalCenter: parent.verticalCenter }
            }
        }

        RowLayout {
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.top: replyHead.bottom
            anchors.leftMargin: detail.full ? Theme.gapMedium : detail.side - 4
            anchors.rightMargin: detail.full ? Theme.gapMedium : detail.side - 4
            anchors.topMargin: replyHead.height > 0 ? 4 : Theme.gapMedium
            spacing: Theme.gap
            Btn {
                look: Nav.replyInternal ? "plain" : "ghost"
                glyph: "lock"
                text: ""
                Layout.alignment: Qt.AlignBottom
                onClicked: Nav.replyInternal = !Nav.replyInternal
                Tag { name: "detail:internal" }
            }
            Area {
                id: box
                Layout.fillWidth: true
                Layout.preferredHeight: Math.min(160, Math.max(Theme.tap, implicitHeight))
                placeholderText: Nav.replyTo > 0 ? "Reply…" : "Comment… type @ to mention someone"
                text: Nav.replyText
                onTextChanged: if (text !== Nav.replyText) Nav.replyText = text
                Tag { name: "detail:reply" }
                topPadding: 11
                bottomPadding: 11
                Keys.onPressed: e => {
                    if ((e.key === Qt.Key_Return || e.key === Qt.Key_Enter) && (e.modifiers & Qt.ControlModifier)) {
                        detail.send()
                        e.accepted = true
                    } else if (e.key === Qt.Key_Escape) {
                        box.focus = false
                        e.accepted = true
                    }
                }
            }
            Btn { look: "primary"; glyph: "send"; round: true; text: ""; face: Theme.controlLarge; Layout.alignment: Qt.AlignBottom; enabled: Nav.replyText.trim().length > 0; opacity: enabled ? 1 : 0.5; onClicked: detail.send(); Tag { name: "detail:send" } }
        }
    }
}
