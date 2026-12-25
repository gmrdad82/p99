import QtQuick
import P99

Item {
    id: sw
    property string value: ""
    property string tag: "mark:"
    property bool editable: true
    property bool allowed: true
    property bool lively: false
    property var seats: [{ id: "check", name: "Worked" }, { id: "cross", name: "Did not work" }, { id: "", name: "No mark" }]
    property real pitch: dot + 2
    readonly property int face: Theme.knob
    readonly property int dot: face - 4
    signal chose(string value)
    signal refused(string value)

    implicitWidth: seats.length > 1 ? pitch * (seats.length - 1) + dot + 4 : face
    implicitHeight: Theme.reach(face)

    Rectangle {
        objectName: "pill"
        anchors.centerIn: parent
        width: parent.width
        height: sw.face
        radius: Theme.corner(Theme.radiusControl, height)
        color: Theme.raised
        border.width: 1
        border.color: Theme.hairline
    }

    Row {
        anchors.centerIn: parent
        spacing: sw.pitch - sw.dot
        Repeater {
            model: sw.seats
            MarkSeat {
                required property var modelData
                readonly property bool shut: !sw.allowed && modelData.id.length > 0 && !modelData.act
                mark: modelData.act ? "" : modelData.id.length ? modelData.id : "none"
                glyph: modelData.act ? modelData.glyph : ""
                name: modelData.name
                tip: shut && !on ? modelData.name + ": move the card to Validating or Done first" : modelData.name
                on: !modelData.act && !sw.lively && sw.value === modelData.id
                live: sw.editable
                role: modelData.act || sw.lively ? Accessible.Button : Accessible.RadioButton
                side: sw.dot
                around: (sw.height - height) / 2
                tag: sw.tag + modelData.id
                onPressed: shut && !on ? sw.refused(modelData.id) : sw.chose(modelData.id)
            }
        }
    }
}
