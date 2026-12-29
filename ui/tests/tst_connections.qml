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

        function init() { Theme.textScale = 1 }

        function cleanupTestCase() { Theme.touch = false; Theme.textScale = 1 }

        function make(args, w) {
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(args || []), width: w || 1200, height: top.height })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            Nav.go("me")
            tryVerify(() => Nav.pick("connections:list") !== null, 5000)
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

        function read() {
            tryVerify(() => Backend.sharedConnections.state === "read" && Object.keys(Backend.connectionsBySpace).length === 3, 5000)
        }

        function own(slug, more) {
            const connect = { name: "P99 Side Studio", address: "https://board.studio.example/_p99/mcp", ways: [{ client: "Claude Code", via: null, note: null, command: "claude mcp add --transport http p99-studio https://board.studio.example/_p99/mcp", steps: ["Run this command in a terminal.", "Sign in."] }] }
            Backend.keepConnections(slug, Object.assign({ read: true, error: "", everyone: true, connect: connect, list: [] }, more || {}))
        }

        function row(id, name, username, yours, more) {
            return Object.assign({ id: id, client: "Claude", via: null, person: { name: name, username: username }, yours: yours, started_at: "2026-12-01T09:00:00Z", last_used_at: null, ended_at: null }, more || {})
        }

        function sizes() {
            return [{ tag: "wide", w: 1200 }, { tag: "tablet", w: 820 }, { tag: "phone", w: 390 }, { tag: "small phone", w: 360 }, { tag: "small phone, large text", w: 360, scale: 2 }]
        }

        function test_each_connection_shows_once_with_its_spaces_and_others_under_their_space() {
            make()
            read()
            compare(Nav.pick("connection:who:p99:9").text, "Claude")
            verify(/^since \w+ \d+ · used \d+m ago$/.test(Nav.pick("connection:said:p99:9").text), Nav.pick("connection:said:p99:9").text)
            verify(/not used yet$/.test(Nav.pick("connection:said:p99:8").text))
            verify(/^Ended /.test(Nav.pick("connection:said:p99:5").text))
            compare(Nav.pick("connection:end:p99:5"), null, "an ended one has no button")
            compare(Nav.pick("connection:spaces:p99:5"), null)
            const ended = Nav.pick("connection:p99:5"), words = Nav.pick("connection:who:p99:5").parent
            compare(ended.height, words.height + Theme.gapMedium * 2, "an ended one is as tall as its words")
            const uses = texts(Nav.pick("connection:uses:p99:9").parent, [])
            verify(uses.indexOf("Juniper Goods") >= 0 && uses.indexOf("Side Studio") >= 0, uses.join())
            compare(Nav.pick("connection:juniper:4"), null, "one's own part isn't shown again under the space")
            compare(Nav.pick("connections:studio"), null, "a space with nobody else is left out")
            compare(Nav.pick("connections:whose:juniper").text, "Other people's")
            compare(Nav.pick("connection:who:juniper:3").text.indexOf("ChatGPT · "), 0)

            Nav.pick("connection:end:juniper:3").press()
            tryVerify(() => Nav.pick("connection:sure:juniper:3") !== null)
            verify(/^Disconnect ChatGPT from Juniper Goods for .*Its other spaces stay\.$/.test(Nav.pick("connection:ask:juniper:3").text), Nav.pick("connection:ask:juniper:3").text)
            Nav.pick("connection:cancel:juniper:3").press()
            compare(Nav.pick("connection:sure:juniper:3"), null)
            Nav.pick("connection:end:juniper:3").press()
            Nav.pick("connection:sure:juniper:3").press()
            tryVerify(() => Backend.connectionsBySpace.juniper.list.length === 3, 5000)
            tryVerify(() => Nav.pick("connection:juniper:3") === null, 5000)
            compare(Backend.sharedConnections.list.length, 3, "one's own stay")
        }

        function test_a_space_is_added_and_taken_off_and_the_last_one_asks() {
            make()
            read()
            compare(Nav.pick("connection:space:9:juniper"), null)
            Nav.pick("connection:spaces:p99:9").press()
            tryVerify(() => Nav.pick("connection:turn:9:lantern") !== null)
            compare(Nav.pick("connection:turn:9:lantern").text, "Add")
            compare(Nav.pick("connection:turn:9:studio").text, "Take off")
            compare(Nav.pick("connection:turn:9:studio").Accessible.name, "Take Side Studio off Claude")
            Nav.pick("connection:turn:9:lantern").press()
            tryVerify(() => Backend.sharedConnections.list[0].spaces.length === 3, 5000)
            tryVerify(() => Nav.pick("connection:turn:9:lantern") !== null && Nav.pick("connection:turn:9:lantern").text === "Take off", 5000)
            Nav.pick("connection:turn:9:lantern").press()
            tryVerify(() => Backend.sharedConnections.list[0].spaces.length === 2, 5000)
            tryVerify(() => Nav.pick("connection:turn:9:studio") !== null, 5000)
            Nav.pick("connection:turn:9:studio").press()
            tryVerify(() => Backend.sharedConnections.list[0].spaces.length === 1, 5000)
            tryVerify(() => Nav.pick("connection:turn:9:juniper") !== null, 5000)
            Nav.pick("connection:turn:9:juniper").press()
            tryVerify(() => Nav.pick("connection:sure:p99:9") !== null)
            compare(Nav.pick("connection:ask:p99:9").text, "Disconnect Claude from Juniper Goods? Its next call is refused. You can connect it again with a new sign-in.")
            compare(Backend.sharedConnections.list[0].spaces.length, 1, "asked first")
            Nav.pick("connection:sure:p99:9").press()
            tryVerify(() => Backend.sharedConnections.list.length === 2, 5000)
            tryVerify(() => Nav.pick("connection:p99:9") === null, 5000)
        }

        function test_a_space_not_joined_here_says_so() {
            make()
            read()
            const now = Backend.sharedConnections
            Backend.sharedConnections = Object.assign({}, now, { spaces: now.spaces.concat([{ space: "far", name: "Far Away" }]) })
            tryVerify(() => Nav.pick("connection:spaces:p99:9") !== null)
            Nav.pick("connection:spaces:p99:9").press()
            tryVerify(() => Nav.pick("connection:space:9:far") !== null)
            compare(Nav.pick("connection:space:9:far").text, "Join this space here first")
            compare(Nav.pick("connection:turn:9:far"), null)
        }

        function test_two_people_of_the_same_name_are_told_apart_by_their_username() {
            make()
            read()
            Backend.keepConnections("juniper", { read: true, error: "", everyone: true, connect: null, list: [row(15, "Alan Smith", "alan.s", false), row(14, "Alan Smith", "asmith", false), row(13, "Ada Lovelace", "ada", true), row(12, "", "grace", false), row(11, "Mary Shaw", null, false)] })
            tryVerify(() => Nav.pick("connection:who:juniper:11") !== null, 5000)
            compare([15, 14, 13, 12, 11].map(id => Nav.pick("connection:who:juniper:" + id).text), ["Claude · Alan Smith @alan.s", "Claude · Alan Smith @asmith", "Claude · You", "Claude · @grace", "Claude · Mary Shaw"])
            compare([15, 14, 13].map(id => Nav.pick("connection:end:juniper:" + id).Accessible.name), ["Disconnect Claude for Alan Smith @alan.s", "Disconnect Claude for Alan Smith @asmith", "Disconnect Claude"])
            Nav.pick("connection:end:juniper:14").press()
            tryVerify(() => Nav.pick("connection:ask:juniper:14") !== null)
            compare(Nav.pick("connection:ask:juniper:14").text.split("?")[0], "Disconnect Claude for Alan Smith @asmith")
        }

        function test_a_space_s_name_over_other_people_s_is_whole_at_every_size_data() { return sizes() }

        function test_a_space_s_name_over_other_people_s_is_whole_at_every_size(d) {
            Theme.textScale = d.scale || 1
            make([], d.w)
            read()
            const whose = Nav.pick("connections:whose:juniper"), name = Nav.pick("connections:whose:juniper:name")
            compare(name.text, "Juniper Goods")
            compare(whose.text, "Other people's")
            for (const words of [name, whose]) {
                verify(!words.truncated, words.text)
                verify(words.contentWidth <= words.width + 0.5, words.text + " " + words.contentWidth + " " + words.width)
                const at = words.mapToItem(name.parent, 0, 0)
                verify(at.x >= 0 && at.x + words.width <= name.parent.width && at.y >= 0 && at.y + words.height <= name.parent.height, words.text)
            }
            verify(name.y + name.height <= whose.y + 0.5 || name.x + name.width <= whose.x, "the two never overlap")
            if (d.w > 400)
                compare(name.lineCount, 1)
        }

        function test_the_one_address_and_the_steps_at_every_size_data() { return sizes() }

        function test_the_one_address_and_the_steps_at_every_size(d) {
            Theme.textScale = d.scale || 1
            make([], d.w)
            read()
            compare(Nav.pick("connections:address:p99").text, "https://p99.example.com/mcp")
            for (const client of ["Claude", "Claude Code", "Codex", "ChatGPT"]) {
                compare(Nav.pick("connections:step:p99:" + client + ":0"), null, "the steps start closed")
                Nav.pick("connections:how:p99:" + client).turn()
                tryVerify(() => Nav.pick("connections:step:p99:" + client + ":0") !== null)
            }
            compare(Nav.pick("connections:step:p99:Claude:0"), null, "one is open at a time")
            const list = Nav.pick("connections:list").parent
            const all = texts(list, []).join("\n")
            verify(all.indexOf("Business, Enterprise and Edu") > 0)
            verify(!/Plus|Pro\b/.test(all), all)
            compare(all.split("https://p99.example.com/mcp").length, 2, "one address, shown once")
            Nav.pick("connections:how:p99:Claude Code").turn()
            tryVerify(() => Nav.pick("connections:command:p99") !== null)
            compare(Nav.pick("connections:command:p99").text, "claude mcp add --transport http p99 https://p99.example.com/mcp")
            Nav.pick("connections:how:p99:Codex").turn()
            tryVerify(() => Nav.pick("connections:command:p99") !== null && Nav.pick("connections:command:p99").text === "codex mcp add p99 --url https://p99.example.com/mcp")
            said.clear()
            Nav.pick("connections:address:p99:copy").press()
            compare(said.count, 1)
            compare(said.signalArguments[0][0], "Copied the address.")
            Nav.pick("connection:spaces:p99:9").press()
            wait(50)
            fits(list, list, d.w)
        }

        function fits(item, list, room) {
            if (!item.visible)
                return
            const right = item.mapToItem(list, item.width, 0).x
            verify(right <= list.width + 0.5, item + " ends at " + right + " of " + list.width)
            for (const c of item.children || [])
                fits(c, list, room)
        }

        function test_not_signed_in_offers_the_sign_in_and_still_shows_what_the_spaces_know() {
            make()
            read()
            Backend.sharedConnections = Object.assign({}, Backend.noShared, { state: "out" })
            tryVerify(() => Nav.pick("connections:signin") !== null)
            compare(Nav.pick("connections:address:p99").text, "https://p99.example.com/mcp", "a linked space gives the address")
            compare(Nav.pick("connection:who:juniper:4").text, "Claude · You")
            compare(Nav.pick("connections:whose:juniper").text, "Everyone's")
            Nav.pick("connections:signin").press()
            compare(Nav.view, "door")
        }

        function test_a_space_that_is_not_linked_keeps_its_own_address() {
            make()
            read()
            own("studio")
            tryVerify(() => Nav.pick("connections:address:studio") !== null)
            compare(Nav.pick("connections:address:studio").text, "https://board.studio.example/_p99/mcp")
            compare(Nav.pick("connections:said:studio").text, "No one is connected through Claude or ChatGPT.")
            Nav.pick("connections:how:studio:Claude Code").turn()
            tryVerify(() => Nav.pick("connections:command:studio") !== null)
            own("studio", { connect: null })
            tryVerify(() => Nav.pick("connections:address:studio") === null)
            verify(/has no address of its own/.test(Nav.pick("connections:own:studio").text))
        }

        function test_an_unreachable_space_or_board_says_so_once() {
            make()
            read()
            Backend.keepConnections("studio", { read: false, error: "P99 is offline.", everyone: false, connect: null, list: [] })
            compare(Nav.pick("connections:said:studio").text, "P99 is offline.")
            Backend.sharedConnections = Object.assign({}, Backend.sharedConnections, { state: "failed", error: "P99 is offline.", list: [], spaces: [] })
            compare(Nav.pick("connections:failed").text, "P99 is offline.")
            compare(Nav.pick("connections:said:studio"), null)
            Nav.pick("connections:again").press()
            tryVerify(() => Backend.sharedConnections.state === "read", 5000)
        }
    }
}
