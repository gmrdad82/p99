pragma Singleton
import QtQuick

QtObject {
    property string cls: "wide"
    property string view: "board"
    readonly property string openKey: Backend.openKey
    property bool composing: false
    property bool editing: false
    property bool secret: false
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
    property bool demoSheet: false
    property string sheet: ""
    property Item sheetFrom: null
    property string sheetFromFor: ""
    onSheetChanged: if (sheet !== "" && sheet !== sheetFromFor) sheetFrom = null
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
    property var about: ({})
    property string pose: ""

    function ask(kind, what, from) {
        about = what || {}
        sheetFrom = from || null
        sheetFromFor = from ? kind : ""
        sheet = kind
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
        replyText = ""
        replyTo = 0
        sheet = ""
        picking = ""
        Backend.openCard(space || Backend.space, key)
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
        Backend.selectSpace(slug)
        showProject(name)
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
