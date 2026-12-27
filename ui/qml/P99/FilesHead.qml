import QtQuick
import P99

Item {
    id: head
    property int count: 0
    property bool writable: false
    property bool known: true
    property alias busy: attach.busy
    property string tag: ""
    readonly property bool stacked: attach.visible && said.implicitWidth + attach.implicitWidth > width
    signal attached()

    objectName: "files-head"
    implicitHeight: said.implicitHeight + (stacked ? attach.face : 0)
    height: implicitHeight

    Words {
        id: said
        objectName: "files-count"
        text: head.count > 0 ? head.count + (head.count === 1 ? " file" : " files") : head.known ? "No files" : ""
        strong: head.count > 0
        tone: head.count > 0 ? "ink" : "faint"
        size: head.count > 0 ? Theme.medium : Theme.small + 1
    }
    Btn {
        id: attach
        visible: head.writable
        look: "quiet"
        glyph: "paperclip"
        text: "Attach"
        x: head.stacked ? -leftPadding : head.width - width + rightPadding
        y: (head.stacked ? said.implicitHeight + face / 2 : said.implicitHeight / 2) - height / 2
        onClicked: head.attached()
        Tag { name: head.tag }
    }
}
