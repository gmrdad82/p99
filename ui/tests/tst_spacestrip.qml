import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1920
    height: 1200

    Component { id: appComponent; App {} }

    TestCase {
        name: "SpaceStrip"
        when: windowShown

        function initTestCase() {
            Theme.still = true
        }

        function cleanup() {
            Nav.spaceSheet = false
            Nav.composing = false
            Nav.sheet = ""
            Theme.touch = false
            Backend.setRailFolded(false)
        }

        function make(w, more, touch) {
            wait(0)
            Nav.view = "board"
            Nav.sheet = ""
            Nav.spaceSheet = false
            Theme.touch = !!touch
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(more || []), width: w, height: 1100 })
            verify(app)
            tryVerify(() => Backend.ready && app.started && Backend.lanes.some(m => m.count > 0), 5000)
            Backend.setAssignee("")
            return app
        }

        function logos() {
            const out = []
            for (let i = 0; i < Backend.spaces.count; ++i) {
                const it = Nav.pick("top:space:" + Backend.spaces.get(i).slug)
                if (it)
                    out.push(it)
            }
            return out.sort((a, b) => a.x - b.x)
        }

        function limit(username, projects) {
            const at = Backend.impl.state
            at.people = at.people.map(p => p.username === username ? Object.assign({}, p, { projects: projects }) : p)
            for (let i = 0; i < Backend.spaces.count; ++i)
                Backend.loadPeople(Backend.spaces.get(i).slug)
        }

        function row() {
            return Backend.peopleHere().map(p => p.username)
        }

        function lit(it) {
            return findChild(it, "strip-frame").opacity === 1
        }

        function faint(it) {
            return findChild(it, "space-chip").opacity < 0.6
        }

        function test_a_logo_shows_its_space_and_again_all_of_them_data() {
            return [{ tag: "wide", w: 1440 }, { tag: "half", w: 960 }, { tag: "tablet", w: 820, touch: true }]
        }
        function test_a_logo_shows_its_space_and_again_all_of_them(d) {
            make(d.w, [], d.touch)
            Backend.setAllSpaces(true)
            tryVerify(() => logos().length === Backend.spaces.count, 5000)
            const all = logos()
            compare(all.length, 3)
            for (let i = 1; i < all.length; ++i)
                verify(all[i].x - all[i - 1].x - all[i - 1].width >= 12, "the logos don't touch")
            tryVerify(() => all.every(it => !lit(it) && !faint(it)), 5000)
            const slug = Backend.spaces.get(1).slug
            mouseClick(all[1])
            tryVerify(() => !Backend.allSpaces && Backend.space === slug, 5000)
            tryVerify(() => logos().every((it, i) => i === 1 ? lit(it) && !faint(it) : !lit(it) && faint(it)), 5000)
            compare(logos()[1].Accessible.name, Backend.spaces.get(1).name)
            compare(logos()[1].Accessible.checked, true)
            wait(400)
            mouseClick(logos()[1])
            tryVerify(() => Backend.allSpaces, 5000)
            tryVerify(() => logos().every(it => !lit(it) && !faint(it)), 5000)
        }

        function test_the_keyboard_presses_a_logo() {
            make(1440)
            Backend.setAllSpaces(true)
            const it = logos()[2]
            verify(it.activeFocusOnTab)
            it.forceActiveFocus()
            keyClick(Qt.Key_Space)
            tryCompare(Backend, "space", Backend.spaces.get(2).slug, 5000)
            compare(Backend.allSpaces, false)
        }

        function test_one_space_is_a_name_and_no_button() {
            make(1440, ["spaces=1"])
            tryCompare(Backend.spaces, "count", 1, 5000)
            compare(logos().length, 0)
            compare(Nav.pick("top:space-name").text, Backend.spaces.get(0).name)
            compare(Nav.pick("top:spaces"), null)
        }

        function test_many_spaces_stand_behind_a_count_data() {
            return [{ tag: "wide", w: 1440 }, { tag: "half", w: 960 }, { tag: "narrow", w: 720 }, { tag: "tablet", w: 720, touch: true }]
        }
        function test_many_spaces_stand_behind_a_count(d) {
            make(d.w, ["spaces=7"], d.touch)
            tryVerify(() => Backend.spaces.count >= 5, 5000)
            const n = Backend.spaces.count
            Backend.setAllSpaces(true)
            Backend.selectProject(Backend.projects.get(0).name)
            Backend.setAllSpaces(true)
            const strip = logos()[0].parent
            tryVerify(() => logos().length + strip.more === n, 5000)
            verify(strip.implicitWidth <= strip.room + 1 || logos().length === 1, strip.implicitWidth + " in " + strip.room)
            const find = Nav.pick("top:search")
            verify(strip.mapToItem(top, strip.implicitWidth, 0).x < find.mapToItem(top, 0, 0).x)
            const last = Backend.spaces.get(n - 1).slug
            Backend.selectSpace(last)
            tryVerify(() => Nav.pick("top:space:" + last) !== null, 5000, "the space in use always shows")
            if (strip.more > 0) {
                mouseClick(Nav.pick("top:spaces"))
                tryCompare(Nav, "spaceSheet", true, 5000)
            }
        }

        function test_the_project_stands_once_and_waiting_keeps_its_name() {
            make(1440)
            compare(Nav.pick("top:crumb"), null)
            Backend.selectProject("Checkout")
            tryVerify(() => Nav.pick("top:crumb") && Nav.pick("top:crumb").text === "Checkout", 5000)
            compare(Nav.pick("top:title"), null)
            Backend.setRailFolded(true)
            tryVerify(() => Nav.pick("top:title") && Nav.pick("top:title").text === "Checkout", 5000)
            compare(Nav.pick("top:crumb"), null)
            Backend.setRailFolded(false)
            Nav.go("waiting")
            tryVerify(() => Nav.pick("top:crumb") && Nav.pick("top:crumb").text === "Waiting on you", 5000)
            compare(Nav.pick("top:title"), null)
            compare(logos().length, 0)
        }

        function test_the_people_are_those_who_can_open_the_project() {
            make(1440)
            const who = Backend.impl.state.people.map(p => p.username)
            const one = who[who.length - 1]
            limit(one, { juniper: ["Checkout"], studio: [] })
            tryVerify(() => Backend.peopleBySpace.studio && !Backend.peopleBySpace.studio.some(p => p.username === one), 5000)
            Backend.setAllSpaces(true)
            verify(row().indexOf(one) >= 0, "all spaces has everyone")
            Backend.chooseProjects([{ space: "juniper", name: "Storefront" }])
            compare(row().indexOf(one), -1)
            compare(row().length, who.length - 1)
            Backend.chooseProjects([{ space: "juniper", name: "Checkout" }])
            verify(row().indexOf(one) >= 0)
            Backend.chooseProjects([{ space: "juniper", name: "Storefront" }, { space: "juniper", name: "Checkout" }])
            verify(row().indexOf(one) >= 0, "either project is enough")
            compare(Nav.pick("top:crowd").all.length, who.length)
            Backend.selectSpace("studio")
            compare(row().indexOf(one), -1)
        }

        function test_a_person_who_cant_open_the_project_is_no_hidden_filter() {
            make(1440)
            const who = Backend.impl.state.people.map(p => p.username)
            const one = who[who.length - 1]
            limit(one, { juniper: ["Checkout"], studio: ["Studio"] })
            tryVerify(() => Backend.peopleBySpace.juniper.some(p => p.username === one && p.projects), 5000)
            Backend.selectProject("Checkout")
            Backend.setAssignee(one)
            Backend.toggleProject("juniper", "Storefront")
            compare(Backend.assignee, one)
            Backend.selectProject("Storefront")
            compare(Backend.assignee, "")
            Backend.setAssignee(who[0])
            Backend.selectProject("Checkout")
            compare(Backend.assignee, who[0])
        }

        function test_a_card_is_offered_only_to_who_can_open_it() {
            make(1440)
            const who = Backend.impl.state.people.map(p => p.username)
            const one = who[who.length - 1]
            limit(one, { juniper: ["Checkout"], studio: [] })
            tryVerify(() => Backend.peopleBySpace.juniper.some(p => p.username === one && p.projects), 5000)
            const cards = Backend.impl.state.cards.filter(c => c.space === "juniper" && c.lane !== "done")
            const inside = cards.find(c => c.project === "Checkout").key
            const outside = cards.find(c => c.project === "Storefront").key
            Backend.selectSpace("juniper")
            Backend.selectProject("")
            tryVerify(() => Backend.rowOf(inside) && Backend.rowOf(outside), 5000)
            verify(Backend.peopleForCards("", [inside]).some(p => p.username === one))
            verify(!Backend.peopleForCards("", [outside]).some(p => p.username === one))
            verify(!Backend.peopleForCards("", [inside, outside]).some(p => p.username === one))
            verify(!Backend.peopleMatching("", "juniper", "Storefront").some(p => p.username === one))
        }
    }
}
