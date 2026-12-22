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
                readonly property real laneWidth: Math.max(Theme.laneMin, (width - 5 * Theme.gapMedium) / 6)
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
                        model: 6
                        Lane { required property int index; lane: index; variant: "wide"; visible: !Nav.oneLane || index === Nav.lane; width: Nav.oneLane ? wide.width : wide.laneWidth; height: lanes.height }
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
        active: Nav.cls === "medium"
        visible: active
        sourceComponent: Component {
            Item {
                id: medium
                readonly property int perPage: Math.max(1, Math.min(3, Math.floor(width / Theme.lanePage)))

                LaneTabs {
                    id: mediumTabs
                    variant: "medium"
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.leftMargin: Theme.gapLarge
                    anchors.rightMargin: Theme.gapLarge
                    first: Nav.page
                    shown: medium.perPage
                    onPicked: lane => Nav.page = Math.min(lane, 6 - medium.perPage)
                }

                ListView {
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
                    orientation: ListView.Horizontal
                    snapMode: ListView.SnapToItem
                    boundsBehavior: Flickable.StopAtBounds
                    interactive: !Carry.active
                    clip: true
                    model: 6
                    cacheBuffer: 2000
                    highlightMoveDuration: Theme.normal
                    delegate: Item {
                        required property int index
                        width: pages.width / medium.perPage
                        height: pages.height
                        Lane { lane: parent.index; variant: "medium"; anchors.fill: parent; anchors.leftMargin: Theme.gap / 2; anchors.rightMargin: Theme.gap / 2 }
                    }
                    readonly property int perPage: medium.perPage
                    Tag { name: "board:pages" }
                    onMovementEnded: Nav.page = Math.round((contentX - originX) / (width / medium.perPage))
                    Component.onCompleted: positionViewAtIndex(Nav.page, ListView.Beginning)
                    onWidthChanged: if (width > 0 && !moving) positionViewAtIndex(Nav.page, ListView.Beginning)
                    NumberAnimation { id: glide; target: pages; property: "contentX"; duration: Theme.normal + 60; easing.type: Theme.easing }
                    Connections {
                        target: Nav
                        function onPageChanged() {
                            const want = pages.originX + Nav.page * (pages.width / medium.perPage)
                            if (Math.abs(pages.contentX - want) < 0.5 || pages.moving)
                                return
                            glide.stop()
                            if (Theme.normal === 0) {
                                pages.contentX = want
                                return
                            }
                            glide.from = pages.contentX
                            glide.to = want
                            glide.start()
                        }
                    }
                }
            }
        }
    }

    Loader {
        anchors.fill: parent
        active: Nav.cls === "narrow"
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
                    readonly property real pull: narrow.rows ? Math.max(0, -narrow.rows.contentY) : 0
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
                                    clip: true
                                    reuseItems: true
                                    cacheBuffer: 400
                                    interactive: !Carry.active
                                    boundsBehavior: Theme.touch ? Flickable.DragOverBounds : Flickable.StopAtBounds
                                    flickableDirection: Flickable.VerticalFlick
                                    bottomMargin: 88
                                    model: Backend.lanes[page.index]
                                    Tag { name: "lanelist:narrow:" + page.index }
                                    header: Item {
                                        width: rows.width
                                        height: page.index === 5 ? Theme.reach(Theme.control) + Theme.gap : 0
                                        visible: page.index === 5
                                        DonePeriod { anchors.right: parent.right; anchors.top: parent.top }
                                    }
                                    Tag { name: page.index === Nav.lane ? "board:rows" : "" }
                                    delegate: CardTile {
                                        required property var model
                                        width: ListView.view.width
                                        card: model
                                        row: true
                                        laneIndex: page.index
                                        ListView.onReused: reuse()
                                        ListView.onPooled: pool()
                                    }
                                    add: Transition { enabled: Theme.normal > 0; NumberAnimation { property: "enter"; from: 0; to: 1; duration: Theme.normal + 80; easing.type: Theme.easing } }
                                    remove: Transition { enabled: Theme.normal > 0; NumberAnimation { property: "enter"; to: 0; duration: Theme.normal; easing.type: Theme.easing } }
                                    move: Transition { enabled: Theme.normal > 0; NumberAnimation { properties: "x,y"; duration: Theme.normal + 80; easing.type: Theme.easing } }
                                    moveDisplaced: Transition { enabled: Theme.normal > 0; NumberAnimation { properties: "x,y"; duration: Theme.normal + 80; easing.type: Theme.easing } }
                                    displaced: Transition {
                                        enabled: Theme.normal > 0
                                        NumberAnimation { properties: "x,y"; duration: Theme.normal + 80; easing.type: Theme.easing }
                                        NumberAnimation { property: "enter"; to: 1; duration: Theme.normal; easing.type: Theme.easing }
                                    }
                                    ScrollBar.vertical: Bar {}
                                    property bool pulled: false
                                    onContentYChanged: if (dragging && contentY < -72) pulled = true
                                    onDraggingChanged: if (!dragging && pulled) { pulled = false; Backend.refresh() }

                                    Rectangle {
                                        visible: Carry.active && Carry.targetList === rows && Carry.targetTab < 0
                                        x: 2
                                        width: rows.width - 4
                                        height: 3
                                        radius: 1.5
                                        y: Math.max(0, Math.min(rows.height - 3, Carry.lineY - 1.5))
                                        color: Theme.accent
                                    }

                                    Words {
                                        visible: rows.count === 0
                                        anchors.horizontalCenter: parent.horizontalCenter
                                        y: 40
                                        text: Carry.active ? "Drop here" : "No cards in " + Backend.laneLabels[page.index]
                                        tone: "faint"
                                    }
                                }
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
        width: Theme.laneMin
        sourceComponent: Component {
            CardTile {
                ghost: true
                row: Nav.cls === "narrow"
                card: Backend.row({ key: "warm", kind: "bug", title: "Warm 0123", project: "Warm", tint: 1, assignee: "warm", due: "2026-01-01", overdue: true, mark: "check", last: { username: "warm", name: "Warm" } })
            }
        }
        onLoaded: Qt.callLater(() => board.warmed = true)
    }
}
