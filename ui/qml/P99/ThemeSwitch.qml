import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: sw
    property string value: Backend.theme
    property string tag: "rail:theme:"
    readonly property var options: [{ id: "light", glyph: "sun", name: "Light", tip: "Light" }, { id: "dark", glyph: "moon", name: "Dark", tip: "Dark" }, { id: "system", glyph: "display", name: "Auto", tip: "Auto: follows the system" }]
    readonly property int cell: Theme.touch ? 32 : 26
    readonly property int at: Math.max(0, options.findIndex(o => o.id === value))
    readonly property bool keyed: {
        for (let i = 0; i < cells.count; ++i) {
            const c = cells.itemAt(i)
            if (c && c.activeFocus)
                return true
        }
        return false
    }
    signal chose(string value)

    implicitWidth: cell * options.length + 4
    implicitHeight: Theme.touch ? Theme.hit : cell + 4
    Accessible.role: Accessible.Grouping
    Accessible.name: "Theme"

    function pick(i, focus) {
        const n = (i + options.length) % options.length
        chose(options[n].id)
        if (focus)
            cells.itemAt(n).forceActiveFocus()
    }

    Rectangle {
        objectName: Theme.touch ? "pill-large" : "pill"
        anchors.verticalCenter: parent.verticalCenter
        width: parent.width
        height: sw.cell + 4
        radius: Theme.corner(Theme.radiusControl, height)
        color: Theme.raised
    }

    Rectangle {
        objectName: Theme.touch ? "pill-large" : "pill"
        x: 2 + sw.at * sw.cell
        anchors.verticalCenter: parent.verticalCenter
        width: sw.cell
        height: sw.cell
        radius: Theme.corner(Theme.radiusChip, height)
        color: Theme.accent
        Behavior on x { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
    }

    Row {
        x: 2
        anchors.verticalCenter: parent.verticalCenter
        Repeater {
            id: cells
            model: sw.options
            Item {
                id: cell
                required property var modelData
                required property int index
                readonly property bool on: sw.at === index
                width: sw.cell
                height: sw.cell
                activeFocusOnTab: on
                Accessible.role: Accessible.RadioButton
                Accessible.name: modelData.name
                Accessible.description: modelData.tip
                Accessible.checkable: true
                Accessible.checked: on
                Accessible.onPressAction: sw.pick(index, false)
                Keys.onPressed: e => {
                    if (e.key === Qt.Key_Left || e.key === Qt.Key_Up) { e.accepted = true; sw.pick(index - 1, true) }
                    else if (e.key === Qt.Key_Right || e.key === Qt.Key_Down) { e.accepted = true; sw.pick(index + 1, true) }
                    else if (e.key === Qt.Key_Space || e.key === Qt.Key_Return || e.key === Qt.Key_Enter) { e.accepted = true; sw.pick(index, false) }
                }
                ToolTip.visible: cellHover.hovered
                ToolTip.text: modelData.tip
                ToolTip.delay: 500
                Rectangle {
                    anchors.fill: parent
                    radius: Theme.corner(Theme.radiusChip, height)
                    color: "transparent"
                    border.width: cell.activeFocus ? 2 : 0
                    border.color: Theme.accent
                }
                Icon {
                    anchors.centerIn: parent
                    name: cell.modelData.glyph
                    size: 16
                    bg: cell.on ? Theme.accent : Theme.raised
                    colour: cell.on ? Theme.accentInk : cellHover.hovered ? Theme.soft : Theme.faint
                    Behavior on colour { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
                }
                HoverHandler { id: cellHover; cursorShape: Qt.PointingHandCursor }
                TapHandler { margin: Theme.touch ? (Theme.hit - sw.cell) / 2 : 2; onTapped: sw.pick(cell.index, false) }
                Tag { name: sw.tag + cell.modelData.id }
            }
        }
    }
}
