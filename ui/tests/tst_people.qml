import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1440
    height: 1100

    Component { id: appComponent; App {} }
    Component { id: facesComponent; Faces {} }

    TestCase {
        name: "People"
        when: windowShown

        function initTestCase() { Theme.still = true }

        function make(args, w, h) {
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(args), width: w, height: h })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 3000)
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 3000)
            return app
        }

        function all(item, name, out) {
            if (item.objectName === name && item.visible)
                out.push(item)
            for (const c of item.children || [])
                all(c, name, out)
            return out
        }

        function faces(item) {
            return all(item, "card-last", []).concat(all(item, "card-next", [])).filter(f => f.width > 0)
        }

        function p(who, via, minutes) {
            return { who: who, name: "", agent: via !== null, via: via || "", at: new Date(Backend.now - minutes * 60000).toISOString() }
        }

        function row(list, room, size) {
            const r = createTemporaryObject(facesComponent, top, { people: JSON.stringify(list), space: "juniper", time: Backend.ago(list[0].at), room: room, size: size || 28 })
            verify(r)
            return r
        }

        function test_a_card_shows_everyone_who_took_part_newest_first_then_one_time_data() {
            return [{ tag: "phone", w: 411, h: 900, args: ["touch=1"], size: 28 }, { tag: "tablet", w: 1032, h: 1376, args: ["touch=1"], size: 24 }, { tag: "desktop", w: 1440, h: 1100, args: [], size: 24 }]
        }

        function test_a_card_shows_everyone_who_took_part_newest_first_then_one_time(d) {
            const app = make(d.args, d.w, d.h)
            const at = Backend.findCard("BUG-24")
            const people = JSON.parse(Backend.lanes[at.lane].get(at.index).people)
            compare(people.map(x => x.who + (x.agent ? "+" + x.via : "")), ["tomas.r", "mira+claude", "lena.b", "jun+codex", "mira"])
            const three = Backend.findCard("FTR-17")
            compare(JSON.parse(Backend.lanes[three.lane].get(three.index).people).map(x => x.who + (x.agent ? "+" + x.via : "")), ["mira+claude", "mira+astra", "mira"])
            const narrow = Nav.cls === "narrow"
            if (narrow)
                Nav.lane = at.lane
            let list = null
            tryVerify(() => (list = Nav.pick("lanelist:" + Nav.cls + ":" + at.lane)) !== null, 2000)
            let tile = null
            tryVerify(() => (tile = Nav.pick("tile:BUG-24")) !== null && tile.width > 0, 3000)
            const shown = faces(tile)
            compare(shown.map(f => f.who), ["tomas.r", "mira", "lena.b", "jun"])
            compare(shown.map(f => f.agent), [false, true, false, true])
            for (const f of shown)
                compare(f.width, d.size)
            compare(all(tile, "card-more", []).length, 1)
            const time = all(tile, "card-ago", [])
            compare(time.length, 1)
            compare(time[0].text, Backend.ago(people[0].at))
            const owner = all(tile, "card-assignee", [])[0]
            compare(owner.width, d.size)
            verify(time[0].mapToItem(tile, time[0].width, 0).x + 8 <= owner.mapToItem(tile, 0, 0).x)
        }

        function test_the_mark_stands_on_the_corner_as_the_approved_picture_has_it() {
            const r = row([p("mira", "claude", 1), p("mira", "codex", 700)], 400)
            const shown = faces(r)
            compare(shown.length, 2)
            compare(shown[1].x - shown[0].x, 27)
            verify(shown[0].z > shown[1].z, "the leftmost lies on top")
            for (const f of shown) {
                const b = all(f, "face-badge", [])[0]
                compare([b.width, b.height, b.x + b.width - f.width, b.y + b.height - f.height], [17, 17, 5, 4])
            }
            const drawn = findChild(shown[1], "agent-shape")
            verify(drawn)
            compare(drawn.data[0].fillColor, Qt.color("#0b0c10"))
            compare(all(row([p("mira", null, 1)], 400), "face-badge", []).length, 0)
        }

        function test_the_narrower_the_row_the_fewer_the_faces_and_the_time_stays() {
            const list = [p("tomas.r", null, 3), p("mira", "claude", 60), p("lena.b", null, 240), p("jun", "codex", 900), p("mira", null, 2900), p("noor", null, 3000)]
            const seen = []
            for (let room = 260; room >= 60; room -= 4) {
                const r = row(list, room)
                const n = faces(r).length
                const more = all(r, "card-more", [])
                verify(n >= 1 && n <= 4)
                verify(r.width <= room, "room " + room + " takes " + r.width)
                if (more.length)
                    compare(r.count + r.hidden, 6)
                if (seen.indexOf(n) < 0)
                    seen.push(n)
            }
            compare(seen, [4, 3, 2, 1])
            compare(faces(row(list.slice(0, 4), 200)).length, 4)
        }

        function test_a_face_says_who_and_when_and_the_row_reads_the_whole_list() {
            const r = row([p("tomas.r", null, 3), p("mira", "claude", 60), p("lena.b", null, 240), p("jun", "codex", 900), p("mira", null, 2900)], 400)
            compare(faces(r)[1].said, "Claude for Mira Okafor, 1h")
            compare(r.Accessible.name, "Took part: Tomas Reyes, 3m; Claude for Mira Okafor, 1h; Lena Brandt, 4h; Codex for Jun Takahashi, 15h; Mira Okafor, 2d")
        }

        function marks(item, out) {
            if (item.known !== undefined && item.person !== undefined && item.visible)
                out.push(item)
            for (const c of item.children || [])
                marks(c, out)
            return out
        }

        function test_the_card_page_wears_the_mark_on_the_face_and_never_after_the_name_data() {
            return [{ tag: "filed by", key: "BUG-26", said: "Claude for jun" }, { tag: "comments", key: "BUG-12", said: "Claude for tomas.r" }]
        }

        function test_the_card_page_wears_the_mark_on_the_face_and_never_after_the_name(d) {
            const app = make([], 1440, 1100)
            Nav.open(d.key, "juniper")
            const named = () => marks(app, []).filter(m => m.person.length > 0)
            tryVerify(() => named().some(m => m.said === d.said), 3000, JSON.stringify(named().map(m => m.said)))
            for (const m of named())
                compare(m.parent.objectName, "face-badge", m.said)
            for (const b of all(app, "face-badge", []))
                verify(b.parent.width >= 20, "a face of " + b.parent.width + " is large enough to read its mark")
        }

        function test_an_answer_with_only_the_last_one_still_shows_them() {
            const c = Backend.row({ key: "BUG-1", last: { username: "mira", name: "Mira Okafor", agent: true, via: "claude", at: "2026-12-19T09:00:00Z" } })
            compare(JSON.parse(c.people).map(x => [x.who, x.agent, x.via]), [["mira", true, "claude"]])
            compare(Backend.row({ key: "BUG-2", last: null }).people, "")
        }

        function test_your_own_move_puts_you_first() {
            make([], 1440, 1100)
            Backend.move("BUG-24", "planned", 0)
            tryVerify(() => { const at = Backend.findCard("BUG-24"); return at && JSON.parse(Backend.lanes[at.lane].get(at.index).people)[0].who === "mira" }, 3000)
            const at = Backend.findCard("BUG-24")
            compare(JSON.parse(Backend.lanes[at.lane].get(at.index).people).map(x => x.who + (x.agent ? "+" + x.via : "")), ["mira", "tomas.r", "mira+claude", "lena.b", "jun+codex"])
        }
    }
}
