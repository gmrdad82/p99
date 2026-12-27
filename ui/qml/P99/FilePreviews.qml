import QtQuick
import P99

Flow {
    id: previews
    property var files: []
    property Item view: null
    property bool pending: false
    property bool small: true
    readonly property bool listed: files.count === undefined
    readonly property int count: listed ? files.length : files.count
    readonly property var beside: listed ? files.map(f => f.id) : []
    readonly property int least: Math.min(width, small ? Theme.fileCellSmall : Theme.fileCell)
    readonly property int across: Math.max(1, Math.floor((width + spacing) / Math.max(1, least + spacing)))
    readonly property int tile: small ? least : Math.floor((width - spacing * (across - 1)) / across)
    signal removed(var file)

    objectName: "file-previews"
    visible: count > 0
    spacing: 4

    Repeater {
        model: previews.files
        FilePreview {
            required property var model
            file: (previews.listed ? model.modelData : Backend.fileOf(model.id)) || ({})
            beside: previews.beside
            view: previews.view
            pending: previews.pending
            width: previews.tile
            picture: previews.small ? Theme.filePictureSmall : Theme.filePicture
            onRemoved: previews.removed(file)
        }
    }
}
