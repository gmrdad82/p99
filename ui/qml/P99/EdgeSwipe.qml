import QtQuick
import P99

Item {
    id: edge
    property bool live: false
    signal back()
    width: 20
    visible: live

    DragHandler {
        id: drag
        target: null
        yAxis.enabled: false
        property real far: 0
        onTranslationChanged: if (active) far = translation.x
        onActiveChanged: {
            if (active) {
                far = 0
                return
            }
            if (far > 60)
                edge.back()
        }
    }
}
