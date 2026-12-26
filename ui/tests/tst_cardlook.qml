import QtQuick
import QtTest
import P99

Item {
    id: top
    width: 2560
    height: 1440

    Component { id: appComponent; App {} }
    Component { id: tileComponent; CardTile { fixed: true } }

    TestCase {
        name: "CardLook"
        when: windowShown

        function init() {
            Theme.textScale = Qt.binding(() => Theme.phone ? 0.8 : 1)
        }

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
            tryVerify(() => Backend.ready && app.started, 5000)
            tryVerify(() => Backend.lanes.some(m => m.count > 0), 5000)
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
            tryVerify(() => Backend.allSpaces, 5000)
            tryVerify(() => { const c = laneCards(); return c.length > 3 && c.every(t => t.card.space && t.card.space.length) }, 5000)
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
            return [{ tag: "desktop light", w: 1440, h: 1440, args: [], theme: "light" }, { tag: "desktop dark", w: 1440, h: 1440, args: [], theme: "dark" },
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

        function test_the_space_colour_is_two_real_pixels_on_a_phone_and_one_on_a_plain_desktop_data() {
            return [{ tag: "Samsung", args: ["touch=1"], w: 384, h: 780, ratio: 3.75, real: 2 },
                { tag: "iPhone", args: ["touch=1"], w: 393, h: 852, ratio: 3, real: 2 },
                { tag: "iPad", args: ["touch=1"], w: 820, h: 1180, ratio: 2, real: 1 },
                { tag: "desktop", args: [], w: 1440, h: 900, ratio: 1, real: 1 },
                { tag: "Retina", args: [], w: 1440, h: 900, ratio: 2, real: 2 }]
        }

        function test_the_space_colour_is_two_real_pixels_on_a_phone_and_one_on_a_plain_desktop(d) {
            const before = Theme.pixelRatio
            make(d.args, d.w, d.h)
            Theme.pixelRatio = d.ratio
            for (const t of laneCards()) {
                const face = one(t, "card-face")
                fuzzyCompare(face.y * d.ratio, d.real, 0.01, t.key + " above")
                fuzzyCompare((t.height - face.y - face.height) * d.ratio, d.real, 0.01, t.key + " below")
                fuzzyCompare((t.width - face.x - face.width) * d.ratio, d.real, 0.01, t.key + " beside")
            }
            Theme.pixelRatio = before
        }

        function test_a_person_with_an_uploaded_picture_shows_it_on_the_phone_in_all_spaces() {
            const app = make(["touch=1"], 393, 852)
            allSpaces(app)
            let pictures = 0
            const spaces = {}
            for (const t of laneCards()) {
                for (const name of ["card-assignee", "card-last"]) {
                    const a = name === "card-last" ? one(one(t, name), "avatar") : one(t, name)
                    if (!a || !a.visible || !a.person || !a.person.avatar)
                        continue
                    const img = one(a, "avatar-picture")
                    tryVerify(() => img.status === Image.Ready, 5000, t.key + " " + name + " " + a.source)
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
                tryVerify(() => Backend.allSpaces, 5000)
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
                    verify(sameColour(one(t, "card-kind").colour, Theme.kind(t.card.kind)), t.key + " has its kind's sign")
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

        function faces_data() {
            return [{ tag: "wide", w: 1950, h: 1150, args: ["busy=1"], scale: 1 }, { tag: "wide large text", w: 1950, h: 1150, args: ["busy=1"], scale: 1.5 },
                    { tag: "laptop", w: 1440, h: 1150, args: ["busy=1"], scale: 1 }, { tag: "phone", w: 393, h: 852, args: ["busy=1", "touch=1"], scale: 1 },
                    { tag: "small phone", w: 320, h: 720, args: ["busy=1", "touch=1"], scale: 1 }, { tag: "phone large text", w: 393, h: 852, args: ["busy=1", "touch=1"], scale: 1.6 },
                    { tag: "phone on its side", w: 852, h: 393, args: ["busy=1", "touch=1"], scale: 0.8 }]
        }

        function test_a_card_is_as_tall_as_what_it_holds_and_nothing_on_it_meets_anything_else_data() { return faces_data() }

        function test_a_card_is_as_tall_as_what_it_holds_and_nothing_on_it_meets_anything_else(d) {
            Theme.textScale = d.scale
            make(d.args, d.w, d.h)
            const cards = Nav.cls === "medium" ? shown(Nav.pick("lanelist:medium:0")).concat(shown(Nav.pick("lanelist:medium:3"))) : laneCards()
            verify(cards.length > 3)
            const heights = {}
            for (const t of cards) {
                verify(Math.abs(t.height - t.natural) < 0.01, t.key + " is as tall as what it holds")
                const title = one(t, "card-title"), people = one(t, "card-people")
                heights[title.lineCount + (t.card.handling ? "s" : "")] = t.height
                const gap = people.mapToItem(t, 0, 0).y - title.mapToItem(t, 0, title.height).y
                verify(gap >= 4 && gap <= 16, t.key + " leaves no hole under its title: " + gap)
                const box = (name) => {
                    const it = one(t, name)
                    if (!it || !it.visible || it.width <= 0)
                        return null
                    const p = it.mapToItem(t, 0, 0)
                    return { name: name, x: p.x, y: p.y, r: p.x + it.width, b: p.y + it.height }
                }
                const rows = [["card-kind", "card-key", "card-label", "card-mark", "card-due"], ["card-title"], ["card-last", "card-more", "card-comments", "card-ago", "card-picked", "card-cloud", "card-pin", "card-assignee"], ["card-status-strip"]]
                const all = []
                for (const row of rows)
                    for (const name of row) {
                        const b = box(name)
                        if (b)
                            all.push(b)
                    }
                for (let i = 0; i < all.length; ++i) {
                    verify(all[i].x >= 3 && all[i].r <= t.width + 0.5 && all[i].y >= 0 && all[i].b <= t.height + 0.5, t.key + " " + all[i].name + " is inside the card")
                    for (let k = i + 1; k < all.length; ++k)
                        verify(all[i].r <= all[k].x + 0.5 || all[k].r <= all[i].x + 0.5 || all[i].b <= all[k].y + 0.5 || all[k].b <= all[i].y + 0.5, t.key + ": " + all[i].name + " meets " + all[k].name + " " + JSON.stringify([all[i], all[k]]))
                }
                compare(one(t, "card-key").text, t.card.cardKey || t.card.key)
                verify(!one(t, "card-key").truncated, t.key + " keeps its whole key")
                const y = name => { const it = one(t, name); return it.mapToItem(t, 0, it.height / 2).y }
                if (one(t, "card-label").visible && !t.lower)
                    verify(Math.abs(y("card-label") - y("card-key")) < 2, t.key + " keeps its project by its key")
                if (one(t, "card-comments").visible)
                    verify(Math.abs(y("card-comments") - y("card-ago")) < 2, t.key + " says its comments by its age")
            }
            if (heights[1] && heights[2])
                verify(heights[1] < heights[2], JSON.stringify(heights))
        }

        function test_the_agent_marks_never_fade_under_a_status() {
            make(["busy=1"], 1950, 1150)
            let marks = 0
            for (const t of laneCards().filter(t => t.card.handling && t.card.handling.length)) {
                const people = one(t, "card-people"), strip = one(t, "card-status-strip")
                verify(strip.visible, t.key)
                verify(people.mapToItem(t, 0, people.height).y <= strip.mapToItem(t, 0, 0).y, t.key + " the strip is under the people")
                for (const m of named(people, "face-badge", []).filter(m => m.visible)) {
                    let clear = 1
                    for (let up = m; up && up !== t; up = up.parent)
                        clear *= up.opacity
                    compare(clear, 1, t.key + " an agent's mark is whole")
                    ++marks
                }
            }
            verify(marks > 0, "a card with a status shows an agent's mark")
        }

        function test_a_card_says_how_many_comments_it_holds_and_nothing_when_nobody_knows() {
            make(["busy=1"], 1950, 1150)
            const seen = {}
            for (const t of laneCards()) {
                const n = one(t, "card-comments-count")
                compare(one(t, "card-comments").visible, t.card.comments > 0, t.key)
                if (t.card.comments > 0)
                    compare(n.text, Theme.short(t.card.comments), t.key)
                seen[t.card.comments === 0 ? "none" : t.card.comments > 999 ? "many" : "some"] = true
            }
            compare(Object.keys(seen).length, 3, JSON.stringify(seen))
            const t = laneCards()[0]
            const was = Object.assign({}, t.card)
            const plain = {}
            for (const role of ["space", "key", "cardKey", "kind", "lane", "title", "project", "tint", "assignee", "avatar", "due", "mark", "queued", "people", "lastAt", "lastAgent", "lastVia", "handling", "handlingOn"])
                plain[role] = t.card[role]
            const bare = createTemporaryObject(tileComponent, top, { card: Object.assign({}, plain, { comments: -1 }), width: 260 })
            compare(one(bare, "card-comments").visible, false)
            compare(bare.height, bare.natural)
            const none = createTemporaryObject(tileComponent, top, { card: Object.assign({}, plain, { comments: 0 }), width: 260 })
            compare(one(none, "card-comments").visible, false)
        }

        function test_a_chosen_card_has_a_ring_inside_and_the_keyboard_place_one_outside() {
            make(["busy=1"], 1950, 1150)
            const key = Backend.lanes[2].get(0).key, other = Backend.lanes[2].get(1).key
            Backend.picked = [key]
            Nav.selected = other
            const a = Nav.pick("tile:" + key), b = Nav.pick("tile:" + other)
            verify(one(a, "card-ring").visible && one(a, "card-picked").visible && !one(a, "card-focus").visible)
            verify(sameColour(one(a, "card-ring").border.color, Theme.accent))
            verify(one(b, "card-focus").visible && !one(b, "card-ring").visible && !one(b, "card-picked").visible)
            verify(sameColour(one(a, "card-edge").color, Theme.hairline), "its edge keeps its colour")
            Backend.picked = []
            Nav.selected = ""
        }

        function test_a_pinned_card_carries_its_pin_on_the_board() {
            make(["busy=1"], 1950, 1150)
            tryVerify(() => Object.keys(Backend.pins).length > 0, 5000)
            const cards = laneCards()
            for (const t of cards)
                compare(one(t, "card-pin").visible, Backend.isPinned(t.card.space, t.cardKey), t.key)
            verify(cards.some(t => one(t, "card-pin").visible), "one of them is pinned")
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
                    const dot = one(c, "chip-kind")
                    verify(sameColour(dot.colour, Theme.kind(c.kind)), c.kind)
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
            tryVerify(() => box.popup.opened, 5000)
            const dots = named(box.popup.contentItem, "combo-kind", []).filter(x => x.visible)
            compare(dots.length, 6)
            for (const dot of dots)
                verify(sameColour(dot.colour, Theme.kind(dot.kind)), dot.kind)
            box.popup.close()
            Backend.setKind("bug")
            tryVerify(() => one(box, "combo-kind") && one(box, "combo-kind").visible && one(box, "combo-kind").kind === "bug", 5000)
            Backend.setKind("")
        }

        function test_the_mark_filter_is_three_marks_and_a_second_press_shows_every_card_data() {
            return [{ tag: "desktop", w: 2560, h: 1440, args: [] }, { tag: "tablet", w: 1032, h: 1376, args: ["touch=1"] }, { tag: "phone on its side", w: 852, h: 393, args: ["touch=1"] }]
        }

        function test_the_mark_filter_is_three_marks_and_a_second_press_shows_every_card(d) {
            make(d.args, d.w, d.h)
            Backend.setMark("")
            const box = Nav.pick("top:mark")
            verify(box)
            tryVerify(() => box.visible, 5000)
            const seats = named(box, "mark-seat", [])
            compare(seats.map(s => s.modelData.id), ["check", "cross", "none"])
            compare(named(box, "chip-text", []).length, 0)
            const search = Nav.pick("top:search")
            compare(box.face, search.face, "as tall as the search field")
            for (const s of seats) {
                const m = one(s, "seat-mark")
                compare(m.value, s.modelData.id)
                compare(m.width, 18)
                verify(!s.on)
                mouseClick(s)
                compare(Backend.mark, s.modelData.id)
                compare(seats.filter(x => x.on).length, 1)
                verify(s.on)
                mouseClick(s)
                compare(Backend.mark, "", "a second press shows every card")
            }
            const add = Nav.pick("top:new")
            if (add && add.visible)
                verify(add.mapToItem(top, add.width, 0).x <= d.w, "the bar still fits")
        }

        function test_the_phone_filters_sheet_leads_each_mark_chip_with_its_glyph() {
            make(["touch=1"], 393, 852)
            Backend.setMark("")
            Nav.sheet = "filters"
            tryVerify(() => Nav.pick("filter:mark:check") !== null, 5000)
            compare(Nav.pick("filter:mark:"), null)
            for (const id of ["check", "cross", "none"]) {
                const chip = Nav.pick("filter:mark:" + id)
                verify(chip, id)
                const m = one(chip, "chip-mark")
                compare(m.visible, id.length > 0, id)
                compare(m.value, id)
                compare(m.width, 18)
                chip.clicked()
                compare(Backend.mark, id)
                chip.clicked()
                compare(Backend.mark, "")
            }
            Nav.sheet = ""
            Backend.setMark("cross")
            const title = one(Nav.pick("ntitle:filters"), "ntitle-mark")
            tryVerify(() => title.visible && title.value === "cross", 5000, "the phone's filter button shows the chosen mark")
            Backend.setMark("")
        }

        function test_the_card_switch_draws_its_seats_as_the_board_filter_does_data() {
            const rows = []
            for (const mode of ["light", "dark"])
                for (const chosen of ["check", "cross", "none"])
                    for (const lane of ["in_progress", "done"])
                        rows.push({ tag: mode + " " + chosen + " " + lane, mode: mode, chosen: chosen, lane: lane })
            return rows
        }

        function test_the_card_switch_draws_its_seats_as_the_board_filter_does(d) {
            const app = make(["theme=" + d.mode], 2560, 1440)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null, 5000)
            const sw = named(app, "detail-mark", []).find(x => x.visible)
            const filter = Nav.pick("top:mark")
            sw.allowed = d.lane === "done"
            sw.value = d.chosen === "none" ? "" : d.chosen
            filter.value = d.chosen
            const look = box => named(box, "mark-seat", []).map(seat => {
                const m = one(seat, "seat-mark")
                return [m.value, seat.on, String(seat.color), seat.opacity, seat.border.width, String(m.color), String(m.border.color), m.border.width, m.size, m.opacity, box.opacity].join(" ")
            })
            tryVerify(() => look(sw).join() === look(filter).join(), 5000, look(sw).join("\n") + "\nand\n" + look(filter).join("\n"))
            compare(look(sw).length, 3)
            const seats = named(sw, "mark-seat", [])
            compare(seats.filter(s => s.on).length, 1)
            verify(Qt.colorEqual(seats.find(s => s.on).color, Theme.tint(Theme.accent, Theme.dark ? 0.36 : 0.22)))
            verify(Qt.colorEqual(one(seats[0], "seat-mark").color, Theme.tint(Theme.good, Theme.dark ? 0.22 : 0.14)), "the check is green")
            verify(Qt.colorEqual(one(seats[1], "seat-mark").color, Theme.tint(Theme.bad, Theme.dark ? 0.22 : 0.14)), "the cross is red")
        }

        function test_the_card_screens_no_mark_seat_is_the_empty_circle_and_the_select_bar_leads_with_marks() {
            const app = make([], 2560, 1440)
            Nav.open("BUG-12", "juniper")
            tryVerify(() => Backend.card !== null, 5000)
            const sw = named(app, "detail-mark", []).find(x => x.visible)
            verify(sw)
            const rings = named(sw, "seat-mark", []).filter(x => x.visible && x.value === "none")
            compare(rings.length, 1, "one seat, No mark, is the ring")
            verify(rings[0].value === "none" && rings[0].color.a === 0 && rings[0].border.width > 0, "the No mark seat is the empty circle")
            Nav.close()
            const lane = Backend.lanes[2]
            Backend.picked = [lane.get(0).key]
            tryVerify(() => Nav.pick("select:check") !== null, 5000)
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

        function test_cards_are_cut_inside_the_columns_round_corners() {
            make([], 1280, 620)
            for (let i = 0; i < 6; ++i) {
                const lane = Nav.pick("lane:" + Nav.cls + ":" + i)
                const list = Nav.pick("lanelist:" + Nav.cls + ":" + i)
                if (!lane || !list || list.width <= 0 || !list.visible)
                    continue
                const at = list.mapToItem(lane, 0, list.height)
                const r = lane.radius
                const curve = r - Math.sqrt(r * r - Math.pow(r - Math.min(r, at.x), 2))
                verify(lane.height - at.y >= curve, "lane " + i + ": " + (lane.height - at.y) + " under " + curve)
            }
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
