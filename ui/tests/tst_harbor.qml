import QtQuick
import QtTest
import P99
import "../qml/P99/FixtureData.js" as Fx

Item {
    id: top
    width: 2560
    height: 1440

    Component { id: appComponent; App {} }

    TestCase {
        name: "Harbor"
        when: windowShown

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
        }

        function initTestCase() {
            Theme.still = true
        }

        function cleanup() {
            if (Carry.active)
                Carry.cancel()
            Backend.picked = []
            Theme.touch = false
            Theme.still = true
            Theme.mode = "light"
        }

        function make(argv, w, h) {
            wait(0)
            Nav.composing = false
            Nav.sheet = ""
            Nav.view = "board"
            Nav.lane = 0
            Nav.page = 0
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "busy=1"].concat(argv || []), width: w, height: h })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 3000)
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 3000)
            Backend.picked = []
            wait(50)
            return app
        }

        function named(root, name, out) {
            out = out || []
            if (!root)
                return out
            if (root.objectName === name)
                out.push(root)
            for (const c of root.children || [])
                named(c, name, out)
            return out
        }

        function one(root, name) {
            return named(root, name)[0] || null
        }

        function keys(lane) {
            const out = []
            for (let i = 0; i < Backend.lanes[lane].count; ++i)
                out.push(Backend.lanes[lane].get(i).key)
            return out
        }

        function tile(key) {
            tryVerify(() => Nav.pick("tile:" + key) !== null, 2000, key)
            return Nav.pick("tile:" + key)
        }

        function handle(key, state) {
            if (state.length)
                Fx.HANDLING[key] = { state: state, on: state === "waiting" ? "noor" : null, at: Backend.impl.stamp() }
            else
                delete Fx.HANDLING[key]
            Backend.impl.emit({ event: "board-changed", space: "juniper" })
        }

        function row(key) {
            const at = Backend.findCard(key)
            return at ? Backend.lanes[at.lane].get(at.index) : null
        }

        function tiles() {
            const out = []
            for (let lane = 0; lane < 6; ++lane)
                for (const k of keys(lane))
                    if (Nav.pick("tile:" + k))
                        out.push(Nav.pick("tile:" + k))
            return out
        }

        function test_a_status_that_arrives_while_a_card_is_carried_moves_nothing_and_the_drop_lands_data() {
            return [{ tag: "eased", still: false }, { tag: "still", still: true }]
        }

        function test_a_status_that_arrives_while_a_card_is_carried_moves_nothing_and_the_drop_lands(d) {
            make([], 1950, 1150)
            Theme.still = d.still
            const lane = keys(1)
            const key = lane[0]
            const under = lane[2]
            const from = tile(key).mapToItem(top, 60, 60)
            const to = tile(under).mapToItem(top, 60, tile(under).height * 0.8)
            mousePress(top, from.x, from.y)
            for (let i = 1; i <= 10; ++i)
                mouseMove(top, from.x + (to.x - from.x) * i / 10, from.y + (to.y - from.y) * i / 10, 0, Qt.LeftButton)
            verify(Carry.active)
            const places = () => lane.map(k => Nav.pick("tile:" + k)).map(t => [t.mapToItem(top, 0, 0).y, t.height].join())
            const before = places()
            const aim = [Carry.targetLane, Carry.targetIndex]
            for (const state of ["working", "waiting", ""]) {
                handle(under, state)
                tryCompare(row(under), "handling", state, 2000)
                for (let i = 0; i < 20; ++i) {
                    wait(16)
                    compare(places(), before)
                    compare([Carry.targetLane, Carry.targetIndex], aim)
                }
            }
            handle(key, "working")
            tryCompare(row(key), "handling", "working", 2000)
            verify(Carry.active, "the carried card stays in the hand")
            mouseRelease(top, to.x, to.y)
            compare(keys(1)[2], key)
            compare(row(key).handling, "working", "a drop never takes the status off")
            handle(key, "")
        }

        function test_a_status_that_arrives_while_a_lane_scrolls_never_turns_it_back_data() {
            return [{ tag: "wide", w: 1950, h: 900, args: ["cards=300"] }, { tag: "phone", w: 390, h: 844, args: ["cards=300", "touch=1"] }]
        }

        function test_a_status_that_arrives_while_a_lane_scrolls_never_turns_it_back(d) {
            make(d.args, d.w, d.h)
            Theme.still = false
            const list = Nav.pick("lanelist:" + Nav.cls + ":0")
            verify(list && list.contentHeight > list.height * 2)
            list.flick(0, -1800)
            wait(40)
            const key = keys(0)[2]
            const tall = tile(key).height
            let last = list.contentY
            for (let i = 0; i < 30; ++i) {
                if (i === 5)
                    handle(key, "working")
                if (i === 18)
                    handle(key, "")
                wait(16)
                verify(list.contentY >= last - 0.5, "it went back from " + last + " to " + list.contentY)
                last = list.contentY
                const t = Nav.pick("tile:" + key)
                if (t)
                    compare(t.height, tall)
            }
            list.cancelFlick()
        }

        function test_agent_marks_stay_clear_of_the_status_strip_at_every_text_size_data() {
            const out = []
            for (const [name, w, h, touch] of [["wide", 1950, 1150, 0], ["half", 975, 1150, 0], ["tablet", 1032, 1376, 1], ["phone", 390, 844, 1], ["phone on its side", 844, 390, 1]])
                for (const text of [0.8, 1, 1.3, 1.6, 2])
                    out.push({ tag: name + " " + text, w: w, h: h, touch: touch, text: text })
            return out
        }

        function test_agent_marks_stay_clear_of_the_status_strip_at_every_text_size(d) {
            make(["touch=" + d.touch, "text=" + d.text], d.w, d.h)
            Theme.textScale = d.text
            Nav.lane = 2
            wait(60)
            const t = tile("BUG-12")
            const strip = one(t, "card-status-strip")
            const badges = named(t, "face-badge").filter(b => b.visible && b.active)
            verify(badges.length > 0)
            for (const b of badges) {
                const foot = b.mapToItem(t, 0, b.height).y
                verify(foot <= strip.mapToItem(t, 0, 0).y - 1, "mark ends at " + foot + ", the strip starts at " + strip.mapToItem(t, 0, 0).y)
            }
            const all = tiles().filter(x => x.visible)
            for (const x of all)
                compare(x.height, t.height, x.key)
        }

        function test_nothing_stands_under_a_notch_or_a_home_bar_data() {
            return [
                { tag: "phone on its side", w: 844, h: 390, safe: [0, 59, 21, 59], text: 0.8 },
                { tag: "phone on its side, usual text", w: 844, h: 390, safe: [0, 59, 21, 59], text: 1 },
                { tag: "phone on its side, large text", w: 844, h: 390, safe: [0, 59, 21, 59], text: 1.6 },
                { tag: "phone", w: 390, h: 844, safe: [59, 0, 34, 0], text: 1 },
                { tag: "tablet", w: 1032, h: 1376, safe: [24, 0, 20, 0], text: 1 },
                { tag: "tablet on its side", w: 1376, h: 1032, safe: [24, 0, 20, 0], text: 1 }
            ]
        }

        function inside(app, item, d, what) {
            verify(item && item.visible, what)
            const a = item.mapToItem(app, 0, 0)
            const b = item.mapToItem(app, item.width, item.height)
            verify(a.x >= d.safe[3] - 0.5 && b.x <= d.w - d.safe[1] + 0.5, what + " from " + a.x + " to " + b.x)
            verify(a.y >= d.safe[0] - 0.5 && b.y <= d.h - d.safe[2] + 0.5, what + " from " + a.y + " down to " + b.y)
        }

        function test_nothing_stands_under_a_notch_or_a_home_bar(d) {
            const app = make(["touch=1", "text=" + d.text, "safe=" + d.safe.join(",")], d.w, d.h)
            Theme.textScale = d.text
            wait(60)
            for (const name of ["top:pick", "top:kinds", "top:seek", "top:search", "top:new", "ntitle:space", "ntitle:pick", "ntitle:filters", "ntitle:search", "ntitle:me", "tab:board", "tab:me", "fab"])
                if (Nav.pick(name))
                    inside(app, Nav.pick(name), d, name)
            Backend.picked = ["TSK-39", "BUG-31"]
            wait(30)
            inside(app, Nav.pick("select-bar"), d, "select-bar")
            Backend.picked = []
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Nav.pick("detail:reply") !== null, 2000)
            wait(60)
            for (const name of ["detail:close", "detail:more", "detail:reply", "detail:send"])
                inside(app, Nav.pick(name), d, name)
            const box = Nav.pick("detail:reply")
            const foot = box.mapToItem(app, 0, box.height).y
            verify(d.h - d.safe[2] - foot >= Theme.gapMedium - 0.5, "the comment box has air under it: " + (d.h - d.safe[2] - foot))
            Nav.close()
        }

        function test_look_text_project_and_space_change_with_a_card_and_a_menu_open() {
            const app = make(["theme=light"], 1950, 1150)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12", 2000)
            Nav.replyText = "half a thought"
            Nav.sheet = "manage"
            const paper = Qt.colorEqual(Theme.panel, "#ffffff")
            verify(paper)
            for (const [mode, text] of [["dark", 1.6], ["light", 2], ["dark", 1]]) {
                Theme.mode = mode
                Theme.textScale = text
                wait(60)
                compare(Nav.sheet, "manage")
                compare(Nav.openKey, "BUG-12")
                compare(Nav.replyText, "half a thought")
                const all = tiles().filter(x => x.visible)
                verify(all.length > 0)
                compare(all.every(x => x.height === all[0].height), true)
                if (Nav.cls !== "narrow") {
                    const field = Nav.pick("top:search")
                    const bar = field.parent.parent
                    verify(field.mapToItem(bar, 0, field.height).y <= bar.slim - 1, "the bar grows with its text")
                }
            }
            Nav.sheet = ""
            Backend.setLaneMark(3, "check")
            tryVerify(() => keys(3).length > 0 && keys(3).every(k => row(k).mark === "check"), 1000)
            Backend.selectProject("Checkout")
            tryVerify(() => tiles().length > 0 && [0, 1, 2, 3, 4, 5].every(l => keys(l).every(k => row(k).project === "Checkout")), 2000)
            compare(Backend.laneMarks[3], "check", "a lane's own filter outlives the project")
            Backend.selectProject("")
            app.forceActiveFocus()
            Nav.close()
            keyClick(Qt.Key_W)
            keyClick(Qt.Key_2)
            tryCompare(Backend, "space", "studio", 2000)
            compare(Backend.laneMarks[3], "", "another space starts with every mark")
            keyClick(Qt.Key_W)
            keyClick(Qt.Key_1)
            tryCompare(Backend, "space", "juniper", 2000)
            Nav.replyText = ""
        }

        function test_offline_a_moved_card_carries_the_cloud_until_it_is_sent() {
            make([], 1950, 1150)
            const key = keys(1)[1]
            Backend.impl.setOffline(true)
            tryVerify(() => Backend.offline, 1000)
            Backend.move(key, "in-progress", 0)
            tryVerify(() => row(key) && row(key).queued && Backend.findCard(key).lane === 2, 2000)
            tryVerify(() => one(tile(key), "card-cloud").visible, 1000)
            verify(one(tile(key), "card-people").visible)
            Backend.impl.setOffline(false)
            tryVerify(() => !row(key).queued && !one(tile(key), "card-cloud").visible, 2000)
            compare(Backend.findCard(key).lane, 2)
        }

        function test_large_text_cuts_no_row_of_the_card_menu_and_no_button_of_the_bar_data() {
            return [
                { tag: "wide", w: 1950, h: 1150, touch: 0 },
                { tag: "half", w: 975, h: 1150, touch: 0 },
                { tag: "tablet", w: 1032, h: 1376, touch: 1 },
                { tag: "tablet on its side", w: 1376, h: 1032, touch: 1 }
            ]
        }

        function test_large_text_cuts_no_row_of_the_card_menu_and_no_button_of_the_bar(d) {
            const app = make(["touch=" + d.touch, "text=1.6"], d.w, d.h)
            Theme.textScale = 1.6
            wait(60)
            Backend.picked = ["TSK-39", "BUG-31"]
            wait(60)
            const bar = Nav.pick("select-bar")
            const clear = Nav.pick("select:clear")
            const end = clear.mapToItem(bar, clear.width, 0).x
            verify(end <= bar.width + 0.5, "Clear ends at " + end + " in " + bar.width)
            Backend.picked = []
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Nav.pick("detail:more") !== null, 2000)
            Nav.pick("detail:more").clicked()
            tryCompare(Nav, "sheet", "manage", 1000)
            wait(60)
            const cut = []
            const walk = i => {
                if (!i.visible)
                    return
                if (i.truncated === true)
                    cut.push(i.text)
                for (const c of i.children)
                    walk(c)
            }
            const panel = named(app, "sheet:panel").find(p => p.opacity > 0)
            verify(panel)
            walk(panel)
            compare(cut, [])
            Nav.sheet = ""
            Nav.close()
        }

        function test_the_slash_finds_the_search_field_on_a_short_window() {
            const app = make(["touch=1", "text=1", "safe=0,59,21,59"], 844, 390)
            Theme.textScale = 1
            wait(60)
            verify(Nav.pick("top:search") === null && Nav.pick("top:seek") !== null)
            app.forceActiveFocus()
            keyClick(Qt.Key_Slash)
            tryVerify(() => Nav.view === "search" && Nav.pick("top:search") !== null && Nav.pick("top:search").activeFocus, 1000)
            Nav.view = "board"
            tryVerify(() => Nav.pick("top:seek") !== null, 1000)
            mouseClick(Nav.pick("top:seek"))
            tryVerify(() => Nav.view === "search" && Nav.pick("top:search").activeFocus, 1000)
            Nav.view = "board"
        }

        function test_a_short_window_with_large_text_keeps_the_phone_header_to_one_row() {
            make(["touch=1", "text=1.6"], 844, 390)
            Theme.textScale = 1.6
            wait(60)
            compare(Nav.cls, "narrow")
            const space = Nav.pick("ntitle:space")
            const pick = Nav.pick("ntitle:pick")
            const middle = i => i.mapToItem(top, 0, i.height / 2).y
            verify(Math.abs(middle(space) - middle(pick)) < 1)
            verify(space.mapToItem(top, space.width, 0).x <= pick.mapToItem(top, 0, 0).x + 0.5)
            verify(pick.mapToItem(top, pick.width, 0).x <= Nav.pick("ntitle:filters").mapToItem(top, 0, 0).x)
            mouseClick(pick)
            verify(Nav.projectSheet)
            Nav.projectSheet = false
        }
    }
}
