import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 2560
    height: 1440

    Component { id: appComponent; App {} }

    QtObject {
        id: handset
        property bool dark: false
        property real textScale: 1
        property bool stillMotion: false
        property string systemFont: "Handset Sans"
        property string systemMono: "Handset Mono"
    }

    Component { id: codeComponent; MdView { width: 600; blocks: [{ t: "code", text: "let a = 1" }] } }
    Component {
        id: startedComponent
        QtObject {
            property string kind: "core"
            property bool available: true
            property string lastView: ""
            property string settingsAtStart: "{\"theme\":\"dark\",\"font\":\"system\",\"code_font\":\"system\",\"notifications\":true}"
            signal answered(int id, bool ok, string json)
            signal happened(string json)
            function call(id, what, args) {}
        }
    }
    Component { id: shimmerComponent; Shimmer { text: "working on it"; size: Theme.dense; colour: Theme.accent } }

    TestCase {
        name: "TextSize"
        when: windowShown

        property var device: null

        function initTestCase() {
            Theme.still = true
            device = Theme.device
            Theme.device = handset
        }

        function cleanup() {
            Stage.keeps = true
            handset.textScale = 1
            Theme.font = "default"
            Theme.codeFont = "jetbrains-mono"
            Theme.touch = false
            top.width = 2560
            top.height = 1440
        }

        function cleanupTestCase() {
            Theme.device = device
            Theme.touch = false
            Theme.platform = Qt.platform.os
        }

        function make(argv, w, h) {
            wait(0)
            Nav.composing = false
            Nav.peopleSheet = false
            Nav.keysSheet = false
            Nav.projectSheet = false
            Nav.demoSheet = false
            Nav.spaceSheet = false
            Nav.sheet = ""
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(argv || []), width: w, height: h })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 5000)
            wait(30)
            return app
        }

        function named(item) {
            const names = []
            for (let p = item; p && names.length < 5; p = p.parent)
                names.push((p.objectName || String(p).replace(/_QMLTYPE.*|\(0x.*|QQuick/g, "")) + "(" + p.width.toFixed(0) + "×" + p.height.toFixed(0) + ")")
            return names.join(" < ")
        }

        function flicks(item) {
            return item.contentItem !== undefined && item.flickableDirection !== undefined
        }

        function faults(root, where) {
            const bad = []
            const walk = item => {
                if (!item || !item.visible || item.opacity === 0)
                    return
                if (item.paintedHeight !== undefined && item.text !== undefined && item.font !== undefined && String(item.text).length && item.width > 0) {
                    const what = where + ": \"" + String(item.text).slice(0, 40) + "\" at " + item.font.pixelSize
                    if (item.contentHeight > item.height + 2 && !item.parent.contentItem && item.cursorPosition === undefined)
                        bad.push(what + " is " + item.contentHeight.toFixed(1) + " tall in " + named(item))
                    let sideways = false
                    for (let p = item.parent; p; p = p.parent)
                        sideways = sideways || flicks(p) && p.contentWidth > p.width + 1
                    const edge = item.mapToItem(root, item.horizontalAlignment === Text.AlignHCenter ? (item.width - item.contentWidth) / 2 : item.horizontalAlignment === Text.AlignRight ? item.width - item.contentWidth : 0, 0).x
                    if (!sideways && item.cursorPosition === undefined && edge < root.width && edge + item.contentWidth > 0 && (edge < -1 || edge + item.contentWidth > root.width + 1))
                        bad.push(what + " (" + edge.toFixed(0) + " to " + (edge + item.contentWidth).toFixed(0) + ") leaves the window from " + named(item))
                    let bottom = item.contentHeight
                    let from = item.verticalAlignment === Text.AlignVCenter ? (item.height - bottom) / 2 : item.verticalAlignment === Text.AlignBottom ? item.height - bottom : 0
                    let child = item
                    for (let p = item.parent; p && p !== root && !flicks(p); child = p, p = p.parent) {
                        from += child.y
                        const box = p.radius !== undefined && p.color !== undefined && p.color.a > 0 || p.clip
                        if (!box || p.height < 12 || p.rotation || p.scale !== 1)
                            continue
                        if (from < -1.5 || from + bottom > p.height + 1.5)
                            bad.push(what + " (" + from.toFixed(1) + " to " + (from + bottom).toFixed(1) + ") leaves " + named(p))
                        const at = item.mapToItem(p, item.horizontalAlignment === Text.AlignHCenter ? (item.width - item.contentWidth) / 2 : item.horizontalAlignment === Text.AlignRight ? item.width - item.contentWidth : 0, 0).x
                        if (!p.clip && (at < -1.5 || at + item.contentWidth > p.width + 1.5))
                            bad.push(what + " (across " + at.toFixed(1) + " to " + (at + item.contentWidth).toFixed(1) + ") leaves " + named(p))
                        break
                    }
                }
                if (item.clicked !== undefined && item.containsMouse === undefined && item.enabled && Theme.touch && item.height > 0 && item.width > 0 && item.focusPolicy !== undefined && (item.height < 43.5 || item.width < 43.5))
                    bad.push(where + ": a touch target of " + named(item))
                for (const c of item.children)
                    walk(c)
            }
            walk(root)
            return bad
        }

        function overlaps(root, where) {
            let texts = []
            const pages = []
            const walk = (item, clip) => {
                if (!item || !item.visible || item.opacity < 0.05)
                    return
                if (item !== root && flicks(item) && item.contentItem && item.width > 0) {
                    pages.push(item.contentItem)
                    return
                }
                if (item.radius !== undefined && item.color !== undefined && item.color.a > 0.98 && item.opacity > 0.98 && item.width > 20 && item.height > 14) {
                    const at = item.mapToItem(root, 0, 0)
                    const over = { x: Math.max(clip.x, at.x), y: Math.max(clip.y, at.y), r: Math.min(clip.r, at.x + item.width), b: Math.min(clip.b, at.y + item.height) }
                    texts = texts.filter(t => Math.min(t.r, over.r) - Math.max(t.x, over.x) < 1 || Math.min(t.b, over.b) - Math.max(t.y, over.y) < 1)
                }
                if (item.clip) {
                    const at = item.mapToItem(root, 0, 0)
                    clip = { x: Math.max(clip.x, at.x), y: Math.max(clip.y, at.y), r: Math.min(clip.r, at.x + item.width), b: Math.min(clip.b, at.y + item.height) }
                }
                if (item.paintedHeight !== undefined && item.text !== undefined && String(item.text).trim().length && item.width > 0) {
                    const left = item.horizontalAlignment === Text.AlignHCenter ? (item.width - item.contentWidth) / 2 : item.horizontalAlignment === Text.AlignRight ? item.width - item.contentWidth : 0
                    const down = item.verticalAlignment === Text.AlignVCenter ? (item.height - item.contentHeight) / 2 : item.verticalAlignment === Text.AlignBottom ? item.height - item.contentHeight : 0
                    const at = item.mapToItem(root, left, down)
                    const box = { x: Math.max(clip.x, at.x), y: Math.max(clip.y, at.y), r: Math.min(clip.r, at.x + item.contentWidth), b: Math.min(clip.b, at.y + item.contentHeight), text: String(item.text).slice(0, 30), item: item }
                    if (box.r - box.x > 3 && box.b - box.y > 3)
                        texts.push(box)
                }
                for (const c of Array.from(item.children).map((c, i) => [c, i]).sort((a, b) => a[0].z - b[0].z || a[1] - b[1]))
                    walk(c[0], clip)
            }
            const whole = root.parent && flicks(root.parent)
            walk(root, whole ? { x: -1e5, y: -1e5, r: 1e5, b: 1e5 } : { x: 0, y: 0, r: root.width, b: root.height })
            const bad = []
            for (let i = 0; i < texts.length; ++i) {
                for (let j = i + 1; j < texts.length; ++j) {
                    const a = texts[i], b = texts[j]
                    const w = Math.min(a.r, b.r) - Math.max(a.x, b.x)
                    const h = Math.min(a.b, b.b) - Math.max(a.y, b.y)
                    if (w > 2 && h > Math.min(a.b - a.y, b.b - b.y) * 0.3)
                        bad.push(where + ": \"" + a.text + "\" over \"" + b.text + "\" by " + w.toFixed(0) + "×" + h.toFixed(0) + " in " + named(a.item) + " and " + named(b.item))
                }
            }
            for (const page of pages)
                bad.push(...overlaps(page, where))
            return bad
        }

        function test_sizes_at_his_settings_are_the_ones_he_tuned() {
            make(["touch=1"], 411, 891)
            handset.textScale = 0.8
            compare([Theme.small, Theme.controlText, Theme.chipText, Theme.body, Theme.medium, Theme.large, Theme.title], [11, 12, 12, 12, 13, 18, 23])
            compare([Theme.control, Theme.controlLarge, Theme.ribbon, Theme.lanePhone, Theme.fit(52), Theme.fit(22), Theme.span(72), Theme.glyph(18)], [28, 34, 44, 244, 52, 22, 72, 18])
            handset.textScale = 1
            compare([Theme.small, Theme.body, Theme.medium, Theme.title], [14, 15, 16, 29])
            Theme.touch = false
            make([], 1440, 900)
            compare([Theme.small, Theme.controlText, Theme.chipText, Theme.body, Theme.medium, Theme.large, Theme.title], [12, 13, 13, 14, 16, 20, 26])
            compare([Theme.control, Theme.controlLarge, Theme.ribbon, Theme.railWidth, Theme.lanePage, Theme.drawerWidth, Theme.fit(52)], [28, 34, 40, 240, 300, 560, 52])
        }

        function test_every_text_follows_the_device_live() {
            const app = make(["screen=me"], 1440, 900)
            const sizes = () => {
                const out = []
                const walk = item => {
                    if (!item || !item.visible)
                        return
                    if (item.paintedHeight !== undefined && item.font !== undefined && String(item.text || "").length)
                        out.push([item, item.font.pixelSize])
                    for (const c of item.children)
                        walk(c)
                }
                walk(app)
                return out
            }
            const before = sizes()
            verify(before.length > 20)
            handset.textScale = 1.3
            wait(30)
            for (const [item, size] of before) {
                if (item.visible && item.objectName !== "letter")
                    verify(item.font.pixelSize > size, "\"" + String(item.text).slice(0, 40) + "\" stays at " + size + " in " + named(item))
            }
        }

        function test_bigger_text_never_shrinks_a_bigger_size() {
            for (const scale of [0.8, 0.85, 1, 1.15, 1.3, 1.5, 2, 3.1]) {
                handset.textScale = scale
                for (let n = 10; n < 40; ++n)
                    verify(Theme.sp(n + 1) >= Theme.sp(n), n + " at " + scale)
            }
        }

        function test_the_letters_of_a_shimmer_keep_together_when_the_size_changes() {
            const line = createTemporaryObject(shimmerComponent, top)
            verify(line)
            const reach = () => {
                const letters = Array.from(line.children).filter(c => c.visible && c.text !== undefined && c.text.length === 1)
                return Math.max(...letters.map(c => c.x + c.implicitWidth))
            }
            for (const scale of [2, 0.8, 1.3, 1]) {
                handset.textScale = scale
                wait(20)
                verify(Math.abs(reach() - line.implicitWidth) < 3, "at " + scale + " the letters reach " + reach() + " of " + line.implicitWidth)
            }
        }

        function test_the_font_is_p99s_or_the_devices_at_once() {
            const app = make(["screen=card"], 1440, 900)
            const families = () => {
                const seen = {}
                const walk = item => {
                    if (!item || item.parent && !item.visible && item.parent.visible)
                        return
                    if (item.font !== undefined && item.font.family !== undefined && item.text !== undefined && item.contentItem === undefined)
                        seen[item.font.family] = String(item.text).slice(0, 30) + " in " + named(item)
                    for (const c of item.children)
                        walk(c)
                }
                walk(app)
                return seen
            }
            compare(Theme.font, "default")
            compare(Object.keys(families()).filter(f => f !== "P99 Sans" && f !== "P99 Mono"), [], JSON.stringify(families()))
            Backend.setFont("system")
            compare(Theme.font, "system")
            wait(20)
            compare(Object.keys(families()).filter(f => f !== "Handset Sans" && f !== "P99 Mono"), [], JSON.stringify(families()))
            verify(families()["Handset Sans"])
            compare(Theme.mono, "P99 Mono", "the code font is chosen apart")
            handset.systemFont = "Handset Serif"
            verify(families()["Handset Serif"], "a font picked on the device meanwhile")
            handset.systemFont = "Handset Sans"
            Backend.setFont("default")
            compare(Object.keys(families()).filter(f => f.indexOf("Handset") === 0), [])
        }

        function test_the_code_font_is_jetbrains_mono_or_the_devices_at_once() {
            make([], 1440, 900)
            const code = createTemporaryObject(codeComponent, top)
            const seen = () => {
                const out = []
                const walk = item => {
                    if (item.font !== undefined && item.font.family !== undefined && item.text !== undefined && String(item.text).indexOf("let a") >= 0)
                        out.push(item.font.family)
                    for (const c of item.children)
                        walk(c)
                }
                walk(code)
                return out
            }
            compare(seen(), ["P99 Mono"])
            Backend.setCodeFont("system")
            compare(seen(), ["Handset Mono"])
            compare(Theme.sans, "P99 Sans")
            Backend.setFont("system")
            Backend.setCodeFont("jetbrains-mono")
            compare(seen(), ["P99 Mono"])
            compare(Theme.sans, "Handset Sans")
        }

        function shown(name) {
            tryVerify(() => Nav.pick(name) && Nav.pick(name).visible, 5000, name)
            return Nav.pick(name)
        }

        function textOf(item, name) {
            return findChild(item, name).text
        }

        function test_the_two_fonts_are_picked_from_their_menus_in_appearance() {
            make(["screen=me"], 1440, 900)
            const font = shown("font:row"), code = shown("code-font:row")
            wait(250)
            compare([textOf(font, "pick-title"), textOf(font, "pick-now"), textOf(code, "pick-title"), textOf(code, "pick-now")], ["Font style", "Default", "Code font", "JetBrains Mono"])
            const ticked = name => findChild(Nav.pick(name), "pick-tick").visible
            const icon = name => findChild(Nav.pick(name), "pick-icon").name
            const family = name => String(findChild(Nav.pick(name), "pick-name").font.family)
            mouseClick(font)
            tryCompare(font, "open", true)
            shown("font:system")
            compare([ticked("font:default"), ticked("font:system")], [true, false])
            compare([icon("font:default"), icon("font:system")], ["p99", "display"])
            mouseClick(Nav.pick("font:system"))
            tryCompare(font, "open", false)
            compare([Backend.font, Backend.settingsRaw.font, textOf(font, "pick-now")], ["system", "system", "System"])
            compare(Backend.codeFont, "jetbrains-mono")
            mouseClick(code)
            shown("code-font:system")
            compare([ticked("code-font:jetbrains-mono"), ticked("code-font:system")], [true, false])
            compare([family("code-font:jetbrains-mono"), family("code-font:system")], ["P99 Mono", "Handset Sans"])
            mouseClick(Nav.pick("code-font:system"))
            tryCompare(code, "open", false)
            compare([Backend.codeFont, Backend.settingsRaw.code_font, Backend.settingsRaw.font], ["system", "system", "system"])
            font.forceActiveFocus()
            keyClick(Qt.Key_Return)
            tryCompare(font, "open", true)
            keyClick(Qt.Key_Up)
            keyClick(Qt.Key_Return)
            tryCompare(font, "open", false)
            compare([Backend.font, Backend.codeFont], ["default", "system"])
            verify(font.activeFocus, "the row keeps the focus")
            keyClick(Qt.Key_Down)
            tryCompare(font, "open", true)
            keyClick(Qt.Key_Escape)
            tryCompare(font, "open", false)
            compare([Backend.font, Nav.view], ["default", "me"], "Escape closes the menu alone")
        }

        function test_the_fonts_kept_are_on_the_first_frame() {
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "screen=me"], width: 800, height: 600 })
            tryVerify(() => Backend.ready && app.started, 5000)
            const impl = createTemporaryObject(startedComponent, top)
            Backend.start(impl)
            compare([Backend.theme, Backend.font, Backend.codeFont], ["dark", "system", "system"], "before any answer")
            compare([Theme.sans, Theme.mono], ["Handset Sans", "Handset Mono"])
        }

        function test_both_font_menus_are_whole_at_every_text_size_data() {
            const out = []
            for (const face of [{ tag: "phone", w: 393, h: 852, touch: true, device: "handset" }, { tag: "tablet", w: 1032, h: 1376, touch: true, device: "handset" }, { tag: "desktop", w: 1440, h: 900, touch: false, device: "display" }])
                for (const scales of [[0.8, 1], [1.3, 2]])
                    out.push(Object.assign({}, face, { tag: face.tag + " " + scales.join(" and "), scales: scales }))
            return out
        }

        function test_both_font_menus_are_whole_at_every_text_size(data) {
            Theme.touch = data.touch
            top.width = data.w
            top.height = data.h
            make(["screen=me"], data.w, data.h)
            for (const scale of data.scales) {
                handset.textScale = scale
                wait(20)
                for (const [row, picks] of [["font:row", ["font:system", "font:default"]], ["code-font:row", ["code-font:system", "code-font:jetbrains-mono"]]]) {
                    for (const pick of picks) {
                        const at = data.tag + " at " + scale + ", " + pick
                        const line = shown(row)
                        reveal(line)
                        for (const name of ["pick-title", "pick-now"])
                            verify(whole(findChild(line, name)), at + ": " + name + " is whole, " + findChild(line, name).implicitWidth + " in " + findChild(line, name).width)
                        if (data.touch)
                            verify(line.height >= 44, at + ": the row is " + line.height)
                        line.show()
                        tryCompare(line, "open", true)
                        const option = shown(pick)
                        wait(20)
                        if (row === "font:row")
                            compare(findChild(Nav.pick("font:system"), "pick-icon").name, data.device, at)
                        for (const one of picks) {
                            const seat = Nav.pick(one), box = seat.mapToItem(top, 0, 0)
                            verify(whole(findChild(seat, "pick-name")), at + ": the words are whole")
                            verify(box.x >= 0 && box.y >= 0 && box.x + seat.width <= data.w && box.y + seat.height <= data.h, at + ": inside the window, " + [box.x, box.y, seat.width, seat.height])
                            if (data.touch)
                                verify(seat.height >= 44, at)
                        }
                        mouseClick(option)
                        tryCompare(line, "open", false)
                        compare(line.value, pick.slice(pick.indexOf(":") + 1), at)
                    }
                }
            }
        }

        function whole(words) {
            return words.implicitWidth <= words.width + 0.5
        }

        function reveal(item) {
            let page = item.parent
            while (page && !flicks(page))
                page = page.parent
            const y = item.mapToItem(page.contentItem, 0, 0).y
            page.contentY = Math.max(0, Math.min(page.contentHeight - page.height, y - page.height / 3))
            wait(20)
        }

        function test_motion_follows_the_device_alone() {
            Theme.still = Qt.binding(() => handset.stillMotion)
            Stage.keeps = false
            const app = make(["update=99.0.0", "staged=1"], 1440, 900)
            verify(Theme.fast > 0 && Theme.normal > 0)
            handset.stillMotion = true
            compare([Theme.fast, Theme.normal], [0, 0])
            const pose = () => {
                const out = []
                const walk = item => {
                    out.push([item.x, item.y, item.opacity, item.scale, item.rotation].join(","))
                    for (const c of item.children)
                        walk(c)
                }
                walk(app)
                return out.join(" ")
            }
            const moves = () => {
                const before = pose()
                wait(60)
                return pose() !== before
            }
            tryVerify(() => !moves(), 800, "nothing moves")
            wait(300)
            verify(!moves(), "and nothing starts again")
            handset.stillMotion = false
            verify(Theme.fast > 0)
            tryVerify(moves, 800, "it moves again, live")
            Theme.still = true
        }

        function test_nothing_is_cut_data() {
            const out = []
            const screens = ["board", "card", "waiting", "search", "me", "new", "spaces", "due", "assign", "project", "new-project", "door", "keys"]
            for (const size of ["phone 411 891 1 0.8 1 1.3 2", "small 360 640 1 2", "tablet 1032 1376 1 2", "desktop 1440 900 0 0.8 2"]) {
                const [name, w, h, touch, ...scales] = size.split(" ")
                for (const scale of scales.map(Number)) {
                    for (const screen of screens) {
                        if (screen === "keys" && touch === "1")
                            continue
                        out.push({ tag: name + " " + scale + " " + screen, w: Number(w), h: Number(h), touch: touch, scale: scale, screen: screen })
                    }
                }
            }
            return out
        }

        function test_nothing_is_cut(d) {
            handset.textScale = d.scale
            const app = make(["screen=" + d.screen, "touch=" + d.touch], d.w, d.h)
            let bad = []
            for (let tries = 0; tries < 10; ++tries) {
                wait(40)
                bad = faults(app, d.tag).concat(overlaps(app, d.tag))
                if (!bad.length)
                    break
            }
            verify(bad.length === 0, bad.length + " faults\n" + bad.slice(0, 12).join("\n"))
        }
    }
}
