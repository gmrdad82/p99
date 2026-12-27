import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import P99

Rectangle {
    id: form
    property bool full: false
    property string kind: "bug"
    property var place: null
    property string assignee: ""
    property var files: []
    property string error: ""
    readonly property var choices: Backend.allProjects
    readonly property var chosen: choices[where] || null
    readonly property int where: place ? choices.findIndex(p => p.space === place.space && p.name === place.name) : -1
    readonly property var people: chosen ? Backend.peopleMatching("", chosen.space, chosen.name) : []

    color: Theme.panel
    radius: full ? 0 : Theme.radiusLarge
    border.width: full ? 0 : 1
    border.color: Theme.hairline
    implicitHeight: head.height + fields.implicitHeight + foot.height + Theme.gapWide

    function reset() {
        Nav.newTitle = ""
        details.text = ""
        due.text = ""
        assignee = ""
        files = []
        error = ""
        place = null
        settlePlace()
    }

    function settlePlace() {
        if (place || !choices.length)
            return
        const first = Backend.chosen[0] || null
        const p = choices[Math.max(0, choices.findIndex(p => p.space === (first ? first.space : Backend.space) && (!first || p.name === first.name)))]
        place = { space: p.space, name: p.name }
    }

    onChoicesChanged: settlePlace()
    onPeopleChanged: if (assignee.length && people.length && !people.some(p => p.username === assignee)) assignee = ""

    function create() {
        if (!chosen) {
            error = "Pick a project."
            return
        }
        if (!Nav.newTitle.trim().length) {
            error = "A card needs a title."
            return
        }
        if (due.text.trim().length && !/^\d{4}-\d{2}-\d{2}$/.test(due.text.trim())) {
            error = "A due day looks like 2026-12-24."
            return
        }
        Backend.newCard({ space: chosen.space, project: chosen.name, kind: kind, title: Nav.newTitle.trim(), body: details.text, assignee: assignee, due: due.text.trim(), files: files.map(f => f.path) }, r => {
            Nav.composing = false
            if (r.space === Backend.space) {
                Nav.lane = 0
                if (Nav.cls === "narrow")
                    Nav.page = 0
            }
        })
    }

    Connections {
        target: Nav
        function onComposingChanged() { if (Nav.composing && !Nav.touring) form.reset() }
    }

    Connections {
        target: Drafts
        function onEmptied() { form.kind = "bug"; form.reset() }
    }

    Component.onCompleted: if (Nav.composing && !Nav.touring) form.reset()

    Item {
        id: head
        y: form.full ? Nav.safeTop : 0
        width: parent.width
        height: Theme.fit(60)
        Btn { id: cancel; visible: form.full; look: "ghost"; text: "Cancel"; x: 4; anchors.verticalCenter: parent.verticalCenter; onClicked: Nav.composing = false; Tag { name: "new:cancel" } }
        Words {
            x: form.full ? (parent.width - width) / 2 : Theme.gapWide
            anchors.verticalCenter: parent.verticalCenter
            width: Math.min(implicitWidth, form.full ? parent.width - (cancel.width + 12) * 2 : parent.width - 80)
            text: "New card"
            fontSizeMode: Text.HorizontalFit
            minimumPixelSize: Math.min(size, 12)
            size: Theme.large - (form.full ? 3 : 0)
            strong: true
        }
        Btn { visible: !form.full; look: "ghost"; glyph: "close"; text: ""; anchors.right: parent.right; anchors.rightMargin: 10; anchors.verticalCenter: parent.verticalCenter; onClicked: Nav.composing = false }
        Rectangle { anchors.bottom: parent.bottom; width: parent.width; height: 1; color: Theme.hairline }
    }

    Flickable {
        id: page
        anchors.top: head.bottom
        anchors.bottom: foot.top
        width: parent.width
        contentHeight: fields.height + Theme.gapLarge + Theme.gap
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        flickDeceleration: Theme.flickDeceleration
        maximumFlickVelocity: Theme.flickVelocity
        ScrollBar.vertical: Bar {}

        ColumnLayout {
            id: fields
            x: form.full ? Theme.gapLarge : Theme.gapWide
            y: Theme.gapLarge
            width: page.width - x * 2
            spacing: Theme.gap

            Words { text: "Kind"; tone: "faint"; size: Theme.small + 1 }
            Flow {
                Layout.fillWidth: true
                spacing: 6
                Repeater {
                    model: Theme.kinds
                    Chip { required property var modelData; text: Theme.kindName(modelData); kind: modelData; selected: form.kind === modelData; onClicked: form.kind = modelData; Tag { name: "new:kind:" + modelData } }
                }
            }

            Words { text: "Project"; tone: "faint"; size: Theme.small + 1; Layout.topMargin: 6 }
            Combo {
                Layout.fillWidth: true
                model: form.choices.map(p => p.name)
                squareDots: true
                dots: Backend.spaces.count > 1 ? form.choices.map(p => Theme.spaceAccent(Backend.spaceTint(p.space))) : []
                at: form.where
                onActivated: i => form.place = { space: form.choices[i].space, name: form.choices[i].name }
                Tag { name: "new:project" }
            }

            Words { text: "Title"; tone: "faint"; size: Theme.small + 1; Layout.topMargin: 6 }
            Field { Layout.fillWidth: true; text: Nav.newTitle; onTextEdited: Nav.newTitle = text; placeholderText: "What is wrong, or what is wanted"; Tag { name: "new:title" } }

            Words { text: "Details"; tone: "faint"; size: Theme.small + 1; Layout.topMargin: 6 }
            Area {
                id: details
                Layout.fillWidth: true
                Layout.preferredHeight: Theme.fit(120, 3)
                placeholderText: "What happened, and what done means. Markdown works."
                sends: createButton
                verb: "create"
                Tag { name: "new:details" }
            }

            GridLayout {
                Layout.fillWidth: true
                Layout.topMargin: 6
                columns: 2
                columnSpacing: Theme.gapMedium
                rowSpacing: Theme.gap
                Words { text: "Assignee"; tone: "faint"; size: Theme.small + 1 }
                Words { text: "Due day"; tone: "faint"; size: Theme.small + 1 }
                Combo {
                    Layout.fillWidth: true
                    model: ["No one"].concat(form.people.map(p => p.username))
                    at: Math.max(0, form.people.findIndex(p => p.username === form.assignee) + 1)
                    onActivated: i => form.assignee = i === 0 ? "" : form.people[i - 1].username
                    Tag { name: "new:assignee" }
                }
                Field { id: due; Layout.fillWidth: true; placeholderText: "YYYY-MM-DD"; inputMethodHints: Qt.ImhDate; Tag { name: "new:due" } }
            }

            FilesHead {
                Layout.fillWidth: true
                Layout.topMargin: Theme.gapMedium
                count: form.files.length
                writable: true
                tag: "new:attach"
                onAttached: picker.open()
            }
            FilePreviews {
                objectName: "new-files"
                Layout.fillWidth: true
                Layout.preferredHeight: implicitHeight
                pending: true
                files: form.files
                onRemoved: file => form.files = form.files.filter(f => f.id !== file.id)
            }

            Words { visible: form.error.length > 0; text: form.error; tone: "bad"; Layout.fillWidth: true; wrapMode: Text.WordWrap }
        }
    }

    FilePicker {
        id: picker
        onAccepted: form.files = Nav.withFiles(form.files, selectedFiles)
    }

    Item {
        id: foot
        anchors.bottom: parent.bottom
        anchors.bottomMargin: form.full ? Nav.lift : 0
        width: parent.width
        height: Theme.fit(76)
        Rectangle { width: parent.width; height: 1; color: Theme.hairline }
        Row {
            anchors.right: parent.right
            anchors.rightMargin: form.full ? Theme.gapLarge : Theme.gapWide
            anchors.verticalCenter: parent.verticalCenter
            spacing: Theme.gap
            Btn { visible: !form.full; look: "ghost"; face: Theme.controlLarge; text: "Cancel"; onClicked: Nav.composing = false; Tag { name: "new:cancel" } }
            Btn { id: createButton; look: "primary"; text: "Create card"; width: form.full ? form.width - Theme.gapLarge * 2 : implicitWidth; onClicked: form.create(); Tag { name: "new:create" } }
        }
    }
}
