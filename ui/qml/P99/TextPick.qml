import QtQuick
import P99
import "Markdown.js" as Md

Item {
    id: pick
    property Item md: null
    property Flickable view: null
    property bool byTouch: false
    property bool dragging: false
    property var leaves: []
    property var rulers: []
    property string about: ""
    property var first: null
    property var last: null
    property var span: null
    property point finger: Qt.point(0, 0)
    property bool roaming: false
    property bool dropped: false
    readonly property bool any: span !== null && before(span.from, span.to)
    readonly property bool whole: any && span.from.leaf === 0 && span.from.at === 0 && span.to.leaf === leaves.length - 1 && span.to.at === rulerOf(span.to.leaf).length
    objectName: "text-pick"
    z: 20

    function before(a, b) {
        return a.leaf < b.leaf || a.leaf === b.leaf && a.at < b.at
    }

    function rulerOf(i) {
        if (!rulers[i]) {
            const leaf = leaves[i].item
            rulers[i] = ruler.createObject(leaf, { leaf: leaf })
        }
        return rulers[i]
    }

    function spotAt(p) {
        let best = -1, off = Infinity, side = Infinity, at = null
        for (let i = 0; i < leaves.length; ++i) {
            const leaf = leaves[i].item
            const q = pick.mapToItem(leaf, p.x, p.y)
            const down = Math.max(0, -q.y, q.y - leaf.height)
            const across = Math.max(0, -q.x, q.x - leaf.width)
            if (down < off || down === off && across < side) {
                best = i
                off = down
                side = across
                at = q
            }
        }
        if (best < 0)
            return null
        const r = rulerOf(best)
        return { leaf: best, at: r.positionAt(at.x - r.x, Math.max(0, Math.min(r.height - 1, at.y - r.y))) }
    }

    function wordAt(spot) {
        const r = rulerOf(spot.leaf)
        const text = r.getText(0, r.length)
        for (const at of [spot.at, spot.at - 1]) {
            if (at < 0 || at >= text.length || /\s/.test(text[at]))
                continue
            r.cursorPosition = at
            r.selectWord()
            const a = r.selectionStart, b = r.selectionEnd
            if (a <= at && b > at)
                return [{ leaf: spot.leaf, at: a }, { leaf: spot.leaf, at: b }]
            return [{ leaf: spot.leaf, at: at }, { leaf: spot.leaf, at: at + 1 }]
        }
        return [spot, spot]
    }

    function word(p) {
        const spot = spotAt(md.mapToItem(pick, p))
        if (!spot)
            return false
        const both = wordAt(spot)
        dragging = true
        show(both[0], both[1], both[0], both[1])
        return any
    }

    function begin(p) {
        const spot = spotAt(md.mapToItem(pick, p))
        if (spot)
            show(spot, spot, spot, spot)
    }

    function pull(start) {
        dragging = true
        const still = start ? span.to : span.from, moves = start ? span.from : span.to
        show(still, still, still, moves)
    }

    function show(one, two, start, end) {
        first = one
        last = two
        span = before(start, end) ? { from: start, to: end } : { from: end, to: start }
        paint()
    }

    function drag(item, x, y) {
        dragging = true
        roaming = true
        finger = item.mapToItem(view, x, y)
        reach()
    }

    function reach() {
        const spot = spotAt(view.mapToItem(pick, finger))
        if (!spot || !first || byTouch && spot.leaf === first.leaf && spot.at === first.at && !before(first, last))
            return
        const words = before(first, last) ? wordAt(spot) : [spot, spot]
        if (before(words[0], first))
            show(first, last, last, words[0])
        else
            show(first, last, first, before(last, words[1]) ? words[1] : last)
    }

    function rest() {
        dragging = false
        roaming = false
        place()
    }

    function all() {
        if (!leaves.length)
            return
        const end = leaves.length - 1
        const a = { leaf: 0, at: 0 }, b = { leaf: end, at: rulerOf(end).length }
        show(a, a, a, b)
    }

    function words() {
        if (!any)
            return ""
        const from = span.from, to = span.to
        let out = ""
        for (let i = from.leaf; i <= to.leaf; ++i) {
            const r = rulerOf(i)
            const a = i === from.leaf ? from.at : 0
            const text = Md.written(r.getText(0, r.length), a, i === to.leaf ? to.at : r.length, leaves[i].item.cards)
            const signed = a === 0 && (from.leaf !== to.leaf || whole)
            out += (i > from.leaf ? leaves[i].lead : "") + (signed ? leaves[i].sign : "") + text
        }
        return out.replace(/[\u2028\u2029]/g, "\n").replace(/\u00a0/g, " ")
    }

    function copy() {
        clipboard.text = words()
        clipboard.selectAll()
        clipboard.copy()
        clipboard.text = ""
        clear()
    }

    function clear() {
        first = null
        last = null
        span = null
        dragging = false
        roaming = false
        wipe()
    }

    function wipe() {
        for (const r of rulers) {
            if (r && r.destroy) {
                r.deselect()
                r.destroy()
            }
        }
        rulers = []
    }

    function paint() {
        for (let i = 0; i < leaves.length; ++i) {
            if (!any || i < span.from.leaf || i > span.to.leaf) {
                if (rulers[i])
                    rulers[i].deselect()
                continue
            }
            const r = rulerOf(i)
            r.select(i === span.from.leaf ? span.from.at : 0, i === span.to.leaf ? span.to.at : r.length)
        }
        place()
    }

    function edge(spot, end) {
        const r = rulerOf(spot.leaf)
        let box = r.positionToRectangle(spot.at)
        if (end && spot.at > 0) {
            const was = r.positionToRectangle(spot.at - 1)
            if (was.y + was.height <= box.y + 1)
                box = was
        }
        return r.mapToItem(pick, box)
    }

    function place() {
        if (dropped || !any)
            return
        const a = edge(span.from, false), b = edge(span.to, true)
        left.tip = Qt.point(a.x, a.y + a.height)
        left.tall = a.height
        right.tip = Qt.point(b.x, b.y + b.height)
        right.tall = b.height
        const top = view.contentY + Theme.gap, bottom = view.contentY + view.height - menu.height - Theme.gap
        const over = a.y - menu.height - Theme.gap, under = right.tip.y + right.ball + Theme.gap
        menu.y = over >= top ? Math.min(over, bottom) : under <= bottom ? Math.max(under, top) : top
        const middle = Math.abs(a.y - b.y) < 1 ? (a.x + b.x) / 2 : md.mapToItem(pick, md.width / 2, 0).x
        menu.x = Math.max(Theme.gap, Math.min(view.width - menu.width - Theme.gap, middle - menu.width / 2))
    }

    function again() {
        if (JSON.stringify(md.blocks) !== about)
            return drop()
        wipe()
        leaves = md.leaves()
        paint()
    }

    function drop() {
        if (dropped)
            return
        dropped = true
        if (Nav.textPick === pick)
            Nav.textPick = null
        if (md && md.pick === pick)
            md.pick = null
        wipe()
        pick.destroy()
    }

    Component.onCompleted: {
        if (Nav.textPick)
            Nav.textPick.drop()
        Nav.textPick = pick
        about = JSON.stringify(md.blocks)
        leaves = md.leaves()
    }
    Component.onDestruction: if (Nav.textPick === pick) Nav.textPick = null

    Keys.onPressed: e => {
        if (e.matches(StandardKey.SelectAll)) {
            all()
            e.accepted = true
        } else if (e.matches(StandardKey.Copy) && any) {
            copy()
            e.accepted = true
        }
    }

    Connections {
        target: pick.view
        function onContentHeightChanged() { Qt.callLater(pick.place) }
        function onMovingChanged() { Qt.callLater(pick.place) }
        function onWidthChanged() { Qt.callLater(pick.place) }
        function onHeightChanged() { Qt.callLater(pick.place) }
    }

    FrameAnimation {
        readonly property real over: pick.finger.y < 32 ? pick.finger.y - 32 : pick.finger.y > pick.view.height - 32 ? pick.finger.y - pick.view.height + 32 : 0
        running: pick.roaming && pick.any && over !== 0
        onTriggered: {
            const to = Math.max(0, Math.min(pick.view.contentHeight - pick.view.height, pick.view.contentY + Math.max(-60, Math.min(60, over)) * 12 * Math.min(0.05, frameTime)))
            if (to === pick.view.contentY)
                return
            pick.view.contentY = to
            pick.reach()
        }
    }

    TextEdit { id: clipboard; visible: false }

    Component {
        id: ruler
        TextEdit {
            property Text leaf: null
            readonly property bool plain: leaf.textFormat === Text.PlainText
            z: -1
            enabled: false
            readOnly: true
            persistentSelection: true
            x: leaf.leftPadding
            y: leaf.topPadding
            width: leaf.width - leaf.leftPadding - leaf.rightPadding
            textFormat: plain ? TextEdit.PlainText : TextEdit.RichText
            text: plain ? leaf.text : "<p style=\"margin:0;line-height:" + Math.round(leaf.lineHeight * 100) + "%\">" + Md.ruled(leaf.drawn) + "</p>"
            font: leaf.font
            wrapMode: leaf.wrapMode
            horizontalAlignment: leaf.horizontalAlignment
            renderType: leaf.renderType
            color: "transparent"
            selectedTextColor: "transparent"
            selectionColor: Theme.tint(Theme.accent, 0.35)
            Accessible.ignored: true
        }
    }

    component Handle: MouseArea {
        id: handle
        property bool start: false
        property point tip: Qt.point(0, 0)
        property real tall: 0
        property point grip: Qt.point(0, 0)
        readonly property int ball: Theme.glyph(18)
        visible: pick.byTouch && pick.any
        width: Theme.hit
        height: Theme.hit
        x: start ? tip.x - width + 6 : tip.x - 6
        y: tip.y - 6
        preventStealing: true
        onPressed: e => {
            const at = mapToItem(pick, e.x, e.y)
            grip = Qt.point(at.x - tip.x, at.y - tip.y + tall / 2)
            pick.pull(start)
        }
        onPositionChanged: e => pick.drag(handle, e.x - grip.x, e.y - grip.y)
        onReleased: pick.rest()
        onCanceled: pick.rest()
        Rectangle {
            x: handle.start ? handle.width - 6 - width : 6
            y: 6
            width: handle.ball
            height: width
            radius: Theme.pill(width)
            topRightRadius: handle.start ? 0 : radius
            topLeftRadius: handle.start ? radius : 0
            color: Theme.accent
        }
    }

    Handle { id: left; objectName: "pick-start"; start: true }
    Handle { id: right; objectName: "pick-end" }

    MenuPanel {
        id: menu
        objectName: "pick-menu"
        readonly property bool shown: pick.byTouch && pick.any && !pick.dragging && !pick.view.moving
        visible: opacity > 0
        opacity: shown ? 1 : 0
        width: does.width + 8
        height: does.height
        onWidthChanged: Qt.callLater(pick.place)
        Behavior on opacity { enabled: Theme.fast > 0; NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
        Row {
            id: does
            x: 4
            Btn { objectName: "pick-copy"; look: "ghost"; fore: Theme.ink; text: "Copy"; onClicked: { pick.copy(); pick.drop() } }
            Btn { objectName: "pick-all"; visible: !pick.whole; look: "ghost"; fore: Theme.ink; text: "Select all"; onClicked: pick.all() }
        }
    }

    Item {
        parent: Carry.layer || pick.view
        anchors.fill: parent
        z: 70
        PointHandler {
            property bool moved: false
            property bool own: false
            acceptedButtons: Qt.LeftButton
            onPointChanged: if (active && Math.hypot(point.position.x - point.pressPosition.x, point.position.y - point.pressPosition.y) > Application.styleHints.startDragDistance) moved = true
            onActiveChanged: {
                if (active) {
                    moved = false
                    own = [left, right, menu, pick.md].some(i => i.visible && i.contains(i.mapFromItem(null, point.scenePressPosition)))
                } else if (!moved && !own) {
                    pick.drop()
                }
            }
        }
    }
}
