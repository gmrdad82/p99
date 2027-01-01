import QtQuick
import QtQuick.Controls.Basic
import P99
import "KeyTable.js" as KeyTable

TextArea {
    id: a
    property Item sends: null
    property string verb: ""
    property real spare: 0
    property Item frame: a
    readonly property real line: oneLine.height
    readonly property bool framed: frame !== a
    readonly property real strip: hinted && framed ? Math.ceil(hintLine.implicitHeight) + 13 : 0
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

    function fit() {
        const f = parent ? parent.parent : null
        if (f instanceof Flickable && f.contentItem === parent && Math.abs(f.contentHeight - implicitHeight) > 0.5)
            f.contentHeight = implicitHeight
    }

    onWidthChanged: Qt.callLater(fit)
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

    readonly property bool hinted: sends !== null && verb.length > 0 && !Theme.touch
    readonly property string hint: (Theme.apple ? "⌘ Enter" : "Ctrl+Enter") + " to " + verb
    color: Theme.ink
    placeholderTextColor: Theme.faint
    selectionColor: Theme.tint(Theme.accent, 0.35)
    font.family: Theme.sans
    font.pixelSize: Theme.body
    wrapMode: TextEdit.Wrap
    padding: Theme.gapMedium
    bottomPadding: padding + (hinted && !framed ? hintLine.implicitHeight + 4 : 0)
    topPadding: padding
    readonly property real room: height - topPadding - bottomPadding
    verticalAlignment: contentHeight > room + 1 || room >= oneLine.height * 2 ? TextEdit.AlignTop : TextEdit.AlignVCenter
    FontMetrics { id: oneLine; font: a.font }
    rightPadding: padding + spare
    readonly property var editMenu: Theme.touch ? ContextMenu.menu : null
    Binding { target: a.editMenu; property: "popupType"; value: Popup.Item; when: a.editMenu !== null }
    function send() {
        if (a.sends !== null && a.sends.enabled)
            a.sends.clicked()
    }
    Keys.onPressed: e => {
        if (a.sends !== null && KeyTable.load(Qt.resolvedUrl(".")) && KeyTable.hit("text.send", e)) {
            e.accepted = true
            a.send()
        }
    }
    background: Rectangle {
        visible: !a.framed
        radius: Theme.radiusEditor
        color: Theme.panel
        border.width: a.activeFocus ? 2 : 1
        border.color: a.activeFocus ? Theme.focus : Theme.edge
    }
    Words {
        id: hintLine
        objectName: "send-hint"
        parent: a.frame
        visible: a.hinted
        anchors.right: parent.right
        anchors.rightMargin: a.padding
        anchors.bottom: parent.bottom
        anchors.bottomMargin: a.framed ? 13 : Math.round(a.padding * 0.6)
        text: a.hint
        size: Theme.small
        tone: "faint"
        opacity: a.activeFocus || a.length > 0 ? 1 : 0.75
        Behavior on opacity { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
    }
}
