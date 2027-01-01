import QtQuick
import QtQuick.Controls.Basic
import P99

Rectangle {
    id: rail
    property bool folded: false
    property Item update: null
    readonly property real updateX: foot.x + updateSpot.x
    readonly property real updateY: foot.y + updateSpot.y
    width: Theme.iconRail
    color: Theme.rail

    Rectangle { anchors.right: parent.right; width: 1; height: parent.height; color: Theme.hairline }

    component Spot: Rectangle {
        id: spot
        property bool selected: false
        property string glyph: ""
        property string label: ""
        property string project: ""
        property string space: Backend.space
        property int badge: 0
        property string tip: ""
        property color tint: Theme.accent
        property bool ringed: false
        property bool chooses: false
        signal clicked()
        width: 44
        height: 44
        anchors.horizontalCenter: parent.horizontalCenter
        radius: Theme.pill(height)
        color: "transparent"
        Accessible.role: Accessible.Button
        Accessible.name: spot.tip
        Accessible.checkable: spot.chooses
        Accessible.checked: spot.chooses && spot.selected
        Accessible.onPressAction: spot.clicked()
        activeFocusOnTab: spot.chooses && !Theme.touch
        Keys.enabled: spot.chooses
        Keys.onPressed: e => {
            if (e.key === Qt.Key_Space || e.key === Qt.Key_Return || e.key === Qt.Key_Enter) {
                e.accepted = true
                spot.clicked()
            }
        }
        FocusRing { shown: spot.activeFocus; gap: -2 }
        ToolTip.visible: spotHover.hovered && spot.tip.length > 0
        ToolTip.text: spot.tip
        ToolTip.delay: 500
        Rectangle {
            visible: spot.label.length === 0
            objectName: "control"
            anchors.centerIn: parent
            width: Theme.control + 2
            height: width
            radius: Theme.pill(height)
            color: spot.selected ? (spot.ringed ? Theme.tint(Theme.accent, 0.15) : Theme.lifted) : spotHover.hovered ? Theme.tint(Theme.raised, 0.6) : "transparent"
            border.width: spot.selected && spot.ringed ? 1 : 0
            border.color: Theme.tint(Theme.accent, 0.45)
        }
        Icon { visible: spot.glyph.length > 0; anchors.centerIn: parent; name: spot.glyph; size: Theme.centred(18, Theme.control + 2); bg: spot.selected ? Theme.lifted : Theme.rail; colour: spot.selected ? (spot.ringed ? Theme.accent : Theme.ink) : Theme.soft }
        Monogram {
            visible: spot.label.length > 0 && !spotPicture.ready
            anchors.centerIn: parent
            objectName: "circle"
            size: Theme.control
            color: Theme.tint(spot.tint, Theme.dark ? 0.28 : 0.16)
            border.width: spot.selected ? 2 : 0
            border.color: spot.tint
            text: spot.label
            textSize: Theme.small
            ink: spot.tint
        }
        Picture {
            id: spotPicture
            visible: ready
            anchors.centerIn: parent
            size: Theme.control
            source: spot.project.length ? Backend.projectIcon(spot.project, spot.space) : ""
            Rectangle { visible: spot.selected; anchors.fill: parent; anchors.margins: -3; radius: Theme.pill(width); color: "transparent"; border.width: 2; border.color: spot.tint }
        }
        Rectangle {
            visible: spot.badge > 0
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.margins: 4
            objectName: "pill"
            width: Math.max(height, badgeWords.implicitWidth + 8)
            height: Math.max(12, Math.round(badgeWords.size * 1.4) + 1)
            radius: Theme.pill(height)
            color: Theme.accent
            Words { id: badgeWords; anchors.centerIn: parent; text: Theme.short(spot.badge); Accessible.name: spot.badge; size: Math.min(Theme.sp(11), 13); strong: true; color: Theme.accentInk }
        }
        HoverHandler { id: spotHover; cursorShape: Qt.PointingHandCursor }
        TapHandler { onTapped: spot.clicked() }
    }

    Column {
        id: head
        y: Theme.gapMedium + Nav.cornerTop
        width: parent.width
        spacing: 6

        Spot { visible: rail.folded; glyph: "unfold"; tip: "Open the side panel  ["; onClicked: Nav.foldRail(); Tag { name: "rail:unfold" } }
        Item {
            id: spaceSpot
            width: 44
            height: 44
            anchors.horizontalCenter: parent.horizontalCenter
            Accessible.role: Accessible.Button
            Accessible.name: spaceSpot.tip
            readonly property string tip: Backend.allSpaces ? "All spaces" : Backend.spaceInfo(Backend.space) ? Backend.spaceInfo(Backend.space).name : ""
            ToolTip.visible: spaceHover.hovered
            ToolTip.text: spaceSpot.tip + " · switch space"
            ToolTip.delay: 500
            SpaceBadge { visible: !Backend.allSpaces; anchors.centerIn: parent; size: 36 }
            SpaceFan { visible: Backend.allSpaces; anchors.centerIn: parent; size: 36; lift: spaceHover.hovered; ring: Theme.rail }
            InviteCount { where: "icons"; anchors.right: parent.right; anchors.top: parent.top }
            HoverHandler { id: spaceHover; cursorShape: Qt.PointingHandCursor }
            TapHandler { onTapped: Nav.spaceSheet = !Nav.spaceSheet }
            Tag { name: "rail:space" }
        }
        Spot { visible: rail.height < 1 || rail.height >= 480; glyph: "board"; tip: "Board"; ringed: true; selected: Nav.view === "board"; onClicked: Nav.go("board"); Tag { name: "rail:board" } }
        Spot { glyph: "waiting"; ringed: true; badge: Backend.waiting.count; tip: "Waiting on you" + (Backend.waiting.count > 0 ? " · " + Backend.waiting.count : ""); selected: Nav.view === "waiting"; onClicked: Nav.go("waiting"); Tag { name: "rail:waiting" } }
        Rectangle { width: 28; height: 1; color: Theme.hairline; anchors.horizontalCenter: parent.horizontalCenter }
        Spot { glyph: "all"; tip: "All projects" + (Backend.boardKnown ? " · " + (Backend.allSpaces ? Backend.everyOpen : Backend.openCount()) + " open" : ""); chooses: true; selected: Nav.view === "board" && !Backend.chosen.length; onClicked: Nav.showAll(); Tag { name: "rail:all" } }
    }

    Flickable {
        id: list
        objectName: "strip:list"
        flickDeceleration: Theme.flickDeceleration
        maximumFlickVelocity: Theme.flickVelocity
        anchors.top: head.bottom
        anchors.topMargin: 6
        anchors.bottom: foot.top
        anchors.bottomMargin: 6
        width: parent.width
        contentHeight: spots.height
        clip: true
        boundsBehavior: Flickable.StopAtBounds

        Column {
            id: spots
            width: parent.width
            spacing: 6

            Repeater {
                model: Backend.allSpaces ? Backend.spaces : null
                Column {
                    id: group
                    required property var model
                    readonly property var rows: Backend.frontBySpace[group.model.slug] || []
                    visible: rows.length > 0
                    width: spots.width
                    spacing: 6
                    Item {
                        width: 44
                        height: Theme.fit(50)
                        anchors.horizontalCenter: parent.horizontalCenter
                        readonly property string tip: group.model.name
                        ToolTip.visible: groupHover.hovered
                        ToolTip.text: tip
                        ToolTip.delay: 500
                        HoverHandler { id: groupHover }
                        SpaceBadge { anchors.horizontalCenter: parent.horizontalCenter; anchors.bottom: parent.bottom; anchors.bottomMargin: (44 - size) / 2; space: group.model.slug; size: Theme.control; textSize: Theme.small }
                        Tag { name: "rail:space:" + group.model.slug }
                    }
                    Repeater {
                        model: group.rows
                        Spot {
                            required property var modelData
                            project: modelData.name
                            space: group.model.slug
                            label: Backend.initials(modelData.name)
                            tint: Theme.projectInk(modelData.tint)
                            tip: modelData.name + " · " + group.model.name + " · " + modelData.cards + " open"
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
                Spot {
                    required property var model
                    project: model.name
                    label: Backend.initials(model.name)
                    tint: Theme.projectInk(model.tint)
                    tip: model.name + " · " + model.cards + " open"
                    chooses: true
                    selected: Nav.view === "board" && Backend.isChosen(space, model.name)
                    onClicked: Nav.toggleProject(space, model.name, selected)
                    Tag { name: "rail:" + model.name }
                }
            }
            Spot {
                visible: Backend.canAddProject()
                glyph: "plus"
                tip: "New project"
                onClicked: Nav.sheet = "project"
                Tag { name: "rail:newproject" }
            }
            Spot {
                visible: Backend.forgottenNow.count > 0
                glyph: "more"
                badge: 0
                tip: "Forgotten · " + Backend.forgottenNow.count
                onClicked: Nav.projectSheet = true
                Tag { name: "rail:forgotten" }
            }
            Spot {
                visible: Backend.archivedNow.count > 0
                glyph: "archive"
                tip: "Archived · " + Backend.archivedNow.count
                selected: Backend.chosen.some(p => Backend.isArchived(p.name, p.space))
                onClicked: Nav.projectSheet = true
                Tag { name: "rail:archived" }
            }
        }
    }

    ScrollFade { view: list; inset: 1 }

    Column {
        id: foot
        anchors.bottom: parent.bottom
        anchors.bottomMargin: Theme.gapMedium
        width: parent.width
        spacing: 6
        Rectangle { width: 28; height: 1; color: Theme.hairline; anchors.horizontalCenter: parent.horizontalCenter }
        Item { id: updateSpot; visible: rail.update !== null && rail.update.visible; width: rail.update ? rail.update.width : 0; height: rail.update ? rail.update.height : 0; anchors.horizontalCenter: parent.horizontalCenter }
        Item {
            width: 44
            height: 44
            anchors.horizontalCenter: parent.horizontalCenter
            Rectangle {
                objectName: "control"
                anchors.centerIn: parent
                width: Theme.control + 2
                height: width
                radius: Theme.pill(height)
                color: Nav.view === "me" ? Theme.lifted : "transparent"
            }
            Avatar { anchors.centerIn: parent; who: Backend.me.username; name: Backend.me.name; size: 24 }
            readonly property string tip: (Backend.me.name || Backend.me.username || "Me") + " · settings"
            Accessible.role: Accessible.Button
            Accessible.name: tip
            ToolTip.visible: meHover.hovered
            ToolTip.text: tip
            ToolTip.delay: 500
            HoverHandler { id: meHover; cursorShape: Qt.PointingHandCursor }
            TapHandler { onTapped: Nav.go("me") }
            Tag { name: "rail:me" }
        }
    }
}
