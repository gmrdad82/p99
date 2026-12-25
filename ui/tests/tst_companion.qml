import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1280
    height: 1440

    Component { id: appComponent; App {} }
    SignalSpy { id: failures; target: Backend; signalName: "failed" }

    TestCase {
        name: "Companion"
        when: windowShown

        readonly property string sentence: "Set up P99 on your computer first, then sign in here."

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
            Theme.still = true
            failures.clear()
        }

        function cleanup() {
            Backend.desktop = true
            Theme.touch = false
        }

        function door(os, w, h) {
            wait(0)
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "door=1", "os=" + os, "touch=" + (os === "desktop" ? "0" : "1")], width: w, height: h })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            tryCompare(Nav, "view", "door")
            return app
        }

        function texts(item, out) {
            out = out || []
            if (!item || !item.visible)
                return out
            if (typeof item.text === "string" && item.text.length && item.opacity > 0)
                out.push(item.text)
            for (let i = 0; i < item.children.length; ++i)
                texts(item.children[i], out)
            return out
        }

        function joinWith(code) {
            mouseClick(Nav.pick("door:tojoin"))
            tryVerify(() => Nav.pick("door:joincode") !== null && Nav.pick("door:joincode").visible, 5000)
            Nav.pick("door:address").text = "p99.example.com"
            const field = Nav.pick("door:joincode")
            field.text = code
            field.forceActiveFocus()
            keyClick(Qt.Key_Return)
        }

        function seesDesktopFirst(app) {
            tryVerify(() => Nav.pick("door:desktop:macos") !== null && Nav.pick("door:desktop:macos").visible, 5000)
            compare(Nav.view, "door")
            compare(Nav.pick("door:said").text, sentence)
            const shown = texts(app)
            verify(shown.indexOf("Start on your computer") >= 0, shown.join(" | "))
            verify(shown.some(t => t === "releases.pitomd.com/dl/p99-app/mac"), shown.join(" | "))
            verify(shown.some(t => t === "releases.pitomd.com/p99/install.sh"), shown.join(" | "))
            verify(Nav.pick("door:desktop:linux"))
            verify(Nav.pick("door:sample"), "the sample data stays one tap away")
            verify(!Nav.pick("door:error"), "no red error, no code: one calm sentence")
            compare(failures.count, 0)
            for (const t of shown)
                verify(!/creat|sign.?up|new here|register/i.test(t), "a companion never offers to make an account: " + t)
        }

        function test_a_newcomer_s_code_on_a_phone_or_tablet_says_to_start_on_the_computer_data() {
            return [
                { tag: "phone", os: "android", w: 393, h: 852 },
                { tag: "tablet", os: "ios", w: 1032, h: 1376 }
            ]
        }

        function test_a_newcomer_s_code_on_a_phone_or_tablet_says_to_start_on_the_computer(d) {
            const app = door(d.os, d.w, d.h)
            compare(Backend.desktop, false)
            joinWith("P99-NEWCOMER-CODE")
            seesDesktopFirst(app)
            compare(Backend.spaces.count, 0, "nothing was joined")
            mouseClick(Nav.pick("door:sample"))
            tryVerify(() => Backend.demo && Nav.view === "board", 5000, "sample data opens with no account, as a store reviewer needs")
        }

        function test_a_newcomer_s_mailed_code_on_a_phone_says_the_same() {
            const app = door("android", 393, 852)
            Nav.pick("door:email").text = "radia.newcomer@example.com"
            mouseClick(Nav.pick("door:send"))
            tryVerify(() => Nav.pick("door:code") !== null && Nav.pick("door:code").visible, 5000)
            Nav.pick("door:code").text = "123456"
            mouseClick(Nav.pick("door:signin"))
            seesDesktopFirst(app)
            compare(Backend.signedIn, "")
        }

        function test_the_phone_s_first_screen_reads_as_sign_in_only() {
            const app = door("android", 393, 852)
            const shown = texts(app)
            for (const t of shown)
                verify(!/creat|sign.?up|new here|register/i.test(t), t)
            verify(shown.indexOf(sentence) >= 0, "with no space yet it says where to start")
            verify(!Nav.pick("door:newspace"))
        }

        function test_an_existing_person_signs_in_and_joins_from_the_phone() {
            door("android", 393, 852)
            joinWith("P99-STUDIO-CODE")
            tryCompare(Nav, "view", "board", 5000)
            verify(Backend.spaces.count > 0)
        }

        function test_the_desktop_app_still_joins_a_newcomer_and_offers_a_new_space() {
            door("desktop", 1280, 900)
            compare(Backend.desktop, true)
            verify(Nav.pick("door:newspace"))
            joinWith("P99-NEWCOMER-CODE")
            tryCompare(Nav, "view", "board", 5000)
        }

        function test_back_leaves_the_desktop_screen_for_the_first_one() {
            door("ios", 393, 852)
            joinWith("P99-NEWCOMER-CODE")
            tryVerify(() => Nav.pick("door:desktop:macos") !== null && Nav.pick("door:desktop:macos").visible, 5000)
            const back = Nav.pick("door:back")
            verify(back)
            mouseClick(back)
            tryVerify(() => Nav.pick("door:send") !== null, 5000)
            verify(!Nav.pick("door:desktop:macos"))
        }
    }
}
