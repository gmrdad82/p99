import QtQuick
import "FixtureData.js" as Fx
import "Agents.js" as Agents
import "Markdown.js" as Md

QtObject {
    id: fx

    readonly property string kind: "fixture"
    property var state: fresh(0)
    property var kept: null
    readonly property bool sampling: kept !== null
    readonly property string noInvite: "Sample data sends no invites. Leave it to invite people to your own space."
    readonly property string noSignIn: "Leave the sample data first, then sign in or join your own space."
    readonly property string desktopFirst: "Set up P99 on your computer first, then sign in here."
    property bool companion: false
    readonly property string noSpace: "Sample data has no Cloudflare account. Leave it to create your own space."
    property bool busy: false
    property bool offline: false
    property var filesAsked: []
    property var framesGiven: []
    property bool filesBroken: false
    property int synced: 0
    property bool resting: false
    readonly property string pause: "This space reached its Cloudflare daily limit. It comes back at the daily reset, or once the Cloudflare plan is upgraded. Your cards are safe."
    property bool door: false
    property var outbox: []
    property string lastView: ""
    property string newer: ""
    property string stagedNow: ""
    property bool restarted: false
    property bool commandOffer: false
    property string commandMode: ""
    property bool commandRefreshed: false
    property bool pathless: false
    property var held: []
    property var withheld: []
    property var unread: []
    property var asked: []
    property bool instant: false
    property var thin: []
    property var coming: []

    signal answered(int id, bool ok, string json)
    signal happened(string json)

    function commandState() {
        const app = "5.0.5"
        const agents = skill => [{ name: "Claude Code", via: "claude", skill: "installed" }, { name: "Codex", via: "codex", skill: skill }]
        const base = { agents: agents("installed"), app: app, path: "/home/ada/.local/bin/p99", installed: true, version: app, older: false, newer: false, skill: "installed", other: null, fix_command: false, fix_skill: false, action: "", offer: false, refresh: false, toast: "", linked: true }
        switch (commandMode) {
        case "missing":
            return Object.assign(base, { installed: false, version: null, skill: "missing", fix_command: true, fix_skill: true, action: "install", offer: commandOffer, linked: false, said: "p99 and its skill aren't installed" })
        case "older":
            return Object.assign(base, { version: "4.0.99", older: true, skill: "outdated", fix_command: true, fix_skill: true, action: "update", refresh: true, linked: false, said: "p99 4.0.99 is older than this app", toast: "p99 4.0.99 and its skill were updated to " + app })
        case "stale":
            return Object.assign(base, { version: "4.0.99", older: true, fix_command: true, action: "update", offer: commandOffer, linked: false, said: "p99 4.0.99 is older than this app" })
        case "skill":
            return Object.assign(base, { skill: "missing", fix_skill: true, action: "update", said: "p99 " + app + " is installed, without its skill" })
        case "codex":
            return Object.assign(base, { agents: agents("missing"), skill: "outdated", fix_skill: true, action: "update", said: "p99 " + app + " is installed; its skill needs an update for Codex" })
        case "hand":
            return Object.assign(base, { installed: false, version: null, fix_command: true, action: "install", linked: false, other: { path: "/usr/local/bin/p99", version: "4.0.99" }, said: "p99 isn't installed. Your PATH also has p99 4.0.99 at /usr/local/bin/p99, installed by hand, which is left as it is; this app installs its own at ~/.local/bin/p99" })
        default:
            return Object.assign(base, { said: "p99 " + app + " and its skill are installed for Claude Code and Codex" })
        }
    }

    function setup(options) {
        const o = options || {}
        kept = null
        busy = !!o.busy
        state = fresh(o.cards || 0)
        door = !!o.door
        state.invites = o.invites ? [{ handle: "orchard", name: "Orchard Books", address: "https://99.orchard.example/_p99/" }] : []
        state.shared = o.shared || ""
        state.linked = o.linked ? String(o.linked).split(",") : []
        state.unlisted = []
        state.forgot = []
        state.capped = !!o.capped
        state.longer = !!o.longer
        const ago = hours => Fx.minutesAgo(hours * 60)
        state.signIns = [
            { id: "a1", device: "P99 on Linux", at: ago(700), seen_at: ago(0), expires_at: ago(-700), current: true },
            { id: "b2", device: "P99 on an iPhone or iPad", at: ago(500), seen_at: ago(3), expires_at: ago(-600), current: false },
            { id: "c3", device: "Chrome on Windows", at: ago(900), seen_at: ago(200), expires_at: ago(-200), current: false },
            { id: "d4", device: null, at: ago(650), seen_at: null, expires_at: ago(-100), current: false }
        ]
        if (door) {
            state.signedIn = ""
            state.joined = []
        } else {
            state.joined = state.spaces.map(s => s.slug)
        }
        if (o.spaces > state.spaces.length && !door) {
            const more = [["harbor", "Harbor Lab", 5], ["moss", "Moss Office", 2], ["pine", "Pine Club", 9], ["quarry", "Quarry Works", 1], ["willow", "Willow Desk", 10]]
            for (const m of more.slice(0, Number(o.spaces) - state.spaces.length))
                state.spaces.push({ slug: m[0], name: m[1], tint: m[2], me: state.spaces[0].me })
            state.joined = state.spaces.map(s => s.slug)
        }
        if (o.spaces)
            state.joined = state.joined.slice(0, Number(o.spaces))
        if (o.projects > 0) {
            const words = ["Atlas", "Beacon", "Cedar", "Delta", "Ember", "Falcon", "Garnet", "Harbor", "Iris", "Juno", "Kestrel", "Lumen", "Meadow", "Nimbus", "Orchid", "Pebble", "Quill", "Raven", "Sierra", "Tundra", "Umber", "Violet", "Willow", "Yarrow"]
            for (let i = 0; i < Number(o.projects); ++i)
                state.projects.push({ space: "juniper", name: words[i % words.length] + (i >= words.length ? " " + (Math.floor(i / words.length) + 1) : ""), tint: (i + 5) % 16, archived: false, quiet: false })
        }
        if (o.empty) {
            const gone = String(o.empty).split(",")
            state.cards = state.cards.filter(c => gone.indexOf(c.lane) < 0)
        }
        if (o.unshared)
            state.signedIn = ""
        if (o.theme)
            state.settings.theme = o.theme
        if (o.font)
            state.settings.font = o.font
        if (o.code)
            state.settings.code_font = o.code
        if (o.rail)
            state.settings.rail = o.rail
        if (o.look) {
            delete state.settings.theme
            state.settings.look = o.look
        }
        if (o.settled)
            Fx.settle(state, o.settled)
        if (o.pictured)
            Fx.pictured(state, o.pictured)
        lastView = o.last || ""
        instant = !!o.instant
        unread = o.cold ? state.spaces.map(s => s.slug) : []
        thin = o.thin ? [o.thin] : []
        arrival.interval = o.arrive || 1
        arrival.running = o.arrive > 0
        asked = []
        const role = o.viewer ? "viewer" : o.role || ""
        if (role)
            state.people = state.people.map(p => p.username === "mira" ? Object.assign({}, p, { role: role }) : p)
        newer = o.newer || ""
        stagedNow = ""
        commandMode = o.command === "1" || o.command === "path" ? "missing" : (o.command || "current")
        commandOffer = commandMode === "missing" || commandMode === "stale"
        commandRefreshed = false
        pathless = o.command === "path"
        restarted = false
        offline = !!o.offline
        state.profileRead = !!o.kept
        if (o.kept)
            state.profile = Object.assign(profileView(), { avatar: avatar("mira"), sort_spaces: "manual", sort_projects: "smart" })
        if (o.colours)
            state.profile = Object.assign(profileView(), { space_colours: o.colours })
        resting = !!o.paused
        outbox = []
    }

    function fresh(extra) {
        Fx.load(Qt.resolvedUrl("FixtureData.js").toString().replace(/FixtureData\.js$/, ""), busy)
        const s = Fx.seed(extra)
        s.joined = s.spaces.map(x => x.slug)
        return s
    }

    function sample(what) {
        switch (what) {
        case "demo":
            return { on: sampling, said: Fx.SAID }
        case "demoStart":
            if (!sampling)
                kept = { state: state, outbox: outbox, offline: offline, resting: resting, lastView: lastView }
            state = fresh(0)
            outbox = []
            offline = false
            resting = false
            return { on: true, said: Fx.SAID }
        case "demoReset":
            if (!sampling)
                fail("Refused", "The sample data isn't open.")
            state = fresh(0)
            for (const s of state.spaces)
                emit({ event: "board-changed", space: s.slug })
            return null
        case "demoLeave":
            if (sampling) {
                state = kept.state
                outbox = kept.outbox
                offline = kept.offline
                resting = kept.resting
                lastView = kept.lastView
                kept = null
            }
            return { on: false }
        case "invite":
        case "relinkCode":
            if (sampling)
                fail("Refused", noInvite)
            break
        case "askCode":
        case "signIn":
        case "join":
        case "joinDoor":
        case "acceptInvite":
        case "declineInvite":
        case "forgetSpace":
        case "relink":
        case "signOut":
            if (sampling)
                fail("Refused", noSignIn)
            break
        case "createSpace":
        case "installCommand":
        case "restartToUpdate":
            if (sampling)
                fail("Refused", noSpace)
            break
        }
        return undefined
    }

    function keepView(link) {
        if (!sampling)
            lastView = link
    }

    function reply(id, ok, value) {
        const text = JSON.stringify(value === undefined ? null : value)
        Qt.callLater(() => { if (fx) fx.answered(id, ok, text) })
    }

    function emit(e) {
        const text = JSON.stringify(e)
        Qt.callLater(() => { if (fx) fx.happened(text) })
    }

    function localLink(link) {
        const told = state.localLinks || {}
        state.localAsked = (state.localAsked || []).concat([link])
        return told[link] || link
    }

    function atOnce(what, json, warm) {
        if (!instant || held.indexOf(what) >= 0)
            return ""
        asked.push({ what: what, json: json, now: true })
        try {
            const out = run(what, JSON.parse(json))
            return JSON.stringify(out === undefined ? null : out)
        } catch (err) {
            return ""
        }
    }

    property Timer arrival: Timer { onTriggered: fx.state.spaces.forEach(s => fx.firstRead(s.slug)) }

    function firstRead(slug) {
        unread = unread.filter(s => s !== slug)
        emit({ event: "board-changed", space: slug })
        emit({ event: "sync", space: slug, state: "live" })
        emit({ event: "waiting-changed", space: slug })
    }

    function call(id, what, json) {
        asked.push({ what: what, json: json, now: false })
        if (held.indexOf(what) >= 0) {
            withheld = withheld.concat([{ id: id, what: what, json: json }])
            return
        }
        const a = json.length ? JSON.parse(json) : {}
        let out
        try {
            out = sample(what)
            if (out === undefined)
                out = run(what, a)
        } catch (err) {
            reply(id, false, err && err.kind ? err : { kind: "Invalid", message: String(err) })
            return
        }
        reply(id, true, out)
    }

    function dropShared(is, space) {
        for (const c of state.connector.connections)
            if (is(c) && !c.ended_at)
                c.spaces = space.length ? c.spaces.filter(s => s.space !== space) : []
        state.connector.connections = state.connector.connections.filter(c => c.ended_at || c.spaces.length)
    }

    function release() {
        const late = withheld
        held = []
        withheld = []
        for (const c of late)
            call(c.id, c.what, c.json)
    }

    function myRole() {
        const me = state.people.find(p => p.username === "mira")
        return me ? me.role : ""
    }

    function fail(kind, message) {
        throw { kind: kind, message: message }
    }

    function nowMs() {
        return Date.parse(Fx.NOW)
    }

    function stamp() {
        return Fx.NOW
    }

    function avatar(username) {
        const p = Fx.person(username)
        return p ? Fx.face(p) : null
    }

    function personOf(username, agent, via) {
        const p = Fx.person(username)
        return p ? { username: p.username, name: p.name, avatar: avatar(p.username), agent: !!agent, via: via || "" } : { username: null, name: "Someone", avatar: null, agent: !!agent, via: via || "" }
    }

    function project(spaceSlug, name) {
        return state.projects.find(p => p.space === spaceSlug && p.name === name) || null
    }

    function tookPart(c) {
        const did = p => ({ at: p.at, username: p.who, name: (Fx.person(p.who) || { name: p.who }).name, agent: !!p.agent, via: p.via || "", what: p.what || "" })
        const rest = (c.people || []).concat(c.comments || [], c.events || [], [{ who: c.reporter, at: c.created, agent: c.agent, via: c.via }])
        rest.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
        const seen = {}
        return (c.last ? [c.last] : []).concat(rest).map(did).filter(p => {
            const id = p.username + "/" + (p.agent ? Agents.agentOf(p.via).id : "")
            return seen[id] ? false : (seen[id] = true)
        })
    }

    function summary(c) {
        const p = project(c.space, c.project)
        const people = tookPart(c)
        return {
            space: c.space, key: c.key, kind: c.kind, title: c.title, lane: c.lane, project: c.project,
            tint: p ? p.tint : null, assignee: c.assignee || null, assignee_avatar: c.assignee ? avatar(c.assignee) : null,
            due: c.due || null, overdue: !!c.due && c.due < Fx.TODAY && c.lane !== "done", mark: c.mark || null,
            last: people[0], people: people, comments: c.commentCount === undefined ? c.comments.length : c.commentCount,
            queued: !!c.queued,
            handling: Fx.HANDLING[c.key] || null, turn: turnOf(c)
        }
    }

    function turnOf(c) {
        const t = (c.turns || []).filter(t => t.mine && t.kind !== "agreed" && !(t.kind === "no" && t.from) && ["waiting", "sent", "taken"].indexOf(t.state) >= 0).pop()
        return t ? { kind: t.kind, from: t.from, to: t.to, state: t.state, unseen_at: t.unseen_at } : null
    }

    function joined(slug) {
        return (state.joined || []).indexOf(slug) >= 0
    }

    function colourOf(s) {
        const kept = profileView().space_colours || {}
        return kept[s.slug] === undefined ? s.tint : kept[s.slug]
    }

    function profileView() {
        return state.profile || { space: "juniper", email: Fx.EMAIL, name: "Mira Okafor", username: "mira", avatar: null, sort_spaces: "manual", sort_projects: "manual", space_order: [], space_colours: {} }
    }

    function find(ref) {
        const c = state.cards.find(x => x.space === ref.space && x.key === ref.key)
        if (!c)
            fail("NoCard", "There is no card " + ref.key + " in that space.")
        return c
    }

    function touched(c, what) {
        c.people = (c.last ? [c.last] : []).concat(c.people || [])
        c.last = { who: "mira", at: stamp(), agent: false, what: what }
        if (offline) {
            c.queued = true
            outbox.push({ n: outbox.length + 1, space: c.space, key: c.key, what: what + " " + c.key, at: stamp(), held: null })
            emit({ event: "queue", count: outbox.length })
        }
        emit({ event: "board-changed", space: c.space })
        emit({ event: "card-changed", space: c.space, key: c.key })
    }

    function setOffline(on) {
        offline = on
        for (const s of state.spaces)
            emit({ event: "sync", space: s.slug, state: on ? { offline: { reason: "No network: changes wait here and go out when it is back.", back_at: null } } : "live" })
        if (!on && outbox.length) {
            outbox = []
            for (const c of state.cards)
                c.queued = false
            emit({ event: "queue", count: 0 })
            for (const s of state.spaces)
                emit({ event: "board-changed", space: s.slug })
        }
    }

    function syncOf() {
        if (resting)
            return { offline: { reason: pause, back_at: "2026-12-21T00:00:00Z" } }
        return offline ? { offline: { reason: "No network: changes wait here and go out when it is back.", back_at: null } } : "live"
    }

    function setPaused(on) {
        resting = on
        for (const s of state.spaces)
            emit({ event: "sync", space: s.slug, state: syncOf() })
    }

    function announceUpdate(version, staged) {
        newer = version
        stagedNow = staged ? version : ""
        emit({ event: staged ? "update-staged" : "update-available", version: version })
    }

    property var onDisk: null
    property bool replacedExe: false
    property string restartedView: ""

    function installOnDisk(version, build, replaced) {
        onDisk = version ? { version: version, build: build || null } : null
        replacedExe = !!replaced
    }

    function failUpdate(reason) {
        emit({ event: "update-failed", why: reason })
    }

    property var taken: []

    function unnotify(space, key) {
        taken = taken.concat([space + "/" + key])
    }

    function sendNotice(spaceSlug, key, kind, text) {
        const c = state.cards.find(x => x.space === spaceSlug && x.key === key)
        emit({ event: "notice", space: spaceSlug, key: key, kind: kind, title: c ? c.title : key, text: text })
    }

    function run(what, a) {
        switch (what) {
        case "settings":
            return state.settings
        case "setSettings":
            state.settings = a.settings
            return null
        case "signedIn":
            return state.signedIn || null
        case "me":
            return state.spaces.filter(s => joined(s.slug)).map(s => ({ space: s.slug, username: profileView().username, name: profileView().name, email: Fx.EMAIL, avatar: avatar("mira") }))
        case "spaces":
            return state.spaces.filter(s => joined(s.slug)).map(s => ({ slug: s.slug, name: s.name, tint: colourOf(s), me: s.me, sync: syncOf(), read_at: unread.indexOf(s.slug) >= 0 ? null : stamp(), board: s.board || null, icon: s.icon || null }))
        case "projects":
            if (unread.indexOf(a.space) >= 0)
                return []
            return state.projects.filter(p => p.space === a.space).map(p => ({
                name: p.name, tint: p.tint, archived: !!p.archived, icon: p.icon || null,
                cards: state.cards.filter(c => c.space === a.space && c.project === p.name && c.lane !== "done").length
            }))
        case "board": {
            const q = a
            const lanes = Fx.LANES.map((lane, i) => ({ lane: lane, label: Fx.LABELS[i], cards: [] }))
            const visible = c => {
                if (c.space !== q.space || unread.indexOf(q.space) >= 0)
                    return false
                const p = project(c.space, c.project)
                if (q.projects.length) {
                    if (q.projects.indexOf(c.project) < 0)
                        return false
                } else if (p && p.archived) {
                    return false
                }
                if (q.kinds.length && q.kinds.indexOf(c.kind) < 0)
                    return false
                if (q.marks.length && q.marks.indexOf(c.mark || "none") < 0)
                    return false
                if (q.assignee && c.assignee !== q.assignee)
                    return false
                return true
            }
            const list = state.cards.filter(visible).sort((x, y) => x.rank - y.rank)
            for (const c of list)
                lanes[Fx.LANES.indexOf(c.lane)].cards.push(c)
            for (const lv of lanes) {
                lv.total = lv.cards.length
                if (lv.lane === "done" && q.done !== undefined && q.done !== null)
                    lv.cards = lv.cards.slice(0, q.done)
                lv.cards = lv.cards.map(summary)
            }
            return { space: q.space, lanes: lanes, read_at: unread.indexOf(q.space) >= 0 ? null : stamp(), stale: false }
        }
        case "boardAll": {
            const lanes = Fx.LANES.map((lane, i) => ({ lane: lane, label: Fx.LABELS[i], cards: [] }))
            const read = []
            let done = null
            for (const s of state.spaces.filter(x => joined(x.slug))) {
                const q = Object.assign({}, a, { space: s.slug })
                const b = run("board", q)
                const view = a.period ? run("done", q) : null
                if (view && !done)
                    done = { periods: view.periods, period: view.period }
                for (const lv of b.lanes) {
                    const cards = lv.lane === "done" && view ? view.cards : lv.cards
                    const into = lanes[Fx.LANES.indexOf(lv.lane)]
                    into.total = (into.total || 0) + (lv.lane === "done" && view ? view.period.count : lv.total)
                    lanes[Fx.LANES.indexOf(lv.lane)].cards = lanes[Fx.LANES.indexOf(lv.lane)].cards.concat(cards.map(c => Object.assign({}, c, { space: s.slug })))
                }
                read.push(s.slug)
            }
            const rank = {}
            for (const c of state.cards)
                rank[c.space + "/" + c.key] = c.rank
            for (const lv of lanes.slice(0, 5))
                lv.cards.sort((x, y) => rank[x.space + "/" + x.key] - rank[y.space + "/" + y.key])
            if (!a.period && a.done !== undefined && a.done !== null)
                lanes[5].cards = lanes[5].cards.slice(0, a.done)
            return { lanes: lanes, spaces: read, missed: [], unread: unread.slice(), done: done }
        }
        case "done": {
            const now = Date.parse(Fx.NOW)
            const today = Math.floor(now / 86400000)
            const day = new Date(now)
            const from = a.period === "this-year" ? Date.UTC(day.getUTCFullYear(), 0, 1) / 86400000 : a.period === "this-month" ? Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 1) / 86400000 : today - ((today + 3) % 7)
            const cards = state.cards.filter(c => c.space === a.space && c.lane === "done" && unread.indexOf(a.space) < 0
                && (!a.projects || !a.projects.length || a.projects.indexOf(c.project) >= 0)
                && (!a.assignee || c.assignee === a.assignee)
                && (!a.kinds || !a.kinds.length || a.kinds.indexOf(c.kind) >= 0)
                && (!a.marks || !a.marks.length || a.marks.indexOf(c.mark || "none") >= 0)
                && Math.floor(Date.parse(c.doneAt || c.created) / 86400000) >= from)
            const periods = ["this-week", "this-month", "this-year"].map(id => ({ id: id, label: id.replace(/-/g, " "), from: "", to: "", count: 0 }))
            return { space: a.space, label: "Done", total: cards.length, period: { id: a.period, label: a.period.replace(/-/g, " "), from: a.from || "", to: a.to || "", count: cards.length }, periods: periods, cards: cards.map(summary) }
        }
        case "cardMore": {
            const c = find(a)
            return { space: c.space, key: c.key, mark: c.mark ? { mark: c.mark, by: null, at: null, note: c.markNote || null, comment: null } : null,
                links: (c.links || []).map(l => ({ reference: l.reference, note: null, by: "mira", at: stamp() })), commits: c.commits || [], landings: c.landings || [], landing_branch: null,
                github: [], duplicate_of: c.duplicateOf || null, merged: [], fresh: true }
        }
        case "projectActivity": {
            const latest = {}
            const moved = {}
            const later = (x, y) => !x || (y && y > x) ? y : x
            for (const c of state.cards.filter(x => x.space === a.space)) {
                latest[c.project] = later(latest[c.project], c.created)
                if (c.last)
                    moved[c.project] = later(moved[c.project], c.last.at)
            }
            return state.projects.filter(p => p.space === a.space).map(p => ({ name: p.name, active_at: p.quiet ? moved[p.name] || "2026-10-01T09:00:00Z" : later(latest[p.name], moved[p.name]) || null, archived: !!p.archived }))
        }
        case "setProjectOrder": {
            const order = a.names
            state.projects.sort((x, y) => x.space !== a.space || y.space !== a.space ? 0 : order.indexOf(x.name) - order.indexOf(y.name))
            emit({ event: "board-changed", space: a.space })
            return null
        }
        case "addProject": {
            const role = myRole()
            if (role === "viewer")
                fail("Refused", "You can read cards and comment on them. Only an Editor or an Owner can change a card.")
            const name = String(a.project || "").trim()
            if (!name.length || name.length > 40)
                fail("Invalid", "A project name has 1 to 40 characters.")
            if (state.projects.some(p => p.space === a.space && p.name.toLowerCase() === name.toLowerCase()))
                fail("Invalid", "A project called " + name + " exists.")
            state.projects.push({ space: a.space, name: name, tint: state.projects.filter(p => p.space === a.space).length, archived: false, quiet: false })
            emit({ event: "board-changed", space: a.space })
            return name
        }
        case "archiveProject": {
            if (myRole() !== "owner")
                fail("Refused", "Only an Owner can do this.")
            const p = project(a.space, a.project)
            if (!p)
                fail("NotFound", "There is no project " + a.project + " in that space.")
            p.archived = a.archived
            emit({ event: "board-changed", space: a.space })
            return null
        }
        case "setIcon":
        case "clearIcon": {
            if (myRole() !== "owner")
                fail("Refused", "Only an Owner can do this.")
            const of = a.project ? project(a.space, a.project) : state.spaces.find(s => s.slug === a.space)
            if (!of)
                fail("NotFound", "There is no project " + a.project + " in that space.")
            of.icon = a.file || null
            emit({ event: "board-changed", space: a.space })
            emit({ event: "spaces-changed" })
            return null
        }
        case "profile":
            if (offline) {
                if (!state.profileRead)
                    fail("Offline", "Your profile couldn't be read: no network.")
                return Object.assign({}, profileView(), { fresh: false, read_at: Fx.NOW, note: "no network" })
            }
            state.profileRead = true
            return Object.assign({}, profileView(), { fresh: true, read_at: Fx.NOW, note: null })
        case "setProfile": {
            if (a.username !== null && a.username !== undefined && !/^[a-z0-9._-]{2,}$/.test(a.username))
                fail("Invalid", "A username is two or more letters, digits, dots, dashes or underscores.")
            state.profile = Object.assign(profileView(), { name: a.name || profileView().name, username: a.username || profileView().username })
            return profileView()
        }
        case "setPicture":
            state.profile = Object.assign(profileView(), { avatar: a.file })
            return profileView()
        case "clearPicture":
            state.profile = Object.assign(profileView(), { avatar: null })
            return profileView()
        case "setSorts":
            if (offline)
                fail("Offline", "Your profile couldn't be saved: no network.")
            const prefs = {}
            for (const k of ["sort_spaces", "sort_projects", "space_order"])
                if (a[k] !== null && a[k] !== undefined)
                    prefs[k] = a[k]
            state.profile = Object.assign(profileView(), prefs)
            if (state.profile.sort_spaces === "manual" && state.profile.space_order.length)
                state.spaces.sort((x, y) => state.profile.space_order.indexOf(x.slug) - state.profile.space_order.indexOf(y.slug))
            return profileView()
        case "relink": {
            const s = state.spaces.find(x => x.slug === a.space)
            if (!s)
                fail("NotFound", "There is no space " + a.space + " on this device.")
            if (String(a.code || "").trim().length < 6)
                fail("Invalid", "A P99 code is the long code from your invite.")
            return { slug: s.slug, name: s.name, tint: s.tint, me: s.me, sync: "live", read_at: stamp() }
        }
        case "cardLinks": {
            const out = []
            for (const written of a.written) {
                const link = Md.cardOf(written), parts = written.split("/")
                const named = link ? link.space : parts.length > 1 ? parts[0] : ""
                const key = link ? link.key : parts[parts.length - 1]
                const held = state.cards.filter(c => c.key === key && state.joined.indexOf(c.space) >= 0 && (!named || c.space === named))
                const own = held.find(c => c.space === a.space) || (held.length === 1 && (named || !link) ? held[0] : null)
                if (own)
                    out.push({ written: written, space: own.space, handle: own.space, key: own.key, title: own.title })
            }
            return out
        }
        case "card": {
            if (coming.indexOf(a.key) >= 0)
                fail("NoCard", "There is no card " + a.key + " in that space.")
            if (!state.cards.some(x => x.space === a.space && x.key === a.key))
                Qt.callLater(emit, { event: "card-missed", space: a.space, key: a.key, reason: "There is no card " + a.key + " in that space." })
            const c = find(a)
            if (thin.indexOf(c.key) >= 0)
                return { summary: summary(c), page: null, filed_by: null, assignee: c.assignee ? personOf(c.assignee, false) : null, body: "", body_html: "", comments: [], attachments: [], events: [], created_at: c.created, updated_at: stamp(), fresh: false, read: false }
            return {
                summary: summary(c), page: c.page || null,
                filed_by: personOf(c.reporter, c.agent, c.via), assignee: c.assignee ? personOf(c.assignee, false) : null,
                body: c.body, body_html: "", mark_note: c.markNote || null,
                comments: c.comments.map(m => ({ id: m.id, parent: m.parent, author: personOf(m.who, m.agent, m.via), body: m.body, body_html: "", created_at: m.at, reactions: m.reactions, attachments: m.attachments, revision: 1, to: m.to || null, voice: m.voice || null })),
                turns: c.turns || [], talk: c.talk || null, answer_to: c.answerTo ? { comment: c.answerTo.comment, author: personOf(c.answerTo.who, false), at: c.answerTo.at } : null,
                attachments: c.attachments.map(x => ({ id: x.id, name: x.name, content_type: x.content_type, bytes: x.bytes, role: x.role, comment: x.comment, created_at: x.created_at, path: x.away ? null : Fx.file(x.file), frame: x.frame, seconds: x.seconds || null, frame_path: x.away || !x.frame ? null : Fx.file(x.still) })),
                events: c.events.map(e => ({ kind: e.kind, actor: personOf(e.who, e.agent, e.via), at: e.at, said: e.said, detail: {} })),
                created_at: c.created, updated_at: stamp(), fresh: true
            }
        }
        case "waitingUnread":
            return unread
        case "waiting": {
            const others = c => (c.assignee || c.reporter) !== profileView().username
            const over = (w, c) => w.dismissed || w.reason === "check" && (c.lane !== "validating" || !!c.mark || others(c)) || w.reason === "due" && (!c.due || c.lane === "done" || others(c))
            const known = {}
            for (const w of state.waiting)
                known[w.space + "/" + w.key] = true
            const due = state.cards.filter(c => c.due && c.lane !== "done" && !others(c) && !known[c.space + "/" + c.key] && !(project(c.space, c.project) || {}).archived)
                .map(c => ({ space: c.space, key: c.key, reason: "due" }))
            return state.waiting.concat(due).filter(w => joined(w.space) && unread.indexOf(w.space) < 0).map(w => {
                const c = state.cards.find(x => x.space === w.space && x.key === w.key)
                if (!c || over(w, c) && !w.pinnedAt)
                    return null
                return { card: summary(c), waits_at: w.at || null, reason: over(w, c) ? "pinned" : w.reason, ask: w.ask || null, settled: w.settled && c.talk ? c.talk : null, pinned: !!w.pinnedAt, pinned_at: w.pinnedAt || null }
            }).filter(x => x)
        }
        case "search": {
            const q = String(a.query || "").toLowerCase().trim()
            if (!q.length)
                return []
            return state.cards.filter(c => joined(c.space) && !(project(c.space, c.project) || {}).archived && (c.title.toLowerCase().indexOf(q) >= 0 || c.body.toLowerCase().indexOf(q) >= 0 || c.key.toLowerCase() === q
                || c.comments.some(m => m.body.toLowerCase().indexOf(q) >= 0))).slice(0, 200).map(summary)
        }
        case "people":
            return state.people.map(p => ({ username: p.username, name: p.name, avatar: avatar(p.username), role: p.role, projects: p.projects && p.projects[a.space] || null, roles: p.roles || [] })).filter(p => !p.projects || p.projects.length)
        case "queued":
            return outbox
        case "attachment": {
            const c = find(a.card)
            const x = c.attachments.find(y => y.id === Math.abs(a.id))
            filesAsked = filesAsked.concat([a.id])
            if (offline || filesBroken)
                fail("Offline", "This device is offline.")
            if (x)
                x.away = false
            return x ? Fx.file(a.id < 0 ? x.still : x.file) : null
        }
        case "giveFrame": {
            const c = find(a.card)
            framesGiven = framesGiven.concat([a.id])
            const x = c.attachments.find(y => y.id === a.id)
            Object.assign(x, { frame: true, seconds: 42, still: "checkout-frame.jpg" })
            emit({ event: "card-changed", space: c.space, key: c.key })
            return null
        }
        case "newCard": {
            if (!String(a.title || "").trim().length)
                fail("Invalid", "A card needs a title.")
            const prefix = { bug: "BUG", feature: "FTR", improvement: "IMP", question: "ASK", task: "TSK", video: "VID" }[a.kind] || "TSK"
            const key = Fx.nextKey(state.cards, a.space, prefix)
            const c = { space: a.space, key: key, kind: a.kind, lane: "new", project: a.project, title: a.title.trim(), assignee: "", due: "", mark: "", markNote: "",
                last: null, rank: -state.cards.length, created: stamp(), body: a.body || "", page: "", reporter: "mira", agent: false, via: "", comments: [], events: [], attachments: [], landings: [], queued: false }
            state.cards.push(c)
            touched(c, "filed this")
            return { space: a.space, key: key }
        }
        case "move": {
            const c = find(a.card)
            const beside = k => k ? state.cards.find(x => k.indexOf("/") > 0 ? x.space + "/" + x.key === k : x.space === c.space && x.key === k) : null
            const target = beside(a.to.before)
            const above = beside(a.to.after)
            c.lane = a.to.lane
            if (a.to.lane === "done")
                c.doneAt = stamp()
            if (a.to.mark) {
                c.mark = a.to.mark
                c.markNote = a.to.note || ""
            }
            if (target)
                c.rank = target.rank - 0.5
            else if (above)
                c.rank = above.rank + 0.5
            const all = state.cards.slice().sort((x, y) => x.rank - y.rank)
            all.forEach((x, i) => x.rank = i)
            c.events.push({ kind: "status", who: "mira", agent: false, at: stamp(), said: "moved it to " + Fx.LABELS[Fx.LANES.indexOf(c.lane)] })
            touched(c, "moved here")
            return null
        }
        case "comment": {
            const c = find(a.card)
            const heard = a.comment.voice ? { file: ++state.nextId + 1000, ms: 42000, alone: !String(a.comment.body || "").trim().length } : null
            if (!heard && !String(a.comment.body || "").trim().length)
                fail("Invalid", "A comment needs some words.")
            c.comments.push({ id: ++state.nextId, parent: a.comment.parent, who: "mira", agent: false, at: stamp(), body: heard && heard.alone ? "Voice note, 0:42" : a.comment.body, voice: heard, reactions: [], attachments: [] })
            if (heard)
                c.attachments.push({ id: heard.file, name: "voice.m4a", content_type: "audio/mp4", bytes: 168000, role: "file", comment: c.comments[c.comments.length - 1].id, created_at: stamp(), file: a.comment.voice })
            for (const f of a.comment.files || []) {
                const name = String(f).split(/[\\/]/).pop()
                const image = /\.(png|jpe?g|gif|webp)$/i.test(name)
                c.attachments.push({ id: ++state.nextId + 1000, name: name, content_type: image ? "image/png" : "application/octet-stream", bytes: 1024, role: "file", comment: c.comments[c.comments.length - 1].id, created_at: stamp(), file: String(f) })
            }
            touched(c, "commented")
            return null
        }
        case "react": {
            const c = find(a.card)
            const m = c.comments.find(x => x.id === a.comment)
            if (!m)
                fail("Invalid", "That comment is gone.")
            let r = m.reactions.find(x => x.emoji === a.emoji)
            if (!r && a.on) {
                r = { emoji: a.emoji, count: 0, mine: false, by: [], givers: [] }
                m.reactions.push(r)
            }
            if (r && r.mine !== a.on) {
                r.mine = a.on
                r.count += a.on ? 1 : -1
                r.by = a.on ? r.by.concat(["Mira Okafor"]) : r.by.filter(n => n !== "Mira Okafor")
                r.givers = a.on ? r.givers.concat([personOf("mira", false)]) : r.givers.filter(g => g.name !== "Mira Okafor")
            }
            m.reactions = m.reactions.filter(x => x.count > 0)
            touched(c, "reacted")
            return null
        }
        case "assign": {
            const c = find(a.card)
            c.assignee = a.username || ""
            c.events.push({ kind: "assignee", who: "mira", agent: false, at: stamp(), said: a.username ? "assigned it to " + a.username : "unassigned it" })
            touched(c, "assigned")
            return null
        }
        case "due": {
            const c = find(a.card)
            if (a.due && !/^\d{4}-\d{2}-\d{2}$/.test(a.due))
                fail("Invalid", "A due day is a day like 2026-12-24.")
            c.due = a.due || ""
            touched(c, "set the due day")
            return null
        }
        case "mark": {
            const c = find(a.card)
            c.mark = a.mark || ""
            c.markNote = a.note || ""
            touched(c, a.mark ? "marked it" : "cleared the mark")
            return null
        }
        case "edit": {
            const c = find(a.card)
            if (a.edit.title !== null) {
                if (!a.edit.title.trim().length)
                    fail("Invalid", "A card needs a title.")
                c.title = a.edit.title.trim()
            }
            if (a.edit.body !== null)
                c.body = a.edit.body
            if (a.edit.kind !== null)
                c.kind = a.edit.kind
            if (a.edit.project !== null)
                c.project = a.edit.project
            touched(c, "edited")
            return null
        }
        case "attach": {
            const c = find(a.card)
            for (const f of a.files) {
                const name = String(f).split(/[\\/]/).pop()
                const image = /\.(png|jpe?g|gif|webp)$/i.test(name)
                c.attachments.push({ id: ++state.nextId, name: name, content_type: image ? "image/png" : "application/octet-stream", bytes: 0, role: "file", comment: null, created_at: stamp(), file: "" })
            }
            touched(c, "attached files")
            return null
        }
        case "dismiss":
            if (!state.waiting.some(w => w.space === a.card.space && w.key === a.card.key))
                state.waiting.push({ space: a.card.space, key: a.card.key, reason: "due", ask: null, pinnedAt: null, dismissed: true })
            for (const w of state.waiting)
                if (w.space === a.card.space && w.key === a.card.key)
                    w.dismissed = true
            state.waiting = state.waiting.filter(w => !(w.space === a.card.space && w.key === a.card.key) || w.dismissed || w.pinnedAt)
            return null
        case "unheardAnswers":
            return state.unheard || []
        case "answerHeard":
            state.unheard = (state.unheard || []).filter(x => x.card.space !== a.card.space || x.card.key !== a.card.key)
            return null
        case "answerAsk": {
            state.unheard = (state.unheard || []).filter(x => x.card.space !== a.card.space || x.card.key !== a.card.key).concat([{ card: a.card, go: a.go, talkAt: a.talkAt || null, with: a.with || null }])
            if (offline)
                fail("Offline", "This device is offline.")
            const c = find(a.card)
            const w = state.waiting.find(x => x.space === a.card.space && x.key === a.card.key && x.reason === "ask")
            if (!w)
                fail("Invalid", "Nothing on this card waits for your answer.")
            if (a.talkAt && c.talk && c.talk.at !== a.talkAt)
                fail("Invalid", "What you read here changed meanwhile, so nothing was said: read the card again.")
            const said = (a.with ? "Go with " + Agents.agentOf(a.with).name + "." : a.go ? "Go." : "No.") + (a.note ? " " + a.note : "")
            c.comments.push({ id: ++state.nextId, parent: null, who: "mira", agent: false, at: stamp(), body: said, reactions: [], attachments: [] })
            touched(c, "commented")
            if (c.talk) {
                const turn = (kind, from, to) => ({ id: ++state.nextId, kind: kind, comment: c.talk.comment, revision: 1, from: from, to: to, state: "waiting", opened_at: stamp(), unseen_at: null, mine: true })
                if (a.with)
                    c.turns = c.turns.concat([c.talk.agent, c.talk.other].filter(x => x && x !== a.with).map(x => turn("no", a.with, x)))
                c.turns = c.turns.concat([turn(a.go ? "go" : "no", null, a.with || c.talk.agent)])
                c.talk = Object.assign({}, c.talk, { state: a.go ? "ended" : "talking", ask: null })
            }
            state.waiting = state.waiting.filter(x => x !== w || x.pinnedAt)
            w.reason = "pinned"
            w.ask = null
            state.unheard = state.unheard.filter(x => x.card.space !== a.card.space || x.card.key !== a.card.key)
            return null
        }
        case "undismiss":
            for (const w of state.waiting)
                if (w.space === a.card.space && w.key === a.card.key)
                    w.dismissed = false
            return null
        case "pin": {
            const w = state.waiting.find(x => x.space === a.card.space && x.key === a.card.key)
            if (a.on && !w)
                state.waiting.push({ space: a.card.space, key: a.card.key, reason: "pinned", ask: null, pinnedAt: stamp() + "#" + (++state.nextId), dismissed: false })
            else if (a.on && !w.pinnedAt)
                w.pinnedAt = stamp() + "#" + (++state.nextId)
            else if (!a.on && w) {
                w.pinnedAt = null
                if (w.reason === "pinned")
                    state.waiting = state.waiting.filter(x => x !== w)
            }
            return null
        }
        case "dropQueued":
            outbox = outbox.filter(w => w.n !== a.n)
            emit({ event: "queue", count: outbox.length })
            return null
        case "syncNow":
            synced++
            for (const s of state.spaces)
                emit({ event: "board-changed", space: s.slug })
            return null
        case "askCode":
            if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a.email || ""))
                fail("Invalid", "That is not an e-mail address.")
            return { capped: !!state.capped, longer: !!state.longer }
        case "doorSpaces":
            if (!state.signedIn)
                fail("Refused", "Sign in first.")
            state.doorReads = (state.doorReads || []).concat([a.calm === true ? "calm" : "asked"])
            return { spaces: state.spaces.filter(s => (state.unlisted || []).indexOf(s.slug) < 0).map(s => ({ slug: s.slug, name: s.name, address: "https://99." + s.slug + ".example/", joined: joined(s.slug), handle: s.slug, linked: (state.linked || []).indexOf(s.slug) >= 0 })), invites: (state.invites || []).slice() }
        case "forgetSpace":
            if (!joined(a.slug))
                return false
            state.joined = state.joined.filter(slug => slug !== a.slug)
            state.forgot = (state.forgot || []).concat([a.slug])
            return true
        case "acceptInvite":
        case "declineInvite": {
            if (!state.signedIn)
                fail("Refused", "Sign in first.")
            if (what === "declineInvite" && (state.linked || []).indexOf(a.handle) >= 0) {
                state.linked = state.linked.filter(h => h !== a.handle)
                state.unlisted = (state.unlisted || []).concat([a.handle])
                state.answered = (state.answered || []).concat([{ what: what, handle: a.handle }])
                return null
            }
            const invite = (state.invites || []).find(i => i.handle === a.handle)
            if (!invite)
                fail("Refused", "No invitation from that space waits for you.")
            state.invites = state.invites.filter(i => i.handle !== a.handle)
            state.answered = (state.answered || []).concat([{ what: what, handle: a.handle }])
            if (what === "declineInvite")
                return null
            state.spaces = state.spaces.concat([{ slug: invite.handle, name: invite.name, tint: 7, me: state.spaces[0].me }])
            state.linked = (state.linked || []).concat([invite.handle])
            return { slug: invite.handle, name: invite.name, address: "https://99." + invite.handle + ".example/", joined: false, handle: invite.handle, linked: true }
        }
        case "signIn":
            if (!/^(\d{6}|[0-9A-Za-z]{4}(-?[0-9A-Za-z]{4}){3})$/.test(a.code || "") || a.code === "000000")
                fail("Refused", "That code isn't the one we mailed. Codes are six digits.")
            if (companion && /newcomer/i.test(a.email || ""))
                fail("DesktopFirst", desktopFirst)
            state.signedIn = a.email
            return state.spaces.map(s => ({ slug: s.slug, name: s.name, address: "https://99." + s.slug + ".example/", joined: joined(s.slug) }))
        case "joinDoor":
            if (String(a.code || "").trim().length < 6)
                fail("Invalid", "Paste the P99 code from your invite to that space.")
            if (companion && /newcomer/i.test(a.code))
                fail("DesktopFirst", desktopFirst)
            if (/pause/i.test(a.code))
                fail("Paused", pause)
            if (!joined(a.slug))
                state.joined.push(a.slug)
            emit({ event: "board-changed", space: a.slug })
            return state.spaces.find(s => s.slug === a.slug)
        case "join": {
            const code = String(a.code || "").trim()
            if (code.length < 6)
                fail("Invalid", "A P99 code is the long code from your invite.")
            if (/totp/i.test(code) && !a.totp)
                fail("NeedsTotp", "This code also asks for the six digits from your authenticator.")
            if (companion && /newcomer/i.test(code))
                fail("DesktopFirst", desktopFirst)
            if (/pause/i.test(code))
                fail("Paused", pause)
            const link = /^(https?:\/\/[^\/#?\s]+)[^#]*#p99=/i.exec(code)
            const address = String(a.address || "").trim() || (link && link[1].indexOf("p99.pitomd.com") < 0 ? link[1] : "")
            if (address.length) {
                const host = address.replace(/^https?:\/\//i, "").split(/[\/#?]/)[0].toLowerCase()
                if (!/^[a-z0-9.-]+\.[a-z]{2,}(:\d+)?$/.test(host))
                    fail("Invalid", "enter the space's address, such as p99.example.com, or paste the invite link that carries it")
                const left = state.spaces.find(x => host === "99." + x.slug + ".example")
                if (left) {
                    if (!joined(left.slug))
                        state.joined.push(left.slug)
                    if ((state.unlisted || []).indexOf(left.slug) >= 0) {
                        state.unlisted = state.unlisted.filter(h => h !== left.slug)
                        state.linked = (state.linked || []).concat([left.slug])
                        state.answered = (state.answered || []).concat([{ what: "acceptJoined", handle: left.slug }])
                        emit({ event: "spaces-changed" })
                    }
                    state.directJoins = (state.directJoins || []).concat([{ address: host, code: code }])
                    return { slug: left.slug, name: left.name, tint: left.tint, me: left.me, sync: "live", read_at: stamp() }
                }
                let d = state.spaces.find(x => x.slug === "harbor")
                if (!d) {
                    d = { slug: "harbor", name: "Harbor Bikes", tint: 2, me: "mira" }
                    state.spaces.push(d)
                }
                d.board = "https://" + host + "/_p99"
                if (!joined(d.slug))
                    state.joined.push(d.slug)
                state.directJoins = (state.directJoins || []).concat([{ address: host, code: code }])
                return { slug: d.slug, name: d.name, tint: d.tint, me: d.me, sync: "live", read_at: stamp(), board: d.board }
            }
            const s = /studio/i.test(code) ? state.spaces[1] : state.spaces[0]
            if (!joined(s.slug))
                state.joined.push(s.slug)
            return { slug: s.slug, name: s.name, tint: s.tint, me: s.me, sync: "live", read_at: stamp() }
        }
        case "pushToken":
            state.pushTokens = (state.pushTokens || []).concat([{ token: a.token, environment: a.environment, name: a.name }])
            return []
        case "pushProof":
            state.pushProofs = (state.pushProofs || []).concat([a.challenge])
            return (state.pushTokens || []).length > 0
        case "signIns":
        case "endSignIn": {
            if (offline)
                fail("Offline", "P99 is offline, so nothing can be sent. Try again when you are back online.")
            if (!state.signedIn)
                fail("Refused", "sign in again")
            const rows = state.signIns || []
            if (what === "signIns")
                return rows.slice()
            const gone = rows.filter(s => a.id ? s.id === a.id : !s.current)
            if (!gone.length && a.id)
                fail("Refused", "that sign-in has already ended")
            state.signIns = rows.filter(s => gone.indexOf(s) < 0)
            return gone.length
        }
        case "signOut":
            state.signedIn = ""
            state.pushTokens = []
            state.pushProofs = []
            return null
        case "merge": {
            const c = find(a.card)
            const other = state.cards.find(x => x.space === c.space && x.key === a.into)
            if (!other)
                fail("NotFound", a.into + " isn't a card in this space.")
            c.duplicateOf = a.into
            c.lane = "done"
            emit({ event: "card-changed", space: c.space, key: c.key })
            emit({ event: "board-changed", space: c.space })
            return null
        }
        case "addLink": {
            const c = find(a.card)
            c.links = (c.links || []).concat([{ reference: a.reference }])
            emit({ event: "card-changed", space: c.space, key: c.key })
            return null
        }
        case "deleteCard": {
            const c = find(a.card)
            state.cards = state.cards.filter(x => x !== c)
            emit({ event: "board-changed", space: c.space })
            return null
        }
        case "commandState":
            return commandState()
        case "refreshCommand": {
            const before = commandState()
            if (!before.refresh)
                return before
            commandMode = "current"
            commandRefreshed = true
            return Object.assign(commandState(), { refreshed: true, toast: before.toast })
        }
        case "installCommand":
            commandMode = "current"
            commandOffer = false
            return Object.assign(commandState(), { add: pathless ? { file: "~/.zshrc", line: "export PATH=\"$HOME/.local/bin:$PATH\"" } : null })
        case "dismissCommand":
            commandOffer = false
            return null
        case "updateState":
            return { running: "5.0.0", available: newer.length && stagedNow !== newer ? newer : null, staged: stagedNow.length ? stagedNow : null, auto: state.settings.auto_update !== false }
        case "setAutoUpdate":
            state.settings.auto_update = !!a.on
            return null
        case "checkUpdate": {
            const auto = state.settings.auto_update !== false
            if (newer.length && auto) {
                stagedNow = newer
                emit({ event: "update-staged", version: newer })
            }
            else if (newer.length)
                emit({ event: "update-available", version: newer })
            return { running: "5.0.0", available: newer.length && !auto ? newer : null, staged: newer.length && auto ? newer : null, auto: auto }
        }
        case "agentActivity":
            return state.agentLog.slice().reverse()
        case "codes":
            if (offline)
                fail("Offline", "P99 is offline, so nothing can be sent. Try again when you are back online.")
            return state.codes
        case "connections":
        case "endConnection": {
            if (offline)
                fail("Offline", "P99 is offline, so nothing can be sent. Try again when you are back online.")
            const held = state.connected[a.space] || { everyone: true, connect: null, connections: [] }
            if (what === "connections")
                return held
            if (!held.connections.some(c => c.id === a.id && !c.ended_at))
                fail("Refused", "no such connection, or it has ended")
            const mine = held.connections.find(c => c.id === a.id && c.yours)
            held.connections = held.connections.filter(c => c.id !== a.id)
            if (mine)
                dropShared(c => c.client === mine.client, a.space)
            return null
        }
        case "sharedConnections":
        case "endSharedConnection":
        case "addToConnection":
        case "removeFromConnection": {
            if (offline)
                fail("Offline", "P99 is offline, so nothing can be sent. Try again when you are back online.")
            if (what === "sharedConnections")
                return state.signedIn.length ? state.connector : null
            const one = state.connector.connections.find(c => c.id === a.id && !c.ended_at)
            if (!one)
                fail("Refused", "no such connection, or it has ended")
            const space = a.space || a.handle || ""
            if (what === "addToConnection") {
                one.spaces = one.spaces.concat([Object.assign({ added_at: stamp(), ended_at: null }, state.connector.spaces.find(s => s.space === space))])
                const there = state.connected[space]
                there.connections = [{ id: there.connections.reduce((n, c) => Math.max(n, c.id), 0) + 1, client: one.client, via: one.via, person: { name: state.people.find(p => p.username === "mira").name, username: "mira" }, yours: true, started_at: stamp(), last_used_at: null, ended_at: null, shared: true }].concat(there.connections)
                return { id: a.id, space: space, added: true }
            }
            for (const slug in state.connected)
                if (what === "endSharedConnection" || slug === space)
                    state.connected[slug].connections = state.connected[slug].connections.filter(c => !(c.yours && c.client === one.client && !c.ended_at))
            dropShared(c => c.id === a.id, space)
            return what === "endSharedConnection" ? null : { id: a.id, space: space, ended: true, left: one.spaces.length }
        }
        case "invite": {
            const i = a.invite || {}
            if (!String(i.name || "").trim().length)
                fail("Invalid", "Enter the person's name.")
            if (!/^[^@\s]+@[^@\s]+$/.test(String(i.email || "").trim()))
                fail("Invalid", "That is not an e-mail address.")
            if (state.codes.some(c => c.email === i.email && c.state !== "revoked"))
                fail("Refused", i.email + " already has a code; link them again instead")
            const c = { id: state.nextCode++, name: i.name.trim(), email: i.email.trim(), role: i.role || "editor", state: "pending", projects: (i.projects || []).length ? i.projects : null, created_at: Fx.NOW, last_used_at: null, username: null, avatar: null }
            state.codes = [c].concat(state.codes)
            const mailed = a.space !== "studio"
            return { code: c, mailed: mailed, handover: mailed ? null : { why: "this space sends no mail, so hand the link over yourself", links: ["https://studio.example.com/?p99=fixture-link-" + c.id] } }
        }
        case "relinkCode": {
            const old = state.codes.find(c => c.id === a.id)
            if (!old)
                fail("Refused", "That invite is gone. It may have been removed.")
            const c = Object.assign({}, old, { id: state.nextCode++, state: old.state === "active" ? "active" : "pending", created_at: Fx.NOW })
            state.codes = [c].concat(state.codes.map(x => x === old ? Object.assign({}, x, { state: "revoked" }) : x))
            const mailed = a.space !== "studio"
            return { code: c, mailed: mailed, handover: mailed ? null : { why: "this space sends no mail, so hand the link over yourself", links: ["https://studio.example.com/?p99=fixture-link-" + c.id] } }
        }
        case "setCodeRole": {
            const c = state.codes.find(x => x.id === a.id)
            if (!c)
                fail("Refused", "That invite is gone. It may have been removed.")
            c.role = a.role
            if (c.username)
                state.people = state.people.map(p => p.username === c.username ? Object.assign({}, p, { role: a.role }) : p)
            emit({ event: "people-changed", space: a.space })
            return c
        }
        case "revokeCode": {
            const c = state.codes.find(x => x.id === a.id)
            if (!c)
                fail("Refused", "That invite is gone. It may have been removed.")
            c.state = "revoked"
            return c
        }
        case "deleteCode":
            if (!state.codes.some(x => x.id === a.id))
                fail("Refused", "That invite is gone. It may have been removed.")
            state.codes = state.codes.filter(x => x.id !== a.id)
            return null
        case "setupPerson":
            return { name: "Mira Okafor", email: "mira@example.com" }
        case "createSpace": {
            const token = String(a.token || "").trim()
            const slug = String(a.slug || "").trim()
            if (token === "bad-token")
                fail("BadToken", "Cloudflare doesn't know this token. Copy it again from the token page.")
            if (token === "short-token")
                fail("MissingPermission", "The token lacks Account › D1: Edit. Add it on Cloudflare's token page and paste the token again.")
            if (!String(a.person || "").trim().length || String(a.email || "").indexOf("@") < 1)
                fail("MissingAnswer", "Give your name and e-mail: you become the space's first Owner.")
            if (!/^[a-z0-9][a-z0-9-]{1,30}$/.test(slug))
                fail("Invalid", "A space's short name is 2 to 31 lowercase letters, digits or dashes.")
            if (state.spaces.some(s => s.slug === slug) || slug === "taken")
                fail("NameTaken", "Your Cloudflare account already has a space called " + slug + ". Pick another name.")
            for (const step of ["token", "account", "database", "migrations", "files", "worker", "sign-in"]) {
                if (step !== "account")
                    emit({ event: "setup-step", step: step, status: "working" })
                emit({ event: "setup-step", step: step, status: "done" })
            }
            const space = { slug: slug, name: String(a.name || slug).trim(), tint: 5 }
            state.spaces = state.spaces.concat([space])
            state.joined = (state.joined || []).concat([slug])
            state.createdToken = token.length
            const door = "https://p99.example.com"
            const shared = state.shared === "none" ? { state: "none", why: "this machine has no shared sign-in address ([door] address is none)" }
                : state.shared === "failed" ? { state: "failed", door: door, why: "the shared sign-in didn't answer" }
                : state.shared === "waiting" ? { state: "linked", handle: slug, door: door, accepted: false, next: ["p99 signin " + a.email, "p99 spaces accept " + slug] }
                : { state: "linked", handle: slug, door: door, accepted: true }
            return { slug: slug, name: space.name, shared_sign_in: shared }
        }
        case "installState": {
            const running = { version: "5.0.0", build: "f1x7ure00000.1766000000" }
            const disk = onDisk
            const stamp = s => s ? Number(String(s).split(".").pop()) : NaN
            let restart = replacedExe
            if (disk && disk.version !== running.version)
                restart = disk.version.localeCompare(running.version, undefined, { numeric: true }) > 0
            else if (disk && disk.build)
                restart = disk.build !== running.build && stamp(disk.build) > stamp(running.build)
            return { running: running, installed: disk, replaced: replacedExe, restart: restart }
        }
        case "updateNow":
            if (!newer.length)
                return { running: "5.0.0", available: null, staged: null, auto: state.settings.auto_update !== false }
            stagedNow = newer
            emit({ event: "update-staged", version: newer })
            return { running: "5.0.0", available: null, staged: newer, auto: state.settings.auto_update !== false }
        case "restartApp":
            restarted = true
            restartedView = a.view || ""
            return { restarting: true }
        case "restartToUpdate":
            if (!newer.length)
                fail("Invalid", "No update is staged.")
            restarted = true
            return null
        }
        fail("Invalid", "The fixture doesn't know " + what + ".")
    }
}
