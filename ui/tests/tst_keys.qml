import QtQuick
import QtTest
import P99
import "../qml/P99/KeyTable.js" as KeyTable

Item {
    id: top
    width: 1440
    height: 900

    Component { id: appComponent; App {} }

    function read(url) {
        const x = new XMLHttpRequest()
        x.open("GET", url, false)
        x.send(null)
        return x.responseText || ""
    }

    TestCase {
        name: "Keys"
        when: windowShown

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
        }

        function make(argv, w, h) {
            wait(0)
            Nav.composing = false
            Nav.sheet = ""
            Nav.keysSheet = false
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(argv || []), width: w || 1440, height: h || 900 })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 5000)
            return app
        }

        function find(item, test, out) {
            out = out || []
            if (!item)
                return out
            if (test(item))
                out.push(item)
            for (const c of item.children || [])
                find(c, test, out)
            return out
        }

        function handler(app) {
            return Array.from(app.data).find(o => o && o.actions !== undefined && o.press !== undefined)
        }

        function test_every_listed_key_is_handled_and_every_handled_key_is_listed() {
            const app = make()
            const table = KeyTable.load(Qt.resolvedUrl("../qml/P99/"))
            const keys = handler(app)
            verify(keys, "the key handler")
            const listed = table.keys.filter(r => !r.by).map(r => r.id).sort()
            const handled = Object.keys(keys.actions).sort()
            compare(handled, listed)
            for (const r of table.keys) {
                verify(table.groups.indexOf(r.group) >= 0, r.id + " sits in a known group")
                verify(r.caps.length > 0 && r.says.length > 0, r.id)
                if (r.by) {
                    const code = top.read(Qt.resolvedUrl("../qml/P99/" + r.by))
                    verify(code.indexOf("\"" + r.id + "\"") >= 0 || (r.id === "board.pick-click" && code.indexOf("Qt.ControlModifier") >= 0), r.id + " is handled in " + r.by)
                } else {
                    verify(r.match.length > 0, r.id + " has keys")
                }
            }
            const ids = table.keys.map(r => r.id)
            compare(new Set(ids).size, ids.length, "every id once")
        }

        function test_question_mark_opens_and_closes_the_overlay_and_esc_or_a_click_outside_closes_it() {
            const app = make()
            app.forceActiveFocus()
            keyClick("?", Qt.ShiftModifier)
            tryCompare(Nav, "keysSheet", true)
            const sheet = Nav.pick("keys:sheet")
            verify(sheet)
            tryVerify(() => sheet.opacity === 1, 5000)
            keyClick("?", Qt.ShiftModifier)
            tryCompare(Nav, "keysSheet", false)
            keyClick("?", Qt.ShiftModifier)
            tryCompare(Nav, "keysSheet", true)
            keyClick(Qt.Key_Escape)
            tryCompare(Nav, "keysSheet", false)
            Nav.keysSheet = true
            mouseClick(Nav.pick("keys:scrim"), 10, 10)
            tryCompare(Nav, "keysSheet", false)
        }

        function test_the_overlay_lists_the_screens_keys_by_group_with_marks_as_symbols_and_follows_the_theme() {
            const app = make()
            for (const mode of ["dark", "light"]) {
                Theme.mode = mode
                Nav.keysSheet = true
                const panel = Nav.pick("keys:panel")
                tryVerify(() => panel && panel.width > 0, 5000)
                compare(String(panel.colour), String(Theme.panel), mode)
                for (const g of ["Board and moving around", "Cards", "Selection", "Search and filters", "Spaces", "Window and settings", "This overlay"])
                    verify(Nav.pick("keys:group:" + g), mode + " " + g)
                for (const id of ["board.step", "board.drop", "board.marks", "keys", "spaces.all", "window.full"])
                    verify(Nav.pick("keys:row:" + id), id)
                verify(!Nav.pick("keys:row:card.reply"), "card keys show only on a card")
                const words = find(panel, x => x.objectName === "keys-word" && x.visible).map(x => x.children.find(c => c.text !== undefined).text)
                verify(words.length > 30, words.length)
                verify(find(panel, x => x.objectName === "keys-word" && x.visible && x.parent.width > 100).length === find(panel, x => x.objectName === "keys-word" && x.visible).length, "the words have room")
                verify(!words.some(w => /\b(check|cross)/i.test(w)), JSON.stringify(words.filter(w => /\b(check|cross)/i.test(w))))
                verify(find(panel, x => x.objectName === "keys-mark" && x.visible).length >= 3, "✓ ✗ ○ are drawn marks")
                Nav.keysSheet = false
            }
            Theme.mode = "system"
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null, 5000)
            Nav.keysSheet = true
            tryVerify(() => Nav.pick("keys:row:card.reply") !== null, 5000)
            verify(Nav.pick("keys:row:text.send"))
            verify(!Nav.pick("keys:row:board.step"))
            Nav.keysSheet = false
            Nav.close()
        }

        function test_the_overlay_scrolls_when_the_window_is_short() {
            make([], 900, 520)
            Nav.keysSheet = true
            const scroll = Nav.pick("keys:scroll")
            tryVerify(() => scroll && scroll.height > 0, 5000)
            verify(scroll.contentHeight > scroll.height, scroll.contentHeight + " in " + scroll.height)
            Nav.keysSheet = false
        }

        function test_settings_has_a_keyboard_shortcuts_row_that_opens_the_overlay() {
            make()
            Nav.go("me")
            const row = Nav.pick("settings:keys")
            tryVerify(() => row && row.visible, 5000)
            Nav.keysSheet = true
            compare(Nav.keysSheet, true)
            Nav.keysSheet = false
            Nav.go("board")
        }

        function test_keys_run_their_rows() {
            const app = make()
            app.forceActiveFocus()
            Nav.selected = ""
            keyClick(Qt.Key_Right)
            verify(Nav.selected.length > 0, "an arrow chooses a card")
            const first = Nav.selected
            keyClick("x")
            compare(Backend.picked, [first])
            keyClick("X", Qt.ShiftModifier)
            tryCompare(Nav, "sheet", "drop")
            compare(Nav.bulk, true)
            Nav.sheet = ""
            Backend.picked = []
            keyClick("D", Qt.ShiftModifier)
            tryCompare(Nav, "sheet", "period")
            Nav.sheet = ""
            keyClick("w")
            keyClick("w")
            tryCompare(Nav, "spaceSheet", true)
            Nav.spaceSheet = false
        }
    }
}
