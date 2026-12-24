import QtQuick
import QtTest
import P99
import "../qml/P99/Agents.js" as Agents

Item {
    id: top
    width: 1440
    height: 1100

    Component { id: appComponent; App {} }
    Component { id: sparkComponent; Spark {} }

    TestCase {
        name: "Agents"
        when: windowShown

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
        }

        function initTestCase() { Theme.still = true }

        function marks(root, out) {
            if (!root)
                return out
            if (root.known !== undefined && root.said !== undefined && root.visible)
                out.push(root)
            for (const c of root.children || [])
                marks(c, out)
            return out
        }

        function test_who_reacted_names_each_giver_with_their_agents_mark() {
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"], width: top.width, height: top.height })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 3000)
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 3000)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.thread.count > 3, 3000)
            const tips = []
            const find = item => {
                for (const x of item.data || []) {
                    if (x.objectName === "givers")
                        tips.push(x)
                    else if (x.children !== undefined)
                        find(x)
                }
            }
            tryVerify(() => { tips.length = 0; find(app); return tips.some(t => t.people.length === 2 && t.people[0].agent) }, 3000)
            const tip = tips.find(t => t.people.length === 2 && t.people[0].agent)
            compare(marks(tip.parent, []).length, 0, "the button keeps its emoji and count alone")
            verify(!tip.visible)
            tip.visible = true
            tryVerify(() => tip.opened, 2000)
            const drawn = marks(tip.contentItem, [])
            compare(drawn.length, 1)
            compare(drawn[0].said, "Codex for Tomas Reyes")
            verify(findChild(drawn[0], "agent-shape"))
            verify(tip.width > 150 && tip.width <= 360, "one line of two names: " + tip.width)
            verify(tip.height < 45, "one line: " + tip.height)
            tip.visible = false
        }

        function test_every_label_names_its_agent_as_the_shared_cases_say() {
            const x = new XMLHttpRequest()
            x.open("GET", Qt.resolvedUrl("../../core/tests/fixtures/agents-cases.json"), false)
            x.send()
            const cases = JSON.parse(x.responseText)
            verify(cases.length > 10)
            for (const c of cases) {
                const got = Agents.agentOf(c[0])
                compare([got.id, got.name, got.rest].join("|"), c.slice(1).join("|"), String(c[0]))
            }
        }

        function test_the_mark_says_who_acted_for_whom() {
            const claude = createTemporaryObject(sparkComponent, top, { person: "ada" })
            compare(claude.Accessible.name, "Claude for ada")
            const astra = createTemporaryObject(sparkComponent, top, { person: "ada", via: "astra·cards", size: 14 })
            compare(astra.Accessible.name, "Codex for ada")
            compare(astra.width, claude.width)
            compare(astra.height, claude.height)
            verify(findChild(astra, "agent-shape"))
            verify(!findChild(claude, "agent-shape"))
        }

        function test_cards_and_comments_carry_each_agents_mark_data() {
            return [{ tag: "light" }, { tag: "dark" }]
        }

        function test_cards_and_comments_carry_each_agents_mark(data) {
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "theme=" + data.tag], width: top.width, height: top.height })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 3000)
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 3000)
            const at = Backend.findCard("BUG-31")
            const people = JSON.parse(Backend.lanes[at.lane].get(at.index).people)
            people[0].via = "astra·cards"
            Backend.lanes[at.lane].setProperty(at.index, "people", JSON.stringify(people))
            tryVerify(() => marks(app, []).some(m => m.said.indexOf("Codex for ") === 0), 2000)
            verify(marks(app, []).some(m => m.said.indexOf("Claude for ") === 0))
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.thread.count > 3, 3000)
            const astra = []
            for (let i = 0; i < Backend.thread.count; ++i)
                if (Backend.thread.get(i).agent && Backend.thread.get(i).who === "tomas.r") {
                    Backend.thread.setProperty(i, "via", "astra")
                    astra.push(i)
                }
            verify(astra.length > 0)
            tryVerify(() => marks(app, []).some(m => m.said === "Codex for tomas.r"), 2000)
            verify(marks(app, []).some(m => m.said === "Claude for mira"))
        }
    }
}
