import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: grip
    property Reorder reorder: null
    property int index: -1
    property string name: ""
    readonly property bool dragging: reorder !== null && reorder.dragging(index)

    implicitWidth: Theme.touch ? Theme.hit : 28
    implicitHeight: Theme.touch ? Theme.hit : 28
    activeFocusOnTab: visible
    Accessible.role: Accessible.Button
    Accessible.name: "Drag to reorder"
    Accessible.description: reorder ? reorder.describe(index, name, true) : ""
    Keys.onPressed: e => {
        if (!reorder || reorder.press(e, index))
            return
        if (e.modifiers === Qt.NoModifier && (e.key === Qt.Key_Up || e.key === Qt.Key_Down)) {
            e.accepted = true
            reorder.nudge(index, e.key === Qt.Key_Up ? -1 : 1)
        }
    }

    ToolTip.visible: hover.hovered && !grip.dragging
    ToolTip.text: "Drag to reorder"
    ToolTip.delay: 500

    Rectangle {
        anchors.centerIn: parent
        width: 28
        height: 28
        radius: Theme.pill(height)
        color: grip.dragging || hover.hovered ? Theme.raised : "transparent"
        border.width: grip.activeFocus ? 2 : 0
        border.color: Theme.accent
        Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
    }
    Icon { anchors.centerIn: parent; name: "grip"; size: 18; colour: grip.dragging || hover.hovered ? Theme.ink : Theme.faint }

    HoverHandler { id: hover; cursorShape: grip.dragging ? Qt.ClosedHandCursor : Qt.OpenHandCursor }
}
