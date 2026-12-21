import QtQuick
import QtQuick.Controls.Basic
import P99

TextArea {
    id: a
    color: Theme.ink
    placeholderTextColor: Theme.faint
    selectionColor: Theme.tint(Theme.accent, 0.35)
    font.family: Theme.sans
    font.pixelSize: Theme.body
    wrapMode: TextEdit.Wrap
    padding: Theme.gapMedium
    readonly property var editMenu: Theme.touch ? ContextMenu.menu : null
    Binding { target: a.editMenu; property: "popupType"; value: Popup.Item; when: a.editMenu !== null }
    background: Rectangle {
        radius: Theme.radiusEditor
        color: Theme.panel
        border.width: a.activeFocus ? 2 : 1
        border.color: a.activeFocus ? Theme.accent : Theme.hairline
    }
}
