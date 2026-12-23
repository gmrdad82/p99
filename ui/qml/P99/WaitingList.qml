import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: page
    readonly property bool narrow: Nav.cls === "narrow"
    readonly property real inner: Math.min(width - (narrow ? 0 : Theme.gapWide * 2), 760)
    property int selected: -1
    property var lastSeen: null

    Tag { name: "waiting:page" }

    function rowAt(i) {
        return i >= 0 && i < Backend.waiting.count ? Backend.waiting.get(i) : null
    }

    function swipeAt(i) {
        const d = list.itemAtIndex(i)
        return d ? d.swipe : null
    }

    function pose(p) {
        let first = -1
        for (let i = 0; i < Backend.waiting.count; ++i)
            if (!Backend.waiting.get(i).pinned) { first = i; break }
        const w = swipeAt(first)
        if (!w)
            return
        if (p === "seen")
            w.offset = w.block * 1.4
        else if (p === "pin")
            w.offset = -w.block * 1.4
        else if (p === "undo") {
            const r = rowAt(first)
            Backend.pin(r.space, r.cardKey, true)
            const n = swipeAt(first + 1)
            if (n)
                n.seen()
        }
    }

    function act(id, t, k) {
        const n = Backend.waiting.count
        if (id === "waiting.step") {
            selected = k === Qt.Key_Down || t === "j" ? Math.min(n - 1, selected + 1) : Math.max(0, selected - 1)
            list.positionViewAtIndex(selected, ListView.Contain)
            return true
        }
        if (id === "waiting.undo") {
            if (lastSeen)
                Backend.undismiss(lastSeen.space, lastSeen.key)
            lastSeen = null
            return true
        }
        const r = rowAt(selected)
        if (!r)
            return false
        if (id === "waiting.open") { Nav.open(r.cardKey, r.space); return true }
        const w = swipeAt(selected)
        if (id === "waiting.seen") { if (w) w.seen(); return true }
        if (id === "waiting.pin") { if (w) w.togglePin(); return true }
        return false
    }

    ListView {
        flickDeceleration: Theme.flickDeceleration
        maximumFlickVelocity: Theme.flickVelocity
        id: list
        anchors.fill: parent
        anchors.leftMargin: (page.width - page.inner) / 2
        anchors.rightMargin: (page.width - page.inner) / 2
        topMargin: page.narrow ? 0 : Theme.gapWide
        bottomMargin: Theme.gapWide
        clip: true
        reuseItems: true
        boundsBehavior: Flickable.StopAtBounds
        model: Backend.waiting
        Tag { name: "waiting:list" }
        move: Transition { NumberAnimation { property: "y"; duration: Theme.normal; easing.type: Theme.easing } }
        displaced: Transition { NumberAnimation { property: "y"; duration: Theme.normal; easing.type: Theme.easing } }
        delegate: Column {
            id: item
            required property var model
            required property int index
            width: list.width
            readonly property Item swipe: row
            ListView.onReused: row.reset()
            ListView.onPooled: row.reset()
            WaitingSwipe {
                id: row
                width: item.width
                card: item.model
                selected: page.selected === item.index
                onActed: page.selected = -1
                onWasSeen: (space, key) => page.lastSeen = { space: space, key: key }
            }
            Rectangle {
                visible: item.model.reason === "ask" && item.model.ask.length > 0
                width: item.width
                height: visible ? askCol.implicitHeight + Theme.gapLarge * 2 : 0
                color: Theme.tint(Theme.accent, 0.07)
                Tag { name: "ask:" + item.model.cardKey }
                Rectangle { anchors.bottom: parent.bottom; width: parent.width; height: 1; color: Theme.hairline }
                Column {
                    id: askCol
                    x: page.narrow ? Theme.gapLarge : Theme.gapLarge + 4
                    y: Theme.gapLarge
                    width: parent.width - x * 2
                    spacing: Theme.gap
                    Row {
                        spacing: 6
                        Spark { via: item.model.lastAgent ? item.model.lastVia || "" : ""; size: Theme.small + 2; anchors.verticalCenter: parent.verticalCenter }
                        Words { text: "Your reader asks"; strong: true; size: Theme.small + 1; anchors.verticalCenter: parent.verticalCenter }
                    }
                    Words { width: parent.width; text: item.model.ask; wrapMode: Text.WordWrap; Tag { name: "ask:text:" + item.model.cardKey } }
                    SparkWords { said: "Answer it in your Claude session."; tone: "faint"; size: Theme.small; Tag { name: "ask:answer:" + item.model.cardKey } }
                }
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
