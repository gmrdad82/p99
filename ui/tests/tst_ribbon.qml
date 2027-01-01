import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 2560
    height: 1440

    Component { id: appComponent; App {} }

    property var filming: null
    FrameAnimation { running: top.filming !== null; onTriggered: top.filming() }

    TestCase {
        name: "Ribbon"
        when: windowShown

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
        }

        function cleanup() {
            if (Carry.active)
                Carry.cancel()
            Backend.picked = []
            Theme.touch = false
            Theme.still = true
            Nav.oneLane = false
        }

        function initTestCase() {
            Theme.still = true
        }

        function make(argv, w, h) {
            wait(0)
            Nav.composing = false
            Nav.sheet = ""
            Nav.view = "board"
            Nav.oneLane = false
            Nav.lane = 2
            Nav.page = 0
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(argv || []), width: w, height: h })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            Backend.picked = []
            const words = ["new", "planned", "in-progress", "validating", "releasing", "done"]
            const none = ((argv || []).find(x => x.indexOf("empty=") === 0) || "empty=").slice(6).split(",")
            tryVerify(() => words.every((x, i) => none.indexOf(x) >= 0 ? Backend.lanes[i].count === 0 : Backend.lanes[i].count > 0), 5000, "the lanes are filled")
            wait(50)
            return app
        }

        function frames(n) {
            let left = n
            top.filming = () => left--
            tryVerify(() => left <= 0, 10000, n + " frames")
            top.filming = null
        }

        function keys(lane) {
            const out = []
            for (let i = 0; i < Backend.lanes[lane].count; ++i)
                out.push(Backend.lanes[lane].get(i).key)
            return out
        }

        function lane(i) {
            const it = Nav.pick("lane:" + Nav.cls + ":" + i)
            verify(it, "lane " + i)
            return it
        }

        function edge(item) {
            return item.mapToItem(top, 0, 0).x
        }

        function centre(item, fx, fy) {
            return item.mapToItem(top, item.width * (fx === undefined ? 0.5 : fx), item.height * (fy === undefined ? 0.5 : fy))
        }

        function tile(key) {
            tryVerify(() => !!Nav.pick("tile:" + key), 5000, "tile " + key)
            return Nav.pick("tile:" + key)
        }

        function drag(from, to) {
            mousePress(top, from.x, from.y)
            for (let i = 1; i <= 12; ++i)
                mouseMove(top, from.x + (to.x - from.x) * i / 12, from.y + (to.y - from.y) * i / 12, 0, Qt.LeftButton)
        }

        function test_an_empty_lane_is_a_narrow_ribbon_and_the_next_lane_sits_right_after_it() {
            make(["empty=releasing"], 2560, 1440)
            compare(Nav.cls, "wide")
            compare(Backend.lanes[4].count, 0)
            const board = Nav.pick("board:wide")
            const thin = lane(4)
            verify(thin.ribbon)
            compare(thin.fold, 1)
            compare(thin.width, 40)
            compare(thin.height, lane(3).height)
            compare(thin.radius, lane(3).radius)
            compare(String(thin.color), String(lane(3).color))
            compare(Math.round(edge(lane(5)) - edge(thin)), 40 + Theme.gapMedium)
            const full = 360
            for (const i of [0, 1, 2, 3, 5])
                fuzzyCompare(lane(i).width, full, 0.01)
            verify(edge(lane(5)) + lane(5).width < edge(board) + board.width - 200, "blank space stays after the last lane")
            const name = findChild(thin, "ribbon-name")
            const count = findChild(thin, "ribbon-count")
            const rib = findChild(thin, "lane-ribbon")
            verify(rib.visible && rib.opacity === 1)
            compare(name.text, "Releasing")
            compare(name.rotation, 90)
            verify(!name.truncated)
            const a = name.mapToItem(thin, 0, 0)
            const b = name.mapToItem(thin, name.width, name.height)
            verify(Math.min(a.x, b.x) >= 0 && Math.max(a.x, b.x) <= 40, "the name stays inside the ribbon: " + a.x + " " + b.x)
            verify(b.y - a.y > Math.abs(b.x - a.x), "the name runs down the ribbon")
            verify(b.y > a.y, "top to bottom")
            compare(count.text, "0")
            const c = count.mapToItem(thin, 0, 0)
            verify(c.x >= 0 && c.x + count.width <= 40 && c.y + count.height <= a.y, "the count sits above the name")
            compare(thin.Accessible.name, "Releasing, 0 cards")
            compare(thin.Accessible.role, Accessible.Grouping)
            compare(lane(3).Accessible.name, "Validating, " + Backend.lanes[3].count + " cards")
            compare(findChild(lane(3), "lane-ribbon").visible, false)
        }

        function test_a_ribbon_is_44_wide_on_a_touch_screen() {
            make(["empty=releasing", "touch=1"], 2560, 1440)
            compare(lane(4).width, 44)
            compare(Math.round(edge(lane(5)) - edge(lane(4))), 44 + Theme.gapMedium)
        }

        function test_three_empty_lanes_leave_their_room_to_the_others() {
            make(["empty=planned,validating,releasing"], 1600, 1000)
            const board = Nav.pick("board:wide")
            const full = 360
            for (const i of [1, 3, 4])
                compare(lane(i).width, 40)
            for (const i of [0, 2, 5])
                fuzzyCompare(lane(i).width, full, 0.01)
            compare(Math.round(edge(lane(5)) - edge(lane(3))), 2 * (40 + Theme.gapMedium))
            compare(board.contentWidth <= board.width + 0.5, true)
        }

        function test_a_lane_alone_is_360_wide_and_never_wider_data() {
            return [
                { tag: "large", w: 2560, h: 1440, full: 360 },
                { tag: "desktop", w: 1920, h: 1080, full: 360 },
                { tag: "his window", w: 1428, h: 1257, full: 360 },
                { tag: "small desktop", w: 1200, h: 800, full: 360 },
                { tag: "tablet", w: 1095, h: 1166, full: 300 },
                { tag: "small tablet", w: 760, h: 1000, full: 300 }
            ]
        }

        function test_a_lane_alone_is_360_wide_and_never_wider(d) {
            make(["empty=planned,in-progress,validating,releasing,done"], d.w, d.h)
            const app = Nav.cls === "wide" ? Nav.pick("board:wide") : Nav.pick("board:pages")
            verify(app)
            verify(!lane(0).ribbon)
            compare(lane(0).width, d.full)
            if (Nav.cls === "wide") {
                Nav.lane = 0
                Nav.oneLane = true
                compare(lane(0).width, d.full, "one lane alone")
                Nav.oneLane = false
            }
        }

        function test_lanes_share_the_room_between_260_and_360_and_scroll_at_300_data() {
            return [
                { tag: "his screen", w: 1950, h: 1150, empty: "", scrolls: false },
                { tag: "a full hd window", w: 1920, h: 1080, empty: "", scrolls: false },
                { tag: "too narrow for six", w: 1860, h: 1080, empty: "", scrolls: true },
                { tag: "laptop", w: 1440, h: 900, empty: "", scrolls: true },
                { tag: "three ribbons", w: 1500, h: 900, empty: "new,planned,releasing", scrolls: false },
                { tag: "largest", w: 2560, h: 1440, empty: "", scrolls: false }
            ]
        }

        function test_lanes_share_the_room_between_260_and_360_and_scroll_at_300(d) {
            make(d.empty.length ? ["empty=" + d.empty] : [], d.w, d.h)
            const board = Nav.pick("board:wide")
            const thin = d.empty.length ? d.empty.split(",").length : 0
            const each = Math.floor((board.width - 5 * Theme.gapMedium - thin * Theme.ribbon) / (6 - thin))
            const want = d.w >= 2560 ? 360 : each >= 260 ? Math.min(360, each) : 300
            for (let i = 0; i < 6; ++i)
                fuzzyCompare(lane(i).width, lane(i).ribbon ? Theme.ribbon : want, 0.01, "lane " + i)
            compare(board.contentWidth > board.width + 0.5, d.scrolls, board.contentWidth + " in " + board.width)
            compare(want === 300, d.scrolls)
        }

        function test_a_carried_card_never_moves_the_lanes_under_it() {
            make(["empty=planned,releasing"], 1950, 1150)
            const before = [0, 1, 2, 3, 4, 5].map(i => edge(lane(i)))
            const wide = lane(0).width
            const from = centre(tile(Backend.lanes[0].get(0).key), 0.5, 0.2)
            drag(from, Qt.point(from.x + 60, from.y + 30))
            tryVerify(() => Carry.active, 5000)
            wait(100)
            for (let i = 0; i < 6; ++i) {
                fuzzyCompare(edge(lane(i)), before[i], 0.5, "lane " + i)
                verify(lane(i).ribbon || Math.abs(lane(i).width - wide) < 0.01)
            }
            keyClick(Qt.Key_Escape)
            mouseRelease(top, from.x + 60, from.y + 30)
            tryVerify(() => !Carry.active, 5000)
        }

        function named(root, name) {
            const it = findChild(root, name)
            return it && it.visible ? it : null
        }

        function test_only_new_offers_a_plus_and_it_stays_on_its_ribbon() {
            make([], 1950, 1150)
            for (let i = 0; i < 6; ++i)
                compare(!!named(lane(i), "lane-plus"), i === 0, "lane " + i)
            mouseClick(named(lane(0), "lane-plus"))
            verify(Nav.composing)
            Nav.composing = false
        }

        function test_the_plus_stays_on_new_when_it_is_a_ribbon() {
            make(["empty=new"], 1950, 1150)
            verify(lane(0).ribbon)
            const add = named(lane(0), "ribbon-plus")
            verify(add)
            mouseClick(add)
            verify(Nav.composing)
            Nav.composing = false
        }

        function test_validating_and_done_keep_their_own_mark_filter() {
            make([], 1950, 1150)
            for (let i = 0; i < 6; ++i)
                compare(!!named(lane(i), "lane-marks"), i === 3 || i === 5, "lane " + i)
            const all = [0, 1, 2, 3, 4, 5].map(i => Backend.lanes[i].count)
            const only = (i, m) => { for (let n = 0; n < Backend.lanes[i].count; ++n) if (Backend.lanes[i].get(n).mark !== m) return false; return true }
            Backend.setLaneMark(3, "check")
            tryVerify(() => only(3, "check") && Backend.lanes[3].count < all[3], 5000)
            compare(Backend.mark, "", "the board's own filter is not touched")
            for (const i of [0, 1, 2, 4, 5])
                compare(Backend.lanes[i].count, all[i], "lane " + i + " keeps every card")
            Backend.setLaneMark(5, "cross")
            tryVerify(() => only(5, "cross"), 5000)
            compare(Backend.laneMarks[3], "check")
            verify(!lane(3).ribbon && !lane(5).ribbon, "a lane under its own filter never folds away")
            Backend.setLaneMark(3, "")
            Backend.setLaneMark(5, "")
            tryVerify(() => [0, 1, 2, 3, 4, 5].every(i => Backend.lanes[i].count === all[i]), 5000)
            Backend.setLaneMark(0, "check")
            compare(Backend.laneMarks[0], "", "only Validating and Done have one")
        }

        function test_f_turns_the_marks_of_the_lane_the_chosen_card_is_in() {
            const app = make([], 1950, 1150)
            app.forceActiveFocus()
            Nav.selected = Backend.lanes[3].get(0).key
            keyClick(Qt.Key_F)
            compare(Backend.laneMarks[3], "check")
            compare(Backend.mark, "")
            keyClick(Qt.Key_F)
            compare(Backend.laneMarks[3], "cross")
            Backend.setLaneMark(3, "")
            Nav.selected = ""
            keyClick(Qt.Key_F)
            compare(Backend.mark, "check", "with no card chosen it is the whole board's filter")
            Backend.setMark("")
        }

        function test_a_phone_on_its_side_has_ribbons_and_fixed_columns_data() {
            return [
                { tag: "samsung", w: 915, h: 412 },
                { tag: "iphone", w: 852, h: 393 }
            ]
        }

        function test_a_phone_on_its_side_has_ribbons_and_fixed_columns(d) {
            const app = make(["empty=planned,releasing", "touch=1"], d.w, d.h)
            compare(Nav.cls, "medium")
            for (const i of [0, 2, 3, 5])
                compare(lane(i).width, 244)
            for (const i of [1, 4]) {
                verify(lane(i).ribbon)
                compare(lane(i).width, 44)
            }
            app.width = 412
            app.height = 915
            tryCompare(Nav, "cls", "narrow")
            app.width = d.w
            app.height = d.h
            tryCompare(Nav, "cls", "medium")
            tryVerify(() => lane(1).ribbon && lane(1).width === 44 && lane(0).width === 244, 5000)
        }

        function shownLanes(pages) {
            let out = ""
            for (let i = 0; i < 6; ++i) {
                const a = edge(lane(i))
                const seen = Math.min(edge(pages) + pages.width, a + lane(i).width) - Math.max(edge(pages), a)
                out += seen >= lane(i).width / 4 ? "1" : "0"
            }
            return out
        }

        function markedTabs() {
            let out = ""
            for (let i = 0; i < 6; ++i)
                out += Nav.pick("lanetab:medium:" + i).selected ? "1" : "0"
            return out
        }

        function test_every_lane_on_screen_is_marked_at_the_top_data() {
            return [
                { tag: "samsung on its side", w: 900, h: 412, empty: "releasing" },
                { tag: "iphone on its side", w: 852, h: 393, empty: "releasing" },
                { tag: "ipad upright", w: 820, h: 1180, empty: "planned,releasing" },
                { tag: "ipad on its side", w: 1180, h: 820, empty: "" },
                { tag: "large ipad", w: 1032, h: 1376, empty: "" }
            ]
        }

        function test_every_lane_on_screen_is_marked_at_the_top(d) {
            make(["touch=1", "empty=" + d.empty], d.w, d.h)
            compare(Nav.cls, "medium")
            const pages = Nav.pick("board:pages")
            compare(markedTabs(), shownLanes(pages), "at the start")
            for (let x = 0; x <= pages.contentWidth - pages.width; x += 37) {
                pages.contentX = x
                compare(markedTabs(), shownLanes(pages), "at " + x)
            }
            pages.contentX = pages.contentWidth - pages.width
            compare(markedTabs(), shownLanes(pages), "at the end")
            compare(markedTabs()[5], "1")
        }

        function test_three_whole_columns_fit_a_samsung_on_its_side() {
            make(["touch=1"], 851, 412)
            const pages = Nav.pick("board:pages")
            for (const i of [0, 1, 2])
                verify(edge(lane(i)) >= edge(pages) && edge(lane(i)) + lane(i).width <= edge(pages) + pages.width, "column " + i + " is whole")
        }

        function test_an_empty_board_is_six_ribbons() {
            make(["empty=new,planned,in-progress,validating,releasing,done"], 1600, 1000)
            const board = Nav.pick("board:wide")
            tryCompare(Backend, "boardKnown", true, 5000)
            for (let i = 0; i < 6; ++i) {
                tryCompare(lane(i), "width", 40, 5000)
                tryVerify(() => Math.round(edge(lane(i)) - edge(board)) === i * (40 + Theme.gapMedium), 5000)
                compare(lane(i).height, lane(0).height)
                compare(findChild(lane(i), "ribbon-name").text, Backend.laneLabels[i])
            }
            verify(lane(0).height > 600)
            compare(Math.round(board.contentWidth), 6 * 40 + 5 * Theme.gapMedium)
        }

        function test_a_first_card_grows_the_lane_and_losing_the_last_shrinks_it_eased() {
            make(["empty=releasing"], 2560, 1440)
            const board = Nav.pick("board:wide")
            const thin = lane(4)
            const wide5 = 360
            const wide6 = 360
            compare(thin.width, 40)
            Theme.still = false
            const key = keys(3)[0]
            const seen = []
            top.filming = () => { if (thin.fold > 0) seen.push(thin.width) }
            Backend.move(key, "releasing", 0)
            compare(keys(4), [key])
            tryVerify(() => thin.fold === 0, 10000)
            top.filming = null
            verify(seen.some(w => w > 41 && w < wide6 - 1), "the width passes between the two: " + seen)
            for (let i = 1; i < seen.length; ++i)
                verify(seen[i] >= seen[i - 1] - 0.01, "it only grows: " + seen)
            for (let i = 0; i < 6; ++i)
                fuzzyCompare(lane(i).width, wide6, 0.01)
            const rib = findChild(thin, "lane-ribbon")
            verify(!rib.visible)
            const mid = []
            top.filming = () => {
                if (thin.fold > 0.05 && thin.fold < 0.95)
                    mid.push({ fold: thin.fold, opacity: rib.opacity, shown: rib.visible, others: [0, 1, 2, 3, 5].map(k => lane(k).width) })
            }
            Backend.move(key, "validating", 0)
            compare(keys(4).length, 0)
            tryVerify(() => thin.fold === 1, 10000)
            top.filming = null
            verify(mid.length > 1, "the fold passes through the middle")
            for (const m of mid) {
                fuzzyCompare(m.opacity, m.fold, 0.001)
                verify(m.shown)
                compare(m.others, [360, 360, 360, 360, 360], "the other lanes hold still")
            }
            compare(thin.width, 40)
            for (const i of [0, 1, 2, 3, 5])
                fuzzyCompare(lane(i).width, wide5, 0.01)
        }

        function thumbs(item, out) {
            if (item.objectName === "thumb")
                out.push(item)
            for (const c of item.children || [])
                thumbs(c, out)
            return out
        }

        function tiles(item, out) {
            if (item.natural !== undefined && item.settled !== undefined && item.visible && item.key.length && !item.ghost)
                out.push(item)
            for (const c of item.children || [])
                tiles(c, out)
            return out
        }

        function covered(i) {
            const l = tiles(lane(i), []).sort((a, b) => a.y - b.y)
            const bad = []
            for (let k = 0; k < l.length; ++k) {
                if (Math.abs(l[k].height - l[k].natural) > 0.5)
                    bad.push(l[k].key + " is " + l[k].height + " high and needs " + l[k].natural)
                if (k && Math.abs(l[k].y - l[k - 1].y - l[k - 1].height - 8) > 0.5)
                    bad.push(l[k].key + " starts at " + l[k].y + ", " + l[k - 1].key + " ends at " + (l[k - 1].y + l[k - 1].height))
            }
            return bad.join("\n")
        }

        function test_cards_that_arrive_while_a_lane_opens_never_cover_each_other_data() {
            const out = []
            for (const f of [{ name: "desktop", w: 1428, h: 1257, argv: [] }, { name: "tablet", w: 1032, h: 1376, argv: ["touch=1"] }, { name: "phone on its side", w: 852, h: 393, argv: ["touch=1"] }])
                for (const gap of [0, 16, 60, 150])
                    out.push({ tag: f.name + " " + gap, face: f, gap: gap })
            return out
        }

        function test_cards_that_arrive_while_a_lane_opens_never_cover_each_other(d) {
            make(["empty=planned"].concat(d.face.argv), d.face.w, d.face.h)
            const long = "Bootstrapping the second take of the shop: the full specification and all of the sheets"
            const take = Backend.lanes[3].count ? keys(3).concat(keys(2), keys(0)).slice(0, 4) : keys(0).slice(0, 4)
            for (let i = 0; i < 6; ++i)
                for (let k = 0; k < Backend.lanes[i].count; ++k)
                    if (take.indexOf(Backend.lanes[i].get(k).key) >= 0)
                        Backend.lanes[i].setProperty(k, "title", long)
            const rows = []
            for (let i = 0; i < 6; ++i)
                for (let k = 0; k < Backend.lanes[i].count; ++k)
                    if (take.indexOf(Backend.lanes[i].get(k).key) >= 0)
                        rows.push(JSON.parse(JSON.stringify(Backend.lanes[i].get(k))))
            Theme.still = false
            for (const r of rows) {
                r.key = "x" + r.key
                Backend.lanes[1].insert(0, r)
                if (d.gap)
                    wait(d.gap)
            }
            tryVerify(() => lane(1).fold === 0, 5000)
            wait(700)
            verify(tiles(lane(1), []).length > 1)
            compare(covered(1), "")
        }

        function strays() {
            const bad = []
            for (let i = 0; i < 6; ++i) {
                const want = keys(i)
                for (const t of tiles(lane(i), []))
                    if (want.indexOf(t.key) < 0 || t.opacity < 0.999)
                        bad.push(i + ":" + t.key + " at " + t.opacity.toFixed(2))
            }
            return bad
        }

        function fill() {
            const some = [0, 1, 2, 3, 4, 5].find(i => Backend.lanes[i].count > 0)
            for (const i of [0, 3, 5]) {
                const base = JSON.parse(JSON.stringify(Backend.lanes[some].get(0)))
                for (let n = 0; n < 40; ++n)
                    Backend.lanes[i].append(Object.assign({}, base, { key: "fill/" + i + "-" + n, cardKey: "TSK-9" + i + n, title: "One more card on a full lane, with a title of two whole lines " + n }))
            }
        }

        function test_a_filter_leaves_no_other_card_behind_data() {
            const out = []
            for (const f of [{ name: "desktop", w: 1428, h: 1257, argv: [] }, { name: "tablet", w: 1032, h: 1376, argv: ["touch=1"] }, { name: "phone on its side", w: 852, h: 393, argv: ["touch=1"] }])
                for (const act of ["project", "mark", "kind", "all"])
                    out.push({ tag: f.name + " " + act, w: f.w, h: f.h, argv: f.argv, act: act })
            return out
        }

        function test_a_filter_leaves_no_other_card_behind(d) {
            make(d.argv, d.w, d.h)
            Theme.still = false
            const acts = {
                project: () => Backend.selectProject(Backend.projects.get(0).name),
                mark: () => Backend.setMark("check"),
                kind: () => Backend.setKind("bug"),
                all: () => { Backend.setMark(""); Backend.setKind(""); Backend.selectProject("") }
            }
            for (const name in acts) {
                if (name !== d.act) {
                    acts[name]()
                    frames(12)
                    continue
                }
                fill()
                frames(38)
                const rev = Backend.boardRev
                acts[name]()
                tryVerify(() => Backend.boardRev !== rev, 5000)
                wait(0)
                compare(strays().join("\n"), "", "at once after " + name)
                frames(44)
                compare(strays().join("\n"), "", "later after " + name)
                for (let i = 0; i < 6; ++i)
                    compare(covered(i), "", name)
                break
            }
        }

        function test_a_card_that_leaves_never_stays_half_faded_data() {
            const out = []
            for (const f of [{ name: "desktop", w: 1428, h: 1257, argv: [] }, { name: "phone", w: 393, h: 852, argv: ["touch=1"] }])
                for (const gap of [0, 20, 90, 180])
                    out.push({ tag: f.name + " " + gap, w: f.w, h: f.h, argv: f.argv, gap: gap })
            return out
        }

        function test_a_card_that_leaves_never_stays_half_faded(d) {
            const app = make(d.argv, d.w, d.h)
            Nav.lane = 0
            wait(50)
            Theme.still = false
            fill()
            frames(38)
            const model = Backend.lanes[0]
            const list = Nav.pick("lanelist:" + Nav.cls + ":0")
            verify(list)
            const gap = () => { if (d.gap) frames(Math.ceil(d.gap / 16)); else wait(0) }
            for (let i = 0; i < 6; ++i) {
                model.remove(1, 2)
                gap()
                model.insert(1, Object.assign(JSON.parse(JSON.stringify(model.get(0))), { key: "late/" + i, cardKey: "BUG-8" + i }))
                gap()
            }
            Backend.loadBoard()
            gap()
            Backend.setKind("bug")
            frames(57)
            const want = keys(0)
            const bad = tiles(list, []).filter(t => want.indexOf(t.key) < 0 || t.opacity < 0.999).map(t => t.key + " at " + t.opacity.toFixed(2))
            compare(bad.join("\n"), "")
            Backend.setKind("")
        }

        function test_a_scroll_bar_shows_only_where_there_is_something_to_scroll() {
            const app = make(["empty=planned"], 2560, 1440)
            for (const t of thumbs(app, [])) {
                const bar = t.parent
                bar.active = true
                wait(0)
                if (bar.size >= 1)
                    tryCompare(t, "opacity", 0, 5000)
                else
                    tryCompare(t, "opacity", 1, 5000)
            }
            const list = Nav.pick("lanelist:wide:1")
            verify(list.contentHeight < list.height)
        }

        function test_a_card_dragged_over_a_ribbon_opens_it_and_drops_into_it() {
            make(["empty=releasing"], 2560, 1440)
            const thin = lane(4)
            const key = keys(3)[0]
            const from = centre(tile(key))
            const to = thin.mapToItem(top, 20, 300)
            drag(from, to)
            verify(Carry.active)
            compare(Carry.targetLane, 4)
            verify(thin.target)
            verify(thin.border.width > 0, "it lights like a lane")
            compare(thin.fold, 0)
            verify(thin.width > Theme.lanePage, "it opens under the card: " + thin.width)
            const at = thin.mapFromItem(top, to.x, to.y)
            verify(at.x >= 0 && at.x <= thin.width, "the pointer is still over it")
            mouseRelease(top, to.x, to.y)
            verify(!Carry.active)
            compare(keys(4), [key])
            compare(thin.fold, 0)
            verify(!thin.ribbon)
        }

        function test_a_lane_keeps_its_width_while_its_last_card_is_carried_out() {
            make(["empty=releasing"], 2560, 1440)
            const key = keys(3)[0]
            Backend.move(key, "releasing", 0)
            const home = lane(4)
            compare(home.fold, 0)
            const was = home.width
            const list = Nav.pick("lanelist:wide:4")
            tryVerify(() => list.itemAtIndex(0) && list.itemAtIndex(0).key === key, 5000)
            const from = centre(list.itemAtIndex(0))
            const to = centre(lane(2), 0.5, 0.5)
            drag(from, to)
            verify(Carry.active)
            compare(Carry.key, key)
            compare(Carry.targetLane, 2)
            compare(home.fold, 0)
            compare(home.width, was)
            mouseRelease(top, to.x, to.y)
            tryVerify(() => keys(4).length === 0, 5000)
            tryCompare(home, "fold", 1, 5000)
            compare(home.width, 40)
        }

        function test_a_filter_that_empties_a_lane_folds_it() {
            make([], 2560, 1440)
            for (let i = 0; i < 6; ++i)
                verify(Backend.lanes[i].count > 0, "lane " + i + " starts with cards")
            const kinds = ["bug", "feature", "improvement", "question", "task"]
            let pick = null
            for (const k of kinds) {
                Backend.setKind(k)
                wait(20)
                const none = []
                for (let i = 0; i < 6; ++i)
                    if (Math.max(Backend.lanes[i].count, Backend.laneTotals[i] || 0) === 0)
                        none.push(i)
                if (none.length && none.length < 6) {
                    pick = none
                    break
                }
            }
            verify(pick, "one kind empties a lane of the sample board")
            for (let i = 0; i < 6; ++i) {
                compare(lane(i).ribbon, pick.indexOf(i) >= 0)
                if (pick.indexOf(i) >= 0) {
                    compare(lane(i).width, 40)
                    compare(findChild(lane(i), "ribbon-count").text, "0")
                }
            }
            Backend.setKind("")
            wait(20)
            for (let i = 0; i < 6; ++i)
                compare(lane(i).fold, 0)
        }

        function test_one_lane_alone_is_never_a_ribbon() {
            make(["empty=releasing"], 2560, 1440)
            const board = Nav.pick("board:wide")
            Nav.lane = 4
            Nav.oneLane = true
            const only = lane(4)
            compare(only.fold, 0)
            compare(only.width, 360)
            Nav.oneLane = false
            compare(only.width, 40)
        }

        function test_a_tap_on_the_done_ribbon_opens_its_period() {
            make(["empty=done"], 2560, 1440)
            const done = lane(5)
            compare(done.width, 40)
            const pick = findChild(done, "lane-period")
            mouseClick(done, 20, 400)
            tryVerify(() => pick.popup.visible, 5000)
            compare(done.fold, 0)
            verify(done.width > Theme.lanePage)
            pick.popup.close()
            tryVerify(() => !pick.popup.visible, 5000)
            compare(done.fold, 1)
            compare(done.width, 40)
            mouseClick(lane(4), 20, 400)
            compare(lane(4).fold, 0)
        }

        function test_on_a_tablet_ribbons_pull_the_next_lanes_closer() {
            make(["empty=planned,releasing", "touch=1"], 1032, 1376)
            compare(Nav.cls, "medium")
            const pages = Nav.pick("board:pages")
            compare(pages.perPage, 3)
            const page = pages.width / 3
            compare(lane(1).width, 44)
            compare(lane(4).width, 44)
            for (const i of [0, 2, 3, 5])
                fuzzyCompare(lane(i).width, page - Theme.gap, 0.01)
            compare(Math.round(edge(lane(2)) - edge(lane(1))), 44 + Theme.gap)
            fuzzyCompare(edge(lane(3)) - edge(lane(2)), page, 0.01)
            verify(edge(lane(3)) < edge(pages) + pages.width && edge(lane(3)) + lane(3).width > edge(pages) + pages.width, "the fourth lane starts on the page")
            for (const i of [0, 1, 2])
                verify(Nav.pick("lanetab:medium:" + i).selected, "tab " + i)
            compare(markedTabs(), shownLanes(pages))
            compare(pages.last, 3)
            Nav.page = 5
            tryVerify(() => Math.abs(pages.contentX - (pages.contentWidth - pages.width)) < 0.5, 5000)
            for (const i of [3, 4, 5])
                verify(Nav.pick("lanetab:medium:" + i).selected, "tab " + i)
            compare(markedTabs(), shownLanes(pages))
            fuzzyCompare(edge(lane(5)) + lane(5).width + Theme.gap / 2, edge(pages) + pages.width, 0.01)
        }

        function test_on_a_tablet_a_ribbon_takes_a_long_press_drop_and_grows() {
            make(["empty=planned", "touch=1"], 1032, 1376)
            const pages = Nav.pick("board:pages")
            const thin = lane(1)
            compare(thin.width, 44)
            const key = keys(0)[0]
            const from = centre(tile(key))
            const t = touchEvent(top)
            t.press(0, top, from.x, from.y).commit()
            wait(Carry.hold + 150)
            verify(Carry.active)
            const to = thin.mapToItem(top, 22, 300)
            for (let i = 1; i <= 10; ++i) {
                t.move(0, top, from.x + (to.x - from.x) * i / 10, from.y + (to.y - from.y) * i / 10).commit()
                wait(16)
            }
            compare(Carry.targetLane, 1)
            compare(thin.fold, 0)
            t.release(0, top, to.x, to.y).commit()
            wait(30)
            compare(keys(1), [key])
            fuzzyCompare(thin.width, pages.width / 3 - Theme.gap, 0.01)
        }

        function test_on_a_tablet_the_ribbon_grows_and_shrinks_eased() {
            make(["empty=planned", "touch=1"], 1032, 1376)
            const pages = Nav.pick("board:pages")
            const thin = lane(1)
            const full = pages.width / 3 - Theme.gap
            Theme.still = false
            const key = keys(0)[0]
            let mid = false
            top.filming = () => { if (thin.width > 45 && thin.width < full - 1) mid = true }
            Backend.move(key, "planned", 0)
            tryVerify(() => thin.fold === 0, 10000)
            top.filming = null
            verify(mid, "the width passes between the two")
            fuzzyCompare(thin.width, full, 0.01)
            Backend.move(key, "new", 0)
            tryVerify(() => thin.fold === 1, 5000)
            compare(thin.width, 44)
        }

        function test_a_phone_held_upright_shows_the_lanes_as_it_does_on_its_side() {
            const app = make(["empty=releasing", "touch=1"], 393, 852)
            compare(Nav.cls, "narrow")
            const pages = Nav.pick("board:pages")
            const box = i => Nav.pick("lane:narrow:" + i)
            Nav.page = 0
            tryVerify(() => pages.contentX === 0 && box(4).fold === 1, 5000)
            const wide = box(0).width
            verify(wide < pages.width * 0.9, "the next lane shows beside the first")
            compare(box(4).width, 44, "an empty lane is a thin strip")
            const lit = () => [0, 1, 2, 3, 4, 5].filter(i => Nav.pick("lanetab:narrow:" + i).selected)
            const tabs = Nav.pick("lanetabs:narrow")
            const whole = i => { const c = Nav.pick("lanetab:narrow:" + i); const x = c.mapToItem(tabs, 0, 0).x; return x >= -0.5 && x + c.width <= tabs.width + 0.5 }
            tryCompare({ get now() { return lit().join() } }, "now", "0,1")
            for (let i = 0; i < 6; ++i)
                verify(!Nav.pick("lanetab:narrow:" + i).filled, "the tabs look as they do on its side")
            verify(whole(0) && whole(1))
            Nav.page = 5
            tryVerify(() => Math.abs(pages.contentX + pages.width - pages.contentWidth) < 1, 5000)
            compare(lit().join(), "3,4,5", "a part of Validating shows too")
            tryVerify(() => whole(4) && whole(5), 3000, "the tabs of the lanes at the end are in view")
            app.width = 852
            app.height = 393
            tryCompare(Nav, "cls", "medium")
            tryVerify(() => Nav.pick("lane:medium:0") && Nav.pick("lane:medium:0").width === wide, 5000, "the lanes are as wide on the side")
        }

        function test_on_a_phone_held_upright_a_pull_down_reads_the_board_again() {
            make(["touch=1"], 393, 852)
            Nav.page = 2
            const list = Nav.pick("lanelist:narrow:2")
            compare(list.boundsBehavior, Flickable.DragOverBounds)
            const at = list.mapToItem(top, list.width / 2, 40)
            const before = Backend.impl.synced
            const t = touchEvent(top)
            t.press(0, top, at.x, at.y).commit()
            for (let i = 1; i <= 20; ++i) {
                wait(16)
                t.move(0, top, at.x, at.y + i * 16).commit()
            }
            tryVerify(() => list.pulled, 2000)
            t.release(0, top, at.x, at.y + 320).commit()
            tryVerify(() => !list.pulled && Backend.impl.synced > before, 5000)
        }
    }
}
