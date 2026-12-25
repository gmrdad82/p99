import QtQuick
import QtQuick.Controls.Basic
import P99

Rectangle {
    id: rail
    width: Theme.railWidth
    color: Theme.rail
    property bool showArchived: false
    property bool showForgotten: false

    Rectangle { anchors.right: parent.right; width: 1; height: parent.height; color: Theme.hairline }

    Rectangle {
        id: spaceRow
        x: Theme.gapMedium + Nav.cornerLeft
        y: Theme.gapMedium
        width: fold.x - x - 4
        height: Theme.reach(Theme.fit(32))
        color: "transparent"
        Rectangle {
            objectName: "pill"
            anchors.centerIn: parent
            width: parent.width
            height: Theme.control
            radius: Theme.corner(Theme.radiusControl, height)
            color: spaceHover.hovered || Nav.spaceSheet ? Theme.raised : "transparent"
        }
        Row {
            anchors.left: parent.left
            anchors.leftMargin: 4
            anchors.verticalCenter: parent.verticalCenter
            spacing: 8
            SpaceBadge { visible: !Backend.allSpaces; size: 22; anchors.verticalCenter: parent.verticalCenter }
            SpaceFan { id: railFan; visible: Backend.allSpaces; size: 22; most: 5; lift: spaceHover.hovered; ring: spaceHover.hovered || Nav.spaceSheet ? Theme.raised : Theme.rail; anchors.verticalCenter: parent.verticalCenter }
            Words { text: Backend.allSpaces ? "All spaces" : Backend.spaceInfo(Backend.space) ? Backend.spaceInfo(Backend.space).name : ""; strong: true; size: Theme.controlText + 1; width: Math.min(implicitWidth, spaceRow.width - 42 - (Backend.allSpaces ? railFan.width : 22) - (railInvites.visible ? railInvites.width + 6 : 0)); anchors.verticalCenter: parent.verticalCenter }
        }
        Icon { name: "down"; size: 14; colour: Theme.faint; anchors.right: parent.right; anchors.rightMargin: Theme.control / 2 - 7; anchors.verticalCenter: parent.verticalCenter }
        InviteCount { id: railInvites; where: "rail"; anchors.right: parent.right; anchors.rightMargin: Theme.control / 2 + 13; anchors.verticalCenter: parent.verticalCenter }
        HoverHandler { id: spaceHover; cursorShape: Qt.PointingHandCursor }
        TapHandler { onTapped: Nav.spaceSheet = !Nav.spaceSheet }
        Tag { name: "rail:space" }
    }

    Item {
        id: fold
        readonly property bool keyed: activeFocus
        width: Theme.touch ? 32 : 28
        height: width
        x: parent.width - Theme.gapMedium - width
        y: spaceRow.y + (spaceRow.height - height) / 2
        activeFocusOnTab: true
        Accessible.role: Accessible.Button
        Accessible.name: "Fold the side panel"
        Accessible.onPressAction: Nav.foldRail()
        Keys.onPressed: e => {
            if (e.key === Qt.Key_Space || e.key === Qt.Key_Return || e.key === Qt.Key_Enter) {
                e.accepted = true
                Nav.foldRail()
            }
        }
        ToolTip.visible: foldHover.hovered
        ToolTip.text: "Fold the side panel  ["
        ToolTip.delay: 500
        Rectangle {
            objectName: Theme.touch ? "pill-large" : "pill"
            anchors.fill: parent
            radius: Theme.corner(Theme.radiusControl, height)
            color: foldHover.hovered ? Theme.tint(Theme.raised, 0.6) : "transparent"
            border.width: fold.keyed ? 2 : 0
            border.color: Theme.accent
            Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
        }
        Icon { anchors.centerIn: parent; name: "fold"; size: 18; colour: foldHover.hovered ? Theme.soft : Theme.faint }
        HoverHandler { id: foldHover; cursorShape: Qt.PointingHandCursor }
        TapHandler { margin: Theme.touch ? (Theme.hit - fold.width) / 2 : 2; onTapped: Nav.foldRail() }
        Tag { name: "rail:fold" }
    }

    Column {
        id: head
        x: Theme.gapMedium
        anchors.top: spaceRow.bottom
        anchors.topMargin: Theme.gap
        width: parent.width - Theme.gapMedium * 2
        spacing: 2

        RailRow {
            width: parent.width
            glyph: "waiting"
            text: "Waiting on you"
            count: Backend.waiting.count > 0 ? String(Backend.waiting.count) : ""
            urgent: true
            selected: Nav.view === "waiting"
            onClicked: Nav.go("waiting")
            Tag { name: "rail:waiting" }
        }

        Item { width: 1; height: Theme.gapLarge }
        Words { x: 10; height: Theme.fit(28); text: "Projects"; caps: true; size: Theme.small - 1; strong: true; tone: "faint" }

        RailRow {
            width: parent.width
            glyph: "all"
            text: "All projects"
            count: String(Backend.allSpaces ? Backend.everyOpen : Backend.openCount())
            selected: Nav.view === "board" && Backend.project === ""
            onClicked: Nav.showAll()
            Tag { name: "rail:all" }
        }
    }

    Flickable {
        id: scroll
        objectName: "rail:list"
        flickDeceleration: Theme.flickDeceleration
        maximumFlickVelocity: Theme.flickVelocity
        anchors.top: head.bottom
        anchors.topMargin: 2
        anchors.bottom: foot.top
        anchors.bottomMargin: Theme.gap
        width: parent.width
        contentHeight: upper.height
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        ScrollBar.vertical: Bar {}

        Column {
            id: upper
            x: Theme.gapMedium
            width: scroll.width - Theme.gapMedium * 2
            spacing: 2

            Repeater {
                model: Backend.allSpaces ? Backend.spaces : null
                Column {
                    id: group
                    required property var model
                    readonly property var list: Backend.frontBySpace[group.model.slug] || []
                    visible: list.length > 0
                    width: upper.width
                    Row {
                        x: 18
                        height: Theme.fit(28)
                        spacing: 14
                        SpaceBadge { space: group.model.slug; size: 10; letters: false; anchors.verticalCenter: parent.verticalCenter }
                        Words { text: group.model.name; caps: true; size: Theme.small - 1; strong: true; tone: "faint"; width: Math.min(implicitWidth, upper.width - 50); anchors.verticalCenter: parent.verticalCenter }
                        Tag { name: "rail:space:" + group.model.slug }
                    }
                    Repeater {
                        model: group.list
                        RailRow {
                            required property var modelData
                            width: upper.width
                            dot: Theme.projectInk(modelData.tint)
                            text: modelData.name
                            count: String(modelData.cards)
                            onClicked: Nav.showProjectIn(group.model.slug, modelData.name)
                            Tag { name: "rail:" + group.model.slug + "/" + modelData.name }
                        }
                    }
                }
            }

            Repeater {
                model: Backend.allSpaces ? null : Backend.projects
                RailRow {
                    required property var model
                    width: upper.width
                    dot: Theme.projectInk(model.tint)
                    text: model.name
                    count: String(model.cards)
                    selected: Nav.view === "board" && Backend.project === model.name
                    onClicked: Nav.showProject(model.name)
                    Tag { name: "rail:" + model.name }
                }
            }

            RailRow {
                visible: Backend.canAddProject()
                width: parent.width
                glyph: "plus"
                text: "New project"
                muted: true
                onClicked: Nav.sheet = "project"
                Tag { name: "rail:newproject" }
            }

            Item { width: 1; height: Theme.gap; visible: Backend.forgottenNow.count > 0 }

            RailRow {
                visible: Backend.forgottenNow.count > 0
                width: parent.width
                glyph: "waiting"
                text: "Forgotten"
                count: String(Backend.forgottenNow.count)
                selected: rail.showForgotten
                onClicked: rail.showForgotten = !rail.showForgotten
                Tag { name: "rail:forgotten" }
            }

            Repeater {
                model: rail.showForgotten ? Backend.forgottenNow : null
                RailRow {
                    required property var model
                    width: upper.width
                    dot: Theme.projectInk(model.tint)
                    text: model.name
                    muted: true
                    note: Backend.allSpaces ? model.spaceName : ""
                    selected: !Backend.allSpaces && Nav.view === "board" && Backend.project === model.name
                    onClicked: Backend.allSpaces ? Nav.showProjectIn(model.space, model.name) : Nav.showProject(model.name)
                    Tag { name: "rail:" + (Backend.allSpaces ? model.space + "/" : "") + model.name }
                }
            }

            Item { width: 1; height: Theme.gap; visible: Backend.archivedNow.count > 0 }

            RailRow {
                visible: Backend.archivedNow.count > 0
                width: parent.width
                glyph: "archive"
                text: "Archived"
                count: String(Backend.archivedNow.count)
                selected: rail.showArchived
                onClicked: rail.showArchived = !rail.showArchived
                Tag { name: "rail:archived" }
            }

            Repeater {
                model: rail.showArchived ? Backend.archivedNow : null
                RailRow {
                    required property var model
                    width: upper.width
                    dot: Theme.projectInk(model.tint)
                    text: model.name
                    muted: true
                    note: Backend.allSpaces ? model.spaceName : ""
                    selected: !Backend.allSpaces && Nav.view === "board" && Backend.project === model.name
                    onClicked: Backend.allSpaces ? Nav.showProjectIn(model.space, model.name) : Nav.showProject(model.name)
                    Tag { name: "rail:" + (Backend.allSpaces ? model.space + "/" : "") + model.name }
                }
            }
        }
    }

    ScrollFade { view: scroll; inset: 1 }

    Column {
        id: foot
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.bottom: parent.bottom
        anchors.margins: Theme.gapMedium
        spacing: Theme.gap

        Rectangle { width: parent.width; height: 1; color: Theme.hairline }

        Item {
            width: parent.width
            height: Math.max(Theme.reach(Theme.fit(32)), themeSwitch.implicitHeight)
            Item {
                id: meArea
                width: parent.width - tools.width - Theme.gap - (updatePill.visible ? updatePill.width + Theme.gap : 0)
                height: parent.height
                Rectangle {
                    objectName: "pill"
                    anchors.centerIn: parent
                    width: parent.width
                    height: Theme.control
                    radius: Theme.corner(Theme.radiusControl, height)
                    color: meHover.hovered ? Theme.tint(Theme.raised, 0.6) : "transparent"
                    Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
                }
                Who { x: 4; anchors.verticalCenter: parent.verticalCenter; person: Backend.me.username; fallback: Backend.me.name; size: 22; textSize: Theme.controlText + 1; maxWidth: parent.width - 8 }
                HoverHandler { id: meHover; cursorShape: Qt.PointingHandCursor }
                TapHandler { onTapped: Nav.go("me") }
                Tag { name: "rail:me" }
            }
            UpdateDot {
                id: updatePill
                anchors.right: tools.left
                anchors.rightMargin: Theme.gap
                anchors.verticalCenter: parent.verticalCenter
            }
            Row {
                id: tools
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                Item {
                    id: lookSlot
                    readonly property bool hovers: Backend.desktop && !Theme.touch
                    readonly property bool wanted: cogHover.hovered || switchHover.hovered || cog.activeFocus || themeSwitch.keyed
                    readonly property bool shown: !Theme.touch && (!hovers || wanted || lookHold.running)
                    width: shown ? themeSwitch.implicitWidth + Theme.gap : 0
                    height: themeSwitch.implicitHeight
                    anchors.verticalCenter: parent.verticalCenter
                    visible: shown || width > 0
                    clip: true
                    onWantedChanged: wanted ? lookHold.stop() : lookHold.restart()
                    Behavior on width { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
                    Timer { id: lookHold; interval: 300 }
                    ThemeSwitch {
                        id: themeSwitch
                        anchors.verticalCenter: parent.verticalCenter
                        anchors.right: parent.right
                        anchors.rightMargin: Theme.gap
                        width: implicitWidth
                        opacity: lookSlot.shown ? 1 : 0
                        value: Backend.theme
                        onChose: v => Backend.setTheme(v)
                        Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
                        HoverHandler { id: switchHover }
                    }
                    Tag { name: "rail:look" }
                }
                Rectangle { objectName: "separator"; visible: !Theme.touch; width: 1; height: 18; color: Theme.hairline; anchors.verticalCenter: parent.verticalCenter }
                Item { visible: !Theme.touch; width: Theme.gap; height: 1 }
                Item {
                    id: cog
                    readonly property bool on: Nav.view === "me"
                    width: Theme.touch ? 32 : 28
                    height: width
                    anchors.verticalCenter: parent.verticalCenter
                    activeFocusOnTab: true
                    Accessible.role: Accessible.Button
                    Accessible.name: "Settings"
                    Accessible.onPressAction: Nav.go("me")
                    Keys.onPressed: e => {
                        if (e.key === Qt.Key_Space || e.key === Qt.Key_Return || e.key === Qt.Key_Enter) {
                            e.accepted = true
                            Nav.go("me")
                        }
                    }
                    ToolTip.visible: cogHover.hovered
                    ToolTip.text: "Settings"
                    ToolTip.delay: 500
                    Rectangle {
                        objectName: Theme.touch ? "pill-large" : "pill"
                        anchors.fill: parent
                        radius: Theme.corner(Theme.radiusControl, height)
                        color: cog.on ? Theme.raised : cogHover.hovered ? Theme.tint(Theme.raised, 0.6) : "transparent"
                        border.width: cog.activeFocus ? 2 : 0
                        border.color: Theme.accent
                        Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
                    }
                    Icon { anchors.centerIn: parent; name: "cog"; size: 18; colour: cog.on ? Theme.ink : cogHover.hovered ? Theme.soft : Theme.faint }
                    HoverHandler { id: cogHover; cursorShape: Qt.PointingHandCursor }
                    TapHandler { margin: Theme.touch ? (Theme.hit - cog.width) / 2 : 2; onTapped: Nav.go("me") }
                    Tag { name: "rail:settings" }
                }
            }
        }
    }
}
