import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: dot
    readonly property string link: Backend.resting ? "resting" : Backend.offline ? "offline" : Backend.syncing ? "connecting" : "live"
    property bool brief: false
    property bool wasLive: false
    onLinkChanged: if (link === "live") wasLive = true
    Component.onCompleted: if (link === "live") wasLive = true
    readonly property string word: link === "resting" ? (brief ? "Resting" : "Taking a break") : link === "offline" ? "Offline" : link === "connecting" ? brief ? "Connecting" : (wasLive ? "Reconnecting…" : "Connecting…") : "Live"
    readonly property string meaning: link === "resting" ? "Showing the kept copy" : link === "offline" ? "No connection. Changes go out when you are back." : link === "connecting" ? (wasLive ? "Connection lost. Trying again." : "Connecting") : "Realtime events"
    implicitWidth: row.implicitWidth + (brief ? 0 : 12)
    implicitHeight: brief ? Theme.fit(28) : Theme.reach(Theme.fit(28))

    Row {
        id: row
        x: dot.brief ? 0 : 6
        anchors.verticalCenter: parent.verticalCenter
        spacing: 4
        Item {
            id: label
            width: status.implicitWidth + 8
            height: Theme.fit(28)
            anchors.verticalCenter: parent.verticalCenter
            Accessible.role: Accessible.StaticText
            Accessible.name: "Sync: " + dot.word
            Accessible.description: dot.meaning
            ToolTip.visible: hover.hovered
            ToolTip.text: dot.meaning
            ToolTip.delay: 500
            Row {
                id: status
                x: 4
                anchors.verticalCenter: parent.verticalCenter
                spacing: 6
                Rectangle {
                    width: 8
                    height: 8
                    radius: Theme.pill(height)
                    anchors.verticalCenter: parent.verticalCenter
                    anchors.verticalCenterOffset: -0.67
                    color: dot.link === "offline" ? Theme.bad : dot.link === "connecting" || dot.link === "resting" ? Theme.warn : Theme.good
                }
                Words { text: dot.word; size: Theme.small; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
            }
            HoverHandler { id: hover }
            Loader {
                anchors.fill: parent
                active: !dot.brief && (dot.link === "offline" || dot.link === "resting")
                sourceComponent: Component { MouseArea { cursorShape: Qt.PointingHandCursor; onClicked: Nav.sayingSync() } }
            }
            Tag { name: "sync:label" }
        }
        Btn {
            visible: dot.link === "offline" && !dot.brief
            anchors.verticalCenter: parent.verticalCenter
            look: "ghost"
            text: "Retry"
            onClicked: track(Backend.refresh())
            Tag { name: "sync:retry" }
        }
    }
}
