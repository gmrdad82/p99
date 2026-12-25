import QtQuick
import QtTest
import QtQuick.Controls.Basic
import P99
import "../qml/P99/FixtureData.js" as Fx

Item {
    id: top
    width: 2560
    height: 1440

    Component { id: appComponent; App {} }

    TestCase {
        name: "Waiting"
        when: windowShown

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
        }

        readonly property var faces: [
            { tag: "wide", w: 1440, h: 900, args: [], columns: 4 },
            { tag: "large", w: 2560, h: 1440, args: [], columns: 6 },
            { tag: "medium", w: 1032, h: 1376, args: ["touch=1"], columns: 3 },
            { tag: "narrow portrait", w: 393, h: 852, args: ["touch=1"], columns: 1 },
            { tag: "narrow landscape", w: 852, h: 393, args: ["touch=1"], columns: 2 },
            { tag: "small landscape", w: 667, h: 375, args: ["touch=1"], columns: 2 }
        ]

        function initTestCase() { Theme.still = true }

        function cleanup() {
            Theme.still = true
            Theme.touch = false
            Theme.mode = "light"
            Nav.sheet = ""
            Nav.view = "board"
        }

        function make(argv, w, h) {
            wait(0)
            Nav.composing = false
            Nav.sheet = ""
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(argv || []), width: w || 1440, height: h || 900 })
            verify(app)
            Theme.touch = (argv || []).indexOf("touch=1") >= 0
            tryVerify(() => Backend.ready && app.started, 5000)
            tryVerify(() => Backend.waiting.count > 0, 5000)
            Nav.go("waiting")
            tryVerify(() => cards().length > 0, 5000)
            app.forceActiveFocus()
            return app
        }

        function list() { return Nav.pick("waiting:list") }

        function cards() {
            const l = list()
            if (!l)
                return []
            return Array.from(l.contentItem.children).filter(c => c.visible && c.togglePin !== undefined && c.card)
        }

        function named(root, name) {
            if (root.objectName === name)
                return root
            for (const c of root.children || []) {
                const hit = named(c, name)
                if (hit)
                    return hit
            }
            return null
        }

        function keys() {
            const out = []
            for (let i = 0; i < Backend.waiting.count; ++i)
                out.push(Backend.waiting.get(i).cardKey)
            return out
        }

        function rowOf(key) {
            const at = keys().indexOf(key)
            return at < 0 ? null : Backend.waiting.get(at)
        }

        function show(key) {
            list().positionViewAtIndex(keys().indexOf(key), GridView.Center)
            tryVerify(() => Nav.pick("waiting:row:" + key) !== null, 5000, key)
            wait(0)
        }

        function tap(name) {
            const item = Nav.pick(name)
            verify(item, name)
            wait(20)
            const p = item.mapToItem(top, item.width / 2, item.height / 2)
            mouseClick(top, p.x, p.y)
        }

        function press(key, what) {
            const name = "wait:" + key + ":" + what
            show(key)
            tryVerify(() => Nav.pick(name) !== null, 5000, name)
            waitForItemPolished(list())
            tap(name)
        }

        function apart(where) {
            waitForItemPolished(list())
            const l = list()
            const owner = c => l.itemAtIndex(keysFull().indexOf(c.card.key))
            const strays = () => cards().filter(c => owner(c) !== c && owner(c) !== null || keysFull().indexOf(c.card.key) < 0)
            const moving = () => cards().some(c => c.opacity !== 1 || named(c, "waiting-card").opacity !== 1 || named(c, "waiting-card").scale !== 1)
            for (let t = 0; t < 100 && (strays().length || moving()); ++t)
                wait(20)
            compare(strays().map(c => c.card.key), [], where + ": no card is left behind")
            const all = cards().filter(c => owner(c) === c)
            const drawn = all.filter(c => c.y + c.height > l.contentY && c.y < l.contentY + l.height)
            verify(drawn.length > 0, where)
            for (let i = 0; i < all.length; ++i) {
                compare(all[i].opacity, 1, where)
                const tile = named(all[i], "waiting-card")
                compare(tile.opacity, 1, where + " " + all[i].cardKey)
                compare(tile.scale, 1, where + " " + all[i].cardKey)
                for (let j = i + 1; j < all.length; ++j) {
                    const a = all[i], b = all[j]
                    const over = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
                    verify(!over, where + ": " + a.cardKey + " covers " + b.cardKey)
                }
            }
        }

        function gridded(where) {
            const l = list()
            for (const c of cards()) {
                const at = keysFull().indexOf(c.card.key)
                const n = Math.floor(l.width / l.cellWidth)
                if (Math.abs(c.x - (at % n) * l.cellWidth) > 0.5)
                    return false
                const first = l.itemAtIndex(at)
                if (first !== c)
                    return false
            }
            return true
        }

        function keysFull() {
            const out = []
            for (let i = 0; i < Backend.waiting.count; ++i)
                out.push(Backend.waiting.get(i).key)
            return out
        }

        function inBothLooks() {
            const out = []
            for (const face of faces)
                for (const mode of ["light", "dark"])
                    out.push(Object.assign({}, face, { tag: face.tag + " " + mode, mode: mode }))
            return out
        }

        function test_the_cards_fill_a_grid_of_equal_board_cards_data() { return inBothLooks() }
        function test_the_cards_fill_a_grid_of_equal_board_cards(d) {
            make(d.args.concat(["theme=" + d.mode]), d.w, d.h)
            const l = list()
            const page = Nav.pick("waiting:page")
            compare(page.columns, d.columns)
            apart(d.tag)
            tryVerify(() => gridded(d.tag), 5000, "left to right, then down")
            const all = cards()
            for (const c of all)
                compare(c.height, all[0].height, c.cardKey + " has the one height")
            const right = Math.max.apply(null, all.map(c => l.x + c.x + c.width))
            verify(page.width - page.side - right <= d.columns, "the cards reach the right edge: " + right + " of " + page.width)
            compare(Math.min.apply(null, all.map(c => l.x + c.x)), page.side)
            for (let i = 0; i < Backend.waiting.count; ++i) {
                const key = Backend.waiting.get(i).cardKey
                show(key)
                const c = Nav.pick("waiting:row:" + key)
                const tile = named(c, "waiting-card")
                const strip = named(c, "waiting-strip")
                const people = named(c, "card-people")
                verify(people.y + people.height <= strip.y, key + ": the strip covers no avatar")
                verify(Math.abs(strip.y + strip.height + tile.line - tile.height) < 0.5)
                const info = Backend.spaceInfo(c.card.space)
                verify(Qt.colorEqual(named(c, "card-edge").color, Theme.spaceEdge(info.tint)), key + " wears its space's colour")
                verify(Qt.colorEqual(named(c, "kind-stripe").color, Theme.kind(c.card.kind)))
                verify(named(c, "card-label").visible, key + " names its project")
                const why = named(c, "waiting-why")
                verify(why.text.length > 0)
                verify(c.reason === "ask" || !why.truncated, key + ": " + why.text + " in " + why.width)
                const tools = named(c, "waiting-tools")
                verify(!Theme.touch || tools.height >= 44 && tools.pitch >= 44, "44 px to touch")
            }
        }

        function test_validating_cards_carry_the_marks_and_drop_and_the_others_seen() {
            make([])
            for (const key of keys()) {
                show(key)
                const r = rowOf(key)
                const marks = r.reason === "check"
                for (const id of ["check", "cross", "drop"])
                    compare(Nav.pick("wait:" + key + ":" + id) !== null, marks, key + " " + id)
                compare(Nav.pick("wait:" + key + ":seen") !== null, !marks && !r.pinned, key)
                compare(Nav.pick("wait:" + key + ":unpin") !== null, !marks && r.pinned, key)
            }
        }

        function test_the_strip_says_why_in_the_words_of_the_web() {
            make([])
            const says = { "FTR-14": "Validating", "ASK-8": "mentioned you", "BUG-24": "replied to you" }
            for (const key in says) {
                show(key)
                compare(Nav.pick("why:" + key).text, says[key])
            }
            const due = n => Backend.whyWaits({ reason: "due", lane: "planned", due: new Date(Date.parse(Backend.today) + n * 86400000).toISOString().slice(0, 10) })
            compare(due(0), "due today")
            compare(due(1), "due tomorrow")
            compare(due(-1), "due yesterday")
        }

        function test_a_role_from_the_window_before_is_forgotten() {
            make(["viewer=1"]).destroy()
            wait(0)
            make([])
            tryVerify(() => Backend.myRole("studio").length > 0, 5000)
            verify(Backend.canWrite("studio"))
            show("BUG-7")
            tryVerify(() => Nav.pick("wait:BUG-7:check") !== null, 5000)
        }

        function test_a_viewer_sees_no_marks() {
            make(["viewer=1"])
            tryVerify(() => !Backend.canWrite("juniper"), 5000)
            show("FTR-14")
            for (const id of ["check", "cross", "drop"])
                verify(!Nav.pick("wait:FTR-14:" + id), id)
            verify(Nav.pick("wait:FTR-14:seen"))
        }

        function kept(space, key) { return Backend.impl.state.cards.find(c => c.space === space && c.key === key) }

        function undo() {
            tryVerify(() => Nav.pick("toast:action") !== null, 5000)
            waitForItemPolished(Nav.pick("toast:action").parent)
            tap("toast:action")
        }

        function test_check_takes_the_card_off_at_once_and_undo_brings_it_back_data() { return faces }
        function test_check_takes_the_card_off_at_once_and_undo_brings_it_back(d) {
            make(d.args, d.w, d.h)
            const was = keys()
            press("FTR-14", "check")
            compare(rowOf("FTR-14"), null, "gone at once")
            compare(Nav.openKey, "", "the card stays closed")
            tryCompare(kept("juniper", "FTR-14"), "mark", "check")
            compare(kept("juniper", "FTR-14").lane, "validating")
            Backend.loadWaiting()
            wait(50)
            compare(rowOf("FTR-14"), null, "and stays gone")
            apart("FTR-14 gone")
            undo()
            tryVerify(() => rowOf("FTR-14") !== null, 5000)
            tryVerify(() => !kept("juniper", "FTR-14").mark, 5000)
            Backend.loadWaiting()
            wait(50)
            compare(keys(), was, "back where it was")
        }

        function test_cross_asks_why_then_takes_off_the_card_it_was_pressed_on_data() { return faces }
        function test_cross_asks_why_then_takes_off_the_card_it_was_pressed_on(d) {
            make(d.args, d.w, d.h)
            const was = keys()
            press("BUG-7", "cross")
            compare(Nav.sheet, "cross")
            compare(Nav.openKey, "", "the card stays closed")
            verify(rowOf("BUG-7"), "it waits until the reason is saved")
            tryVerify(() => Nav.pick("cross:why") !== null, 5000)
            Nav.pick("cross:why").text = "It still sends twice."
            tap("cross:save")
            compare(Nav.sheet, "")
            compare(rowOf("BUG-7"), null)
            tryVerify(() => kept("studio", "BUG-7").mark === "cross" && kept("studio", "BUG-7").markNote === "It still sends twice.", 5000)
            undo()
            tryVerify(() => rowOf("BUG-7") !== null, 5000)
            tryVerify(() => !kept("studio", "BUG-7").mark, 5000)
            compare(keys(), was)
            press("FTR-14", "cross")
            tryVerify(() => Nav.pick("cross:why") !== null, 5000)
            compare(Nav.pick("cross:why").text, "", "the next card starts empty")
            Nav.sheet = ""
        }

        function test_drop_asks_why_and_closes_the_card_data() { return faces }
        function test_drop_asks_why_and_closes_the_card(d) {
            make(d.args, d.w, d.h)
            press("BUG-7", "drop")
            compare(Nav.sheet, "drop")
            compare(Nav.openKey, "")
            compare(kept("studio", "BUG-7").lane, "validating", "nothing moves before the reason")
            tryVerify(() => Nav.pick("drop:why") !== null, 5000)
            Nav.pick("drop:why").text = "Not needed any more."
            tap("drop:save")
            compare(Nav.sheet, "")
            compare(rowOf("BUG-7"), null)
            tryVerify(() => kept("studio", "BUG-7").lane === "done" && kept("studio", "BUG-7").mark === "cross", 5000)
            compare(kept("studio", "BUG-7").markNote, "Not needed any more.")
            apart("BUG-7 gone")
        }

        function test_a_pinned_card_stays_when_it_is_marked() {
            make([])
            Backend.pin("juniper", "FTR-14", true)
            tryVerify(() => rowOf("FTR-14").pinned, 5000)
            compare(keys().slice(0, 2), ["TSK-41", "FTR-14"], "the oldest pin first")
            press("FTR-14", "check")
            wait(50)
            verify(rowOf("FTR-14"))
            compare(rowOf("FTR-14").reason, "pinned")
            compare(rowOf("FTR-14").mark, "check")
            tryVerify(() => Nav.pick("wait:FTR-14:unpin") !== null, 5000)
            undo()
            tryVerify(() => rowOf("FTR-14").reason === "check", 5000)
        }

        function test_an_answer_in_flight_never_brings_a_marked_card_back() {
            make([])
            show("FTR-14")
            Backend.impl.held = ["waiting"]
            Backend.loadWaiting()
            press("FTR-14", "check")
            compare(rowOf("FTR-14"), null)
            Backend.impl.release()
            wait(50)
            compare(rowOf("FTR-14"), null)
        }

        function test_seen_takes_the_card_off_and_undo_brings_it_back_data() { return faces }
        function test_seen_takes_the_card_off_and_undo_brings_it_back(d) {
            make(d.args, d.w, d.h)
            for (const key of ["ASK-8", "FTR-17", "BUG-12", "TSK-5"]) {
                const was = keys()
                press(key, "seen")
                compare(Nav.openKey, "")
                tryVerify(() => rowOf(key) === null, 5000, key)
                apart(key + " gone")
                undo()
                tryVerify(() => rowOf(key) !== null, 5000, key)
                compare(keys(), was, "back where it was")
            }
            press("TSK-41", "unpin")
            tryVerify(() => rowOf("TSK-41") !== null && !rowOf("TSK-41").pinned, 5000)
        }

        function test_undo_over_a_card_never_presses_the_card_under_it() {
            make(["touch=1"], 852, 393)
            press("BUG-12", "seen")
            tryVerify(() => Nav.pick("toast:action") !== null, 5000)
            const undo = Nav.pick("toast:action")
            waitForItemPolished(undo.parent)
            const at = undo.mapToItem(top, undo.width / 2, undo.height / 2)
            show("BUG-7")
            tryVerify(() => Nav.pick("wait:BUG-7:check") !== null, 5000)
            const under = Nav.pick("wait:BUG-7:check").mapToItem(top, 0, 0)
            list().contentY += under.y - at.y
            wait(20)
            mouseClick(top, at.x, at.y)
            tryVerify(() => rowOf("BUG-12") !== null, 5000)
            compare(Nav.openKey, "")
            compare(Nav.sheet, "")
            for (const key of keys())
                compare(rowOf(key).mark, key === "BUG-24" ? "cross" : "", key)
        }

        function test_oldest_first_by_default_and_the_switch_is_kept_apart_from_the_comments() {
            make([])
            verify(!Backend.waitingNewest)
            const times = () => {
                const out = []
                for (let i = 0; i < Backend.waiting.count; ++i) {
                    const r = Backend.waiting.get(i)
                    if (!r.pinned)
                        out.push(Date.parse(r.waitsAt) || (r.reason === "due" && r.due ? Date.parse(r.due) - 86400000 : 0) || Date.parse(r.lastAt) || 0)
                }
                return out
            }
            const rises = a => a.every((t, i) => i === 0 || a[i - 1] <= t)
            verify(rises(times()), times().join(","))
            compare(keys()[0], "TSK-41", "pinned first")
            const comments = Backend.newestFirst
            compare(findText(Nav.pick("waiting:order")), "Oldest first")
            tap("waiting:order")
            verify(Backend.waitingNewest)
            compare(findText(Nav.pick("waiting:order")), "Newest first")
            verify(rises(times().reverse()), times().join(","))
            compare(keys()[0], "TSK-41")
            compare(Backend.newestFirst, comments)
            tryVerify(() => Backend.impl.state.settings.waiting === "newest", 5000)
            Backend.waitingNewest = false
            Backend.reread()
            tryVerify(() => Backend.waitingNewest, 5000, "read back from the settings")
            tryVerify(() => Backend.waiting.count > 0, 5000)
            verify(rises(times().reverse()))
        }

        function test_the_time_it_began_to_wait_orders_before_the_last_change() {
            make([])
            for (const w of Backend.impl.state.waiting) {
                if (w.key === "ASK-8")
                    w.at = "2020-01-01T00:00:00Z"
                if (w.key === "FTR-17")
                    w.at = "2020-01-02T00:00:00Z"
                if (w.key === "TSK-5")
                    w.at = "2020-01-03T00:00:00Z"
            }
            Backend.loadWaiting()
            tryVerify(() => rowOf("ASK-8").waitsAt.length > 0, 5000)
            compare(keys().slice(0, 3), ["TSK-41", "ASK-8", "FTR-17"], "an ask goes by its time like the rest")
            Backend.setWaitingNewest(true)
            compare(keys().slice(-2), ["FTR-17", "ASK-8"])
        }

        function findText(item) {
            for (const c of item.children)
                if (c.text)
                    return c.text
            return ""
        }

        function test_the_arrows_walk_the_grid_both_ways() {
            make([])
            const page = Nav.pick("waiting:page")
            const at = () => page.indexOf(page.chosen)
            keyClick(Qt.Key_Down)
            compare(at(), 0)
            keyClick(Qt.Key_Right)
            compare(at(), 1)
            keyClick(Qt.Key_Down)
            compare(at(), 5)
            keyClick(Qt.Key_Down)
            compare(at(), 5, "the last row stays")
            keyClick(Qt.Key_Left)
            compare(at(), 4)
            keyClick(Qt.Key_Up)
            compare(at(), 0)
            keyClick(Qt.Key_J)
            compare(at(), 1)
            keyClick(Qt.Key_K)
            compare(at(), 0)
            keyClick(Qt.Key_Right)
            keyClick(Qt.Key_Right)
            const key = Backend.waiting.get(2).cardKey
            keyClick(Qt.Key_E)
            tryVerify(() => rowOf(key) === null, 5000)
            keyClick(Qt.Key_U)
            tryVerify(() => rowOf(key) !== null, 5000)
            keyClick(Qt.Key_Down)
            keyClick(Qt.Key_Return)
            compare(Nav.openKey, Backend.waiting.get(0).cardKey)
            Nav.close()
        }

        function test_a_tap_opens_the_card_and_an_ask_opens_whole_data() { return faces }
        function test_a_tap_opens_the_card_and_an_ask_opens_whole(d) {
            make(d.args, d.w, d.h)
            show("FTR-17")
            compare(Nav.pick("why:FTR-17").lineCount, 1)
            tap("ask:FTR-17")
            compare(Nav.openKey, "", "the question opens, not the card")
            compare(Nav.sheet, "ask")
            tryVerify(() => Nav.pick("ask:text") !== null, 5000)
            compare(Nav.pick("ask:text").text, rowOf("FTR-17").ask)
            verify(Nav.pick("ask:text").text.indexOf("pay-later") > 0 && !Nav.pick("ask:text").truncated)
            verify(Nav.pick("ask:answer"))
            Nav.sheet = ""
            tryVerify(() => Nav.pick("ask:text") === null, 5000)
            show("BUG-12")
            tap("why:BUG-12")
            compare(Nav.openKey, "BUG-12")
            Nav.close()
        }

        function test_the_card_menu_has_seen_while_it_waits() {
            make([])
            Nav.open("FTR-14", "juniper")
            tryVerify(() => Backend.card && Backend.card.key === "FTR-14", 5000)
            Nav.sheet = "manage"
            tryVerify(() => Nav.pick("manage:seen") !== null, 5000)
            tap("manage:seen")
            tryVerify(() => rowOf("FTR-14") === null, 5000)
            compare(kept("juniper", "FTR-14").lane, "validating")
            compare(kept("juniper", "FTR-14").mark || "", "")
            Nav.close()
        }

        function test_the_reader_at_work_shows_above_the_strip() {
            Fx.HANDLING["FTR-14"] = { state: "working", on: null, at: "2026-10-01T09:00:00Z" }
            make([])
            show("FTR-14")
            delete Fx.HANDLING["FTR-14"]
            const c = Nav.pick("waiting:row:FTR-14")
            const status = named(c, "card-status")
            verify(status.y + status.height <= named(c, "waiting-strip").y + 0.5)
        }

        function test_nothing_waiting_says_so() {
            make([])
            for (const w of keysFull()) {
                const at = w.indexOf("/")
                Backend.pin(w.slice(0, at), w.slice(at + 1), false)
                Backend.dismiss(w.slice(0, at), w.slice(at + 1))
            }
            tryCompare(Backend.waiting, "count", 0)
            verify(!Nav.pick("waiting:order"))
        }

        function many(n) {
            const app = make(["cards=700"])
            const st = Backend.impl.state
            const has = st.waiting.map(w => w.space + "/" + w.key)
            for (const c of st.cards)
                if (st.waiting.length < n && has.indexOf(c.space + "/" + c.key) < 0)
                    st.waiting.push({ space: c.space, key: c.key, reason: "mention", ask: null, pinnedAt: null, dismissed: false })
            Backend.loadWaiting()
            tryVerify(() => Backend.waiting.count === n, 5000, String(Backend.waiting.count))
            return app
        }

        SignalSpy { id: moved; signalName: "rowsMoved" }

        function test_hundreds_stay_virtual_and_turn_at_once() {
            many(400)
            verify(cards().length < 60, cards().length + " cards made for 400")
            Theme.still = false
            const spent = run => {
                const from = Date.now()
                run()
                return Math.max(1, Date.now() - from)
            }
            const yard = () => {
                const rows = []
                for (let i = 0; i < 20000; ++i)
                    rows.push({ key: "k" + (i * 7919) % 20000, at: i })
                rows.sort((x, y) => x.key < y.key ? -1 : 1)
            }
            moved.target = Backend.waiting
            const turns = [true, false, true].map(newest => {
                moved.clear()
                const before = spent(yard)
                const turn = spent(() => Backend.setWaitingNewest(newest))
                verify(moved.count <= 400, moved.count + " moves to turn 400 rows")
                return { turn: turn, yard: Math.max(before, spent(yard)) }
            })
            moved.target = null
            verify(turns.some(t => t.turn < t.yard * 30), "turned in " + JSON.stringify(turns))
            wait(0)
            verify(gridded("turned"), "the turn is at once")
        }

        function test_hundreds_seen_and_resized_and_turned_never_overlap() {
            const app = many(400)
            Theme.still = false
            for (let i = 0; i < 6; ++i) {
                const key = keysFull()[3]
                Backend.seen(key.slice(0, key.indexOf("/")), key.slice(key.indexOf("/") + 1))
                wait(40)
            }
            app.width = 1032
            wait(60)
            app.width = 1440
            Backend.setWaitingNewest(true)
            wait(0)
            verify(gridded("turned"), "the turn is at once")
            tryVerify(() => gridded("settled"), 5000)
            apart("after the rush")
        }

        function test_hundreds_scrolled_away_and_back_and_an_undo_never_overlap() {
            many(400)
            Theme.still = false
            const key = keysFull()[3]
            Backend.seen(key.slice(0, key.indexOf("/")), key.slice(key.indexOf("/") + 1))
            wait(40)
            list().contentY = 4000
            wait(100)
            list().positionViewAtBeginning()
            tryVerify(() => gridded("back at the top"), 5000)
            apart("scrolled back")
            Backend.undoSeen()
            tryVerify(() => gridded("one back"), 5000)
            apart("one back")
        }
    }
}
