import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 2560
    height: 1440

    Component { id: appComponent; App {} }

    TestCase {
        name: "CardLook"
        when: windowShown

        function cleanup() {
            Theme.touch = false
            Theme.still = true
        }

        function initTestCase() {
            Theme.still = true
        }

        function make(argv, w, h) {
            wait(0)
            Nav.composing = false
            Nav.sheet = ""
            Nav.view = "board"
            Nav.lane = 2
            const app = createTemporaryObject(appComponent, top, { argv: ["--demo"].concat(argv || []), width: w, height: h })
            verify(app)
            tryVerify(() => Backend.ready && app.started, 3000)
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 3000)
            wait(50)
            return app
        }

        function tiles(root, out) {
            if (!root)
                return out
            if (root.cardKey !== undefined && root.ghost === false && root.card && root.visible && root.width > 0)
                out.push(root)
            for (const c of root.children || [])
                tiles(c, out)
            if (root.contentItem && root.contentItem !== root)
                for (const c of root.contentItem.children || [])
                    tiles(c, out)
            return out
        }

        function shown(root) {
            const out = []
            for (const t of tiles(root, []))
                if (!out.includes(t))
                    out.push(t)
            return out
        }

        function named(root, name, out) {
            out = out || []
            if (!root)
                return out
            if (root.objectName === name)
                out.push(root)
            for (const c of root.children || [])
                named(c, name, out)
            return out
        }

        function one(root, name) {
            const all = named(root, name, [])
            return all.length ? all[0] : null
        }

        function sameColour(a, b) {
            return Math.abs(a.r - b.r) < 0.002 && Math.abs(a.g - b.g) < 0.002 && Math.abs(a.b - b.b) < 0.002
        }

        function allSpaces(app) {
            app.forceActiveFocus()
            keyClick(Qt.Key_W)
            keyClick(Qt.Key_A)
            tryVerify(() => Backend.allSpaces, 1000)
            tryVerify(() => { const c = laneCards(); return c.length > 3 && c.every(t => t.card.space && t.card.space.length) }, 3000)
        }

        function laneCards() {
            const out = []
            for (let lane = 0; lane < 6; ++lane) {
                Nav.lane = lane
                wait(30)
                const list = Nav.pick(Nav.cls === "narrow" ? "lanelist:narrow:" + lane : "lanelist:wide:" + lane)
                for (const t of shown(list))
                    if (!out.includes(t) && t.card.key !== undefined)
                        out.push(t)
            }
            return out
        }

        function spaceChips(root) {
            const out = []
            const walk = item => {
                if (item.all !== undefined && item.info !== undefined && item.visible)
                    out.push(item)
                for (const c of item.children || [])
                    walk(c)
            }
            walk(root)
            return out
        }

        function test_the_outline_is_the_space_colour_only_when_several_spaces_show_and_no_card_has_a_space_chip_data() {
            return [{ tag: "desktop light", w: 1440, h: 900, args: [], theme: "light" }, { tag: "desktop dark", w: 1440, h: 900, args: [], theme: "dark" },
                    { tag: "phone light", w: 393, h: 852, args: ["touch=1"], theme: "light" }, { tag: "phone dark", w: 393, h: 852, args: ["touch=1"], theme: "dark" }]
        }

        function test_the_outline_is_the_space_colour_only_when_several_spaces_show_and_no_card_has_a_space_chip(d) {
            const app = make(["theme=" + d.theme].concat(d.args), d.w, d.h)
            for (const t of laneCards()) {
                verify(sameColour(one(t, "card-edge").color, Theme.hairline), t.key + " neutral with one space")
                compare(spaceChips(t).length, 0, t.key + " has no space chip")
            }
            allSpaces(app)
            verify(Backend.spaces.count >= 3)
            const bySpace = {}
            for (const t of laneCards()) {
                compare(spaceChips(t).length, 0, t.key + " has no space chip in All spaces")
                const edge = one(t, "card-edge").color
                verify(Backend.spaceInfo(t.card.space), t.key + " space " + t.card.space + " of " + JSON.stringify(Array.from({ length: Backend.spaces.count }, (_, i) => Backend.spaces.get(i).slug)))
                const want = Theme.spaceEdge(Backend.spaceInfo(t.card.space).tint)
                verify(sameColour(edge, want), t.key + " " + t.card.space + " " + edge + " " + want)
                verify(!sameColour(edge, Theme.hairline), t.key)
                bySpace[t.card.space] = edge
            }
            const spaces = Object.keys(bySpace)
            verify(spaces.length >= (Nav.cls === "narrow" ? 2 : 3), JSON.stringify(spaces))
            for (let i = 1; i < spaces.length; ++i)
                verify(!sameColour(bySpace[spaces[i]], bySpace[spaces[0]]), spaces[i] + " differs from " + spaces[0])
            Backend.selectSpace(Backend.spaces.get(0).slug)
        }

        function test_the_kind_stripe_is_the_card_own_left_edge_inside_its_rounded_shape_data() {
            return [{ tag: "desktop", w: 1440, h: 900, args: [] }, { tag: "phone", w: 393, h: 852, args: ["touch=1"] }]
        }

        function test_the_kind_stripe_is_the_card_own_left_edge_inside_its_rounded_shape(d) {
            make(d.args, d.w, d.h)
            const cards = laneCards()
            verify(cards.length > 3)
            for (const t of cards) {
                const stripe = one(t, "kind-stripe"), edge = one(t, "card-edge"), face = one(t, "card-face")
                compare(stripe.x, 0, t.key)
                compare(stripe.y, 0, t.key)
                compare(stripe.height, t.height, t.key + " full height")
                compare(stripe.topLeftRadius, t.radius, t.key + " the card's own corner")
                compare(stripe.bottomLeftRadius, t.radius, t.key)
                verify(stripe.width < t.width / 2, t.key)
                compare(edge.x, t.stripe + 1, t.key + " the outline starts under the face, never at the stripe's seam")
                compare(face.x, t.stripe, t.key)
                verify(t.stripe >= 3.5 && t.stripe <= 4.5, t.key + " about 4 px")
                compare(edge.x + edge.topLeftRadius, t.radius, t.key + " tangent to the card's corner")
                compare(edge.topLeftRadius, edge.bottomLeftRadius, t.key)
                compare(edge.x + edge.width, t.width, t.key)
                compare(face.y, t.line, t.key)
                compare(face.x + face.width, t.width - t.line, t.key)
                compare(t.color, Qt.rgba(0, 0, 0, 0), t.key + " no bar or fill outside the shape")
                compare(t.border.width, 0, t.key + " no second outline")
            }
        }

        function test_a_person_with_an_uploaded_picture_shows_it_on_the_phone_in_all_spaces() {
            const app = make(["touch=1"], 393, 852)
            allSpaces(app)
            let pictures = 0
            const spaces = {}
            for (const t of laneCards()) {
                for (const name of ["card-assignee", "card-last"]) {
                    const a = one(t, name)
                    if (!a || !a.visible || !a.person || !a.person.avatar)
                        continue
                    const img = one(a, "avatar-picture")
                    tryVerify(() => img.status === Image.Ready, 2000, t.key + " " + name + " " + a.source)
                    compare(one(a, "letter").visible, false, t.key + " " + name + " shows the picture, not initials")
                    ++pictures
                    spaces[t.card.space] = true
                }
            }
            verify(pictures > 3, "pictures shown: " + pictures)
            verify(Object.keys(spaces).length >= 2, JSON.stringify(spaces))
            Backend.selectSpace(Backend.spaces.get(0).slug)
        }

        function test_the_due_day_never_overlaps_the_label_on_narrow_phones_data() {
            return [{ tag: "320", w: 320, all: false }, { tag: "360", w: 360, all: false }, { tag: "412", w: 412, all: false },
                    { tag: "320 all spaces", w: 320, all: true }, { tag: "412 all spaces", w: 412, all: true }]
        }

        function test_the_due_day_never_overlaps_the_label_on_narrow_phones(d) {
            const app = make(["touch=1"], d.w, 852)
            compare(Nav.cls, "narrow")
            if (d.all) {
                app.forceActiveFocus()
                keyClick(Qt.Key_W)
                keyClick(Qt.Key_A)
                tryVerify(() => Backend.allSpaces, 1000)
            }
            let dues = 0
            for (let lane = 0; lane < 6; ++lane) {
                Nav.lane = lane
                wait(30)
                const list = Nav.pick("lanelist:narrow:" + lane)
                for (const t of shown(list)) {
                    const due = one(t, "card-due")
                    const label = one(t, "card-label")
                    const keyRight = t.mapFromItem(null, 0, 0)
                    if (!due || !due.visible)
                        continue
                    ++dues
                    const dueBox = due.mapToItem(t, 0, 0)
                    verify(dueBox.x + due.width <= t.width - 4, t.key + " due inside the card")
                    if (label && label.visible) {
                        const labelBox = label.mapToItem(t, 0, 0)
                        verify(labelBox.x + label.width <= dueBox.x - 4, t.key + " label " + (labelBox.x + label.width) + " before due " + dueBox.x)
                    }
                }
            }
            verify(dues > 0, "some cards have a due day")
        }

        function test_the_stripe_is_the_kind_chip_colour_and_no_kind_letter_is_on_a_card_data() {
            return [{ tag: "desktop", w: 2560, h: 1440, args: [] }, { tag: "phone", w: 393, h: 852, args: ["touch=1"] }]
        }

        function test_the_stripe_is_the_kind_chip_colour_and_no_kind_letter_is_on_a_card(d) {
            make(d.args, d.w, d.h)
            const seen = {}
            for (let lane = 0; lane < 6; ++lane) {
                Nav.lane = lane
                wait(30)
                const list = Nav.pick(Nav.cls === "narrow" ? "lanelist:narrow:" + lane : "lanelist:wide:" + lane)
                for (const t of shown(list)) {
                    const stripe = one(t, "kind-stripe")
                    verify(stripe, t.key)
                    verify(sameColour(stripe.color, Theme.kind(t.card.kind)), t.key + " " + t.card.kind + " " + stripe.color)
                    compare(named(t, "circle").filter(c => c.kind !== undefined && one(c, "letter") !== null).length, 0, t.key + " has no kind letter chip")
                    verify(t.radius > 0, t.key + " has rounded corners")
                    seen[t.card.kind] = true
                }
            }
            if (d.tag === "desktop")
                for (const k of Theme.kinds)
                    verify(seen[k], "a card of kind " + k)
            else
                verify(Object.keys(seen).length >= 4, JSON.stringify(seen))
        }

        function test_the_kind_chips_and_the_drop_down_marks_use_the_same_colours() {
            make([], 2560, 1440)
            const chips = []
            const walk = item => {
                if (!item)
                    return
                if (item.kind !== undefined && item.count !== undefined && item.selected !== undefined && item.visible && item.text !== undefined && Theme.kinds.concat([""]).includes(item.kind) && item.parent && item.parent.parent && item.y < 80 && item.mapToItem(null, 0, 0).y < 80)
                    chips.push(item)
                for (const c of item.children || [])
                    walk(c)
            }
            walk(top)
            compare(chips.length, 7, "All and the six kinds")
            const h = chips[0].height
            const text = one(chips[0], "chip-text")
            for (const c of chips) {
                compare(c.height, h, c.text)
                compare(c.background.height, chips[0].background.height, c.text)
                const t = one(c, "chip-text")
                compare(t.font.pixelSize, text.font.pixelSize, c.text)
                compare(t.font.weight, text.font.weight, c.text)
                if (c.kind.length) {
                    const dot = one(c, "circle")
                    verify(sameColour(dot.color, Theme.kind(c.kind)), c.kind)
                }
            }
            Backend.setKind("")
        }

        function test_the_all_kinds_drop_down_marks_each_kind_with_its_colour() {
            make([], 1032, 1376)
            const box = Nav.pick("top:kinds")
            verify(box)
            verify(box.kinds)
            box.popup.open()
            tryVerify(() => box.popup.opened, 1000)
            const dots = named(box.popup.contentItem, "combo-kind", []).filter(x => x.visible)
            compare(dots.length, 6)
            for (const dot of dots)
                verify(sameColour(dot.color, Theme.kind(dot.kind)), dot.kind)
            box.popup.close()
            Backend.setKind("bug")
            tryVerify(() => one(box, "combo-kind") && one(box, "combo-kind").visible && one(box, "combo-kind").kind === "bug", 1000)
            Backend.setKind("")
        }

        function test_the_mark_drop_down_leads_each_row_with_the_cards_own_mark_data() {
            return [{ tag: "desktop", w: 2560, h: 1440, args: [] }, { tag: "tablet", w: 1032, h: 1376, args: ["touch=1"] }]
        }

        function test_the_mark_drop_down_leads_each_row_with_the_cards_own_mark(d) {
            make(d.args, d.w, d.h)
            Backend.setMark("")
            const box = Nav.pick("top:mark")
            verify(box)
            verify(box.marks)
            verify(!one(box.contentItem, "combo-mark").visible, "Any mark shows no glyph when closed")
            box.popup.open()
            tryVerify(() => box.popup.opened, 1000)
            wait(Theme.fast + 50)
            const rows = named(box.popup.contentItem, "combo-option", []).sort((a, b) => a.index - b.index)
            compare(rows.map(r => r.modelData.id), ["", "check", "cross", "none"])
            const card = shown(Nav.pick("lanelist:wide:3")).map(t => one(t, "circle")).find(m => m && m.value === "check" && m.visible)
            const labels = []
            for (const r of rows) {
                compare(r.height, box.row, r.modelData.name + " keeps the drop-downs' row height")
                const m = one(r, "combo-mark")
                verify(m, r.modelData.name)
                compare(m.visible, r.modelData.id.length > 0, r.modelData.name)
                compare(m.value, r.modelData.id, r.modelData.name)
                compare(m.width, 18, r.modelData.name + " has the card screen's mark size")
                compare(m.height, 18, r.modelData.name)
                compare(Math.round(m.mapToItem(r, 0, m.height / 2).y), Math.round(r.height / 2), r.modelData.name + " glyph centred on the row")
                const label = r.contentItem.children.find(c => c.text === r.modelData.name)
                verify(label, r.modelData.name)
                labels.push(label.mapToItem(r, 0, 0).x)
                const tick = one(r, "combo-tick")
                compare(tick.visible, r.index === 0, r.modelData.name + " tick only on the chosen row")
                verify(label.mapToItem(r, label.width, 0).x <= tick.mapToItem(r, 0, 0).x - 4, r.modelData.name + " label stops short of the tick")
            }
            verify(labels.every(x => Math.abs(x - labels[0]) < 0.5), "every label starts at one x, Any mark included: " + labels)
            const check = one(rows[1], "combo-mark"), cross = one(rows[2], "combo-mark"), ring = one(rows[3], "combo-mark")
            verify(sameColour(check.color, Theme.tint(Theme.good, Theme.dark ? 0.22 : 0.14)))
            verify(sameColour(cross.color, Theme.tint(Theme.bad, Theme.dark ? 0.22 : 0.14)))
            verify(ring.none && ring.border.width > 0 && ring.color.a === 0, "No mark is the empty circle")
            if (card)
                verify(sameColour(card.color, check.color), "the same tint as the card's check")
            const kinds = Nav.pick("top:kinds")
            if (kinds)
                compare(kinds.row, box.row, "the same row height as the kind drop-down")
            const search = Nav.pick("top:search")
            compare(box.face, search.face, "the mark drop-down is as tall as the search field")
            if (kinds)
                compare(kinds.face, search.face, "the kind drop-down is as tall as the search field")
            box.popup.close()
            for (const m of ["check", "cross", "none"]) {
                Backend.setMark(m)
                tryVerify(() => one(box.contentItem, "combo-mark").visible && one(box.contentItem, "combo-mark").value === m, 1000, "the closed control shows " + m)
                const g = one(box.contentItem, "combo-mark")
                compare(Math.round(g.mapToItem(box, 0, g.height / 2).y), Math.round(box.height / 2), m + " glyph centred in the closed control")
            }
            Backend.setMark("")
        }

        function test_the_phone_filters_sheet_leads_each_mark_chip_with_its_glyph() {
            make(["touch=1"], 393, 852)
            Backend.setMark("")
            Nav.sheet = "filters"
            tryVerify(() => Nav.pick("filter:mark:check") !== null, 2000)
            for (const id of ["", "check", "cross", "none"]) {
                const chip = Nav.pick("filter:mark:" + id)
                verify(chip, id)
                const m = one(chip, "chip-mark")
                compare(m.visible, id.length > 0, id)
                compare(m.value, id)
                if (id.length)
                    compare(m.width, 18)
            }
            Nav.sheet = ""
            Backend.setMark("cross")
            const title = one(Nav.pick("ntitle:filters"), "ntitle-mark")
            tryVerify(() => title.visible && title.value === "cross", 1000, "the phone's filter button shows the chosen mark")
            Backend.setMark("")
        }

        function test_the_card_screens_no_mark_seat_is_the_empty_circle_and_the_select_bar_leads_with_marks() {
            const app = make([], 2560, 1440)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null, 2000)
            const sw = named(app, "detail-mark", []).find(x => x.visible)
            verify(sw)
            const rings = named(sw, "mark-ring", []).filter(x => x.visible)
            compare(rings.length, 1, "one seat, No mark, is the ring")
            verify(rings[0].value === "none" && rings[0].color.a === 0 && rings[0].border.width > 0, "the No mark seat is the empty circle")
            Nav.close()
            const lane = Backend.lanes[2]
            Backend.picked = [lane.get(0).key]
            tryVerify(() => Nav.pick("select:check") !== null, 1000)
            compare(one(Nav.pick("select:check"), "btn-mark").value, "check")
            compare(one(Nav.pick("select:cross"), "btn-mark").value, "cross")
            Backend.picked = []
        }

        function test_one_bottom_row_of_equal_avatars_and_gaps_between_cards_data() {
            return [{ tag: "desktop", w: 2560, h: 1440, args: [] }, { tag: "phone", w: 393, h: 852, args: ["touch=1"] }]
        }

        function test_one_bottom_row_of_equal_avatars_and_gaps_between_cards(d) {
            make(d.args, d.w, d.h)
            const list = Nav.pick(Nav.cls === "narrow" ? "lanelist:narrow:2" : "lanelist:wide:2")
            const cards = shown(list).sort((a, b) => a.y - b.y)
            verify(cards.length >= 3)
            for (const t of cards) {
                const last = one(t, "card-last")
                const assignee = one(t, "card-assignee")
                verify(assignee && assignee.visible, t.key)
                if (last && last.visible) {
                    compare(last.width, assignee.width, t.key)
                    compare(last.height, assignee.height, t.key)
                    compare(Math.round(last.mapToItem(t, 0, last.height / 2).y), Math.round(assignee.mapToItem(t, 0, assignee.height / 2).y), t.key + " one row")
                }
                compare(named(t, "card-people").length, 1, t.key)
                verify(assignee.Accessible.name.length > 0, t.key)
            }
            for (let i = 1; i < cards.length; ++i)
                verify(cards[i].y - (cards[i - 1].y + cards[i - 1].height) >= 6, "a gap above " + cards[i].key)
        }

        function test_a_card_says_who_it_is_assigned_to_without_a_username_on_it() {
            make([], 2560, 1440)
            const list = Nav.pick("lanelist:wide:2")
            const t = shown(list).find(x => x.card.assignee.length > 0)
            verify(t)
            const p = Backend.person(t.card.assignee, t.card.space)
            compare(one(t, "card-assignee").Accessible.name, p ? p.name : t.card.assignee)
            const words = []
            const walk = item => {
                if (item.text !== undefined && item.visible && typeof item.text === "string")
                    words.push(item.text)
                for (const c of item.children || [])
                    walk(c)
            }
            walk(t)
            verify(words.indexOf(t.card.assignee) < 0, JSON.stringify(words))
        }
    }
}
