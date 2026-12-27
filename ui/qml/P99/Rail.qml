import QtQuick
import QtQuick.Controls.Basic
import P99

Rectangle {
    id: rail
    width: Theme.railWidth
    color: Theme.rail
    property bool showArchived: false
    property bool showForgotten: false
    property Item update: null
    readonly property real updateRight: foot.x + meRow.x + tools.x - Theme.gap
    readonly property real updateMiddle: foot.y + meRow.y + meRow.height / 2

    Rectangle { anchors.right: parent.right; width: 1; height: parent.height; color: Theme.hairline }

    component Small: Item {
        id: small
        property string glyph: ""
        property string said: ""
        property string tip: said
        property bool on: false
        property color ink: Theme.faint
        readonly property bool over: smallHover.hovered
        signal pressed()
        width: Theme.touch ? 32 : 28
        height: width
        activeFocusOnTab: true
        Accessible.role: Accessible.Button
        Accessible.name: small.said
        Accessible.onPressAction: small.pressed()
        Keys.onPressed: e => {
            if (e.key === Qt.Key_Space || e.key === Qt.Key_Return || e.key === Qt.Key_Enter) {
                e.accepted = true
                small.pressed()
            }
        }
        ToolTip.visible: smallHover.hovered
        ToolTip.text: small.tip
        ToolTip.delay: 500
        Rectangle {
            objectName: Theme.touch ? "pill-large" : "pill"
            anchors.fill: parent
            radius: Theme.corner(Theme.radiusControl, height)
            color: small.on ? Theme.lifted : smallHover.hovered ? Theme.raised : "transparent"
            FocusRing { shown: small.activeFocus }
            Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
        }
        Icon { anchors.centerIn: parent; name: small.glyph; size: 18; colour: small.on ? Theme.ink : smallHover.hovered ? Theme.soft : small.ink; bg: small.on ? Theme.lifted : smallHover.hovered ? Theme.raised : Theme.rail }
        HoverHandler { id: smallHover; cursorShape: Qt.PointingHandCursor }
        TapHandler { margin: Theme.touch ? (Theme.hit - small.width) / 2 : 2; onTapped: small.pressed() }
    }

    Item {
        id: brand
        x: Theme.gapMedium + Nav.cornerLeft
        y: Theme.gapMedium
        width: parent.width - x - Theme.gapMedium
        height: Theme.reach(Theme.fit(32))
        Row {
            objectName: "brand-mark"
            x: 6
            anchors.verticalCenter: parent.verticalCenter
            spacing: 8
            AppIcon { size: 28; anchors.verticalCenter: parent.verticalCenter }
            Words { text: "P99"; strong: true; size: Theme.medium + 1; anchors.verticalCenter: parent.verticalCenter }
        }
        Tag { name: "rail:brand" }
    }

    Small {
        id: fold
        x: parent.width - Theme.gapMedium - width
        y: brand.y + (brand.height - height) / 2
        glyph: "fold"
        said: "Fold the side panel"
        tip: "Fold the side panel  ["
        onPressed: Nav.foldRail()
        Tag { name: "rail:fold" }
    }

    Item {
        id: spaceRow
        readonly property int face: Theme.fit(34) + 2
        x: Theme.gapMedium
        anchors.top: brand.bottom
        anchors.topMargin: Theme.gap
        width: parent.width - Theme.gapMedium * 2
        height: Theme.reach(face)
        Accessible.role: Accessible.Button
        Accessible.name: spaceName.text
        Accessible.description: "Switch space"
        Accessible.onPressAction: Nav.spaceSheet = !Nav.spaceSheet
        Rectangle {
            id: spaceBack
            objectName: Theme.shape("pill", spaceRow.face)
            anchors.centerIn: parent
            width: parent.width
            height: spaceRow.face
            radius: Theme.corner(Theme.radiusControl, height)
            color: spaceHover.hovered || Nav.spaceSheet ? Theme.raised : "transparent"
            Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
        }
        Row {
            anchors.left: parent.left
            anchors.leftMargin: 9
            anchors.verticalCenter: parent.verticalCenter
            spacing: 11
            SpaceBadge { visible: !Backend.allSpaces; size: 22; anchors.verticalCenter: parent.verticalCenter }
            SpaceFan { id: railFan; visible: Backend.allSpaces; size: 22; most: 5; lift: spaceHover.hovered; ring: spaceHover.hovered || Nav.spaceSheet ? Theme.raised : Theme.rail; anchors.verticalCenter: parent.verticalCenter }
            Words { id: spaceName; text: Backend.allSpaces ? "All spaces" : Backend.spaceInfo(Backend.space) ? Backend.spaceInfo(Backend.space).name : ""; strong: true; size: Theme.controlText + 1; width: Math.min(implicitWidth, spaceRow.width - 54 - (Backend.allSpaces ? railFan.width : 22) - (railInvites.visible ? railInvites.width + 6 : 0)); anchors.verticalCenter: parent.verticalCenter }
        }
        Icon { name: "down"; size: 14; colour: Theme.soft; anchors.right: parent.right; anchors.rightMargin: 12; anchors.verticalCenter: parent.verticalCenter }
        InviteCount { id: railInvites; where: "rail"; anchors.right: parent.right; anchors.rightMargin: 34; anchors.verticalCenter: parent.verticalCenter }
        HoverHandler { id: spaceHover; cursorShape: Qt.PointingHandCursor }
        TapHandler { onTapped: Nav.spaceSheet = !Nav.spaceSheet }
        Tag { name: "rail:space" }
    }

    Column {
        id: head
        x: Theme.gapMedium
        anchors.top: spaceRow.bottom
        anchors.topMargin: Theme.gapMedium
        width: parent.width - Theme.gapMedium * 2
        spacing: 2

        RailRow {
            width: parent.width
            glyph: "board"
            text: "Board"
            ringed: true
            selected: Nav.view === "board"
            onClicked: Nav.go("board")
            Tag { name: "rail:board" }
        }

        RailRow {
            width: parent.width
            glyph: "waiting"
            text: "Waiting on you"
            count: Backend.waiting.count > 0 ? String(Backend.waiting.count) : ""
            urgent: true
            ringed: true
            selected: Nav.view === "waiting"
            onClicked: Nav.go("waiting")
            Tag { name: "rail:waiting" }
        }

        Item { width: 1; height: Theme.gap }

        Item {
            width: parent.width
            height: Theme.reach(Theme.fit(28))
            Words { x: 14; anchors.verticalCenter: parent.verticalCenter; text: "Projects"; caps: true; size: Theme.small - 1; strong: true; tone: "faint" }
            Small {
                visible: Backend.canAddProject()
                anchors.right: parent.right
                anchors.rightMargin: 4
                anchors.verticalCenter: parent.verticalCenter
                glyph: "plus"
                said: "New project"
                ink: Theme.soft
                onPressed: Nav.sheet = "project"
                Tag { name: "rail:newproject" }
            }
        }

        RailRow {
            width: parent.width
            glyph: "all"
            text: "All projects"
            count: Backend.boardKnown ? String(Backend.allSpaces ? Backend.everyOpen : Backend.openCount()) : ""
            chooses: true
            selected: Nav.view === "board" && !Backend.chosen.length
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
                            space: group.model.slug
                            tint: modelData.tint
                            text: modelData.name
                            count: String(modelData.cards)
                            chooses: true
                            selected: Nav.view === "board" && Backend.isChosen(space, modelData.name)
                            onClicked: Nav.toggleProject(space, modelData.name, selected)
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
                    tint: model.tint
                    text: model.name
                    count: String(model.cards)
                    chooses: true
                    selected: Nav.view === "board" && Backend.isChosen(space, model.name)
                    onClicked: Nav.toggleProject(space, model.name, selected)
                    Tag { name: "rail:" + model.name }
                }
            }

            Item {
                visible: Backend.forgottenNow.count > 0 || Backend.archivedNow.count > 0
                width: parent.width
                height: 15
                Rectangle { objectName: "separator"; anchors.verticalCenter: parent.verticalCenter; width: parent.width; height: 1; color: Theme.hairline }
            }

            RailRow {
                visible: Backend.forgottenNow.count > 0
                width: parent.width
                glyph: "waiting"
                muted: true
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
                    space: Backend.allSpaces ? model.space : Backend.space
                    tint: model.tint
                    text: model.name
                    muted: true
                    note: Backend.allSpaces ? model.spaceName : ""
                    chooses: true
                    selected: Nav.view === "board" && Backend.isChosen(space, model.name)
                    onClicked: Nav.toggleProject(space, model.name, selected)
                    Tag { name: "rail:" + (Backend.allSpaces ? model.space + "/" : "") + model.name }
                }
            }

            RailRow {
                visible: Backend.archivedNow.count > 0
                width: parent.width
                glyph: "archive"
                muted: true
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
                    space: Backend.allSpaces ? model.space : Backend.space
                    tint: model.tint
                    text: model.name
                    muted: true
                    note: Backend.allSpaces ? model.spaceName : ""
                    chooses: true
                    selected: Nav.view === "board" && Backend.isChosen(space, model.name)
                    onClicked: Nav.toggleProject(space, model.name, selected)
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
            id: meRow
            width: parent.width
            height: Math.max(Theme.fit(44), themeSwitch.implicitHeight)
            Item {
                id: meArea
                readonly property string role: Backend.allSpaces ? "" : Backend.roleName(Backend.myRole(""))
                width: parent.width - tools.width - Theme.gap - (rail.update && rail.update.visible ? rail.update.width + Theme.gap : 0)
                height: parent.height
                Accessible.role: Accessible.Button
                Accessible.name: (Backend.me.name || Backend.me.username) + ", settings"
                Accessible.onPressAction: Nav.go("me")
                Rectangle {
                    anchors.fill: parent
                    radius: Theme.radiusControl
                    color: meHover.hovered ? Theme.tint(Theme.raised, 0.6) : "transparent"
                    Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
                }
                Avatar { id: meFace; x: 4; anchors.verticalCenter: parent.verticalCenter; who: Backend.me.username; name: Backend.me.name; size: 32 }
                Column {
                    x: meFace.x + meFace.width + 10
                    width: Math.max(0, parent.width - x - 4)
                    anchors.verticalCenter: parent.verticalCenter
                    Words { width: parent.width; text: Backend.me.name || Backend.me.username; strong: true; size: Theme.controlText + 1 }
                    Words { width: parent.width; text: meArea.role.length ? meArea.role : Backend.me.username.length ? "@" + Backend.me.username : ""; visible: text.length > 0; size: Theme.small; tone: "faint" }
                }
                HoverHandler { id: meHover; cursorShape: Qt.PointingHandCursor }
                TapHandler { onTapped: Nav.go("me") }
                Tag { name: "rail:me" }
            }
            Row {
                id: tools
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                Item {
                    id: lookSlot
                    readonly property bool hovers: Backend.desktop && !Theme.touch
                    readonly property bool wanted: cog.over || switchHover.hovered || cog.activeFocus || themeSwitch.keyed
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
                Small {
                    id: cog
                    on: Nav.view === "me"
                    anchors.verticalCenter: parent.verticalCenter
                    glyph: "cog"
                    said: "Settings"
                    onPressed: Nav.go("me")
                    Tag { name: "rail:settings" }
                }
            }
        }
    }
}
