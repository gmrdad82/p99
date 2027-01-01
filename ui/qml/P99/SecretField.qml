import QtQuick
import P99

FocusScope {
    id: f
    property bool shown: false
    property string tag: ""
    property alias text: input.text
    property alias placeholderText: input.placeholderText
    readonly property alias displayText: input.displayText
    readonly property alias echoMode: input.echoMode
    readonly property alias inputMethodHints: input.inputMethodHints
    signal accepted()

    implicitWidth: input.implicitWidth
    implicitHeight: input.implicitHeight

    function clear() { input.clear() }
    function insert(position, value) { input.insert(position, value) }
    function take() {
        const value = input.text.trim()
        input.clear()
        shown = false
        return value
    }
    function update() { Nav.secret = visible && (input.activeFocus || input.text.length > 0) }

    onVisibleChanged: {
        if (!visible) {
            input.clear()
            shown = false
        }
        update()
    }
    Component.onDestruction: Nav.secret = false

    Field {
        id: input
        anchors.fill: parent
        focus: true
        echoMode: f.shown ? TextInput.Normal : TextInput.Password
        passwordCharacter: "•"
        passwordMaskDelay: 0
        inputMethodHints: Qt.ImhSensitiveData | Qt.ImhNoPredictiveText | Qt.ImhNoAutoUppercase | (f.shown ? Qt.ImhNone : Qt.ImhHiddenText)
        rightPadding: Theme.control + Theme.gap + 1
        Accessible.passwordEdit: !f.shown
        onAccepted: f.accepted()
        onActiveFocusChanged: f.update()
        onTextChanged: f.update()
        Tag { name: f.tag }
    }

    Item {
        id: eye
        readonly property int face: Theme.control - 4
        width: Theme.reach(face)
        height: width
        anchors.right: parent.right
        anchors.rightMargin: (input.face - face) / 2 - (width - face) / 2
        anchors.verticalCenter: parent.verticalCenter
        Accessible.role: Accessible.Button
        Accessible.name: f.shown ? "Hide" : "Show"

        Rectangle {
            objectName: "circle"
            anchors.centerIn: parent
            width: eye.face
            height: width
            radius: Theme.pill(width)
            color: tap.pressed ? Theme.lifted : hover.hovered ? Theme.raised : "transparent"
            Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
            Icon { anchors.centerIn: parent; name: "eye"; slashed: f.shown; size: 16; colour: Theme.soft; bg: parent.color.a > 0 ? parent.color : Theme.panel }
        }
        HoverHandler { id: hover; cursorShape: Qt.PointingHandCursor }
        TapHandler { id: tap; onTapped: f.shown = !f.shown }
        Tag { name: f.tag.length ? f.tag + ":eye" : "" }
    }
}
