import QtQuick
import P99

Words {
    id: words
    property string said: ""
    property bool spark: true
    readonly property int markHeight: Math.max(10, Math.round(metrics.tightBoundingRect("H").height + metrics.descent))
    readonly property int markWidth: Math.round(markHeight * 1797 / 2127)
    readonly property string markUrl: Qt.resolvedUrl("marks/claude-code-inline.svg")
    textFormat: Text.StyledText
    text: said.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(spark ? /\bClaude\b/g : /$^/, "Claude\ufeff<img src=\"" + markUrl + "\" width=\"" + markWidth + "\" height=\"" + markHeight + "\">")
    Accessible.name: said
    FontMetrics { id: metrics; font: words.font }
}
