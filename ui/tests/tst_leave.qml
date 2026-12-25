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
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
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
            tryVerify(() => Backend.ready && app.started, 5000)
            return app
        }

        function shown(name) {
            const item = Nav.pick(name)
            return item !== null && item.visible
        }

        function press(name) {
            tryVerify(() => shown(name), 5000, name + " is shown")
            const item = Nav.pick(name)
            tryVerify(() => item.visible && item.enabled && !item.waiting && !isPolishScheduled(top.Window.window), 5000, name + " is ready and the window is laid out")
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
            tryVerify(() => Backend.doorSpaces.count === 3, 5000)
            tryVerify(() => Object.keys(Backend.flights).length === 0, 5000)
            verify(joined().indexOf("juniper") >= 0)
            Nav.go("me")
            tryVerify(() => shown("space:leave:juniper"), 5000)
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
            tryVerify(() => shown("space:leave:ask:juniper"), 5000)
            const ask = Nav.pick("space:leave:ask:juniper")
            compare(ask.text, "Leave 99.juniper.example? It goes off your list here and in the app. To come back, join it again with its link.")
            verify(ask.mapToItem(row, 0, 0).x + ask.width <= row.width + 0.5, "the question wraps inside its row")
            verify(!shown("space:leave:juniper"), "the question takes the place of the button")
            verify(shown("space:leave:sure:juniper") && shown("space:leave:cancel:juniper"))
            for (const b of ["space:leave:sure:juniper", "space:leave:cancel:juniper"]) {
                const button = Nav.pick(b)
                const where = button.mapToItem(row, 0, 0)
                verify(where.x >= 0 && where.x + button.width <= row.width + 0.5, b + " stays inside its row")
            }

            press("space:leave:cancel:juniper")
            tryVerify(() => shown("space:leave:juniper"), 5000)
            verify(!shown("space:leave:ask:juniper"))
            compare((Backend.impl.state.answered || []).length, 0, "Cancel sends nothing")
            compare(Backend.impl.state.forgot.length, 0)
            compare(Backend.doorSpaces.count, 3)
            verify(joined().indexOf("juniper") >= 0)

            press("space:leave:juniper")
            tryVerify(() => shown("space:leave:sure:juniper"), 5000)
            press("space:leave:sure:juniper")
            tryCompare(Backend.doorSpaces, "count", 2, 5000)
            compare(Backend.impl.state.answered.length, 1)
            compare(Backend.impl.state.answered[0].what, "declineInvite")
            compare(Backend.impl.state.answered[0].handle, "juniper")
            tryVerify(() => joined().indexOf("juniper") < 0, 5000, "the joined space leaves this device")
            compare(Backend.impl.state.forgot, ["juniper"])
            verify(listed().indexOf("juniper") < 0)
            verify(Nav.pick("space:accepted:juniper") === null)
            verify(Nav.pick("space:leave:juniper") === null)
            compare(said.count, 1)
            compare(said.signalArguments[0][0], "Left 99.juniper.example.")
            Backend.loadDoorSpaces()
            tryVerify(() => Object.keys(Backend.flights).length === 0, 5000)
            compare(Backend.doorSpaces.count, 2, "a space that was left does not come back")
            compare(failures.count, 0)
        }

        function test_an_accepted_space_this_device_never_joined_leaves_the_list_and_nothing_local_is_removed_data() {
            return sizes()
        }

        function test_an_accepted_space_this_device_never_joined_leaves_the_list_and_nothing_local_is_removed(d) {
            started(["--demo", "invites=1", "touch=" + d.touch], d.w, d.h)
            tryCompare(Backend.doorInvites, "count", 1, 5000)
            Backend.acceptInvite("orchard")
            tryCompare(Backend.doorSpaces, "count", 4, 5000)
            const before = joined()
            verify(before.indexOf("orchard") < 0)
            Nav.go("me")
            tryVerify(() => shown("space:leave:orchard"), 5000)
            press("space:leave:orchard")
            tryVerify(() => shown("space:leave:sure:orchard"), 5000)
            press("space:leave:sure:orchard")
            tryCompare(Backend.doorSpaces, "count", 3, 5000)
            tryVerify(() => Object.keys(Backend.flights).length === 0, 5000)
            compare(Backend.impl.state.answered.map(x => x.what + " " + x.handle), ["acceptInvite orchard", "declineInvite orchard"])
            compare(Backend.impl.state.forgot.length, 0)
            compare(joined(), before)
            compare(said.signalArguments[said.count - 1][0], "Left 99.orchard.example.")
            compare(failures.count, 0)
        }

        function test_a_person_who_left_a_space_joins_it_again_with_its_link_and_it_is_back_in_her_list_and_on_this_device_data() {
            return sizes()
        }

        function test_a_person_who_left_a_space_joins_it_again_with_its_link_and_it_is_back_in_her_list_and_on_this_device(d) {
            started(["--demo", "linked=juniper", "touch=" + d.touch], d.w, d.h)
            tryVerify(() => Backend.doorSpaces.count === 3, 5000)
            tryVerify(() => Object.keys(Backend.flights).length === 0, 5000)
            Nav.go("me")
            press("space:leave:juniper")
            tryVerify(() => shown("space:leave:sure:juniper"), 5000)
            press("space:leave:sure:juniper")
            tryVerify(() => joined().indexOf("juniper") < 0 && listed().indexOf("juniper") < 0, 5000)
            tryVerify(() => Object.keys(Backend.flights).length === 0, 5000)
            compare(Backend.impl.state.unlisted, ["juniper"])

            Nav.view = "door"
            tryVerify(() => shown("door:tojoin"), 5000)
            press("door:tojoin")
            tryVerify(() => shown("door:joincode"), 5000)
            compare(Nav.pick("door:address").text, "")
            Nav.pick("door:joincode").text = "https://99.juniper.example/#p99=P99-JUNIPER-CODE"
            press("door:joinbutton")
            tryVerify(() => joined().indexOf("juniper") >= 0, 5000, "the space is on this device again")
            tryVerify(() => listed().indexOf("juniper") >= 0, 5000, "the space is in her list again")
            compare(Backend.impl.state.unlisted, [])
            const sent = Backend.impl.state.answered.map(x => x.what + " " + x.handle)
            compare(sent, ["declineInvite juniper", "acceptJoined juniper"])
            compare(Backend.impl.state.directJoins[Backend.impl.state.directJoins.length - 1].address, "99.juniper.example")
            tryCompare(Nav, "view", "board", 5000)
            compare(Backend.space, "juniper")
            tryVerify(() => Object.keys(Backend.flights).length === 0, 5000)
            Nav.go("me")
            tryVerify(() => shown("space:leave:juniper"), 5000)
            compare(Nav.pick("space:accepted:address:juniper").text, "99.juniper.example")
            compare(failures.count, 0)
        }

        function test_a_space_joined_after_the_list_was_last_read_is_still_removed_from_this_device() {
            started(["--demo", "door=1"], 1280, 1400)
            tryCompare(Nav, "view", "door")
            Nav.pick("door:email").text = "ada@example.com"
            mouseClick(Nav.pick("door:send"))
            tryVerify(() => Nav.pick("door:code") !== null && Nav.pick("door:code").visible, 5000)
            Nav.pick("door:code").text = "123456"
            tryVerify(() => Backend.doorSpaces.count === 3, 5000)
            tryVerify(() => Object.keys(Backend.flights).length === 0, 5000)
            compare(joined(), [])
            Backend.impl.state.linked = ["juniper"]
            Backend.loadDoorSpaces()
            tryVerify(() => Object.keys(Backend.flights).length === 0, 5000)
            Backend.impl.state.joined = ["juniper"]
            Backend.call("spaces", {}, list => Backend.applySpaces(list))
            tryVerify(() => joined().indexOf("juniper") >= 0, 5000)
            let row = null
            for (let i = 0; i < Backend.doorSpaces.count; ++i)
                if (Backend.doorSpaces.get(i).handle === "juniper")
                    row = Backend.doorSpaces.get(i)
            verify(row.linked)
            verify(!row.joined, "the list the app holds was read before the space was joined")
            Nav.go("me")
            tryVerify(() => shown("space:leave:juniper"), 5000)
            press("space:leave:juniper")
            press("space:leave:sure:juniper")
            tryCompare(Backend.doorSpaces, "count", 2, 5000)
            tryVerify(() => joined().indexOf("juniper") < 0, 5000, "the space joined since is removed from this device")
            compare(Backend.impl.state.forgot, ["juniper"])
            compare(Backend.impl.state.answered.map(x => x.what + " " + x.handle), ["declineInvite juniper"])
            tryVerify(() => Object.keys(Backend.flights).length === 0, 5000)
            compare(failures.count, 0)
        }

        function test_a_leave_waits_on_the_shared_sign_in_and_one_press_sends_one() {
            started(["--demo", "linked=juniper"], 1280, 1400)
            tryVerify(() => Backend.doorSpaces.count === 3, 5000)
            Nav.go("me")
            tryVerify(() => shown("space:leave:juniper"), 5000)
            press("space:leave:juniper")
            tryVerify(() => shown("space:leave:sure:juniper"), 5000)
            const sure = Nav.pick("space:leave:sure:juniper")
            Backend.impl.held = ["declineInvite"]
            press("space:leave:sure:juniper")
            tryVerify(() => sure.waiting, 500)
            mouseClick(sure)
            verify(!Nav.pick("space:leave:cancel:juniper").enabled, "no Cancel while the leave is on its way")
            tryVerify(() => Backend.impl.withheld.filter(c => c.what === "declineInvite").length === 1, 5000)
            mouseClick(sure)
            wait(0)
            compare(Backend.impl.withheld.filter(c => c.what === "declineInvite").length, 1, "a second press sends nothing more")
            verify(sure.waiting)
            compare(Backend.doorSpaces.count, 3)
            Backend.impl.release()
            tryCompare(Backend.doorSpaces, "count", 2, 5000)
            tryVerify(() => Object.keys(Backend.flights).length === 0, 5000)
            compare(failures.count, 0)
        }
    }
}
