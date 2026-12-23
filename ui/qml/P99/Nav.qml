pragma Singleton
import QtQuick

QtObject {
    property string cls: "wide"
    property string view: "board"
    property var trail: []
    property string viewWas: "board"
    property bool retreating: false
    property var cards: []
    property var menu: null
    property real cardAt: 0
    onViewChanged: {
        if (!retreating) {
            const at = trail.indexOf(view)
            trail = view === "board" ? [] : at >= 0 ? trail.slice(0, at) : trail.concat([viewWas])
        }
        viewWas = view
    }
    onOpenKeyChanged: {
        editing = false
        picking = ""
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
    property string replyText: ""
    property int replyTo: 0
    property bool replyInternal: false
    property string newTitle: ""
    property bool projectSheet: false
    property bool spaceSheet: false
    property bool keysSheet: false
    property bool keyboardSeen: false
    property bool demoSheet: false
    property string sheet: ""
    property Item sheetFrom: null
    property string sheetFromFor: ""
    onSheetChanged: {
        if (sheet === "")
            bulk = false
        else if (sheet !== sheetFromFor)
            sheetFrom = null
    }
    property string lifted: ""
    property string selected: ""
    property bool bulk: false
    property string relinkSpace: ""
    property bool peopleSheet: false
    property string peopleSpace: ""
    property bool oneLane: false
    property string picking: ""
    property var history: []
    property int back: 0
    property bool touring: false
    property var items: ({})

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
        replyText = ""
        replyTo = 0
        sheet = ""
        picking = ""
        cards = []
        Backend.openCard(space || Backend.space, key)
    }

    function deeper(run) {
        const from = openKey.length ? { key: openKey, space: Backend.openSpace, at: cardScroll(), text: replyText, to: replyTo, internal: replyInternal } : null
        const kept = cards
        const done = run()
        if (!from || !openKey.length || openKey === from.key && Backend.openSpace === from.space)
            return done
        cards = kept.concat([from])
        sheet = ""
        replyText = ""
        replyTo = 0
        replyInternal = false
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
        replyText = to.text
        replyTo = to.to
        replyInternal = to.internal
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

    function leaveProject() {
        if (!Backend.fromAll)
            return showProject("")
        Backend.setAllSpaces(true)
        go("board")
    }

    function close() {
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

    signal railFolding()

    function foldRail() {
        if (cls !== "wide")
            return false
        railFolding()
        Backend.setRailFolded(!Backend.railFolded)
        return true
    }

    function showAll() {
        if (Backend.allSpaces)
            go("board")
        else
            showProject("")
    }
}
