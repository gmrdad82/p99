import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1440
    height: 1376

    Component { id: appComponent; App {} }

    TestCase {
        name: "AllSpacesSheet"
        when: windowShown

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
        }

        function initTestCase() {
            Theme.still = true
        }

        function cleanup() {
            Nav.projectSheet = false
            Nav.spaceSheet = false
            Theme.touch = false
        }

        function make(w, h) {
            wait(0)
            Nav.composing = false
            Nav.sheet = ""
            Nav.view = "board"
            Nav.projectSheet = false
            Theme.touch = w < 1200
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "kept=1"], width: w, height: h })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 5000)
            tryVerify(() => Backend.spaces.count === 3 && Backend.sorts.projects === "smart", 5000)
            return app
        }

        function texts(item, out) {
            if (!item)
                return out
            if (item.visible && item.text !== undefined && typeof item.text === "string")
                out.push(item.text)
            for (const c of item.children || [])
                texts(c, out)
            return out
        }

        function test_new_project_in_all_spaces_data() {
            return [
                { tag: "phone", w: 393, h: 852, entry: "psheet:newproject" },
                { tag: "tablet", w: 1032, h: 1376, entry: "rail:newproject" },
                { tag: "desktop", w: 1440, h: 900, entry: "rail:newproject" }
            ]
        }

        function test_new_project_in_all_spaces(d) {
            make(d.w, d.h)
            Backend.setAllSpaces(true)
            tryVerify(() => Backend.allSpaces && Backend.projectSpaces().length === 3, 5000)
            verify(Backend.canAddProject())
            if (Nav.cls === "narrow")
                Nav.projectSheet = true
            tryVerify(() => Nav.pick(d.entry) !== null, 5000)
            Nav.projectSheet = false
            Nav.sheet = "project"
            tryVerify(() => Nav.pick("project:space") !== null && Nav.pick("project:name") !== null, 5000)
            const places = Backend.projectSpaces()
            const box = Nav.pick("project:space")
            compare(box.count, 3)
            compare(places[box.currentIndex].slug, Backend.space)
            const to = (box.currentIndex + 1) % 3
            box.currentIndex = to
            box.activated(to)
            Nav.pick("project:name").text = "Mobile web"
            mouseClick(Nav.pick("project:add"))
            tryCompare(Nav, "sheet", "", 5000)
            tryCompare(Backend, "project", "Mobile web", 5000)
            compare(Backend.space, places[to].slug)
        }

        function names(m) {
            const out = []
            for (let i = 0; i < m.count; ++i)
                out.push(m.get(i).name)
            return out
        }

        function each() {
            const out = []
            for (let i = 0; i < Backend.spaces.count; ++i) {
                const s = Backend.spaces.get(i)
                Backend.selectSpace(s.slug)
                const mine = (Backend.projectsBySpace[s.slug] || []).map(p => p.name)
                tryVerify(() => Backend.space === s.slug && mine.length > 0 && names(Backend.projects).concat(names(Backend.forgotten)).sort().join("|") === mine.slice().sort().join("|"), 5000, s.slug)
                wait(50)
                let open = 0
                for (const m of [Backend.projects, Backend.forgotten])
                    for (let j = 0; j < m.count; ++j)
                        open += m.get(j).cards
                out.push({ slug: s.slug, name: s.name, front: names(Backend.projects), forgotten: names(Backend.forgotten), archived: names(Backend.archived), open: open })
            }
            return out
        }

        function openSheet() {
            Nav.projectSheet = true
            tryVerify(() => Nav.pick("psheet:all") !== null, 5000)
            let was = -1
            tryVerify(() => { const y = Nav.pick("psheet:all").mapToItem(top, 0, 0).y; const still = y === was; was = y; return still }, 5000)
        }

        function bring(it) {
            let f = it.parent
            while (f && f.contentY === undefined)
                f = f.parent
            if (!f)
                return
            const y = it.mapToItem(f.contentItem, 0, 0).y
            if (y < f.contentY || y + it.height > f.contentY + f.height)
                f.contentY = Math.max(0, Math.min(f.contentHeight - f.height, y - f.height / 3))
        }

        function tap(name) {
            tryVerify(() => Nav.pick(name) !== null, 5000, name)
            waitForItemPolished(Nav.pick(name).parent)
            bring(Nav.pick(name))
            let was = ""
            tryVerify(() => { const it = Nav.pick(name); const p = it.mapToItem(top, 0, 0); const now = p.x + "," + p.y + "," + it.height; const still = now === was; was = now; return still }, 5000, name)
            wait(20)
            mouseClick(Nav.pick(name))
        }

        function yOf(name) {
            const it = Nav.pick(name)
            verify(it, name)
            return it.mapToItem(top, 0, 0).y
        }

        function faces_data() {
            return [
                { tag: "phone", w: 393, h: 852 },
                { tag: "tablet", w: 1032, h: 1376 },
                { tag: "desktop", w: 1440, h: 900 }
            ]
        }

        function test_one_space_sheet_is_unchanged_data() { return faces_data() }

        function test_one_space_sheet_is_unchanged(d) {
            make(d.w, d.h)
            Backend.selectSpace("studio")
            tryVerify(() => Backend.forgotten.count === 3 && Backend.archived.count === 1, 5000)
            openSheet()
            compare(Nav.pick("psheet:title").text, "Side Studio")
            verify(Nav.pick("psheet:spaces"), "Switch space")
            verify(findChild(Nav.pick("psheet:all"), "psheet-tick").visible)
            verify(texts(Nav.pick("psheet:all"), []).indexOf(Backend.openCount() + " open") >= 0)
            compare(Nav.pick("psheet:space:studio"), null)
            verify(Nav.pick("psheet:Studio website"))
            compare(Nav.pick("psheet:juniper/Storefront"), null)
            verify(texts(Nav.pick("psheet:forgotten"), []).indexOf("Forgotten · 3") >= 0)
            verify(texts(Nav.pick("psheet:archived"), []).indexOf("Archived · 1") >= 0)
            tap("psheet:forgotten")
            tryVerify(() => Nav.pick("psheet:Podcast") !== null, 5000)
            compare(texts(Nav.pick("psheet:Podcast"), []).indexOf("Side Studio"), -1)
            tap("psheet:Podcast")
            tryVerify(() => Backend.project === "Podcast" && Backend.space === "studio" && !Backend.allSpaces, 5000)
            if (d.tag === "desktop") {
                verify(Nav.pick("rail:forgotten").visible)
                compare(Nav.pick("rail:forgotten").count, "3")
                compare(Nav.pick("rail:archived").count, "1")
            }
        }

        function test_all_spaces_sheet_lists_every_space_data() { return faces_data() }

        function test_all_spaces_sheet_lists_every_space(d) {
            make(d.w, d.h)
            const one = each()
            const forgotten = one.reduce((n, s) => n + s.forgotten.length, 0)
            const archived = one.reduce((n, s) => n + s.archived.length, 0)
            const open = one.reduce((n, s) => n + s.open, 0)
            verify(one.filter(s => s.forgotten.length > 0).length >= 2, JSON.stringify(one))
            verify(one.filter(s => s.archived.length > 0).length >= 2, JSON.stringify(one))
            Backend.setAllSpaces(true)
            tryVerify(() => Backend.allSpaces, 5000)
            tryVerify(() => Backend.forgottenAll.count === forgotten && Backend.archivedAll.count === archived && Backend.everyOpen === open, 5000)
            openSheet()
            compare(Nav.pick("psheet:title").text, "All spaces")
            verify(Nav.pick("psheet:spaces"), "Switch space stays")
            const all = Nav.pick("psheet:all")
            verify(findChild(all, "psheet-tick").visible, "All projects is the checked row")
            verify(texts(all, []).indexOf(open + " open") >= 0, JSON.stringify(texts(all, [])))
            let y = yOf("psheet:all")
            verify(one.some(s => s.front.length === 0), "a space whose projects are all forgotten")
            for (const s of one) {
                if (!s.front.length) {
                    compare(Nav.pick("psheet:space:" + s.slug), null)
                    continue
                }
                const head = yOf("psheet:space:" + s.slug)
                verify(head > y, s.slug + " follows in the person's order")
                verify(texts(Nav.pick("psheet:space:" + s.slug).parent, []).indexOf(s.name) >= 0, s.name)
                y = head
                for (const p of s.front) {
                    const row = Nav.pick("psheet:" + s.slug + "/" + p)
                    verify(row, s.slug + "/" + p)
                    verify(row.mapToItem(top, 0, 0).y > y, p + " sits under " + s.name)
                    verify(!findChild(row, "psheet-tick").visible)
                    const info = (Backend.frontBySpace[s.slug] || []).find(x => x.name === p)
                    verify(texts(row, []).indexOf(info.cards + " open") >= 0, p)
                    y = row.mapToItem(top, 0, 0).y
                }
                for (const p of s.forgotten)
                    compare(Nav.pick("psheet:" + s.slug + "/" + p), null)
            }
            const fold = Nav.pick("psheet:forgotten")
            verify(fold && fold.visible)
            verify(texts(fold, []).indexOf("Forgotten · " + forgotten) >= 0, JSON.stringify(texts(fold, [])))
            verify(texts(Nav.pick("psheet:archived"), []).indexOf("Archived · " + archived) >= 0)
            tap("psheet:forgotten")
            for (const s of one)
                for (const p of s.forgotten) {
                    tryVerify(() => Nav.pick("psheet:" + s.slug + "/" + p) !== null, 5000, s.slug + "/" + p)
                    verify(texts(Nav.pick("psheet:" + s.slug + "/" + p), []).indexOf(s.name) >= 0, p + " names its space")
                }
            tap("psheet:archived")
            for (const s of one)
                for (const p of s.archived) {
                    tryVerify(() => Nav.pick("psheet:" + s.slug + "/" + p) !== null, 5000, s.slug + "/" + p)
                    verify(texts(Nav.pick("psheet:" + s.slug + "/" + p), []).indexOf(s.name) >= 0, p + " names its space")
                }
            if (d.tag === "desktop") {
                Nav.projectSheet = false
                tryVerify(() => !Nav.pick("psheet:all"), 5000)
                const rf = Nav.pick("rail:forgotten")
                verify(rf && rf.visible)
                compare(rf.count, String(forgotten))
                compare(Nav.pick("rail:archived").count, String(archived))
                compare(Nav.pick("rail:all").count, String(open))
                tap("rail:forgotten")
                const s = one.find(x => x.forgotten.length > 0)
                tryVerify(() => Nav.pick("rail:" + s.slug + "/" + s.forgotten[0]) !== null, 5000)
                compare(Nav.pick("rail:" + s.slug + "/" + s.forgotten[0]).note, s.name)
                for (const g of one)
                    for (const p of g.front)
                        verify(Nav.pick("rail:" + g.slug + "/" + p), g.slug + "/" + p)
            }
            if (d.tag === "tablet") {
                Nav.projectSheet = false
                tryVerify(() => !Nav.pick("psheet:all"), 5000)
                verify(Nav.pick("rail:forgotten"))
                verify(Nav.pick("rail:archived"))
                for (const g of one) {
                    compare(Nav.pick("rail:space:" + g.slug) !== null, g.front.length > 0, g.slug)
                    for (const p of g.front)
                        verify(Nav.pick("rail:" + g.slug + "/" + p), g.slug + "/" + p)
                }
                compare(Nav.pick("rail:Studio website"), null)
                tap("rail:all")
                verify(Backend.allSpaces, "All projects keeps All spaces")
                tap("rail:forgotten")
                tryVerify(() => Nav.projectSheet && Nav.pick("psheet:title") !== null && Nav.pick("psheet:title").text === "All spaces", 5000)
                Nav.projectSheet = false
                tryVerify(() => !Nav.pick("psheet:all"), 5000)
                openSheet()
            }
            if (d.tag === "desktop")
                openSheet()
            tap("psheet:all")
            tryVerify(() => !Nav.projectSheet, 5000)
            verify(Backend.allSpaces, "All projects keeps All spaces")
            openSheet()
            const pick = one[1]
            tap("psheet:" + pick.slug + "/" + pick.front[0])
            tryVerify(() => Backend.allSpaces && Backend.isChosen(pick.slug, pick.front[0]) && Backend.project === pick.front[0], 5000)
            tryVerify(() => Backend.lanes.some(m => m.count > 0) && Backend.lanes.every(m => { for (let i = 0; i < m.count; ++i) if (m.get(i).project !== pick.front[0]) return false; return true }), 5000)
        }
    }
}
