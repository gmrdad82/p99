import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1280
    height: 3200

    Component { id: appComponent; App {} }
    SignalSpy { id: failures; target: Backend; signalName: "failed" }
    SignalSpy { id: told; target: Backend; signalName: "told" }

    TestCase {
        name: "Demo"
        when: windowShown

        readonly property string said: "This is sample data. Nothing is saved. Sign in to use your own space."

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
            Theme.still = true
            failures.clear()
            told.clear()
        }

        function make(argv, w, h) {
            wait(0)
            Nav.composing = false
            Nav.demoSheet = false
            Nav.sheet = ""
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(argv || []), width: w || 1280, height: h || 900 })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 3000)
            return app
        }

        function sampleOpen() {
            tryVerify(() => Backend.demo && Backend.ready && Nav.view === "board", 3000)
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 3000)
        }

        function slugs() {
            const out = []
            for (let i = 0; i < Backend.spaces.count; ++i)
                out.push(Backend.spaces.get(i).slug)
            return out
        }

        function test_the_first_screen_offers_the_sample_with_no_account_data() {
            return [
                { tag: "desktop", w: 1280, h: 900 },
                { tag: "phone", w: 393, h: 852 }
            ]
        }

        function test_the_first_screen_offers_the_sample_with_no_account(d) {
            make(["door=1"], d.w, d.h)
            compare(Nav.view, "door")
            compare(Backend.spaces.count, 0)
            const offer = Nav.pick("door:sample")
            verify(offer, "the first screen offers the sample")
            compare(offer.text, "Try P99 with sample data")
            const send = Nav.pick("door:send")
            verify(offer.mapToItem(top, 0, 0).y > send.mapToItem(top, 0, 0).y, "the sample sits under sign-in")
            mouseClick(offer)
            sampleOpen()
            compare(slugs(), ["juniper", "studio", "lantern"])
            const pill = Nav.pick("sample:pill")
            verify(pill, "the marker shows on the board")
            compare(pill.text, "Sample data")
            Nav.go("waiting")
            tryVerify(() => Nav.pick("sample:pill") !== null, 1000, "the marker stays on every screen")
            Nav.go("me")
            tryVerify(() => Nav.pick("settings:sample-said") !== null, 2000)
            compare(Nav.pick("settings:sample-said").text, said)
        }

        function test_the_marker_says_nothing_is_saved_and_a_write_resets() {
            make(["door=1"])
            Backend.startDemo()
            sampleOpen()
            Backend.move("BUG-31", "validating", 0)
            compare(Backend.laneOf("BUG-31"), "validating")
            tryVerify(() => Backend.impl.state.cards.find(c => c.key === "BUG-31").lane === "validating", 1000)
            mouseClick(Nav.pick("sample:pill"))
            tryVerify(() => Nav.pick("sample:said") !== null, 1000)
            compare(Nav.pick("sample:said").text, said)
            verify(Nav.pick("sample:signin"))
            verify(Nav.pick("sample:leave"))
            mouseClick(Nav.pick("sample:reset"))
            tryVerify(() => Backend.laneOf("BUG-31") === "new", 3000, "reset brings the sample back")
            compare(Backend.demo, true)
        }

        function test_only_a_person_no_space_knows_reads_as_not_signed_in() {
            make(["door=1"])
            compare(Backend.spaces.count, 0)
            Nav.view = "me"
            tryVerify(() => Nav.pick("account:who") !== null, 2000)
            compare(Nav.pick("account:who").text, "Not signed in")
            compare(Nav.pick("account:signin").text, "Sign in")
            verify(Nav.pick("settings:sign") === null)
            Nav.pick("account:signin").clicked()
            compare(Nav.view, "door")
        }

        function test_a_person_with_spaces_is_never_asked_to_sign_in_from_the_sample() {
            make([])
            tryVerify(() => Backend.ready && Backend.spaces.count > 0, 2000)
            Backend.startDemo()
            sampleOpen()
            mouseClick(Nav.pick("sample:pill"))
            tryVerify(() => Nav.pick("sample:said") !== null, 1000)
            compare(Nav.pick("sample:said").text, "This is sample data. Nothing is saved. Your own spaces stay as you left them.")
            verify(Nav.pick("sample:signin") === null)
            compare(Nav.pick("sample:leave").text, "Back to your spaces")
            Nav.demoSheet = false
            Nav.go("me")
            tryVerify(() => Nav.pick("settings:sample-said") !== null, 2000)
            verify(Nav.pick("settings:sample-signin") === null)
            verify(Nav.pick("account:who") === null, "the sample says nothing about who is signed in")
            Nav.pick("settings:sample-leave").clicked()
            tryCompare(Backend, "demo", false, 2000)
            tryCompare(Nav, "view", "board", 2000)
        }

        function test_what_needs_a_real_space_says_so() {
            make(["door=1"], 1280, 3200)
            Backend.startDemo()
            sampleOpen()
            Backend.inviteSomeone("juniper", { name: "Grace Hopper", email: "grace@example.com", role: "editor", projects: [] })
            tryVerify(() => failures.count > 0, 1000)
            compare(failures.signalArguments[0][0], "Sample data sends no invites. Leave it to invite people to your own space.")
            Nav.go("me")
            tryVerify(() => Nav.pick("settings:newspace") !== null, 2000)
            mouseClick(Nav.pick("settings:newspace"))
            tryVerify(() => told.count > 0, 1000)
            compare(told.signalArguments[0][0], "Sample data has no Cloudflare account. Leave it to create your own space.")
            compare(Nav.view, "me")
        }

        function test_leaving_returns_to_the_first_screen() {
            make(["door=1"])
            Backend.startDemo()
            sampleOpen()
            mouseClick(Nav.pick("sample:pill"))
            tryVerify(() => Nav.pick("sample:leave") !== null, 1000)
            mouseClick(Nav.pick("sample:leave"))
            tryVerify(() => !Backend.demo && Backend.ready, 3000)
            compare(Nav.view, "door")
            compare(Backend.spaces.count, 0)
            compare(Nav.pick("sample:pill"), null)
            verify(Nav.pick("door:sample"))
        }

        function test_sign_in_from_the_marker_leaves_for_the_door() {
            make(["door=1"])
            Backend.startDemo()
            sampleOpen()
            Nav.demoSheet = true
            tryVerify(() => Nav.pick("sample:signin") !== null, 1000)
            mouseClick(Nav.pick("sample:signin"))
            tryVerify(() => !Backend.demo && Nav.view === "door", 3000)
            verify(Nav.pick("door:email"))
        }

        function test_a_signed_in_person_visits_the_sample_and_keeps_their_own() {
            const app = make([], 1280, 3200)
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 3000)
            const own = Backend.impl.state
            Backend.move("BUG-31", "planned", 0)
            tryVerify(() => own.cards.find(c => c.key === "BUG-31").lane === "planned", 1000)
            Backend.impl.keepView("p99://board?space=juniper")
            const view = Backend.impl.lastView
            Nav.go("me")
            tryVerify(() => Nav.pick("settings:sample-try") !== null, 2000)
            mouseClick(Nav.pick("settings:sample-try"))
            sampleOpen()
            verify(Backend.impl.state !== own, "the sample is not the person's state")
            compare(Backend.laneOf("BUG-31"), "new")
            Backend.move("BUG-31", "done", 0)
            Backend.comment("BUG-12", "Only in the sample.", 0, false)
            tryVerify(() => Backend.impl.state.cards.find(c => c.key === "BUG-31").lane === "done", 1000)
            Backend.impl.keepView("p99://card/juniper/BUG-31")
            Backend.leaveDemo("")
            tryVerify(() => !Backend.demo && Backend.ready, 3000)
            compare(Nav.view, "board")
            verify(Backend.impl.state === own, "the person's own state is back")
            tryVerify(() => Backend.laneOf("BUG-31") === "planned", 3000)
            compare(own.cards.find(c => c.key === "BUG-12").comments.filter(m => m.body === "Only in the sample.").length, 0)
            compare(Backend.impl.lastView, view)
            compare(Backend.impl.outbox.length, 0)
        }
    }
}
