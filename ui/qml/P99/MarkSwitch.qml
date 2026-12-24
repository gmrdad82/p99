import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: sw
    property string value: ""
    property string tag: "mark:"
    property bool editable: true
    property bool allowed: true
    property bool lively: false
    property var seats: [{ id: "check", glyph: "check", name: "Worked" }, { id: "cross", glyph: "cross", name: "Did not work" }, { id: "", glyph: "", name: "No mark" }]
    property real pitch: dot + 2
    readonly property int face: Theme.control
    readonly property int dot: face - 4
    signal chose(string value)
    signal refused(string value)

    implicitWidth: seats.length > 1 ? pitch * (seats.length - 1) + dot + 4 : face
    implicitHeight: Theme.reach(face)
    opacity: editable ? 1 : 0.6

    Rectangle {
        objectName: "pill"
        anchors.centerIn: parent
        width: parent.width
        height: sw.face
        radius: Theme.pill(height)
        color: Theme.raised
        border.width: 1
        border.color: Theme.hairline
    }

    Row {
        anchors.centerIn: parent
        spacing: sw.pitch - sw.dot
        Repeater {
            model: sw.seats
            Rectangle {
                id: seg
                required property var modelData
                readonly property bool on: sw.value === modelData.id && !modelData.act
                readonly property color ink: modelData.id === "check" ? Theme.good : modelData.id === "cross" ? Theme.bad : Theme.soft
                readonly property bool shut: !sw.allowed && modelData.id.length > 0 && !modelData.act && !on
                opacity: shut ? 0.35 : 1
                Accessible.role: modelData.act || sw.lively ? Accessible.Button : Accessible.RadioButton
                Accessible.name: modelData.name
                Accessible.checked: on
                Accessible.onPressAction: if (sw.editable) press()
                function press() {
                    if (shut)
                        sw.refused(modelData.id)
                    else
                        sw.chose(modelData.id)
                }
                ToolTip.visible: hover.hovered && !Theme.touch
                ToolTip.text: shut ? modelData.name + ": move the card to Validating or Done first" : modelData.name
                ToolTip.delay: 400
                objectName: "circle"
                width: sw.dot
                height: sw.dot
                radius: Theme.pill(height)
                color: on ? (modelData.id.length ? Theme.tint(ink, Theme.dark ? 0.3 : 0.18) : Theme.panel) : hover.hovered ? Theme.panel : "transparent"
                border.width: on ? 1 : 0
                border.color: on ? Theme.tint(ink, 0.6) : "transparent"
                Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
                Icon { visible: seg.modelData.glyph.length > 0; anchors.centerIn: parent; name: seg.modelData.glyph; size: 14; colour: seg.on || sw.lively ? seg.ink : Theme.faint }
                Mark { objectName: "mark-ring"; visible: !seg.modelData.glyph.length; anchors.centerIn: parent; value: "none"; size: 12; ring: seg.on ? Theme.ink : Theme.faint }
                HoverHandler { id: hover; enabled: sw.editable; cursorShape: Qt.PointingHandCursor }
                TapHandler { id: tap; enabled: sw.editable; gesturePolicy: TapHandler.WithinBounds; margin: (sw.height - seg.height) / 2; onTapped: seg.press() }
                Tag { name: sw.tag + seg.modelData.id }
            }
        }
    }
}
