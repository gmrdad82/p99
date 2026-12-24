import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1200
    height: 2400

    Component { id: appComponent; App {} }

    SignalSpy { id: said; target: Backend; signalName: "told" }

    TestCase {
        name: "ConnectedList"
        when: windowShown

        function initTestCase() { Theme.still = true }

        function cleanupTestCase() { Theme.touch = false }

        function make(args, w) {
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(args || []), width: w || 1200, height: top.height })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 3000)
            Nav.go("me")
            tryVerify(() => Nav.pick("connections:list") !== null, 3000)
            return app
        }

        function texts(item, out) {
            if (!item || !item.visible)
                return out
            if (item.text !== undefined && item.font !== undefined && String(item.text).length)
                out.push(String(item.text))
            for (const c of item.children || [])
                texts(c, out)
            return out
        }

        function test_each_space_lists_its_own_connections_and_disconnect_asks_first() {
            make()
            tryVerify(() => Object.keys(Backend.connectionsBySpace).length === 3, 3000)
            compare(Backend.connectionsBySpace.juniper.list.length, 4)
            compare(Backend.connectionsBySpace.studio.list.map(c => c.client), ["Claude"])
            compare(texts(Nav.pick("connections:said:lantern"), [])[0], "No one is connected through Claude or ChatGPT.")
            compare(Nav.pick("connection:who:juniper:4").text, "Claude · You")
            compare(Nav.pick("connection:who:juniper:3").text.indexOf("ChatGPT · "), 0)
            verify(/^since \w+ \d+ · used \d+m ago$/.test(Nav.pick("connection:said:juniper:4").text), Nav.pick("connection:said:juniper:4").text)
            verify(/not used yet$/.test(Nav.pick("connection:said:juniper:2").text))
            verify(/^Ended /.test(Nav.pick("connection:said:juniper:1").text))
            compare(Nav.pick("connection:end:juniper:1"), null, "an ended one has no button")

            Nav.pick("connection:end:juniper:3").press()
            tryVerify(() => Nav.pick("connection:sure:juniper:3") !== null)
            verify(/^Disconnect ChatGPT for /.test(Nav.pick("connection:ask:juniper:3").text))
            Nav.pick("connection:cancel:juniper:3").press()
            compare(Nav.pick("connection:sure:juniper:3"), null)
            compare(Backend.connectionsBySpace.juniper.list.length, 4)

            Nav.pick("connection:end:juniper:3").press()
            Nav.pick("connection:sure:juniper:3").press()
            tryVerify(() => Backend.connectionsBySpace.juniper.list.length === 3, 3000)
            tryVerify(() => Nav.pick("connection:juniper:3") === null, 3000)
            compare(Backend.connectionsBySpace.studio.list.length, 1, "the other spaces keep theirs")
        }

        function test_two_people_of_the_same_name_are_told_apart_by_their_username() {
            make()
            tryVerify(() => Object.keys(Backend.connectionsBySpace).length === 3, 3000)
            const row = (id, name, username, yours) => ({ id: id, client: "Claude", via: null, person: { name: name, username: username }, yours: yours, started_at: "2026-12-01T09:00:00Z", last_used_at: null, ended_at: null })
            Backend.keepConnections("juniper", { read: true, error: "", everyone: true, connect: null, list: [row(15, "Alan Smith", "alan.s", false), row(14, "Alan Smith", "asmith", false), row(13, "Ada Lovelace", "ada", true), row(12, "", "grace", false), row(11, "Mary Shaw", null, false)] })
            tryVerify(() => Nav.pick("connection:who:juniper:11") !== null, 3000)
            compare([15, 14, 13, 12, 11].map(id => Nav.pick("connection:who:juniper:" + id).text), ["Claude · Alan Smith @alan.s", "Claude · Alan Smith @asmith", "Claude · You", "Claude · @grace", "Claude · Mary Shaw"])
            compare([15, 14, 13].map(id => Nav.pick("connection:end:juniper:" + id).Accessible.name), ["Disconnect Claude for Alan Smith @alan.s", "Disconnect Claude for Alan Smith @asmith", "Disconnect Claude"])
            Nav.pick("connection:end:juniper:14").press()
            tryVerify(() => Nav.pick("connection:ask:juniper:14") !== null)
            compare(Nav.pick("connection:ask:juniper:14").text.split("?")[0], "Disconnect Claude for Alan Smith @asmith")
        }

        function test_the_help_shows_the_address_and_the_steps_of_that_space_data() {
            return [{ tag: "wide", w: 1200 }, { tag: "phone", w: 390 }]
        }

        function test_the_help_shows_the_address_and_the_steps_of_that_space(d) {
            make([], d.w)
            tryVerify(() => Nav.pick("connections:how:studio") !== null, 3000)
            compare(Nav.pick("connections:address:studio"), null)
            Nav.pick("connections:how:studio").turn()
            tryVerify(() => Nav.pick("connections:address:studio") !== null)
            compare(Nav.pick("connections:address:studio").text, "https://board.studio.example/_p99/mcp")
            compare(Nav.pick("connections:command:studio").text, "claude mcp add --transport http p99-studio https://board.studio.example/_p99/mcp")
            const all = texts(Nav.pick("connections:studio"), []).join("\n")
            verify(all.indexOf("Business, Enterprise and Edu") > 0)
            verify(!/Plus|Pro\b/.test(all), all)
            said.clear()
            Nav.pick("connections:address:studio:copy").press()
            compare(said.count, 1)
            compare(said.signalArguments[0][0], "Copied the address.")
            const page = Nav.pick("connections:studio")
            verify(page.width <= d.w)
            Nav.pick("connections:how:juniper").turn()
            compare(Nav.pick("connections:address:studio"), null, "one help is open at a time")
        }

        function test_an_old_or_unreachable_space_says_so_and_keeps_its_place() {
            make()
            tryVerify(() => Object.keys(Backend.connectionsBySpace).length === 3, 3000)
            Backend.keepConnections("studio", { read: false, error: "P99 is offline.", everyone: false, connect: null, list: [] })
            compare(Nav.pick("connections:said:studio").text, "P99 is offline.")
            compare(Nav.pick("connections:how:studio"), null)
            verify(Nav.pick("connections:how:juniper") !== null)
        }
    }
}
