import QtQuick
import QtTest
import QtQuick.Controls.Basic
import P99

Item {
    id: top
    width: 1280
    height: 900

    Component { id: appComponent; App {} }

    TestCase {
        name: "Opening"
        when: windowShown

        SignalSpy { id: told; target: Backend; signalName: "failed" }

        readonly property var phone: ({ w: 393, h: 852, touch: "1" })
        readonly property var wide: ({ w: 1280, h: 800, touch: "0" })

        function init() {
            Theme.still = true
        }

        function cleanup() {
            Theme.still = true
            Theme.touch = false
            Nav.close()
            Backend.search("")
        }

        function open(size, argv) {
            Nav.view = "board"
            Nav.close()
            return createTemporaryObject(appComponent, top, { argv: ["--demo", "touch=" + size.touch].concat(argv || []), width: size.w, height: size.h })
        }

        function every(item, name, out) {
            for (const c of item.children) {
                if (c.objectName === name && c.visible)
                    out.push(c)
                every(c, name, out)
            }
            return out
        }

        function sizes() {
            return [Object.assign({ tag: "phone" }, phone), Object.assign({ tag: "wide" }, wide)]
        }

        function test_no_lane_says_it_is_empty_while_the_board_is_still_being_read_data() { return sizes() }

        function test_no_lane_says_it_is_empty_while_the_board_is_still_being_read(d) {
            const app = open(d, ["empty=in-progress"])
            Backend.impl.held = ["board", "boardAll", "done"]
            tryVerify(() => Backend.ready, 5000)
            tryVerify(() => Backend.impl.withheld.some(c => c.what === "board"), 5000)
            wait(200)
            const words = every(app, "", []).filter(c => typeof c.text === "string" && /^No cards|· 0 open/.test(c.text) && c.opacity > 0)
            compare(words.map(c => c.text), [], "nothing calls a board empty before it was read")
            Backend.impl.release()
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 5000)
            if (d.tag === "phone") {
                Nav.page = 2
                tryVerify(() => { const l = Nav.pick("lane:narrow:2"); return l && l.ribbon && l.shown === 0 }, 5000, "an answer with no card makes the lane a thin strip")
            }
        }

        function test_the_board_last_open_is_asked_before_anything_of_another_space() {
            open(phone, ["last=p99://board?space=lantern", "spaces=3"])
            Backend.impl.held = ["board", "projects", "projectActivity", "people", "waiting", "done"]
            tryVerify(() => Backend.impl.withheld.length > 0, 5000)
            const first = Backend.impl.withheld[0]
            compare(first.what, "board", "the first thing asked once the spaces are known")
            compare(JSON.parse(first.json).space, "lantern")
            Backend.impl.release()
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 5000)
        }

        function test_the_kept_cards_stand_before_the_app_gives_its_first_frame_data() { return sizes() }

        function test_the_kept_cards_stand_before_the_app_gives_its_first_frame(d) {
            const app = open(d, ["instant=1", "last=p99://board?space=lantern"])
            verify(app.started, "the page is made in the same breath as the app")
            compare(Backend.space, "lantern")
            verify(Backend.boardKnown)
            verify(Backend.lanes.some(m => m.count > 0), "the kept cards are there at once")
            compare(Backend.boardHolds, false)
            verify(!Backend.impl.asked.some(a => a.now && /lantern/.test(a.json) === false && ["people", "projects", "projectActivity"].indexOf(a.what) >= 0 && /space/.test(a.json)), "only the page on show is read at once")
            compare(every(app, "hollow-card", []).length, 0)
        }

        function test_the_app_opens_on_the_card_and_on_all_spaces_it_was_left_on_at_once() {
            const app = open(phone, ["instant=1", "last=p99://card/juniper/BUG-12"])
            verify(app.started)
            verify(Backend.card !== null && Backend.card.key === "BUG-12" && Backend.card.read)
            app.destroy()
            wait(0)
            Nav.close()
            open(phone, ["instant=1", "last=p99://board?all=1"])
            verify(Backend.allSpaces && Backend.boardKnown)
            verify(Backend.lanes.some(m => m.count > 0))
        }

        function test_another_space_s_kept_cards_stand_in_the_same_breath() {
            open(wide, ["instant=1"])
            compare(Backend.space, "juniper")
            Backend.selectSpace("lantern")
            verify(Backend.boardKnown && Backend.lanes.some(m => m.count > 0), "no empty board in between")
            Backend.setAllSpaces(true)
            verify(Backend.boardKnown && Backend.lanes.some(m => m.count > 0))
        }

        function test_a_cold_start_shows_shapes_of_cards_after_a_breath_and_the_cards_take_their_place_data() { return sizes() }

        function test_a_cold_start_shows_shapes_of_cards_after_a_breath_and_the_cards_take_their_place(d) {
            const app = open(d, ["instant=1", "cold=1"])
            verify(app.started)
            compare(Backend.boardKnown, false)
            compare(Backend.boardHolds, false, "nothing shows in the first moments")
            compare(every(app, "hollow-card", []).length, 0)
            tryVerify(() => every(app, "hollow-card", []).length > 2, 2000, "shapes of cards")
            verify(!every(app, "lane-empty", []).length)
            verify(!/open/.test(Backend.figuresLine), Backend.figuresLine)
            compare(every(app, "sheen", []).length, 0, "plain under reduced motion")
            for (const s of Backend.impl.state.spaces)
                Backend.impl.firstRead(s.slug)
            tryVerify(() => Backend.boardKnown && Backend.lanes.some(m => m.count > 0), 5000)
            tryVerify(() => every(app, "hollow-card", []).length === 0, 2000)
            verify(/open/.test(Backend.figuresLine))
        }

        function test_a_quick_answer_shows_no_shape() {
            const app = open(phone, ["cold=1"])
            let seen = 0
            const slug = "juniper"
            Backend.impl.unread = []
            for (let i = 0; i < 20 && !Backend.boardKnown; ++i) {
                seen += every(app, "hollow-card", []).length
                wait(5)
            }
            verify(Backend.boardKnown)
            wait(200)
            seen += every(app, "hollow-card", []).length
            compare(seen, 0)
        }

        function test_waiting_never_says_nothing_waits_before_it_was_read() {
            const app = open(phone, ["instant=1", "cold=1"])
            Nav.view = "waiting"
            tryVerify(() => every(app, "hollow-card", []).length > 2, 3000)
            compare(every(app, "waiting-empty", []).length, 0)
            compare(Backend.waitingLine, "")
            for (const s of Backend.impl.state.spaces)
                Backend.impl.firstRead(s.slug)
            tryVerify(() => Backend.waiting.count > 0, 5000, "a list that arrives after the board is read again")
            Backend.impl.state.waiting = []
            for (const c of Backend.impl.state.cards)
                c.due = ""
            Backend.heard(JSON.stringify({ event: "waiting-changed", space: "juniper" }))
            tryVerify(() => every(app, "waiting-empty", []).length === 1, 5000)
        }

        function test_a_card_never_opened_here_shows_its_title_and_shapes_for_the_rest() {
            const app = open(phone, ["instant=1"])
            Backend.impl.thin = ["BUG-12"]
            Nav.open("BUG-12", "juniper")
            verify(Backend.card !== null && Backend.card.title.length > 0)
            tryVerify(() => every(app, "hollow-text", []).length === 1, 3000, Backend.cardHolds + " " + Backend.card.read + " " + every(app, "hollow-text", []).length)
            compare(every(app, "detail-empty", []).length, 0, "it doesn't say the card has no details")
            Backend.impl.thin = []
            Backend.heard(JSON.stringify({ event: "card-changed", space: "juniper", key: "BUG-12" }))
            tryVerify(() => Backend.card.read && Backend.thread.count > 0, 5000)
            tryVerify(() => every(app, "hollow-text", []).length === 0, 3000)
        }

        function test_a_card_filed_a_moment_ago_opens_without_a_word_once_it_arrives() {
            const app = open(phone, ["instant=1"])
            tryVerify(() => Backend.ready && app.started, 5000)
            told.clear()
            Backend.impl.coming = ["BUG-12"]
            app.heldPush = "p99://card/juniper/BUG-12"
            app.followPush()
            tryVerify(() => Backend.sought, 3000)
            Backend.heard(JSON.stringify({ event: "sync", space: "juniper", state: "live" }))
            Backend.heard(JSON.stringify({ event: "board-changed", space: "juniper" }))
            wait(100)
            compare(told.count, 0, "nothing calls a card gone before the space answered")
            verify(Backend.card === null && Backend.openKey === "BUG-12")
            Backend.impl.coming = []
            Backend.heard(JSON.stringify({ event: "card-changed", space: "juniper", key: "BUG-12" }))
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12", 5000)
            verify(!Backend.sought)
            compare(told.count, 0)
        }

        function test_a_card_the_space_doesn_t_have_says_so_once() {
            const app = open(phone, ["instant=1"])
            tryVerify(() => Backend.ready && app.started, 5000)
            told.clear()
            Nav.open("BUG-9999", "juniper")
            tryVerify(() => told.count === 1, 3000)
            verify(/BUG-9999/.test(told.signalArguments[0][0]))
            wait(100)
            compare(told.count, 1)
            verify(!Backend.sought)
        }

        function test_a_new_card_with_the_space_out_of_reach_says_when_it_opens_and_then_opens() {
            const app = open(phone, ["instant=1"])
            tryVerify(() => Backend.ready && app.started, 5000)
            told.clear()
            Backend.impl.coming = ["BUG-12"]
            Backend.heard(JSON.stringify({ event: "sync", space: "juniper", state: { state: "offline", reason: "no network" } }))
            Nav.open("BUG-12", "juniper")
            tryVerify(() => told.count === 1, 3000)
            compare(told.signalArguments[0][0], "BUG-12 isn't on this device yet. It opens here once P99 is back online.")
            Backend.heard(JSON.stringify({ event: "sync", space: "juniper", state: { state: "offline", reason: "no network" } }))
            wait(100)
            compare(told.count, 1, "it is said once")
            Backend.impl.coming = []
            Backend.heard(JSON.stringify({ event: "sync", space: "juniper", state: "live" }))
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12", 5000)
            compare(told.count, 1)
        }

        function test_the_card_s_own_pictures_come_by_themselves_data() { return sizes() }

        function test_the_card_s_own_pictures_come_by_themselves(d) {
            const app = open(d, ["instant=1"])
            tryVerify(() => Backend.ready && app.started, 5000)
            const c = Backend.impl.state.cards.find(x => x.space === "juniper" && x.key === "BUG-12")
            const own = c.attachments.filter(a => !a.comment && a.content_type.indexOf("image/") === 0)
            verify(own.length > 0)
            for (const a of c.attachments)
                a.away = true
            Backend.impl.filesAsked = []
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.attachments.count > 0, 5000)
            const scroller = Nav.pick("detail:scroll")
            const shown = Nav.pick("file:" + own[0].name)
            verify(scroller && shown)
            scroller.contentY = Math.max(0, Math.min(scroller.contentHeight - scroller.height, shown.mapToItem(scroller, 0, 0).y - 100))
            tryVerify(() => Backend.impl.filesAsked.indexOf(own[0].id) >= 0, 3000, "nobody has to tap it first")
            tryVerify(() => String(Backend.fileShown[own[0].id] || "").length > 0, 3000)
            compare(Backend.impl.filesAsked.filter(id => id === own[0].id).length, 1)
        }

        function test_a_refresh_over_the_kept_cards_moves_nothing_that_did_not_change() {
            const app = open(phone, ["instant=1", "cards=200"])
            Nav.lane = 0
            tryVerify(() => Backend.lanes[0].count > 12, 5000)
            const list = Nav.pick("lanelist:narrow:0")
            tryVerify(() => list && list.width > 0 && list.contentHeight > list.height * 1.5, 5000)
            list.contentY = 300
            wait(50)
            const at = list.contentY
            const tile = list.itemAtIndex(4)
            verify(tile)
            const key = tile.key
            Nav.composing = true
            Nav.newTitle = "half typed"
            const slug = Backend.space
            const row = Backend.lanes[0].get(Backend.lanes[0].count - 1).key
            Backend.impl.state.cards.find(c => c.space === slug && c.key === row).title = "A title someone else changed"
            Backend.heard(JSON.stringify({ event: "sync", space: slug, state: { state: "reading", read: 1000 } }))
            compare(Backend.reading, "", "no banner over a kept copy")
            Backend.heard(JSON.stringify({ event: "board-changed", space: slug }))
            tryVerify(() => Backend.lanes[0].get(Backend.lanes[0].count - 1).title === "A title someone else changed", 5000)
            compare(list.contentY, at)
            compare(list.itemAtIndex(4), tile)
            compare(tile.key, key)
            compare(Nav.newTitle, "half typed")
            Nav.composing = false
            Nav.newTitle = ""
        }

        function test_what_is_still_out_of_reach_stays_plain_and_never_calls_itself_empty() {
            const app = open(phone, ["instant=1", "cold=1"])
            for (const s of Backend.impl.state.spaces)
                Backend.heard(JSON.stringify({ event: "sync", space: s.slug, state: { state: "offline", reason: "no network" } }))
            tryVerify(() => every(app, "hollow-card", []).length > 0, 3000)
            compare(Backend.boardKnown, false)
            compare(Backend.waitingKnown, false)
            compare(Backend.glows, false)
        }

        function test_one_space_that_lets_nobody_in_does_not_hold_the_others_back() {
            open(wide, ["instant=1", "last=p99://board?all=1"])
            Backend.impl.unread = ["lantern"]
            Backend.heard(JSON.stringify({ event: "board-changed", space: "lantern" }))
            tryCompare(Backend, "boardKnown", false, 5000)
            Backend.heard(JSON.stringify({ event: "sync", space: "lantern", state: { state: "offline", reason: "refused", refused: true } }))
            tryCompare(Backend, "boardKnown", true, 5000)
        }
    }
}
