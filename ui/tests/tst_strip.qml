import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1600
    height: 1400

    Component { id: appComponent; App {} }

    TestCase {
        name: "Strip"
        when: windowShown

        property var app: null
        property var viewer: null

        function cleanup() {
            Theme.still = false
            Theme.touch = false
            Backend.closeCard()
            Nav.view = "board"
        }

        function files(n, odd) {
            const root = Qt.resolvedUrl("../../core/demo/").toString().replace("file://", "")
            const looks = ["files/cart-total.png", "faces/jun.png", "files/checkout-frame.jpg", "faces/mira.png"]
            const out = []
            for (let i = 0; i < n; ++i) {
                const text = i === odd
                out.push({ id: 900 + i, name: text ? "console.txt" : "picture-" + (i + 1) + ".png", content_type: text ? "text/plain" : "image/png", bytes: 1000 + i, role: "file", comment: null, created_at: new Date().toISOString(), file: text ? "" : root + looks[i % looks.length], away: true })
            }
            return out
        }

        function make(n, at, o) {
            o = o || {}
            const w = o.w || 1440
            const h = o.h || 900
            wait(0)
            Theme.still = !!o.still
            app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(o.args || []), width: w, height: h })
            verify(app)
            Theme.touch = (o.args || []).indexOf("touch=1") >= 0
            tryVerify(() => Backend.ready && app.started, 5000)
            Backend.impl.state.cards.find(c => c.space === "juniper" && c.key === "BUG-12").attachments = files(n, o.odd)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12" && Backend.cardFiles.length === n, 5000)
            viewer = under(app, "viewer")
            viewer.show(900 + at, Backend.cardFiles.map(f => f.id))
            tryCompare(viewer, "opacity", 1)
            tryVerify(() => !viewer.pictured || big(at) !== null && big(at).status === Image.Ready, 5000)
            return viewer
        }

        function under(root, name) {
            if (root.objectName === name)
                return root
            for (const c of root.children || []) {
                const hit = under(c, name)
                if (hit)
                    return hit
            }
            return null
        }

        function all(root, name, out) {
            out = out || []
            if (!root || !root.visible)
                return out
            if (root.objectName === name)
                out.push(root)
            for (const c of root.children || [])
                all(c, name, out)
            return out
        }

        function every(root, name, out) {
            out = out || []
            if (root.objectName === name)
                out.push(root)
            for (const c of root.children || [])
                every(c, name, out)
            return out
        }

        function page(i) { return every(viewer, "viewer-page").find(p => p.index === i) || null }
        function big(i) { return page(i) ? under(page(i), "viewer-big") : null }
        function strip() { return under(viewer, "viewer-strip") }
        function frame() { return under(viewer, "viewer-frame") }
        function tile(i) { return every(viewer, "viewer-tile").find(t => t.index === i) }
        function settled(i) {
            tryCompare(viewer, "at", i)
            tryCompare(viewer, "pos", i)
            tryCompare(viewer, "moving", false)
        }

        function drag(share, steps, pause, last) {
            const y = Math.round(viewer.height * 0.4)
            const x = Math.round(viewer.width / 2)
            const far = Math.round(viewer.width * share)
            mousePress(viewer, x, y)
            for (let i = 1; i <= steps; ++i)
                mouseMove(viewer, x + Math.round(far * i / steps), y, pause)
            if (last)
                last()
            else
                mouseRelease(viewer, x + far, y)
        }

        function slowly(share, look) {
            drag(share, 12, 12, () => {
                wait(140)
                if (look)
                    look()
                mouseRelease(viewer, Math.round(viewer.width / 2) + Math.round(viewer.width * share), Math.round(viewer.height * 0.4))
            })
        }

        function test_a_swipe_follows_the_pointer_with_the_next_picture_beside_it() {
            make(10, 4)
            slowly(-0.25, () => {
                verify(Math.abs(viewer.pos - 4.25) < 0.03, "the picture went as far as the pointer: " + viewer.pos)
                const here = page(4).mapToItem(viewer, 0, 0).x
                const next = page(5).mapToItem(viewer, 0, 0).x
                verify(Math.abs(here + viewer.width * 0.25) < 24, "one to one: " + here)
                verify(Math.abs(next - here - viewer.width - viewer.gutter) < 1.5, "a gap between them")
                compare(big(5).status, Image.Ready, "the neighbour was loaded beforehand")
                compare(viewer.at, 4)
                const a = tile(4)
                const b = tile(5)
                const f = frame()
                const mid = f.x + f.width / 2
                verify(mid > a.x + a.width / 2 && mid < b.x + b.width / 2, "the frame goes with it")
            })
            settled(4)
        }

        function test_past_a_third_it_glides_on_and_back_the_other_way() {
            make(10, 4)
            slowly(-0.42)
            settled(5)
            slowly(0.42)
            settled(4)
        }

        function test_a_short_flick_turns_one() {
            make(10, 4)
            drag(-0.12, 5, 6)
            settled(5)
            drag(0.12, 5, 6)
            settled(4)
        }

        function test_the_ends_give_and_come_back_data() { return [{ tag: "first", at: 0, share: 0.6 }, { tag: "last", at: 9, share: -0.6 }] }
        function test_the_ends_give_and_come_back(d) {
            make(10, d.at)
            slowly(d.share, () => {
                const gone = Math.abs(viewer.pos - d.at)
                verify(gone > 0.03 && gone < 0.25, "it gives with resistance: " + gone)
                compare(viewer.at, d.at)
            })
            settled(d.at)
        }

        function test_a_finger_swipes_and_the_arrows_step_aside() {
            make(10, 4, { w: 400, h: 860, args: ["touch=1", "phone=1"] })
            const arrow = Nav.pick("viewer:next")
            compare(arrow.opacity, 1)
            const t = touchEvent(viewer)
            t.press(1, viewer, 300, 400).commit()
            for (let i = 1; i <= 12; ++i) {
                t.move(1, viewer, 300 - i * 16, 400).commit()
                wait(12)
            }
            tryCompare(arrow, "opacity", 0)
            verify(viewer.pos > 4.3 && viewer.pos < 4.6)
            wait(140)
            t.release(1, viewer, 108, 400).commit()
            settled(5)
            tryCompare(arrow, "opacity", 1)
        }

        function test_the_strip_stands_centred_when_all_fit_and_slides_when_they_do_not() {
            make(3, 0)
            const film = under(viewer, "viewer-film")
            tryVerify(() => every(viewer, "viewer-thumb").every(t => t.status === Image.Ready))
            verify(!strip().slides)
            verify(Math.abs(film.x + film.width / 2 - strip().width / 2) < 1)
            const was = film.x
            const from = frame().x
            viewer.step(1)
            settled(1)
            compare(film.x, was)
            verify(frame().x > from)
            for (const t of [0, 1, 2].map(tile)) {
                compare(t.height, 72)
                verify(t.width >= Math.round(72 * 0.45) && t.width <= Math.round(72 * 2.1))
            }
            compare(tile(0).width, 108, "its own shape")
            compare(tile(1).width, 72)
            compare(tile(1).opacity, 1)
            compare(tile(0).opacity, 0.55)
        }

        function test_thirty_files_slide_under_a_frame_in_the_middle_and_load_only_near() {
            make(30, 12, { w: 400, h: 860, args: ["touch=1"] })
            const mid = () => frame().mapToItem(strip(), frame().width / 2, 0).x
            tryVerify(() => Math.abs(mid() - strip().width / 2) < 1)
            verify(strip().slides)
            verify(tile(12).near && !tile(0).near && !tile(29).near, "nothing far away is asked for")
            viewer.jump(20)
            settled(20)
            verify(Math.abs(mid() - strip().width / 2) < 1)
            tryVerify(() => big(20) !== null && big(20).status === Image.Ready)
            verify(every(viewer, "viewer-big").filter(b => b.source.toString().length > 0).length <= 5, "two each side at most")
        }

        function test_one_file_has_no_strip_no_arrows_and_no_swipe() {
            make(1, 0)
            verify(!strip().visible)
            compare(Nav.pick("viewer:next"), null)
            slowly(-0.5)
            compare(viewer.pos, 0)
            verify(viewer.open)
        }

        function test_sliding_along_the_strip_skims_and_a_tap_jumps() {
            make(10, 1)
            tryVerify(() => every(viewer, "viewer-thumb").every(t => t.status === Image.Ready))
            const s = strip()
            const middle = i => tile(i).mapToItem(s, tile(i).width / 2, 36).x
            const from = middle(1)
            const to = middle(7)
            const seen = []
            mousePress(s, from, 36)
            for (let i = 1; i <= 20; ++i) {
                mouseMove(s, from + (to - from) * i / 20, 36, 12)
                if (seen.indexOf(viewer.at) < 0)
                    seen.push(viewer.at)
                compare(Math.round(viewer.view), viewer.at)
                verify(page(viewer.at).visible, "the big picture follows at once")
            }
            compare(seen.join(), "1,2,3,4,5,6,7")
            mouseRelease(s, to, 36)
            settled(7)
            mouseClick(s, middle(2), 36)
            compare(viewer.at, 2, "a tap jumps at once")
            verify(page(2).visible && !page(7))
            settled(2)
            verify(viewer.open)
        }

        function test_a_long_strip_is_pulled_and_glides_on() {
            make(30, 5, { w: 400, h: 860, args: ["touch=1"] })
            tryCompare(tile(5), "pictured", true)
            const s = strip()
            const t = touchEvent(s)
            t.press(1, s, 300, 20).commit()
            for (let i = 1; i <= 10; ++i) {
                t.move(1, s, 300 - i * 14, 20).commit()
                wait(8)
            }
            const held = viewer.at
            verify(held > 5, "pulled to the left the later ones come: " + held)
            t.release(1, s, 160, 20).commit()
            tryCompare(viewer, "moving", false)
            verify(viewer.at > held, "it glides on")
            compare(viewer.pos, viewer.at)
            verify(!viewer.cut)
        }

        function test_the_wheel_over_the_strip_steps() {
            make(10, 4)
            mouseWheel(strip(), 100, 30, 0, -120)
            settled(5)
            mouseWheel(strip(), 100, 30, 0, 120)
            settled(4)
        }

        function test_a_sideways_wheel_turns_one() {
            make(10, 4)
            mouseWheel(viewer, 700, 400, -120, 0)
            settled(5)
        }

        function test_the_keys_step_and_reach_both_ends() {
            make(10, 4)
            keyClick(Qt.Key_Right)
            settled(5)
            keyClick(Qt.Key_Left)
            settled(4)
            keyClick(Qt.Key_End)
            compare(viewer.at, 9)
            settled(9)
            keyClick(Qt.Key_Right)
            settled(0)
            keyClick(Qt.Key_End)
            settled(9)
            keyClick(Qt.Key_Home)
            settled(0)
        }

        function test_a_file_that_is_no_picture_sits_in_the_same_row() {
            make(5, 1, { odd: 2 })
            const icon = tile(2)
            verify(!icon.pictured && icon.width > 0)
            slowly(-0.42, () => compare(all(page(2), "viewer-other").length, 1, "its page comes in beside"))
            settled(2)
            verify(Nav.pick("viewer:open"))
            slowly(-0.42)
            settled(3)
            tryVerify(() => all(viewer, "viewer-other").length === 0)
        }

        function test_zoomed_it_moves_inside_the_picture_and_never_turns() {
            make(3, 0, { w: 400, h: 860 })
            const area = under(page(0), "viewer-area")
            tryCompare(under(page(0), "viewer-full"), "status", Image.Ready)
            keyClick(Qt.Key_Z)
            tryCompare(area, "grown", 1)
            const was = area.contentX
            slowly(-0.4)
            compare(viewer.pos, 0)
            compare(viewer.at, 0)
            verify(area.contentX > was, "the picture moved")
            keyClick(Qt.Key_Space)
            tryCompare(area, "grown", 0)
            tryCompare(area, "contentX", 0)
            mouseClick(viewer, 200, 430)
            verify(viewer.open && viewer.zoomed, "a tap on the picture zooms")
            keyClick(Qt.Key_Right)
            verify(!viewer.zoomed)
            settled(1)
            mouseClick(viewer, 200, 120)
            verify(!viewer.open, "a tap beside it closes")
        }

        function test_the_arrows_are_seen_on_a_light_picture() {
            make(3, 1)
            for (const a of all(viewer, "viewer-arrow")) {
                compare(a.width, 48)
                compare(a.height, 48)
                const ground = a.background
                verify(ground.color.a > 0.8 && ground.color.hslLightness < 0.2, "a dark ground of its own")
                verify(ground.border.width >= 1 && ground.border.color.hslLightness > 0.9, "and a light edge")
                const icon = a.contentItem.children[0]
                verify(Qt.colorEqual(icon.colour, "#ffffff"))
            }
        }

        function test_a_neighbour_that_is_not_there_shows_its_name() {
            make(3, 0)
            Backend.fileShown = ({ [900]: Backend.fileShown[900] })
            slowly(-0.25, () => {
                const waits = all(page(1), "viewer-waits")
                compare(waits.length, 1)
                compare(waits[0].children[1].text, "picture-2.png")
            })
            settled(0)
        }

        function test_reduced_motion_goes_there_at_once() {
            make(10, 4, { still: true })
            viewer.step(1)
            compare(viewer.pos, 5)
            viewer.jump(9)
            compare(viewer.pos, 9)
            verify(!viewer.cut)
        }

        function test_the_strip_and_its_pictures_have_names() {
            make(3, 1)
            const count = under(viewer, "viewer-count")
            compare(count.text, "2 / 3")
            verify(count.width >= count.implicitWidth && count.width > 10, "the count is there from the start")
            compare(strip().Accessible.name, "All files, 2 of 3")
            compare(tile(2).Accessible.name, "picture-3.png, 3 of 3")
        }

        function test_nothing_moves_when_it_rests() {
            make(10, 4)
            viewer.step(1)
            settled(5)
            verify(!viewer.moving)
        }
    }
}
