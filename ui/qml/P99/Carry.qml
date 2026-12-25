pragma Singleton
import QtQuick

QtObject {
    id: carry

    property Item layer: null
    property bool active: false
    property var card: null
    property string key: ""
    property var keys: []
    property int fromLane: -1
    property int fromIndex: -1
    property point grab: Qt.point(0, 0)
    property real tileWidth: 0
    property point at: Qt.point(0, 0)
    property int targetLane: -1
    property int targetIndex: -1
    property int targetTab: -1
    property Item targetList: null
    property int slotLane: -1
    property int slotIndex: -1
    property Item slotList: null
    property real slotY: 0
    property real slotTall: 0
    property real tall: 0
    property real spacing: 8
    property var talls: ({})
    property var taken: []
    property bool easing: false
    property bool landing: false
    property bool flying: false
    property real flown: 0
    property point leaves: Qt.point(0, 0)
    property point lands: Qt.point(0, 0)
    readonly property point shown: flying ? Qt.point(leaves.x + (lands.x - leaves.x) * flown, leaves.y + (lands.y - leaves.y) * flown) : Qt.point(at.x - grab.x, at.y - grab.y)
    property int edge: 0
    property int hold: 380
    property int dwellFor: 550
    property real slop: 10
    property real edgeZone: 32

    property FrameAnimation ticker: FrameAnimation {
        running: carry.active
        onTriggered: carry.step(frameTime)
    }

    property NumberAnimation flight: NumberAnimation {
        target: carry
        property: "flown"
        from: 0
        to: 1
        duration: Theme.normal
        easing.type: Theme.easing
        onFinished: carry.rest()
    }

    property Timer dwell: Timer {
        interval: carry.dwellFor
        onTriggered: carry.turn()
    }

    function snapshot(c) {
        const out = {}
        for (const k of ["key", "cardKey", "space", "kind", "title", "lane", "project", "tint", "assignee", "avatar", "due", "overdue", "mark", "lastWho", "lastName", "lastAgent", "lastVia", "lastAt", "lastWhat", "people", "comments", "queued", "handling", "handlingOn", "handlingVia", "unseenAt"])
            out[k] = c[k]
        return out
    }

    function lists() {
        const out = []
        for (let i = 0; i < 6; ++i) {
            const l = Nav.pick("lanelist:" + Nav.cls + ":" + i)
            if (l)
                out.push({ lane: i, list: l })
        }
        return out
    }

    function inside(item, scene, pad) {
        if (!item)
            return false
        const p = item.mapFromItem(null, scene.x, scene.y)
        return p.x >= -pad && p.y >= -pad && p.x <= item.width + pad && p.y <= item.height + pad
    }

    function ordered(list) {
        const found = []
        for (const k of list) {
            const w = Backend.findCard(k)
            if (w)
                found.push({ key: k, lane: w.lane, index: w.index })
        }
        found.sort((a, b) => a.lane - b.lane || a.index - b.index)
        return found.map(f => f.key)
    }

    function carried(lead) {
        const picks = Backend.picked
        if (picks.length < 2 || picks.indexOf(lead) < 0)
            return [lead]
        if (!picks.every(k => Backend.canWrite(Backend.ref(k).space)))
            return [lead]
        const all = ordered(picks)
        return all.length > 1 ? all : [lead]
    }

    function lift(tile, scene, offset) {
        if (!Backend.findCard(tile.key))
            return
        flight.stop()
        rest()
        card = snapshot(tile.card)
        key = tile.key
        keys = carried(tile.key)
        tall = tile.height
        spacing = tile.ListView.view ? tile.ListView.view.spacing : Theme.gap
        const sizes = {}
        for (const k of keys) {
            const seen = Nav.pick("tile:" + k)
            sizes[k] = seen ? seen.height : tall
        }
        talls = sizes
        slotTall = keys.slice(0, 3).reduce((sum, k) => sum + sizes[k] + spacing, -spacing)
        gather()
        const inset = tile.row ? Theme.gapMedium : 0
        grab = Qt.point(offset.x - inset, offset.y)
        tileWidth = tile.width - inset * 2
        at = scene
        edge = 0
        active = true
        Nav.lifted = key
        follow(scene)
        easing = Theme.normal > 0
    }

    function tabAt(scene) {
        const strip = Nav.pick("lanetabs:" + Nav.cls)
        if (!inside(strip, scene, 0))
            return -1
        for (let i = 0; i < 6; ++i)
            if (inside(Nav.pick("lanetab:" + Nav.cls + ":" + i), scene, 0))
                return i
        return -1
    }

    function edgeAt(scene) {
        const host = Nav.paged ? Nav.pick("board:pages") : Nav.cls === "narrow" ? Nav.pick("board:strip") : null
        if (!host || !inside(host, scene, 0))
            return 0
        const p = host.mapFromItem(null, scene.x, scene.y)
        if (p.x < edgeZone)
            return -1
        if (p.x > host.width - edgeZone)
            return 1
        return 0
    }

    function gather() {
        const out = []
        for (const k of keys) {
            const w = Backend.findCard(k)
            if (w)
                out.push({ key: k, lane: w.lane, index: w.index, tall: talls[k] || tall })
        }
        const lead = out.find(t => t.key === key)
        fromLane = lead ? lead.lane : -1
        fromIndex = lead ? lead.index : -1
        taken = out
    }

    function held() {
        return taken.length > 0 && taken.every(t => {
            const row = t.index < Backend.lanes[t.lane].count ? Backend.lanes[t.lane].get(t.index) : null
            return row !== null && row.key === t.key
        })
    }

    function closed(lane, index) {
        let by = 0
        for (const t of taken)
            if (t.lane === lane && t.index < index)
                by += t.tall + spacing
        return by
    }

    function shove(lane, index, list) {
        return (slotList === list && slotLane === lane && index >= slotIndex ? slotTall + spacing : 0) - closed(lane, index)
    }

    function listAt(scene) {
        let best = null, off = 25
        for (const l of lists()) {
            const p = l.list.mapFromItem(null, scene.x, scene.y)
            const beside = Math.max(0, -p.x, p.x - l.list.width)
            if (beside >= off || p.y < -(l.list.above || 60) - Math.max(0, tall - grab.y) || p.y > l.list.height + Math.max(6, grab.y))
                continue
            best = { lane: l.lane, list: l.list, y: p.y }
            off = beside
        }
        return best
    }

    function spotIn(lane, list, y) {
        const model = Backend.lanes[lane]
        const first = (list.originY || 0) + (list.headerItem ? list.headerItem.height : 0)
        let end = first
        for (let i = 0; i < model.count; ++i) {
            if (taken.some(t => t.lane === lane && t.index === i))
                continue
            const item = list.itemAtIndex(i)
            if (!item)
                continue
            const top = item.y - closed(lane, i)
            if (y < top + (item.height + spacing) / 2)
                return { index: i, y: top }
            end = top + item.height + spacing
        }
        return { index: model.count, y: end }
    }

    function homeSpot(list) {
        const item = fromLane >= 0 ? list.itemAtIndex(fromIndex) : null
        return item ? item.y - closed(fromLane, fromIndex) : slotY
    }

    function follow(scene) {
        if (!active)
            return
        at = scene
        if (!held())
            gather()
        const e = edgeAt(scene)
        if (e !== edge) {
            edge = e
            if (e !== 0)
                dwell.restart()
            else
                dwell.stop()
        }
        const tab = tabAt(scene)
        const hit = tab >= 0 ? null : listAt(scene)
        const spot = hit ? spotIn(hit.lane, hit.list, hit.y - grab.y + hit.list.contentY) : null
        targetTab = tab
        targetLane = tab >= 0 ? tab : hit ? hit.lane : -1
        targetIndex = tab >= 0 ? 0 : spot ? spot.index : -1
        targetList = hit ? hit.list : null
        const home = hit || fromLane < 0 ? null : Nav.pick("lanelist:" + Nav.cls + ":" + fromLane)
        slotLane = hit ? hit.lane : fromLane
        slotIndex = spot ? spot.index : fromIndex
        slotY = spot ? spot.y : home ? homeSpot(home) : slotY
        slotList = hit ? hit.list : home
    }

    function step(seconds) {
        if (!active)
            return
        const k = Math.min(4, Math.max(0, seconds || 0) / 0.016)
        const l = targetList
        if (l) {
            const p = l.mapFromItem(null, at.x, at.y)
            const top = 56, bottom = 64
            const least = l.originY || 0
            const most = least + Math.max(0, l.contentHeight + (l.bottomMargin || 0) - l.height)
            if (p.y < top && l.contentY > least)
                l.contentY = Math.max(least, l.contentY - k * (2 + 12 * Math.min(1, (top - p.y) / top)))
            else if (p.y > l.height - bottom && l.contentY < most)
                l.contentY = Math.min(most, l.contentY + k * (2 + 12 * Math.min(1, (p.y - l.height + bottom) / bottom)))
        }
        const wide = Nav.pick("board:wide")
        if (wide) {
            const p = wide.mapFromItem(null, at.x, at.y)
            const most = Math.max(0, wide.contentWidth - wide.width)
            if (p.x > wide.width - 60 && wide.contentX < most)
                wide.contentX = Math.min(most, wide.contentX + k * (2 + 14 * Math.min(1, (p.x - wide.width + 60) / 60)))
            else if (p.x < 40 && wide.contentX > 0)
                wide.contentX = Math.max(0, wide.contentX - k * (2 + 14 * Math.min(1, (40 - p.x) / 40)))
        }
        follow(at)
    }

    function turn() {
        if (!active || edge === 0)
            return
        if (Nav.paged) {
            const pages = Nav.pick("board:pages")
            const last = pages ? pages.last : 5
            Nav.page = Math.max(0, Math.min(last, Nav.page + edge))
        } else if (Nav.cls === "narrow") {
            const n = Nav.lane + edge
            if (n >= 0 && n < 6)
                Nav.lane = n
        }
        dwell.interval = dwellFor + 250
        dwell.restart()
    }

    function spot(lane, k, skip) {
        const w = Backend.findCard(k)
        if (!w || w.lane !== lane)
            return -1
        const s = Backend.findCard(skip)
        return s && s.lane === lane && s.index < w.index ? w.index - 1 : w.index
    }

    function place(list, lane, index) {
        const model = Backend.lanes[lane]
        let anchor = ""
        for (let i = Math.max(0, index); i < model.count; ++i) {
            const k = model.get(i).key
            if (list.indexOf(k) < 0) {
                anchor = k
                break
            }
        }
        let prev = ""
        for (const k of list) {
            if (!Backend.findCard(k))
                continue
            let to
            if (prev.length)
                to = spot(lane, prev, k) + 1
            else if (anchor.length)
                to = spot(lane, anchor, k)
            else {
                const s = Backend.findCard(k)
                to = model.count - (s && s.lane === lane ? 1 : 0)
            }
            Backend.move(k, Backend.laneIds[lane], Math.max(0, to))
            prev = k
        }
    }

    function drop(scene) {
        if (!active)
            return
        follow(scene)
        const lane = targetLane
        const tab = targetTab >= 0
        let index = targetIndex
        const k = key
        const list = keys.slice()
        const home = fromLane
        const was = fromIndex
        const what = card
        const from = shown
        const seen = slotList
        easing = false
        landing = true
        finish()
        if (lane >= 0 && list.length > 1) {
            Backend.picked = []
            place(list, lane, index)
        } else if (lane >= 0 && !(tab && lane === home)) {
            if (lane === home && index > was)
                index -= 1
            if (!(lane === home && index === was))
                Backend.move(k, Backend.laneIds[lane], index)
        }
        for (const l of lists())
            l.list.forceLayout()
        landing = false
        if (!tab)
            fly(what, k, list, from, seen)
    }

    function fly(what, lead, list, from, seen) {
        const tile = Theme.normal > 0 && seen ? Nav.pick("tile:" + lead) : null
        if (!tile || !tile.visible)
            return
        const p = tile.mapToItem(null, tile.row ? Theme.gapMedium : 0, 0)
        card = what
        key = lead
        keys = list
        leaves = from
        lands = p
        flown = 0
        flying = true
        flight.restart()
    }

    function rest() {
        if (!flying)
            return
        flying = false
        card = null
        key = ""
        keys = []
    }

    function cancel() {
        finish()
    }

    function finish() {
        active = false
        slotLane = -1
        slotIndex = -1
        slotList = null
        taken = []
        dwell.stop()
        dwell.interval = dwellFor
        edge = 0
        Nav.lifted = ""
        targetLane = -1
        targetIndex = -1
        targetTab = -1
        targetList = null
        card = null
        key = ""
        keys = []
    }
}
