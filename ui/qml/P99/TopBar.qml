import QtQuick
import QtQuick.Layouts
import P99

Item {
    id: bar
    readonly property bool wide: Nav.cls === "wide"
    readonly property bool roomy: wide && width >= 1560
    readonly property bool tight: wide && width < 940
    readonly property var kindOptions: [{ id: "", name: "All kinds" }].concat(Theme.kinds.map(k => ({ id: k, name: Theme.kindName(k) })))
    readonly property var markOptions: [{ id: "", name: "Any mark" }, { id: "check", name: "", aria: "Worked" }, { id: "cross", name: "", aria: "Did not work" }, { id: "none", name: "No mark" }]
    readonly property var info: Backend.projectInfo(Backend.project)
    implicitHeight: wide ? 68 : 60

    Rectangle { anchors.bottom: parent.bottom; width: parent.width; height: 1; color: Theme.hairline; visible: bar.wide }

    RowLayout {
        anchors.fill: parent
        anchors.leftMargin: Theme.gapLarge + (bar.wide ? 4 : 0)
        anchors.rightMargin: Theme.gapLarge
        spacing: Theme.gapMedium

        Column {
            Layout.maximumWidth: bar.wide ? 260 : 200
            Row {
                spacing: 8
                SparkWords {
                    width: Math.min(implicitWidth, bar.wide ? 230 : 180)
                    said: Nav.view === "waiting" ? "Waiting on you" : Nav.view === "me" ? "Settings" : Nav.view === "newspace" ? "New space" : Nav.view === "claude" ? "What Claude did" : Nav.view === "licences" ? "Licences" : Nav.view === "search" ? "Search" : Backend.allSpaces ? "All spaces" : Backend.project.length ? Backend.project : "All projects"
                    spark: Nav.view === "claude"
                    Tag { name: "top:title" }
                    size: bar.wide ? Theme.large : Theme.large - 2
                    strong: true
                }
                Pill { visible: Nav.view === "board" && Backend.isArchived(Backend.project); text: "Archived"; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
            }
            Words {
                width: Math.min(implicitWidth, 260)
                visible: bar.wide && (Nav.view !== "waiting" || Backend.waiting.count > 0)
                text: Nav.view === "waiting" ? Backend.waitingLine : Backend.figuresLine
                Accessible.name: Nav.view === "waiting" ? Backend.waitingLine : Backend.figuresSaid
                Tag { name: "top:figures" }
                size: Theme.small
                tone: "faint"
            }
        }

        Field {
            Layout.fillWidth: true
            Layout.preferredWidth: bar.wide ? 140 : 260
            Layout.maximumWidth: bar.wide ? 300 : -1
            Layout.horizontalStretchFactor: 1000
            Layout.minimumWidth: 140
            glyph: "search"
            placeholderText: "Search cards"
            text: Nav.view === "search" ? Backend.query : ""
            onTextEdited: { Backend.search(text); if (text.length) Nav.view = "search" }
            Tag { name: "top:search" }
            Keys.onEscapePressed: e => {
                focus = false
                e.accepted = Nav.view !== "search" && !Nav.openKey.length
            }
        }

        Row {
            visible: bar.roomy && Nav.view === "board"
            spacing: 4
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
            visible: !bar.roomy && Nav.view === "board"
            Layout.preferredWidth: bar.tight ? 108 : 140
            model: bar.kindOptions
            textRole: "name"
            currentIndex: Math.max(0, bar.kindOptions.findIndex(k => k.id === Backend.kind))
            kinds: true
            face: Theme.controlLarge
            Tag { name: "top:kinds" }
            onActivated: i => Backend.setKind(bar.kindOptions[i].id)
        }

        Combo {
            visible: Nav.view === "board"
            Layout.preferredWidth: bar.tight ? 108 : 132
            model: bar.markOptions
            textRole: "name"
            currentIndex: Math.max(0, bar.markOptions.findIndex(k => k.id === Backend.mark))
            marks: true
            face: Theme.controlLarge
            onActivated: i => Backend.setMark(bar.markOptions[i].id)
            Tag { name: "top:mark" }
        }

        Item { Layout.fillWidth: bar.wide; Layout.horizontalStretchFactor: 1 }

        SamplePill { Layout.alignment: Qt.AlignVCenter }

        SyncDot { }

        Btn {
            visible: Backend.canWrite()
            look: "primary"
            glyph: "plus"
            text: bar.wide ? "New card" : ""
            Layout.preferredWidth: bar.wide ? -1 : Theme.tap
            Layout.minimumWidth: bar.wide ? implicitWidth : Theme.tap
            onClicked: Nav.composing = true
            Tag { name: "top:new" }
        }
    }
}
