import QtQuick
import P99

Row {
    id: handling
    property string mode: ""
    property string waitingOn: ""
    property string seed: ""
    property string via: ""
    property int textSize: Theme.small
    property bool marked: true
    property real room: -1
    property bool lying: false
    readonly property color colour: mode === "waiting" ? (lying ? Theme.waitInk : Theme.warn) : lying ? Theme.workInk : Theme.accent
    objectName: "handling"
    visible: mode.length > 0
    spacing: 5
    Spark { id: spark; visible: handling.marked; via: handling.via; size: handling.textSize; anchors.verticalCenter: parent.verticalCenter }
    Shimmer {
        id: said
        objectName: "handling-text"
        anchors.verticalCenter: parent.verticalCenter
        width: handling.room < 0 ? implicitWidth : Math.max(0, Math.min(implicitWidth, handling.room - (spark.visible ? spark.width + handling.spacing : 0)))
        height: implicitHeight
        text: handling.mode === "waiting" ? (handling.waitingOn.length ? "waiting on @" + handling.waitingOn : "waiting on you") : "working on it"
        size: handling.textSize
        colour: handling.colour
        seed: handling.seed
        running: handling.visible
    }
}
