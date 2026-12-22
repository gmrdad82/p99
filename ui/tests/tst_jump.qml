import QtQuick
import QtTest
import P99
import "../qml/P99/FixtureData.js" as Fx

Item {
    id: top
    width: 2560
    height: 1440

    Component { id: appComponent; App {} }

    SignalSpy { id: resets; signalName: "modelReset" }

    property var frames: []
    property var filming: null
    FrameAnimation { running: top.filming !== null; onTriggered: top.frames.push(top.filming()) }
    SignalSpy { id: inserts; signalName: "rowsInserted" }
    SignalSpy { id: removes; signalName: "rowsRemoved" }

    TestCase {
        name: "Jump"
        when: windowShown

        property int made: 0

        function cleanup() {
            Theme.still = true
        }

        function initTestCase() {
            Theme.still = true
        }

        function make(argv, w, h) {
            wait(0)
            Nav.composing = false
            Nav.sheet = ""
            Nav.view = "board"
            Nav.lane = 0
            Nav.page = 0
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "cards=400"].concat(argv || []), width: w, height: h })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 3000)
            tryVerify(() => Backend.lanes[0].count > 40, 3000)
            wait(50)
            return app
        }

        function listOf(variant, lane) {
            const name = variant === "narrow" ? "lanelist:narrow:" + lane : "lanelist:" + variant + ":" + lane
            tryVerify(() => Nav.pick(name) !== null, 2000, name)
            return Nav.pick(name)
        }

        function scrollMid(list) {
            verify(list.contentHeight > list.height * 2, "lane is long enough")
            list.contentY = Math.round(list.originY + (list.contentHeight - list.height) / 2)
            wait(50)
            verify(!list.atYBeginning && !list.atYEnd)
        }

        function onScreen(list) {
            const out = []
            const items = list.contentItem.children
            for (const it of items) {
                if (!it.visible || it.ghost === undefined || it.ghost || !it.key)
                    continue
                const p = it.mapToItem(list, 0, 0)
                if (p.y >= 0 && p.y + it.height <= list.height)
                    out.push({ key: it.key, item: it })
            }
            out.sort((a, b) => a.item.mapToItem(list, 0, 0).y - b.item.mapToItem(list, 0, 0).y)
            verify(out.length >= 3, "cards on screen " + out.length)
            return out
        }

        function where(list, shown) {
            return shown.map(s => {
                const tile = Nav.pick("tile:" + s.key)
                return tile ? Math.round(tile.mapToItem(top, 0, 0).y * 10) / 10 : -1
            })
        }

        function arrive(lane, rank) {
            const fx = Backend.impl
            const key = "OUT-" + (900 + made++)
            fx.state.cards.push({ space: "juniper", key: key, kind: "bug", lane: lane, project: "Checkout", title: "Filed from outside " + key, assignee: "", due: "", mark: "", markNote: "",
                last: { who: "noor", at: fx.stamp(), agent: true, what: "filed this" }, rank: rank, created: fx.stamp(), body: "", page: "", reporter: "noor", agent: true, via: "", comments: [], events: [], attachments: [], landings: [], queued: false })
            fx.emit({ event: "board-changed", space: "juniper" })
            return key
        }

        function leave(key, lane) {
            const fx = Backend.impl
            const c = fx.state.cards.find(x => x.space === "juniper" && x.key === key)
            c.lane = lane
            c.rank = -10000 - made++
            fx.emit({ event: "board-changed", space: "juniper" })
        }

        function watch(model) {
            resets.target = model
            inserts.target = model
            removes.target = model
            resets.clear()
            inserts.clear()
            removes.clear()
        }

        function steady(variant) {
            const list = listOf(variant, 0)
            scrollMid(list)
            const shown = onScreen(list)
            const before = where(list, shown)
            const y = list.contentY - list.originY
            return { list: list, shown: shown, before: before, y: y }
        }

        function same(s) {
            compare(where(s.list, s.shown), s.before, "the cards on screen did not move")
            for (const x of s.shown)
                verify(Nav.pick("tile:" + x.key) === x.item, x.key + " kept its tile")
            compare(resets.count, 0, "no model reset")
        }

        function above(variant) {
            const s = steady(variant)
            watch(Backend.lanes[0])
            const key = arrive("new", -100000)
            tryVerify(() => Backend.lanes[0].get(0).key === key, 2000)
            wait(50)
            compare(inserts.count, 1)
            same(s)
            verify(Backend.lanes[0].count > 0)
        }

        function below(variant) {
            const s = steady(variant)
            watch(Backend.lanes[0])
            const key = arrive("new", 100000)
            tryVerify(() => Backend.lanes[0].get(Backend.lanes[0].count - 1).key === key, 2000)
            wait(50)
            compare(inserts.count, 1)
            same(s)
        }

        function gone(variant) {
            const s = steady(variant)
            const first = Backend.lanes[0].get(0).key
            verify(!s.shown.some(x => x.key === first))
            watch(Backend.lanes[0])
            leave(first, "planned")
            tryVerify(() => Backend.lanes[0].get(0).key !== first, 2000)
            wait(50)
            compare(removes.count, 1)
            same(s)
        }

        function test_wide_insert_above_keeps_the_view() { make([], 2560, 1440); above("wide") }
        function test_wide_insert_below_keeps_the_view() { make([], 2560, 1440); below("wide") }
        function test_wide_leaving_above_keeps_the_view() { make([], 2560, 1440); gone("wide") }
        function test_medium_insert_above_keeps_the_view() { make(["touch=1"], 1032, 1376); compare(Nav.cls, "medium"); above("medium") }
        function test_medium_leaving_above_keeps_the_view() { make(["touch=1"], 1032, 1376); gone("medium") }
        function test_narrow_insert_above_keeps_the_view() { make(["touch=1"], 393, 852); compare(Nav.cls, "narrow"); above("narrow") }
        function test_narrow_leaving_above_keeps_the_view() { make(["touch=1"], 393, 852); gone("narrow") }

        function test_wide_insert_above_keeps_the_view_while_easing() {
            make([], 2560, 1440)
            const s = steady("wide")
            Theme.still = false
            watch(Backend.lanes[0])
            const key = arrive("new", -300000)
            tryVerify(() => Backend.lanes[0].get(0).key === key, 2000)
            for (let n = 0; n < 6; ++n) {
                compare(where(s.list, s.shown), s.before, "frame " + n)
                wait(50)
            }
            same(s)
        }

        function test_a_card_growing_above_keeps_the_view() {
            make([], 2560, 1440)
            const s = steady("wide")
            const key = Backend.lanes[0].get(1).key
            verify(!s.shown.some(x => x.key === key))
            watch(Backend.lanes[0])
            const c = Backend.impl.state.cards.find(x => x.key === key)
            c.title = c.title + " and then a much longer title from outside that wraps over several more lines of the tile than it had before"
            Backend.impl.emit({ event: "board-changed", space: "juniper" })
            tryVerify(() => Backend.lanes[0].get(1).title === c.title, 2000)
            wait(50)
            same(s)
        }

        function test_a_card_leaving_in_view_eases_out() {
            make([], 2560, 1440)
            const list = listOf("wide", 0)
            verify(list.atYBeginning)
            const first = Backend.lanes[0].get(0).key
            const next = Backend.lanes[0].get(1).key
            const was = Nav.pick("tile:" + first).mapToItem(top, 0, 0).y
            const tile = Nav.pick("tile:" + next)
            const from = tile.mapToItem(top, 0, 0).y
            Theme.still = false
            watch(Backend.lanes[0])
            leave(first, "planned")
            tryVerify(() => Backend.lanes[0].get(0).key === next, 2000)
            wait(30)
            const mid = tile.mapToItem(top, 0, 0).y
            verify(mid < from - 0.5 && mid > was + 0.5, "the card below slides up: " + from + " to " + mid + " heading for " + was)
            tryVerify(() => Math.abs(tile.mapToItem(top, 0, 0).y - was) < 0.5, 2000)
            compare(removes.count, 1)
            compare(resets.count, 0)
        }

        function test_an_arrival_in_view_eases_in() {
            make([], 2560, 1440)
            const list = listOf("wide", 0)
            verify(list.atYBeginning)
            const second = Backend.lanes[0].get(0).key
            const was = Nav.pick("tile:" + second).mapToItem(top, 0, 0).y
            Theme.still = false
            watch(Backend.lanes[0])
            const key = arrive("new", -200000)
            tryVerify(() => Backend.lanes[0].get(0).key === key, 2000)
            const moved = Nav.pick("tile:" + second)
            const tile = Nav.pick("tile:" + key)
            verify(tile)
            const mid = moved.mapToItem(top, 0, 0).y
            const lands = was + tile.height + list.spacing
            verify(mid < lands - 1, "the card below slides, it does not step: at " + mid + " heading for " + lands)
            verify(tile.enter < 1, "the new card eases in")
            tryVerify(() => Math.abs(moved.mapToItem(top, 0, 0).y - lands) < 0.5, 2000)
            tryVerify(() => tile.enter === 1, 2000)
            compare(resets.count, 0)
            compare(inserts.count, 1)
        }

        function test_a_change_keeps_the_tile() {
            make([], 2560, 1440)
            const s = steady("wide")
            watch(Backend.lanes[0])
            const key = s.shown[1].key
            const c = Backend.impl.state.cards.find(x => x.key === key)
            c.title = c.title + " (edited outside)"
            Backend.impl.emit({ event: "board-changed", space: "juniper" })
            tryVerify(() => Nav.pick("tile:" + key).card.title.indexOf("edited outside") > 0, 2000)
            wait(50)
            compare(inserts.count, 0)
            compare(removes.count, 0)
            compare(where(s.list, s.shown.slice(0, 2)), s.before.slice(0, 2))
            same({ list: s.list, shown: s.shown.slice(0, 1), before: s.before.slice(0, 1) })
        }

        function tiles(lists) {
            const out = {}
            for (let n = 0; n < lists.length; ++n) {
                const list = lists[n]
                for (const it of list.contentItem.children) {
                    if (!it.visible || it.ghost === undefined || it.ghost || !it.key)
                        continue
                    const p = it.mapToItem(list, 0, 0)
                    if (p.y + it.height < 8 || p.y > list.height - 8)
                        continue
                    const g = it.mapToItem(top, 0, 0)
                    out[n ? n + ":" + it.key : it.key] = { y: g.y, h: it.height, at: p.y }
                }
            }
            return out
        }

        function film(lists, act, ms) {
            Theme.still = false
            top.frames = [tiles(lists)]
            top.filming = () => tiles(lists)
            act()
            wait(ms || 700)
            top.filming = null
            top.frames.push(tiles(lists))
            verify(top.frames.length > 12, "frames filmed: " + top.frames.length)
            return top.frames
        }

        function smooth(fr) {
            const keys = {}
            for (const f of fr)
                for (const k in f)
                    keys[k] = true
            for (const k in keys) {
                for (const dim of ["y", "h"]) {
                    const v = fr.map(f => f[k] ? f[k][dim] : null)
                    for (let i = 1; i + 1 < v.length; ++i) {
                        if (v[i - 1] === null || v[i] === null || v[i + 1] === null)
                            continue
                        const step = Math.abs(v[i] - v[i - 1])
                        const before = i < 2 || v[i - 2] === null ? 0 : Math.abs(v[i - 1] - v[i - 2])
                        const after = Math.abs(v[i + 1] - v[i])
                        verify(!(step > 3 && before < 0.5 && after < 0.5), k + " " + dim + " stepped from " + Math.round(v[i - 1]) + " to " + Math.round(v[i]) + " in one frame")
                    }
                }
            }
        }

        function fixed(fr, keys) {
            for (const k of keys) {
                const ys = fr.filter(f => f[k]).map(f => f[k].at)
                verify(ys.length === fr.length, k + " stayed on screen")
                for (const y of ys)
                    verify(Math.abs(y - ys[0]) < 0.5, k + " kept its place in the lane: " + ys[0] + " then " + y)
            }
        }

        function edit(key, change) {
            const c = Backend.impl.state.cards.find(x => x.key === key)
            change(c)
            Backend.impl.emit({ event: "board-changed", space: "juniper" })
        }

        function row(lane, key) {
            const m = Backend.lanes[lane]
            for (let i = 0; i < m.count; ++i)
                if (m.get(i).key === key)
                    return m.get(i)
            return null
        }

        function inPlace(change, check) {
            make([], 2560, 1440)
            const s = steady("wide")
            watch(Backend.lanes[0])
            const key = s.shown[1].key
            const fr = film([s.list], () => edit(key, change))
            verify(check(row(0, key)), "the change arrived on " + key)
            smooth(fr)
            fixed(fr, [s.shown[0].key])
            compare(resets.count, 0, "no model reset")
            return { s: s, key: key, fr: fr }
        }

        function test_kind_mark_set_and_cleared() {
            const r = inPlace(c => c.mark = "cross", x => x.mark === "cross")
            fixed(r.fr, r.s.shown.map(x => x.key))
            const fr = film([r.s.list], () => edit(r.key, c => c.mark = ""))
            verify(row(0, r.key).mark === "")
            smooth(fr)
            fixed(fr, r.s.shown.map(x => x.key))
        }

        function test_kind_comment() {
            const r = inPlace(c => {
                c.comments.push({ id: 9900, parent: null, who: "noor", agent: true, at: Backend.impl.stamp(), body: "From outside", internal: false, reactions: [], attachments: [] })
                c.last = { who: "noor", at: Backend.impl.stamp(), agent: true, what: "commented" }
            }, x => x.lastWhat === "commented" && x.lastWho === "noor")
            fixed(r.fr, r.s.shown.map(x => x.key))
        }

        function test_kind_title_grows_and_shrinks() {
            const r = inPlace(c => c.title = "Short", x => x.title === "Short")
            const fr = film([r.s.list], () => edit(r.key, c => c.title = "A much longer title from outside that wraps over two lines of the tile for certain"))
            verify(row(0, r.key).title.indexOf("much longer") > 0)
            smooth(fr)
            fixed(fr, [r.s.shown[0].key])
            const below = r.s.shown[2].key
            verify(fr[fr.length - 1][below].y > fr[0][below].y + 10, "the card below made room")
            compare(resets.count, 0)
        }

        function test_kind_label_kind_assignee_due() {
            const r = inPlace(c => { c.project = c.project === "Checkout" ? "Search" : "Checkout"; c.kind = c.kind === "bug" ? "feature" : "bug"; c.assignee = c.assignee === "noor" ? "mira" : "noor"; c.due = c.due ? "" : "2026-12-30" }, x => x !== null)
            fixed(r.fr, r.s.shown.map(x => x.key))
        }

        function test_kind_claude_starts_and_stops_work() {
            let key = ""
            const r = inPlace(c => { key = c.key; Fx.HANDLING[c.key] = { state: "working", on: null, at: Backend.impl.stamp() } }, x => x.handling === "working")
            const fr = film([r.s.list], () => edit(key, c => delete Fx.HANDLING[c.key]))
            compare(row(0, key).handling, "")
            smooth(fr)
            fixed(fr, [r.s.shown[0].key])
        }

        function test_kind_move_between_lanes() {
            make([], 2560, 1440)
            const from = steady("wide")
            const to = listOf("wide", 1)
            scrollMid(to)
            const there = onScreen(to)
            watch(Backend.lanes[0])
            const key = from.shown[1].key
            const fr = film([from.list, to], () => edit(key, c => { c.lane = "planned"; c.rank = -900000 }))
            compare(Backend.lanes[1].get(0).key, key)
            verify(row(0, key) === null)
            smooth(fr)
            fixed(fr, [from.shown[0].key].concat(there.map(x => "1:" + x.key)))
            compare(resets.count, 0)
        }

        function test_kind_reorder_within_lane() {
            make([], 2560, 1440)
            const s = steady("wide")
            watch(Backend.lanes[0])
            const up = s.shown[3].key
            let fr = film([s.list], () => edit(up, c => c.rank = -900000))
            compare(Backend.lanes[0].get(0).key, up)
            smooth(fr)
            const down = s.shown[0].key
            fr = film([s.list], () => edit(down, c => c.rank = 900000))
            compare(Backend.lanes[0].get(Backend.lanes[0].count - 1).key, down)
            smooth(fr)
            compare(resets.count, 0)
        }

        function test_kind_card_done_and_deleted() {
            make([], 2560, 1440)
            const s = steady("wide")
            const done = listOf("wide", 5)
            watch(Backend.lanes[0])
            const closed = s.shown[1].key
            let fr = film([s.list, done], () => edit(closed, c => { c.lane = "done"; c.doneAt = Backend.impl.stamp(); c.rank = -900000 }))
            verify(row(0, closed) === null)
            verify(row(5, closed) !== null)
            smooth(fr)
            fixed(fr, [s.shown[0].key])
            const gone = s.shown[3].key
            fr = film([s.list], () => {
                Backend.impl.state.cards = Backend.impl.state.cards.filter(c => c.key !== gone)
                Backend.impl.emit({ event: "board-changed", space: "juniper" })
            })
            verify(row(0, gone) === null)
            smooth(fr)
            fixed(fr, [s.shown[0].key])
            compare(resets.count, 0)
        }

        function test_kind_burst() {
            make([], 2560, 1440)
            const s = steady("wide")
            watch(Backend.lanes[0])
            const keys = s.shown.slice(1, 5).map(x => x.key)
            const fr = film([s.list, listOf("wide", 1)], () => {
                edit(keys[0], c => c.lane = "planned")
                edit(keys[1], c => c.title = "Short")
                edit(keys[2], c => c.rank = -900000)
                edit(keys[3], c => c.mark = "check")
                arrive("new", -950000)
                arrive("new", 950000)
            })
            verify(row(0, keys[0]) === null)
            compare(row(0, keys[1]).title, "Short")
            smooth(fr)
            fixed(fr, [s.shown[0].key])
            compare(resets.count, 0)
        }

        function test_kind_resync_after_reconnect() {
            make([], 2560, 1440)
            const s = steady("wide")
            watch(Backend.lanes[0])
            const fx = Backend.impl
            const fr = film([s.list], () => {
                fx.emit({ event: "sync", space: "juniper", state: { offline: { reason: "no network" } } })
                wait(250)
                fx.emit({ event: "sync", space: "juniper", state: { reading: { read: 4000 } } })
                wait(250)
                fx.emit({ event: "board-changed", space: "juniper" })
                fx.emit({ event: "people-changed", space: "juniper" })
                fx.emit({ event: "sync", space: "juniper", state: "live" })
            }, 900)
            smooth(fr)
            fixed(fr, s.shown.map(x => x.key))
            compare(resets.count, 0)
        }

        function test_kind_change_while_a_card_is_open() {
            make([], 1600, 800)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card && Backend.card.key === "BUG-12", 2000)
            const detail = Nav.pick("detail:scroll")
            tryVerify(() => detail.contentHeight > detail.height + 200, 2000)
            detail.contentY = (detail.contentHeight - detail.height) / 2
            const y = detail.contentY
            const list = listOf("wide", 0)
            const fr = film([list], () => {
                edit("BUG-12", c => c.comments.push({ id: 9901, parent: null, who: "noor", agent: true, at: Backend.impl.stamp(), body: "From **outside**", internal: false, reactions: [], attachments: [] }))
                edit(Backend.lanes[0].get(1).key, c => c.title = "Edited outside while a card is open")
            })
            tryVerify(() => Backend.thread.count > 0 && Backend.cardData.comments.some(m => m.body === "From **outside**"), 2000)
            verify(Math.abs(detail.contentY - y) < 1, "the open card kept its scroll position: " + y + " then " + detail.contentY)
            smooth(fr)
            Nav.close()
        }

        function test_kind_narrow_title_and_work() {
            make(["touch=1"], 393, 852)
            const list = listOf("narrow", 0)
            const shown = onScreen(list)
            const key = shown[1].key
            let fr = film([list], () => edit(key, c => c.title = "Short"))
            smooth(fr)
            fixed(fr, [shown[0].key])
            fr = film([list], () => edit(key, c => Fx.HANDLING[c.key] = { state: "waiting", on: "noor", at: Backend.impl.stamp() }))
            compare(row(0, key).handling, "waiting")
            delete Fx.HANDLING[key]
            smooth(fr)
            fixed(fr, [shown[0].key])
        }

        function test_reused_tiles_take_their_height_at_once() {
            make([], 2560, 1440)
            const list = listOf("wide", 0)
            Theme.still = false
            list.contentY = list.originY + list.contentHeight / 3
            wait(0)
            for (const it of list.contentItem.children) {
                if (it.visible && it.ghost === false && it.key) {
                    compare(it.height, it.natural, it.key + " is laid out at its own height")
                }
            }
        }
    }
}
