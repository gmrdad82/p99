import QtQuick
import QtQuick.Window
import P99

Words {
    id: t
    readonly property real scale: font.pixelSize / metrics.font.pixelSize
    readonly property rect ink: Qt.rect(metrics.tightBoundingRect.x * scale, metrics.tightBoundingRect.y * scale, metrics.tightBoundingRect.width * scale, metrics.tightBoundingRect.height * scale)
    readonly property real cap: -capMetrics.tightBoundingRect.y * scale
    property real dpr: Screen.devicePixelRatio > 0 ? Screen.devicePixelRatio : 1
    function snap(v) { return Math.round(v * dpr) / dpr }
    width: implicitWidth
    height: implicitHeight
    elide: Text.ElideNone
    verticalAlignment: Text.AlignTop
    font.hintingPreference: Font.PreferNoHinting
    x: parent ? snap((parent.width - ink.width) / 2 - ink.x) : 0
    y: parent ? snap((parent.height + cap) / 2) - baselineOffset : 0
    TextMetrics { id: metrics; font.family: t.font.family; font.weight: t.font.weight; font.pixelSize: 1000; font.hintingPreference: Font.PreferNoHinting; text: t.text }
    TextMetrics { id: capMetrics; font: metrics.font; text: "H" }
}
