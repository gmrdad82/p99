import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1440
    height: 1100

    Component { id: appComponent; App {} }
    Component { id: facesComponent; Faces {} }

    QtObject {
        id: handset
        property bool dark: false
        property real textScale: 1
        property bool stillMotion: false
        property string systemFont: "Handset Sans"
        property string systemMono: "Handset Mono"
    }

    TestCase {
        name: "People"
        when: windowShown

        property var device: null

        function initTestCase() {
            Theme.still = true
            device = Theme.device
            Theme.device = handset
        }

        function cleanup() {
            handset.textScale = 1
            Theme.touch = false
            Theme.font = "default"
        }

        function cleanupTestCase() {
            Theme.device = device
            Theme.touch = false
        }

        function make(args, w, h) {
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(args), width: w, height: h })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 5000)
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
            return [{ tag: "phone", w: 411, h: 900, args: ["touch=1"], scale: 0.8, size: 24 }, { tag: "tablet", w: 1032, h: 1376, args: ["touch=1"], scale: 1, size: 24 }, { tag: "desktop", w: 1440, h: 1100, args: [], scale: 1, size: 24 }]
        }

        function test_a_card_shows_everyone_who_took_part_newest_first_then_one_time(d) {
            handset.textScale = d.scale
            const app = make(d.args, d.w, d.h)
            const at = Backend.findCard("BUG-24")
            const people = JSON.parse(Backend.lanes[at.lane].get(at.index).people)
            compare(people.map(x => x.who + (x.agent ? "+" + x.via : "")), ["tomas.r", "mira+claude", "lena.b", "jun+codex", "mira"])
            const three = Backend.findCard("FTR-17")
            compare(JSON.parse(Backend.lanes[three.lane].get(three.index).people).map(x => x.who + (x.agent ? "+" + x.via : "")), ["mira+claude", "mira+astra", "mira"])
            const narrow = Nav.cls === "narrow"
            if (narrow)
                Nav.lane = Nav.page = at.lane
            let list = null
            tryVerify(() => (list = Nav.pick("lanelist:" + Nav.cls + ":" + at.lane)) !== null, 5000)
            let tile = null
            tryVerify(() => (tile = Nav.pick("tile:BUG-24")) !== null && tile.width > 0, 5000)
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

        function test_the_faces_grow_with_the_text_to_half_again_and_keep_the_time_and_the_owner_clear_data() {
            return [{ tag: "phone 0.8", w: 411, scale: 0.8, face: 24 }, { tag: "phone 1.0", w: 411, scale: 1, face: 30 }, { tag: "phone 1.3", w: 411, scale: 1.3, face: 36 }, { tag: "phone 2.0", w: 411, scale: 2, face: 36 },
                    { tag: "small phone 1.3", w: 320, scale: 1.3, face: 36 }, { tag: "small phone 2.0", w: 320, scale: 2, face: 36 },
                    { tag: "desktop 0.8", w: 1440, scale: 0.8, face: 24 }, { tag: "desktop 1.3", w: 1440, scale: 1.3, face: 31 }, { tag: "desktop 2.0", w: 1440, scale: 2, face: 36 }]
        }

        function test_the_faces_grow_with_the_text_to_half_again_and_keep_the_time_and_the_owner_clear(d) {
            handset.textScale = d.scale
            make(d.w < 600 ? ["touch=1"] : [], d.w, 1000)
            const at = Backend.findCard("BUG-24")
            if (Nav.cls === "narrow")
                Nav.lane = Nav.page = at.lane
            let tile = null
            tryVerify(() => { if (Nav.pick("lanelist:" + Nav.cls + ":" + at.lane)) Nav.pick("lanelist:" + Nav.cls + ":" + at.lane).positionViewAtIndex(at.index, ListView.Beginning); return (tile = Nav.pick("tile:BUG-24")) !== null && tile.width > 0 }, 5000)
            const shown = faces(tile)
            verify(shown.length >= 1)
            for (const f of shown) {
                compare(f.width, d.face)
                for (const b of all(f, "face-badge", []))
                    verify(Math.abs(b.width / f.width - 17 / 28) < 0.01)
            }
            const more = all(tile, "card-more", [])
            compare(shown.length + (more.length ? Number(more[0].children[0].text.slice(1)) : 0), 5)
            const time = all(tile, "card-ago", [])[0]
            const owner = all(tile, "card-assignee", [])[0]
            verify(time.mapToItem(tile, time.width, 0).x <= owner.mapToItem(tile, 0, 0).x, "the time ends before the owner")
            const last = more.length ? more[0] : shown[shown.length - 1]
            verify(last.mapToItem(tile, last.width, 0).x <= time.mapToItem(tile, 0, 0).x, "the faces end before the time")
        }

        function test_a_face_says_who_and_when_and_the_row_reads_the_whole_list() {
            make([], 1440, 900)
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

        function test_someone_whose_role_differs_by_project_is_said_to_have_each_role_on_its_own_projects() {
            make([], 1440, 1100)
            const said = "Owner in Checkout, Viewer in every other project"
            const name = Backend.people.get(0).username
            compare(Backend.people.get(0).roleWords, Backend.roleName(Backend.people.get(0).role))
            Backend.impl.state.people.find(p => p.username === name).roles = [{ role: "owner", projects: ["Checkout"] }, { role: "viewer", projects: null }]
            Backend.loadPeople(Backend.space)
            tryVerify(() => Backend.people.get(0).roleWords === said, 5000)
            Nav.go("me")
            tryVerify(() => (Nav.items["person:role:" + name] || []).length > 0, 5000)
            compare(Nav.items["person:role:" + name][0].text, said)
            Nav.go("board")
        }

        function test_the_card_page_wears_the_mark_on_the_face_and_never_after_the_name_data() {
            return [{ tag: "filed by", key: "BUG-26", said: "Claude for jun" }, { tag: "comments", key: "BUG-12", said: "Claude for tomas.r" }]
        }

        function test_the_card_page_wears_the_mark_on_the_face_and_never_after_the_name(d) {
            const app = make([], 1440, 1100)
            Nav.open(d.key, "juniper")
            const named = () => marks(app, []).filter(m => m.person.length > 0)
            tryVerify(() => named().some(m => m.said === d.said), 5000, JSON.stringify(named().map(m => m.said)))
            for (const m of named())
                compare(m.parent.parent.objectName, "face-badge", m.said)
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
            tryVerify(() => { const at = Backend.findCard("BUG-24"); return at && JSON.parse(Backend.lanes[at.lane].get(at.index).people)[0].who === "mira" }, 5000)
            const at = Backend.findCard("BUG-24")
            compare(JSON.parse(Backend.lanes[at.lane].get(at.index).people).map(x => x.who + (x.agent ? "+" + x.via : "")), ["mira", "tomas.r", "mira+claude", "lena.b", "jun+codex"])
        }
    }
}
