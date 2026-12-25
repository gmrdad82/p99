import QtQuick
import QtQuick.Controls.Basic
import P99

AbstractButton {
    id: fact
    property bool plain: false
    property bool quiet: false
    property string tip: ""
    property real inner: 0
    readonly property real pad: plain ? 0 : 8
    implicitWidth: plain ? inner : Math.max(Theme.reach(Theme.control), inner + pad * 2)
    implicitHeight: Theme.reach(Theme.control)
    padding: 0
    hoverEnabled: true
    focusPolicy: plain ? Qt.NoFocus : Qt.TabFocus
    Accessible.role: plain ? Accessible.StaticText : Accessible.Button
    Accessible.name: tip
    ToolTip.visible: hovered && tip.length > 0 && !Theme.touch
    ToolTip.delay: 400
    ToolTip.text: tip
    HoverHandler { enabled: !fact.plain; cursorShape: Qt.PointingHandCursor }
    background: Rectangle {
        objectName: "pill"
        visible: !fact.plain
        anchors.centerIn: parent
        width: parent.width
        height: Theme.control
        radius: Theme.corner(Theme.radiusControl, height)
        color: fact.down || fact.hovered ? Theme.lifted : fact.quiet ? "transparent" : Theme.raised
        border.width: 1
        border.color: Theme.hairline
        FocusRing { shown: fact.visualFocus }
        Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
    }
}
