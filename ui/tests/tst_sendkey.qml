import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1600
    height: 1000

    Component { id: appComponent; App {} }
    Component { id: spyComponent; SignalSpy { signalName: "clicked" } }

    TestCase {
        name: "SendKey"
        when: windowShown

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
            Theme.still = true
            Theme.touch = false
            Theme.platform = "linux"
        }

        function cleanup() {
            Theme.touch = false
            Theme.platform = Qt.platform.os
            Nav.editing = false
            Nav.composing = false
            Nav.sheet = ""
            Nav.bulk = false
            Nav.replyText = ""
            Nav.replyTo = 0
            Backend.picked = []
            Nav.close()
        }

        function make() {
            wait(0)
            Nav.composing = false
            Nav.sheet = ""
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"], width: top.width, height: top.height })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 5000)
            return app
        }

        function spyOn(button) {
            const spy = createTemporaryObject(spyComponent, top, { target: button })
            verify(spy && spy.valid)
            return spy
        }

        function hintOf(area) {
            for (const c of (area.frame || area).children)
                if (c.objectName === "send-hint")
                    return c
            return null
        }

        function ctrlEnter() {
            keyClick(Qt.Key_Return, Qt.ControlModifier)
        }

        function enterMakesANewLine(area, what) {
            area.forceActiveFocus()
            verify(area.activeFocus, what)
            area.text = ""
            keyClick(Qt.Key_A)
            keyClick(Qt.Key_Return)
            keyClick(Qt.Key_B)
            compare(area.text, "a\nb", what + ": Enter alone adds a line")
        }

        function checkHint(area, verb) {
            const hint = hintOf(area)
            verify(hint, verb)
            verify(hint.visible, verb)
            compare(hint.text, "Ctrl+Enter to " + verb)
            verify(!/\b(check|cross)\b/i.test(hint.text))
            const p = hint.mapToItem(area, 0, 0)
            const q = hint.mapToItem(area.frame, 0, 0)
            verify(q.x + hint.width <= area.frame.width, verb + " sits inside the box")
            verify(q.y + hint.height <= area.frame.height, verb + " sits inside the box")
            if (area.framed)
                verify(p.y >= area.parent.parent.mapToItem(area, 0, 0).y + area.parent.parent.height, verb + ": typed text stops above the hint")
            else
                verify(area.bottomPadding >= area.padding + hint.height, verb + ": typed text stops above the hint")
            Theme.platform = "osx"
            compare(hint.text, "⌘ Enter to " + verb)
            Theme.platform = "linux"
            const height = area.height
            Theme.touch = true
            verify(!hint.visible, verb + ": no hint on a phone or tablet")
            Theme.touch = false
            compare(area.height, height, verb + ": the hint leaves the box's height alone")
        }

        function test_drop_reason() {
            make()
            const key = Backend.lanes[1].get(0).key
            Backend.togglePick(key)
            tryVerify(() => Nav.pick("select:drop") !== null, 5000)
            mouseClick(Nav.pick("select:drop"))
            tryCompare(Nav, "sheet", "drop")
            const why = Nav.pick("drop:why")
            const save = Nav.pick("drop:save")
            const spy = spyOn(save)
            checkHint(why, "drop")
            enterMakesANewLine(why, "drop")
            why.text = ""
            verify(!save.enabled)
            ctrlEnter()
            compare(spy.count, 0, "inert while Drop is disabled")
            compare(Nav.sheet, "drop")
            why.text = "Not needed after the redesign"
            why.forceActiveFocus()
            ctrlEnter()
            compare(spy.count, 1)
            tryVerify(() => Backend.findCard(key) && Backend.findCard(key).lane === 5, 5000)
            compare(Backend.lanes[5].get(Backend.findCard(key).index).mark, "cross")
            compare(Nav.sheet, "")
        }

        function test_mark_reason() {
            make()
            const key = Backend.lanes[3].get(0).key
            Backend.picked = [key]
            Nav.bulk = true
            Nav.sheet = "cross"
            tryVerify(() => Nav.pick("cross:why") !== null, 5000)
            const why = Nav.pick("cross:why")
            const save = Nav.pick("cross:save")
            const spy = spyOn(save)
            checkHint(why, "save")
            enterMakesANewLine(why, "mark")
            why.text = "  "
            ctrlEnter()
            compare(spy.count, 0, "inert while Save is disabled")
            compare(Nav.sheet, "cross")
            why.text = "Still wrong on the last step"
            why.forceActiveFocus()
            ctrlEnter()
            compare(spy.count, 1)
            tryVerify(() => Backend.lanes[3].get(Backend.findCard(key).index).mark === "cross", 5000)
            compare(Nav.sheet, "")
        }

        function test_comment_and_reply() {
            make()
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Nav.pick("detail:reply") !== null, 5000)
            const box = Nav.pick("detail:reply")
            const send = Nav.pick("detail:send")
            const spy = spyOn(send)
            checkHint(box, "comment")
            Nav.replyTo = 1
            compare(hintOf(box).text, "Ctrl+Enter to reply")
            Nav.replyTo = 0
            enterMakesANewLine(box, "comment")
            Nav.replyText = ""
            verify(!send.enabled)
            ctrlEnter()
            compare(spy.count, 0, "inert while Send is disabled")
            Nav.replyText = "Seen again on the second try"
            box.forceActiveFocus()
            ctrlEnter()
            compare(spy.count, 1)
            tryCompare(Nav, "replyText", "", 5000, "sent as the button sends")
            keyClick(Qt.Key_Return, Qt.MetaModifier)
            compare(spy.count, 1, "an empty box stays inert with Meta too")
            Nav.replyText = "Once more"
            box.forceActiveFocus()
            keyClick(Qt.Key_Enter, Qt.MetaModifier)
            compare(spy.count, 2, "Meta and the keypad Enter send too")
            box.forceActiveFocus()
            keyClick(Qt.Key_Escape)
            verify(!box.activeFocus, "Esc still leaves the box")
        }

        function test_new_card_details() {
            make()
            Nav.composing = true
            tryVerify(() => Nav.pick("new:details") !== null && Nav.pick("new:details").visible, 5000)
            const details = Nav.pick("new:details")
            const create = Nav.pick("new:create")
            const spy = spyOn(create)
            checkHint(details, "create")
            enterMakesANewLine(details, "new card")
            create.enabled = false
            ctrlEnter()
            compare(spy.count, 0, "inert while Create card is disabled")
            compare(Nav.composing, true)
            create.enabled = true
            Nav.newTitle = "The total keeps the old price"
            details.forceActiveFocus()
            const before = Backend.lanes[0].count
            ctrlEnter()
            compare(spy.count, 1)
            tryVerify(() => !Nav.composing && Backend.lanes[0].count === before + 1, 5000)
        }

        function test_card_edit() {
            make()
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null, 5000)
            Nav.editing = true
            tryVerify(() => Nav.pick("edit:body") !== null && Nav.pick("edit:body").visible, 5000)
            const body = Nav.pick("edit:body")
            const save = Nav.pick("edit:save")
            const spy = spyOn(save)
            checkHint(body, "save")
            enterMakesANewLine(body, "edit")
            save.enabled = false
            ctrlEnter()
            compare(spy.count, 0, "inert while Save is disabled")
            compare(Nav.editing, true)
            save.enabled = true
            body.text = "Edited with the keyboard"
            body.forceActiveFocus()
            ctrlEnter()
            compare(spy.count, 1)
            compare(Nav.editing, false)
            tryVerify(() => Backend.card && Backend.card.body === "Edited with the keyboard", 5000)
        }
    }
}
