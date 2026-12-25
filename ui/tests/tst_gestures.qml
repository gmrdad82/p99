import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 2560
    height: 1440

    Component { id: appComponent; App {} }

    TestCase {
        name: "Gestures"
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
        }

        function initTestCase() {
            Theme.still = true
        }

        function make(argv, w, h) {
            wait(0)
            Nav.composing = false
            Nav.sheet = ""
            Nav.view = "board"
            Nav.lane = 2
            Nav.page = w < 700 ? 2 : 0
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(argv || []), width: w, height: h })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 5000)
            Backend.picked = []
            wait(50)
            return app
        }

        function phone(argv) {
            const app = make(["touch=1"].concat(argv || []), 393, 852)
            compare(Nav.cls, "narrow")
            tryVerify(() => Nav.pick("lanelist:narrow:2") !== null, 5000)
            return app
        }

        function keys(lane) {
            const out = []
            for (let i = 0; i < Backend.lanes[lane].count; ++i)
                out.push(Backend.lanes[lane].get(i).key)
            return out
        }

        function centre(item, fx, fy) {
            return item.mapToItem(top, item.width * (fx === undefined ? 0.5 : fx), item.height * (fy === undefined ? 0.5 : fy))
        }

        function stroke(from, to, steps, pause) {
            const t = touchEvent(top)
            t.press(0, top, from.x, from.y).commit()
            for (let i = 1; i <= steps; ++i) {
                wait(pause)
                t.move(0, top, from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps).commit()
            }
            wait(pause)
            t.release(0, top, to.x, to.y).commit()
            wait(30)
        }

        function holdAt(p) {
            const t = touchEvent(top)
            t.press(0, top, p.x, p.y).commit()
            wait(Carry.hold + 150)
            return t
        }

        function slide(t, from, to, steps) {
            for (let i = 1; i <= steps; ++i) {
                t.move(0, top, from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps).commit()
                wait(16)
            }
        }

        function tile(key) {
            const it = Nav.pick("tile:" + key)
            verify(it, "tile " + key)
            return it
        }

        function test_a_swipe_left_shows_the_next_lane_and_right_the_one_before() {
            phone()
            compare(Nav.page, 2)
            const list = Nav.pick("lanelist:narrow:2")
            const next = Nav.pick("lanelist:narrow:3")
            const strip = Nav.pick("board:pages")
            const first = list.mapToItem(strip, 0, 0).x
            stroke(centre(list, 0.8, 0.5), centre(list, 0.15, 0.52), 8, 16)
            tryCompare(Nav, "page", 3, 5000)
            tryVerify(() => Math.abs(next.mapToItem(strip, 0, 0).x - first) < 1, 5000, "lane 3 settles where lane 2 stood")
            verify(Nav.pick("lanetab:narrow:3").selected)
            stroke(centre(next, 0.2, 0.5), centre(next, 0.85, 0.48), 8, 16)
            tryCompare(Nav, "page", 2, 5000)
        }

        function test_a_slow_short_drag_springs_back_and_a_quick_flick_turns() {
            phone()
            const list = Nav.pick("lanelist:narrow:2")
            const strip = Nav.pick("board:pages")
            stroke(centre(list, 0.6, 0.5), centre(list, 0.4, 0.5), 10, 60)
            tryVerify(() => !strip.moving, 5000)
            compare(Nav.page, 2)
            stroke(centre(list, 0.6, 0.5), centre(list, 0.36, 0.5), 6, 8)
            tryCompare(Nav, "page", 3, 5000)
        }

        function test_scrolling_down_a_lane_never_changes_the_lane() {
            phone(["cards=200"])
            const list = Nav.pick("lanelist:narrow:2")
            verify(list.contentHeight > list.height * 1.5)
            const across = Nav.pick("board:pages").contentX
            stroke(centre(list, 0.5, 0.8), centre(list, 0.56, 0.25), 10, 16)
            tryVerify(() => !list.moving, 4000)
            verify(list.contentY > 100, "contentY " + list.contentY + " strip " + Nav.pick("board:pages").contentX)
            compare(Nav.page, 2)
            const strip = Nav.pick("board:pages")
            compare(strip.contentX, across)
        }

        function test_a_long_press_lifts_a_row_and_drops_it_lower_in_its_lane() {
            phone()
            const before = keys(2)
            verify(before.length >= 4)
            const key = before[0]
            const t = holdAt(centre(tile(key)))
            verify(Carry.active)
            compare(Carry.key, key)
            const third = tile(before[2])
            const to = centre(third, 0.5, 0.8)
            slide(t, centre(tile(key)), to, 10)
            compare(Carry.targetLane, 2)
            compare(Carry.targetIndex, 3)
            t.release(0, top, to.x, to.y).commit()
            wait(30)
            verify(!Carry.active)
            const after = keys(2)
            compare(after[2], key)
            compare(after.length, before.length)
            compare(Backend.picked.length, 0)
        }

        function test_a_carried_row_dropped_on_a_lane_tab_moves_to_the_top_of_that_lane() {
            phone()
            const key = keys(2)[1]
            const t = holdAt(centre(tile(key)))
            verify(Carry.active)
            const tab = Nav.pick("lanetab:narrow:3")
            const to = centre(tab)
            slide(t, centre(tile(key)), to, 10)
            compare(Carry.targetTab, 3)
            tryVerify(() => tab.scale > 1.05, 5000, "the tab grows as a drop target")
            t.release(0, top, to.x, to.y).commit()
            wait(30)
            compare(keys(3)[0], key)
            verify(keys(2).indexOf(key) < 0)
            compare(Nav.page, 2)
        }

        function test_holding_a_carried_row_at_the_edge_slides_to_the_next_lane_to_drop_it_there() {
            phone()
            const key = keys(2)[0]
            const t = holdAt(centre(tile(key)))
            verify(Carry.active)
            const strip = Nav.pick("board:pages")
            const edge = strip.mapToItem(top, strip.width - 8, strip.height * 0.4)
            slide(t, centre(tile(key)), edge, 8)
            compare(Carry.edge, 1)
            tryCompare(Nav, "page", 3, Carry.dwellFor + 1500)
            const there = keys(3)
            verify(there.length >= 2)
            const first = Nav.pick("tile:" + there[0])
            tryVerify(() => first && first.mapToItem(strip, 0, 0).x >= 0 && first.mapToItem(strip, first.width, 0).x <= strip.width && !strip.moving, 5000, "lane 3 slid in")
            const to = centre(first, 0.5, 1.2)
            slide(t, edge, to, 8)
            compare(Carry.targetLane, 3)
            compare(Carry.targetIndex, 1)
            t.release(0, top, to.x, to.y).commit()
            wait(30)
            compare(keys(3)[1], key)
            verify(keys(2).indexOf(key) < 0)
        }

        function test_hold_and_release_selects_a_tap_adds_and_dragging_one_carries_all_in_order() {
            phone()
            const lane = keys(2)
            const a = lane[0], b = lane[2]
            const t = holdAt(centre(tile(a)))
            const p = centre(tile(a))
            t.release(0, top, p.x, p.y).commit()
            wait(30)
            verify(!Carry.active)
            compare(Backend.picked, [a])
            verify(Nav.pick("select-bar"))
            const q = centre(tile(b))
            const tap = touchEvent(top)
            tap.press(0, top, q.x, q.y).commit()
            tap.release(0, top, q.x, q.y).commit()
            wait(30)
            compare(Backend.picked.length, 2)
            compare(Backend.openKey, "")
            const drag = holdAt(centre(tile(b)))
            verify(Carry.active)
            compare(Carry.keys, [a, b])
            const count = Nav.pick("carry:count")
            verify(count, "the ghost shows how many it carries")
            const tab = Nav.pick("lanetab:narrow:3")
            const to = centre(tab)
            slide(drag, centre(tile(b)), to, 10)
            compare(Carry.targetTab, 3)
            drag.release(0, top, to.x, to.y).commit()
            wait(30)
            const there = keys(3)
            compare(there[0], a)
            compare(there[1], b)
            verify(keys(2).indexOf(a) < 0 && keys(2).indexOf(b) < 0)
            compare(Backend.picked.length, 0)
        }

        function test_a_batch_dropped_inside_a_lane_lands_in_order_at_the_line() {
            phone()
            const lane = keys(2)
            Backend.picked = [lane[3], lane[0]]
            const to = centre(tile(lane[1]), 0.5, 0.8)
            const t = holdAt(centre(tile(lane[0])))
            compare(Carry.keys, [lane[0], lane[3]])
            slide(t, centre(tile(lane[0])), to, 8)
            compare(Carry.targetIndex, 2)
            t.release(0, top, to.x, to.y).commit()
            wait(30)
            const after = keys(2)
            compare(after.slice(0, 4), [lane[1], lane[0], lane[3], lane[2]])
        }

        function test_a_viewer_swipes_lanes_but_cannot_lift() {
            phone(["viewer=1"])
            const key = keys(2)[0]
            const t = holdAt(centre(tile(key)))
            verify(!Carry.active)
            const p = centre(tile(key))
            t.release(0, top, p.x, p.y).commit()
            wait(30)
            compare(keys(2)[0], key)
            const list = Nav.pick("lanelist:narrow:2")
            stroke(centre(list, 0.8, 0.5), centre(list, 0.15, 0.5), 8, 16)
            tryCompare(Nav, "page", 3, 5000)
        }

        function test_on_a_tablet_a_long_press_carries_a_card_to_another_lane() {
            make(["touch=1"], 1032, 1376)
            compare(Nav.cls, "medium")
            const key = keys(0)[0]
            const t = holdAt(centre(tile(key)))
            verify(Carry.active)
            const list = Nav.pick("lanelist:medium:1")
            verify(list)
            const to = list.mapToItem(top, list.width / 2, 4)
            slide(t, centre(tile(key)), to, 10)
            compare(Carry.targetLane, 1)
            t.release(0, top, to.x, to.y).commit()
            wait(30)
            compare(keys(1)[0], key)
        }

        function test_on_a_tablet_the_lane_tabs_take_a_drop() {
            make(["touch=1"], 1032, 1376)
            const key = keys(0)[0]
            const t = holdAt(centre(tile(key)))
            const tab = Nav.pick("lanetab:medium:2")
            verify(tab)
            const to = centre(tab)
            slide(t, centre(tile(key)), to, 10)
            compare(Carry.targetTab, 2)
            t.release(0, top, to.x, to.y).commit()
            wait(30)
            compare(keys(2)[0], key)
        }

        function test_on_a_tablet_holding_a_card_at_the_edge_turns_the_page() {
            make(["touch=1"], 1032, 1376)
            compare(Nav.page, 0)
            const key = keys(0)[0]
            const t = holdAt(centre(tile(key)))
            verify(Carry.active)
            const pages = Nav.pick("board:pages")
            const edge = pages.mapToItem(top, pages.width - 8, pages.height * 0.4)
            slide(t, centre(tile(key)), edge, 8)
            compare(Carry.edge, 1)
            tryCompare(Nav, "page", 1, Carry.dwellFor + 1500)
            t.release(0, top, edge.x, edge.y).commit()
            wait(30)
            verify(!Carry.active)
        }

        function test_on_the_desktop_a_mouse_drag_reorders_and_moves_across_lanes() {
            make([], 2560, 1440)
            const lane = keys(1)
            const key = lane[0]
            const from = centre(tile(key))
            const to = centre(tile(lane[2]), 0.5, 0.8)
            mousePress(top, from.x, from.y)
            for (let i = 1; i <= 10; ++i)
                mouseMove(top, from.x + (to.x - from.x) * i / 10, from.y + (to.y - from.y) * i / 10, 0, Qt.LeftButton)
            mouseRelease(top, to.x, to.y)
            compare(keys(1)[2], key)
            const other = Nav.pick("lanelist:wide:3")
            const there = other.mapToItem(top, other.width / 2, 2)
            const now = centre(tile(key))
            mousePress(top, now.x, now.y)
            for (let i = 1; i <= 10; ++i)
                mouseMove(top, now.x + (there.x - now.x) * i / 10, now.y + (there.y - now.y) * i / 10, 0, Qt.LeftButton)
            mouseRelease(top, there.x, there.y)
            compare(keys(3)[0], key)
        }

        function carry(key, to) {
            const from = centre(tile(key))
            mousePress(top, from.x, from.y)
            for (let i = 1; i <= 10; ++i)
                mouseMove(top, from.x + (to.x - from.x) * i / 10, from.y + (to.y - from.y) * i / 10, 0, Qt.LeftButton)
            mouseRelease(top, to.x, to.y)
        }

        function aim(from, to) {
            mousePress(top, from.x, from.y)
            for (let i = 1; i <= 10; ++i)
                mouseMove(top, from.x + (to.x - from.x) * i / 10, from.y + (to.y - from.y) * i / 10, 0, Qt.LeftButton)
        }

        function top_of(item) { return item.mapToItem(top, 0, 0).y }

        function parted(lane, index) {
            const spot = Nav.pick("drop:spot")
            verify(spot && spot.visible, "the ghost shows")
            const list = Nav.pick("lanelist:wide:" + lane)
            tryVerify(() => Math.abs(top_of(spot) - (index === 0 ? list.mapToItem(top, 0, -list.contentY).y : top_of(tile(shown(lane)[index - 1])) + tile(shown(lane)[index - 1]).height + list.spacing)) < 1, 2000, "the ghost stands at place " + index)
            const under = shown(lane)[index]
            if (under)
                tryVerify(() => Math.abs(top_of(tile(under)) - top_of(spot) - spot.height - list.spacing) < 1, 2000, "the card under the ghost makes room")
            return spot
        }

        function shown(lane) { return keys(lane).filter(k => Carry.keys.indexOf(k) < 0) }

        function test_a_ghost_of_the_card_shows_where_it_will_land_and_the_others_make_room() {
            make([], 2560, 1440)
            Theme.still = false
            const lane = keys(1), key = lane[1]
            const from = centre(tile(key))
            aim(from, centre(tile(lane[2]), 0.5, 0.9))
            compare(tile(key).opacity, 0)
            parted(1, 2)
            const other = Nav.pick("lanelist:wide:3")
            let to = other.mapToItem(top, other.width / 2, -40)
            mouseMove(top, to.x, to.y, 0, Qt.LeftButton)
            compare(Carry.targetLane, 3)
            const spot = parted(3, 0)
            const y = top_of(spot)
            tryVerify(() => Math.abs(top_of(tile(shown(1)[1])) - top_of(tile(shown(1)[0])) - tile(shown(1)[0]).height - 8) < 1, 2000, "the lane it left closes")
            const under = shown(3)[0], stands = top_of(tile(under))
            mouseRelease(top, to.x, to.y)
            compare(keys(3)[0], key)
            fuzzyCompare(top_of(tile(under)), stands, 1)
            verify(Carry.flying, "the card glides into its place")
            tryVerify(() => !Carry.flying && tile(key).opacity === 1, 2000)
            fuzzyCompare(top_of(tile(key)), y, 1)
            verify(!Nav.pick("drop:spot"))
        }

        function test_a_card_let_go_outside_every_lane_goes_back_to_its_place() {
            make([], 2560, 1440)
            Theme.still = false
            const lane = keys(1), key = lane[1], was = lane.map(k => top_of(tile(k)))
            aim(centre(tile(key)), Qt.point(1200, 4))
            compare(Carry.targetLane, -1)
            parted(1, 1)
            mouseRelease(top, 1200, 4)
            compare(keys(1), lane)
            tryVerify(() => !Carry.flying, 2000)
            compare(lane.map(k => top_of(tile(k))), was)
        }

        function test_a_card_is_carried_from_the_foot_of_a_long_lane_to_its_head() {
            make(["cards=300"], 1950, 900)
            const list = Nav.pick("lanelist:wide:0")
            verify(list && list.contentHeight > list.height * 3)
            list.positionViewAtEnd()
            wait(80)
            const key = keys(0)[keys(0).length - 1]
            const from = centre(tile(key))
            const to = list.mapToItem(top, list.width / 2, 2)
            aim(from, to)
            tryVerify(() => list.contentY <= list.originY + 1, 20000, "the lane scrolls to its head")
            verify(Carry.active, "the card stays in the hand")
            compare(Carry.targetIndex, 0)
            mouseRelease(top, to.x, to.y)
            compare(keys(0)[0], key)
        }

        function reloaded(lane, was) {
            const rev = Backend.boardRev
            Backend.loadBoard()
            tryVerify(() => Backend.boardRev > rev, 5000)
            compare(keys(lane), was)
        }

        function test_in_all_spaces_a_card_stays_where_it_is_dropped_beside_its_own_space_and_another() {
            make([], 2560, 1440)
            Backend.setAllSpaces(true)
            tryVerify(() => Backend.allSpaces && keys(1).length > 3 && new Set(keys(1).map(k => k.split("/")[0])).size > 1, 5000)
            wait(50)
            const lane = keys(1)
            const slug = k => k.split("/")[0]
            const own = lane.findIndex((k, i) => i > 0 && slug(k) === slug(lane[i - 1]))
            verify(own > 0)
            carry(lane[own], centre(tile(lane[own - 1]), 0.5, 0.2))
            compare(keys(1)[own - 1], lane[own])
            reloaded(1, keys(1))
            const now = keys(1)
            const far = now.findIndex(k => slug(k) !== slug(now[0]))
            verify(far > 0)
            carry(now[far], centre(tile(now[0]), 0.5, 0.2))
            compare(keys(1)[0], now[far])
            reloaded(1, keys(1))
        }

        function test_on_the_desktop_ctrl_click_picks_and_dragging_one_carries_them_all() {
            make([], 2560, 1440)
            const lane = keys(0)
            const a = lane[0], b = lane[1]
            mouseClick(tile(a), 20, 20, Qt.LeftButton, Qt.ControlModifier)
            mouseClick(tile(b), 20, 20, Qt.LeftButton, Qt.ControlModifier)
            compare(Backend.picked, [a, b])
            const target = Nav.pick("lanelist:wide:4")
            const before = keys(4)
            const to = target.mapToItem(top, target.width / 2, 2)
            const from = centre(tile(b))
            mousePress(top, from.x, from.y)
            for (let i = 1; i <= 12; ++i)
                mouseMove(top, from.x + (to.x - from.x) * i / 12, from.y + (to.y - from.y) * i / 12, 0, Qt.LeftButton)
            verify(Carry.active)
            compare(Carry.keys, [a, b])
            verify(Nav.pick("carry:count"))
            mouseRelease(top, to.x, to.y)
            const after = keys(4)
            compare(after.length, before.length + 2)
            compare(after[0], a)
            compare(after[1], b)
            compare(Backend.picked.length, 0)
        }
    }
}
