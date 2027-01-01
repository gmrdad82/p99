import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1000
    height: 1000

    Component { id: appComponent; App {} }

    TestCase {
        name: "Unfold"
        when: windowShown

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
            Theme.still = true
        }

        function cleanup() {
            Nav.keyboardRect = null
            Nav.replyText = ""
            Nav.composing = false
            Nav.page = 0
            Nav.view = "board"
            Backend.search("")
            Theme.still = true
            Theme.touch = false
            Theme.platform = Qt.platform.os
        }

        function made(face, args) {
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "touch=1", "os=phone"].concat(args || []), width: face.w, height: face.h })
            verify(app)
            tryVerify(() => Backend.ready && app.started && Backend.lanes[0].count > 0 && Backend.lanes[5].count > 0, 5000)
            return app
        }

        function card() {
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12" && Backend.thread.count > 0, 5000)
            tryVerify(() => Nav.pick("detail:reply") !== null, 5000)
        }

        function turn(app, face) {
            app.width = face.w
            app.height = face.h
            wait(60)
        }

        function box(item, app) {
            const at = item.mapToItem(app, 0, 0)
            return { x: at.x, y: at.y, r: at.x + item.width, b: at.y + item.height }
        }

        function every(item, test, found) {
            if (!item || !item.visible || item.opacity === 0)
                return found
            if (test(item))
                found.push(item)
            for (const one of item.children)
                every(one, test, found)
            return found
        }

        readonly property var cover: ({ tag: "cover upright", w: 411, h: 960 })
        readonly property var coverTurned: ({ tag: "cover turned", w: 960, h: 411 })
        readonly property var inner: ({ tag: "inner upright", w: 752, h: 835, lanes: 2 })
        readonly property var innerTurned: ({ tag: "inner turned", w: 835, h: 752, lanes: 3 })

        function test_the_inner_display_shows_whole_lanes_data() {
            return [inner, innerTurned, { tag: "inner turned, camera at the left", w: 835, h: 752, lanes: 3, safe: "24,0,24,48" }]
        }

        function test_the_inner_display_shows_whole_lanes(data) {
            const app = made(data, data.safe ? ["safe=" + data.safe] : [])
            const pages = Nav.pick("board:pages")
            for (let first = 0; first <= 6 - data.lanes; ++first) {
                Nav.page = first
                wait(30)
                const seen = [0, 1, 2, 3, 4, 5].map(n => Nav.pick("lane:medium:" + n)).filter(one => one !== null).map(one => box(one, pages)).filter(one => one.r > 1 && one.x < pages.width - 1)
                compare(seen.length, data.lanes)
                for (const one of seen)
                    verify(one.x >= 0 && one.r <= pages.width + 0.5, one.x + " to " + one.r)
                verify(every(app, one => one.objectName === "fade:right" && one.visible, []).length === 0)
            }
            Nav.page = 0
            wait(30)
            const plus = Nav.pick("lane:add")
            const lane = Nav.pick("lane:medium:0")
            verify(box(plus, app).r <= box(lane, app).r + 1)
        }

        function test_a_card_has_its_text_beside_its_comments_data() {
            return [inner, innerTurned, coverTurned]
        }

        function test_a_card_has_its_text_beside_its_comments(data) {
            const app = made(data)
            card()
            const pane = Nav.pick("detail:pane")
            const talk = Nav.pick("detail:scroll")
            const reply = Nav.pick("detail:reply")
            verify(pane && pane.visible)
            const [left, right, typed] = [box(pane, app), box(talk, app), box(reply, app)]
            verify(Math.abs(left.r - right.x) < 1)
            verify(Math.abs((left.r - left.x) - (right.r - right.x)) < 2)
            verify(right.r <= data.w + 0.5)
            verify(typed.x >= right.x && typed.r <= right.r)
            verify(findChild(pane, "detail-story") !== null)
            verify(pane.contentHeight > 100)
        }

        function test_an_upright_phone_keeps_one_column() {
            const app = made(cover)
            card()
            compare(Nav.pick("detail:pane"), null)
            compare(Nav.pick("detail:scroll").width, app.width)
        }

        function test_every_page_stays_inside_the_screen_data() {
            return [cover, coverTurned, inner, innerTurned]
        }

        function test_every_page_stays_inside_the_screen(data) {
            const app = made(data)
            const look = name => {
                wait(60)
                for (const one of every(app, item => item.contentWidth !== undefined && item.lineCount !== undefined && item.text !== undefined && item.text.length > 0, [])) {
                    const at = one.mapToItem(app, 0, 0)
                    let held = false
                    for (let up = one.parent; up; up = up.parent)
                        held = held || up.flickableDirection === Flickable.HorizontalFlick
                    if (held || at.y < 0 || at.y > data.h || at.x >= data.w || at.x + one.width <= 0)
                        continue
                    verify(at.x >= -0.5 && at.x + Math.min(one.width, one.contentWidth) <= data.w + 0.5, name + ": " + one.text + " " + at.x)
                }
            }
            look("board")
            for (const view of ["waiting", "search", "me"]) {
                Nav.view = view
                if (view === "search")
                    Backend.search("coupon")
                look(view)
            }
            Nav.view = "board"
            Nav.composing = true
            tryVerify(() => Nav.pick("new:title") !== null, 5000)
            look("new card")
            Nav.composing = false
            card()
            look("card")
        }

        function test_folding_keeps_the_card_and_a_half_written_comment() {
            const app = made(cover)
            card()
            Nav.pick("detail:reply").text = "Half a sentence"
            for (const face of [inner, innerTurned, cover, coverTurned, inner]) {
                turn(app, face)
                compare(Nav.openKey, "BUG-12")
                compare(Nav.pick("detail:reply").text, "Half a sentence")
                const at = box(findChild(app, "reply-scroll"), app)
                verify(at.x >= 0 && at.r <= face.w && at.b <= face.h, face.tag + " " + JSON.stringify(at))
            }
        }

        function test_turning_with_the_keyboard_up_keeps_the_comment_in_sight_data() {
            return [{ tag: "turned", from: inner, to: innerTurned }, { tag: "unfolded", from: cover, to: inner }, { tag: "folded", from: inner, to: cover }]
        }

        function test_turning_with_the_keyboard_up_keeps_the_comment_in_sight(data) {
            const app = made(data.from)
            Theme.still = false
            card()
            const keys = face => Qt.rect(0, face.h - 320, face.w, 320)
            const reply = Nav.pick("detail:reply")
            reply.text = "Half a sentence"
            reply.forceActiveFocus()
            Nav.keyboardRect = keys(data.from)
            wait(600)
            const scroll = findChild(app, "reply-scroll")
            compare(scroll.contentY, 0)
            Nav.keyboardRect = Qt.rect(0, data.to.h - 700, data.to.w, 700)
            app.width = data.to.w
            app.height = data.to.h
            wait(Theme.fast + 30)
            Nav.keyboardRect = keys(data.to)
            wait(900)
            compare(reply.text, "Half a sentence")
            const line = reply.positionToRectangle(0)
            const at = reply.mapToItem(scroll, line.x, line.y)
            verify(at.y >= 0 && at.y + line.height <= scroll.height, JSON.stringify({ at: at.y, tall: scroll.height, moved: scroll.contentY, margin: scroll.bottomMargin }))
            compare(scroll.bottomMargin, 0)
            Nav.keyboardRect = null
        }

        function test_folding_keeps_the_comment_being_read() {
            const app = made(cover)
            card()
            const talk = Nav.pick("detail:scroll")
            const rows = () => every(talk, one => one.model !== undefined && one.indent !== undefined, [])
            const row = rows().find(one => one.model.type === "comment" && one.index > 0)
            talk.contentY += row.mapToItem(talk, 0, 0).y - 4
            wait(30)
            const key = rows().find(one => one.mapToItem(talk, 0, one.height).y > 0).model.key
            for (const face of [inner, cover]) {
                turn(app, face)
                const now = rows().find(one => one.model.key === key)
                const y = now.mapToItem(talk, 0, 0).y
                verify(y > -now.height && y < talk.height, face.tag + " " + y)
            }
        }

        function test_folding_keeps_the_place_in_the_text() {
            const app = made({ w: 960, h: 411 })
            card()
            const pane = Nav.pick("detail:pane")
            pane.contentY = 120
            turn(app, { w: 411, h: 500 })
            verify(Math.abs(Nav.pick("detail:scroll").contentY - 120) < 2)
            turn(app, coverTurned)
            verify(Math.abs(Nav.pick("detail:pane").contentY - 120) < 2)
        }

        function test_folding_fades_in() {
            const app = made(cover)
            Theme.still = false
            const side = findChild(app, "side")
            const shade = () => { let least = 1; for (let one = side; one && one !== app; one = one.parent) least = Math.min(least, one.opacity); return least }
            app.width = inner.w
            app.height = inner.h
            tryVerify(() => shade() < 1, 500)
            tryVerify(() => shade() === 1, 3000)
        }
    }
}
