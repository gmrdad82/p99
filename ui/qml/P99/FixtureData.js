.pragma library

var NOW = "2026-12-19T10:00:00Z"
var TODAY = "2026-12-19"
var EMAIL = ""
var SAID = "This is sample data. Nothing is saved. Sign in to use your own space."

var LANES = ["new", "planned", "in-progress", "validating", "releasing", "done"]
var LABELS = ["New", "Planned", "In progress", "Validating", "Releasing", "Done"]

var SAMPLE = null
var CROWDED = false
var BASE = ""
var PEOPLE = []
var SPACES = []
var PROJECTS = []
var HANDLING = {}

var WORDS = ["coupon", "cart", "total", "banner", "photo", "stock", "label", "search", "order", "phone", "receipt", "size", "page", "price", "list", "mail", "icon", "delivery", "shelf", "return"]

function minutesAgo(m) {
    return new Date(Date.parse(NOW) - m * 60000).toISOString().replace(/\.\d{3}Z$/, "Z")
}

function dayFrom(offset) {
    return new Date(Date.parse(TODAY + "T00:00:00Z") + offset * 86400000).toISOString().slice(0, 10)
}

function read(url) {
    var x = new XMLHttpRequest()
    try {
        x.open("GET", url, false)
        x.send(null)
    } catch (e) {
        return ""
    }
    return x.status === 200 || x.status === 0 ? x.responseText || "" : ""
}

function crowd(here) {
    var text = read(here + "../../../render/web/busy/cards.json")
    if (!text.length)
        return
    CROWDED = true
    var more = JSON.parse(text)
    more.cards.forEach(function (c) {
        var at = SAMPLE.cards.findIndex(function (x) { return x.key === c.key && x.space === c.space })
        if (at >= 0)
            SAMPLE.cards[at] = Object.assign({}, SAMPLE.cards[at], c)
        else
            SAMPLE.cards.unshift(c)
    })
    SAMPLE.projects = SAMPLE.projects.concat(more.projects)
    SAMPLE.waiting = more.waiting.concat(SAMPLE.waiting)
}

function load(here, busy) {
    if (SAMPLE && (CROWDED || !busy))
        return SAMPLE
    var tries = [here + "demo/", here + "../../../core/demo/"]
    for (var i = 0; i < tries.length && !SAMPLE; ++i) {
        var text = read(tries[i] + "sample.json")
        if (text.length) {
            SAMPLE = JSON.parse(text)
            BASE = tries[i]
        }
    }
    if (!SAMPLE)
        throw new Error("the sample data is missing: core/demo/sample.json")
    if (busy)
        crowd(here)
    EMAIL = SAMPLE.email
    PEOPLE = SAMPLE.people
    SPACES = SAMPLE.spaces.map(function (s) { return { slug: s.slug, name: s.name, tint: s.tint, me: SAMPLE.me } })
    PROJECTS = SAMPLE.projects
    HANDLING = {}
    SAMPLE.cards.forEach(function (c) {
        if (c.handling)
            HANDLING[c.key] = { state: c.handling.state, on: c.handling.on || null, at: minutesAgo(c.handling.ago) }
    })
    return SAMPLE
}

function face(p) {
    return BASE + "faces/" + p.face
}

function file(name) {
    return !name ? null : name.charAt(0) === "/" ? name : BASE + "files/" + name
}

function person(username) {
    for (var i = 0; i < PEOPLE.length; ++i)
        if (PEOPLE[i].username === username)
            return PEOPLE[i]
    return null
}

function number(key) {
    return Number(String(key).split("-").pop()) || 0
}

function cardOf(c, rank) {
    return {
        space: c.space, key: c.key, kind: c.kind, lane: c.lane, project: c.project, title: c.title,
        assignee: c.assignee || "", due: c.due === undefined || c.due === null ? "" : dayFrom(c.due), mark: c.mark || "", markNote: c.mark_note || "",
        last: c.last ? { who: c.last.who, at: minutesAgo(c.last.ago), agent: !!c.last.agent, via: c.last.via || "", what: c.last.what } : null,
        people: (c.people || []).map(function (p) { return { who: p.who, at: minutesAgo(p.ago), agent: !!p.agent, via: p.via || "" } }),
        rank: rank, created: minutesAgo(c.created), doneAt: c.lane === "done" && c.done !== undefined ? minutesAgo(c.done) : "", body: c.body, page: c.page || "", reporter: c.reporter, agent: !!c.agent, via: c.via || "",
        comments: (c.comments || []).map(function (m) {
            return { id: m.id, parent: m.parent, who: m.who, agent: m.agent, via: m.via || "", at: minutesAgo(m.ago), body: m.body,
                reactions: m.reactions.map(function (r) { return { emoji: r.emoji, count: r.count, mine: r.mine, by: r.by, givers: r.by.map(function (name) {
                    return (r.givers || []).find(function (g) { return g.name === name }) || { name: name, agent: false }
                }) } }), attachments: [] }
        }),
        events: (c.events || []).map(function (e) { return { kind: e.kind, who: e.who, agent: e.agent, via: e.via || "", at: minutesAgo(e.ago), said: e.said } }),
        attachments: (c.attachments || []).map(function (x) {
            return { id: x.id, name: x.name, content_type: x.content_type, bytes: x.bytes, role: x.role, comment: null, created_at: minutesAgo(x.ago), file: x.file || "" }
        }),
        landings: (c.landed || []).map(function (l) { return { host: l.host, at: minutesAgo(l.ago), sha: l.sha, version: l.version || null } }),
        commentCount: c.comment_count,
        queued: !!c.queued
    }
}

var BETWEEN = [
    "The banner photo and the sizes load together today. I would load the sizes first and let the photo follow.",
    "Loading the sizes first moves the page when the photo lands. Keep its place open at the right height.",
    "Agreed on the open place. The height is known from the photo list, so nothing has to be measured.",
    "And say what is missing in words when a photo never arrives, in the same open place.",
    "Good. One request for the sizes, one for each photo, and the photos only when they come into view.",
    "Load the sizes first, keep each photo's place open at its known height, and load a photo when it comes into view."
]

function settle(state, how) {
    var older = how === "older"
    var stands = { "TSK-39": "turn", "FTR-15": "unseen", "FTR-17": "agreed", "ASK-8": "stopped" }
    if (how === "last")
        Object.assign(stands, { "TSK-39": "last", "FTR-15": "allowed" })
    for (var key in stands)
        talk(state, state.cards.find(function (c) { return c.space === "juniper" && c.key === key }), stands[key], older, how)
}

function pictured(state, how) {
    var c = state.cards.find(function (x) { return x.space === "juniper" && x.key === "BUG-12" })
    var parts = String(how).split(",")
    var many = Number(parts[0]) || 1
    var saved = parts[1] !== "away"
    var id = 500
    var add = function (comment, name, type, bytes, file) {
        c.attachments.push({ id: ++id, name: name, content_type: type, bytes: bytes, role: "file", comment: comment, created_at: minutesAgo(30), file: file, away: !saved })
        return id
    }
    var say = function (n, who, via, ago, body) {
        c.comments.push({ id: n, parent: null, who: who, agent: via.length > 0, via: via, at: minutesAgo(ago), body: body, reactions: [], attachments: [] })
    }
    say(401, "mira", "claude", 34, "The total now keeps its width while the price loads. Before and after, on a phone.")
    for (var i = 0; i < many; ++i)
        add(401, "total-" + (i + 1) + ".png", "image/png", 48213 + i, "cart-total.png")
    say(402, "lena.b", "", 28, "Here is the whole recording, and what the console said.")
    add(402, "checkout-on-a-slow-line.mp4", "video/mp4", 8493021, parts[2] === "bare" ? "cart-total.png" : "")
    Object.assign(c.attachments[c.attachments.length - 1], parts[2] === "bare" ? { frame: false } : parts[2] === "old" ? {} : { frame: true, seconds: 75, still: "checkout-frame.jpg" })
    add(402, "console-after-the-fix-on-the-slow-line.txt", "text/plain", 2210, "")
    say(403, "mira", "codex", 20, "The same place as in the first picture.\n\n![The total](p99:1)\n\nIt no longer moves, see [the log](p99:2).")
    add(499, "from-a-deleted-comment.png", "image/png", 51200, "cart-total.png")
}

function talk(state, c, stand, older, how) {
    var first = (state.nextId += 20) - 19
    var at = function (m) { return minutesAgo(m) }
    var said = function (n, who, via, to, m, body) {
        return { id: first + n, parent: null, who: who, agent: via.length > 0, via: via, at: at(m), body: body, reactions: [], attachments: [], to: older ? null : to }
    }
    c.comments = c.comments.concat([said(0, "lena.b", "", null, 200, "Does it also happen on a tablet? Two shoppers asked me today.")],
        BETWEEN.map(function (body, n) { return said(n + 1, "mira", n % 2 ? "codex" : "claude", n % 2 ? "claude" : "codex", 90 - n * 10, body) }))
    if (older)
        return
    var plan = first + BETWEEN.length
    c.turns = BETWEEN.map(function (body, n) {
        return { id: first + n, kind: "comment", comment: first + n + 1, revision: 1, from: n % 2 ? "codex" : "claude", to: n % 2 ? "claude" : "codex", state: "answered", opened_at: at(90 - n * 10), unseen_at: null, mine: true }
    })
    c.answerTo = { comment: first, who: "lena.b", at: at(200) }
    c.talk = { state: "talking", agent: "claude", other: "codex", turns: 6, most: 8, comment: null, revision: null, at: at(40), ask: null }
    var last = c.turns[c.turns.length - 1]
    if (stand === "turn")
        last.state = "taken"
    if (stand === "unseen") {
        last.state = "sent"
        last.unseen_at = at(1)
    }
    if (stand === "agreed")
        Object.assign(c.talk, { state: "agreed", comment: plan, revision: 1, at: at(20), ask: "Claude and Codex agreed, waits for your go (comment " + plan + ").\n" + BETWEEN[5] })
    if (stand === "stopped")
        Object.assign(c.talk, { state: "stopped", at: at(20), ask: "Claude and Codex don't agree: after 8 turns there is still no one plan.\nCodex: " + BETWEEN[1] + "\nClaude: " + BETWEEN[0] + "\nClaude recommends: " + BETWEEN[5] + "\nYou decide: go with Claude, go with Codex, or say no and write what you want instead." })
    if (stand === "last" || stand === "allowed") {
        Object.assign(c.talk, { state: "ended", turns: 7, at: at(20) })
        c.answerTo = null
    }
    if (stand === "last")
        c.comments.push(said(BETWEEN.length + 1, "mira", "claude", "codex", 20, "Nothing more is needed. I take it from here."))
    if (stand === "allowed")
        c.events.push({ kind: "already_allowed", who: "mira", agent: true, via: "claude", at: at(20), said: "accepted the plan, already allowed: in our chat this morning, load the sizes first and keep each photo's place open" })
    if (!c.talk.ask)
        return
    c.talk.builders = how === "before" ? undefined : how === "alone" ? ["claude"] : ["claude", "codex"]
    if (how === "alone")
        c.talk.other = null
    state.waiting = state.waiting.filter(function (w) { return w.space !== c.space || w.key !== c.key })
        .concat([{ space: c.space, key: c.key, reason: "ask", ask: c.talk.ask, settled: true, at: at(20), pinnedAt: null, dismissed: false }])
}

function maybeAgo(m) { return m === undefined || m === null ? null : minutesAgo(m) }

function seed(extra) {
    var s = SAMPLE
    var cards = s.cards.map(function (c, i) { return cardOf(c, i) })
    var rank = cards.length
    var projects = PROJECTS.filter(function (p) { return p.space === "juniper" && !p.archived })
    var kinds = ["bug", "feature", "improvement", "question", "task", "video"]
    for (var k = 0; k < (extra || 0); ++k) {
        var w1 = WORDS[k % WORDS.length], w2 = WORDS[(k * 7 + 3) % WORDS.length]
        var p = projects[k % projects.length]
        var kind = kinds[k % kinds.length]
        var title = "Sample " + kind + " " + (k + 1) + ": the " + w1 + " and the " + w2 + " on " + p.name.toLowerCase()
        cards.push({
            space: "juniper", key: "GEN-" + (1000 + k), kind: kind, lane: LANES[(k * 5) % 6], project: p.name, title: title,
            assignee: PEOPLE[k % PEOPLE.length].username, due: k % 9 === 0 ? "2026-12-2" + (k % 10) : "", mark: k % 13 === 0 ? "check" : "", markNote: "",
            last: k % 4 === 0 ? { who: PEOPLE[(k + 2) % PEOPLE.length].username, at: minutesAgo(k % 500 + 5), agent: k % 8 === 0, what: "commented" } : null,
            rank: rank++, created: minutesAgo(20000 + k), body: "Seen on **" + p.name + "**.", page: "", reporter: "noor", agent: false, via: "",
            comments: [], events: [], attachments: [], landings: [], queued: false
        })
    }
    return {
        signedIn: EMAIL,
        spaces: JSON.parse(JSON.stringify(SPACES)),
        projects: JSON.parse(JSON.stringify(PROJECTS)),
        people: PEOPLE.map(function (p) { return { username: p.username, name: p.name, role: p.role, face: p.face } }),
        cards: cards,
        waiting: s.waiting.map(function (w) {
            return { space: w.space, key: w.key, reason: w.reason, ask: w.ask || null, pinnedAt: w.pinned === undefined ? null : minutesAgo(w.pinned), dismissed: false }
        }),
        codes: s.codes.map(function (c) {
            var who = c.username ? person(c.username) : null
            return { id: c.id, name: c.name, email: c.email, role: c.role, state: c.state, projects: c.projects, created_at: minutesAgo(c.created),
                last_used_at: c.used === undefined ? null : minutesAgo(c.used), username: c.username || null, avatar: who ? face(who) : null }
        }),
        connector: {
            connect: s.connections.connect,
            spaces: SPACES.map(function (p) { return { space: p.slug, name: p.name, slug: p.slug } }),
            connections: s.connections.rows.map(function (c) {
                return { id: c.id, kind: c.kind, client: c.client, via: c.via, started_at: minutesAgo(c.started), last_used_at: maybeAgo(c.used), until: minutesAgo(c.started - 90 * 1440), ended_at: maybeAgo(c.ended),
                    spaces: c.spaces.map(function (p) {
                        var at = SPACES.filter(function (x) { return x.slug === p.space })[0]
                        return { space: p.space, name: at.name, slug: p.space, added_at: minutesAgo(p.added), ended_at: null }
                    }) }
            })
        },
        connected: s.connections.spaces.reduce(function (all, held) {
            all[held.space] = { everyone: true, connect: s.connections.connect, connections: held.rows.map(function (c) {
                var who = person(c.username)
                var at = maybeAgo
                return { shared: true, id: c.id, client: c.client, via: c.via, person: { name: who ? who.name : c.username, username: c.username }, yours: c.username === s.me,
                    started_at: minutesAgo(c.started), last_used_at: at(c.used), ended_at: at(c.ended) }
            }) }
            return all
        }, {}),
        nextCode: s.codes.reduce(function (n, c) { return Math.max(n, c.id + 1) }, 1),
        agentLog: s.agent_log.map(function (e) {
            var out = { at: minutesAgo(e.ago), what: e.what, space: e.space, key: e.key, text: e.text }
            if (e.reason)
                out.reason = e.reason
            if (e.by)
                out.by = e.by
            if (e.agent)
                out.agent = e.agent
            return out
        }),
        queue: [],
        nextId: 500,
        settings: { theme: "system", notifications: true }
    }
}

function nextKey(cards, space, prefix) {
    var top = 0
    for (var i = 0; i < cards.length; ++i)
        if (cards[i].space === space && cards[i].key.indexOf("GEN-") !== 0)
            top = Math.max(top, number(cards[i].key))
    return prefix + "-" + (top + 1)
}
