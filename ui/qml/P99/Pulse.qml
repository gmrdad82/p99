import QtQuick
import P99

QtObject {
    id: pulse
    property Item mark: null
    property bool wanted: false
    property bool lit: false
    property real since: 0
    property real now: 0
    readonly property real age: Math.max(0, now - since)
    readonly property var window: mark ? mark.Window.window : null

    function wave(period) { return 0.5 - 0.5 * Math.cos(2 * Math.PI * (age % period) / period) }
    function follow() {
        if (wanted && mark) {
            since = Date.now()
            now = since
            Stage.join(pulse)
        } else {
            Stage.leave(pulse)
        }
    }

    onWantedChanged: follow()
    onMarkChanged: follow()
    onWindowChanged: if (wanted) Qt.callLater(Stage.look)
    Component.onDestruction: Stage.leave(pulse)
}
