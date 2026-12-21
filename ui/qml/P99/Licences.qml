import QtQuick
import P99

Page {
    id: page
    objectName: "licences"

    readonly property var files: [
        { id: "notices", title: "Notices", url: Qt.resolvedUrl("../../NOTICE.md"), format: Text.MarkdownText },
        { id: "lgpl", title: "Qt: GNU Lesser General Public License v3", url: Qt.resolvedUrl("../../package/licenses/LGPL-3.0-only.txt"), format: Text.PlainText },
        { id: "gpl", title: "The GNU General Public License v3, which the LGPL adds to", url: Qt.resolvedUrl("../../package/licenses/GPL-3.0-only.txt"), format: Text.PlainText },
        { id: "ofl", title: "Fonts: SIL Open Font License 1.1", url: Qt.resolvedUrl("fonts/OFL.txt"), format: Text.PlainText }
    ]
    property var texts: ({})

    function read(file) {
        const r = new XMLHttpRequest()
        r.onreadystatechange = () => {
            if (r.readyState !== XMLHttpRequest.DONE)
                return
            const next = Object.assign({}, page.texts)
            next[file.id] = r.responseText || ""
            page.texts = next
        }
        r.open("GET", file.url)
        r.send()
    }

    Component.onCompleted: files.forEach(read)

    Repeater {
        model: page.files
        Section {
            required property var modelData
            title: modelData.title
            Item {
                width: parent.width
                height: body.implicitHeight + Theme.gapLarge * 2
                Text {
                    id: body
                    objectName: "licences:" + modelData.id
                    x: Theme.gapLarge
                    y: Theme.gapLarge
                    width: parent.width - Theme.gapLarge * 2
                    text: page.texts[modelData.id] || ""
                    textFormat: modelData.format
                    wrapMode: Text.Wrap
                    color: Theme.ink
                    linkColor: Theme.accent
                    font.family: Theme.sans
                    font.pixelSize: modelData.format === Text.MarkdownText ? Theme.body : Theme.small
                    lineHeight: 1.15
                    onLinkActivated: link => Qt.openUrlExternally(link)
                }
            }
        }
    }
}
