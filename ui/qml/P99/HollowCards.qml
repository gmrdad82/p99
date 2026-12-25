import QtQuick
import P99

Item {
    id: pane
    property bool shown: false
    property bool row: false
    property int columns: 1
    property int from: 0
    property real gap: Theme.gap
    property real apron: 0
    readonly property real cell: (width - gap * (columns - 1)) / columns
    readonly property int each: Math.min(8, Math.ceil(height / Math.max(1, CardShape.tall(row, CardShape.words(row, 1), false) + apron + gap)))

    objectName: "hollow-cards"
    enabled: false
    clip: true
    opacity: shown ? 1 : 0
    visible: opacity > 0
    Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
    Accessible.ignored: true

    Loader {
        active: pane.visible
        sourceComponent: Row {
            spacing: pane.gap
            Repeater {
                model: pane.columns
                Column {
                    id: column
                    required property int index
                    spacing: pane.gap
                    Repeater {
                        model: pane.each
                        HollowCard {
                            required property int index
                            width: pane.cell
                            row: pane.row
                            apron: pane.apron
                            opacity: Math.max(0.2, 1 - index * 0.13)
                            nth: pane.from + column.index + index
                        }
                    }
                }
            }
        }
    }
}
