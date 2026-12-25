import QtQuick
import P99

Item {
    id: filter
    property string value: ""
    property string tag: "top:mark:"
    property int face: Theme.controlLarge
    readonly property int seat: face - 8
    property int gap: Theme.touch ? 14 : 4
    signal chose(string value)

    implicitWidth: seats.implicitWidth + 4 + gap
    implicitHeight: Theme.reach(face)

    Rectangle {
        objectName: Theme.shape("pill", filter.face)
        anchors.centerIn: parent
        width: parent.width
        height: filter.face
        radius: Theme.corner(Theme.radiusControl, height)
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
            MarkSeat {
                required property var modelData
                mark: modelData.id
                name: modelData.name
                on: filter.value === modelData.id
                side: filter.seat
                around: filter.gap / 2
                tag: filter.tag + modelData.id
                onPressed: filter.chose(on ? "" : modelData.id)
            }
        }
    }
}
