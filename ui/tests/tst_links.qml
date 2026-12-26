import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1440
    height: 900

    Component { id: appComponent; App {} }

    TestCase {
        name: "Links"
        when: windowShown

        SignalSpy { id: refused; target: Backend; signalName: "failed" }

        readonly property string bug: "p99://card/juniper/BUG-12"
        readonly property string task: "p99://card/studio/TSK-5"

        function init() {
            Theme.still = true
            refused.clear()
        }

        function cleanup() {
            Nav.close()
            Nav.view = "board"
            Nav.appState = Qt.binding(() => Qt.application.state)
            Backend.search("")
            Theme.touch = false
        }

        function make(argv) {
            wait(0)
            Nav.view = "board"
            Nav.close()
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "touch=1"].concat(argv || []), width: 393, height: 852 })
            verify(app)
            return app
        }

        function started(argv) {
            const app = make(argv)
            tryVerify(() => Backend.ready && app.started, 5000)
            app.forceActiveFocus()
            return app
        }

        function shows(space, key) {
            tryVerify(() => Backend.card !== null && Backend.card.key === key, 5000)
            compare(Backend.openSpace, space)
            compare(Backend.openKey, key)
        }

        function deliver(app, link, behind) {
            if (behind) {
                Nav.appState = Qt.ApplicationSuspended
                app.arrive(link)
                Nav.appState = Qt.ApplicationActive
            } else {
                app.arrive(link)
            }
        }

        function places() {
            return [{ tag: "in front", behind: false }, { tag: "in the background", behind: true }]
        }

        function test_the_same_link_opens_its_card_again_after_it_was_dismissed_data() { return places() }

        function test_the_same_link_opens_its_card_again_after_it_was_dismissed(d) {
            const app = started([bug])
            shows("juniper", "BUG-12")
            const drawer = findChild(app, "drawer")
            for (let i = 0; i < 3; ++i) {
                keyClick(Qt.Key_Back)
                compare(Backend.openKey, "")
                tryVerify(() => !drawer.visible, 5000)
                deliver(app, bug, d.behind)
                shows("juniper", "BUG-12")
                tryCompare(drawer, "x", 0, 5000)
                Backend.heard(JSON.stringify({ event: "sync", space: "juniper", state: "live" }))
                Backend.heard(JSON.stringify({ event: "board-changed", space: "juniper" }))
                wait(50)
                shows("juniper", "BUG-12")
            }
            keyClick(Qt.Key_Back)
            compare(Backend.openKey, "", "Back leads to the board")
            compare(Nav.view, "board")
            compare(refused.count, 0)
        }

        function test_another_link_after_a_dismissed_card_opens_the_other_card_data() { return places() }

        function test_another_link_after_a_dismissed_card_opens_the_other_card(d) {
            const app = started([])
            deliver(app, bug, d.behind)
            shows("juniper", "BUG-12")
            keyClick(Qt.Key_Back)
            compare(Backend.openKey, "")
            deliver(app, task, d.behind)
            shows("studio", "TSK-5")
        }

        function test_a_link_delivered_twice_opens_one_card() {
            const app = started([])
            app.arrive(bug)
            app.arrive(bug)
            shows("juniper", "BUG-12")
            compare(Nav.cards.length, 0)
            keyClick(Qt.Key_Back)
            compare(Backend.openKey, "")
        }

        function test_a_second_link_goes_over_the_open_card() {
            const app = started([])
            app.arrive(bug)
            shows("juniper", "BUG-12")
            app.arrive(task)
            shows("studio", "TSK-5")
        }

        function test_coming_forward_never_opens_the_last_card_again() {
            const app = started([bug])
            shows("juniper", "BUG-12")
            keyClick(Qt.Key_Back)
            app.comeForward()
            Nav.appState = Qt.ApplicationSuspended
            app.comeForward()
            Nav.appState = Qt.ApplicationActive
            wait(100)
            compare(Backend.openKey, "")
            compare(app.heldPush, "")
        }

        function test_a_link_that_comes_before_the_spaces_wins_over_the_kept_view_data() {
            return [
                { tag: "kept card", last: "p99://card/juniper/FTR-14" },
                { tag: "kept filtered board", last: "p99://board?space=juniper&project=juniper%2FCheckout&kind=bug" },
                { tag: "kept board of all spaces", last: "p99://board?all=1" }
            ]
        }

        function test_a_link_that_comes_before_the_spaces_wins_over_the_kept_view(d) {
            const app = make(["last=" + d.last])
            compare(Backend.spaces.count, 0, "the spaces are still on their way")
            app.arrive(task)
            compare(app.heldPush, task)
            tryVerify(() => app.started, 5000)
            shows("studio", "TSK-5")
            wait(100)
            shows("studio", "TSK-5")
            compare(app.heldPush, "")
        }

        function test_a_link_waits_through_the_sign_in_and_opens_once_its_space_is_here_data() {
            return [{ tag: "at the start", cold: true }, { tag: "while running", cold: false }]
        }

        function test_a_link_waits_through_the_sign_in_and_opens_once_its_space_is_here(d) {
            const app = started(["door=1"].concat(d.cold ? [bug] : []))
            compare(Backend.spaces.count, 0)
            if (!d.cold)
                app.arrive(bug)
            compare(Backend.openKey, "")
            compare(app.heldPush, bug)
            Backend.joinDoor("juniper", "P99-SAMPLE-CODE", "")
            shows("juniper", "BUG-12")
            compare(Nav.view, "board")
        }

        function test_a_link_to_a_space_that_isn_t_here_says_so_and_leaves_the_card_on_show() {
            const app = started([])
            app.arrive("p99://card/juniper/FTR-14")
            shows("juniper", "FTR-14")
            app.arrive("p99://card/nowhere/BUG-12")
            wait(100)
            shows("juniper", "FTR-14")
            compare(refused.count, 1)
            verify(/^nowhere isn't on this device/.test(refused.signalArguments[0][0]))
        }

        function test_a_board_link_shows_the_board_and_no_card() {
            const app = started([])
            app.arrive(bug)
            shows("juniper", "BUG-12")
            app.arrive("p99://board?space=studio")
            compare(Backend.openKey, "")
            compare(Backend.space, "studio")
            compare(Nav.view, "board")
        }
    }
}
