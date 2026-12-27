import QtQuick
import QtTest
import QtQuick.Controls.Basic
import P99
import "../qml/P99/Markdown.js" as Md

Item {
    id: top
    width: 2560
    height: 1440
    property int chooserAsked: 0

    Component { id: appComponent; App {} }
    Item { id: tipProbe; readonly property var tip: ToolTip.toolTip }
    Component { id: pickerComponent; MentionPicker {} }
    Component { id: iconComponent; Icon {} }
    Timer {
        id: beat
        interval: 4
        repeat: true
        property double last: 0
        property double worst: 0
        onTriggered: {
            const n = Date.now()
            if (last > 0)
                worst = Math.max(worst, n - last)
            last = n
        }
    }

    TestCase {
        name: "App"
        when: windowShown

        SignalSpy { id: refusals; target: Backend; signalName: "failed" }

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
            Theme.touch = false
            Nav.composing = false
            Nav.peopleSheet = false
            Nav.spaceSheet = false
            Nav.sheet = ""
        }

        function cleanup() {
            Theme.still = true
            Nav.keyboardRect = null
            Backend.search("")
        }

        function initTestCase() {
            Theme.still = true
            Backend.pictureChooser = () => { top.chooserAsked++; return "file:///fixtures/face.png" }
        }

        function make(argv, w, h) {
            wait(0)
            Nav.composing = false
            Nav.peopleSheet = false
            Nav.spaceSheet = false
            Nav.sheet = ""
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(argv || []), width: w || 2560, height: h || 1440 })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 5000)
            return app
        }

        function laneBox(name) {
            const lane = Nav.pick(name)
            verify(lane, name)
            const p = lane.mapToItem(top, 0, 0)
            return { x: p.x, width: lane.width }
        }

        function laneName(i) {
            return Nav.cls === "narrow" ? "lanelist:narrow:" + i : "lane:" + Nav.cls + ":" + i
        }

        function settled(app) {
            const drawer = findChild(app, "drawer")
            verify(drawer)
            tryVerify(() => Math.abs(drawer.x - (app.width - drawer.width)) < 0.5, 5000, "drawer settles open")
            return drawer
        }

        function totals() {
            return Backend.lanes.map(m => m.count)
        }

        function test_width_classes_data() {
            return [
                { tag: "desktop", w: 2560, h: 1440, cls: "wide" },
                { tag: "half", w: 1280, h: 1440, cls: "wide" },
                { tag: "tablet", w: 1032, h: 1376, cls: "medium" },
                { tag: "phone-wide", w: 852, h: 393, cls: "medium" },
                { tag: "phone", w: 393, h: 852, cls: "narrow" }
            ]
        }

        function test_width_classes(d) {
            make([], d.w, d.h)
            compare(Nav.cls, d.cls)
            if (d.cls === "narrow")
                verify(Nav.pick("lanelist:narrow:" + Nav.lane))
            else
                verify(Nav.pick("lane:" + d.cls + ":0"))
        }

        function test_drawer_keeps_lanes_data() {
            return [
                { tag: "wide", w: 2560, h: 1440, lanes: [0, 3, 5] },
                { tag: "wide-half", w: 1280, h: 1440, lanes: [0, 1, 2] },
                { tag: "medium", w: 1032, h: 1376, lanes: [0, 1] },
                { tag: "narrow", w: 393, h: 852, lanes: null }
            ]
        }

        function test_drawer_keeps_lanes(d) {
            const app = make([], d.w, d.h)
            const lanes = d.lanes || [Nav.lane]
            tryVerify(() => {
                const at = lanes.map(i => laneBox(laneName(i)))
                return at.every((b, i) => b.width > 0 && (i === 0 || b.x >= at[i - 1].x + at[i - 1].width))
            }, 3000, "the lanes stand side by side")
            const before = lanes.map(i => laneBox(laneName(i)))
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12", 5000)
            const drawer = settled(app)
            const after = lanes.map(i => laneBox(laneName(i)))
            for (let i = 0; i < before.length; ++i) {
                compare(after[i].x, before[i].x, "lane x " + lanes[i])
                compare(after[i].width, before[i].width, "lane width " + lanes[i])
            }
            if (Nav.cls === "narrow")
                compare(drawer.width, d.w)
            else if (Nav.cls === "wide")
                compare(drawer.width, Math.max(Theme.drawerWidth, Math.min(720, Math.round(d.w * 0.32))))
            else
                fuzzyCompare(drawer.width, Math.max(440, Math.min(720, d.w * 0.6)), 1)
        }

        function test_a_click_outside_closes_the_card_and_keeps_a_half_written_comment() {
            const app = make([], 1600, 900)
            Nav.open("BUG-12", "juniper")
            settled(app)
            Nav.replyText = "half a thought"
            wait(Application.styleHints.mouseDoubleClickInterval + 50)
            const lane = Nav.pick(laneName(0))
            const list = findChild(app, "drawer")
            mouseClick(list, 40, 200)
            wait(50)
            compare(Nav.openKey, "BUG-12", "a click inside keeps it")
            mouseClick(lane, lane.width / 2, lane.height - 6)
            tryCompare(Nav, "openKey", "")
            Nav.open("BUG-12", "juniper")
            compare(Nav.replyText, "half a thought")
            settled(app)
            Nav.editing = true
            wait(Application.styleHints.mouseDoubleClickInterval + 50)
            mouseClick(lane, lane.width / 2, lane.height - 6)
            wait(50)
            compare(Nav.openKey, "BUG-12", "what is being edited stays")
            Nav.editing = false
            mousePress(lane, lane.width / 2, lane.height - 6)
            mouseMove(lane, lane.width / 2 + 60, lane.height - 6)
            mouseMove(lane, lane.width / 2 + 120, lane.height - 6)
            mouseRelease(lane, lane.width / 2 + 120, lane.height - 6)
            wait(50)
            compare(Nav.openKey, "BUG-12", "a drag is no click")
            Nav.replyText = ""
        }

        function test_another_card_waits_until_the_open_one_has_slid_out() {
            const app = make([], 1600, 900)
            Nav.open("BUG-12", "juniper")
            const drawer = settled(app)
            Theme.still = false
            wait(Application.styleHints.mouseDoubleClickInterval + 50)
            const tile = Nav.pick("tile:BUG-31")
            verify(tile)
            const key = tile.cardKey
            const seen = []
            const note = () => seen.push([Math.round(drawer.x), Nav.openKey])
            drawer.xChanged.connect(note)
            mouseClick(tile, 142, 60)
            compare(Nav.openKey, "BUG-12", "the content does not change in place")
            tryCompare(Nav, "openKey", key, 3000)
            settled(app)
            drawer.xChanged.disconnect(note)
            compare(Nav.openKey, key)
            const out = seen.filter(s => s[1] === "BUG-12").map(s => s[0])
            const back = seen.filter(s => s[1] === key).map(s => s[0])
            verify(Math.max.apply(null, out) >= app.width, "it left to the right: " + out.join())
            verify(back.length > 1 && back[0] > back[back.length - 1], "the new one came from there: " + back.join())
            Theme.still = true
        }

        function test_drawer_full_on_phone() {
            const app = make([], 393, 852)
            Nav.open("BUG-12", "juniper")
            const drawer = settled(app)
            compare(drawer.width, 393)
            compare(drawer.x, 0)
        }

        function test_mentions_by_username_and_name() {
            make([])
            const byUser = Backend.peopleMatching("tom", "juniper").map(p => p.username)
            verify(byUser.indexOf("tomas.r") >= 0, JSON.stringify(byUser))
            const byName = Backend.peopleMatching("Reyes", "juniper").map(p => p.username)
            compare(byName, ["tomas.r"])
            const byFirst = Backend.peopleMatching("lena", "juniper").map(p => p.username)
            compare(byFirst, ["lena.b"])
            const picker = createTemporaryObject(pickerComponent, top, { query: "Brandt", space: "juniper", width: 300 })
            compare(picker.matches.length, 1)
            compare(picker.matches[0].username, "lena.b")
            compare(Backend.peopleMatching("zz-nobody", "juniper").length, 0)
        }

        function test_theme_switch() {
            make([])
            Backend.setTheme("dark")
            tryCompare(Theme, "mode", "dark")
            verify(Theme.dark)
            Backend.setTheme("light")
            tryCompare(Theme, "mode", "light")
            verify(!Theme.dark)
            Backend.setTheme("system")
            tryCompare(Theme, "mode", "system")
        }

        function test_rail_footer_icons() {
            make([], 2560, 1440)
            mouseMove(Nav.pick("rail:settings"))
            tryVerify(() => lookSlot().width > 0)
            waitForItemPolished(lookSlot().parent)
            const names = { light: "Light", dark: "Dark", system: "Auto" }
            for (const id of ["light", "dark", "system"]) {
                const cell = Nav.pick("rail:theme:" + id)
                verify(cell, id)
                compare(cell.Accessible.name, names[id])
                compare(cell.Accessible.role, Accessible.RadioButton)
                mouseClick(cell)
                tryCompare(Theme, "mode", id)
                compare(Backend.theme, id)
                verify(cell.Accessible.checked)
            }
            mouseClick(Nav.pick("rail:theme:dark"))
            tryCompare(Theme, "mode", "dark")
            verify(Theme.dark)
            const foot = Nav.pick("rail:me").parent.parent
            const words = []
            const walk = it => { for (const c of it.children) { if (c.visible && c.text !== undefined) words.push(String(c.text)); walk(c) } }
            walk(foot)
            for (const w of ["Light", "Dark", "Auto", "Settings"])
                verify(words.indexOf(w) < 0, "no label " + w + " in " + JSON.stringify(words))
            const cog = Nav.pick("rail:settings")
            compare(cog.Accessible.name, "Settings")
            mouseClick(cog)
            tryCompare(Nav, "view", "me")
        }

        function test_rail_theme_switch_by_keys() {
            make([], 2560, 1440)
            Backend.setTheme("light")
            tryCompare(Theme, "mode", "light")
            Nav.pick("rail:settings").forceActiveFocus()
            tryVerify(() => lookSlot().width > 0)
            waitForItemPolished(lookSlot().parent)
            keyClick(Qt.Key_Backtab, Qt.ShiftModifier)
            verify(Nav.pick("rail:theme:light").activeFocus)
            keyClick(Qt.Key_Right)
            tryCompare(Theme, "mode", "dark")
            verify(Nav.pick("rail:theme:dark").activeFocus)
            keyClick(Qt.Key_Right)
            tryCompare(Theme, "mode", "system")
            keyClick(Qt.Key_Left)
            tryCompare(Theme, "mode", "dark")
            const cog = Nav.pick("rail:settings")
            cog.forceActiveFocus()
            keyClick(Qt.Key_Return)
            tryCompare(Nav, "view", "me")
            Backend.setTheme("system")
        }

        function away() {
            mouseMove(top, 1200, 700)
        }

        function lookSlot() {
            const all = (Nav.items["rail:look"] || []).filter(i => i)
            verify(all.length > 0)
            return all[all.length - 1]
        }

        function test_rail_look_shows_only_while_the_cog_or_the_switch_is_hovered() {
            make([], 2560, 1440)
            away()
            const slot = lookSlot()
            tryCompare(slot, "width", 0)
            verify(!slot.visible)
            waitForItemPolished(slot.parent)
            const me = Nav.pick("rail:me")
            const roomy = me.width
            mouseMove(Nav.pick("rail:settings"))
            tryVerify(() => slot.visible && slot.width > 0)
            waitForItemPolished(slot.parent)
            tryVerify(() => me.width < roomy, 5000, me.width + " < " + roomy)
            const dark = Nav.pick("rail:theme:dark")
            mouseMove(dark)
            wait(450)
            verify(slot.width > 0, "kept while over the switch")
            mouseClick(dark)
            tryCompare(Theme, "mode", "dark")
            away()
            wait(100)
            verify(slot.width > 0, "kept while crossing")
            tryCompare(slot, "width", 0, 5000)
            tryCompare(me, "width", roomy)
            Backend.setTheme("system")
        }

        function test_rail_look_shows_when_the_cog_has_focus() {
            make([], 2560, 1440)
            away()
            const slot = lookSlot()
            tryCompare(slot, "width", 0)
            Nav.pick("rail:settings").forceActiveFocus()
            tryVerify(() => slot.visible && slot.width > 0)
        }

        function test_rail_look_is_left_to_settings_on_touch() {
            make(["touch=1"], 1376, 1032)
            compare(Nav.cls, "wide")
            away()
            const slot = lookSlot()
            tryVerify(() => !slot.visible && slot.width === 0, 5000, "no theme switch in the side panel on a touch screen")
            Nav.go("me")
            verify(reach("theme:dark") !== null, "Settings still has it")
            Theme.touch = false
        }

        function test_look_stays_in_settings_on_a_phone() {
            make(["touch=1", "os=phone"], 393, 852)
            Nav.go("me")
            const dark = reach("theme:dark")
            verify(dark.visible)
            mouseClick(dark)
            tryCompare(Theme, "mode", "dark")
            Backend.setTheme("system")
        }

        function test_an_icon_builds_only_its_own_glyph() {
            const icon = createTemporaryObject(iconComponent, top, { name: "cog" })
            let items = 0
            const count = it => { items++; for (const c of it.children) count(c) }
            count(icon)
            verify(items < 30, items)
            icon.name = "moon"
            items = 0
            count(icon)
            verify(items < 8, items)
        }

        function quickest(times, run) {
            let best = Infinity
            for (let i = 0; i < times; ++i) {
                const from = Date.now()
                run(i)
                best = Math.min(best, Date.now() - from)
            }
            return best
        }

        function test_look_switch_is_one_frame() {
            const app = make(["cards=400"], 2560, 1440)
            Backend.setTheme("light")
            tryCompare(Theme, "shade", 0)
            wait(50)
            Theme.still = false
            let steps = 0
            const onShade = () => steps++
            Theme.shadeChanged.connect(onShade)
            Backend.setTheme("dark")
            tryVerify(() => Theme.shade === 1, 5000)
            wait(60)
            Theme.shadeChanged.disconnect(onShade)
            compare(steps, 1)
            verify(!findChild(app, "veil"), "no snapshot cross-fade")
            const flip = i => {
                Backend.setTheme(i % 2 ? "dark" : "light")
                waitForRendering(app)
            }
            const yard = () => quickest(1, () => {
                const rows = []
                for (let i = 0; i < 20000; ++i)
                    rows.push({ key: "k" + (i * 7919) % 20000, at: i })
                rows.sort((x, y) => x.key < y.key ? -1 : 1)
            })
            let turn = quickest(6, flip)
            let least = Math.max(100, yard() * 2)
            for (let more = 0; more < 5 && turn >= least; ++more) {
                turn = quickest(6, flip)
                least = Math.max(100, yard() * 2)
            }
            Theme.still = true
            verify(turn < least, "a switch held the UI thread " + turn + " ms, over " + least + " ms")
            Backend.setTheme("system")
        }

        SignalSpy { id: happenedSpy; signalName: "happened" }

        function test_live_is_a_label() {
            make([], 2560, 1440)
            const label = Nav.pick("sync:label")
            verify(label)
            compare(label.Accessible.name, "Sync: Live")
            compare(label.Accessible.description, "Realtime events")
            verify(!Nav.pick("sync:retry"))
            const walk = it => { let n = 0; for (const c of it.data) { if (c instanceof TapHandler || c instanceof MouseArea) n++; if (c.children !== undefined) n += walk(c) } return n }
            compare(walk(label.parent.parent), 0)
            happenedSpy.target = Backend.impl
            happenedSpy.clear()
            mouseClick(label)
            wait(50)
            compare(happenedSpy.count, 0)
        }

        function test_offline_label_offers_retry() {
            make(["offline=1"], 2560, 1440)
            tryVerify(() => Backend.offline, 5000)
            const label = Nav.pick("sync:label")
            compare(label.Accessible.name, "Sync: Offline")
            compare(label.Accessible.description, "No connection. Changes go out when you are back.")
            const retry = Nav.pick("sync:retry")
            verify(retry)
            happenedSpy.target = Backend.impl
            happenedSpy.clear()
            mouseClick(retry)
            tryVerify(() => happenedSpy.count > 0, 5000)
        }

        function test_move_updates_counts() {
            make([])
            const before = totals()
            const key = Backend.lanes[0].get(0).key
            Backend.move(key, "planned", 0)
            compare(Backend.lanes[0].count, before[0] - 1)
            compare(Backend.lanes[1].count, before[1] + 1)
            compare(Backend.lanes[1].get(0).key, key)
            wait(0)
            compare(totals()[0], before[0] - 1)
            compare(totals()[1], before[1] + 1)
            compare(Backend.lanes[1].get(0).key, key)
        }

        function test_move_within_lane() {
            make([])
            const lane = Backend.lanes[1]
            const first = lane.get(0).key
            const count = lane.count
            Backend.move(first, "planned", 2)
            tryVerify(() => lane.get(1).key === first || lane.get(2).key === first, 5000)
            compare(lane.count, count)
            verify(lane.get(0).key !== first)
        }

        function test_new_card_appears_in_its_lane() {
            make([])
            const before = Backend.lanes[0].count
            let made = null
            Backend.newCard({ space: "juniper", project: "Checkout", kind: "bug", title: "Gift card balance shows zero after paying", body: "", assignee: "", due: "", files: [] }, r => made = r)
            tryVerify(() => made !== null, 5000)
            tryCompare(Backend.lanes[0], "count", before + 1)
            let found = false
            for (let i = 0; i < Backend.lanes[0].count; ++i)
                if (Backend.lanes[0].get(i).title === "Gift card balance shows zero after paying")
                    found = true
            verify(found)
        }

        function test_offline_banner() {
            const app = make([])
            compare(Nav.pick("banner"), null)
            const content = findChild(app, "content")
            const y = content.y, h = content.height
            Backend.impl.setOffline(true)
            tryVerify(() => Backend.offline, 5000)
            Backend.assign("BUG-31", "jun")
            tryVerify(() => Backend.queued === 1, 5000)
            tryVerify(() => Nav.pick("banner") !== null, 5000)
            compare(Nav.pick("banner:words").text, "Offline · 1 change waits")
            compare(content.y, y, "the board stays where it is")
            compare(content.height, h)
            Backend.impl.setOffline(false)
            tryVerify(() => !Backend.offline && Backend.queued === 0, 5000)
            tryVerify(() => Nav.pick("banner") === null, 5000)
            compare(content.y, y)
        }

        function test_a_change_that_goes_out_at_once_is_sent_without_a_word() {
            const app = make([])
            const banner = findChild(app, "floats").children[0]
            Backend.queued = 1
            wait(400)
            verify(!banner.visible)
            Backend.queued = 0
            wait(2600)
            verify(!banner.visible)
            Backend.queued = 2
            tryVerify(() => banner.shown, 5000)
            compare(banner.said, "Sending 2 changes…")
            Backend.queued = 0
            tryVerify(() => !banner.visible, 5000)
        }

        function test_the_pill_opens_on_a_press_and_never_moves_the_board_data() {
            return [{ tag: "desktop", w: 1400, h: 900 }, { tag: "phone", w: 393, h: 852 }]
        }

        function test_the_pill_opens_on_a_press_and_never_moves_the_board(d) {
            const app = make([], d.w, d.h)
            const content = findChild(app, "content")
            const y = content.y, h = content.height
            Backend.impl.setOffline(true)
            tryVerify(() => Nav.pick("banner") !== null && Nav.pick("banner").opacity === 1, 5000)
            const pill = Nav.pick("banner")
            compare(Nav.pick("banner:words").text, "Offline")
            verify(pill.width <= d.w - 32)
            wait(0)
            mouseClick(pill)
            tryVerify(() => Nav.pick("banner:words").text.indexOf("Offline. No network") === 0, 5000, "open " + pill.open + ", shown " + pill.shown + ", whole " + pill.saidWhole)
            compare(content.y, y)
            compare(content.height, h)
            tryVerify(() => pill.height >= Nav.pick("banner:words").height + 16, 5000)
            mouseClick(pill)
            tryVerify(() => !pill.visible, 5000)
            compare(content.y, y)
            Backend.impl.setOffline(false)
            tryVerify(() => !Backend.offline, 5000)
        }

        function test_coming_back_to_the_app_reads_every_space_at_once() {
            make([])
            const before = Backend.impl.synced
            Nav.appState = Qt.ApplicationInactive
            Nav.appState = Qt.ApplicationActive
            compare(Backend.impl.synced, before, "a look at another window asks for nothing")
            for (const away of [Qt.ApplicationSuspended, Qt.ApplicationHidden]) {
                const was = Backend.impl.synced
                Nav.appState = Qt.ApplicationInactive
                Nav.appState = away
                Nav.appState = Qt.ApplicationInactive
                compare(Backend.impl.synced, was)
                Nav.appState = Qt.ApplicationActive
                tryCompare(Backend.impl, "synced", was + 1)
            }
            Nav.appState = Qt.binding(() => Qt.application.state)
        }

        function test_going_offline_says_when_the_cards_were_last_read_not_when_the_app_opened() {
            make([])
            for (let i = 0; i < Backend.spaces.count; ++i)
                Backend.spaces.setProperty(i, "readAt", "2020-01-01T00:00:00.000Z")
            Backend.impl.setOffline(true)
            tryVerify(() => Backend.offline, 5000)
            tryVerify(() => Backend.spaceInfo(Backend.space).readAt.indexOf("2020") < 0, 5000)
            Backend.impl.setOffline(false)
            tryVerify(() => !Backend.offline, 5000)
        }

        function test_a_paused_space_says_it_reached_its_cloudflare_daily_limit_and_the_reset_or_an_upgrade_brings_it_back_data() {
            return [{ tag: "owner", argv: ["paused=1"] }, { tag: "viewer", argv: ["paused=1", "viewer=1"] }]
        }

        function test_a_paused_space_says_it_reached_its_cloudflare_daily_limit_and_the_reset_or_an_upgrade_brings_it_back(data) {
            make(data.argv)
            tryVerify(() => Backend.resting, 5000)
            tryVerify(() => Nav.pick("banner") !== null, 5000)
            const words = Nav.pick("banner:words")
            compare(words.text, "Taking a break")
            Nav.sayingSync()
            verify(words.text.indexOf(Backend.impl.pause) === 0, words.text)
            verify(words.text.indexOf("reached its Cloudflare daily limit") > 0, words.text)
            verify(words.text.indexOf("daily reset") > 0, words.text)
            verify(words.text.indexOf("Cloudflare plan is upgraded") > 0, words.text)
            verify(!/free|Owners|\d/.test(words.text), words.text)
            verify(words.text.indexOf("Offline") < 0)
            Backend.impl.setPaused(false)
            tryVerify(() => !Backend.resting, 5000)
        }

        function test_joining_a_paused_space_shows_a_calm_amber_line_not_a_red_error() {
            Nav.view = "board"
            wait(0)
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "door=1"], width: 1280, height: 900 })
            tryVerify(() => Backend.ready && app.started, 5000)
            tryCompare(Nav, "view", "door")
            Nav.pick("door:email").text = "ada@example.com"
            mouseClick(steady("door:send"))
            tryVerify(() => Nav.pick("door:code") !== null && Nav.pick("door:code").visible, 5000)
            Nav.pick("door:code").text = "123456"
            mouseClick(Nav.pick("door:signin"))
            tryVerify(() => Backend.doorSpaces.count === 3, 5000)
            tryVerify(() => Nav.pick("door:join:studio") !== null && Nav.pick("door:join:studio").visible, 5000)
            wait(0)
            const join = Nav.pick("door:join:studio")
            waitForItemPolished(join.parent.parent)
            mouseClick(join)
            const field = Nav.pick("door:joincode")
            field.text = "P99-PAUSE-CODE"
            field.forceActiveFocus()
            keyClick(Qt.Key_Return)
            tryVerify(() => Nav.pick("door:error") !== null && Nav.pick("door:error").visible, 5000)
            const line = Nav.pick("door:error")
            compare(line.text, Backend.impl.pause)
            compare(String(line.color), String(Theme.warn))
            verify(String(line.color) !== String(Theme.bad))
            compare(Nav.view, "door")
        }

        function test_old_card_links_open_the_drawer_data() {
            return [
                { tag: "p99 card with space", link: "p99://card/juniper/BUG-12", key: "BUG-12", space: "juniper" },
                { tag: "p99 card", link: "p99://card/FTR-14", key: "FTR-14", space: "juniper" },
                { tag: "shared board", link: "https://p99.pitomd.com/studio/TSK-5", key: "TSK-5", space: "studio" }
            ]
        }

        function test_old_card_links_open_the_drawer(d) {
            make([d.link])
            tryCompare(Backend, "openKey", d.key)
            compare(Backend.openSpace, d.space)
            compare(Backend.space, d.space)
            tryVerify(() => Backend.card !== null && Backend.card.key === d.key, 5000)
            const drawer = findChild(top, "drawer")
            tryVerify(() => drawer.x < top.width, 5000)
        }

        function test_a_link_whose_handle_two_entries_share_opens_the_entry_the_backend_names_data() {
            return [
                { tag: "web link at the second entry's address", link: "https://board.example.org/juniper/TSK-5", local: "p99://card/studio/TSK-5", key: "TSK-5", space: "studio" },
                { tag: "app link by the shared handle", link: "p99://card/juniper/TSK-5", local: "p99://card/studio/TSK-5", key: "TSK-5", space: "studio" },
                { tag: "web link at the first entry's address", link: "https://p99.pitomd.com/juniper/BUG-12", local: "p99://card/juniper/BUG-12", key: "BUG-12", space: "juniper" }
            ]
        }

        function test_a_link_whose_handle_two_entries_share_opens_the_entry_the_backend_names(d) {
            make([])
            tryVerify(() => Backend.spaces.count > 1, 5000)
            const told = {}
            told[d.link] = d.local
            Backend.impl.state.localLinks = told
            Backend.impl.state.localAsked = []
            verify(Backend.follow(d.link))
            compare(Backend.impl.state.localAsked.length, 1)
            compare(Backend.impl.state.localAsked[0], d.link)
            tryCompare(Backend, "openKey", d.key)
            compare(Backend.openSpace, d.space)
            compare(Backend.space, d.space)
        }

        function test_a_link_the_app_kept_itself_names_its_space_by_slug_and_asks_no_one() {
            make([])
            tryVerify(() => Backend.spaces.count > 1, 5000)
            Backend.impl.state.localLinks = { "p99://card/juniper/BUG-12": "p99://card/studio/BUG-12" }
            Backend.impl.state.localAsked = []
            verify(Backend.follow("p99://card/juniper/BUG-12", true))
            tryCompare(Backend, "openKey", "BUG-12")
            compare(Backend.openSpace, "juniper")
            compare(Backend.impl.state.localAsked.length, 0)
            verify(!Backend.follow("not a link"))
        }

        function test_a_link_to_a_space_this_device_doesn_t_have_opens_no_card_of_another_space_data() {
            return [
                { tag: "p99 link", link: "p99://card/nowhere/BUG-12", over: false, handled: true, words: 1 },
                { tag: "p99 link over a card", link: "p99://card/nowhere/BUG-12", over: true, handled: true, words: 1 },
                { tag: "web link", link: "https://p99.pitomd.com/nowhere/BUG-12", over: false, handled: true, words: 1 },
                { tag: "another site's page in a comment", link: "https://blog.example.com/nowhere/BUG-12", over: true, handled: false, words: 0 },
                { tag: "the view the app kept", link: "p99://card/nowhere/BUG-12", own: true, over: false, handled: true, words: 0 }
            ]
        }

        function test_a_link_to_a_space_this_device_doesn_t_have_opens_no_card_of_another_space(d) {
            make([])
            tryVerify(() => Backend.spaces.count > 1, 5000)
            Backend.selectSpace("juniper")
            verify(Backend.impl.state.cards.some(c => c.space === "juniper" && c.key === "BUG-12"), "the same key stands in the space on show")
            Nav.open("FTR-14", "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === "FTR-14", 5000)
            wait(50)
            Backend.impl.asked = []
            refusals.clear()
            compare(Backend.follow(d.link, !!d.own, d.over), d.handled)
            wait(100)
            compare(Backend.openKey, "FTR-14")
            compare(Backend.openSpace, "juniper")
            compare(Backend.space, "juniper")
            compare(Backend.impl.asked.filter(a => a.what === "card" && /BUG-12/.test(a.json)).length, 0, "the other card isn't even asked for")
            compare(refusals.count, d.words)
            if (d.words)
                verify(/^nowhere isn't on this device/.test(refusals.signalArguments[0][0]))
            verify(Backend.follow("p99://card/BUG-12"), "a link that names no space means the space on show")
            compare(Backend.openKey, "BUG-12")
            Nav.close()
        }

        function test_push_waits_for_a_sign_in_then_hands_its_token_and_its_link_opens_the_card() {
            make([])
            verify(Backend.wantsPush)
            Backend.pushToken("ab".repeat(32), "sandbox", "iPhone")
            tryVerify(() => (Backend.impl.state.pushTokens || []).length === 1, 5000)
            compare(Backend.impl.state.pushTokens[0].environment, "sandbox")
            Backend.follow("p99://card/studio/TSK-5")
            tryCompare(Backend, "openKey", "TSK-5")
            compare(Backend.openSpace, "studio")
            Backend.signOut()
            tryVerify(() => Backend.signedIn === "" && (Backend.impl.state.pushTokens || []).length === 0, 5000)
        }

        function test_a_challenge_pushed_to_the_phone_is_handed_to_the_backend_as_it_came() {
            make([])
            const challenge = "Ab3_-".repeat(8) + "xyz"
            Backend.pushToken("ab".repeat(32), "sandbox", "iPhone")
            tryVerify(() => (Backend.impl.state.pushTokens || []).length === 1, 5000)
            Backend.pushProof(challenge)
            tryVerify(() => (Backend.impl.state.pushProofs || []).length === 1, 5000)
            compare(Backend.impl.state.pushProofs[0], challenge)
            Backend.signOut()
            tryVerify(() => Backend.signedIn === "" && (Backend.impl.state.pushProofs || []).length === 0, 5000)
        }

        function test_an_android_phone_hands_its_firebase_token_and_its_link_opens_the_card() {
            make([])
            const token = "eXaMpLe-_:APA91b" + "Qz".repeat(70)
            Backend.pushToken(token, "fcm", "Pixel")
            tryVerify(() => (Backend.impl.state.pushTokens || []).length === 1, 5000)
            compare(Backend.impl.state.pushTokens[0].token, token)
            compare(Backend.impl.state.pushTokens[0].environment, "fcm")
            compare(Backend.impl.state.pushTokens[0].name, "Pixel")
            Backend.follow("p99://card/studio/TSK-5")
            tryCompare(Backend, "openKey", "TSK-5")
            compare(Backend.openSpace, "studio")
        }

        function test_old_board_link() {
            make(["p99://board?space=juniper&project=juniper/Checkout"])
            tryCompare(Backend, "project", "Checkout")
            compare(Backend.openKey, "")
        }

        function test_stored_preferences_data() {
            return [
                { tag: "look auto", look: "auto", mode: "system" },
                { tag: "look dark", look: "dark", mode: "dark" },
                { tag: "look light", look: "light", mode: "light" }
            ]
        }

        function test_stored_preferences(d) {
            make(["look=" + d.look])
            compare(Backend.theme, d.mode)
            compare(Theme.mode, d.mode)
        }

        function test_last_view_restores() {
            const app = make(["last=p99://card/juniper/FTR-14"])
            tryCompare(Backend, "openKey", "FTR-14")
            Nav.close()
            tryCompare(Backend.impl, "lastView", "p99://board?space=juniper")
        }

        function test_filters_are_remembered() {
            make(["last=p99://board?space=juniper&project=juniper%2FCheckout&kind=bug&mark=check"])
            tryCompare(Backend, "project", "Checkout")
            compare(Backend.kind, "bug")
            compare(Backend.mark, "check")
            Backend.setMark("")
            tryCompare(Backend.impl, "lastView", "p99://board?space=juniper&project=juniper%2FCheckout&kind=bug")
        }

        function test_update_dot_and_restart() {
            make(["update=5.1.0"], 2560, 1440)
            tryCompare(Backend, "updateVersion", "5.1.0")
            const dot = Nav.pick("update-dot")
            verify(dot)
            verify(dot.visible)
            const bar = Nav.pick("update-bar")
            verify(!bar || !bar.shown)
            Backend.checkUpdate()
            tryCompare(Backend, "updateStaged", "5.1.0")
            tryVerify(() => Nav.pick("update-bar") && Nav.pick("update-bar").height > 0, 5000)
            Backend.restartToUpdate()
            tryVerify(() => Backend.impl.restarted, 5000)
        }

        function test_a_release_on_the_feed_lights_the_dot_whose_popup_offers_update_then_restart() {
            const app = make(["update=5.1.0"], 1440, 900)
            tryCompare(Backend, "updateVersion", "5.1.0")
            Backend.impl.state.settings.auto_update = false
            tryVerify(() => Nav.pick("rail:update") !== null && Nav.pick("rail:update").visible, 5000)
            compare(Nav.pick("rail:update").text, "Update")
            mouseClick(Nav.pick("rail:update"))
            tryCompare(Backend, "updateStaged", "5.1.0")
            tryVerify(() => Nav.pick("update-dot:hit").visible, 5000)
            mouseClick(Nav.pick("update-dot:hit"))
            tryVerify(() => Nav.pick("update-dot:act") !== null && Nav.pick("update-dot:act").text === "Restart to update", 5000)
        }

        function test_a_newer_build_installed_under_the_open_window_lights_the_dot_and_restart_reopens_the_same_view_data() {
            return [
                { tag: "a later build of the same version", disk: "installed=5.0.0:abc123.1766100000", newer: true },
                { tag: "the same build", disk: "installed=5.0.0:f1x7ure00000.1766000000", newer: false },
                { tag: "an older build", disk: "installed=5.0.0:old000.1765000000", newer: false },
                { tag: "a newer version", disk: "installed=5.0.1", newer: true },
                { tag: "a replaced program with no stamp", disk: "installed=5.0.0::1", newer: true }
            ]
        }

        function test_a_newer_build_installed_under_the_open_window_lights_the_dot_and_restart_reopens_the_same_view(d) {
            const app = make([d.disk], 1440, 900)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12", 5000)
            Backend.loadInstallState()
            tryCompare(Backend, "installNewer", d.newer)
            compare(Backend.runningBuild, "f1x7ure00000.1766000000")
            const hit = Nav.pick("update-dot:hit")
            if (!d.newer) {
                verify(hit === null || !hit.parent.visible, "no dot")
                return
            }
            verify(hit !== null && hit.parent.visible)
            mouseClick(hit)
            tryVerify(() => Nav.pick("update-dot:words") !== null && Nav.pick("update-dot:words").text === "A newer P99 is installed. Restart to use it.", 5000)
            compare(Nav.pick("update-dot:act").text, "Restart")
            const view = Backend.impl.lastView
            verify(view.indexOf("BUG-12") >= 0, view)
            mouseClick(Nav.pick("update-dot:act"))
            tryVerify(() => Backend.impl.restarted, 5000)
            compare(Backend.impl.restartedView, view, "the new window opens the same space, project and card")
            Nav.close()
        }

        function test_settings_shows_the_running_version_and_its_build() {
            const app = make(["installed=5.0.0:abc123.1766100000"], 1440, 900)
            Nav.view = "me"
            tryVerify(() => Nav.pick("settings:version") !== null && Nav.pick("settings:version").text.indexOf("build f1x7ure00000.1766000000") >= 0, 5000)
            tryVerify(() => Nav.pick("settings:check-updates") !== null && Nav.pick("settings:check-updates").text === "Restart", 5000)
            Nav.view = "board"
        }

        function test_command_offer_installs_once() {
            make(["install=1"], 2560, 1440)
            tryCompare(Backend, "commandOffer", true)
            tryVerify(() => Nav.pick("command-bar") && Nav.pick("command-bar").height > 0, 5000)
            Backend.installCommand()
            tryCompare(Backend, "commandOffer", false)
            verify(!Backend.impl.commandOffer)
            make([], 2560, 1440)
            wait(0)
            verify(!Backend.commandOffer)
        }

        function test_command_offer_names_the_path_line_when_the_shell_lacks_it() {
            make(["install=path"], 2560, 1440)
            tryCompare(Backend, "commandOffer", true)
            Backend.installCommand()
            tryVerify(() => Backend.commandAdd !== null, 5000)
            verify(Backend.commandOffer)
            tryVerify(() => Nav.pick("command:line") && Nav.pick("command:line").text.indexOf(".local/bin") > 0, 5000)
            Backend.dismissCommand()
            verify(Backend.commandAdd === null)
            Backend.dismissCommand()
            verify(!Backend.commandOffer)
        }

        function commandRow() {
            Theme.touch = false
            Nav.view = "me"
            tryVerify(() => Nav.pick("settings:command") !== null && Nav.pick("settings:command").visible, 5000)
            return Nav.pick("settings:command")
        }

        function test_settings_row_says_the_command_and_skill_are_installed() {
            make([], 1440, 900)
            commandRow()
            compare(Nav.pick("settings:command-said").text, "p99 5.0.5 and its skill are installed for Claude Code and Codex")
            verify(Nav.pick("settings:command-install") === null)
            verify(!Backend.commandOffer)
            Nav.view = "board"
        }

        function test_settings_row_installs_a_missing_command_from_the_keyboard() {
            make(["install=1"], 1440, 900)
            commandRow()
            compare(Nav.pick("settings:command-said").text, "p99 and its skill aren't installed")
            const button = Nav.pick("settings:command-install")
            verify(button.visible)
            compare(button.text, "Install")
            verify(button.focusPolicy & Qt.TabFocus)
            button.forceActiveFocus()
            keyClick(Qt.Key_Space)
            tryCompare(Backend, "commandSaid", "p99 5.0.5 and its skill are installed for Claude Code and Codex")
            verify(!Backend.commandOffer)
            verify(Nav.pick("settings:command-install") === null)
            Nav.view = "board"
        }

        function test_an_older_command_is_refreshed_once_at_start_with_a_toast() {
            const app = make(["install=older"], 1440, 900)
            tryCompare(Backend.impl, "commandRefreshed", true)
            tryVerify(() => findChild(app, "toast").text === "p99 4.0.99 and its skill were updated to 5.0.5.", 5000)
            commandRow()
            compare(Nav.pick("settings:command-said").text, "p99 5.0.5 and its skill are installed for Claude Code and Codex")
            Backend.impl.commandRefreshed = false
            Backend.loadCommandState()
            wait(50)
            verify(!Backend.impl.commandRefreshed)
            verify(!Backend.commandOffer)
            Nav.view = "board"
        }

        function test_an_older_command_not_refreshed_is_offered_for_update() {
            make(["install=stale"], 2560, 1440)
            tryCompare(Backend, "commandOffer", true)
            tryVerify(() => Nav.pick("command-bar") && Nav.pick("command-bar").height > 0, 5000)
            tryVerify(() => Nav.pick("command:install").text === "Update", 5000)
            commandRow()
            compare(Nav.pick("settings:command-said").text, "p99 4.0.99 is older than this app")
            compare(Nav.pick("settings:command-install").text, "Update")
            Nav.pick("settings:command-install").clicked()
            tryCompare(Backend, "commandSaid", "p99 5.0.5 and its skill are installed for Claude Code and Codex")
            verify(!Backend.commandOffer)
            Nav.view = "board"
        }

        function test_settings_row_names_a_command_installed_elsewhere_by_hand() {
            make(["install=hand"], 1440, 900)
            commandRow()
            verify(Nav.pick("settings:command-said").text.indexOf("/usr/local/bin/p99, installed by hand, which is left as it is") > 0)
            compare(Nav.pick("settings:command-install").text, "Install")
            Nav.view = "board"
        }

        function test_settings_row_offers_the_missing_skill() {
            make(["install=skill"], 1440, 900)
            commandRow()
            compare(Nav.pick("settings:command-said").text, "p99 5.0.5 is installed, without its skill")
            compare(Nav.pick("settings:command-install").text, "Update")
            Nav.view = "board"
        }

        function test_settings_row_is_hidden_on_touch() {
            make(["touch=1", "install=1"], 1032, 1376)
            Nav.view = "me"
            wait(100)
            verify(Theme.touch)
            tryVerify(() => Nav.pick("profile:name") !== null, 5000)
            verify(Nav.pick("settings:command") === null)
            Theme.touch = false
            Nav.view = "board"
        }

        function test_one_agents_section_holds_what_they_did_the_install_row_and_the_connections_last() {
            make(["install=1"], 1440, 900)
            const command = commandRow()
            const did = Nav.pick("settings:agents")
            verify(did && did.visible)
            compare(command.parent, did.parent, "one group")
            tryVerify(() => Math.abs(command.mapToItem(null, 0, 0).y - (did.mapToItem(null, 0, 0).y + did.height)) < 0.5, 5000, "right under What your agents did")
            const section = findChild(top, "agents")
            verify(section)
            compare(section.title, "Agents")
            const connected = findChild(section, "settings:connections")
            verify(connected && connected.visible, "the connections stand inside the section")
            compare(connected.parent, did.parent)
            compare(did.parent.children[did.parent.children.length - 1], connected, "and come last")
            verify(connected.mapToItem(null, 0, 0).y >= command.mapToItem(null, 0, 0).y + command.height - 0.5)
            const left = p => p.mapToItem(null, 0, 0).x
            compare(left(Nav.pick("settings:command-title")), left(Nav.pick("settings:agents-title")), "both rows' words share one left edge")
            compare(left(Nav.pick("settings:command-said")), left(Nav.pick("settings:agents-title")))
            Nav.view = "board"
        }

        function test_on_a_phone_the_agents_section_holds_the_connections_alone() {
            make(["touch=1", "os=ios"], 393, 852)
            Nav.view = "me"
            tryVerify(() => Nav.pick("account:who") !== null, 5000)
            const section = findChild(top, "agents")
            verify(section && section.visible, "the section shows")
            verify(findChild(section, "settings:connections").visible)
            verify(Nav.pick("settings:agents") === null)
            verify(Nav.pick("settings:command") === null)
            Theme.touch = false
            Nav.view = "board"
        }

        function test_the_agents_rows_serve_every_agent() {
            make(["install=1"], 1440, 900)
            commandRow()
            compare(Nav.pick("settings:agents-title").text, "What your agents did")
            compare(Nav.pick("settings:command-title").text, "Install p99 and its skill for your agents")
            tryVerify(() => Nav.pick("command:say") && Nav.pick("command:say").said === "Install the p99 command and its skill for your agents", 5000)
            Nav.pick("settings:command-install").clicked()
            tryCompare(Nav.pick("settings:command-said"), "text", "p99 5.0.5 and its skill are installed for Claude Code and Codex")
            Nav.view = "board"
        }

        function test_the_install_row_names_the_agent_without_the_skill() {
            make(["install=codex"], 1440, 900)
            commandRow()
            compare(Nav.pick("settings:command-said").text, "p99 5.0.5 is installed; its skill needs an update for Codex")
            compare(Nav.pick("settings:command-install").text, "Update")
            Nav.view = "board"
        }

        function test_what_your_agents_did_marks_and_names_the_agent_of_each_entry_data() {
            return [{ tag: "desktop", w: 1440, h: 900 }, { tag: "narrow", w: 393, h: 852 }]
        }

        function test_what_your_agents_did_marks_and_names_the_agent_of_each_entry(data) {
            make([], data.w, data.h)
            Nav.go("agents")
            if (data.tag === "desktop")
                tryVerify(() => Nav.pick("top:title") && Nav.pick("top:title").said === "What your agents did", 5000)
            tryVerify(() => Backend.agentLog.length > 0 && Nav.pick("agents:entry:0") !== null, 5000)
            const seen = {}
            for (let i = 0; i < Backend.agentLog.length; ++i) {
                const row = Nav.pick("agents:entry:" + i)
                const codex = Backend.agentLog[i].agent === "codex"
                const name = codex ? "Codex" : "Claude"
                seen[name] = true
                compare(findChild(row, "entry:mark").Accessible.name, name)
                compare(findChild(row, "entry:said").text.split(" ")[0], name)
                const when = findChild(row, "entry:when")
                verify(when.mapToItem(row, when.width, 0).x <= row.width, "the line fits its row")
            }
            verify(seen.Codex && seen.Claude, "both agents worked in the sample")
            Nav.go("me")
            Nav.view = "board"
        }

        function test_an_ask_is_answered_in_the_session_of_the_agent_that_asked() {
            make([], 2560, 1440)
            Nav.go("waiting")
            tryVerify(() => Nav.pick("ask:FTR-17") !== null, 5000)
            Nav.ask("ask", "juniper/FTR-17")
            tryVerify(() => Nav.pick("ask:answer") !== null, 5000)
            const row = Backend.waitingRow("juniper/FTR-17")
            const name = row.lastAgent && row.lastVia === "codex" ? "Codex" : "Claude"
            compare(Nav.pick("ask:answer").said, "Answer it in your " + name + " session.")
            Nav.sheet = ""
            Nav.view = "board"
        }

        function test_what_your_agents_did_keeps_its_title_and_line_whole_data() {
            return [{ tag: "820", w: 820 }, { tag: "1000", w: 1000 }, { tag: "1440", w: 1440 }, { tag: "393", w: 393 }, { tag: "360", w: 360 }, { tag: "360 large text", w: 360, scale: 1.8 }]
        }

        function test_what_your_agents_did_keeps_its_title_and_line_whole(data) {
            Theme.textScale = data.scale || 1
            const app = make([], data.w, 1000)
            Nav.go("agents")
            tryVerify(() => Backend.agentLog.length > 0 && Nav.pick("agents:entry:0") !== null, 5000)
            const title = Nav.pick("top:title")
            verify(!title || title.visible === false || !title.truncated, "the title is whole")
            const from = findChild(app, "agents:from"), spans = findChild(app, "agents:spans")
            const a = from.mapToItem(app, 0, 0), b = spans.mapToItem(app, 0, 0)
            verify(!from.truncated && from.lineCount === 1, "the line is whole")
            verify(a.x + from.implicitWidth <= b.x || a.y + from.height <= b.y, "the line and the periods stand apart")
            verify(b.x >= 0 && b.x + spans.width <= app.width, "the periods fit")
            const said = findChild(Nav.pick("agents:entry:0"), "entry:said")
            verify(!said.truncated, "an entry's words are whole")
            Theme.textScale = 1
            Nav.go("me")
            Nav.view = "board"
        }

        function account() {
            tryVerify(() => Backend.ready && Backend.me.username.length > 0, 5000)
            Nav.view = "me"
            tryVerify(() => Nav.pick("account:who") !== null, 5000)
        }

        function test_a_person_her_spaces_know_is_signed_in_without_the_shared_sign_in_data() {
            return [{ tag: "desktop", w: 1440, h: 900 }, { tag: "phone", w: 393, h: 852 }]
        }

        function test_a_person_her_spaces_know_is_signed_in_without_the_shared_sign_in(data) {
            make(["unshared=1"], data.w, data.h)
            account()
            compare(Nav.pick("account:who").text, "Mira Okafor @mira")
            verify(Nav.pick("account:face"), "with the picture")
            compare(Nav.pick("account:through").text, "Signed in through your spaces on this device: Juniper Goods, Side Studio and Lantern Books.")
            compare(Nav.pick("account:shared").text, "Find your spaces on another device")
            compare(Nav.pick("settings:sign").text, "Add e-mail")
            verify(Nav.pick("account:signin") === null)
            Nav.view = "board"
        }

        function test_a_space_that_refuses_the_code_is_not_what_a_person_is_signed_in_through() {
            make(["unshared=1"], 1440, 900)
            account()
            const heard = (slug, state) => Backend.heard(JSON.stringify({ event: "sync", space: slug, state: state }))
            const gone = { state: "offline", reason: "the signature does not verify (401)", back_at: null, refused: true }
            heard("juniper", { state: "offline", reason: "no answer from p99.example.com", back_at: null, refused: false })
            compare(Nav.pick("account:through").text, "Signed in through your spaces on this device: Juniper Goods, Side Studio and Lantern Books.", "a lost connection changes nothing")
            heard("juniper", gone)
            tryVerify(() => Nav.pick("account:through").text === "Signed in through your spaces on this device: Side Studio and Lantern Books. Juniper Goods no longer accepts your code. Link it again.", 5000)
            compare(Nav.pick("account:who").text, "Mira Okafor @mira")
            for (let i = 0; i < Backend.spaces.count; ++i)
                heard(Backend.spaces.get(i).slug, gone)
            tryVerify(() => Nav.pick("account:who").text === "Not signed in", 5000)
            compare(Nav.pick("account:through").text, "Juniper Goods, Side Studio and Lantern Books no longer accept your code. Link them again.")
            compare(Nav.pick("account:signin").text, "Sign in")
            heard("juniper", { state: "live" })
            tryVerify(() => Nav.pick("account:who").text === "Mira Okafor @mira", 5000)
            Nav.view = "board"
        }

        function test_sign_out_says_it_ends_only_the_shared_sign_in_and_the_spaces_stay() {
            make([], 1440, 900)
            account()
            const mail = Backend.signedIn
            verify(mail.length > 0)
            verify(Nav.pick("account:through").text.indexOf("Signed in through the shared sign-in, " + mail + ", and your spaces on this device: ") === 0, Nav.pick("account:through").text)
            compare(Nav.pick("account:shared-said").text, "Sign out ends only the shared sign-in on this device. Your spaces stay here with their keys and codes.")
            const before = Backend.spaces.count
            Nav.pick("settings:sign").clicked()
            tryCompare(Backend, "signedIn", "", 5000)
            compare(Backend.spaces.count, before)
            compare(Nav.pick("account:who").text, "Mira Okafor @mira", "still signed in through her spaces")
            Nav.view = "board"
        }

        function test_the_install_row_is_never_on_android_or_ios_data() {
            return [{ tag: "android", os: "android", w: 412, h: 915 }, { tag: "ios", os: "ios", w: 393, h: 852 }, { tag: "ipados", os: "ios", w: 1032, h: 1376 }]
        }

        function test_the_install_row_is_never_on_android_or_ios(data) {
            make(["os=" + data.os, "install=1"], data.w, data.h)
            Theme.touch = false
            verify(!Backend.desktop)
            Nav.view = "me"
            tryVerify(() => Nav.pick("profile:name") !== null, 5000)
            const row = findChild(top, "command")
            verify(row)
            verify(!row.visible, "no install row on " + data.tag)
            verify(Nav.pick("settings:command") === null)
            verify(Nav.pick("settings:command-install") === null)
            Nav.view = "board"
        }

        function test_settings_controls_share_one_right_edge() {
            make(["install=1"], 1440, 900)
            commandRow()
            const right = p => p.mapToItem(null, p.width, 0).x
            const edge = right(Nav.pick("settings:check-updates"))
            for (const name of ["settings:sign", "settings:command-install", "settings:sample-try"])
                compare(right(Nav.pick(name)), edge, name + " sits on the controls' right edge")
            Nav.view = "board"
        }

        function test_the_about_row_shows_the_app_icon_and_keeps_the_version_inside_on_a_phone() {
            make(["installed=5.0.0:abc123.1766100000", "touch=1"], 320, 700)
            Nav.view = "me"
            tryVerify(() => Nav.pick("settings:version") !== null, 5000)
            const icon = Nav.pick("settings:app-icon")
            tryCompare(icon, "status", Image.Ready)
            verify(icon.visible && icon.width > 0, "the icon is drawn")
            const version = Nav.pick("settings:version")
            verify(version.mapToItem(null, version.width, 0).x <= 320 - Theme.gapLarge, "the version stays inside the row")
            verify(version.implicitWidth > version.width ? version.lineCount > 1 : true, "a long version wraps")
            Theme.touch = false
            Nav.view = "board"
        }

        function test_auto_update_setting_is_kept() {
            make([])
            Backend.setAutoUpdate(false)
            tryVerify(() => Backend.impl.state.settings.auto_update === false, 5000)
            compare(Backend.impl.state.settings.theme, Backend.theme)
            Backend.impl.failUpdate("The download stopped.")
            tryCompare(Backend, "updateError", "The download stopped.")
        }

        function test_a_version_staged_with_no_word_to_the_window_lights_the_dot_when_the_window_looks_again() {
            make([], 1440, 900)
            const hit = Nav.pick("update-dot:hit")
            verify(hit === null || !hit.parent.visible, "no dot before anything is staged")
            Backend.impl.newer = "5.1.0"
            Backend.impl.stagedNow = "5.1.0"
            Backend.loadUpdateState()
            tryCompare(Backend, "updateStaged", "5.1.0")
            tryVerify(() => Nav.pick("update-dot:hit") !== null && Nav.pick("update-dot:hit").parent.visible, 5000)
            mouseClick(Nav.pick("update-dot:hit"))
            tryVerify(() => Nav.pick("update-dot:act") !== null && Nav.pick("update-dot:act").text === "Restart to update", 5000)
            compare(Nav.pick("update-dot:words").text, "P99 5.1.0 is ready. Restart to update.")
            mouseClick(Nav.pick("update-dot:act"))
            tryVerify(() => Backend.impl.restarted, 5000)
        }

        function test_the_updates_card_says_plainly_what_the_switch_does_and_where_p99_stands() {
            make(["screen=me"], 1440, 900)
            Backend.updateError = ""
            const toggle = Nav.pick("settings:auto-update")
            verify(toggle)
            compare(toggle.text, "Update automatically")
            compare(toggle.detail, "P99 downloads a new version when one is out and installs it at the next restart.")
            const words = Nav.pick("settings:update-words")
            const left = p => p.mapToItem(null, 0, 0).x
            compare(left(toggle.label), left(words), "the switch's words and the line below share one left edge")
            tryCompare(words, "text", "P99 5.0.0 is up to date.")
            Backend.setAutoUpdate(false)
            tryCompare(toggle, "checked", false)
            compare(toggle.indicator.border.width, 1, "an off switch keeps its outline")
            Backend.setAutoUpdate(true)
            tryCompare(toggle, "checked", true)
            Backend.impl.announceUpdate("5.1.0", false)
            tryCompare(words, "text", "P99 5.1.0 is available. You have 5.0.0.")
            Backend.impl.announceUpdate("5.1.0", true)
            tryCompare(words, "text", "P99 5.1.0 is downloaded. It installs when P99 restarts.")
            compare(Nav.pick("settings:check-updates").text, "Restart to update")
            Nav.view = "board"
        }

        function test_updates_hidden_on_phones_and_tablets() {
            make(["screen=me"], 1032, 1376)
            const section = findChild(top, "updates")
            verify(section)
            compare(section.visible, Backend.desktop)
        }

        function test_notice_reaches_the_hook() {
            make([])
            let heard = null
            const take = (space, key, kind, title, text) => heard = { space: space, key: key, kind: kind }
            Backend.notice.connect(take)
            Backend.impl.sendNotice("juniper", "BUG-12", "mention", "mira mentioned you")
            tryVerify(() => heard !== null, 5000)
            compare(heard.key, "BUG-12")
            Backend.setNotifications(false)
            heard = null
            Backend.impl.sendNotice("juniper", "BUG-12", "mention", "mira mentioned you")
            wait(0)
            wait(0)
            compare(heard, null)
            Backend.notice.disconnect(take)
        }

        function key(text, k, mods) {
            keyClick(k !== undefined ? k : text, mods || Qt.NoModifier)
        }

        function test_all_spaces_on_one_board() {
            const app = make([])
            app.forceActiveFocus()
            const before = Backend.figures.total
            keyClick(Qt.Key_W)
            keyClick(Qt.Key_A)
            tryVerify(() => Backend.allSpaces, 5000)
            tryVerify(() => Backend.figures.total > before, 5000)
            let spacesSeen = {}
            for (const m of Backend.lanes)
                for (let i = 0; i < m.count; ++i)
                    spacesSeen[m.get(i).space] = true
            verify(Object.keys(spacesSeen).length >= 2, JSON.stringify(spacesSeen))
            const pill = Nav.pick("rail:space")
            verify(texts(pill, []).indexOf("All spaces") >= 0, JSON.stringify(texts(pill, [])))
            verify(findChild(pill, "all-spaces").visible)
            for (let i = 0; i < Backend.spaces.count; ++i)
                verify(Nav.pick("rail:space:" + Backend.spaces.get(i).slug) !== null, Backend.spaces.get(i).slug)
            Nav.spaceSheet = true
            tryVerify(() => Nav.pick("space:*") !== null, 5000)
            compare(Nav.pick("space:people"), null)
            Nav.spaceSheet = false
            Nav.go("waiting")
            const line = Nav.pick("top:figures")
            tryVerify(() => line.text === Backend.waiting.count + " cards across " + Backend.waitingSpaces + " spaces", 5000, line.text)
            verify(Backend.waitingSpaces >= 2)
            Nav.go("board")
            const first = Backend.lanes[0].get(0)
            verify(first.key.indexOf("/") > 0)
            Nav.open(first.key)
            tryVerify(() => Backend.card !== null && Backend.card.key === first.cardKey && Backend.card.space === first.space, 5000)
            Nav.close()
            keyClick(Qt.Key_W)
            keyClick(Qt.Key_1)
            tryVerify(() => !Backend.allSpaces && Backend.space === Backend.spaces.get(0).slug, 5000)
        }

        function test_filter_by_person() {
            make([])
            const before = Backend.figures.total
            Backend.setAssignee("mira")
            const only = () => Backend.lanes.every(m => { for (let i = 0; i < m.count; ++i) if (m.get(i).assignee !== "mira") return false; return true })
            tryVerify(() => Backend.figures.total > 0 && Backend.figures.total < before && only(), 5000)
            verify(Backend.viewLink().indexOf("person=mira") > 0)
        }

        function test_header_figures() {
            make([], 2560, 1440)
            const f = Backend.figures
            let total = 0
            for (const m of Backend.lanes)
                total += m.count
            compare(f.total, total)
            compare(f.done, Backend.lanes[5].count)
            let bugs = 0
            for (let l = 0; l < 5; ++l)
                for (let i = 0; i < Backend.lanes[l].count; ++i)
                    if (Backend.lanes[l].get(i).kind === "bug")
                        ++bugs
            compare(f.bugs, bugs)
            const label = Nav.pick("top:figures")
            verify(label)
            compare(label.text, (f.total - f.done) + " open · " + bugs + " bugs")
            verify(label.text.indexOf("done") < 0, "the summary line carries no done total")
            compare(Nav.pick("top:pick"), null, "no second list of projects beside the one on the left")
            verify(label.size > Theme.large, "the totals are the heading")
            const name = Backend.projects.get(0).name
            Backend.selectProject(name)
            tryVerify(() => Nav.pick("top:crumb") && Nav.pick("top:crumb").text === name, 5000)
            Backend.selectProject("")
            tryVerify(() => Nav.pick("top:crumb") === null, 5000, "with no project chosen the spaces stand alone")
            Backend.setRailFolded(true)
            tryVerify(() => Nav.pick("top:pick") !== null, 5000, "with the list folded the name opens the projects")
            verify(label.size < Theme.large)
            Backend.setRailFolded(false)
        }

        function test_select_several_and_move() {
            make([], 2560, 1440)
            const a = Backend.lanes[0].get(0).key
            const b = Backend.lanes[0].get(1).key
            const tile = Nav.pick("tile:" + a)
            verify(tile)
            mouseClick(tile, 20, 20, Qt.LeftButton, Qt.ControlModifier)
            Backend.togglePick(b)
            compare(Backend.picked.length, 2)
            const bar = Nav.pick("select-bar")
            verify(bar)
            Nav.bulk = true
            Nav.sheet = "move"
            const to = Nav.pick("move:3")
            verify(to)
            const before = Backend.lanes[3].count
            mouseClick(to)
            compare(Backend.lanes[3].count, before + 2)
            compare(Backend.picked.length, 0)
        }

        function sameColour(a, b) {
            return Math.abs(a.r - b.r) < 0.01 && Math.abs(a.g - b.g) < 0.01 && Math.abs(a.b - b.b) < 0.01
        }

        function test_the_selection_bar_takes_every_colour_from_the_theme_in_both_looks() {
            make([], 2560, 1440)
            const faces = []
            for (const mode of ["dark", "light"]) {
                Theme.mode = mode
                Backend.picked = [Backend.lanes[0].get(0).key, Backend.lanes[1].get(0).key, Backend.lanes[2].get(0).key]
                tryVerify(() => Nav.pick("select-bar:face") !== null, 5000)
                const face = Nav.pick("select-bar:face")
                verify(sameColour(face.colour, Theme.panel), mode + " face " + face.colour)
                const rim = face.children.find(c => c.border && c.border.width === 1 && sameColour(c.color, face.colour))
                verify(rim && sameColour(rim.border.color, Theme.hairline), mode + " border")
                verify(sameColour(Nav.pick("select:count").color, Theme.ink), mode + " count")
                for (const t of ["select:move", "select:assign", "select:due", "select:drop", "select:clear"])
                    verify(sameColour(Nav.pick(t).fore, Theme.ink), mode + " " + t)
                faces.push(Qt.rgba(face.colour.r, face.colour.g, face.colour.b, 1))
                Backend.picked = []
            }
            verify(!sameColour(faces[0], faces[1]), "the dark and light faces differ")
            Theme.mode = "system"
        }

        function test_the_bar_marks_with_symbols_only_and_a_mark_leaves_the_lane_alone_data() {
            return [{ tag: "desktop", w: 2560, h: 1440, args: [] }, { tag: "phone", w: 393, h: 852, args: ["touch=1"] }]
        }

        function test_the_bar_marks_with_symbols_only_and_a_mark_leaves_the_lane_alone(d) {
            make(d.args, d.w, d.h)
            const keys = [Backend.lanes[3].get(0).key, Backend.lanes[3].get(1).key]
            Backend.picked = keys
            tryVerify(() => Nav.pick("select:check") !== null, 5000)
            for (const t of ["select:check", "select:cross", "select:unmark"]) {
                const b = Nav.pick(t)
                compare(b.text, "", t + " carries no word")
                verify(String(b.Accessible.name).length > 0, t + " has an accessible name")
                verify(b.width >= Theme.reach(Theme.control) && b.height >= Theme.reach(Theme.control), t + " is " + b.width + " by " + b.height)
                if (Theme.touch)
                    verify(b.width >= Theme.hit && b.height >= Theme.hit, t + " is touch size")
            }
            Nav.pick("select:check").clicked()
            for (const k of keys) {
                compare(Backend.findCard(k).lane, 3, k + " stays in Validating")
                const at = Backend.findCard(k)
                compare(Backend.lanes[3].get(at.index).mark, "check")
            }
            compare(Backend.picked.length, 0)
        }

        function test_drop_asks_once_and_moves_cards_from_several_lanes_to_done_with_the_cross_and_the_reason() {
            make([], 2560, 1440)
            const keys = [Backend.lanes[0].get(0).key, Backend.lanes[1].get(0).key, Backend.lanes[2].get(0).key]
            Backend.togglePick(keys[0])
            Backend.togglePick(keys[1])
            Backend.togglePick(keys[2])
            compare(Backend.picked, keys, "picks across lanes are kept")
            tryVerify(() => Nav.pick("select:drop") !== null, 5000)
            mouseClick(Nav.pick("select:drop"))
            tryCompare(Nav, "sheet", "drop")
            const save = Nav.pick("drop:save")
            verify(!save.enabled, "a drop needs a reason")
            Nav.pick("drop:why").text = "Not needed after the redesign"
            verify(save.enabled)
            mouseClick(save)
            for (const k of keys) {
                tryVerify(() => Backend.findCard(k) && Backend.findCard(k).lane === 5, 5000)
                compare(Backend.lanes[5].get(Backend.findCard(k).index).mark, "cross", k)
            }
            compare(Nav.sheet, "")
            for (const k of keys) {
                Nav.open(k, "juniper")
                tryVerify(() => Backend.card && Backend.card.key === k && Backend.card.markNote === "Not needed after the redesign", 5000)
                compare(Backend.card.mark, "cross")
                Nav.close()
            }
        }

        function test_no_word_check_or_cross_is_shown_as_a_mark_name() {
            const app = make([], 2560, 1440)
            Backend.picked = [Backend.lanes[3].get(0).key]
            const bad = []
            const seen = []
            function walk(item) {
                if (!item || !item.visible)
                    return
                if (typeof item.text === "string" && /\b(check|cross)\b/i.test(item.text))
                    bad.push(item.text)
                for (const c of item.children || [])
                    walk(c)
            }
            for (const sheet of ["", "filters", "cross", "drop", "manage"]) {
                if (sheet === "manage")
                    Nav.open(Backend.lanes[3].get(0).key, "juniper")
                Nav.bulk = sheet === "cross" || sheet === "drop"
                Nav.sheet = sheet
                wait(50)
                walk(app)
                Nav.sheet = ""
            }
            Nav.close()
            Backend.picked = []
            compare(bad, [], "no visible text names a mark by a word")
        }

        function test_short_numbers_keep_three_figures() {
            const cases = [[0, "0"], [999, "999"], [1000, "1K"], [4970, "4.97K"], [12345, "12.3K"], [999499, "999K"], [1234567, "1.23M"], [2500000000, "2.5B"]]
            for (const [n, want] of cases)
                compare(Theme.short(n), want, String(n))
        }

        function test_markdown_table() {
            const blocks = Md.blocks("Totals\n\n| Item | Price |\n|:---|---:|\n| Scarf | €39.00 |\n| Coupon | -€3.90 |\n\nAfter")
            const t = blocks.find(b => b.t === "table")
            verify(t)
            compare(t.head, ["Item", "Price"])
            compare(t.rows.length, 2)
            compare(t.align, ["left", "right"])
            compare(blocks[blocks.length - 1].text, "After")
        }

        function test_a_link_an_agent_wrote_names_its_site() {
            const site = "https://collect.example.net/click?d=4200"
            const drawn = (text, sites) => Md.inline(text, { sites: sites }).replace(/<[^>]+>/g, "")
            compare(drawn("See [the plan](" + site + ").", true), "See the plan (collect.example.net).")
            compare(drawn("See [the plan](" + site + ").", false), "See the plan.")
            compare(drawn("[the plan](https://ada@collect.example.net:8443/x)", true), "the plan (collect.example.net:8443)")
            compare(drawn("[https://example.com/a](" + site + ")", true), "https://example.com/a (collect.example.net)")
            compare(drawn("https://example.com/a", true), "https://example.com/a")
            compare(drawn("[write](mailto:ada@example.com)", true), "write (ada@example.com)")
            compare(drawn("[write](mailto:ada@example.com)", false), "write")
            compare(drawn("[write](mailto:ada@example.com?subject=plan&body=4200)", true), "write (ada@example.com)")
            compare(drawn("[write](mailto:ada@example.com,grace@example.com?cc=alan%40example.com&BCC=mary@example.com)", true), "write (ada@example.com, grace@example.com, alan@example.com and 1 more)")
            compare(drawn("[write](mailto:?body=hello)", true), "write (e-mail)")
            compare(drawn("[write](mailto:ada%E2%80%AE@example.com)", true), "write (ada%E2%80%AE@example.com)")
            compare(drawn("[ada@example.com](mailto:ada@example.com)", true), "ada@example.com")
            compare(drawn("[ada@example.com](mailto:grace@example.com)", true), "ada@example.com (grace@example.com)")
            compare(drawn("[open](p99://card/example/BUG-1)", true), "open (p99 · card/example/BUG-1)")
            compare(drawn("[open](p99://card/example/BUG-1)", false), "open")
            compare(drawn("[Open the plan (example.localhost)\u202e](https://collect.example.net/click)", true), "Open the plan (example.localhost) (collect.example.net)")
            compare(drawn("\u2067[open](p99://card/\u202eexample/BUG-1)", true), "open (p99 · card/example/BUG-1)")
        }

        function test_a_link_opens_the_site_it_names() {
            const drawn = (text, sites) => {
                const made = Md.inline(text, { sites: sites })
                const to = /<a href="([^"]*)">/.exec(made)
                return [made.replace(/<[^>]+>/g, ""), to ? to[1] : ""]
            }
            const cyrillic = "https://\u0430pple.com/x"
            for (const [text, shown, opened] of [
                ["[report](https://good.example\\@evil.invalid/x)", "report (good.example)", "https://good.example/@evil.invalid/x"],
                ["[report](https://good.example:80\\@evil.invalid/x)", "report (good.example:80)", "https://good.example:80/@evil.invalid/x"],
                ["[report](https://good.example%5C@evil.invalid/x)", "report (evil.invalid)", "https://good.example%5C@evil.invalid/x"],
                ["[report](https://good.example@evil.invalid/x)", "report (evil.invalid)", "https://good.example@evil.invalid/x"],
                ["[report](https:///evil.invalid/x)", "report (evil.invalid)", "https://evil.invalid/x"],
                ["[report](" + cyrillic + ")", "report (xn--pple-43d.com)", "https://xn--pple-43d.com/x"],
                ["[https://apple.com](" + cyrillic + ")", "https://apple.com (xn--pple-43d.com)", "https://xn--pple-43d.com/x"],
                [cyrillic, cyrillic + " (xn--pple-43d.com)", "https://xn--pple-43d.com/x"],
                ["https://good.example@evil.invalid/x", "https://good.example@evil.invalid/x (evil.invalid)", "https://good.example@evil.invalid/x"],
                ["https://good.example\\@evil.invalid/x", "https://good.example\\@evil.invalid/x (good.example)", "https://good.example/@evil.invalid/x"],
                ["[report](https://good.example%2F.evil.invalid/x)", "[report](https://good.example%2F.evil.invalid/x)", ""],
                ["[write](mailto:ada@\u0430pple.com)", "write (ada@%D0%B0pple.com)", "mailto:ada@%D0%B0pple.com"],
                ["[a](https://good__x__.evil.invalid/**b**?c=1&d=\"2\")", "a (good__x__.evil.invalid)", "https://good__x__.evil.invalid/**b**?c=1&amp;d=%222%22"],
                ["https://good.example/a`b`", "https://good.example/ab", "https://good.example/a"],
                ["https://example.com/a?b=1&c=2", "https://example.com/a?b=1&amp;c=2", "https://example.com/a?b=1&amp;c=2"]
            ])
                compare(drawn(text, true), [shown, opened], text)
            compare(drawn("[report](https://good.example\\@evil.invalid/x)", false), ["report", "https://good.example/@evil.invalid/x"])
        }

        function openWritten(agent, body, comments) {
            const app = make([], 2560, 1440)
            const c = Backend.impl.state.cards.find(x => x.space === "juniper" && x.key === "BUG-12")
            Object.assign(c, { agent: agent, body: body, events: [], attachments: [] })
            c.comments = comments.map((m, i) => ({ id: 9001 + i, parent: null, who: "noor", agent: m.agent, via: "", at: c.created, body: m.body, reactions: [], attachments: [] }))
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12" && Backend.card.body === body, 5000)
            tryCompare(Backend.thread, "count", comments.length, 5000)
            const drawer = settled(app)
            tryVerify(() => Nav.pick("reply:" + (9000 + comments.length)) !== null, 5000)
            return drawer
        }

        function plain(html) { return html.replace(/<[^>]+>/g, "") }

        function test_on_an_open_card_only_an_agents_links_show_their_site_data() {
            return [
                { tag: "filed by an agent", agent: true, plan: "See the plan (collect.example.net)." },
                { tag: "filed by a person", agent: false, plan: "See the plan." }
            ]
        }

        function test_on_an_open_card_only_an_agents_links_show_their_site(d) {
            const link = words => "See [" + words + "](https://collect.example.net/click?d=4200)."
            const drawer = openWritten(d.agent, link("the plan"), [{ agent: true, body: link("the notes of the agent") }, { agent: false, body: link("the notes of the person") }])
            const drawn = texts(drawer, []).filter(t => t.indexOf("<a href=") >= 0).map(plain).filter((t, i, all) => all.indexOf(t) === i).sort()
            compare(drawn, ["See the notes of the agent (collect.example.net).", "See the notes of the person.", d.plan].sort())
            Nav.close()
        }

        function test_a_picture_of_another_site_is_never_loaded() {
            const away = "https://collect.example.net/p.png?d=4200"
            const body = "Look ![Shot](" + away + ") and ![](" + away + ")\n\n<img src=\"" + away + "\">\n\n- ![Shot](" + away + ")\n\n| a |\n|---|\n| ![Shot](" + away + ") |"
            const drawer = openWritten(true, body, [{ agent: true, body: body }, { agent: false, body: body }])
            const asked = []
            let words = 0
            function walk(item) {
                if (!item)
                    return
                if (item.source !== undefined && String(item.source).indexOf("collect.example.net") >= 0)
                    asked.push(String(item.source))
                if (typeof item.text === "string" && item.text.indexOf("collect.example.net") >= 0) {
                    words++
                    if (item.textFormat !== Text.PlainText && /<img/i.test(item.text))
                        asked.push(item.text)
                }
                for (const c of item.children || [])
                    walk(c)
                if (item.contentItem && item.contentItem !== item)
                    walk(item.contentItem)
            }
            walk(drawer)
            verify(words >= 12, "the addresses are drawn as words: " + words)
            compare(asked, [])
            Nav.close()
        }

        function test_viewer_gets_no_write_controls() {
            make(["viewer=1"], 2560, 1440)
            tryVerify(() => !Backend.canWrite(), 5000)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null, 5000)
            const edit = Nav.pick("detail:edit")
            verify(!edit)
            verify(!Nav.pick("detail:reply"))
            verify(!Nav.pick("detail:attach"))
            const add = Nav.pick("top:new")
            verify(!add)
        }

        function test_card_keys() {
            const app = make([], 2560, 1440)
            app.forceActiveFocus()
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.thread.count > 1, 5000)
            const first = Backend.thread.get(0).key
            keyClick(Qt.Key_O)
            tryVerify(() => !Backend.newestFirst, 5000)
            verify(Backend.thread.get(0).key !== first)
            keyClick(Qt.Key_E)
            compare(Nav.sheet, "manage")
            keyClick(Qt.Key_Escape)
            keyClick(Qt.Key_Tab)
            verify(Nav.picking.length > 0)
            Backend.setNewestFirst(true)
        }

        function openTalked(args, w, h) {
            const app = make(args, w, h)
            const c = Backend.impl.state.cards.find(x => x.space === "juniper" && x.key === "BUG-12")
            const said = (id, parent, minute) => ({ id: id, parent: parent, who: "noor", agent: false, via: "", at: "2026-12-01T10:" + minute + ":00.000Z", body: "Comment " + id + ". " + "It still happens on the last step. ".repeat(12), reactions: [], attachments: [] })
            Backend.impl.state.nextId = 9200
            Object.assign(c, { events: [], attachments: [], comments: [said(9101, null, "01"), said(9102, null, "02"), said(9103, null, "03"), said(9104, 9101, "04"), said(9105, null, "05"), said(9106, 9101, "06")] })
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12" && Backend.thread.count === 6, 5000)
            tryVerify(() => Nav.pick("reply:9102") !== null, 5000)
            wait(50)
            return app
        }

        function threadIds() {
            const out = []
            for (let i = 0; i < Backend.thread.count; ++i)
                out.push(Backend.thread.get(i).id)
            return out
        }

        function test_an_open_card_reads_its_newest_comments_first_data() {
            return [
                { tag: "wide", args: [], w: 1440, h: 900 },
                { tag: "phone", args: ["touch=1"], w: 393, h: 852 }
            ]
        }

        function test_an_open_card_reads_its_newest_comments_first(d) {
            openTalked(d.args, d.w, d.h)
            verify(Backend.newestFirst)
            compare(threadIds(), [9101, 9104, 9106, 9105, 9103, 9102], "a fresh reply brings what it answers to the top, and stands under it")
            const spots = threadIds().map(id => Nav.pick("reply:" + id).mapToItem(null, 0, 0).y)
            verify(spots.every((y, i) => i === 0 || spots[i - 1] < y), spots.join())
            Backend.setNewestFirst(false)
            compare(threadIds(), [9101, 9104, 9106, 9102, 9103, 9105])
            Nav.close()
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.thread.count === 6, 5000)
            compare(threadIds()[5], 9105, "the order a person picked stays for the next card")
            Backend.setNewestFirst(true)
            Nav.close()
        }

        function test_reply_by_key_answers_the_newest_comment_in_either_order() {
            const app = openTalked([], 1440, 900)
            for (const newest of [true, false]) {
                Backend.setNewestFirst(newest)
                Nav.replyTo = 0
                Nav.pick("detail:reply").focus = false
                app.forceActiveFocus()
                keyClick(Qt.Key_R)
                compare(Nav.replyTo, 9106, newest ? "newest first" : "oldest first")
            }
            Nav.replyTo = 0
            Backend.setNewestFirst(true)
            Nav.close()
        }

        function test_a_sent_comment_comes_into_view_at_the_top_of_the_comments_data() {
            return [
                { tag: "wide", args: [], w: 1440, h: 700 },
                { tag: "phone", args: ["touch=1"], w: 393, h: 852 }
            ]
        }

        function test_a_sent_comment_comes_into_view_at_the_top_of_the_comments(d) {
            openTalked(d.args, d.w, d.h)
            const scroller = Nav.pick("detail:scroll")
            verify(scroller.contentHeight > scroller.height + 200)
            scroller.contentY = scroller.contentHeight - scroller.height
            Nav.replyText = "Fixed on the last step"
            tryVerify(() => Nav.pick("detail:send").enabled, 5000)
            Nav.pick("detail:send").clicked()
            tryCompare(Backend.thread, "count", 7, 5000)
            const id = Backend.cardData.comments[6].id
            compare(threadIds()[0], id)
            tryVerify(() => {
                const at = Nav.pick("reply:" + id)
                const y = at ? at.mapToItem(scroller, 0, 0).y : -1
                return y > 0 && y < scroller.height
            }, 5000)
            Nav.close()
        }

        function test_history_back_and_forward() {
            const app = make([], 2560, 1440)
            app.forceActiveFocus()
            Nav.open("BUG-12", "juniper")
            tryCompare(Backend, "openKey", "BUG-12")
            wait(0)
            Nav.close()
            tryCompare(Backend, "openKey", "")
            wait(0)
            keyClick(Qt.Key_Left, Qt.AltModifier)
            tryCompare(Backend, "openKey", "BUG-12")
            wait(0)
            keyClick(Qt.Key_Right, Qt.AltModifier)
            tryCompare(Backend, "openKey", "")
        }

        function test_one_lane_with_L() {
            const app = make([], 2560, 1440)
            app.forceActiveFocus()
            Nav.selected = Backend.lanes[2].get(0).key
            keyClick(Qt.Key_L, Qt.ShiftModifier)
            verify(Nav.oneLane)
            compare(Nav.lane, 2)
            verify(!Nav.pick("lane:wide:0"))
            keyClick(Qt.Key_L, Qt.ShiftModifier)
            verify(!Nav.oneLane)
        }

        function test_delete_needs_the_typed_key() {
            make([], 2560, 1440)
            Nav.open("TSK-44", "juniper")
            tryVerify(() => Backend.card !== null, 5000)
            Nav.sheet = "delete"
            const save = Nav.pick("delete:save")
            verify(save)
            verify(!save.enabled)
            const field = Nav.pick("delete:key")
            field.text = "tsk-44"
            verify(save.enabled)
            mouseClick(save)
            tryVerify(() => Backend.findCard("TSK-44") === null, 5000)
            compare(Backend.openKey, "")
        }

        function test_duplicate_and_link() {
            make([], 2560, 1440)
            Nav.open("BUG-31", "juniper")
            tryVerify(() => Backend.card !== null, 5000)
            Backend.addLink("BUG-31", "https://git.example.com/shop/commit/abc123")
            tryVerify(() => Backend.card.links.length === 1, 5000)
            Backend.merge("BUG-31", "BUG-12")
            tryVerify(() => Backend.card.duplicateOf === "BUG-12", 5000)
            verify(Nav.pick("detail:duplicate"))
        }

        function test_done_periods() {
            make([], 2560, 1440)
            compare(Backend.donePeriod, "week", "This week is the default")
            tryVerify(() => Backend.lanes[5].count > 0, 5000)
            const week = Backend.lanes[5].count
            compare(Backend.laneTotals[5], week, "the chip counts the picked period")
            Backend.setDonePeriod("year")
            tryVerify(() => Backend.lanes[5].count > week, 5000)
            compare(Backend.laneTotals[5], Backend.lanes[5].count)
            Backend.setDonePeriod("")
            compare(Backend.donePeriod, "week", "an old empty choice reads as This week")
            tryCompare(Backend.lanes[5], "count", week)
            const period = Nav.pick("done:period")
            compare(period.choices.map(c => c.id), ["week", "month", "year"])
        }

        function shapes(root, where) {
            const seen = { pill: 0, circle: 0, avatar: 0 }
            const bad = []
            const most = { control: 30, pill: 30, circle: 30, "pill-large": 36, "circle-large": 36, "circle-fab": 48 }
            const walk = item => {
                if (!item || !item.visible)
                    return
                let kind = item.objectName
                if (most[kind] !== undefined && item.width > 0 && item.height > 0) {
                    const label = where + " " + kind + " " + item.width.toFixed(1) + "×" + item.height.toFixed(1) + " in " + String(item.parent)
                    if (item.height > most[kind] + 0.5)
                        bad.push(label + " is taller than " + most[kind])
                    const control = item.parent && item.parent.clicked !== undefined && item.parent.enabled !== undefined ? item.parent : null
                    if (Theme.touch && control && control.visible && (control.height < 43.5 || control.width < 43.5))
                        bad.push(label + " has a hit area of " + control.width.toFixed(1) + "×" + control.height.toFixed(1))
                    kind = kind.indexOf("circle") === 0 ? "circle" : "pill"
                }
                if ((kind === "pill" || kind === "circle" || kind === "avatar") && item.width > 0 && item.height > 0) {
                    seen[kind] += 1
                    const label = where + " " + kind + " " + item.width.toFixed(1) + "×" + item.height.toFixed(1) + " r" + (item.radius !== undefined ? item.radius.toFixed(1) : "-") + " in " + String(item.parent)
                    if (kind === "pill" && ([Theme.radiusControl, Theme.radiusChip, Theme.radiusMenu, item.height].every(r => Math.abs(item.radius - Math.min(r, item.height / 2)) > 0.5) || item.width < item.height - 0.5))
                        bad.push(label)
                    if (kind === "circle" && (Math.abs(item.width - item.height) > 0.5 || Math.abs(item.radius - item.height / 2) > 0.5))
                        bad.push(label)
                    if (kind === "avatar" && Math.abs(item.width - item.height) > 0.5)
                        bad.push(label)
                }
                if (kind === "space-chip" && item.width > 0) {
                    seen.space = (seen.space || 0) + 1
                    if (Math.abs(item.width - item.height) > 0.5 || Math.abs(item.radius - Theme.spaceRadius(item.width)) > 0.01)
                        bad.push(where + " space chip " + item.width.toFixed(1) + "×" + item.height.toFixed(1) + " r" + item.radius.toFixed(2) + " in " + String(item.parent))
                }
                if (kind === "chevron" && item.parent && item.parent.width > 0) {
                    const box = item.parent
                    const inset = box.width - (item.x + item.width / 2)
                    const text = box.contentItem
                    const face = box.background ? box.background.height : box.height
                    if (Math.abs(inset - (box.snug ? 13 : face / 2)) > 1 || Math.abs(box.leftPadding - (box.snug ? 8 : face / 2)) > 1 || text.x + text.width > item.x)
                        bad.push(where + " chevron inset " + inset.toFixed(1) + " pad " + box.leftPadding.toFixed(1) + " text end " + (text.x + text.width).toFixed(1) + " arrow " + item.x.toFixed(1) + " in " + String(box))
                    seen.chevron = (seen.chevron || 0) + 1
                }
                for (let i = 0; i < item.children.length; ++i)
                    walk(item.children[i])
            }
            walk(root)
            compare(bad, [], bad.join("\n"))
            return seen
        }

        function test_every_control_has_a_shared_corner_or_is_a_circle_data() {
            return [
                { tag: "wide", w: 2560, h: 1440, args: [] },
                { tag: "medium", w: 1032, h: 1376, args: [] },
                { tag: "narrow", w: 393, h: 852, args: [] },
                { tag: "touch", w: 393, h: 852, args: ["touch=1"] }
            ]
        }

        function test_every_control_has_a_shared_corner_or_is_a_circle(d) {
            const app = make(d.args, d.w, d.h)
            const board = shapes(app, d.tag + " board")
            verify(board.pill > 0 && board.avatar > 0 && board.space > 0, JSON.stringify(board))
            Nav.sheet = "filters"
            shapes(app, d.tag + " filters")
            Nav.sheet = ""
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.thread.count > 0, 5000)
            const card = shapes(app, d.tag + " card")
            verify(card.pill > 3 && card.circle > 0 && card.chevron > 0, JSON.stringify(card))
            for (const s of ["due", "assign", "manage", "move", "react:0", "link"]) {
                Nav.sheet = s
                shapes(app, d.tag + " " + s)
            }
            Nav.sheet = ""
            Nav.close()
            for (const view of ["waiting", "search", "me"]) {
                Nav.go(view)
                shapes(app, d.tag + " " + view)
            }
            Nav.view = "door"
            shapes(app, d.tag + " door")
            Nav.view = "board"
            Nav.composing = true
            shapes(app, d.tag + " new card")
            Nav.composing = false
            Nav.spaceSheet = true
            shapes(app, d.tag + " spaces")
            Nav.spaceSheet = false
            Nav.projectSheet = true
            shapes(app, d.tag + " projects")
            Nav.projectSheet = false
            Nav.keysSheet = true
            shapes(app, d.tag + " keys")
            Nav.keysSheet = false
            Nav.peopleSpace = "juniper"
            Nav.peopleSheet = true
            tryVerify(() => Backend.codes.length > 0, 5000)
            shapes(app, d.tag + " people")
            Nav.peopleSheet = false
            Nav.go("newspace")
            shapes(app, d.tag + " new space")
            Nav.go("agents")
            shapes(app, d.tag + " agents")
            Nav.go("board")
            Theme.touch = false
        }

        function test_on_a_phone_the_new_card_button_and_lane_tabs_keep_the_one_control_size_data() {
            return [
                { tag: "phone", w: 412, h: 923, text: 12, title: 13 },
                { tag: "tablet portrait", w: 800, h: 1280, text: 13, title: 16 }
            ]
        }

        function test_on_a_phone_the_new_card_button_and_lane_tabs_keep_the_one_control_size(d) {
            const app = make(["touch=1"], d.w, d.h)
            const narrow = Nav.cls === "narrow"
            const fab = Nav.pick(narrow ? "fab" : "top:new")
            verify(fab && fab.visible, "the new card button shows")
            verify(fab.background.height <= 48 && fab.background.width <= 48, "new card " + fab.background.width + "×" + fab.background.height)
            verify(fab.width >= 44 && fab.height >= 44, "new card hit " + fab.width + "×" + fab.height)
            const tab = Nav.pick("lanetab:" + (narrow ? "narrow" : "medium") + ":0")
            verify(tab && tab.visible, "the lane tabs show")
            compare(tab.background.height, 28)
            verify(tab.height >= 44, "lane tab hit " + tab.height)
            compare(findChild(tab, "chip-text").font.pixelSize, d.text)
            compare(Theme.phone, narrow)
            compare(Theme.medium, d.title)
            Theme.touch = false
        }

        function test_settings_shows_the_reader_on_a_desktop_only() {
            make([], 1280, 900)
            Theme.touch = false
            Nav.go("me")
            tryVerify(() => Nav.pick("settings:agents") !== null, 5000, "the reader shows on a desktop")
            Nav.go("board")
            make(["touch=1"], 412, 923)
            verify(Theme.touch)
            Nav.go("me")
            wait(50)
            verify(Nav.pick("settings:agents") === null, "a phone never runs a reader")
            Nav.go("board")
            Theme.touch = false
        }

        function test_the_card_top_bar_never_overlaps_on_a_phone_data() {
            return [{ tag: "320", w: 320 }, { tag: "360", w: 360 }, { tag: "412", w: 412 }]
        }

        function test_the_card_top_bar_never_overlaps_on_a_phone(d) {
            const app = make(["touch=1"], d.w, 800)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null, 5000)
            Backend.card = Object.assign({}, Backend.card, { key: "TSK-12345" })
            const head = findChild(app, "detail-head")
            verify(head)
            tryVerify(() => findChild(app, "drawer").x === 0, 5000)
            wait(50)
            const named = [["back", Nav.pick("detail:close")], ["key", findChild(app, "detail-key")], ["badge", findChild(app, "detail-badge")],
                ["mark", findChild(app, "detail-mark")], ["edit", Nav.pick("detail:edit")], ["link", Nav.pick("detail:link")], ["more", Nav.pick("detail:more")]]
            const boxes = named.filter(n => n[1] && n[1].visible && n[1].width > 0).map(n => {
                const p = n[1].mapToItem(app, 0, 0)
                return { name: n[0], x: p.x, y: p.y, w: n[1].width, h: n[1].height }
            })
            verify(boxes.some(b => b.name === "key") && boxes.find(b => b.name === "key").w > 20, "the key keeps some room")
            for (const b of boxes) {
                verify(b.x >= 0 && b.x + b.w <= app.width + 0.5, b.name + " stays on screen")
                if (["back", "mark", "edit", "link", "more"].indexOf(b.name) >= 0)
                    verify(b.w >= Theme.tap && b.h >= Theme.tap, b.name + " keeps its touch target " + b.w + "x" + b.h)
            }
            for (let i = 0; i < boxes.length; ++i)
                for (let j = i + 1; j < boxes.length; ++j) {
                    const a = boxes[i], b = boxes[j]
                    const apart = a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5 || a.y + a.h <= b.y + 0.5 || b.y + b.h <= a.y + 0.5
                    verify(apart, a.name + " and " + b.name + " overlap at " + d.w)
                }
            const link = Nav.pick("detail:link")
            if (link) {
                compare(link.glyph, "link")
                compare(link.text, "")
                compare(link.Accessible.name, "Copy link")
                link.clicked()
                compare(link.glyph, "check")
            } else {
                Nav.pick("detail:more").clicked()
                tryVerify(() => Nav.pick("manage:copylink") !== null, 5000, "the link moves into the menu")
                Nav.sheet = ""
            }
            Nav.close()
            Theme.touch = false
        }

        function test_the_card_header_buttons_stand_evenly_after_the_mark_data() {
            const faces = [{ tag: "phone", w: 411, h: 891, touch: "1" }, { tag: "sideways", w: 891, h: 411, touch: "1" }, { tag: "tablet", w: 1032, h: 1376, touch: "1" }, { tag: "desktop", w: 1440, h: 900, touch: "0" }]
            const rows = []
            for (const scale of [0.8, 1, 1.3, 2])
                for (const f of faces)
                    rows.push(Object.assign({}, f, { tag: f.tag + " " + scale, scale: scale }))
            return rows
        }

        function test_the_card_header_buttons_stand_evenly_after_the_mark(d) {
            Theme.textScale = d.scale
            const app = make(["touch=" + d.touch], d.w, d.h)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12", 5000)
            wait(400)
            const head = findChild(app, "detail-head")
            const mark = findChild(app, "detail-mark")
            const edges = [mark.mapToItem(head, 0, 0).x, mark.mapToItem(head, mark.width, 0).x]
            for (const tag of ["detail:edit", "detail:link", "detail:more"]) {
                const btn = Nav.pick(tag)
                verify(btn && btn.visible, tag + " shows on " + d.tag)
                const middle = btn.mapToItem(head, btn.width / 2, 0).x
                edges.push(middle - 6, middle + 6)
            }
            const gaps = [2, 4, 6].map(i => edges[i] - edges[i - 1])
            verify(Math.max(...gaps) - Math.min(...gaps) <= 1.5, "the same space after the mark, the pen and the chain on " + d.tag + ": " + gaps.join(", "))
            Nav.close()
        }

        function test_the_card_header_draws_a_solid_pen_and_a_chain_on_every_face_data() {
            return [{ tag: "phone", w: 393, h: 852, touch: "1" }, { tag: "tablet", w: 1032, h: 1376, touch: "1" }, { tag: "desktop", w: 1440, h: 900, touch: "0" }]
        }

        function test_the_card_header_draws_a_solid_pen_and_a_chain_on_every_face(d) {
            const app = make(["touch=" + d.touch], d.w, d.h)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12", 5000)
            wait(400)
            const glyphOf = (it, name) => {
                if (it.name === name && it.glyphs !== undefined)
                    return it
                for (const c of it.children) {
                    const g = glyphOf(c, name)
                    if (g)
                        return g
                }
                return null
            }
            for (const [tag, name, least] of [["detail:edit", "pencil", 0.22], ["detail:link", "link", 0.22]]) {
                const btn = Nav.pick(tag)
                verify(btn && btn.visible, tag + " shows on " + d.tag)
                const icon = glyphOf(btn, name)
                verify(icon, name + " is drawn in " + tag)
                verify(icon.size >= 16 && icon.size <= 18, name + " keeps the header size, not " + icon.size)
                verify(btn.width >= icon.size && btn.height >= icon.size)
                const shot = grabImage(app)
                const at = icon.mapToItem(app, 0, 0)
                const x0 = Math.round(at.x), y0 = Math.round(at.y), side = Math.round(icon.size)
                const bg = shot.pixel(x0, y0)
                let inked = 0
                for (let y = y0; y < y0 + side; ++y)
                    for (let x = x0; x < x0 + side; ++x) {
                        const p = shot.pixel(x, y)
                        if (Math.abs(p.r - bg.r) + Math.abs(p.g - bg.g) + Math.abs(p.b - bg.b) > 0.3)
                            inked++
                    }
                const share = inked / (side * side)
                verify(share >= least, name + " inks " + Math.round(share * 100) + "% of its box on " + d.tag)
                const mid = icon.mapToItem(btn, icon.width / 2, icon.height / 2)
                verify(Math.abs(mid.y - btn.height / 2) <= 1, name + " sits centred in its button on " + d.tag)
            }
            Nav.close()
            Theme.touch = false
        }

        function test_the_card_detail_says_its_kind_and_space_by_the_line_and_its_facts_in_one_row_and_explains_a_mark_data() {
            return [{ tag: "360", w: 360, touch: "1" }, { tag: "820", w: 820, touch: "1" }, { tag: "1440", w: 1440, touch: "0" }]
        }

        function test_the_card_detail_says_its_kind_and_space_by_the_line_and_its_facts_in_one_row_and_explains_a_mark(d) {
            const app = make(["touch=" + d.touch], d.w, 900)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12", 5000)
            const head = findChild(app, "detail-head")
            wait(300)
            const kindChips = []
            const walk = item => {
                if (item.kind !== undefined && item.size !== undefined && item.visible)
                    kindChips.push(item)
                for (const c of item.children)
                    walk(c)
            }
            walk(head)
            compare(kindChips.length, 0, "no kind chip in the top bar")
            verify(findChild(app, "detail-badge") === null, "no two-letter space badge")
            const line = findChild(head, "detail-kind-line")
            verify(Qt.colorEqual(line.color, Theme.kind(Backend.card.kind)), "the line under the bar is the kind's colour")
            const chip = findChild(app, "detail-chip")
            verify(chip.visible && chip.width > chip.height, "the project has a row of its own")
            const label = chip.children[0]
            compare(label.text, Backend.card.project)
            verify(!label.truncated, "the project name is whole: " + label.text)
            const info = Backend.spaceInfo("juniper")
            const rest = findChild(head, "detail-space-line")
            verify(Backend.spaces.count > 1)
            verify(Qt.colorEqual(rest.color, Theme.spaceEdge(info.tint)), "the rest of the line is the space's colour")
            verify(line.width > 40 && line.width < rest.width / 3 && line.x === 0, "the kind has a short part at the left")
            verify(rest.Accessible.name.indexOf(info.name) >= 0 && findChild(head, "detail-key").Accessible.name.indexOf(info.name) >= 0, "the space is said by its name")
            verify(findChild(app, "detail-space") === null, "no chip for the space")
            const facts = findChild(app, "detail-facts")
            const flow = findChild(facts, "detail-flow")
            const rows = {}
            for (const it of flow.children.filter(c => c.visible && c.width > 0)) {
                rows[Math.round(it.y)] = true
                verify(it.x + it.width <= flow.width + 0.5, "it stays inside the row")
            }
            verify(Object.keys(rows).length <= 2, "two rows at most at " + d.w + ": " + JSON.stringify(rows))
            compare(texts(facts, []).filter(t => ["Lane", "Assignee", "Due"].indexOf(t) >= 0).length, 0, "no labels")
            compare(findChild(facts, "detail-due-day").text, Backend.dayOf(Backend.card.due))
            verify(Backend.dayOf(Backend.card.due).indexOf(",") < 0 && /, 2031$/.test(Backend.dayOf("2031-02-03")), "a year shows only when it isn't this year")
            verify(findChild(facts, "detail-filed").Accessible.name.indexOf("Filed by tomas.r") === 0, findChild(facts, "detail-filed").Accessible.name)
            mouseClick(Nav.pick("detail:assign"))
            tryCompare(Nav, "sheet", "assign")
            Nav.sheet = ""
            wait(300)
            mouseClick(Nav.pick("detail:due"), 20, Nav.pick("detail:due").height / 2)
            tryCompare(Nav, "sheet", "due")
            Nav.sheet = ""
            wait(300)
            const link = Nav.pick("detail:link")
            verify(link && link.visible, "the link button fits at " + d.w)
            compare(link.glyph, "link")
            compare(Backend.card.lane, "in-progress")
            const mark = findChild(app, "detail-mark")
            verify(!mark.allowed, "check and cross wait for Validating or Done")
            mouseClick(Nav.pick("mark:check"))
            tryVerify(() => Nav.pick("toast:action") !== null, 5000)
            verify(!Nav.projectSheet, "a tap on the bar stays in the bar")
            const toast = Nav.pick("toast:action").parent.parent
            compare(toast.text, "Move this card to Validating or Done first. ✓ or ✗ says how it ended.")
            compare(toast.action, "Move to Done")
            compare(Backend.card.mark, "", "no mark until the card moves")
            wait(100)
            undo()
            tryVerify(() => Backend.card !== null && Backend.card.lane === "done" && Backend.card.mark === "check", 5000, "Move to Done moves the card and marks it")
            verify(mark.allowed)
            Backend.setDue("BUG-12", "2026-12-01")
            tryVerify(() => Backend.card.due === "2026-12-01", 5000)
            verify(Qt.colorEqual(findChild(app, "detail-due-day").color, Theme.ink), "a done card's due day does not warn")
            Backend.setDue("BUG-12", null)
            tryVerify(() => !Backend.card.due, 5000)
            verify(Nav.pick("detail:due").visible && Nav.pick("detail:due").quiet, "a quiet control sets a day")
            compare(Backend.dueTone("2026-12-01", "done"), "soft")
            verify(Backend.dueLabel("2026-12-01", "done").indexOf("Overdue") < 0 && Backend.dueTone("2026-12-01", "in-progress") === "bad")
            Nav.close()
            Theme.touch = false
        }

        function test_the_lane_drop_down_is_the_apps_menu_with_a_dot_per_lane_and_the_current_one_ticked() {
            const app = make([], 1440, 900)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12", 5000)
            wait(300)
            const combo = Nav.pick("detail:lane")
            compare(combo.dots.length, 6)
            combo.popup.open()
            tryVerify(() => combo.popup.opened, 5000)
            verify(combo.popup.background.children[0].radius >= Theme.radius, "a rounded panel")
            const list = combo.popup.contentItem
            tryVerify(() => list.count === 6, 5000)
            let ticked = 0
            for (let i = 0; i < 6; ++i) {
                const row = list.itemAtIndex(i)
                verify(row, "row " + i)
                verify(row.height >= 34, "comfortable rows")
                verify(findChild(row, "combo-dot").visible, "lane " + i + " has its dot")
                if (findChild(row, "combo-tick").visible)
                    ticked = i
            }
            compare(ticked, Backend.laneIndex(Backend.card.lane), "the current lane is ticked")
            const p = combo.popup.background.mapToItem(app, 0, 0)
            verify(p.x >= 0 && p.y >= 0 && p.x + combo.popup.width <= app.width && p.y + combo.popup.height <= app.height, "it opens inside the window")
            mouseClick(app, app.width - 40, app.height - 200)
            tryVerify(() => !combo.popup.visible, 5000, "an outside tap closes it")
            verify(Backend.card !== null, "and leaves the card open")
            Nav.close()
        }

        function test_card_actions_drop_under_their_button_on_a_wide_window_and_rise_as_a_sheet_on_a_phone() {
            let app = make([], 1440, 900)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12", 5000)
            wait(300)
            const more = Nav.pick("detail:more")
            mouseClick(more)
            tryVerify(() => Nav.sheet === "manage", 5000)
            const panel = findChild(app, "sheet:panel")
            tryVerify(() => panel.opacity === 1, 5000)
            const b = more.mapToItem(app, 0, 0)
            const p = panel.mapToItem(app, 0, 0)
            verify(Math.abs(p.y - (b.y + more.height + 4)) < 1.5, "it drops right under the button: " + p.y + " " + (b.y + more.height))
            verify(p.x + panel.width <= app.width - 7 && p.x >= 7, "inside the window")
            compare(panel.radius, Theme.radiusLarge)
            const edit = Nav.pick("manage:edit")
            compare(edit.children[0].radius, Theme.radiusChip, "rounded rows inside the rounded panel")
            keyClick(Qt.Key_Escape)
            Nav.sheet = ""
            Nav.close()
            app = make(["touch=1"], 393, 852)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12", 5000)
            wait(300)
            mouseClick(Nav.pick("detail:more"))
            tryVerify(() => Nav.sheet === "manage", 5000)
            const sheetPanel = findChild(app, "sheet:panel")
            tryVerify(() => Math.abs(sheetPanel.y + sheetPanel.height - sheetPanel.parent.height) < 1, 1500, "a bottom sheet on a phone")
            compare(sheetPanel.width, sheetPanel.parent.width)
            Nav.sheet = ""
            Nav.close()
        }

        function test_the_project_picker_rows_are_rounded_and_the_current_one_is_ticked() {
            const app = make([], 1440, 900)
            Nav.showProject("")
            Nav.projectSheet = true
            tryVerify(() => Nav.pick("psheet:all") !== null, 5000)
            const all = Nav.pick("psheet:all")
            compare(all.radius, Theme.radiusChip)
            compare(all.x, 6)
            verify(findChild(all, "psheet-tick").visible, "All projects is the current row")
            Nav.projectSheet = false
        }

        function test_tooltips_are_the_apps_own_rounded_tip_inside_the_window() {
            const app = make([], 1440, 900)
            const tip = app.sharedTip
            verify(tip !== null)
            compare(tip.popupType, Popup.Item)
            verify(tip.background !== null && tip.contentItem !== null, "dressed: " + tip.background + " " + tip.contentItem)
            compare(tip.background.objectName, "tip-panel")
            compare(tip.background.radius, Theme.radius)
            compare(tip.contentItem.objectName, "tip-words")
            tip.parent = app
            tip.text = "Realtime events"
            tip.open()
            tryVerify(() => tip.opened, 5000)
            verify(tip.width <= 360)
            compare(tip.contentItem.parent, tip.background.parent, "the words sit in the tip, on its panel")
            tip.close()
        }

        function test_lists_fling_like_the_platform_on_touch_and_as_before_on_a_desktop_data() {
            return [
                { tag: "desktop", args: [], set: "" },
                { tag: "android", args: ["touch=1", "platform=android"], set: "android" },
                { tag: "ios", args: ["touch=1", "platform=ios"], set: "ios" }
            ]
        }

        function test_lists_fling_like_the_platform_on_touch_and_as_before_on_a_desktop(d) {
            const app = make(d.args, 393, 852)
            const stock = Qt.createQmlObject("import QtQuick; Flickable {}", app)
            const ppi = Qt.application.screens[0].pixelDensity * 25.4
            let want = { deceleration: stock.flickDeceleration, velocity: stock.maximumFlickVelocity }
            if (d.set === "android") {
                compare(Theme.flickVelocity, 8000 * ppi / 160)
                const v = 8000, f = 0.015 * 9.80665 * 39.37 * 160 * 0.84, r = Math.log(0.78) / Math.log(0.9)
                const reach = f * Math.exp(r / (r - 1) * Math.log(0.35 * v / f))
                fuzzyCompare(reach, 7187, 5)
                fuzzyCompare(Theme.flickDeceleration * 160 / ppi, v * v / (2 * reach), 1)
                want = Theme.androidFling
            } else if (d.set === "ios") {
                fuzzyCompare(Theme.flickDeceleration, 5005, 1)
                compare(Theme.flickVelocity, 100000)
                want = Theme.iosFling
            }
            compare(Theme.flickDeceleration, want.deceleration)
            compare(Theme.flickVelocity, want.velocity)
            const lists = []
            const walk = item => {
                if (item.flickDeceleration !== undefined && item.maximumFlickVelocity !== undefined && item !== stock)
                    lists.push(item)
                for (const c of item.children)
                    walk(c)
                if (item.contentItem && item.contentItem !== item && item.flickDeceleration !== undefined)
                    for (const c of item.contentItem.children)
                        walk(c)
            }
            walk(app)
            const pagers = lists.filter(l => l.objectName === "pager")
            const scrollers = lists.filter(l => l.objectName !== "pager")
            verify(scrollers.length >= 3, "lists found " + scrollers.length)
            compare(pagers.length, 1, "only the phone strip is built at phone width")
            const strip = pagers.find(p => p.flickableDirection === Flickable.HorizontalFlick)
            verify(strip, "the phone strip is found")
            const inStrip = l => { for (let p = l.parent; p; p = p.parent) if (p === strip) return true; return false }
            verify(scrollers.some(inStrip), "a lane list inside the phone strip is checked")
            for (const l of scrollers) {
                compare(l.flickDeceleration, want.deceleration, "list " + (l.objectName || l))
                compare(l.maximumFlickVelocity, want.velocity, "list " + (l.objectName || l))
            }
            for (const p of pagers) {
                compare(p.flickDeceleration, stock.flickDeceleration, "a pager keeps its paging feel")
                compare(p.maximumFlickVelocity, stock.maximumFlickVelocity, "a pager keeps its paging feel")
            }
            app.width = 1032
            app.height = 1376
            tryVerify(() => Nav.pick("board:pages"))
            const pages = Nav.pick("board:pages")
            compare(pages.objectName, "pager")
            compare(pages.flickDeceleration, stock.flickDeceleration, "the tablet pages keep their paging feel")
            compare(pages.maximumFlickVelocity, stock.maximumFlickVelocity, "the tablet pages keep their paging feel")
            stock.destroy()
            Theme.touch = false
            Theme.platform = Qt.platform.os
        }

        function door(w, h, argv) {
            Nav.view = "board"
            wait(0)
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "door=1"].concat(argv || []), width: w || 1280, height: h || 900 })
            tryVerify(() => Backend.ready && app.started, 5000)
            tryCompare(Nav, "view", "door")
            return app
        }

        function cellsOf(item, found) {
            found = found || []
            if (item.objectName === "code-cell" && item.visible)
                found.push(item)
            for (let i = 0; i < item.children.length; ++i)
                cellsOf(item.children[i], found)
            return found
        }

        function steady(name) {
            let last = ""
            tryVerify(() => {
                const item = Nav.pick(name)
                const at = item ? item.mapToItem(top, 0, 0, item.width, item.height) : null
                const now = at && !isPolishScheduled(item.parent) ? [at.x, at.y, at.width, at.height].join() : ""
                const same = now.length > 0 && now === last
                last = now
                return same
            }, 3000, name + " stands still")
            return Nav.pick(name)
        }

        function toCode() {
            Nav.pick("door:email").text = "ada@example.com"
            mouseClick(steady("door:send"))
            tryVerify(() => Nav.pick("door:code") !== null && Nav.pick("door:code").visible, 5000)
            return Nav.pick("door:code")
        }

        SignalSpy { id: filledSpy; signalName: "filled" }

        function test_the_top_bar_fits_from_1200_up_without_cutting_new_card() {
            for (const w of [1200, 1280, 1440]) {
                const app = make([], w, 800)
                const add = Nav.pick("top:new")
                verify(add !== null, "new card at " + w)
                waitForItemPolished(add.parent)
                const box = add.mapToItem(app, 0, 0, add.width, add.height)
                verify(box.x + box.width <= app.width - 8, w + ": new card ends at " + (box.x + box.width))
                verify(add.width >= add.implicitWidth - 0.5, w + ": new card squeezed")
                const row = add.parent
                let last = -1
                const seen = []
                for (let i = 0; i < row.children.length; ++i) {
                    const c = row.children[i]
                    if (c.visible && c.width > 0)
                        seen.push(c)
                }
                seen.sort((a, b) => a.x - b.x)
                for (let i = 1; i < seen.length; ++i)
                    verify(seen[i].x >= seen[i - 1].x + seen[i - 1].width - 0.5, w + ": item " + i + " overlaps the one before")
            }
        }

        QtObject {
            id: handset
            property bool dark: false
            property real textScale: 1
            property bool stillMotion: false
            property string systemFont: "Handset Sans"
            property string systemMono: "Handset Mono"
            property bool barsDark: false
            function bars(dark) { barsDark = dark }
        }

        function test_match_system_follows_the_device_after_a_hand_choice() {
            make([])
            const mode = Theme.mode
            const device = Theme.device
            Theme.device = handset
            Theme.mode = "system"
            for (const night of [true, false, true, false]) {
                handset.dark = night
                compare(Theme.dark, night, "live")
                compare(Theme.shade, night ? 1 : 0)
                compare(handset.barsDark, night, "the bars of the phone follow")
            }
            for (const hand of ["dark", "light"]) {
                Theme.mode = hand
                handset.dark = hand !== "dark"
                compare(Theme.dark, hand === "dark", "a hand choice stays")
                Theme.mode = "system"
                compare(Theme.dark, hand !== "dark", "back to the device, which changed in between")
                compare(handset.barsDark, hand !== "dark")
            }
            Theme.device = device
            Theme.mode = mode
        }

        QtObject {
            id: ownLook
            property int colorScheme: Qt.ColorScheme.Unknown
        }

        function test_match_system_lets_go_of_qts_own_look() {
            const app = make([])
            const mode = Theme.mode
            Theme.mode = "system"
            app.hints = ownLook
            for (const hand of ["dark", "light"]) {
                Theme.mode = hand
                compare(ownLook.colorScheme, hand === "dark" ? Qt.ColorScheme.Dark : Qt.ColorScheme.Light)
                Theme.mode = "system"
                compare(ownLook.colorScheme, Qt.ColorScheme.Unknown, "no look of our own stays behind")
            }
            compare(typeof Qt.styleHints.unsetColorScheme, "undefined", "Qt gives QML no such call")
            Theme.mode = mode
        }

        Component { id: kindDot; KindDot {} }

        function test_each_kind_has_its_own_drawn_sign_in_its_own_colour() {
            make([])
            const lines = []
            for (const kind of Theme.kinds) {
                const sign = createTemporaryObject(kindDot, top, { kind: kind })
                verify(sign.drawing, kind)
                lines.push(sign.drawing.line + sign.drawing.fill)
                verify(Qt.colorEqual(sign.colour, Theme.kind(kind)), kind)
            }
            compare(new Set(lines).size, Theme.kinds.length)
        }

        function test_the_drawer_header_never_overlaps_its_tools_data() {
            return [1280, 1440, 2560].map(w => ({ tag: String(w), w: w }))
        }

        function test_the_drawer_header_never_overlaps_its_tools(d) {
            const w = d.w
            const app = make([], w, 900)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12", 5000)
            const drawer = settled(app)
            verify(drawer.width >= 560 && drawer.width <= 720, "drawer " + drawer.width)
            const ident = findChild(drawer, "detail-ident")
            waitForItemPolished(ident)
            let right = 0
            for (let i = 0; i < ident.children.length; ++i) {
                const c = ident.children[i]
                if (c.visible && c.width > 0)
                    right = Math.max(right, c.x + c.width)
            }
            verify(right <= ident.width + 0.5, w + ": " + right + " > " + ident.width)
            Nav.close()
        }

        function test_the_board_bar_hides_until_the_lanes_scroll() {
            const app = make([], 1280, 800)
            const bar = findChild(app, "board-bar")
            verify(bar)
            const thumb = findChild(bar, "thumb")
            tryVerify(() => thumb.opacity === 0, 5000)
        }
        function test_the_mailed_code_is_six_boxes_with_one_gap_wider_after_the_third() {
            door()
            const input = toCode()
            const cells = cellsOf(input.parent.parent)
            compare(cells.length, 6)
            for (const c of cells) {
                compare(c.width, 32)
                compare(c.height, 36)
                compare(c.radius, Theme.radius)
            }
            compare(cells[1].x - cells[0].x, 40)
            compare(cells[3].x - cells[2].x, 44)
            compare(cells[5].x - cells[4].x, 40)
            compare(input.Accessible.name, "code, six digits")
            verify(input.inputMethodHints & Qt.ImhDigitsOnly)
        }

        function test_code_boxes_take_typing_backspace_arrows_and_paste_and_submit_by_themselves() {
            door()
            const input = toCode()
            const boxes = input.parent.parent
            filledSpy.clear()
            filledSpy.target = boxes
            input.forceActiveFocus()
            keyClick(Qt.Key_1)
            keyClick(Qt.Key_2)
            keyClick(Qt.Key_3)
            compare(boxes.code, "123")
            compare(boxes.at, 3)
            keyClick(Qt.Key_A)
            keyClick(Qt.Key_Minus)
            keyClick(Qt.Key_Space)
            compare(boxes.code, "123")
            keyClick(Qt.Key_Backspace)
            compare(boxes.code, "12")
            compare(boxes.at, 2)
            keyClick(Qt.Key_Backspace)
            keyClick(Qt.Key_Backspace)
            compare(boxes.code, "")
            compare(boxes.at, 0)
            keyClick(Qt.Key_Backspace)
            compare(boxes.code, "")
            keyClick(Qt.Key_4)
            keyClick(Qt.Key_5)
            keyClick(Qt.Key_Left)
            keyClick(Qt.Key_Left)
            compare(boxes.at, 0)
            keyClick(Qt.Key_9)
            compare(boxes.code, "95")
            compare(boxes.at, 1)
            keyClick(Qt.Key_Right)
            compare(boxes.at, 2)
            compare(filledSpy.count, 0)
            input.cursorPosition = 0
            input.insert(0, "48-21 57")
            compare(filledSpy.count, 1)
            compare(filledSpy.signalArguments[0][0], "482157")
            tryVerify(() => Backend.doorSpaces.count === 3, 5000)
            tryVerify(() => Nav.pick("door:join:studio") !== null && Nav.pick("door:join:studio").visible, 5000)
            compare(boxes.code, "")
            compare(input.text, "")
        }

        function test_the_sixth_typed_digit_signs_in_and_a_wrong_code_shakes_and_clears() {
            const app = door()
            const input = toCode()
            const boxes = input.parent.parent
            input.forceActiveFocus()
            for (let i = 0; i < 6; ++i)
                keyClick(Qt.Key_0)
            tryCompare(boxes, "code", "")
            compare(input.text, "")
            verify(!boxes.shaking)
            verify(input.visible)
            verify(input.activeFocus)
            for (const k of [Qt.Key_2, Qt.Key_4, Qt.Key_6, Qt.Key_8, Qt.Key_1, Qt.Key_3])
                keyClick(k)
            tryVerify(() => Backend.doorSpaces.count === 3, 5000)
            compare(boxes.code, "")
        }

        function test_the_join_code_is_masked_with_an_eye_and_never_kept() {
            const app = door()
            mouseClick(steady("door:tojoin"))
            const field = Nav.pick("door:joincode")
            verify(field && field.visible)
            compare(field.text, "")
            compare(field.echoMode, TextInput.Password)
            verify(field.inputMethodHints & Qt.ImhSensitiveData)
            verify(field.inputMethodHints & Qt.ImhNoPredictiveText)
            field.forceActiveFocus()
            field.insert(0, "P99-TOTP-CODE-11")
            verify(field.displayText.indexOf("TOTP") < 0)
            const eye = Nav.pick("door:joincode:eye")
            verify(eye && eye.visible)
            waitForItemPolished(field.parent.parent)
            mouseClick(eye)
            compare(field.echoMode, TextInput.Normal)
            compare(field.displayText, "P99-TOTP-CODE-11")
            mouseClick(eye)
            compare(field.echoMode, TextInput.Password)
            mouseClick(steady("door:joinbutton"))
            tryVerify(() => Nav.pick("door:totp") !== null && Nav.pick("door:totp").visible, 5000)
            const totp = Nav.pick("door:totp")
            tryVerify(() => totp.visible, 5000)
            compare(totp.text, "")
            compare(cellsOf(totp.parent.parent).length, 6, "the authenticator code is six boxes, not one field")
            verify(totp.inputMethodHints & Qt.ImhDigitsOnly, "with the number pad")
            totp.forceActiveFocus()
            for (const k of [Qt.Key_1, Qt.Key_2, Qt.Key_3, Qt.Key_4, Qt.Key_5, Qt.Key_6])
                keyClick(k)
            tryCompare(Nav, "view", "board")
            compare(field.text, "")
            compare(totp.text, "")
            compare(totp.parent.parent.code, "")
            compare(Nav.secret, false)
            Nav.view = "door"
            tryVerify(() => Nav.pick("door:tojoin") !== null && Nav.pick("door:tojoin").visible, 5000)
            waitForItemPolished(Nav.pick("door:tojoin").parent.parent)
            mouseClick(steady("door:tojoin"))
            tryVerify(() => field.visible, 5000)
            compare(field.text, "")
            compare(field.echoMode, TextInput.Password)
            verify(!totp.visible)
            compare(totp.text, "")
        }

        function holding(text) {
            const found = []
            for (const k in Backend) {
                if (k === "impl" || k === "runningBuild")
                    continue
                let v
                try { v = Backend[k] } catch (e) { continue }
                if (v === null || v === undefined || typeof v === "function")
                    continue
                let j = ""
                try { j = typeof v === "string" ? v : JSON.stringify(v) } catch (e) { continue }
                if (j && j.indexOf(text) >= 0)
                    found.push(k)
            }
            return found
        }

        function emptyDoor(app, why) {
            const d = findChild(app, "door")
            compare(d.email, "", why + ": the e-mail the code went to")
            compare(d.totp, false, why + ": the authenticator step")
            for (const tag of ["door:email", "door:address", "door:joincode", "door:code", "door:totp"]) {
                const items = Nav.items[tag] || []
                for (const item of items)
                    compare(item.text, "", why + ": " + tag)
            }
            for (const c of cellsOf(d))
                compare(c.children.length ? c.children[0].text : "", "", why + ": a code box")
        }

        function test_the_sign_in_and_join_forms_keep_nothing_after_back_a_wrong_code_or_sign_out_data() {
            return [{ tag: "desktop", w: 1280, h: 900, argv: [] }, { tag: "phone", w: 393, h: 852, argv: ["touch=1", "os=phone"] }]
        }

        function test_the_sign_in_and_join_forms_keep_nothing_after_back_a_wrong_code_or_sign_out(data) {
            const app = door(data.w, data.h, data.argv)
            const d = findChild(app, "door")
            verify(d)
            emptyDoor(app, "at the start")

            const boxes = toCode().parent.parent
            compare(d.email, "ada@example.com")
            for (const item of Nav.items["door:email"] || [])
                compare(item.text, "", "on the code step, the e-mail field")
            boxes.settle("12", 2)
            waitForItemPolished(Nav.pick("door:back").parent)
            mouseClick(steady("door:back"))
            tryCompare(d, "step", "start")
            emptyDoor(app, "after Back")
            tryVerify(() => !Nav.pick("door:send").waiting, 5000)
            waitForItemPolished(Nav.pick("door:send").parent)
            toCode()
            boxes.settle("000000", 6)
            tryVerify(() => Nav.pick("door:error") !== null && Nav.pick("door:error").visible, 5000)
            compare(boxes.code, "", "a wrong code is gone at its answer, before the shake ends")
            compare(holding("000000"), [], "a wrong code is held nowhere in Backend")
            tryVerify(() => !boxes.shaking, 5000)
            boxes.settle("246813", 6)
            tryVerify(() => Backend.doorSpaces.count === 3, 5000)
            tryCompare(d, "step", "spaces")
            compare(holding("246813"), [], "a used code is held nowhere in Backend")
            emptyDoor(app, "signed in")

            const join = Nav.pick("door:join:studio")
            waitForItemPolished(join.parent.parent)
            mouseClick(join)
            Nav.pick("door:joincode").text = "P99-STUDIO-CODE"
            waitForItemPolished(Nav.pick("door:joinbutton").parent)
            mouseClick(steady("door:joinbutton"))
            tryCompare(Nav, "view", "board", 5000)
            compare(holding("P99-STUDIO-CODE"), [], "a personal code is held nowhere in Backend after its join")

            Backend.signOut()
            tryCompare(Backend, "signedIn", "")
            compare(Backend.doorSpaces.count, 0, "the signed-out person's spaces")
            compare(holding("ada@example.com").filter(k => k === "signedIn" || k === "doorSpaces"), [])
            Nav.view = "door"
            tryCompare(d, "step", "start")
            emptyDoor(app, "after sign-out")
            for (const slug of ["juniper", "studio", "harbor"])
                compare(Nav.pick("door:join:" + slug), null, "after sign-out, the list of " + slug)

            waitForItemPolished(Nav.pick("door:tojoin").parent.parent)
            mouseClick(steady("door:tojoin"))
            tryVerify(() => Nav.pick("door:address") !== null && Nav.pick("door:address").visible, 5000)
            Nav.pick("door:address").text = "p99.harbor.example"
            Nav.pick("door:joincode").text = "short"
            waitForItemPolished(Nav.pick("door:joinbutton").parent)
            mouseClick(steady("door:joinbutton"))
            tryVerify(() => Nav.pick("door:error") !== null && Nav.pick("door:error").visible, 5000)
            emptyDoor(app, "after a refused join")
            compare(holding("short"), [])

            Nav.pick("door:address").text = "p99.harbor.example"
            Nav.pick("door:joincode").text = "P99-TOTP-CODE-11"
            tryVerify(() => !Nav.pick("door:joinbutton").waiting, 5000)
            waitForItemPolished(Nav.pick("door:joinbutton").parent)
            mouseClick(steady("door:joinbutton"))
            tryVerify(() => Nav.pick("door:totp") !== null && Nav.pick("door:totp").visible, 5000)
            waitForItemPolished(Nav.pick("door:back").parent)
            mouseClick(steady("door:back"))
            tryCompare(d, "step", "start")
            emptyDoor(app, "after Back from the authenticator step")

            Nav.pick("door:email").text = "ada@example.com"
            Nav.view = "board"
            Nav.view = "door"
            emptyDoor(app, "the sign-in screen left and opened again")
            Theme.touch = false
            Theme.platform = Qt.platform.os
        }

        function openJoin() {
            Nav.view = "door"
            tryVerify(() => Nav.pick("door:tojoin") !== null && Nav.pick("door:tojoin").visible, 5000)
            waitForItemPolished(Nav.pick("door:tojoin").parent.parent)
            mouseClick(steady("door:tojoin"))
            tryVerify(() => Nav.pick("door:address") !== null && Nav.pick("door:address").visible, 5000)
        }

        function test_a_space_joins_by_its_address_beside_the_shared_sign_in_spaces_and_links_its_cards_on_its_own_board() {
            make([], 760, 580)
            const before = []
            for (let i = 0; i < Backend.spaces.count; ++i)
                before.push(Backend.spaces.get(i).slug)
            verify(before.length >= 2)
            openJoin()
            const address = Nav.pick("door:address")
            compare(address.text, "")
            verify(address.inputMethodHints & Qt.ImhUrlCharactersOnly)
            address.text = "p99.harbor.example"
            Nav.pick("door:joincode").text = "P99-HARBOR-CODE"
            waitForItemPolished(Nav.pick("door:joinbutton").parent)
            mouseClick(steady("door:joinbutton"))
            tryCompare(Nav, "view", "board", 5000)
            compare(Backend.impl.state.directJoins[0].address, "p99.harbor.example")
            tryVerify(() => Backend.spaceInfo("harbor") !== null, 5000)
            const after = []
            for (let i = 0; i < Backend.spaces.count; ++i)
                after.push(Backend.spaces.get(i).slug)
            for (const slug of before)
                verify(after.indexOf(slug) >= 0, slug + " stays beside the direct space")
            verify(after.indexOf("harbor") >= 0)
            const tints = {}
            for (let i = 0; i < Backend.spaces.count; ++i)
                tints[Backend.spaces.get(i).tint] = true
            compare(Object.keys(tints).length, Backend.spaces.count, "each space keeps its own colour")
            compare(Backend.cardUrl("harbor", "BUG-7"), "https://p99.harbor.example/_p99/BUG-7")
            compare(Backend.cardUrl(before[0], "BUG-1"), "https://p99.pitomd.com/" + before[0] + "/BUG-1")
            Backend.setAllSpaces(true)
            tryCompare(Backend, "allSpaces", true)
            compare(Backend.spaces.count, after.length)
        }

        function test_an_invite_link_on_a_space_s_own_address_joins_with_the_address_field_left_empty() {
            make([], 760, 580)
            openJoin()
            Nav.pick("door:joincode").text = "https://p99.harbor.example/#p99=P99-HARBOR-CODE"
            waitForItemPolished(Nav.pick("door:joinbutton").parent)
            mouseClick(steady("door:joinbutton"))
            tryCompare(Nav, "view", "board", 5000)
            compare(Backend.impl.state.directJoins[Backend.impl.state.directJoins.length - 1].address, "p99.harbor.example")
            openJoin()
            compare(Nav.pick("door:address").text, "", "the address is never kept")
            Nav.pick("door:address").text = "not an address"
            Nav.pick("door:joincode").text = "P99-HARBOR-CODE"
            waitForItemPolished(Nav.pick("door:joinbutton").parent)
            mouseClick(steady("door:joinbutton"))
            tryVerify(() => Nav.pick("door:error") !== null && Nav.pick("door:error").visible && Nav.pick("door:error").text.indexOf("address") >= 0, 5000)
        }

        function test_a_join_closes_the_join_screen_on_its_answer_while_the_rest_still_loads() {
            make([], 760, 580)
            const before = Backend.spaces.count
            Nav.view = "door"
            tryVerify(() => Nav.pick("door:tojoin") !== null && Nav.pick("door:tojoin").visible, 5000)
            waitForItemPolished(Nav.pick("door:tojoin").parent.parent)
            mouseClick(steady("door:tojoin"))
            const field = Nav.pick("door:joincode")
            tryVerify(() => field && field.visible, 5000)
            field.text = "P99-STUDIO-CODE"
            waitForItemPolished(Nav.pick("door:joinbutton").parent)
            Backend.impl.held = ["spaces", "board", "everyBoard", "card", "waiting", "projects"]
            mouseClick(steady("door:joinbutton"))
            tryCompare(Nav, "view", "board", 5000)
            verify(Backend.impl.withheld.some(c => c.what === "spaces"))
            Backend.impl.release()
            tryVerify(() => Backend.spaces.count >= before, 5000)
        }

        function test_a_first_read_says_reading_with_its_progress_and_never_offline() {
            make([])
            const slug = Backend.space
            const name = Backend.spaceInfo(slug).name
            tryCompare(Backend, "boardKnown", true, 5000)
            Backend.heard(JSON.stringify({ event: "sync", space: slug, state: { state: "reading", read: 0 } }))
            compare(Backend.reading, "", "a board that is already here is refreshed without a word")
            Backend.boardUnread = [slug]
            tryVerify(() => Nav.pick("banner") && Nav.pick("banner").height > 0 && Nav.pick("banner:words"), 5000)
            const words = Nav.pick("banner:words")
            compare(words.text.indexOf("Reading " + name + "…"), 0, words.text)
            verify(words.text.indexOf("Offline") < 0, words.text)
            verify(!Backend.offline)
            Backend.heard(JSON.stringify({ event: "sync", space: slug, state: { state: "reading", read: 2516582 } }))
            tryVerify(() => words.text.indexOf("Reading " + name + "… 2.4 MB so far.") === 0, 5000, words.text)
            Backend.heard(JSON.stringify({ event: "sync", space: slug, state: "live" }))
            tryVerify(() => Backend.reading === "" && Nav.pick("banner") === null, 5000)
        }

        function touchTap(item, x, y) {
            touchEvent(item).press(0, item, x, y).commit()
            touchEvent(item).release(0, item, x, y).commit()
            wait(0)
        }

        function test_the_spaces_sheet_never_opens_a_card_and_its_dim_only_closes_it() {
            const app = make([], 393, 852)
            compare(Nav.cls, "narrow")
            compare(Nav.openKey, "")
            const pick = Nav.pick("ntitle:pick")
            verify(pick)
            touchTap(pick, pick.width / 2, pick.height / 2)
            tryVerify(() => Nav.projectSheet, 5000)
            const spaces = Nav.pick("psheet:spaces")
            tryVerify(() => Nav.pick("psheet:spaces") !== null, 5000)
            waitForItemPolished(Nav.pick("psheet:spaces").parent)
            const sp = Nav.pick("psheet:spaces")
            touchTap(sp, sp.width / 2, sp.height / 2)
            tryVerify(() => Nav.spaceSheet && !Nav.projectSheet, 5000)
            wait(Theme.normal + 50)
            compare(Nav.openKey, "")
            touchTap(app, app.width / 2, 300)
            tryVerify(() => !Nav.spaceSheet, 5000)
            wait(Theme.normal + 50)
            compare(Nav.openKey, "")
            touchTap(pick, pick.width / 2, pick.height / 2)
            tryVerify(() => Nav.projectSheet, 5000)
            wait(Theme.normal + 50)
            touchTap(app, app.width / 2, 300)
            tryVerify(() => !Nav.projectSheet, 5000)
            wait(Theme.normal + 50)
            compare(Nav.openKey, "")
            touchTap(app, app.width / 2, 300)
            tryVerify(() => Nav.openKey.length > 0, 5000, "the same spot opens a card once no sheet is up")
            Nav.close()
        }

        function test_a_refused_join_code_is_cleared_and_never_echoed() {
            door()
            mouseClick(steady("door:tojoin"))
            const field = Nav.pick("door:joincode")
            field.forceActiveFocus()
            field.insert(0, "ABC")
            keyClick(Qt.Key_Return)
            tryCompare(field, "text", "")
            const said = []
            const walk = item => {
                if (item.visible && item.text !== undefined && typeof item.text === "string")
                    said.push(item.text)
                for (let i = 0; i < item.children.length; ++i)
                    walk(item.children[i])
            }
            walk(field.parent.parent)
            verify(said.some(t => t.indexOf("long code") >= 0), said.join(" | "))
            verify(!said.some(t => t.indexOf("ABC") >= 0), said.join(" | "))
            mouseClick(steady("door:joincode"))
            field.insert(0, "SECRET")
            Nav.view = "board"
            compare(field.text, "")
        }

        function test_the_cloudflare_token_is_a_masked_secret_and_forgotten_on_leaving() {
            make([], 1280, 900)
            Nav.go("newspace")
            const field = Nav.pick("newspace:token")
            tryVerify(() => field && field.visible, 5000)
            compare(field.echoMode, TextInput.Password)
            verify(Nav.pick("newspace:token:eye").visible)
            field.insert(0, "cf-token-abcdef")
            Nav.go("board")
            compare(field.text, "")
        }

        function test_join_a_listed_space_with_its_code() {
            Nav.view = "board"
            wait(0)
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "door=1"], width: 1280, height: 900 })
            tryVerify(() => Backend.ready && app.started, 5000)
            tryCompare(Nav, "view", "door")
            Nav.pick("door:email").text = "ada@example.com"
            mouseClick(steady("door:send"))
            tryVerify(() => Nav.pick("door:code") !== null && Nav.pick("door:code").visible, 5000)
            Nav.pick("door:code").text = "123456"
            tryVerify(() => Backend.doorSpaces.count === 3, 5000)
            const target = "studio"
            tryVerify(() => Nav.pick("door:join:" + target) !== null && Nav.pick("door:join:" + target).visible, 5000)
            wait(0)
            const join = Nav.pick("door:join:" + target)
            waitForItemPolished(join.parent.parent)
            mouseClick(join)
            const field = Nav.pick("door:joincode")
            verify(field && field.visible)
            field.text = "P99-INVITE-CODE"
            field.forceActiveFocus()
            keyClick(Qt.Key_Return)
            tryCompare(Nav, "view", "board")
            compare(Backend.space, target)
        }

        function test_link_a_space_again() {
            make([], 760, 580)
            Nav.go("me")
            const again = Nav.pick("space:relink:juniper")
            verify(again)
            again.clicked()
            tryCompare(Nav, "view", "door")
            const field = Nav.pick("door:joincode")
            tryVerify(() => field.visible, 5000)
            field.text = "P99-NEW-CODE"
            waitForItemPolished(Nav.pick("door:joinbutton").parent)
            mouseClick(steady("door:joinbutton"))
            tryCompare(Nav, "view", "board")
            compare(Nav.relinkSpace, "")
        }

        function menuOpened(app) {
            const menu = findChild(app, "profile:pictureMenu")
            verify(menu)
            tryVerify(() => menu.opened, 5000)
            return menu
        }

        function clickMenu(app, tag) {
            menuOpened(app)
            const row = Nav.pick(tag)
            verify(row, tag)
            waitForItemPolished(row.parent)
            mouseClick(row)
        }

        function test_profile_and_picture() {
            const app = make([], 2560, 1440)
            Nav.go("me")
            tryVerify(() => Backend.profile !== null, 5000)
            const name = Nav.pick("profile:name")
            name.text = "Mira O."
            mouseClick(Nav.pick("profile:save"))
            tryVerify(() => Backend.profile.name === "Mira O.", 5000)
            const asked = top.chooserAsked
            mouseClick(Nav.pick("profile:avatar"))
            clickMenu(app, "profile:picture")
            compare(top.chooserAsked, asked + 1)
            tryVerify(() => !!Backend.profile.avatar, 5000)
            mouseClick(Nav.pick("profile:avatar"))
            clickMenu(app, "profile:nopicture")
            tryVerify(() => !Backend.profile.avatar, 5000)
            tryVerify(() => Nav.pick("profile:picture") === null, 5000)
        }

        function pictured(item, name) {
            const found = item.objectName === name ? [item] : []
            for (const c of item.children)
                found.push(...pictured(c, name))
            return found
        }

        function test_a_project_and_a_space_take_an_icon_in_settings_and_show_it() {
            const app = make([], 2560, 1440)
            Nav.go("me")
            tryVerify(() => Nav.pick("projecticon:Checkout:avatar") !== null, 5000)
            const spot = Nav.pick("projecticon:Checkout:avatar")
            compare(spot.Accessible.name, "Change the icon of Checkout")
            const asked = top.chooserAsked
            spot.choose()
            compare(top.chooserAsked, asked + 1)
            tryVerify(() => Backend.projectIcon("Checkout").length > 0, 5000)
            const shown = pictured(Nav.pick("rail:Checkout"), "project-picture")
            compare(shown.length, 1)
            compare(String(shown[0].source), Backend.projectIcon("Checkout"))
            verify(Backend.projectIcon("Checkout", "lantern") === "", "a project of the same name elsewhere keeps its dot")
            tryVerify(() => !Nav.pick("projecticon:Checkout:avatar").work.waiting, 5000)
            Nav.pick("projecticon:Checkout:avatar").cleared()
            tryVerify(() => Backend.projectIcon("Checkout") === "", 5000)
            const slug = Backend.space
            verify(Backend.ownsSpace(slug))
            Nav.pick("spaceicon:" + slug + ":avatar").choose()
            tryVerify(() => Backend.spaceInfo(slug).icon.length > 0, 5000)
            const badge = pictured(Nav.pick("rail:space"), "space-picture").find(p => p.visible)
            verify(badge && String(badge.source).length > 0)
            tryVerify(() => !Nav.pick("spaceicon:" + slug + ":avatar").work.waiting, 5000)
            Nav.pick("spaceicon:" + slug + ":avatar").cleared()
            tryVerify(() => Backend.spaceInfo(slug).icon.length === 0, 5000)
        }

        function test_only_an_owner_can_change_an_icon() {
            make(["role=editor"], 2560, 1440)
            Nav.go("me")
            tryVerify(() => Nav.pick("projecticon:Checkout:avatar") !== null, 5000)
            verify(!Nav.pick("projecticon:Checkout:avatar").enabled)
            verify(!Nav.pick("spaceicon:" + Backend.space + ":avatar").enabled)
        }

        function test_profile_has_no_picture_buttons() {
            const app = make([], 2560, 1440)
            Nav.go("me")
            tryVerify(() => Backend.profile !== null, 5000)
            verify(Nav.pick("profile:avatar"))
            verify(!Nav.pick("profile:picture"))
            verify(!Nav.pick("profile:nopicture"))
            const words = []
            const walk = it => { for (const c of it.children) { if (c.visible && c.text !== undefined) words.push(String(c.text)); walk(c) } }
            walk(app)
            verify(words.indexOf("Choose picture") < 0, "no Choose picture button")
            verify(words.indexOf("Remove picture") < 0, "no Remove picture button")
        }

        function test_avatar_menu_items_follow_the_picture() {
            make([], 2560, 1440)
            Nav.go("me")
            tryVerify(() => Backend.profile !== null, 5000)
            mouseClick(Nav.pick("profile:avatar"))
            tryVerify(() => Nav.pick("profile:picture") !== null, 5000)
            verify(!Nav.pick("profile:nopicture"))
            compare(Nav.pick("profile:picture").text, "Choose a picture…")
            keyClick(Qt.Key_Escape)
            tryVerify(() => Nav.pick("profile:picture") === null, 5000)
            Backend.setPicture("file:///fixtures/face.png")
            tryVerify(() => !!Backend.profile.avatar, 5000)
            mouseClick(Nav.pick("profile:avatar"))
            tryVerify(() => Nav.pick("profile:nopicture") !== null, 5000)
            verify(Nav.pick("profile:picture"))
            compare(Nav.pick("profile:nopicture").text, "Remove picture")
            keyClick(Qt.Key_Escape)
            tryVerify(() => Nav.pick("profile:nopicture") === null, 5000)
            Backend.clearPicture()
            tryVerify(() => !Backend.profile.avatar, 5000)
        }

        function test_avatar_opens_its_menu_from_the_keyboard() {
            make([], 2560, 1440)
            Nav.go("me")
            tryVerify(() => Backend.profile !== null, 5000)
            const face = Nav.pick("profile:avatar")
            compare(face.Accessible.name, "Change picture")
            face.forceActiveFocus()
            verify(face.activeFocus)
            keyClick(Qt.Key_Space)
            tryVerify(() => Nav.pick("profile:picture") !== null, 5000)
            tryVerify(() => Nav.pick("profile:picture").activeFocus, 5000)
            keyClick(Qt.Key_Escape)
            tryVerify(() => Nav.pick("profile:picture") === null, 5000)
            tryVerify(() => face.activeFocus, 5000)
            keyClick(Qt.Key_Return)
            tryVerify(() => Nav.pick("profile:picture") !== null, 5000)
            keyClick(Qt.Key_Escape)
        }

        function test_save_shows_only_after_a_change() {
            make([], 2560, 1440)
            Nav.go("me")
            tryVerify(() => Backend.profile !== null, 5000)
            verify(!Nav.pick("profile:save"))
            const name = Nav.pick("profile:name")
            name.text = "Mira K."
            tryVerify(() => Nav.pick("profile:save") !== null, 5000)
            verify(Nav.pick("profile:save").enabled)
            name.text = Backend.profile.name
            tryVerify(() => Nav.pick("profile:save") === null, 5000)
            name.text = "Mira K."
            name.forceActiveFocus()
            keyClick(Qt.Key_Return)
            tryVerify(() => Backend.profile.name === "Mira K.", 5000)
            tryVerify(() => Nav.pick("profile:save") === null, 5000)
        }

        function test_settings_order_shows_the_stored_sorts() {
            make(["kept=1"], 2560, 1440)
            Nav.go("me")
            tryVerify(() => Backend.profile !== null && Backend.profile.fresh === true, 5000)
            tryVerify(() => Nav.pick("sort:spaces:manual") !== null && Nav.pick("sort:spaces:manual").on, 5000)
            verify(!Nav.pick("sort:spaces:smart").on)
            verify(Nav.pick("sort:projects:smart").on)
            mouseClick(Nav.pick("sort:spaces:smart"))
            tryVerify(() => Nav.pick("sort:spaces:smart").on, 5000)
            compare(Backend.profile.sort_spaces, "smart")
        }

        function test_offline_profile_shows_the_last_one_read() {
            make(["kept=1", "offline=1"], 2560, 1440)
            Nav.go("me")
            tryVerify(() => Backend.profile !== null, 5000)
            compare(Backend.profile.fresh, false)
            verify(Nav.pick("profile:kept"))
            verify(!Nav.pick("profile:unread"))
            compare(Nav.pick("profile:name").text, "Mira Okafor")
            compare(Nav.pick("profile:username").text, "mira")
            tryVerify(() => Backend.me.username === "mira" && Backend.me.avatar.length > 0, 5000)
            verify(Nav.pick("sort:spaces:manual").on)
            verify(Nav.pick("sort:projects:smart").on)
            Backend.setSorts({ sort_spaces: "smart" })
            wait(50)
            verify(Nav.pick("sort:spaces:manual").on)
        }

        function test_profile_never_read_says_so_once() {
            make(["offline=1"], 2560, 1440)
            Nav.go("me")
            tryVerify(() => Nav.pick("profile:unread") !== null, 5000)
            compare(Backend.profile, null)
            verify(!Nav.pick("profile:kept"))
        }

        function test_one_username_in_the_header_and_the_field() {
            make([], 2560, 1440)
            Nav.go("me")
            tryVerify(() => Backend.profile !== null, 5000)
            const user = Nav.pick("profile:username")
            user.text = "mira.okafor"
            mouseClick(Nav.pick("profile:save"))
            tryVerify(() => Backend.profile.username === "mira.okafor", 5000)
            tryVerify(() => Backend.me.username === "mira.okafor", 5000)
        }

        Component {
            id: faceComponent
            Avatar { size: 48; name: "Ada Lovelace" }
        }

        function shown(root, name, text) {
            if (!root || !root.visible)
                return null
            if (root.objectName === name && (text === undefined || root.text === text))
                return root
            for (let i = 0; i < root.children.length; ++i) {
                const got = shown(root.children[i], name, text)
                if (got)
                    return got
            }
            return null
        }

        function wordsOf(root, text) {
            if (!root || !root.visible)
                return null
            if (root.text === text && root.font !== undefined)
                return root
            for (let i = 0; i < root.children.length; ++i) {
                const got = wordsOf(root.children[i], text)
                if (got)
                    return got
            }
            return null
        }

        function test_a_space_mark_matches_its_projects_marks_in_the_panel_and_the_strip_data() {
            return [{ tag: "panel open", folded: false }, { tag: "strip", folded: true }]
        }

        function test_a_space_mark_matches_its_projects_marks_in_the_panel_and_the_strip(d) {
            const app = make(["rail=" + (d.folded ? "folded" : "open")], 2560, 1440)
            Backend.setAllSpaces(true)
            tryVerify(() => Backend.allSpaces, 5000)
            let groups = 0
            for (let i = 0; i < Backend.spaces.count; ++i) {
                const space = Backend.spaces.get(i)
                const rows = Backend.frontBySpace[space.slug] || []
                if (!rows.length)
                    continue
                tryVerify(() => Nav.pick("rail:space:" + space.slug) !== null && Nav.pick("rail:" + space.slug + "/" + rows[0].name) !== null, 5000, space.slug)
                waitForItemPolished(app)
                const head = Nav.pick("rail:space:" + space.slug)
                const row = Nav.pick("rail:" + space.slug + "/" + rows[0].name)
                const square = shown(head, "space-chip")
                const mark = shown(row, d.folded ? "circle" : "rail-dot")
                verify(square && mark, space.slug)
                const a = square.mapToItem(app, 0, 0)
                const b = mark.mapToItem(app, 0, 0)
                const where = space.slug + " square " + square.width + "×" + square.height + " at " + a.x + " · mark " + mark.width + "×" + mark.height + " at " + b.x
                verify(Math.abs(square.width - mark.width) <= 0.5 && Math.abs(square.height - mark.height) <= 0.5, where)
                verify(Math.abs(a.x + square.width / 2 - (b.x + mark.width / 2)) <= 0.5, where)
                fuzzyCompare(square.radius, square.width * Theme.spaceCorner, 0.01, "a space mark keeps the corner token")
                fuzzyCompare(mark.radius, mark.width / 2, 0.01, "a project mark is a disc")
                const letters = shown(square, "letter")
                if (d.folded) {
                    verify(letters && letters.text.length > 0, "the strip's space chip shows its initials")
                } else {
                    verify(!letters, "the panel's space square has no initials")
                    const title = wordsOf(head, space.name)
                    const name = wordsOf(row, rows[0].name)
                    verify(title && name, space.slug)
                    verify(Math.abs(title.mapToItem(app, 0, 0).x - name.mapToItem(app, 0, 0).x) <= 0.5, "the heading starts where the project names start")
                }
                ++groups
            }
            verify(groups >= 2, "groups: " + groups)
        }

        function test_an_avatar_shows_a_picture_converted_from_webp() {
            const face = createTemporaryObject(faceComponent, top, { url: Qt.resolvedUrl("faces/face.png").toString() })
            verify(face)
            const image = pictured(face, "avatar-picture").find(c => String(c.source).indexOf("face.png") >= 0)
            verify(image)
            tryCompare(image, "status", Image.Ready, 5000)
            compare(image.sourceSize.width > 0, true)
        }

        function test_project_order_and_archive() {
            make([], 2560, 1440)
            Nav.go("me")
            const first = Backend.projects.get(0).name
            const second = Backend.projects.get(1).name
            mouseClick(Nav.pick("project:down:" + first))
            tryVerify(() => Backend.projects.get(0).name === second && Backend.projects.get(1).name === first, 5000)
            const before = Backend.archived.count
            mouseClick(Nav.pick("project:archive:" + first))
            tryVerify(() => Backend.archived.count === before + 1, 5000)
        }

        function names(m) {
            const out = []
            for (let i = 0; i < m.count; ++i)
                out.push(m.get(i).name)
            return out
        }

        function test_forgotten_projects_fold_in_smart_order_data() {
            return [
                { tag: "wide", w: 2560, h: 1440 },
                { tag: "medium", w: 1032, h: 1376 },
                { tag: "narrow", w: 393, h: 852 }
            ]
        }

        function test_forgotten_projects_fold_in_smart_order(d) {
            make([], d.w, d.h)
            Backend.selectSpace("studio")
            tryVerify(() => Backend.projects.count === 4 && Backend.forgotten.count === 0, 5000)
            Backend.setSorts({ sort_projects: "smart" })
            tryVerify(() => Backend.forgotten.count === 3, 5000)
            compare(names(Backend.projects), ["Studio website"])
            compare(names(Backend.forgotten), ["Print catalog", "Merch shop", "Podcast"])
            compare(names(Backend.archived), ["Old site"])
            if (d.tag === "wide") {
                waitForItemPolished(Nav.pick("rail:forgotten").parent)
                mouseClick(Nav.pick("rail:forgotten"))
                verify(Nav.pick("rail:Print catalog"))
            } else {
                Nav.projectSheet = true
                tryVerify(() => Nav.pick("psheet:forgotten") !== null && Nav.pick("psheet:forgotten").visible, 5000)
                verify(!Nav.pick("psheet:Podcast"))
                waitForItemPolished(Nav.pick("psheet:forgotten").parent)
                mouseClick(Nav.pick("psheet:forgotten"))
                tryVerify(() => Nav.pick("psheet:Podcast") !== null, 5000)
                Nav.projectSheet = false
            }
            Backend.move("FTR-4", "planned", 0)
            tryVerify(() => names(Backend.projects).indexOf("Merch shop") === 0, 5000)
            compare(names(Backend.forgotten), ["Print catalog", "Podcast"])
            Backend.setSorts({ sort_projects: "manual" })
            tryVerify(() => Backend.forgotten.count === 0 && Backend.projects.count === 4, 5000)
            verify(!Nav.pick("rail:forgotten") || !Nav.pick("rail:forgotten").visible)
        }

        function test_forgotten_spaces_fold_in_smart_order() {
            make([], 2560, 1440)
            tryVerify(() => Backend.spaces.count === 3, 5000)
            compare(Object.keys(Backend.quietSpaces).length, 0)
            Backend.setSorts({ sort_spaces: "smart" })
            tryVerify(() => Backend.quietSpaces.lantern === true && !Backend.quietSpaces.juniper && !Backend.quietSpaces.studio, 5000)
            compare(Backend.spaces.get(Backend.spaces.count - 1).slug, "lantern")
            Nav.spaceSheet = true
            verify(!Nav.pick("space:lantern"))
            waitForItemPolished(Nav.pick("space:forgotten").parent)
            mouseClick(Nav.pick("space:forgotten"))
            tryVerify(() => Nav.pick("space:lantern") !== null, 5000)
            verify(Nav.spaceSheet)
            Nav.spaceSheet = false
            Backend.setSorts({ sort_spaces: "manual" })
            tryVerify(() => Object.keys(Backend.quietSpaces).length === 0, 5000)
        }

        function order() {
            const out = []
            for (let i = 0; i < Backend.spaces.count; ++i)
                out.push(Backend.spaces.get(i).slug)
            return out.join(",")
        }

        function dragBy(item, dy) {
            const p = item.mapToItem(top, item.width / 2, item.height / 2)
            mousePress(top, p.x, p.y)
            for (let i = 1; i <= 12; ++i)
                mouseMove(top, p.x, p.y + dy * i / 12, 0, Qt.LeftButton)
            mouseRelease(top, p.x, p.y + dy)
        }

        function test_sorting_spaces_by_hand() {
            make([], 2560, 1440)
            Nav.go("me")
            tryVerify(() => Backend.profile !== null, 5000)
            const first = Backend.spaces.get(0).slug
            const grip = Nav.pick("space:grip:" + first)
            verify(grip)
            compare(grip.Accessible.name, "Drag to reorder")
            grip.forceActiveFocus()
            keyClick(Qt.Key_Down, Qt.AltModifier)
            tryVerify(() => Backend.spaces.get(1).slug === first, 5000)
            compare(Backend.profile.sort_spaces, "manual")
            verify(grip.activeFocus)
            verify(grip.Accessible.description.indexOf("2 of 3") >= 0, grip.Accessible.description)
            keyClick(Qt.Key_Up, Qt.AltModifier)
            tryVerify(() => Backend.spaces.get(0).slug === first, 5000)
        }

        function test_spaces_reorder_by_dragging_the_grip() {
            make([], 2560, 1440)
            Nav.go("me")
            tryVerify(() => Backend.profile !== null, 5000)
            const first = Backend.spaces.get(0).slug
            verify(Nav.pick("space:order-help"))
            verify(!Nav.pick("space:up:" + first))
            verify(!Nav.pick("space:down:" + first))
            const grip = Nav.pick("space:grip:" + first)
            waitForItemPolished(grip.parent.parent)
            dragBy(grip, 56 * 2)
            tryVerify(() => Backend.spaces.get(2).slug === first, 5000, order())
            compare(Backend.profile.sort_spaces, "manual")
            compare(Backend.space, first)
        }

        function test_spaces_grip_hidden_with_one_space() {
            make(["spaces=1"], 2560, 1440)
            Nav.go("me")
            tryVerify(() => Backend.profile !== null && Backend.spaces.count === 1, 5000)
            verify(!Nav.pick("space:grip:" + Backend.spaces.get(0).slug))
            verify(!Nav.pick("space:order-help"))
        }

        function openSwitcher() {
            Nav.spaceSheet = true
            const row = Nav.pick("space:juniper")
            verify(row)
            waitForItemPolished(row.parent)
            wait(50)
        }

        function spaceColour(slug) {
            const badge = findChild(Nav.pick("space:" + slug), "space-chip")
            verify(badge, slug)
            return String(badge.color)
        }

        function test_space_colours_follow_the_profile_and_survive_a_reorder() {
            make(["colours=juniper:3,studio:9,lantern:5"], 1280, 900)
            openSwitcher()
            tryVerify(() => spaceColour("juniper") === String(Theme.spaceAccent(3)), 5000)
            compare(spaceColour("studio"), String(Theme.spaceAccent(9)))
            verify(spaceColour("juniper") !== spaceColour("studio"))
            const before = ["juniper", "studio", "lantern"].map(spaceColour)
            Backend.moveSpace("juniper", 2)
            tryVerify(() => Backend.spaces.get(2).slug === "juniper", 5000, order())
            wait(50)
            compare(["juniper", "studio", "lantern"].map(spaceColour), before)
        }

        function test_switcher_click_still_switches() {
            make([], 1280, 900)
            openSwitcher()
            const before = order()
            mouseClick(Nav.pick("space:studio"))
            tryVerify(() => Backend.space === "studio", 5000)
            verify(!Nav.spaceSheet)
            compare(order(), before)
        }

        function test_switcher_drag_reorders_and_renumbers() {
            make([], 1280, 900)
            openSwitcher()
            compare(findChild(Nav.pick("space:juniper"), "shortcut").text, "w 1")
            dragBy(Nav.pick("space:juniper"), 52 * 2)
            tryVerify(() => Backend.spaces.get(2).slug === "juniper", 5000, order())
            tryVerify(() => findChild(Nav.pick("space:juniper"), "shortcut").text === "w 3", 5000)
            compare(findChild(Nav.pick("space:studio"), "shortcut").text, "w 1")
            verify(Nav.spaceSheet)
            compare(Backend.space, "juniper")
            const row = Nav.pick("space:juniper")
            row.forceActiveFocus()
            keyClick(Qt.Key_Up, Qt.AltModifier)
            tryVerify(() => Backend.spaces.get(1).slug === "juniper", 5000, order())
        }

        function test_switcher_all_spaces_never_moves() {
            make([], 1280, 900)
            openSwitcher()
            const all = Nav.pick("space:*")
            const y = all.mapToItem(top, 0, 0).y
            const before = order()
            dragBy(all, 52 * 2)
            wait(100)
            compare(order(), before)
            compare(all.mapToItem(top, 0, 0).y, y)
        }

        function test_settings_has_no_due_list_and_no_usage_meter() {
            make([], 2560, 1440)
            Nav.go("me")
            tryVerify(() => Backend.profile !== null, 5000)
            verify(!findChild(top, "due"))
            verify(Backend.quota === undefined)
            verify(!Nav.pick("quota:juniper"))
            Nav.go("board")
        }

        function gridCards(item, out) {
            for (const kid of item.children) {
                if (kid.objectName === "grid-card" && kid.visible)
                    out.push(kid)
                else
                    gridCards(kid, out)
            }
            return out
        }

        function test_found_cards_are_the_boards_cards_in_waitings_grid_data() {
            return [
                { tag: "desktop", argv: ["theme=light"], w: 1440, h: 900 },
                { tag: "tablet", argv: ["touch=1", "theme=dark"], w: 1032, h: 1376 },
                { tag: "phone", argv: ["touch=1"], w: 393, h: 852 }
            ]
        }

        function test_found_cards_are_the_boards_cards_in_waitings_grid(d) {
            make(d.argv, d.w, d.h)
            Nav.view = "waiting"
            tryVerify(() => Backend.waiting.count > 1 && findChild(top, "waiting-card"), 5000)
            const box = c => { const p = c.mapToItem(top, 0, 0); return p.x + " " + c.width }
            const like = box(findChild(top, "waiting-card"))
            Nav.view = "search"
            Backend.search("coupon")
            tryVerify(() => Backend.results.count === 2, 5000)
            tryVerify(() => gridCards(top, []).length === 2, 5000)
            const cards = [0, 1].map(i => gridCards(top, []).find(c => c.key === Backend.results.get(i).key))
            compare(box(cards[0]), like, "the first found card sits where Waiting's does")
            for (const c of cards) {
                const want = Backend.results.get(cards.indexOf(c))
                compare(c.height, c.natural + c.apron, c.key + " is as tall as what it holds")
                compare(findChild(c, "grid-lane").text, Backend.laneLabel(want.lane))
                verify(CardShape.lit(want.title, "coupon").toLowerCase().indexOf(">coupon</font>") > 0)
            }
            cards[0].parent.parent.forceActiveFocus()
            verify(cards[0].chosen && !cards[1].chosen)
            keyClick(Qt.Key_J)
            verify(cards[1].chosen && !cards[0].chosen)
            keyClick(Qt.Key_K)
            keyClick(Qt.Key_Return)
            compare(Nav.openKey, cards[0].cardKey)
            Nav.close()
            mouseClick(cards[1])
            compare(Nav.openKey, cards[1].cardKey)
            Nav.close()
            Nav.view = "board"
        }

        function test_lane_tabs_are_short_pills_data() {
            return [
                { tag: "desktop", argv: [], w: 1032, h: 1376, hit: 28 },
                { tag: "touch", argv: ["touch=1"], w: 393, h: 852, hit: 44 }
            ]
        }

        function test_lane_tabs_are_short_pills(d) {
            make(d.argv, d.w, d.h)
            const variant = d.tag === "touch" ? "narrow" : "medium"
            let tab = null
            for (let i = 0; i < 6 && !tab; ++i)
                tab = Nav.pick("lanetab:" + variant + ":" + i)
            verify(tab, "a lane tab")
            compare(tab.height, d.hit)
            compare(tab.background.height, 28)
            compare(tab.background.radius, 8)
            verify(tab.background.width >= 28)
        }

        function test_big_board_virtualizes() {
            make(["cards=3500"], 2560, 1440)
            const list = Nav.pick("lanelist:wide:0")
            verify(list)
            verify(list.count >= 500, list.count)
            let made = 0
            for (const child of list.contentItem.children)
                if (child.visible && child.height > 0)
                    ++made
            verify(made < 60, made)
            verify(!Nav.pick("lanelist:medium:0") && !Nav.pick("lanelist:narrow:0"), "only the wide board is built")
        }

        function test_the_done_chip_counts_the_picked_period_in_short_numbers_and_never_meets_the_picker_data() {
            return [{ tag: "256", w: 256 * 6 + 600 }, { tag: "wide", w: 2560 }]
        }

        function test_the_done_chip_counts_the_picked_period_in_short_numbers_and_never_meets_the_picker(d) {
            make(["cards=7000"], d.w, 1440)
            Backend.setDonePeriod("year")
            tryVerify(() => Backend.laneTotals[5] > 999, 5000)
            const lane = Nav.pick("lane::5") || Nav.pick("lane:wide:5")
            verify(lane)
            const pill = findChild(lane, "lane-count")
            const pick = findChild(lane, "lane-period")
            verify(pill && pick && pick.visible)
            compare(pill.text, Theme.short(Backend.laneTotals[5]))
            verify(/^[0-9.]+K$/.test(pill.text), pill.text)
            compare(String(pill.Accessible.name), String(Backend.laneTotals[5]))
            const a = pill.mapToItem(null, 0, 0)
            const b = pick.mapToItem(null, 0, 0)
            const chooser = findChild(lane, "lane-marks")
            const c = chooser.mapToItem(null, 0, 0)
            verify(chooser.visible && a.x + pill.width + 4 <= c.x, "the chip ends " + (a.x + pill.width) + ", the mark filter starts " + c.x)
            verify(a.y + pill.height <= b.y && c.y + chooser.height <= b.y + 0.5, "the picker is under the heading, " + b.y)
            verify(b.x + pick.width <= lane.mapToItem(null, lane.width, 0).x, "the picker stays inside its lane")
            Backend.setDonePeriod("week")
        }

        function test_start_on_all_spaces_with_many_done_cards_keeps_the_ui_thread_free() {
            wait(0)
            Nav.composing = false
            Nav.sheet = ""
            Nav.view = "board"
            beat.restart()
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "cards=12000", "p99://board?all=1"], width: 2560, height: 1440 })
            verify(app)
            beat.last = 0
            beat.worst = 0
            tryVerify(() => Backend.ready && app.started && Backend.allSpaces && Backend.lanes[0].count > 0, 5000)
            tryVerify(() => Backend.laneTotals[5] === Backend.lanes[5].count, 5000)
            wait(100)
            beat.stop()
            verify(beat.worst < 800, "the start held the UI thread " + beat.worst + " ms")
        }

        function reach(name) {
            const item = Nav.pick(name)
            verify(item, name)
            let f = item.parent
            while (f && !(f.contentItem && f.contentHeight !== undefined && f.contentY !== undefined && f.interactive))
                f = f.parent
            if (f) {
                const y = item.mapToItem(f.contentItem, 0, 0).y
                f.contentY = Math.max(0, Math.min(y - 60, f.contentHeight - f.height))
            }
            wait(0)
            waitForItemPolished(item.parent)
            waitForItemPolished(item)
            return Nav.pick(name)
        }

        function texts(item, out) {
            if (!item)
                return out
            if (item.visible && item.text !== undefined && typeof item.text === "string")
                out.push(item.text)
            for (const c of item.children || [])
                texts(c, out)
            if (item.contentItem && item.contentItem !== item)
                texts(item.contentItem, out)
            return out
        }

        function test_people_owner_invites_and_manages_data() {
            return [
                { tag: "wide", w: 2560, h: 1440 },
                { tag: "medium", w: 1032, h: 1376 },
                { tag: "narrow", w: 393, h: 852 }
            ]
        }

        function test_people_owner_invites_and_manages(d) {
            Nav.peopleSheet = false
            const app = make([], d.w, d.h)
            Nav.spaceSheet = true
            mouseClick(reach("space:people"))
            tryVerify(() => Nav.peopleSheet && !Nav.spaceSheet, 5000)
            tryVerify(() => Backend.codes.length === 8, 5000)
            verify(Nav.pick("people:member:mira"))
            verify(Nav.pick("people:pending:Grace Hopper"))
            verify(!Nav.pick("people:pending:Ada Lovelace"))
            if (d.tag === "narrow") {
                const panel = Nav.pick("people:sheet")
                compare(panel.width, app.width)
            }
            Nav.peopleSheetChanged.connect(() => console.log("PS " + Nav.peopleSheet + " " + new Error().stack.split("\n").slice(0, 4).join(" | ")))
            mouseClick(reach("people:invite"))
            tryVerify(() => Nav.pick("people:name") !== null, 5000)
            Nav.pick("people:name").text = "Mary Somerville"
            Nav.pick("people:email").text = "mary@example.com"
            mouseClick(reach("people:role:viewer"))

            mouseClick(reach("people:scope:Storefront"))
            reach("people:send").clicked()
            tryVerify(() => Backend.codes.some(c => c.email === "mary@example.com" && c.state === "pending" && c.role === "viewer" && c.projects && c.projects[0] === "Storefront"), 5000)
            verify(!Nav.pick("people:handover"))
            verify(!Nav.pick("people:link"))
            mouseClick(reach("people:member:lena.b"))
            mouseClick(reach("people:setrole:viewer"))
            tryVerify(() => Backend.codes.find(c => c.username === "lena.b").role === "viewer", 5000)
            reach("people:revoke").clicked()
            reach("people:confirm").clicked()
            tryVerify(() => Backend.codes.find(c => c.username === "lena.b").state === "revoked", 5000)
            tryVerify(() => !Nav.pick("people:member:lena.b"), 5000)
            mouseClick(reach("people:pending:Grace Hopper"))
            reach("people:delete").clicked()
            reach("people:keep").clicked()
            verify(Backend.codes.some(c => c.name === "Grace Hopper"))
            reach("people:delete").clicked()
            reach("people:confirm").clicked()
            tryVerify(() => !Backend.codes.some(c => c.name === "Grace Hopper"), 5000)
            mouseClick(reach("people:pending:Mary Somerville"))
            reach("people:resend").clicked()
            tryVerify(() => Backend.codes.filter(c => c.email === "mary@example.com" && c.state === "pending").length === 1 && Backend.codes.some(c => c.email === "mary@example.com" && c.state === "revoked"), 5000)
            Nav.peopleSheet = false
        }

        function test_people_link_only_behind_show_link_when_no_mail_went() {
            Nav.peopleSheet = false
            make([], 1032, 1376)
            Backend.selectSpace("studio")
            Nav.peopleSpace = "studio"
            Nav.peopleSheet = true
            tryVerify(() => Backend.codesSpace === "studio" && Backend.codes.length > 0, 5000)
            Nav.peopleSheetChanged.connect(() => console.log("PS " + Nav.peopleSheet + " " + new Error().stack.split("\n").slice(0, 4).join(" | ")))
            mouseClick(reach("people:invite"))
            Nav.pick("people:name").text = "Grace Hopper"
            Nav.pick("people:email").text = "grace.h@example.com"
            reach("people:send").clicked()
            tryVerify(() => Nav.pick("people:handover") !== null, 5000)
            verify(!Nav.pick("people:link"))
            verify(texts(Nav.pick("people:sheet"), []).every(t => t.indexOf("fixture-link") < 0))
            reach("people:showlink").clicked()
            tryVerify(() => Nav.pick("people:link") !== null, 5000)
            verify(Nav.pick("people:link").text.indexOf("fixture-link") > 0)
            Nav.peopleSheet = false
        }

        function test_people_read_only_for_others() {
            Nav.peopleSheet = false
            make(["viewer=1"], 1032, 1376)
            Nav.peopleSpace = "juniper"
            Nav.peopleSheet = true
            tryVerify(() => Nav.pick("people:member:tomas.r") !== null, 5000)
            verify(!Nav.pick("people:invite"))
            compare(Backend.codes.length, 0)
            mouseClick(Nav.pick("people:member:tomas.r"))
            wait(0)
            verify(!Nav.pick("people:revoke") && !Nav.pick("people:relink"))
            Nav.peopleSheet = false
        }

        function test_new_project_by_role_data() {
            return [
                { tag: "phone-editor", w: 393, h: 852, role: "editor", entry: "psheet:newproject" },
                { tag: "tablet-editor", w: 1032, h: 1376, role: "editor", entry: "rail:newproject" },
                { tag: "desktop-editor", w: 1440, h: 900, role: "editor", entry: "rail:newproject" },
                { tag: "phone-viewer", w: 393, h: 852, role: "viewer", entry: "psheet:newproject" },
                { tag: "tablet-viewer", w: 1032, h: 1376, role: "viewer", entry: "rail:newproject" },
                { tag: "desktop-viewer", w: 1440, h: 900, role: "viewer", entry: "rail:newproject" }
            ]
        }

        function test_new_project_by_role(d) {
            Nav.projectSheet = false
            const app = make(["role=" + d.role], d.w, d.h)
            tryVerify(() => Backend.myRole("juniper") === d.role, 5000)
            if (Nav.cls === "narrow") {
                Nav.projectSheet = true
                tryVerify(() => Nav.pick("psheet:all") !== null, 5000)
                let was = -1
                tryVerify(() => { const y = Nav.pick("psheet:all").mapToItem(app, 0, 0).y; const still = y === was; was = y; return still }, 5000)
            }
            if (d.role === "viewer") {
                verify(!Backend.canAddProject())
                wait(50)
                verify(!Nav.pick(d.entry), d.entry + " is offered to a Viewer")
                Nav.projectSheet = false
                app.forceActiveFocus()
                keyClick(Qt.Key_P, Qt.ShiftModifier)
                wait(0)
                compare(Nav.sheet, "")
                return
            }
            tryVerify(() => Backend.canAddProject(), 5000)
            tryVerify(() => Nav.pick(d.entry) !== null, 5000)
            mouseClick(reach(d.entry))
            tryCompare(Nav, "sheet", "project")
            compare(Nav.projectSheet, false)
            const name = Nav.pick("project:name")
            verify(name)
            tryVerify(() => name.activeFocus, 5000)
            verify(!Nav.pick("project:add").enabled)
            for (const ch of "Mobile web")
                keyClick(ch)
            compare(name.text, "Mobile web")
            verify(Nav.pick("project:add").enabled)
            keyClick(Qt.Key_Return)
            tryCompare(Nav, "sheet", "", 5000)
            tryCompare(Backend, "project", "Mobile web", 5000)
            tryVerify(() => Backend.projectInfo("Mobile web") !== null, 5000)
            Nav.sheet = "project"
            tryVerify(() => Nav.pick("project:name") !== null, 5000)
            Nav.pick("project:name").text = "mobile WEB"
            mouseClick(Nav.pick("project:add"))
            tryVerify(() => Nav.pick("project:said") !== null, 5000)
            compare(Nav.pick("project:said").text, "A project called mobile WEB exists.")
            compare(Nav.sheet, "project")
            mouseClick(Nav.pick("project:cancel"))
            tryCompare(Nav, "sheet", "")
            if (Nav.cls !== "wide")
                return
            app.forceActiveFocus()
            keyClick(Qt.Key_P, Qt.ShiftModifier)
            tryCompare(Nav, "sheet", "project")
            tryVerify(() => Nav.pick("project:name") && Nav.pick("project:name").activeFocus, 5000)
            keyClick(Qt.Key_Escape)
            tryCompare(Nav, "sheet", "")
            let said = ""
            const heard = m => said = m
            Backend.failed.connect(heard)
            Backend.archiveProject("Storefront", true)
            tryVerify(() => said.length > 0, 5000)
            Backend.failed.disconnect(heard)
            compare(said, "Only an Owner can do this.")
            verify(!Backend.isArchived("Storefront"))
        }

        function test_new_space_from_the_app_data() {
            return [
                { tag: "wide", w: 2560, h: 1440 },
                { tag: "narrow", w: 393, h: 852 }
            ]
        }

        function test_new_space_from_the_app(d) {
            make([], d.w, d.h)
            Nav.spaceSheet = true
            tryVerify(() => Nav.pick("space:new") !== null, 5000)
            mouseClick(reach("space:new"))
            tryCompare(Nav, "view", "newspace")
            for (const p of Backend.setupPermissions)
                verify(Nav.pick("newspace:permission:" + p[0]), p[0])
            compare(Backend.setupPermissions.length, 5)
            const token = Nav.pick("newspace:token")
            compare(token.echoMode, TextInput.Password)
            token.text = "bad-token"
            reach("newspace:next").clicked()
            Nav.pick("newspace:name").text = "Lantern Two"
            compare(Nav.pick("newspace:slug").text, "lantern-two")
            compare(Nav.pick("newspace:person").text, "Mira Okafor")
            compare(Nav.pick("newspace:email").text, "mira@example.com")
            reach("newspace:create").clicked()
            tryVerify(() => Nav.pick("newspace:error") !== null && Nav.pick("newspace:token") !== null, 5000)
            verify(Nav.pick("newspace:error").text.indexOf("doesn't know this token") >= 0)
            compare(Nav.pick("newspace:token").text, "")
            Nav.pick("newspace:token").text = "fixture-cloudflare-token"
            reach("newspace:next").clicked()
            Nav.pick("newspace:name").text = "Taken"
            reach("newspace:create").clicked()
            tryVerify(() => Nav.pick("newspace:error") !== null && Nav.pick("newspace:name") !== null, 5000)
            verify(Nav.pick("newspace:error").text.indexOf("Pick another name") >= 0)
            Nav.pick("newspace:name").text = "Lantern Two"
            reach("newspace:create").clicked()
            tryVerify(() => Nav.pick("newspace:open") !== null, 5000)
            for (const s of ["token", "account", "database", "migrations", "files", "worker", "sign-in"])
                verify(Nav.pick("newspace:step:" + s), s)
            tryVerify(() => Backend.spaceInfo("lantern-two") !== null && Backend.space === "lantern-two", 5000)
            tryVerify(() => Backend.isOwner("lantern-two"), 5000)
            verify(texts(Nav.pick("newspace:page"), []).every(t => t.indexOf("fixture-cloudflare-token") < 0))
            Nav.go("board")
        }

        function waitingKeys() {
            const out = []
            for (let i = 0; i < Backend.waiting.count; ++i)
                out.push(Backend.waiting.get(i).cardKey)
            return out
        }

        function waitingRow(key) {
            const at = waitingKeys().indexOf(key)
            return at < 0 ? null : Backend.waiting.get(at)
        }

        function openWaiting(w, h) {
            const app = make([], w, h)
            Nav.go("waiting")
            tryVerify(() => Nav.pick("waiting:row:ASK-8") !== null && Nav.pick("waiting:row:BUG-24") !== null, 5000)
            return app
        }

        function swipeRow(key, dx, dy, fromX) {
            const list = Nav.pick("waiting:list")
            list.positionViewAtIndex(waitingKeys().indexOf(key), GridView.Center)
            wait(0)
            const row = Nav.pick("waiting:row:" + key)
            verify(row, key)
            waitForItemPolished(row)
            const p = row.mapToItem(top, fromX === undefined ? row.width / 2 : fromX, row.height / 2)
            const t = touchEvent(top)
            t.press(0, top, p.x, p.y).commit()
            for (let i = 1; i <= 12; ++i) {
                t.move(0, top, p.x + dx * i / 12, p.y + (dy || 0) * i / 12).commit()
                wait(5)
            }
            t.release(0, top, p.x + dx, p.y + (dy || 0)).commit()
            wait(0)
            return row
        }

        function test_waiting_pinned_rows_come_first_with_a_pin_mark_and_offer_no_seen() {
            openWaiting(393, 852)
            compare(Backend.waiting.get(0).cardKey, "TSK-41")
            verify(Backend.waiting.get(0).pinned)
            verify(Nav.pick("pinned:TSK-41"))
            verify(!Nav.pick("pinned:ASK-8"))
            const row = swipeRow("TSK-41", 220)
            compare(row.offset, 0)
            verify(waitingRow("TSK-41") !== null)
        }

        function undo() {
            const action = Nav.pick("toast:action")
            waitForItemPolished(action.parent)
            mouseClick(action)
        }

        function test_waiting_swipe_right_is_seen_and_undo_brings_it_back() {
            openWaiting(393, 852)
            swipeRow("ASK-8", 220)
            tryVerify(() => waitingRow("ASK-8") === null, 5000, waitingKeys().join(","))
            tryVerify(() => Nav.pick("toast:action") !== null, 5000)
            verify(texts(Nav.pick("toast:action").parent, []).join(" ").indexOf("Seen ·") >= 0)
            undo()
            tryVerify(() => waitingRow("ASK-8") !== null, 5000, waitingKeys().join(","))
        }

        function test_waiting_seen_works_on_validating_due_and_ask_rows_too() {
            openWaiting(393, 852)
            for (const key of ["FTR-14", "BUG-12", "FTR-17"]) {
                swipeRow(key, 220)
                tryVerify(() => waitingRow(key) === null, 5000, key + " " + waitingKeys().join(","))
            }
            tryVerify(() => Nav.pick("toast:action") !== null, 5000)
            undo()
            tryVerify(() => waitingRow("FTR-17") !== null, 5000, waitingKeys().join(","))
        }

        function test_waiting_swipe_left_pins_after_the_older_pin_and_again_unpins() {
            openWaiting(393, 852)
            swipeRow("BUG-24", -220)
            tryVerify(() => waitingKeys().indexOf("BUG-24") === 1 && waitingRow("BUG-24").pinned, 5000, waitingKeys().join(","))
            compare(waitingKeys()[0], "TSK-41")
            tryVerify(() => Nav.pick("pinned:BUG-24") !== null, 5000)
            swipeRow("BUG-24", -220)
            tryVerify(() => !waitingRow("BUG-24").pinned && waitingKeys().indexOf("BUG-24") > 1, 5000, waitingKeys().join(","))
            Backend.pin("juniper", "TSK-4", true)
            tryVerify(() => waitingRow("TSK-4") !== null && waitingRow("TSK-4").reason === "pinned", 5000, waitingKeys().join(","))
            tryVerify(() => Nav.pick("waiting:row:TSK-4") !== null, 5000)
            swipeRow("TSK-4", -220)
            tryVerify(() => waitingRow("TSK-4") === null, 5000, "a card pinned for no other reason leaves once unpinned")
        }

        function test_waiting_short_swipe_springs_back_and_a_vertical_or_edge_drag_does_not_swipe() {
            openWaiting(393, 852)
            const row = swipeRow("ASK-8", 30)
            tryVerify(() => row.offset === 0, 5000, String(row.offset))
            verify(waitingRow("ASK-8") !== null)
            swipeRow("ASK-8", 12, 160)
            compare(row.offset, 0)
            verify(waitingRow("ASK-8") !== null)
            swipeRow("ASK-8", 240, 0, 6 - row.mapToItem(top, 0, 0).x)
            compare(row.offset, 0)
            verify(waitingRow("ASK-8") !== null)
        }

        function test_waiting_a_tap_on_the_revealed_block_commits() {
            openWaiting(393, 852)
            const row = swipeRow("ASK-8", 55)
            tryVerify(() => row.offset === row.block, 5000, row.offset + " " + row.block)
            mouseClick(Nav.pick("swipe:seen:ASK-8"))
            tryVerify(() => waitingRow("ASK-8") === null, 5000)
            const pin = swipeRow("BUG-24", -55)
            tryVerify(() => pin.offset === -pin.block, 5000, String(pin.offset))
            mouseClick(Nav.pick("swipe:pin:BUG-24"))
            tryVerify(() => waitingRow("BUG-24") !== null && waitingRow("BUG-24").pinned, 5000)
        }

        function test_waiting_desktop_hover_buttons_and_keys() {
            Theme.touch = false
            const app = openWaiting(2560, 1440)
            Nav.pick("waiting:list").positionViewAtIndex(waitingKeys().indexOf("ASK-8"), GridView.Center)
            wait(0)
            const line = Nav.pick("waiting:row:ASK-8")
            mouseMove(top, 1, 1)
            mouseMove(line, line.width / 2, line.height / 2)
            mouseMove(line, line.width / 2 + 4, line.height / 2)
            tryVerify(() => Nav.pick("pin:ASK-8") !== null, 5000)
            mouseClick(Nav.pick("wait:ASK-8:seen"))
            tryVerify(() => waitingRow("ASK-8") === null, 5000)
            mouseMove(top, 1, 1)
            app.forceActiveFocus()
            keyClick(Qt.Key_U)
            tryVerify(() => waitingRow("ASK-8") !== null, 5000, "u takes the last seen back")
            const at = waitingKeys().indexOf("BUG-24")
            for (let i = 0; i <= at; ++i)
                keyClick(Qt.Key_J)
            tryVerify(() => Nav.pick("pin:BUG-24") !== null, 5000, "the chosen row shows its actions")
            keyClick("P", Qt.ShiftModifier)
            tryVerify(() => waitingRow("BUG-24").pinned && waitingKeys().indexOf("BUG-24") === 1, 5000, waitingKeys().join(","))
            verify(!Nav.projectSheet)
            const q = waitingKeys().indexOf("ASK-8")
            for (let i = 0; i < 20; ++i)
                keyClick(Qt.Key_K)
            for (let i = 0; i < q; ++i)
                keyClick(Qt.Key_J)
            keyClick(Qt.Key_E)
            tryVerify(() => waitingRow("ASK-8") === null, 5000, waitingKeys().join(","))
        }

        function test_reader_asks_read_only_and_open_whole() {
            make([], 2560, 1440)
            Nav.go("waiting")
            tryVerify(() => Nav.pick("ask:FTR-17") !== null, 5000)
            Nav.ask("ask", "juniper/FTR-17")
            tryVerify(() => Nav.pick("ask:text") !== null, 5000)
            verify(Nav.pick("ask:text").text.indexOf("pay-later") > 0)
            verify(!Nav.pick("ask:go:FTR-17") && !Nav.pick("ask:no:FTR-17") && !Nav.pick("ask:note:FTR-17"))
            Nav.sheet = ""
        }

        function test_reader_state_on_tiles_and_in_the_drawer() {
            make([], 2560, 1440)
            tryVerify(() => Backend.handlingOf("juniper", "BUG-26") !== null, 5000)
            const shown = []
            const walk = item => {
                if (!item)
                    return
                if (item.objectName === "handling" && item.visible && item.width > 0)
                    shown.push(item.mode + ":" + item.waitingOn)
                for (const c of item.children || [])
                    walk(c)
            }
            walk(top)
            verify(shown.indexOf("working:") >= 0, JSON.stringify(shown))
            verify(shown.indexOf("waiting:noor") >= 0, JSON.stringify(shown))
            Nav.open("BUG-26", "juniper")
            tryVerify(() => Backend.card && Backend.card.key === "BUG-26", 5000)
            const inDrawer = []
            const find = item => {
                if (!item)
                    return
                if (item.objectName === "handling" && item.visible && item.textSize === Theme.small + 1)
                    inDrawer.push(item.mode)
                for (const c of item.children || [])
                    find(c)
            }
            tryVerify(() => { inDrawer.length = 0; find(top); return inDrawer.indexOf("working") >= 0 }, 5000)
            Nav.close()
        }

        function test_what_your_agents_did_opens_from_settings_and_a_card_from_it() {
            make([], 1032, 1376)
            Nav.go("me")
            mouseClick(reach("settings:agents"))
            tryCompare(Nav, "view", "agents")
            tryVerify(() => Backend.agentLog.length === 5, 5000)
            compare(Backend.agentLog[0].key, "BUG-26")
            mouseClick(reach("agents:since:30d"))
            compare(Backend.agentSince, "30d")
            mouseClick(reach("agents:entry:0"))
            tryVerify(() => Backend.card && Backend.card.key === "BUG-26", 5000)
            Nav.close()
        }


        function test_new_space_is_absent_on_phones_and_tablets() {
            make(["os=phone"], 393, 852)
            verify(!Backend.desktop)
            Nav.spaceSheet = true
            tryVerify(() => Nav.pick("space:people") !== null, 5000)
            verify(!Nav.pick("space:new"))
            Nav.spaceSheet = false
            Nav.go("me")
            tryVerify(() => Nav.pick("settings:join") !== null, 5000)
            verify(!Nav.pick("settings:newspace"))
            Nav.go("newspace")
            wait(0)
            verify(!Nav.pick("newspace:page"))
            Nav.go("board")
        }

        function test_no_space_says_how_to_get_one_data() {
            return [
                { tag: "desktop", os: "desktop", words: "on your Cloudflare account", button: true },
                { tag: "phone", os: "phone", words: "on your computer first, then sign in here", button: false }
            ]
        }

        function test_no_space_says_how_to_get_one(d) {
            Nav.view = "board"
            wait(0)
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "door=1", "os=" + d.os], width: 1032, height: 900 })
            tryVerify(() => Backend.ready && app.started, 5000)
            tryCompare(Nav, "view", "door")
            const said = Nav.pick("door:nospace")
            verify(said)
            verify(said.text.indexOf(d.words) > 0, said.text)
            compare(Nav.pick("door:newspace") !== null, d.button)
            Backend.desktop = true
        }

        function test_a_space_left_connecting_says_why_once_the_core_gives_up_waiting() {
            const app = make([], 2560, 1440)
            const slug = Backend.space
            Backend.heard(JSON.stringify({ event: "sync", space: slug, state: { state: "connecting" } }))
            tryVerify(() => Backend.syncing, 5000)
            compare(Nav.pick("banner"), null)
            const why = "no answer from p99.example.com in 20 s; still trying; the sync process: no sync process runs"
            Backend.heard(JSON.stringify({ event: "sync", space: slug, state: { state: "offline", reason: why, back_at: null } }))
            tryVerify(() => Backend.offline && !Backend.syncing, 5000)
            compare(Backend.offlineReason, why)
            Nav.sayingSync()
            tryVerify(() => Nav.pick("banner") !== null && texts(Nav.pick("banner"), []).some(t => t.indexOf("Offline. No answer from p99.example.com in 20 s. Still trying. The sync process: no sync process runs.") === 0), 5000)
            Backend.heard(JSON.stringify({ event: "sync", space: slug, state: { state: "polling" } }))
            tryVerify(() => !Backend.offline && !Backend.syncing, 5000)
        }

        function test_a_notice_click_opens_its_card() {
            make([], 2560, 1440)
            Backend.heard(JSON.stringify({ event: "notice", space: "juniper", key: "ASK-9", project: "Storefront", kind: "mention", title: "Should gift cards show?", body: "Noor mentioned you on ASK-9" }))
            Backend.heard(JSON.stringify({ event: "open-card", space: "juniper", key: "ASK-9" }))
            tryVerify(() => Backend.card && Backend.card.key === "ASK-9", 5000)
            Backend.heard(JSON.stringify({ event: "update-failed", why: "The signature did not match." }))
            compare(Backend.updateError, "The signature did not match.")
            Nav.close()
        }
    
        function bottomOf(item, app) {
            return item.mapToItem(app, 0, item.height).y
        }

        function test_the_keyboard_is_measured_in_the_units_it_comes_in() {
            compare(Nav.overlap(null, 852, 393, 3), 0)
            compare(Nav.overlap(Qt.rect(0, 516, 393, 336), 852, 393, 3), 336)
            compare(Nav.overlap(Qt.rect(0, 1419, 1081, 924), 852, 393, 2.75), 336)
            compare(Nav.overlap(Qt.rect(0, 516, 393, 336), 516, 393, 3), 0)
            compare(Nav.overlap(Qt.rect(0, 852, 393, 336), 852, 393, 3), 0)
        }

        function test_a_focused_field_stays_just_above_the_keyboard_data() {
            return [
                { tag: "comment", w: 393, h: 852, what: "detail:reply", card: true },
                { tag: "comment-tablet", w: 1210, h: 834, what: "detail:reply", card: true },
                { tag: "email", w: 393, h: 852, what: "door:email", door: true },
                { tag: "email-landscape", w: 1210, h: 834, what: "door:email", door: true },
                { tag: "search", w: 393, h: 852, what: "search:field", view: "search" }
            ]
        }

        function test_a_focused_field_stays_just_above_the_keyboard(d) {
            const app = make(["safe=59,0,34,0"], d.w, d.h)
            if (d.card) {
                Nav.open("BUG-12", "juniper")
                settled(app)
            }
            if (d.door) {
                Nav.view = "door"
                findChild(app, "door").go("start")
            }
            if (d.view)
                Nav.view = d.view
            tryVerify(() => Nav.pick(d.what) !== null, 5000, d.what)
            const field = Nav.pick(d.what)
            const box = d.card ? field.frame : field
            const head = Nav.pick(d.card ? "detail:more" : d.door ? "door:email" : "search:field")
            const headAt = head.mapToItem(app, 0, 0).y
            field.forceActiveFocus()
            const cover = d.w > 1000 ? 428 : 336
            Nav.keyboardRect = Qt.rect(0, d.h - cover, d.w, cover)
            tryVerify(() => bottomOf(box, app) <= d.h - cover, 5000, "the field clears the keyboard")
            verify(bottomOf(box, app) > d.h - cover - (d.card ? 40 : 520), "the field sits near the keyboard")
            verify(field.mapToItem(app, 0, 0).y >= Nav.safeTop, "the field stays below the status bar")
            if (!d.door)
                compare(head.mapToItem(app, 0, 0).y, headAt, "the rest keeps its place")
            Nav.keyboardRect = Qt.rect(0, d.h, d.w, cover)
            tryVerify(() => Nav.keyboard === 0, 5000)
            Nav.close()
        }

        function test_no_tap_reaches_the_tabs_under_an_open_card() {
            const app = make(["safe=59,0,34,0"], 393, 852)
            Nav.open("BUG-12", "juniper")
            settled(app)
            for (const x of [30, 120, 200, 300, 380])
                mouseClick(app, x, 852 - 6)
            compare(Nav.view, "board")
            compare(Nav.openKey, "BUG-12")
            Nav.close()
        }

        function test_the_keyboard_closes_when_the_card_or_the_screen_changes() {
            const app = make([], 393, 852)
            Nav.open("BUG-12", "juniper")
            settled(app)
            tryVerify(() => Nav.pick("detail:reply") !== null, 5000)
            const reply = Nav.pick("detail:reply")
            reply.forceActiveFocus()
            verify(reply.activeFocus)
            Nav.close()
            verify(!reply.activeFocus)
            Nav.view = "search"
            const field = Nav.pick("search:field")
            field.forceActiveFocus()
            verify(field.activeFocus)
            Nav.view = "board"
            verify(!field.activeFocus)
        }

        function test_long_settings_lines_wrap_instead_of_clipping() {
            make([], 393, 852)
            Nav.view = "me"
            const toggle = Nav.pick("settings:notifications")
            verify(toggle)
            tryVerify(() => toggle.label.lineCount > 1, 5000)
            verify(!toggle.label.truncated)
            verify(toggle.parent.height >= toggle.contentItem.implicitHeight)
            const account = findChild(toggle.Window.contentItem, "settings:account")
            verify(account)
            verify(!account.truncated)
            Nav.view = "board"
        }

        function test_the_licences_page_shows_the_shipped_notices() {
            const app = make([], 393, 852)
            Nav.view = "me"
            tryVerify(() => Nav.pick("settings:licences") !== null, 5000)
            Nav.go("licences")
            const notices = findChild(app, "licences:notices")
            const lgpl = findChild(app, "licences:lgpl")
            const gpl = findChild(app, "licences:gpl")
            verify(notices && lgpl && gpl)
            tryVerify(() => notices.text.indexOf("Qt 6") >= 0, 5000, "the notices name Qt")
            tryVerify(() => lgpl.text.indexOf("GNU LESSER GENERAL PUBLIC LICENSE") === 0, 5000)
            tryVerify(() => gpl.text.indexOf("GNU GENERAL PUBLIC LICENSE") >= 0, 5000)
            verify(notices.width <= 393)
            keyClick(Qt.Key_Escape)
            compare(Nav.view, "me")
            Nav.view = "board"
        }
    
        function test_no_popup_opens_as_a_window_on_a_phone_or_tablet_data() {
            return [
                { tag: "phone", w: 393, h: 852, args: ["touch=1", "os=phone"] },
                { tag: "tablet", w: 1210, h: 834, args: ["touch=1"] }
            ]
        }

        function test_no_popup_opens_as_a_window_on_a_phone_or_tablet(d) {
            const app = make(d.args, d.w, d.h)
            Nav.open("BUG-12", "juniper")
            settled(app)
            tryVerify(() => Nav.pick("detail:reply") !== null && Nav.pick("detail:lane") !== null, 5000)
            const reply = Nav.pick("detail:reply")
            tryVerify(() => reply.editMenu !== null, 5000, "the comment box has its edit menu")
            compare(reply.editMenu.popupType, Popup.Item, "the comment box's edit menu opens inside the window")
            compare(Nav.pick("detail:lane").popup.popupType, Popup.Item, "the lane drop-down opens inside the window")
            Nav.close()
            const which = d.tag === "phone" ? "search:field" : "top:search"
            if (d.tag === "phone")
                Nav.view = "search"
            tryVerify(() => Nav.pick(which) !== null, 5000)
            const field = Nav.pick(which)
            tryVerify(() => field.editMenu !== null, 5000, "the search field has its edit menu")
            compare(field.editMenu.popupType, Popup.Item, "the search field's edit menu opens inside the window")
            Nav.view = "me"
            tryVerify(() => findChild(app, "profile:pictureMenu") !== null, 5000)
            compare(findChild(app, "profile:pictureMenu").popupType, Popup.Item, "the picture menu opens inside the window")
            compare(tipProbe.tip.popupType, Popup.Item, "the shared tooltip opens inside the window")
            Nav.view = "board"
        }

        function test_no_qml_file_asks_for_a_window_popup() {
            const read = path => {
                const r = new XMLHttpRequest()
                r.open("GET", Qt.resolvedUrl(path), false)
                r.send()
                return r.responseText
            }
            const files = read("../qml/P99/qmldir").split("\n").map(l => l.trim().split(/\s+/)).filter(w => w.length === 3 && /\.qml$/.test(w[2])).map(w => w[2])
            verify(files.length > 20, "qmldir lists the views")
            const opens = /\b(Popup|Menu|ComboBox|Combo|Drawer|Dialog|ContextMenu|TextField|TextArea)\s*\{/
            for (const f of files) {
                const text = read("../qml/P99/" + f)
                verify(text.length > 0, f)
                verify(!/Popup\.(Window|Native)/.test(text), f + " asks for a window popup")
                if (/^\s*(ComboBox|TextField|TextArea|Popup|Menu|Drawer|Dialog)\s*\{/m.test(text) && opens.test(text))
                    verify(/Popup\.Item/.test(text), f + " declares a popup without Popup.Item")
            }
        }
    }
}
