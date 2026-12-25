import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1280
    height: 1400

    Component { id: appComponent; App {} }
    SignalSpy { id: failures; target: Backend; signalName: "failed" }

    TestCase {
        name: "Invitations"
        when: windowShown

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
            Theme.still = true
            failures.clear()
        }

        function cleanup() {
            if (Backend.impl && Backend.impl.held)
                Backend.impl.held = []
            Nav.spaceSheet = false
            Nav.sheet = ""
            Nav.view = "board"
            Theme.touch = false
        }

        function signedIn(argv, w, h) {
            wait(0)
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "door=1"].concat(argv || []), width: w || 1280, height: h || 1400 })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            tryCompare(Nav, "view", "door")
            Nav.pick("door:email").text = "ada@example.com"
            mouseClick(Nav.pick("door:send"))
            tryVerify(() => Nav.pick("door:code") !== null && Nav.pick("door:code").visible, 5000)
            Nav.pick("door:code").text = "123456"
            tryVerify(() => Backend.doorSpaces.count === 3, 5000)
            tryVerify(() => Object.keys(Backend.flights).length === 0, 5000)
            return app
        }

        function shown(name) {
            const item = Nav.pick(name)
            return item !== null && item.visible
        }

        function press(name) {
            const item = Nav.pick(name)
            verify(item && item.visible, name)
            wait(0)
            waitForItemPolished(item)
            mouseClick(item)
        }

        function test_an_invitation_is_drawn_apart_with_its_address_first_and_no_code_field_and_accept_moves_it_into_the_list_data() {
            return [
                { tag: "desktop", w: 1280, h: 1400, touch: "0" },
                { tag: "phone", w: 393, h: 1400, touch: "1" }
            ]
        }

        function test_an_invitation_is_drawn_apart_with_its_address_first_and_no_code_field_and_accept_moves_it_into_the_list(d) {
            signedIn(["invites=1", "touch=" + d.touch], d.w, d.h)
            tryCompare(Backend.doorInvites, "count", 1, 5000)
            tryVerify(() => shown("door:invite:orchard"), 5000)
            const row = Nav.pick("door:invite:orchard")
            const address = Nav.pick("door:invite:address:orchard")
            const name = Nav.pick("door:invite:name:orchard")
            compare(address.text, "99.orchard.example")
            compare(name.text, "Orchard Books")
            verify(address.font.bold || address.font.weight > Font.Normal, "the address is the headline")
            verify(address.mapToItem(row, 0, 0).y < name.mapToItem(row, 0, 0).y, "the address comes before the name")
            verify(shown("door:invites"))
            verify(Nav.pick("door:invites:said").text.indexOf("ada@example.com") >= 0)
            verify(shown("door:accept:orchard") && shown("door:decline:orchard"))
            for (const b of ["door:accept:orchard", "door:decline:orchard"]) {
                const button = Nav.pick(b)
                const at = button.mapToItem(row, 0, 0)
                verify(at.x >= 0 && at.x + button.width <= row.width + 0.5, b + " stays inside its row")
            }
            verify(!shown("door:joincode"), "an invitation asks for no code")
            verify(!shown("door:address"), "an invitation asks for no address")
            verify(Nav.pick("door:join:orchard") === null, "an invitation isn't in the list of spaces")
            const first = Nav.pick("door:join:juniper")
            verify(first && first.visible)
            tryVerify(() => row.mapToItem(top, 0, 0).y + row.height <= first.parent.mapToItem(top, 0, 0).y, 5000, "invitations sit apart, above the spaces")
            const heading = Nav.pick("door:listed")
            tryVerify(() => heading.mapToItem(top, 0, 0).y >= row.mapToItem(top, 0, 0).y + row.height, 5000, "the spaces have their own heading under the invitations")
            verify(shown("door:listed"))
            compare(Nav.pick("door:address:juniper").text, "99.juniper.example")

            press("door:accept:orchard")
            tryCompare(Backend.doorInvites, "count", 0, 5000)
            compare(Backend.doorSpaces.count, 4)
            tryVerify(() => shown("door:join:orchard"), 5000)
            compare(Nav.pick("door:join:orchard").text, "Join")
            compare(Nav.pick("door:address:orchard").text, "99.orchard.example")
            verify(Nav.pick("door:invite:orchard") === null)
            verify(!shown("door:invites") && !shown("door:listed"))
            compare(Backend.impl.state.answered.length, 1)
            compare(Backend.impl.state.answered[0].what, "acceptInvite")
            compare(Backend.impl.state.answered[0].handle, "orchard")
            compare(failures.count, 0)
            compare(Nav.view, "door")
            verify(!Backend.spaceInfo("orchard") || !Backend.impl.joined("orchard"), "accepting joins nothing: the space still takes its code")

            press("door:join:orchard")
            tryVerify(() => shown("door:joincode"), 5000)
        }

        function onBoard(argv, w, h) {
            wait(0)
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(argv || []), width: w || 1280, height: h || 1400 })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            Backend.impl.state.signedIn = "ada@example.com"
            Backend.signedIn = "ada@example.com"
            Backend.loadDoorSpaces()
            tryVerify(() => Backend.doorSpaces.count > 0, 5000)
            tryVerify(() => Object.keys(Backend.flights).length === 0, 5000)
            compare(Nav.view, "board")
            return app
        }

        function arrive(handle, name) {
            Backend.impl.state.invites = (Backend.impl.state.invites || []).concat([{ handle: handle, name: name, address: "https://99." + handle + ".example/_p99/" }])
        }

        function test_an_invitation_that_arrives_while_the_app_is_open_shows_as_a_count_where_the_spaces_are_reached_data() {
            return [
                { tag: "desktop", w: 1280, h: 1400, touch: "0", where: "invites:rail" },
                { tag: "phone", w: 393, h: 1400, touch: "1", where: "invites:title" }
            ]
        }

        function test_an_invitation_that_arrives_while_the_app_is_open_shows_as_a_count_where_the_spaces_are_reached(d) {
            const app = onBoard(["touch=" + d.touch], d.w, d.h)
            compare(Backend.waitingInvites, 0)
            verify(!shown(d.where), "no invitation, no count")
            arrive("orchard", "Orchard Books")
            verify(!app.freshenDoor(true), "seconds after the list was read, coming back asks nothing")
            Backend.doorReadAt = Date.now() - 16000
            verify(app.freshenDoor(true), "coming back a quarter of a minute later reads the list")
            tryCompare(Backend, "waitingInvites", 1, 5000)
            compare(Backend.impl.state.doorReads.join(), "asked,calm", "a read nobody asked for may be answered from the kept list; hers never is")
            tryVerify(() => shown(d.where), 5000)
            const count = Nav.pick(d.where)
            compare(count.text, "1")
            compare(count.Accessible.name, "1 invitation waits")
            verify(count.width >= count.height && Math.abs(count.radius - Math.min(Theme.radiusChip, count.height / 2)) <= 0.5)
            compare(Nav.view, "board", "the board stays where it was")
            verify(!app.freshenDoor(false), "the interval reads nothing so soon")
            Backend.doorReadAt = Date.now() - 61000
            verify(!app.freshenDoor(false), "nor a minute later")
            arrive("pier", "Pier Works")
            Backend.doorReadAt = Date.now() - 121000
            verify(app.freshenDoor(false), "two minutes on, the interval reads it")
            tryCompare(Backend, "waitingInvites", 2, 5000)
            compare(Nav.pick(d.where).text, "2")
            compare(Nav.pick(d.where).Accessible.name, "2 invitations wait")

            Nav.spaceSheet = true
            tryVerify(() => shown("invites:ssheet"), 5000)
            compare(Nav.pick("invites:ssheet").text, "2")
            press("space:join")
            tryCompare(Nav, "view", "door")
            tryVerify(() => shown("door:invite:orchard") && shown("door:invite:pier"), 5000)

            Backend.impl.state.invites = []
            tryVerify(() => Object.keys(Backend.flights).length === 0, 5000)
            Backend.doorReadAt = Date.now() - 121000
            verify(app.freshenDoor(false))
            tryCompare(Backend, "waitingInvites", 0, 5000)
            verify(Nav.pick("door:invite:orchard") === null)
            compare(failures.count, 0)
        }

        function test_the_list_is_not_read_while_a_field_is_being_typed_in() {
            const app = signedIn([])
            press("door:join:juniper")
            tryVerify(() => shown("door:joincode"), 5000)
            const field = Nav.pick("door:joincode")
            field.forceActiveFocus()
            tryVerify(() => field.activeFocus, 5000)
            verify(app.typingNow())
            field.insert(0, "P99-HALF")
            arrive("orchard", "Orchard Books")
            Backend.doorReadAt = Date.now() - 600000
            verify(!app.freshenDoor(true), "nothing is read while she types")
            verify(!app.freshenDoor(false))
            wait(50)
            compare(Backend.doorInvites.count, 0)
            compare(field.text, "P99-HALF")
            top.forceActiveFocus()
            tryVerify(() => !app.typingNow(), 5000)
            verify(app.freshenDoor(false), "once the field is left the list is read")
            tryCompare(Backend.doorInvites, "count", 1, 5000)
            compare(field.text, "P99-HALF", "what she typed stays")
            compare(failures.count, 0)
        }

        function test_a_refresh_that_fails_keeps_the_list_and_a_sign_in_that_ended_clears_it() {
            const app = signedIn(["invites=1"])
            tryCompare(Backend.doorInvites, "count", 1, 5000)
            Backend.impl.state.signedIn = ""
            Backend.doorReadAt = Date.now() - 121000
            verify(app.freshenDoor(false))
            tryCompare(Backend, "signedIn", "", 5000)
            compare(Backend.doorInvites.count, 0)
            compare(Backend.waitingInvites, 0)
            verify(!app.freshenDoor(true), "signed out, nothing is read")
            compare(failures.count, 0, "a background read says nothing when it fails")
        }

        function test_a_sign_in_on_a_day_the_mail_limit_was_reached_says_so_and_still_takes_a_code_data() {
            return [
                { tag: "capped", argv: ["capped=1"], said: "Too many sign-in mails went out today. Try again tomorrow. If a code still reached ada@example.com, enter it here." },
                { tag: "calm", argv: [], said: "We mailed a six-digit code to ada@example.com." }
            ]
        }

        function test_a_sign_in_on_a_day_the_mail_limit_was_reached_says_so_and_still_takes_a_code(d) {
            wait(0)
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "door=1"].concat(d.argv), width: 1280, height: 1400 })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            tryCompare(Nav, "view", "door")
            Nav.pick("door:email").text = "ada@example.com"
            mouseClick(Nav.pick("door:send"))
            tryVerify(() => Nav.pick("door:code") !== null && Nav.pick("door:code").visible, 5000)
            compare(Nav.pick("door:said").text, d.said)
            compare(Nav.pick("door:longer"), null)
            Nav.pick("door:code").text = "123456"
            tryVerify(() => Backend.doorSpaces.count === 3, 5000)
            compare(failures.count, 0)
        }

        function test_a_longer_code_has_its_own_field_only_when_codes_were_asked_for_more_than_once() {
            wait(0)
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "door=1", "longer=1"], width: 390, height: 844 })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            tryCompare(Nav, "view", "door")
            Nav.pick("door:email").text = "ada@example.com"
            Nav.pick("door:send").press()
            tryVerify(() => Nav.pick("door:longer") !== null, 5000)
            compare(Nav.pick("door:long"), null)
            Nav.pick("door:longer").press()
            tryVerify(() => Nav.pick("door:long") !== null, 5000)
            compare(Nav.pick("door:code"), null)
            Nav.pick("door:long").text = "7K2M-9QXR"
            Nav.pick("door:signin").press()
            compare(Backend.signedIn, "", "half a code isn't sent")
            Nav.pick("door:long").text = "7k2m-9qxr-t4vw 3hbz"
            Nav.pick("door:signin").press()
            tryCompare(Backend, "signedIn", "ada@example.com", 5000)
            compare(failures.count, 0)
        }

        function test_declining_an_invitation_takes_it_away_and_lists_nothing() {
            signedIn(["invites=1"])
            tryVerify(() => shown("door:decline:orchard"), 5000)
            press("door:decline:orchard")
            tryCompare(Backend.doorInvites, "count", 0, 5000)
            compare(Backend.doorSpaces.count, 3)
            verify(Nav.pick("door:invite:orchard") === null)
            verify(Nav.pick("door:join:orchard") === null)
            compare(Backend.impl.state.answered[0].what, "declineInvite")
            Backend.loadDoorSpaces()
            wait(50)
            compare(Backend.doorInvites.count, 0, "a declined invitation does not come back")
            compare(failures.count, 0)
        }

        function test_an_answer_waits_on_the_shared_sign_in_and_one_press_sends_one() {
            signedIn(["invites=1"])
            tryVerify(() => shown("door:accept:orchard"), 5000)
            const accept = Nav.pick("door:accept:orchard")
            Backend.impl.held = ["acceptInvite"]
            press("door:accept:orchard")
            tryVerify(() => accept.waiting, 500)
            mouseClick(accept)
            verify(!Nav.pick("door:decline:orchard").enabled, "no decline while the accept is on its way")
            compare(Backend.impl.withheld.filter(c => c.what === "acceptInvite").length, 1)
            compare(Backend.doorInvites.count, 1)
            Backend.impl.release()
            tryCompare(Backend.doorInvites, "count", 0, 5000)
            compare(Backend.doorSpaces.count, 4)
        }

        function test_with_no_invitation_the_list_is_as_before_and_signing_out_forgets_them() {
            signedIn([])
            compare(Backend.doorInvites.count, 0)
            verify(!shown("door:invites") && !shown("door:listed"))
            verify(shown("door:join:juniper"))
            Backend.impl.state.invites = [{ handle: "orchard", name: "Orchard Books", address: "https://99.orchard.example/_p99/" }]
            Backend.loadDoorSpaces()
            tryCompare(Backend.doorInvites, "count", 1, 5000)
            Backend.signOut()
            tryCompare(Backend.doorInvites, "count", 0, 5000)
            compare(Backend.doorSpaces.count, 0)
        }

        function test_an_invitation_that_arrives_later_is_shown_when_the_door_opens_again() {
            const app = signedIn([])
            const d = findChild(app, "door")
            press("door:join:juniper")
            tryVerify(() => shown("door:joincode"), 5000)
            Nav.pick("door:joincode").text = "P99-JUNIPER-CODE"
            waitForItemPolished(Nav.pick("door:joinbutton").parent)
            mouseClick(Nav.pick("door:joinbutton"))
            tryCompare(Nav, "view", "board", 5000)
            tryVerify(() => Object.keys(Backend.flights).length === 0, 5000)
            compare(d.step, "start")
            compare(Backend.doorInvites.count, 0)
            Backend.impl.state.invites = [{ handle: "orchard", name: "Orchard Books", address: "https://99.orchard.example/_p99/" }]
            Nav.view = "door"
            tryCompare(Backend.doorInvites, "count", 1, 5000)
            tryCompare(d, "step", "spaces", 5000)
            tryVerify(() => shown("door:invite:orchard") && shown("door:accept:orchard"), 5000)
            verify(!shown("door:email"), "the invitation is shown in place of the e-mail field")
            press("door:back")
            tryCompare(d, "step", "start")
            verify(shown("door:email"))
            compare(Backend.doorInvites.count, 1)
            compare(failures.count, 0)
        }

        function test_the_address_shown_is_the_place_itself_whatever_the_link_says_data() {
            return [
                { tag: "its own host", address: "https://99.orchard.example/_p99/", shown: "99.orchard.example" },
                { tag: "a path on a shared host", address: "https://p99.example.com/orchard/_p99/", shown: "p99.example.com/orchard" },
                { tag: "a name before an @", address: "https://p99.example.com@99.orchard.example/_p99/?p99.example.com#p99.example.com", shown: "99.orchard.example" },
                { tag: "a backslash", address: "https://99.orchard.example\\@p99.example.com/_p99/", shown: "99.orchard.example/@p99.example.com" }
            ]
        }

        function test_the_address_shown_is_the_place_itself_whatever_the_link_says(d) {
            signedIn([])
            Backend.impl.state.invites = [{ handle: "orchard", name: "<b>Orchard</b>", address: d.address }]
            Backend.loadDoorSpaces()
            tryCompare(Backend.doorInvites, "count", 1, 5000)
            tryVerify(() => shown("door:invite:address:orchard"), 5000)
            compare(Nav.pick("door:invite:address:orchard").text, d.shown)
            compare(Nav.pick("door:invite:name:orchard").textFormat, Text.PlainText)
            compare(Nav.pick("door:invite:name:orchard").text, "<b>Orchard</b>")
        }

        function test_the_new_space_sheet_says_where_the_space_stands_on_the_shared_sign_in_data() {
            return [
                { tag: "in the owner's list", shared: "", has: ["on the shared sign-in p99.example.com as lantern-two", "in your own list there"], lacks: ["not on"] },
                { tag: "waits for the owner", shared: "waiting", has: ["on the shared sign-in p99.example.com as lantern-two", "accept its invitation"], lacks: ["in your own list there", "not on"] },
                { tag: "link failed", shared: "failed", has: ["isn't on the shared sign-in p99.example.com yet", "the shared sign-in didn't answer", "works without"], lacks: ["as lantern-two"] },
                { tag: "kept off", shared: "none", has: ["isn't on the shared sign-in", "its own address"], lacks: ["p99.example.com", "yet"] }
            ]
        }

        function test_the_new_space_sheet_says_where_the_space_stands_on_the_shared_sign_in(d) {
            wait(0)
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(d.shared.length ? ["shared=" + d.shared] : []), width: 1280, height: 1400 })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            Nav.go("newspace")
            tryVerify(() => Nav.pick("newspace:token") !== null, 5000)
            Nav.pick("newspace:token").text = "fixture-cloudflare-token"
            Nav.pick("newspace:next").clicked()
            Nav.pick("newspace:name").text = "Lantern Two"
            tryCompare(Nav.pick("newspace:person"), "text", "Mira Okafor", 5000)
            verify(!shown("newspace:shared"))
            tryVerify(() => Nav.pick("newspace:create").enabled, 5000)
            Nav.pick("newspace:create").clicked()
            tryVerify(() => Nav.pick("newspace:open") !== null && Nav.pick("newspace:open").visible, 5000)
            tryVerify(() => shown("newspace:shared"), 5000)
            const said = Nav.pick("newspace:shared").text
            for (const part of d.has)
                verify(said.indexOf(part) >= 0, part + " in: " + said)
            for (const part of d.lacks)
                verify(said.indexOf(part) < 0, "no " + part + " in: " + said)
            Nav.go("board")
        }
    }
}
