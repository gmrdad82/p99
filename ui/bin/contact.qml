import QtQuick
import QtQuick.Window

Window {
    id: win
    readonly property var args: {
        const out = {}
        for (const a of Qt.application.arguments) {
            const at = a.indexOf("=")
            if (at > 0)
                out[a.slice(0, at)] = a.slice(at + 1)
        }
        return out
    }
    readonly property var shots: (args.shots || "").split(";").filter(s => s.length).map(s => ({ file: s.split("|")[0], label: s.split("|")[1] }))
    readonly property bool dark: args.theme === "dark"
    readonly property int cell: 600
    width: 2 * cell + 48
    height: grid.height + 96
    visible: true
    color: dark ? "#101114" : "#e9e8e3"

    Rectangle { anchors.fill: parent; color: win.color }

    Text {
        x: 24
        y: 20
        text: "P99 · " + (win.dark ? "dark" : "light")
        color: win.dark ? "#f2f2ee" : "#1b1c1f"
        font.pixelSize: 24
        font.weight: Font.DemiBold
    }

    Grid {
        id: grid
        x: 24
        y: 72
        columns: 2
        spacing: 0
        Repeater {
            model: win.shots
            Item {
                required property var modelData
                width: win.cell
                height: 440
                Image {
                    id: pic
                    x: 12
                    y: 8
                    width: win.cell - 24
                    height: 380
                    source: "file://" + modelData.file
                    fillMode: Image.PreserveAspectFit
                    sourceSize.width: (win.cell - 24) * 2
                    smooth: true
                    asynchronous: false
                }
                Rectangle {
                    x: pic.x + (pic.width - pic.paintedWidth) / 2 - 1
                    y: pic.y + (pic.height - pic.paintedHeight) / 2 - 1
                    width: pic.paintedWidth + 2
                    height: pic.paintedHeight + 2
                    color: "transparent"
                    border.color: win.dark ? "#3a3d44" : "#b8b6ae"
                }
                Text {
                    anchors.horizontalCenter: parent.horizontalCenter
                    y: 398
                    text: modelData.label
                    color: win.dark ? "#c8cbd2" : "#4a4b50"
                    font.pixelSize: 16
                }
            }
        }
    }

    Timer {
        interval: 600
        running: true
        onTriggered: win.contentItem.grabToImage(r => { r.saveToFile(win.args.out); Qt.quit() })
    }
}
