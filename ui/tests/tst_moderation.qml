import QtQuick
import QtTest
import P99
import "../qml/P99/Moderation.js" as Mod

Item {
    id: top
    width: 1280
    height: 3200

    Component { id: appComponent; App {} }
    SignalSpy { id: told; target: Backend; signalName: "told" }
    SignalSpy { id: failures; target: Backend; signalName: "failed" }

    TestCase {
        name: "Moderation"
        when: windowShown

        readonly property string thanks: "Thanks. The Owners of Juniper Goods will look at it. Only they see that it came from you."

        function faces() {
            return [
                { tag: "phone", w: 393, h: 852 },
                { tag: "tablet", w: 1032, h: 1376 },
                { tag: "desktop", w: 1280, h: 900 }
            ]
        }

        function init() {
            Theme.still = true
            told.clear()
            failures.clear()
        }

        function make(argv, w, h) {
            wait(0)
            Nav.composing = false
            Nav.peopleSheet = false
            Nav.spaceSheet = false
            Nav.demoSheet = false
            Nav.sheet = ""
            Nav.about = {}
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(argv || []), width: w || 1280, height: h || 900 })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 3000)
            if ((argv || []).indexOf("door=1") < 0)
                tryVerify(() => Backend.lanes.some(m => m.count > 0), 3000)
            return app
        }

        function item(name) {
            tryVerify(() => Nav.pick(name) !== null, 2000, name)
            return Nav.pick(name)
        }

        function reveal(it) {
            for (let p = it.parent; p; p = p.parent) {
                if (p.contentY !== undefined && p.contentHeight !== undefined && p.flickableDirection !== undefined) {
                    const at = it.mapToItem(p.contentItem, 0, 0).y
                    if (at < p.contentY || at + it.height > p.contentY + p.height)
                        p.contentY = Math.max(0, Math.min(at - p.height / 3, p.contentHeight - p.height))
                }
            }
            wait(20)
        }

        function tap(name) {
            const it = item(name)
            reveal(it)
            mouseClick(it)
            return it
        }

        function words(name) {
            const it = item(name)
            return it.text !== undefined ? it.text : ""
        }

        function card(key) {
            Nav.open(key, "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === key && Backend.thread.count > 0, 3000)
            tryVerify(() => Nav.pick("detail:head") !== null, 2000)
        }

        function toComments() {
            wait(50)
            Nav.pick("detail:leap").leap()
            wait(50)
        }

        function settings() {
            Nav.go("me")
            tryVerify(() => Nav.pick("settings:delete-profile") !== null, 3000)
        }

        function fixture() {
            return Backend.impl.state
        }

        function choiceText(name) {
            const it = item(name)
            return it.text
        }

        function test_a_comment_is_reported_on_every_face_data() { return faces() }

        function test_a_comment_is_reported_on_every_face(d) {
            make([], d.w, d.h)
            card("BUG-12")
            toComments()
            tap("comment:more:103")
            compare(Nav.sheet, "comment")
            compare(choiceText("comment:report"), Mod.REPORT)
            compare(choiceText("comment:block"), "Block Lena…")
            compare(choiceText("comment:delete"), "Delete comment…")
            tap("comment:report")
            compare(Nav.sheet, "report")
            verify(!item("report:send").enabled, "a reason comes first")
            tap("report:abuse")
            item("report:note").text = "Rude to a customer."
            tap("report:send")
            tryVerify(() => Nav.sheet === "", 2000)
            tryVerify(() => told.count > 0, 2000)
            compare(told.signalArguments[told.count - 1][0], thanks)
            const r = fixture().reports.find(x => x.comment === 103)
            verify(r)
            compare(r.reason, "abuse")
            compare(r.note, "Rude to a customer.")
            compare(r.by, "mira")
        }

        function test_a_viewer_reports_the_card_and_sees_only_what_they_may_use() {
            make(["viewer=1"], 393, 852)
            card("BUG-12")
            tap("detail:more")
            compare(Nav.sheet, "manage")
            item("manage:report")
            compare(Nav.pick("manage:edit"), null)
            compare(Nav.pick("manage:duplicate"), null)
            compare(Nav.pick("manage:delete"), null)
            tap("manage:report")
            compare(Nav.sheet, "report")
            tap("report:spam")
            tap("report:send")
            tryVerify(() => told.count > 0, 2000)
            compare(told.signalArguments[0][0], thanks)
            verify(fixture().reports.some(x => x.key === "BUG-12" && x.comment === null && x.by === "mira"))
            toComments()
            tap("comment:more:103")
            item("comment:report")
            item("comment:block")
            compare(Nav.pick("comment:delete"), null)
            Nav.sheet = ""
            Nav.close()
            settings()
            compare(Nav.pick("space:reports:juniper"), null)
        }

        function test_an_editor_has_no_owner_tools() {
            make(["role=editor"], 1032, 1376)
            card("BUG-12")
            toComments()
            tap("comment:more:103")
            item("comment:report")
            compare(Nav.pick("comment:delete"), null)
            Nav.sheet = ""
            tap("detail:more")
            item("manage:edit")
            item("manage:report")
            Nav.sheet = ""
            Nav.close()
            settings()
            compare(Nav.pick("space:reports:juniper"), null)
        }

        function test_reporting_the_same_thing_twice_keeps_one() {
            make([])
            Backend.report("juniper", "BUG-12", 103, "spam", "", null, null)
            Backend.report("juniper", "BUG-12", 103, "spam", "", null, null)
            tryVerify(() => told.count === 2, 2000)
            compare(fixture().reports.filter(x => x.comment === 103).length, 1)
        }

        function test_offline_says_each_needs_a_connection_data() { return faces() }

        function test_offline_says_each_needs_a_connection(d) {
            make(["offline=1"], d.w, d.h)
            card("BUG-12")
            Nav.ask("report", { space: "juniper", key: "BUG-12", comment: 103 })
            compare(words("report:said"), Mod.REPORT_OFFLINE)
            tap("report:spam")
            verify(!item("report:send").enabled)
            Nav.ask("block", { space: "juniper", username: "lena.b", name: "Lena Brandt" })
            compare(words("block:said"), Mod.BLOCK_OFFLINE)
            verify(!item("block:confirm").enabled)
            Nav.sheet = ""
            Nav.close()
            settings()
            tap("settings:delete-profile")
            compare(words("profile:offline"), Mod.PROFILE_OFFLINE)
            compare(Nav.pick("profile:typed"), null)
            verify(!item("profile:confirm").enabled)
            let said = ""
            Backend.report("juniper", "BUG-12", 0, "spam", "", null, why => said = why)
            tryVerify(() => said.length > 0, 2000)
            compare(said, "Reporting needs a connection. Try again when you're online.")
            compare(fixture().reports.filter(x => x.by === "mira").length, 0)
        }

        function test_blocking_from_a_comment_collapses_it_and_settings_unblocks_data() { return faces() }

        function test_blocking_from_a_comment_collapses_it_and_settings_unblocks(d) {
            make([], d.w, d.h)
            verify(Backend.findCard("TSK-41") !== null)
            card("BUG-12")
            toComments()
            tap("comment:more:103")
            tap("comment:block")
            compare(Nav.sheet, "block")
            compare(words("block:body"), Mod.BLOCK_BODY)
            tap("block:confirm")
            tryVerify(() => Nav.sheet === "", 2000)
            compare(fixture().blocks.map(b => b.username), ["lena.b"])
            tryVerify(() => Nav.pick("comment:blocked:103") !== null, 3000, "the comment collapses")
            compare(Nav.pick("comment:blocked:103").text, Mod.BLOCKED_LINE)
            compare(Nav.pick("comment:name:103"), null)
            tryVerify(() => Backend.findCard("TSK-41") === null, 3000, "a card the blocked person filed leaves the board")
            tap("comment:show:103")
            tryVerify(() => Nav.pick("comment:name:103") !== null, 2000, "Show reveals it")
            compare(Nav.pick("comment:blocked:103"), null)
            Nav.close()
            settings()
            tryVerify(() => Nav.pick("settings:blocked-count") !== null && Nav.pick("settings:blocked-count").text === "1", 3000)
            tap("settings:blocked")
            compare(Nav.sheet, "blocked")
            item("blocked:lena.b")
            tap("blocked:unblock:lena.b")
            tryVerify(() => Nav.pick("blocked:none") !== null, 2000)
            compare(Nav.pick("blocked:none").text, Mod.BLOCKED_NONE)
            compare(fixture().blocks.length, 0)
            tryVerify(() => Backend.findCard("TSK-41") !== null, 3000, "the card comes back")
        }

        function test_the_person_sheet_blocks_and_unblocks() {
            make([], 1280, 900)
            card("BUG-12")
            tap("detail:filer")
            compare(Nav.sheet, "person")
            compare(Nav.about.username, "tomas.r")
            compare(choiceText("person:block"), "Block Tomas…")
            tap("person:block")
            compare(Nav.sheet, "block")
            tap("block:cancel")
            compare(Nav.sheet, "")
            toComments()
            tap("comment:avatar:103")
            compare(Nav.about.username, "lena.b")
            tap("person:block")
            tap("block:confirm")
            tryVerify(() => fixture().blocks.length === 1 && Nav.sheet === "", 2000)
            Nav.ask("person", { space: "juniper", username: "lena.b", name: "Lena Brandt" })
            tryVerify(() => Nav.pick("person:block") !== null && Nav.pick("person:block").text === "Unblock Lena", 2000)
            tap("person:block")
            tryVerify(() => fixture().blocks.length === 0, 2000)
            tryVerify(() => Nav.pick("person:block").text === "Block Lena…", 2000)
            tap("comment:name:102")
            compare(Nav.sheet, "", "your own name opens nothing")
        }

        function test_people_lists_offer_block_data() {
            return [{ tag: "owner", argv: [] }, { tag: "viewer", argv: ["viewer=1"] }]
        }

        function test_people_lists_offer_block(d) {
            make(d.argv, 393, 852)
            settings()
            compare(Nav.pick("person:block:mira"), null)
            tap("person:block:jun")
            compare(Nav.sheet, "block")
            tap("block:confirm")
            tryVerify(() => Nav.pick("person:block:jun").text === Mod.UNBLOCK, 2000)
            tap("person:block:jun")
            tryVerify(() => fixture().blocks.length === 0, 2000)
            Nav.peopleSpace = "juniper"
            Nav.peopleSheet = true
            mouseClick(item("people:member:sami.h"))
            if (d.tag === "owner") {
                tap("people:block")
                compare(Nav.sheet, "block")
            } else {
                compare(Nav.sheet, "person")
                tap("person:block")
            }
            tap("block:confirm")
            tryVerify(() => fixture().blocks.some(b => b.username === "sami.h"), 2000)
            Nav.peopleSheet = false
        }

        function test_the_owner_reads_and_settles_reports_data() { return faces() }

        function test_the_owner_reads_and_settles_reports(d) {
            make([], d.w, d.h)
            settings()
            tryVerify(() => Nav.pick("space:reports:juniper") !== null && Nav.pick("space:reports:juniper").Accessible.name === "Reports · 1", 3000)
            tap("space:reports:juniper")
            compare(Nav.sheet, "reports")
            item("reports:entry:1")
            compare(Nav.pick("reports:delete:1"), null)
            tap("reports:open:1")
            tryVerify(() => Backend.card !== null && Backend.card.key === "ASK-9", 3000)
            compare(Nav.sheet, "")
            Nav.close()
            Backend.call("report", { space: "juniper", key: "BUG-12", report: { comment: 103, reason: "abuse", note: null } }, () => Backend.loadReports("juniper"))
            tryVerify(() => Backend.reportsIn("juniper").length === 2, 2000)
            tap("space:reports:juniper")
            item("reports:entry:2")
            compare(Nav.pick("reports:open:2"), null)
            tap("reports:delete:2")
            compare(Nav.sheet, "deletecomment")
            compare(words("deletecomment:body"), Mod.DELETE_COMMENT_ASK)
            tap("deletecomment:confirm")
            tryVerify(() => Nav.sheet === "reports", 2000, "back to the list")
            tryVerify(() => Nav.pick("reports:entry:2") === null, 2000)
            const bug = fixture().cards.find(c => c.key === "BUG-12")
            compare(bug.comments.some(m => m.id === 103), false)
            compare(bug.comments.find(m => m.id === 104).parent, null)
            compare(fixture().reports.find(r => r.id === 2).state, "removed")
            tap("reports:dismiss:1")
            tryVerify(() => Nav.pick("reports:none") !== null, 2000)
            compare(Nav.pick("reports:none").text, Mod.noReports("Juniper Goods"))
            compare(fixture().reports.find(r => r.id === 1).state, "dismissed")
        }

        function test_an_owner_deletes_a_comment_from_the_card() {
            make([], 1280, 900)
            card("BUG-12")
            toComments()
            tap("comment:more:105")
            tap("comment:delete")
            tap("deletecomment:confirm")
            tryVerify(() => Nav.sheet === "", 2000)
            tryVerify(() => Nav.pick("comment:more:105") === null, 3000)
            compare(fixture().cards.find(c => c.key === "BUG-12").comments.some(m => m.id === 105), false)
        }

        function test_deleting_the_profile_asks_for_the_username_data() { return faces() }

        function test_deleting_the_profile_asks_for_the_username(d) {
            make([], d.w, d.h)
            settings()
            tap("settings:delete-profile")
            compare(Nav.sheet, "profile")
            compare(words("profile:body"), Mod.PROFILE_BODY)
            compare(words("profile:stays"), Mod.PROFILE_STAYS)
            compare(words("profile:type"), "Type mira to delete it for good.")
            compare(Nav.pick("profile:sample"), null)
            const confirm = item("profile:confirm")
            verify(!confirm.enabled)
            item("profile:typed").text = "Mira"
            verify(!confirm.enabled, "an exact match only")
            item("profile:typed").text = "mira"
            verify(confirm.enabled)
            mouseClick(confirm)
            tryVerify(() => Nav.view === "door", 3000, "the first screen")
            compare(Backend.spaces.count, 0)
            compare(Backend.signedIn, "")
            compare(fixture().profileDeleted, true)
        }

        function test_deleting_the_profile_in_the_sample_deletes_nothing_data() { return faces() }

        function test_deleting_the_profile_in_the_sample_deletes_nothing(d) {
            make(["door=1"], d.w, d.h)
            Backend.startDemo()
            tryVerify(() => Backend.demo && Backend.ready && Nav.view === "board", 3000)
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 3000)
            card("BUG-12")
            toComments()
            tap("comment:more:103")
            tap("comment:block")
            tap("block:confirm")
            tryVerify(() => Nav.pick("comment:blocked:103") !== null, 3000, "blocking works on the sample")
            Backend.report("juniper", "BUG-12", 102, "other", "", null, null)
            tryVerify(() => told.count > 0, 2000)
            Nav.close()
            settings()
            tryVerify(() => Nav.pick("space:reports:juniper") !== null && Nav.pick("space:reports:juniper").Accessible.name === "Reports · 2", 3000)
            tap("settings:delete-profile")
            compare(words("profile:sample"), Mod.PROFILE_SAMPLE)
            compare(words("profile:body"), Mod.PROFILE_BODY)
            item("profile:typed").text = "mira"
            tap("profile:confirm")
            tryVerify(() => !Backend.demo && Backend.ready, 3000)
            tryVerify(() => Nav.view === "door", 3000)
            verify(!fixture().profileDeleted)
        }

        function test_without_an_email_sign_in_there_is_nothing_to_delete() {
            make([], 393, 852)
            Backend.signOut()
            tryVerify(() => Backend.signedIn === "", 2000)
            settings()
            tap("settings:delete-profile")
            compare(words("profile:body"), Mod.PROFILE_NONE)
            compare(Nav.pick("profile:typed"), null)
            compare(Nav.pick("profile:confirm"), null)
            tap("profile:signin")
            tryVerify(() => Nav.view === "door", 2000)
            compare(Nav.sheet, "")
        }

        function test_the_fixture_refuses_what_core_refuses() {
            make([])
            let said = ""
            Backend.block("mira", null, why => said = why)
            tryVerify(() => said.length > 0, 2000)
            compare(said, "You can't block yourself.")
            said = ""
            Backend.block("grace", null, why => said = why)
            tryVerify(() => said.length > 0, 2000)
            compare(said, "No one called grace is in your spaces.")
        }
    }
}
