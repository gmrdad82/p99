import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 2560
    height: 900

    Component { id: appComponent; App {} }

    TestCase {
        name: "SideFades"
        when: windowShown

        function initTestCase() { Theme.still = true }

        function cleanup() {
            Theme.touch = false
            Nav.view = "board"
        }

        function shown(item, out) {
            for (const one of item.children) {
                if (!one.visible)
                    continue
                if (one.held !== undefined && one.cut !== undefined)
                    out.push(one)
                shown(one, out)
            }
            return out
        }

        function test_a_column_cut_by_an_edge_fades_there_and_a_whole_one_never_does_data() {
            return [
                { tag: "half screen", w: 1300, h: 900 },
                { tag: "phone", w: 393, h: 852, touch: true },
                { tag: "phone turned", w: 852, h: 393, touch: true },
                { tag: "tablet", w: 1032, h: 900, touch: true, whole: true },
                { tag: "small window", w: 900, h: 700 }
            ]
        }

        function test_a_column_cut_by_an_edge_fades_there_and_a_whole_one_never_does(d) {
            Theme.touch = !!d.touch
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "touch=" + (d.touch ? 1 : 0)], width: d.w, height: d.h })
            tryVerify(() => Backend.ready && Backend.lanes.some(m => m.count > 0), 5000)
            wait(50)
            const all = shown(app, [])
            if (all.length === 0) {
                verify(Nav.cls === "narrow" && !Nav.paged, "a board with several columns fades its sides")
                return
            }
            const sides = all[0], view = sides.view
            const left = findChild(sides, "fade:left"), right = findChild(sides, "fade:right")
            verify(view.contentWidth > view.width + 100, view.contentWidth + " in " + view.width)
            view.contentX = 0
            compare(left.visible, false)
            compare(right.opacity, d.whole ? 0 : 1)
            const first = sides.held.children[0]
            view.contentX = Math.min(first.width / 2, view.contentWidth - view.width)
            verify(left.visible && left.opacity > 0.5, "half a column is cut on the left")
            verify(!d.whole || right.opacity > 0.5, "the last column is cut on the right")
            compare(left.mapToItem(view, 0, 0).x, 0)
            view.contentX = first.x + first.width - 20
            verify(left.width <= 20.5, "only the cut column fades, " + left.width)
            const next = sides.held.children[1]
            if (next.x <= view.contentWidth - view.width) {
                view.contentX = next.x
                compare(left.visible, false)
            }
            view.contentX = view.contentWidth - view.width
            compare(right.visible, false)
        }
    }
}
