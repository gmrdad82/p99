import QtQuick
import QtQuick.Controls.Basic
import P99
import "Moderation.js" as Mod

Item {
    id: sheet
    readonly property string kind: Nav.sheet.indexOf("react:") === 0 ? "react" : Nav.sheet
    readonly property bool open: kind.length > 0 && kind !== "attach"
    readonly property bool atBottom: Nav.cls === "narrow"
    readonly property string key: Nav.sheet === "move" && Nav.selected.length ? Nav.selected : Backend.card ? Backend.card.key : ""
    readonly property var card: Backend.card
    readonly property var targets: Nav.bulk && Backend.picked.length ? Backend.picked : [key]
    readonly property var about: Nav.about || ({})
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
    readonly property real below: height - fromBox.y - fromBox.height - 12
    readonly property bool upward: dropped && below < body.implicitHeight + 42 && fromBox.y > below

    function close() {
        Nav.sheet = ""
        Nav.bulk = false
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
        width: sheet.atBottom ? sheet.width : sheet.dropped ? Math.min(330, sheet.width - 16) : Math.min(sheet.kind === "reports" ? 560 : 420, sheet.width - 48)
        height: Math.min(sheet.height - (sheet.atBottom ? Nav.safeTop + 40 : sheet.upward ? sheet.height - sheet.fromBox.y + 12 : sheet.dropped ? sheet.fromBox.y + sheet.fromBox.height + 12 : 80), body.implicitHeight + (sheet.dropped ? 42 : 72) + (sheet.atBottom ? Nav.lift : 0))
        x: sheet.dropped ? Math.max(8, Math.min(sheet.fromBox.x + sheet.fromBox.width - width, sheet.width - width - 8)) : (sheet.width - width) / 2
        y: sheet.atBottom ? (sheet.open ? sheet.height - height : sheet.height) : sheet.upward ? sheet.fromBox.y - 4 - height : sheet.dropped ? sheet.fromBox.y + sheet.fromBox.height + 4 : (sheet.height - height) / 2
        transformOrigin: sheet.upward ? Item.Bottom : Item.Top
        scale: sheet.open || !sheet.dropped ? 1 : 0.97
        Behavior on scale { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
        radius: Theme.radiusLarge
        color: Theme.panel
        border.width: sheet.atBottom ? 0 : 1
        border.color: Theme.hairline
        opacity: sheet.open ? 1 : 0
        Behavior on y { enabled: !sheet.dropped; NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
        Behavior on opacity { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }

        Rectangle { visible: sheet.atBottom; width: 36; height: 5; radius: 2.5; color: Theme.lifted; anchors.horizontalCenter: parent.horizontalCenter; y: 8 }

        Words {
            x: Theme.gapLarge
            y: sheet.dropped ? 14 : 22
            width: parent.width - x * 2
            elide: Text.ElideRight
            caps: sheet.dropped
            tone: sheet.dropped ? "faint" : "ink"
            text: ({ assign: "Assign " + sheet.what, due: "Due day for " + sheet.what, cross: "Why the cross", react: "React", move: "Move " + sheet.what + " to", filters: "Show", manage: "Card actions · " + sheet.what, duplicate: sheet.what + " repeats", link: "Link " + sheet.what, delete: "Delete " + sheet.what, period: "Done cards", range: "Done between", report: Mod.REPORT_TITLE, comment: Mod.COMMENT_ACTIONS, person: sheet.about.name || sheet.about.username || "", block: Mod.blockTitle(sheet.about.name || sheet.about.username || ""), deletecomment: Mod.DELETE_COMMENT, profile: Mod.PROFILE_TITLE, blocked: Mod.BLOCKED_PEOPLE, reports: Mod.REPORTS + " in " + Backend.spaceName(sheet.about.space || ""), project: "New project in " + (Backend.spaceInfo(Backend.space) ? Backend.spaceInfo(Backend.space).name : "this space") })[sheet.kind] || ""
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
                sourceComponent: ({ assign: assignView, due: dueView, cross: crossView, react: reactView, move: moveView, filters: filterView, manage: manageView, duplicate: duplicateView, link: linkView, delete: deleteView, period: periodView, range: rangeView, project: projectView, report: reportView, comment: commentView, person: personView, block: blockView, deletecomment: deleteCommentView, profile: profileView, blocked: blockedView, reports: reportsView })[sheet.kind] || null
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
                height: Theme.touch ? 52 : 44
                radius: Theme.radiusSmall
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
                    height: Theme.touch ? 52 : 44
                    radius: Theme.radiusSmall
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
            property var base: Backend.parseDay(sheet.card && sheet.card.due ? sheet.card.due : Backend.today) || new Date()
            property int year: base.getUTCFullYear()
            property int month: base.getUTCMonth()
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

            Row {
                x: Theme.gapLarge
                spacing: Theme.gap
                Btn { text: "Today"; look: "plain"; onClicked: cal.pick(cal.shift(0)) }
                Btn { text: "Tomorrow"; look: "plain"; onClicked: cal.pick(cal.shift(1)); Tag { name: "due:tomorrow" } }
                Btn { text: "In a week"; look: "plain"; onClicked: cal.pick(cal.shift(7)) }
            }
            Item {
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                height: 40
                Btn { look: "ghost"; glyph: "back"; text: ""; onClicked: { if (cal.month === 0) { cal.month = 11; cal.year-- } else cal.month-- } }
                Words { anchors.centerIn: parent; text: Backend.monthNames[cal.month] + " " + cal.year; strong: true }
                Btn { look: "ghost"; glyph: "right"; text: ""; anchors.right: parent.right; onClicked: { if (cal.month === 11) { cal.month = 0; cal.year++ } else cal.month++ } }
            }
            Grid {
                x: Theme.gapLarge
                columns: 7
                readonly property real cell: Math.floor((cal.width - Theme.gapLarge * 2) / 7)
                Repeater {
                    model: ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]
                    Words { required property var modelData; width: parent.cell; height: 28; horizontalAlignment: Text.AlignHCenter; text: modelData; size: Theme.small; tone: "faint" }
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
                        height: 40
                        Rectangle {
                            objectName: "circle"
                            anchors.centerIn: parent
                            width: Math.min(parent.width, Theme.control + 2)
                            height: width
                            radius: Theme.pill(height)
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
            property bool busy: false
            readonly property bool ready: name.text.trim().length > 0 && !busy
            width: parent ? parent.width : 0
            spacing: Theme.gapMedium
            function add() {
                if (!made.ready)
                    return
                made.busy = true
                made.said = ""
                Backend.addProject(name.text.trim(), n => {
                    made.busy = false
                    sheet.close()
                    Nav.showProject(n)
                }, why => {
                    made.busy = false
                    made.said = why
                })
            }
            Field {
                id: name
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
                Btn { look: "primary"; text: "Add project"; enabled: made.ready; opacity: enabled ? 1 : 0.5; onClicked: made.add(); Tag { name: "project:add" } }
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
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                height: 110
                placeholderText: "What is still wrong, so the next person knows"
                Component.onCompleted: if (!Theme.touch) forceActiveFocus()
                Tag { name: "cross:why" }
            }
            Row {
                x: Theme.gapLarge
                spacing: Theme.gap
                Btn { look: "primary"; text: "Cross it"; enabled: why.text.trim().length > 0; opacity: enabled ? 1 : 0.5; onClicked: { sheet.each(k => Backend.setMarkOn(k, "cross", why.text.trim())); sheet.close() } Tag { name: "cross:save" } }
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
                    Text { anchors.centerIn: parent; text: modelData; font.pixelSize: 17 }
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
                    height: Theme.touch ? 52 : 44
                    radius: Theme.radiusSmall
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
                    model: [{ id: "", name: "Any" }, { id: "check", name: "Checked" }, { id: "cross", name: "Crossed" }, { id: "none", name: "No mark" }]
                    Chip { required property var modelData; text: modelData.name; mark: modelData.id; selected: Backend.mark === modelData.id; onClicked: Backend.setMark(modelData.id); Tag { name: "filter:mark:" + modelData.id } }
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
            radius: Theme.radiusSmall
            color: choiceHover.hovered ? Theme.raised : "transparent"
        }
        Icon { visible: choice.glyph.length > 0; x: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; name: choice.glyph; size: 18; colour: choice.tone === "bad" ? Theme.bad : Theme.soft; bg: choiceHover.hovered ? Theme.raised : Theme.panel }
        Words { x: choice.glyph.length ? Theme.gapLarge + 30 : Theme.gapLarge; width: parent.width - x - 48; anchors.verticalCenter: parent.verticalCenter; text: choice.text; tone: choice.tone; size: sheet.dropped ? Theme.body : Theme.medium; elide: Text.ElideRight }
        Icon { visible: choice.ticked; anchors.right: parent.right; anchors.rightMargin: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; name: "check"; size: 16; colour: Theme.accent; bg: Theme.panel }
        HoverHandler { id: choiceHover; cursorShape: Qt.PointingHandCursor }
        TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: choice.chosen() }
        Tag { name: choice.tag }
    }

    Component {
        id: manageView
        Column {
            width: parent ? parent.width : 0
            readonly property bool writable: sheet.card !== null && Backend.canWrite(sheet.card.space)
            Choice { visible: parent.writable; glyph: "pencil"; text: "Edit title, details, kind or project"; tag: "manage:edit"; onChosen: { Nav.editing = true; sheet.close() } }
            Choice { visible: Nav.pick("detail:link") === null && Nav.pick("detail:head") !== null; glyph: "link"; text: "Copy link"; tag: "manage:copylink"; onChosen: { Nav.pick("detail:head").parent.copyLink(); sheet.close() } }
            Choice { visible: parent.writable; glyph: "copy"; text: "Mark as a duplicate…"; tag: "manage:duplicate"; onChosen: Nav.sheet = "duplicate" }
            Choice { visible: parent.writable; glyph: "plus"; text: "Add a link to a commit or page…"; tag: "manage:link"; onChosen: Nav.sheet = "link" }
            Choice { glyph: "flag"; text: Mod.REPORT; tag: "manage:report"; onChosen: Nav.ask("report", { space: sheet.card.space, key: sheet.card.key, comment: 0 }) }
            Choice { visible: parent.writable; glyph: "trash"; text: "Delete card…"; tone: "bad"; tag: "manage:delete"; onChosen: Nav.sheet = "delete" }
        }
    }

    Component {
        id: duplicateView
        Column {
            width: parent ? parent.width : 0
            spacing: Theme.gapMedium
            Field {
                id: other
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                placeholderText: "The card it repeats, such as BUG-12"
                Component.onCompleted: if (!Theme.touch) forceActiveFocus()
                Tag { name: "duplicate:key" }
            }
            Row {
                x: Theme.gapLarge
                spacing: Theme.gap
                Btn { look: "primary"; text: "Mark as duplicate"; enabled: /^[A-Za-z]{1,10}-\d{1,15}$/.test(other.text.trim()) && other.text.trim().toUpperCase() !== sheet.key; opacity: enabled ? 1 : 0.5; onClicked: { Backend.merge(sheet.key, other.text.trim().toUpperCase()); sheet.close() } Tag { name: "duplicate:save" } }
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
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                placeholderText: "A commit, a tag, a request id or a URL"
                maximumLength: 200
                onAccepted: if (text.trim().length) { Backend.addLink(sheet.key, text.trim()); sheet.close() }
                Component.onCompleted: if (!Theme.touch) forceActiveFocus()
                Tag { name: "link:url" }
            }
            Row {
                x: Theme.gapLarge
                spacing: Theme.gap
                Btn { look: "primary"; text: "Add link"; enabled: address.text.trim().length > 0; opacity: enabled ? 1 : 0.5; onClicked: { Backend.addLink(sheet.key, address.text.trim()); sheet.close() } Tag { name: "link:save" } }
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
                Btn { look: "primary"; fore: Theme.accentInk; text: "Delete " + sheet.key; enabled: typed.text.trim().toUpperCase() === sheet.key.toUpperCase(); opacity: enabled ? 1 : 0.5; onClicked: { Backend.deleteCard(sheet.key); sheet.close() } Tag { name: "delete:save" } }
                Btn { look: "ghost"; face: Theme.controlLarge; text: "Cancel"; onClicked: sheet.close() }
            }
        }
    }

    Component {
        id: periodView
        Column {
            width: parent ? parent.width : 0
            Repeater {
                model: [{ id: "", name: "Recent done cards" }, { id: "week", name: "This week" }, { id: "month", name: "This month" }, { id: "year", name: "This year" }, { id: "35d", name: "Last 35 days" }]
                Choice { required property var modelData; text: modelData.name + (Backend.donePeriod === modelData.id ? "  ✓" : ""); tag: "period:" + modelData.id; onChosen: { Backend.setDonePeriod(modelData.id); sheet.close() } }
            }
            Choice { text: "Pick a date range…"; tag: "period:range"; onChosen: Nav.sheet = "range" }
        }
    }

    Component {
        id: rangeView
        Column {
            width: parent ? parent.width : 0
            spacing: Theme.gapMedium
            Field { id: from; x: Theme.gapLarge; width: parent.width - Theme.gapLarge * 2; placeholderText: "From, such as 2026-11-01"; text: Backend.doneFrom; Tag { name: "range:from" } }
            Field { id: to; x: Theme.gapLarge; width: parent.width - Theme.gapLarge * 2; placeholderText: "To, such as 2026-11-30"; text: Backend.doneTo; Tag { name: "range:to" } }
            Row {
                x: Theme.gapLarge
                spacing: Theme.gap
                Btn { look: "primary"; text: "Show done cards"; enabled: Backend.parseDay(from.text.trim()) !== null && Backend.parseDay(to.text.trim()) !== null && from.text.trim() <= to.text.trim(); opacity: enabled ? 1 : 0.5; onClicked: { Backend.setDoneRange(from.text.trim(), to.text.trim()); sheet.close() } Tag { name: "range:save" } }
                Btn { look: "ghost"; face: Theme.controlLarge; text: "Cancel"; onClicked: sheet.close() }
            }
        }
    }

    component Said: Words {
        x: Theme.gapLarge
        width: parent ? parent.width - Theme.gapLarge * 2 : 0
        wrapMode: Text.Wrap
        tone: "bad"
    }

    component Lines: Words {
        x: Theme.gapLarge
        width: parent ? parent.width - Theme.gapLarge * 2 : 0
        wrapMode: Text.Wrap
        lineHeight: 1.15
    }

    Component {
        id: reportView
        Column {
            id: rep
            width: parent ? parent.width : 0
            spacing: Theme.gapMedium
            property string reason: sheet.about.reason || ""
            property bool busy: false
            property string said: ""
            readonly property bool offline: Backend.offlineIn(sheet.about.space)
            function send() {
                if (!rep.reason.length || rep.busy || rep.offline)
                    return
                rep.busy = true
                rep.said = ""
                Backend.report(sheet.about.space, sheet.about.key, sheet.about.comment || 0, rep.reason, note.text.trim().slice(0, 500), () => {
                    rep.busy = false
                    sheet.close()
                }, why => {
                    rep.busy = false
                    rep.said = why
                })
            }
            Column {
                width: parent.width
                Repeater {
                    model: Mod.REASONS
                    Choice { required property var modelData; text: modelData.name; ticked: rep.reason === modelData.id; tag: "report:" + modelData.id; onChosen: rep.reason = modelData.id }
                }
            }
            Area {
                id: note
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                height: 88
                placeholderText: Mod.REPORT_NOTE
                Tag { name: "report:note" }
            }
            Said { visible: rep.offline || rep.said.length > 0; text: rep.offline ? Mod.REPORT_OFFLINE : rep.said; Tag { name: "report:said" } }
            Row {
                x: Theme.gapLarge
                spacing: Theme.gap
                Btn { look: "primary"; text: Mod.REPORT_SEND; enabled: rep.reason.length > 0 && !rep.busy && !rep.offline; opacity: enabled ? 1 : 0.5; onClicked: rep.send(); Tag { name: "report:send" } }
                Btn { look: "ghost"; face: Theme.controlLarge; text: "Cancel"; onClicked: sheet.close(); Tag { name: "report:cancel" } }
            }
        }
    }

    Component {
        id: commentView
        Column {
            id: acts
            width: parent ? parent.width : 0
            readonly property string who: sheet.about.username || ""
            readonly property bool mine: who.length > 0 && who === Backend.myUsername(sheet.about.space)
            readonly property bool blocked: sheet.about.blocked === true || Backend.isBlocked(who)
            Choice { glyph: "flag"; text: Mod.REPORT; tag: "comment:report"; onChosen: Nav.ask("report", sheet.about) }
            Choice {
                visible: acts.who.length > 0 && !acts.mine
                glyph: "block"
                text: acts.blocked ? Mod.unblockLabel(sheet.about.name, acts.who) : Mod.blockLabel(sheet.about.name, acts.who)
                tag: "comment:block"
                onChosen: {
                    if (!acts.blocked) {
                        Nav.ask("block", sheet.about)
                        return
                    }
                    Backend.unblock(acts.who)
                    sheet.close()
                }
            }
            Choice { visible: Backend.isOwner(sheet.about.space); glyph: "trash"; text: Mod.DELETE_COMMENT + "…"; tone: "bad"; tag: "comment:delete"; onChosen: Nav.ask("deletecomment", sheet.about) }
        }
    }

    Component {
        id: personView
        Column {
            id: personBox
            width: parent ? parent.width : 0
            spacing: Theme.gap
            readonly property string username: sheet.about.username || ""
            readonly property var known: Backend.person(username, sheet.about.space)
            readonly property bool mine: username === Backend.myUsername(sheet.about.space)
            readonly property bool blocked: Backend.isBlocked(username) || (sheet.about.blocked === true && Backend.blockedList.length === 0)
            property bool busy: false
            property string said: ""
            Component.onCompleted: Backend.loadBlocked()
            Item {
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                height: 56
                Avatar { id: personFace; who: personBox.username; space: sheet.about.space || ""; name: sheet.about.name || ""; size: 48; anchors.verticalCenter: parent.verticalCenter }
                Column {
                    x: personFace.width + Theme.gapMedium
                    width: parent.width - x
                    anchors.verticalCenter: parent.verticalCenter
                    Words { width: parent.width; text: "@" + personBox.username; strong: true; Tag { name: "person:username" } }
                    Words { width: parent.width; text: personBox.known ? Backend.roleName(personBox.known.role) + " in " + Backend.spaceName(sheet.about.space || "") : Backend.spaceName(sheet.about.space || ""); size: Theme.small; tone: "faint" }
                }
            }
            Said { visible: personBox.said.length > 0; text: personBox.said; Tag { name: "person:said" } }
            Choice {
                visible: !personBox.mine && personBox.username.length > 0
                glyph: "block"
                tone: personBox.blocked ? "ink" : "bad"
                text: personBox.blocked ? Mod.unblockLabel(sheet.about.name, personBox.username) : Mod.blockLabel(sheet.about.name, personBox.username)
                tag: "person:block"
                onChosen: {
                    if (!personBox.blocked) {
                        Nav.ask("block", sheet.about)
                        return
                    }
                    personBox.busy = true
                    personBox.said = ""
                    Backend.unblock(personBox.username, () => personBox.busy = false, why => { personBox.busy = false; personBox.said = why })
                }
            }
        }
    }

    Component {
        id: blockView
        Column {
            id: blocking
            width: parent ? parent.width : 0
            spacing: Theme.gapMedium
            property bool busy: false
            property string said: ""
            readonly property bool offline: sheet.about.space ? Backend.offlineIn(sheet.about.space) : Backend.offline
            Lines { text: Mod.BLOCK_BODY; tone: "soft"; Tag { name: "block:body" } }
            Said { visible: blocking.offline || blocking.said.length > 0; text: blocking.offline ? Mod.BLOCK_OFFLINE : blocking.said; Tag { name: "block:said" } }
            Row {
                x: Theme.gapLarge
                spacing: Theme.gap
                Btn {
                    look: "danger"
                    text: "Block"
                    enabled: !blocking.busy && !blocking.offline
                    opacity: enabled ? 1 : 0.5
                    onClicked: {
                        blocking.busy = true
                        blocking.said = ""
                        Backend.block(sheet.about.username, () => {
                            blocking.busy = false
                            sheet.close()
                        }, why => {
                            blocking.busy = false
                            blocking.said = why
                        })
                    }
                    Tag { name: "block:confirm" }
                }
                Btn { look: "ghost"; face: Theme.controlLarge; text: "Cancel"; onClicked: sheet.close(); Tag { name: "block:cancel" } }
            }
        }
    }

    Component {
        id: deleteCommentView
        Column {
            id: wipe
            width: parent ? parent.width : 0
            spacing: Theme.gapMedium
            property bool busy: false
            property string said: ""
            function back() {
                if (sheet.about.back === "reports")
                    Nav.ask("reports", { space: sheet.about.space })
                else
                    sheet.close()
            }
            Lines { text: Mod.DELETE_COMMENT_ASK; Tag { name: "deletecomment:body" } }
            Said { visible: wipe.said.length > 0; text: wipe.said; Tag { name: "deletecomment:said" } }
            Row {
                x: Theme.gapLarge
                spacing: Theme.gap
                Btn {
                    look: "danger"
                    text: Mod.DELETE_COMMENT
                    enabled: !wipe.busy
                    opacity: enabled ? 1 : 0.5
                    onClicked: {
                        wipe.busy = true
                        wipe.said = ""
                        Backend.deleteComment(sheet.about.space, sheet.about.key, sheet.about.comment, () => {
                            wipe.busy = false
                            wipe.back()
                        }, why => {
                            wipe.busy = false
                            wipe.said = why
                        })
                    }
                    Tag { name: "deletecomment:confirm" }
                }
                Btn { look: "ghost"; face: Theme.controlLarge; text: "Cancel"; onClicked: wipe.back(); Tag { name: "deletecomment:cancel" } }
            }
        }
    }

    Component {
        id: profileView
        Column {
            id: gone
            width: parent ? parent.width : 0
            spacing: Theme.gapMedium
            readonly property bool sample: Backend.demo
            readonly property bool shared: sample || Backend.signedIn.length > 0
            readonly property bool offline: !sample && Backend.offline
            readonly property string username: Backend.profile && Backend.profile.username ? Backend.profile.username : Backend.me.username || ""
            readonly property string word: username.length ? username : "DELETE"
            property bool busy: false
            property string said: ""
            Rectangle {
                visible: gone.sample
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                height: sampleNote.implicitHeight + Theme.gapMedium * 2
                radius: Theme.radius
                color: Theme.tint(Theme.accent, Theme.dark ? 0.16 : 0.08)
                border.width: 1
                border.color: Theme.tint(Theme.accent, 0.35)
                Words { id: sampleNote; x: Theme.gapMedium; y: Theme.gapMedium; width: parent.width - Theme.gapMedium * 2; wrapMode: Text.Wrap; lineHeight: 1.15; text: Mod.PROFILE_SAMPLE; Tag { name: "profile:sample" } }
            }
            Lines { text: gone.shared ? Mod.PROFILE_BODY : Mod.PROFILE_NONE; Tag { name: "profile:body" } }
            Lines { visible: gone.shared; text: Mod.PROFILE_STAYS; tone: "soft"; Tag { name: "profile:stays" } }
            Said { visible: gone.shared && gone.offline; text: Mod.PROFILE_OFFLINE; Tag { name: "profile:offline" } }
            Lines { visible: gone.shared && !gone.offline; text: Mod.typeToDelete(gone.word); strong: true; Tag { name: "profile:type" } }
            Field {
                id: typed
                visible: gone.shared && !gone.offline
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                placeholderText: gone.word
                inputMethodHints: Qt.ImhNoAutoUppercase | Qt.ImhNoPredictiveText
                Tag { name: "profile:typed" }
            }
            Said { visible: gone.said.length > 0; text: gone.said; Tag { name: "profile:said" } }
            Flow {
                x: Theme.gapLarge
                width: parent.width - Theme.gapLarge * 2
                spacing: Theme.gap
                Btn {
                    visible: gone.shared
                    look: "danger"
                    text: Mod.PROFILE_TITLE
                    enabled: !gone.busy && !gone.offline && typed.text === gone.word
                    opacity: enabled ? 1 : 0.5
                    onClicked: {
                        gone.busy = true
                        gone.said = ""
                        Backend.deleteProfile(() => {
                            gone.busy = false
                            sheet.close()
                        }, why => {
                            gone.busy = false
                            gone.said = why
                        })
                    }
                    Tag { name: "profile:confirm" }
                }
                Btn { visible: !gone.shared; look: "primary"; text: "Sign in"; onClicked: { sheet.close(); Nav.go("door") } Tag { name: "profile:signin" } }
                Btn { look: "ghost"; face: Theme.controlLarge; text: "Cancel"; onClicked: sheet.close(); Tag { name: "profile:cancel" } }
            }
        }
    }

    Component {
        id: blockedView
        Column {
            id: shut
            width: parent ? parent.width : 0
            spacing: Theme.gap
            property string said: ""
            Component.onCompleted: Backend.loadBlocked()
            Lines { visible: Backend.blockedList.length === 0; text: Mod.BLOCKED_NONE; tone: "faint"; Tag { name: "blocked:none" } }
            Repeater {
                model: Backend.blockedList
                Item {
                    required property var modelData
                    x: Theme.gapLarge
                    width: shut.width - Theme.gapLarge * 2
                    height: Math.max(56, names.implicitHeight + Theme.gap * 2)
                    Tag { name: "blocked:" + modelData.username }
                    Avatar { id: face; url: modelData.avatar || ""; name: modelData.name; size: 36; anchors.verticalCenter: parent.verticalCenter }
                    Column {
                        id: names
                        x: face.width + Theme.gapMedium
                        width: parent.width - x - free.width - Theme.gap
                        anchors.verticalCenter: parent.verticalCenter
                        Words { width: parent.width; text: modelData.name; strong: true }
                        Words { width: parent.width; text: "@" + modelData.username; size: Theme.small; tone: "soft" }
                        Words { width: parent.width; wrapMode: Text.Wrap; visible: (modelData.spaces || []).length > 0; text: (modelData.spaces || []).map(s => Backend.spaceName(s)).join(", "); size: Theme.small; tone: "faint" }
                    }
                    Btn {
                        id: free
                        anchors.right: parent.right
                        anchors.verticalCenter: parent.verticalCenter
                        text: Mod.UNBLOCK
                        onClicked: Backend.unblock(modelData.username, () => {}, why => shut.said = why)
                        Tag { name: "blocked:unblock:" + modelData.username }
                    }
                }
            }
            Said { visible: shut.said.length > 0; text: shut.said; Tag { name: "blocked:said" } }
        }
    }

    Component {
        id: reportsView
        Column {
            id: flagged
            width: parent ? parent.width : 0
            spacing: Theme.gapMedium
            readonly property string slug: sheet.about.space || ""
            readonly property var open: Backend.reportsIn(slug)
            Component.onCompleted: Backend.loadReports(slug)
            Lines { visible: flagged.open.length === 0; text: Mod.noReports(Backend.spaceName(flagged.slug)); tone: "faint"; Tag { name: "reports:none" } }
            Repeater {
                model: flagged.open
                Rectangle {
                    id: entry
                    required property var modelData
                    readonly property var r: modelData
                    x: Theme.gapLarge
                    width: flagged.width - Theme.gapLarge * 2
                    height: lines.implicitHeight + Theme.gapMedium * 2
                    radius: Theme.radius
                    color: Theme.ground
                    border.width: 1
                    border.color: Theme.hairline
                    Tag { name: "reports:entry:" + entry.r.id }
                    Column {
                        id: lines
                        x: Theme.gapMedium
                        y: Theme.gapMedium
                        width: parent.width - Theme.gapMedium * 2
                        spacing: 6
                        Row {
                            width: parent.width
                            spacing: Theme.gap
                            Pill { id: why; text: Mod.reasonName(entry.r.reason); tone: entry.r.reason === "abuse" ? "bad" : "warn"; anchors.verticalCenter: parent.verticalCenter }
                            Words { width: parent.width - why.width - Theme.gap; text: entry.r.key + " · " + entry.r.title; strong: true; anchors.verticalCenter: parent.verticalCenter }
                        }
                        Words { width: parent.width; wrapMode: Text.Wrap; maximumLineCount: 3; lineHeight: 1.15; text: entry.r.excerpt ? "“" + entry.r.excerpt + "”" : Mod.CARD_ITSELF; tone: entry.r.excerpt ? "ink" : "faint"; font.italic: !entry.r.excerpt }
                        Words { width: parent.width; visible: !!entry.r.author; text: entry.r.author ? Mod.wroteIt(entry.r.author.name) : ""; size: Theme.small; tone: "soft" }
                        Words { width: parent.width; text: Mod.flaggedBy(entry.r.by ? entry.r.by.name : "", Backend.ago(entry.r.at)); size: Theme.small; tone: "faint" }
                        Words { width: parent.width; visible: entry.r.note.length > 0; wrapMode: Text.Wrap; text: entry.r.note; size: Theme.small + 1; tone: "soft"; font.italic: true }
                        Flow {
                            width: parent.width
                            spacing: Theme.gap
                            topPadding: 4
                            Btn { text: Mod.DISMISS; onClicked: Backend.dismissReport(flagged.slug, entry.r.id); Tag { name: "reports:dismiss:" + entry.r.id } }
                            Btn { visible: !!entry.r.comment; look: "ghost"; fore: Theme.bad; text: Mod.DELETE_COMMENT; onClicked: Nav.ask("deletecomment", { space: flagged.slug, key: entry.r.key, comment: entry.r.comment, back: "reports" }); Tag { name: "reports:delete:" + entry.r.id } }
                            Btn { visible: !entry.r.comment; look: "ghost"; text: Mod.OPEN_CARD; onClicked: Nav.open(entry.r.key, flagged.slug); Tag { name: "reports:open:" + entry.r.id } }
                        }
                    }
                }
            }
            Item { width: 1; height: 1 }
        }
    }

    Timer {
        id: posing
        property int stage: 0
        interval: 200
        repeat: true
        running: Nav.pose.length > 0 && Backend.ready
        onTriggered: sheet.poseStep(stage++)
    }

    function poseStep(at) {
        const steps = ({
            profile: [() => Nav.go("me"), () => Nav.ask("profile", {})],
            report: [() => Nav.open("BUG-12", "juniper"), () => Nav.ask("report", { space: "juniper", key: "BUG-12", comment: 103, username: "lena.b", name: "Lena Brandt", reason: "spam" })],
            "blocked-comment": [() => Backend.block("lena.b"), () => Nav.open("BUG-12", "juniper"), () => {}, () => { const d = Nav.pick("detail:leap"); if (d) d.leap() }],
            blocked: [() => Backend.block("lena.b"), () => Nav.go("me"), () => Nav.ask("blocked", {})],
            reports: [() => Backend.call("report", { space: "juniper", key: "BUG-12", report: { comment: 103, reason: "other", note: "Names a customer and their order." } }), () => Nav.go("me"), () => Nav.ask("reports", { space: "juniper" })]
        })[Nav.pose] || []
        if (at < steps.length)
            steps[at]()
        if (at + 1 >= steps.length) {
            posing.stage = 0
            Nav.pose = ""
        }
    }

    FilePicker {
        id: files
        onAccepted: {
            if (Backend.card)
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
