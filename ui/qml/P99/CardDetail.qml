import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import P99

Rectangle {
    id: detail
    property string mode: "drawer"
    property Item over: null
    readonly property real viewTop: scroller.y
    readonly property real viewHeight: Math.max(0, (picker.visible ? Math.min(picker.y, scroller.y + scroller.height) : scroller.y + scroller.height) - scroller.y)
    readonly property var typedAt: Nav.replyText.match(/(^|\s)@([\w.-]*)$/)
    property string hushed: ""
    readonly property bool mentioning: typedAt !== null && hushed !== Nav.replyText
    readonly property var card: Backend.card
    readonly property bool writable: card !== null && Backend.canWrite(card.space)
    readonly property var place: card && Backend.spaces.count > 1 && Backend.spacesRev >= 0 ? Backend.spaceInfo(card.space) : null
    readonly property string placed: card ? Theme.kindName(card.kind) + (place ? " in " + place.name : "") : ""
    readonly property bool full: mode === "full"
    readonly property bool split: !full && Theme.touch && Nav.cls === "medium"
    readonly property Flickable page: split ? pane : scroller
    readonly property real roof: full || Nav.cls !== "wide" ? Nav.safeTop : 0
    readonly property int side: full ? Theme.gapLarge : Theme.gapWide
    readonly property var replyRow: {
        Backend.thread.count
        for (let i = 0; i < Backend.thread.count; ++i)
            if (Backend.thread.get(i).id === Nav.replyTo)
                return Backend.thread.get(i)
        return null
    }

    color: Theme.panel
    topLeftRadius: full ? 0 : Theme.radiusLane
    bottomLeftRadius: topLeftRadius

    function send() {
        if (Voices.recording) {
            Voices.finish(true)
            return
        }
        const text = Nav.replyText.trim()
        const sound = Voices.held
        if (!text.length && !sound || !card)
            return
        const where = Nav.ref
        const files = Nav.replyFiles
        const about = where + " " + Nav.replyTo + " " + text + " " + files.map(f => f.path).join(" ") + (sound ? sound.path : "")
        if (sending === about)
            return
        sending = about
        arriving = { where: where, text: text, voice: sound !== null, after: (Backend.cardData.comments || []).reduce((n, c) => Math.max(n, c.id), 0) }
        Backend.comment(card.key, text, Nav.replyTo, () => {
            sending = ""
            Nav.sentReply(where, text, files)
            if (sound)
                Voices.sent(where, sound.path)
        }, () => {
            sending = ""
            arriving = null
        }, files.map(f => f.path), sound ? sound.path : "")
    }

    function saveEdit() {
        if (!card)
            return
        const where = Nav.ref
        const names = ["title", "body", "kind", "project"].map(n => "edit:" + n + ":" + where)
        const change = {}
        for (const n of names)
            if (Drafts.has(n))
                change[n.split(":")[1]] = Drafts.get(n)
        if (!Object.keys(change).length) {
            Nav.editing = false
            return
        }
        Backend.edit(card.key, change, () => {
            for (const n of names)
                Drafts.drop(n, change[n.split(":")[1]])
        }, () => {
            if (Nav.ref === where)
                Nav.editing = true
        })
        Nav.editing = false
    }

    property string sending: ""
    property var arriving: null
    property var spot: null

    function notePlace() {
        spot = null
        if (scroller.contentY <= 0)
            return
        for (let i = 0; i < threadRows.count; ++i) {
            const row = threadRows.itemAt(i)
            if (row && row.y + row.height + content.y > scroller.contentY) {
                if (i > 0 || row.y + content.y <= scroller.contentY)
                    spot = { key: row.model.key, at: row.y - scroller.contentY }
                return
            }
        }
    }

    onSplitChanged: {
        const read = split ? scroller.contentY : pane.contentY
        notePlace()
        const kept = spot
        Qt.callLater(() => {
            content.forceLayout()
            story.forceLayout()
            if (split)
                pane.contentY = Math.max(0, Math.min(read, pane.contentHeight - pane.height))
            spot = kept
            if (kept)
                backToPlace()
            else
                scroller.contentY = split ? 0 : Math.max(0, Math.min(read, scroller.contentHeight - scroller.height))
        })
    }

    function backToPlace() {
        const p = spot
        if (!p || scroller.moving)
            return
        content.forceLayout()
        for (let i = 0; i < threadRows.count; ++i) {
            const row = threadRows.itemAt(i)
            if (row && row.model.key === p.key) {
                scroller.contentY = Math.max(0, Math.min(content.y + content.height + Theme.gapWide - scroller.height, row.y - p.at))
                return
            }
        }
    }

    Connections {
        target: Backend
        function onCardSettling() { detail.notePlace() }
        function onCardSettled() {
            detail.backToPlace()
            Qt.callLater(detail.backToPlace)
            detail.showSent()
        }
    }

    function showSent() {
        const sent = arriving
        if (!sent || sent.where !== Backend.openRef)
            return
        const own = (Backend.cardData.comments || []).find(c => c.id > sent.after && (sent.voice && !sent.text.length ? !!c.voice && c.voice.alone : (c.body || "").trim() === sent.text))
        if (!own)
            return
        arriving = null
        Qt.callLater(() => {
            spot = null
            content.forceLayout()
            const row = rowOf(own.id, false)
            if (!row)
                return
            const at = content.y + row.y - scroller.contentY
            if (at < 0 || at + Math.min(row.height, scroller.height) > scroller.height)
                jump(own.id, false)
        })
    }

    function rowOf(comment, stop) {
        for (let i = 0; i < threadRows.count; ++i) {
            const it = threadRows.itemAt(i)
            if (!it)
                continue
            if (stop ? it.model.type === "stop" : comment > 0 && (it.model.key === "c" + comment || it.model.type === "talk" && it.said.some(c => c.id === comment)))
                return it
        }
        return null
    }

    function jump(comment, stop) {
        const row = rowOf(comment, stop)
        const end = Math.max(0, content.y + content.height + Theme.gapWide - scroller.height)
        const to = row ? Math.max(0, Math.min(content.y + row.y - Math.max(0, (scroller.height - row.height) / 2), end)) : 0
        glide.stop()
        if (Theme.normal === 0) {
            scroller.contentY = to
        } else {
            glide.from = scroller.contentY
            glide.to = to
            glide.start()
        }
        if (row)
            row.flash()
    }

    function pickMention(username) {
        Nav.replyText = Nav.replyText.replace(/@([\w.-]*)$/, "@" + username + " ")
        box.forceActiveFocus()
        box.cursorPosition = box.length
    }

    function hush() {
        hushed = Nav.replyText
    }

    function settleScroll() {
        scroller.contentY = Math.max(0, Math.min(Nav.cardAt, scroller.contentHeight - scroller.height))
    }

    Connections {
        target: Nav
        function onOpenKeyChanged() {
            scroller.contentY = 0
            detail.arriving = null
        }
        function onPickingChanged() {
            const p = Nav.picking.length ? JSON.parse(Nav.picking) : null
            const f = p && p.kind === "file" ? Backend.fileOf(p.id) : null
            if (f && f.comment > 0)
                detail.jump(f.comment, false)
        }
    }

    Connections {
        target: Backend.thread
        function onCountChanged() {
            if (Nav.cardAt > 0)
                Qt.callLater(detail.settleScroll)
        }
    }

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
        Backend.offered("Move this card to Validating or Done first. ✓ or ✗ says how it ended.", "Move to Done", () => {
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
        y: detail.roof
        height: Theme.fit(48)
        readonly property real button: Theme.reach(Theme.knob)
        readonly property real identLeast: Math.min(keyWords.implicitWidth, Theme.phone ? 65 : 80)
        readonly property real spare: width - shut.x - shut.width - Theme.gap * 2 - tools.anchors.rightMargin - identLeast - mark.width - lead - (more.visible ? button + step : 0) - Theme.gap
        readonly property real air: (button - 12) / 2
        readonly property real step: Math.max(0, Math.round(Theme.gap - air / 3))
        readonly property real lead: (Theme.gap - step) * 3
        readonly property bool linkShown: spare >= button + step || !more.visible
        readonly property bool editShown: detail.writable && spare >= (button + step) * 2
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
            onClicked: detail.full ? Nav.leaveCard() : Nav.close()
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
            HoverHandler { id: identHover }
            ToolTip.visible: identHover.hovered && detail.place !== null && !Theme.touch
            ToolTip.delay: 400
            ToolTip.text: detail.placed
            Words { id: keyWords; objectName: "detail-key"; width: Math.min(implicitWidth, ident.width); text: detail.card ? detail.card.key : Backend.openKey; Accessible.name: detail.place ? text + ", " + detail.placed : text; strong: true; numbers: true; size: Theme.medium; fontSizeMode: Text.HorizontalFit; minimumPixelSize: Math.min(size, 11); anchors.verticalCenter: parent.verticalCenter }
            Words { id: kindWords; objectName: "detail-kind"; visible: detail.card !== null && ident.width - keyWords.implicitWidth - ident.spacing >= implicitWidth; text: detail.card ? Theme.kindName(detail.card.kind) : ""; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
        }
        Row {
            id: tools
            anchors.right: parent.right
            anchors.rightMargin: detail.full ? Theme.gap : detail.side - 12
            anchors.verticalCenter: parent.verticalCenter
            spacing: head.step
            Item {
                visible: detail.card !== null
                width: mark.width + head.lead
                height: mark.height
                anchors.verticalCenter: parent.verticalCenter
                MarkSwitch {
                    id: mark
                    objectName: "detail-mark"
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
            }
            Btn {
                visible: head.editShown
                look: "ghost"
                glyph: "pencil"
                text: ""
                Accessible.name: "Edit"
                onClicked: { if (Nav.editing) Nav.stopEditing(); else Nav.editing = true }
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
                visible: detail.writable || detail.place !== null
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
        Rectangle {
            objectName: "detail-space-line"
            anchors.bottom: parent.bottom
            width: parent.width
            height: 3
            color: detail.place ? Theme.spaceEdge(detail.place.tint) : Theme.hairline
            Accessible.role: Accessible.StaticText
            Accessible.name: detail.placed
            Accessible.ignored: detail.placed.length === 0
            Rectangle {
                objectName: "detail-kind-line"
                visible: detail.card !== null
                width: detail.side + Theme.gapWide * 2
                height: parent.height
                color: detail.card ? Theme.kind(detail.card.kind) : Theme.hairline
            }
        }
    }

    Flickable {
        flickDeceleration: Theme.flickDeceleration
        maximumFlickVelocity: Theme.flickVelocity
        id: scroller
        anchors.top: head.bottom
        anchors.bottom: gate.top
        anchors.right: parent.right
        width: detail.split ? parent.width - pane.width : parent.width
        contentHeight: content.height + Theme.gapWide
        clip: true
        property int looked: 0
        function relook() { ++looked }
        onContentYChanged: Qt.callLater(relook)
        onMovementStarted: detail.arriving = null
        onHeightChanged: Qt.callLater(relook)
        onContentHeightChanged: Qt.callLater(relook)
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
            width: scroller.width - detail.side * 2
            spacing: Theme.gapLarge

            Item {
                id: storySlot
                visible: !detail.split
                width: parent.width
                height: story.height

                Column {
                    id: story
                    objectName: "detail-story"
                    parent: detail.split ? pane.contentItem : storySlot
                    x: detail.split ? detail.side : 0
                    y: detail.split ? Theme.gapLarge : 0
                    width: detail.split ? pane.width - detail.side * 2 : storySlot.width
                    spacing: Theme.gapLarge

                    Words {
                        visible: !Nav.editing
                        width: parent.width
                        text: detail.card ? detail.card.title : "Opening " + Backend.openKey + "…"
                        wrapMode: Text.WordWrap
                        size: Theme.sp(Theme.phone ? 20 : detail.full ? 22 : 24)
                        strong: true
                        lineHeight: 1.12
                    }

                    Field {
                        id: titleEdit
                        visible: Nav.editing
                        width: parent.width
                        font.pixelSize: Theme.large
                        keep: "edit:title:" + Nav.ref
                        fresh: detail.card ? detail.card.title : ""
                        Tag { name: "edit:title" }
                    }

                    Item {
                        id: facts
                        objectName: "detail-facts"
                        visible: detail.card !== null
                        width: parent.width
                        height: flow.height - air * (loose ? 1 : 2)
                        readonly property real air: (Theme.reach(Theme.control) - Theme.control) / 2
                        readonly property var due: detail.card && detail.card.due.length ? detail.card.due : ""
                        readonly property bool owned: detail.card !== null && detail.card.assignee.length > 0
                        readonly property real most: Math.max(Theme.span(64), width * 0.5)
                        readonly property string filer: !detail.card ? "" : who.folk ? who.folk.username : detail.card.reporter.length ? detail.card.reporter : detail.card.reporterName
                        readonly property string born: detail.card ? Backend.dayOf(detail.card.created) : ""
                        readonly property int stage: {
                            for (let rows = 1; rows < 3; ++rows)
                                for (let s = 0; s < 4; ++s)
                                    if (laid(s).rows <= rows)
                                        return s
                            return 3
                        }
                        readonly property bool loose: laid(stage).loose
                        readonly property real lineHeight: loose ? Theme.control : Theme.reach(Theme.control)

                        function laneWidth(s) { return 10 + 6 + laneText.advanceWidth + 1 + (detail.writable ? 16 + (s < 3 ? 16 : 0) : 0) }
                        function ownerWidth(s) { return ownerRow.face + (s < 2 ? 6 + ownerText.implicitWidth : 0) }
                        function dueWidth(s) { return due.length ? dueText.implicitWidth + (s < 2 ? dueRow.sign + 5 : 0) + (detail.writable && s < 3 ? dueBox.cross : 0) : dueRow.sign + (s < 2 ? 5 + dueText.implicitWidth : 0) }
                        function filedWidth(s) { return who.width + 6 + (who.agent ? 4 : 0) + bornText.implicitWidth + (s < 1 ? filedBy.implicitWidth + 6 + filerText.implicitWidth + 6 : 0) }

                        function laid(s) {
                            const pill = w => detail.writable ? Math.max(Theme.reach(Theme.control), w + 16) : w
                            const all = [Math.min(chip.implicitWidth, most), laneWidth(s), pill(ownerWidth(s))]
                            if (dueBox.visible)
                                all.push(pill(dueWidth(s)))
                            const text = all.length
                            all.push(filedWidth(s))
                            if (handled.visible)
                                all.push(handled.width)
                            if (page.visible)
                                all.push(page.width)
                            let rows = 1, at = 0, loose = false
                            all.forEach((w, i) => {
                                if (at > 0 && at + flow.spacing + w > width) {
                                    ++rows
                                    at = w
                                    loose = loose || i === text
                                } else
                                    at += (at > 0 ? flow.spacing : 0) + w
                            })
                            return { rows: rows, loose: loose }
                        }

                        TextMetrics { id: laneText; font.family: Theme.sans; font.pixelSize: Theme.controlText; font.weight: Font.DemiBold; text: detail.card ? Backend.laneLabel(detail.card.lane) : "" }

                        Flow {
                            id: flow
                            objectName: "detail-flow"
                            y: -facts.air
                            width: parent.width
                            spacing: 6

                            Item {
                                visible: chip.project.length > 0
                                width: chip.width
                                height: Theme.reach(Theme.control)
                                ProjectChip {
                                    id: chip
                                    objectName: "detail-chip"
                                    anchors.verticalCenter: parent.verticalCenter
                                    project: detail.card ? detail.card.project : ""
                                    space: detail.card ? detail.card.space : Backend.space
                                    tint: detail.card ? detail.card.tint : -1
                                    long: true
                                    cut: Text.ElideRight
                                    most: facts.most
                                    implicitHeight: Theme.control
                                    radius: Theme.corner(Theme.radiusControl, height)
                                    textSize: Theme.controlText
                                    Accessible.role: Accessible.StaticText
                                    Accessible.name: "Project: " + project
                                    HoverHandler { id: chipHover }
                                    ToolTip.visible: chipHover.hovered && !Theme.touch
                                    ToolTip.delay: 400
                                    ToolTip.text: "Project: " + project
                                }
                            }

                            Combo {
                                id: laneBox
                                objectName: "detail-lane"
                                snug: true
                                plain: !detail.writable
                                pointed: detail.writable && facts.stage < 3
                                width: facts.laneWidth(facts.stage)
                                dots: Backend.laneIds.map((_, i) => Theme.laneInk(i))
                                model: Backend.laneLabels
                                currentIndex: detail.card ? Backend.laneIndex(detail.card.lane) : 0
                                enabled: detail.writable
                                Accessible.name: "Lane: " + displayText
                                ToolTip.visible: hovered && !Theme.touch && !popup.visible
                                ToolTip.delay: 400
                                ToolTip.text: "Lane: " + displayText
                                onActivated: i => Backend.move(detail.card.key, Backend.laneIds[i], 0)
                                Tag { name: "detail:lane" }
                            }

                            Fact {
                                id: ownerBox
                                objectName: "detail-owner"
                                plain: !detail.writable
                                quiet: !facts.owned
                                inner: facts.ownerWidth(facts.stage)
                                tip: facts.owned ? "Assignee: " + ownerRow.name : detail.writable ? "Assign" : "No one"
                                onClicked: if (detail.writable) Nav.sheet = "assign"
                                Tag { name: "detail:assign" }
                                contentItem: Item {
                                    Row {
                                        id: ownerRow
                                        readonly property real face: Theme.glyph(20)
                                        readonly property var p: facts.owned ? Backend.person(detail.card.assignee, detail.card.space) : null
                                        readonly property string name: p ? p.name : facts.owned ? detail.card.assignee : ""
                                        anchors.centerIn: parent
                                        spacing: 6
                                        Avatar { who: facts.owned ? detail.card.assignee : ""; space: detail.card ? detail.card.space : ""; size: ownerRow.face; anchors.verticalCenter: parent.verticalCenter }
                                        Words {
                                            id: ownerText
                                            objectName: "detail-owner-name"
                                            visible: facts.stage < 2
                                            text: ownerRow.p ? ownerRow.p.username : facts.owned ? detail.card.assignee : detail.writable ? "Unassigned" : "No one"
                                            size: Theme.controlText
                                            strong: facts.owned
                                            tone: facts.owned ? "ink" : "faint"
                                            anchors.verticalCenter: parent.verticalCenter
                                        }
                                    }
                                }
                            }

                            Fact {
                                id: dueBox
                                objectName: "detail-due"
                                readonly property real cross: facts.due.length && detail.writable ? Theme.glyph(12) + 8 : 0
                                readonly property bool crossed: cross > 0 && facts.stage < 3
                                visible: facts.due.length > 0 || detail.writable
                                plain: !detail.writable
                                quiet: !facts.due.length
                                inner: facts.dueWidth(facts.stage)
                                tip: facts.due.length ? "Due " + Backend.dueLong(facts.due) : "Set a due day"
                                onClicked: if (detail.writable) Nav.sheet = "due"
                                Tag { name: "detail:due" }
                                contentItem: Item {
                                    Row {
                                        id: dueRow
                                        readonly property string tone: facts.due.length ? Backend.dueTone(facts.due, detail.card.lane) : "faint"
                                        readonly property int sign: Theme.glyph(14)
                                        anchors.centerIn: parent
                                        anchors.horizontalCenterOffset: dueBox.crossed ? -dueBox.cross / 2 : 0
                                        spacing: 5
                                        Icon { visible: !facts.due.length || facts.stage < 2; name: "calendar"; size: dueRow.sign; colour: Theme.tone(dueRow.tone); anchors.verticalCenter: parent.verticalCenter }
                                        Words { id: dueText; objectName: "detail-due-day"; visible: facts.due.length > 0 || facts.stage < 2; text: facts.due.length ? Backend.dayOf(facts.due) : "Due day"; size: Theme.controlText; strong: facts.due.length > 0; tone: dueRow.tone === "soft" ? "ink" : dueRow.tone; numbers: true; anchors.verticalCenter: parent.verticalCenter }
                                    }
                                }
                                AbstractButton {
                                    id: clearDue
                                    padding: 0
                                    objectName: "detail-due-clear"
                                    visible: dueBox.crossed
                                    width: Math.max(Theme.reach(0), dueBox.cross + 6)
                                    height: parent.height
                                    anchors.right: parent.right
                                    hoverEnabled: true
                                    focusPolicy: Qt.TabFocus
                                    Accessible.name: "Clear the due day"
                                    ToolTip.visible: hovered && !Theme.touch
                                    ToolTip.delay: 400
                                    ToolTip.text: "Clear the due day"
                                    onClicked: Backend.setDue(detail.card.key, null)
                                    background: Item {
                                        Rectangle {
                                            objectName: "circle"
                                            x: parent.width - dueBox.pad - Theme.glyph(12) / 2 - width / 2
                                            anchors.verticalCenter: parent.verticalCenter
                                            width: Theme.glyph(20)
                                            height: width
                                            radius: Theme.pill(height)
                                            color: clearDue.hovered ? Theme.panel : "transparent"
                                            FocusRing { shown: clearDue.visualFocus; gap: 0 }
                                        }
                                    }
                                    contentItem: Item { Icon { anchors.right: parent.right; anchors.rightMargin: dueBox.pad; anchors.verticalCenter: parent.verticalCenter; name: "close"; size: Theme.glyph(12); colour: Theme.faint } }
                                    Tag { name: "detail:due:clear" }
                                }
                            }

                            Item {
                                id: filed
                                objectName: "detail-filed"
                                readonly property string said: detail.card ? "Filed by " + (detail.card.reporterAgent ? who.said : facts.filer) + ", " + facts.born : ""
                                width: facts.filedWidth(facts.stage)
                                height: facts.lineHeight
                                Accessible.role: Accessible.StaticText
                                Accessible.name: said
                                HoverHandler { id: filedHover }
                                ToolTip.visible: filedHover.hovered && !Theme.touch
                                ToolTip.delay: 400
                                ToolTip.text: said
                                Row {
                                    anchors.verticalCenter: parent.verticalCenter
                                    spacing: 6
                                    Words { id: filedBy; objectName: "detail-filed-by"; visible: facts.stage < 1; text: "Filed by"; size: Theme.small + 1; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
                                    Item {
                                        width: who.width + (who.agent ? 4 : 0)
                                        height: who.height
                                        anchors.verticalCenter: parent.verticalCenter
                                        Face { id: who; readonly property var folk: detail.card ? Backend.person(detail.card.reporter, detail.card.space) : null; who: detail.card ? detail.card.reporter : ""; space: detail.card ? detail.card.space : ""; name: folk ? folk.name : detail.card ? detail.card.reporterName : ""; person: facts.filer; agent: detail.card ? detail.card.reporterAgent : false; via: detail.card ? detail.card.reporterVia || "" : ""; size: Theme.glyph(20); hushed: true; Accessible.ignored: true }
                                    }
                                    Words { id: filerText; visible: facts.stage < 1; text: facts.filer; size: Theme.small + 1; strong: true; tone: "soft"; anchors.verticalCenter: parent.verticalCenter }
                                    Words { id: bornText; objectName: "detail-born"; text: facts.born; size: Theme.small + 1; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
                                }
                            }

                            Item {
                                id: handled
                                readonly property var h: detail.card ? Backend.handlingOf(detail.card.space, detail.card.key) : null
                                visible: h !== null && h.mode.length > 0
                                width: working.width
                                height: facts.lineHeight
                                Handling {
                                    id: working
                                    parent: detail.over || handled
                                    x: detail.over ? detail.side + facts.x + flow.x + handled.x : 0
                                    y: detail.over ? Theme.gapLarge + facts.y + flow.y + handled.y - detail.page.contentY : 0
                                    mode: handled.h ? handled.h.mode : ""
                                    waitingOn: handled.h ? handled.h.on : ""
                                    via: handled.h ? handled.h.via || "" : ""
                                    seed: detail.card ? detail.card.key : ""
                                    textSize: Theme.small + 1
                                    height: facts.lineHeight
                                }
                            }
                            Words { id: page; visible: detail.card !== null && detail.card.page.length > 0; text: detail.card ? detail.card.page : ""; size: Theme.small + 1; tone: "faint"; height: facts.lineHeight; width: Math.min(implicitWidth, Math.max(Theme.span(120), facts.width * 0.4)); elide: Text.ElideMiddle }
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

                    MdView {
                        visible: !Nav.editing
                        width: parent.width
                        view: detail.page
                        sites: detail.card ? detail.card.reporterAgent : false
                        space: Backend.openSpace
                        blocks: detail.card ? detail.card.blocks : []
                    }

                    Words { objectName: "detail-empty"; visible: !Nav.editing && detail.card !== null && detail.card.body.trim().length === 0 && (detail.card.read || Backend.offline); text: detail.card && detail.card.read ? "No details yet." : "The details aren't on this device yet."; tone: "faint" }

                    HollowText {
                        width: parent.width
                        titled: detail.card === null
                        shown: Backend.cardHolds && !Nav.editing && !Backend.offline
                    }

                    Area {
                        id: bodyEdit
                        visible: Nav.editing
                        width: parent.width
                        height: Math.max(200, implicitHeight)
                        keep: "edit:body:" + Nav.ref
                        fresh: detail.card ? detail.card.body : ""
                        placeholderText: "What happened, and what done means. Markdown works."
                        sends: saveEdit
                        verb: "save"
                        Tag { name: "edit:body" }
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
                            readonly property string keep: "edit:kind:" + Nav.ref
                            at: detail.card ? Math.max(0, Theme.kinds.indexOf(Drafts.get(keep, detail.card.kind))) : 0
                            onActivated: i => Drafts.put(keep, Theme.kinds[i], detail.card.kind)
                            Tag { name: "edit:kind" }
                        }
                        Combo {
                            id: projectEdit
                            readonly property var names: Backend.allProjects.filter(p => detail.card && p.space === detail.card.space).map(p => p.name)
                            width: 220
                            model: names
                            readonly property string keep: "edit:project:" + Nav.ref
                            at: detail.card ? Math.max(0, names.indexOf(Drafts.get(keep, detail.card.project))) : 0
                            onActivated: i => Drafts.put(keep, names[i], detail.card.project)
                            Tag { name: "edit:project" }
                        }
                    }

                    Row {
                        visible: Nav.editing
                        spacing: Theme.gap
                        Btn { id: saveEdit; look: "primary"; text: "Save"; onClicked: detail.saveEdit(); Tag { name: "edit:save" } }
                        Btn { look: "ghost"; face: Theme.controlLarge; text: "Cancel"; onClicked: Nav.stopEditing(); Tag { name: "edit:cancel" } }
                    }

                    Column {
                        visible: detail.card !== null && (detail.writable || Backend.attachments.count > 0)
                        width: parent.width
                        spacing: Theme.gap
                        FilesHead {
                            width: parent.width
                            count: Backend.attachments.count
                            writable: detail.writable
                            known: detail.card !== null && detail.card.read
                            busy: detail.card !== null && Backend.uploading(detail.card.key)
                            tag: "detail:attach"
                            onAttached: Nav.sheet = "attach"
                        }
                        FilePreviews {
                            objectName: "card-files"
                            width: parent.width
                            small: false
                            view: detail.page
                            files: Backend.attachments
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
                            TapHandler { onTapped: Nav.deeper(() => Backend.openCard(detail.card.space, detail.card.duplicateOf)) }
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
                }
            }

            Item {
                visible: detail.card !== null && detail.card.read
                width: parent.width
                readonly property bool stacked: activityHead.implicitWidth + activityOrder.implicitWidth + 12 > width
                height: activityHead.implicitHeight + (stacked ? activityOrder.implicitHeight + 4 : 0)
                Words {
                    id: activityHead
                    text: (detail.card ? detail.card.comments : 0) + ((detail.card ? detail.card.comments : 0) === 1 ? " comment" : " comments")
                    strong: true
                    size: Theme.medium
                }
                Words {
                    id: activityOrder
                    x: parent.stacked ? 0 : parent.width - width
                    y: parent.stacked ? activityHead.implicitHeight + 4 : (activityHead.implicitHeight - implicitHeight) / 2
                    text: Backend.newestFirst ? "Newest first" : "Oldest first"
                    size: Theme.small + 1
                    tone: "faint"
                    TapHandler { onTapped: Backend.setNewestFirst(!Backend.newestFirst) }
                    Tag { name: "detail:order" }
                }
            }

            Repeater {
                id: threadRows
                model: Backend.thread
                Item {
                    id: entry
                    required property var model
                    required property int index
                    readonly property int indent: model.depth > 0 ? 50 : 0
                    width: content.width
                    readonly property var said: model.type === "said" || model.type === "talk" || model.type === "stop" ? JSON.parse(model.talk) : []
                    readonly property var agents: model.type === "talk" || model.type === "stop" ? JSON.parse(model.to) : []
                    height: model.type === "event" ? Math.max(Theme.fit(30), happened.height + Theme.gap) : model.type === "comment" ? note.height : between.item ? between.item.height : 0

                    function flash() {
                        if (Theme.normal > 0)
                            glow.restart()
                    }

                    Rectangle {
                        id: lit
                        anchors.fill: parent
                        anchors.margins: -6
                        radius: Theme.radiusCard
                        color: Theme.accent
                        opacity: 0
                        visible: opacity > 0
                        NumberAnimation { id: glow; target: lit; property: "opacity"; from: 0.16; to: 0; duration: 1200; easing.type: Easing.InOutCubic }
                    }

                    Loader {
                        id: between
                        width: parent.width
                        active: entry.said.length > 0
                        sourceComponent: entry.model.type === "talk" ? talkFold : entry.model.type === "stop" ? stopBox : talkNote
                    }
                    Component { id: talkNote; TalkNote { width: entry.width; said: entry.said[0]; view: scroller } }
                    Component { id: talkFold; TalkFold { width: entry.width; key: Backend.openRef + "|" + entry.model.key; agents: entry.agents; said: entry.model.said; at: entry.model.at; list: entry.said; view: scroller } }
                    Component {
                        id: stopBox
                        Rectangle {
                            objectName: "talk-stop"
                            width: entry.width
                            height: stopLines.height + Theme.gapMedium * 2
                            radius: Theme.radiusCard
                            color: Theme.tint(Theme.warn, Theme.dark ? 0.09 : 0.06)
                            border.width: 1
                            border.color: Theme.tint(Theme.warn, 0.45)
                            Column {
                                id: stopLines
                                x: Theme.gapMedium
                                y: Theme.gapMedium
                                width: parent.width - x * 2
                                spacing: Theme.gap
                                Item {
                                    width: parent.width
                                    height: Math.max(Theme.fit(22), stopHead.height)
                                    Pair { id: stopMarks; agents: entry.agents; y: Math.round((Theme.fit(22) - height) / 2) }
                                    Words { id: stopHead; x: stopMarks.width + Theme.gap; y: Math.max(0, (Theme.fit(22) - stopMarks.height) / 2 - 2); width: parent.width - x; wrapMode: Text.Wrap; strong: true; size: Theme.small + 1; text: entry.model.said + " · " + Backend.ago(entry.model.at) }
                                }
                                Repeater {
                                    model: entry.said
                                    Words { required property var modelData; width: stopLines.width; wrapMode: Text.Wrap; text: modelData; lineHeight: 1.2 }
                                }
                            }
                        }
                    }

                    Row {
                        visible: entry.model.type === "event"
                        x: 8
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 8
                        Who { person: entry.model.who; fallback: entry.model.name; url: entry.model.avatar; agent: entry.model.agent; via: entry.model.via; size: Theme.glyph(20); textSize: Theme.small + 1; tone: "soft" }
                        Words { id: happened; text: entry.model.said + " · " + Backend.ago(entry.model.at); wrapMode: Text.Wrap; size: Theme.small + 1; tone: "faint"; anchors.verticalCenter: parent.verticalCenter; width: Math.min(implicitWidth, content.width - Theme.span(160)) }
                    }

                    Item {
                        id: note
                        readonly property int least: entry.model.depth > 0 ? 40 : 50
                        readonly property int column: Math.min(Theme.glyph(least), Math.max(least, Math.round(width * 0.16)))
                        visible: entry.model.type === "comment"
                        x: entry.indent
                        width: parent.width - entry.indent
                        height: entry.model.type === "comment" ? Math.max(40, reacts.y + reacts.height) : 0

                        Face { who: entry.model.who; url: entry.model.avatar; name: entry.model.name; person: entry.model.who.length ? entry.model.who : entry.model.name; agent: entry.model.agent; via: entry.model.via; size: Math.round(note.column * (note.least - (entry.model.depth > 0 ? 10 : 12)) / note.least); ground: Theme.panel }
                        Row {
                            x: note.column
                            spacing: 6
                            height: Theme.fit(22)
                            Words { text: entry.model.who.length ? entry.model.who : entry.model.name; strong: true; anchors.verticalCenter: parent.verticalCenter }
                            Words { text: "· " + Backend.ago(entry.model.at); size: Theme.small; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
                        }
                        MdView {
                            id: words
                            x: note.column
                            y: Theme.fit(22) + 2
                            width: parent.width - x
                            size: Theme.body
                            view: scroller
                            sites: entry.model.agent
                            space: Backend.openSpace
                            blocks: entry.model.type === "comment" ? JSON.parse(entry.model.blocks) : []
                            files: held.files
                            onFileAsked: id => Backend.openAttachment(id, held.beside)
                        }
                        Loader {
                            id: heard
                            active: entry.model.type === "comment" && entry.model.voice.length > 0
                            x: words.x
                            y: words.y + words.height + (active && words.height > 0 ? 8 : 0)
                            width: Math.min(Theme.span(320), parent.width - x)
                            height: active && item ? item.height : 0
                            sourceComponent: VoicePlayer {
                                readonly property var sound: JSON.parse(entry.model.voice || "{}")
                                file: sound.file || 0
                                ms: sound.ms || 0
                            }
                        }
                        FilePreviews {
                            id: held
                            x: words.x
                            y: heard.y + heard.height + (words.height + heard.height > 0 ? 8 : 0)
                            width: parent.width - x
                            view: scroller
                            files: entry.model.type === "comment" ? JSON.parse(entry.model.files) : []
                        }
                        Flow {
                            id: reacts
                            x: words.x
                            y: held.y + (held.files.length > 0 ? held.height + 8 : words.height + heard.height > 0 ? 0 : 8)
                            width: parent.width - x
                            spacing: 6
                            Repeater {
                                model: entry.model.type === "comment" ? JSON.parse(entry.model.reactions) : []
                                Rectangle {
                                    required property var modelData
                                    width: rx.implicitWidth + 16
                                    height: Theme.fit(28)
                                    objectName: "pill"
                                    radius: Theme.corner(Theme.radiusChip, height)
                                    color: modelData.mine ? Theme.tint(Theme.accent, Theme.dark ? 0.22 : 0.1) : Theme.raised
                                    border.width: 1
                                    border.color: modelData.mine ? Theme.tint(Theme.accent, 0.55) : Theme.hairline
                                    Words { id: rx; anchors.centerIn: parent; text: modelData.emoji + " " + modelData.count; size: Theme.small + 1; numbers: true; color: modelData.mine ? Theme.accent : Theme.soft }
                                    TapHandler { margin: Theme.touch ? Math.max(0, (Theme.hit - parent.height) / 2) : 0; onTapped: Backend.react(detail.card.key, entry.model.id, modelData.emoji, !modelData.mine) }
                                    Givers { visible: reactHover.hovered && people.length > 0; people: modelData.givers || [] }
                                    HoverHandler { id: reactHover }
                                }
                            }
                            Rectangle {
                                objectName: "pill"
                                width: 36
                                height: Theme.fit(28)
                                radius: Theme.corner(Theme.radiusChip, height)
                                color: "transparent"
                                border.width: 1
                                border.color: Theme.hairline
                                Icon { anchors.centerIn: parent; name: "smile"; size: 16; colour: Theme.faint }
                                TapHandler { margin: Theme.touch ? Math.max(0, (Theme.hit - parent.height) / 2) : 0; onTapped: Nav.sheet = "react:" + entry.model.id }
                                Tag { name: "react:" + entry.index }
                            }
                            Rectangle {
                                objectName: "pill"
                                width: replyLabel.implicitWidth + 40
                                height: Theme.fit(28)
                                radius: Theme.corner(Theme.radiusControl, height)
                                color: "transparent"
                                Row {
                                    anchors.centerIn: parent
                                    spacing: 4
                                    Icon { name: "reply"; size: 15; colour: Theme.faint; anchors.verticalCenter: parent.verticalCenter }
                                    Words { id: replyLabel; text: "Reply"; size: Theme.small + 1; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
                                }
                                TapHandler { margin: Theme.touch ? Math.max(0, (Theme.hit - parent.height) / 2) : 0; onTapped: { Nav.replyTo = entry.model.id; box.forceActiveFocus() } }
                                Tag { name: "reply:" + entry.model.id }
                            }
                        }
                    }
                }
            }
        }
    }

    Flickable {
        id: pane
        objectName: "detail-pane"
        visible: detail.split
        anchors.top: head.bottom
        anchors.bottom: parent.bottom
        width: Math.round(parent.width / 2)
        contentHeight: detail.split ? story.y + story.height + Theme.gapWide + Nav.safeBottom : 0
        flickDeceleration: Theme.flickDeceleration
        maximumFlickVelocity: Theme.flickVelocity
        boundsBehavior: Flickable.StopAtBounds
        clip: true
        ScrollBar.vertical: Bar {}
        Tag { name: "detail:pane" }
    }

    Rectangle {
        visible: detail.split
        x: pane.width
        anchors.top: head.bottom
        anchors.bottom: parent.bottom
        width: 1
        color: Theme.hairline
    }

    Gate {
        id: gate
        card: detail.card
        calm: Nav.keyboard > 0
        side: detail.side
        x: scroller.x
        width: scroller.width
        anchors.bottom: detail.writable ? reply.top : parent.bottom
        anchors.bottomMargin: detail.writable ? 0 : Nav.safeBottom
        onRead: (comment, stop) => detail.jump(comment, stop)
    }

    NumberAnimation { id: glide; target: scroller; property: "contentY"; duration: Theme.normal + 120; easing.type: Theme.easing }

    MentionPicker {
        id: picker
        visible: detail.mentioning
        z: 3
        space: detail.card ? detail.card.space : Backend.space
        project: detail.card ? detail.card.project : ""
        anchors.left: reply.left
        anchors.right: reply.right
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
        anchors.bottomMargin: Nav.lift - pad
        readonly property real pad: Nav.keyboard <= 0 ? Nav.safeBottom : 0
        readonly property real step: replyHead.height > 0 ? 4 : 0
        x: scroller.x
        width: scroller.width
        height: replyHead.height + step + clips.height + voiceRow.height + field.height + Theme.gapMedium * 2 + pad
        color: Theme.panel
        bottomLeftRadius: detail.split ? 0 : detail.bottomLeftRadius
        Rectangle { width: parent.width; height: 1; color: Theme.hairline }

        Item {
            id: replyHead
            x: detail.full ? Theme.gapMedium : detail.side - 4
            y: Theme.gapMedium
            width: parent.width - x * 2
            height: Nav.replyTo > 0 ? 28 : 0
            visible: height > 0
            Row {
                spacing: 8
                anchors.verticalCenter: parent.verticalCenter
                Icon { name: "reply"; size: 14; colour: Theme.faint; anchors.verticalCenter: parent.verticalCenter }
                Words { text: detail.replyRow ? "Replying to " + (detail.replyRow.who || detail.replyRow.name) : ""; size: Theme.small; tone: "soft"; anchors.verticalCenter: parent.verticalCenter }
                Words { text: "Cancel"; size: Theme.small; tone: "accent"; anchors.verticalCenter: parent.verticalCenter; TapHandler { onTapped: Nav.replyTo = 0 } }
            }
        }

        Item {
            id: clips
            objectName: "reply-files"
            x: replyHead.x
            anchors.top: replyHead.bottom
            anchors.topMargin: reply.step
            width: replyHead.width
            height: Nav.replyFiles.length > 0 ? Math.min(tray.height + Theme.gap, Theme.fit(140)) + Theme.gap : 0
            clip: true
            visible: height > 0
            Behavior on height { enabled: Theme.normal > 0; NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
            Flickable {
                anchors.fill: parent
                anchors.bottomMargin: Theme.gap
                flickDeceleration: Theme.flickDeceleration
                maximumFlickVelocity: Theme.flickVelocity
                contentHeight: tray.height + Theme.gap
                boundsBehavior: Flickable.StopAtBounds
                interactive: contentHeight > height
                clip: true
                FilePreviews {
                    id: tray
                    y: Theme.gap
                    width: parent.width - Theme.gap
                    pending: true
                    files: Nav.replyFiles
                    onRemoved: file => Nav.dropReplyFile(file.id)
                }
            }
        }

        VoiceRow {
            id: voiceRow
            x: replyHead.x
            anchors.top: clips.bottom
            width: replyHead.width
            onReady: detail.send()
        }

        RowLayout {
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.top: voiceRow.bottom
            anchors.leftMargin: detail.full ? Theme.gapMedium : detail.side - 4
            anchors.rightMargin: detail.full ? Theme.gapMedium : detail.side - 4
            spacing: Theme.gap
            Item {
                id: field
                Layout.fillWidth: true
                Layout.preferredHeight: Math.min(160, Math.max(Theme.tap, 2 + box.implicitHeight + Math.max(2, box.strip), box.hinted ? Math.max(66, 2 + box.topPadding + Math.max(clip.drawn, box.line) + 4 + box.strip) : 0))
                Rectangle {
                    anchors.fill: parent
                    radius: Theme.radiusEditor
                    color: Theme.panel
                    border.width: box.activeFocus ? 2 : 1
                    border.color: box.activeFocus ? Theme.focus : Theme.edge
                }
                MouseArea {
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.bottom: parent.bottom
                    height: box.strip
                    cursorShape: Qt.IBeamCursor
                    onPressed: box.forceActiveFocus()
                }
                Flickable {
                    objectName: "reply-scroll"
                    anchors.fill: parent
                    anchors.topMargin: 2
                    anchors.bottomMargin: Math.max(2, box.strip)
                    flickDeceleration: Theme.flickDeceleration
                    maximumFlickVelocity: Theme.flickVelocity
                    boundsBehavior: Flickable.StopAtBounds
                    interactive: contentHeight > height
                    clip: true
                    TextArea.flickable: Area {
                        id: box
                        frame: field
                        spare: clip.drawn + 14 + mic.room
                        placeholderText: Nav.replyFiles.length > 0 ? "Say what to look at…" : Nav.replyTo > 0 ? "Reply…" : "Comment… type @ to mention someone"
                        text: Nav.replyText
                        onTextChanged: if (text !== Nav.replyText) Nav.replyText = text
                        Tag { name: "detail:reply" }
                        topPadding: hinted ? 10 : 9
                        bottomPadding: hinted ? 2 : 9
                        verticalAlignment: TextEdit.AlignTop
                        sends: sendButton
                        verb: Nav.replyTo > 0 ? "reply" : "comment"
                        Keys.onPressed: e => {
                            if (e.key === Qt.Key_Escape) {
                                box.focus = false
                                e.accepted = true
                            }
                        }
                    }
                }
                Btn {
                    id: clip
                    readonly property int drawn: Theme.glyph(18)
                    look: "ghost"
                    glyph: "paperclip"
                    text: ""
                    face: Theme.knob + 4
                    x: parent.width - box.padding + 2 - (drawn + width) / 2
                    y: 2 + box.topPadding + (Math.max(drawn, box.line) - height) / 2
                    busy: detail.card !== null && Backend.sendingFiles(detail.card.key)
                    Accessible.name: "Add files to this comment"
                    ToolTip.visible: hovered && !Theme.touch
                    ToolTip.delay: 400
                    ToolTip.text: "Add files to this comment"
                    Keys.onReturnPressed: press()
                    Keys.onEnterPressed: press()
                    onClicked: { Nav.picksFor = "reply"; Nav.sheet = "attach" }
                    Tag { name: "detail:clip" }
                }
                Btn {
                    id: mic
                    readonly property real room: Voices.can ? Math.max(clip.drawn + 14, Theme.touch ? Theme.hit : 0) : 0
                    visible: Voices.can
                    look: "ghost"
                    glyph: Voices.recording ? "stop" : "microphone"
                    text: ""
                    face: clip.face
                    fore: Voices.recording ? Theme.bad : Theme.soft
                    enabled: Voices.recording || !Voices.asking && Voices.held === null
                    opacity: enabled ? 1 : 0.45
                    x: clip.x - room
                    y: clip.y
                    Accessible.name: Voices.recording ? "Stop recording" : "Record a voice note"
                    ToolTip.visible: hovered && !Theme.touch
                    ToolTip.delay: 400
                    ToolTip.text: Accessible.name
                    Keys.onReturnPressed: press()
                    Keys.onEnterPressed: press()
                    onClicked: Voices.press()
                    Tag { name: "detail:mic" }
                }
            }
            Btn { id: sendButton; look: "primary"; glyph: "send"; round: true; text: ""; face: Theme.controlLarge; Layout.alignment: Qt.AlignBottom; enabled: Nav.replyText.trim().length > 0 || Voices.any; opacity: enabled ? 1 : 0.5; onClicked: detail.send(); Tag { name: "detail:send" } }
        }
    }
}
