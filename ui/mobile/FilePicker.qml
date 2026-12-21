import QtQuick
import Qt.labs.platform as Native

Native.FileDialog {
    title: "Attach files"
    fileMode: Native.FileDialog.OpenFiles
    readonly property var selectedFiles: files
}
