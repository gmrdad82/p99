import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: sheet
    property bool showArchived: false
    property bool showForgotten: false
    readonly property bool atBottom: Nav.cls === "narrow"
    visible: Nav.projectSheet || panel.opacity > 0

    Connections {
        target: Nav
        function onProjectSheetChanged() {
            if (Nav.projectSheet && Backend.chosen.some(p => Backend.isArchived(p.name, p.space)))
                sheet.showArchived = true
        }
    }

    Rectangle {
        anchors.fill: parent
        color: Theme.scrim
        opacity: Nav.projectSheet ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
        MouseArea { anchors.fill: parent; enabled: Nav.projectSheet; objectName: "psheet:dim"; onClicked: Nav.projectSheet = false }
    }

    component Row99: Rectangle {
        id: row
        property string name: ""
        property string slug: ""
        property string note: ""
        property string label: name.length ? name : "All projects"
        property int tint: -1
        property string count: ""
        property bool muted: false
        readonly property bool current: name.length ? Backend.isChosen(slug.length ? slug : Backend.space, name) : !Backend.chosen.length
        readonly property bool selected: current
        x: 6
        width: list.width - 12
        height: Theme.fit(52)
        radius: Theme.pill(height)
        color: current || rowHover.hovered ? Theme.raised : "transparent"
        Accessible.role: Accessible.Button
        Accessible.name: row.label
        Accessible.description: row.count.length ? row.count : row.note
        Accessible.checkable: true
        Accessible.checked: row.current
        Accessible.onPressAction: row.pick()
        activeFocusOnTab: !Theme.touch
        Keys.onPressed: e => {
            if (e.key === Qt.Key_Space || e.key === Qt.Key_Return || e.key === Qt.Key_Enter) {
                e.accepted = true
                row.pick()
            }
        }
        function pick() {
            if (name.length)
                return Nav.toggleProject(slug.length ? slug : Backend.space, name, current)
            Nav.showAll()
            Nav.projectSheet = false
        }
        FocusRing { shown: row.activeFocus; gap: -2 }
        Row {
            x: Theme.gapLarge
            anchors.verticalCenter: parent.verticalCenter
            spacing: 12
            Item {
                width: 20
                height: 20
                anchors.verticalCenter: parent.verticalCenter
                Icon { visible: row.name === ""; name: "all"; colour: Theme.soft }
                ProjectMark { visible: row.name !== ""; anchors.centerIn: parent; project: row.name; space: row.slug.length ? row.slug : Backend.space; tint: row.tint; size: 24 }
            }
            Words { text: row.label; strong: row.current; tone: row.muted ? "faint" : "ink"; size: Theme.medium; anchors.verticalCenter: parent.verticalCenter; width: Math.min(implicitWidth, list.width - 140) }
        }
        Words { anchors.right: parent.right; anchors.rightMargin: row.current ? Theme.gapLarge + 24 : Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; text: row.count.length ? row.count : row.note; tone: "faint" }
        Icon { visible: row.current; objectName: "psheet-tick"; anchors.right: parent.right; anchors.rightMargin: 12; anchors.verticalCenter: parent.verticalCenter; name: "check"; size: 16; colour: Theme.accent; bg: row.color }
        HoverHandler { id: rowHover; cursorShape: Qt.PointingHandCursor }
        TapHandler { onTapped: row.pick() }
        Tag { name: "psheet:" + (row.slug.length ? row.slug + "/" : "") + (row.name.length ? row.name : "all") }
    }

    MenuPanel { visible: !sheet.atBottom && panel.opacity > 0; x: panel.x; y: panel.y; width: panel.width; height: panel.height; opacity: panel.opacity }

    Rectangle {
        id: panel
        MouseArea { anchors.fill: parent; enabled: Nav.projectSheet }
        width: sheet.atBottom ? sheet.width - Nav.safeLeft - Nav.safeRight : Math.min(Theme.span(420), sheet.width - 48)
        height: Math.min(sheet.height - Nav.safeTop - 40, list.height + 72 + allRow.height + (sheet.atBottom ? Nav.safeBottom : 12))
        x: (sheet.width - width) / 2 + (sheet.atBottom ? (Nav.safeLeft - Nav.safeRight) / 2 : 0)
        y: sheet.atBottom ? (Nav.projectSheet ? sheet.height - height + grip.pull : sheet.height) : (sheet.height - height) / 2
        opacity: Nav.projectSheet ? 1 : 0
        radius: Theme.radiusLarge
        bottomLeftRadius: sheet.atBottom ? 0 : radius
        bottomRightRadius: sheet.atBottom ? 0 : radius
        color: Theme.panel
        border.width: sheet.atBottom ? 0 : 1
        border.color: Theme.hairline
        Behavior on y { enabled: !grip.active; NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
        Behavior on opacity { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }

        SheetGrip { id: grip; sheet: panel; onDismissed: Nav.projectSheet = false; Tag { name: "psheet:grip" } }
        Row {
            x: Theme.gapLarge
            y: 22
            spacing: 10
            SpaceBadge { visible: !Backend.allSpaces; size: 26; anchors.verticalCenter: parent.verticalCenter }
            SpaceFan { visible: Backend.allSpaces; size: 26; ring: Theme.panel; anchors.verticalCenter: parent.verticalCenter }
            Words { text: Backend.allSpaces ? "All spaces" : Backend.spaceInfo(Backend.space) ? Backend.spaceInfo(Backend.space).name : ""; strong: true; size: Theme.medium; anchors.verticalCenter: parent.verticalCenter; Tag { name: "psheet:title" } }
            Words {
                visible: Backend.spaces.count > 1
                text: "Switch space"
                tone: "accent"
                size: Theme.small + 1
                anchors.verticalCenter: parent.verticalCenter
                TapHandler { onTapped: { Nav.projectSheet = false; Nav.spaceSheet = true } }
                Tag { name: "psheet:spaces" }
            }
            InviteCount { where: "psheet"; anchors.verticalCenter: parent.verticalCenter }
        }

        Row99 { id: allRow; y: 60; name: ""; count: Backend.boardKnown ? (Backend.allSpaces ? Backend.everyOpen : Backend.openCount()) + " open" : "" }

        Flickable {
            id: plist
            objectName: "psheet:list"
            flickDeceleration: Theme.flickDeceleration
            maximumFlickVelocity: Theme.flickVelocity
            anchors.fill: parent
            anchors.topMargin: 60 + allRow.height
            anchors.bottomMargin: sheet.atBottom ? Nav.safeBottom : 12
            contentHeight: list.height
            clip: true
            boundsBehavior: Flickable.StopAtBounds
            Column {
                id: list
                width: panel.width
                Repeater {
                    model: Backend.allSpaces ? null : Backend.projects
                    Row99 { required property var model; name: model.name; tint: model.tint; count: model.cards + " open" }
                }
                Repeater {
                    model: Backend.allSpaces ? Backend.spaces : null
                    Column {
                        id: group
                        required property var model
                        readonly property var rows: Backend.frontBySpace[group.model.slug] || []
                        visible: rows.length > 0
                        width: list.width
                        Item {
                            width: list.width
                            height: Theme.fit(36)
                            Row {
                                x: 6 + Theme.gapLarge + 2
                                anchors.bottom: parent.bottom
                                anchors.bottomMargin: 6
                                spacing: 14
                                SpaceBadge { space: group.model.slug; size: 16; anchors.verticalCenter: parent.verticalCenter }
                                Words { text: group.model.name; caps: true; size: Theme.small - 1; strong: true; tone: "faint"; width: Math.min(implicitWidth, list.width - 80); anchors.verticalCenter: parent.verticalCenter }
                            }
                            Tag { name: "psheet:space:" + group.model.slug }
                        }
                        Repeater {
                            model: group.rows
                            Row99 { required property var modelData; slug: group.model.slug; name: modelData.name; tint: modelData.tint; count: modelData.cards + " open" }
                        }
                    }
                }
                Rectangle {
                    visible: Backend.forgottenNow.count > 0
                    width: list.width
                    height: Theme.fit(48)
                    color: "transparent"
                    Row {
                        x: Theme.gapLarge + 6
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 12
                        Item { width: 20; height: 20; anchors.verticalCenter: parent.verticalCenter; Icon { anchors.centerIn: parent; name: "waiting"; colour: Theme.faint } }
                        Words { text: "Forgotten · " + Backend.forgottenNow.count; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
                        Icon { name: sheet.showForgotten ? "down" : "right"; size: 14; colour: Theme.faint; anchors.verticalCenter: parent.verticalCenter }
                    }
                    TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: sheet.showForgotten = !sheet.showForgotten }
                    Tag { name: "psheet:forgotten" }
                }
                Repeater {
                    model: sheet.showForgotten ? Backend.forgottenNow : null
                    Row99 { required property var model; slug: Backend.allSpaces ? model.space : ""; note: Backend.allSpaces ? model.spaceName : ""; name: model.name; tint: model.tint; muted: true }
                }
                Rectangle {
                    visible: Backend.archivedNow.count > 0
                    width: list.width
                    height: Theme.fit(48)
                    color: "transparent"
                    Row {
                        x: Theme.gapLarge + 6
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 12
                        Item { width: 20; height: 20; anchors.verticalCenter: parent.verticalCenter; Icon { anchors.centerIn: parent; name: "archive"; colour: Theme.faint } }
                        Words { text: "Archived · " + Backend.archivedNow.count; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
                        Icon { name: sheet.showArchived ? "down" : "right"; size: 14; colour: Theme.faint; anchors.verticalCenter: parent.verticalCenter }
                    }
                    TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: sheet.showArchived = !sheet.showArchived }
                    Tag { name: "psheet:archived" }
                }
                Repeater {
                    model: sheet.showArchived ? Backend.archivedNow : null
                    Row99 { required property var model; slug: Backend.allSpaces ? model.space : ""; note: Backend.allSpaces ? model.spaceName : ""; name: model.name; tint: model.tint; muted: true }
                }
                Rectangle {
                    id: addRow
                    visible: Backend.canAddProject()
                    x: 6
                    width: list.width - 12
                    height: Theme.fit(52)
                    radius: Theme.pill(height)
                    color: addHover.hovered ? Theme.raised : "transparent"
                    Row {
                        x: Theme.gapLarge
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 12
                        Item {
                            width: 20
                            height: 20
                            anchors.verticalCenter: parent.verticalCenter
                            Icon { anchors.centerIn: parent; name: "plus"; colour: Theme.accent }
                        }
                        Words { text: "New project"; tone: "accent"; size: Theme.medium; anchors.verticalCenter: parent.verticalCenter }
                    }
                    HoverHandler { id: addHover; cursorShape: Qt.PointingHandCursor }
                    TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: { Nav.projectSheet = false; Nav.sheet = "project" } }
                    Tag { name: "psheet:newproject" }
                }
            }
        }

        ScrollFade { id: pfade; view: plist; colour: Theme.panel }
        Connections {
            target: Nav
            function onProjectSheetChanged() { if (Nav.projectSheet) pfade.reveal() }
        }
    }
}
