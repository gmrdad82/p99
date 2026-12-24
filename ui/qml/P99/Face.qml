import QtQuick
import QtQuick.Controls.Basic
import P99
import "Agents.js" as Agents

Item {
    id: face
    property alias who: disc.who
    property alias space: disc.space
    property alias url: disc.url
    property alias name: disc.name
    property string person: disc.label
    property real size: 24
    property bool agent: false
    property string via: ""
    property color ground: Theme.panel
    property bool ringed: false
    property real marked: 1
    property string said: agent ? Agents.agentOf(via).name + (person.length ? " for " + person : "") : ""
    property bool hushed: false
    readonly property real unit: size / 28
    readonly property real badge: unit * 17
    readonly property real ring: unit * 2

    width: size
    height: size
    Accessible.role: Accessible.Graphic
    Accessible.name: said
    Accessible.ignored: said.length === 0

    HoverHandler { id: over; enabled: face.said.length > 0 && !face.hushed }
    ToolTip.visible: over.hovered && face.said.length > 0 && !face.hushed
    ToolTip.delay: 400
    ToolTip.text: said

    Rectangle {
        visible: face.ringed
        anchors.centerIn: parent
        width: face.size + face.ring * 2
        height: width
        radius: width / 2
        color: face.ground
    }

    Avatar { id: disc; size: face.size }

    Loader {
        objectName: "face-badge"
        active: face.agent
        visible: face.agent
        opacity: face.marked
        x: face.size + face.unit * 5 - width
        y: face.size + face.unit * 4 - height
        width: face.badge
        height: face.badge
        sourceComponent: seat
    }

    Component {
        id: seat
        Item {
            Rectangle {
                anchors.centerIn: parent
                width: face.badge + face.ring * 2
                height: width
                radius: width / 2
                color: face.ground
            }
            Rectangle {
                anchors.fill: parent
                radius: width / 2
                color: Theme.badge
            }
            Spark {
                anchors.centerIn: parent
                size: face.badge * 12 / 17
                via: face.via
                person: face.person
                hushed: true
                ink: Theme.badgeInk
            }
        }
    }
}
