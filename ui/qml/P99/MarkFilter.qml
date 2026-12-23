import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: filter
    property string value: ""
    readonly property int face: Theme.controlLarge
    readonly property int seat: face - 8
    readonly property int gap: Theme.touch ? 14 : 4
    signal chose(string value)

    implicitWidth: seats.implicitWidth + 4 + gap
    implicitHeight: Theme.reach(face)

    Rectangle {
        objectName: Theme.shape("pill", filter.face)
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
        spacing: filter.gap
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
                color: on ? Theme.tint(Theme.accent, Theme.dark ? 0.36 : 0.22) : hover.hovered ? Theme.panel : "transparent"
                Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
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
                TapHandler { gesturePolicy: TapHandler.WithinBounds; margin: filter.gap / 2; onTapped: one.press() }
                Tag { name: "top:mark:" + one.modelData.id }
            }
        }
    }
}
