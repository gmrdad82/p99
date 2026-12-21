import QtQuick
import P99

QtObject {
    id: reorder
    property var keys: []
    property real step: 52
    property var model: null
    property int from: -1
    property int to: -1
    property real offset: 0
    property bool held: false
    property bool snap: false
    readonly property bool active: from >= 0
    signal moved(int fromIndex, int toIndex)

    property Timer settle: Timer { interval: 1500; onTriggered: reorder.reset() }
    property Connections watch: Connections {
        target: reorder.model
        ignoreUnknownSignals: true
        function onRowsMoved() { reorder.reset() }
    }

    function spot(index) {
        return keys.indexOf(index)
    }

    function dragging(index) {
        return from >= 0 && spot(index) === from
    }

    function shift(index) {
        const p = spot(index)
        if (from < 0 || p < 0)
            return 0
        if (p === from)
            return held ? (to - from) * step : offset
        if (from < to && p > from && p <= to)
            return -step
        if (from > to && p >= to && p < from)
            return step
        return 0
    }

    function place(index) {
        const p = spot(index)
        if (from < 0 || p < 0)
            return p
        if (p === from)
            return to
        if (from < to && p > from && p <= to)
            return p - 1
        if (from > to && p >= to && p < from)
            return p + 1
        return p
    }

    function begin(index) {
        if (keys.length < 2 || held)
            return
        settle.stop()
        from = spot(index)
        to = from
        offset = 0
    }

    function drag(dy) {
        if (from < 0 || held)
            return
        offset = dy
        to = Math.max(0, Math.min(keys.length - 1, from + Math.round(dy / step)))
    }

    function drop() {
        if (from < 0 || held)
            return
        if (to === from) {
            reset()
            return
        }
        held = true
        settle.restart()
        moved(keys[from], keys[to])
    }

    function reset() {
        settle.stop()
        snap = true
        from = -1
        to = -1
        offset = 0
        held = false
        snap = false
    }

    function nudge(index, by) {
        const p = spot(index)
        const q = p + by
        if (p < 0 || q < 0 || q >= keys.length || active)
            return false
        moved(keys[p], keys[q])
        return true
    }

    function press(e, index) {
        if (!(e.modifiers & Qt.AltModifier) || (e.key !== Qt.Key_Up && e.key !== Qt.Key_Down))
            return false
        e.accepted = true
        nudge(index, e.key === Qt.Key_Up ? -1 : 1)
        return true
    }

    function describe(index, name, plain) {
        const p = spot(index)
        return name + ", " + (p + 1) + " of " + keys.length + (plain ? ". Up or Down moves it." : ". Alt+Up or Alt+Down moves it.")
    }
}
