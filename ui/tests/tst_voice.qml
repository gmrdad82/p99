import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 1600
    height: 1400

    Component { id: appComponent; App {} }

    Component {
        id: sideComponent
        QtObject {
            property bool available: true
            property string stage: ""
            property int taken: 0
            property string source: ""
            property bool sounding: false
            property real at: 0
            property var asked: []
            property var gone: []
            signal heard(string path, int ms)
            signal refused(string why)
            signal unplayable(string source)
            function record() { asked = asked.concat(["record"]); stage = "recording"; taken = 0 }
            function finish() {
                if (stage !== "recording")
                    return
                stage = ""
                heard("/made-up/voice-" + asked.length + ".m4a", 42000)
            }
            function discard() { asked = asked.concat(["discard"]); stage = "" }
            function play(from, type, ms, at0) { asked = asked.concat(["play " + from + " " + type + " " + at0]); source = from; at = at0; sounding = true }
            function pause() { sounding = false }
            function remove(path) { gone = gone.concat([path]) }
        }
    }

    TestCase {
        name: "Voice"
        when: windowShown

        readonly property var faces: [
            { tag: "desktop", w: 1440, h: 900, scale: 1, touch: false },
            { tag: "phone", w: 390, h: 844, scale: 1, touch: true },
            { tag: "small phone, largest text", w: 360, h: 800, scale: 2, touch: true }
        ]
        property var side: null

        function initTestCase() { Theme.still = true }
        function cleanup() {
            Theme.textScale = 1
            Theme.touch = false
            Nav.replyText = ""
            Nav.replyTo = 0
            Drafts.forget("voice:")
            Backend.closeCard()
            Nav.view = "board"
            Voices.side = null
        }

        function open(face) {
            wait(0)
            Theme.textScale = face.scale
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(face.touch ? ["touch=1"] : []), width: face.w, height: face.h })
            verify(app)
            Theme.touch = face.touch
            tryVerify(() => Backend.ready && app.started, 5000)
            app.forceActiveFocus()
            side = createTemporaryObject(sideComponent, top)
            Voices.side = side
            card("BUG-12")
            return app
        }

        function card(key) {
            Nav.open(key, "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === key && Nav.pick("detail:mic") !== null, 5000)
            wait(50)
        }

        function press(name) {
            const it = Nav.pick(name)
            verify(it && it.visible, name)
            mouseClick(it, it.width / 2, it.height / 2)
        }

        function named(root, name) {
            if (!root)
                return null
            if (root.objectName === name && root.visible)
                return root
            for (const c of root.children || []) {
                const found = named(c, name)
                if (found)
                    return found
            }
            return null
        }

        function voices() { return Backend.cardData.comments.filter(c => c.voice) }

        function test_the_microphone_stands_beside_the_paperclip_data() { return faces }
        function test_the_microphone_stands_beside_the_paperclip(face) {
            open(face)
            const mic = Nav.pick("detail:mic")
            const clip = Nav.pick("detail:clip")
            compare(mic.Accessible.name, "Record a voice note")
            compare(mic.y, clip.y)
            verify(mic.x + mic.width <= clip.x + (mic.width - clip.width) / 2 + 1, "neither covers the other: " + mic.x + " " + clip.x)
            const box = Nav.pick("detail:reply")
            Nav.replyText = "w".repeat(400)
            wait(20)
            let far = 0
            for (let i = 0; i <= box.length; ++i)
                far = Math.max(far, box.positionToRectangle(i).x)
            verify(box.mapToItem(mic.parent, far, 0).x <= mic.x + (mic.width - Theme.glyph(18)) / 2, "the text ends before the microphone")
            verify(far > clip.parent.width * 0.4, "the text keeps most of the box")
        }

        function test_no_microphone_where_there_is_none() {
            open(faces[0])
            Voices.side = null
            verify(Nav.pick("detail:mic") === null)
            Voices.side = side
            verify(Nav.pick("detail:mic") !== null)
            side.available = false
            verify(Nav.pick("detail:mic") === null)
        }

        function test_one_press_records_one_stops_then_it_is_heard_thrown_away_or_sent_data() { return faces }
        function test_one_press_records_one_stops_then_it_is_heard_thrown_away_or_sent(face) {
            const app = open(face)
            const many = Backend.cardData.comments.length
            verify(!Nav.pick("detail:send").enabled)
            press("detail:mic")
            compare(side.stage, "recording")
            compare(Nav.pick("detail:mic").Accessible.name, "Stop recording")
            side.taken = 7000
            wait(20)
            compare(named(app, "voice-taken").text, "0:07")
            verify(Nav.pick("detail:send").enabled)
            press("detail:mic")
            compare(side.stage, "")
            verify(!Nav.pick("detail:mic").enabled)
            wait(20)
            compare(named(app, "voice-time").text, "0:42")
            press("voice:held")
            compare(side.asked[side.asked.length - 1], "play /made-up/voice-1.m4a  0")
            side.at = 0.5
            wait(20)
            compare(named(app, "voice-time").text, "0:21")
            const played = named(app, "voice-played")
            compare(Math.round(played.width), Math.round(played.parent.width / 2))
            press("voice:held")
            verify(!side.sounding)
            press("detail:voice-drop")
            compare(side.gone, ["/made-up/voice-1.m4a"])
            verify(!Voices.any && !Nav.pick("detail:send").enabled)
            press("detail:mic")
            press("detail:mic")
            press("detail:send")
            tryVerify(() => Backend.cardData.comments.length === many + 1, 5000)
            const last = Backend.cardData.comments[many]
            compare(last.body, "Voice note, 0:42")
            compare(last.voice.alone, true)
            tryVerify(() => !Voices.any && side.gone.length === 2, 5000)
        }

        function test_the_arrow_sends_at_once_without_a_stop_with_what_was_typed() {
            open(faces[0])
            const many = Backend.cardData.comments.length
            const first = Backend.cardData.comments[0].id
            Nav.replyTo = first
            Nav.replyText = "The cart."
            press("detail:mic")
            press("detail:send")
            tryVerify(() => Backend.cardData.comments.length === many + 1, 5000)
            const last = Backend.cardData.comments[many]
            compare(last.body, "The cart.")
            compare(last.parent, first)
            compare(last.voice.alone, false)
            tryVerify(() => !Voices.any && Nav.replyText === "" && Nav.replyTo === 0, 5000)
        }

        function test_a_sent_voice_note_plays_in_the_discussion_and_shows_no_label_or_file() {
            const app = open(faces[0])
            press("detail:mic")
            press("detail:send")
            tryVerify(() => voices().length === 1, 5000)
            const file = voices()[0].voice.file
            tryVerify(() => Nav.pick("voice:" + file) !== null, 5000)
            const row = () => {
                for (let i = 0; i < Backend.thread.count; ++i)
                    if (Backend.thread.get(i).id === voices()[0].id)
                        return Backend.thread.get(i)
                return null
            }
            compare(row().blocks, "[]")
            compare(row().files, "[]")
            tryVerify(() => !Voices.any, 5000)
            wait(50)
            Nav.pick("voice:" + file).clicked()
            tryVerify(() => side.sounding, 5000)
            verify(side.asked[side.asked.length - 1].endsWith(" audio/mp4 0"), side.asked[side.asked.length - 1])
            side.unplayable(side.source)
            side.sounding = false
            tryVerify(() => named(app, "voice-time") !== null && named(app, "voice-time").text === "The sound can't be played")
        }

        function test_an_unsent_voice_note_stays_with_its_card() {
            open(faces[0])
            press("detail:mic")
            card("FTR-15")
            compare(side.stage, "", "leaving the card stops the microphone")
            verify(!Voices.any)
            card("BUG-12")
            compare(Voices.held.path, "/made-up/voice-1.m4a")
            const many = Backend.cardData.comments.length
            press("detail:send")
            tryVerify(() => Backend.cardData.comments.length === many + 1, 5000)
        }

        function test_a_refused_microphone_says_why_and_leaves_the_box_as_it_was() {
            open(faces[0])
            const said = createTemporaryObject(spyComponent, top)
            press("detail:mic")
            side.stage = ""
            side.refused("P99 can't use the microphone: allow it in this device's settings.")
            compare(said.count, 1)
            verify(!Voices.any && Nav.pick("detail:mic").enabled)
        }
    }

    Component { id: spyComponent; SignalSpy { target: Backend; signalName: "failed" } }
}
