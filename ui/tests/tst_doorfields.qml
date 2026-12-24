import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1280
    height: 1400

    Component { id: appComponent; App {} }
    Component { id: doorComponent; Door {} }

    TestCase {
        name: "DoorFields"
        when: windowShown

        readonly property var tags: ["door:email", "door:address", "door:joincode", "door:code", "door:totp"]
        readonly property var faces: [{ tag: "desktop", w: 1280, h: 900, argv: [] }, { tag: "phone", w: 393, h: 852, argv: ["touch=1", "os=phone"] }, { tag: "tablet", w: 1032, h: 1376, argv: ["touch=1", "os=phone"] }]

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
            Theme.still = true
        }

        function cleanup() {
            Nav.appState = Qt.binding(() => Qt.application.state)
            Nav.view = "board"
            Nav.relinkSpace = ""
            Nav.keyboardRect = null
            Theme.touch = false
            Theme.platform = Qt.platform.os
        }

        function door(data) {
            Nav.view = "board"
            wait(0)
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "door=1"].concat(data.argv), width: data.w, height: data.h })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 3000)
            tryCompare(Nav, "view", "door")
            return app
        }

        function cellsOf(item, found) {
            found = found || []
            if (item.objectName === "code-cell" && item.visible)
                found.push(item)
            for (let i = 0; i < item.children.length; ++i)
                cellsOf(item.children[i], found)
            return found
        }

        function shownDigits(d) {
            return cellsOf(d).map(c => c.children.length ? c.children[0].text : "").join("")
        }

        function emptyFields(d, why) {
            for (const tag of tags)
                for (const item of Nav.items[tag] || [])
                    compare(item.text, "", why + ": " + tag)
            compare(shownDigits(d), "", why + ": the code boxes")
            compare(d.totp, false, why + ": the authenticator step")
            const said = Nav.pick("door:said")
            verify(said.text.indexOf("ada@example.com") < 0, why + ": the words name no earlier e-mail")
            compare(Nav.doorDraft ? JSON.stringify(Nav.doorDraft).indexOf("ada@example.com") : -1, -1, why + ": nothing kept of the earlier e-mail")
            compare(Nav.doorDraft ? JSON.stringify(Nav.doorDraft).indexOf("P99-") : -1, -1, why + ": nothing kept of an earlier P99 code")
        }

        function listed(d) {
            tryCompare(d, "step", "spaces", 2000)
            tryVerify(() => Backend.doorSpaces.count === 3, 2000)
            wait(0)
        }

        function press(tag) {
            tryVerify(() => Nav.pick(tag) !== null && Nav.pick(tag).visible, 1000, tag)
            const item = Nav.pick(tag)
            waitForItemPolished(item.parent)
            if (item.parent.parent)
                waitForItemPolished(item.parent.parent)
            mouseClick(item)
        }

        function toCode(address) {
            tryVerify(() => !Nav.pick("door:send").waiting, 2000)
            Nav.pick("door:email").text = address
            press("door:send")
            tryVerify(() => Nav.pick("door:code") !== null && Nav.pick("door:code").visible, 1000)
            return Nav.pick("door:code").parent.parent
        }

        function signInAndJoin(d) {
            const boxes = toCode("ada@example.com")
            boxes.settle("246813", 6)
            listed(d)
            tryCompare(Backend, "signedIn", "ada@example.com")
            press("door:join:studio")
            tryCompare(d, "step", "join")
            Nav.pick("door:joincode").text = "P99-STUDIO-CODE"
            press("door:joinbutton")
            tryCompare(Nav, "view", "board", 1000)
        }

        function everyScreenIsEmpty(d, why) {
            tryCompare(d, "step", "start")
            compare(d.email, "", why + ": the e-mail a code went to")
            compare(d.target, "", why + ": the space being joined")
            emptyFields(d, why + ", first screen")
            verify(Nav.pick("door:email").visible)

            const boxes = toCode("grace@example.com")
            compare(d.step, "code")
            compare(boxes.code, "", why + ", code step")
            emptyFields(d, why + ", code step")
            verify(Nav.pick("door:said").text.indexOf("grace@example.com") >= 0)
            press("door:back")
            tryCompare(d, "step", "start")
            emptyFields(d, why + ", back on the first screen")

            press("door:tojoin")
            tryCompare(d, "step", "join")
            tryVerify(() => Nav.pick("door:address") !== null && Nav.pick("door:address").visible, 1000)
            verify(Nav.pick("door:joincode").visible)
            emptyFields(d, why + ", Join a space")
            press("door:back")
            tryCompare(d, "step", "start")
        }

        function test_after_a_sign_out_from_settings_every_sign_in_field_is_empty_data() { return faces }

        function test_after_a_sign_out_from_settings_every_sign_in_field_is_empty(data) {
            const app = door(data)
            const d = findChild(app, "door")
            verify(d)
            signInAndJoin(d)

            Nav.view = "me"
            tryVerify(() => Nav.pick("settings:sign") !== null, 2000)
            compare(Nav.pick("settings:sign").text, "Sign out")
            Nav.pick("settings:sign").clicked()
            tryCompare(Backend, "signedIn", "", 2000)
            tryCompare(Nav.pick("settings:sign"), "text", "Add e-mail")
            tryVerify(() => !Nav.pick("settings:sign").waiting, 2000)
            Nav.pick("settings:sign").clicked()
            tryCompare(Nav, "view", "door")
            everyScreenIsEmpty(d, "after sign-out")
        }

        function test_after_a_sign_out_with_the_sign_in_screen_open_every_field_is_empty_data() { return faces }

        function test_after_a_sign_out_with_the_sign_in_screen_open_every_field_is_empty(data) {
            const app = door(data)
            const d = findChild(app, "door")
            const boxes = toCode("ada@example.com")
            boxes.settle("246813", 6)
            listed(d)
            press("door:join:studio")
            tryCompare(d, "step", "join")
            Nav.pick("door:joincode").text = "P99-STUDIO-CODE"
            compare(d.target, "studio")

            Backend.signOut()
            tryCompare(Backend, "signedIn", "", 2000)
            everyScreenIsEmpty(d, "after sign-out on the join step")

            const again = toCode("ada@example.com")
            again.settle("246813", 6)
            listed(d)
            Backend.signOut()
            tryCompare(Backend, "signedIn", "", 2000)
            everyScreenIsEmpty(d, "after sign-out on the list of spaces")
        }

        function leaveAndReturn(app, state) {
            Nav.appState = Qt.ApplicationInactive
            wait(0)
            if (state !== Qt.ApplicationInactive) {
                Nav.appState = state
                wait(0)
                Nav.appState = Qt.ApplicationInactive
                wait(0)
            }
            Nav.appState = Qt.ApplicationActive
            wait(0)
        }

        function test_typed_values_and_the_step_survive_leaving_the_app_and_coming_back_data() {
            const rows = []
            for (const f of faces)
                for (const s of [["inactive", Qt.ApplicationInactive], ["hidden", Qt.ApplicationHidden], ["suspended", Qt.ApplicationSuspended]])
                    rows.push({ tag: f.tag + " " + s[0], w: f.w, h: f.h, argv: f.argv, state: s[1] })
            return rows
        }

        function test_typed_values_and_the_step_survive_leaving_the_app_and_coming_back(data) {
            const app = door(data)
            const d = findChild(app, "door")
            verify(d)

            Nav.pick("door:email").text = "ada@example.com"
            leaveAndReturn(app, data.state)
            compare(d.step, "start")
            compare(Nav.pick("door:email").text, "ada@example.com", "the e-mail typed on the first screen")

            const boxes = toCode("ada@example.com")
            boxes.settle("24", 2)
            leaveAndReturn(app, data.state)
            compare(d.step, "code", "the code step")
            compare(d.email, "ada@example.com", "the address the code went to")
            verify(Nav.pick("door:said").text.indexOf("ada@example.com") >= 0)
            compare(boxes.code, "24", "the digits typed so far")
            compare(shownDigits(d), "24")
            boxes.settle("246813", 6)
            listed(d)
            leaveAndReturn(app, data.state)
            compare(d.step, "spaces", "the list of spaces")

            press("door:join:studio")
            tryCompare(d, "step", "join")
            Nav.pick("door:joincode").text = "P99-STUDIO-CODE"
            leaveAndReturn(app, data.state)
            compare(d.step, "join")
            compare(d.target, "studio", "the space being joined")
            compare(Nav.pick("door:joincode").text, "P99-STUDIO-CODE", "the P99 code typed for a listed space")
            press("door:back")
            tryCompare(d, "step", "spaces")
            Backend.signOut()
            tryCompare(Backend, "signedIn", "", 2000)
            tryCompare(d, "step", "start")

            press("door:tojoin")
            tryVerify(() => Nav.pick("door:address") !== null && Nav.pick("door:address").visible, 1000)
            Nav.pick("door:address").text = "p99.harbor.example"
            Nav.pick("door:joincode").text = "P99-TOTP-CODE-11"
            const cover = findChild(app, "secret-cover")
            verify(cover)
            Nav.appState = Qt.ApplicationInactive
            compare(cover.visible, Theme.touch, "a phone hides a typed P99 code while the app is in the background")
            leaveAndReturn(app, data.state)
            compare(cover.visible, false)
            compare(d.step, "join", "Join a space")
            compare(Nav.pick("door:address").text, "p99.harbor.example", "the space address")
            compare(Nav.pick("door:joincode").text, "P99-TOTP-CODE-11", "the P99 code")

            press("door:joinbutton")
            tryVerify(() => Nav.pick("door:totp") !== null && Nav.pick("door:totp").visible, 1000)
            const totp = Nav.pick("door:totp").parent.parent
            totp.settle("135", 3)
            leaveAndReturn(app, data.state)
            compare(d.step, "join")
            compare(d.totp, true, "the authenticator step")
            compare(totp.code, "135", "the authenticator digits typed so far")
            compare(Nav.pick("door:address").text, "p99.harbor.example")
            compare(Nav.pick("door:joincode").text, "P99-TOTP-CODE-11")
        }

        function test_typed_values_survive_the_keyboard_and_a_turned_or_resized_screen_data() { return faces }

        function test_typed_values_survive_the_keyboard_and_a_turned_or_resized_screen(data) {
            const app = door(data)
            const d = findChild(app, "door")
            const boxes = toCode("ada@example.com")
            boxes.settle("24", 2)
            Nav.keyboardRect = Qt.rect(0, data.h - 300, data.w, 300)
            wait(0)
            app.width = data.h
            app.height = data.w
            wait(0)
            Nav.keyboardRect = null
            app.width = data.w
            app.height = data.h
            wait(0)
            compare(d.step, "code")
            compare(d.email, "ada@example.com")
            compare(boxes.code, "24")
            press("door:back")
            press("door:tojoin")
            tryVerify(() => Nav.pick("door:address") !== null && Nav.pick("door:address").visible, 1000)
            Nav.pick("door:address").text = "p99.harbor.example"
            Nav.pick("door:joincode").text = "P99-HARBOR-CODE"
            Nav.keyboardRect = Qt.rect(0, data.h - 300, data.w, 300)
            app.width = data.h
            app.height = data.w
            wait(0)
            Nav.keyboardRect = null
            app.width = data.w
            app.height = data.h
            wait(0)
            compare(d.step, "join")
            compare(Nav.pick("door:address").text, "p99.harbor.example")
            compare(Nav.pick("door:joincode").text, "P99-HARBOR-CODE")
        }

        function test_a_failure_that_is_not_the_sign_in_screens_own_leaves_what_is_typed_data() { return faces }

        function test_a_failure_that_is_not_the_sign_in_screens_own_leaves_what_is_typed(data) {
            const app = door(data)
            const d = findChild(app, "door")
            const boxes = toCode("ada@example.com")
            boxes.settle("24", 2)
            Backend.heard(JSON.stringify({ event: "write-failed", space: "juniper", key: "BUG-1", reason: "The space is offline." }))
            Backend.fail({ kind: "Offline", message: "No answer." })
            wait(0)
            compare(d.step, "code")
            compare(d.email, "ada@example.com")
            compare(boxes.code, "24", "the digits typed so far")
            press("door:back")
            press("door:tojoin")
            tryVerify(() => Nav.pick("door:address") !== null && Nav.pick("door:address").visible, 1000)
            Nav.pick("door:address").text = "p99.harbor.example"
            Nav.pick("door:joincode").text = "P99-HARBOR-CODE"
            Backend.heard(JSON.stringify({ event: "write-failed", space: "juniper", key: "BUG-1", reason: "The space is offline." }))
            Backend.fail({ kind: "Offline", message: "No answer." })
            wait(0)
            compare(d.step, "join")
            compare(Nav.pick("door:address").text, "p99.harbor.example", "the space address")
            compare(Nav.pick("door:joincode").text, "P99-HARBOR-CODE", "the P99 code")

            Nav.pick("door:joincode").text = "short"
            press("door:joinbutton")
            tryVerify(() => Nav.pick("door:error") !== null && Nav.pick("door:error").visible, 1000)
            tryCompare(Nav.pick("door:joincode"), "text", "", 1000, "a refused join still empties its code")
            compare(Nav.pick("door:address").text, "")
        }

        function remade(app, d) {
            const holder = d.parent
            d.destroy()
            tryVerify(() => findChild(app, "door") === null, 1000)
            compare(Nav.view, "door")
            const next = createTemporaryObject(doorComponent, holder, { width: holder.width, height: holder.height })
            verify(next)
            verify(next.visible)
            return next
        }

        function test_typed_values_and_the_step_survive_the_sign_in_screen_being_made_again_data() { return faces }

        function test_typed_values_and_the_step_survive_the_sign_in_screen_being_made_again(data) {
            const app = door(data)
            let d = findChild(app, "door")
            Nav.pick("door:email").text = "ada@example.com"
            d = remade(app, d)
            compare(d.step, "start")
            compare(Nav.pick("door:email").text, "ada@example.com", "the e-mail typed on the first screen")

            let boxes = toCode("ada@example.com")
            boxes.settle("24", 2)
            d = remade(app, d)
            compare(d.step, "code", "the code step")
            compare(d.email, "ada@example.com", "the address the code went to")
            verify(Nav.pick("door:said").text.indexOf("ada@example.com") >= 0)
            boxes = Nav.pick("door:code").parent.parent
            compare(boxes.code, "24", "the digits typed so far")
            compare(shownDigits(d), "24")

            press("door:back")
            tryCompare(d, "step", "start")
            press("door:tojoin")
            tryVerify(() => Nav.pick("door:address") !== null && Nav.pick("door:address").visible, 1000)
            Nav.pick("door:address").text = "p99.harbor.example"
            Nav.pick("door:joincode").text = "P99-TOTP-CODE-11"
            press("door:joinbutton")
            tryVerify(() => Nav.pick("door:totp") !== null && Nav.pick("door:totp").visible, 1000)
            Nav.pick("door:totp").parent.parent.settle("135", 3)
            d = remade(app, d)
            compare(d.step, "join", "Join a space")
            compare(d.totp, true, "the authenticator step")
            compare(Nav.pick("door:address").text, "p99.harbor.example", "the space address")
            compare(Nav.pick("door:joincode").text, "P99-TOTP-CODE-11", "the P99 code")
            compare(Nav.pick("door:totp").parent.parent.code, "135", "the authenticator digits typed so far")

            press("door:back")
            tryCompare(d, "step", "start")
            d = remade(app, d)
            compare(d.step, "start")
            emptyFields(d, "made again after Back")
        }

        function test_a_sign_out_leaves_nothing_for_a_sign_in_screen_made_again_data() { return faces }

        function test_a_sign_out_leaves_nothing_for_a_sign_in_screen_made_again(data) {
            const app = door(data)
            let d = findChild(app, "door")
            signInAndJoin(d)
            Backend.signOut()
            tryCompare(Backend, "signedIn", "", 2000)
            Nav.view = "door"
            tryCompare(d, "step", "start")
            d = remade(app, d)
            everyScreenIsEmpty(d, "made again after sign-out")
        }
    }
}
