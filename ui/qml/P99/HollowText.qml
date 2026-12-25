import QtQuick
import P99

Item {
    id: pane
    property bool shown: false
    property bool titled: false
    property bool talk: true
    property color ground: Theme.panel
    readonly property real line: Theme.fit(22)

    objectName: "hollow-text"
    enabled: false
    implicitHeight: shapes.height
    opacity: shown ? 1 : 0
    visible: opacity > 0
    Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
    Accessible.ignored: true

    component Line: Item {
        property real share: 1
        property real tall: Theme.fit(12)
        width: pane.width
        height: pane.line
        Hollow { width: parent.width * parent.share; height: parent.tall; anchors.verticalCenter: parent.verticalCenter }
    }

    Column {
        id: shapes
        width: pane.width
        Line { visible: pane.titled; share: 0.86; tall: Theme.fit(18); height: Theme.fit(30) }
        Line { visible: pane.titled; share: 0.5; tall: Theme.fit(18); height: Theme.fit(30) }
        Row {
            visible: pane.titled
            spacing: 6
            height: Theme.control + Theme.gapLarge
            Repeater {
                model: [84, 110, 96]
                Hollow { required property int modelData; width: Math.min(pane.width / 3 - 6, Theme.span(modelData)); height: Theme.control; radius: Theme.corner(Theme.radiusControl, height); anchors.verticalCenter: parent.verticalCenter }
            }
        }
        Repeater {
            model: [1, 0.94, 0.98, 0.62]
            Line { required property real modelData; share: modelData }
        }
        Item { width: 1; height: Theme.gapLarge; visible: pane.talk }
        Repeater {
            model: pane.talk ? 2 : 0
            Item {
                id: note
                required property int index
                width: pane.width
                height: Theme.glyph(38) + Theme.gapLarge
                Hollow { width: Theme.glyph(38); height: width; radius: width / 2 }
                Hollow { x: Theme.glyph(50); y: 4; width: Theme.span(90) }
                Hollow { x: Theme.glyph(50); y: 4 + Theme.fit(20); width: (note.width - x) * (note.index ? 0.55 : 0.85); height: Theme.fit(12) }
            }
        }
    }
    Sheen { ground: pane.ground }
}
