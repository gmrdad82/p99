pragma Singleton
import QtQuick

QtObject {
    id: nav
    property string cls: "wide"
    property string view: "board"
    property var trail: []
    property string viewWas: "board"
    property bool retreating: false
    property bool stillTyping: false
    property var cards: []
    property var next: null
    property bool slides: false
    property var menu: null
    property var textPick: null
    property real cardAt: 0
    onViewChanged: {
        if (!retreating) {
            const at = trail.indexOf(view)
            trail = view === "board" ? [] : at >= 0 ? trail.slice(0, at) : trail.concat([viewWas])
        }
        viewWas = view
    }
    onOpenKeyChanged: {
        cardAt = 0
        if (!openKey.length)
            cards = []
    }
    readonly property string openKey: Backend.openKey
    property bool composing: false
    property bool editing: false
    property bool secret: false
    property int appState: Qt.application.state
    property var doorDraft: null
    property int lane: 2
    property int page: 0
    property real safeTop: 0
    property real safeRight: 0
    property real safeBottom: 0
    property real safeLeft: 0
    property real keyboard: 0
    property var keyboardRect: null
    property real cornerLeft: 0
    property real cornerTop: 0
    readonly property real lift: Math.max(safeBottom, keyboard)
    property string ref: ""
    property string replyText: ""
    property int replyTo: 0
    property var replyFiles: []
    property int fileSeq: 0
    property string picksFor: ""
    property string newTitle: ""
    property bool projectSheet: false
    property bool spaceSheet: false
    property bool keysSheet: false
    property bool keyboardSeen: false
    property bool demoSheet: false
    property string sheet: ""
    property Item sheetFrom: null
    property string sheetFromFor: ""
    property string sheetKey: ""
    property string asking: ""
    readonly property string sheetAbout: sheetKey.length ? sheetKey : ref
    onSheetChanged: {
        if (sheet === "") {
            bulk = false
            picksFor = ""
        } else {
            sheetKey = asking
            if (sheet !== sheetFromFor)
                sheetFrom = null
        }
    }

    function ask(what, key) {
        bulk = false
        asking = key
        sheet = what
        asking = ""
    }

    property string lifted: ""
    property string selected: ""
    property bool bulk: false
    property string relinkSpace: ""
    property bool peopleSheet: false
    property string peopleSpace: ""
    property bool oneLane: false
    readonly property bool paged: cls === "medium" || (cls === "narrow" && Theme.phone)
    property string picking: ""
    property var history: []
    property int back: 0
    property bool touring: false
    property var items: ({})

    property Connections renames: Connections {
        target: Backend
        function onOpenRefChanged() { nav.turnTo(Backend.openRef) }
        function onCardRenamed(from, to) {
            Drafts.move(from, to)
            if (nav.ref === from)
                nav.ref = to
        }
    }

    property Connections drafts: Connections {
        target: Drafts
        function onEmptied() {
            nav.replyText = ""
            nav.replyTo = 0
            nav.replyFiles = []
            nav.newTitle = ""
            nav.editing = false
            nav.composing = false
            nav.sheet = ""
            nav.picking = ""
        }
    }

    function turnTo(next) {
        if (next === ref)
            return
        if (ref.length) {
            sheet = ""
            picking = ""
            const reply = replyText.length || replyTo > 0 || replyFiles.length > 0
            Drafts.put("reply:" + ref, reply ? { text: replyText, to: replyTo, files: replyFiles } : null, null)
            Drafts.put("editing:" + ref, editing, false)
        }
        ref = next
        const was = Drafts.get("reply:" + ref, null)
        replyText = was ? was.text : ""
        replyTo = was ? was.to : 0
        replyFiles = was ? was.files || [] : []
        editing = Drafts.get("editing:" + ref, false)
    }

    function withFiles(had, urls) {
        const names = []
        const more = Backend.localFiles(urls).filter(path => !had.some(f => f.path === path) && names.indexOf(path) < 0 && names.push(path)).map(path => {
            const name = String(path).split(/[\\/]/).pop()
            return { id: -(++fileSeq), path: path, url: Backend.fileUrl(path), name: name, bytes: 0, image: /\.(png|jpe?g|gif|webp|bmp|heic|avif)$/i.test(name), video: /\.(mp4|webm|mov|m4v|mkv)$/i.test(name) }
        })
        return had.concat(more)
    }

    function addReplyFiles(urls) { replyFiles = withFiles(replyFiles, urls) }

    function dropReplyFile(id) {
        replyFiles = replyFiles.filter(f => f.id !== id)
    }

    function sentReply(where, text, files) {
        const gone = (files || []).map(f => f.id)
        if (where !== ref) {
            const was = Drafts.get("reply:" + where, null)
            if (was && was.text.trim() === text) {
                const left = (was.files || []).filter(f => gone.indexOf(f.id) < 0)
                Drafts.put("reply:" + where, left.length ? { text: "", to: 0, files: left } : null, null)
            }
            return
        }
        replyFiles = replyFiles.filter(f => gone.indexOf(f.id) < 0)
        if (replyText.trim() !== text)
            return
        replyText = ""
        replyTo = 0
    }

    function dismiss() {
        Drafts.forget("sheet:" + sheet + ":", bulk ? undefined : ":" + (sheet === "project" ? Backend.space : sheetAbout))
        sheet = ""
    }

    function stopEditing() {
        Drafts.forget("edit:", ":" + ref)
        editing = false
    }

    function overlap(k, height, screenWidth, ratio) {
        if (!k || k.width <= 0 || k.height <= 0)
            return 0
        const unit = k.width > screenWidth + 1 ? ratio : 1
        return Math.max(0, Math.min(k.height / unit, height - k.y / unit))
    }

    function reg(name, item) {
        if (!items[name])
            items[name] = []
        items[name].push(item)
    }

    function unreg(name, item) {
        if (items[name])
            items[name] = items[name].filter(i => i !== item)
    }

    function pick(name) {
        const list = items[name] || []
        for (const i of list)
            if (i && i.visible && i.width > 0)
                return i
        return null
    }

    function open(key, space) {
        if (key.indexOf("/") > 0) {
            space = key.slice(0, key.indexOf("/"))
            key = key.slice(key.indexOf("/") + 1)
        }
        space = space || Backend.space
        if (slides && openKey.length && (openKey !== key || Backend.openSpace !== space)) {
            sheet = ""
            picking = ""
            next = { key: key, space: space }
            return
        }
        show(space, key)
    }

    function show(space, key) {
        next = null
        sheet = ""
        picking = ""
        cards = []
        Backend.openCard(space, key)
    }

    function arrive() {
        if (next)
            show(next.space, next.key)
    }

    function deeper(run) {
        next = null
        const from = openKey.length ? { key: openKey, space: Backend.openSpace, at: cardScroll() } : null
        const kept = cards
        const done = run()
        if (!from || !openKey.length || openKey === from.key && Backend.openSpace === from.space)
            return done
        cards = kept.concat([from])
        sheet = ""
        return done
    }

    function cardScroll() {
        const list = pick("detail:scroll")
        return list ? list.contentY : 0
    }

    function leaveCard() {
        if (editing) {
            editing = false
            return
        }
        if (!cards.length)
            return close()
        const to = cards[cards.length - 1]
        const rest = cards.slice(0, -1)
        sheet = ""
        Backend.openCard(to.space, to.key)
        cards = rest
        cardAt = to.at
    }

    function retreat() {
        const left = view
        const to = trail.length ? trail[trail.length - 1] : "board"
        const next = to === "board" && Backend.spaces.count === 0 ? "door" : to
        if (left === "board" || next === left)
            return false
        close()
        if (left === "search")
            Backend.search("")
        retreating = true
        trail = trail.slice(0, -1)
        view = next
        retreating = false
        return true
    }

    function leaveSearch() {
        const to = trail.length ? trail[trail.length - 1] : "board"
        Backend.search("")
        retreating = true
        stillTyping = true
        trail = trail.slice(0, -1)
        view = to
        stillTyping = false
        retreating = false
    }

    function leaveProject() {
        const all = Backend.fromAll
        Backend.chooseProjects([])
        if (all)
            Backend.setAllSpaces(true)
        go("board")
    }

    function close() {
        next = null
        sheet = ""
        editing = false
        Backend.closeCard()
    }

    function go(name) {
        close()
        view = name
    }

    function showProject(name) {
        Backend.selectProject(name)
        go("board")
    }

    function showProjectIn(slug, name) {
        const all = Backend.allSpaces
        Backend.selectSpace(slug)
        showProject(name)
        Backend.fromAll = all
    }

    readonly property int filtersOn: (Backend.kind.length ? 1 : 0) + (Backend.mark.length ? 1 : 0) + (Backend.assignee.length ? 1 : 0) + Backend.laneMarks.filter(m => m.length).length

    function clearFilters() {
        Backend.laneMarks.forEach((m, lane) => { if (m.length) Backend.setLaneMark(lane, "") })
        if (Backend.mark.length)
            Backend.setMark("")
        if (Backend.kind.length)
            Backend.setKind("")
        if (Backend.assignee.length)
            Backend.setAssignee("")
    }

    signal railFolding()
    signal sayingSync()

    function foldRail() {
        if (cls !== "wide")
            return false
        railFolding()
        Backend.setRailFolded(!Backend.railFolded)
        return true
    }

    function showAll() {
        if (Backend.chosen.length)
            Backend.chooseProjects([])
        go("board")
    }

    function toggleProject(slug, name, shown) {
        if (shown !== Backend.isChosen(slug, name) || Backend.toggleProject(slug, name))
            go("board")
    }
}
