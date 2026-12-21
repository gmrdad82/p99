import QtQuick
import "FixtureData.js" as Fx

QtObject {
    id: fx

    readonly property string kind: "fixture"
    property var state: fresh(0)
    property var kept: null
    readonly property bool sampling: kept !== null
    readonly property string noInvite: "Sample data sends no invites. Sign in to invite people to your own space."
    readonly property string noSignIn: "Leave the sample data first, then sign in or join your own space."
    readonly property string noSpace: "Sample data has no Cloudflare account. Leave it to create your own space."
    property bool offline: false
    property bool resting: false
    readonly property string pause: "This space reached its Cloudflare daily limit. It comes back at the daily reset, or once the Cloudflare plan is upgraded. Your cards are safe."
    property bool door: false
    property var outbox: []
    property string lastView: ""
    property string newer: ""
    property bool restarted: false
    property bool commandOffer: false
    property string commandMode: ""
    property bool commandRefreshed: false
    property bool pathless: false
    property var held: []
    property var withheld: []

    signal answered(int id, bool ok, string json)
    signal happened(string json)

    function commandState() {
        const app = "5.0.5"
        const base = { app: app, path: "/home/ada/.local/bin/p99", installed: true, version: app, older: false, newer: false, skill: "installed", other: null, fix_command: false, fix_skill: false, action: "", offer: false, refresh: false, toast: "", linked: true }
        switch (commandMode) {
        case "missing":
            return Object.assign(base, { installed: false, version: null, skill: "missing", fix_command: true, fix_skill: true, action: "install", offer: commandOffer, linked: false, said: "p99 and its skill are not installed" })
        case "older":
            return Object.assign(base, { version: "4.0.99", older: true, skill: "outdated", fix_command: true, fix_skill: true, action: "update", refresh: true, linked: false, said: "p99 4.0.99 is older than this app", toast: "p99 4.0.99 and its skill were updated to " + app })
        case "stale":
            return Object.assign(base, { version: "4.0.99", older: true, fix_command: true, action: "update", offer: commandOffer, linked: false, said: "p99 4.0.99 is older than this app" })
        case "skill":
            return Object.assign(base, { skill: "missing", fix_skill: true, action: "update", said: "p99 " + app + " is installed, without its skill" })
        case "hand":
            return Object.assign(base, { installed: false, version: null, fix_command: true, action: "install", linked: false, other: { path: "/usr/local/bin/p99", version: "4.0.99" }, said: "p99 is not installed. Your PATH also has p99 4.0.99 at /usr/local/bin/p99, installed by hand, which is left as it is; this app installs its own at ~/.local/bin/p99" })
        default:
            return Object.assign(base, { said: "p99 " + app + " and its skill are installed" })
        }
    }

    function setup(options) {
        const o = options || {}
        kept = null
        state = fresh(o.cards || 0)
        door = !!o.door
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
        if (o.theme)
            state.settings.theme = o.theme
        if (o.rail)
            state.settings.rail = o.rail
        if (o.look) {
            delete state.settings.theme
            state.settings.look = o.look
        }
        lastView = o.last || ""
        const role = o.viewer ? "viewer" : o.role || ""
        if (role)
            state.people = state.people.map(p => p.username === "mira" ? Object.assign({}, p, { role: role }) : p)
        newer = o.newer || ""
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
        Fx.load(Qt.resolvedUrl("FixtureData.js").toString().replace(/FixtureData\.js$/, ""))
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
                fail("Refused", "The sample data is not open.")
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

    function call(id, what, json) {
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

    function personOf(username, agent) {
        const p = Fx.person(username)
        return p ? { username: p.username, name: p.name, avatar: avatar(p.username), agent: !!agent } : { username: null, name: "Someone", avatar: null, agent: !!agent }
    }

    function project(spaceSlug, name) {
        return state.projects.find(p => p.space === spaceSlug && p.name === name) || null
    }

    function summary(c) {
        const p = project(c.space, c.project)
        return {
            space: c.space, key: c.key, kind: c.kind, title: c.title, lane: c.lane, project: c.project,
            tint: p ? p.tint : null, assignee: c.assignee || null, assignee_avatar: c.assignee ? avatar(c.assignee) : null,
            due: c.due || null, overdue: !!c.due && c.due < Fx.TODAY && c.lane !== "done", mark: c.mark || null,
            last: c.last ? { at: c.last.at, username: c.last.who, name: (Fx.person(c.last.who) || { name: c.last.who }).name, agent: c.last.agent, what: c.last.what } : null,
            queued: !!c.queued,
            handling: Fx.HANDLING[c.key] || null
        }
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

    function sendNotice(spaceSlug, key, kind, text) {
        const c = state.cards.find(x => x.space === spaceSlug && x.key === key)
        emit({ event: "notice", space: spaceSlug, key: key, kind: kind, title: c ? c.title : key, text: text })
    }

    readonly property var reasons: ["spam", "abuse", "other"]

    function blocked(username) {
        return !!username && (state.blocks || []).some(b => b.username === username)
    }

    function owner() {
        const role = myRole()
        if (role !== "owner" && role !== "manager")
            fail("Refused", "Only an Owner of this space can do this.")
    }

    function nameOf(slug) {
        const s = state.spaces.find(x => x.slug === slug)
        return s ? s.name : slug
    }

    function reportView(r) {
        const c = state.cards.find(x => x.space === r.space && x.key === r.key)
        const m = c && r.comment ? c.comments.find(x => x.id === r.comment) : null
        const writer = Fx.person(m ? m.who : c ? c.reporter : "")
        const by = Fx.person(r.by)
        return {
            id: r.id, space: r.space, key: r.key, title: c ? c.title : "", comment: r.comment || null,
            excerpt: m ? m.body.slice(0, 140) : null,
            author: writer ? { username: writer.username, name: writer.name } : null,
            reason: r.reason, note: r.note || "", at: r.at, state: r.state,
            by: by ? { username: by.username, name: by.name } : null
        }
    }

    function blockView(b) {
        const p = Fx.person(b.username)
        return { username: b.username, name: p ? p.name : b.username, avatar: avatar(b.username), spaces: (state.joined || []).slice(), at: b.at }
    }

    function blocksChanged() {
        for (const slug of state.joined || [])
            emit({ event: "board-changed", space: slug })
    }

    function someone(username) {
        const name = String(username || "").trim().replace(/^@/, "")
        if (name === "mira")
            fail("Invalid", "You can't block yourself.")
        const p = state.people.find(x => x.username === name)
        if (!p)
            fail("Invalid", "No one called " + name + " is in your spaces.")
        return p
    }

    function run(what, a) {
        switch (what) {
        case "report": {
            if (offline)
                fail("Offline", "Reporting needs a connection. Try again when you're online.")
            const r = a.report || {}
            if (reasons.indexOf(r.reason) < 0)
                fail("Invalid", "A report's reason is spam, abuse or other.")
            if (String(r.note || "").length > 500)
                fail("Invalid", "A note has at most 500 characters.")
            const c = find({ space: a.space, key: a.key })
            const comment = r.comment || null
            if (comment && !c.comments.some(m => m.id === comment))
                fail("Invalid", "That comment is gone.")
            let kept = state.reports.find(x => x.space === a.space && x.key === a.key && (x.comment || null) === comment && x.by === "mira" && x.state === "open")
            if (!kept) {
                kept = { id: state.reports.reduce((n, x) => Math.max(n, x.id), 0) + 1, space: a.space, key: a.key, comment: comment, reason: r.reason, note: String(r.note || ""), by: "mira", at: stamp(), state: "open" }
                state.reports.push(kept)
            }
            return { report: reportView(kept), said: "Thanks. The Owners of " + nameOf(a.space) + " will look at it. Only they see that it came from you." }
        }
        case "reports": {
            owner()
            if (offline)
                fail("Offline", "Reports need a connection. Try again when you're online.")
            const mine = state.reports.filter(x => x.space === a.space)
            const open = mine.filter(x => x.state === "open").sort((x, y) => y.id - x.id)
            const closed = a.all ? mine.filter(x => x.state !== "open").sort((x, y) => y.id - x.id).slice(0, 50) : []
            return open.concat(closed).map(reportView)
        }
        case "dismissReport": {
            owner()
            if (offline)
                fail("Offline", "Reports need a connection. Try again when you're online.")
            const r = state.reports.find(x => x.space === a.space && x.id === a.id)
            if (!r)
                fail("NotFound", "That report is gone.")
            r.state = "dismissed"
            return reportView(r)
        }
        case "deleteComment": {
            owner()
            if (offline)
                fail("Offline", "Deleting a comment needs a connection. Try again when you're online.")
            const c = find({ space: a.space, key: a.key })
            if (!c.comments.some(m => m.id === a.comment))
                fail("NotFound", "That comment is gone.")
            c.comments = c.comments.filter(m => m.id !== a.comment).map(m => m.parent === a.comment ? Object.assign({}, m, { parent: null }) : m)
            let closed = 0
            for (const r of state.reports)
                if (r.space === a.space && r.key === a.key && r.comment === a.comment && r.state === "open") {
                    r.state = "removed"
                    closed++
                }
            emit({ event: "board-changed", space: c.space })
            emit({ event: "card-changed", space: c.space, key: c.key })
            return { key: c.key, comment: a.comment, files: 0, reports: closed }
        }
        case "block": {
            const p = someone(a.username)
            if (offline)
                fail("Offline", "Blocking needs a connection. Try again when you're online.")
            let b = state.blocks.find(x => x.username === p.username)
            if (!b) {
                b = { username: p.username, at: stamp() }
                state.blocks.push(b)
                blocksChanged()
            }
            return blockView(b)
        }
        case "unblock": {
            const p = someone(a.username)
            if (offline)
                fail("Offline", "Blocking needs a connection. Try again when you're online.")
            const b = state.blocks.find(x => x.username === p.username) || { username: p.username, at: stamp() }
            if (state.blocks.indexOf(b) >= 0) {
                state.blocks = state.blocks.filter(x => x !== b)
                blocksChanged()
            }
            return blockView(b)
        }
        case "blocked":
            return state.blocks.map(blockView)
        case "deleteProfile": {
            if (sampling)
                return { email: "", left: [], kept: [], sample: true }
            if (!state.signedIn)
                fail("Refused", "You're not signed in by e-mail, so there is no shared profile to delete on this device. Sign in with your e-mail first.")
            if (offline)
                fail("Offline", "Deleting your profile needs a connection. Try again when you're online.")
            const email = state.signedIn
            const left = (state.joined || []).slice()
            state.signedIn = ""
            state.joined = []
            state.pushTokens = []
            state.profile = null
            state.profileDeleted = true
            return { email: email, left: left, kept: [], sample: false }
        }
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
            return state.spaces.filter(s => joined(s.slug)).map(s => ({ slug: s.slug, name: s.name, tint: colourOf(s), me: s.me, sync: syncOf(), read_at: stamp(), board: s.board || null }))
        case "projects":
            return state.projects.filter(p => p.space === a.space).map(p => ({
                name: p.name, tint: p.tint, archived: !!p.archived,
                cards: state.cards.filter(c => c.space === a.space && c.project === p.name && c.lane !== "done").length
            }))
        case "board": {
            const q = a
            const lanes = Fx.LANES.map((lane, i) => ({ lane: lane, label: Fx.LABELS[i], cards: [] }))
            const visible = c => {
                if (c.space !== q.space || blocked(c.reporter))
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
            return { space: q.space, lanes: lanes, read_at: stamp(), stale: false }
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
                    into.total = (into.total || 0) + (lv.lane === "done" && view ? view.cards.length : lv.total)
                    lanes[Fx.LANES.indexOf(lv.lane)].cards = lanes[Fx.LANES.indexOf(lv.lane)].cards.concat(cards.map(c => Object.assign({}, c, { space: s.slug })))
                }
                read.push(s.slug)
            }
            if (!a.period && a.done !== undefined && a.done !== null)
                lanes[5].cards = lanes[5].cards.slice(0, a.done)
            return { lanes: lanes, spaces: read, missed: [], done: done }
        }
        case "done": {
            const span = { "this-week": 7, "this-month": 31, "this-year": 366, "last-35-days": 35 }[a.period]
            const now = Date.parse(Fx.NOW)
            const cards = state.cards.filter(c => c.space === a.space && c.lane === "done"
                && (!a.projects || !a.projects.length || a.projects.indexOf(c.project) >= 0)
                && (!a.assignee || c.assignee === a.assignee)
                && (!span || now - Date.parse(c.created) <= span * 86400000)
                && (a.period !== "range" || (c.created.slice(0, 10) >= a.from && c.created.slice(0, 10) <= a.to)))
            const periods = ["this-week", "this-month", "this-year", "last-35-days"].map(id => ({ id: id, label: id.replace(/-/g, " "), from: "", to: "", count: 0 }))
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
        case "profile":
            if (offline) {
                if (!state.profileRead)
                    fail("Offline", "Your profile could not be read: no network.")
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
                fail("Offline", "Your profile could not be saved: no network.")
            const prefs = {}
            for (const k of ["sort_spaces", "sort_projects", "space_order"])
                if (a[k] !== null && a[k] !== undefined)
                    prefs[k] = a[k]
            state.profile = Object.assign(profileView(), prefs)
            if (state.profile.sort_spaces === "manual" && state.profile.space_order.length)
                state.spaces.sort((x, y) => state.profile.space_order.indexOf(x.slug) - state.profile.space_order.indexOf(y.slug))
            return profileView()
        case "dueList":
            return state.cards.filter(c => joined(c.space) && c.lane !== "done" && c.due).sort((x, y) => x.due < y.due ? -1 : 1).map(summary)
        case "relink": {
            const s = state.spaces.find(x => x.slug === a.space)
            if (!s)
                fail("NotFound", "There is no space " + a.space + " on this device.")
            if (String(a.code || "").trim().length < 6)
                fail("Invalid", "A P99 code is the long code from your invite.")
            return { slug: s.slug, name: s.name, tint: s.tint, me: s.me, sync: "live", read_at: stamp() }
        }
        case "card": {
            const c = find(a)
            return {
                summary: summary(c), page: c.page || null,
                filed_by: personOf(c.reporter, c.agent), assignee: c.assignee ? personOf(c.assignee, false) : null,
                body: c.body, body_html: "", mark_note: c.markNote || null,
                comments: c.comments.map(m => ({ id: m.id, parent: m.parent, author: personOf(m.who, m.agent), body: m.body, body_html: "", internal: m.internal, created_at: m.at, reactions: m.reactions, attachments: m.attachments, blocked: blocked(m.who) })),
                attachments: c.attachments.map(x => ({ id: x.id, name: x.name, content_type: x.content_type, bytes: x.bytes, role: x.role, comment: x.comment, created_at: x.created_at, path: Fx.file(x.file) })),
                events: c.events.map(e => ({ kind: e.kind, actor: personOf(e.who, e.agent), at: e.at, said: e.said, detail: {} })),
                created_at: c.created, updated_at: stamp(), fresh: true
            }
        }
        case "waiting": {
            const rank = w => w.pinnedAt ? 0 : w.reason === "ask" ? 1 : 2
            return state.waiting.filter(w => joined(w.space) && (!w.dismissed || w.pinnedAt)).map((w, at) => ({ w: w, at: at }))
                .sort((a, b) => rank(a.w) - rank(b.w) || String(a.w.pinnedAt || "").localeCompare(String(b.w.pinnedAt || "")) || a.at - b.at)
                .map(({ w }) => {
                    const c = state.cards.find(x => x.space === w.space && x.key === w.key)
                    return c && !blocked(c.reporter) ? { card: summary(c), reason: w.dismissed && w.pinnedAt ? "pinned" : w.reason, ask: w.ask || null, pinned: !!w.pinnedAt, pinned_at: w.pinnedAt || null } : null
                }).filter(x => x)
        }
        case "search": {
            const q = String(a.query || "").toLowerCase().trim()
            if (!q.length)
                return []
            return state.cards.filter(c => joined(c.space) && !blocked(c.reporter) && !(project(c.space, c.project) || {}).archived && (c.title.toLowerCase().indexOf(q) >= 0 || c.body.toLowerCase().indexOf(q) >= 0 || c.key.toLowerCase() === q
                || c.comments.some(m => m.body.toLowerCase().indexOf(q) >= 0))).slice(0, 200).map(summary)
        }
        case "people":
            return state.people.map(p => ({ username: p.username, name: p.name, avatar: avatar(p.username), role: p.role, projects: null }))
        case "queued":
            return outbox
        case "attachment": {
            const c = find(a.card)
            const x = c.attachments.find(y => y.id === a.id)
            return x ? Fx.file(x.file) : null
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
            const target = a.to.before ? state.cards.find(x => x.space === c.space && x.key === a.to.before) : null
            const above = a.to.after ? state.cards.find(x => x.space === c.space && x.key === a.to.after) : null
            c.lane = a.to.lane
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
            if (!String(a.comment.body || "").trim().length)
                fail("Invalid", "A comment needs some words.")
            c.comments.push({ id: ++state.nextId, parent: a.comment.parent, who: "mira", agent: false, at: stamp(), body: a.comment.body, internal: !!a.comment.internal, reactions: [], attachments: [] })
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
                r = { emoji: a.emoji, count: 0, mine: false, by: [] }
                m.reactions.push(r)
            }
            if (r && r.mine !== a.on) {
                r.mine = a.on
                r.count += a.on ? 1 : -1
                r.by = a.on ? r.by.concat(["Mira Okafor"]) : r.by.filter(n => n !== "Mira Okafor")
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
            for (const w of state.waiting)
                if (w.space === a.card.space && w.key === a.card.key)
                    w.dismissed = true
            state.waiting = state.waiting.filter(w => !(w.space === a.card.space && w.key === a.card.key) || w.dismissed || w.pinnedAt)
            return null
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
            for (const s of state.spaces)
                emit({ event: "board-changed", space: s.slug })
            return null
        case "askCode":
            if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a.email || ""))
                fail("Invalid", "That is not an e-mail address.")
            return null
        case "doorSpaces":
            if (!state.signedIn)
                fail("Refused", "Sign in first.")
            return state.spaces.map(s => ({ slug: s.slug, name: s.name, address: "https://99." + s.slug + ".example/", joined: joined(s.slug) }))
        case "signIn":
            if (!/^\d{6}$/.test(a.code || "") || a.code === "000000")
                fail("Refused", "That code is not the one we mailed. Codes are six digits.")
            state.signedIn = a.email
            return state.spaces.map(s => ({ slug: s.slug, name: s.name, address: "https://99." + s.slug + ".example/", joined: joined(s.slug) }))
        case "joinDoor":
            if (String(a.code || "").trim().length < 6)
                fail("Invalid", "Paste the P99 code from your invite to that space.")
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
            if (/pause/i.test(code))
                fail("Paused", pause)
            const link = /^(https?:\/\/[^\/#?\s]+)[^#]*#p99=/i.exec(code)
            const address = String(a.address || "").trim() || (link && link[1].indexOf("p99.pitomd.com") < 0 ? link[1] : "")
            if (address.length) {
                const host = address.replace(/^https?:\/\//i, "").split(/[\/#?]/)[0].toLowerCase()
                if (!/^[a-z0-9.-]+\.[a-z]{2,}(:\d+)?$/.test(host))
                    fail("Invalid", "enter the space's address, such as p99.example.com, or paste the invite link that carries it")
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
        case "signOut":
            state.signedIn = ""
            state.pushTokens = []
            return null
        case "merge": {
            const c = find(a.card)
            const other = state.cards.find(x => x.space === c.space && x.key === a.into)
            if (!other)
                fail("NotFound", a.into + " is not a card in this space.")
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
            return { running: "5.0.0", available: newer.length ? newer : null, staged: null, auto: state.settings.auto_update !== false }
        case "setAutoUpdate":
            state.settings.auto_update = !!a.on
            return null
        case "checkUpdate": {
            const auto = state.settings.auto_update !== false
            if (newer.length && auto)
                emit({ event: "update-staged", version: newer })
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
                fail("BadToken", "Cloudflare does not know this token. Copy it again from the token page.")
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
            return { slug: slug, name: space.name }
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
        fail("Invalid", "The fixture does not know " + what + ".")
    }
}
