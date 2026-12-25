import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: sheet
    readonly property bool atBottom: Nav.cls === "narrow"
    readonly property bool anchoredLeft: Nav.cls === "wide"
    readonly property bool strip: Nav.cls === "medium" || Backend.railFolded
    property rect from: Qt.rect(0, 0, 0, 0)
    readonly property real most: height - Nav.safeTop - (atBottom ? 40 : Math.max(12, Nav.safeBottom) + 12)
    visible: Nav.spaceSheet || panel.opacity > 0

    function anchor() {
        const spot = Nav.pick("rail:space")
        if (spot)
            from = spot.mapToItem(sheet, 0, 0, spot.width, spot.height)
    }
    onVisibleChanged: if (visible) anchor()
    onWidthChanged: if (visible) anchor()
    onHeightChanged: if (visible) anchor()

    Rectangle {
        anchors.fill: parent
        color: sheet.anchoredLeft ? "transparent" : Theme.scrim
        opacity: Nav.spaceSheet ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
        MouseArea { anchors.fill: parent; enabled: Nav.spaceSheet; objectName: "ssheet:dim"; onClicked: Nav.spaceSheet = false }
    }

    MenuPanel { visible: !sheet.atBottom && panel.opacity > 0; x: panel.x; y: panel.y; width: panel.width; height: panel.height; opacity: panel.opacity }

    Rectangle {
        id: panel
        width: sheet.atBottom ? sheet.width - Nav.safeLeft - Nav.safeRight : Math.min(sheet.width - 32, Theme.span(320))
        height: Math.min(sheet.most, list.height + 44 + (sheet.atBottom ? 20 + Nav.safeBottom : 8))
        x: sheet.atBottom ? Nav.safeLeft : sheet.strip ? Nav.safeLeft + Theme.iconRail + 8 : sheet.from.x
        y: sheet.atBottom ? (Nav.spaceSheet ? sheet.height - height : sheet.height) : Math.max(Nav.safeTop + 12, Math.min(sheet.strip ? sheet.from.y : sheet.from.y + sheet.from.height + 6, sheet.height - height - Math.max(12, Nav.safeBottom)))
        opacity: Nav.spaceSheet ? 1 : 0
        radius: Theme.radiusLarge
        bottomLeftRadius: sheet.atBottom ? 0 : radius
        bottomRightRadius: sheet.atBottom ? 0 : radius
        color: Theme.panel
        border.width: sheet.atBottom ? 0 : 1
        border.color: Theme.hairline
        Behavior on y { enabled: sheet.atBottom; NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
        Behavior on opacity { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
        MouseArea { anchors.fill: parent; enabled: Nav.spaceSheet }

        Words { x: Theme.gapLarge; y: 18; text: "Spaces"; caps: true; size: Theme.small - 1; strong: true; tone: "faint" }

        Flickable {
            id: scroll
            flickDeceleration: Theme.flickDeceleration
            maximumFlickVelocity: Theme.flickVelocity
            y: 44
            width: parent.width
            height: parent.height - y - (sheet.atBottom ? Nav.safeBottom : 8)
            contentHeight: list.height
            readonly property bool long: contentHeight > height + 1
            interactive: long && !switcherOrder.active
            clip: long
            boundsBehavior: Flickable.StopAtBounds
            ScrollBar.vertical: Bar {}
            Column {
                id: list
                property bool showForgotten: !!Backend.quietSpaces[Backend.space]
                width: parent.width
                Rectangle {
                    visible: Backend.spaces.count > 1
                    x: 6
                    width: list.width - 12
                    height: visible ? Theme.fit(52) : 0
                    radius: Theme.radiusChip
                    color: Backend.allSpaces || allHover.hovered ? Theme.raised : "transparent"
                    Row {
                        x: Theme.gapLarge
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 12
                        SpaceFan { size: 28; most: 5; lift: allHover.hovered; ring: Backend.allSpaces || allHover.hovered ? Theme.raised : Theme.panel; anchors.verticalCenter: parent.verticalCenter }
                        Words { text: "All spaces"; strong: Backend.allSpaces; anchors.verticalCenter: parent.verticalCenter }
                    }
                    Words { anchors.right: parent.right; anchors.rightMargin: Backend.allSpaces ? Theme.gapLarge + 24 : Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; text: "w a"; size: Theme.small; tone: "faint"; visible: !Theme.touch }
                    Icon { visible: Backend.allSpaces; objectName: "space-tick"; anchors.right: parent.right; anchors.rightMargin: 12; anchors.verticalCenter: parent.verticalCenter; name: "check"; size: 16; colour: Theme.accent; bg: parent.color }
                    HoverHandler { id: allHover; cursorShape: Qt.PointingHandCursor }
                    TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: { Backend.setAllSpaces(true); Nav.spaceSheet = false; Nav.go("board") } }
                    Tag { name: "space:*" }
                }
                Reorder {
                    id: switcherOrder
                    step: Theme.fit(52)
                    model: Backend.spaces
                    keys: { const out = []; for (let i = 0; i < Backend.spaces.count; ++i) if (!Backend.quietSpaces[Backend.spaces.get(i).slug]) out.push(i); return out }
                    onMoved: (a, b) => Backend.moveSpace(Backend.spaces.get(a).slug, b - a)
                }
                Repeater {
                    model: Backend.spaces
                    SpaceRow {
                        required property var model
                        required property int index
                        x: 6
                        width: list.width - 12
                        row: model
                        at: index
                        shown: !Backend.quietSpaces[model.slug]
                        reorder: switcherOrder
                    }
                }
                Rectangle {
                    readonly property int count: Object.keys(Backend.quietSpaces).filter(k => Backend.quietSpaces[k]).length
                    visible: count > 0
                    width: list.width
                    height: visible ? Theme.fit(48) : 0
                    color: "transparent"
                    Row {
                        x: Theme.gapLarge
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 12
                        Item { width: 28; height: 28; anchors.verticalCenter: parent.verticalCenter; Icon { anchors.centerIn: parent; name: "waiting"; colour: Theme.faint } }
                        Words { text: "Forgotten · " + parent.parent.count; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
                        Icon { name: list.showForgotten ? "down" : "right"; size: 14; colour: Theme.faint; anchors.verticalCenter: parent.verticalCenter }
                    }
                    TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: list.showForgotten = !list.showForgotten }
                    Tag { name: "space:forgotten" }
                }
                Repeater {
                    model: Backend.spaces
                    SpaceRow {
                        required property var model
                        required property int index
                        x: 6
                        width: list.width - 12
                        row: model
                        at: index
                        shown: !!Backend.quietSpaces[model.slug] && list.showForgotten
                    }
                }
                Rectangle {
                    visible: Backend.space.length > 0 && !Backend.allSpaces
                    x: 6
                    width: list.width - 12
                    height: visible ? Theme.fit(48) : 0
                    radius: Theme.radiusChip
                    color: peopleHover.hovered ? Theme.raised : "transparent"
                    Row {
                        x: Theme.gapLarge
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 12
                        Item { width: 28; height: 28; anchors.verticalCenter: parent.verticalCenter; Icon { anchors.centerIn: parent; name: "me"; colour: Theme.soft } }
                        Words { text: "People of " + Backend.spaceName(Backend.space); anchors.verticalCenter: parent.verticalCenter; width: Math.min(implicitWidth, list.width - 80); elide: Text.ElideRight }
                    }
                    HoverHandler { id: peopleHover; cursorShape: Qt.PointingHandCursor }
                    TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: { Nav.spaceSheet = false; Nav.peopleSpace = Backend.space; Nav.peopleSheet = true } }
                    Tag { name: "space:people" }
                }
                Rectangle {
                    visible: Backend.desktop
                    x: 6
                    width: list.width - 12
                    height: visible ? Theme.fit(48) : 0
                    radius: Theme.radiusChip
                    color: newHover.hovered ? Theme.raised : "transparent"
                    Row {
                        x: Theme.gapLarge
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 12
                        Item { width: 28; height: 28; anchors.verticalCenter: parent.verticalCenter; Icon { anchors.centerIn: parent; name: "cloud"; colour: Theme.accent } }
                        Words { text: "New space"; tone: "accent"; anchors.verticalCenter: parent.verticalCenter }
                    }
                    HoverHandler { id: newHover; cursorShape: Qt.PointingHandCursor }
                    TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: { Nav.spaceSheet = false; Nav.go("newspace") } }
                    Tag { name: "space:new" }
                }
                Rectangle {
                    x: 6
                    width: list.width - 12
                    height: Theme.fit(48)
                    radius: Theme.radiusChip
                    color: joinHover.hovered ? Theme.raised : "transparent"
                    Row {
                        x: Theme.gapLarge
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 12
                        Item { width: 28; height: 28; anchors.verticalCenter: parent.verticalCenter; Icon { anchors.centerIn: parent; name: "plus"; colour: Theme.accent } }
                        Words { text: "Join a space"; tone: "accent"; anchors.verticalCenter: parent.verticalCenter }
                        InviteCount { where: "ssheet"; anchors.verticalCenter: parent.verticalCenter }
                    }
                    HoverHandler { id: joinHover; cursorShape: Qt.PointingHandCursor }
                    TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: { Nav.spaceSheet = false; Nav.view = "door" } }
                    Tag { name: "space:join" }
                }
            }
        }
    }

    component SpaceRow: Rectangle {
        id: spaceRow
        property var row: null
        property int at: 0
        property bool shown: true
        property Reorder reorder: null
        property real pressedAt: 0
        readonly property bool lifted: reorder !== null && reorder.dragging(at)
        readonly property bool movable: reorder !== null && shown && reorder.keys.length > 1
        readonly property int number: { if (reorder === null || !reorder.active) return at; const p = reorder.place(at); return p >= 0 && p < reorder.keys.length ? reorder.keys[p] : at }
        visible: shown
        height: shown ? Theme.fit(52) : 0
        z: lifted ? 2 : 0
        readonly property bool current: row.slug === Backend.space && !Backend.allSpaces
        radius: lifted ? Theme.radius : Theme.radiusChip
        color: lifted || current || spaceHover.hovered || activeFocus ? Theme.raised : "transparent"
        activeFocusOnTab: shown
        Accessible.role: Accessible.Button
        Accessible.name: row.name
        Accessible.description: movable ? reorder.describe(at, row.name) : ""
        Accessible.onPressAction: pick()
        transform: Translate {
            y: spaceRow.reorder && spaceRow.shown ? spaceRow.reorder.shift(spaceRow.at) : 0
            Behavior on y { enabled: spaceRow.reorder !== null && !spaceRow.reorder.snap && !(spaceRow.lifted && !spaceRow.reorder.held); NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
        }
        Keys.onPressed: e => {
            if (spaceRow.movable && spaceRow.reorder.press(e, spaceRow.at))
                return
            if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter || e.key === Qt.Key_Space) {
                e.accepted = true
                spaceRow.pick()
            }
        }
        function pick() {
            Backend.selectSpace(row.slug)
            Nav.spaceSheet = false
            Nav.go("board")
        }
        Rectangle { visible: spaceRow.lifted; anchors.fill: parent; anchors.margins: -1; anchors.topMargin: 3; z: -1; radius: Theme.radius + 1; color: Theme.shadow }
        Icon {
            objectName: "grip"
            name: "grip"
            size: 14
            x: 2
            anchors.verticalCenter: parent.verticalCenter
            colour: spaceRow.lifted ? Theme.ink : Theme.faint
            visible: opacity > 0
            opacity: spaceRow.movable && !Theme.touch && (spaceHover.hovered || spaceRow.activeFocus || spaceRow.lifted) ? 1 : 0
            Behavior on opacity { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
        }
        Row {
            x: Theme.gapLarge
            anchors.verticalCenter: parent.verticalCenter
            spacing: 12
            SpaceBadge { space: spaceRow.row.slug; size: 28; anchors.verticalCenter: parent.verticalCenter }
            Column {
                anchors.verticalCenter: parent.verticalCenter
                readonly property real room: spaceRow.width - Theme.gapLarge * 2 - 40 - (keysHint.visible ? keysHint.implicitWidth + 12 : 0) - (spaceRow.current ? 24 : 0)
                Words { width: Math.min(implicitWidth, parent.room); text: spaceRow.row.name; strong: spaceRow.row.slug === Backend.space }
                Words { visible: spaceRow.row.sync === "offline"; width: Math.min(implicitWidth, parent.room); text: Backend.restingIn(spaceRow.row.slug) ? "Taking a break: showing the kept copy" : "Out of reach: showing the kept copy"; size: Theme.small; tone: Backend.restingIn(spaceRow.row.slug) ? "warn" : "bad" }
            }
        }
        Icon { visible: spaceRow.current; objectName: "space-tick"; anchors.right: parent.right; anchors.rightMargin: 12; anchors.verticalCenter: parent.verticalCenter; name: "check"; size: 16; colour: Theme.accent; bg: spaceRow.color }
        Words { id: keysHint; objectName: "shortcut"; anchors.right: parent.right; anchors.rightMargin: spaceRow.current ? Theme.gapLarge + 24 : Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; text: spaceRow.number < 9 ? "w " + (spaceRow.number + 1) : ""; size: Theme.small; tone: "faint"; visible: !Theme.touch }
        HoverHandler { id: spaceHover; cursorShape: spaceDrag.active && spaceRow.lifted ? Qt.ClosedHandCursor : Qt.PointingHandCursor }
        PointHandler { onActiveChanged: if (active) spaceRow.pressedAt = Date.now() }
        TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: spaceRow.pick() }
        DragHandler {
            id: spaceDrag
            target: null
            enabled: spaceRow.movable && !(Theme.touch && scroll.long)
            xAxis.enabled: false
            onActiveChanged: {
                if (active) {
                    if (!Theme.touch || Date.now() - spaceRow.pressedAt >= 350)
                        spaceRow.reorder.begin(spaceRow.at)
                } else if (spaceRow.lifted) {
                    spaceRow.reorder.drop()
                }
            }
            onCentroidChanged: if (active && spaceRow.lifted) spaceRow.reorder.drag(centroid.scenePosition.y - centroid.scenePressPosition.y)
        }
        Tag { name: spaceRow.shown ? "space:" + spaceRow.row.slug : "" }
    }
}
