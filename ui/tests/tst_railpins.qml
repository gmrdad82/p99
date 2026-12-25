import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1440
    height: 560

    Component { id: appComponent; App {} }

    TestCase {
        name: "RailPins"
        when: windowShown

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
        }

        function initTestCase() {
            Theme.still = true
        }

        function cleanup() {
            Theme.touch = false
            Nav.projectSheet = false
            Nav.spaceSheet = false
            Nav.sheet = ""
            Nav.view = "board"
        }

        function make(argv, w, h, touch) {
            wait(0)
            Nav.composing = false
            Nav.sheet = ""
            Nav.view = "board"
            Nav.projectSheet = false
            Nav.spaceSheet = false
            Theme.touch = !!touch
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "projects=20", "spaces=1"].concat(argv || []), width: w, height: h })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            tryVerify(() => Backend.projects.count >= 20, 5000)
            return app
        }

        function list(app, name) {
            let found = null
            const walk = item => {
                for (const c of item.children) {
                    if (found)
                        return
                    if (c.objectName === name && c.visible)
                        found = c
                    else
                        walk(c)
                }
            }
            walk(app)
            verify(found, name)
            return found
        }

        function where(app, tag) {
            const item = Nav.pick(tag)
            verify(item, tag)
            const p = item.mapToItem(app, 0, 0)
            return Math.round(p.x) + "," + Math.round(p.y)
        }

        function inView(view, tag) {
            const item = Nav.pick(tag)
            if (!item)
                return false
            const y = item.mapToItem(view, 0, 0).y
            return y >= -0.5 && y + item.height <= view.height + 0.5
        }

        function fade(view, edge) {
            const f = findChild(view.parent, "fade:" + edge)
            verify(f, edge)
            return f.opacity
        }

        function faces() {
            return [
                { tag: "folded", w: 1440, h: 560, argv: ["rail=folded"], list: "strip:list", pinned: ["rail:unfold", "rail:space", "rail:waiting", "rail:all", "rail:me"] },
                { tag: "open", w: 1440, h: 560, argv: [], list: "rail:list", pinned: ["rail:fold", "rail:space", "rail:waiting", "rail:all", "rail:me"] },
                { tag: "tablet", w: 1000, h: 560, argv: [], touch: true, list: "strip:list", pinned: ["rail:space", "rail:waiting", "rail:all", "rail:me"] }
            ]
        }

        function test_only_the_project_list_scrolls_data() {
            return faces()
        }

        function test_only_the_project_list_scrolls(d) {
            const app = make(d.argv, d.w, d.h, d.touch)
            const view = list(app, d.list)
            verify(view.contentHeight > view.height + 100, "the list overflows: " + view.contentHeight + " in " + view.height)
            compare(view.contentY, 0)
            verify(inView(view, "rail:Storefront"), "the list opens at its top")
            verify(!inView(view, "rail:Tundra"))
            compare(fade(view, "top"), 0)
            compare(fade(view, "bottom"), 1)
            const before = d.pinned.map(t => where(app, t))
            for (const t of d.pinned) {
                const item = Nav.pick(t)
                verify(item.mapToItem(view, 0, 0).y < 0 || item.mapToItem(view, 0, 0).y >= view.height, t + " is outside the list")
            }

            mouseWheel(view, view.width / 2, view.height / 2, 0, -12000)
            tryVerify(() => view.contentY >= view.contentHeight - view.height - 1, 5000)
            verify(inView(view, "rail:Tundra"), "the last project is reachable")
            compare(fade(view, "top"), 1)
            compare(fade(view, "bottom"), 0)
            compare(d.pinned.map(t => where(app, t)), before, "the top group and the avatar stay put")

            view.contentY = 0
            Nav.showProject("Tundra")
            tryVerify(() => inView(view, "rail:Tundra"), 5000, "the selected project is scrolled into view")
            verify(view.contentY > 0)
            Nav.showProject("Storefront")
            tryVerify(() => inView(view, "rail:Storefront"), 5000, "and back again")
            compare(d.pinned.map(t => where(app, t)), before)
        }

        function test_a_resize_keeps_the_list_in_bounds() {
            const app = make(["rail=folded"], 1440, 560)
            const view = list(app, "strip:list")
            Nav.showProject("Tundra")
            tryVerify(() => inView(view, "rail:Tundra"), 5000)
            const space = where(app, "rail:space")
            app.height = 700
            wait(20)
            verify(view.contentY <= Math.max(0, view.contentHeight - view.height) + 0.5, "no gap opens under the list")
            verify(inView(view, "rail:Tundra"))
            compare(where(app, "rail:space"), space, "a taller window leaves the top group in place")
        }

        function test_the_phone_sheet_pins_all_projects() {
            const app = make(["touch=1"], 393, 640, true)
            compare(Nav.cls, "narrow")
            Nav.showProject("Tundra")
            Nav.projectSheet = true
            const view = list(app, "psheet:list")
            tryVerify(() => inView(view, "psheet:Tundra"), 5000, "the current project shows when the sheet opens")
            const all = where(app, "psheet:all")
            view.contentY = 0
            wait(20)
            compare(where(app, "psheet:all"), all, "All projects stays above the list")
            verify(!inView(view, "psheet:Tundra"))
            compare(fade(view, "bottom"), 1)
        }
    }
}
