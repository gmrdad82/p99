import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1280
    height: 900

    Component { id: appComponent; App {} }

    TestCase {
        name: "Busy"
        when: windowShown

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
            Theme.still = true
        }

        function cleanup() {
            if (Backend.impl && Backend.impl.held)
                Backend.impl.held = []
            Nav.peopleSheet = false
            Nav.sheet = ""
            Nav.view = "board"
        }

        function make(argv, w, h) {
            wait(0)
            Nav.composing = false
            Nav.peopleSheet = false
            Nav.spaceSheet = false
            Nav.sheet = ""
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(argv || []), width: w || 1280, height: h || 900 })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 3000)
            return app
        }

        function shimmerOf(button) {
            const look = [button]
            while (look.length) {
                const item = look.shift()
                if (item.objectName === "btn-busy")
                    return item
                for (const c of item.children)
                    look.push(c)
                if (item.contentItem && look.indexOf(item.contentItem) < 0 && item.contentItem !== item)
                    look.push(item.contentItem)
            }
            return null
        }

        function held(what) {
            return Backend.impl.withheld.filter(c => c.what === what).length
        }

        function waitsThenShows(button, what) {
            verify(button.waiting, what + ": the button blocks at once")
            verify(!button.showing, what + ": no indicator before 150 ms")
            wait(60)
            verify(!button.showing, what + ": still none at 60 ms")
            tryVerify(() => button.showing, 600, what + ": the indicator shows past 150 ms")
            const shimmer = shimmerOf(button)
            verify(shimmer && shimmer.visible, what + ": the label shimmers")
            compare(shimmer.text, button.text)
        }

        function settles(button, what, width) {
            const released = Date.now()
            Backend.impl.release()
            tryVerify(() => !button.waiting, 2000, what + ": cleared once answered")
            verify(Date.now() - released >= 100, what + ": held long enough not to flicker")
            compare(button.width, width, what + ": the width never moved")
        }

        function test_sign_in_mails_a_code_and_signs_in_with_one_press_each() {
            make(["door=1"])
            tryCompare(Nav, "view", "door")
            const send = Nav.pick("door:send")
            const width = send.width
            Nav.pick("door:email").text = "ada@example.com"
            Backend.impl.held = ["askCode"]
            mouseClick(send)
            waitsThenShows(send, "mail me a code")
            compare(send.width, width)
            mouseClick(send)
            Nav.pick("door:email").forceActiveFocus()
            keyClick(Qt.Key_Return)
            send.press()
            compare(held("askCode"), 1, "one press, one mail")
            settles(send, "mail me a code", width)
            tryVerify(() => Nav.pick("door:code") !== null && Nav.pick("door:code").visible, 1000)

            const signIn = Nav.pick("door:signin")
            Backend.impl.held = ["signIn"]
            Nav.pick("door:code").text = "123456"
            mouseClick(signIn)
            tryVerify(() => signIn.waiting, 500)
            mouseClick(signIn)
            compare(held("signIn"), 1, "one press, one sign-in")
            tryVerify(() => signIn.showing, 600)
            verify(signIn.text === "Sign in")
            settles(signIn, "sign in", signIn.width)
            tryVerify(() => Backend.doorSpaces.count === 3, 2000)
        }

        function test_a_wrong_code_restores_the_sign_in_button() {
            make(["door=1"])
            tryCompare(Nav, "view", "door")
            Nav.pick("door:email").text = "ada@example.com"
            mouseClick(Nav.pick("door:send"))
            tryVerify(() => Nav.pick("door:code") !== null && Nav.pick("door:code").visible, 1000)
            const signIn = Nav.pick("door:signin")
            Backend.impl.held = ["signIn"]
            Nav.pick("door:code").text = "000000"
            mouseClick(signIn)
            tryVerify(() => signIn.showing, 600)
            Backend.impl.release()
            tryVerify(() => !signIn.waiting, 2000)
            tryVerify(() => Nav.pick("door:error") !== null && Nav.pick("door:error").visible, 1000)
            verify(signIn.enabled)
        }

        function test_saving_the_profile_waits_on_the_network() {
            make([])
            Nav.go("me")
            tryVerify(() => Backend.profile !== null, 2000)
            Nav.pick("profile:name").text = "Mira O."
            const save = Nav.pick("profile:save")
            const width = save.width
            Backend.impl.held = ["setProfile"]
            mouseClick(save)
            waitsThenShows(save, "save")
            Nav.pick("profile:name").forceActiveFocus()
            keyClick(Qt.Key_Return)
            compare(held("setProfile"), 1)
            settles(save, "save", width)
            tryVerify(() => Backend.profile.name === "Mira O.", 1000)
        }

        function test_sending_an_invite_waits_on_the_network() {
            make([])
            Nav.peopleSpace = Backend.space
            Nav.peopleSheet = true
            tryVerify(() => Nav.pick("people:invite") !== null, 1000)
            Nav.pick("people:invite").clicked()
            tryVerify(() => Nav.pick("people:name") !== null, 1000)
            Nav.pick("people:name").text = "Mary Somerville"
            Nav.pick("people:email").text = "mary@example.com"
            const send = Nav.pick("people:send")
            Backend.impl.held = ["invite"]
            send.clicked()
            waitsThenShows(send, "send invite")
            send.clicked()
            compare(held("invite"), 1)
            settles(send, "send invite", send.width)
            tryVerify(() => Backend.codes.some(c => c.email === "mary@example.com"), 2000)
        }

        function test_a_queued_change_answers_at_once_and_never_spins() {
            make([])
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 3000)
            Backend.impl.setOffline(true)
            const key = Backend.lanes.find(m => m.count > 0).get(0).key
            const id = Backend.write("comment", { card: Backend.ref(key), comment: { body: "Later." } })
            verify(id > 0)
            verify(!Backend.flying(id), "a queued write is not a network flight")
            compare(Object.keys(Backend.flights).length, 0)
            Backend.impl.setOffline(false)
        }

        function test_a_call_that_never_answers_lets_go_of_its_button() {
            make([])
            Nav.go("me")
            tryVerify(() => Backend.profile !== null, 2000)
            Nav.pick("profile:name").text = "Mira Q."
            const save = Nav.pick("profile:save")
            Backend.impl.held = ["setProfile"]
            mouseClick(save)
            tryVerify(() => save.showing, 600)
            const id = Object.keys(Backend.flights)[0]
            const f = Object.assign({}, Backend.flights)
            f[id] = Object.assign({}, f[id], { until: Date.now() - 1 })
            Backend.flights = f
            tryVerify(() => !save.waiting, 2000, "cleared on timeout")
            Backend.impl.release()
        }
    }
}
