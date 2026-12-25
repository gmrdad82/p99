import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 2560
    height: 1440

    Component { id: appComponent; App {} }

    TestCase {
        name: "SpaceOrder"
        when: windowShown

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
        }

        function initTestCase() {
            Theme.still = true
        }

        function cleanup() {
            Theme.touch = false
            Theme.still = true
            Nav.spaceSheet = false
        }

        function make(argv, w, h, touch) {
            wait(0)
            Nav.composing = false
            Nav.sheet = ""
            Nav.view = "board"
            Theme.touch = !!touch
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(argv || []), width: w, height: h })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            Nav.go("me")
            tryVerify(() => Backend.profile !== null && Backend.spaces.count === 3, 5000)
            wait(50)
            return app
        }

        function order() {
            const out = []
            for (let i = 0; i < Backend.spaces.count; ++i)
                out.push(Backend.spaces.get(i).slug)
            return out.join(",")
        }

        function pageOf(item) {
            let p = item
            while (p && p.contentY === undefined)
                p = p.parent
            verify(p, "the settings page")
            return p
        }

        function bring(item) {
            const page = pageOf(item)
            const y = item.mapToItem(page.contentItem, 0, 0).y
            page.contentY = Math.max(0, Math.min(page.contentHeight - page.height, y - page.height / 3))
            wait(50)
            return page
        }

        function rowOf(slug) {
            const grip = Nav.pick("space:grip:" + slug)
            verify(grip, slug)
            return grip.parent
        }

        function at(item, fx, fy) {
            return item.mapToItem(top, item.width * fx, item.height * fy)
        }

        function test_a_mouse_drag_on_the_grip_moves_a_space_where_the_page_scrolls() {
            make([], 1280, 560)
            const first = Backend.spaces.get(0).slug
            const grip = Nav.pick("space:grip:" + first)
            const page = bring(grip)
            verify(page.contentHeight > page.height + 100, "the settings page scrolls at this height")
            const scrolled = page.contentY
            const p = at(grip, 0.5, 0.5)
            mousePress(top, p.x, p.y)
            for (let i = 1; i <= 12; ++i) {
                mouseMove(top, p.x, p.y + 112 * i / 12, 0, Qt.LeftButton)
                wait(10)
            }
            verify(rowOf(first).lifted, "the row is lifted")
            verify(Math.abs(rowOf(first).transform[0].y - 112) < 2, "the row follows the pointer")
            mouseRelease(top, p.x, p.y + 112)
            tryVerify(() => Backend.spaces.get(2).slug === first, 5000, order())
            compare(page.contentY, scrolled, "the page did not scroll under the drag")
            compare(Backend.profile.sort_spaces, "manual")
            compare(Backend.profile.space_order.join(","), order())
        }

        function test_a_touch_long_press_on_the_row_lifts_it_and_a_quick_swipe_scrolls() {
            make([], 412, 760, true)
            const first = Backend.spaces.get(0).slug
            const row = rowOf(first)
            const page = bring(row)
            const before = order()
            const from = at(row, 0.45, 0.5)
            const swipe = touchEvent(top)
            swipe.press(0, top, from.x, from.y).commit()
            for (let i = 1; i <= 8; ++i) {
                wait(16)
                swipe.move(0, top, from.x, from.y - 30 * i).commit()
            }
            swipe.release(0, top, from.x, from.y - 240).commit()
            wait(Carry.hold + 100)
            compare(order(), before, "a quick swipe never reorders")
            const again = bring(row)
            const p = at(row, 0.45, 0.5)
            const t = touchEvent(top)
            t.press(0, top, p.x, p.y).commit()
            wait(Carry.hold + 150)
            verify(row.lifted, "a long press lifts the row")
            const y = again.contentY
            for (let i = 1; i <= 10; ++i) {
                t.move(0, top, p.x, p.y + 112 * i / 10).commit()
                wait(16)
            }
            verify(rowOf(first).transform[0].y > 90, "the row follows the finger")
            verify(Math.abs(again.contentY - y) < 1, "the page holds still while a row is carried")
            t.release(0, top, p.x, p.y + 112).commit()
            tryVerify(() => Backend.spaces.get(2).slug === first, 5000, order())
        }

        function test_up_and_down_on_a_focused_grip_move_its_space() {
            make([], 1280, 900)
            const first = Backend.spaces.get(0).slug
            const grip = Nav.pick("space:grip:" + first)
            grip.forceActiveFocus()
            keyClick(Qt.Key_Down)
            tryVerify(() => Backend.spaces.get(1).slug === first, 5000, order())
            verify(grip.Accessible.description.indexOf("2 of 3") >= 0, grip.Accessible.description)
            keyClick(Qt.Key_Down, Qt.AltModifier)
            tryVerify(() => Backend.spaces.get(2).slug === first, 5000, order())
            keyClick(Qt.Key_Up)
            tryVerify(() => Backend.spaces.get(1).slug === first, 5000, order())
        }

        function test_a_tap_on_a_row_still_opens_its_space() {
            make([], 1280, 900)
            const other = Backend.spaces.get(1).slug
            const row = rowOf(other)
            bring(row)
            const before = order()
            const p = at(row, 0.45, 0.5)
            mouseClick(top, p.x, p.y)
            tryVerify(() => Backend.space === other && Nav.view === "board", 5000)
            compare(order(), before)
        }

        function test_the_order_set_in_settings_is_the_switchers_the_sidebars_and_all_spaces() {
            make([], 1280, 900)
            const first = Backend.spaces.get(0).slug
            const grip = Nav.pick("space:grip:" + first)
            bring(grip)
            const p = at(grip, 0.5, 0.5)
            mousePress(top, p.x, p.y)
            for (let i = 1; i <= 12; ++i)
                mouseMove(top, p.x, p.y + 112 * i / 12, 0, Qt.LeftButton)
            mouseRelease(top, p.x, p.y + 112)
            tryVerify(() => Backend.spaces.get(2).slug === first, 5000, order())
            const want = order().split(",")
            Nav.spaceSheet = true
            wait(Theme.normal + 50)
            const ys = want.map(s => Nav.pick("space:" + s).mapToItem(top, 0, 0).y)
            verify(ys[0] < ys[1] && ys[1] < ys[2], "the switcher lists " + want + ": " + ys)
            Nav.spaceSheet = false
            Backend.setAllSpaces(true)
            Nav.go("board")
            tryVerify(() => Backend.allSpaces, 5000)
            wait(100)
            const rail = Nav.pick("rail:all")
            verify(rail)
            const groups = []
            const seen = (item) => {
                if (!item)
                    return
                if (item.model !== undefined && item.model !== null && item.model.slug !== undefined && item.list !== undefined && item.visible)
                    groups.push({ slug: item.model.slug, y: item.mapToItem(top, 0, 0).y })
                for (const c of item.children || [])
                    seen(c)
            }
            seen(rail.parent.parent)
            groups.sort((a, b) => a.y - b.y)
            compare(groups.map(g => g.slug).join(","), want.join(","), "the sidebar groups follow the order")
        }
    }
}
