import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1280
    height: 1400

    Component { id: appComponent; App {} }
    SignalSpy { id: failures; target: Backend; signalName: "failed" }
    SignalSpy { id: said; target: Backend; signalName: "told" }

    TestCase {
        name: "Leave"
        when: windowShown

        function init() {
            Theme.still = true
            failures.clear()
            said.clear()
        }

        function cleanup() {
            if (Backend.impl && Backend.impl.held)
                Backend.impl.held = []
            Nav.spaceSheet = false
            Nav.sheet = ""
            Nav.view = "board"
            Theme.touch = false
        }

        function started(argv, w, h) {
            wait(0)
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: argv, width: w, height: h })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 3000)
            return app
        }

        function shown(name) {
            const item = Nav.pick(name)
            return item !== null && item.visible
        }

        function press(name) {
            const item = Nav.pick(name)
            verify(item && item.visible, name)
            wait(50)
            waitForItemPolished(item)
            const at = item.mapToItem(top, item.width / 2, item.height / 2)
            verify(at.x > 0 && at.x < top.width && at.y > 0 && at.y < top.height, name + " is on the screen at " + at.x + "," + at.y)
            mouseClick(item)
        }

        function listed() {
            const out = []
            for (let i = 0; i < Backend.doorSpaces.count; ++i)
                out.push(Backend.doorSpaces.get(i).handle)
            return out
        }

        function joined() {
            const out = []
            for (let i = 0; i < Backend.spaces.count; ++i)
                out.push(Backend.spaces.get(i).slug)
            return out
        }

        function sizes() {
            return [
                { tag: "desktop", w: 1280, h: 1400, touch: "0" },
                { tag: "phone", w: 393, h: 1400, touch: "1" }
            ]
        }

        function test_settings_shows_leave_only_on_an_accepted_self_linked_space_and_leaving_takes_it_off_the_list_and_off_this_device_data() {
            return sizes()
        }

        function test_settings_shows_leave_only_on_an_accepted_self_linked_space_and_leaving_takes_it_off_the_list_and_off_this_device(d) {
            const app = started(["--demo", "linked=juniper", "touch=" + d.touch], d.w, d.h)
            tryVerify(() => Backend.doorSpaces.count === 3, 2000)
            tryVerify(() => Object.keys(Backend.flights).length === 0, 2000)
            verify(joined().indexOf("juniper") >= 0)
            Nav.go("me")
            tryVerify(() => shown("space:leave:juniper"), 2000)
            for (const handle of listed())
                if (handle !== "juniper")
                    verify(Nav.pick("space:leave:" + handle) === null && Nav.pick("space:accepted:" + handle) === null, handle + " is not self-linked and shows no Leave")
            const row = Nav.pick("space:accepted:juniper")
            const leave = Nav.pick("space:leave:juniper")
            compare(leave.text, "Leave")
            compare(leave.Accessible.name, "Leave 99.juniper.example")
            compare(Nav.pick("space:accepted:address:juniper").text, "99.juniper.example")
            const at = leave.mapToItem(row, 0, 0)
            verify(at.x >= 0 && at.x + leave.width <= row.width + 0.5, "Leave stays inside its row")
            verify(row.mapToItem(app, 0, 0).x >= 0 && row.mapToItem(app, row.width, 0).x <= d.w + 0.5, "the row fits the window")

            press("space:leave:juniper")
            tryVerify(() => shown("space:leave:ask:juniper"), 1000)
            const ask = Nav.pick("space:leave:ask:juniper")
            compare(ask.text, "Leave 99.juniper.example? It goes off your list here and in the app. Its owner can invite you again.")
            verify(ask.mapToItem(row, 0, 0).x + ask.width <= row.width + 0.5, "the question wraps inside its row")
            verify(!shown("space:leave:juniper"), "the question takes the place of the button")
            verify(shown("space:leave:sure:juniper") && shown("space:leave:cancel:juniper"))
            for (const b of ["space:leave:sure:juniper", "space:leave:cancel:juniper"]) {
                const button = Nav.pick(b)
                const where = button.mapToItem(row, 0, 0)
                verify(where.x >= 0 && where.x + button.width <= row.width + 0.5, b + " stays inside its row")
            }

            press("space:leave:cancel:juniper")
            tryVerify(() => shown("space:leave:juniper"), 1000)
            verify(!shown("space:leave:ask:juniper"))
            compare((Backend.impl.state.answered || []).length, 0, "Cancel sends nothing")
            compare(Backend.impl.state.forgot.length, 0)
            compare(Backend.doorSpaces.count, 3)
            verify(joined().indexOf("juniper") >= 0)

            press("space:leave:juniper")
            tryVerify(() => shown("space:leave:sure:juniper"), 1000)
            press("space:leave:sure:juniper")
            tryCompare(Backend.doorSpaces, "count", 2, 2000)
            compare(Backend.impl.state.answered.length, 1)
            compare(Backend.impl.state.answered[0].what, "declineInvite")
            compare(Backend.impl.state.answered[0].handle, "juniper")
            tryVerify(() => joined().indexOf("juniper") < 0, 2000, "the joined space leaves this device")
            compare(Backend.impl.state.forgot, ["juniper"])
            verify(listed().indexOf("juniper") < 0)
            verify(Nav.pick("space:accepted:juniper") === null)
            verify(Nav.pick("space:leave:juniper") === null)
            compare(said.count, 1)
            compare(said.signalArguments[0][0], "Left 99.juniper.example.")
            Backend.loadDoorSpaces()
            tryVerify(() => Object.keys(Backend.flights).length === 0, 2000)
            compare(Backend.doorSpaces.count, 2, "a space that was left does not come back")
            compare(failures.count, 0)
        }

        function test_an_accepted_space_this_device_never_joined_leaves_the_list_and_nothing_local_is_removed_data() {
            return sizes()
        }

        function test_an_accepted_space_this_device_never_joined_leaves_the_list_and_nothing_local_is_removed(d) {
            started(["--demo", "invites=1", "touch=" + d.touch], d.w, d.h)
            tryCompare(Backend.doorInvites, "count", 1, 2000)
            Backend.acceptInvite("orchard")
            tryCompare(Backend.doorSpaces, "count", 4, 2000)
            const before = joined()
            verify(before.indexOf("orchard") < 0)
            Nav.go("me")
            tryVerify(() => shown("space:leave:orchard"), 2000)
            press("space:leave:orchard")
            tryVerify(() => shown("space:leave:sure:orchard"), 1000)
            press("space:leave:sure:orchard")
            tryCompare(Backend.doorSpaces, "count", 3, 2000)
            tryVerify(() => Object.keys(Backend.flights).length === 0, 2000)
            compare(Backend.impl.state.answered.map(x => x.what + " " + x.handle), ["acceptInvite orchard", "declineInvite orchard"])
            compare(Backend.impl.state.forgot.length, 0)
            compare(joined(), before)
            compare(said.signalArguments[said.count - 1][0], "Left 99.orchard.example.")
            compare(failures.count, 0)
        }

        function test_a_leave_waits_on_the_shared_sign_in_and_one_press_sends_one() {
            started(["--demo", "linked=juniper"], 1280, 1400)
            tryVerify(() => Backend.doorSpaces.count === 3, 2000)
            Nav.go("me")
            tryVerify(() => shown("space:leave:juniper"), 2000)
            press("space:leave:juniper")
            tryVerify(() => shown("space:leave:sure:juniper"), 1000)
            const sure = Nav.pick("space:leave:sure:juniper")
            Backend.impl.held = ["declineInvite"]
            press("space:leave:sure:juniper")
            tryVerify(() => sure.waiting, 500)
            mouseClick(sure)
            verify(!Nav.pick("space:leave:cancel:juniper").enabled, "no Cancel while the leave is on its way")
            compare(Backend.impl.withheld.filter(c => c.what === "declineInvite").length, 1)
            compare(Backend.doorSpaces.count, 3)
            Backend.impl.release()
            tryCompare(Backend.doorSpaces, "count", 2, 2000)
            compare(failures.count, 0)
        }
    }
}
