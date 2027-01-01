import QtQuick
import P99

Item {
    id: grip
    property Item sheet: null
    property real pull: 0
    readonly property bool active: drag.active
    signal dismissed()
    width: parent ? parent.width : 0
    height: Theme.fit(56)
    visible: Nav.cls === "narrow"

    Rectangle { width: 36; height: 5; radius: Theme.pill(height); color: Theme.edge; anchors.horizontalCenter: parent.horizontalCenter; y: 8 }

    DragHandler {
        id: drag
        target: null
        xAxis.enabled: false
        property real speed: 0
        onTranslationChanged: {
            if (!active)
                return
            grip.pull = Math.max(0, translation.y)
            speed = centroid.velocity.y
        }
        onActiveChanged: {
            if (active) {
                speed = 0
                return
            }
            const far = grip.pull
            const gone = far > Math.min(120, (grip.sheet ? grip.sheet.height : 360) / 3) || far > 24 && speed > 600
            if (gone)
                grip.dismissed()
            grip.pull = 0
        }
    }
}
