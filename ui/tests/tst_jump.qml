import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 2560
    height: 1440

    Component { id: appComponent; App {} }

    SignalSpy { id: resets; signalName: "modelReset" }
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
            list.contentY = list.originY + (list.contentHeight - list.height) / 2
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
    }
}
