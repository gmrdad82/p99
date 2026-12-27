import QtQuick
import QtTest
import QtQuick.Controls.Basic
import P99

Item {
    id: top
    width: 1440
    height: 1032

    Component { id: appComponent; App {} }
    Item { id: tipProbe; readonly property var tip: ToolTip.toolTip }

    property var filming: null
    FrameAnimation { running: top.filming !== null; onTriggered: top.filming() }

    TestCase {
        name: "FoldRail"
        when: windowShown

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
        }

        function initTestCase() {
            Theme.still = true
        }

        function cleanup() {
            Theme.still = true
            Theme.touch = false
            Nav.projectSheet = false
            Nav.spaceSheet = false
            Nav.sheet = ""
            Nav.view = "board"
        }

        function faces() {
            return [
                { tag: "desktop", w: 1440, h: 900, touch: false },
                { tag: "tablet-wide", w: 1376, h: 1032, touch: true }
            ]
        }

        function make(argv, w, h, touch) {
            wait(0)
            Nav.composing = false
            Nav.sheet = ""
            Nav.view = "board"
            Nav.projectSheet = false
            Nav.spaceSheet = false
            Theme.touch = !!touch
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(argv || []), width: w, height: h })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 5000)
            return app
        }

        function side(app) {
            const s = findChild(app, "side")
            verify(s)
            return s
        }

        function main(app) {
            const b = findChild(app, "board")
            verify(b)
            return b.mapToItem(app, 0, 0).x
        }

        function saved() {
            return Backend.impl.state.settings.rail || "open"
        }

        function tap(name) {
            const item = Nav.pick(name)
            verify(item, name)
            for (let p = item.parent; p; p = p.parent)
                if (p.contentY !== undefined && p.flickableDirection !== undefined) {
                    const y = item.mapToItem(p.contentItem, 0, 0).y
                    if (y < p.contentY || y + item.height > p.contentY + p.height)
                        p.contentY = Math.max(0, Math.min(p.contentHeight - p.height, y - p.height / 2))
                    break
                }
            wait(20)
            mouseClick(item)
        }

        function ready(app, item) {
            waitForItemPolished(item.parent)
            tryVerify(() => {
                const at = item.mapToItem(app, item.width / 2, item.height / 2)
                return item.enabled && item.opacity > 0 && at.x > 0 && at.x < side(app).width
            }, 3000, "the control stands where it can be pressed")
            waitForRendering(app.contentItem || app, 200)
        }

        function inStrip(app, item, tag) {
            verify(item && item.visible, tag + " shows on the strip")
            const at = item.mapToItem(app, 0, 0)
            verify(at.x >= 0 && at.x + item.width <= Theme.iconRail, tag + " sits inside the strip, at " + at.x)
        }

        function test_the_fold_control_folds_the_panel_to_the_strip_and_opens_it_again_data() {
            return faces()
        }

        function test_the_fold_control_folds_the_panel_to_the_strip_and_opens_it_again(d) {
            const app = make([], d.w, d.h, d.touch)
            compare(Nav.cls, "wide")
            compare(Backend.railFolded, false)
            compare(side(app).width, Theme.railWidth)
            compare(main(app), Theme.railWidth)
            const fold = Nav.pick("rail:fold")
            verify(fold, "the panel has its fold control")
            verify(Nav.pick("rail:unfold") === null, "the strip's open control is hidden while the panel is open")

            const row = Nav.pick("rail:brand")
            const r = row.mapToItem(app, 0, 0)
            const f = fold.mapToItem(app, 0, 0)
            verify(Math.abs((f.y + fold.height / 2) - (r.y + row.height / 2)) <= 0.5, "the fold control is centred on the brand row, " + (f.y + fold.height / 2) + " against " + (r.y + row.height / 2))
            const mark = findChild(row, "brand-mark")
            verify(mark.mapToItem(app, mark.width, 0).x <= f.x, "the brand ends before the fold control")
            compare(f.x + fold.width, Theme.railWidth - Theme.gapMedium, "the fold control keeps the panel's right margin")
            verify(fold.width >= (d.touch ? 32 : 28), "the fold control is " + fold.width + " wide")

            ready(app, fold)
            mouseClick(fold)
            tryVerify(() => Backend.railFolded, 5000)
            compare(saved(), "folded", "the fold is kept in the settings")
            tryCompare(side(app), "width", Theme.iconRail)
            compare(main(app), Theme.iconRail, "the board takes the panel's room")
            verify(Nav.pick("rail:fold") === null, "the panel is gone")
            const unfold = Nav.pick("rail:unfold")
            inStrip(app, unfold, "rail:unfold")

            ready(app, unfold)
            mouseClick(unfold)
            tryVerify(() => !Backend.railFolded, 5000)
            compare(saved(), "open")
            tryCompare(side(app), "width", Theme.railWidth)
            compare(main(app), Theme.railWidth)
            verify(Nav.pick("rail:fold") !== null)
        }

        function test_the_fold_is_remembered_across_a_restart_data() {
            return faces()
        }

        function test_the_fold_is_remembered_across_a_restart(d) {
            const first = make([], d.w, d.h, d.touch)
            Nav.foldRail()
            tryVerify(() => Backend.railFolded, 5000)
            const kept = saved()
            compare(kept, "folded")
            first.destroy()
            wait(50)
            const again = make(["rail=" + kept], d.w, d.h, d.touch)
            verify(Backend.railFolded, "the new window starts folded")
            compare(side(again).width, Theme.iconRail, "folded at once, with no fold played at start")
            compare(main(again), Theme.iconRail)
            verify(Nav.pick("rail:unfold") !== null)
            Nav.foldRail()
            tryVerify(() => !Backend.railFolded, 5000)
            compare(saved(), "open")
        }

        function test_the_bracket_key_folds_and_opens_on_a_wide_window_data() {
            return faces()
        }

        function test_the_bracket_key_folds_and_opens_on_a_wide_window(d) {
            const app = make([], d.w, d.h, d.touch)
            app.forceActiveFocus()
            keyClick("[")
            tryVerify(() => Backend.railFolded, 5000)
            tryCompare(side(app), "width", Theme.iconRail)
            keyClick("[")
            tryVerify(() => !Backend.railFolded, 5000)
            tryCompare(side(app), "width", Theme.railWidth)
        }

        function test_the_keys_sheet_lists_the_fold_key() {
            const app = make([], 1440, 900, false)
            Nav.keysSheet = true
            const words = []
            const walk = item => {
                if (!item)
                    return
                if (item.visible && typeof item.text === "string")
                    words.push(item.text)
                for (const c of item.children || [])
                    walk(c)
            }
            wait(50)
            walk(app)
            Nav.keysSheet = false
            verify(words.indexOf("fold or open the side panel") >= 0, "the keys sheet names the fold")
        }

        function test_the_fold_is_eased() {
            const app = make([], 1440, 900, false)
            Theme.still = false
            const s = side(app)
            const from = s.width
            const seen = []
            top.filming = () => { if (s.width < from) seen.push({ t: (seen.length + 1) * 16, w: s.width }) }
            Nav.foldRail()
            tryVerify(() => s.width === Theme.iconRail, 10000)
            top.filming = null
            verify(seen.length * 16 < 600, "the fold took " + seen.length + " frames")
            compare(s.width, Theme.iconRail)
            const between = seen.filter(x => x.w > Theme.iconRail + 0.5 && x.w < from - 0.5)
            verify(between.length >= 3, "the panel passes through " + between.length + " widths: " + JSON.stringify(seen))
            for (let i = 1; i < seen.length; ++i)
                verify(seen[i].w <= seen[i - 1].w, "the width only shrinks")
            const ahead = between.filter(x => (from - x.w) / (from - Theme.iconRail) > x.t / Theme.normal + 0.1)
            verify(ahead.length > 0, "the fold decelerates, ahead of a straight line early on: " + JSON.stringify(seen))
            Theme.still = true
            Nav.foldRail()
            tryVerify(() => !Backend.railFolded, 5000)
        }

        function test_the_strip_offers_every_entry_of_the_panel_data() {
            return faces()
        }

        function test_the_strip_offers_every_entry_of_the_panel(d) {
            const app = make(["kept=1"], d.w, d.h, d.touch)
            tryVerify(() => Backend.sorts.projects === "smart", 5000)
            const open = ["rail:space", "rail:waiting", "rail:all", "rail:me"]
            for (let i = 0; i < Backend.projects.count; ++i)
                open.push("rail:" + Backend.projects.get(i).name)
            if (Backend.canAddProject())
                open.push("rail:newproject")
            if (Backend.forgottenNow.count > 0)
                open.push("rail:forgotten")
            if (Backend.archivedNow.count > 0)
                open.push("rail:archived")
            for (const tag of open)
                verify(Nav.pick(tag) !== null, tag + " is on the open panel")
            verify(Backend.waiting.count > 0, "the sample waits on the person")

            Nav.foldRail()
            tryCompare(side(app), "width", Theme.iconRail)
            for (const tag of open) {
                const item = Nav.pick(tag)
                inStrip(app, item, tag)
                const tip = item.tip !== undefined ? item.tip : ""
                verify(tip.length > 0, tag + " names itself on hover")
            }
            const waiting = Nav.pick("rail:waiting")
            verify(waiting.tip.indexOf("Waiting on you") === 0 && waiting.tip.indexOf(String(Backend.waiting.count)) > 0, waiting.tip)
            const badge = findChild(waiting, "pill")
            verify(badge && badge.visible, "the strip shows the waiting count")
            const words = []
            for (const c of badge.children)
                if (typeof c.text === "string")
                    words.push(c.text)
            verify(words.indexOf(String(Backend.waiting.count)) >= 0, "the badge reads " + words)

            const under = Nav.pick("rail:board")
            tryVerify(() => waiting.mapToItem(app, 0, 0).y >= under.mapToItem(app, 0, under.height).y, 5000, "the strip is laid out, Waiting on you under the board")
            mouseMove(waiting, waiting.width / 2, waiting.height / 2)
            tryVerify(() => tipProbe.tip && tipProbe.tip.visible && tipProbe.tip.text === waiting.tip, 5000, "the tooltip names the spot")
            mouseMove(app, d.w - 10, d.h - 10)

            const name = Backend.projects.get(1).name
            tap("rail:" + name)
            tryCompare(Backend, "project", name)
            tap("rail:all")
            tryCompare(Backend, "project", "")
            tap("rail:waiting")
            tryCompare(Nav, "view", "waiting")
            tap("rail:me")
            tryCompare(Nav, "view", "me")
            Nav.view = "board"
            tap("rail:space")
            tryCompare(Nav, "spaceSheet", true)
            Nav.spaceSheet = false
            if (Backend.archivedNow.count > 0) {
                tap("rail:archived")
                tryCompare(Nav, "projectSheet", true)
                Nav.projectSheet = false
            }
            if (Backend.forgottenNow.count > 0) {
                tap("rail:forgotten")
                tryCompare(Nav, "projectSheet", true)
                Nav.projectSheet = false
            }
            if (Backend.canAddProject()) {
                tap("rail:newproject")
                tryCompare(Nav, "sheet", "project")
                Nav.sheet = ""
            }
            Nav.foldRail()
            tryVerify(() => !Backend.railFolded, 5000)
        }

        function test_the_folded_strip_keeps_all_spaces_data() {
            return faces()
        }

        function test_the_folded_strip_keeps_all_spaces(d) {
            const app = make(["kept=1"], d.w, d.h, d.touch)
            tryVerify(() => Backend.spaces.count === 3 && Backend.sorts.projects === "smart", 5000)
            Nav.foldRail()
            tryCompare(side(app), "width", Theme.iconRail)
            Backend.setAllSpaces(true)
            tryVerify(() => Backend.allSpaces && Backend.boardKnown && Object.keys(Backend.frontBySpace).length > 1, 5000)
            const all = Nav.pick("rail:all")
            verify(all.tip.indexOf("All projects · " + Backend.everyOpen) === 0, all.tip)
            verify(Nav.pick("rail:space").tip === "All spaces")
            let picked = null
            for (let i = 0; i < Backend.spaces.count; ++i) {
                const s = Backend.spaces.get(i)
                const rows = Backend.frontBySpace[s.slug] || []
                if (!rows.length)
                    continue
                inStrip(app, Nav.pick("rail:space:" + s.slug), "rail:space:" + s.slug)
                for (const p of rows) {
                    const spot = Nav.pick("rail:" + s.slug + "/" + p.name)
                    inStrip(app, spot, s.slug + "/" + p.name)
                    verify(spot.tip.indexOf(p.name) === 0 && spot.tip.indexOf(s.name) > 0, spot.tip)
                }
                if (s.slug !== Backend.space && !picked)
                    picked = { slug: s.slug, name: rows[0].name }
            }
            verify(picked, "another space has projects")
            if (Backend.forgottenNow.count > 0) {
                tap("rail:forgotten")
                tryCompare(Nav, "projectSheet", true)
                Nav.projectSheet = false
            }
            if (Backend.archivedNow.count > 0) {
                tap("rail:archived")
                tryCompare(Nav, "projectSheet", true)
                Nav.projectSheet = false
            }
            tap("rail:" + picked.slug + "/" + picked.name)
            tryVerify(() => Backend.allSpaces && Backend.isChosen(picked.slug, picked.name), 5000, "the project is chosen in All spaces")
            verify(Backend.railFolded, "picking from the strip keeps it folded")
            Backend.setAllSpaces(false)
            Nav.foldRail()
            tryVerify(() => !Backend.railFolded, 5000)
        }

        function test_medium_keeps_its_strip_with_no_fold() {
            const app = make(["rail=folded"], 1032, 1376, true)
            compare(Nav.cls, "medium")
            compare(side(app).width, Theme.iconRail)
            verify(Nav.pick("rail:fold") === null && Nav.pick("rail:unfold") === null, "medium has no fold control")
            app.forceActiveFocus()
            keyClick("[")
            wait(50)
            verify(Backend.railFolded, "the key does nothing at medium")
            compare(side(app).width, Theme.iconRail)
            verify(Nav.pick("rail:waiting") !== null)
        }

        function test_phones_are_unchanged_data() {
            return [{ tag: "open", rail: "open" }, { tag: "folded", rail: "folded" }]
        }

        function test_phones_are_unchanged(d) {
            const app = make(["rail=" + d.rail], 393, 852, true)
            compare(Nav.cls, "narrow")
            compare(side(app).width, 0)
            compare(main(app), 0)
            verify(Nav.pick("rail:fold") === null && Nav.pick("rail:unfold") === null, "a phone has no fold control")
            verify(!Nav.foldRail(), "a phone does not fold")
            compare(Backend.railFolded, d.rail === "folded")
        }

        function test_the_strip_shows_a_restart_icon_above_the_avatar_only_while_an_update_waits_and_a_click_restarts() {
            const app = make([], 1440, 900, false)
            verify(Backend.desktop)
            Nav.foldRail()
            tryCompare(side(app), "width", Theme.iconRail)
            compare(Nav.pick("rail:restart"), null, "no icon while no update waits")
            Backend.impl.announceUpdate("5.1.0", false)
            tryCompare(Backend, "updateVersion", "5.1.0")
            compare(Nav.pick("rail:restart"), null, "no restart icon for an update not yet downloaded")
            Backend.impl.announceUpdate("5.1.0", true)
            tryCompare(Backend, "updateStaged", "5.1.0")
            tryVerify(() => Nav.pick("rail:restart") !== null, 5000, "the icon shows once the update is downloaded")
            const icon = Nav.pick("rail:restart")
            inStrip(app, icon, "rail:restart")
            compare(icon.name, "restart")
            compare(icon.colour, Theme.accent)
            const me = Nav.pick("rail:me")
            verify(icon.mapToItem(app, 0, 0).y + icon.height <= me.mapToItem(app, 0, 0).y, "the icon sits above the avatar")
            const hit = Nav.pick("update-dot:hit")
            verify(hit && hit.visible)
            mouseMove(hit, hit.width / 2, hit.height / 2)
            tryVerify(() => tipProbe.tip && tipProbe.tip.visible && tipProbe.tip.text === "Restart to update · P99 5.1.0", 5000, "the tooltip says what a click does")
            compare(Backend.impl.restarted, false)
            mouseClick(hit)
            tryVerify(() => Backend.impl.restarted, 5000, "a click restarts into the new version")
            verify(!Nav.pick("update-dot:popup") || !Nav.pick("update-dot:popup").visible, "the click restarts at once, with no popup in between")
            mouseMove(app, 1430, 890)
            Nav.foldRail()
            tryVerify(() => !Backend.railFolded, 5000)
        }

        function test_the_restart_icon_on_the_strip_is_reached_and_pressed_from_the_keyboard() {
            const app = make(["update=5.1.0", "staged=1"], 1440, 900, false)
            Nav.foldRail()
            tryCompare(side(app), "width", Theme.iconRail)
            tryVerify(() => Nav.pick("rail:restart") !== null, 5000)
            const hit = Nav.pick("update-dot:hit")
            verify(hit.activeFocusOnTab, "Tab reaches the icon")
            hit.forceActiveFocus()
            verify(hit.activeFocus)
            keyClick(Qt.Key_Return)
            tryVerify(() => Backend.impl.restarted, 5000, "Return restarts into the new version")
            Nav.foldRail()
            tryVerify(() => !Backend.railFolded, 5000)
        }

        function test_the_open_panel_shows_the_same_icon_beside_the_avatar_and_it_opens_the_restart_words() {
            const app = make(["update=5.1.0", "staged=1"], 1440, 900, false)
            verify(!Backend.railFolded)
            tryVerify(() => Nav.pick("update-dot:icon") !== null, 5000)
            compare(Nav.pick("rail:restart"), null)
            mouseClick(Nav.pick("update-dot:hit"))
            tryVerify(() => Nav.pick("update-dot:act") !== null && Nav.pick("update-dot:act").text === "Restart to update", 5000)
            compare(Nav.pick("update-dot:words").text, "P99 5.1.0 is ready. Restart to update.")
            compare(Backend.impl.restarted, false, "the open panel asks first")
            keyClick(Qt.Key_Escape)
        }
    }
}
