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
        name: "Still"
        when: windowShown

        function init() {
            Theme.still = false
            Stage.keepsInSoftware = true
            Stage.state = Qt.ApplicationActive
        }

        function cleanup() {
            Carry.cancel()
            Stage.keeps = true
            Stage.keepsInSoftware = false
            Stage.state = Qt.binding(() => Qt.application.state)
            Theme.still = true
            Nav.view = "board"
        }

        function make(argv) {
            Nav.sheet = ""
            Nav.composing = false
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(argv || []), width: 1280, height: 900 })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            tryVerify(() => lane(0) !== null && lane(0).count > 0, 5000)
            wait(900)
            return app
        }

        function lane(n) { return Nav.pick("lanelist:" + Nav.cls + ":" + n) }

        function lanes() { return [0, 1, 2, 3, 4, 5].map(lane).filter(l => l !== null) }

        function framesIn(ms) {
            const from = top.drawn
            const at = Date.now()
            wait(ms)
            return (top.drawn - from) * 1000 / (Date.now() - at)
        }

        function kept(tile) { return Array.from(Stage.pictures).find(p => p.parent === tile) || null }

        function held() { return Array.from(Stage.pictures).filter(p => p.on) }

        function tilesOf(list) {
            const out = []
            for (let i = 0; i < list.count; ++i)
                if (list.itemAtIndex(i))
                    out.push(list.itemAtIndex(i))
            return out
        }

        function test_nothing_moving_draws_nothing() {
            make(["busy=1"])
            Nav.go("search")
            tryCompare(Stage, "lit", 0, 3000)
            wait(1500)
            compare(framesIn(1000), 0)
        }

        function test_small_marks_draw_at_most_sixty_and_thirty_when_the_window_is_not_in_front() {
            make(["busy=1"])
            tryVerify(() => Stage.lit > 0, 3000)
            const front = framesIn(1500)
            verify(front > 0 && front <= 61, "in front: " + front)
            Stage.state = Qt.ApplicationInactive
            wait(100)
            const behind = framesIn(1500)
            verify(behind > 0 && behind <= 31, "behind: " + behind)
        }

        function test_marks_scrolled_away_stop_the_clock_and_scrolling_back_starts_it() {
            make(["busy=1", "cards=240"])
            tryVerify(() => Stage.lit > 0, 3000)
            for (const list of lanes())
                list.positionViewAtEnd()
            tryCompare(Stage, "lit", 0, 3000)
            verify(!Stage.clock.running)
            wait(1500)
            compare(framesIn(1000), 0)
            for (const list of lanes())
                list.positionViewAtBeginning()
            tryVerify(() => Stage.lit > 0, 3000)
            verify(Stage.clock.running)
        }

        function test_only_cards_in_view_and_just_beside_it_keep_a_picture() {
            make(["busy=1", "cards=240"])
            tryVerify(() => held().length > 0, 3000)
            const list = lane(0)
            for (const at of [0, 300, 900, 2000]) {
                list.contentY = at
                wait(600)
                for (const tile of tilesOf(list)) {
                    const near = tile.y + tile.height > list.contentY - Stage.margin && tile.y < list.contentY + list.height + Stage.margin
                    if (!near)
                        verify(!kept(tile).on, tile.key + " far from the view keeps no picture at " + at)
                }
                verify(tilesOf(list).some(t => kept(t).on), "the cards in view keep theirs at " + at)
            }
        }

        function test_a_long_drag_keeps_no_more_pictures_than_the_view_holds() {
            make(["busy=1", "cards=600"])
            tryVerify(() => held().length > 0, 3000)
            const before = held().length
            const list = lane(0)
            const tile = list.itemAtIndex(1)
            Carry.lift(tile, tile.mapToItem(null, 30, 30), Qt.point(30, 30))
            verify(Carry.active)
            tryVerify(() => tilesOf(list).length > 60, 3000, "the lane makes its cards ahead during a drag")
            for (let at = 0; at < 6000; at += 600) {
                list.contentY = at
                wait(200)
                verify(held().length <= before * 2, held().length + " pictures against " + before)
            }
            Carry.cancel()
            tryVerify(() => held().length <= before + 6, 3000)
        }

        function test_a_reused_card_never_shows_the_picture_of_the_last_one() {
            make(["busy=1", "cards=240"])
            Theme.still = true
            const list = lane(0)
            for (const at of [1500, 4000, 200, 0]) {
                list.contentY = at
                wait(700)
                for (const tile of tilesOf(list)) {
                    const picture = kept(tile)
                    if (!picture.on || tile.y < list.contentY || tile.y + tile.height > list.contentY + list.height)
                        continue
                    const shown = grabImage(picture)
                    picture.on = false
                    const plain = grabImage(picture)
                    picture.on = true
                    verify(shown.equals(plain), tile.key + " at " + at)
                }
            }
        }

        function whole(picture) {
            const at = picture.mapToItem(null, 0, 0)
            const x = (at.x - picture.slip.x) * Stage.density * Stage.stretch.x
            const y = (at.y - picture.slip.y) * Stage.density * Stage.stretch.y
            return Math.abs(x - Math.round(x)) < 0.01 && Math.abs(y - Math.round(y)) < 0.01
        }

        function test_a_picture_always_sits_on_whole_pixels() {
            make(["busy=1", "cards=240"])
            const list = lane(0)
            for (const at of [123.37, 124.1, 700.5, 0]) {
                list.contentY = at
                wait(700)
                verify(held().length > 0)
                for (const picture of held())
                    verify(whole(picture), "at " + at)
            }
            const tile = list.itemAtIndex(1)
            const from = tile.mapToItem(null, 30, 30)
            Carry.lift(tile, from, Qt.point(30, 30))
            Carry.follow(Qt.point(from.x + 330.4, from.y + 107.3))
            wait(700)
            for (const picture of held())
                verify(whole(picture), "during a drag")
            Carry.cancel()
            wait(900)
            for (const picture of held())
                verify(whole(picture), "after a drag")
        }

        function test_a_card_that_moves_between_pixels_is_drawn_without_a_picture() {
            make(["busy=1", "cards=240"])
            const list = lane(0)
            tryVerify(() => held().length > 0, 3000)
            list.contentY = 100.37
            tryVerify(() => tilesOf(list).every(t => !kept(t).on), 120)
            tryVerify(() => tilesOf(list).some(t => kept(t).on), 3000)
        }

        function test_a_changed_card_changes_its_picture() {
            make([])
            Theme.still = true
            const list = lane(0)
            const tile = list.itemAtIndex(0)
            tryVerify(() => kept(tile).on, 3000)
            const was = grabImage(kept(tile))
            Backend.lanes[0].setProperty(0, "title", "Another title altogether")
            wait(700)
            verify(kept(tile).on)
            verify(!grabImage(kept(tile)).equals(was))
        }

        function test_a_pooled_card_lets_go_of_its_picture_at_once() {
            make(["cards=60"])
            const tile = lane(0).itemAtIndex(0)
            tryVerify(() => kept(tile).on, 3000)
            tile.pool()
            verify(!kept(tile).on)
            tile.reuse()
            tryVerify(() => kept(tile).on, 3000)
        }

        function test_a_phone_keeps_no_pictures() {
            Stage.keeps = false
            make(["busy=1"])
            compare(held().length, 0)
            tryVerify(() => Stage.lit > 0, 3000)
        }
    }
}
