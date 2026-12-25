import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: page
    clip: true
    readonly property bool narrow: Nav.cls === "narrow"
    readonly property int side: narrow ? Theme.gapMedium : Theme.gapLarge
    property string chosen: ""
    Tag { name: "waiting:page" }

    function indexOf(key) {
        for (let i = 0; i < Backend.waiting.count; ++i)
            if (Backend.waiting.get(i).key === key)
                return i
        return -1
    }

    function rowAt(i) {
        return i >= 0 && i < Backend.waiting.count ? Backend.waiting.get(i) : null
    }

    function pose(p) {
        if (p === "settled") {
            for (let i = 0; i < Backend.waiting.count; ++i)
                if (Backend.waiting.get(i).settled.length)
                    return list.positionViewAtIndex(i, GridView.Beginning)
            return
        }
        if (p === "ask") {
            for (let i = 0; i < Backend.waiting.count; ++i)
                if (Backend.waiting.get(i).settled.length)
                    return Nav.ask("ask", Backend.waiting.get(i).key)
            return
        }
        let first = -1
        for (let i = 0; i < Backend.waiting.count; ++i)
            if (!Backend.waiting.get(i).pinned) { first = i; break }
        const w = list.itemAtIndex(first)
        if (!w)
            return
        if (p === "seen")
            w.offset = w.block * 1.4
        else if (p === "pin")
            w.offset = -w.block * 1.4
        else if (p === "undo")
            w.seen()
        else if (p === "chosen")
            chosen = rowAt(first).key
    }

    function act(id, t, k) {
        if (id === "waiting.step") {
            if (!Backend.waiting.count)
                return true
            const to = list.stepFrom(indexOf(chosen), k, t)
            chosen = rowAt(to).key
            list.positionViewAtIndex(to, GridView.Contain)
            return true
        }
        if (id === "waiting.undo") {
            Backend.undoSeen()
            return true
        }
        const r = rowAt(indexOf(chosen))
        if (!r)
            return false
        if (id === "waiting.open") { Nav.open(r.cardKey, r.space); return true }
        if (id === "waiting.seen") {
            if (!r.pinned) {
                chosen = ""
                Backend.seen(r.space, r.cardKey)
            }
            return true
        }
        if (id === "waiting.pin") {
            chosen = ""
            Backend.pin(r.space, r.cardKey, !r.pinned)
            return true
        }
        return false
    }

    CardFlow {
        id: list
        x: page.side
        width: page.width - page.side * 2 + Theme.gap
        height: page.height
        bottomMargin: Theme.gap * 9
        room: page.width
        apron: Theme.reach(Theme.control) + (Theme.touch ? 4 : 12)
        model: Backend.waiting
        Tag { name: "waiting:list" }
        header: Component {
            Item {
                width: list.width - Theme.gap
                height: Theme.reach(Theme.control) + (Theme.touch ? 0 : Theme.gap)
                Item {
                    visible: Backend.waiting.count > 0
                    anchors.right: parent.right
                    width: Math.max(Theme.hit, order.implicitWidth)
                    height: parent.height
                    Words {
                        id: order
                        anchors.right: parent.right
                        anchors.verticalCenter: parent.verticalCenter
                        text: Backend.waitingNewest ? "Newest first" : "Oldest first"
                        size: Theme.small + 1
                        tone: "faint"
                    }
                    Accessible.role: Accessible.Button
                    Accessible.name: order.text
                    Accessible.onPressAction: Backend.setWaitingNewest(!Backend.waitingNewest)
                    HoverHandler { cursorShape: Qt.PointingHandCursor }
                    TapHandler { onTapped: Backend.setWaitingNewest(!Backend.waitingNewest) }
                    Tag { name: "waiting:order" }
                }
            }
        }
        tile: Component {
            WaitingSwipe {
                width: list.tileWidth
                apron: list.apron
                selected: card !== null && card.key === page.chosen
                onActed: page.chosen = ""
            }
        }
        Connections {
            target: Backend
            function onWaitingLaid() {
                list.lay(false)
                list.positionViewAtBeginning()
            }
        }
        ScrollBar.vertical: Bar {}
    }

    HollowCards {
        x: page.side
        y: Theme.reach(Theme.control) + (Theme.touch ? 0 : Theme.gap)
        width: list.width - Theme.gap
        height: page.height - y
        row: page.narrow
        columns: list.columns
        apron: list.apron
        shown: Backend.waitingHolds && Backend.waiting.count === 0
    }

    Column {
        objectName: "waiting-empty"
        visible: Backend.waiting.count === 0 && Backend.waitingKnown
        anchors.centerIn: parent
        spacing: 8
        Icon { name: "check"; size: 40; colour: Theme.good; anchors.horizontalCenter: parent.horizontalCenter }
        Words { text: "Nothing waits on you"; strong: true; size: Theme.medium; anchors.horizontalCenter: parent.horizontalCenter }
    }
}
