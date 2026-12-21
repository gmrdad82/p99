import QtQuick
import QtQuick.Controls.Basic
import P99

ApplicationWindow {
    id: win
    width: Number(app.args.w || 1280)
    height: Number(app.args.h || 800)
    minimumWidth: 320
    minimumHeight: 360
    visible: true
    title: "P99"
    flags: app.mobile ? (Qt.Window | Qt.ExpandedClientAreaHint) : Qt.Window
    color: app.stage > 0 ? "#2e3136" : Theme.ground
    font.family: Theme.sans
    font.pixelSize: Theme.body
    topPadding: 0
    bottomPadding: 0
    leftPadding: 0
    rightPadding: 0

    App {
        id: app
        anchors.fill: parent
        window: win
    }
}
