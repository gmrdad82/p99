import QtQuick
import QtQuick.Effects
import QtQuick.Controls.Basic
import QtQuick.Window
import P99
import "FixtureData.js" as Fx
import "KeyTable.js" as KeyTable

FocusScope {
    id: win

    property var window: null
    property var hints: Qt.styleHints
    property var argv: Qt.application.arguments.slice(1)
    readonly property alias stage: guide.stage
    readonly property var args: {
        const out = { links: [] }
        for (const a of argv) {
            if (a === "--demo") {
                out.demo = "1"
                continue
            }
            const at = a.indexOf("=")
            if (/^(p99|https?):\/\//.test(a))
                out.links.push(a)
            else if (at > 0)
                out[a.slice(0, at)] = a.slice(at + 1)
        }
        return out
    }
    readonly property var safe: (args.safe || "0,0,0,0").split(",").map(Number)
    readonly property bool mobile: Qt.platform.os === "ios" || Qt.platform.os === "android"
    property bool tour: args.tour === "1"
    property bool started: false
    property string pendingLink: ""
    property string heldPush: ""

    focus: true

    FixtureBackend { id: fixture }

    function coloursOf(said) {
        if (!said)
            return null
        const out = {}
        for (const pair of said.split(",")) {
            const at = pair.indexOf(":")
            if (at > 0)
                out[pair.slice(0, at)] = Number(pair.slice(at + 1))
        }
        return out
    }

    function chooseBackend() {
        if (args.demo !== "1" && args.fixture !== "1") {
            try {
                const core = Qt.createQmlObject("import P99Core\nCoreBackend {}", win, "core")
                if (core && core.available)
                    return core
                if (core)
                    core.destroy()
            } catch (e) {
            }
        }
        fixture.setup({ busy: args.busy === "1", cards: Number(args.cards || 0), door: args.door === "1", unshared: args.unshared === "1", invites: args.invites === "1", capped: args.capped === "1", longer: args.longer === "1", linked: args.linked || "", shared: args.shared || "", offline: args.offline === "1", paused: args.paused === "1", theme: args.theme || "", rail: args.rail || "", font: args.font || "", code: args.code || "", look: args.look || "", last: args.last || "", newer: args.update || "", viewer: args.viewer === "1", role: args.role || "", command: args.install || "", kept: args.kept === "1", spaces: Number(args.spaces || 0), projects: Number(args.projects || 0), colours: coloursOf(args.colours), empty: args.empty || "", instant: args.instant === "1", cold: args.cold === "1", arrive: Number(args.arrive || 0), thin: args.thin || "", settled: args.settled || "", pictured: args.pictured || "" })
        return fixture
    }

    function tick(kind) {
        if ((kind || Backend.mode) === "fixture") {
            Backend.now = Date.parse(Fx.NOW)
            Backend.today = Fx.TODAY
        } else {
            const d = new Date()
            Backend.now = d.getTime()
            Backend.today = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0")
        }
    }

    Timer { interval: 30000; repeat: true; running: true; onTriggered: win.tick() }
    Timer { interval: 180000; repeat: true; running: Backend.desktop && Backend.ready; onTriggered: { Backend.loadInstallState(); Backend.loadUpdateState() } }
    Connections {
        target: Nav
        function onAppStateChanged() {
            if (Nav.appState === Qt.ApplicationSuspended || Nav.appState === Qt.ApplicationHidden)
                win.away = true
            if (Nav.appState === Qt.ApplicationActive && win.away) {
                win.away = false
                Backend.back()
            }
            if (Nav.appState === Qt.ApplicationActive && Backend.ready) {
                Backend.loadInstallState()
                Backend.loadUpdateState()
            }
            if (Nav.appState === Qt.ApplicationActive)
                win.tellBadge()
            if (Nav.appState === Qt.ApplicationActive)
                win.freshenDoor(true)
        }
    }
    Connections {
        target: win.Window.window
        ignoreUnknownSignals: true
        function onActiveChanged() { if (win.Window.window && win.Window.window.active) win.freshenDoor(true) }
    }
    Timer { interval: 30000; repeat: true; running: Backend.ready && Backend.signedIn.length > 0 && !Backend.demo; onTriggered: win.freshenDoor(false) }

    property bool away: false

    function typingNow() {
        const item = win.Window.activeFocusItem
        return !!item && item.cursorPosition !== undefined && item.readOnly !== true
    }

    function freshenDoor(nudged) {
        if (Nav.appState === Qt.ApplicationSuspended || Nav.appState === Qt.ApplicationHidden)
            return false
        return Backend.freshenDoor(nudged, win.typingNow())
    }
    Timer {
        id: dotPose
        interval: 400
        onTriggered: {
            const hit = Nav.pick("update-dot:hit")
            if (!hit || !hit.parent.visible) {
                restart()
                return
            }
            hit.parent.show()
        }
    }

    readonly property var sharedTip: ToolTip.toolTip
    Component {
        id: tipBack
        MenuPanel { objectName: "tip-panel"; radius: Theme.radius }
    }
    Component {
        id: tipWords
        Text {
            objectName: "tip-words"
            text: win.sharedTip ? win.sharedTip.text : ""
            color: Theme.ink
            font.family: Theme.sans
            font.pixelSize: Theme.small + 1
            wrapMode: Text.Wrap
            lineHeight: 1.15
        }
    }
    function dressTip() {
        const t = win.sharedTip
        if (!t)
            return
        t.popupType = Popup.Item
        const back = tipBack.createObject(win)
        const words = tipWords.createObject(win)
        t.background = back
        t.contentItem = words
        words.parent = back.parent
        t.padding = 0
        t.leftPadding = 12
        t.rightPadding = 12
        t.topPadding = 7
        t.bottomPadding = 7
        t.margins = 8
        t.width = Qt.binding(() => Math.min(t.implicitWidth, 360))
        t.enter = tipIn.createObject(t)
        t.exit = tipOut.createObject(t)
    }
    Component {
        id: tipIn
        Transition {
            NumberAnimation { property: "opacity"; from: 0; to: 1; duration: Theme.fast; easing.type: Theme.easing }
            NumberAnimation { property: "scale"; from: 0.97; to: 1; duration: Theme.fast; easing.type: Theme.easing }
        }
    }
    Component {
        id: tipOut
        Transition { NumberAnimation { property: "opacity"; from: 1; to: 0; duration: Theme.fast; easing.type: Theme.easing } }
    }

    Component.onCompleted: {
        dressTip()
        Backend.desktop = args.os ? args.os === "desktop" : !win.mobile
        if (args.touch)
            Theme.touch = args.touch === "1"
        if (args.platform)
            Theme.platform = args.platform
        Backend.startLink = args.links.length ? args.links[0] : ""
        const chosen = chooseBackend()
        tick(chosen.kind)
        Backend.start(chosen)
        tick()
        if (Backend.mode === "core" && !Backend.impl.available)
            Nav.view = "door"
        if (args.theme)
            Theme.mode = args.theme
        else if (Backend.impl.settingsAtStart)
            Theme.mode = Backend.theme
        Theme.font = Backend.font
        Theme.codeFont = Backend.codeFont
        if (args.text)
            Theme.textScale = Number(args.text)
        if (args.motion)
            Theme.still = args.motion === "still"
        Theme.shade = Theme.dark ? 1 : 0
    }

    Connections {
        target: Nav
        function onSecretChanged() {
            if (typeof p99Guard !== "undefined" && p99Guard)
                p99Guard.secretShown(Nav.secret)
        }
    }

    Connections {
        target: typeof p99Instance !== "undefined" ? p99Instance : null
        ignoreUnknownSignals: true
        function onLinked(link) { win.arrive(link) }
        function onRaised() { win.comeForward() }
    }

    property bool begun: false

    function begin() {
        if (begun)
            return
        begun = true
        Backend.begin()
    }

    Connections {
        target: win.begun ? null : win.window
        ignoreUnknownSignals: true
        function onFrameSwapped() { win.begin() }
    }
    Timer { interval: 400; running: !win.begun; onTriggered: win.begin() }

    function askPush() {
        if (Backend.ready && Backend.wantsPush && typeof p99Push !== "undefined" && p99Push)
            p99Push.ask()
    }

    property var waited: ({})

    function tells(w) {
        return w.reason !== "pinned" && (w.reason !== "due" || Backend.dayDiff(w.due) <= 1)
    }

    function takeNotice(space, key) {
        if (typeof p99Push !== "undefined" && p99Push && p99Push.seen)
            p99Push.seen(space, key)
        else if (Backend.impl && Backend.impl.unnotify)
            Backend.impl.unnotify(space, key)
    }

    function tellBadge() {
        if (!Backend.ready)
            return
        const counts = {}
        const now = {}
        for (let i = 0; i < Backend.waiting.count; ++i) {
            const w = Backend.waiting.get(i)
            counts[w.space] = (counts[w.space] || 0) + 1
            if (tells(w))
                now[w.key] = true
        }
        for (const key in waited)
            if (!now[key])
                takeNotice(key.slice(0, key.indexOf("/")), key.slice(key.indexOf("/") + 1))
        waited = now
        if (typeof p99Push !== "undefined" && p99Push)
            p99Push.badge(JSON.stringify(counts))
    }

    Connections {
        target: typeof p99Push !== "undefined" ? p99Push : null
        ignoreUnknownSignals: true
        function onTokenArrived(token, environment, name) { Backend.pushToken(token, environment, name) }
        function onChallengeArrived(challenge) { Backend.pushProof(challenge) }
        function onOpened(link) {
            const m = /^p99:\/\/card\/([^/]+)\/([^/?#]+)/.exec(link)
            if (m)
                p99Push.seen(m[1], m[2])
            win.arrive(link)
        }
    }

    Connections {
        target: Backend.spaces
        function onCountChanged() { win.followPush(false) }
    }

    Connections {
        target: Backend
        function onWaitingRevChanged() { Qt.callLater(win.tellBadge) }
    }

    Connections {
        target: Backend
        function onWantsPushChanged() { win.askPush() }
    }

    Connections {
        target: Backend
        function onReadyChanged() {
            win.askPush()
            if (!Backend.ready || win.started)
                return
            win.started = true
            if (Backend.startLink.length && !win.reachable(Backend.startLink)) {
                if (!win.heldPush.length)
                    win.heldPush = Backend.startLink
                Backend.startLink = ""
            }
            win.pendingLink = Backend.startLink.length ? Backend.startLink : Backend.impl.lastView || ""
            win.keepPlace()
            win.applyStart()
            win.followPush(true)
        }
        function onThemeChanged() {
            if (!win.args.theme || win.started)
                Theme.mode = Backend.theme
        }
        function onFontChanged() { Theme.font = Backend.font }
        function onCodeFontChanged() { Theme.codeFont = Backend.codeFont }
        function onFailed(message) { toast.show(message) }
        function onPaused(message) { toast.show(message) }
        function onTold(text) { toast.show(text) }
        function onOffered(text, action, run) { toast.offer(text, action, run) }
        function onUpdateNews(text) { toast.show(text) }
        function onNotice(space, key, kind, title, text) {
            if (Backend.impl && Backend.impl.notify)
                Backend.impl.notify(space, key, title, text)
            else
                toast.show(title + ": " + text)
        }
        function onNoticeClicked(space, key, token) {
            if (token && typeof p99Instance !== "undefined" && p99Instance)
                p99Instance.activation(token)
            if (win.window) {
                win.window.raise()
                win.window.requestActivate()
            }
            win.showCard(() => Backend.openCard(space, key))
        }
        function onCardDeleted(space, key) { win.forgetCard(space, key) }
        function onInvited(email, mailed) { if (mailed) toast.show("Invite mailed to " + email + ".") }
        function onOpenKeyChanged() { win.keepView() }
        function onChosenChanged() { win.keepView() }
        function onSpaceChanged() { win.keepView() }
        function onQueryChanged() { win.keepView() }
        function onKindChanged() { win.keepView() }
        function onMarkChanged() { win.keepView() }
        function onAllSpacesChanged() { win.keepView() }
        function onAssigneeChanged() { win.keepView() }
        function onCardCreated(space, key) { if (!Nav.touring) Nav.open(key, space) }
        function onDemoOpened() { win.enterSample() }
        function onDemoLeft(to) { win.leftSample(to) }
    }

    Connections {
        target: Nav
        function onViewChanged() { win.keepPlace() }
    }

    function clearSheets() {
        viewer.close()
        Nav.keysSheet = false
        Nav.demoSheet = false
        Nav.peopleSheet = false
        Nav.spaceSheet = false
        Nav.projectSheet = false
        Nav.sheet = ""
    }

    function showCard(run) {
        clearSheets()
        return Nav.deeper(run)
    }

    function openLink(link) {
        const to = Backend.parseLink(Backend.localLink(link))
        if (started && to && to.key.length)
            return showCard(() => Backend.follow(link, false, true))
        if (started && to) {
            clearSheets()
            Nav.go("board")
        }
        return Backend.follow(link)
    }

    function forgetCard(space, key) {
        const gone = space + "/" + key
        Nav.cards = Nav.cards.filter(c => c.space + "/" + c.key !== gone)
        const kept = []
        let at = Nav.back
        Nav.history.forEach((h, i) => {
            if (h.card === gone || kept.length && samePlace(kept[kept.length - 1], h)) {
                if (i <= Nav.back)
                    at -= 1
            } else
                kept.push(h)
        })
        Nav.history = kept
        Nav.back = Math.max(0, at)
    }

    function forgetPlaces() {
        Nav.history = []
        Nav.back = 0
        keepPlace()
    }

    function enterSample() {
        forgetPlaces()
        Nav.close()
        Nav.demoSheet = false
        Nav.composing = false
        Nav.sheet = ""
        Nav.view = "board"
        if (args.screen === "sample-sheet")
            Nav.demoSheet = true
        if (args.move)
            sampleMove.restart()
    }

    function leftSample(to) {
        forgetPlaces()
        Nav.close()
        Nav.demoSheet = false
        Nav.view = to.length ? to : Backend.spaces.count > 0 ? "board" : "door"
    }

    property bool travelling: false

    function keepView() {
        if (!started || !Backend.space.length)
            return
        const link = Backend.viewLink()
        if (Backend.impl && Backend.impl.keepView)
            Backend.impl.keepView(link)
        keepPlace()
    }

    function samePlace(a, b) {
        return a !== undefined && b !== undefined && ["view", "card", "all", "space", "project", "assignee", "kind", "mark"].every(k => a[k] === b[k])
    }

    function placeNow() {
        return Object.assign({ view: Nav.view, trail: Nav.trail, query: Backend.query }, Backend.place())
    }

    function keepPlace() {
        if (!travelling)
            Qt.callLater(win.notePlace)
    }

    function notePlace() {
        if (!started || !Backend.space.length || Nav.view === "door" || Nav.view === "newspace")
            return
        const list = Nav.history.slice(0, Nav.back + 1)
        const now = placeNow()
        if (samePlace(list[list.length - 1], now)) {
            list[list.length - 1] = now
            Nav.history = list.concat(Nav.history.slice(Nav.back + 1))
            return
        }
        list.push(now)
        while (list.length > 50)
            list.shift()
        Nav.history = list
        Nav.back = list.length - 1
    }

    function travel(d) {
        if (keys.layered()) {
            if (d < 0)
                keys.closeTop()
            return
        }
        notePlace()
        const to = Nav.back + (d < 0 && !samePlace(Nav.history[Nav.back], placeNow()) ? 0 : d)
        if (to < 0 || to >= Nav.history.length)
            return
        travelling = true
        Nav.back = to
        const place = Nav.history[to]
        if (!place.card.length)
            Nav.close()
        Backend.restore(place)
        if (Backend.query !== place.query)
            Backend.search(place.query)
        Nav.retreating = true
        Nav.trail = place.trail
        Nav.view = place.view
        Nav.retreating = false
        travelling = false
    }

    function comeForward() {
        if (!window)
            return
        window.show()
        window.raise()
        window.requestActivate()
    }

    function arrive(link) {
        heldPush = link
        followPush(true)
    }

    function reachable(link) {
        const to = Backend.parseLink(Backend.localLink(link))
        return Backend.spaces.count > 0 && (!to || !to.space.length || Backend.linkSpace(to).length > 0)
    }

    function followPush(asked) {
        if (!started || !heldPush.length || Backend.spaces.count === 0)
            return
        if (!reachable(heldPush)) {
            if (asked)
                Backend.failed(Backend.notHere(Backend.parseLink(Backend.localLink(heldPush)).space))
            return
        }
        const link = heldPush
        heldPush = ""
        openLink(link)
    }

    function applyStart() {
        if (Backend.spaces.count === 0)
            Nav.view = "door"
        const screen = args.screen || ""
        if (args.update && Backend.mode === "fixture")
            fixture.announceUpdate(args.update, args.staged === "1")
        if (args.installed && Backend.mode === "fixture") {
            const disk = args.installed.split(":")
            fixture.installOnDisk(disk[0], disk[1] || "", disk[2] === "1")
            Backend.loadInstallState()
        }
        if (screen === "update-dot")
            dotPose.restart()
        if (screen === "fold")
            foldPose.restart()
        if (args.project)
            Nav.showProject(args.project)
        if (args.lane)
            Nav.lane = Nav.page = Number(args.lane)
        if (screen === "card" || screen === "mention" || screen.indexOf("card-") === 0)
            Nav.open(args.open || "BUG-12", "juniper")
        if (screen.indexOf("card-") === 0)
            cardPose.restart()
        if (screen === "mention")
            Nav.replyText = "Thanks! Can you check this one too @ha"
        if (screen.indexOf("door-") === 0) {
            Nav.view = "door"
            doorShot.restart()
        }
        if (screen === "waiting" || screen === "search" || screen === "me" || screen === "agents" || screen === "door")
            Nav.view = screen
        if (screen === "waiting" && args.pose)
            waitingPose.restart()
        if (screen === "search")
            Backend.search("coupon")
        if (screen === "new")
            Nav.composing = true
        if (screen === "keys")
            Nav.keysSheet = true
        if (screen === "done-year") {
            Backend.setDonePeriod("year")
            Nav.lane = 5
            Nav.page = 3
        }
        if (screen === "project")
            Nav.showProject(args.project || "Checkout")
        if (screen === "spaces")
            Nav.spaceSheet = true
        if (screen === "new-project")
            Nav.sheet = "project"
        if (screen === "kind-filter" || screen === "project-picker" || screen === "settings-menu" || screen === "tip") {
            if (screen === "settings-menu")
                Nav.view = "me"
            dropPose.restart()
        }
        if (screen === "picked" || screen.indexOf("picked-") === 0 || args.picked)
            pickedPose.restart()
        if (screen === "due" || screen === "assign" || screen === "react:104") {
            Nav.open("BUG-12", "juniper")
            Nav.sheet = screen
        }
        if (screen === "image") {
            Nav.open("BUG-12", "juniper")
            Qt.callLater(() => Backend.openAttachment(1))
        }
        if (screen.length === 0 && pendingLink.length && Backend.spaces.count > 0)
            Backend.follow(pendingLink, !Backend.startLink.length)
        if (tour)
            Qt.callLater(guide.start)
        if (args.sample === "1")
            Backend.startDemo()
    }

    function applyColorScheme() {
        hints.colorScheme = Theme.mode === "system" ? Qt.ColorScheme.Unknown : Theme.mode === "dark" ? Qt.ColorScheme.Dark : Qt.ColorScheme.Light
        paintBars()
    }

    function paintBars() {
        if (Theme.device && Theme.device.bars)
            Theme.device.bars(Theme.dark)
    }

    Connections {
        target: Theme
        function onModeChanged() { win.applyColorScheme() }
        function onDarkChanged() { win.turnLook() }
    }

    function turnLook() {
        Theme.turning = true
        Theme.shade = Theme.dark ? 1 : 0
        Theme.turning = false
        paintBars()
    }

    Rectangle {
        id: root
        width: guide.stage > 0 ? guide.stage : parent.width
        height: parent.height
        color: Theme.ground
        focus: true

        readonly property real room: width / Math.max(1, Theme.textScale)

        Binding { target: Nav; property: "slides"; value: root.wide && !Theme.still && drawer.visible && !Nav.touring }
        Binding { target: Nav; property: "cls"; value: root.room >= 1200 ? "wide" : root.room >= 700 ? "medium" : "narrow" }
        Binding { target: Theme; property: "pixelRatio"; value: Screen.devicePixelRatio }
        Binding { target: Theme; property: "phone"; value: Theme.touch && Math.min(root.width, root.height) < 600 }
        readonly property var margins: win.window ? win.window.SafeArea.margins : root.SafeArea.margins
        Binding { target: Nav; property: "safeTop"; value: Math.max(root.margins.top, win.safe[0]) }
        Binding { target: Nav; property: "safeRight"; value: Math.max(root.margins.right, win.safe[1]) }
        Binding { target: Nav; property: "safeBottom"; value: Math.max(root.margins.bottom, win.safe[2]) }
        Binding { target: Nav; property: "safeLeft"; value: Math.max(root.margins.left, win.safe[3]) }
        Binding { target: Nav; property: "keyboard"; value: root.keyboard }
        Binding { target: Carry; property: "layer"; value: root }

        readonly property bool narrow: Nav.cls === "narrow"
        readonly property real keyboardCover: Nav.overlap(Nav.keyboardRect ? Nav.keyboardRect : Qt.inputMethod.visible ? Qt.inputMethod.keyboardRectangle : null, height, Screen.width, Screen.devicePixelRatio)
        property real keyboard: keyboardCover
        Behavior on keyboard { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
        property Item focused: Window.activeFocusItem
        property var lifted: null

        function typing(item) {
            return !!item && item !== root && item.inputMethodHints !== undefined && item.cursorPosition !== undefined
        }

        function passSearch(from) {
            const fields = (Nav.items["search:field"] || []).concat(Nav.items["top:search"] || [])
            if (Nav.view !== "search" || fields.indexOf(from) < 0)
                return false
            const at = from.cursorPosition
            Qt.callLater(() => {
                const to = fields.find(f => f && f !== from && f.visible)
                if (!to)
                    return
                to.forceActiveFocus()
                to.cursorPosition = Math.min(at, to.length)
            })
            return true
        }

        function dropKeyboard() {
            if (typing(focused))
                root.forceActiveFocus()
            Qt.inputMethod.hide()
        }

        function scroller(item) {
            for (let p = item ? item.parent : null; p; p = p.parent)
                if (p.contentY !== undefined && p.contentHeight !== undefined && p.flickableDirection !== undefined)
                    return p
            return null
        }

        function reveal() {
            if (lifted && (keyboardCover <= 0 || scroller(focused) !== lifted)) {
                lifted.bottomMargin = 0
                lifted = null
            }
            if (keyboardCover <= 0 || !typing(focused) || !focused.visible)
                return
            const f = scroller(focused)
            if (!f)
                return
            const top = f.mapFromItem(root, 0, height - keyboardCover).y
            const shown = Math.min(f.height, top) - Theme.gapMedium
            f.bottomMargin = Math.max(0, f.height - top)
            lifted = f
            const at = focused.mapToItem(f.contentItem, 0, 0).y
            const want = at + focused.height - shown
            const most = Math.max(0, f.contentHeight + f.bottomMargin - f.height)
            const goal = want > f.contentY ? Math.min(want, most) : at < f.contentY ? Math.max(0, at - Theme.gapMedium) : f.contentY
            if (Math.abs(goal - f.contentY) < 1)
                return
            slide.target = f
            slide.to = goal
            slide.restart()
        }

        NumberAnimation { id: slide; property: "contentY"; duration: Theme.normal; easing.type: Theme.easing }
        Timer { id: revealSoon; interval: Theme.fast + 20; onTriggered: root.reveal() }
        onKeyboardCoverChanged: revealSoon.restart()
        onFocusedChanged: revealSoon.restart()

        Connections {
            target: root.focused
            ignoreUnknownSignals: true
            function onVisibleChanged() { if (root.focused && !root.focused.visible && !root.passSearch(root.focused)) root.dropKeyboard() }
        }

        Connections {
            target: typeof p99Guard !== "undefined" ? p99Guard : null
            ignoreUnknownSignals: true
            function onKeyboardMoved(rect) { Nav.keyboardRect = rect }
        }

        function measureCorner() {
            const c = typeof p99Guard !== "undefined" && p99Guard && win.window ? p99Guard.corner(win.window) : [0, 0]
            Nav.cornerLeft = c[0]
            Nav.cornerTop = c[1]
        }

        Timer { id: cornerSoon; interval: 60; onTriggered: root.measureCorner() }
        onWidthChanged: cornerSoon.restart()
        onHeightChanged: cornerSoon.restart()
        Component.onCompleted: cornerSoon.restart()

        Connections {
            target: Nav
            function onOpenKeyChanged() { if (!Backend.renaming) root.dropKeyboard() }
            function onViewChanged() { if (Nav.view !== "search" && !Nav.stillTyping) root.dropKeyboard() }
            function onSheetChanged() { if (!Nav.sheet.length) root.dropKeyboard() }
            function onComposingChanged() { if (!Nav.composing) root.dropKeyboard() }
            function onSpaceSheetChanged() { if (!Nav.spaceSheet) root.dropKeyboard() }
            function onPeopleSheetChanged() { if (!Nav.peopleSheet) root.dropKeyboard() }
            function onProjectSheetChanged() { if (!Nav.projectSheet) root.dropKeyboard() }
            function onKeysSheetChanged() { if (!Nav.keysSheet) root.dropKeyboard() }
        }
        readonly property bool wide: Nav.cls === "wide"
        readonly property bool cardOpen: Nav.openKey.length > 0
        readonly property bool split: Nav.cls === "medium" && Theme.touch
        Connections {
            target: Nav
            function onClsChanged() { if (Theme.touch && root.width > 0) unfold.restart() }
        }
        NumberAnimation { id: unfold; targets: [frame, drawer]; property: "opacity"; from: 0; to: 1; duration: Theme.normal; easing.type: Theme.easing }
        property double openedAt: 0
        onCardOpenChanged: openedAt = Date.now()

        function layered() {
            return keys.layered()
        }

        function tappedOutside() {
            if (Backend.picked.length || Date.now() - openedAt < Application.styleHints.mouseDoubleClickInterval)
                return
            const was = Backend.openSpace + "/" + Nav.openKey
            Qt.callLater(() => {
                if (Nav.openKey.length && !Nav.next && Backend.openSpace + "/" + Nav.openKey === was && !keys.layered())
                    Nav.close()
            })
        }

        Item {
            id: frame
            anchors.fill: parent
            anchors.leftMargin: Nav.safeLeft
            anchors.rightMargin: Nav.safeRight
            anchors.topMargin: root.narrow ? 0 : Nav.safeTop
            anchors.bottomMargin: root.narrow ? 0 : Nav.safeBottom
            visible: Nav.view !== "door"

            Rectangle {
                x: -Nav.safeLeft
                y: -Nav.safeTop
                width: Nav.safeLeft + side.width
                height: root.height
                color: Theme.rail
                visible: side.visible
                Rectangle { anchors.right: parent.right; width: 1; height: parent.height; color: Theme.hairline }
            }

            Item {
                id: side
                objectName: "side"
                property bool eased: false
                readonly property real goal: root.wide ? (Backend.railFolded ? Theme.iconRail : Theme.railWidth) : Nav.cls === "medium" ? Theme.iconRail : 0
                readonly property real open: root.wide ? Math.max(0, Math.min(1, (width - Theme.iconRail) / (Theme.railWidth - Theme.iconRail))) : 0
                width: goal
                height: frame.height
                visible: width > 0
                clip: true
                Behavior on width { enabled: side.eased; NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
                Connections { target: Nav; function onRailFolding() { side.eased = true } }

                Kept {
                    anchors.fill: parent
                    wanted: side.width === side.goal
                    Rectangle { anchors.fill: parent; color: Theme.rail; visible: root.wide && side.open > 0 && side.open < 1 }
                    Rail { id: rail; visible: root.wide && side.open > 0; opacity: Math.max(0, Math.min(1, (side.open - 0.4) / 0.6)); height: side.height; update: railUpdate }
                    IconRail { id: iconRail; visible: Nav.cls === "medium" || (root.wide && side.open < 1); folded: root.wide; opacity: root.wide ? Math.max(0, Math.min(1, (0.6 - side.open) / 0.6)) : 1; height: side.height; update: iconUpdate }
                    Rectangle { x: side.width - 1; width: 1; height: side.height; color: Theme.hairline; visible: root.wide && side.open > 0 && side.open < 1 }
                }
                Item {
                    visible: rail.visible
                    opacity: rail.opacity
                    UpdateDot { id: railUpdate; x: rail.updateRight - width; y: Math.round(rail.updateMiddle - height / 2) }
                }
                Item {
                    visible: iconRail.visible
                    opacity: iconRail.opacity
                    UpdateDot { id: iconUpdate; compact: true; x: iconRail.updateX; y: iconRail.updateY }
                }
            }

            Item {
                id: main
                x: side.width
                width: frame.width - x
                height: frame.height

                Kept {
                    visible: !root.narrow
                    width: topBar.width
                    height: topBar.height
                    TopBar { id: topBar; compact: root.height < 640; width: main.width; height: root.narrow ? 0 : implicitHeight }
                }
                NarrowTitle { id: ntitle; visible: root.narrow; shallow: root.height < 480; width: main.width; height: root.narrow ? implicitHeight : 0 }

                Item {
                    id: content
                    objectName: "content"
                    y: root.narrow ? ntitle.height : topBar.height
                    width: main.width
                    height: main.height - y - (root.narrow ? tabs.height : 0)
                    clip: true

                    Board { id: board; objectName: "board"; anchors.fill: parent; visible: Nav.view === "board" }
                    Lazy { anchors.fill: parent; shown: Nav.view === "waiting"; visible: shown; sourceComponent: Component { WaitingList {} } }
                    Lazy { anchors.fill: parent; shown: Nav.view === "search"; visible: shown; sourceComponent: Component { SearchView {} } }
                    Lazy { anchors.fill: parent; shown: Nav.view === "me"; visible: shown; sourceComponent: Component { MeView {} } }
                    Lazy { id: newSpace; anchors.fill: parent; shown: Nav.view === "newspace" && Backend.desktop; visible: shown; sourceComponent: Component { NewSpace {} } }
                    Lazy { anchors.fill: parent; shown: Nav.view === "agents"; visible: shown; sourceComponent: Component { AgentLog {} } }
                    Lazy { anchors.fill: parent; shown: Nav.view === "licences"; visible: shown; sourceComponent: Component { Licences {} } }
                }

                Column {
                    id: floats
                    objectName: "floats"
                    readonly property real gap: main.width - Theme.span(820)
                    readonly property bool beside: !root.narrow && topBar.headed && gap >= (commandBar.visible ? Theme.span(560) : updateBar.visible ? Theme.span(400) : Theme.span(300))
                    readonly property real room: beside ? Math.min(gap, Theme.span(480)) : Math.min(main.width - Theme.gapLarge * 2, Theme.span(480))
                    y: beside ? topBar.slim + 10 : (root.narrow ? ntitle.height : topBar.height) + 8
                    width: main.width
                    spacing: 8
                    move: Transition { NumberAnimation { property: "y"; duration: Theme.normal; easing.type: Theme.easing } }
                    Banner { id: banner; room: floats.room }
                    UpdateBar { id: updateBar; room: floats.room }
                    CommandBar { id: commandBar; floats: true; active: Nav.view !== "door"; anchors.horizontalCenter: parent.horizontalCenter; width: Math.min(main.width - Theme.gapLarge * 2, Theme.span(620), floats.beside ? floats.gap : main.width) }
                }

                BottomTabs { id: tabs; visible: root.narrow; width: main.width; height: root.narrow ? Theme.fit(58) + Nav.safeBottom : 0; anchors.bottom: parent.bottom }
            }
        }

        Door { id: doorView; anchors.fill: parent; visible: Nav.view === "door" }

        Rectangle {
            anchors.fill: parent
            z: 100
            objectName: "secret-cover"
            visible: Nav.secret && Theme.touch && Nav.appState !== Qt.ApplicationActive
            color: Theme.ground
            AppIcon { size: 64; anchors.centerIn: parent }
        }

        Rectangle {
            id: scrim
            anchors.fill: parent
            color: Theme.scrim
            opacity: (Nav.cls === "medium" && !root.split && root.cardOpen) || (Nav.composing && !root.narrow) ? 1 : 0
            visible: opacity > 0
            Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
            MouseArea { anchors.fill: parent; onClicked: { if (Nav.composing) Nav.composing = false; else Nav.close() } }
        }

        Item {
            objectName: "drawer:outside"
            anchors.fill: parent
            visible: (root.wide || root.split) && root.cardOpen && !Nav.touring
            PointHandler {
                property bool covered: false
                property bool moved: false
                property int held: 0
                acceptedButtons: Qt.LeftButton
                onPointChanged: if (active && Math.hypot(point.position.x - point.pressPosition.x, point.position.y - point.pressPosition.y) > Application.styleHints.startDragDistance) moved = true
                onActiveChanged: {
                    if (active) {
                        covered = root.layered()
                        held = point.modifiers
                        moved = false
                    } else if (!moved && !covered && held === Qt.NoModifier)
                        root.tappedOutside()
                }
            }
        }

        Item {
            id: drawer
            objectName: "drawer"
            readonly property real drawerWidth: root.narrow ? root.width : root.split ? main.width : Nav.cls === "medium" ? Math.max(440, Math.min(720, root.width * 0.6)) : Math.max(Theme.drawerWidth, Math.min(720, Math.round(root.width * 0.32)))
            readonly property int corner: root.narrow ? 0 : Theme.radiusLane
            readonly property real topEdge: root.wide ? frame.y + main.y + topBar.height : 0
            width: drawerWidth + (root.narrow ? 0 : Nav.safeRight)
            y: topEdge
            height: root.height - topEdge
            x: root.cardOpen && !Nav.next ? root.width - width : root.width + 24
            visible: x < root.width
            onVisibleChanged: if (!visible && Nav.next) Qt.callLater(Nav.arrive)
            Behavior on x { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }

            MouseArea { anchors.fill: parent; z: -1; objectName: "drawer:floor" }

            Item {
                visible: !root.narrow
                x: -24
                z: -2
                width: parent.width + 24
                height: parent.height
                clip: true
                RectangularShadow { x: 24; width: drawer.width; height: drawer.height; radius: drawer.corner; blur: 24; color: Theme.shadow }
            }
            Rectangle {
                objectName: "drawer:edge"
                visible: !root.narrow
                z: 2
                width: parent.width + 1
                height: parent.height
                topLeftRadius: drawer.corner
                bottomLeftRadius: drawer.corner
                color: "transparent"
                border.width: 1
                border.color: Theme.hairline
            }

            Kept {
                id: drawerKept
                anchors.fill: parent
                Rectangle { anchors.fill: parent; z: -1; topLeftRadius: drawer.corner; bottomLeftRadius: drawer.corner; color: Theme.panel }

                Loader {
                    id: detailLoader
                    anchors.fill: parent
                    anchors.leftMargin: root.narrow ? Nav.safeLeft : 0
                    anchors.rightMargin: Nav.safeRight
                    active: root.cardOpen || drawer.visible
                    sourceComponent: CardDetail { mode: root.narrow ? "full" : "drawer"; over: drawerKept.on ? drawerMarks : null }
                }
            }
            Item {
                id: drawerMarks
                readonly property Item page: detailLoader.item
                x: detailLoader.x
                y: page ? page.viewTop : 0
                width: detailLoader.width
                height: page ? page.viewHeight : 0
                clip: true
            }
        }

        Rectangle { anchors.fill: parent; visible: Nav.composing && root.narrow; color: Theme.panel }

        Lazy {
            shown: Nav.composing
            visible: shown
            anchors.horizontalCenterOffset: root.narrow ? (Nav.safeLeft - Nav.safeRight) / 2 : 0
            width: root.narrow ? root.width - Nav.safeLeft - Nav.safeRight : Math.min(600, root.width - 48)
            height: root.narrow ? root.height : item ? Math.min(item.implicitHeight, root.height - 48) : 0
            anchors.centerIn: parent
            sourceComponent: Component { NewCard { full: root.narrow } }
        }

        ProjectSheet { anchors.fill: parent }
        SpaceSheet { anchors.fill: parent }
        Lazy { id: people; anchors.fill: parent; shown: Nav.peopleSheet; sourceComponent: Component { PeopleSheet {} } }
        Sheet { anchors.fill: parent }
        Lazy { anchors.fill: parent; shown: Nav.keysSheet; sourceComponent: Component { KeysSheet {} } }
        Lazy { anchors.fill: parent; shown: Nav.demoSheet; sourceComponent: Component { DemoSheet {} } }
        Viewer { id: viewer; anchors.fill: parent }

        CardTile {
            id: ghost
            ghost: true
            visible: (Carry.active || Carry.flying) && Carry.card !== null
            card: Carry.card
            width: Carry.tileWidth
            x: Carry.shown.x
            y: Carry.shown.y
            rotation: Carry.flying ? 1.5 * (1 - Carry.flown) : 1.5
            z: 50
            Rectangle { anchors.fill: parent; anchors.margins: -1; z: -1; radius: Theme.radius + 2; color: "transparent"; border.width: 8; border.color: Theme.shadow }
        }

        SelectBar {
            id: selectBar
            z: 55
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom
            anchors.bottomMargin: Nav.safeBottom + (root.narrow ? 82 : 20)
            anchors.horizontalCenterOffset: (Nav.safeLeft - Nav.safeRight) / 2
            width: Math.min(parent.width - Nav.safeLeft - Nav.safeRight - 24, Math.max(820, selectBar.wish))
        }
        Connections {
            target: Theme.device
            ignoreUnknownSignals: true
            function onBack() {
                if (!keys.closeTop())
                    Theme.device.leave()
            }
        }
        EdgeSwipe {
            objectName: "edge-swipe"
            z: 58
            height: parent.height
            live: Theme.platform === "ios" && !Carry.active && !(Nav.textPick && Nav.textPick.dragging) && (keys.layered() || root.cardOpen || Nav.view !== "board" && !(Nav.view === "door" && Backend.spaces.count === 0 && doorView.step === "start"))
            onBack: keys.closeTop()
        }
        Toast {
            id: toast
            held: Backend.lostAnswers.length ? Backend.lostAnswers[0] : null
            onHeldRead: Backend.heardLost(held.full)
            onHeldOpened: {
                const lost = held
                Backend.heardLost(lost.full)
                win.showCard(() => Backend.openCard(lost.space, lost.key))
            }
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom
            here: held !== null && root.cardOpen && Backend.openRef === held.full
            anchors.bottomMargin: root.narrow && kept ? parent.height - height - Nav.safeTop - Theme.fit(56) - Theme.gap : Nav.safeBottom + (root.narrow ? 86 : 24)
            z: 60
        }

        Tour {
            id: guide
            active: win.tour
            win: win.window
            desktop: !win.mobile && Number(win.args.w || win.width) >= 1200
            offline: win.args.out !== undefined
            fullWidth: Number(win.args.w || win.width)
        }

    }

    function pressed(e) { keys.press(e) }
    Keys.onPressed: e => pressed(e)

    QtObject {
        id: doorSteps
        property string now: doorView.step
        property string last: ""
        property string before: ""
        onNowChanged: {
            before = last
            last = now
        }
    }

    Timer {
        id: chordTimer
        interval: 700
        onTriggered: { if (keys.spaceChord) { keys.spaceChord = false; keys.cycleSpace(1) } }
    }

    QtObject {
        id: keys
        property bool spaceChord: false
        property int pickAt: -1

        function pickables() {
            const out = []
            for (let i = 0; i < Backend.attachments.count; ++i)
                out.push({ kind: "file", id: Backend.attachments.get(i).id })
            const strip = out.map(p => p.id)
            for (const f of Backend.cardFiles)
                if (strip.indexOf(f.id) < 0)
                    out.push({ kind: "file", id: f.id })
            const links = Backend.card && Backend.card.links ? Backend.card.links : []
            for (const l of links)
                out.push({ kind: "link", url: l.url })
            return out
        }

        function page(d) {
            const at = cardLanes()
            if (!at)
                return step(0, d)
            const n = Backend.lanes[at.lane].count
            Nav.selected = Backend.lanes[at.lane].get(Math.max(0, Math.min(n - 1, at.index + d * 8))).key
        }

        function cardLanes() {
            const at = Nav.selected.length ? Backend.findCard(Nav.selected) : null
            return at
        }

        function step(dl, di) {
            let at = cardLanes()
            if (!at) {
                for (let l = 0; l < 6; ++l)
                    if (Backend.lanes[l].count) {
                        Nav.selected = Backend.lanes[l].get(0).key
                        return
                    }
                return
            }
            let l = at.lane, i = at.index
            if (dl !== 0) {
                for (let n = l + dl; n >= 0 && n < 6; n += dl)
                    if (Backend.lanes[n].count) {
                        Nav.selected = Backend.lanes[n].get(Math.min(i, Backend.lanes[n].count - 1)).key
                        return
                    }
                return
            }
            i = Math.max(0, Math.min(Backend.lanes[l].count - 1, i + di))
            Nav.selected = Backend.lanes[l].get(i).key
        }

        function laneJump(n) {
            if (Nav.openKey.length)
                Nav.close()
            if (Nav.paged)
                Nav.page = n
            else if (Nav.cls === "narrow")
                Nav.lane = n
            if (Backend.lanes[n].count)
                Nav.selected = Backend.lanes[n].get(0).key
        }

        function layered() {
            return Carry.active || !!Nav.menu && Nav.menu.visible || viewer.open || Nav.demoSheet || Nav.keysSheet || Nav.sheet.length > 0 || Nav.peopleSheet || Nav.spaceSheet || Nav.projectSheet || Nav.composing || Nav.openKey.length > 0 && Nav.editing
        }

        function doorBack() {
            const from = doorView.step
            if (from === "start" || from === "spaces" || Nav.relinkSpace.length)
                return false
            const to = from === "join" && (doorView.target.length || doorSteps.before === "spaces") ? "spaces" : "start"
            doorView.go(to)
            doorView.target = ""
            return true
        }

        function closeTop() {
            if (Carry.active) { Carry.cancel(); return true }
            if (Nav.menu && Nav.menu.visible) { Nav.menu.close(); return true }
            if (viewer.open) { viewer.close(); return true }
            if (Nav.demoSheet) { Nav.demoSheet = false; return true }
            if (Nav.keysSheet) { Nav.keysSheet = false; return true }
            if (Nav.sheet.length) { Nav.dismiss(); return true }
            if (Nav.peopleSheet) { if (!people.item.stepBack()) Nav.peopleSheet = false; return true }
            if (Nav.spaceSheet) { Nav.spaceSheet = false; return true }
            if (Nav.projectSheet) { Nav.projectSheet = false; return true }
            if (Nav.composing) { Nav.composing = false; return true }
            if (Nav.textPick && Nav.textPick.any) { Nav.textPick.drop(); return true }
            if (Nav.openKey.length) {
                if (!Nav.editing && detailLoader.item && detailLoader.item.mentioning)
                    detailLoader.item.hush()
                else
                    Nav.leaveCard()
                return true
            }
            if (Nav.view === "door" && doorBack())
                return true
            if (Nav.view === "newspace" && newSpace.item && newSpace.item.stepBack())
                return true
            if (Nav.view !== "board")
                return Nav.retreat()
            if (Backend.picked.length) { Backend.picked = []; return true }
            if (Nav.selected.length) {
                const seen = Backend.findCard(Nav.selected) !== null
                Nav.selected = ""
                if (seen)
                    return true
            }
            if (Backend.chosen.length) { Nav.leaveProject(); return true }
            return false
        }

        readonly property var table: KeyTable.load(Qt.resolvedUrl("."))

        function boardMark() {
            const at = cardLanes()
            if (!at)
                return
            const r = Backend.lanes[at.lane].get(at.index)
            Backend.setMarkOn(r.key, r.mark === "check" ? "" : "check", "")
        }

        function boardDrop() {
            if (Backend.picked.length) {
                Nav.bulk = true
                Nav.sheet = "drop"
            } else if (Nav.selected.length && Backend.laneOf(Nav.selected) !== "done") {
                Nav.bulk = false
                Nav.sheet = "drop"
            }
        }

        readonly property var actions: ({
            "keys": () => { Nav.keysSheet = !Nav.keysSheet },
            "window.travel": (t, k) => win.travel(k === Qt.Key_Left ? -1 : 1),
            "window.full": () => {
                if (win.window && !win.mobile)
                    win.window.visibility = win.window.visibility === Window.FullScreen ? Window.Windowed : Window.FullScreen
            },
            "window.close": () => closeTop(),
            "window.rail": () => Nav.foldRail(),
            "window.settings": () => { if (Nav.view === "me") Nav.retreat(); else Nav.go("me") },
            "window.notifications": () => { Backend.setNotifications(!Backend.notifications); toast.show(Backend.notifications ? "Notifications on" : "Notifications off") },
            "search": () => { if (Nav.cls === "narrow") Nav.go("search"); else { const f = Nav.pick("top:search"); if (f) f.forceActiveFocus(); else { Nav.go("search"); Qt.callLater(() => { const g = Nav.pick("top:search"); if (g) g.forceActiveFocus() }) } } },
            "projects": () => { Nav.projectSheet = true },
            "project.new": () => { if (Backend.canAddProject()) Nav.sheet = "project" },
            "card.new": () => { if (Backend.canWrite()) Nav.composing = true },
            "spaces.next": () => { spaceChord = true; chordTimer.restart() },
            "spaces.previous": () => cycleSpace(-1),
            "spaces.list": () => { Nav.spaceSheet = !Nav.spaceSheet },
            "spaces.all": () => { Backend.setAllSpaces(!Backend.allSpaces); Nav.go("board") },
            "spaces.number": t => {
                const i = Number(t) - 1
                if (i < Backend.spaces.count) { Backend.selectSpace(Backend.spaces.get(i).slug); Nav.go("board") }
            },
            "board.lane": t => laneJump(Number(t) - 1),
            "board.step": (t, k) => step(k === Qt.Key_Left || t === "h" ? -1 : k === Qt.Key_Right || t === "l" ? 1 : 0, k === Qt.Key_Up || t === "k" ? -1 : k === Qt.Key_Down || t === "j" ? 1 : 0),
            "board.first": () => { const at = cardLanes(); if (at) Nav.selected = Backend.lanes[at.lane].get(0).key },
            "board.last": () => { const at = cardLanes(); if (at) Nav.selected = Backend.lanes[at.lane].get(Backend.lanes[at.lane].count - 1).key },
            "board.page": (t, k) => page(k === Qt.Key_PageUp ? -1 : 1),
            "board.one-lane": () => { const at = cardLanes(); if (at) Nav.lane = at.lane; Nav.oneLane = !Nav.oneLane },
            "board.period": () => { Nav.sheet = "period" },
            "board.open": () => { if (!Nav.selected.length) return false; Nav.open(Nav.selected) },
            "board.move": () => { if (!Nav.selected.length) return false; Nav.sheet = "move" },
            "board.mark": () => { if (!Nav.selected.length) return false; boardMark() },
            "board.drop": () => boardDrop(),
            "board.pick": () => { if (!Nav.selected.length) return false; Backend.togglePick(Nav.selected) },
            "board.kinds": () => { const kinds = [""].concat(Theme.kinds.filter(x => Backend.figures.kinds[x])); Backend.setKind(kinds[(kinds.indexOf(Backend.kind) + 1) % kinds.length]) },
            "board.marks": () => Backend.cycleMarks(Nav.selected),
            "card.move": () => { Nav.sheet = "move" },
            "card.due": () => { Nav.sheet = "due" },
            "card.assign": () => { Nav.sheet = "assign" },
            "card.attach": () => { Nav.sheet = "attach" },
            "card.actions": () => { Nav.sheet = "manage" },
            "card.drop": () => { if (Backend.card.lane === "done") return false; Nav.bulk = false; Nav.sheet = "drop" },
            "card.order": () => Backend.setNewestFirst(!Backend.newestFirst),
            "card.leap": () => { const d = Nav.pick("detail:leap"); if (d) d.leap() },
            "card.scroll": (t, k) => { const d = Nav.pick("detail:leap"); if (d) d.scrollPage(k === Qt.Key_PageUp ? -1 : 1) },
            "card.pick": () => {
                const list = pickables()
                if (list.length) { pickAt = (pickAt + 1) % list.length; Nav.picking = JSON.stringify(list[pickAt]) }
            },
            "card.follow": () => {
                if (!Nav.picking.length)
                    return false
                const p = JSON.parse(Nav.picking)
                if (p.kind === "file") Backend.openAttachment(p.id)
                else Qt.openUrlExternally(p.url)
            },
            "card.comment": () => { const r = Nav.pick("detail:reply"); if (r) r.forceActiveFocus() },
            "card.reply": () => {
                let newest = 0
                for (let i = 0; i < Backend.thread.count; ++i)
                    if (Backend.thread.get(i).type === "comment")
                        newest = Math.max(newest, Backend.thread.get(i).id)
                if (newest > 0)
                    Nav.replyTo = newest
                const r = Nav.pick("detail:reply")
                if (r) r.forceActiveFocus()
            },
            "card.copy": () => toast.show(Backend.cardUrl(Backend.card.space, Backend.card.key)),
            "card.mark": () => Backend.setMarkOn(Backend.card.key, Backend.card.mark === "check" ? "" : "check", ""),
            "waiting.step": (t, k) => Nav.pick("waiting:page").act("waiting.step", t, k),
            "waiting.open": (t, k) => Nav.pick("waiting:page").act("waiting.open", t, k),
            "waiting.seen": (t, k) => Nav.pick("waiting:page").act("waiting.seen", t, k),
            "waiting.pin": (t, k) => Nav.pick("waiting:page").act("waiting.pin", t, k),
            "waiting.undo": (t, k) => Nav.pick("waiting:page").act("waiting.undo", t, k)
        })

        function run(row, e) {
            e.accepted = actions[row.id](e.text, e.key) !== false
        }

        function press(e) {
            const shift = e.modifiers & Qt.ShiftModifier
            const alt = e.modifiers & Qt.AltModifier
            const ctrl = e.modifiers & (Qt.ControlModifier | Qt.MetaModifier)
            if (ctrl)
                return
            const k = e.key
            const t = e.text
            const cardOpen = Nav.openKey.length > 0
            Nav.keyboardSeen = true
            if (k === Qt.Key_Back) {
                e.accepted = closeTop()
                return
            }
            e.accepted = true
            if (spaceChord && !Nav.composing && !Nav.sheet.length) {
                spaceChord = false
                chordTimer.stop()
                const chord = KeyTable.find(["chord"], t, k, shift, alt, false)
                if (chord)
                    return run(chord, e)
                cycleSpace(1)
            }
            const always = KeyTable.find(["always"], t, k, shift, alt, false)
            if (always)
                return run(always, e)
            if (Nav.composing || Nav.sheet.length || Nav.keysSheet)
                return e.accepted = false
            const here = cardOpen ? (Backend.card ? "card" : "") : Nav.view === "waiting" && Nav.pick("waiting:page") ? "waiting" : Nav.view === "board" ? "board" : ""
            const row = KeyTable.find(["anywhere", here], t, k, shift, alt, false)
            if (!row)
                return e.accepted = false
            run(row, e)
        }

        function screenScopes() {
            const cardOpen = Nav.openKey.length > 0
            const here = cardOpen ? "card" : Nav.view === "waiting" ? "waiting" : Nav.view === "board" ? "board" : ""
            return ["always", "anywhere", "chord", here]
        }

        function cycleSpace(d) {
            const n = Backend.spaces.count
            if (n < 2)
                return
            let i = 0
            for (; i < n; ++i)
                if (Backend.spaces.get(i).slug === Backend.space)
                    break
            Backend.selectSpace(Backend.spaces.get((i + d + n) % n).slug)
            toast.show(Backend.spaceInfo(Backend.space).name)
        }
    }

    Timer {
        id: sampleMove
        interval: 400
        onTriggered: {
            const at = win.args.move.split(":")
            Backend.move(at[0], at[1], 0)
        }
    }

    Timer {
        id: dropPose
        interval: 400
        onTriggered: {
            const screen = win.args.screen || ""
            if (screen === "kind-filter") {
                const box = Nav.pick("top:kinds")
                if (Nav.cls === "narrow")
                    Nav.sheet = "filters"
                else if (!box || !box.visible)
                    restart()
                else
                    box.popup.open()
            }
            if (screen === "project-picker")
                Nav.projectSheet = true
            if (screen === "settings-menu") {
                const face = Nav.pick("profile:avatar")
                if (!face || Backend.profile === null) {
                    restart()
                    return
                }
                const menu = Array.from(face.data).find(o => o.objectName === "profile:pictureMenu")
                if (menu)
                    menu.show(false)
            }
            if (screen === "tip") {
                const label = Nav.pick("sync:label")
                if (!label) {
                    restart()
                    return
                }
                win.sharedTip.parent = label
                win.sharedTip.text = label.Accessible.description
                win.sharedTip.y = label.height + 6
                win.sharedTip.x = label.width - win.sharedTip.width
                win.sharedTip.open()
            }
        }
    }
    Timer {
        id: cardPose
        interval: 300
        onTriggered: {
            const screen = win.args.screen || ""
            const head = Nav.pick("detail:head")
            if (!Backend.card || !head) {
                restart()
                return
            }
            if (screen === "card-lane")
                Nav.pick("detail:lane").popup.open()
            if (screen === "card-actions") {
                Nav.sheetFrom = Nav.pick("detail:more")
                Nav.sheetFromFor = "manage"
                Nav.sheet = "manage"
            }
            if (screen === "card-mark")
                head.parent.explainMark("check")
            if (screen === "card-talk" || screen === "card-end") {
                for (let i = 0; i < Backend.thread.count; ++i)
                    if (Backend.thread.get(i).type === "talk" && screen === "card-talk")
                        Backend.showTalk(Backend.openRef + "|" + Backend.thread.get(i).key, true)
                foot.restart()
            }
            if (screen === "card-done") {
                Backend.move(Backend.card.key, "done", 0)
                Backend.setDue(Backend.card.key, "2026-12-14")
            }
        }
    }

    Timer {
        id: foot
        interval: 300
        onTriggered: { const at = Nav.pick("detail:scroll"); if (at) at.contentY = Math.max(0, at.contentHeight - at.height) }
    }

    Timer {
        id: pickedPose
        interval: 300
        onTriggered: {
            const keys = []
            for (let n = 0; n < Backend.lanes.length && keys.length < 3; n++)
                for (let i = 0; i < Backend.lanes[n].count && keys.length < 3; i++)
                    keys.push(Backend.lanes[n].get(i).key)
            if (keys.length < 3) {
                restart()
                return
            }
            Backend.picked = win.args.picked ? win.args.picked.split(",") : keys
            const screen = win.args.screen || ""
            if (screen.indexOf("picked-") === 0)
                bulkPose.restart()
        }
    }
    Timer {
        id: bulkPose
        interval: 200
        onTriggered: {
            Nav.bulk = true
            Nav.sheet = (win.args.screen || "").slice(7)
        }
    }

    Timer {
        id: foldPose
        interval: Number(win.args.at || 500)
        onTriggered: Nav.foldRail()
    }

    Timer {
        id: waitingPose
        interval: 300
        onTriggered: {
            const w = Nav.pick("waiting:page")
            if (w)
                w.pose(win.args.pose)
        }
    }

    Timer {
        id: doorShot
        property int stage: 0
        interval: 150
        onTriggered: {
            const screen = win.args.screen || ""
            if (screen === "door-code") {
                if (stage === 0) {
                    doorView.email = "ada@example.com"
                    Backend.askCode(doorView.email)
                } else {
                    const code = Nav.pick("door:code")
                    code.forceActiveFocus()
                    code.insert(0, "4821")
                    return
                }
            } else if (screen === "door-desktop") {
                if (stage === 0) {
                    doorView.go("join")
                } else {
                    Nav.pick("door:address").text = "p99.example.com"
                    Nav.pick("door:joincode").insert(0, "P99-NEWCOMER-CODE")
                    doorView.joinNow()
                    return
                }
            } else if (screen === "door-address") {
                if (stage === 0) {
                    doorView.go("join")
                } else {
                    Nav.pick("door:address").text = "p99.example.com"
                    return
                }
            } else {
                if (stage === 0) {
                    doorView.go("join")
                } else if (stage === 1) {
                    const field = Nav.pick("door:joincode")
                    field.insert(0, "P99-TOTP-CODE-11")
                    field.parent.shown = screen === "door-join-shown"
                    doorView.joinNow()
                } else {
                    const totp = Nav.pick("door:totp")
                    totp.forceActiveFocus()
                    totp.insert(0, "12")
                    return
                }
            }
            stage += 1
            restart()
        }
    }
    FrameAnimation {
        readonly property int span: Number(win.args.wait || 900)
        property bool taken: false
        running: win.args.shot !== undefined && !taken
        onTriggered: {
            if (currentFrame * 16 < span || elapsedTime * 1000 < span)
                return
            taken = true
            const over = root.Overlay.overlay
            const popped = over ? over.children.find(c => c.visible && c.width > 0 && c.height > 0) : null
            if (!popped) {
                root.grabToImage(r => { r.saveToFile(win.args.shot); Qt.quit() })
                return
            }
            const ok = root.grabToImage(r => {
                shotBase.source = r.url
                const at = popped.mapToItem(root, 0, 0)
                shotOver.x = at.x
                shotOver.y = at.y
                shotOver.width = popped.width
                shotOver.height = popped.height
                const ok2 = popped.grabToImage(o => {
                    shotOver.source = o.url
                    Qt.callLater(() => { if (!shotStack.grabToImage(s => { s.saveToFile(win.args.shot); Qt.quit() })) Qt.exit(5) })
                })
                if (!ok2) Qt.exit(4)
            })
            if (!ok) Qt.exit(3)
        }
    }

    Item {
        id: shotStack
        visible: win.args.shot !== undefined && shotBase.source.toString().length > 0
        z: -1
        width: root.width
        height: root.height
        Image { id: shotBase; anchors.fill: parent; cache: false }
        Image { id: shotOver; cache: false }
    }
}
