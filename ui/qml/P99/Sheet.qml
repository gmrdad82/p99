import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: sheet
    readonly property string kind: Nav.sheet.indexOf("react:") === 0 ? "react" : Nav.sheet === "ask:note" ? "ask" : Nav.sheet
    readonly property bool noting: Nav.sheet === "ask:note"
    readonly property bool open: kind.length > 0 && kind !== "attach"
    readonly property bool atBottom: Nav.cls === "narrow"
    readonly property string key: Nav.sheetKey.length ? Nav.sheetKey : Nav.sheet === "move" && Nav.selected.length ? Nav.selected : Backend.card ? Backend.card.key : ""
    readonly property var card: Backend.card
    readonly property var targets: Nav.bulk && Backend.picked.length ? Backend.picked : [key]
    readonly property string what: targets.length > 1 ? targets.length + " cards" : key.indexOf("/") > 0 ? key.slice(key.indexOf("/") + 1) : key

    function each(f) {
        for (const k of targets)
            f(k)
        if (Nav.bulk) {
            Nav.bulk = false
            Backend.picked = []
        }
    }
    visible: open || panel.opacity > 0

    readonly property Item from: !atBottom && Nav.sheetFrom !== null && Nav.sheetFrom.visible ? Nav.sheetFrom : null
    readonly property rect fromBox: from ? from.mapToItem(sheet, 0, 0, from.width, from.height) : Qt.rect(0, 0, 0, 0)
    readonly property bool dropped: from !== null

    readonly property string about: kind === "project" ? Backend.space : Nav.bulk && targets.length ? targets.join(",") : Nav.sheetAbout

    function leave() {
        Nav.sheet = ""
        Nav.bulk = false
    }

    function close() {
        Nav.dismiss()
        Nav.bulk = false
    }

    function sendEach(field, write) {
        const name = field.keep, said = field.text
        let left = targets.length
        each(k => write(k, said.trim(), () => { if (--left === 0) Drafts.drop(name, said) }))
        leave()
    }

    Rectangle {
        anchors.fill: parent
        color: sheet.dropped ? "transparent" : Theme.scrim
        opacity: sheet.open ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
        MouseArea { anchors.fill: parent; enabled: sheet.open; objectName: "sheet:dim"; onClicked: sheet.close() }
    }

    MenuPanel { visible: !sheet.atBottom && panel.opacity > 0; x: panel.x; y: panel.y; width: panel.width; height: panel.height; opacity: panel.opacity }

    Rectangle {
        id: panel
        MouseArea { anchors.fill: parent; enabled: sheet.open }
        objectName: "sheet:panel"
        width: sheet.atBottom ? sheet.width - Nav.safeLeft - Nav.safeRight : sheet.dropped ? Math.min(Theme.span(330), sheet.width - 16) : Math.min(Theme.span(420), sheet.width - 48)
        height: Math.min(sheet.height - (sheet.atBottom ? Nav.safeTop + 40 : sheet.dropped ? sheet.fromBox.y + sheet.fromBox.height + 12 : 80), body.implicitHeight + (sheet.dropped ? 42 : 72) + (sheet.atBottom ? Nav.lift : 0))
        x: sheet.dropped ? Math.max(8, Math.min(sheet.fromBox.x + sheet.fromBox.width - width, sheet.width - width - 8)) : (sheet.width - width) / 2 + (sheet.atBottom ? (Nav.safeLeft - Nav.safeRight) / 2 : 0)
        y: sheet.atBottom ? (sheet.open ? sheet.height - height + grip.pull : sheet.height) : sheet.dropped ? sheet.fromBox.y + sheet.fromBox.height + 4 : (sheet.height - height) / 2
        transformOrigin: Item.Top
        scale: sheet.open || !sheet.dropped ? 1 : 0.97
        Behavior on scale { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
        radius: Theme.radiusLarge
        bottomLeftRadius: sheet.atBottom ? 0 : radius
        bottomRightRadius: sheet.atBottom ? 0 : radius
        color: Theme.panel
        border.width: sheet.atBottom ? 0 : 1
        border.color: Theme.hairline
        opacity: sheet.open ? 1 : 0
        Behavior on y { enabled: !sheet.dropped && !grip.active; NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
        Behavior on opacity { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }

        SheetGrip { id: grip; sheet: panel; onDismissed: sheet.close(); Tag { name: "sheet:grip" } }

        Mark {
            id: titleMark
            objectName: "sheet-title-mark"
            value: sheet.kind === "cross" || sheet.kind === "drop" ? "cross" : ""
            size: 22
            x: Theme.gapLarge
            y: sheet.dropped ? 12 : 21
        }

        Words {
            x: titleMark.visible ? Theme.gapLarge + titleMark.width + Theme.gap : Theme.gapLarge
            y: sheet.dropped ? 14 : 22
            width: parent.width - x - Theme.gapLarge
            elide: Text.ElideRight
            caps: sheet.dropped
            tone: sheet.dropped ? "faint" : "ink"
            text: ({ assign: "Assign " + sheet.what, due: "Due day for " + sheet.what, cross: "Why?", drop: "Drop " + sheet.what + "?", react: "React", move: "Move " + sheet.what + " to", filters: "Show", manage: "Card actions · " + sheet.what, duplicate: sheet.what + " repeats", link: "Link " + sheet.what, delete: "Delete " + sheet.what, period: "Done cards", ask: sheet.what + " asks for your go", project: Backend.allSpaces ? "New project" : "New project in " + (Backend.spaceInfo(Backend.space) ? Backend.spaceInfo(Backend.space).name : "this space") })[sheet.kind] || ""
            strong: true
            size: sheet.dropped ? Theme.small - 1 : Theme.medium
        }

        Btn { visible: !sheet.atBottom && !sheet.dropped; look: "ghost"; glyph: "close"; text: ""; anchors.right: parent.right; anchors.rightMargin: 8; y: 12; onClicked: sheet.close() }

        Flickable {
            flickDeceleration: Theme.flickDeceleration
            maximumFlickVelocity: Theme.flickVelocity
            anchors.fill: parent
            anchors.topMargin: sheet.dropped ? 36 : 60
            anchors.bottomMargin: sheet.atBottom ? Nav.lift : sheet.dropped ? 6 : 12
            contentHeight: body.implicitHeight
            clip: true
            boundsBehavior: Flickable.StopAtBounds
            Loader {
                id: body
                width: parent.width
                sourceComponent: ({ assign: assignView, due: dueView, cross: crossView, drop: dropView, react: reactView, move: moveView, filters: filterView, manage: manageView, duplicate: duplicateView, link: linkView, delete: deleteView, period: periodView, project: projectView, ask: askView })[sheet.kind] || null
            }
        }
    }

    Component {
        id: assignView
        Column {
            id: col
            property string q: ""
            width: parent ? parent.width : 0
            Field {
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                glyph: "search"
                placeholderText: "Name or username"
                onTextEdited: col.q = text
                Component.onCompleted: if (!Theme.touch) forceActiveFocus()
                Tag { name: "assign:search" }
                Keys.onReturnPressed: {
                    const list = Backend.peopleMatching(col.q, sheet.card ? sheet.card.space : "")
                    if (list.length) {
                        sheet.each(k => Backend.assign(k, list[0].username))
                        sheet.close()
                    }
                }
            }
            Item { width: 1; height: Theme.gap }
            Rectangle {
                x: 6
                width: parent.width - 12
                height: Theme.touch ? Theme.fit(52) : Theme.fit(44)
                radius: Theme.radiusChip
                color: unHover.hovered ? Theme.raised : "transparent"
                Row {
                    x: Theme.gapLarge
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 10
                    Avatar { size: 30; anchors.verticalCenter: parent.verticalCenter }
                    Words { text: "No one"; tone: "soft"; anchors.verticalCenter: parent.verticalCenter }
                }
                HoverHandler { id: unHover }
                TapHandler { onTapped: { sheet.each(k => Backend.assign(k, "")); sheet.close() } }
            }
            Repeater {
                model: Backend.peopleMatching(col.q, sheet.card ? sheet.card.space : "")
                Rectangle {
                    id: prow
                    required property var modelData
                    x: 6
                    width: col.width - 12
                    height: Theme.touch ? Theme.fit(52) : Theme.fit(44)
                    radius: Theme.radiusChip
                    color: rowHover.hovered || (sheet.card && sheet.card.assignee === modelData.username) ? Theme.raised : "transparent"
                    Row {
                        x: Theme.gapLarge
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 10
                        Avatar { url: prow.modelData.avatar; name: prow.modelData.name; size: 30; anchors.verticalCenter: parent.verticalCenter }
                        Words { text: prow.modelData.username; strong: true; anchors.verticalCenter: parent.verticalCenter }
                        Words { text: prow.modelData.name; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
                    }
                    Icon { visible: sheet.card !== null && sheet.card.assignee === prow.modelData.username; anchors.right: parent.right; anchors.rightMargin: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; name: "check"; size: 16; colour: Theme.accent; bg: prow.color }
                    HoverHandler { id: rowHover; cursorShape: Qt.PointingHandCursor }
                    TapHandler { onTapped: { sheet.each(k => Backend.assign(k, prow.modelData.username)); sheet.close() } }
                    Tag { name: "assign:" + prow.modelData.username }
                }
            }
        }
    }

    Component {
        id: dueView
        Column {
            id: cal
            width: parent ? parent.width : 0
            spacing: Theme.gap
            property int year: 2026
            property int month: 0
            Component.onCompleted: {
                const base = Backend.parseDay(sheet.card && sheet.card.due ? sheet.card.due : Backend.today) || new Date()
                year = base.getUTCFullYear()
                month = base.getUTCMonth()
            }
            readonly property var first: new Date(Date.UTC(year, month, 1))
            readonly property int lead: (first.getUTCDay() + 6) % 7
            readonly property int days: new Date(Date.UTC(year, month + 1, 0)).getUTCDate()

            function iso(y, m, d) {
                return y + "-" + String(m + 1).padStart(2, "0") + "-" + String(d).padStart(2, "0")
            }
            function pick(day) {
                sheet.each(k => Backend.setDue(k, day))
                sheet.close()
            }
            function shift(n) {
                const t = Backend.parseDay(Backend.today)
                t.setUTCDate(t.getUTCDate() + n)
                return iso(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate())
            }

            Flow {
                x: Theme.gapLarge
                width: parent.width - x * 2
                spacing: Theme.gap
                Btn { text: "Today"; look: "plain"; onClicked: cal.pick(cal.shift(0)) }
                Btn { text: "Tomorrow"; look: "plain"; onClicked: cal.pick(cal.shift(1)); Tag { name: "due:tomorrow" } }
                Btn { text: "In a week"; look: "plain"; onClicked: cal.pick(cal.shift(7)) }
            }
            Item {
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                height: Theme.fit(40)
                Btn { anchors.verticalCenter: parent.verticalCenter; look: "ghost"; glyph: "back"; text: ""; onClicked: { if (cal.month === 0) { cal.month = 11; cal.year-- } else cal.month-- } }
                Words { anchors.centerIn: parent; text: Backend.monthNames[cal.month] + " " + cal.year; strong: true }
                Btn { look: "ghost"; glyph: "right"; text: ""; anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter; onClicked: { if (cal.month === 11) { cal.month = 0; cal.year++ } else cal.month++ } }
            }
            Grid {
                x: Theme.gapLarge
                columns: 7
                readonly property real cell: Math.floor((cal.width - Theme.gapLarge * 2) / 7)
                Repeater {
                    model: ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]
                    Words { required property var modelData; width: parent.cell; height: Theme.fit(28); horizontalAlignment: Text.AlignHCenter; text: modelData; size: Theme.small; tone: "faint" }
                }
                Repeater {
                    model: cal.lead + cal.days
                    Item {
                        id: dayCell
                        required property int index
                        readonly property int day: index - cal.lead + 1
                        readonly property string iso: day > 0 ? cal.iso(cal.year, cal.month, day) : ""
                        readonly property bool chosen: sheet.card !== null && sheet.card.due === iso
                        readonly property bool today: iso === Backend.today
                        width: parent.cell
                        height: Theme.fit(40)
                        Rectangle {
                            objectName: "pill"
                            anchors.centerIn: parent
                            width: Math.min(parent.width, Theme.control + 2)
                            height: width
                            radius: Theme.corner(Theme.radiusControl, height)
                            color: dayCell.chosen ? Theme.accent : dayHover.hovered && dayCell.day > 0 ? Theme.raised : "transparent"
                            border.width: dayCell.today && !dayCell.chosen ? 1 : 0
                            border.color: Theme.accent
                        }
                        Words { anchors.centerIn: parent; visible: dayCell.day > 0; text: dayCell.day; numbers: true; color: dayCell.chosen ? Theme.accentInk : Theme.ink }
                        HoverHandler { id: dayHover }
                        TapHandler { enabled: dayCell.day > 0; onTapped: cal.pick(dayCell.iso) }
                        Tag { name: dayCell.day > 0 ? "due:" + dayCell.iso : "" }
                    }
                }
            }
            Btn { x: Theme.gapLarge; look: "ghost"; text: "No due day"; onClicked: cal.pick("") }
        }
    }

    Component {
        id: projectView
        Column {
            id: made
            property string said: ""
            readonly property var places: Backend.projectSpaces()
            property string picked: Backend.space
            readonly property int where: Math.max(0, places.findIndex(p => p.slug === picked))
            readonly property bool ready: name.text.trim().length > 0 && places.length > 0
            width: parent ? parent.width : 0
            spacing: Theme.gapMedium
            function add() {
                if (!made.ready || addButton.waiting)
                    return
                made.said = ""
                const all = Backend.allSpaces
                const at = made.places[made.where].slug
                addButton.track(Backend.addProject(name.text.trim(), n => {
                    sheet.close()
                    if (all)
                        Nav.showProjectIn(at, n)
                    else
                        Nav.showProject(n)
                }, why => {
                    made.said = why
                }, at))
            }
            Words { visible: made.places.length > 1; x: Theme.gapLarge; text: "Space"; tone: "faint"; size: Theme.small + 1 }
            Combo {
                visible: made.places.length > 1
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                model: made.places.map(p => p.name)
                squareDots: true
                dots: made.places.map(p => Theme.spaceAccent(Backend.spaceTint(p.slug)))
                at: made.where
                onActivated: i => made.picked = made.places[i].slug
                Tag { name: "project:space" }
            }
            Field {
                id: name
                keep: "sheet:project:" + sheet.about
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                placeholderText: "Project name"
                maximumLength: 40
                onAccepted: made.add()
                Component.onCompleted: forceActiveFocus()
                Tag { name: "project:name" }
            }
            Words {
                visible: made.said.length > 0
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                wrapMode: Text.Wrap
                text: made.said
                tone: "danger"
                Tag { name: "project:said" }
            }
            Row {
                x: Theme.gapLarge
                spacing: Theme.gap
                Btn { id: addButton; look: "primary"; text: "Add project"; enabled: made.ready; opacity: enabled ? 1 : 0.5; onClicked: made.add(); Tag { name: "project:add" } }
                Btn { look: "ghost"; face: Theme.controlLarge; text: "Cancel"; onClicked: sheet.close(); Tag { name: "project:cancel" } }
            }
        }
    }

    Component {
        id: crossView
        Column {
            width: parent ? parent.width : 0
            spacing: Theme.gapMedium
            Area {
                id: why
                keep: "sheet:cross:" + sheet.about
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                height: Theme.fit(110)
                placeholderText: "What is still wrong, so the next person knows"
                sends: crossSave
                verb: "save"
                Component.onCompleted: if (!Theme.touch) forceActiveFocus()
                Tag { name: "cross:why" }
            }
            Row {
                x: Theme.gapLarge
                spacing: Theme.gap
                Btn { id: crossSave; look: "primary"; mark: "cross"; text: "Save"; enabled: why.text.trim().length > 0; opacity: enabled ? 1 : 0.5; onClicked: { const from = Nav.sheetKey.length > 0; sheet.sendEach(why, (k, said, done) => from ? Backend.markAnswer(k, "cross", said, done) : Backend.setMarkOn(k, "cross", said, done)) } Tag { name: "cross:save" } }
                Btn { look: "ghost"; face: Theme.controlLarge; text: "Cancel"; onClicked: sheet.close() }
            }
        }
    }

    Component {
        id: askView
        Column {
            id: asked
            readonly property var wait: Backend.waitingRev >= 0 ? Backend.waitingRow(sheet.key) : null
            property var settled: null
            property string text: ""
            width: parent ? parent.width : 0
            spacing: Theme.gapMedium
            Component.onCompleted: {
                settled = wait && wait.settled ? JSON.parse(wait.settled) : null
                text = wait ? wait.ask : ""
            }
            function answer(go, button, agent) {
                const keep = note.keep, said = note.text
                button.track(Backend.answerAsk(sheet.key, go, said, asked.settled ? asked.settled.at : "", () => Drafts.drop(keep, said), null, agent))
                sheet.leave()
            }
            Row {
                visible: asked.settled !== null
                x: Theme.gapLarge
                spacing: Theme.gap
                Pair { id: both; size: Theme.medium; agents: asked.settled ? asked.settled.agents : []; anchors.verticalCenter: parent.verticalCenter }
                Words { text: asked.settled ? Backend.namesSaid(asked.settled.agents.map(Backend.agentNamed)) : ""; strong: true; anchors.verticalCenter: parent.verticalCenter }
            }
            Column {
                visible: asked.settled !== null
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                spacing: Theme.gap
                Repeater {
                    model: asked.settled ? asked.text.split("\n").filter(l => l.length) : []
                    Words { required property var modelData; width: parent.width; text: modelData; wrapMode: Text.Wrap; lineHeight: 1.2; Tag { name: "ask:line" } }
                }
            }
            Field {
                id: note
                visible: asked.settled !== null
                keep: "sheet:answer:" + sheet.about
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                placeholderText: "A note with it, if you like"
                maximumLength: 2000
                onAccepted: answers.press()
                Component.onCompleted: if (sheet.noting && !Theme.touch) Qt.callLater(note.forceActiveFocus)
                Tag { name: "ask:note" }
            }
            Item {
                visible: asked.settled !== null
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                readonly property bool beside: width - opens.width - Theme.gap >= answers.full
                height: beside ? answers.height : answers.height + Theme.gap + opens.height
                Btn { id: opens; y: parent.height - height; look: "ghost"; face: Theme.controlLarge; text: "Open the card"; onClicked: { const key = sheet.key; sheet.leave(); Nav.open(key) } Tag { name: "ask:open" } }
                Answers {
                    id: answers
                    builders: asked.settled ? asked.settled.builders : []
                    brief: full > parent.width
                    face: Theme.controlLarge
                    tag: "ask:"
                    layoutDirection: Qt.RightToLeft
                    anchors.right: parent.right
                    onGo: (agent, button) => asked.answer(true, button, agent)
                    onNo: button => asked.answer(false, button, "")
                }
            }
            Row {
                visible: asked.settled === null
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                spacing: Theme.gap
                Spark { id: asker; via: asked.wait && asked.wait.lastAgent ? asked.wait.lastVia : ""; size: Theme.medium; y: 2 }
                Words { width: parent.width - asker.width - parent.spacing; text: asked.wait ? asked.wait.ask : ""; wrapMode: Text.Wrap; Tag { name: "ask:text" } }
            }
            SparkWords { visible: asked.settled === null; x: Theme.gapLarge; said: "Answer it in your " + asker.known.name + " session."; tone: "faint"; size: Theme.small; Tag { name: "ask:answer" } }
        }
    }

    Component {
        id: dropView
        Column {
            width: parent ? parent.width : 0
            spacing: Theme.gapMedium
            Words { x: Theme.gapLarge; width: parent.width - Theme.gapLarge * 2; wrapMode: Text.Wrap; tone: "soft"; text: (sheet.targets.length > 1 ? "They move" : "It moves") + " to Done with the red mark and this reason." }
            Area {
                id: reason
                keep: "sheet:drop:" + sheet.about
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                height: Theme.fit(110)
                placeholderText: "Why it is dropped, so the next person knows"
                sends: dropSave
                verb: "drop"
                Component.onCompleted: if (!Theme.touch) forceActiveFocus()
                Tag { name: "drop:why" }
            }
            Row {
                x: Theme.gapLarge
                spacing: Theme.gap
                Btn { id: dropSave; look: "primary"; text: "Drop"; enabled: reason.text.trim().length > 0; opacity: enabled ? 1 : 0.5; onClicked: sheet.sendEach(reason, (k, said, done) => Backend.drop(k, said, done)); Tag { name: "drop:save" } }
                Btn { look: "ghost"; face: Theme.controlLarge; text: "Cancel"; onClicked: sheet.close() }
            }
        }
    }

    Component {
        id: reactView
        Row {
            x: Theme.gapLarge
            spacing: Theme.gap
            readonly property int comment: Number(Nav.sheet.split(":")[1] || 0)
            Repeater {
                model: Backend.reactions
                Rectangle {
                    required property var modelData
                    objectName: "circle"
                    width: Theme.control + 2
                    height: width
                    radius: Theme.pill(height)
                    color: emojiHover.hovered ? Theme.raised : Theme.ground
                    border.width: 1
                    border.color: Theme.hairline
                    Text { anchors.centerIn: parent; text: modelData; font.pixelSize: Theme.sp(17) }
                    HoverHandler { id: emojiHover; cursorShape: Qt.PointingHandCursor }
                    TapHandler { margin: 7; onTapped: { Backend.react(sheet.key, parent.parent.comment, modelData, true); sheet.close() } }
                    Tag { name: "emoji:" + modelData }
                }
            }
        }
    }

    Component {
        id: moveView
        Column {
            width: parent ? parent.width : 0
            readonly property string at: Backend.laneOf(sheet.key)
            Repeater {
                model: 6
                Rectangle {
                    required property int index
                    x: 6
                    width: parent.width - 12
                    height: Theme.touch ? Theme.fit(52) : Theme.fit(44)
                    radius: Theme.radiusChip
                    color: Backend.laneIds[index] === parent.at || laneHover.hovered ? Theme.raised : "transparent"
                    Rectangle { objectName: "move-dot"; x: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; width: 10; height: 10; radius: 5; color: Theme.laneInk(index) }
                    Words { x: Theme.gapLarge + 22; anchors.verticalCenter: parent.verticalCenter; text: Backend.laneLabels[index]; strong: Backend.laneIds[index] === parent.parent.at; size: Theme.medium }
                    Icon { visible: Backend.laneIds[index] === parent.parent.at; anchors.right: parent.right; anchors.rightMargin: Theme.gapLarge + 36; anchors.verticalCenter: parent.verticalCenter; name: "check"; size: 16; colour: Theme.accent; bg: parent.color }
                    Words { anchors.right: parent.right; anchors.rightMargin: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; text: Backend.lanes[index].count; tone: "faint"; numbers: true }
                    HoverHandler { id: laneHover; cursorShape: Qt.PointingHandCursor }
                    TapHandler { onTapped: { sheet.each(k => Backend.move(k, Backend.laneIds[index], 0)); Nav.selected = ""; sheet.close() } }
                    Tag { name: "move:" + index }
                }
            }
        }
    }

    Component {
        id: filterView
        Column {
            width: parent ? parent.width : 0
            spacing: Theme.gap
            Words { x: Theme.gapLarge; text: "Kind"; tone: "faint"; size: Theme.small + 1 }
            Flow {
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                spacing: 6
                Repeater {
                    model: [""].concat(Theme.kinds)
                    Chip { required property var modelData; text: modelData === "" ? "All" : Theme.kindName(modelData) + (Backend.kind === "" ? "  " + (Backend.figures.kinds[modelData] || 0) : ""); kind: modelData; selected: Backend.kind === modelData; onClicked: Backend.setKind(modelData) }
                }
            }
            Words { x: Theme.gapLarge; text: "Mark"; tone: "faint"; size: Theme.small + 1 }
            Flow {
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                spacing: 6
                Repeater {
                    model: [{ id: "check", aria: "Worked" }, { id: "cross", aria: "Didn't work" }, { id: "none", aria: "Unmarked" }]
                    Chip { required property var modelData; text: ""; aria: modelData.aria; mark: modelData.id; selected: Backend.mark === modelData.id; onClicked: Backend.setMark(selected ? "" : modelData.id); Tag { name: "filter:mark:" + modelData.id } }
                }
            }
            Words { x: Theme.gapLarge; text: "Assignee"; tone: "faint"; size: Theme.small + 1 }
            Flow {
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                spacing: 6
                Repeater {
                    model: { Backend.peopleRev; return [{ username: "", name: "Anyone" }].concat(Backend.peopleBySpace[Backend.space] || []) }
                    Chip { required property var modelData; text: modelData.username === "" ? "Anyone" : modelData.username; selected: Backend.assignee === modelData.username; onClicked: Backend.setAssignee(modelData.username); Tag { name: "filter:person:" + modelData.username } }
                }
            }
            Btn { x: Theme.gapLarge; visible: Nav.filtersOn > 0; look: "plain"; glyph: "close"; text: Nav.filtersOn === 1 ? "Clear the filter" : "Clear " + Nav.filtersOn + " filters"; onClicked: Nav.clearFilters(); Tag { name: "filter:clear" } }
        }
    }

    component Choice: Rectangle {
        id: choice
        property string text: ""
        property string tone: "ink"
        property string tag: ""
        property string glyph: ""
        property bool ticked: false
        signal chosen()
        width: parent ? parent.width : 0
        height: Theme.touch ? 52 : sheet.dropped ? 36 : 44
        color: "transparent"
        Accessible.role: Accessible.MenuItem
        Accessible.name: choice.text
        Accessible.onPressAction: choice.chosen()
        Rectangle {
            anchors.fill: parent
            anchors.leftMargin: 6
            anchors.rightMargin: 6
            radius: Theme.radiusChip
            color: choiceHover.hovered ? Theme.raised : "transparent"
        }
        Icon { visible: choice.glyph.length > 0; x: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; name: choice.glyph; size: 18; colour: choice.tone === "bad" ? Theme.bad : Theme.soft; bg: choiceHover.hovered ? Theme.raised : Theme.panel }
        Words { x: choice.glyph.length ? Theme.gapLarge + 30 : Theme.gapLarge; width: parent.width - x - 48; anchors.verticalCenter: parent.verticalCenter; text: choice.text; tone: choice.tone; size: sheet.dropped ? Theme.body : Theme.medium; elide: Text.ElideRight }
        Icon { visible: choice.ticked; anchors.right: parent.right; anchors.rightMargin: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; name: "check"; size: 16; colour: Theme.accent; bg: Theme.panel }
        HoverHandler { id: choiceHover; cursorShape: Qt.PointingHandCursor }
        TapHandler { onTapped: choice.chosen() }
        Tag { name: choice.tag }
    }

    Component {
        id: manageView
        Column {
            id: managed
            readonly property var card: Backend.card
            readonly property bool writable: card !== null && Backend.canWrite(card.space)
            readonly property var place: card !== null && Backend.spaces.count > 1 && Backend.spacesRev >= 0 ? Backend.spaceInfo(card.space) : null
            width: parent ? parent.width : 0
            Item {
                objectName: "manage-space"
                visible: managed.place !== null
                width: parent.width
                height: Theme.touch ? 44 : 36
                Accessible.role: Accessible.StaticText
                Accessible.name: spaceWords.text
                Rectangle { x: Theme.gapLarge + 4; width: 10; height: 10; radius: Theme.spaceRadius(width); anchors.verticalCenter: parent.verticalCenter; color: managed.place ? Theme.spaceAccent(managed.place.tint) : "transparent" }
                Words { id: spaceWords; x: Theme.gapLarge + 30; width: parent.width - x - Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; text: managed.place ? "Space: " + managed.place.name : ""; tone: "soft"; size: sheet.dropped ? Theme.body : Theme.medium }
            }
            Choice { visible: managed.writable; glyph: "pencil"; text: "Edit title, details, kind or project"; tag: "manage:edit"; onChosen: { Nav.editing = true; sheet.close() } }
            Choice { visible: Nav.pick("detail:link") === null && Nav.pick("detail:head") !== null; glyph: "link"; text: "Copy link"; tag: "manage:copylink"; onChosen: { Nav.pick("detail:head").parent.copyLink(); sheet.close() } }
            Choice { visible: managed.writable && Backend.card.lane !== "done"; glyph: "archive"; text: "Drop…"; tag: "manage:drop"; onChosen: Nav.sheet = "drop" }
            Choice {
                readonly property var wait: Backend.card !== null && Backend.waitingRev >= 0 ? Backend.waitingRow(Backend.card.space + "/" + Backend.card.key) : null
                visible: wait !== null && !wait.pinned
                glyph: "eye"
                text: "Seen: off your waiting list"
                tag: "manage:seen"
                onChosen: { const w = wait; sheet.close(); Backend.seen(w.space, w.cardKey) }
            }
            Choice { visible: managed.writable; glyph: "copy"; text: "Mark as a duplicate…"; tag: "manage:duplicate"; onChosen: Nav.sheet = "duplicate" }
            Choice { visible: managed.writable; glyph: "plus"; text: "Add a link to a commit or page…"; tag: "manage:link"; onChosen: Nav.sheet = "link" }
            Choice { visible: managed.writable; glyph: "trash"; text: "Delete card…"; tone: "bad"; tag: "manage:delete"; onChosen: Nav.sheet = "delete" }
        }
    }

    Component {
        id: duplicateView
        Column {
            width: parent ? parent.width : 0
            spacing: Theme.gapMedium
            Field {
                id: other
                keep: "sheet:duplicate:" + sheet.about
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                placeholderText: "The card it repeats, such as BUG-12"
                Component.onCompleted: if (!Theme.touch) forceActiveFocus()
                Tag { name: "duplicate:key" }
            }
            Row {
                x: Theme.gapLarge
                spacing: Theme.gap
                Btn { look: "primary"; text: "Mark as duplicate"; enabled: /^[A-Za-z]{1,10}-\d{1,15}$/.test(other.text.trim()) && other.text.trim().toUpperCase() !== sheet.key; opacity: enabled ? 1 : 0.5; onClicked: track(Backend.merge(sheet.key, other.text.trim().toUpperCase(), () => sheet.close())); Tag { name: "duplicate:save" } }
                Btn { look: "ghost"; face: Theme.controlLarge; text: "Cancel"; onClicked: sheet.close() }
            }
        }
    }

    Component {
        id: linkView
        Column {
            width: parent ? parent.width : 0
            spacing: Theme.gapMedium
            Field {
                id: address
                keep: "sheet:link:" + sheet.about
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                placeholderText: "A commit, a tag, a request id or a URL"
                maximumLength: 200
                onAccepted: if (text.trim().length) addLink.clicked()
                Component.onCompleted: if (!Theme.touch) forceActiveFocus()
                Tag { name: "link:url" }
            }
            Row {
                x: Theme.gapLarge
                spacing: Theme.gap
                Btn { id: addLink; look: "primary"; text: "Add link"; enabled: address.text.trim().length > 0; opacity: enabled ? 1 : 0.5; onClicked: { const key = sheet.key; const name = address.keep, said = address.text; sheet.leave(); Backend.addLink(key, said.trim(), () => Drafts.drop(name, said)) } Tag { name: "link:save" } }
                Btn { look: "ghost"; face: Theme.controlLarge; text: "Cancel"; onClicked: sheet.close() }
            }
        }
    }

    Component {
        id: deleteView
        Column {
            width: parent ? parent.width : 0
            spacing: Theme.gapMedium
            Words { x: Theme.gapLarge; width: parent.width - Theme.gapLarge * 2; wrapMode: Text.WordWrap; text: "Deleting " + sheet.key + " removes it, its comments and its files for everyone. Type " + sheet.key + " to delete it." }
            Field {
                id: typed
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                placeholderText: sheet.key
                Component.onCompleted: if (!Theme.touch) forceActiveFocus()
                Tag { name: "delete:key" }
            }
            Row {
                x: Theme.gapLarge
                spacing: Theme.gap
                Btn { look: "danger"; text: "Delete " + sheet.key; enabled: typed.text.trim().toUpperCase() === sheet.key.toUpperCase(); opacity: enabled ? 1 : 0.5; onClicked: track(Backend.deleteCard(sheet.key, () => sheet.close())); Tag { name: "delete:save" } }
                Btn { look: "ghost"; face: Theme.controlLarge; text: "Cancel"; onClicked: sheet.close() }
            }
        }
    }

    Component {
        id: periodView
        Column {
            width: parent ? parent.width : 0
            Repeater {
                model: [{ id: "week", name: "This week" }, { id: "month", name: "This month" }, { id: "year", name: "This year" }]
                Choice { required property var modelData; text: modelData.name; ticked: Backend.donePeriod === modelData.id; tag: "period:" + modelData.id; onChosen: { Backend.setDonePeriod(modelData.id); sheet.close() } }
            }
        }
    }

    FilePicker {
        id: files
        onAccepted: {
            if (Nav.picksFor === "reply")
                Nav.addReplyFiles(selectedFiles)
            else if (Backend.card)
                Backend.attach(Backend.card.key, selectedFiles)
            Nav.sheet = ""
        }
        onRejected: Nav.sheet = ""
    }

    Connections {
        target: Nav
        function onSheetChanged() {
            if (Nav.sheet === "attach" && !Nav.touring)
                files.open()
        }
    }
}
