import QtQuick
import QtQuick.Controls.Basic
import P99

Flickable {
    flickDeceleration: Theme.flickDeceleration
    maximumFlickVelocity: Theme.flickVelocity
    id: tabs
    property int first: 0
    property string variant: ""
    property int shown: 1
    property string lit: ""
    property real at: first
    signal picked(int lane)

    implicitHeight: Theme.touch ? Theme.fit(52) : Theme.fit(40)
    contentWidth: row.width
    contentHeight: height
    clip: true
    flickableDirection: Flickable.HorizontalFlick
    boundsBehavior: Flickable.StopAtBounds

    function reveal() {
        const a = Math.max(0, Math.min(rep.count - 1, at))
        const i = Math.floor(a)
        const p = rep.itemAt(i)
        const q = rep.itemAt(Math.min(rep.count - 1, i + 1))
        if (!p || !q)
            return
        const f = a - i
        const centre = (p.x + p.width / 2) * (1 - f) + (q.x + q.width / 2) * f
        contentX = Math.max(0, Math.min(contentWidth - width, centre - width / 2))
    }

    Tag { name: "lanetabs:" + tabs.variant }
    Component.onCompleted: Qt.callLater(reveal)
    onFirstChanged: Qt.callLater(reveal)
    onAtChanged: reveal()
    onWidthChanged: Qt.callLater(reveal)

    Row {
        id: row
        height: tabs.height
        spacing: 6
        leftPadding: tabs.variant === "narrow" ? Theme.gapLarge : 0
        rightPadding: tabs.variant === "narrow" ? Theme.gapLarge : 0
        Repeater {
            id: rep
            model: Backend.laneLabels
            delegate: Chip {
                required property var modelData
                required property int index
                anchors.verticalCenter: parent.verticalCenter
                text: modelData
                count: Backend.boardKnown || Backend.lanes[index].count > 0 ? Backend.laneCount(index) : -1
                mark: Backend.laneMarks[index] || ""
                filled: tabs.variant === "narrow" && !Nav.paged
                aria: modelData + (count < 0 ? "" : ", " + count + (count === 1 ? " card" : " cards"))
                selected: tabs.lit.length ? tabs.lit[index] === "1" : index >= tabs.first && index < tabs.first + tabs.shown
                onClicked: tabs.picked(index)
                Tag { name: "lanetab:" + tabs.variant + ":" + index }
                readonly property bool target: Carry.active && Carry.targetTab === index
                scale: target ? 1.08 : 1
                Behavior on scale { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
                Rectangle {
                    anchors.centerIn: parent
                    width: parent.background.width + 4
                    height: parent.background.height + 4
                    radius: parent.background.radius + 2
                    color: Theme.tint(Theme.accent, Theme.dark ? 0.3 : 0.16)
                    border.width: 2
                    border.color: Theme.accent
                    opacity: parent.target ? 1 : 0
                    visible: opacity > 0
                    Behavior on opacity { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
                }
            }
        }
    }

    Rectangle {
        visible: tabs.contentX + tabs.width < tabs.contentWidth - 2
        x: tabs.contentX + tabs.width - width
        width: 40
        height: tabs.height
        gradient: Gradient {
            orientation: Gradient.Horizontal
            GradientStop { position: 0; color: Theme.tint(Theme.ground, 0) }
            GradientStop { position: 1; color: Theme.ground }
        }
    }

    Rectangle {
        visible: tabs.contentX > 2
        x: tabs.contentX
        width: 40
        height: tabs.height
        gradient: Gradient {
            orientation: Gradient.Horizontal
            GradientStop { position: 0; color: Theme.ground }
            GradientStop { position: 1; color: Theme.tint(Theme.ground, 0) }
        }
    }
}
