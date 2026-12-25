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
    property real lineY: 0
    property Item targetList: null
    property int edge: 0
    property int hold: 380
    property int dwellFor: 550
    property real slop: 10
    property real edgeZone: 32

    property FrameAnimation ticker: FrameAnimation {
        running: carry.active
        onTriggered: carry.step(frameTime)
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
        const where = Backend.findCard(tile.key)
        if (!where)
            return
        card = snapshot(tile.card)
        key = tile.key
        keys = carried(tile.key)
        fromLane = where.lane
        fromIndex = where.index
        const inset = tile.row ? Theme.gapMedium : 0
        grab = Qt.point(offset.x - inset, offset.y)
        tileWidth = tile.width - inset * 2
        at = scene
        edge = 0
        active = true
        Nav.lifted = key
        follow(scene)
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
        const host = Nav.cls === "narrow" ? Nav.pick("board:strip") : Nav.cls === "medium" ? Nav.pick("board:pages") : null
        if (!host || !inside(host, scene, 0))
            return 0
        const p = host.mapFromItem(null, scene.x, scene.y)
        if (p.x < edgeZone)
            return -1
        if (p.x > host.width - edgeZone)
            return 1
        return 0
    }

    function follow(scene) {
        if (!active)
            return
        at = scene
        targetLane = -1
        targetIndex = -1
        targetTab = -1
        targetList = null
        const e = edgeAt(scene)
        if (e !== edge) {
            edge = e
            if (e !== 0)
                dwell.restart()
            else
                dwell.stop()
        }
        const tab = tabAt(scene)
        if (tab >= 0) {
            targetTab = tab
            targetLane = tab
            targetIndex = 0
            return
        }
        for (const l of lists()) {
            const p = l.list.mapFromItem(null, scene.x, scene.y)
            if (p.x < -6 || p.x > l.list.width + 6 || p.y < -(l.list.above || 60) || p.y > l.list.height + 6)
                continue
            targetLane = l.lane
            targetList = l.list
            const model = Backend.lanes[l.lane]
            let index = model.count
            let line = 0
            for (let i = 0; i < model.count; ++i) {
                const item = l.list.itemAtIndex(i)
                if (!item)
                    continue
                const mid = item.y - l.list.contentY + item.height / 2
                if (p.y < mid) {
                    index = i
                    line = item.y - l.list.contentY - l.list.spacing / 2
                    break
                }
                line = item.y - l.list.contentY + item.height + l.list.spacing / 2
            }
            targetIndex = index
            lineY = line
            break
        }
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
        if (Nav.cls === "narrow") {
            const n = Nav.lane + edge
            if (n >= 0 && n < 6)
                Nav.lane = n
        } else if (Nav.cls === "medium") {
            const pages = Nav.pick("board:pages")
            const last = pages ? pages.last : 5
            Nav.page = Math.max(0, Math.min(last, Nav.page + edge))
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
        finish()
        if (lane < 0)
            return
        if (list.length > 1) {
            Backend.picked = []
            place(list, lane, index)
            return
        }
        if (tab && lane === home)
            return
        if (lane === home && index > was)
            index -= 1
        if (!(lane === home && index === was))
            Backend.move(k, Backend.laneIds[lane], index)
    }

    function cancel() {
        finish()
    }

    function finish() {
        active = false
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
