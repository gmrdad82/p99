import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1280
    height: 900
    property int drawn: 0

    Component { id: appComponent; App {} }

    Connections {
        target: top.Window.window
        function onAfterAnimating() { top.drawn += 1 }
    }

    TestCase {
        name: "Software"
        when: windowShown

        property string mode: Theme.mode

        function initTestCase() { mode = Theme.mode }

        function cleanup() {
            Carry.cancel()
            Nav.close()
            Theme.mode = mode
            Nav.view = "board"
        }

        function make(d) {
            compare(top.GraphicsInfo.api, GraphicsInfo.Software)
            Theme.mode = d.mode
            Nav.sheet = ""
            Nav.composing = false
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"], width: d.wide, height: 860 })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            tryVerify(() => Array.from(Stage.pictures).some(p => p.on), 5000)
            wait(500)
            return app
        }

        function black(shot, left, tops, right, bottom, step) {
            let n = 0
            for (let y = tops; y < bottom; y += step)
                for (let x = left; x < right; x += step)
                    if (Qt.colorEqual(shot.pixel(x, y), "#000000"))
                        ++n
            return n
        }

        function looks() {
            const out = []
            for (const mode of ["light", "dark"])
                for (const wide of [1280, 1000, 393])
                    out.push({ tag: mode + " " + wide, mode: mode, wide: wide })
            return out
        }

        function test_the_bar_and_the_board_wear_their_own_colours_data() { return looks() }

        function test_the_bar_and_the_board_wear_their_own_colours(d) {
            const app = make(d)
            const shot = grabImage(app)
            compare(black(shot, 0, 0, d.wide, 860, 4), 0)
            const x = d.wide === 393 ? 8 : d.wide - 6
            verify(Qt.colorEqual(shot.pixel(x, 6), Theme.ground), "the top bar is " + shot.pixel(x, 6) + ", not " + Theme.ground)
        }

        function test_an_open_card_has_no_black_corners_data() { return looks() }

        function test_an_open_card_has_no_black_corners(d) {
            const app = make(d)
            Nav.open("BUG-12")
            wait(1200)
            const shot = grabImage(app)
            const edge = findChild(app, "drawer:edge")
            const at = edge.mapToItem(app, 0, 0)
            verify(edge.width > 100)
            compare(black(shot, Math.max(0, Math.floor(at.x)), Math.max(0, Math.floor(at.y)), Math.floor(at.x) + 20, Math.floor(at.y) + 20, 1), 0)
            compare(black(shot, Math.max(0, Math.floor(at.x)), 840, Math.floor(at.x) + 20, 860, 1), 0)
        }

        function test_a_carried_card_shows_its_place_without_black_data() { return looks().filter(d => d.wide === 1280) }

        function test_a_carried_card_shows_its_place_without_black(d) {
            const app = make(d)
            const list = Nav.pick("lanelist:" + Nav.cls + ":0")
            const tile = list.itemAtIndex(1)
            const from = tile.mapToItem(null, 30, 30)
            Carry.lift(tile, from, Qt.point(30, 30))
            Carry.follow(Qt.point(from.x + 330, from.y + 60))
            tryVerify(() => findChild(app, "drop-spot") !== null, 3000)
            wait(700)
            compare(black(grabImage(app), 0, 0, d.wide, 860, 2), 0)
        }

        function test_a_still_board_draws_nothing() {
            make({ mode: "light", wide: 1280 })
            Nav.go("search")
            tryCompare(Stage, "lit", 0, 3000)
            wait(1500)
            const from = top.drawn
            wait(1000)
            compare(top.drawn - from, 0)
        }
    }
}
