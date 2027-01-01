import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1440
    height: 1400

    Component { id: appComponent; App {} }

    TestCase {
        name: "Back"
        when: windowShown

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
            Theme.still = true
        }

        function cleanup() {
            Nav.composing = false
            Nav.sheet = ""
            Nav.projectSheet = false
            Nav.spaceSheet = false
            Nav.peopleSheet = false
            Nav.keysSheet = false
            Nav.demoSheet = false
            Nav.relinkSpace = ""
            Nav.close()
            Nav.view = "board"
            Nav.selected = ""
            Nav.replyText = ""
            Backend.picked = []
            Theme.touch = false
            Theme.platform = Qt.platform.os
        }

        readonly property var faces: [
            { tag: "phone", w: 393, h: 852, touch: "1", key: Qt.Key_Back },
            { tag: "tablet", w: 1032, h: 1376, touch: "1", key: Qt.Key_Back },
            { tag: "desktop", w: 1440, h: 900, touch: "0", key: Qt.Key_Escape }
        ]

        function started(d, more) {
            wait(0)
            Nav.view = "board"
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "touch=" + d.touch].concat(more || []), width: d.w, height: d.h })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 5000)
            app.forceActiveFocus()
            return app
        }

        function board(d, more) {
            const app = started(d, more)
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 5000)
            return app
        }

        function shown(name) {
            const item = Nav.pick(name)
            return item !== null && item.visible
        }

        function press(name) {
            tryVerify(() => shown(name), 5000, name + " is shown")
            const item = Nav.pick(name)
            tryVerify(() => item.visible && item.enabled && !isPolishScheduled(top.Window.window), 5000, name + " is ready")
            for (let p = item.parent; p; p = p.parent)
                if (p.contentY !== undefined && p.contentItem && p.interactive) {
                    const y = item.mapToItem(p.contentItem, 0, 0).y
                    if (y < p.contentY || y + item.height > p.contentY + p.height)
                        p.contentY = Math.max(0, Math.min(p.contentHeight - p.height, y - p.height / 2))
                    break
                }
            wait(0)
            const at = item.mapToItem(top, item.width / 2, item.height / 2)
            verify(at.x > 0 && at.x < top.width && at.y > 0 && at.y < top.height, name + " is on the screen at " + at.x + "," + at.y)
            mouseClick(item)
        }

        function settings(d) { press(d.tag === "phone" ? "tab:me" : d.tag === "tablet" ? "rail:me" : "rail:settings") }
        function waiting(d) { press(d.tag === "phone" ? "tab:waiting" : "rail:waiting") }
        function rootOnly(d) {
            keyClick(d.key)
            compare(Nav.view, "board")
        }

        function test_settings_and_its_parts_go_back_one_place_at_a_time_data() { return faces }
        function test_settings_and_its_parts_go_back_one_place_at_a_time(d) {
            board(d)
            waiting(d)
            compare(Nav.view, "waiting")
            settings(d)
            compare(Nav.view, "me")
            const parts = [["settings:licences", "licences"], ["settings:join", "door"]]
            if (d.tag === "desktop")
                parts.push(["settings:agents", "agents"])
            for (const [button, view] of parts) {
                press(button)
                compare(Nav.view, view)
                keyClick(d.key)
                compare(Nav.view, "me", view + " returns to Settings")
            }
            keyClick(d.key)
            compare(Nav.view, "waiting", "Settings returns to the list it was opened from")
            keyClick(d.key)
            compare(Nav.view, "board")
            compare(Nav.trail.length, 0)
        }

        function test_new_space_steps_back_then_returns_to_settings() {
            const d = faces[2]
            board(d)
            settings(d)
            Nav.go("newspace")
            tryVerify(() => shown("newspace:token"), 5000)
            Nav.pick("newspace:token").insert(0, "made-up-token")
            press("newspace:next")
            tryVerify(() => shown("newspace:back"), 5000)
            keyClick(Qt.Key_Escape)
            compare(Nav.view, "newspace")
            tryVerify(() => shown("newspace:token"), 5000)
            keyClick(Qt.Key_Escape)
            compare(Nav.view, "me")
        }

        function test_a_card_closes_to_the_list_it_was_opened_from_with_lane_and_filter_as_left_data() { return faces }
        function test_a_card_closes_to_the_list_it_was_opened_from_with_lane_and_filter_as_left(d) {
            board(d)
            Backend.setKind("bug")
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 5000)
            Nav.lane = 3
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null, 5000)
            press("detail:close")
            compare(Nav.openKey, "")
            compare(Nav.view, "board")
            compare(Nav.lane, 3)
            compare(Backend.kind, "bug")
            waiting(d)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null, 5000)
            keyClick(d.key)
            compare(Nav.openKey, "")
            compare(Nav.view, "waiting")
            Backend.setKind("")
        }

        function test_back_takes_one_layer_off_a_card_at_a_time_data() { return faces }
        function test_back_takes_one_layer_off_a_card_at_a_time(d) {
            const app = board(d)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.attachments.count > 0, 5000)
            press("detail:more")
            compare(Nav.sheet, "manage")
            keyClick(d.key)
            compare(Nav.sheet, "")
            compare(Nav.openKey, "BUG-12")
            press("detail:due")
            compare(Nav.sheet, "due")
            keyClick(d.key)
            compare(Nav.sheet, "")
            Nav.editing = true
            keyClick(d.key)
            verify(!Nav.editing)
            compare(Nav.openKey, "BUG-12", "leaving the edit keeps the card")
            Backend.openAttachment(1)
            tryVerify(() => shown("viewer:close"), 5000)
            press("viewer:close")
            tryVerify(() => !shown("viewer:close"), 5000)
            Backend.openAttachment(1)
            tryVerify(() => shown("viewer:close"), 5000)
            keyClick(d.key)
            tryVerify(() => !shown("viewer:close"), 5000)
            compare(Nav.openKey, "BUG-12")
            keyClick(d.key)
            compare(Nav.openKey, "", "the key still works after the picture closed")
            compare(Nav.view, "board")
        }

        function test_an_open_menu_closes_before_its_card_data() { return faces }
        function test_an_open_menu_closes_before_its_card(d) {
            board(d)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null, 5000)
            press("detail:lane")
            const menu = Nav.pick("detail:lane").popup
            tryVerify(() => menu.opened, 5000)
            keyClick(d.key)
            tryVerify(() => !menu.visible, 5000)
            compare(Nav.openKey, "BUG-12")
        }

        function test_the_people_list_of_a_mention_closes_before_the_card_and_keeps_the_text_data() { return faces }
        function test_the_people_list_of_a_mention_closes_before_the_card_and_keeps_the_text(d) {
            board(d)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null, 5000)
            Nav.replyText = "Thanks @ha"
            const detail = Nav.pick("detail:head").parent
            verify(detail.mentioning)
            keyClick(d.key)
            verify(!detail.mentioning)
            compare(Nav.openKey, "BUG-12")
            compare(Nav.replyText, "Thanks @ha")
            keyClick(d.key)
            compare(Nav.openKey, "")
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Nav.replyText === "Thanks @ha", 5000, "the text is there when the card opens again")
        }

        function test_a_card_opened_from_a_card_or_a_notification_returns_to_the_first_data() { return faces }
        function test_a_card_opened_from_a_card_or_a_notification_returns_to_the_first(d) {
            const app = board(d)
            Backend.selectProject("Checkout")
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null, 5000)
            Nav.replyText = "half a thought"
            app.openLink("p99://card/studio/TSK-5")
            compare(Nav.openKey, "TSK-5")
            compare(Nav.replyText, "", "the text stays with its own card")
            compare(Backend.space, "juniper", "the board under the card stays")
            compare(Backend.project, "Checkout")
            keyClick(d.key)
            compare(Nav.openKey, "BUG-12")
            compare(Backend.openSpace, "juniper")
            compare(Nav.replyText, "half a thought")
            keyClick(d.key)
            compare(Nav.openKey, "")
            compare(Backend.project, "Checkout")
        }

        function test_a_notification_over_settings_returns_to_settings_data() { return faces }
        function test_a_notification_over_settings_returns_to_settings(d) {
            board(d)
            settings(d)
            Backend.noticeClicked("studio", "TSK-5", "")
            compare(Nav.openKey, "TSK-5")
            compare(Backend.space, "juniper")
            keyClick(d.key)
            compare(Nav.openKey, "")
            compare(Nav.view, "me")
        }

        function test_search_returns_to_where_it_was_opened_data() { return faces }
        function test_search_returns_to_where_it_was_opened(d) {
            board(d)
            waiting(d)
            if (d.tag === "phone")
                press("tab:search")
            else
                press("top:search")
            const field = Nav.pick(d.tag === "phone" ? "search:field" : "top:search")
            field.forceActiveFocus()
            for (const c of "coupon")
                keyClick(c)
            compare(Nav.view, "search")
            tryVerify(() => Backend.results.count > 0, 5000)
            const hit = Backend.results.get(0)
            Nav.open(hit.cardKey, hit.space)
            keyClick(d.key)
            compare(Nav.openKey, "")
            compare(Nav.view, "search")
            compare(Backend.query, "coupon")
            keyClick(d.key)
            compare(Nav.view, "waiting")
            compare(Backend.query, "")
            compare(field.text, "")
        }

        function test_typing_searches_once_from_three_characters_and_an_empty_field_brings_the_page_back() {
            board(faces[2])
            waiting(faces[2])
            const field = Nav.pick("top:search")
            const asked = []
            const note = () => { if (Backend.searched.length) asked.push(Backend.searched) }
            Backend.searchedChanged.connect(note)
            field.forceActiveFocus()
            keyClick("c")
            keyClick("o")
            wait(400)
            compare([Nav.view, field.text, Backend.query, asked.length], ["waiting", "co", "", 0])
            for (const c of "upon")
                keyClick(c)
            compare([Nav.view, Backend.query], ["search", "coupon"])
            tryVerify(() => Backend.results.count > 0, 5000)
            wait(400)
            compare(asked, ["coupon"], "one search for the whole word")
            for (let i = 0; i < 4; ++i)
                keyClick(Qt.Key_Backspace)
            compare([Nav.view, field.text, Backend.results.count], ["search", "co", 0])
            keyClick(Qt.Key_Backspace)
            keyClick(Qt.Key_Backspace)
            compare([Nav.view, field.text, Backend.query], ["waiting", "", ""])
            verify(field.activeFocus, "he can type the next words at once")
            for (const c of "coupon")
                keyClick(c)
            compare(Nav.view, "search")
            tryVerify(() => Backend.results.count > 0, 5000)
            Backend.searchedChanged.disconnect(note)
            Nav.leaveSearch()
            compare(Nav.view, "waiting")
        }

        function test_an_emptied_search_on_the_phone_keeps_its_page_and_field() {
            board(faces[0])
            press("tab:search")
            const field = Nav.pick("search:field")
            field.forceActiveFocus()
            for (const c of "coupon")
                keyClick(c)
            tryVerify(() => Backend.results.count > 0, 5000)
            for (let i = 0; i < 6; ++i)
                keyClick(Qt.Key_Backspace)
            compare([Nav.view, Backend.results.count, field.activeFocus], ["search", 0, true])
        }

        function test_escape_in_an_empty_search_field_stays_on_the_page() {
            const d = faces[2]
            board(d)
            waiting(d)
            press("top:search")
            Nav.pick("top:search").forceActiveFocus()
            keyClick(Qt.Key_Escape)
            compare(Nav.view, "waiting")
        }

        function test_a_selection_clears_before_the_board_is_left_and_a_closed_bulk_sheet_is_over_data() { return faces }
        function test_a_selection_clears_before_the_board_is_left_and_a_closed_bulk_sheet_is_over(d) {
            board(d)
            const two = Backend.lanes.find(m => m.count > 1)
            Backend.picked = [two.get(0).key, two.get(1).key]
            press("select:move")
            verify(Nav.bulk)
            keyClick(d.key)
            compare(Nav.sheet, "")
            verify(!Nav.bulk, "a later sheet acts on its own card, not on the selection")
            compare(Backend.picked.length, 2)
            keyClick(d.key)
            compare(Backend.picked.length, 0)
        }

        function test_a_project_opened_from_all_spaces_returns_to_all_spaces_data() { return faces }
        function test_a_project_opened_from_all_spaces_returns_to_all_spaces(d) {
            board(d)
            Backend.setAllSpaces(true)
            Nav.showProjectIn("studio", Backend.projectsBySpace["studio"] ? Backend.projectsBySpace["studio"][0].name : "Site")
            verify(!Backend.allSpaces)
            keyClick(d.key)
            verify(Backend.allSpaces)
            compare(Backend.project, "")
        }

        function test_only_the_root_lets_androids_back_out_data() { return faces.slice(0, 2) }
        function test_only_the_root_lets_androids_back_out(d) {
            const app = board(d)
            const back = () => { const e = { key: Qt.Key_Back, modifiers: 0, text: "", accepted: false }; app.pressed(e); return e.accepted }
            verify(!back(), "the root leaves")
            Nav.go("me")
            Nav.open("BUG-12", "juniper")
            verify(back())
            verify(back())
            compare(Nav.view, "board")
            verify(!back())
        }

        Component {
            id: handset
            QtObject {
                signal back()
                property int left: 0
                property bool dark: true
                property real textScale: 1
                property bool stillMotion: true
                property string systemFont: ""
                property string systemMono: ""
                function leave() { left++ }
            }
        }

        function test_a_swipe_back_needs_no_focus_and_leaves_only_from_the_board_data() { return faces.slice(0, 2) }
        function test_a_swipe_back_needs_no_focus_and_leaves_only_from_the_board(d) {
            const before = Theme.device
            const hand = createTemporaryObject(handset, top)
            Theme.device = hand
            const app = board(d)
            top.forceActiveFocus()
            Nav.go("me")
            Nav.open("BUG-12", "juniper")
            hand.back()
            verify(!Nav.openKey.length, "the card closes")
            hand.back()
            compare(Nav.view, "board")
            compare(hand.left, 0)
            hand.back()
            compare(hand.left, 1, "the board leaves")
            Theme.device = before
        }

        function test_each_sheet_closes_by_back_and_by_a_pull_data() { return faces }
        function test_each_sheet_closes_by_back_and_by_a_pull(d) {
            const app = board(d)
            const list = [
                ["projectSheet", "psheet:grip"], ["spaceSheet", ""], ["peopleSheet", "people:grip"], ["keysSheet", ""], ["demoSheet", ""], ["composing", ""]
            ]
            for (const [name, grip] of list) {
                Nav[name] = true
                keyClick(d.key)
                compare(Nav[name], false, name)
                compare(Nav.view, "board")
                if (d.tag !== "phone" || !grip.length)
                    continue
                Nav[name] = true
                pull(grip, 20)
                compare(Nav[name], true, name + " stays after a short pull")
                pull(grip, 220)
                compare(Nav[name], false, name + " closes by a pull")
            }
            if (d.tag !== "phone")
                return
            press("ntitle:filters")
            compare(Nav.sheet, "filters")
            pull("sheet:grip", 220)
            compare(Nav.sheet, "")
        }

        function pull(name, far) {
            tryVerify(() => shown(name), 5000, name)
            wait(0)
            const grip = Nav.pick(name)
            const x = grip.width / 2
            mousePress(grip, x, 12)
            for (let y = 4; y <= far; y += 8) {
                const at = grip.mapFromItem(top, 0, 0)
                mouseMove(top, x - at.x, start(grip) + y, 10)
            }
            mouseRelease(top, x, 0)
        }

        property real gripTop: 0
        function start(grip) {
            if (grip.pull === 0)
                gripTop = grip.mapToItem(top, 0, 12).y
            return gripTop
        }

        function test_an_edge_swipe_on_an_iphone_goes_back_and_the_root_has_none() {
            const app = board(faces[0], ["platform=ios"])
            const edge = findChild(app, "edge-swipe")
            verify(edge)
            verify(!edge.visible)
            press("tab:me")
            press("settings:licences")
            for (const view of ["me", "board"]) {
                verify(edge.visible)
                mousePress(app, 6, 400)
                for (let x = 6; x < 160; x += 12)
                    mouseMove(app, x, 400, 5)
                mouseRelease(app, 160, 400)
                compare(Nav.view, view)
            }
            verify(!edge.visible)
        }

        function test_the_sign_in_steps_go_back_and_a_first_screen_without_spaces_is_the_root_data() { return faces }
        function test_the_sign_in_steps_go_back_and_a_first_screen_without_spaces_is_the_root(d) {
            const app = started(d, ["door=1"])
            tryCompare(Nav, "view", "door")
            press("door:tojoin")
            tryVerify(() => shown("door:joincode"), 5000)
            keyClick(d.key)
            tryVerify(() => shown("door:email"), 5000)
            compare(Nav.view, "door")
            keyClick(d.key)
            compare(Nav.view, "door", "an empty board is never shown")
            if (d.tag !== "desktop")
                return
            press("door:newspace")
            compare(Nav.view, "newspace")
            keyClick(d.key)
            compare(Nav.view, "door")
        }

        function test_link_again_returns_to_settings_data() { return faces }
        function test_link_again_returns_to_settings(d) {
            board(d)
            settings(d)
            press("space:relink:juniper")
            tryVerify(() => shown("door:joincode"), 5000)
            keyClick(d.key)
            compare(Nav.view, "me")
            compare(Nav.relinkSpace, "")
        }

        function test_alt_left_and_right_walk_every_place_once() {
            Nav.history = []
            Nav.back = 0
            const app = board(faces[2])
            tryVerify(() => Nav.history.length === 1, 5000, "the first place is kept")
            const go = k => { keyClick(k, Qt.AltModifier); wait(0) }
            Nav.showProject("Checkout")
            wait(0)
            press("rail:waiting")
            wait(0)
            Nav.open("BUG-12", "juniper")
            wait(0)
            go(Qt.Key_Left)
            compare(Nav.openKey, "")
            compare(Nav.view, "waiting")
            go(Qt.Key_Left)
            compare(Nav.view, "board")
            compare(Backend.project, "Checkout")
            go(Qt.Key_Left)
            compare(Backend.project, "")
            go(Qt.Key_Right)
            compare(Backend.project, "Checkout")
            go(Qt.Key_Right)
            compare(Nav.view, "waiting")
            go(Qt.Key_Right)
            compare(Nav.openKey, "BUG-12")
            Nav.sheet = "move"
            go(Qt.Key_Left)
            compare(Nav.sheet, "")
            compare(Nav.openKey, "BUG-12", "Alt+Left closes the sheet first")
        }

        function test_a_deleted_card_is_not_a_place_to_go_back_to() {
            board(faces[2])
            wait(0)
            Nav.open("TSK-44", "juniper")
            tryVerify(() => Backend.card !== null, 5000)
            Nav.sheet = "delete"
            Nav.pick("delete:key").text = "TSK-44"
            press("delete:save")
            tryCompare(Nav, "openKey", "")
            wait(0)
            verify(!Nav.history.some(h => h.card === "juniper/TSK-44"))
            keyClick(Qt.Key_Left, Qt.AltModifier)
            compare(Nav.openKey, "")
        }

        function test_pressing_back_twice_after_filing_a_card_lands_on_the_board_data() { return faces }
        function test_pressing_back_twice_after_filing_a_card_lands_on_the_board(d) {
            board(d)
            press(d.tag === "phone" ? "fab" : "top:new")
            verify(Nav.composing)
            Nav.newTitle = "Made up for the back test"
            press("new:create")
            tryVerify(() => Nav.openKey.length > 0 && !Nav.composing, 5000)
            keyClick(d.key)
            compare(Nav.openKey, "")
            compare(Nav.view, "board")
            keyClick(d.key)
            compare(Nav.view, "board")
            verify(!Nav.composing)
        }
    }
}
