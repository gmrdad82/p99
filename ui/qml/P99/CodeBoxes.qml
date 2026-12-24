import QtQuick
import P99

Item {
    id: boxes
    property string tag: ""
    property string code: ""
    readonly property int count: 6
    readonly property int cell: 32
    readonly property int face: 36
    readonly property int gap: 8
    readonly property int middle: 12
    readonly property int at: Math.min(input.cursorPosition, count - 1)
    readonly property bool shaking: shake.running
    signal filled(string code)

    implicitWidth: cell * count + gap * (count - 2) + middle
    implicitHeight: Theme.reach(face)

    function digits(text) { return String(text).replace(/[^0-9]/g, "") }
    function cellX(i) { return i * (cell + gap) + (i >= count / 2 ? middle - gap : 0) }
    function take() { input.forceActiveFocus(); Qt.inputMethod.show() }
    function clear() {
        code = ""
        input.text = ""
        input.cursorPosition = 0
    }
    function wrong() { clear(); shake.restart() }
    function settle(next, cursor) {
        const was = code
        code = next
        if (input.text !== next)
            input.text = next
        input.cursorPosition = Math.max(0, Math.min(next.length, cursor))
        if (next.length === count && next !== was)
            filled(next)
    }

    onVisibleChanged: if (!visible) clear()
    onActiveFocusChanged: if (activeFocus) input.forceActiveFocus()

    Item {
        id: row
        width: boxes.implicitWidth
        height: boxes.height
        anchors.horizontalCenter: parent.horizontalCenter
        transform: Translate { id: nudge }

        Repeater {
            model: boxes.count
            Rectangle {
                required property int index
                readonly property bool lit: input.activeFocus && index === boxes.at
                objectName: "code-cell"
                x: boxes.cellX(index)
                anchors.verticalCenter: parent.verticalCenter
                width: boxes.cell
                height: boxes.face
                radius: Theme.radius
                color: Theme.panel
                border.width: lit ? 2 : 1
                border.color: lit ? Theme.accent : Theme.hairline
                Accessible.ignored: true
                Behavior on border.color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
                Words {
                    anchors.centerIn: parent
                    text: boxes.code.charAt(parent.index)
                    size: Theme.sp(15)
                    strong: true
                    numbers: true
                    Accessible.ignored: true
                }
            }
        }

        TextInput {
            id: input
            anchors.fill: parent
            color: "transparent"
            selectionColor: "transparent"
            selectedTextColor: "transparent"
            cursorDelegate: Item {}
            selectByMouse: false
            persistentSelection: false
            overwriteMode: true
            inputMethodHints: Qt.ImhDigitsOnly
            font.pixelSize: 1
            Accessible.role: Accessible.EditableText
            Accessible.name: "code, six digits"
            Accessible.description: boxes.code.length + " of six digits"
            Tag { name: boxes.tag }

            onActiveFocusChanged: if (activeFocus && typeof p99Guard !== "undefined" && p99Guard) mark.restart()

            onTextChanged: {
                if (text === boxes.code)
                    return
                const added = text.length - boxes.code.length
                if (added > 1) {
                    const end = cursorPosition
                    const chunk = boxes.digits(text.slice(Math.max(0, end - added), end))
                    if (chunk.length >= boxes.count) {
                        boxes.settle(chunk.slice(0, boxes.count), boxes.count)
                        return
                    }
                }
                const before = boxes.digits(text.slice(0, cursorPosition)).length
                boxes.settle(boxes.digits(text).slice(0, boxes.count), before)
            }

            Keys.onPressed: event => {
                if (event.key === Qt.Key_Backspace && input.cursorPosition < boxes.code.length) {
                    const i = input.cursorPosition
                    boxes.settle(boxes.code.slice(0, i) + boxes.code.slice(i + 1), i)
                    event.accepted = true
                } else if (event.key === Qt.Key_Left) {
                    input.cursorPosition = Math.max(0, boxes.at - 1)
                    event.accepted = true
                } else if (event.key === Qt.Key_Right) {
                    input.cursorPosition = Math.min(boxes.code.length, boxes.at + 1)
                    event.accepted = true
                } else if (event.text.length === 1 && !/[0-9]/.test(event.text) && event.text >= " " && !(event.modifiers & (Qt.ControlModifier | Qt.MetaModifier))) {
                    event.accepted = true
                } else if (event.text.length === 1 && /[0-9]/.test(event.text) && boxes.code.length === boxes.count && input.cursorPosition >= boxes.count) {
                    event.accepted = true
                }
            }

            Timer {
                id: mark
                interval: 150
                onTriggered: if (input.activeFocus) p99Guard.oneTimeCode()
            }
        }

        Item {
            anchors.fill: parent
            TapHandler {
                onTapped: point => {
                    let i = boxes.count - 1
                    for (let c = 0; c < boxes.count; ++c)
                        if (point.position.x < boxes.cellX(c) + boxes.cell + boxes.gap / 2) { i = c; break }
                    input.forceActiveFocus()
                    input.cursorPosition = Math.min(i, boxes.code.length)
                    Qt.inputMethod.show()
                }
            }
        }
    }

    SequentialAnimation {
        id: shake
        NumberAnimation { target: nudge; property: "x"; to: -6; duration: Theme.still ? 0 : 70; easing.type: Easing.OutSine }
        NumberAnimation { target: nudge; property: "x"; to: 6; duration: Theme.still ? 0 : 120; easing.type: Easing.InOutSine }
        NumberAnimation { target: nudge; property: "x"; to: -3; duration: Theme.still ? 0 : 100; easing.type: Easing.InOutSine }
        NumberAnimation { target: nudge; property: "x"; to: 0; duration: Theme.still ? 0 : 90; easing.type: Easing.OutSine }
        ScriptAction { script: boxes.take() }
    }
}
