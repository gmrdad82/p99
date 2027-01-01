import QtQuick
import P99

Rectangle {
    id: bar
    property bool shallow: false
    readonly property bool onBoard: Nav.view === "board"
    readonly property bool single: shallow && onBoard
    readonly property int first: single ? second : Theme.fit(onBoard ? 48 : 54)
    readonly property int second: onBoard ? Math.max(Theme.fit(50), said.implicitHeight + 6) : 0
    readonly property string spaceName: Backend.allSpaces ? "All spaces" : Backend.spaceInfo(Backend.space) ? Backend.spaceInfo(Backend.space).name : ""
    readonly property string figures: !Backend.boardKnown && Backend.figuresLine === spaceName ? "\u00a0" : !single && !Backend.allSpaces && spaceName.length && Backend.figuresLine.indexOf(spaceName + " · ") === 0 ? Backend.figuresLine.slice(spaceName.length + 3) : Backend.figuresLine
    implicitHeight: Nav.safeTop + first + (single ? 0 : second)
    color: Theme.ground

    Rectangle { anchors.bottom: parent.bottom; width: parent.width; height: 1; color: Theme.hairline; visible: !bar.onBoard }

    component Spot: Item {
        id: spot
        property string glyph: ""
        property string said: ""
        signal pressed()
        width: 44
        height: 44
        anchors.verticalCenter: parent.verticalCenter
        Accessible.role: Accessible.Button
        Accessible.name: spot.said
        Accessible.onPressAction: spot.pressed()
        Rectangle { anchors.centerIn: parent; width: 40; height: 40; radius: Theme.pill(height); color: spotTap.pressed ? Theme.raised : "transparent" }
        Icon { visible: spot.glyph.length > 0; anchors.centerIn: parent; name: spot.glyph; size: 22; colour: Theme.soft; bg: Theme.ground }
        TapHandler { id: spotTap; onTapped: spot.pressed() }
    }

    Item {
        y: Nav.safeTop
        x: Nav.cornerLeft
        width: parent.width - Nav.cornerLeft
        height: bar.first

        Item {
            id: chooser
            visible: bar.onBoard
            x: 8
            width: Math.min(chooserRow.implicitWidth + 16, parent.width - x - tail.width - tail.anchors.rightMargin)
            height: 44
            anchors.verticalCenter: parent.verticalCenter
            Accessible.role: Accessible.Button
            Accessible.name: bar.spaceName
            Accessible.description: "Switch space"
            Accessible.onPressAction: Nav.spaceSheet = true
            Rectangle { anchors.fill: parent; radius: Theme.pill(height); color: chooserTap.pressed ? Theme.raised : "transparent" }
            Row {
                id: chooserRow
                x: 8
                anchors.verticalCenter: parent.verticalCenter
                spacing: 8
                readonly property real taken: badge.width + spacing * 2 + 16 + 16 + (invites.visible ? invites.width + spacing : 0) + (sync.visible ? sync.width + spacing : 0)
                Item {
                    id: badge
                    width: Backend.allSpaces ? fan.width : 30
                    height: 30
                    anchors.verticalCenter: parent.verticalCenter
                    SpaceBadge { visible: !Backend.allSpaces; size: 30 }
                    SpaceFan { id: fan; visible: Backend.allSpaces; size: 30; ring: chooserTap.pressed ? Theme.raised : Theme.ground }
                }
                Words { visible: !bar.single; text: bar.spaceName; strong: true; size: Theme.medium; width: Math.min(implicitWidth, Math.max(24, bar.width - Nav.cornerLeft - chooser.x - tail.width - tail.anchors.rightMargin - chooserRow.taken)); anchors.verticalCenter: parent.verticalCenter }
                InviteCount { id: invites; where: "title"; shown: bar.onBoard; anchors.verticalCenter: parent.verticalCenter }
                Icon { name: "down"; size: 16; colour: Theme.soft; bg: Theme.ground; anchors.verticalCenter: parent.verticalCenter }
                SyncDot { id: sync; brief: true; anchors.verticalCenter: parent.verticalCenter }
            }
            TapHandler { id: chooserTap; onTapped: Nav.spaceSheet = true }
            Tag { name: "ntitle:space" }
        }

        SparkWords {
            visible: !bar.onBoard
            x: Theme.gapLarge
            width: Math.min(implicitWidth, parent.width - x - tail.width - tail.anchors.rightMargin - 8)
            anchors.verticalCenter: parent.verticalCenter
            said: Nav.view === "waiting" ? "Waiting on you" : Nav.view === "search" ? "Search" : Nav.view === "newspace" ? "New space" : Nav.view === "agents" ? "What your agents did" : Nav.view === "licences" ? "Licences" : "Settings"
            spark: false
            Tag { name: "ntitle:view" }
            size: Theme.large
            strong: true
        }

        Row {
            id: tail
            anchors.right: parent.right
            anchors.rightMargin: bar.onBoard ? 8 : Theme.gapLarge
            anchors.verticalCenter: parent.verticalCenter
            SamplePill { id: samplePill; anchors.verticalCenter: parent.verticalCenter }
            Spot {
                visible: bar.onBoard && !samplePill.visible && bar.width >= 350 * Math.max(1, Theme.textScale)
                glyph: "search"
                said: "Search"
                onPressed: Nav.go("search")
                Tag { name: "ntitle:search" }
            }
            Spot {
                visible: bar.onBoard
                said: (Backend.me.name || Backend.me.username || "Me") + ", settings"
                onPressed: Nav.go("me")
                Avatar { anchors.centerIn: parent; who: Backend.me.username; name: Backend.me.name; size: 30 }
                Tag { name: "ntitle:me" }
            }
        }
    }

    Item {
        visible: bar.onBoard
        y: Nav.safeTop + (bar.single ? 0 : bar.first)
        x: Nav.cornerLeft + (bar.single ? chooser.x + chooser.width : 0)
        width: parent.width - x - (bar.single ? tail.width + tail.anchors.rightMargin : 0)
        height: bar.second

        Item {
            id: pick
            x: 8
            width: Math.min(said.implicitWidth + 16, parent.width - x - 60)
            height: parent.height
            Accessible.role: Accessible.Button
            Accessible.name: title.text
            Accessible.description: "Choose a project"
            Accessible.onPressAction: Nav.projectSheet = true
            Rectangle { anchors.fill: parent; anchors.leftMargin: -4; anchors.rightMargin: -4; radius: Theme.pill(height); color: pickTap.pressed ? Theme.raised : "transparent" }
            Column {
                id: said
                x: 8
                anchors.verticalCenter: parent.verticalCenter
                readonly property real room: pick.parent.width - 76
                Row {
                    id: titleRow
                    spacing: 8
                    readonly property real side: (dot.visible ? dot.width + spacing : 0) + 18 + spacing
                    ProjectMark { id: dot; visible: Backend.project.length > 0; readonly property var only: Backend.project.length ? Backend.chosen[0] : null; readonly property var info: only ? Backend.projectInfo(only.name, only.space) : null; project: Backend.project; space: only ? only.space : Backend.space; size: 22; tint: info ? info.tint : -1; anchors.verticalCenter: parent.verticalCenter }
                    Words { id: title; text: Backend.chosen.length ? Backend.chosenSaid : "All projects"; size: Theme.title - 2; strong: true; width: Math.min(implicitWidth, said.room - titleRow.side) }
                    Icon { name: "down"; size: 18; colour: Theme.soft; bg: Theme.ground; anchors.verticalCenter: parent.verticalCenter }
                }
                Words { objectName: "narrow-figures"; text: bar.figures; Accessible.name: Backend.figuresSaid; size: Theme.small; width: Math.min(implicitWidth, said.room); tone: "faint" }
            }
            TapHandler { id: pickTap; onTapped: Nav.projectSheet = true }
            Tag { name: "ntitle:pick" }
        }

        Item {
            id: sieve
            width: 44
            height: 44
            anchors.right: parent.right
            anchors.rightMargin: 8
            anchors.verticalCenter: parent.verticalCenter
            readonly property bool on: Nav.filtersOn > 0
            Accessible.role: Accessible.Button
            Accessible.name: sieve.on ? "Filters, " + Nav.filtersOn + " on" : "Filters"
            Accessible.onPressAction: Nav.sheet = "filters"
            Rectangle {
                objectName: Theme.shape("pill", height)
                anchors.centerIn: parent
                width: Theme.knob
                height: Theme.knob
                radius: Theme.pill(height)
                color: sieve.on ? Theme.toneGround("accent") : sieveTap.pressed ? Theme.raised : "transparent"
                border.width: 1
                border.color: sieve.on ? Theme.accent : Theme.edge
                Icon { visible: !Backend.mark.length; anchors.centerIn: parent; name: "filters"; size: Theme.centred(18, Theme.knob); colour: sieve.on ? Theme.accent : Theme.soft; bg: Theme.ground }
                Mark { objectName: "ntitle-mark"; visible: Backend.mark.length > 0; anchors.centerIn: parent; value: Backend.mark; size: Theme.centred(18, Theme.knob); ring: Theme.ink }
            }
            Rectangle {
                visible: Nav.filtersOn > 1 || Nav.filtersOn === 1 && !Backend.mark.length
                anchors.right: parent.right
                anchors.top: parent.top
                anchors.rightMargin: 1
                anchors.topMargin: 1
                objectName: "pill"
                height: Math.round(onCount.size * 1.4) + 2
                width: Math.max(height, onCount.implicitWidth + 8)
                radius: Theme.pill(height)
                color: Theme.accent
                Words { id: onCount; anchors.centerIn: parent; text: Nav.filtersOn; size: Theme.glyph(11); strong: true; color: Theme.accentInk; Accessible.ignored: true }
            }
            TapHandler { id: sieveTap; onTapped: Nav.sheet = "filters" }
            Tag { name: "ntitle:filters" }
        }
    }
}
