import QtQuick
import P99

Item {
    id: more
    property int lane: 0
    readonly property int hidden: lane === 5 ? Math.max(0, Backend.laneTotals[5] - Backend.lanes[5].count) : 0
    height: hidden > 0 ? Theme.reach(Theme.control) + Theme.gapMedium * 2 : 0
    visible: hidden > 0
    Btn {
        anchors.centerIn: parent
        look: "ghost"
        text: "Show more done cards · " + more.hidden
        onClicked: Backend.showMoreDone()
        Tag { name: "more:done" }
    }
}
