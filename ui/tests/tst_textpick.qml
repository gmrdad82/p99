import QtQuick
import QtTest
import P99
import "../qml/P99/Markdown.js" as Md

Item {
    id: top
    width: 1440
    height: 900

    Component { id: appComponent; App {} }
    TextEdit { id: pasted; visible: false }

    TestCase {
        name: "TextPick"
        when: windowShown

        SignalSpy { id: refused; target: Backend; signalName: "failed" }

        function initTestCase() { Theme.still = true }
        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
            clip("nothing yet")
        }
        function cleanup() {
            Nav.keysSheet = false
            Nav.sheet = ""
            Nav.replyTo = 0
            Nav.replyText = ""
            Backend.closeCard()
            Backend.openTalks = ({})
            Nav.view = "board"
            Theme.touch = false
            Theme.platform = Qt.platform.os
            Theme.still = true
        }

        function open(touch, space, key) {
            wait(0)
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(touch ? ["touch=1"] : [], key ? ["settled=1"] : []), width: touch ? 393 : 1440, height: touch ? 852 : 900 })
            verify(app)
            Theme.touch = touch
            tryVerify(() => Backend.ready && app.started, 5000)
            app.forceActiveFocus()
            Nav.open(key || "BUG-12", space || "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === (key || "BUG-12") && Nav.pick("detail:scroll") !== null && texts().length > 0 && Backend.thread.count > 0, 5000)
            wait(60)
            return app
        }

        function clip(words) {
            pasted.text = words
            pasted.selectAll()
            pasted.copy()
        }

        function pasting() {
            pasted.text = ""
            pasted.paste()
            return pasted.text
        }

        function gather(item, fits, out) {
            if (!item || !item.visible)
                return out
            if (fits(item))
                out.push(item)
            for (const c of item.children || [])
                gather(c, fits, out)
            return out
        }

        function scroller() { return Nav.pick("detail:scroll") }
        function texts() { return gather(scroller().contentItem, i => i.letGo !== undefined && i.blocks !== undefined && i.height > 0, []) }
        function comment(words) { return texts().find(m => m.blocks.some(b => b.text.indexOf(words) >= 0)) }
        function named(name) { return gather(scroller().contentItem, i => i.objectName === name, [])[0] || null }

        function show(item) {
            const f = scroller()
            const y = item.mapToItem(f.contentItem, 0, 0).y
            f.contentY = Math.max(0, Math.min(f.contentHeight - f.height, y - 200))
            wait(30)
        }

        function at(md, word, end) {
            for (const leaf of md.leaves()) {
                const probe = createTemporaryQmlObject("import QtQuick; TextEdit { visible: false; textFormat: TextEdit.RichText; wrapMode: TextEdit.Wrap }", leaf.item)
                probe.font = leaf.item.font
                probe.width = leaf.item.width
                probe.text = "<p style=\"margin:0;line-height:125%\">" + leaf.item.text.replace(/<(?!\/?[bi]>)[^>]*>/g, "") + "</p>"
                const i = probe.getText(0, probe.length).indexOf(word)
                if (i < 0)
                    continue
                const box = probe.positionToRectangle(end ? i + word.length : i)
                return leaf.item.mapToItem(top, box.x, box.y + box.height / 2)
            }
            fail("no " + word)
        }

        function middle(md, word) {
            const a = at(md, word), b = at(md, word, true)
            return Qt.point((a.x + b.x) / 2, a.y)
        }

        function centre(item) { return item.mapToItem(top, item.width / 2, item.height / 2) }

        function hold(p) {
            const t = touchEvent(top)
            t.press(0, top, p.x, p.y).commit()
            wait(Carry.hold + 120)
            return t
        }

        function lift(t, p) {
            t.release(0, top, p.x, p.y).commit()
            wait(20)
        }

        function press(p) { lift(hold(p), p) }

        function tap(p) {
            const t = touchEvent(top)
            t.press(0, top, p.x, p.y).commit()
            t.release(0, top, p.x, p.y).commit()
            wait(20)
        }

        function slide(t, from, to, steps) {
            for (let i = 1; i <= steps; ++i) {
                t.move(0, top, from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps).commit()
                wait(16)
            }
        }

        function pull(name, to) {
            const h = named(name)
            verify(h, name)
            const from = h.mapToItem(top, h.start ? h.width - 12 : 12, 14)
            const lifted = h.mapToItem(top, h.start ? h.width - 6 : 6, 6 - h.tall / 2)
            const goal = Qt.point(to.x + from.x - lifted.x, to.y + from.y - lifted.y)
            const t = touchEvent(top)
            t.press(0, top, from.x, from.y).commit()
            slide(t, from, goal, 8)
            lift(t, goal)
        }

        function drag(a, b) {
            mousePress(top, a.x, a.y)
            for (let i = 1; i <= 8; ++i)
                mouseMove(top, a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8, 5, Qt.LeftButton)
            mouseRelease(top, b.x, b.y)
            wait(10)
        }

        function test_a_hold_on_a_word_of_a_comment_picks_it_and_copy_takes_it() {
            open(true)
            const md = comment("Reproduced.")
            show(md)
            press(middle(md, "discount"))
            verify(Nav.textPick && Nav.textPick.any)
            compare(Nav.textPick.words(), "discount")
            verify(named("pick-start") && named("pick-end"), "two handles")
            const copy = named("pick-copy")
            verify(copy, "a Copy pill")
            tap(centre(copy))
            compare(pasting(), "discount")
            tryVerify(() => Nav.textPick === null, 1000)
        }

        function marked(item) {
            let sum = item.persistentSelection === true && item.selectedText.length > 0 ? 1 : 0
            for (const kid of item.children)
                sum += marked(kid)
            return sum
        }

        function test_no_mark_stays_after_a_plain_copy() {
            open(true)
            const md = comment("Reproduced.")
            show(md)
            press(middle(md, "discount"))
            compare(marked(md), 1)
            tap(centre(named("pick-copy")))
            tryVerify(() => marked(md) === 0, 1000)
        }

        function test_no_mark_stays_after_handles_and_a_copy() {
            open(true)
            const md = texts()[0]
            show(md)
            press(middle(md, "coupon"))
            pull("pick-end", at(md, "winter scarf", true))
            verify(marked(md) > 1)
            tap(centre(named("pick-copy")))
            tryVerify(() => marked(md) === 0, 1000)
        }

        function test_no_mark_stays_after_a_copy_when_the_card_came_again_in_between() {
            open(true)
            const md = texts()[0]
            show(md)
            press(middle(md, "coupon"))
            compare(marked(md), 1)
            Backend.card = Object.assign({}, Backend.card, { blocks: Md.blocks(Backend.card.body) })
            wait(50)
            verify(Nav.textPick && Nav.textPick.any, "the pick stays")
            compare(marked(md), 1, "one mark after the card came again")
            tap(centre(named("pick-copy")))
            tryVerify(() => marked(md) === 0, 1000)
        }

        function test_the_handles_stretch_the_pick_over_the_paragraphs() {
            open(true)
            const md = texts()[0]
            show(md)
            press(middle(md, "coupon"))
            compare(Nav.textPick.words(), "coupon")
            pull("pick-end", at(md, "winter scarf", true))
            compare(Nav.textPick.words(), "coupon from the cart leaves the old total on screen.\n\nSteps\n1. Add the winter scarf")
            pull("pick-start", at(md, "Removing"))
            compare(Nav.textPick.words(), "Removing a coupon from the cart leaves the old total on screen.\n\nSteps\n1. Add the winter scarf")
            pull("pick-end", at(md, "Removing", true))
            compare(Nav.textPick.words(), "Removing")
            verify(named("pick-start") && named("pick-end"))
        }

        function test_a_handle_pulled_past_the_other_turns_the_pick_around() {
            open(true)
            const md = comment("Reproduced.")
            show(md)
            press(middle(md, "discount"))
            pull("pick-end", at(md, "cart"))
            compare(Nav.textPick.words(), "cart keeps the ")
        }

        function test_a_finger_that_stays_down_after_the_hold_takes_whole_words() {
            open(true)
            const md = comment("Reproduced.")
            show(md)
            const a = middle(md, "keeps"), b = middle(md, "discount")
            const t = hold(a)
            const where = scroller().contentY
            slide(t, a, b, 6)
            lift(t, b)
            compare(Nav.textPick.words(), "keeps the discount")
            compare(scroller().contentY, where)
        }

        function test_select_all_covers_the_whole_text_and_copies_it_readable() {
            open(true)
            const md = texts()[0]
            show(md)
            press(middle(md, "coupon"))
            tap(centre(named("pick-all")))
            verify(Nav.textPick.whole)
            verify(!named("pick-all"))
            tryVerify(() => named("pick-copy") !== null)
            tap(centre(named("pick-copy")))
            const got = pasting()
            verify(got.startsWith("Removing a coupon from the cart leaves the old total on screen.\n\nSteps\n1. Add the winter scarf to the cart.\n2. Apply WINTER10, then remove it.\n3. The total still shows €35.10 instead of €39.00."), got)
        }

        function test_a_tap_elsewhere_and_back_let_go() {
            open(true)
            const md = comment("Reproduced.")
            show(md)
            press(middle(md, "discount"))
            tap(middle(md, "Reproduced"))
            verify(!Nav.textPick || !Nav.textPick.any)
            press(middle(md, "discount"))
            verify(Nav.textPick.any)
            const head = Nav.pick("detail:head").mapToItem(top, 150, 24)
            tap(head)
            tryVerify(() => Nav.textPick === null, 1000)
            press(middle(md, "discount"))
            keyClick(Qt.Key_Back)
            compare(Nav.textPick, null)
            compare(Backend.openKey, "BUG-12", "the first Back only lets go")
            keyClick(Qt.Key_Back)
            compare(Backend.openKey, "")
        }

        function test_a_flick_that_starts_on_the_text_scrolls_and_picks_nothing() {
            open(true)
            const f = scroller()
            const md = texts()[0]
            f.contentY = 0
            wait(30)
            const a = middle(md, "coupon"), b = Qt.point(a.x + 4, a.y - 160)
            const t = touchEvent(top)
            t.press(0, top, a.x, a.y).commit()
            slide(t, a, b, 8)
            lift(t, b)
            tryVerify(() => !f.moving, 5000)
            verify(f.contentY > 60, "contentY " + f.contentY)
            compare(Nav.textPick, null)
        }

        function test_a_scroll_keeps_the_pick_and_the_menu_comes_back() {
            open(true)
            const f = scroller()
            const md = comment("Reproduced.")
            show(md)
            press(middle(md, "discount"))
            const was = f.contentY
            const a = Qt.point(200, 500), b = Qt.point(200, 560)
            const t = touchEvent(top)
            t.press(0, top, a.x, a.y).commit()
            slide(t, a, b, 6)
            verify(!named("pick-copy"), "no menu while it scrolls")
            lift(t, b)
            tryVerify(() => !f.moving, 5000)
            verify(f.contentY !== was)
            compare(Nav.textPick.words(), "discount")
            tryVerify(() => named("pick-copy") !== null, 1000)
        }

        function linked(touch) {
            open(touch)
            const md = texts()[0]
            md.blocks = Md.blocks("See [the other card](p99://card/juniper/BUG-26) and @ada first.\n\n> A [quoted link](p99://card/juniper/BUG-26) too.")
            wait(30)
            show(md)
            return md
        }

        function test_a_tap_and_a_click_still_follow_a_link_data() { return [{ tag: "tap", touch: true }, { tag: "click", touch: false }] }
        function test_a_tap_and_a_click_still_follow_a_link(d) {
            const p = middle(linked(d.touch), "other")
            if (d.touch)
                tap(p)
            else
                mouseClick(top, p.x, p.y)
            tryVerify(() => Backend.openKey === "BUG-26", 5000)
        }

        function test_a_hold_on_a_link_picks_its_word_and_does_not_follow() {
            const md = linked(true)
            press(middle(md, "other"))
            compare(Nav.textPick.words(), "other")
            compare(Backend.openKey, "BUG-12")
        }

        function test_the_mouse_drags_over_paragraphs_and_ctrl_c_copies() {
            open(false)
            const md = texts()[0]
            const f = scroller(), was = f.contentY
            drag(at(md, "leaves"), at(md, "winter", true))
            compare(f.contentY, was, "the page stays")
            compare(Nav.textPick.words(), "leaves the old total on screen.\n\nSteps\n1. Add the winter")
            verify(!named("pick-start") && !named("pick-copy"), "no handles for the mouse")
            keyClick(Qt.Key_C, Qt.ControlModifier)
            compare(pasting(), "leaves the old total on screen.\n\nSteps\n1. Add the winter")
            verify(!Nav.textPick.any, "a copy lets the text go")
            keyClick(Qt.Key_A, Qt.ControlModifier)
            verify(Nav.textPick.whole, "Ctrl+A still works after a copy")
        }

        function test_a_double_click_takes_a_word_and_ctrl_a_the_whole_text() {
            open(false)
            const md = comment("Reproduced.")
            show(md)
            const p = middle(md, "discount")
            mouseDoubleClickSequence(top, p.x, p.y)
            compare(Nav.textPick.words(), "discount")
            keyClick(Qt.Key_A, Qt.ControlModifier)
            compare(Nav.textPick.words(), "Reproduced. The cart keeps the discount it read when the page opened, and removing the coupon does not ask for the total again.")
            wait(600)
            mouseClick(top, p.x, p.y)
            verify(!Nav.textPick.any)
            keyClick(Qt.Key_A, Qt.ControlModifier)
            verify(Nav.textPick.whole, "Ctrl+A after a plain click")
        }

        function test_the_keys_of_the_page_work_before_and_after_a_pick() {
            open(false)
            const md = texts()[0]
            const p = middle(md, "coupon")
            mouseClick(top, p.x, p.y)
            keyClick("?")
            compare(Nav.keysSheet, true)
            keyClick(Qt.Key_Escape)
            compare(Nav.keysSheet, false)
            wait(600)
            mouseDoubleClickSequence(top, p.x, p.y)
            verify(Nav.textPick.any)
            keyClick(Qt.Key_Escape)
            compare(Nav.textPick, null)
            compare(Backend.openKey, "BUG-12")
            keyClick("?")
            compare(Nav.keysSheet, true)
            keyClick(Qt.Key_Escape)
            keyClick(Qt.Key_Escape)
            compare(Backend.openKey, "")
        }

        function test_a_new_reading_of_the_same_card_keeps_the_pick_and_a_new_text_drops_it() {
            open(true)
            const md = texts()[0]
            show(md)
            press(middle(md, "coupon"))
            const same = JSON.parse(JSON.stringify(md.blocks))
            md.blocks = same
            wait(30)
            compare(Nav.textPick.words(), "coupon")
            verify(named("pick-end"))
            md.blocks = Md.blocks("Another text.")
            tryVerify(() => Nav.textPick === null, 1000)
        }

        function test_the_drawn_pick_sits_on_the_letters_of_every_kind_of_block() {
            open(true)
            const md = texts()[0]
            md.blocks = Md.blocks("# Heading with **bold** words that wraps on a phone for sure\n\nA `code()` word, *italic*, **bold**, [link](https://example.com/a), 日本語 and 😀 on lines that wrap more than once.\n\n- One item that is long enough to need a second line on a phone\n\n> A quote by Grace Hopper that is long enough to need a second line\n\n```\nlet a = 1\n  let b = 2\n```\n\n| Thing | Price |\n|---|---:|\n| **Scarf** in winter blue wool | €39 |")
            wait(30)
            show(md)
            press(middle(md, "that"))
            Nav.textPick.all()
            const leaves = Nav.textPick.leaves
            verify(leaves.length >= 9)
            for (let i = 0; i < leaves.length; ++i) {
                const text = leaves[i].item, ruler = Nav.textPick.rulers[i]
                compare(ruler.lineCount, text.lineCount, text.text)
                fuzzyCompare(ruler.contentHeight, text.contentHeight, 0.6, text.text)
                fuzzyCompare(ruler.contentWidth, text.contentWidth, 1.1, text.text)
            }
            verify(Nav.textPick.words().endsWith("let a = 1\n  let b = 2\n\nThing\tPrice\nScarf in winter blue wool\t€39"), Nav.textPick.words())
        }

        function test_a_handle_at_the_left_edge_is_not_the_swipe_back() {
            open(true)
            Theme.platform = "ios"
            const md = texts()[0]
            show(md)
            press(middle(md, "Removing"))
            pull("pick-start", at(md, "coupon"))
            compare(Backend.openKey, "BUG-12")
            compare(Nav.textPick.words(), " a ")
        }

        function test_a_click_elsewhere_and_the_editor_let_go_of_the_mouse_pick() {
            open(false)
            const md = texts()[0]
            const p = middle(md, "coupon")
            mouseDoubleClickSequence(top, p.x, p.y)
            verify(Nav.textPick.any)
            const head = Nav.pick("detail:head")
            const free = head.mapToItem(top, 250, 24)
            mouseClick(top, free.x, free.y)
            compare(Nav.textPick, null)
            wait(600)
            mouseDoubleClickSequence(top, p.x, p.y)
            verify(Nav.textPick.any)
            Nav.editing = true
            compare(Nav.textPick, null)
            Nav.editing = false
        }

        function test_only_one_text_is_picked_at_a_time() {
            open(false)
            const one = middle(texts()[0], "coupon")
            mouseDoubleClickSequence(top, one.x, one.y)
            compare(Nav.textPick.words(), "coupon")
            const md = texts()[1]
            const word = md.leaves()[0].item.text.split(" ")[0]
            const two = middle(md, word)
            wait(600)
            mouseDoubleClickSequence(top, two.x, two.y)
            compare(Nav.textPick.md, md)
            compare(Nav.textPick.words(), word)
            compare(texts()[0].pick, null)
        }

        function test_a_drag_held_at_the_foot_scrolls_on() {
            open(true)
            const f = scroller()
            const md = texts()[0]
            md.blocks = Md.blocks("A long line of words that wraps on a phone.\n\n".repeat(40))
            f.contentY = 0
            wait(30)
            const a = middle(md, "words")
            const foot = Qt.point(a.x, f.mapToItem(top, 0, f.height - 4).y)
            const t = hold(a)
            slide(t, a, foot, 8)
            const was = f.contentY
            tryVerify(() => f.contentY > was + 60, 3000)
            lift(t, foot)
            const rest = f.contentY
            wait(80)
            compare(f.contentY, rest, "it stops with the finger")
            verify(Nav.textPick.words().split("\n\n").length > 8)
        }

        function test_a_comment_inside_an_open_talk_is_picked_too() {
            open(true, "juniper", "TSK-39")
            const f = scroller()
            for (let i = 0; i < Backend.thread.count; ++i)
                if (Backend.thread.get(i).type === "talk")
                    Backend.showTalk(Backend.openRef + "|" + Backend.thread.get(i).key, true)
            wait(80)
            const notes = gather(f.contentItem, i => i.objectName === "talk-note", [])
            verify(notes.length > 0)
            const md = gather(notes[0], i => i.letGo !== undefined && i.height > 0, [])[0]
            show(md)
            const word = md.leaves()[0].item.text.split(" ")[1]
            press(middle(md, word))
            verify(Nav.textPick && Nav.textPick.any)
            compare(Nav.textPick.md, md)
        }

        function test_nothing_is_made_until_a_text_is_touched() {
            open(true)
            compare(gather(scroller().contentItem, i => i.selectionStart !== undefined && i.readOnly === true, []).length, 0)
            compare(Nav.textPick, null)
        }
    }
}
