import QtQuick
import QtQuick.Controls.Basic
import P99
import "Markdown.js" as Md

Item {
    id: md
    property var blocks: []
    property Flickable view: null
    property TextPick pick: null
    property int size: Theme.body + 1
    property bool sites: false
    property var files: []
    signal fileAsked(int id)
    property string tone: "ink"
    property string space: ""
    property var cards: ({})
    readonly property var wanted: Md.wanted(blocks)
    readonly property var colours: ({ card: written => md.cards[written] || null, home: md.space, accent: Theme.accent.toString(), code: Theme.soft.toString(), mono: Theme.mono, sites: md.sites, files: md.files.length > 0 })

    function seek(again) {
        const about = space
        if (!space.length || !wanted.length)
            return found([])
        Backend.cardLinks(space, wanted, again === true, list => {
            if (about === md.space)
                md.found(list)
        })
    }

    function found(list) {
        const now = {}
        for (const one of list)
            now[one.written] = one
        if (JSON.stringify(now) === JSON.stringify(cards))
            return
        letGo()
        cards = now
    }

    function follow(link) {
        const card = /^card:(.+)$/.exec(link)
        if (card)
            return Nav.deeper(() => Backend.follow("p99://card/" + card[1], true, true))
        const named = /^p99:(\d+)$/.exec(link)
        if (named)
            return fileAsked(Number(named[1]))
        if (!Nav.deeper(() => Backend.follow(link, false, true)))
            Qt.openUrlExternally(link)
    }

    function leaves() {
        const out = []
        for (let i = 0; i < list.count; ++i) {
            const one = list.itemAt(i)
            const was = i > 0 ? blocks[i - 1].t : ""
            const near = was === one.modelData.t && (was === "li" || was === "quote") || was === "h" && one.modelData.t === "li"
            const own = one.words ? one.words.leaves() : []
            for (let j = 0; j < own.length; ++j)
                if (own[j].item.text.length)
                    out.push({ item: own[j].item, sign: own[j].sign || "", lead: j > 0 ? own[j].lead : near ? "\n" : "\n\n" })
        }
        return out
    }

    function linkAt(x, y) {
        for (const leaf of leaves()) {
            const at = leaf.item.mapFromItem(md, x, y)
            if (leaf.item.contains(at))
                return leaf.item.linkAt(at.x, at.y)
        }
        return ""
    }

    function choose() {
        if (!pick && view)
            pick = maker.createObject(view.contentItem, { md: md, view: view })
        return pick
    }

    function letGo() {
        if (pick)
            pick.drop()
    }

    implicitHeight: rows.height
    height: implicitHeight
    onVisibleChanged: if (!visible) letGo()
    onWantedChanged: seek()
    onSpaceChanged: seek()
    onBlocksChanged: if (pick) Qt.callLater(() => { if (md.pick) md.pick.again() })
    Component.onDestruction: letGo()

    Component { id: maker; TextPick {} }

    Connections {
        target: Backend
        enabled: md.wanted.length > 0
        function onLinksMoved() { md.seek(true) }
    }

    component Said: Text {
        property string typed: ""
        property real spread: 1.25
        readonly property string drawn: Md.inline(typed, md.colours)
        readonly property bool carded: drawn.indexOf("\uf7a1") >= 0
        readonly property var cards: carded ? Md.drawn(typed, md.colours) : []
        text: carded ? Md.rich(drawn, md.colours, spread) : drawn
        textFormat: carded ? Text.RichText : Text.StyledText
        lineHeight: spread
        bottomPadding: topPadding + (carded ? (spread - 1) * font.pixelSize * 1.06 : 0)
        wrapMode: Text.Wrap
        color: Theme.tone(md.tone)
        linkColor: Theme.accent
        font.family: Theme.sans
        font.pixelSize: md.size
        Accessible.role: Accessible.StaticText
        Accessible.name: Md.spoken(drawn)
    }

    Column {
        id: rows
        width: parent.width
        Repeater {
            id: list
            model: md.blocks
            Item {
                id: block
                required property var modelData
                required property int index
                readonly property Item words: inner.item
                width: md.width
                height: inner.height + modelData.gap
                Loader {
                    id: inner
                    y: block.modelData.gap
                    width: md.width
                    sourceComponent: block.modelData.t === "h" ? mdHeading : block.modelData.t === "li" ? mdItem : block.modelData.t === "code" ? mdCode : block.modelData.t === "quote" ? mdQuote : block.modelData.t === "table" ? mdTable : mdPara
                    property var b: block.modelData
                }
            }
        }
    }

    MouseArea {
        id: finger
        objectName: "md-press"
        anchors.fill: rows
        enabled: md.view !== null && list.count > 0
        property bool mouse: false
        property bool choosing: false
        property bool chose: false
        property bool had: false
        property bool moved: false
        property string over: ""
        property point from: Qt.point(0, 0)
        hoverEnabled: !Theme.touch
        readonly property var card: Object.values(md.cards).find(c => over === "card:" + c.space + "/" + c.key) || null
        cursorShape: over.length ? Qt.PointingHandCursor : Qt.IBeamCursor
        ToolTip.visible: card !== null && !pressed
        ToolTip.delay: 400
        ToolTip.text: card ? card.title : ""
        preventStealing: mouse || choosing
        pressAndHoldInterval: Carry.hold
        onPressed: e => {
            mouse = e.source === Qt.MouseEventNotSynthesized
            choosing = false
            chose = false
            moved = false
            had = md.pick !== null && md.pick.any
            from = Qt.point(e.x, e.y)
        }
        onPressAndHold: e => {
            if (mouse)
                return
            const pick = md.choose()
            pick.byTouch = true
            choosing = pick.word(from)
        }
        onDoubleClicked: e => {
            if (!mouse)
                return
            const pick = md.choose()
            pick.byTouch = false
            choosing = pick.word(Qt.point(e.x, e.y))
            pick.forceActiveFocus()
        }
        onPositionChanged: e => {
            if (!pressed) {
                over = md.linkAt(e.x, e.y)
                return
            }
            if (!moved && Math.hypot(e.x - from.x, e.y - from.y) < Application.styleHints.startDragDistance)
                return
            moved = true
            if (!choosing && mouse) {
                const pick = md.choose()
                pick.byTouch = false
                pick.begin(from)
                pick.forceActiveFocus()
                choosing = true
            }
            if (choosing && md.pick)
                md.pick.drag(finger, e.x, e.y)
        }
        onExited: over = ""
        onReleased: stop()
        onCanceled: stop()
        onClicked: e => {
            if (chose)
                return
            const link = !mouse && had ? "" : md.linkAt(e.x, e.y)
            md.letGo()
            if (link.length)
                return md.follow(link)
            if (mouse) {
                const pick = md.choose()
                pick.byTouch = false
                pick.begin(Qt.point(e.x, e.y))
                pick.forceActiveFocus()
            }
        }
        function stop() {
            chose = choosing
            choosing = false
            if (md.pick)
                md.pick.rest()
        }
    }

    Component {
        id: mdPara
        Said {
            id: para
            readonly property var b: parent && parent.b ? parent.b : ({ text: "", mark: "", level: 4 })
            function leaves() { return [{ item: para }] }
            width: parent ? parent.width : 0
            typed: b.text
        }
    }

    Component {
        id: mdHeading
        Said {
            id: heading
            readonly property var b: parent && parent.b ? parent.b : ({ text: "", mark: "", level: 4 })
            function leaves() { return [{ item: heading }] }
            width: parent ? parent.width : 0
            typed: b.text
            spread: 1
            font.weight: Font.DemiBold
            font.pixelSize: b.level <= 1 ? md.size + 6 : b.level === 2 ? md.size + 3 : md.size
        }
    }

    Component {
        id: mdItem
        Item {
            readonly property var b: parent && parent.b ? parent.b : ({ text: "", mark: "", level: 4 })
            function leaves() { return [{ item: words, sign: b.mark + " " }] }
            width: parent ? parent.width : 0
            height: Math.max(mark.height, words.height)
            Text {
                id: mark
                width: 24
                horizontalAlignment: Text.AlignRight
                text: b.mark
                color: Theme.soft
                font.family: Theme.sans
                font.pixelSize: md.size
                font.features: { "tnum": 1 }
                lineHeight: 1.25
            }
            Said {
                id: words
                x: 32
                width: parent.width - 32
                typed: b.text
            }
        }
    }

    Component {
        id: mdCode
        Rectangle {
            readonly property var b: parent && parent.b ? parent.b : ({ text: "", mark: "", level: 4 })
            function leaves() { return [{ item: codeText }] }
            width: parent ? parent.width : 0
            height: codeText.height + 20
            radius: Theme.radiusSmall
            color: Theme.raised
            Text {
                id: codeText
                x: 12
                y: 10
                width: parent.width - 24
                text: b.text
                textFormat: Text.PlainText
                wrapMode: Text.WrapAnywhere
                color: Theme.ink
                font.family: Theme.mono
                font.pixelSize: md.size - 2
            }
        }
    }

    Component {
        id: mdTable
        Rectangle {
            id: table
            readonly property var b: parent && parent.b ? parent.b : ({ head: [], rows: [], align: [] })
            function leaves() {
                const out = []
                for (let r = 0; r < lines.count; ++r)
                    for (let c = 0; c < columns; ++c) {
                        const cell = lines.itemAt(r) ? lines.itemAt(r).cells.itemAt(c) : null
                        if (cell)
                            out.push({ item: cell, lead: c > 0 ? "\t" : "\n" })
                    }
                return out
            }
            readonly property int columns: Math.max(1, b.head.length)
            readonly property real cell: (width - 2) / columns
            width: parent ? parent.width : 0
            height: grid.height + 2
            radius: Theme.radiusSmall
            color: "transparent"
            border.width: 1
            border.color: Theme.hairline
            clip: true
            Tag { name: "md:table" }
            Column {
                id: grid
                x: 1
                y: 1
                width: parent.width - 2
                Repeater {
                    id: lines
                    model: [table.b.head].concat(table.b.rows)
                    Rectangle {
                        id: line
                        required property var modelData
                        required property int index
                        readonly property Repeater cells: cellRow.cells
                        width: grid.width
                        height: Math.max(32, cellRow.height)
                        color: index === 0 ? Theme.raised : "transparent"
                        Rectangle { visible: line.index > 0; width: parent.width; height: 1; color: Theme.hairline }
                        Row {
                            id: cellRow
                            readonly property alias cells: cellsOf
                            Repeater {
                                id: cellsOf
                                model: table.columns
                                Said {
                                    required property int index
                                    width: table.cell
                                    padding: 8
                                    typed: line.modelData[index] || ""
                                    spread: 1
                                    horizontalAlignment: table.b.align[index] === "right" ? Text.AlignRight : table.b.align[index] === "center" ? Text.AlignHCenter : Text.AlignLeft
                                    color: Theme.ink
                                    font.pixelSize: md.size - 1
                                    font.weight: line.index === 0 ? Font.DemiBold : Font.Normal
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    Component {
        id: mdQuote
        Item {
            readonly property var b: parent && parent.b ? parent.b : ({ text: "", mark: "", level: 4 })
            function leaves() { return [{ item: quoteText }] }
            width: parent ? parent.width : 0
            height: quoteText.height
            Rectangle { width: 3; height: parent.height; radius: Theme.pill(width); color: Theme.hairline }
            Said {
                id: quoteText
                x: 14
                width: parent.width - 14
                typed: b.text
                color: Theme.soft
            }
        }
    }
}
