import QtQuick
import P99

Flickable {
    id: flow
    property var model: null
    property Component tile: null
    property Component header: null
    property real apron: 0
    property string match: ""
    property real room: width - Theme.gap
    property int cacheBuffer: 400
    property bool eased: Theme.normal > 0 && !Backend.swapping
    readonly property bool narrow: Nav.cls === "narrow"
    readonly property int least: Theme.laneFixed(room) - Theme.gap * 2
    readonly property int columns: Math.max(1, Math.floor(width / (least + Theme.gap)))
    readonly property int cellWidth: Math.max(1, Math.floor(width / columns))
    readonly property int tileWidth: Math.max(1, cellWidth - Theme.gap)
    readonly property int count: model ? model.count : 0
    readonly property string shape: [columns, cellWidth, apron, head.height, match, CardShape.stamp(tileWidth, narrow)].join(" ")

    property var rows: []
    property var spots: []
    property var places: ({})
    property var made: ({})
    property var spare: []
    property var changed: ({})
    property bool whole: true
    property bool stale: false
    property bool snap: true

    flickDeceleration: Theme.flickDeceleration
    maximumFlickVelocity: Theme.flickVelocity
    flickableDirection: Flickable.VerticalFlick
    boundsBehavior: Flickable.StopAtBounds
    contentWidth: width

    onShapeChanged: { snap = true; soon() }
    onModelChanged: { whole = true; snap = true; soon() }
    onContentYChanged: fill(null, 2)
    onHeightChanged: fill(null)
    Component.onCompleted: soon()

    Connections {
        target: flow.model
        function onDataChanged(from, to) {
            for (let i = from.row; i <= to.row; ++i)
                flow.changed[i] = true
            flow.soon()
        }
        function onRowsInserted() { flow.recount() }
        function onRowsRemoved() { flow.recount() }
        function onRowsMoved() { flow.recount() }
        function onModelReset() { flow.recount() }
    }

    Loader { id: head; sourceComponent: flow.header }

    Component {
        id: mover
        ParallelAnimation {
            id: glide
            property Item who: null
            property real toX: 0
            property real toY: 0
            NumberAnimation { target: glide.who; property: "x"; to: glide.toX; duration: Theme.normal + 80; easing.type: Theme.easing }
            NumberAnimation { target: glide.who; property: "y"; to: glide.toY; duration: Theme.normal + 80; easing.type: Theme.easing }
            onFinished: Qt.callLater(flow.fill, null)
        }
    }

    function recount() {
        whole = true
        soon()
    }

    function soon() {
        stale = true
        Qt.callLater(flow.settle)
    }

    function settle() {
        if (stale)
            lay(eased && !snap)
    }

    function copy(i) {
        const from = model.get(i), out = {}
        for (const k in from)
            if (typeof from[k] !== "function")
                out[k] = from[k]
        return out
    }

    function same(a, b) {
        for (const k in b)
            if (a[k] !== b[k])
                return false
        return true
    }

    function read() {
        if (!whole && rows.length === count) {
            const next = rows.slice()
            for (const i in changed)
                next[i] = copy(Number(i))
            rows = next
        } else {
            const next = []
            for (let i = 0; i < count; ++i) {
                const row = copy(i), at = places[row.key]
                next.push(at !== undefined && same(rows[at], row) ? rows[at] : row)
            }
            rows = next
        }
        changed = {}
        whole = false
    }

    function lay(ease) {
        if (width <= 0 || !tile)
            return
        stale = false
        snap = false
        const before = { places: places, spots: spots }
        read()
        const ends = new Array(columns).fill(head.height)
        const next = [], where = {}
        for (let i = 0; i < rows.length; ++i) {
            let column = 0
            for (let c = 1; c < columns; ++c)
                if (ends[c] < ends[column])
                    column = c
            const tall = Math.ceil(CardShape.natural(rows[i], tileWidth, narrow, match) + apron)
            next.push({ column: column, x: column * cellWidth, y: ends[column], height: tall })
            where[rows[i].key] = i
            ends[column] += tall + Theme.gap
        }
        spots = next
        places = where
        for (const key of Object.keys(made)) {
            const i = places[key]
            if (i === undefined) {
                release(key)
                continue
            }
            if (made[key].item.card !== rows[i])
                made[key].item.card = rows[i]
            move(made[key], spots[i], ease)
        }
        contentHeight = Math.max.apply(null, ends) - (rows.length ? Theme.gap : 0)
        fill(ease && before.spots.length ? before : null)
    }

    function near(y, tall) {
        return y + tall > contentY - cacheBuffer && y < contentY + height + cacheBuffer
    }

    function move(one, spot, ease) {
        const run = one.mover
        if (run.running && run.toX === spot.x && run.toY === spot.y && ease)
            return
        run.stop()
        if (ease && (near(one.item.y, spot.height) || near(spot.y, spot.height))) {
            if (one.item.x === spot.x && one.item.y === spot.y)
                return
            run.toX = spot.x
            run.toY = spot.y
            run.start()
            return
        }
        one.item.x = spot.x
        one.item.y = spot.y
    }

    function release(key) {
        const one = made[key]
        delete made[key]
        one.mover.stop()
        one.item.pool()
        spare.push(one)
    }

    function make(i, x, y) {
        let one = spare.pop()
        if (one) {
            one.item.x = x
            one.item.y = y
            one.item.card = rows[i]
            one.item.reuse()
        } else {
            const item = tile.createObject(contentItem, { card: rows[i], x: x, y: y })
            one = { item: item, mover: mover.createObject(item, { who: item }) }
        }
        made[rows[i].key] = one
        return one
    }

    function fill(before, ahead) {
        if (stale)
            return
        let left = ahead || Infinity
        for (const key of Object.keys(made)) {
            const spot = spots[places[key]]
            if (!made[key].mover.running && !near(spot.y, spot.height))
                release(key)
        }
        for (let i = 0; i < spots.length; ++i) {
            const spot = spots[i]
            if (!near(spot.y, spot.height) || made[rows[i].key])
                continue
            if ((spot.y >= contentY + height || spot.y + spot.height <= contentY) && --left < 0)
                continue
            const old = before ? before.places[rows[i].key] : undefined
            if (old !== undefined) {
                const from = before.spots[old]
                const y = Math.max(contentY - cacheBuffer - spot.height, Math.min(contentY + height + cacheBuffer, from.y))
                move(make(i, from.x, y), spot, true)
            } else {
                const one = make(i, spot.x, spot.y)
                if (before)
                    one.item.arrive()
            }
        }
    }

    function itemAtIndex(i) {
        settle()
        return i >= 0 && i < rows.length && made[rows[i].key] ? made[rows[i].key].item : null
    }

    function positionViewAtBeginning() {
        cancelFlick()
        contentY = -topMargin
    }

    function positionViewAtIndex(i, how) {
        settle()
        const spot = spots[i]
        if (!spot)
            return
        cancelFlick()
        const over = spot.y - Theme.gap, under = spot.y + spot.height + Theme.gap - height
        const wish = how === GridView.Center ? spot.y + (spot.height - height) / 2 : contentY > over ? over : Math.min(over, Math.max(contentY, under))
        contentY = Math.max(-topMargin, Math.min(wish, contentHeight + bottomMargin - height))
    }

    function stepFrom(at, key, letter) {
        settle()
        const here = spots[at]
        if (!here)
            return 0
        if (letter === "k" || letter === "j")
            return Math.max(0, Math.min(spots.length - 1, at + (letter === "k" ? -1 : 1)))
        if (key === Qt.Key_Up || key === Qt.Key_Down) {
            const way = key === Qt.Key_Up ? -1 : 1
            for (let i = at + way; i >= 0 && i < spots.length; i += way)
                if (spots[i].column === here.column)
                    return i
            return at
        }
        const beside = here.column + (key === Qt.Key_Left ? -1 : 1)
        const off = spot => Math.abs(spot.y + spot.height / 2 - here.y - here.height / 2)
        let best = at
        for (let i = 0; i < spots.length; ++i)
            if (spots[i].column === beside && (best === at || off(spots[i]) < off(spots[best])))
                best = i
        return best
    }
}
