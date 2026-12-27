import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1600
    height: 1400

    Component { id: appComponent; App {} }

    TestCase {
        name: "CommentBox"
        when: windowShown

        readonly property var faces: [
            { tag: "wide", w: 1440, h: 900, scale: 1, touch: false },
            { tag: "wide, large text", w: 1440, h: 900, scale: 1.5, touch: false },
            { tag: "phone", w: 360, h: 800, scale: 0.8, touch: true },
            { tag: "phone, largest text", w: 360, h: 800, scale: 2, touch: true }
        ]
        readonly property string long: "The total keeps the old shipping price after the address changes. ".repeat(20).trim()

        function initTestCase() { Theme.still = true }
        function cleanup() {
            Theme.textScale = 1
            Theme.touch = false
            Nav.sheet = ""
            Nav.touring = false
            Nav.replyText = ""
            Nav.replyTo = 0
            Nav.replyFiles = []
            Backend.closeCard()
            Nav.view = "board"
        }

        function open(face) {
            wait(0)
            Theme.textScale = face.scale
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(face.touch ? ["touch=1"] : []), width: face.w, height: face.h })
            verify(app)
            Theme.touch = face.touch
            tryVerify(() => Backend.ready && app.started, 5000)
            app.forceActiveFocus()
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12" && Nav.pick("detail:clip") !== null, 5000)
            wait(50)
            return app
        }

        function named(root, name) {
            if (!root)
                return null
            if (root.objectName === name)
                return root
            for (const c of root.children || []) {
                const found = named(c, name)
                if (found)
                    return found
            }
            return null
        }

        function drawing(root) {
            if (root.name === "paperclip" && root.drawing)
                return root
            for (const c of root.children || []) {
                const found = drawing(c)
                if (found)
                    return found
            }
            return null
        }

        function inBox(item) {
            const field = named(top, "reply-scroll").parent
            const at = item.mapToItem(field, 0, 0)
            return { left: at.x, top: at.y, right: at.x + item.width, bottom: at.y + item.height, wide: field.width, high: field.height }
        }

        function textRight(box) {
            let far = 0
            for (let i = 0; i <= box.length; ++i)
                far = Math.max(far, box.positionToRectangle(i).x)
            return far
        }

        function test_the_paperclip_sits_inside_the_box_and_text_never_runs_under_it_data() { return faces }
        function test_the_paperclip_sits_inside_the_box_and_text_never_runs_under_it(face) {
            open(face)
            const box = Nav.pick("detail:reply")
            const clip = Nav.pick("detail:clip")
            const art = drawing(clip)
            verify(art)
            const first = inBox(clip).top
            for (const text of ["", "One line", "One\nTwo\nThree", long, "w".repeat(400)]) {
                Nav.replyText = text
                wait(20)
                const at = inBox(art)
                verify(at.right <= at.wide && at.left > at.wide / 2 && at.top >= 0 && at.bottom <= at.high, "inside the box with " + text.length)
                compare(inBox(clip).top, first, "it stays with the first line with " + text.length)
                verify(textRight(box) <= at.left, "the text ends at " + textRight(box) + ", the paperclip starts at " + at.left)
                if (box.hinted) {
                    const own = named(named(top, "reply-scroll").parent, "send-hint")
                    verify(own)
                    const said = inBox(own)
                    verify(inBox(named(top, "reply-scroll")).bottom <= said.top, "the text ends above the hint")
                    verify(at.left > at.wide * 0.8, "the text has the box's width")
                    verify(at.bottom <= said.top, "the paperclip stands above the hint")
                    verify(Math.abs((at.wide - said.right) - (at.wide - at.right)) <= 3, "the same distance to the edge")
                    verify(said.bottom <= said.high)
                }
            }
            if (face.touch)
                verify(clip.width >= Theme.tap && clip.height >= Theme.tap)
        }

        function test_a_long_text_scrolls_inside_the_box_data() { return faces }
        function test_a_long_text_scrolls_inside_the_box(face) {
            open(face)
            const scroll = named(top, "reply-scroll")
            const box = Nav.pick("detail:reply")
            Nav.replyText = "Short"
            wait(20)
            compare(scroll.interactive, box.implicitHeight > scroll.height)
            Nav.replyText = long
            wait(20)
            tryCompare(scroll.parent, "height", 160)
            tryVerify(() => scroll.clip && scroll.interactive && scroll.contentHeight > scroll.height)
            box.forceActiveFocus()
            box.cursorPosition = box.length
            wait(20)
            const end = box.cursorRectangle.y + box.cursorRectangle.height - scroll.contentY
            verify(end <= scroll.height && end > 0, "the line being written is in sight: " + end)
            box.cursorPosition = 0
            wait(20)
            verify(box.cursorRectangle.y - scroll.contentY >= 0)
        }

        function test_the_paperclip_opens_the_files_by_press_and_by_key() {
            open(faces[0])
            Nav.touring = true
            const clip = Nav.pick("detail:clip")
            compare(clip.Accessible.name, "Add files to this comment")
            mouseClick(clip, clip.width / 2, clip.height / 2)
            compare(Nav.sheet, "attach")
            compare(Nav.picksFor, "reply")
            for (const key of [Qt.Key_Return, Qt.Key_Enter, Qt.Key_Space]) {
                Nav.sheet = ""
                Nav.picksFor = ""
                wait(20)
                clip.forceActiveFocus(Qt.TabFocusReason)
                verify(clip.visualFocus)
                verify(named(clip, "focus-ring").visible)
                keyClick(key)
                compare(Nav.sheet, "attach")
                compare(Nav.picksFor, "reply")
            }
        }

        function test_the_keyboard_reaches_the_paperclip_from_the_send_button() {
            open(faces[0])
            Nav.replyText = "One line"
            wait(20)
            Nav.pick("detail:send").forceActiveFocus(Qt.TabFocusReason)
            keyClick(Qt.Key_Tab, Qt.ShiftModifier)
            verify(Nav.pick("detail:clip").activeFocus)
        }

        function test_the_paperclip_waits_while_files_go_out() {
            open(faces[0])
            const clip = Nav.pick("detail:clip")
            clip.busy = true
            verify(clip.waiting)
            compare(clip.Accessible.description, "Working")
            tryVerify(() => clip.showing, 600)
            mouseClick(clip, clip.width / 2, clip.height / 2)
            compare(Nav.sheet, "")
            clip.busy = false
            tryVerify(() => !clip.waiting, 2000)
        }

        function test_a_reply_and_files_keep_the_box_whole_data() { return faces }
        function test_a_reply_and_files_keep_the_box_whole(face) {
            open(face)
            Nav.replyTo = 104
            Nav.addReplyFiles(["file:///srv/example/cart-total.png", "file:///srv/example/console.txt"])
            Nav.replyText = "Look here"
            wait(60)
            const at = inBox(drawing(Nav.pick("detail:clip")))
            verify(at.left > 0 && at.right <= at.wide && at.top >= 0 && at.bottom <= at.high)
            const box = named(top, "reply-scroll").parent
            const send = Nav.pick("detail:send")
            verify(box.mapToItem(top, box.width, 0).x <= send.mapToItem(top, 0, 0).x)
            compare(Nav.pick("detail:reply").verb, "reply")
        }

        function test_attach_buttons_carry_the_paperclip() {
            open(faces[0])
            compare(Nav.pick("detail:attach").glyph, "paperclip")
        }

        function test_a_draft_of_an_older_version_keeps_its_text() {
            open(faces[0])
            Drafts.put("reply:BUG-9", { text: "Kept words", to: 0, internal: true, files: [] }, null)
            Nav.turnTo("BUG-9")
            compare(Nav.replyText, "Kept words")
            Drafts.drop("reply:BUG-9")
        }
    }
}
