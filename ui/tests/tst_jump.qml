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

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
        }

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
            tryVerify(() => Backend.ready && app.started, 5000)
            tryVerify(() => Backend.lanes[0].count > 40, 5000)
            wait(50)
            return app
        }

        function listOf(variant, lane) {
            const name = variant === "narrow" ? "lanelist:narrow:" + lane : "lanelist:" + variant + ":" + lane
            tryVerify(() => Nav.pick(name) !== null, 5000, name)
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
            verify(out.length >= (Nav.cls === "narrow" ? 2 : 3), "cards on screen " + out.length)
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
            tryVerify(() => Backend.lanes[0].get(0).key === key, 5000)
            wait(50)
            compare(inserts.count, 1)
            same(s)
            verify(Backend.lanes[0].count > 0)
        }

        function below(variant) {
            const s = steady(variant)
            watch(Backend.lanes[0])
            const key = arrive("new", 100000)
            tryVerify(() => Backend.lanes[0].get(Backend.lanes[0].count - 1).key === key, 5000)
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
            tryVerify(() => Backend.lanes[0].get(0).key !== first, 5000)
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
            tryVerify(() => Backend.lanes[0].get(0).key === key, 5000)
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
            tryVerify(() => Backend.lanes[0].get(1).title === c.title, 5000)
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
            tryVerify(() => Backend.lanes[0].get(0).key === next, 5000)
            const path = [from]
            for (let i = 0; i < 250 && path[path.length - 1] > was + 0.5; ++i) {
                wait(4)
                path.push(tile.mapToItem(top, 0, 0).y)
            }
            verify(path.some(y => y < from - 0.5 && y > was + 0.5), "the card below slides up: " + path)
            for (let i = 1; i < path.length; ++i)
                verify(path[i] <= path[i - 1] + 0.01, "it only goes up: " + path)
            fuzzyCompare(path[path.length - 1], was, 0.5)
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
            tryVerify(() => Backend.lanes[0].get(0).key === key, 5000)
            const moved = Nav.pick("tile:" + second)
            tryVerify(() => Nav.pick("tile:" + key) !== null, 5000)
            const tile = Nav.pick("tile:" + key)
            const mid = moved.mapToItem(top, 0, 0).y
            const lands = was + tile.height + list.spacing
            verify(mid < lands - 1, "the card below slides, it does not step: at " + mid + " heading for " + lands)
            verify(tile.enter < 1, "the new card eases in")
            tryVerify(() => Math.abs(moved.mapToItem(top, 0, 0).y - lands) < 0.5, 5000)
            tryVerify(() => tile.enter === 1, 5000)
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
            tryVerify(() => Nav.pick("tile:" + key).card.title.indexOf("edited outside") > 0, 5000)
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
            const frames = Math.ceil((ms || 700) / 16)
            tryVerify(() => top.frames.length > frames, 20000, "frames filmed: " + frames)
            top.filming = null
            top.frames.push(tiles(lists))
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

        function rest(shown, key) {
            return shown.map(x => x.key).filter(k => k !== key)
        }

        function test_kind_title_grows_its_card_smoothly_and_no_other() {
            const r = inPlace(c => c.title = "Short", x => x.title === "Short")
            const short = Nav.pick("tile:" + r.key).height
            const fr = film([r.s.list], () => edit(r.key, c => c.title = "A much longer title from outside that wraps over two lines of the tile for certain"))
            verify(row(0, r.key).title.indexOf("much longer") > 0)
            smooth(fr)
            fixed(fr, [r.s.shown[0].key])
            tall(fr, rest(r.s.shown, r.key))
            verify(Nav.pick("tile:" + r.key).height > short + 10, "two lines stand taller than one")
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
            tall(fr, rest(r.s.shown, key))
        }

        function child(item, name) {
            if (!item)
                return null
            if (item.objectName === name)
                return item
            for (const c of item.children) {
                const found = child(c, name)
                if (found)
                    return found
            }
            return null
        }

        function tall(fr, keys) {
            for (const k of keys) {
                const hs = fr.filter(f => f[k]).map(f => f[k].h)
                for (const h of hs)
                    verify(Math.abs(h - hs[0]) < 0.01, k + " kept its height: " + hs[0] + " then " + h)
            }
        }

        function work(key, state) {
            edit(key, c => {
                if (state)
                    Fx.HANDLING[c.key] = { state: state, on: state === "waiting" ? "noor" : null, at: Backend.impl.stamp() }
                else
                    delete Fx.HANDLING[c.key]
            })
            tryVerify(() => row(0, key).handling === (state || ""), 5000)
            wait(30)
        }

        function footed(variant, w, h, argv) {
            make(argv, w, h)
            if (variant !== "wide")
                compare(Nav.cls, variant)
            const list = listOf(variant, 0)
            const shown = onScreen(list)
            const at = shown.findIndex((x, i) => i + 1 < shown.length && !row(0, x.key).handling)
            verify(at >= 0, "a card with no status")
            const key = shown[at].key
            const tile = Nav.pick("tile:" + key)
            const next = Nav.pick("tile:" + shown[at + 1].key)
            const status = child(tile, "card-status")
            verify(status, "the tile has a status footer")
            const height = tile.height
            const below = next.mapToItem(top, 0, 0).y
            verify(!status.visible, "no footer without a status")
            for (const state of ["working", "waiting", ""]) {
                work(key, state)
                compare(tile.height, height + (state.length ? CardShape.strip : 0), variant + " " + (state || "none") + ": the card is as tall as what it holds")
                tryVerify(() => Math.abs(next.mapToItem(top, 0, 0).y - below - (state.length ? CardShape.strip : 0)) < 0.5, 2000, variant + " " + (state || "none") + ": the card below follows")
                compare(status.visible, state.length > 0)
                if (!state.length)
                    continue
                verify(status.x >= 0 && status.y >= 0 && status.x + status.width <= tile.width + 0.01 && status.y + status.height <= tile.height + 0.01, "the footer lies inside the card")
                verify(status.y + status.height >= tile.height - 2.01, "the footer sits on the card's bottom edge")
                const text = child(status, "handling-text")
                verify(text && text.text.length > 0)
                verify(text.width >= text.implicitWidth - 0.5, "the status text is not cut: " + text.width + " of " + text.implicitWidth)
                const p = text.mapToItem(tile, 0, 0)
                verify(p.y >= status.y - 0.5 && p.y + text.height <= tile.height + 0.5, "the status text lies on the footer")
                compare(text.text, state === "waiting" ? "waiting on @noor" : "working on it")
            }
        }

        function test_status_footer_grows_the_wide_card() { footed("wide", 2560, 1440, []) }
        function test_status_footer_grows_the_medium_card() { footed("medium", 1032, 1376, ["touch=1"]) }
        function test_status_footer_grows_the_narrow_card() { footed("narrow", 393, 852, ["touch=1"]) }

        function test_status_footer_eases_and_nothing_jumps_wide() { eased(["wide", 2560, 1440, []]) }
        function test_status_footer_eases_and_nothing_jumps_medium() { eased(["medium", 1032, 1376, ["touch=1"]]) }
        function test_status_footer_eases_and_nothing_jumps_narrow() { eased(["narrow", 393, 852, ["touch=1"]]) }

        function eased(v) {
            make(v[3], v[1], v[2])
            const list = listOf(v[0], 0)
            const shown = onScreen(list)
            const key = shown.find(x => !row(0, x.key).handling).key
            wait(400)
            const status = child(Nav.pick("tile:" + key), "card-status")
            const fades = []
            const fr = film([list], () => {
                edit(key, c => Fx.HANDLING[c.key] = { state: "working", on: null, at: Backend.impl.stamp() })
                for (let n = 0; n < 10; ++n) {
                    wait(16)
                    fades.push(status.shown)
                }
            })
            compare(status.shown, 1)
            verify(fades.some(x => x > 0.01 && x < 0.99), v[0] + ": the footer eases in: " + fades.join(" "))
            const over = shown.slice(0, shown.findIndex(x => x.key === key) + 1).map(x => x.key)
            smooth(fr)
            fixed(fr, over)
            tall(fr, rest(shown, key))
            const back = film([list], () => edit(key, c => delete Fx.HANDLING[c.key]))
            compare(status.shown, 0)
            compare(status.visible, false)
            smooth(back)
            fixed(back, over)
            tall(back, rest(shown, key))
        }

        function test_status_shimmer_sweeps_out_of_step() {
            make([], 2560, 1440)
            const list = listOf("wide", 0)
            const shown = onScreen(list)
            work(shown[0].key, "working")
            edit(shown[1].key, c => Fx.HANDLING[c.key] = { state: "working", on: null, at: Backend.impl.stamp() })
            tryVerify(() => row(0, shown[1].key).handling === "working", 5000)
            const a = child(Nav.pick("tile:" + shown[0].key), "handling-text")
            const b = child(Nav.pick("tile:" + shown[1].key), "handling-text")
            verify(a.text === b.text)
            verify(Math.abs(a.at - b.at) > 0.05, "two cards aren't in step: " + a.at + " and " + b.at)
            verify(a.band >= a.implicitWidth / 3 - 0.5, "the band is a third of the text wide")
            verify(a.period !== b.period, "each card has its own pace")
            Theme.still = false
            const first = a.at
            tryVerify(() => Math.abs(a.at - first) > 0.05, 5000, "the band sweeps")
            const seen = []
            for (let n = 0; n < 6; ++n) {
                seen.push(a.centre)
                wait(20)
            }
            for (let n = 1; n < seen.length; ++n)
                verify(Math.abs(seen[n] - seen[n - 1]) < a.band, "the band glides: " + seen.join(" "))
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

        function threadRows(item, out) {
            if (item.model !== undefined && item.indent !== undefined)
                out.push(item)
            else
                for (const c of item.children || [])
                    threadRows(c, out)
            return out
        }

        function test_kind_change_while_a_card_is_open() {
            make([], 1600, 800)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card && Backend.card.key === "BUG-12", 5000)
            const detail = Nav.pick("detail:scroll")
            tryVerify(() => detail.contentHeight > detail.height + 200, 5000)
            detail.contentY = (detail.contentHeight - detail.height) / 2
            const top = r => r.mapToItem(detail, 0, 0).y
            const rows = threadRows(detail, [])
            const first = rows.findIndex(r => top(r) + r.height > 0)
            const key = first > 0 || first === 0 && top(rows[0]) <= 0 ? rows[first].model.key : ""
            const spot = () => key.length ? top(threadRows(detail, []).find(r => r.model.key === key)) : -detail.contentY
            const y = spot()
            const list = listOf("wide", 0)
            const fr = film([list], () => {
                edit("BUG-12", c => c.comments.push({ id: 9901, parent: null, who: "noor", agent: true, at: Backend.impl.stamp(), body: "From **outside**", internal: false, reactions: [], attachments: [] }))
                edit(Backend.lanes[0].get(1).key, c => c.title = "Edited outside while a card is open")
            })
            tryVerify(() => Backend.thread.count > 0 && Backend.cardData.comments.some(m => m.body === "From **outside**"), 5000)
            verify(Math.abs(spot() - y) < 1, "what is being read stays where it is: " + y + " then " + spot())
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
            tall(fr, rest(shown, key))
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
