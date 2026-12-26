import QtQuick
import P99

Column {
    id: previews
    property var files: []
    property Item view: null
    property bool pending: false
    readonly property var pictures: files.filter(f => f.image || f.video)
    readonly property var lines: files.filter(f => !f.image && !f.video)
    readonly property var beside: files.map(f => f.id)
    signal removed(var file)

    objectName: "file-previews"
    visible: files.length > 0
    spacing: 6

    Repeater {
        model: [previews.pictures, previews.lines]
        Flow {
            id: row
            required property var modelData
            visible: modelData.length > 0
            width: previews.width
            spacing: previews.pending ? Theme.gap : 6
            Repeater {
                model: row.modelData
                FilePreview {
                    required property var modelData
                    file: modelData
                    beside: previews.beside
                    view: previews.view
                    pending: previews.pending
                    most: previews.width
                    onRemoved: previews.removed(modelData)
                }
            }
        }
    }
}
