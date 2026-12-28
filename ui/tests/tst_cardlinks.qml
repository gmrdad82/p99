import QtQuick
import QtTest
import P99
import "../qml/P99/Markdown.js" as Md

Item {
    id: top
    width: 1440
    height: 900

    Component { id: appComponent; App {} }
    Component { id: viewComponent; MdView {} }
    TextEdit { id: pasted; visible: false }

    TestCase {
        name: "CardLinks"
        when: windowShown

        readonly property string own: "Same fault as FTR-7, saved as UTF-8 under ISO-9001."
        readonly property string mark: "\uf7a1\uf7a2"

        function init() { Theme.still = true }
        function cleanup() {
            Nav.close()
            Nav.view = "board"
            Theme.touch = false
        }

        function body(text, title) {
            const state = Backend.impl.state
            state.cards.find(c => c.space === "juniper" && c.key === "BUG-12").body = text
            const other = state.cards.find(c => c.space === "studio" && c.key === "TSK-5")
            const mine = state.cards.find(c => c.space === "juniper" && c.key !== "BUG-12")
            mine.key = "FTR-7"
            mine.title = title || "Coupons on the phone"
            other.key = "TSK-905"
        }

        function open(touch, text) {
            wait(0)
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(touch ? ["touch=1"] : []), width: touch ? 393 : 1440, height: touch ? 852 : 900 })
            verify(app)
            Theme.touch = touch
            tryVerify(() => Backend.ready && app.started, 5000)
            app.forceActiveFocus()
            body(text)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12" && texts().length > 0, 5000)
            wait(80)
            return app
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

        function texts() {
            const f = Nav.pick("detail:scroll")
            return f ? gather(f.contentItem, i => i.letGo !== undefined && i.blocks !== undefined && i.height > 0, []) : []
        }

        function links(md) {
            const out = []
            for (const leaf of md.leaves())
                leaf.item.text.replace(/<a href="card:([^"]*)" style="color/g, (m, to) => out.push(to))
            return out
        }

        function spots(md, link) {
            const out = []
            for (let y = 2; y < md.height; y += 4)
                for (let x = 1; x < md.width; x += 3)
                    if (md.linkAt(x, y) === link)
                        out.push(md.mapToItem(top, x, y))
            return out
        }

        function tap(p) {
            const t = touchEvent(top)
            t.press(0, top, p.x, p.y).commit()
            t.release(0, top, p.x, p.y).commit()
            wait(20)
        }

        function hold(p) {
            const t = touchEvent(top)
            t.press(0, top, p.x, p.y).commit()
            wait(Carry.hold + 120)
            t.release(0, top, p.x, p.y).commit()
            wait(20)
        }

        function pasting() {
            pasted.text = ""
            pasted.paste()
            return pasted.text
        }

        function test_the_app_knows_a_key_by_the_shared_table() {
            const x = new XMLHttpRequest()
            x.open("GET", Qt.resolvedUrl("../../internal/card-key-fixtures.json"), false)
            x.send()
            const rows = JSON.parse(x.responseText)
            verify(rows.length > 25)
            for (const row of rows)
                compare(JSON.stringify(Md.wanted(Md.blocks(row.md)).sort()), JSON.stringify(row.cards.filter((c, i) => row.cards.indexOf(c) === i).sort()), row.name)
        }

        function test_real_cards_are_links_and_every_other_name_stays_plain() {
            open(false, own + " Then TSK-905, studio/TSK-905, FTR-799 and nowhere/FTR-7.\n\n- a FTR-7 in a list\n\n> a FTR-7 in a quote\n\n### A FTR-7 heading\n\n`FTR-7`\n\n```\nFTR-7\n```\n\n| Card |\n| --- |\n| **FTR-7** |")
            const md = texts()[0]
            compare(links(md).join(" "), "juniper/FTR-7 studio/TSK-905 studio/TSK-905 juniper/FTR-7 juniper/FTR-7 juniper/FTR-7 juniper/FTR-7")
            compare(md.leaves()[0].item.Accessible.name, "Same fault as card FTR-7, saved as UTF-8 under ISO-9001. Then card TSK-905, card studio/TSK-905, FTR-799 and nowhere/FTR-7.")
        }

        function test_a_link_to_a_card_shows_its_key_and_a_label_stays() {
            open(false, "At https://99.juniper.example/_p99/juniper/FTR-7, <p99://card/studio/TSK-905>, [FTR-7](p99://card/juniper/FTR-7) and [the coupons](p99://card/juniper/FTR-7).")
            const md = texts()[0]
            compare(md.leaves()[0].item.Accessible.name, "At card FTR-7, card studio/TSK-905, card FTR-7 and the coupons.")
            compare(links(md).length, 3)
        }

        function test_a_text_with_a_card_still_loads_no_picture() {
            open(false, "FTR-7 <img src=\"https://collect.example.net/p.png\"> and ![Shot](https://collect.example.net/p.png)")
            const leaf = texts()[0].leaves()[0].item
            compare(leaf.textFormat, Text.RichText)
            verify(!/<img/i.test(leaf.text), leaf.text)
            verify(leaf.Accessible.name.indexOf("<img src=") > 0, "the tag is drawn as words")
        }

        function test_a_reader_without_the_space_sees_plain_words() {
            open(false, "See TSK-905 and studio/TSK-905 or TSK-906.")
            const md = texts()[0]
            compare(links(md).length, 2)
            const tall = md.height
            Backend.impl.state.joined = ["juniper"]
            Backend.heard(JSON.stringify({ event: "spaces-changed" }))
            tryVerify(() => links(md).length === 0, 5000)
            const leaf = md.leaves()[0].item
            compare(leaf.text, "See TSK-905 and studio/TSK-905 or TSK-906.")
            compare(leaf.textFormat, Text.StyledText)
            fuzzyCompare(md.height, tall, 0.1, "the page does not move")
        }

        function test_a_card_that_arrives_later_becomes_a_link() {
            open(false, "Waits on IMP-977.")
            const md = texts()[0]
            compare(links(md).length, 0)
            Backend.impl.state.cards.find(c => c.space === "juniper" && c.key === "FTR-7").key = "IMP-977"
            Backend.heard(JSON.stringify({ event: "links-changed" }))
            tryVerify(() => links(md).join() === "juniper/IMP-977", 5000)
        }

        function test_a_press_opens_the_card_and_back_returns_data() { return [{ tag: "tap", touch: true }, { tag: "click", touch: false }] }
        function test_a_press_opens_the_card_and_back_returns(d) {
            open(d.touch, own)
            const md = texts()[0]
            const all = spots(md, "card:juniper/FTR-7")
            verify(all.length > 4)
            const p = all[0]
            if (d.touch) {
                tap(p)
            } else {
                mouseMove(top, p.x, p.y)
                const finger = gather(md, i => i.objectName === "md-press", [])[0]
                compare(finger.cursorShape, Qt.PointingHandCursor)
                compare(finger.card.title, "Coupons on the phone")
                mouseClick(top, p.x, p.y)
            }
            tryVerify(() => Backend.card !== null && Backend.card.key === "FTR-7", 5000)
            compare(Backend.openSpace, "juniper")
            if (d.touch)
                keyClick(Qt.Key_Back)
            else
                Nav.leaveCard()
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12", 5000)
        }

        function test_another_space_opens_over_the_card_and_back_returns() {
            open(true, "Waits on TSK-905.")
            tap(spots(texts()[0], "card:studio/TSK-905")[0])
            tryVerify(() => Backend.card !== null && Backend.card.key === "TSK-905" && Backend.openSpace === "studio", 5000)
            keyClick(Qt.Key_Back)
            tryVerify(() => Backend.card !== null && Backend.card.key === "BUG-12" && Backend.openSpace === "juniper", 5000)
        }

        function test_a_hold_on_a_card_picks_words_and_copy_gives_what_was_written() {
            const text = "Same fault as FTR-7 and studio/TSK-905, see https://99.juniper.example/_p99/juniper/FTR-7 there."
            open(true, text)
            const md = texts()[0]
            hold(spots(md, "card:juniper/FTR-7")[3])
            verify(Nav.textPick && Nav.textPick.any)
            compare(Backend.openKey, "BUG-12", "a hold opens nothing")
            Nav.textPick.all()
            Nav.textPick.copy()
            compare(pasting(), text)
            const pick = Nav.textPick
            const said = pick.rulerOf(0).getText(0, pick.rulerOf(0).length)
            const from = said.indexOf(mark)
            pick.show({ leaf: 0, at: 0 }, { leaf: 0, at: 0 }, { leaf: 0, at: 5 }, { leaf: 0, at: from + 4 })
            compare(pick.words(), "fault as FT")
            pick.show({ leaf: 0, at: 0 }, { leaf: 0, at: 0 }, { leaf: 0, at: from + 2 }, { leaf: 0, at: from + 7 })
            compare(pick.words(), "FTR-7")
            pick.drop()
        }

        function test_the_mark_and_its_key_share_a_line_and_the_page_keeps_its_height() {
            open(false, own)
            const cards = { "FTR-7": { written: "FTR-7", space: "juniper", handle: "juniper", key: "FTR-7", title: "" }, "studio/TSK-905": { written: "studio/TSK-905", space: "studio", handle: "studio", key: "TSK-905", title: "" } }
            const md = createTemporaryObject(viewComponent, top, { width: 300 })
            const bare = createTemporaryObject(viewComponent, top, { width: 300 })
            for (const size of [13, 15, 20]) {
                md.size = size
                bare.size = size
                for (const text of ["One FTR-7 line", "- One FTR-7", "> One FTR-7", "# One FTR-7", "| A |\n| --- |\n| FTR-7 |"]) {
                    md.blocks = Md.blocks(text)
                    md.cards = cards
                    bare.blocks = Md.blocks(text)
                    verify(md.leaves().some(l => l.item.carded), text)
                    fuzzyCompare(md.height, bare.height, 1.01, size + " " + text)
                }
            }
            md.size = 15
            md.blocks = Md.blocks("One two three studio/TSK-905 and FTR-7 end")
            md.cards = cards
            const pick = createTemporaryQmlObject("import QtQuick; import P99; Flickable { width: 400; height: 400 }", top)
            md.view = pick
            for (let w = 150; w < 330; w += 7) {
                md.width = w
                const leaf = md.leaves()[0].item
                md.choose()
                const r = md.pick.rulerOf(0)
                const said = r.getText(0, r.length)
                compare(r.contentHeight > 0 && Math.abs(r.height - leaf.contentHeight) <= 1.01, true, w + ": " + r.height + " " + leaf.contentHeight)
                for (const [key, link] of [["studio/\u2060TSK-905", "card:studio/TSK-905"], ["FTR-7", "card:juniper/FTR-7"]]) {
                    const at = said.indexOf(mark + key)
                    verify(at >= 0)
                    const a = r.positionToRectangle(at), b = r.positionToRectangle(at + 2 + key.length - 1)
                    compare(a.y, b.y, w + " " + key + " on one line")
                    compare(leaf.linkAt(a.x + 3, a.y + a.height / 2), link, w + " the mark")
                    compare(leaf.linkAt(b.x + 2, b.y + b.height / 2), link, w + " the key")
                }
                md.letGo()
            }
        }
    }
}
