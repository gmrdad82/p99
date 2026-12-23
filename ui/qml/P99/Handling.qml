import QtQuick
import P99

Row {
    id: handling
    property string mode: ""
    property string waitingOn: ""
    property string seed: ""
    property string via: ""
    property int textSize: Theme.small
    property real room: -1
    readonly property color colour: mode === "waiting" ? Theme.warn : Theme.accent
    objectName: "handling"
    visible: mode.length > 0
    spacing: 5
    Spark { id: spark; via: handling.via; size: handling.textSize; anchors.verticalCenter: parent.verticalCenter }
    Shimmer {
        id: said
        objectName: "handling-text"
        anchors.verticalCenter: parent.verticalCenter
        width: handling.room < 0 ? implicitWidth : Math.max(0, Math.min(implicitWidth, handling.room - spark.width - handling.spacing))
        height: implicitHeight
        text: handling.mode === "waiting" ? (handling.waitingOn.length ? "waiting on @" + handling.waitingOn : "waiting on you") : "working on it"
        size: handling.textSize
        colour: handling.colour
        seed: handling.seed
        running: handling.visible
    }
}
