import QtQuick
import QtQuick.Window
import P99

Words {
    id: t
    readonly property rect ink: metrics.tightBoundingRect
    readonly property real dpr: Screen.devicePixelRatio > 0 ? Screen.devicePixelRatio : 1
    function snap(v) { return Math.round(v * dpr) / dpr }
    width: implicitWidth
    height: implicitHeight
    elide: Text.ElideNone
    verticalAlignment: Text.AlignTop
    x: parent ? snap((parent.width - ink.width) / 2 - ink.x) : 0
    y: parent ? snap((parent.height - ink.height) / 2 - (baselineOffset + ink.y)) : 0
    TextMetrics { id: metrics; font: t.font; text: t.text }
}
