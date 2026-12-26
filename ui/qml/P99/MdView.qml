import QtQuick
import P99
import "Markdown.js" as Md

Column {
    id: md
    property var blocks: []
    property int size: Theme.body + 1
    property bool sites: false
    property var files: []
    signal fileAsked(int id)
    property string tone: "ink"
    readonly property var colours: ({ accent: Theme.accent.toString(), code: Theme.soft.toString(), mono: Theme.mono, sites: md.sites, files: md.files.length > 0 })

    function follow(link) {
        const named = /^p99:(\d+)$/.exec(link)
        if (named)
            return fileAsked(Number(named[1]))
        if (!Nav.deeper(() => Backend.follow(link, false, true)))
            Qt.openUrlExternally(link)
    }

    Repeater {
        model: md.blocks
        Item {
            id: block
            required property var modelData
            required property int index
            width: md.width
            height: inner.height + modelData.gap
            Loader {
                id: inner
                y: block.modelData.gap
                width: md.width
                sourceComponent: block.modelData.t === "h" ? mdHeading : block.modelData.t === "li" ? mdItem : block.modelData.t === "code" ? mdCode : block.modelData.t === "quote" ? mdQuote : block.modelData.t === "table" ? mdTable : mdPara
                property var b: block.modelData
            }
        }
    }

    Component {
        id: mdPara
        Text {
            readonly property var b: parent && parent.b ? parent.b : ({ text: "", mark: "", level: 4 })
            width: parent ? parent.width : 0
            text: Md.inline(b.text, md.colours)
            textFormat: Text.StyledText
            wrapMode: Text.Wrap
            color: Theme.tone(md.tone)
            linkColor: Theme.accent
            font.family: Theme.sans
            font.pixelSize: md.size
            lineHeight: 1.25
            onLinkActivated: link => md.follow(link)
        }
    }

    Component {
        id: mdHeading
        Text {
            readonly property var b: parent && parent.b ? parent.b : ({ text: "", mark: "", level: 4 })
            width: parent ? parent.width : 0
            text: Md.inline(b.text, md.colours)
            textFormat: Text.StyledText
            wrapMode: Text.Wrap
            color: Theme.tone(md.tone)
            font.family: Theme.sans
            font.weight: Font.DemiBold
            font.pixelSize: b.level <= 1 ? md.size + 6 : b.level === 2 ? md.size + 3 : md.size
        }
    }

    Component {
        id: mdItem
        Item {
            readonly property var b: parent && parent.b ? parent.b : ({ text: "", mark: "", level: 4 })
            width: parent ? parent.width : 0
            height: Math.max(mark.height, words.height)
            Text {
                id: mark
                width: 24
                horizontalAlignment: Text.AlignRight
                text: b.mark
                color: Theme.soft
                font.family: Theme.sans
                font.pixelSize: md.size
                font.features: { "tnum": 1 }
                lineHeight: 1.25
            }
            Text {
                id: words
                x: 32
                width: parent.width - 32
                text: Md.inline(b.text, md.colours)
                textFormat: Text.StyledText
                wrapMode: Text.Wrap
                color: Theme.tone(md.tone)
                linkColor: Theme.accent
                font.family: Theme.sans
                font.pixelSize: md.size
                lineHeight: 1.25
                onLinkActivated: link => md.follow(link)
            }
        }
    }

    Component {
        id: mdCode
        Rectangle {
            readonly property var b: parent && parent.b ? parent.b : ({ text: "", mark: "", level: 4 })
            width: parent ? parent.width : 0
            height: codeText.height + 20
            radius: Theme.radiusSmall
            color: Theme.raised
            Text {
                id: codeText
                x: 12
                y: 10
                width: parent.width - 24
                text: b.text
                textFormat: Text.PlainText
                wrapMode: Text.WrapAnywhere
                color: Theme.ink
                font.family: Theme.mono
                font.pixelSize: md.size - 2
            }
        }
    }

    Component {
        id: mdTable
        Rectangle {
            id: table
            readonly property var b: parent && parent.b ? parent.b : ({ head: [], rows: [], align: [] })
            readonly property int columns: Math.max(1, b.head.length)
            readonly property real cell: (width - 2) / columns
            width: parent ? parent.width : 0
            height: grid.height + 2
            radius: Theme.radiusSmall
            color: "transparent"
            border.width: 1
            border.color: Theme.hairline
            clip: true
            Tag { name: "md:table" }
            Column {
                id: grid
                x: 1
                y: 1
                width: parent.width - 2
                Repeater {
                    model: [table.b.head].concat(table.b.rows)
                    Rectangle {
                        id: line
                        required property var modelData
                        required property int index
                        width: grid.width
                        height: Math.max(32, cellRow.height)
                        color: index === 0 ? Theme.raised : "transparent"
                        Rectangle { visible: line.index > 0; width: parent.width; height: 1; color: Theme.hairline }
                        Row {
                            id: cellRow
                            Repeater {
                                model: table.columns
                                Text {
                                    required property int index
                                    width: table.cell
                                    padding: 8
                                    text: Md.inline(line.modelData[index] || "", md.colours)
                                    textFormat: Text.StyledText
                                    wrapMode: Text.Wrap
                                    horizontalAlignment: table.b.align[index] === "right" ? Text.AlignRight : table.b.align[index] === "center" ? Text.AlignHCenter : Text.AlignLeft
                                    color: Theme.ink
                                    linkColor: Theme.accent
                                    font.family: Theme.sans
                                    font.pixelSize: md.size - 1
                                    font.weight: line.index === 0 ? Font.DemiBold : Font.Normal
                                    onLinkActivated: link => md.follow(link)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    Component {
        id: mdQuote
        Item {
            readonly property var b: parent && parent.b ? parent.b : ({ text: "", mark: "", level: 4 })
            width: parent ? parent.width : 0
            height: quoteText.height
            Rectangle { width: 3; height: parent.height; radius: 1.5; color: Theme.hairline }
            Text {
                id: quoteText
                x: 14
                width: parent.width - 14
                text: Md.inline(b.text, md.colours)
                textFormat: Text.StyledText
                wrapMode: Text.Wrap
                color: Theme.soft
                font.family: Theme.sans
                font.pixelSize: md.size
                lineHeight: 1.25
            }
        }
    }
}
