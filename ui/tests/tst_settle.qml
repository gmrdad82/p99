import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1600
    height: 1400

    Component { id: appComponent; App {} }

    TestCase {
        name: "Settle"
        when: windowShown

        readonly property var faces: [
            { tag: "wide", w: 1440, h: 900, args: [] },
            { tag: "tablet", w: 1032, h: 1376, args: ["touch=1"] },
            { tag: "phone", w: 393, h: 852, args: ["touch=1"] },
            { tag: "phone lying", w: 852, h: 393, args: ["touch=1"] }
        ]

        function initTestCase() { Theme.still = true }
        function init() { Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1) }

        function cleanup() {
            Theme.still = true
            Theme.touch = false
            Theme.mode = "light"
            Nav.sheet = ""
            Backend.lostAnswers = []
            Backend.closeCard()
            Backend.openTalks = ({})
            Backend.answeredTalk = ""
            Nav.view = "board"
        }

        function make(argv, w, h, settled) {
            wait(0)
            Nav.sheet = ""
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "settled=" + (settled || "1")].concat(argv || []), width: w || 1440, height: h || 900 })
            verify(app)
            Theme.touch = (argv || []).indexOf("touch=1") >= 0
            tryVerify(() => Backend.ready && app.started, 5000)
            tryVerify(() => Backend.waiting.count > 0, 5000)
            app.forceActiveFocus()
            return app
        }

        function open(key) {
            Nav.open(key, "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === key && Backend.thread.count > 0, 5000)
            wait(0)
        }

        function all(root, name, out) {
            out = out || []
            if (!root || !root.visible)
                return out
            if (root.objectName === name)
                out.push(root)
            for (const c of root.children || [])
                all(c, name, out)
            return out
        }

        function said(app, name) { return all(app, name).map(x => x.text) }

        function rows(type) {
            const out = []
            for (let i = 0; i < Backend.thread.count; ++i)
                if (Backend.thread.get(i).type === type)
                    out.push(Backend.thread.get(i))
            return out
        }

        function asks(key) {
            const w = Backend.waitingRow("juniper/" + key)
            return w !== null && w.reason === "ask"
        }

        function press(tag) {
            const at = Nav.pick(tag)
            verify(at, tag)
            wait(20)
            mouseClick(at, at.width / 2, at.height / 2)
        }

        function tileOf(lane, key) {
            for (let i = 0; i < Backend.lanes[lane].count; ++i)
                if (Backend.lanes[lane].get(i).key === key)
                    return Backend.lanes[lane].get(i)
            return null
        }

        function test_a_run_between_agents_is_one_line_that_opens_data() { return faces }
        function test_a_run_between_agents_is_one_line_that_opens(face) {
            const app = make(face.args, face.w, face.h)
            open("TSK-39")
            const lines = all(app, "talk-said")
            compare(lines.length, 1)
            compare(lines[0].text, "Claude and Codex, 6 messages")
            verify(!lines[0].truncated, "the line is read whole")
            compare(all(app, "talk-note").length, 0)
            Backend.showTalk("juniper/TSK-39|" + rows("talk")[0].key, true)
            tryVerify(() => all(app, "talk-note").length === 6)
            compare(said(app, "talk-to").join(" "), "Codex Claude Codex Claude Codex Claude")
            compare(all(app, "talk-to-mark").map(m => m.known.id).join(" "), "openai claude openai claude openai claude")
            for (const n of all(app, "talk-note"))
                verify(n.x + n.width <= n.parent.width + 1, "a note stays inside the card")
        }

        function test_the_line_opens_and_shuts_on_a_press() {
            const app = make()
            open("TSK-39")
            const key = "talk:juniper/TSK-39|" + rows("talk")[0].key
            press(key)
            tryVerify(() => all(app, "talk-note").length === 6)
            press(key)
            tryVerify(() => all(app, "talk-note").length === 0)
        }

        function test_the_line_opens_eased_and_at_once_under_reduced_motion() {
            const app = make()
            open("TSK-39")
            const fold = all(app, "talk-fold")[0]
            Backend.showTalk(fold.key, true)
            compare(fold.shown, 1)
            Backend.showTalk(fold.key, false)
            compare(fold.shown, 0)
            Theme.still = false
            Backend.showTalk(fold.key, true)
            verify(fold.shown < 1)
            tryCompare(fold, "shown", 1, 2000)
        }

        function test_one_word_between_agents_is_quieter_than_a_persons() {
            const app = make()
            open("TSK-39")
            const d = JSON.parse(JSON.stringify(Backend.cardData))
            d.comments = d.comments.slice(0, 2)
            Backend.applyCard(d)
            tryVerify(() => all(app, "talk-note").length === 1)
            compare(rows("talk").length, 0)
            const note = all(app, "talk-note")[0]
            verify(!Nav.pick("reply:" + d.comments[1].id), "a person doesn't answer it here")
            verify(Nav.pick("reply:" + d.comments[0].id), "a person's comment keeps Reply")
            const words = root => root.blocks !== undefined ? [root] : Array.from(root.children || []).reduce((out, c) => out.concat(words(c)), [])
            compare(words(note)[0].tone, "soft")
            verify(words(note)[0].size < Theme.body)
        }

        function test_an_ordinary_comment_ends_a_run_and_newest_first_keeps_the_names() {
            make()
            open("TSK-39")
            const d = JSON.parse(JSON.stringify(Backend.cardData))
            const mid = new Date(Date.parse(d.comments[3].created_at) + 60000).toISOString().replace(".000Z", "Z")
            d.comments.push(Object.assign({}, d.comments[0], { id: 9000, created_at: mid, body: "And on a watch?" }))
            Backend.applyCard(d)
            compare(rows("talk").map(r => r.said).join("; "), "Claude and Codex, 3 messages; Claude and Codex, 3 messages")
            compare(rows("comment").map(r => r.id).pop(), 9000)
            Backend.setNewestFirst(true)
            compare(rows("talk").map(r => r.said).join("; "), "Claude and Codex, 3 messages; Claude and Codex, 3 messages")
            verify(JSON.parse(rows("talk")[0].talk)[0].id > JSON.parse(rows("talk")[1].talk)[0].id)
            Backend.setNewestFirst(false)
        }

        function test_the_foot_says_whose_turn_it_is_and_who_still_waits_data() { return faces }
        function test_the_foot_says_whose_turn_it_is_and_who_still_waits(face) {
            const app = make(face.args, face.w, face.h)
            open("TSK-39")
            tryVerify(() => all(app, "gate")[0].height > 0)
            compare(said(app, "gate-said")[0], "Claude\u2019s turn")
            compare(said(app, "gate-question")[0], "Lena Brandt still waits for an answer")
            verify(!Nav.pick("gate:go"))
            open("FTR-15")
            tryVerify(() => said(app, "gate-said")[0] === "Claude hasn't answered yet")
            compare(tileOf(2, "TSK-39").handling, "turn")
            compare(tileOf(2, "FTR-15").handling, "unseen")
            compare(tileOf(2, "FTR-15").handlingVia, "claude")
            compare(rows("comment").map(r => r.who).join(), "lena.b")
        }

        function test_a_turn_becomes_not_seen_when_its_time_passes() {
            const app = make()
            open("FTR-15")
            const later = new Date(Backend.now + 60000).toISOString()
            Backend.impl.state.cards.find(c => c.key === "FTR-15" && c.space === "juniper").turns.slice(-1)[0].unseen_at = later
            Backend.loadBoard()
            Backend.loadCard()
            tryVerify(() => said(app, "gate-said")[0] === "Claude\u2019s turn")
            tryVerify(() => tileOf(2, "FTR-15").handling === "turn")
            const was = Backend.now
            Backend.now = was + 61000
            Backend.turnsPassed()
            tryVerify(() => said(app, "gate-said")[0] === "Claude hasn't answered yet")
            compare(tileOf(2, "FTR-15").handling, "unseen")
            Backend.now = was
        }

        function test_an_agreed_plan_stands_out_with_go_and_no_data() { return faces }
        function test_an_agreed_plan_stands_out_with_go_and_no(face) {
            const app = make(face.args, face.w, face.h)
            open("FTR-17")
            compare(said(app, "talk-said")[0], "Claude and Codex, 5 messages")
            compare(said(app, "talk-agreed")[0], "Agreed plan")
            tryVerify(() => said(app, "gate-said")[0] === "Claude and Codex agreed on a plan")
            verify(!all(app, "gate-said")[0].truncated)
            const [go, no] = [Nav.pick("gate:go"), Nav.pick("gate:no")]
            verify(go && no)
            if (Theme.touch)
                verify(go.height >= 44 && no.height >= 44)
            press("gate:go")
            tryVerify(() => said(app, "gate-said")[0] === "Claude\u2019s turn")
            verify(!Nav.pick("gate:go"))
            const last = Backend.cardData.comments.slice(-1)[0]
            compare(last.body, "Go.")
            verify(!last.author.agent)
            tryVerify(() => !asks("FTR-17"))
        }

        function test_a_go_on_a_plan_that_changed_says_nothing() {
            const app = make()
            open("FTR-17")
            tryVerify(() => said(app, "gate-said")[0] === "Claude and Codex agreed on a plan")
            const many = Backend.cardData.comments.length
            let no = ""
            Backend.answerAsk(Backend.card.key, true, "", "2020-01-01T00:00:00.000Z", null, err => no = err.message)
            tryVerify(() => no.indexOf("read the card again") > 0)
            verify(findChild(app, "toast").saying.indexOf("Your Go on FTR-17 did not arrive. ") === 0)
            compare(Backend.cardData.comments.length, many)
            verify(asks("FTR-17"))
        }

        function test_a_card_no_agent_settles_or_asks_on_has_no_go_and_no_data() { return faces }
        function test_a_card_no_agent_settles_or_asks_on_has_no_go_and_no(face) {
            const app = make(face.args, face.w, face.h)
            open("FTR-17")
            tryVerify(() => Nav.pick("gate:go") !== null)
            open("BUG-12")
            tryCompare(all(app, "gate")[0] || { height: 0 }, "height", 0)
            verify(!Nav.pick("gate:go") && !Nav.pick("gate:no"))
            compare(said(app, "gate-said").length, 0)
            Nav.go("waiting")
            verify(!Nav.pick("wait:BUG-12:go"))
        }

        function toast(app) { return findChild(app, "toast") }

        function lose(app) {
            open("FTR-17")
            tryVerify(() => said(app, "gate-said")[0] === "Claude and Codex agreed on a plan")
            Backend.impl.setOffline(true)
            press("gate:go")
            tryVerify(() => toast(app).holding)
        }

        function test_a_go_that_does_not_arrive_says_so_until_it_is_read() {
            const app = make()
            lose(app)
            compare(toast(app).saying, "Your Go on FTR-17 did not arrive. This device is offline.")
            verify(!Nav.pick("toast:action"), "the card is already open")
            Backend.told("Something else")
            compare(toast(app).saying, "Something else")
            toast(app).text = ""
            verify(toast(app).holding, "it is still there after another message")
            verify(toast(app).visible && Nav.pick("gate:go"), "the card still asks")
            compare(Backend.impl.state.unheard.length, 1)
            mouseClick(toast(app), 20, toast(app).height / 2)
            tryVerify(() => !toast(app).holding)
            tryVerify(() => Backend.impl.state.unheard.length === 0)
        }

        function test_the_notice_leaves_go_and_no_free_on_a_phone() {
            const app = make(["touch=1"], 393, 852)
            lose(app)
            wait(50)
            const [notice, go] = [toast(app), Nav.pick("gate:go")]
            verify(notice.mapToItem(app, 0, notice.height).y < go.mapToItem(app, 0, 0).y)
            press("gate:go")
            tryVerify(() => Backend.lostAnswers.length === 1 && toast(app).holding)
        }

        function test_a_go_that_arrives_on_the_second_press_takes_the_notice_away() {
            const app = make()
            lose(app)
            Backend.impl.setOffline(false)
            press("gate:go")
            tryVerify(() => said(app, "gate-said")[0] === "Claude\u2019s turn")
            verify(!toast(app).holding)
            compare(Backend.impl.state.unheard.length, 0)
        }

        function test_a_press_the_app_closed_on_is_said_at_the_next_start_data() {
            return [
                { tag: "the card still asks", key: "FTR-17", said: "P99 closed before your No on FTR-17 arrived. The card still asks." },
                { tag: "it had arrived", key: "TSK-39", said: "" }
            ]
        }
        function test_a_press_the_app_closed_on_is_said_at_the_next_start(d) {
            const app = make()
            Backend.impl.state.unheard = [{ card: { space: "juniper", key: d.key }, go: false, talkAt: null }]
            Backend.loadUnheard()
            if (d.said.length) {
                tryVerify(() => toast(app).holding)
                compare(toast(app).saying, d.said)
                tryVerify(() => Nav.pick("toast:action") !== null)
                wait(20)
                press("toast:action")
                tryVerify(() => Backend.card !== null && Backend.card.key === d.key, 5000)
            }
            tryVerify(() => Backend.impl.state.unheard.length === 0)
            verify(!toast(app).holding)
        }

        function test_a_press_on_the_foot_goes_to_the_comment() {
            make([], 1440, 500)
            open("ASK-8")
            const at = Nav.pick("detail:scroll")
            compare(at.contentY, 0)
            press("gate:said")
            verify(at.contentY > 0, "the stopped talk comes into view")
            at.contentY = 0
            press("gate:asked")
            verify(at.contentY > 0, "the open question comes into view")
        }

        function test_a_stopped_talk_shows_both_sides_and_the_advice() {
            const app = make()
            open("ASK-8")
            compare(said(app, "gate-said")[0], "Claude and Codex stopped without one plan")
            compare(all(app, "talk-stop").length, 1)
            const lines = JSON.parse(rows("stop")[0].talk)
            compare(lines.length, 3)
            verify(lines[0].indexOf("Codex: ") === 0 && lines[1].indexOf("Claude: ") === 0 && lines[2].indexOf("Claude recommends: ") === 0)
        }

        function test_waiting_shows_the_plan_with_go_and_no_data() { return faces }
        function test_waiting_shows_the_plan_with_go_and_no(face) {
            const app = make(face.args, face.w, face.h)
            Nav.go("waiting")
            const page = () => Nav.pick("waiting:page")
            tryVerify(() => page() !== null)
            const show = key => {
                for (let i = 0; i < Backend.waiting.count; ++i)
                    if (Backend.waiting.get(i).cardKey === key)
                        Nav.pick("waiting:list").positionViewAtIndex(i, GridView.Center)
            }
            show("ASK-8")
            tryVerify(() => Nav.pick("why:ASK-8") !== null)
            compare(Nav.pick("why:ASK-8").text, "Stopped: 8 turns without one plan.")
            show("FTR-17")
            tryVerify(() => Nav.pick("wait:FTR-17:go") !== null)
            const why = Nav.pick("why:FTR-17")
            verify(why.text.indexOf("Agreed: Load the sizes first") === 0)
            verify(why.width > 40, "some of the plan is read in the row")
            press("wait:FTR-17:no")
            tryVerify(() => Nav.pick("ask:note") !== null)
            compare(all(app, "sheet:panel").length, 1)
            verify(Nav.pick("ask:go") && Nav.pick("ask:open"))
            Nav.pick("ask:note").text = "Smaller steps first"
            press("ask:no")
            tryVerify(() => !asks("FTR-17"))
            compare(Backend.impl.find({ space: "juniper", key: "FTR-17" }).comments.slice(-1)[0].body, "No. Smaller steps first")
            show("ASK-8")
            tryVerify(() => Nav.pick("wait:ASK-8:go") !== null && !Nav.sheet.length)
            wait(50)
            show("ASK-8")
            press("wait:ASK-8:go")
            tryVerify(() => !asks("ASK-8"))
        }

        function test_a_plain_ask_is_still_read_and_not_answered_here() {
            make([], 1440, 900, "older")
            Nav.go("waiting")
            tryVerify(() => Nav.pick("ask:FTR-17") !== null)
            verify(!Nav.pick("wait:FTR-17:go"))
            Nav.ask("ask", "juniper/FTR-17")
            tryVerify(() => Nav.pick("ask:answer") !== null)
            verify(!Nav.pick("ask:go") && !Nav.pick("ask:note"))
        }

        function test_an_older_space_shows_ordinary_comments() {
            const app = make([], 1440, 900, "older")
            open("TSK-39")
            compare(rows("comment").length, 7)
            compare(rows("talk").length + rows("said").length + rows("stop").length, 0)
            compare(all(app, "gate")[0].height, 0)
            compare(tileOf(2, "TSK-39").handling, "")
            const d = JSON.parse(JSON.stringify(Backend.cardData))
            for (const k of ["turns", "talk", "answer_to"])
                delete d[k]
            for (const c of d.comments) {
                delete c.to
                delete c.revision
            }
            Backend.applyCard(d)
            compare(rows("comment").length, 7)
            compare(Backend.card.gate.state, "")
        }

        function test_what_agents_say_to_each_other_raises_no_notice() {
            make()
            open("TSK-39")
            let raised = 0
            const count = () => ++raised
            Backend.notice.connect(count)
            Backend.offered.connect(count)
            Backend.told.connect(count)
            const c = Backend.impl.find({ space: "juniper", key: "TSK-39" })
            c.comments.push(Object.assign({}, c.comments[c.comments.length - 1], { id: 9001, at: Backend.impl.stamp(), body: "One more thing.", to: "claude" }))
            Backend.impl.emit({ event: "board-changed", space: "juniper" })
            tryVerify(() => rows("talk").length === 1 && rows("talk")[0].said === "Claude and Codex, 7 messages")
            compare(raised, 0)
            Backend.notice.disconnect(count)
            Backend.offered.disconnect(count)
            Backend.told.disconnect(count)
        }
    }
}
