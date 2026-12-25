import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: crowd
    readonly property int face: 28
    readonly property int step: Theme.touch ? 20 : 23
    readonly property int most: Theme.touch ? 4 : 5
    readonly property var all: {
        Backend.peopleRev
        const seen = {}
        const out = []
        const lists = Backend.allSpaces ? Object.values(Backend.peopleBySpace) : [Backend.peopleBySpace[Backend.space] || []]
        for (const list of lists)
            for (const p of list)
                if (!seen[p.username]) {
                    seen[p.username] = true
                    out.push(p)
                }
        const at = out.findIndex(p => p.username === Backend.assignee)
        return at >= most ? [out[at]].concat(out.filter((p, i) => i !== at)) : out
    }
    readonly property bool empty: all.length < 2
    readonly property var shown: all.slice(0, most)
    readonly property int more: all.length - shown.length
    implicitWidth: face + step * (shown.length - 1) + (more > 0 ? step + rest.width - face : 0)
    implicitHeight: Theme.reach(face)
    Accessible.role: Accessible.Grouping
    Accessible.name: "People"

    function list() {
        Nav.sheetFrom = crowd
        Nav.sheetFromFor = "filters"
        Nav.sheet = "filters"
    }

    Repeater {
        model: crowd.shown
        Item {
            id: one
            required property var modelData
            required property int index
            readonly property bool on: Backend.assignee === modelData.username
            function press() { Backend.setAssignee(on ? "" : modelData.username) }
            x: index * crowd.step
            z: on || over.hovered || activeFocus ? 20 : 10 - index
            width: crowd.face
            height: crowd.face
            anchors.verticalCenter: parent.verticalCenter
            activeFocusOnTab: !Theme.touch
            Accessible.role: Accessible.CheckBox
            Accessible.name: "Cards of " + modelData.name
            Accessible.checked: on
            Accessible.onPressAction: press()
            Keys.onPressed: e => {
                if (e.key === Qt.Key_Space || e.key === Qt.Key_Return || e.key === Qt.Key_Enter) {
                    e.accepted = true
                    one.press()
                }
            }
            ToolTip.visible: over.hovered
            ToolTip.text: modelData.name + (one.on ? " · show everyone" : "")
            ToolTip.delay: 300
            Rectangle {
                anchors.fill: parent
                anchors.margins: -2
                radius: width / 2
                color: one.on ? Theme.accent : Theme.ground
                FocusRing { shown: one.activeFocus; gap: 0 }
            }
            Avatar { anchors.centerIn: parent; size: one.on ? crowd.face - 3 : crowd.face - 1; url: one.modelData.avatar; name: one.modelData.name }
            HoverHandler { id: over; enabled: !Theme.touch; cursorShape: Qt.PointingHandCursor }
            TapHandler { enabled: !Theme.touch; onTapped: one.press() }
            Tag { name: "top:person:" + one.modelData.username }
        }
    }

    Rectangle {
        id: rest
        visible: crowd.more > 0
        x: crowd.shown.length * crowd.step + 2
        z: 1
        width: Math.max(crowd.face, restWords.implicitWidth + 12)
        height: crowd.face
        radius: height / 2
        anchors.verticalCenter: parent.verticalCenter
        color: Theme.raised
        Accessible.role: Accessible.Button
        Accessible.name: crowd.more + " more people"
        Accessible.onPressAction: crowd.list()
        Words { id: restWords; anchors.centerIn: parent; text: "+" + crowd.more; size: Theme.small - 1; strong: true; tone: "soft" }
        HoverHandler { enabled: !Theme.touch; cursorShape: Qt.PointingHandCursor }
        TapHandler { enabled: !Theme.touch; onTapped: crowd.list() }
        Tag { name: "top:people" }
    }

    TapHandler { enabled: Theme.touch; onTapped: crowd.list() }
    Tag { name: "top:crowd" }
}
