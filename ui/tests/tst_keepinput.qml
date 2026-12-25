import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Window
import QtTest
import P99

Item {
    id: top
    width: 1400
    height: 1400

    Component { id: appComponent; App {} }
    Component {
        id: windowComponent
        Window {
            id: shell
            property alias app: inner
            property var argv: []
            visible: true
            App { id: inner; anchors.fill: parent; argv: shell.argv; window: shell }
        }
    }
    Component { id: otherWindow; Window { visible: true; width: 300; height: 200; TextField { objectName: "elsewhere" } } }

    TestCase {
        name: "KeepInput"
        when: windowShown

        readonly property var faces: [{ tag: "desktop", w: 1280, h: 900, argv: [] }, { tag: "phone", w: 393, h: 852, argv: ["touch=1", "os=phone"] }, { tag: "tablet", w: 1032, h: 1376, argv: ["touch=1", "os=phone"] }]
        readonly property var places: ["new card", "edit", "comment", "sheet assign", "sheet cross", "sheet drop", "sheet duplicate", "sheet link", "sheet delete", "sheet project", "invite", "profile", "search", "new space token", "new space name"]
        function stopsOf(face) { return face.w < 600 ? 2 : 3 }
        property int changes: 0
        property bool direct: false

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
            Theme.still = true
            changes = 0
            direct = false
        }

        function cleanup() {
            Nav.appState = Qt.binding(() => Qt.application.state)
            Nav.composing = false
            Nav.editing = false
            Nav.sheet = ""
            Nav.peopleSheet = false
            Nav.view = "board"
            Nav.keyboardRect = null
            Backend.search("")
            Theme.touch = false
            Theme.platform = Qt.platform.os
        }

        function started(app) {
            tryVerify(() => Backend.ready && app.started && Backend.lanes[0].count > 0 && Backend.allProjects.length > 3 && Backend.lanes[5].count > 0 && Nav.pick("done:period") !== null, 5000)
        }

        function made(face) {
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(face.argv), width: face.w, height: face.h })
            verify(app)
            started(app)
            return app
        }

        function every(item, test, found) {
            if (!item || !item.visible)
                return found
            if (test(item))
                found.push(item)
            for (let i = 0; i < item.children.length; ++i)
                every(item.children[i], test, found)
            return found
        }

        function inputs(app) {
            const search = Nav.view === "search" ? [] : Nav.items["top:search"] || []
            return every(app, i => i.cursorPosition !== undefined && i.readOnly === false && i.enabled && i.text !== undefined && i.placeholderText !== undefined && i.width > 0 && search.indexOf(i) < 0, [])
        }

        function combos(app) {
            const lane = Nav.items["detail:lane"] || []
            return every(app, i => i.currentIndex !== undefined && i.activated !== undefined && i.popup !== undefined && i.enabled && lane.indexOf(i) < 0, [])
        }

        function scrollers(app) {
            return every(app, i => i.contentY !== undefined && i.flickableDirection !== undefined && i.contentHeight > i.height + 1, [])
        }

        function card() {
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12" && Backend.thread.count > 0, 2000)
        }

        function go(app, place) {
            if (place === "new card") {
                Nav.composing = true
                tryVerify(() => Nav.pick("new:title") !== null, 2000)
            } else if (place === "edit") {
                card()
                Nav.editing = true
                tryVerify(() => Nav.pick("edit:title") !== null, 2000)
            } else if (place === "comment") {
                card()
                tryVerify(() => Nav.pick("detail:reply") !== null, 2000)
            } else if (place === "sheet project") {
                Nav.sheet = "project"
                tryVerify(() => Nav.pick("project:name") !== null, 2000)
            } else if (place.indexOf("sheet ") === 0) {
                card()
                Nav.sheet = place.slice(6)
            } else if (place === "invite") {
                Nav.peopleSpace = ""
                Nav.peopleSheet = true
                tryVerify(() => Nav.pick("people:invite") !== null, 2000)
                Nav.pick("people:invite").clicked()
                tryVerify(() => Nav.pick("people:name") !== null, 2000)
            } else if (place === "profile") {
                Nav.view = "me"
                tryVerify(() => Backend.profile !== null && Nav.pick("profile:name") !== null && Nav.pick("profile:name").enabled, 2000)
            } else if (place === "search") {
                Nav.view = "search"
            } else {
                Nav.view = "newspace"
                tryVerify(() => Nav.pick("newspace:token") !== null, 2000)
                if (place === "new space name") {
                    Nav.pick("newspace:token").text = "fixture-token"
                    Nav.pick("newspace:next").clicked()
                    tryVerify(() => Nav.pick("newspace:name") !== null && Nav.pick("newspace:person").text.length > 0, 2000)
                }
            }
            wait(60)
        }

        function typeInto(app) {
            const typed = inputs(app)
            verify(typed.length > 0, "there is an input here")
            for (const f of typed) {
                f.forceActiveFocus()
                f.cursorPosition = f.length
                if (direct)
                    f.insert(f.length, "ab7")
                else
                    for (const c of "ab7")
                        keyClick(c)
                verify(f.text.indexOf("ab7") >= 0, "typed: " + f.text)
            }
            return typed
        }

        function choose(app) {
            for (const c of combos(app)) {
                c.forceActiveFocus()
                if (direct) {
                    c.incrementCurrentIndex()
                    c.activated(c.currentIndex)
                } else {
                    keyClick(Qt.Key_Down)
                }
            }
        }

        function placed(app) {
            return scrollers(app).map(f => ({ item: f, at: f.contentY, first: f.atYBeginning }))
        }

        function snap(app) {
            return {
                texts: inputs(app).map(f => f.text),
                carets: inputs(app).map(f => f.cursorPosition),
                chosen: combos(app).map(c => c.currentText),
                focus: inputs(app).findIndex(f => f.activeFocus),
                view: Nav.view, sheet: Nav.sheet, key: Backend.openKey, composing: Nav.composing, editing: Nav.editing, people: Nav.peopleSheet
            }
        }

        function othersChange() {
            const s = Backend.impl.state
            const n = ++changes
            const c = s.cards.find(x => x.key === "BUG-12" && x.space === "juniper")
            c.title = "Changed by Grace " + n
            c.body = "Another body " + n
            c.kind = n % 2 ? "task" : "bug"
            c.due = "2027-0" + (n % 9 + 1) + "-10"
            c.comments = c.comments.concat([{ id: 9000 + n, parent: null, who: "jun", agent: false, body: "A new comment " + n, internal: false, at: "2026-12-20T" + (10 + Math.floor(n / 60)) + ":" + String(n % 60).padStart(2, "0") + ":00Z", reactions: [] }])
            s.projects.unshift({ space: "juniper", name: "Aaa " + n, tint: 3, archived: false, quiet: false })
            s.people.splice(0, 0, Object.assign({}, s.people[s.people.length - 1], { username: "aaa" + n, name: "Aaa " + n }))
            s.profile = Object.assign(Backend.impl.profileView(), { name: "Other " + n })
            for (const e of [{ event: "board-changed", space: "juniper" }, { event: "card-changed", space: "juniper", key: "BUG-12" }, { event: "people-changed", space: "juniper" }, { event: "spaces-changed" }, { event: "sync", space: "juniper", state: "live" }])
                Backend.heard(JSON.stringify(e))
            Backend.loadProfile()
            Backend.loadProjects()
        }

        function lost(app, was, spots, why, problems) {
            const now = snap(app)
            const out = []
            for (const k in was)
                if (JSON.stringify(now[k]) !== JSON.stringify(was[k]))
                    out.push(k + " " + JSON.stringify(was[k]) + " became " + JSON.stringify(now[k]))
            for (const s of spots || [])
                if (s.item.contentHeight > s.item.height + 1 && !(s.first && s.item.atYBeginning) && Math.abs(s.item.contentY - s.at) > 1)
                    out.push("scroll " + s.at + " became " + s.item.contentY)
            if (out.length)
                problems.push(why + ": " + out.join("; "))
            return out.length > 0
        }

        function leavePlace() {
            Nav.composing = false
            Nav.sheet = ""
            Nav.peopleSheet = false
            Nav.close()
            Nav.view = "board"
            Backend.search("")
            wait(30)
        }

        function placesOf(face) {
            return places.filter(p => p.indexOf("new space") !== 0 || face.tag.indexOf("desktop") === 0)
        }

        function tour(some) {
            const out = []
            for (const face of some)
                for (let i = 0, all = placesOf(face), stops = stopsOf(face); i < all.length; i += stops)
                    out.push(Object.assign({}, face, { tag: face.tag + " " + all[i] + " to " + all[Math.min(i + stops, all.length) - 1], from: i }))
            return out
        }

        function eachPlace(app, face, problems, away) {
            for (const place of placesOf(face).slice(face.from, face.from + stopsOf(face))) {
                go(app, place)
                choose(app)
                wait(60)
                typeInto(app)
                const was = snap(app)
                verify(was.focus >= 0, place)
                away(place, was, placed(app))
                leavePlace()
            }
        }

        function test_away_and_back_with_a_sync_changes_nothing_data() { return tour(faces) }

        function test_away_and_back_with_a_sync_changes_nothing(data) {
            const app = made(data)
            const problems = []
            eachPlace(app, data, problems, (place, was, spots) => {
                for (const s of [["inactive", Qt.ApplicationInactive], ["hidden", Qt.ApplicationHidden], ["suspended", Qt.ApplicationSuspended]]) {
                    Nav.appState = Qt.ApplicationInactive
                    wait(0)
                    Nav.appState = s[1]
                    wait(10)
                    Nav.appState = Qt.ApplicationActive
                    wait(20)
                    if (lost(app, was, spots, place + ", " + s[0], problems))
                        return
                }
                Nav.appState = Qt.ApplicationSuspended
                othersChange()
                wait(30)
                Nav.appState = Qt.ApplicationActive
                wait(40)
                if (lost(app, was, spots, place + ", away with a sync", problems))
                    return
                othersChange()
                wait(40)
                lost(app, was, spots, place + ", a sync while typing", problems)
            })
            compare(problems.join("\n"), "")
        }

        function test_a_turned_screen_and_the_keyboard_change_nothing_typed_data() { return tour(faces) }

        function test_a_turned_screen_and_the_keyboard_change_nothing_typed(data) {
            const app = made(data)
            const problems = []
            eachPlace(app, data, problems, (place, was) => {
                Nav.keyboardRect = Qt.rect(0, data.h - 300, data.w, 300)
                wait(20)
                app.width = data.h
                app.height = data.w
                wait(40)
                Nav.keyboardRect = null
                app.width = data.w
                app.height = data.h
                wait(40)
                lost(app, was, null, place + ", turned", problems)
            })
            compare(problems.join("\n"), "")
        }

        function test_a_real_window_that_loses_focus_is_minimised_or_hidden_data() { return tour(faces.slice(0, 1)) }

        function test_a_real_window_that_loses_focus_is_minimised_or_hidden(face) {
            const win = createTemporaryObject(windowComponent, null, { width: face.w, height: face.h, argv: ["--demo"] })
            verify(win)
            const front = () => {
                win.requestActivate()
                tryCompare(win, "active", true, 2000)
                wait(30)
            }
            front()
            const app = win.app
            started(app)
            const other = createTemporaryObject(otherWindow, null)
            front()
            const problems = []
            direct = true
            eachPlace(app, face, problems, (place, was, spots) => {
                other.requestActivate()
                tryCompare(win, "active", false, 2000)
                othersChange()
                wait(30)
                front()
                if (lost(app, was, spots, place + ", another window", problems))
                    return
                win.showMinimized()
                compare(win.visibility, Window.Minimized)
                othersChange()
                wait(30)
                win.showNormal()
                front()
                if (lost(app, was, spots, place + ", minimised", problems))
                    return
                win.hide()
                compare(win.visible, false)
                othersChange()
                wait(30)
                win.show()
                front()
                lost(app, was, spots, place + ", hidden", problems)
            })
            compare(problems.join("\n"), "")
        }

        function test_reading_place_and_the_comment_marks_stay_data() { return faces }

        function test_reading_place_and_the_comment_marks_stay(data) {
            const app = made(data)
            Backend.newestFirst = true
            card()
            Nav.replyTo = Backend.thread.get(0).id > 0 ? Backend.thread.get(0).id : 104
            Nav.replyInternal = true
            wait(60)
            const scroller = Nav.pick("detail:scroll")
            app.height = data.tag === "phone" ? 380 : 620
            wait(60)
            scroller.contentY = scroller.contentHeight - scroller.height
            wait(0)
            const rows = every(scroller, i => i.model !== undefined && i.indent !== undefined, [])
            const row = rows.find(r => r.mapToItem(scroller, 0, r.height).y > 0)
            verify(row)
            const key = row.model.key
            const at = row.mapToItem(scroller, 0, 0).y
            const to = Nav.replyTo
            verify(at <= 0, "the person reads the thread")
            othersChange()
            wait(80)
            const now = every(scroller, i => i.model !== undefined && i.indent !== undefined, []).find(r => r.model.key === key)
            verify(now)
            verify(Math.abs(now.mapToItem(scroller, 0, 0).y - at) < 2, "the comment being read stays where it is: " + at + " " + now.mapToItem(scroller, 0, 0).y)
            compare(Nav.replyTo, to)
            compare(Nav.replyInternal, true)
        }

        function test_another_card_opened_by_a_notice_leaves_each_card_its_own_text_data() { return faces }

        function test_another_card_opened_by_a_notice_leaves_each_card_its_own_text(data) {
            const app = made(data)
            card()
            Nav.replyText = "For BUG-12"
            Nav.sheet = "cross"
            tryVerify(() => Nav.pick("cross:why") !== null, 1000)
            Nav.pick("cross:why").text = "Still wrong"
            const other = Backend.impl.state.cards.find(c => c.space === "juniper" && c.key !== "BUG-12").key
            Backend.heard(JSON.stringify({ event: "open-card", space: "juniper", key: other }))
            tryVerify(() => Backend.card !== null && Backend.card.key === other, 2000)
            compare(Nav.replyText, "", "nothing typed for BUG-12 is on another card")
            Backend.follow("p99://card/juniper/BUG-12")
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12", 2000)
            compare(Nav.replyText, "For BUG-12")
            Nav.sheet = "cross"
            tryVerify(() => Nav.pick("cross:why") !== null, 1000)
            compare(Nav.pick("cross:why").text, "Still wrong")
            Backend.heard(JSON.stringify({ event: "card-renamed", space: "juniper", from: "BUG-12", to: "BUG-912" }))
            wait(0)
            compare(Backend.openKey, "BUG-912")
            compare(Nav.replyText, "For BUG-12", "a card with a new key keeps its text")
            compare(Nav.pick("cross:why").text, "Still wrong")
        }

        function test_only_a_sent_comment_or_edit_empties_its_text_data() { return faces }

        function test_only_a_sent_comment_or_edit_empties_its_text(data) {
            const app = made(data)
            card()
            Backend.impl.held = ["comment", "edit"]
            Nav.replyText = "Seen again"
            tryVerify(() => Nav.pick("detail:send") !== null && Nav.pick("detail:send").enabled, 1000)
            Nav.pick("detail:send").clicked()
            Nav.pick("detail:send").clicked()
            compare(Backend.impl.withheld.length, 1, "one press sends once")
            compare(Nav.replyText, "Seen again")
            Backend.answer(Backend.impl.withheld[0].id, false, JSON.stringify({ kind: "Offline", message: "No answer." }))
            compare(Nav.replyText, "Seen again", "a refused comment stays")
            Backend.impl.withheld = []
            Nav.pick("detail:send").clicked()
            compare(Backend.impl.withheld.length, 1)
            Backend.answer(Backend.impl.withheld[0].id, true, "null")
            compare(Nav.replyText, "", "a sent comment empties")

            Backend.impl.withheld = []
            Nav.editing = true
            tryVerify(() => Nav.pick("edit:title") !== null, 1000)
            Nav.pick("edit:title").text = "A better title"
            Nav.pick("edit:save").clicked()
            compare(Backend.impl.withheld.length, 1)
            const sent = JSON.parse(Backend.impl.withheld[0].json).edit
            compare(sent.title, "A better title")
            compare(sent.body, null, "what the person did not touch is not sent")
            Backend.answer(Backend.impl.withheld[0].id, false, JSON.stringify({ kind: "Offline", message: "No answer." }))
            wait(40)
            compare(Nav.editing, true, "a refused edit opens again")
            compare(Nav.pick("edit:title").text, "A better title")
            Backend.impl.held = []
            Nav.pick("edit:save").clicked()
            wait(60)
            compare(Backend.card.title, "A better title")
            Nav.editing = true
            compare(Nav.pick("edit:title").text, "A better title")
            Nav.pick("edit:title").text = "Half a"
            Nav.pick("edit:cancel").clicked()
            Nav.editing = true
            compare(Nav.pick("edit:title").text, "A better title", "Cancel empties")
        }

        function test_a_person_chosen_in_a_space_stays_the_person_chosen_data() { return faces }

        function test_a_person_chosen_in_a_space_stays_the_person_chosen(data) {
            const app = made(data)
            Nav.peopleSpace = ""
            Nav.peopleSheet = true
            tryVerify(() => Backend.codes.length > 1, 2000)
            wait(60)
            const asked = every(app, i => i.asking !== undefined && i.entry !== undefined && i.entry !== null, [])
            verify(asked.length > 1)
            const id = asked[1].entry.id
            mouseClick(asked[1], 60, 20)
            tryVerify(() => Nav.pick("people:revoke") !== null || Nav.pick("people:delete") !== null, 1000)
            const revoke = Nav.pick("people:revoke") || Nav.pick("people:delete")
            revoke.clicked()
            tryVerify(() => Nav.pick("people:confirm") !== null, 1000)
            const first = Object.assign({}, Backend.codes[0], { id: 7777, username: "aaa", name: "Aaa" })
            Backend.codes = [first].concat(Backend.codes)
            wait(60)
            const now = every(app, i => i.asking !== undefined && i.entry !== undefined && i.entry !== null, []).filter(p => p.asking)
            compare(now.length, 1)
            compare(now[0].entry.id, id, "the question is still about the same person")
        }

        function test_a_late_answer_does_not_write_over_a_new_space() {
            const app = made(faces[0])
            Backend.impl.held = ["setupPerson"]
            Nav.view = "newspace"
            tryVerify(() => Nav.pick("newspace:token") !== null, 2000)
            Nav.pick("newspace:token").text = "fixture-token"
            Nav.pick("newspace:next").clicked()
            Nav.pick("newspace:person").text = "Ada Lovelace"
            Backend.impl.release()
            tryCompare(Nav.pick("newspace:email"), "text", "mira@example.com", 1000)
            compare(Nav.pick("newspace:person").text, "Ada Lovelace")
        }

        function test_a_sign_out_leaves_nothing_typed_anywhere_data() { return faces }

        function test_a_sign_out_leaves_nothing_typed_anywhere(data) {
            const app = made(data)
            Backend.impl.state.signedIn = "ada@example.com"
            Backend.signedIn = "ada@example.com"
            card()
            Nav.replyText = "Secret words"
            Nav.editing = true
            Nav.pick("edit:title").text = "Secret words"
            Nav.close()
            Nav.view = "me"
            tryVerify(() => Backend.profile !== null && Nav.pick("profile:name") !== null, 2000)
            Nav.pick("profile:name").text = "Secret words"
            Nav.composing = true
            tryVerify(() => Nav.pick("new:title") !== null, 1000)
            Nav.newTitle = "Secret words"
            Nav.pick("new:details").text = "Secret words"
            Backend.search("Secret words")
            Backend.signOut()
            tryCompare(Backend, "signedIn", "", 2000)
            wait(60)
            compare(Nav.composing, false)
            for (const name in Nav.items)
                for (const item of Nav.items[name])
                    if (item && item.cursorPosition !== undefined)
                        verify(String(item.text).indexOf("Secret") < 0, name)
            compare(Backend.query, "")
            Nav.composing = true
            wait(0)
            compare(Nav.pick("new:title").text, "")
            compare(Nav.pick("new:details").text, "")
            Nav.composing = false
            card()
            compare(Nav.replyText, "")
            Nav.editing = true
            verify(Nav.pick("edit:title").text.indexOf("Secret") < 0)
        }
    }
}
