import QtQuick
import P99

Rectangle {
    id: bar
    readonly property bool shown: Backend.picked.length > 0
    readonly property bool writable: Backend.picked.every(k => Backend.canWrite(Backend.ref(k).space))
    visible: shown && opacity > 0
    opacity: Carry.active ? 0 : 1
    Behavior on opacity { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
    height: shown ? 56 : 0
    objectName: "pill"
    radius: Theme.pill(height)
    color: Theme.ink
    Tag { name: "select-bar" }

    function bulk(sheet) {
        Nav.bulk = true
        Nav.sheet = sheet
    }

    Words { id: count; x: Theme.gapLarge + 8; text: Backend.picked.length + " selected"; color: Theme.ground; strong: true; anchors.verticalCenter: parent.verticalCenter }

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
        Btn { visible: bar.writable; look: "ghost"; fore: Theme.ground; text: "Move to…"; onClicked: bar.bulk("move"); Tag { name: "select:move" } }
        Btn { visible: bar.writable; look: "ghost"; fore: Theme.ground; text: "Assign…"; onClicked: bar.bulk("assign"); Tag { name: "select:assign" } }
        Btn { visible: bar.writable; look: "ghost"; fore: Theme.ground; text: "Due…"; onClicked: bar.bulk("due"); Tag { name: "select:due" } }
        Btn {
            visible: bar.writable
            look: "ghost"
            fore: Theme.ground
            text: "Check"
            mark: "check"
            onClicked: {
                for (const k of Backend.picked)
                    Backend.setMarkOn(k, "check", "")
                Backend.picked = []
            }
            Tag { name: "select:check" }
        }
        Btn { visible: bar.writable; look: "ghost"; fore: Theme.ground; text: "Cross…"; mark: "cross"; onClicked: bar.bulk("cross"); Tag { name: "select:cross" } }
        Btn { look: "ghost"; fore: Theme.ground; text: "Clear"; onClicked: Backend.picked = []; Tag { name: "select:clear" } }
    }
    }
}
