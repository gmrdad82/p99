import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1440
    height: 1376

    Component { id: appComponent; App {} }

    TestCase {
        name: "ThreeProjects"
        when: windowShown

        readonly property string full: "You can show at most 3 projects at the same time."
        readonly property var faces: [
            { tag: "phone", w: 393, h: 852 },
            { tag: "tablet", w: 1032, h: 1376 },
            { tag: "desktop", w: 1440, h: 1200 }
        ]

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
        }

        function initTestCase() {
            Theme.still = true
        }

        function cleanup() {
            Nav.projectSheet = false
            Nav.spaceSheet = false
            Nav.composing = false
            Theme.touch = false
        }

        function make(d, last) {
            wait(0)
            Nav.composing = false
            Nav.sheet = ""
            Nav.view = "board"
            Nav.projectSheet = false
            Nav.history = []
            Nav.back = 0
            Theme.touch = d.w < 1200
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(last ? ["last=" + last] : []), width: d.w, height: d.h })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            tryVerify(() => Backend.lanes.some(m => m.count > 0) && Backend.allProjects.length > 9, 5000)
            return app
        }

        function every(d) {
            const app = make(d)
            Backend.setAllSpaces(true)
            tryVerify(() => Backend.allSpaces && laid([]), 5000)
            return app
        }

        function tap(name) {
            tryVerify(() => Nav.pick(name) !== null, 5000, name)
            const it = Nav.pick(name)
            waitForItemPolished(it.parent)
            let f = it.parent
            while (f && f.contentY === undefined)
                f = f.parent
            if (f) {
                const y = it.mapToItem(f.contentItem, 0, 0).y
                if (y < f.contentY + 30 || y + it.height > f.contentY + f.height - 30)
                    f.contentY = Math.max(0, Math.min(f.contentHeight - f.height, y - f.height / 3))
            }
            let was = ""
            tryVerify(() => { const p = it.mapToItem(top, 0, 0); const now = p.x + "," + p.y; const still = now === was; was = now; return still }, 5000, name)
            wait(20)
            mouseClick(it)
        }

        function row(d, project) {
            return (d.w < 700 ? "psheet:" : "rail:") + project
        }

        function said() {
            return Backend.chosen.map(p => p.space + "/" + p.name).join("|")
        }

        function due(names) {
            const at = Backend.impl.state
            const gone = c => at.projects.some(p => p.space === c.space && p.name === c.project && p.archived)
            return at.cards.filter(c => c.lane !== "done" && (Backend.allSpaces || c.space === Backend.space) && (names.length ? names.indexOf(c.space + "/" + c.project) >= 0 : !gone(c)))
        }

        function laid(names) {
            const want = due(names).map(c => c.lane + " " + c.space + "/" + c.key).sort()
            const have = []
            for (let l = 0; l < 5; ++l)
                for (let i = 0; i < Backend.lanes[l].count; ++i) {
                    const c = Backend.lanes[l].get(i)
                    have.push(Backend.laneIds[l] + " " + (Backend.allSpaces ? c.key : Backend.space + "/" + c.key))
                }
            return JSON.stringify(want) === JSON.stringify(have.sort())
        }

        function shows(names) {
            compare(said(), names.join("|"))
            tryVerify(() => laid(names), 5000, "the lanes hold the cards of " + names.join(", "))
            const open = due(names)
            compare(Backend.figures.total - Backend.figures.done, open.length)
            for (let l = 0; l < 5; ++l)
                compare(Backend.laneCount(l), open.filter(c => c.lane === Backend.laneIds[l]).length)
            for (let i = 0; i < Backend.lanes[5].count; ++i) {
                const c = Backend.lanes[5].get(i)
                verify(!names.length || names.indexOf((Backend.allSpaces ? c.space : Backend.space) + "/" + c.project) >= 0, c.key)
            }
        }

        function marked(d, name, on) {
            const it = Nav.pick(row(d, name))
            verify(it, name)
            compare(it.selected, on, name)
            compare(it.Accessible.checkable, true)
            compare(it.Accessible.checked, on, name)
            if (d.w < 700)
                compare(findChild(it, "psheet-tick").visible, on, name)
        }

        function test_projects_are_chosen_up_to_three_and_taken_off_again_data() { return faces }
        function test_projects_are_chosen_up_to_three_and_taken_off_again(d) {
            const app = every(d)
            const phone = d.w < 700
            if (phone)
                Nav.projectSheet = true
            const a = "juniper/Checkout", b = "studio/Studio website", c = "juniper/Returns", e = "juniper/Storefront"
            tap(row(d, a))
            shows([a])
            tap(row(d, b))
            shows([a, b])
            tap(row(d, c))
            shows([a, b, c])
            verify(Backend.allSpaces)
            for (const p of [a, b, c])
                marked(d, p, true)
            marked(d, e, false)
            const toast = findChild(app, "toast")
            compare(toast.text, "")
            tap(row(d, e))
            compare(toast.text, full)
            shows([a, b, c])
            marked(d, e, false)
            tap(row(d, a))
            shows([b, c])
            tap(row(d, b))
            shows([c])
            tap(row(d, c))
            shows([])
            marked(d, a, false)
            verify(Backend.allSpaces)
            compare(Nav.projectSheet, phone, "the picker stays open while projects are chosen")
        }

        function test_all_projects_clears_the_choice_data() { return faces }
        function test_all_projects_clears_the_choice(d) {
            every(d)
            if (d.w < 700)
                Nav.projectSheet = true
            tap(row(d, "juniper/Checkout"))
            tap(row(d, "studio/Studio website"))
            compare(Backend.chosen.length, 2)
            compare(Nav.pick(row(d, "all")).selected, false)
            tap(row(d, "all"))
            shows([])
            verify(Backend.allSpaces)
        }

        function test_one_space_takes_three_as_well() {
            const d = faces[2]
            make(d)
            tap("rail:Checkout")
            tap("rail:Returns")
            tap("rail:Storefront")
            shows(["juniper/Checkout", "juniper/Returns", "juniper/Storefront"])
            tap("rail:Warehouse")
            compare(Backend.chosen.length, 3)
            compare(Nav.pick("top:crumb").text, "Checkout, Returns, Storefront")
        }

        function test_the_same_name_in_two_spaces_is_two_projects() {
            const d = faces[2]
            every(d)
            const at = Backend.impl.state
            at.projects.push({ space: "studio", name: "Checkout", tint: 3, archived: false, quiet: false })
            const like = at.cards.find(c => c.space === "studio")
            for (const lane of ["planned", "done"])
                at.cards.push(Object.assign({}, like, { key: "TSK-90" + lane.length, lane: lane, project: "Checkout", doneAt: Backend.impl.stamp(), created: Backend.impl.stamp() }))
            Backend.impl.emit({ event: "board-changed", space: "studio" })
            tap("rail:studio/Checkout")
            shows(["studio/Checkout"])
            compare(Backend.lanes[5].count, 1)
            compare(Backend.laneCount(5), 1)
            marked(d, "juniper/Checkout", false)
            tap("rail:juniper/Checkout")
            shows(["studio/Checkout", "juniper/Checkout"])
            tap("rail:studio/Checkout")
            shows(["juniper/Checkout"])
            for (let i = 0; i < Backend.lanes[5].count; ++i)
                compare(Backend.lanes[5].get(i).space, "juniper")
        }

        function test_the_choice_is_there_after_a_restart() {
            const d = faces[2]
            const app = every(d)
            tap("rail:juniper/Checkout")
            tap("rail:studio/Studio website")
            const kept = "p99://board?all=1&project=juniper%2FCheckout&project=studio%2FStudio%20website"
            tryCompare(Backend.impl, "lastView", kept)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null, 5000)
            const under = Backend.impl.lastView
            app.destroy()
            wait(0)
            const next = make(d, kept)
            verify(Backend.allSpaces)
            shows(["juniper/Checkout", "studio/Studio website"])
            next.destroy()
            wait(0)
            make(d, under)
            tryCompare(Backend, "openKey", "BUG-12")
            verify(Backend.allSpaces)
            shows(["juniper/Checkout", "studio/Studio website"])
        }

        function test_a_link_or_an_older_choice_shows_just_its_project() {
            const app = make(faces[2], "p99://board?space=juniper&project=juniper%2FReturns")
            verify(!Backend.allSpaces)
            shows(["juniper/Returns"])
            tap("rail:Checkout")
            compare(Backend.chosen.length, 2)
            app.openLink("p99://board?space=studio&project=studio/Studio website")
            verify(!Backend.allSpaces)
            compare(Backend.space, "studio")
            shows(["studio/Studio website"])
        }

        function test_another_space_drops_only_what_it_does_not_hold() {
            every(faces[2])
            tap("rail:juniper/Checkout")
            tap("rail:studio/Studio website")
            tap("rail:juniper/Returns")
            Backend.selectSpace("juniper")
            shows(["juniper/Checkout", "juniper/Returns"])
            Backend.setAllSpaces(true)
            shows(["juniper/Checkout", "juniper/Returns"])
            Backend.selectSpace("studio")
            shows([])
        }

        function test_back_and_forward_walk_the_choices() {
            const app = every(faces[2])
            wait(0)
            tap("rail:juniper/Checkout")
            wait(0)
            tap("rail:studio/Studio website")
            wait(0)
            app.travel(-1)
            shows(["juniper/Checkout"])
            app.travel(-1)
            shows([])
            app.travel(1)
            app.travel(1)
            verify(Backend.allSpaces)
            shows(["juniper/Checkout", "studio/Studio website"])
        }

        function test_escape_clears_the_choice_and_stays_in_all_spaces() {
            every(faces[2])
            tap("rail:juniper/Checkout")
            tap("rail:juniper/Returns")
            keyClick(Qt.Key_Escape)
            shows([])
            verify(Backend.allSpaces)
        }

        function test_the_keyboard_chooses_a_project_data() { return [{ tag: "rail", rail: "rail:" }, { tag: "sheet", rail: "psheet:" }] }
        function test_the_keyboard_chooses_a_project(d) {
            every(faces[2])
            if (d.tag === "sheet")
                Nav.projectSheet = true
            tryVerify(() => Nav.pick(d.rail + "juniper/Checkout") !== null, 5000)
            const it = Nav.pick(d.rail + "juniper/Checkout")
            verify(it.activeFocusOnTab)
            it.forceActiveFocus()
            keyClick(Qt.Key_Space)
            shows(["juniper/Checkout"])
            verify(it.activeFocus)
            keyClick(Qt.Key_Return)
            shows([])
        }

        function test_the_title_names_the_chosen_data() { return faces }
        function test_the_title_names_the_chosen(d) {
            every(d)
            Backend.chooseProjects([{ space: "juniper", name: "Checkout" }, { space: "studio", name: "Studio website" }, { space: "juniper", name: "Storefront" }])
            const words = "Checkout, Studio website, Storefront"
            if (d.w < 700) {
                const pick = Nav.pick("ntitle:pick")
                tryVerify(() => pick.Accessible.name === words, 5000)
                verify(pick.x + pick.width <= d.w, "the title stays on the screen")
            } else {
                tryVerify(() => Nav.pick(d.w < 1200 ? "top:title" : "top:crumb").text === words, 5000)
            }
            compare(Backend.figuresLine.indexOf("2 spaces · "), 0)
        }

        function test_a_new_card_starts_in_the_first_chosen() {
            const app = every(faces[2])
            const form = () => { const found = []; const walk = i => { if (i.settlePlace !== undefined) found.push(i); for (const c of i.children || []) walk(c) }; walk(app); return found.find(f => f.visible) }
            for (const names of [["Studio website"], ["Studio website", "Checkout"], ["Studio website", "Checkout", "Returns"]]) {
                Backend.chooseProjects(names.map(n => ({ space: n === "Studio website" ? "studio" : "juniper", name: n })))
                Nav.composing = true
                tryVerify(() => form() && form().chosen !== null, 5000)
                compare(form().chosen.space + "/" + form().chosen.name, "studio/Studio website")
                form().place = { space: "juniper", name: "Returns" }
                compare(form().chosen.name, "Returns")
                Nav.composing = false
                wait(0)
            }
        }
    }
}
