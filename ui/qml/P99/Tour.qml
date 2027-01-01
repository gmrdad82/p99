import QtQuick
import P99

Item {
    id: tour
    property bool active: false
    property bool desktop: false
    property bool offline: false
    property var win: null
    property real fullWidth: 0
    property real stage: 0
    property string startMode: "light"
    property real t: 0
    property real total: 1
    property var steps: []
    property real last: -1
    readonly property string cls: Nav.cls

    anchors.fill: parent
    z: 100

    function ease(kind, p) {
        if (kind === "out")
            return 1 - Math.pow(1 - p, 3)
        if (kind === "fling")
            return 1 - Math.pow(1 - p, 4)
        if (kind === "linear")
            return p
        return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2
    }

    function centre(name) {
        const item = typeof name === "string" ? Nav.pick(name) : name
        if (!item)
            return null
        const at = item.mapToItem(tour, item.width / 2, item.height / 2)
        return { x: at.x, y: at.y }
    }

    function build() {
        const s = []
        let c = 0
        const c0 = Nav.cls
        const wait = ms => { c += ms }
        const act = fn => { s.push({ at: c, dur: 0, begin: fn }) }
        const anim = (dur, begin, run, kind) => { s.push({ at: c, dur: dur, begin: begin, run: run, kind: kind || "inout" }); c += dur }
        const moveTo = (target, dur) => {
            let from = null, to = null
            anim(dur || 700, () => {
                finger.opacity = 1
                from = { x: finger.cx, y: finger.cy }
                to = typeof target === "function" ? target() : centre(target)
                if (!to)
                    to = from
            }, p => { finger.cx = from.x + (to.x - from.x) * p; finger.cy = from.y + (to.y - from.y) * p })
        }
        const tap = (target, fn, dur) => {
            moveTo(target, dur)
            anim(110, null, p => finger.press = p, "out")
            act(fn)
            anim(160, null, p => finger.press = 1 - p, "out")
            wait(260)
        }
        const scroll = (name, prop, toFn, dur, kind) => {
            let item = null, from = 0, to = 0
            anim(dur, () => {
                item = Nav.pick(name)
                if (!item)
                    return
                from = item[prop]
                to = toFn(item)
            }, p => { if (item) item[prop] = from + (to - from) * p }, kind)
        }
        const type = (get, set, text, dur) => {
            let base = ""
            anim(dur, () => { base = get() }, p => set(base + text.slice(0, Math.round(p * text.length))), "linear")
        }
        const wideish = c0 !== "narrow"
        const railOr = (rail, tab) => wideish ? rail : tab

        act(() => { finger.cx = tour.width * 0.55; finger.cy = tour.height * 0.55; finger.opacity = 0 })
        wait(1600)

        if (c0 === "wide") {
            moveTo(() => ({ x: tour.width * 0.6, y: tour.height * 0.45 }), 800)
            scroll("board:wide", "contentX", f => Math.max(0, f.contentWidth - f.width), 1800, "inout")
            wait(700)
        } else if (c0 === "medium") {
            tap("lanetab:medium:3", () => Nav.page = 3)
            wait(1000)
        } else {
            tap("lanetab:narrow:3", () => Nav.lane = Nav.page = 3)
            wait(900)
            tap("lanetab:narrow:5", () => Nav.lane = Nav.page = 5)
            wait(700)
        }

        const doneList = c0 === "narrow" && !Nav.paged ? "board:rows" : "lanelist:" + c0 + ":5"
        moveTo(doneList, 700)
        scroll(doneList, "contentY", f => Math.max(0, f.contentHeight - f.height + f.bottomMargin), 1000, "fling")
        wait(700)
        scroll(doneList, "contentY", f => 0, 1000, "fling")
        wait(600)

        if (wideish) {
            let from = null, to = null, src = null
            moveTo("tile:FTR-14", 700)
            act(() => {
                src = Nav.pick("tile:FTR-14")
                if (!src)
                    return
                const at = src.mapToItem(tour, 0, 0)
                ghost.card = src.card
                ghost.width = src.width
                ghost.x = at.x
                ghost.y = at.y
                ghost.opacity = 1
                Nav.lifted = "FTR-14"
                from = { x: at.x, y: at.y }
            })
            anim(1300, () => {
                const list = Nav.pick("lanelist:" + c0 + ":4")
                const at = list ? list.mapToItem(tour, 0, 0) : { x: from.x + 280, y: from.y }
                to = { x: at.x, y: at.y }
            }, p => {
                ghost.x = from.x + (to.x - from.x) * p
                ghost.y = from.y + (to.y - from.y) * p - Math.sin(p * Math.PI) * 24
                ghost.rotation = Math.sin(p * Math.PI) * 2
                finger.cx = ghost.x + ghost.width / 2
                finger.cy = ghost.y + 40
            })
            act(() => { Backend.move("FTR-14", "releasing", 0); Nav.lifted = "" })
            anim(260, null, p => ghost.opacity = 1 - p, "out")
            wait(900)
        }

        if (c0 === "wide") {
            scroll("board:wide", "contentX", f => 0, 1400, "inout")
            wait(400)
        } else if (c0 === "medium") {
            tap("lanetab:medium:0", () => Nav.page = 0)
            wait(700)
        } else {
            tap("lanetab:narrow:2", () => Nav.lane = Nav.page = 2)
            wait(700)
        }

        if (wideish) {
            tap("rail:Checkout", () => { Nav.showProject("Checkout") })
            wait(1700)
            tap("rail:Returns", () => { Nav.showProject("Returns") })
            wait(1400)
            tap("rail:all", () => { Nav.showProject("") })
            wait(900)
        } else {
            tap("ntitle:pick", () => Nav.projectSheet = true)
            wait(700)
            tap("psheet:Checkout", () => { Nav.showProject("Checkout"); Nav.projectSheet = false })
            wait(1700)
            tap("ntitle:pick", () => Nav.projectSheet = true)
            wait(600)
            tap("psheet:all", () => { Nav.showProject(""); Nav.projectSheet = false })
            wait(900)
        }

        tap("tile:BUG-12", () => Nav.open("BUG-12"))
        wait(1300)
        moveTo("detail:scroll", 600)
        scroll("detail:scroll", "contentY", f => Math.max(0, f.contentHeight - f.height), 2600, "inout")
        wait(900)
        tap("react:5", () => Backend.react("BUG-12", 106, "👍", true))
        wait(900)
        tap("detail:reply", () => { const r = Nav.pick("detail:reply"); if (r && !tour.offline) r.forceActiveFocus() })
        type(() => Nav.replyText, v => Nav.replyText = v, "Looks right on my phone too. ", 1900)
        wait(300)
        type(() => Nav.replyText, v => Nav.replyText = v, "@ha", 700)
        wait(1300)
        tap("mention:jun", () => Nav.replyText = Nav.replyText.replace(/@ha$/, "@jun "))
        wait(900)
        if (!wideish) {
            moveTo("detail:scroll", 500)
            scroll("detail:scroll", "contentY", f => 0, 1300, "inout")
            wait(300)
            tap("detail:lane", () => { const b = Nav.pick("detail:lane"); if (b) b.popup.open() })
            wait(700)
            tap(() => { const b = Nav.pick("detail:lane"); if (!b) return null; const pop = b.popup.contentItem; const rh = pop && b.count ? pop.height / b.count : Theme.tap; const at = pop ? pop.mapToItem(tour, pop.width / 2, rh * 3.5) : b.mapToItem(tour, b.width / 2, b.height * 4); return { x: at.x, y: at.y } }, () => {
                const b = Nav.pick("detail:lane")
                if (b) { b.popup.close() }
                Backend.move("BUG-12", "validating", 0)
            })
            wait(1000)
        }
        tap("detail:close", () => { Nav.replyText = ""; Nav.close() })
        wait(900)

        tap(railOr("rail:waiting", "tab:waiting"), () => Nav.go("waiting"))
        wait(2400)

        if (wideish) {
            tap("top:search", () => { Backend.search(""); Nav.go("search") })
        } else {
            tap("tab:search", () => { Backend.search(""); Nav.go("search") })
            tap("search:field", () => {})
        }
        type(() => "", v => Backend.search(v), "coupon", 1300)
        wait(2200)

        tap(railOr("rail:me", "tab:me"), () => Nav.go("me"))
        wait(1000)
        const other = tour.startMode === "dark" ? "light" : "dark"
        tap("theme:" + other, () => Backend.setTheme(other))
        wait(1900)
        tap("theme:" + tour.startMode, () => Backend.setTheme(tour.startMode))
        wait(1200)

        tap(railOr("rail:all", "tab:board"), () => { Nav.showProject("") })
        wait(800)
        tap(wideish ? "top:new" : "fab", () => { Nav.newTitle = ""; Nav.composing = true })
        wait(800)
        tap("new:title", () => {})
        type(() => "", v => Nav.newTitle = v, "Gift card balance shows €0 after paying", 2200)
        wait(1600)
        tap("new:cancel", () => Nav.composing = false)
        wait(900)

        if (tour.desktop) {
            anim(300, null, p => finger.opacity = 1 - p, "out")
            const low = 560
            anim(3200, null, p => tour.setWidth(tour.fullWidth + (low - tour.fullWidth) * p), "inout")
            wait(1800)
            anim(3200, null, p => tour.setWidth(low + (tour.fullWidth - low) * p), "inout")
            wait(1400)
        } else {
            wait(1200)
        }
        steps = s
        total = c
    }

    function setWidth(w) {
        if (offline || !win)
            stage = Math.round(w)
        else
            win.width = Math.round(w)
    }

    function reset() {
        Backend.impl.setup({})
        Backend.start(Backend.impl)
        Nav.close()
        Nav.composing = false
        Nav.projectSheet = false
        Nav.view = "board"
        Backend.setKind("")
        Backend.setMark("")
        Backend.search("")
        Nav.replyText = ""
        Nav.lane = 2
        Nav.page = 0
        Nav.lifted = ""
        Backend.setTheme(startMode)
        for (const name of ["board:wide"])
            for (const f of Nav.items[name] || [])
                f.contentX = 0
        for (const name in Nav.items)
            if (name.indexOf("lanelist:") === 0 || name === "board:rows")
                for (const f of Nav.items[name])
                    f.contentY = 0
        if (desktop)
            setWidth(fullWidth)
        ghost.opacity = 0
        finger.opacity = 0
        finger.press = 0
        for (const st of steps) {
            st.started = false
            st.done = false
        }
    }

    function apply(now) {
        if (now < last)
            reset()
        last = now
        for (const st of steps) {
            if (now < st.at)
                break
            if (st.done)
                continue
            if (!st.started) {
                st.started = true
                if (st.begin)
                    st.begin()
            }
            const p = st.dur > 0 ? Math.min(1, (now - st.at) / st.dur) : 1
            if (st.run)
                st.run(ease(st.kind, p))
            if (p >= 1)
                st.done = true
        }
    }

    onTChanged: if (active) apply(t)

    function start() {
        Nav.touring = true
        startMode = Theme.mode === "system" ? (Theme.dark ? "dark" : "light") : Theme.mode
        build()
        reset()
        console.warn("P99 tour length ms", total)
        clock.duration = total
        clock.to = total
        clock.start()
    }

    NumberAnimation {
        id: clock
        target: tour
        property: "t"
        from: 0
        loops: Animation.Infinite
    }

    CardTile {
        id: ghost
        ghost: true
        opacity: 0
        visible: opacity > 0
        Rectangle { anchors.fill: parent; anchors.margins: -1; z: -1; radius: Theme.radius + 2; color: "transparent"; border.width: 8; border.color: Theme.shadow }
    }

    Rectangle {
        id: finger
        property real cx: 0
        property real cy: 0
        property real press: 0
        width: 40
        height: 40
        radius: Theme.pill(height)
        x: cx - 20
        y: cy - 20
        scale: 1 - press * 0.22
        opacity: 0
        visible: opacity > 0
        color: Theme.tint(Theme.accent, 0.26 + press * 0.2)
        border.width: 2
        border.color: Theme.tint(Theme.accent, 0.65)
    }
}
