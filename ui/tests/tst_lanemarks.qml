import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 2560
    height: 1300

    Component { id: appComponent; App {} }

    TestCase {
        name: "LaneMarks"
        when: windowShown

        function initTestCase() { Theme.still = true }

        function cleanup() {
            Theme.touch = false
            Nav.view = "board"
        }

        function filters(item, out) {
            for (const one of item.children) {
                if (!one.visible)
                    continue
                if (one.objectName === "lane-marks" && one.width > 0)
                    out.push(one)
                filters(one, out)
            }
            return out
        }

        function test_validating_and_done_show_their_marks_the_same_way_data() {
            return [
                { tag: "phone", w: 393, h: 852, touch: true, one: true },
                { tag: "phone turned", w: 852, h: 393, touch: true, one: true },
                { tag: "tablet", w: 1032, h: 1300, touch: true },
                { tag: "half screen", w: 1280, h: 1300 },
                { tag: "whole screen", w: 2560, h: 1300, three: true },
                { tag: "small window", w: 900, h: 700 }
            ]
        }

        function test_validating_and_done_show_their_marks_the_same_way(d) {
            Theme.touch = !!d.touch
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "touch=" + (d.touch ? 1 : 0)], width: d.w, height: d.h })
            tryVerify(() => Backend.ready && Backend.lanes[3].count > 0 && Backend.lanes[5].count > 0, 5000)
            wait(50)
            const all = filters(app, [])
            compare(all.map(m => m.lane).sort().join(), "3,5")
            compare(all[0].whole, all[1].whole, "both the same")
            if (d.one)
                compare(all[0].whole, false, "one button on a phone")
            if (d.three)
                compare(all[0].whole, true, "all three on a big screen")
            if (all[0].whole)
                return
            const done = all.find(m => m.lane === 5), other = all.find(m => m.lane === 3)
            compare(done.width, other.width)
            for (const want of ["check", "cross", "none", ""]) {
                const at = done.children.filter(c => c.visible && c.clicked)[0]
                at.clicked()
                compare(Backend.laneMarks[5], want)
            }
        }
    }
}
