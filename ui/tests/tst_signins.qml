import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1200
    height: 2400

    Component { id: appComponent; App {} }

    SignalSpy { id: said; target: Backend; signalName: "told" }
    SignalSpy { id: failures; target: Backend; signalName: "failed" }

    TestCase {
        name: "SignInsList"
        when: windowShown

        function initTestCase() { Theme.still = true }
        function cleanup() { Theme.textScale = 1 }

        function make(w, args) {
            Nav.view = "board"
            said.clear()
            failures.clear()
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(args || []), width: w, height: top.height })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 3000)
            Nav.go("me")
            return app
        }

        function sizes() {
            return [{ tag: "desktop", w: 1200 }, { tag: "tablet", w: 820 }, { tag: "phone", w: 360 }]
        }

        function test_settings_lists_every_sign_in_and_ends_one_after_asking_data() { return sizes() }

        function test_settings_lists_every_sign_in_and_ends_one_after_asking(d) {
            const app = make(d.w)
            for (const id of ["a1", "b2", "c3", "d4"])
                tryVerify(() => Nav.pick("signin:device:" + id) !== null, 3000)
            compare(["a1", "b2", "c3", "d4"].map(id => Nav.pick("signin:device:" + id).text), ["P99 on Linux", "P99 on an iPhone or iPad", "Chrome on Windows", "A device not used lately"])
            verify(/^This device\. Signed in \w+ \d+, used just now$/.test(Nav.pick("signin:said:a1").text), Nav.pick("signin:said:a1").text)
            verify(/^Signed in \w+ \d+, last used 3h ago$/.test(Nav.pick("signin:said:b2").text), Nav.pick("signin:said:b2").text)
            verify(/^Signed in \w+ \d+$/.test(Nav.pick("signin:said:d4").text))
            compare(Nav.pick("signin:end:a1"), null, "this device signs out with the button above")
            for (const id of ["a1", "b2", "c3", "d4"]) {
                const row = Nav.pick("signin:" + id)
                const at = row.mapToItem(app, 0, 0)
                verify(at.x >= 0 && at.x + row.width <= d.w, id + " fits")
                const name = Nav.pick("signin:device:" + id), end = Nav.pick("signin:end:" + id)
                if (end)
                    verify(name.mapToItem(app, name.width, 0).x <= end.mapToItem(app, 0, 0).x, id + " leaves its button free")
            }
            Nav.pick("signin:end:b2").press()
            tryVerify(() => Nav.pick("signin:sure:b2") !== null)
            compare(Nav.pick("signin:ask:b2").text, "End the sign-in on P99 on an iPhone or iPad? It has to sign in again.")
            Nav.pick("signin:cancel:b2").press()
            compare(Nav.pick("signin:sure:b2"), null)
            compare(Backend.signIns.list.length, 4)
            Nav.pick("signin:end:b2").press()
            Nav.pick("signin:sure:b2").press()
            tryVerify(() => Backend.signIns.list.length === 3, 3000)
            tryVerify(() => Nav.pick("signin:b2") === null, 3000)
            compare(said.signalArguments[0][0], "Ended. That device has to sign in again.")
            compare(failures.count, 0)
        }

        function test_sign_out_leaves_its_words_room_at_every_size_data() {
            return sizes().reduce((all, d) => all.concat([1, 2].map(scale => ({ tag: d.tag + ", text " + scale, w: d.w, scale: scale }))), [])
        }

        function test_sign_out_leaves_its_words_room_at_every_size(d) {
            Theme.textScale = d.scale
            make(d.w)
            tryVerify(() => Nav.pick("settings:sign") !== null && Nav.pick("signin:device:d4") !== null, 3000)
            const words = Nav.pick("account:shared-said"), button = Nav.pick("settings:sign"), row = button.parent
            tryVerify(() => {
                const at = words.mapToItem(row, 0, 0)
                const roomy = words.width >= Math.min(Theme.span(150), row.width - at.x - Theme.gapLarge)
                const apart = at.x + words.width <= button.x || at.y + words.height <= button.y
                const inside = button.x >= 0 && button.x + button.width <= row.width && button.y + button.height <= row.height && at.y >= 0 && at.y + words.height <= row.height
                return roomy && apart && inside
            }, 2000, "the words have room, and the button is beside or under them")
        }

        function test_all_others_end_at_once_and_this_device_stays_data() { return sizes() }

        function test_all_others_end_at_once_and_this_device_stays(d) {
            make(d.w)
            tryVerify(() => Nav.pick("signin:end:others") !== null, 3000)
            Nav.pick("signin:end:others").press()
            tryVerify(() => Nav.pick("signin:sure:others") !== null)
            compare(Nav.pick("signin:ask:others").text, "End all 3 other sign-ins? Those devices have to sign in again.")
            Nav.pick("signin:sure:others").press()
            tryVerify(() => Backend.signIns.list.length === 1, 3000)
            compare(Backend.signIns.list[0].id, "a1")
            tryVerify(() => Nav.pick("signin:end:others") === null)
            compare(said.signalArguments[0][0], "Ended 3 sign-ins.")
            verify(Backend.signedIn.length > 0)
        }

        function test_offline_says_so_and_signed_out_shows_nothing() {
            make(1200, ["offline=1"])
            tryVerify(() => Nav.pick("signins:said") !== null, 3000)
            tryVerify(() => /offline/.test(Nav.pick("signins:said").text), 3000)
            Backend.signedIn = ""
            tryVerify(() => Nav.pick("signins:list") === null, 3000)
            compare(Backend.signIns.list.length, 0)
        }
    }
}
