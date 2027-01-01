import QtQuick
import P99

Item {
    id: bar
    readonly property bool shown: Backend.picked.length > 0
    readonly property bool writable: Backend.picked.every(k => Backend.canWrite(Backend.ref(k).space))
    readonly property real wish: count.x + count.implicitWidth + actions.implicitWidth + Theme.gapMedium * 2
    visible: shown && opacity > 0
    opacity: Carry.active || (Nav.cls === "narrow" && Nav.sheet.length > 0) ? 0 : 1
    Behavior on opacity { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
    height: shown ? Theme.fit(56) : 0
    Tag { name: "select-bar" }

    function markAll(value) {
        for (const k of Backend.picked)
            Backend.setMarkOn(k, value, "")
        Backend.picked = []
    }

    function bulk(sheet) {
        Nav.bulk = true
        Nav.sheet = sheet
    }

    MenuPanel {
        objectName: "pill"
        anchors.fill: parent
        radius: Theme.pill(height)
        Tag { name: "select-bar:face" }
    }

    Words { id: count; x: Theme.gapLarge + 8; text: Backend.picked.length + " selected"; color: Theme.ink; strong: true; anchors.verticalCenter: parent.verticalCenter; Tag { name: "select:count" } }

    Flickable {
        flickDeceleration: Theme.flickDeceleration
        maximumFlickVelocity: Theme.flickVelocity
        anchors.left: count.right
        anchors.leftMargin: Theme.gapMedium
        anchors.right: parent.right
        anchors.rightMargin: Theme.gapMedium
        height: parent.height
        contentWidth: actions.width
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        interactive: contentWidth > width
        Row {
        id: actions
        x: Math.max(0, parent.parent.width - width)
        anchors.verticalCenter: parent.verticalCenter
        spacing: 4
        Btn { visible: bar.writable; look: "ghost"; fore: Theme.ink; text: "Move to…"; onClicked: bar.bulk("move"); Tag { name: "select:move" } }
        Btn { visible: bar.writable; look: "ghost"; fore: Theme.ink; text: "Assign…"; onClicked: bar.bulk("assign"); Tag { name: "select:assign" } }
        Btn { visible: bar.writable; look: "ghost"; fore: Theme.ink; text: "Due…"; onClicked: bar.bulk("due"); Tag { name: "select:due" } }
        Btn { objectName: "select-mark"; visible: bar.writable; look: "ghost"; mark: "check"; text: ""; Accessible.name: "Worked"; onClicked: bar.markAll("check"); Tag { name: "select:check" } }
        Btn { objectName: "select-mark"; visible: bar.writable; look: "ghost"; mark: "cross"; text: ""; Accessible.name: "Didn't work"; onClicked: bar.bulk("cross"); Tag { name: "select:cross" } }
        Btn { objectName: "select-mark"; visible: bar.writable; look: "ghost"; mark: "none"; text: ""; Accessible.name: "No mark"; onClicked: bar.markAll(""); Tag { name: "select:unmark" } }
        Btn { visible: bar.writable; look: "ghost"; fore: Theme.ink; text: "Drop…"; onClicked: bar.bulk("drop"); Tag { name: "select:drop" } }
        Btn { look: "ghost"; fore: Theme.ink; text: "Clear"; onClicked: Backend.picked = []; Tag { name: "select:clear" } }
    }
    }
}
