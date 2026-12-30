import QtQuick
import QtTest
import P99
import "../qml/P99/Markdown.js" as Marked

Item {
    id: top
    width: 1600
    height: 1400

    Component { id: appComponent; App {} }

    TestCase {
        name: "CommentFiles"
        when: windowShown

        readonly property var faces: [
            { tag: "wide", w: 1440, h: 900, scale: 1, args: [] },
            { tag: "phone", w: 360, h: 800, scale: 0.8, args: ["touch=1"] },
            { tag: "phone, largest text", w: 360, h: 800, scale: 2, args: ["touch=1"] }
        ]

        function initTestCase() { Theme.still = true }
        function cleanup() {
            Theme.textScale = 1
            Theme.touch = false
            Nav.sheet = ""
            Nav.replyText = ""
            Nav.replyFiles = []
            Backend.closeCard()
            Nav.view = "board"
        }

        function make(argv, w, h, how) {
            wait(0)
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo", "pictured=" + (how || "1")].concat(argv || []), width: w || 1440, height: h || 900 })
            verify(app)
            Theme.touch = (argv || []).indexOf("touch=1") >= 0
            tryVerify(() => Backend.ready && app.started, 5000)
            app.forceActiveFocus()
            return app
        }

        function open(key) {
            Nav.open(key || "BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === (key || "BUG-12") && Backend.thread.count > 0, 5000)
            wait(50)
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

        function row(id) {
            for (let i = 0; i < Backend.thread.count; ++i)
                if (Backend.thread.get(i).id === id)
                    return Backend.thread.get(i)
            return null
        }

        function held(id) { return JSON.parse(row(id).files) }
        function strip() { return Backend.idsOf(Backend.attachments) }
        function at(app, name) { return all(app, "file-preview").find(p => p.file.name === name) || null }

        function bring(id) {
            const scroller = Nav.pick("detail:scroll")
            const shown = Nav.pick("file:" + id)
            verify(shown, id)
            scroller.contentY = Math.max(0, Math.min(scroller.contentHeight - scroller.height, scroller.contentY + shown.mapToItem(scroller, 0, 0).y - scroller.height / 2))
            wait(50)
            return shown
        }

        function stand(p) { return all(p, "file-preview-stand")[0] }

        function press(it) { mouseClick(it, it.width / 2, it.height / 2) }

        function test_a_comments_files_sit_small_inside_it_data() { return faces }
        function test_a_comments_files_sit_small_inside_it(face) {
            Theme.textScale = face.scale
            for (const many of [1, 8]) {
                const app = make(face.args, face.w, face.h, String(many))
                open()
                compare(held(401).length, many)
                const shown = all(app, "file-preview")
                compare(shown.length, many + 4 + Backend.attachments.count)
                const own = all(all(app, "card-files")[0], "file-preview")
                const small = shown.filter(p => own.indexOf(p) < 0)
                verify(small.length >= many && own.length === Backend.attachments.count)
                for (const p of small) {
                    verify(stand(p).height < stand(own[0]).height, p.file.name + " is smaller than the card's own")
                    verify(p.x >= 0 && p.x + p.width <= p.parent.width + 1, p.file.name + " stays inside its comment")
                }
                app.destroy()
                wait(0)
            }
        }

        function test_the_cards_strip_keeps_its_own_files_and_the_ones_with_no_comment() {
            const app = make([], 1440, 900, "3")
            open()
            const here = strip()
            const names = here.map(id => Backend.fileOf(id).name)
            compare(names.join(), "cart-total.png,console.txt,from-a-deleted-comment.png")
            const said = [401, 402, 403].reduce((ids, id) => ids.concat(held(id).map(f => f.id)), [])
            for (const f of Backend.cardFiles)
                verify(here.indexOf(f.id) >= 0 || said.indexOf(f.id) >= 0, f.name + " is within reach")
        }

        function test_a_file_named_by_its_id_shows_in_the_comment_that_names_it() {
            const app = make()
            open()
            compare(held(403).map(f => f.id).join(), "1,2")
            const text = JSON.stringify(JSON.parse(row(403).blocks))
            verify(text.indexOf("p99:1)") < 0, "the picture form is not read as words")
            verify(text.indexOf("the log") > 0 && text.indexOf("p99:2") > 0, "the link keeps its words")
            compare(Marked.cited("a\n\n![x](p99:1)\n\nb\n\n![y](p99:1)", () => true).text, "a\n\nb")
            const own = Marked.cited("`![x](p99:1)` and ![y](p99:77)", id => id === 1)
            compare(own.ids.length, 0)
            compare(own.text, "`![x](p99:1)` and ![y](p99:77)")
        }

        function test_next_and_previous_stay_with_the_comments_files() {
            const app = make([], 1440, 900, "2")
            open()
            press(bring("total-2.png"))
            tryVerify(() => Nav.pick("viewer:close") !== null, 5000)
            tryVerify(() => all(app, "viewer-count").length === 1)
            compare(all(app, "viewer-count")[0].text, "2 / 2")
            press(Nav.pick("viewer:next"))
            tryCompare(all(app, "viewer-count")[0], "text", "1 / 2")
            keyClick(Qt.Key_Left)
            tryCompare(all(app, "viewer-count")[0], "text", "2 / 2")
            press(Nav.pick("viewer:close"))
            tryVerify(() => Nav.pick("viewer:close") === null || !Nav.pick("viewer:close").visible, 5000)
        }

        function test_a_file_that_is_no_picture_waits_for_open_in_the_viewer() {
            const app = make()
            open()
            press(bring("total-1.png"))
            tryVerify(() => Nav.pick("viewer:close") !== null, 5000)
            Backend.openAttachment(1, [1, 2])
            tryVerify(() => all(app, "viewer-count").length === 1, 5000)
            press(Nav.pick("viewer:next"))
            tryVerify(() => all(app, "viewer-other").length === 1)
            verify(Nav.pick("viewer:open"))
            press(Nav.pick("viewer:previous"))
            tryVerify(() => all(app, "viewer-other").length === 0)
        }

        function test_a_video_shows_its_picture_and_plays_in_the_app_where_there_is_a_player() {
            const app = make([], 1440, 900, "1,here,bare")
            open()
            const film = Backend.cardFiles.find(f => f.video)
            Backend.openAttachment(1, [1])
            tryVerify(() => all(app, "viewer").length === 1, 5000)
            const viewer = all(app, "viewer")[0]
            const played = []
            press(Nav.pick("viewer:close"))
            tryVerify(() => !viewer.visible, 5000)
            viewer.player = { play: (url, type) => played.push([String(url), type]) }
            press(bring(film.name))
            tryVerify(() => played.length === 1, 5000)
            compare(played[0][1], "video/mp4")
            verify(!viewer.open, "from the card it plays at once")
            viewer.show(film.id, [film.id])
            tryVerify(() => Nav.pick("viewer:play") !== null, 5000)
            tryVerify(() => all(app, "viewer-still").some(s => s.status === Image.Ready), 5000)
            press(Nav.pick("viewer:play"))
            tryVerify(() => played.length === 2, 5000)
            verify(viewer.open)
        }

        function test_pictures_load_only_near_the_view_and_move_nothing() {
            const app = make(["touch=1"], 360, 640, "8,away")
            open()
            compare(Backend.impl.filesAsked.filter(id => held(402).some(f => f.id === id)).length, 0, "nothing far below is asked for")
            const before = Nav.pick("detail:scroll").contentHeight
            bring("total-1.png")
            tryVerify(() => all(app, "file-preview").filter(p => p.framed && p.source.length > 0).length >= 8, 5000)
            compare(Nav.pick("detail:scroll").contentHeight, before, "a picture that arrives moves nothing")
            const asked = Backend.impl.filesAsked
            compare(asked.filter((id, i) => asked.indexOf(id) !== i).length, 0, "each is asked for once")
            verify(asked.indexOf(held(402)[0].id) < 0, "a video is not fetched for its preview")
        }

        function test_a_video_shows_its_stored_frame_with_a_play_sign_and_its_length_data() { return faces }
        function test_a_video_shows_its_stored_frame_with_a_play_sign_and_its_length(face) {
            Theme.textScale = face.scale
            const app = make(face.args, face.w, face.h, "1,away")
            open()
            const film = held(402)[0]
            compare([film.video, film.frame, film.seconds].join(), "true,true,75")
            bring(film.name)
            tryVerify(() => at(app, film.name).pictured, 5000)
            const tile = at(app, film.name)
            compare(all(tile, "file-preview-play").length, 1)
            compare(all(tile, "file-preview-slab").length, 0)
            const long = all(tile, "file-preview-long")[0]
            compare(long.children[0].text, "1:15")
            const inside = long.mapToItem(stand(tile), 0, 0)
            verify(inside.x >= 0 && inside.x + long.width <= stand(tile).width && inside.y + long.height <= stand(tile).height)
            verify(tile.Accessible.name.indexOf("1:15") > 0)
            verify(Backend.impl.filesAsked.indexOf(film.id) < 0, "the video itself is not fetched")
            compare(Backend.impl.filesAsked.filter(id => id === -film.id).length, 1)
            compare(all(at(app, "total-1.png"), "file-preview-play").length, 0)
        }

        function test_a_video_with_no_frame_or_a_lost_one_keeps_its_play_sign() {
            const app = make([], 1440, 900, "1,here,old")
            open()
            const film = held(402)[0]
            bring(film.name)
            wait(100)
            compare(all(at(app, film.name), "file-preview-slab").length, 1)
            compare(Backend.impl.filesAsked.length, 0)
            app.destroy()
            wait(0)
            const next = make([], 1440, 900, "1,away")
            Backend.impl.filesBroken = true
            open()
            bring(film.name)
            tryVerify(() => !!Backend.fileFailed[-held(402)[0].id], 5000)
            const tile = at(next, film.name)
            verify(!tile.failed, "the video itself did not fail")
            compare(all(tile, "file-preview-slab").length, 1)
            compare(all(tile, "file-preview-glyph")[0].name, "play")
        }

        function test_opening_an_older_video_gives_it_a_frame_once_and_never_from_a_viewer() {
            for (const reads of [false, true]) {
                const app = make(reads ? ["viewer=1"] : [], 1440, 900, "1,here,bare")
                open()
                Nav.touring = true
                const film = held(402)[0]
                verify(film.bare && !film.frame)
                bring(film.name)
                compare(Backend.impl.framesGiven.length, 0, "showing the tile gives nothing")
                Backend.openAttachment(film.id, [film.id])
                if (reads) {
                    wait(300)
                    compare(Backend.impl.framesGiven.length, 0)
                } else {
                    tryVerify(() => at(app, film.name).pictured, 5000)
                    Backend.openAttachment(film.id, [film.id])
                    compare(Backend.impl.framesGiven.join(), String(film.id))
                }
                Nav.touring = false
                app.destroy()
                wait(0)
            }
        }

        function test_a_picture_that_did_not_load_says_its_name_and_can_be_tried_again() {
            const app = make([], 1440, 900, "3,away")
            Backend.impl.filesBroken = true
            open()
            bring("total-1.png")
            tryVerify(() => at(app, "total-1.png").failed, 5000)
            tryVerify(() => at(app, "total-3.png").failed, 5000)
            compare(all(at(app, "total-1.png"), "file-preview-name")[0].text, "total-1.png")
            Backend.impl.filesBroken = false
            press(at(app, "total-1.png"))
            tryVerify(() => at(app, "total-1.png").pictured && at(app, "total-1.png").source.length > 0, 5000)
            verify(at(app, "total-2.png").failed, "only the pressed one is asked for again")
        }

        function test_files_added_to_a_comment_show_small_and_can_be_taken_out_data() { return faces }
        function test_files_added_to_a_comment_show_small_and_can_be_taken_out(face) {
            Theme.textScale = face.scale
            const app = make(face.args, face.w, face.h)
            open()
            const many = Backend.cardData.comments.length
            const clip = Nav.pick("detail:clip")
            verify(clip && clip.visible)
            const picture = String(Qt.resolvedUrl("../../core/demo/files/cart-total.png"))
            Nav.addReplyFiles([picture, "file:///nowhere/notes.txt"])
            Nav.addReplyFiles([picture])
            compare(Nav.replyFiles.map(f => f.name).join(), "cart-total.png,notes.txt")
            tryVerify(() => all(app, "reply-files").length === 1 && all(all(app, "reply-files")[0], "file-preview").length === 2)
            const cut = Nav.pick("clip:cut:notes.txt")
            verify(cut)
            waitForItemPolished(cut.parent.parent)
            wait(50)
            press(cut)
            tryVerify(() => Nav.replyFiles.length === 1)
            verify(!Nav.pick("detail:send").enabled, "a comment needs words")
            Nav.replyText = "See the total"
            press(Nav.pick("detail:send"))
            tryVerify(() => Backend.cardData.comments.length === many + 1, 5000)
            tryVerify(() => Nav.replyFiles.length === 0 && Nav.replyText === "")
            const last = Backend.cardData.comments[many]
            tryVerify(() => row(last.id) !== null && held(last.id).map(f => f.name).join() === "cart-total.png")
        }

        function test_files_of_an_unsent_comment_stay_with_their_card() {
            const app = make()
            open()
            Nav.replyText = "Half"
            Nav.addReplyFiles([String(Qt.resolvedUrl("../../core/demo/files/cart-total.png"))])
            Nav.open("FTR-15", "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === "FTR-15", 5000)
            compare(Nav.replyFiles.length, 0)
            open()
            compare(Nav.replyFiles.length, 1)
        }

        function test_the_cards_files_stand_four_in_a_row_under_their_heading_data() {
            return [{ tag: "wide", w: 1440, h: 900, scale: 1, args: [] }, { tag: "phone", w: 393, h: 852, scale: 0.8, args: ["touch=1"] }]
        }
        function test_the_cards_files_stand_four_in_a_row_under_their_heading(face) {
            Theme.textScale = face.scale
            const app = make(face.args, face.w, face.h, "3")
            open()
            const grid = all(app, "card-files")[0]
            compare(grid.across, 4)
            const tiles = all(grid, "file-preview")
            tiles.forEach(p => compare(p.y, tiles[0].y))
            compare(all(app, "files-count")[0].text, tiles.length + " files")
            const attach = Nav.pick("detail:attach")
            compare(attach.glyph, "paperclip")
            const order = Nav.pick("detail:order")
            const end = it => it.mapToItem(app, it.width - it.rightPadding, 0).x
            verify(Math.abs(end(attach) - end(order)) <= 1, end(attach) + " and " + end(order))
        }

        function test_a_long_name_keeps_its_ending() {
            const app = make([], 1440, 900, "3")
            open()
            const tile = all(app, "file-preview")[0]
            const lines = tile.folded("checkout-total-on-the-last-step-after-the-address-changes.png", 88).split("\n")
            compare(lines.length, 2)
            verify(lines[0].endsWith("-"), lines[0])
            verify(lines[1].indexOf("…") > 0 && lines[1].endsWith(".png"), lines[1])
            compare(tile.folded("a.png", 88), "a.png")
        }

        function test_a_new_cards_files_are_the_same_tiles_and_can_be_taken_out() {
            const app = make()
            Nav.composing = true
            tryVerify(() => all(app, "files-head").length === 1, 5000)
            compare(all(app, "files-count")[0].text, "No files")
            verify(Nav.pick("new:attach"))
            let form = all(app, "files-head")[0]
            while (form && form.settlePlace === undefined)
                form = form.parent
            verify(form)
            form.files = Nav.withFiles([], [String(Qt.resolvedUrl("../../core/demo/files/cart-total.png")), "file:///nowhere/notes.txt"])
            tryVerify(() => all(all(app, "new-files")[0], "file-preview").length === 2)
            compare(all(app, "files-count")[0].text, "2 files")
            all(all(app, "new-files")[0], "file-preview")[1].removed()
            compare(form.files.map(f => f.name).join(), "cart-total.png")
            Nav.composing = false
        }

        function test_the_paperclip_of_a_comment_is_not_the_cards() {
            const app = make()
            open()
            const had = Backend.cardFiles.length
            press(Nav.pick("detail:clip"))
            compare(Nav.picksFor, "reply")
            Nav.sheet = ""
            compare(Nav.picksFor, "")
            compare(Backend.cardFiles.length, had)
        }
    }
}
