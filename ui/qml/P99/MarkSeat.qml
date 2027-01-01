import QtQuick
import QtQuick.Controls.Basic
import P99

Rectangle {
    id: seat
    property string mark: ""
    property string glyph: ""
    property string name: ""
    property string tip: name
    property string tag: ""
    property bool on: false
    property bool live: true
    property int role: Accessible.Button
    property int side: 26
    property real around: 0
    signal pressed()

    objectName: "mark-seat"
    width: side
    height: side
    radius: Theme.pill(height)
    color: on ? Theme.tint(Theme.accent, Theme.dark ? 0.36 : 0.22) : hover.hovered ? Theme.panel : "transparent"
    Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
    Accessible.role: role
    Accessible.name: name
    Accessible.checkable: mark.length > 0
    Accessible.checked: on
    Accessible.onPressAction: if (live) pressed()
    ToolTip.visible: hover.hovered && !Theme.touch
    ToolTip.text: tip
    ToolTip.delay: 400

    Mark { objectName: "seat-mark"; anchors.centerIn: parent; value: seat.mark; size: Theme.centred(Math.min(18, seat.side - 6), seat.side); ring: seat.on ? Theme.ink : Theme.faint }
    Icon { visible: seat.glyph.length > 0; anchors.centerIn: parent; name: seat.glyph; size: Theme.centred(14, seat.side); colour: Theme.soft }
    HoverHandler { id: hover; enabled: seat.live; cursorShape: Qt.PointingHandCursor }
    TapHandler { enabled: seat.live; gesturePolicy: TapHandler.WithinBounds; margin: seat.around; onTapped: seat.pressed() }
    Tag { name: seat.tag }
}
