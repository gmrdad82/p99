import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import P99

Item {
    id: bar
    property bool compact: false
    readonly property bool wide: Nav.cls === "wide"
    readonly property bool roomy: wide && width >= 1560
    readonly property bool whole: Nav.view === "agents"
    readonly property bool onBoard: Nav.view === "board"
    readonly property bool headed: !compact && (onBoard || Nav.view === "waiting")
    readonly property bool listed: headed && onBoard && wide && !Backend.railFolded
    readonly property bool within: listed && Backend.chosen.length > 0
    readonly property var only: Backend.project.length ? Backend.chosen[0] : null
    readonly property bool parked: only !== null && Backend.isArchived(only.name, only.space)
    readonly property var kindOptions: [{ id: "", name: "All kinds" }].concat(Theme.kinds.map(k => ({ id: k, name: Theme.kindName(k) })))
    readonly property string viewName: Nav.view === "waiting" ? "Waiting on you" : Nav.view === "me" ? "Settings" : Nav.view === "newspace" ? "New space" : Nav.view === "agents" ? "What your agents did" : Nav.view === "licences" ? "Licences" : Nav.view === "search" ? "Search" : "Board"
    readonly property string title: !onBoard ? viewName : Backend.chosen.length ? Backend.chosenSaid : Backend.allSpaces ? "All spaces" : "All projects"
    readonly property string spaceName: Backend.allSpaces ? "All spaces" : Backend.spaceInfo(Backend.space) ? Backend.spaceInfo(Backend.space).name : ""
    readonly property int slim: wide ? Theme.fit(56) : compact ? Theme.fit(60) : Theme.fit(56)
    readonly property int edge: wide ? 22 : Theme.gapLarge
    readonly property real inner: width - edge - Theme.gapLarge
    readonly property real beside: compactSieve.implicitWidth + sync.implicitWidth + add.implicitWidth + (pill.visible ? pill.implicitWidth + line.spacing : 0) + line.spacing * 5
    readonly property bool tight: onBoard && cramped
    readonly property bool cramped: compact && inner < beside + find.Layout.minimumWidth + Theme.span(120)
    implicitHeight: slim + (headed ? heading.height : 0)

    function sought(words) {
        const here = Nav.view === "search"
        if (here && !words.length && !cramped)
            return Nav.leaveSearch()
        if (!here && words.trim().length < Backend.fewestSought)
            return
        Backend.searchTyped(words)
        Nav.view = "search"
    }

    function trimmed(line) {
        return !Backend.allSpaces && spaceName.length && line.indexOf(spaceName + " · ") === 0 ? line.slice(spaceName.length + 3) : line
    }

    component ProjectDot: ProjectMark {
        readonly property var info: bar.only ? Backend.projectInfo(bar.only.name, bar.only.space) : null
        project: Backend.project
        space: bar.only ? bar.only.space : Backend.space
        tint: info ? info.tint : -1
        anchors.verticalCenter: parent ? parent.verticalCenter : undefined
    }

    component Title: Item {
        id: named
        property int size: Theme.large
        property real room: 260
        readonly property bool picks: bar.onBoard
        implicitWidth: titleRow.implicitWidth
        implicitHeight: titleRow.implicitHeight
        Accessible.role: picks ? Accessible.Button : Accessible.StaticText
        Accessible.name: bar.title
        Accessible.description: picks ? "Choose a project" : ""
        Accessible.onPressAction: if (picks) Nav.projectSheet = true
        Rectangle {
            visible: named.picks
            anchors.fill: parent
            anchors.margins: -4
            anchors.leftMargin: -8
            anchors.rightMargin: -8
            radius: Theme.radiusControl
            color: titleHover.hovered ? Theme.tint(Theme.raised, 0.6) : "transparent"
            Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
        }
        Row {
            id: titleRow
            anchors.verticalCenter: parent.verticalCenter
            spacing: 8
            ProjectDot { visible: bar.onBoard && bar.only !== null }
            SparkWords {
                width: bar.whole ? implicitWidth : Math.min(implicitWidth, Math.max(40, named.room - (named.picks ? 28 : 0)))
                said: bar.title
                spark: false
                size: named.size
                strong: true
                Tag { name: "top:title" }
            }
            Icon { visible: named.picks; name: "down"; size: 18; colour: Theme.soft; anchors.verticalCenter: parent.verticalCenter }
            Pill { visible: bar.onBoard && bar.parked; text: "Archived"; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
        }
        HoverHandler { id: titleHover; enabled: named.picks; cursorShape: Qt.PointingHandCursor }
        TapHandler { enabled: named.picks; margin: Theme.touch ? Math.max(0, (Theme.hit - named.height) / 2) : 4; onTapped: Nav.projectSheet = true }
        Tag { name: named.picks ? "top:pick" : "" }
    }

    component Sieve: Row {
        id: sieve
        property bool chips: false
        property real box: 140
        spacing: Theme.gapMedium
        Row {
            visible: sieve.chips
            spacing: 4
            anchors.verticalCenter: parent.verticalCenter
            Repeater {
                model: bar.kindOptions
                Chip {
                    required property var modelData
                    text: modelData.id === "" ? "All" : modelData.name
                    kind: modelData.id
                    selected: Backend.kind === modelData.id
                    onClicked: Backend.setKind(modelData.id)
                }
            }
        }
        Combo {
            visible: !sieve.chips
            width: sieve.box
            anchors.verticalCenter: parent.verticalCenter
            model: bar.kindOptions
            textRole: "name"
            currentIndex: Math.max(0, bar.kindOptions.findIndex(k => k.id === Backend.kind))
            kinds: true
            face: Theme.controlLarge
            Tag { name: "top:kinds" }
            onActivated: i => Backend.setKind(bar.kindOptions[i].id)
        }
        MarkFilter {
            value: Backend.mark
            anchors.verticalCenter: parent.verticalCenter
            onChose: value => Backend.setMark(value)
            Tag { name: "top:mark" }
        }
        Btn {
            visible: Nav.filtersOn > 0
            anchors.verticalCenter: parent.verticalCenter
            look: "ghost"
            glyph: "close"
            text: ""
            Accessible.name: "Clear " + (Nav.filtersOn === 1 ? "the filter" : "all " + Nav.filtersOn + " filters")
            ToolTip.visible: hovered
            ToolTip.text: Accessible.name
            ToolTip.delay: 500
            onClicked: Nav.clearFilters()
            Tag { name: "top:clear" }
        }
    }

    Rectangle { y: bar.slim - 1; width: parent.width; height: 1; color: Theme.hairline; visible: !bar.compact }

    RowLayout {
        id: line
        width: bar.inner
        x: bar.edge
        height: bar.slim
        spacing: bar.compact ? Theme.gap : Theme.gapMedium

        Title {
            visible: !bar.headed
            Layout.maximumWidth: bar.whole ? -1 : room
            Layout.minimumWidth: bar.whole ? implicitWidth : -1
            room: bar.compact && bar.onBoard ? Math.max(60, Math.min(260, bar.inner - bar.beside - (bar.tight ? Theme.tap : find.Layout.minimumWidth))) : bar.wide ? 260 : 200
            size: Theme.large - 2
        }

        Row {
            visible: bar.headed
            spacing: 10
            SpaceStrip { id: strip; visible: bar.onBoard; room: bar.inner * (bar.within ? 0.2 : 0.3); anchors.verticalCenter: parent.verticalCenter }
            Item { visible: bar.within; width: 4; height: 1 }
            ProjectDot { visible: bar.within && bar.only !== null }
            Words { visible: bar.within || !bar.onBoard; anchors.verticalCenter: parent.verticalCenter; text: bar.within ? bar.title : bar.viewName; size: Theme.controlText + 1; strong: true; width: Math.min(implicitWidth, bar.wide ? Theme.span(320) : implicitWidth); Tag { name: "top:crumb" } }
            Pill { visible: bar.within && bar.parked; text: "Archived"; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
        }

        Sieve { id: compactSieve; visible: bar.compact && bar.onBoard; box: Theme.span(112) }

        Item { Layout.fillWidth: true; Layout.horizontalStretchFactor: 1 }

        SamplePill { id: pill; Layout.alignment: Qt.AlignVCenter }

        SyncDot { id: sync }

        Btn {
            visible: bar.tight
            glyph: "search"
            text: ""
            Accessible.name: "Search"
            Layout.preferredWidth: Theme.tap
            onClicked: {
                Nav.go("search")
                find.forceActiveFocus()
            }
            Tag { name: "top:seek" }
        }

        Field {
            id: find
            visible: !bar.tight
            Layout.fillWidth: true
            Layout.preferredWidth: 200
            Layout.maximumWidth: bar.wide ? 300 : 340
            Layout.horizontalStretchFactor: 1000
            Layout.minimumWidth: bar.compact ? 110 : 140
            glyph: "search"
            placeholderText: width < 170 ? "Search" : "Search cards"
            text: Nav.view === "search" ? Backend.query : ""
            onTextEdited: bar.sought(text)
            Tag { name: "top:search" }
            Keys.onEscapePressed: e => {
                focus = false
                e.accepted = Nav.view !== "search" && !Nav.openKey.length
            }
            Rectangle {
                visible: !Theme.touch && !find.activeFocus && !find.text.length && find.width >= 190
                anchors.right: parent.right
                anchors.rightMargin: 8
                anchors.verticalCenter: parent.verticalCenter
                width: height
                height: slash.implicitHeight + 4
                radius: Theme.radiusSmall
                color: Theme.raised
                border.width: 1
                border.color: Theme.hairline
                Words { id: slash; anchors.centerIn: parent; text: "/"; size: Theme.small; tone: "faint"; Accessible.ignored: true }
            }
        }

        Btn {
            id: add
            visible: Backend.canWrite()
            look: "primary"
            glyph: "plus"
            text: bar.wide ? "New card" : ""
            Accessible.name: "New card"
            Layout.preferredWidth: bar.wide ? -1 : Theme.tap
            Layout.minimumWidth: bar.wide ? implicitWidth : Theme.tap
            onClicked: Nav.composing = true
            Tag { name: "top:new" }
        }
    }

    Item {
        id: heading
        visible: bar.headed
        x: bar.edge
        y: bar.slim
        width: parent.width - bar.edge - Theme.gapLarge
        height: Math.max(Theme.fit(bar.listed ? 56 : 68), said.height + Theme.gapLarge)

        Column {
            id: said
            readonly property bool alone: bar.listed || !bar.onBoard
            anchors.verticalCenter: parent.verticalCenter
            anchors.verticalCenterOffset: 2
            Title { visible: bar.onBoard && !bar.listed; room: Math.max(90, heading.width - (tools.visible ? tools.width + Theme.gapLarge : 0)); size: bar.wide ? Theme.title - 2 : Theme.large }
            Words {
                width: Math.min(implicitWidth, heading.width - (tools.visible ? tools.width + Theme.gapLarge : 0))
                visible: text.length > 0 && (bar.onBoard || Backend.waiting.count > 0)
                text: bar.onBoard ? bar.trimmed(Backend.figuresLine) : Backend.waitingLine
                Accessible.name: bar.onBoard ? Backend.figuresSaid : Backend.waitingLine
                Tag { name: "top:figures" }
                size: said.alone ? Theme.title - 2 : Theme.small + 1
                strong: said.alone
                tone: said.alone ? "ink" : "faint"
            }
        }

        Row {
            id: tools
            visible: bar.onBoard
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            spacing: Theme.gapMedium
            Crowd { anchors.verticalCenter: parent.verticalCenter; visible: heading.width >= Theme.span(720) && !empty }
            Sieve { chips: bar.roomy; box: Math.max(Theme.span(120), 140) }
        }
    }
}
