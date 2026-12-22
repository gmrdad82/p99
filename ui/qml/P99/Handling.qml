import QtQuick
import P99

Row {
    id: handling
    property string mode: ""
    property string waitingOn: ""
    property int textSize: Theme.small
    readonly property real tall: Math.max(textSize, said.implicitHeight)
    objectName: "handling"
    visible: mode.length > 0
    spacing: 5
    Spark { size: handling.textSize; anchors.verticalCenter: parent.verticalCenter }
    Words {
        id: said
        anchors.verticalCenter: parent.verticalCenter
        text: handling.mode === "waiting" ? (handling.waitingOn.length ? "waiting on @" + handling.waitingOn : "waiting on you") : "working on it"
        size: handling.textSize
        tone: handling.mode === "waiting" ? "warn" : "accent"
        strong: true
    }
}
