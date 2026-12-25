import QtQuick
import QtQuick.Controls.Basic
import P99

TextField {
    id: f
    property string glyph: ""
    property int face: Theme.controlLarge
    property string keep: ""
    property string fresh: ""
    readonly property bool typed: Drafts.has(keep)
    property bool made: false
    property bool settling: false

    function settle() {
        if (!made || !keep.length)
            return
        const want = Drafts.get(keep, fresh)
        if (text === want)
            return
        settling = true
        text = want
        settling = false
    }

    onTextChanged: if (made && !settling && keep.length) Drafts.put(keep, text, fresh)
    onTypedChanged: if (!typed) settle()
    onKeepChanged: settle()
    onFreshChanged: if (!typed && !(focus && visible)) settle()
    onFocusChanged: if (!focus && !typed) settle()
    onVisibleChanged: if (!visible && !typed) settle()
    Component.onCompleted: {
        made = true
        settle()
    }

    implicitHeight: Theme.reach(face)
    topInset: Math.max(0, (height - face) / 2)
    bottomInset: topInset
    leftPadding: glyph.length ? 40 : Theme.gapMedium + 4
    rightPadding: Theme.gapMedium + 4
    color: Theme.ink
    placeholderTextColor: Theme.faint
    selectionColor: Theme.tint(Theme.accent, 0.35)
    selectedTextColor: Theme.ink
    font.family: Theme.sans
    font.pixelSize: Theme.body
    verticalAlignment: TextInput.AlignVCenter
    readonly property var editMenu: Theme.touch ? ContextMenu.menu : null
    Binding { target: f.editMenu; property: "popupType"; value: Popup.Item; when: f.editMenu !== null }

    background: Rectangle {
        objectName: Theme.shape("pill", f.face)
        implicitHeight: f.face
        radius: Theme.corner(Theme.radiusControl, height)
        color: Theme.panel
        border.width: f.activeFocus ? 2 : 1
        border.color: f.activeFocus ? Theme.focus : Theme.edge
        Icon { visible: f.glyph.length > 0; name: f.glyph; size: 18; colour: Theme.faint; x: 14; anchors.verticalCenter: parent.verticalCenter }
    }
}
