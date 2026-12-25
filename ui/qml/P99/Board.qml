import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: board

    Loader {
        anchors.fill: parent
        anchors.margins: Theme.gapLarge
        active: Nav.cls === "wide"
        visible: active
        sourceComponent: Component {
            Flickable {
                flickDeceleration: Theme.flickDeceleration
                maximumFlickVelocity: Theme.flickVelocity
                id: wide
                property int full: Theme.lanePage
                property int spread: -1
                property bool easing: false
                readonly property int unfolded: {
                    if (Nav.oneLane)
                        return 1
                    let n = 0
                    for (let i = 0; i < columns.count; ++i)
                        n += columns.itemAt(i) && columns.itemAt(i).ribbon ? 0 : 1
                    return n
                }
                readonly property int fair: {
                    if (board.width >= Theme.laneLargeFrom)
                        return Theme.laneLarge
                    const thin = Nav.oneLane ? 0 : 6 - unfolded
                    const gaps = Nav.oneLane ? 0 : 5 * Theme.gapMedium
                    const each = Math.floor((width - gaps - thin * Theme.ribbon) / Math.max(1, unfolded))
                    return each >= Theme.laneFloor ? Math.min(each, Theme.laneLarge) : Theme.lanePage
                }
                function laneWidth(open) {
                    return Theme.ribbon + open * (full - Theme.ribbon)
                }
                function share() {
                    if (Carry.active)
                        return
                    easing = spread >= 0 && spread !== unfolded
                    spread = unfolded
                    full = fair
                    easing = false
                }
                onFairChanged: share()
                Component.onCompleted: share()
                Behavior on full { enabled: wide.easing && Theme.normal > 0 && !Backend.loading; NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
                Connections {
                    target: Carry
                    function onActiveChanged() { wide.share() }
                }
                contentWidth: lanes.width
                contentHeight: height
                clip: true
                interactive: !Carry.active
                flickableDirection: Flickable.HorizontalFlick
                boundsBehavior: Flickable.StopAtBounds
                Tag { name: "board:wide" }
                ScrollBar.horizontal: Bar { objectName: "board-bar"; policy: ScrollBar.AsNeeded; y: wide.height - height }

                Row {
                    id: lanes
                    spacing: Theme.gapMedium
                    height: wide.height - (wide.contentWidth > wide.width ? 14 : 0)
                    Repeater {
                        id: columns
                        model: 6
                        Lane {
                            required property int index
                            lane: index
                            variant: "wide"
                            folds: !Nav.oneLane
                            visible: !Nav.oneLane || index === Nav.lane
                            width: wide.laneWidth(Nav.oneLane ? 1 : 1 - fold)
                            height: lanes.height
                        }
                    }
                }

                Rectangle {
                    visible: wide.contentX + wide.width < wide.contentWidth - 2
                    x: wide.contentX + wide.width - width
                    width: 56
                    height: wide.height
                    gradient: Gradient {
                        orientation: Gradient.Horizontal
                        GradientStop { position: 0; color: Theme.tint(Theme.ground, 0) }
                        GradientStop { position: 1; color: Theme.ground }
                    }
                }
            }
        }
    }

    Loader {
        anchors.fill: parent
        active: Nav.paged
        visible: active
        sourceComponent: Component {
            Item {
                id: medium
                readonly property int perPage: Math.max(1, Math.min(3, Math.floor(width / Theme.lanePage)))
                readonly property real pageWidth: Math.min(pages.width, (Theme.phone ? Theme.lanePhone : Theme.lanePage) + Theme.gap)
                readonly property real thinWidth: Theme.ribbon + Theme.gap
                readonly property var open: {
                    const out = []
                    for (let i = 0; i < 6; ++i)
                        out.push(!Backend.laneShut(i) || (Carry.active && Carry.targetLane === i))
                    return out
                }
                readonly property var spots: {
                    const out = [0]
                    for (let i = 0; i < 6; ++i)
                        out.push(out[i] + (open[i] ? pageWidth : thinWidth))
                    return out
                }
                readonly property real most: Math.max(0, spots[6] - pages.width)
                readonly property int last: {
                    for (let i = 0; i < 6; ++i)
                        if (spots[i] >= most - 0.5)
                            return i
                    return 5
                }
                readonly property int lead: {
                    const from = spot(Nav.page)
                    for (let i = 0; i < 6; ++i)
                        if (spots[i] >= from - 0.5)
                            return i
                    return 5
                }
                readonly property int span: {
                    const from = spot(Nav.page)
                    let n = 0
                    for (let i = lead; i < 6 && spots[i + 1] <= from + pages.width + 0.5; ++i)
                        ++n
                    return Math.max(1, n)
                }
                readonly property string lit: {
                    const from = pages.contentX
                    const to = from + pages.width
                    let out = ""
                    for (let i = 0; i < 6; ++i) {
                        const part = (spots[i + 1] - spots[i]) / 4
                        out += Math.min(to, spots[i + 1]) - Math.max(from, spots[i]) >= (Nav.cls === "narrow" ? Math.min(part, Theme.ribbon) : part) ? "1" : "0"
                    }
                    return out
                }
                function spot(i) {
                    return Math.min(spots[Math.max(0, Math.min(5, i))], most)
                }
                function near(x) {
                    let best = 0
                    for (let i = 1; i <= last; ++i)
                        if (Math.abs(spot(i) - x) < Math.abs(spot(best) - x))
                            best = i
                    return best
                }

                LaneTabs {
                    id: mediumTabs
                    variant: Nav.cls
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.leftMargin: Nav.cls === "narrow" ? 0 : Theme.gapLarge
                    anchors.rightMargin: anchors.leftMargin
                    first: medium.lead
                    at: Nav.cls === "narrow" && medium.lit.indexOf("1") >= 0 ? (medium.lit.indexOf("1") + medium.lit.lastIndexOf("1")) / 2 : medium.lead
                    shown: medium.span
                    lit: medium.lit
                    onPicked: lane => Nav.page = Math.min(lane, medium.last)
                }

                Flickable {
                    id: pages
                    objectName: "pager"
                    anchors.top: mediumTabs.bottom
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.bottom: parent.bottom
                    anchors.leftMargin: Theme.gapLarge - Theme.gap / 2
                    anchors.rightMargin: Theme.gapLarge - Theme.gap / 2
                    anchors.topMargin: 4
                    anchors.bottomMargin: Theme.gapMedium
                    contentWidth: row.width
                    contentHeight: height
                    flickableDirection: Flickable.HorizontalFlick
                    boundsBehavior: Flickable.StopAtBounds
                    interactive: !Carry.active
                    clip: true
                    readonly property int perPage: medium.perPage
                    readonly property int last: medium.last
                    readonly property int page: Nav.page
                    property bool landing: false
                    property int from: Nav.page
                    property int push: 0
                    Tag { name: "board:pages" }

                    function go(to) {
                        glide.stop()
                        const want = medium.spot(to)
                        if (Theme.normal === 0 || Math.abs(contentX - want) < 0.5) {
                            contentX = want
                            return
                        }
                        glide.from = contentX
                        glide.to = want
                        glide.start()
                    }

                    function land() {
                        if (width <= 0)
                            return
                        let to = medium.near(contentX)
                        if (to === from && push !== 0 && Math.abs(contentX - medium.spot(from)) > 12)
                            to = Math.max(0, Math.min(medium.last, from + push))
                        push = 0
                        landing = true
                        Nav.page = to
                        landing = false
                        go(to)
                    }

                    NumberAnimation { id: glide; target: pages; property: "contentX"; duration: Theme.normal + 60; easing.type: Theme.easing }
                    Timer { id: settle; interval: Theme.normal + 80; onTriggered: if (!pages.moving && !Carry.active) pages.go(Nav.page) }
                    onDraggingChanged: {
                        if (dragging) {
                            glide.stop()
                            from = medium.near(contentX)
                            push = 0
                        }
                    }
                    onFlickStarted: push = Math.abs(horizontalVelocity) > 360 ? (horizontalVelocity > 0 ? 1 : -1) : 0
                    onMovementEnded: land()
                    onWidthChanged: if (width > 0 && !moving) contentX = medium.spot(Nav.page)
                    Component.onCompleted: if (width > 0) contentX = medium.spot(Nav.page)
                    onPageChanged: if (!moving && !landing) go(page)
                    Connections {
                        target: medium
                        function onSpotsChanged() {
                            if (pages.moving || Carry.active)
                                return
                            pages.go(Nav.page)
                            settle.restart()
                        }
                    }

                    Row {
                        id: row
                        height: pages.height
                        Repeater {
                            model: 6
                            delegate: Item {
                                id: slot
                                required property int index
                                width: lane.fold * medium.thinWidth + (1 - lane.fold) * medium.pageWidth
                                height: pages.height
                                Lane { id: lane; lane: slot.index; variant: Nav.cls; anchors.fill: parent; anchors.leftMargin: Theme.gap / 2; anchors.rightMargin: Theme.gap / 2 }
                            }
                        }
                    }

                    Rectangle {
                        visible: pages.contentX + pages.width < pages.contentWidth - 2
                        x: pages.contentX + pages.width - width
                        width: 56
                        height: pages.height
                        gradient: Gradient {
                            orientation: Gradient.Horizontal
                            GradientStop { position: 0; color: Theme.tint(Theme.ground, 0) }
                            GradientStop { position: 1; color: Theme.ground }
                        }
                    }
                }
            }
        }
    }

    Loader {
        anchors.fill: parent
        active: Nav.cls === "narrow" && !Nav.paged
        visible: active
        sourceComponent: Component {
            Item {
                id: narrow
                property Item rows: null

                LaneTabs {
                    id: narrowTabs
                    variant: "narrow"
                    anchors.left: parent.left
                    anchors.right: parent.right
                    first: Nav.lane
                    at: strip.width > 0 ? strip.contentX / strip.width : Nav.lane
                    shown: 1
                    onPicked: lane => Nav.lane = lane
                }

                Rectangle { anchors.top: narrowTabs.bottom; width: parent.width; height: 1; color: Theme.hairline }

                Rectangle {
                    id: pullMark
                    readonly property real pull: narrow.rows ? Math.max(0, narrow.rows.originY - narrow.rows.contentY) : 0
                    z: 10
                    width: 40
                    height: 40
                    radius: 20
                    color: Theme.ground
                    border.width: 1
                    border.color: Theme.hairline
                    anchors.horizontalCenter: parent.horizontalCenter
                    y: narrowTabs.height + 8 + Math.min(pull, 72) * 0.25
                    opacity: Math.min(1, pull / 28)
                    scale: 0.7 + 0.3 * Math.min(1, pull / 72)
                    visible: opacity > 0.02
                    Tag { name: "board:pull" }
                    Icon { anchors.centerIn: parent; name: "refresh"; size: 22; bg: Theme.ground; colour: narrow.rows && narrow.rows.pulled ? Theme.accent : Theme.faint; rotation: Math.min(1, pullMark.pull / 72) * 270 }
                }

                Flickable {
                    id: strip
                    objectName: "pager"
                    anchors.top: narrowTabs.bottom
                    anchors.topMargin: 1
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.bottom: parent.bottom
                    contentWidth: width * 6
                    contentHeight: height
                    boundsBehavior: Flickable.StopAtBounds
                    flickableDirection: Flickable.HorizontalFlick
                    interactive: !Carry.active
                    clip: true
                    property bool landing: false
                    property int from: Nav.lane
                    Tag { name: "board:strip" }

                    function spot(i) {
                        return i * width
                    }

                    function glide(to, speed) {
                        glider.stop()
                        const want = spot(to)
                        const far = Math.abs(want - contentX)
                        if (Theme.normal === 0 || far < 0.5) {
                            contentX = want
                            return
                        }
                        glider.duration = Math.max(140, Math.min(320, speed > 0 ? 1600 * far / speed : 320))
                        glider.from = contentX
                        glider.to = want
                        glider.start()
                    }

                    function land() {
                        if (width <= 0)
                            return
                        const v = horizontalVelocity
                        cancelFlick()
                        const moved = contentX - strip.spot(from)
                        let to = from + Math.round(moved / width)
                        if (to === from && Math.abs(v) > 360 && Math.abs(moved) > 12 && (v > 0) === (moved > 0))
                            to = from + (moved > 0 ? 1 : -1)
                        to = Math.max(0, Math.min(5, to))
                        landing = true
                        Nav.lane = to
                        landing = false
                        strip.glide(to, Math.abs(v))
                    }

                    NumberAnimation { id: glider; target: strip; property: "contentX"; easing.type: Theme.easing }
                    onDraggingChanged: {
                        if (dragging) {
                            glider.stop()
                            from = Nav.lane
                        } else
                            land()
                    }
                    onFlickStarted: land()
                    onWidthChanged: if (width > 0) contentX = spot(Nav.lane)
                    Component.onCompleted: if (width > 0) contentX = spot(Nav.lane)
                    readonly property int lane: Nav.lane
                    onLaneChanged: if (!dragging && !landing) strip.glide(lane, 0)

                    Row {
                        Repeater {
                            model: 6
                            delegate: Item {
                                id: page
                                required property int index
                                width: strip.width
                                height: strip.height
                                clip: true
                                Binding { target: narrow; property: "rows"; value: rows; when: page.index === Nav.lane; restoreMode: Binding.RestoreNone }

                                ListView {
                                    flickDeceleration: Theme.flickDeceleration
                                    maximumFlickVelocity: Theme.flickVelocity
                                    id: rows
                                    anchors.fill: parent
                                    anchors.topMargin: Theme.gap
                                    anchors.leftMargin: Theme.gapMedium
                                    anchors.rightMargin: Theme.gapMedium
                                    spacing: Theme.gap
                                    reuseItems: true
                                    cacheBuffer: Carry.active && Carry.fromLane === page.index ? 40000 : 400
                                    interactive: !Carry.active
                                    boundsBehavior: Theme.touch ? Flickable.DragOverBounds : Flickable.StopAtBounds
                                    flickableDirection: Flickable.VerticalFlick
                                    bottomMargin: 88 + (Carry.active && Carry.slotList === rows && Carry.fromLane !== page.index ? Carry.slotTall + spacing : 0)
                                    model: Backend.lanes[page.index]
                                    readonly property bool hollow: Backend.boardHolds && count === 0
                                    opacity: hollow ? 0 : 1
                                    Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
                                    Tag { name: "lanelist:narrow:" + page.index }
                                    header: Item {
                                        width: rows.width
                                        height: visible ? Theme.reach(Theme.control) + Theme.gap : 0
                                        visible: Backend.markable(page.index)
                                        LaneMarks { lane: page.index; room: parent.width - (span.visible ? span.width + Theme.gap : 0); height: span.height }
                                        DonePeriod { id: span; visible: page.index === 5; anchors.right: parent.right; anchors.top: parent.top }
                                    }
                                    Tag { name: page.index === Nav.lane ? "board:rows" : "" }
                                    delegate: CardTile {
                                        required property var model
                                        width: ListView.view.width
                                        card: model
                                        row: true
                                        laneIndex: page.index
                                        spot: model.index
                                        home: ListView.view
                                        shifting: ListView.view ? ListView.view.shifting : false
                                        ListView.onReused: reuse()
                                        ListView.onPooled: pool()
                                        ListView.onAdd: arrive()
                                    }
                                    readonly property bool shifting: moving.running || pushed.running || aside.running
                                    remove: Transition {
                                        enabled: Theme.normal > 0 && !Backend.swapping && !Carry.landing
                                        NumberAnimation { property: "enter"; to: 0; duration: Theme.normal; easing.type: Theme.easing }
                                    }
                                    move: Transition {
                                        id: moving
                                        enabled: Theme.normal > 0 && !Backend.swapping && !Carry.landing
                                        NumberAnimation { properties: "x,y"; duration: Theme.normal + 80; easing.type: Theme.easing }
                                    }
                                    moveDisplaced: Transition {
                                        id: pushed
                                        enabled: Theme.normal > 0 && !Backend.swapping && !Carry.landing
                                        NumberAnimation { properties: "x,y"; duration: Theme.normal + 80; easing.type: Theme.easing }
                                    }
                                    displaced: Transition {
                                        id: aside
                                        enabled: Theme.normal > 0 && !Backend.swapping && !Carry.landing
                                        NumberAnimation { properties: "x,y"; duration: Theme.normal + 80; easing.type: Theme.easing }
                                    }
                                    Connections {
                                        target: Backend
                                        function onLaid() { rows.forceLayout() }
                                    }
                                    ScrollBar.vertical: Bar {}
                                    property bool pulled: false
                                    onContentYChanged: if (dragging && contentY < originY - 72) pulled = true
                                    onDraggingChanged: if (!dragging && pulled) { pulled = false; Backend.refresh() }

                                    Loader {
                                        active: Carry.active && Carry.slotList === rows
                                        sourceComponent: Component { DropSpot { width: rows.width; row: true } }
                                    }

                                    Words {
                                        objectName: "lane-empty"
                                        visible: rows.count === 0 && Backend.boardKnown && Carry.slotList !== rows
                                        anchors.horizontalCenter: parent.horizontalCenter
                                        y: 40
                                        text: Carry.active ? "Drop here" : Backend.laneMarks[page.index].length ? "No cards with this mark" : "No cards in " + Backend.laneLabels[page.index]
                                        tone: "faint"
                                    }
                                }

                                HollowCards { x: rows.x; y: rows.y; width: rows.width; height: rows.height; row: true; from: page.index; shown: rows.hollow }
                            }
                        }
                    }
                }

                Rectangle {
                    anchors.left: strip.left
                    anchors.top: strip.top
                    anchors.bottom: strip.bottom
                    width: 36
                    opacity: Carry.active && Carry.edge < 0 && Nav.lane > 0 ? 1 : 0
                    visible: opacity > 0
                    Behavior on opacity { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
                    gradient: Gradient {
                        orientation: Gradient.Horizontal
                        GradientStop { position: 0; color: Theme.tint(Theme.accent, 0.35) }
                        GradientStop { position: 1; color: Theme.tint(Theme.accent, 0) }
                    }
                }

                Rectangle {
                    anchors.right: strip.right
                    anchors.top: strip.top
                    anchors.bottom: strip.bottom
                    width: 36
                    opacity: Carry.active && Carry.edge > 0 && Nav.lane < 5 ? 1 : 0
                    visible: opacity > 0
                    Behavior on opacity { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
                    gradient: Gradient {
                        orientation: Gradient.Horizontal
                        GradientStop { position: 0; color: Theme.tint(Theme.accent, 0) }
                        GradientStop { position: 1; color: Theme.tint(Theme.accent, 0.35) }
                    }
                }
            }
        }
    }

    property bool warmed: false
    Loader {
        active: !board.warmed
        asynchronous: true
        visible: false
        width: Theme.laneFloor
        sourceComponent: Component {
            CardTile {
                ghost: true
                row: Nav.cls === "narrow" && !Nav.paged
                card: Backend.row({ key: "warm", kind: "bug", title: "Warm 0123", project: "Warm", tint: 1, assignee: "warm", due: "2026-01-01", overdue: true, mark: "check", last: { username: "warm", name: "Warm" } })
            }
        }
        onLoaded: Qt.callLater(() => board.warmed = true)
    }
}
