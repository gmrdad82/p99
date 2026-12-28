import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1440
    height: 1376

    Component { id: appComponent; App {} }
    Component { id: listComponent; ListModel {} }
    Component { id: fanComponent; SpaceFan {} }

    readonly property var names: ["Ada Works", "Grace Lab", "Juniper Goods", "Harbor Lab", "Moss Office", "Pine Club", "Quarry Works"]

    property var filming: null
    FrameAnimation { running: top.filming !== null; onTriggered: top.filming() }

    TestCase {
        name: "SpaceFan"
        when: windowShown

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
        }

        function initTestCase() {
            Theme.still = true
        }

        function cleanup() {
            Nav.spaceSheet = false
            Nav.projectSheet = false
            Theme.touch = false
            Theme.mode = "system"
            Theme.shade = Theme.dark ? 1 : 0
        }

        function listOf(n) {
            const m = createTemporaryObject(listComponent, top)
            for (let i = 0; i < n; ++i)
                m.append({ slug: "s" + i, name: top.names[i], tint: i, icon: "" })
            return m
        }

        function chips(fan) {
            const out = []
            for (const c of fan.children)
                if (c.objectName === "fan-chip" && c.visible)
                    out.push(c)
            out.sort((a, b) => a.x - b.x)
            return out
        }

        function drawn(fan) {
            return chips(fan).map(c => c.slug).join(",")
        }

        function more(fan) {
            const nub = findChild(fan, "fan-more")
            return nub && nub.visible ? findChild(nub, "fan-more-text").text : ""
        }

        function order(m, n) {
            const out = []
            for (let i = 0; i < Math.min(m.count, n); ++i)
                out.push(m.get(i).slug)
            return out.join(",")
        }

        function test_counts_order_and_more_data() {
            const out = []
            for (const most of [3, 5])
                for (const n of [1, 2, 3, 5, 7])
                    out.push({ tag: most + " of " + n, most: most, n: n })
            return out
        }

        function test_counts_order_and_more(d) {
            const m = listOf(d.n)
            const size = d.most === 3 ? 24 : 28
            const fan = createTemporaryObject(fanComponent, top, { model: m, most: d.most, size: size })
            verify(fan)
            const shown = Math.min(d.n, d.most)
            tryCompare(chips(fan), "length", shown)
            tryCompare(fan, "shownSpread", 1)
            compare(drawn(fan), order(m, d.most), "the chips follow the person's order, first leftmost")
            const c = chips(fan)
            for (let i = 1; i < c.length; ++i)
                verify(c[i - 1].z > c[i].z, "the first space is in front")
            compare(more(fan), d.n > d.most ? "+" + (d.n - d.most) : "")
            compare(fan.height, size, "the fan keeps the slot's height")
            if (d.most === 3)
                compare(fan.width, size, "a small slot keeps its square box")
            if (d.n === 1) {
                compare(c[0].width, size, "one space is just its chip")
                verify(findChild(c[0], "letter").visible)
            } else {
                verify(findChild(c[0], "letter").visible, "the front chip shows its letters")
                for (let i = 1; i < c.length; ++i)
                    verify(!findChild(c[i], "letter").visible, "the chips behind show their colour")
            }
            for (const x of c)
                verify(x.x >= -0.5 && x.x + x.width <= fan.width + 0.5, "the chips sit in the fan's box")
            if (d.n > d.most) {
                const nub = findChild(fan, "fan-more")
                const text = findChild(nub, "fan-more-text")
                verify(text.x >= 0 && text.x + text.width <= nub.width + 0.5, "the count fits its nub")
            }
        }

        function test_every_logo_has_an_outline_of_the_theme_data() {
            return [{ tag: "dark" }, { tag: "light" }]
        }

        function test_every_logo_has_an_outline_of_the_theme(d) {
            Theme.mode = d.tag
            Theme.shade = Theme.dark ? 1 : 0
            compare(Theme.shade, d.tag === "dark" ? 1 : 0)
            const fan = createTemporaryObject(fanComponent, top, { model: listOf(3), size: 36 })
            for (const chip of chips(fan)) {
                const line = findChild(chip, "space-outline")
                verify(line.visible && line.border.width === 1, "one line")
                compare(String(line.border.color), String(Theme.edge))
                compare([line.width, line.radius], [line.parent.width, line.parent.radius])
            }
        }

        function test_live_reorder_and_colour() {
            const m = listOf(5)
            const fan = createTemporaryObject(fanComponent, top, { model: m, most: 3, size: 30 })
            tryCompare(chips(fan), "length", 3)
            tryCompare(fan, "shownSpread", 1)
            compare(drawn(fan), "s0,s1,s2")
            m.move(3, 0, 1)
            compare(drawn(fan), "s3,s0,s1")
            verify(findChild(chips(fan)[0], "letter").visible)
            verify(!findChild(chips(fan)[1], "letter").visible)
            m.setProperty(1, "tint", 9)
            const badge = findChild(chips(fan)[1], "space-chip")
            tryVerify(() => Qt.colorEqual(badge.color, Theme.spaceAccent(9)), 5000)
            m.append({ slug: "s5", name: "Pine Club", tint: 3, icon: "" })
            compare(more(fan), "+3")
            m.remove(0, 4)
            tryCompare(chips(fan), "length", 2)
            compare(more(fan), "")
        }

        function test_opens_and_spreads_on_hover() {
            Theme.still = false
            const m = listOf(3)
            const fan = createTemporaryObject(fanComponent, top, { model: m, most: 5, size: 28, open: false })
            tryCompare(fan, "awake", true)
            compare(fan.shownSpread, 0, "a closed stack")
            const x0 = chips(fan).map(c => c.x)
            compare(x0[1], x0[0])
            const seen = []
            top.filming = () => seen.push(fan.shownSpread)
            fan.open = true
            tryCompare(fan, "shownSpread", 1, 10000)
            top.filming = null
            verify(seen.some(x => x > 0 && x < 1), "the fan eases open: " + seen)
            const x1 = chips(fan).map(c => c.x)
            verify(x1[1] > x1[0] && x1[2] > x1[1])
            fan.lift = true
            tryCompare(fan, "shownSpread", 1.3, 5000)
            verify(chips(fan)[2].x > x1[2], "a hover spreads it a little more")
            Theme.still = true
        }

        function make(argv, w, h) {
            wait(0)
            Nav.composing = false
            Nav.sheet = ""
            Nav.view = "board"
            Theme.touch = w < 1200
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(argv), width: w, height: h })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            return app
        }

        function fansIn(item, out) {
            if (!item)
                return out
            if (item.objectName === "all-spaces" && item.visible && item.width > 0)
                out.push(item)
            for (const c of item.children || [])
                fansIn(c, out)
            return out
        }

        function slot(name) {
            tryVerify(() => Nav.pick(name) !== null, 5000, name)
            let it = Nav.pick(name)
            while (it && fansIn(it, []).length === 0)
                it = it.parent
            verify(it, name)
            const fans = fansIn(it, [])
            compare(fans.length, 1, name)
            return fans[0]
        }

        function spaceOrder() {
            const out = []
            for (let i = 0; i < Backend.spaces.count; ++i)
                out.push(Backend.spaces.get(i).slug)
            return out
        }

        function faces_data() {
            const out = []
            for (const f of [{ tag: "phone", w: 393, h: 852 }, { tag: "tablet", w: 1032, h: 1376 }, { tag: "desktop", w: 1440, h: 900 }])
                for (const n of [2, 3, 5, 7])
                    out.push({ tag: f.tag + " " + n, w: f.w, h: f.h, n: n })
            return out
        }

        function test_all_spaces_shows_the_fan_data() { return faces_data() }

        function test_all_spaces_shows_the_fan(d) {
            make(["spaces=" + d.n, "last=p99://board?all=1"], d.w, d.h)
            tryVerify(() => Backend.spaces.count === d.n && Backend.allSpaces, 5000)
            const slots = []
            if (d.w >= 1200) {
                slots.push({ fan: slot("rail:space"), most: 5 })
            } else if (d.tag.indexOf("tablet") === 0) {
                const strip = fansIn(top, []).filter(f => f.size === 36)
                compare(strip.length, 1, "the icon strip shows the fan")
                compare(strip[0].width, 36)
                slots.push({ fan: strip[0], most: 3 })
            } else {
                const title = fansIn(top, []).filter(f => f.size === 30)
                compare(title.length, 1, "the header shows the fan")
                slots.push({ fan: title[0], most: 3 })
            }
            Nav.spaceSheet = true
            slots.push({ fan: slot("space:*"), most: 5 })
            for (const s of slots) {
                compare(s.fan.most, s.most)
                compare(drawn(s.fan), spaceOrder().slice(0, s.most).join(","))
                compare(more(s.fan), d.n > s.most ? "+" + (d.n - s.most) : "")
            }
            const first = Backend.spaces.get(0).slug
            Backend.moveSpace(first, Math.min(2, d.n - 1))
            tryVerify(() => Backend.spaces.get(0).slug !== first, 5000)
            for (const s of slots)
                tryVerify(() => drawn(s.fan) === spaceOrder().slice(0, s.most).join(","), 5000, "the fan follows a reorder: " + drawn(s.fan))
            Nav.spaceSheet = false
        }

        function test_strip_and_project_sheet_use_three() {
            make(["spaces=7", "last=p99://board?all=1", "rail=folded"], 1440, 900)
            tryVerify(() => Backend.spaces.count === 7 && Backend.allSpaces && Backend.railFolded, 5000)
            const fans = fansIn(top, []).filter(f => f.size === 36)
            compare(fans.length, 1, "the icon strip shows the fan")
            compare(fans[0].width, 36, "it keeps the badge's box")
            compare(drawn(fans[0]), spaceOrder().slice(0, 3).join(","))
            compare(more(fans[0]), "+4")
            make(["spaces=7", "last=p99://board?all=1"], 393, 852)
            tryVerify(() => Backend.spaces.count === 7 && Backend.allSpaces, 5000)
            Nav.projectSheet = true
            tryVerify(() => fansIn(top, []).some(f => f.size === 26), 5000)
            const sheet = fansIn(top, []).filter(f => f.size === 26)[0]
            compare(drawn(sheet), spaceOrder().slice(0, 3).join(","))
            compare(sheet.width, 26)
        }

        function test_one_space_never_shows_the_fan() {
            make(["spaces=1"], 1440, 900)
            tryVerify(() => Backend.spaces.count === 1, 5000)
            Backend.setAllSpaces(true)
            verify(!Backend.allSpaces)
            compare(fansIn(Nav.pick("rail:space"), []).length, 0)
        }
    }
}
