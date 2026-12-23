import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: filter
    property string value: ""
    readonly property int face: Theme.controlLarge
    readonly property int seat: face - 8
    signal chose(string value)

    implicitWidth: seats.implicitWidth + 8
    implicitHeight: Theme.reach(face)

    Rectangle {
        objectName: "pill"
        anchors.centerIn: parent
        width: parent.width
        height: filter.face
        radius: Theme.pill(height)
        color: Theme.raised
        border.width: 1
        border.color: Theme.hairline
    }

    Row {
        id: seats
        anchors.centerIn: parent
        spacing: 4
        Repeater {
            model: [{ id: "check", name: "Worked" }, { id: "cross", name: "Did not work" }, { id: "none", name: "Unmarked" }]
            Rectangle {
                id: one
                required property var modelData
                readonly property bool on: filter.value === modelData.id
                objectName: "mark-seat"
                width: filter.seat
                height: filter.seat
                radius: Theme.pill(height)
                color: on ? Theme.tint(Theme.accent, Theme.dark ? 0.24 : 0.12) : hover.hovered ? Theme.panel : "transparent"
                border.width: 1
                border.color: on ? Theme.tint(Theme.accent, 0.5) : "transparent"
                Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
                Behavior on border.color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
                Accessible.role: Accessible.Button
                Accessible.name: modelData.name
                Accessible.checkable: true
                Accessible.checked: on
                Accessible.onPressAction: press()
                function press() { filter.chose(on ? "" : modelData.id) }
                ToolTip.visible: hover.hovered && !Theme.touch
                ToolTip.text: modelData.name
                ToolTip.delay: 400
                Mark { objectName: "seat-mark"; anchors.centerIn: parent; value: one.modelData.id; size: 18; ring: one.on ? Theme.ink : Theme.faint }
                HoverHandler { id: hover; cursorShape: Qt.PointingHandCursor }
                TapHandler { gesturePolicy: TapHandler.WithinBounds; margin: 2; onTapped: one.press() }
                Tag { name: "top:mark:" + one.modelData.id }
            }
        }
    }
}
