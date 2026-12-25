import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: page
    clip: true
    readonly property bool narrow: Nav.cls === "narrow"
    readonly property int side: narrow ? Theme.gapMedium : Theme.gapLarge
    readonly property int least: Theme.laneFixed(width) - Theme.gap * 2
    readonly property int columns: Math.max(1, Math.floor(list.width / (least + Theme.gap)))
    readonly property bool eased: Theme.normal > 0 && !Backend.waitingTurning
    property string chosen: ""
    property int measured: 0
    readonly property var most: { measured; Theme.body; Theme.sans; return CardShape.most(Backend.waiting, list.cellWidth - Theme.gap, narrow) }

    function measure() { ++measured }

    Connections {
        target: Backend.waiting
        function onDataChanged() { Qt.callLater(page.measure) }
        function onRowsInserted() { Qt.callLater(page.measure) }
        function onRowsRemoved() { Qt.callLater(page.measure) }
        function onModelReset() { Qt.callLater(page.measure) }
    }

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

    function stepTo(at, t, k) {
        const n = Backend.waiting.count
        if (at < 0)
            return 0
        if (k === Qt.Key_Left || t === "k")
            return Math.max(0, at - 1)
        if (k === Qt.Key_Right || t === "j")
            return Math.min(n - 1, at + 1)
        if (k === Qt.Key_Up)
            return at < columns ? at : at - columns
        const lastRow = Math.floor((n - 1) / columns)
        return Math.floor(at / columns) === lastRow ? at : Math.min(n - 1, at + columns)
    }

    function act(id, t, k) {
        if (id === "waiting.step") {
            if (!Backend.waiting.count)
                return true
            const to = stepTo(indexOf(chosen), t, k)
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

    CardTile {
        id: ruler
        visible: false
        ghost: true
        row: page.narrow
        width: list.cellWidth - Theme.gap
        blankLines: page.most.lines
        blankStrip: page.most.strip
        apron: Theme.reach(Theme.control) + (Theme.touch ? 4 : 12)
    }

    GridView {
        id: list
        flickDeceleration: Theme.flickDeceleration
        maximumFlickVelocity: Theme.flickVelocity
        x: page.side
        width: page.width - page.side * 2 + Theme.gap
        height: page.height
        bottomMargin: Theme.gap * 9
        cellWidth: Math.max(1, Math.floor(width / page.columns))
        cellHeight: Math.ceil(ruler.implicitHeight) + Theme.gap
        reuseItems: true
        cacheBuffer: 400
        boundsBehavior: Flickable.StopAtBounds
        model: Backend.waiting
        Tag { name: "waiting:list" }
        header: Item {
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
        delegate: WaitingSwipe {
            required property var model
            width: list.cellWidth - Theme.gap
            height: list.cellHeight - Theme.gap
            card: model
            still: Backend.waitingTurning
            selected: model.key === page.chosen
            onActed: page.chosen = ""
            GridView.onReused: reuse()
            GridView.onPooled: pool()
            GridView.onAdd: arrive()
        }
        move: Transition { enabled: page.eased; NumberAnimation { properties: "x,y"; duration: Theme.normal + 80; easing.type: Theme.easing } }
        moveDisplaced: Transition { enabled: page.eased; NumberAnimation { properties: "x,y"; duration: Theme.normal + 80; easing.type: Theme.easing } }
        displaced: Transition { enabled: page.eased; NumberAnimation { properties: "x,y"; duration: Theme.normal + 80; easing.type: Theme.easing } }
        Connections {
            target: Backend
            function onWaitingLaid() {
                list.forceLayout()
                list.positionViewAtBeginning()
            }
        }
        ScrollBar.vertical: Bar {}
    }

    Column {
        visible: Backend.waiting.count === 0
        anchors.centerIn: parent
        spacing: 8
        Icon { name: "check"; size: 40; colour: Theme.good; anchors.horizontalCenter: parent.horizontalCenter }
        Words { text: "Nothing waits on you"; strong: true; size: Theme.medium; anchors.horizontalCenter: parent.horizontalCenter }
    }
}
