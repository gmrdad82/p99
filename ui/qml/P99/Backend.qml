pragma Singleton
import QtQuick
import "Markdown.js" as Md
import "Agents.js" as Agents

QtObject {
    id: backend

    property QtObject impl: null
    property string mode: ""
    property bool ready: false
    property bool loading: false
    property string signedIn: ""
    property string signedWas: ""
    property string openRef: ""
    property bool renaming: false
    onSignedInChanged: {
        pickMe()
        if (demo || signedIn === signedWas)
            return
        const left = signedWas.length > 0
        signedWas = signedIn
        signIns = ({ read: false, error: "", list: [] })
        if (left)
            forgetPerson()
    }
    readonly property bool wantsPush: signedIn.length > 0 || spaces.count > 0

    property string space: ""
    property var chosen: []
    readonly property int mostChosen: 3
    readonly property string chosenKey: chosen.map(p => p.space + "/" + p.name).join("\n")
    readonly property string chosenSaid: chosen.map(p => p.name).join(", ")
    readonly property string project: chosen.length === 1 ? chosen[0].name : ""
    signal projectsSet()
    property string kind: ""
    property string mark: ""
    property var laneMarks: ["", "", "", "", "", ""]
    property int markLane: -1
    property var pins: ({})
    property string query: ""
    property bool allSpaces: false
    property bool newestFirst: true
    property bool waitingNewest: false
    property var waitingRows: []
    property int waitingRev: 0
    property var lastSeen: null
    property int waitingWrites: 0
    property var markedAway: ({})
    signal waitingLaid()
    property string donePeriod: "week"
    property var cardData: null
    property string assignee: ""
    property var picked: []
    property bool fromAll: false
    readonly property var figures: {
        boardRev
        const out = { total: 0, done: 0, bugs: 0, kinds: {} }
        for (let l = 0; l < 6; ++l) {
            const m = lanes[l]
            const n = Math.max(m.count, laneTotals[l] || 0)
            out.total += n
            if (l === 5)
                out.done += n
            for (let i = 0; i < m.count; ++i) {
                const k = m.get(i).kind
                out.kinds[k] = (out.kinds[k] || 0) + 1
                if (l < 5 && k === "bug")
                    out.bugs += 1
            }
        }
        return out
    }

    property string theme: "system"
    property string font: "default"
    property string codeFont: "jetbrains-mono"
    property bool notifications: true
    property bool autoUpdate: false
    property bool railFolded: false
    property var settingsRaw: ({})
    property bool desktop: Qt.platform.os !== "android" && Qt.platform.os !== "ios"
    property string updateVersion: ""
    property string updateStaged: ""
    property string runningVersion: ""
    property bool installNewer: false
    property string installedVersion: ""
    property string runningBuild: ""
    property string updateError: ""
    property bool updateChecking: false
    property bool commandOffer: false
    property var command: null
    readonly property string commandSaid: command && command.said ? command.said : ""
    readonly property string commandAction: command && command.action ? command.action : ""
    property bool commandBusy: false
    property var commandAdd: null

    property var boardUnread: null
    property int boardSpaces: 0
    readonly property bool boardKnown: boardUnread !== null && (!boardUnread.length || boardUnread.length < boardSpaces && boardUnread.every(outOfReach))
    property bool boardHolds: false
    property var shutBefore: [false, false, false, false, false, false]
    property Timer boardClock: Timer { interval: backend.patience; onTriggered: backend.boardHolds = !backend.boardKnown }
    onBoardKnownChanged: {
        if (boardKnown) {
            boardClock.stop()
            boardHolds = false
        } else
            boardClock.restart()
        applyReading()
    }
    property var waitingUnread: null
    readonly property bool waitingKnown: waiting.count > 0 || waitingUnread !== null && (!waitingUnread.length || waitingUnread.length < spaces.count && waitingUnread.every(outOfReach))
    property bool waitingHolds: false
    readonly property int fewestSought: 3
    readonly property bool seeks: query.trim().length >= fewestSought
    property Timer seekClock: Timer { interval: 250; onTriggered: backend.runSearch() }
    property Timer waitingClock: Timer { interval: backend.patience; running: true; onTriggered: backend.waitingHolds = !backend.waitingKnown }
    onWaitingKnownChanged: {
        waitingHolds = false
        waitingClock.restart()
    }
    readonly property bool cardWaits: openKey.length > 0 && !(card && card.read)
    property bool cardHolds: false
    property Timer cardClock: Timer { interval: backend.patience; onTriggered: backend.cardHolds = backend.cardWaits }
    onCardWaitsChanged: {
        cardHolds = false
        cardClock.restart()
    }
    readonly property int patience: 120
    readonly property bool glows: !offline && !Theme.still
    property bool starting: false
    property int prompt: 0
    property string searched: ""

    property bool syncing: false
    property bool offline: false
    property string reading: ""
    property string offlineReason: ""
    property bool resting: false
    property int queued: 0
    property var syncBySpace: ({})

    property string today: ""
    property real now: 0
    property var me: ({ username: "", name: "", email: "", avatar: "" })
    property var card: null
    property string openSpace: ""
    property string openKey: ""
    property int boardRev: 0
    property int peopleRev: 0
    property int spacesRev: 0

    readonly property var laneIds: ["new", "planned", "in-progress", "validating", "releasing", "done"]
    property var laneLabels: ["New", "Planned", "In progress", "Validating", "Releasing", "Done"]
    readonly property var reactions: ["👍", "👎", "👀", "✅", "🎉"]

    property ListModel spaces: ListModel {}
    property ListModel projects: ListModel {}
    property ListModel forgotten: ListModel {}
    property var profile: null
    onProfileChanged: pickMe()
    property var pictureChooser: null
    property var donePeriods: []
    property string doneLabel: ""
    readonly property int forgetDays: 14
    property var quietSpaces: ({})
    property var sorts: ({ spaces: "manual", projects: "manual" })
    property var spaceAt: ({})
    property var openBySpace: ({})

    onSortsChanged: { arrangeSpaces(); loadProjects(); regroup() }

    function arrange(rows, when, smart) {
        if (!smart)
            return { front: rows, forgotten: [] }
        const since = Date.parse(today.length ? today : new Date().toISOString().slice(0, 10)) - forgetDays * 86400000
        const fresh = rows.filter(r => when(r).length > 0 && Date.parse(when(r)) >= since)
            .sort((a, b) => when(a) === when(b) ? 0 : when(a) < when(b) ? 1 : -1)
        const old = rows.filter(r => fresh.indexOf(r) < 0)
            .sort((a, b) => (b.cards || 0) - (a.cards || 0) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
        return { front: fresh, forgotten: old }
    }

    function arrangeSpaces() {
        if (sorts.spaces !== "smart") {
            quietSpaces = {}
            return
        }
        const rows = []
        for (let i = 0; i < spaces.count; ++i) {
            const slug = spaces.get(i).slug
            if (spaceAt[slug] === undefined || openBySpace[slug] === undefined)
                return
            rows.push({ slug: slug, name: spaces.get(i).name, cards: openBySpace[slug] })
        }
        const g = arrange(rows, r => spaceAt[r.slug], true)
        const q = {}
        for (const r of g.forgotten)
            q[r.slug] = true
        quietSpaces = q
        const order = g.front.concat(g.forgotten).map(r => r.slug)
        for (let i = 0; i < order.length; ++i) {
            let j = i
            while (j < spaces.count && spaces.get(j).slug !== order[i])
                ++j
            if (j !== i && j < spaces.count)
                spaces.move(j, i, 1)
        }
    }

    function keepIcons(slug, list) {
        const now = {}
        for (const p of list || [])
            if (p.icon)
                now[p.name] = fileUrl(p.icon)
        if (JSON.stringify(now) === JSON.stringify(iconsBySpace[slug] || {}))
            return
        const by = Object.assign({}, iconsBySpace)
        by[slug] = now
        iconsBySpace = by
    }

    function projectIcon(name, slug) {
        const at = iconsBySpace[slug || space]
        return at && at[name] || ""
    }

    function setIcon(slug, name, url) {
        const files = localFiles([url])
        return files.length ? iconCall("setIcon", { space: slug, project: name || null, file: files[0] }) : 0
    }

    function clearIcon(slug, name) {
        return iconCall("clearIcon", { space: slug, project: name || null })
    }

    function iconCall(what, args) {
        return call(what, args, () => {
            loadSpaceActivity(args.space)
            call("spaces", {}, list => applySpaces(list))
        }, err => fail(err))
    }

    function loadSpaceActivity(slug) {
        call("projects", { space: slug }, list => {
            keepIcons(slug, list)
            const rows = (list || []).map(p => ({ space: slug, name: p.name, tint: p.tint === null || p.tint === undefined ? -1 : p.tint, cards: p.cards || 0, archived: !!p.archived }))
            const by = Object.assign({}, projectsBySpace)
            by[slug] = rows.filter(p => !p.archived).map(p => ({ space: slug, name: p.name, tint: p.tint, cards: p.cards }))
            projectsBySpace = by
            const gone = Object.assign({}, archivedBySpace)
            gone[slug] = rows.filter(p => p.archived).map(p => ({ space: slug, name: p.name, tint: p.tint, cards: p.cards }))
            archivedBySpace = gone
            const open = Object.assign({}, openBySpace)
            open[slug] = rows.filter(p => !p.archived).reduce((n, p) => n + p.cards, 0)
            openBySpace = open
            arrangeSpaces()
            regroup()
        })
        call("projectActivity", { space: slug }, list => {
            const at = Object.assign({}, spaceAt)
            at[slug] = (list || []).filter(p => !p.archived).reduce((m, p) => p.active_at && p.active_at > m ? p.active_at : m, "")
            spaceAt = at
            const when = {}
            for (const p of list || [])
                when[p.name] = p.active_at || ""
            const whens = Object.assign({}, whenBySpace)
            whens[slug] = when
            whenBySpace = whens
            arrangeSpaces()
            regroup()
        })
    }

    function regroup() {
        const front = {}
        const old = []
        const gone = []
        for (let i = 0; i < spaces.count; ++i) {
            const s = spaces.get(i)
            const open = projectsBySpace[s.slug] || []
            const when = whenBySpace[s.slug]
            const g = sorts.projects === "smart" && when ? arrange(open, r => when[r.name] || "", true) : { front: open, forgotten: [] }
            front[s.slug] = g.front
            for (const p of g.forgotten)
                old.push({ key: s.slug + "/" + p.name, space: s.slug, spaceName: s.name, name: p.name, tint: p.tint, cards: p.cards })
            for (const p of archivedBySpace[s.slug] || [])
                gone.push({ key: s.slug + "/" + p.name, space: s.slug, spaceName: s.name, name: p.name, tint: p.tint, cards: p.cards })
        }
        frontBySpace = front
        syncModel(forgottenAll, old)
        syncModel(archivedAll, gone)
    }
    property ListModel archived: ListModel {}
    property ListModel lane0: ListModel {}
    property ListModel lane1: ListModel {}
    property ListModel lane2: ListModel {}
    property ListModel lane3: ListModel {}
    property ListModel lane4: ListModel {}
    property ListModel lane5: ListModel {}
    readonly property var lanes: [lane0, lane1, lane2, lane3, lane4, lane5]
    readonly property int donePage: 50
    property bool startAll: false
    property string startLink: ""
    property var laneTotals: [0, 0, 0, 0, 0, 0]
    property ListModel waiting: ListModel {}
    property ListModel results: ListModel {}
    property ListModel people: ListModel {}
    property ListModel thread: ListModel {}
    property ListModel attachments: ListModel {}
    property var cardFiles: []
    property bool sought: false
    property bool soughtAway: false
    property string soughtNo: ""
    property var fileShown: ({})
    property var fileFailed: ({})
    property var fileQueue: []
    property var filesComing: []
    property var filesOpening: ({})
    property var framesGiven: ({})
    property var filesBeside: []
    readonly property int filesAtOnce: 2
    property ListModel queue: ListModel {}
    property ListModel doorSpaces: ListModel {}
    property ListModel doorInvites: ListModel {}
    readonly property int waitingInvites: signedIn.length > 0 && !demo ? doorInvites.count : 0
    property bool mailsCapped: false
    property bool codeLonger: false
    readonly property string mailsCappedSaid: "Too many sign-in mails went out today. Try again tomorrow."
    property double doorReadAt: 0
    readonly property int doorCalm: 120000
    readonly property int doorNudge: 15000
    property var sharedSignIn: null

    property var peopleBySpace: ({})
    property var projectsBySpace: ({})
    property var archivedBySpace: ({})
    property var whenBySpace: ({})
    property var frontBySpace: ({})
    property var iconsBySpace: ({})
    property ListModel forgottenAll: ListModel {}
    property ListModel archivedAll: ListModel {}
    readonly property var forgottenNow: allSpaces ? forgottenAll : forgotten
    readonly property var archivedNow: allSpaces ? archivedAll : archived
    readonly property var allProjects: {
        const out = []
        for (let i = 0; i < spaces.count; ++i) {
            const s = spaces.get(i)
            for (const p of projectsBySpace[s.slug] || [])
                out.push({ space: s.slug, spaceName: s.name, name: p.name, tint: p.tint, cards: p.cards || 0 })
        }
        return out
    }
    readonly property int waitingSpaces: {
        const seen = {}
        for (let i = 0; i < waiting.count; ++i)
            seen[waiting.get(i).space] = true
        return Object.keys(seen).length
    }
    readonly property string figuresOf: {
        const of = chosen.map(p => p.space).filter((slug, i, all) => all.indexOf(slug) === i)
        if (allSpaces && of.length !== 1) {
            const n = of.length || spaces.count
            return n + (n === 1 ? " space" : " spaces")
        }
        const info = spaceInfo(allSpaces ? of[0] : space)
        return info ? info.name : ""
    }
    readonly property string figuresLine: figuresOf + (boardKnown ? " · " + Theme.short(figures.total - figures.done) + " open · " + Theme.short(figures.bugs) + (figures.bugs === 1 ? " bug" : " bugs") : "") + (assignee.length ? " · @" + assignee : "")
    readonly property string figuresSaid: figuresOf + (boardKnown ? " · " + (figures.total - figures.done) + " open · " + figures.bugs + (figures.bugs === 1 ? " bug" : " bugs") : "") + (assignee.length ? " · @" + assignee : "")
    readonly property string waitingLine: !waitingKnown ? "" : waiting.count + (waiting.count === 1 ? " card" : " cards") + " across " + waitingSpaces + (waitingSpaces === 1 ? " space" : " spaces")
    readonly property int everyOpen: {
        let n = 0
        for (const k in openBySpace)
            n += openBySpace[k]
        return n
    }
    property var meBySpace: ({})
    property var pending: ({})
    property var filing: ({})
    property string broken: ""
    property int seq: 0

    signal notice(string space, string key, string kind, string title, string text)
    signal offered(string text, string action, var run)
    signal updateNews(string text)
    signal failed(string message)
    property string failing: ""
    signal paused(string message)
    signal told(string text)
    signal attachmentReady(int id, string url, string contentType, string name)
    signal codeSent(string email)
    signal needsTotp()
    signal desktopFirst()
    signal codeTaken()
    signal noticeClicked(string space, string key, string token)
    signal cardDeleted(string space, string key)
    signal invited(string email, bool mailed)
    signal setupStep(string step, string status)
    signal spaceCreated(string slug)
    signal setupFailed(string kind, string message)
    signal joined(string space)
    signal cardCreated(string space, string key)
    signal cardRenamed(string from, string to)
    signal cardSettling()
    signal cardSettled()
    signal cardMoved(string key, string lane)
    signal demoOpened()
    signal demoLeft(string to)

    property bool demo: false
    property string demoSaid: "This is sample data. Nothing is saved. Sign in to use your own space."
    property bool ownSpaces: false
    readonly property string demoNote: ownSpaces ? "This is sample data. Nothing is saved. Your own spaces stay as you left them." : demoSaid
    readonly property string demoNoSpace: "Sample data has no Cloudflare account. Leave it to create your own space."
    readonly property string desktopFirstSaid: "Set up P99 on your computer first, then sign in here."
    readonly property var desktopDownloads: [
        { system: "macOS", url: "https://releases.pitomd.com/dl/p99-app/mac" },
        { system: "Linux", url: "https://releases.pitomd.com/p99/install.sh" }
    ]

    onDesktopChanged: if (impl && impl.companion !== undefined) impl.companion = !desktop

    function start(chosen) {
        if (impl) {
            impl.answered.disconnect(answer)
            impl.happened.disconnect(heard)
        }
        impl = chosen
        mode = chosen.kind
        signedWas = ""
        Drafts.forgetAll()
        if (impl.companion !== undefined)
            impl.companion = !desktop
        demo = false
        impl.answered.connect(answer)
        impl.happened.connect(heard)
        if (typeof impl.start === "function")
            impl.start()
        if (impl.settingsAtStart)
            applySettings(JSON.parse(impl.settingsAtStart))
        startAll = /^p99:\/\/board\?(.*&)?all=1(&|$)/.test(startLink.length ? startLink : impl.lastView || "")
        clearAll()
        loading = true
        starting = true
        promptly(2, () => {
            call("settings", {}, s => { applySettings(s); loadUpdateState(); loadInstallState(); loadCommandState() })
            call("signedIn", {}, e => { signedIn = e || ""; if (signedIn.length) loadDoorSpaces() })
            loadMe()
            call("spaces", {}, list => {
                applySpaces(list)
                starting = false
                loading = false
                ready = true
                loadProfile()
                loadUnheard()
            })
            call("queued", {}, q => applyQueue(q))
        })
    }

    function begin() {
        if (impl && typeof impl.begin === "function")
            impl.begin()
    }

    function promptly(how, run) {
        const was = prompt
        prompt = how
        try {
            run()
        } finally {
            prompt = was
        }
    }

    function outOfReach(slug) {
        return syncName(syncBySpace[slug]) === "offline"
    }

    function forgetBoard() {
        shutBefore = laneIds.map((_, i) => laneShut(i))
        boardUnread = null
        boardClock.restart()
    }

    function startSpace() {
        if (!starting)
            return ""
        return linkSpace(parseLink(localLink(startLink.length ? startLink : impl.lastView || "")))
    }

    function reread(then) {
        const keep = theme
        const letters = font, code = codeFont
        clearAll()
        loading = true
        call("settings", {}, s => {
            if (demo && s)
                s = Object.assign({}, s, { theme: keep, font: letters, code_font: code, look: undefined })
            applySettings(s)
            loadUpdateState()
            loadCommandState()
        })
        call("signedIn", {}, e => { signedIn = e || ""; if (signedIn.length && !demo) loadDoorSpaces() })
        loadMe()
        call("spaces", {}, list => {
            applySpaces(list)
            loading = false
            ready = true
            loadProfile()
            loadUnheard()
            if (then)
                then()
        })
        call("queued", {}, q => applyQueue(q))
    }

    function startDemo() {
        if (demo)
            return demoOpened()
        call("demoStart", {}, r => {
            if (r && r.said)
                demoSaid = r.said
            ownSpaces = spaces.count > 0
            demo = true
            reread(() => demoOpened())
        })
    }

    function resetDemo() {
        if (demo)
            call("demoReset", {}, () => reread(() => demoOpened()))
    }

    function leaveDemo(to) {
        if (demo)
            call("demoLeave", {}, () => {
                demo = false
                reread(() => demoLeft(to || ""))
            })
    }

    function clearAll() {
        for (const m of [spaces, projects, archived, forgottenAll, archivedAll, waiting, results, people, thread, attachments, queue, doorSpaces, doorInvites].concat(lanes))
            m.clear()
        laneTotals = [0, 0, 0, 0, 0, 0]
        card = null
        profile = null
        peopleBySpace = {}
        meBySpace = {}
        waitingRows = []
        pins = {}
        lastSeen = null
        markedAway = {}
        waitingRev++
        sorts = { spaces: "manual", projects: "manual" }
        archivedBySpace = {}
        whenBySpace = {}
        frontBySpace = {}
        iconsBySpace = {}
        connectionsBySpace = {}
        sharedConnections = noShared
        openKey = ""
        openSpace = ""
        openRef = ""
        space = ""
        chosen = []
        shutBefore = [false, false, false, false, false, false]
        boardUnread = null
        boardClock.restart()
        waitingUnread = null
        ready = false
    }

    readonly property var network: ["askCode", "pushToken", "pushProof", "doorSpaces", "acceptInvite", "declineInvite", "forgetSpace", "signIn", "join", "joinDoor", "relink", "signOut", "signIns", "endSignIn", "syncNow", "profile", "setProfile", "setPicture", "clearPicture", "setIcon", "clearIcon", "setSorts", "archiveProject", "addProject", "merge", "deleteCard", "codes", "connections", "endConnection", "sharedConnections", "endSharedConnection", "addToConnection", "removeFromConnection", "invite", "relinkCode", "setCodeRole", "revokeCode", "deleteCode", "checkUpdate", "restartToUpdate", "updateNow", "answerAsk", "createSpace", "installCommand", "commandState", "refreshCommand"]
    readonly property var flightLimits: ({ createSpace: 900000, updateNow: 600000, checkUpdate: 120000, restartToUpdate: 120000, installCommand: 120000, setPicture: 120000, setIcon: 120000, sync: 30000, upload: 180000, file: 90000 })
    readonly property int flightLimit: 45000
    readonly property string tooLong: "P99 heard nothing back in time. Try again."
    property var flights: ({})

    property Timer flightClock: Timer {
        interval: 500
        repeat: true
        running: Object.keys(backend.flights).length > 0
        onTriggered: backend.overdue()
    }

    readonly property var atOnce: ["settings", "signedIn", "me", "spaces", "projects", "people", "board", "boardAll", "done", "card", "queued", "cardLinks"]

    signal linksMoved()

    function cardLinks(sp, written, again, done) {
        promptly(again ? 0 : Math.max(1, prompt), () => call("cardLinks", { space: sp, written: written }, done, () => done([])))
    }

    function waitsOnNetwork(what) {
        return network.indexOf(what) >= 0 && !(what === "syncNow")
    }

    function flying(id) {
        return id > 0 && flights[id] !== undefined
    }

    function flyingAbout(about) {
        for (const id in flights)
            if (flights[id].about === about)
                return true
        return false
    }

    function lift(about, limit) {
        for (const id in flights)
            if (flights[id].about === about)
                return Number(id)
        const id = ++seq
        const next = Object.assign({}, flights)
        next[id] = { about: about, until: Date.now() + (limit || flightLimit) }
        flights = next
        return id
    }

    function land(id) {
        if (flights[id] === undefined)
            return
        const next = Object.assign({}, flights)
        delete next[id]
        flights = next
    }

    function landAbout(about) {
        for (const id in flights)
            if (flights[id].about === about)
                land(Number(id))
    }

    function overdue() {
        const now = Date.now()
        for (const id in flights) {
            if (flights[id].until > now)
                continue
            land(Number(id))
            const p = pending[id]
            if (!p) {
                filesLost()
                continue
            }
            p.late = true
            failing = p.what
            if (p.fail)
                p.fail({ kind: "Offline", message: tooLong })
            else
                fail({ kind: "Offline", message: tooLong })
            failing = ""
        }
    }

    function call(what, args, done, fail) {
        if (!impl)
            return 0
        const sent = JSON.stringify(args || {})
        const about = what + " " + sent
        if (waitsOnNetwork(what)) {
            for (const id in flights)
                if (flights[id].about === about && pending[id])
                    return Number(id)
        }
        if (prompt > 0 && atOnce.indexOf(what) >= 0 && typeof impl.atOnce === "function") {
            const held = String(impl.atOnce(what, sent, prompt < 2))
            if (held.length) {
                if (done)
                    done(JSON.parse(held))
                return 0
            }
        }
        const id = ++seq
        pending[id] = { done: done, fail: fail, what: what }
        if (waitsOnNetwork(what)) {
            const next = Object.assign({}, flights)
            next[id] = { about: about, until: Date.now() + (flightLimits[what] || flightLimit) }
            flights = next
        }
        impl.call(id, what, sent)
        return id
    }

    function write(what, args, done, refused) {
        return call(what, args, done || (() => {}), err => {
            fail(err)
            if (refused)
                refused(err)
            Qt.callLater(loadBoard)
            Qt.callLater(loadCard)
            Qt.callLater(loadWaiting)
        })
    }

    function answer(id, ok, json) {
        const p = pending[id]
        if (!p)
            return
        delete pending[id]
        land(id)
        if (p.late && !ok)
            return
        let value = null
        try {
            value = json.length ? JSON.parse(json) : null
        } catch (e) {
            value = json
        }
        if (ok) {
            if (p.done)
                p.done(value)
        } else {
            const err = value && value.message ? value : { kind: "Store", message: String(value) }
            failing = p.what
            if (p.fail)
                p.fail(err)
            else
                fail(err)
            failing = ""
        }
    }

    function heard(json) {
        let e = null
        try {
            e = JSON.parse(json)
        } catch (x) {
            return
        }
        switch (e.event) {
        case "board-changed":
            landAbout("sync")
            if (e.space === space || allSpaces)
                Qt.callLater(loadBoard)
            if (openKey.length && e.space === openSpace)
                Qt.callLater(loadCard)
            Qt.callLater(loadProjects)
            if (e.space)
                loadSpaceActivity(e.space)
            Qt.callLater(linksMoved)
            Qt.callLater(loadWaiting)
            if (query.length)
                Qt.callLater(runSearch)
            break
        case "waiting-changed":
            Qt.callLater(loadWaiting)
            break
        case "card-changed":
            landAbout("upload " + e.space + "/" + e.key)
            landAbout("clips " + e.space + "/" + e.key)
            if (e.space === openSpace && e.key === openKey)
                Qt.callLater(loadCard)
            break
        case "card-missed":
            if (card === null && e.space === openSpace && e.key === openKey) {
                if (sought)
                    failed(e.reason)
                else
                    soughtNo = e.reason
                sought = false
            }
            break
        case "card-renamed":
            renamed(e.space, e.from, e.to)
            break
        case "sync":
            setSync(e.space, e.state)
            if (syncName(e.state) === "offline") {
                landAbout("sync")
                Qt.callLater(loadReadAt)
            }
            break
        case "queue":
            queued = e.count
            call("queued", {}, q => applyQueue(q))
            break
        case "write-failed":
            landAbout("upload " + e.space + "/" + e.key)
            landAbout("clips " + e.space + "/" + e.key)
            failed((e.key ? e.key + " wasn't saved. " : "") + e.reason)
            Qt.callLater(loadBoard)
            break
        case "attachment-ready":
            landAbout("file " + e.space + "/" + e.id)
            if (e.space === openSpace)
                fileCame(e.id, fileUrl(e.path))
            break
        case "frame-missed":
            landAbout("file " + e.space + "/" + e.id)
            if (e.space === openSpace)
                fileLost(e.id)
            break
        case "said":
            for (const id in flights) {
                const about = flights[id].about
                if (about.indexOf("file " + e.space + "/") === 0 || (about.indexOf("upload ") === 0 || about.indexOf("clips ") === 0) && e.text.indexOf(about.slice(about.indexOf("/") + 1)) >= 0)
                    land(Number(id))
            }
            if (e.space === openSpace)
                filesLost()
            if (!e.space && !ready)
                broken = e.text
            else
                told(e.text)
            break
        case "card-filed": {
            const wait = filing[e.client_uid]
            if (wait) {
                delete filing[e.client_uid]
                if (e.error)
                    failed(e.error)
                else if (e.key)
                    wait(e.key)
            }
            Qt.callLater(loadBoard)
            break
        }
        case "links-changed":
            Qt.callLater(linksMoved)
            break
        case "people-changed":
            loadPeople(e.space)
            loadMe()
            break
        case "spaces-changed":
            Qt.callLater(linksMoved)
            call("spaces", {}, list => applySpaces(list))
            if (signedIn.length)
                loadDoorSpaces()
            break
        case "notice":
            if (notifications)
                notice(e.space || "", e.key || "", e.kind || "", e.title || "", e.body || "")
            break
        case "setup-step":
            setupStep(e.step || "", e.status || "")
            break
        case "open-card":
            if (e.space && e.key)
                noticeClicked(e.space, e.key, e.token || "")
            break
        case "update-available":
            updateVersion = e.version || ""
            updateError = ""
            break
        case "update-staged":
            updateVersion = e.version || updateVersion
            updateStaged = e.version || updateVersion
            updateError = ""
            updateNews("P99 " + updateStaged + " is ready. Restart to update.")
            break
        case "update-failed":
            updateError = e.why || "The update didn't download."
            updateNews(updateError)
            break
        }
    }

    function syncName(s) {
        if (!s)
            return "connecting"
        if (typeof s === "string")
            return s.toLowerCase()
        if (s.state)
            return String(s.state).toLowerCase()
        const k = Object.keys(s)[0] || "connecting"
        return k.toLowerCase()
    }

    function setSync(slug, state) {
        if (slug === openSpace && outOfReach(slug) && syncName(state) !== "offline")
            fileFailed = {}
        if (unheardLeft.length)
            Qt.callLater(loadWaiting)
        const by = Object.assign({}, syncBySpace)
        by[slug] = state
        syncBySpace = by
        for (let i = 0; i < spaces.count; ++i)
            if (spaces.get(i).slug === slug)
                spaces.setProperty(i, "sync", syncName(state))
        if (slug === space)
            applySpaceSync()
        applyReading()
        if (sought && slug === openSpace)
            Qt.callLater(seek)
    }

    function applyReading() {
        const slugs = boardKnown ? [] : allSpaces ? Object.keys(syncBySpace) : [space]
        for (const slug of slugs) {
            const s = syncBySpace[slug]
            if (syncName(s) === "reading") {
                const info = spaceInfo(slug)
                reading = "Reading " + (info ? info.name : slug) + "…" + (s.read > 0 ? " " + readSize(s.read) + " so far." : "")
                return
            }
        }
        reading = ""
    }

    function readSize(bytes) {
        return bytes < 1048576 ? Math.max(1, Math.round(bytes / 1024)) + " KB" : (bytes / 1048576).toFixed(1) + " MB"
    }

    function applySpaceSync() {
        const s = syncBySpace[space]
        const name = syncName(s)
        offline = name === "offline"
        syncing = name === "connecting"
        offlineReason = offline && s && s.reason ? s.reason : offline && s && s.offline ? (s.offline.reason || "") : offline && s && s.Offline ? (s.Offline.reason || "") : ""
        resting = offline && restingIn(space)
    }

    function refusedAt(slug) {
        const s = syncBySpace[slug]
        const inner = s && (s.offline || s.Offline || s)
        return syncName(s) === "offline" && !!inner && inner.refused === true
    }

    function restingIn(slug) {
        const s = syncBySpace[slug]
        const inner = s && (s.offline || s.Offline || s)
        return syncName(s) === "offline" && !!inner && typeof inner.back_at === "string" && inner.back_at.length > 0
    }

    function fail(err) {
        if (err && err.kind === "DesktopFirst")
            desktopFirst()
        else if (err && err.kind === "Paused")
            paused(err.message)
        else
            failed(err ? err.message : "")
    }

    function applySettings(s) {
        if (!s)
            return
        settingsRaw = s
        theme = ({ auto: "system", light: "light", dark: "dark", system: "system" })[s.theme || s.look || "system"] || "system"
        font = s.font === "system" ? "system" : "default"
        codeFont = s.code_font === "system" ? "system" : "jetbrains-mono"
        notifications = s.notifications !== false
        autoUpdate = s.auto_update !== false
        railFolded = s.rail === "folded"
        turnWaiting(s.waiting === "newest")
        goWith = s.go_with || "claude"
    }

    function applySpaces(list) {
        const rows = (list || []).map(s => ({ key: s.slug, slug: s.slug, name: s.name, tint: s.tint === null || s.tint === undefined ? -1 : s.tint, me: s.me || "", sync: syncName(s.sync), readAt: s.read_at || "", board: s.board || "", icon: fileUrl(s.icon) }))
        syncModel(spaces, rows)
        spacesRev++
        const by = Object.assign({}, syncBySpace)
        for (const s of list || [])
            by[s.slug] = s.sync
        syncBySpace = by
        if (chosen.some(p => !rows.some(s => s.slug === p.space))) {
            chosen = chosen.filter(p => rows.some(s => s.slug === p.space))
            Qt.callLater(loadBoard)
        }
        if (!rows.length)
            boardUnread = []
        if (!rows.some(s => s.slug === space)) {
            const first = startSpace() || (rows.length ? rows[0].slug : "")
            if (startAll && !space.length && rows.length > 1) {
                space = first
                pickMe()
                applySpaceSync()
                setAllSpaces(true)
            } else {
                selectSpace(first)
            }
        }
        startAll = false
        promptly(0, () => {
            loadWaiting()
            for (const s of rows) {
                if (!peopleBySpace[s.slug])
                    loadPeople(s.slug)
                loadSpaceActivity(s.slug)
            }
        })
    }

    function applyQueue(q) {
        const rows = (q || []).map(w => ({ key: String(w.n), n: w.n, space: w.space, card: w.key, what: w.what, at: w.at, held: w.held || "" }))
        syncModel(queue, rows)
        queued = rows.length
    }

    function pickMe() {
        const all = [meBySpace[space]].concat(Object.values(meBySpace)).filter(x => !!x)
        const m = all.find(x => x.username || x.name) || all.find(x => x.email) || {}
        const p = profile || {}
        me = { username: m.username || p.username || "", name: m.name || p.name || "", email: m.email || p.email || signedIn || "", avatar: fileUrl(m.avatar) }
    }

    function listed(names) {
        return names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1] : names.join("")
    }

    readonly property var knownIn: {
        const names = []
        for (let i = 0; i < spaces.count; ++i) {
            const s = spaces.get(i)
            const m = meBySpace[s.slug]
            if (m && (m.username || m.name || m.email) && !refusedAt(s.slug))
                names.push(s.name)
        }
        return names
    }
    readonly property var refusedIn: {
        const names = []
        for (let i = 0; i < spaces.count; ++i)
            if (refusedAt(spaces.get(i).slug))
                names.push(spaces.get(i).name)
        return names
    }
    readonly property bool known: spaces.count > refusedIn.length || signedIn.length > 0
    readonly property string refusedSaid: !refusedIn.length ? "" : listed(refusedIn) + (refusedIn.length === 1 ? " no longer accepts your code. Link it again." : " no longer accept your code. Link them again.")
    readonly property string knownThrough: {
        const n = knownIn.length
        const here = n === 1 ? "your space on this device, " + knownIn[0] : n > 3 ? "your " + n + " spaces on this device" : "your spaces on this device: " + listed(knownIn)
        const through = signedIn.length ? "Signed in through the shared sign-in, " + signedIn + (n ? ", and " + here : "") + "." : n ? "Signed in through " + here + "." : known ? "Your spaces here haven't said who you are yet." : ""
        return [through, refusedSaid].filter(part => part.length).join(" ")
    }

    function fileUrl(p) {
        if (!p)
            return ""
        const s = String(p)
        if (s.indexOf(":") > 1 && s.indexOf("/") !== 0)
            return s
        return s.indexOf("/") === 0 ? "file://" + s : "file:///" + s.replace(/\\/g, "/")
    }

    function selectSpace(slug) {
        if (space === slug && ready && !allSpaces)
            return
        allSpaces = false
        fromAll = false
        assignee = ""
        picked = []
        chosen = chosen.filter(p => p.space === slug)
        space = slug
        kind = ""
        mark = ""
        laneMarks = ["", "", "", "", "", ""]
        pickMe()
        applySpaceSync()
        forgetBoard()
        applyReading()
        for (const m of lanes)
            m.clear()
        laneTotals = [0, 0, 0, 0, 0, 0]
        if (!slug.length)
            return
        promptly(Math.max(1, prompt), () => {
            loadBoard()
            loadProjects()
            loadPeople(slug)
        })
    }

    function setAllSpaces(on) {
        if (on && allSpaces && spaces.count > 1)
            return
        allSpaces = on && spaces.count > 1
        fromAll = false
        applyReading()
        chosen = chosen.filter(inView)
        picked = []
        forgetBoard()
        for (const m of lanes)
            m.clear()
        laneTotals = [0, 0, 0, 0, 0, 0]
        promptly(Math.max(1, prompt), loadBoard)
    }

    function spaceTint(slug) {
        for (let i = 0; i < spaces.count; i++)
            if (spaces.get(i).slug === slug)
                return spaces.get(i).tint
        return 0
    }

    function setDonePeriod(p) {
        donePeriod = ["week", "month", "year"].indexOf(p) >= 0 ? p : "week"
        loadBoard()
    }

    function merge(key, other, then) {
        return write("merge", { card: ref(key), into: other }, () => { Qt.callLater(loadCard); Qt.callLater(loadBoard); if (then) then() })
    }

    function addLink(key, reference, done) {
        write("addLink", { card: ref(key), reference: reference }, () => { Qt.callLater(loadCard); if (done) done() })
    }

    function loadMore() {
        if (!openKey.length || !card)
            return
        const s = card.space, k = card.key
        call("cardMore", { space: s, key: k }, m => {
            if (!card || card.key !== k || card.space !== s)
                return
            const links = (m.links || []).map(l => ({ kind: "link", url: /^https?:/.test(l.reference) ? l.reference : "", title: l.note ? l.reference + " · " + l.note : l.reference }))
                .concat((m.commits || []).map(c => ({ kind: "commit", url: "", title: c.sha.slice(0, 8) + " " + c.subject + (c.hosts && c.hosts.length ? " · on " + c.hosts.join(", ") : "") })))
                .concat((m.landings || []).map(l => ({ kind: "landed", url: "", title: l.host + (l.version ? " " + l.version : "") + " · " + ago(l.at) })))
                .concat((m.github || []).map(g => ({ kind: g.kind, url: g.url, title: g.repo + "#" + g.number })))
                .concat((m.merged || []).map(x => ({ kind: "merged", url: "", title: x.key + " " + x.title, key: x.key })))
            const note = m.mark && m.mark.note ? m.mark.note : card.markNote
            card = Object.assign({}, card, { links: links, duplicateOf: m.duplicate_of || "", markNote: note || "" })
        })
    }

    function joinDoor(slug, code, totp) {
        return call("joinDoor", { slug: slug, code: code, totp: totp || null }, s => {
            for (let i = 0; i < doorSpaces.count; ++i)
                if (doorSpaces.get(i).slug === slug)
                    doorSpaces.setProperty(i, "joined", true)
            joined(s.slug)
            loadMe()
            call("spaces", {}, list => {
                applySpaces(list)
                selectSpace(s.slug)
            })
        }, err => err.kind === "NeedsTotp" ? needsTotp() : fail(err))
    }

    function relink(slug, code, totp) {
        return call("relink", { space: slug, code: code, totp: totp || null }, s => {
            joined(s.slug)
            loadMe()
            call("spaces", {}, list => {
                applySpaces(list)
                selectSpace(s.slug)
                told("Linked to " + s.name + " again.")
            })
        }, err => err.kind === "NeedsTotp" ? needsTotp() : fail(err))
    }

    function loadProfile() {
        call("profile", {}, p => { profile = p; sorts = { spaces: p.sort_spaces, projects: p.sort_projects }; loadMe(); recolour() }, () => {})
    }

    function recolour() {
        call("spaces", {}, list => {
            for (const s of list || [])
                for (let i = 0; i < spaces.count; ++i)
                    if (spaces.get(i).slug === s.slug)
                        spaces.setProperty(i, "tint", s.tint === null || s.tint === undefined ? -1 : s.tint)
            spacesRev++
        })
    }

    function applyProfile(p) {
        profile = p
        sorts = { spaces: p.sort_spaces, projects: p.sort_projects }
        call("me", {}, list => {
            const by = {}
            for (const m of list || [])
                by[m.space] = m
            meBySpace = by
            pickMe()
        })
    }

    function setProfile(name, username, done) {
        return call("setProfile", { name: name || null, username: username || null }, p => { applyProfile(p); if (done) done(); told("Profile saved.") }, err => fail(err))
    }

    function setPicture(url) {
        const files = localFiles([url])
        if (!files.length)
            return 0
        return call("setPicture", { file: files[0] }, p => applyProfile(p), err => fail(err))
    }

    function clearPicture() {
        return call("clearPicture", {}, p => applyProfile(p), err => fail(err))
    }

    function setSorts(prefs) {
        return call("setSorts", prefs, p => { profile = p; sorts = { spaces: p.sort_spaces, projects: p.sort_projects }; call("spaces", {}, list => applySpaces(list)) }, err => fail(err))
    }

    function moveProject(name, by) {
        const names = []
        for (let i = 0; i < projects.count; ++i)
            names.push(projects.get(i).name)
        for (let i = 0; i < forgotten.count; ++i)
            names.push(forgotten.get(i).name)
        const at = names.indexOf(name)
        const to = at + by
        if (at < 0 || to < 0 || to >= names.length)
            return
        names.splice(to, 0, names.splice(at, 1)[0])
        write("setProjectOrder", { space: space, names: names }, () => Qt.callLater(loadProjects))
    }

    function moveSpace(slug, by) {
        const order = []
        for (let i = 0; i < spaces.count; ++i)
            order.push(spaces.get(i).slug)
        const at = order.indexOf(slug)
        const to = at + by
        if (at < 0 || to < 0 || to >= order.length)
            return
        order.splice(to, 0, order.splice(at, 1)[0])
        setSorts({ sort_spaces: "manual", space_order: order })
    }

    function canAddProject(slug) {
        peopleRev
        if (!slug && allSpaces)
            return projectSpaces().length > 0
        const at = slug || space
        if (!at.length)
            return false
        const r = myRole(at)
        if (r !== "owner" && r !== "manager" && r !== "editor")
            return false
        const m = meBySpace[at]
        const p = m ? (peopleBySpace[at] || []).find(x => x.username === m.username) : null
        return !!p && (p.projects === null || p.projects === undefined)
    }

    function projectSpaces() {
        peopleRev
        spacesRev
        const out = []
        for (let i = 0; i < spaces.count; i++) {
            const s = spaces.get(i)
            if ((allSpaces || s.slug === space) && canAddProject(s.slug))
                out.push({ slug: s.slug, name: s.name })
        }
        return out
    }

    function addProject(name, done, refused, slug) {
        const at = slug || space
        return call("addProject", { space: at, project: name }, made => {
            loadProjects()
            if (done)
                done(made || name)
        }, err => {
            if (refused)
                refused(err ? err.message : "")
            else
                fail(err)
        })
    }

    function archiveProject(name, archived) {
        return call("archiveProject", { space: space, project: name, archived: archived }, () => { loadProjects(); loadBoard() }, err => fail(err))
    }

    function deleteCard(key, then) {
        const r = ref(key)
        return write("deleteCard", { card: r }, () => {
            const at = findCard(key)
            if (at)
                lanes[at.lane].remove(at.index)
            if (openKey === r.key && (!openSpace.length || openSpace === r.space))
                closeCard()
            cardDeleted(r.space, r.key)
            boardRev++
            Qt.callLater(loadBoard)
            if (then)
                then()
        })
    }

    function setAssignee(username) {
        assignee = username || ""
        loadBoard()
    }

    function togglePick(key) {
        const at = picked.indexOf(key)
        picked = at >= 0 ? picked.filter(k => k !== key) : picked.concat([key])
    }

    function rowOf(key) {
        const at = findCard(key)
        return at ? lanes[at.lane].get(at.index) : null
    }

    function myRole(slug) {
        peopleRev
        const at = slug || space
        const m = meBySpace[at]
        const list = peopleBySpace[at] || []
        const p = m ? list.find(x => x.username === m.username) : null
        return p ? p.role : ""
    }

    function ownsSpace(slug) {
        const m = meBySpace[slug]
        const p = m && myRole(slug) === "owner" ? (peopleBySpace[slug] || []).find(x => x.username === m.username) : null
        return !!p && (p.projects === null || p.projects === undefined)
    }

    function canWrite(slug) {
        return myRole(slug) !== "viewer"
    }

    function selectProject(name) {
        chosen = name.length ? [{ space: space, name: name }] : []
        fromAll = name.length > 0 && (allSpaces || fromAll)
        allSpaces = false
        dropStranger()
        projectsSet()
        loadBoard()
    }

    function inView(p) {
        return allSpaces ? spaceInfo(p.space) !== null : p.space === space
    }

    function isChosen(slug, name) {
        return chosen.some(p => p.space === slug && p.name === name)
    }

    function chooseProjects(list) {
        chosen = list.filter(inView).slice(0, mostChosen)
        if (!chosen.length)
            fromAll = false
        dropStranger()
        projectsSet()
        loadBoard()
    }

    function toggleProject(slug, name) {
        const on = isChosen(slug, name)
        if (!on && chosen.length >= mostChosen) {
            told("You can show at most " + mostChosen + " projects at the same time.")
            return false
        }
        chosen = on ? chosen.filter(p => p.space !== slug || p.name !== name) : chosen.concat([{ space: slug, name: name }])
        if (!chosen.length)
            fromAll = false
        dropStranger()
        loadBoard()
        return true
    }

    function setKind(k) {
        kind = k
        loadBoard()
    }

    function setMark(m) {
        mark = m
        loadBoard()
    }

    function markable(lane) {
        return laneIds[lane] === "validating" || laneIds[lane] === "done"
    }

    function setLaneMark(lane, m) {
        if (!markable(lane) || laneMarks[lane] === m)
            return
        const next = laneMarks.slice()
        next[lane] = m
        laneMarks = next
        loadBoard()
    }

    function nextMark(m) {
        const order = ["", "check", "cross", "none"]
        return order[(order.indexOf(m) + 1) % order.length]
    }

    function cycleMarks(key) {
        const at = key.length ? findCard(key) : null
        const lane = at ? at.lane : key.length ? markLane : -1
        markLane = markable(lane) ? lane : -1
        if (markLane < 0)
            setMark(nextMark(mark))
        else
            setLaneMark(lane, nextMark(laneMarks[lane]))
    }

    function laneCount(lane) {
        return Math.max(lanes[lane].count, laneTotals[lane] || 0)
    }

    function laneShut(lane) {
        if (!boardKnown && !lanes[lane].count)
            return !boardHolds && shutBefore[lane]
        return laneCount(lane) === 0 && !laneMarks[lane].length
    }

    function marksIn(q, lane) {
        const own = laneMarks[lane]
        return !own.length ? q.marks : !q.marks.length || q.marks[0] === own ? [own] : null
    }

    function sift(found) {
        const own = laneMarks[3]
        const lv = found[3]
        if (own.length && lv) {
            lv.cards = lv.cards.filter(c => (c.mark || "none") === own)
            lv.total = lv.cards.length
        }
        return found
    }

    function boardAsked() {
        return JSON.stringify([boardQuery(), chosenKey, donePeriod, laneMarks])
    }

    function isPinned(slug, key) {
        return pins[(slug || space) + "/" + key] === true
    }

    function projectInfo(name, inSpace) {
        const want = inSpace || space
        if (want === space) {
            for (let i = 0; i < projects.count; ++i)
                if (projects.get(i).name === name)
                    return projects.get(i)
            for (let i = 0; i < archived.count; ++i)
                if (archived.get(i).name === name)
                    return archived.get(i)
        }
        return (projectsBySpace[want] || []).concat(archivedBySpace[want] || []).find(p => p.name === name) || null
    }

    function isArchived(name, inSpace) {
        if (inSpace && inSpace !== space)
            return (archivedBySpace[inSpace] || []).some(p => p.name === name)
        for (let i = 0; i < archived.count; ++i)
            if (archived.get(i).name === name)
                return true
        return false
    }

    function openCount() {
        let n = 0
        for (let i = 0; i < projects.count; ++i)
            n += projects.get(i).cards
        return n
    }

    function loadReadAt() {
        call("spaces", {}, list => {
            for (const s of list || [])
                for (let i = 0; i < spaces.count; ++i)
                    if (spaces.get(i).slug === s.slug)
                        spaces.setProperty(i, "readAt", s.read_at || "")
        }, () => {})
    }

    function spaceInfo(slug) {
        for (let i = 0; i < spaces.count; ++i)
            if (spaces.get(i).slug === slug)
                return spaces.get(i)
        return null
    }

    function loadProjects() {
        if (!space.length)
            return
        const at = space
        call("projects", { space: at }, list => {
            if (at !== space)
                return
            keepIcons(at, list)
            const rows = (list || []).map(p => ({ key: p.name, name: p.name, tint: p.tint === null || p.tint === undefined ? -1 : p.tint, archived: !!p.archived, cards: p.cards || 0 }))
            syncModel(archived, rows.filter(p => p.archived))
            const open = rows.filter(p => !p.archived)
            if (sorts.projects !== "smart") {
                syncModel(projects, open)
                forgotten.clear()
                return
            }
            call("projectActivity", { space: at }, list => {
                if (at !== space)
                    return
                const when = {}
                for (const p of list || [])
                    when[p.name] = p.active_at || ""
                const g = arrange(open, r => when[r.name] || "", true)
                syncModel(projects, g.front)
                syncModel(forgotten, g.forgotten)
            })
        })
    }

    function doneQuery(q) {
        const ids = { week: "this-week", month: "this-month", year: "this-year" }
        return Object.assign({}, q, { period: ids[donePeriod] || "this-week", from: null, to: null })
    }

    function withDone(q, cards) {
        const marks = marksIn(q, 5)
        call("done", Object.assign(doneQuery(q), { marks: marks || q.marks }), view => {
            donePeriods = view.periods || []
            doneLabel = view.period ? view.period.label : ""
            cards(marks ? view.cards || [] : [], !marks ? 0 : view.period ? view.period.count : null)
        }, () => cards(null, null))
    }

    function boardQuery() {
        return { space: space, projects: chosen.map(p => p.name).filter((name, i, all) => all.indexOf(name) === i), kinds: kind.length ? [kind] : [], marks: mark.length ? [mark] : [], assignee: assignee.length ? assignee : null, done: donePage }
    }

    function keepTotals(found) {
        const totals = found.map((lv, i) => lv ? Math.max(lv.total || 0, lv.cards.length) : 0)
        if (JSON.stringify(totals) !== JSON.stringify(laneTotals))
            laneTotals = totals
    }

    property bool swapping: false
    property string laidFor: ""
    signal laid()

    function lay(rows) {
        const asked = JSON.stringify([allSpaces, allSpaces ? "" : space, chosenKey, kind, mark, laneMarks, assignee, donePeriod])
        swapping = asked !== laidFor
        laidFor = asked
        for (let i = 0; i < 6; ++i)
            syncModel(lanes[i], rows[i])
        if (swapping)
            laid()
        swapping = false
    }

    function loadEvery() {
        const q = boardQuery()
        const ask = doneQuery(q)
        delete ask.space
        const stamp = boardAsked()
        const marks = marksIn(q, 5)
        call("boardAll", ask, b => {
            if (marks && marks.length === q.marks.length)
                return layEvery(b, stamp)
            if (!marks)
                return layEvery(withoutDone(b), stamp)
            call("boardAll", Object.assign({}, ask, { marks: marks }), only => {
                const own = (only.lanes || []).find(l => l.lane === "done")
                b.lanes = (b.lanes || []).filter(l => l.lane !== "done").concat(own ? [own] : [])
                b.done = only.done
                layEvery(b, stamp)
            })
        })
    }

    function onlyChosen(found) {
        if (chosen.length)
            for (const lv of found)
                if (lv) {
                    lv.cards = lv.cards.filter(c => isChosen(c.space, c.project))
                    lv.total = lv.cards.length
                }
        return found
    }

    function withoutDone(b) {
        const lv = (b.lanes || []).find(l => l.lane === "done")
        if (lv) {
            lv.cards = []
            lv.total = 0
        }
        if (b.done && b.done.period)
            b.done.period.count = 0
        return b
    }

    function layEvery(b, stamp) {
        if (!allSpaces || boardAsked() !== stamp)
            return
        const missing = b.unread || []
        if (b.done) {
            donePeriods = b.done.periods || []
            doneLabel = b.done.period ? b.done.period.label : ""
            const lv = (b.lanes || []).find(l => l.lane === "done")
            if (lv && b.done.period && b.done.period.count !== undefined)
                lv.total = b.done.period.count
        }
        const found = sift(onlyChosen(laneIds.map(id => (b.lanes || []).find(l => l.lane === id))))
        keepTotals(found)
        lay(found.map(lv => lv ? lv.cards.map(c => Object.assign(row(c), { key: c.space + "/" + c.key, space: c.space })) : []))
        boardSpaces = Math.max(spaces.count, (b.spaces || []).length)
        boardUnread = missing
        boardRev++
    }

    function loadBoard() {
        if (allSpaces)
            return loadEvery()
        if (!space.length)
            return
        const q = boardQuery()
        const stamp = boardAsked()
        call("board", q, got => withDone(q, (cards, count) => {
            const b = got
            if (cards) {
                const lv = (b.lanes || []).find(l => l.lane === "done")
                if (lv) {
                    lv.cards = cards
                    lv.total = count === null || count === undefined ? cards.length : count
                }
            }
            if (q.space !== space || boardAsked() !== stamp)
                return
            const found = sift(laneIds.map(id => (b.lanes || []).find(l => l.lane === id)))
            keepTotals(found)
            const labels = laneLabels.slice()
            for (let i = 0; i < 6; ++i) {
                const lv = (b.lanes || []).find(l => l.lane === laneIds[i])
                if (lv && lv.label)
                    labels[i] = lv.label
            }
            lay(found.map(lv => lv ? lv.cards.map(row) : []))
            if (JSON.stringify(labels) !== JSON.stringify(laneLabels))
                laneLabels = labels
            boardSpaces = 1
            boardUnread = got.read_at === null ? [q.space] : []
            boardRev++
        }))
    }

    function loadWaiting() {
        const asked = waitingWrites
        call("waiting", {}, list => {
            if (asked !== waitingWrites) {
                Qt.callLater(loadWaiting)
                return
            }
            waitingRows = (list || []).map(w => Object.assign(row(w.card), { reason: w.reason, ask: w.ask || "", settled: w.settled ? JSON.stringify({ state: w.settled.state, agents: pairOf(w.settled), builders: w.settled.builders || [], at: w.settled.at || "" }) : "", pinned: !!w.pinned, pinnedAt: w.pinned_at || "", waitsAt: w.waits_at || "", key: w.card.space + "/" + w.card.key, cardKey: w.card.key })).filter(stillWaits)
            layWaiting()
            sortUnheard()
            call("waitingUnread", {}, list => waitingUnread = list || [], () => waitingUnread = [])
        })
    }

    function checks(w) {
        return w.reason === "check" || w.reason === "validating"
    }

    function stillWaits(w) {
        if (checks(w) ? !w.mark.length && w.lane === "validating" : w.reason !== "due" || w.due.length && w.lane !== "done")
            return true
        if (w.pinned)
            w.reason = "pinned"
        return w.pinned
    }

    function waitingOrder(rows, newest) {
        const time = w => Date.parse(w.waitsAt) || Date.parse(w.lastAt) || 0
        const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0
        const dated = (a, b) => !!b.due - !!a.due || compare(a.due, b.due)
        const byKey = (a, b) => {
            const [x, y] = [a, b].map(w => w.cardKey.split("-"))
            return compare(a.space, b.space) || compare(x[0], y[0]) || x[1] - y[1]
        }
        return rows.map(w => ({ w: w, time: time(w) }))
            .sort((a, b) => b.w.pinned - a.w.pinned
                || (a.w.pinned ? compare(a.w.pinnedAt, b.w.pinnedAt) || byKey(a.w, b.w) : dated(a.w, b.w) || (a.time - b.time || byKey(a.w, b.w)) * (newest ? -1 : 1)))
            .map(x => x.w)
    }

    function layWaiting() {
        const on = {}
        for (const w of waitingRows)
            if (w.pinned)
                on[w.key] = true
        if (JSON.stringify(on) !== JSON.stringify(pins))
            pins = on
        syncModel(waiting, waitingOrder(waitingRows, waitingNewest))
        waitingRev++
    }

    function turnWaiting(newest) {
        if (waitingNewest === newest)
            return
        waitingNewest = newest
        layWaiting()
        waitingLaid()
    }

    function setWaitingNewest(on) {
        turnWaiting(on)
        saveSettings({ waiting: on ? "newest" : "oldest" })
    }

    function waitingRow(full) {
        return waitingRows.find(w => w.key === full) || null
    }

    function patchWaiting(full, change) {
        waitingWrites++
        const w = waitingRow(full)
        const away = markedAway[full]
        if (!w && away && change.mark === "") {
            delete markedAway[full]
            waitingRows = waitingRows.concat([Object.assign(away, change)])
            layWaiting()
            return
        }
        if (!w)
            return
        const was = Object.assign({}, w)
        for (const k in change)
            if (k in w)
                w[k] = change[k]
        if (w.reason === "pinned" && w.lane === "validating" && change.mark === "")
            w.reason = "check"
        if (!stillWaits(w)) {
            if (w.lane === "validating")
                markedAway[full] = was
            waitingRows = waitingRows.filter(x => x !== w)
        }
        layWaiting()
    }

    function runSearch() {
        if (!seeks) {
            results.clear()
            searched = ""
            return
        }
        const q = query
        call("search", { query: q }, list => {
            if (q !== query)
                return
            syncModel(results, (list || []).map(c => Object.assign(row(c), { key: c.space + "/" + c.key, cardKey: c.key })))
            searched = q
        })
    }

    function search(q) {
        seekClock.stop()
        query = q
        Qt.callLater(runSearch)
    }

    function searchTyped(q) {
        query = q
        if (seeks) {
            seekClock.restart()
            return
        }
        seekClock.stop()
        runSearch()
    }

    function loadPeople(slug) {
        call("people", { space: slug }, list => {
            const by = Object.assign({}, peopleBySpace)
            by[slug] = (list || []).map(p => ({ username: p.username, name: p.name, avatar: fileUrl(p.avatar), role: p.role || "member", projects: p.projects || null, roles: p.roles || [] }))
            peopleBySpace = by
            if (slug === space)
                syncModel(people, by[slug].map(p => ({ key: p.username, username: p.username, name: p.name, avatar: p.avatar, role: p.role, roleWords: rolesSaid(p) })))
            peopleRev++
            if (dropStranger())
                loadBoard()
        })
    }

    function person(username, inSpace) {
        peopleRev
        if (!username)
            return null
        const lists = [peopleBySpace[inSpace || space] || []].concat(Object.values(peopleBySpace))
        for (const l of lists)
            for (const p of l)
                if (p.username === username)
                    return p
        return null
    }

    function avatarOf(username, inSpace) {
        const p = person(username, inSpace)
        return p ? p.avatar : ""
    }

    function opens(p, project) {
        return !p.projects || p.projects.indexOf(project) >= 0
    }

    function peopleHere() {
        peopleRev
        const seen = {}
        const out = []
        const lists = chosen.length ? chosen.map(c => (peopleBySpace[c.space] || []).filter(p => opens(p, c.name))) : allSpaces ? Object.values(peopleBySpace) : [peopleBySpace[space] || []]
        for (const list of lists)
            for (const p of list)
                if (!seen[p.username]) {
                    seen[p.username] = true
                    out.push(p)
                }
        return out
    }

    function dropStranger() {
        if (!assignee.length || !chosen.length || chosen.some(c => !peopleBySpace[c.space]) || peopleHere().some(p => p.username === assignee))
            return false
        assignee = ""
        return true
    }

    function peopleForCards(q, keys) {
        let out = null
        for (const k of keys || []) {
            const c = card && (card.key === k || card.space + "/" + card.key === k) ? card : rowOf(k)
            if (!c)
                continue
            const list = peopleMatching(q, c.space, c.project)
            out = out === null ? list : out.filter(p => list.some(x => x.username === p.username))
        }
        return out === null ? peopleMatching(q, card ? card.space : "", card ? card.project : "") : out
    }

    function peopleMatching(q, inSpace, project) {
        peopleRev
        const want = (q || "").toLowerCase()
        const list = (peopleBySpace[inSpace || space] || []).filter(p => !project || opens(p, project))
        return list.filter(p => !want.length || p.name.toLowerCase().indexOf(want) >= 0 || p.username.toLowerCase().indexOf(want) >= 0
            || p.name.toLowerCase().split(/\s+/).some(w => w.indexOf(want) === 0))
    }

    property var openTalks: ({})
    property string answeredTalk: ""
    property real turnDue: 0

    property Timer turnClock: Timer {
        onTriggered: backend.turnsPassed()
    }

    function clock() {
        return mode === "fixture" ? now : Date.now()
    }

    function unseen(turn) {
        return !!turn && (turn.state === "waiting" || turn.state === "sent") && !!turn.unseen_at && clock() >= Date.parse(turn.unseen_at)
    }

    function watchTurn(at) {
        const t = Date.parse(at)
        if (mode === "fixture" || isNaN(t) || t <= clock() || turnClock.running && turnDue <= t)
            return
        turnDue = t
        turnClock.interval = Math.min(t - clock() + 50, 2147483647)
        turnClock.restart()
    }

    function turnsPassed() {
        for (const model of lanes.concat([waiting, results]))
            for (let i = 0; i < model.count; ++i) {
                const at = model.get(i).unseenAt
                if (!at || !at.length)
                    continue
                if (clock() >= Date.parse(at)) {
                    model.setProperty(i, "handling", "unseen")
                    model.setProperty(i, "unseenAt", "")
                } else {
                    watchTurn(at)
                }
            }
        if (cardData && openKey.length)
            applyCard(cardData)
    }

    function showTalk(id, on) {
        const next = Object.assign({}, openTalks)
        if (on)
            next[id] = true
        else
            delete next[id]
        openTalks = next
    }

    function agentNamed(via) {
        return Agents.agentOf(via).name
    }

    function namesSaid(names) {
        return names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names[names.length - 1]
    }

    property string goWith: "claude"

    function goFirst(agents) {
        return agents.filter(a => a === goWith).concat(agents.filter(a => a !== goWith))
    }

    function pairOf(talk) {
        return [talk.agent, talk.other].filter(a => !!a)
    }

    property var handlingBy: ({})
    property var handlingSeen: ({})

    function keepHandling() {
        handlingBy = Object.assign({}, handlingSeen)
    }

    function handlingOf(slug, key) {
        return handlingBy[slug + "/" + key] || null
    }

    function peopleOf(list) {
        const out = list.filter(p => p.username || p.name).map(p => ({ who: p.username || "", name: p.name || "", agent: !!p.agent, via: p.agent ? p.via || "" : "", at: p.at || "" }))
        return out.length ? JSON.stringify(out) : ""
    }

    function row(c) {
        const last = c.last || null
        const seenKey = (c.space || space) + "/" + c.key
        const had = handlingSeen[seenKey]
        if (c.handling)
            handlingSeen[seenKey] = { mode: c.handling.state || "", on: c.handling.on || "", via: last && last.agent ? last.via || "" : "" }
        else
            delete handlingSeen[seenKey]
        if (JSON.stringify(had || null) !== JSON.stringify(handlingSeen[seenKey] || null))
            Qt.callLater(keepHandling)
        const next = c.turn && c.lane !== "done" && !(c.handling && c.handling.state === "waiting" && c.handling.on) ? c.turn : null
        const late = unseen(next)
        const ahead = next && !late && next.unseen_at && next.state !== "taken" ? next.unseen_at : ""
        if (ahead.length)
            watchTurn(ahead)
        return {
            key: c.key,
            cardKey: c.key,
            space: c.space || "",
            kind: c.kind || "task",
            title: c.title || "",
            lane: c.lane || "new",
            project: c.project || "",
            tint: c.tint === null || c.tint === undefined ? -1 : c.tint,
            assignee: c.assignee || "",
            avatar: fileUrl(c.assignee_avatar),
            due: c.due || "",
            overdue: !!c.overdue,
            mark: c.mark || "",
            lastWho: last ? (last.username || "") : "",
            lastName: last ? (last.name || "") : "",
            lastAgent: last ? !!last.agent : false,
            lastVia: last ? (last.via || "") : "",
            lastAt: last ? (last.at || "") : "",
            lastWhat: last ? (last.what || "") : "",
            people: peopleOf(c.people && c.people.length ? c.people : last ? [last] : []),
            comments: c.comments === null || c.comments === undefined ? -1 : c.comments,
            queued: !!c.queued,
            handling: next ? (late ? "unseen" : "turn") : c.handling ? c.handling.state || "" : "",
            handlingOn: !next && c.handling && c.handling.on ? c.handling.on : "",
            handlingVia: next ? next.to || "" : last && last.agent ? last.via || "" : "",
            unseenAt: ahead,
            reason: ""
        }
    }

    function syncModel(model, items) {
        if (model.count === 0) {
            if (items.length)
                model.append(items)
            return
        }
        const want = {}
        for (const it of items)
            want[it.key] = true
        const keys = []
        for (let i = 0; i < model.count; ++i)
            keys.push(model.get(i).key)
        let at = keys.length - 1
        while (at >= 0) {
            if (want[keys[at]]) {
                --at
                continue
            }
            let from = at
            while (from > 0 && !want[keys[from - 1]])
                --from
            model.remove(from, at - from + 1)
            keys.splice(from, at - from + 1)
            at = from - 1
        }
        for (let i = 0; i < items.length; ++i) {
            const it = items[i]
            if (i === keys.length) {
                model.append(items.slice(i))
                return
            }
            if (keys[i] === it.key) {
                setRow(model, i, it)
                continue
            }
            const j = keys.indexOf(it.key, i + 1)
            if (j >= 0) {
                model.move(j, i, 1)
                keys.splice(i, 0, keys.splice(j, 1)[0])
                setRow(model, i, it)
            } else {
                model.insert(i, it)
                keys.splice(i, 0, it.key)
            }
        }
    }

    function setRow(model, i, it) {
        const old = model.get(i)
        for (const k in it) {
            if (old[k] !== it[k] && typeof it[k] !== "object") {
                model.set(i, it)
                return
            }
        }
    }

    function findCard(key) {
        for (let l = 0; l < 6; ++l)
            for (let i = 0; i < lanes[l].count; ++i)
                if (lanes[l].get(i).key === key)
                    return { lane: l, index: i }
        if (allSpaces && key.indexOf("/") < 0) {
            const there = (openKey === key && openSpace.length ? openSpace : space) + "/" + key
            for (let l = 0; l < 6; ++l)
                for (let i = 0; i < lanes[l].count; ++i)
                    if (lanes[l].get(i).key === there)
                        return { lane: l, index: i }
        }
        return null
    }

    function renamed(slug, from, to) {
        if (slug === space) {
            const at = findCard(from)
            if (at)
                lanes[at.lane].setProperty(at.index, "key", to)
        }
        cardRenamed(slug + "/" + from, slug + "/" + to)
        if (openSpace === slug && openKey === from) {
            renaming = true
            openKey = to
            openRef = slug + "/" + to
            renaming = false
            if (card && card.key === from)
                card = Object.assign({}, card, { key: to })
        }
    }

    function openCard(slug, key) {
        if (!key.length) {
            closeCard()
            return
        }
        const at = slug || space
        if (card && openSpace === at && openKey === key && card.key === key) {
            loadCard()
            return
        }
        openSpace = at
        openKey = key
        openRef = at + "/" + key
        card = null
        thread.clear()
        forgetFiles()
        sought = false
        soughtAway = false
        soughtNo = ""
        promptly(Math.max(1, prompt), loadCard)
        if (openSpace !== space && peopleBySpace[openSpace] === undefined)
            loadPeople(openSpace)
    }

    function closeCard() {
        openKey = ""
        openSpace = ""
        openRef = ""
        card = null
        sought = false
        soughtAway = false
        soughtNo = ""
        thread.clear()
        forgetFiles()
    }

    function seek() {
        if (!sought)
            return
        if (outOfReach(openSpace)) {
            if (!soughtAway)
                failed(openKey + " isn't on this device yet. It opens here once P99 is back online.")
            soughtAway = true
            return
        }
        loadCard()
    }

    function forgetFiles() {
        attachments.clear()
        cardFiles = []
        fileShown = {}
        fileFailed = {}
        fileQueue = []
        filesComing = []
        filesOpening = {}
        framesGiven = {}
        filesBeside = []
    }

    function loadCard() {
        if (!openKey.length)
            return
        const s = openSpace, k = openKey
        call("card", { space: s, key: k }, d => {
            if (s !== openSpace || k !== openKey)
                return
            sought = false
            applyCard(d)
            loadMore()
        }, err => {
            if (s !== openSpace || k !== openKey)
                return
            if (err && err.kind === "NoCard" && card === null) {
                if (soughtNo.length) {
                    failed(soughtNo)
                    soughtNo = ""
                    return
                }
                const first = !sought
                sought = true
                if (first && outOfReach(s))
                    seek()
                return
            }
            fail(err)
        })
    }

    function setNewestFirst(on) {
        newestFirst = on
        if (cardData)
            applyCard(cardData)
    }

    function applyCard(d) {
        cardData = d
        const sum = d.summary || {}
        const filer = d.filed_by || d.reporter || null
        const same = card && card.key === sum.key && card.space === sum.space ? card : null
        cardSettling()
        card = {
            space: sum.space, key: sum.key, kind: sum.kind, title: sum.title, lane: sum.lane, project: sum.project || "",
            tint: sum.tint === null || sum.tint === undefined ? -1 : sum.tint,
            assignee: d.assignee ? (d.assignee.username || "") : (sum.assignee || ""),
            assigneeName: d.assignee ? d.assignee.name : "",
            due: sum.due || "", overdue: !!sum.overdue, mark: sum.mark || "", markNote: d.mark_note || (same && same.mark === (sum.mark || "") ? same.markNote : ""),
            page: d.page || "",
            reporter: filer ? (filer.username || "") : "", reporterName: filer ? filer.name : "",
            reporterAgent: filer ? !!filer.agent : false, reporterVia: filer ? filer.via || "" : "",
            body: d.body || "", blocks: Md.blocks(d.body || ""),
            created: d.created_at || "", updated: d.updated_at || "", fresh: d.fresh !== false, read: d.read !== false,
            comments: (d.comments || []).length, queued: !!sum.queued,
            links: d.links || (same ? same.links : []), duplicateOf: d.duplicate_of || (same ? same.duplicateOf : ""),
            gate: gateOf(d)
        }
        const rows = []
        const comments = d.comments || []
        const between = {}
        for (const c of comments)
            if (c.to)
                between[c.id] = true
        const plan = planOf(d)
        takeFiles(d)
        const byParent = {}
        for (const c of comments) {
            const p = c.parent === null || c.parent === undefined || between[c.id] || between[c.parent] ? 0 : c.parent
            if (!byParent[p])
                byParent[p] = []
            byParent[p].push(c)
        }
        const lately = c => (byParent[c.id] || []).map(lately).reduce((a, b) => a > b ? a : b, c.created_at)
        const top = (byParent[0] || []).map(c => ({ t: newestFirst ? lately(c) : c.created_at, c: c })).concat((d.events || []).map((e, i) => ({ t: e.at, e: e, i: i })))
        if (d.talk && d.talk.state === "stopped" && d.talk.ask)
            top.push({ t: d.talk.at, stop: d.talk })
        top.sort((a, b) => a.t < b.t ? -1 : a.t > b.t ? 1 : 0)
        if (newestFirst)
            top.reverse()
        const add = (c, depth) => {
            rows.push(commentRow(c, depth))
            for (const r of (byParent[c.id] || []).slice().sort((a, b) => a.created_at < b.created_at ? -1 : 1))
                add(r, Math.min(depth + 1, 1))
        }
        const names = joinedNames(comments)
        let run = []
        const endRun = () => {
            if (run.length > 1)
                rows.push(talkRow(d, run, names))
            else if (run.length)
                rows.push(quietRow(d, run[0], false))
            run = []
        }
        for (const x of top) {
            if (x.c && x.c.to && x.c.id !== plan) {
                run.push(x.c)
                continue
            }
            endRun()
            if (x.stop)
                rows.push(stopRow(x.stop))
            else if (x.c && x.c.to)
                rows.push(quietRow(d, x.c, true))
            else if (x.c)
                add(x.c, 0)
            else
                rows.push(eventRow(x.e, x.i))
        }
        endRun()
        syncModel(thread, rows)
        const said = {}
        for (const c of comments) {
            said[c.id] = true
            for (const id of c.attachments || [])
                said["file" + id] = true
        }
        syncModel(attachments, (d.attachments || []).filter(a => !said["file" + a.id] && !(a.comment && said[a.comment])).map(a => ({
            key: String(a.id), id: a.id, name: a.name, contentType: a.content_type || "", bytes: a.bytes || 0, role: a.role || "file",
            image: (a.content_type || "").indexOf("image/") === 0, url: fileShown[a.id] || ""
        })))
        cardSettled()
    }

    function takeFiles(d) {
        const shown = Object.assign({}, fileShown)
        let more = false
        cardFiles = (d.attachments || []).map(a => {
            const type = a.content_type || ""
            if (a.path && shown[a.id] !== fileUrl(a.path)) {
                shown[a.id] = fileUrl(a.path)
                more = true
            }
            if (a.frame && a.frame_path && shown[-a.id] !== fileUrl(a.frame_path)) {
                shown[-a.id] = fileUrl(a.frame_path)
                more = true
            }
            return { id: a.id, name: a.name, contentType: type, bytes: a.bytes || 0, comment: a.comment || 0, image: type.indexOf("image/") === 0, video: type.indexOf("video/") === 0, frame: a.frame === true, bare: a.frame === false, seconds: a.seconds || 0 }
        })
        if (more)
            fileShown = shown
    }

    function fileOf(id) {
        return cardFiles.find(f => f.id === id) || null
    }

    function filesIn(c, named) {
        const own = (c.attachments || []).concat(cardFiles.filter(f => f.comment === c.id).map(f => f.id))
        const all = own.filter(id => !c.voice || id !== c.voice.file).concat(named).filter((id, i, list) => list.indexOf(id) === i).map(fileOf).filter(f => f)
        return all.filter(f => f.image || f.video).concat(all.filter(f => !f.image && !f.video))
    }

    function sizeSaid(bytes) {
        return bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(bytes / 1024)) + " KB"
    }

    function longSaid(seconds) {
        return seconds > 0 ? Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0") : ""
    }

    function commentRow(c, depth) {
        const a = c.author || {}
        const read = Md.cited(c.body, id => fileOf(id) !== null)
        return {
            key: "c" + c.id, type: "comment", id: c.id, parent: c.parent === null || c.parent === undefined ? 0 : c.parent, depth: depth,
            who: a.username || "", name: a.name || "", avatar: fileUrl(a.avatar), agent: !!a.agent, via: a.via || "",
            at: c.created_at || "", body: c.body || "", blocks: c.voice && c.voice.alone ? "[]" : JSON.stringify(Md.blocks(read.text)), voice: c.voice ? JSON.stringify(c.voice) : "",
            files: JSON.stringify(filesIn(c, read.ids)), reactions: JSON.stringify(c.reactions || []), said: "", to: "", talk: ""
        }
    }

    function planOf(d) {
        if (d.talk)
            return d.talk.comment || 0
        const last = (d.turns || []).slice(-1)[0]
        return last && last.kind !== "comment" ? last.comment || 0 : 0
    }

    function gateOf(d) {
        const gate = { asked: null, state: "", agents: [], builders: [], plan: 0, at: "" }
        const talk = d.talk || null
        const said = d.comments || []
        const asked = d.answer_to || null
        if (asked && asked.author && said.some(c => c.to)) {
            const about = asked.comment ? said.find(c => c.id === asked.comment) : null
            const me = spaceInfo(openSpace)
            gate.asked = { who: asked.author.username || "", name: asked.author.name || asked.author.username || "Someone", avatar: fileUrl(asked.author.avatar), mine: !!asked.author.username && !!me && asked.author.username === me.me,
                comment: about ? about.id : 0, what: (about ? about.body : d.summary.title).replace(/\s+/g, " ").trim().slice(0, 160) }
        }
        if (talk && (talk.state === "agreed" || talk.state === "stopped") && answeredTalk !== openRef + "|" + talk.at) {
            gate.state = talk.state
            gate.agents = pairOf(talk)
            gate.builders = talk.builders || []
            gate.plan = talk.comment || 0
            gate.at = talk.at || ""
            return gate
        }
        const open = (d.turns || []).filter(t => t.kind !== "agreed" && !(t.kind === "no" && t.from) && (t.state === "waiting" || t.state === "sent" || t.state === "taken"))
        const turn = open.filter(t => t.mine).pop() || open.pop() || null
        for (const t of open)
            if (t.unseen_at && t.state !== "taken")
                watchTurn(t.unseen_at)
        if (turn) {
            gate.state = unseen(turn) ? "unseen" : "turn"
            gate.agents = [turn.to]
        }
        return gate
    }

    function agentsIn(c) {
        return [c.author ? c.author.via || "" : "", c.to]
    }

    function joinedNames(comments) {
        const out = []
        for (const c of comments.filter(c => c.to).sort((a, b) => a.id - b.id))
            for (const via of agentsIn(c))
                if (!out.some(x => x.name === agentNamed(via)))
                    out.push({ name: agentNamed(via), via: via })
        return out
    }

    function saidTo(d, c, plan) {
        const a = c.author || {}
        const turn = (d.turns || []).filter(t => t.comment === c.id && t.kind === "comment").pop() || null
        const read = Md.cited(c.body, id => fileOf(id) !== null)
        return { id: c.id, who: a.username || "", name: a.name || "", avatar: fileUrl(a.avatar), agent: !!a.agent, via: a.via || "", at: c.created_at || "", to: c.to,
            blocks: Md.blocks(read.text), files: filesIn(c, read.ids), reactions: (c.reactions || []).filter(r => r.count > 0), plan: plan, late: unseen(turn) }
    }

    function quietRow(d, c, plan) {
        return Object.assign(commentRow(c, 0), { type: "said", to: c.to, talk: JSON.stringify([saidTo(d, c, plan)]) })
    }

    function talkRow(d, run, names) {
        const first = Math.min(...run.map(c => c.id))
        const here = {}
        for (const c of run)
            for (const via of agentsIn(c))
                here[agentNamed(via)] = true
        const met = names.filter(x => here[x.name])
        const late = run.map(c => c.created_at || "").sort().pop()
        return Object.assign(eventRow({ at: late, said: namesSaid(met.map(x => x.name)) + ", " + run.length + " messages" }, 0), {
            key: "t" + first, type: "talk", to: JSON.stringify(met.map(x => x.via)), talk: JSON.stringify(run.map(c => saidTo(d, c, false))) })
    }

    function stopRow(talk) {
        const lines = String(talk.ask).split("\n").filter(l => l.length)
        const why = lines[0].slice(lines[0].indexOf(": ") + 2)
        return Object.assign(eventRow({ at: talk.at, said: namesSaid(pairOf(talk).map(agentNamed)) + " don't agree" }, 0), {
            key: "stop", type: "stop", to: JSON.stringify(pairOf(talk)), talk: JSON.stringify(lines.length > 1 ? [why.charAt(0).toUpperCase() + why.slice(1)].concat(lines.slice(1)) : lines) })
    }

    function eventRow(e, i) {
        const a = e.actor || {}
        return {
            key: "e" + i + "-" + e.at, type: "event", id: 0, parent: 0, depth: 0,
            who: a.username || "", name: a.name || "", avatar: fileUrl(a.avatar), agent: !!a.agent, via: a.via || "",
            at: e.at || "", body: "", blocks: "[]", voice: "", files: "[]", reactions: "[]", said: e.said || "", to: "", talk: ""
        }
    }

    function ref(key) {
        if (key.indexOf("/") > 0) {
            const cut = key.indexOf("/")
            return { space: key.slice(0, cut), key: key.slice(cut + 1) }
        }
        return { space: openKey === key && openSpace.length ? openSpace : space, key: key }
    }

    function drop(key, why, done) {
        move(key, "done", 0, { mark: "cross", note: why }, done)
    }

    function move(key, laneId, index, extra, done) {
        const at = findCard(key)
        const to = laneIds.indexOf(laneId)
        let before = null, after = null
        if (at && to >= 0) {
            const item = lanes[at.lane].get(at.index)
            const copy = {}
            for (const k of ["key", "cardKey", "space", "kind", "title", "lane", "project", "tint", "assignee", "avatar", "due", "overdue", "mark", "lastWho", "lastName", "lastAgent", "lastVia", "lastAt", "lastWhat", "people", "comments", "queued", "handling", "handlingOn", "handlingVia", "unseenAt", "reason"])
                copy[k] = item[k]
            copy.lane = laneId
            if (extra && extra.mark)
                copy.mark = extra.mark
            lanes[at.lane].remove(at.index)
            const target = lanes[to]
            const i = Math.max(0, Math.min(index === undefined || index < 0 ? 0 : index, target.count))
            target.insert(i, copy)
            before = i + 1 < target.count ? target.get(i + 1).key : null
            after = i > 0 ? target.get(i - 1).key : null
        }
        if (card && card.key === key) {
            const c = Object.assign({}, card)
            c.lane = laneId
            if (extra && extra.mark) {
                c.mark = extra.mark
                c.markNote = extra.note || ""
            }
            card = c
        }
        cardMoved(key, laneId)
        const r = ref(key)
        patchWaiting(r.space + "/" + r.key, extra && extra.mark ? { lane: laneId, mark: extra.mark } : { lane: laneId })
        write("move", { card: r, to: { lane: laneId, before: before, after: after, note: extra && extra.note ? extra.note : null, mark: extra && extra.mark ? extra.mark : null } }, done)
    }

    function laneOf(key) {
        const at = findCard(key)
        return at ? laneIds[at.lane] : card && card.key === key ? card.lane : ""
    }

    function newCard(fields, done) {
        const where = fields.space || space
        const landed = k => {
            const r = { space: where, key: k }
            if (fields.assignee)
                write("assign", { card: { space: r.space, key: k }, username: fields.assignee })
            if (fields.due)
                write("due", { card: { space: r.space, key: k }, due: fields.due })
            if (fields.files && fields.files.length)
                write("attach", { card: { space: r.space, key: k }, files: localFiles(fields.files) })
            cardCreated(r.space, k)
            if (done)
                done(r)
        }
        call("newCard", { space: where, project: fields.project, kind: fields.kind, title: fields.title, body: fields.body || "" }, r => {
            if (r && r.key)
                landed(r.key)
            else if (r && r.uid) {
                const by = Object.assign({}, filing)
                by[r.uid] = landed
                filing = by
            }
        }, err => fail(err))
    }

    function comment(key, body, parent, done, refused, files, voice) {
        const r = ref(key)
        const said = { body: body, parent: parent > 0 ? parent : null }
        if (files && files.length)
            said.files = files
        if (voice)
            said.voice = voice
        const about = "clips " + r.space + "/" + r.key
        const flight = said.files && !demo ? lift(about, flightLimits.upload) : 0
        write("comment", { card: r, comment: said }, done, err => {
            land(flight)
            if (refused)
                refused(err)
        })
    }

    function sendingFiles(key) {
        const r = ref(key)
        return flyingAbout("clips " + r.space + "/" + r.key)
    }

    function react(key, commentId, emoji, on) {
        for (let i = 0; i < thread.count; ++i) {
            const r = thread.get(i)
            if (r.type === "comment" && r.id === commentId) {
                const list = JSON.parse(r.reactions)
                let x = list.find(y => y.emoji === emoji)
                if (!x && on) {
                    x = { emoji: emoji, count: 0, mine: false, by: [], givers: [] }
                    list.push(x)
                }
                if (x && x.mine !== on) {
                    x.mine = on
                    x.count += on ? 1 : -1
                }
                thread.setProperty(i, "reactions", JSON.stringify(list.filter(y => y.count > 0)))
            }
        }
        write("react", { card: ref(key), comment: commentId, emoji: emoji, on: on })
    }

    function patchCard(key, change) {
        if (card && card.key === key)
            card = Object.assign({}, card, change)
        const at = findCard(key)
        if (at)
            for (const k in change)
                if (k in lanes[at.lane].get(at.index))
                    lanes[at.lane].setProperty(at.index, k, change[k])
        const r = ref(key)
        patchWaiting(r.space + "/" + r.key, change)
    }

    function assign(key, username) {
        patchCard(key, { assignee: username || "", avatar: avatarOf(username) })
        write("assign", { card: ref(key), username: username || null })
    }

    function setDue(key, day) {
        patchCard(key, { due: day || "" })
        write("due", { card: ref(key), due: day || null })
    }

    function setMarkOn(key, value, note, done) {
        patchCard(key, { mark: value || "", markNote: note || "" })
        write("mark", { card: ref(key), mark: value || null, note: note || null }, done)
    }

    function markAnswer(key, value, note, done) {
        setMarkOn(key, value, note, done)
        offered("Marked " + (value === "check" ? "✓" : "✗") + " ·", "Undo", () => setMarkOn(key, "", ""))
    }

    function edit(key, change, done, refused) {
        const c = {}
        if (change.title !== undefined)
            c.title = change.title
        if (change.body !== undefined) {
            c.body = change.body
            c.blocks = Md.blocks(change.body)
        }
        if (change.kind !== undefined)
            c.kind = change.kind
        if (change.project !== undefined)
            c.project = change.project
        patchCard(key, c)
        write("edit", { card: ref(key), edit: { title: change.title === undefined ? null : change.title, body: change.body === undefined ? null : change.body, kind: change.kind === undefined ? null : change.kind, project: change.project === undefined ? null : change.project } }, done, refused)
    }

    function localFiles(urls) {
        let list = Array.from(urls || [], u => String(u))
        if (list.some(s => s.indexOf("content:") === 0) && typeof p99Files !== "undefined" && p99Files)
            list = Array.from(p99Files.localCopies(list), s => String(s))
        return list.map(s => s.indexOf("file://") === 0 ? decodeURIComponent(s.slice(7)) : s)
    }

    function uploading(key) {
        const r = ref(key)
        return flyingAbout("upload " + r.space + "/" + r.key)
    }

    function attach(key, urls) {
        const r = ref(key)
        const files = localFiles(urls)
        if (!files.length)
            return 0
        write("attach", { card: r, files: files })
        return demo ? 0 : lift("upload " + r.space + "/" + r.key, flightLimits.upload)
    }

    function fetching(id) {
        return flyingAbout("file " + openSpace + "/" + id)
    }

    function openAttachment(id, beside) {
        const a = fileOf(id)
        if (!a)
            return
        const strip = idsOf(attachments)
        filesBeside = beside && beside.length ? beside : strip.indexOf(id) >= 0 ? strip : cardFiles.filter(f => f.comment === a.comment).map(f => f.id)
        if (fileShown[id]) {
            attachmentReady(id, fileShown[id], a.contentType, a.name)
            giveFrame(a)
            return
        }
        filesOpening = Object.assign({}, filesOpening, { [id]: true })
        if (fetching(id))
            return
        fileQueue = fileQueue.filter(x => x !== id)
        fetchFile(id)
    }

    function idsOf(model) {
        const out = []
        for (let i = 0; i < model.count; ++i)
            out.push(model.get(i).id)
        return out
    }

    function fetchFile(id) {
        const at = openRef
        if (fileFailed[id])
            fileFailed = Object.assign({}, fileFailed, { [id]: false })
        filesComing = filesComing.concat([id])
        const flight = lift("file " + openSpace + "/" + id, flightLimits.file)
        call("attachment", { card: { space: openSpace, key: openKey }, id: id }, path => {
            if (!path)
                return
            land(flight)
            if (at === openRef)
                fileCame(id, fileUrl(path))
        }, err => {
            land(flight)
            if (at !== openRef)
                return
            const asked = filesOpening[id]
            fileLost(id)
            if (asked)
                fail(err)
        })
    }

    function wantFile(id) {
        if (fileShown[id] || fileFailed[id] || fileQueue.indexOf(id) >= 0 || fetching(id))
            return
        fileQueue = fileQueue.concat([id])
        nextFiles()
    }

    function wantFirst(ids) {
        const now = ids.filter(id => !fileShown[id] && !fileFailed[id] && !fetching(id))
        if (!now.length)
            return
        fileQueue = now.concat(fileQueue.filter(id => now.indexOf(id) < 0))
        nextFiles()
    }

    function retryFile(id) {
        fileFailed = Object.assign({}, fileFailed, { [id]: false })
        wantFile(id)
    }

    function nextFiles() {
        while (fileQueue.length && filesComing.length < filesAtOnce) {
            const id = fileQueue[0]
            fileQueue = fileQueue.slice(1)
            if (outOfReach(openSpace) && !demo)
                fileLost(id)
            else
                fetchFile(id)
        }
    }

    function giveFrame(a) {
        if (!a.bare || framesGiven[a.id] || !canWrite(openSpace))
            return
        framesGiven[a.id] = true
        call("giveFrame", { card: { space: openSpace, key: openKey }, id: a.id }, () => {}, () => {})
    }

    function fileCame(id, url) {
        const a = fileOf(Math.abs(id))
        const asked = filesOpening[id]
        fileDone(id)
        if (!a)
            return nextFiles()
        fileShown = Object.assign({}, fileShown, { [id]: url })
        if (fileFailed[id])
            fileFailed = Object.assign({}, fileFailed, { [id]: false })
        for (let i = 0; i < attachments.count; ++i)
            if (attachments.get(i).id === id)
                attachments.setProperty(i, "url", url)
        if (asked) {
            attachmentReady(id, url, a.contentType, a.name)
            giveFrame(a)
        }
        nextFiles()
    }

    function fileDone(id) {
        filesComing = filesComing.filter(x => x !== id)
        if (filesOpening[id])
            filesOpening = Object.assign({}, filesOpening, { [id]: false })
    }

    function fileLost(id) {
        fileDone(id)
        fileFailed = Object.assign({}, fileFailed, { [id]: true })
        Qt.callLater(nextFiles)
    }

    function filesLost() {
        for (const id of filesComing.slice())
            if (!fetching(id))
                fileLost(id)
    }

    function seen(slug, key) {
        lastSeen = { space: slug, key: key }
        dismiss(slug, key)
        offered("Seen ·", "Undo", () => undismiss(slug, key))
    }

    function undoSeen() {
        const was = lastSeen
        lastSeen = null
        if (was)
            undismiss(was.space, was.key)
    }

    function dismiss(slug, key) {
        waitingWrites++
        waitingRows = waitingRows.filter(w => w.key !== slug + "/" + key)
        waitingRev++
        for (let i = 0; i < waiting.count; ++i)
            if (waiting.get(i).key === slug + "/" + key) {
                waiting.remove(i)
                break
            }
        write("dismiss", { card: { space: slug, key: key } })
    }

    function answerAsk(key, go, note, talkAt, done, refused, agent) {
        const r = ref(key)
        const full = r.space + "/" + r.key
        const text = String(note || "").trim()
        return call("answerAsk", { card: r, go: go, note: text.length ? text : null, talkAt: talkAt || null, with: agent || null }, () => {
            dropLost(full)
            waitingWrites++
            const w = waitingRow(full)
            if (w && w.reason === "ask") {
                w.reason = "pinned"
                w.ask = ""
                w.settled = ""
                waitingRows = waitingRows.filter(x => x !== w || x.pinned)
                layWaiting()
            }
            if (openRef === full && cardData && cardData.talk) {
                answeredTalk = full + "|" + cardData.talk.at
                applyCard(cardData)
                loadCard()
            }
            if (agent && agent !== goWith && ["claude", "codex"].indexOf(agent) >= 0) {
                goWith = agent
                saveSettings({ go_with: agent })
            }
            told(pressNamed(go, agent) + " · " + r.key)
            loadWaiting()
            if (done)
                done()
        }, err => {
            if (err.kind === "DesktopFirst")
                fail(err)
            loseAnswer(r, go, "Your " + pressNamed(go, agent) + " on " + r.key + " did not arrive. " + err.message)
            if (refused)
                refused(err)
            Qt.callLater(loadBoard)
            Qt.callLater(loadCard)
            Qt.callLater(loadWaiting)
        })
    }

    property var unheardLeft: []
    property var lostAnswers: []

    function loadUnheard() {
        lostAnswers = []
        unheardLeft = []
        call("unheardAnswers", {}, list => {
            unheardLeft = list || []
            if (unheardLeft.length)
                loadWaiting()
        }, () => {})
    }

    function pressNamed(go, agent) {
        return agent ? "Go with " + agentNamed(agent) : go ? "Go" : "No"
    }

    function loseAnswer(card, go, text) {
        const full = card.space + "/" + card.key
        lostAnswers = lostAnswers.filter(x => x.full !== full).concat([{ full: full, space: card.space, key: card.key, go: go, text: text }])
    }

    function dropLost(full) {
        lostAnswers = lostAnswers.filter(x => x.full !== full)
        unheardLeft = unheardLeft.filter(x => x.card.space + "/" + x.card.key !== full)
    }

    function heardLost(full) {
        const at = full.indexOf("/")
        dropLost(full)
        call("answerHeard", { card: { space: full.slice(0, at), key: full.slice(at + 1) } }, () => {}, () => {})
    }

    function sortUnheard() {
        for (const left of unheardLeft) {
            const full = left.card.space + "/" + left.card.key
            const known = syncBySpace[left.card.space] !== undefined
            if (known && syncName(syncBySpace[left.card.space]) === "connecting")
                continue
            const w = waitingRow(full)
            const at = w && w.settled.length ? JSON.parse(w.settled).at : ""
            if (!known || !w || w.reason !== "ask" || left.talkAt && at && left.talkAt !== at)
                heardLost(full)
            else if (!lostAnswers.some(x => x.full === full))
                loseAnswer(left.card, left.go, "P99 closed before your " + pressNamed(left.go, left.with) + " on " + left.card.key + " arrived. The card still asks.")
        }
    }

    function undismiss(slug, key) {
        waitingWrites++
        write("undismiss", { card: { space: slug, key: key } }, () => loadWaiting())
    }

    function pin(slug, key, on) {
        patchWaiting(slug + "/" + key, { pinned: on, pinnedAt: on ? new Date().toISOString() : "" })
        write("pin", { card: { space: slug, key: key }, on: on }, () => loadWaiting())
    }

    function dropQueued(n) {
        write("dropQueued", { n: n })
    }

    function back() {
        if (ready)
            call("syncNow", {}, () => {}, () => {})
    }

    function refresh() {
        write("syncNow", {})
        return demo || !spaces.count ? 0 : lift("sync", flightLimits.sync)
    }

    function saveSettings(change) {
        const s = Object.assign({}, settingsRaw, { theme: theme, notifications: notifications }, change)
        delete s.look
        settingsRaw = s
        write("setSettings", { settings: s })
    }

    function setTheme(t) {
        theme = t
        saveSettings({ theme: t })
    }

    function setFont(f) {
        font = f
        saveSettings({ font: f })
    }

    function setCodeFont(f) {
        codeFont = f
        saveSettings({ code_font: f })
    }

    function setRailFolded(on) {
        if (railFolded === on)
            return
        railFolded = on
        saveSettings({ rail: on ? "folded" : "open" })
    }

    function setNotifications(on) {
        notifications = on
        saveSettings({ notifications: on })
    }

    function setAutoUpdate(on) {
        autoUpdate = on
        call("setAutoUpdate", { on: on }, () => {}, err => fail(err))
    }

    function applyUpdate(s) {
        if (!s)
            return
        updateStaged = s.staged || ""
        updateVersion = s.staged || s.available || ""
        runningVersion = s.running || runningVersion
        autoUpdate = s.auto !== false
    }

    function loadUpdateState() {
        if (desktop)
            call("updateState", {}, s => applyUpdate(s), () => {})
    }

    function applyCommand(s) {
        command = s && s.said ? s : null
        commandOffer = !!(s && s.offer)
    }

    function loadCommandState() {
        commandOffer = false
        if (desktop)
            call("commandState", {}, s => {
                applyCommand(s)
                if (s && s.refresh)
                    refreshCommand()
            }, () => {})
    }

    function refreshCommand() {
        call("refreshCommand", {}, s => {
            applyCommand(s)
            if (s && s.refreshed && s.toast)
                told(s.toast + ".")
        }, () => {})
    }

    function installCommand() {
        if (commandBusy)
            return 0
        commandBusy = true
        return call("installCommand", {}, r => {
            commandBusy = false
            commandAdd = r && r.add ? r.add : null
            if (r && r.said)
                command = r
            commandOffer = commandAdd !== null
            const served = r && r.agents ? r.agents.map(a => a.name) : []
            told("The p99 command is at " + ((r && r.path) || "~/.local/bin/p99") + ", and its skill is installed" + (served.length ? " for " + listed(served) : "") + ".")
        }, err => {
            commandBusy = false
            fail(err)
        })
    }

    function dismissCommand() {
        commandOffer = false
        if (commandAdd !== null) {
            commandAdd = null
            return
        }
        call("dismissCommand", {}, () => {}, () => {})
    }

    function checkUpdate() {
        if (!desktop || updateChecking)
            return 0
        updateChecking = true
        updateError = ""
        return call("checkUpdate", {}, r => {
            updateChecking = false
            applyUpdate(r)
            if (r && r.staged)
                updateNews("P99 " + r.staged + " is ready. Restart to update.")
            else if (r && r.available)
                updateNews("P99 " + r.available + " is available.")
            else
                updateNews("P99 is up to date.")
        }, err => {
            updateChecking = false
            updateError = err.message
            updateNews(err.message)
        })
    }

    function restartToUpdate() {
        return call("restartToUpdate", { view: impl.lastView || "" }, () => { if (mode === "core") Qt.quit() }, err => fail(err))
    }

    function applyInstall(s) {
        if (!s)
            return
        runningBuild = s.running && s.running.build ? s.running.build : ""
        installedVersion = s.installed ? s.installed.version : ""
        installNewer = !!s.restart
    }

    function loadInstallState() {
        if (desktop)
            call("installState", {}, s => applyInstall(s), () => {})
    }

    function updateNow() {
        if (!desktop || updateChecking)
            return 0
        updateChecking = true
        updateError = ""
        return call("updateNow", {}, r => {
            updateChecking = false
            applyUpdate(r)
        }, err => {
            updateChecking = false
            updateError = err && err.message ? err.message : "The update didn't download."
        })
    }

    function restartApp() {
        return call("restartApp", { view: impl.lastView || "" }, () => { if (mode === "core") Qt.quit() }, err => fail(err))
    }

    property var agentLog: []
    property string agentSince: "7d"

    function loadAgentLog(since) {
        if (since)
            agentSince = since
        call("agentActivity", { since: agentSince }, list => agentLog = (list || []).slice().reverse(), err => fail(err))
    }

    property var codes: []
    property string codesSpace: ""
    property bool codesLoading: false
    property string codesError: ""

    function isOwner(slug) {
        const r = myRole(slug || space)
        return r === "owner" || r === "manager"
    }

    function loadCodes(slug) {
        codesSpace = slug
        codesError = ""
        if (!isOwner(slug)) {
            codes = []
            return
        }
        codesLoading = true
        call("codes", { space: slug }, list => {
            codesLoading = false
            if (slug === codesSpace)
                codes = (list || []).map(c => Object.assign({}, c, { avatar: fileUrl(c.avatar) }))
        }, err => {
            codesLoading = false
            codesError = err.message
        })
    }

    function inviteSomeone(slug, invite, done) {
        return call("invite", { space: slug, invite: invite }, r => {
            invited(invite.email, !!r.mailed)
            if (done)
                done(r)
            loadCodes(slug)
            loadPeople(slug)
        }, err => fail(err))
    }

    function relinkCode(slug, id, done) {
        return call("relinkCode", { space: slug, id: id }, r => {
            if (r.mailed)
                told("A new link was mailed to " + r.code.email + ".")
            if (done)
                done(r)
            loadCodes(slug)
        }, err => fail(err))
    }

    function setCodeRole(slug, id, role) {
        return call("setCodeRole", { space: slug, id: id, role: role }, () => { loadCodes(slug); loadPeople(slug) }, err => fail(err))
    }

    function revokeCode(slug, id, then) {
        return call("revokeCode", { space: slug, id: id }, c => { told(c.name + " can no longer open " + spaceName(slug) + "."); loadCodes(slug); loadPeople(slug); if (then) then() }, err => fail(err))
    }

    function deleteCode(slug, id, then) {
        return call("deleteCode", { space: slug, id: id }, () => { loadCodes(slug); if (then) then() }, err => fail(err))
    }

    property var connectionsBySpace: ({})

    function keepConnections(slug, held) {
        const next = Object.assign({}, connectionsBySpace)
        next[slug] = held
        connectionsBySpace = next
    }

    function loadConnections(slug) {
        return call("connections", { space: slug }, got => keepConnections(slug, { read: true, error: "", everyone: !!got.everyone, connect: got.connect || null, list: got.connections || [] }), err => keepConnections(slug, { read: false, error: err.message, everyone: false, connect: null, list: [] }))
    }

    function endConnection(slug, id, client, then) {
        return call("endConnection", { space: slug, id: id }, () => {
            told(client + " is disconnected.")
            if (then)
                then()
            rereadConnections()
        }, err => {
            fail(err)
            if (then)
                then()
            rereadConnections()
        })
    }

    readonly property var noShared: ({ state: "reading", error: "", connect: null, spaces: [], list: [] })
    property var sharedConnections: noShared

    function loadSharedConnections() {
        return call("sharedConnections", {}, got => {
            sharedConnections = got ? { state: "read", error: "", connect: got.connect, spaces: got.spaces || [], list: got.connections || [] } : Object.assign({}, noShared, { state: "out" })
        }, err => {
            sharedConnections = Object.assign({}, noShared, { state: "failed", error: err.message, connect: sharedConnections.connect })
        })
    }

    function rereadConnections() {
        loadSharedConnections()
        for (const slug in connectionsBySpace)
            loadConnections(slug)
    }

    function endSharedConnection(id, client, then) {
        return call("endSharedConnection", { id: id }, () => {
            told(client + " is disconnected.")
            then()
            rereadConnections()
        }, err => {
            fail(err)
            then()
            rereadConnections()
        })
    }

    function addToConnection(id, slug, name, client, then) {
        return call("addToConnection", { id: id, space: slug }, () => {
            told(client + " may use " + name + ".")
            then(true)
            rereadConnections()
        }, err => {
            fail(err)
            then(false)
        })
    }

    function removeFromConnection(id, space, client, then) {
        return call("removeFromConnection", { id: id, handle: space.space }, () => {
            told(client + " can no longer use " + space.name + ".")
            then(true)
            rereadConnections()
        }, err => {
            fail(err)
            then(false)
            rereadConnections()
        })
    }

    property var signIns: ({ read: false, error: "", list: [] })
    readonly property string endedSaid: "Ended. That device has to sign in again."

    function loadSignIns() {
        const who = signedIn
        return call("signIns", {}, list => { if (who === signedIn) signIns = { read: true, error: "", list: list || [] } }, err => { if (who === signedIn) signIns = { read: false, error: err.message, list: [] } })
    }

    function endSignIn(id, then) {
        return call("endSignIn", id ? { id: id } : {}, n => {
            told(id ? endedSaid : n === 1 ? "Ended 1 sign-in." : "Ended " + n + " sign-ins.")
            if (then)
                then()
            loadSignIns()
        }, err => {
            fail(err)
            if (then)
                then()
            loadSignIns()
        })
    }

    function signInSaid(s) {
        const day = at => {
            const d = new Date(Date.parse(at))
            return monthNames[d.getMonth()] + " " + d.getDate()
        }
        const used = s.seen_at ? ago(s.seen_at) : ""
        return "Signed in " + day(s.at) + (!used.length ? "" : used === "now" ? ", used just now" : /^\d/.test(used) ? ", last used " + used + " ago" : ", last used " + used)
    }

    function connectionSaid(c) {
        const day = at => {
            const d = new Date(Date.parse(at))
            return monthNames[d.getMonth()] + " " + d.getDate()
        }
        if (c.ended_at)
            return "Ended " + day(c.ended_at) + ". An old sign-in was used again, so P99 ended it. Connect it again if you still use it."
        const used = c.last_used_at ? ago(c.last_used_at) : ""
        return "since " + day(c.started_at) + " · " + (!used.length ? "not used yet" : used === "now" ? "used just now" : /^\d/.test(used) ? "used " + used + " ago" : "used " + used)
    }

    function spaceName(slug) {
        const s = spaceInfo(slug)
        return s ? s.name : slug
    }

    readonly property var setupPermissions: [
        ["Account › Workers Scripts: Edit", "upload the P99 Worker, its secrets and its schedule"],
        ["Account › D1: Edit", "create the database and apply its migrations"],
        ["Account › Workers R2 Storage: Edit", "create the file store for attachments and backups"],
        ["Zone › Workers Routes: Edit", "add the route <host>/_p99/* on each host's zone"],
        ["Zone › Zone: Read", "find the zone each host belongs to"]
    ]
    property bool creating: false

    function loadMe() {
        call("me", {}, list => {
            const by = {}
            for (const m of list || [])
                by[m.space] = m
            meBySpace = by
            pickMe()
        })
    }

    function setupPerson(then) {
        call("setupPerson", {}, then, () => then({}))
    }

    function createSpace(token, name, slug, person, email) {
        creating = true
        sharedSignIn = null
        return call("createSpace", { token: token, name: name, slug: slug, person: person, email: email }, s => {
            creating = false
            sharedSignIn = s.shared_sign_in || null
            if (signedIn.length && !demo)
                loadDoorSpaces()
            loadMe()
            call("spaces", {}, list => {
                applySpaces(list)
                selectSpace(s.slug)
                spaceCreated(s.slug)
            })
        }, err => {
            creating = false
            setupFailed(err.kind, err.message)
        })
    }

    function askCode(email) {
        return call("askCode", { email: email }, r => {
            mailsCapped = !!(r && r.capped === true)
            codeLonger = !!(r && r.longer === true)
            codeSent(email)
        }, err => fail(err))
    }

    function doorRow(s) {
        return { key: s.slug, slug: s.slug, name: s.name, address: s.address, joined: !!s.joined, handle: s.handle || s.slug, linked: !!s.linked }
    }

    function hostOf(address) {
        return String(address || "").replace(/\\/g, "/").replace(/^https?:\/\//i, "").replace(/[?#].*$/, "").replace(/^[^\/]*@/, "").replace(/\/_p99\/?$/, "").replace(/\/+$/, "")
    }

    function leaveSpace(handle) {
        const about = "leaveSpace " + handle
        if (flyingAbout(about))
            return lift(about)
        const flight = lift(about, 3 * flightLimit)
        const stop = err => {
            land(flight)
            if (err)
                fail(err)
        }
        call("doorSpaces", { leaving: handle }, list => {
            applyDoor(list)
            let row = null
            for (let i = 0; i < doorSpaces.count; ++i)
                if (doorSpaces.get(i).handle === handle && doorSpaces.get(i).linked)
                    row = { slug: doorSpaces.get(i).slug, joined: doorSpaces.get(i).joined, address: doorSpaces.get(i).address }
            if (!row)
                return stop(null)
            call("declineInvite", { handle: handle }, () => {
                for (let i = doorSpaces.count - 1; i >= 0; --i)
                    if (doorSpaces.get(i).handle === handle)
                        doorSpaces.remove(i)
                told("Left " + hostOf(row.address) + ".")
                if (!row.joined)
                    return stop(null)
                call("forgetSpace", { slug: row.slug }, () => {
                    stop(null)
                    call("spaces", {}, spaces => applySpaces(spaces))
                }, stop)
            }, stop)
        }, stop)
        return flight
    }

    function applyDoor(list) {
        const l = list || {}
        doorReadAt = Date.now()
        syncModel(doorSpaces, (l.spaces || []).map(doorRow))
        syncModel(doorInvites, (l.invites || []).map(i => ({ key: i.handle, handle: i.handle, name: i.name || "", address: i.address || "" })))
    }

    function dropInvite(handle) {
        for (let i = doorInvites.count - 1; i >= 0; --i)
            if (doorInvites.get(i).handle === handle)
                doorInvites.remove(i)
    }

    function loadDoorSpaces() {
        call("doorSpaces", {}, list => applyDoor(list), () => {
            doorSpaces.clear()
            doorInvites.clear()
            call("signedIn", {}, e => { signedIn = e || ""; pickMe() }, () => {})
        })
    }

    function freshenDoor(nudged, typing) {
        if (!ready || !signedIn.length || demo || typing)
            return false
        const now = Date.now()
        if (now - doorReadAt < (nudged ? doorNudge : doorCalm) || flyingAbout("doorSpaces {}") || flyingAbout("doorSpaces " + JSON.stringify({ calm: true })))
            return false
        doorReadAt = now
        call("doorSpaces", { calm: true }, list => applyDoor(list), () => {
            call("signedIn", {}, e => {
                signedIn = e || ""
                if (signedIn.length)
                    return
                doorSpaces.clear()
                doorInvites.clear()
                pickMe()
            }, () => {})
        })
        return true
    }

    function acceptInvite(handle) {
        return call("acceptInvite", { handle: handle }, s => {
            dropInvite(handle)
            let listed = false
            for (let i = 0; i < doorSpaces.count; ++i)
                if (doorSpaces.get(i).slug === s.slug)
                    listed = true
            if (!listed)
                doorSpaces.append(doorRow(s))
        }, err => fail(err))
    }

    function declineInvite(handle) {
        return call("declineInvite", { handle: handle }, () => dropInvite(handle), err => fail(err))
    }

    function signIn(email, code) {
        return call("signIn", { email: email, code: code }, list => {
            signedIn = email
            syncModel(doorSpaces, (list || []).map(doorRow))
            codeTaken()
            loadDoorSpaces()
        }, err => fail(err))
    }

    function join(code, totp, address) {
        return call("join", { code: code, totp: totp || null, address: address || null }, s => {
            joined(s.slug)
            loadMe()
            call("spaces", {}, list => {
                applySpaces(list)
                selectSpace(s.slug)
            })
        }, err => {
            if (err.kind === "NeedsTotp")
                needsTotp()
            else
                fail(err)
        })
    }


    function pushToken(token, environment, name) {
        call("pushToken", { token: token, environment: environment, name: name || "" }, () => {}, () => {})
    }

    function pushProof(challenge) {
        call("pushProof", { challenge: challenge }, () => {}, () => {})
    }

    function forgetPerson() {
        search("")
        picked = []
        Drafts.forgetAll()
    }

    function signOut() {
        return call("signOut", {}, () => {
            signedIn = ""
            doorSpaces.clear()
            doorInvites.clear()
            sharedSignIn = null
            pickMe()
            call("spaces", {}, list => applySpaces(list))
        })
    }

    function laneIndex(id) {
        return laneIds.indexOf(id)
    }

    function laneLabel(id) {
        const i = laneIds.indexOf(id)
        return i < 0 ? id : laneLabels[i]
    }

    function parseDay(day) {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day || "")
        return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null
    }

    function dayDiff(day) {
        const a = parseDay(day), b = parseDay(today)
        return a && b ? Math.round((a - b) / 86400000) : 0
    }

    readonly property var monthNames: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    readonly property var dayNames: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

    function dueLabel(day, lane) {
        if (!day)
            return ""
        const d = parseDay(day)
        if (!d)
            return day
        if (lane === "done")
            return monthNames[d.getUTCMonth()] + " " + d.getUTCDate()
        const n = dayDiff(day)
        if (n === 0)
            return "Today"
        if (n === 1)
            return "Tomorrow"
        if (n === -1)
            return "Yesterday"
        if (n > 1 && n < 7)
            return dayNames[d.getUTCDay()]
        return monthNames[d.getUTCMonth()] + " " + d.getUTCDate()
    }

    function dayOf(at) {
        const d = new Date(Date.parse(at))
        if (!at || isNaN(d.getTime()))
            return ""
        const t = parseDay(today)
        const year = d.getUTCFullYear()
        return monthNames[d.getUTCMonth()] + " " + d.getUTCDate() + (t && t.getUTCFullYear() === year ? "" : ", " + year)
    }

    function dueLong(day) {
        const d = parseDay(day)
        return d ? dayNames[d.getUTCDay()] + " " + d.getUTCDate() + " " + monthNames[d.getUTCMonth()] + " " + d.getUTCFullYear() : ""
    }

    function dueTone(day, lane) {
        if (!day || lane === "done")
            return "soft"
        const n = dayDiff(day)
        return n < 0 ? "bad" : n <= 1 ? "warn" : "soft"
    }

    function ago(at) {
        const t = Date.parse(at)
        if (!at || isNaN(t))
            return ""
        const s = Math.max(0, (now - t) / 1000)
        if (s < 60)
            return "now"
        if (s < 3600)
            return Math.floor(s / 60) + "m"
        if (s < 86400)
            return Math.floor(s / 3600) + "h"
        if (s < 86400 * 7)
            return Math.floor(s / 86400) + "d"
        const d = new Date(t)
        return monthNames[d.getUTCMonth()] + " " + d.getUTCDate()
    }

    function shortDay(at) {
        const t = Date.parse(at)
        if (isNaN(t))
            return ""
        const d = new Date(t)
        return monthNames[d.getUTCMonth()] + " " + d.getUTCDate()
    }

    function reasonWords(reason) {
        switch (reason) {
        case "ask": return "asks for your go"
        case "mention": return "mentioned you"
        case "reply": return "replied to you"
        case "assigned": return "assigned it to you"
        case "check":
        case "validating": return "waits on your ✓ or ✗"
        case "due": return "yours, with a due day"
        case "pinned": return "pinned"
        default: return reason
        }
    }

    function askWhole(w) {
        const lines = w.ask.split("\n")
        const at = lines[0].indexOf(": ")
        const talk = w.settled ? JSON.parse(w.settled) : null
        if (!talk || talk.state === "agreed" || at < 0)
            return w.ask
        return [namesSaid(talk.agents.map(agentNamed)) + " don't agree: " + lines[0].slice(at + 2)].concat(lines.slice(1)).join("\n")
    }

    function settledSaid(w) {
        const lines = w.ask.split("\n")
        const rest = lines.slice(1).join(" ").trim()
        if (JSON.parse(w.settled).state === "agreed")
            return rest.length ? "Agreed: " + rest : w.ask
        const at = lines[0].indexOf(": ")
        return at > 0 ? "Disagree: " + lines[0].slice(at + 2) : w.ask
    }

    function whyWaits(w) {
        if (checks(w))
            return laneLabel(w.lane)
        if (w.reason === "ask")
            return w.settled && w.settled.length ? settledSaid(w) : w.ask.length ? w.ask : reasonWords("ask")
        if (w.reason === "due") {
            const label = dueLabel(w.due, w.lane)
            const n = dayDiff(w.due)
            return "due " + (n >= -1 && n <= 1 ? label.toLowerCase() : label)
        }
        return reasonWords(w.reason)
    }

    function rolesSaid(person) {
        if (!person.roles || person.roles.length < 2)
            return roleName(person.role)
        return person.roles.map(r => roleName(r.role) + " in " + (r.projects ? r.projects.join(", ") : "every other project")).join(", ")
    }

    function roleName(role) {
        switch (role) {
        case "owner": return "Owner"
        case "manager": return "Manager"
        case "member": return "Member"
        case "editor": return "Editor"
        case "viewer": return "Viewer"
        default: return role
        }
    }

    function shortProject(name) {
        if (!name || name.length <= 12)
            return name || ""
        return name.split(" ")[0].replace(/[,;:]+$/, "")
    }

    function initials(name) {
        const words = (name || "").split(/\s+/).filter(w => w.length)
        if (words.length > 1)
            return (words[0][0] + words[1][0]).toUpperCase()
        return (name || "").slice(0, 2)
    }

    function cardUrl(slug, key) {
        const s = spaceInfo(slug)
        if (s && s.board)
            return s.board.replace(/\/+$/, "") + "/" + key
        return "https://p99.pitomd.com/" + slug + "/" + key
    }

    function queryOf(s) {
        const out = {}
        const at = s.indexOf("?")
        if (at < 0)
            return out
        for (const part of s.slice(at + 1).split("#")[0].split("&")) {
            const eq = part.indexOf("=")
            if (eq > 0)
                out[decodeURIComponent(part.slice(0, eq))] = decodeURIComponent(part.slice(eq + 1).replace(/\+/g, " "))
        }
        return out
    }

    function projectsOf(link) {
        const at = link.indexOf("?")
        return at < 0 ? [] : link.slice(at + 1).split("#")[0].split("&").filter(part => /^project=./.test(part)).map(part => decodeURIComponent(part.slice(8).replace(/\+/g, " ")))
    }

    function projectsIn(link, slug) {
        const out = []
        for (const said of link.projects) {
            const at = said.indexOf("/")
            const p = { space: at >= 0 && spaceInfo(said.slice(0, at)) ? said.slice(0, at) : slug, name: said.slice(at + 1) }
            if (p.name.length && !out.some(q => q.space === p.space && q.name === p.name))
                out.push(p)
        }
        return out
    }

    function parseLink(text) {
        const s = String(text || "").trim()
        const q = queryOf(s)
        const out = (sp, key) => ({ space: sp || q.space || "", key: key ? key.toUpperCase() : "", project: q.project || "", projects: projectsOf(s), lane: q.lane || "", search: q.search || q.q || "", kind: q.kind || "", mark: q.mark || "", all: q.all === "1", person: q.person || "" })
        let m = /^p99:\/\/card\/([A-Za-z]{1,10}-\d{1,15})\/?(?:[?#].*)?$/.exec(s)
        if (m)
            return out("", m[1])
        m = /^p99:\/\/card\/([^/?#]+)\/([A-Za-z]{1,10}-\d{1,15})\/?(?:[?#].*)?$/.exec(s)
        if (m)
            return out(m[1], m[2])
        m = /^p99:\/\/board\/?(?:[?#].*)?$/.exec(s)
        if (m)
            return out("", "")
        m = /^https?:\/\/[^/]+\/(?:_p99\/)?([a-z0-9][a-z0-9-]{0,62})\/([A-Za-z]{1,10}-\d{1,15})\/?(?:[?#].*)?$/.exec(s)
        if (m)
            return out(m[1], m[2])
        m = /^https?:\/\/[^/]+\/([a-z0-9][a-z0-9-]{0,62})\/?(?:[?#].*)?$/.exec(s)
        if (m)
            return out(m[1], "")
        return null
    }

    function localLink(text) {
        const s = String(text || "").trim()
        return impl && impl.localLink ? String(impl.localLink(s)) : s
    }

    function linkSpace(link) {
        return link && link.space.length && spaceInfo(link.space) ? link.space : ""
    }

    function notHere(slug) {
        return slug + " isn't on this device. Join that space here first."
    }

    function follow(text, own, over) {
        const link = parseLink(own ? text : localLink(text))
        if (!link)
            return false
        const sp = linkSpace(link)
        if (link.space.length && !sp.length) {
            if (over && /^https?:/i.test(text))
                return false
            if (!own)
                failed(notHere(link.space))
            return true
        }
        if (over && link.key.length) {
            openCard(sp.length ? sp : space, link.key)
            return true
        }
        const wanted = projectsIn(link, sp.length ? sp : space)
        const all = link.all && (!link.key.length || wanted.length > 0)
        const home = !all && wanted.length ? wanted[0].space : sp
        if (home.length && (home !== space || allSpaces && !all && wanted.length > 1))
            selectSpace(home)
        if (all)
            setAllSpaces(true)
        if (!all && wanted.length === 1)
            selectProject(wanted[0].name)
        else if (wanted.length || all && chosen.length)
            chooseProjects(wanted)
        if (link.person.length)
            setAssignee(link.person)
        if (link.kind.length)
            setKind(link.kind)
        if (link.mark === "check" || link.mark === "cross")
            setMark(link.mark)
        if (link.search.length)
            search(link.search)
        if (link.key.length)
            openCard(sp.length ? sp : space, link.key)
        return true
    }

    function place() {
        return { card: openKey.length ? openSpace + "/" + openKey : "", all: allSpaces, space: allSpaces ? "" : space, project: chosenKey, chosen: chosen, assignee: assignee, kind: kind, mark: mark }
    }

    function restore(to) {
        if (to.all)
            setAllSpaces(true)
        else if ((allSpaces || space !== to.space) && spaceInfo(to.space))
            selectSpace(to.space)
        if (chosenKey !== to.project)
            chooseProjects(to.chosen)
        if (assignee !== to.assignee)
            setAssignee(to.assignee)
        if (kind !== to.kind)
            setKind(to.kind)
        if (mark !== to.mark)
            setMark(to.mark)
        const at = to.card.indexOf("/")
        if (at < 0)
            closeCard()
        else if (to.card !== openSpace + "/" + openKey)
            openCard(to.card.slice(0, at), to.card.slice(at + 1))
    }

    function viewLink() {
        const parts = []
        if (!openKey.length)
            parts.push(allSpaces ? "all=1" : "space=" + encodeURIComponent(space))
        else if (allSpaces && chosen.length)
            parts.push("all=1")
        if (assignee.length)
            parts.push("person=" + encodeURIComponent(assignee))
        for (const p of chosen)
            parts.push("project=" + encodeURIComponent(p.space + "/" + p.name))
        if (kind.length)
            parts.push("kind=" + encodeURIComponent(kind))
        if (mark.length)
            parts.push("mark=" + encodeURIComponent(mark))
        if (query.trim().length)
            parts.push("search=" + encodeURIComponent(query.trim()))
        const head = openKey.length ? "p99://card/" + openSpace + "/" + openKey : "p99://board"
        return parts.length ? head + "?" + parts.join("&") : head
    }
}
