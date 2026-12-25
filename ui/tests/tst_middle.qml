import QtQuick
import QtTest
import QtQuick.Controls.Basic
import P99

Item {
    id: top
    width: 1280
    height: 900

    Component { id: appComponent; App {} }
    Component { id: fieldComponent; Field {} }
    Component { id: secretComponent; SecretField {} }
    Component { id: areaComponent; Area {} }
    Component { id: sender; Btn {} }

    TestCase {
        name: "Middle"
        when: windowShown

        function init() {
            Theme.still = true
        }

        function cleanup() {
            Theme.font = "default"
            Theme.touch = false
            Theme.textScale = 1
        }

        function hintOf(item) {
            for (const c of item.children)
                if (c.text === item.placeholderText && c.implicitHeight !== undefined && c.verticalAlignment !== undefined)
                    return c
            return null
        }

        function middles(item, what, top) {
            const hint = hintOf(item)
            verify(hint, what + " has a hint")
            const line = hint.y + (hint.height - hint.implicitHeight) / 2 + hint.implicitHeight / 2
            const want = top ? item.topPadding + hint.implicitHeight / 2 : item.height / 2
            const at = hint.verticalAlignment === Text.AlignTop ? hint.y + hint.implicitHeight / 2 : line
            verify(hint.implicitHeight <= hint.height + 0.5, what + " leaves the hint its height, " + hint.implicitHeight + " in " + hint.height)
            verify(Math.abs(at - want) <= 1, what + " hint sits at " + at + ", not " + want + ", of " + item.height)
            item.text = "Hg"
            wait(0)
            item.cursorPosition = 0
            const typed = item.cursorRectangle
            const starts = top || item.sends !== undefined && item.height - item.topPadding - item.bottomPadding >= typed.height * 2 ? item.topPadding + typed.height / 2 : item.height / 2
            verify(Math.abs(typed.y + typed.height / 2 - starts) <= 1, what + " text sits at " + (typed.y + typed.height / 2) + ", not " + starts + ", of " + item.height)
            item.text = ""
        }

        function test_one_line_sits_in_the_middle_of_a_field_and_at_the_top_of_a_tall_box_data() {
            const rows = []
            for (const font of ["default", "system"])
                for (const scale of [0.8, 1, 1.3, 2])
                    rows.push({ tag: font + " " + scale, font: font, scale: scale })
            return rows
        }

        function test_one_line_sits_in_the_middle_of_a_field_and_at_the_top_of_a_tall_box(d) {
            Theme.font = d.font
            Theme.textScale = d.scale
            for (const touch of [false, true]) {
                Theme.touch = touch
                const said = "touch " + touch + " "
                const plain = createTemporaryObject(fieldComponent, top, { width: 300, placeholderText: "Search cards", glyph: "search" })
                waitForRendering(top, 50)
                middles(plain, said + "field")
                const button = createTemporaryObject(sender, top, {})
                for (const tall of [0, 200]) {
                    const beside = createTemporaryObject(areaComponent, top, { width: 420, placeholderText: "Comment… type @ to mention someone", sends: button, verb: "comment", beside: true })
                    beside.height = Math.max(tall, Theme.tap, beside.implicitHeight)
                    middles(beside, said + tall + " comment box", tall > 0)
                    const under = createTemporaryObject(areaComponent, top, { width: 420, placeholderText: "What happened", sends: button, verb: "save" })
                    under.height = Math.max(tall, under.implicitHeight)
                    middles(under, said + tall + " editor", true)
                    const bare = createTemporaryObject(areaComponent, top, { width: 420, placeholderText: "Why" })
                    bare.height = Math.max(tall, bare.implicitHeight)
                    middles(bare, said + tall + " area", tall > 0)
                }
            }
        }

        function test_a_box_that_grows_keeps_the_same_room_above_and_below_its_text() {
            const box = createTemporaryObject(areaComponent, top, { width: 300, placeholderText: "Why" })
            for (let lines = 1; lines < 6; ++lines) {
                box.text = Array(lines).fill("Hg").join("\n")
                box.height = box.implicitHeight
                wait(0)
                const first = box.positionToRectangle(0), last = box.positionToRectangle(box.length)
                verify(Math.abs(first.y - (box.height - last.y - last.height)) <= 1, lines + " lines: " + first.y + " above, " + (box.height - last.y - last.height) + " below")
            }
            box.height = 60
            wait(0)
            verify(box.positionToRectangle(0).y >= 0, "a full box starts at its first line, not above its edge: " + box.positionToRectangle(0).y)
        }

        function test_the_comment_box_of_an_open_card_holds_its_hint_in_the_middle_data() {
            return [{ tag: "phone", w: 393, h: 852, touch: "1" }, { tag: "wide", w: 1280, h: 800, touch: "0" }]
        }

        function test_the_comment_box_of_an_open_card_holds_its_hint_in_the_middle(d) {
            createTemporaryObject(appComponent, top, { argv: ["--demo", "touch=" + d.touch], width: d.w, height: d.h })
            tryVerify(() => Backend.ready && Backend.lanes.some(m => m.count > 0), 5000)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Nav.pick("detail:reply") !== null, 5000)
            const box = Nav.pick("detail:reply")
            tryVerify(() => box.width > 100 && box.height >= Theme.tap, 5000)
            middles(box, d.tag)
            Nav.close()
        }
    }
}
