import QtQuick
import P99

Item {
    property string name: ""
    property string held: ""
    property Item heldBy: null
    visible: false
    readonly property Item host: parent && parent.parent && parent.parent.contentItem === parent ? parent.parent : parent
    function hold() {
        if (held.length)
            Nav.unreg(held, heldBy)
        held = name
        heldBy = host
        if (name.length && host)
            Nav.reg(name, host)
    }
    onNameChanged: if (completed) hold()
    property bool completed: false
    Component.onCompleted: { completed = true; hold() }
    Component.onDestruction: if (held.length) Nav.unreg(held, heldBy)
}
