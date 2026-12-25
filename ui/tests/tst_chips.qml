import QtQuick
import QtTest
import P99

Item {
    id: page
    width: 1800
    height: 900

    readonly property var labels: ["OS", "PM", "2P", "P9", "In", "pf", "Ki", "Fe", "Ja", "Bu", "Cr"]

    Component {
        id: rowComponent
        Rectangle {
            id: row
            property bool square: true
            property real side: 28
            property int textSize: 12
            property bool tinted: false
            readonly property real step: side + 6
            width: page.labels.length * step
            height: side
            color: Theme.rail
            Repeater {
                model: page.labels
                Monogram {
                    required property int index
                    required property string modelData
                    x: index * row.step
                    size: row.side
                    square: row.square
                    textSize: row.textSize
                    text: modelData
                    color: row.tinted ? Theme.tint(Theme.projectInk(3), Theme.dark ? 0.28 : 0.16) : Theme.spaceAccent(2)
                    ink: row.tinted ? Theme.projectInk(3) : Theme.dark ? "#131417" : "#ffffff"
                }
            }
        }
    }

    Component { id: badgeComponent; SpaceBadge { row: ({ slug: "orbit", name: "Orbit Studio", tint: 2 }) } }
    Component { id: monogramComponent; Monogram { text: "OS" } }
    Component { id: listComponent; ListModel {} }
    Component { id: fanComponent; SpaceFan {} }

    Image { id: view; x: 0; y: 400; z: 10; cache: false; smooth: false }
    TextMetrics { id: labelMetrics; font.hintingPreference: Font.PreferNoHinting }
    TextMetrics { id: capMetrics; text: "H"; font.hintingPreference: Font.PreferNoHinting }

    TestCase {
        name: "Chips"
        when: windowShown

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
        }

        readonly property real measureSlack: 0.15

        readonly property var sizes: [
            { tag: "space 14", square: true, side: 14 },
            { tag: "space 16", square: true, side: 16 },
            { tag: "space 18", square: true, side: 18 },
            { tag: "space 19", square: true, side: 19 },
            { tag: "space 20", square: true, side: 20 },
            { tag: "space 22", square: true, side: 22 },
            { tag: "space 26", square: true, side: 26 },
            { tag: "space 28", square: true, side: 28 },
            { tag: "space 30", square: true, side: 30 },
            { tag: "space 36", square: true, side: 36 },
            { tag: "project 28", square: false, side: 28, text: 12, tinted: true },
            { tag: "person 24", square: false, side: 24, text: 9, tinted: true },
            { tag: "person 36", square: false, side: 36, text: 14, tinted: true },
            { tag: "person 48", square: false, side: 48, text: 18, tinted: true }
        ]

        function initTestCase() {
            Theme.still = true
        }

        function cleanup() {
            Theme.mode = "system"
        }

        function grab(item, k) {
            let res = null
            item.grabToImage(r => res = r, Qt.size(item.width * k, item.height * k))
            tryVerify(() => res !== null, 5000)
            view.source = ""
            view.source = res.url
            tryVerify(() => view.status === Image.Ready && view.width === item.width * k, 5000)
            waitForRendering(view)
            return grabImage(view)
        }

        function inkBox(img, x0, side) {
            const a = Math.round(x0 + side * 0.16), b = Math.round(x0 + side * 0.84), c = Math.round(side * 0.14), d = Math.round(side * 0.86)
            const bg = img.pixel(Math.round(x0 + side / 2), Math.round(side * 0.08))
            const far = p => Math.abs(p.r - bg.r) + Math.abs(p.g - bg.g) + Math.abs(p.b - bg.b)
            let ink = bg
            let most = -1
            for (let y = c; y < d; ++y)
                for (let x = a; x < b; ++x) {
                    const p = img.pixel(x, y)
                    const v = far(p)
                    if (v > most) { most = v; ink = p }
                }
            const v = [ink.r - bg.r, ink.g - bg.g, ink.b - bg.b]
            const n = v[0] * v[0] + v[1] * v[1] + v[2] * v[2]
            const cover = p => Math.max(0, Math.min(1, ((p.r - bg.r) * v[0] + (p.g - bg.g) * v[1] + (p.b - bg.b) * v[2]) / n))
            const cols = {}
            const rows = {}
            for (let y = c; y < d; ++y)
                for (let x = a; x < b; ++x) {
                    const k = cover(img.pixel(x, y))
                    if (k > (cols[x] || 0)) cols[x] = k
                    if (k > (rows[y] || 0)) rows[y] = k
                }
            const edges = (m, lo, hi) => {
                let first = lo
                while (first < hi && !((m[first] || 0) > 0.02)) ++first
                let last = hi - 1
                while (last > first && !((m[last] || 0) > 0.02)) --last
                return [first + 1 - m[first], last + m[last]]
            }
            const h = edges(cols, a, b)
            const w = edges(rows, c, d)
            return { left: h[0] - x0, right: h[1] - x0, top: w[0], bottom: w[1] }
        }

        function offsets(d, k) {
            const row = createTemporaryObject(rowComponent, page, { square: d.square, side: d.side, textSize: d.text || Math.max(9, Math.round(d.side * 0.4)), tinted: !!d.tinted })
            verify(row)
            for (const chip of row.children)
                if (chip.text !== undefined)
                    findChild(chip, "letter").dpr = k
            waitForRendering(row)
            const img = grab(row, k)
            const font = Qt.font({ family: Theme.sans, pixelSize: 1000, weight: Font.DemiBold, hintingPreference: Font.PreferNoHinting })
            labelMetrics.font = font
            capMetrics.font = font
            const em = row.textSize / 1000 * k
            const cap = -capMetrics.tightBoundingRect.y * em
            const side = d.side * k
            const out = []
            for (let i = 0; i < page.labels.length; ++i) {
                labelMetrics.text = page.labels[i]
                const glyphs = labelMetrics.tightBoundingRect
                const box = inkBox(img, i * row.step * k, side)
                const baseline = (box.top - glyphs.y * em + box.bottom - (glyphs.y + glyphs.height) * em) / 2
                out.push({ label: page.labels[i], dx: (box.left + box.right) / 2 - side / 2, dy: baseline - cap / 2 - side / 2, tall: box.bottom - box.top, drawn: glyphs.height * em })
            }
            return out
        }

        function test_letters_sit_in_the_middle_of_every_chip_data() {
            const out = []
            for (const theme of ["light", "dark"])
                for (const k of [1, 2, 3])
                    for (const s of sizes)
                        out.push({ tag: s.tag + " " + k + "x " + theme, theme: theme, k: k, square: s.square, side: s.side, text: s.text, tinted: s.tinted })
            return out
        }

        function test_letters_sit_in_the_middle_of_every_chip(d) {
            Theme.mode = d.theme
            const bad = []
            for (const o of offsets(d, d.k)) {
                if (Math.abs(o.tall - o.drawn) > 1.5)
                    bad.push(o.label + " ink " + o.tall.toFixed(2) + " for glyphs " + o.drawn.toFixed(2))
                if (Math.abs(o.dx) > 0.5 + measureSlack || Math.abs(o.dy) > 0.5 + measureSlack)
                    bad.push(o.label + " dx " + o.dx.toFixed(2) + " dy " + o.dy.toFixed(2))
            }
            compare(bad, [], bad.join("; "))
        }

        function test_a_space_chip_is_a_rounded_square_and_a_project_chip_a_disc() {
            verify(Theme.spaceCorner >= 0.28 && Theme.spaceCorner <= 0.3, "one corner token, 28 to 30 percent of the side")
            for (const size of [14, 16, 18, 22, 26, 28, 30, 36]) {
                const badge = createTemporaryObject(badgeComponent, page, { size: size })
                compare(badge.objectName, "space-chip")
                compare(badge.width, size)
                compare(badge.height, size)
                fuzzyCompare(badge.radius, size * Theme.spaceCorner, 0.001, "a space chip of " + size + " has the corner token")
                const disc = createTemporaryObject(monogramComponent, page, { size: size })
                fuzzyCompare(disc.radius, size / 2, 0.001, "a project chip of " + size + " is a disc")
            }
        }

        function test_the_fan_is_rounded_squares_with_rings_that_follow_them() {
            const m = createTemporaryObject(listComponent, page)
            for (const name of ["Orbit Studio", "Park Mile", "Kiln", "Fern"])
                m.append({ slug: name.toLowerCase().replace(" ", "-"), name: name, tint: m.count, icon: "" })
            const fan = createTemporaryObject(fanComponent, page, { model: m, most: 3, size: 36 })
            tryVerify(() => fan.children.filter(c => c.objectName === "fan-chip" && c.visible).length === 3, 5000)
            for (const card of fan.children.filter(c => c.objectName === "fan-chip" && c.visible)) {
                const chip = findChild(card, "space-chip")
                fuzzyCompare(chip.radius, chip.width * Theme.spaceCorner, 0.001)
                const ring = card.children.find(c => c !== chip && c.radius !== undefined)
                fuzzyCompare(ring.radius - fan.ringWidth, chip.radius, 0.001, "the ring keeps the chip's corner")
            }
        }
    }
}
