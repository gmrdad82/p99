import QtQuick
import QtQuick.Controls.Basic
import P99

Button {
    id: b
    property string look: "plain"
    property string glyph: ""
    property string mark: ""
    property string via: ""
    property bool round: false
    readonly property bool circle: round || !text.length
    property int face: (look === "primary" || look === "danger") && !circle ? Theme.controlLarge : circle ? Theme.knob : Theme.control

    property int drawn: face > (circle ? Theme.knob : Theme.control) + 2 ? 18 : 16
    property bool busy: false
    readonly property bool waiting: work.waiting
    readonly property bool showing: work.showing

    function track(id) {
        return work.track(id)
    }

    function press() {
        if (enabled && visible && !waiting)
            clicked()
    }

    Busy { id: work; mark: b; busy: b.busy }

    implicitHeight: Theme.reach(face)
    implicitWidth: circle ? Theme.reach(face) : Math.max(implicitHeight, row.implicitWidth + leftPadding + rightPadding)
    leftPadding: circle ? 0 : Math.round(face * 0.43)
    rightPadding: circle ? 0 : Math.round(face * 0.43)
    focusPolicy: Qt.TabFocus
    hoverEnabled: true
    Accessible.description: waiting ? "Working" : ""

    property color fore: look === "primary" ? Theme.accentInk : look === "danger" ? Theme.dangerInk : look === "ghost" ? Theme.soft : look === "quiet" ? Theme.faint : Theme.ink

    Keys.onPressed: event => { event.accepted = b.waiting && event.key !== Qt.Key_Escape && event.key !== Qt.Key_Back }
    Keys.onReleased: event => { if (b.waiting) event.accepted = true }

    contentItem: Item {
        implicitWidth: row.implicitWidth
        implicitHeight: row.implicitHeight
        Row {
            id: row
            anchors.centerIn: parent
            spacing: 6
            Mark { objectName: "btn-mark"; value: b.mark; size: b.circle ? Theme.centred(Theme.glyph(18), b.face) : Theme.glyph(18); anchors.verticalCenter: parent.verticalCenter }
            Icon { visible: b.glyph.length > 0; name: b.glyph; colour: b.fore; size: b.circle ? Theme.centred(Theme.glyph(b.drawn), b.face) : Theme.glyph(b.drawn); opacity: b.showing ? work.breath : 1; anchors.verticalCenter: parent.verticalCenter }
            Item {
                visible: b.text.length > 0
                implicitWidth: label.implicitWidth
                implicitHeight: label.implicitHeight
                anchors.verticalCenter: parent.verticalCenter
                Words { id: label; text: b.text; color: b.fore; strong: b.look !== "quiet"; size: b.look === "quiet" ? Theme.small + 1 : b.face > Theme.control + 2 ? Theme.body : Theme.controlText; opacity: b.showing ? 0 : 1 }
                Shimmer {
                    objectName: "btn-busy"
                    visible: b.showing
                    anchors.fill: parent
                    text: b.text
                    size: label.size
                    strong: label.strong
                    colour: b.fore
                    low: 0.45
                    period: 1200
                    offset: 0
                }
                Rectangle {
                    objectName: "btn-bar"
                    visible: b.showing
                    width: Math.max(10, Math.round(label.width * 0.3))
                    height: 2
                    radius: Theme.pill(height)
                    y: label.height + 2
                    x: (label.width - width) * work.sweep
                    color: b.fore
                    opacity: 0.85
                }
            }
            Loader {
                active: b.via.length > 0
                visible: active
                anchors.verticalCenter: parent.verticalCenter
                sourceComponent: Rectangle {
                    width: Theme.glyph(18)
                    height: width
                    radius: Theme.pill(width)
                    color: b.look === "primary" ? Theme.panel : "transparent"
                    Spark { objectName: "btn-agent"; anchors.centerIn: parent; via: b.via; ink: Theme.ink; hushed: true; size: Theme.glyph(14) }
                }
            }
        }
    }

    background: Rectangle {
        objectName: Theme.shape(b.round ? "circle" : "pill", b.face)
        anchors.centerIn: parent
        width: b.circle ? b.face : parent.width
        height: b.face
        radius: Theme.pill(height)
        color: b.look === "primary" ? (b.down ? Theme.accentPress : b.hovered && !b.waiting ? Theme.accentHover : Theme.accent)
             : b.look === "danger" ? (b.down || b.hovered && !b.waiting ? Theme.dangerPress : Theme.danger)
             : b.look === "plain" ? (b.down || b.hovered && !b.waiting ? Theme.lifted : Theme.raised)
             : (b.down ? Theme.raised : b.hovered && !b.waiting ? Theme.tint(Theme.raised, 0.7) : "transparent")
        border.width: b.look === "plain" ? 1 : 0
        border.color: Theme.hairline
        FocusRing { shown: b.visualFocus }
        Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
    }

    Loader {
        anchors.fill: parent
        z: 100
        active: b.waiting
        sourceComponent: MouseArea {
            objectName: "btn-hold"
            hoverEnabled: true
            acceptedButtons: Qt.AllButtons
            cursorShape: Qt.BusyCursor
            preventStealing: true
        }
    }
}
