import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: marks
    property int lane: 3
    property real across: 1000
    readonly property real widest: Math.max(...[0, 1, 2, 3, 4, 5].filter(i => Backend.markable(i)).map(i => names.advanceWidth(Backend.laneLabels[i])), 0)
    property real beside: CardShape.glyph + 2 + 12 + widest + Theme.fit(44) + Theme.gap
    readonly property real room: Theme.phone ? 0 : across - beside
    readonly property string value: Backend.laneMarks[lane] || ""
    readonly property bool whole: full.implicitWidth <= room
    readonly property string said: value === "check" ? "Worked" : value === "cross" ? "Didn't work" : value === "none" ? "Unmarked" : "Every mark"
    readonly property real least: Theme.reach(Theme.knob)

    objectName: "lane-marks"
    implicitWidth: whole ? full.implicitWidth : one.implicitWidth
    implicitHeight: Math.max(full.implicitHeight, one.implicitHeight)
    Accessible.role: Accessible.Grouping
    Accessible.name: Backend.laneLabels[lane] + " by mark: " + said

    FontMetrics {
        id: names
        font.family: name.font.family
        font.pixelSize: name.font.pixelSize
        font.weight: name.font.weight
    }
    Words { id: name; visible: false; strong: true }

    MarkFilter {
        id: full
        visible: marks.whole
        anchors.centerIn: parent
        face: Theme.touch ? Theme.controlLarge : Theme.control
        gap: Theme.touch ? Math.max(0, Theme.hit - (face - 8)) : 2
        tag: "lanemark:" + marks.lane + ":"
        value: marks.value
        onChose: value => Backend.setLaneMark(marks.lane, value)
    }

    Btn {
        id: one
        visible: !marks.whole
        anchors.centerIn: parent
        look: marks.value.length ? "plain" : "ghost"
        glyph: marks.value.length ? "" : "filters"
        mark: marks.value
        text: ""
        Accessible.name: Backend.laneLabels[marks.lane] + " by mark: " + marks.said
        ToolTip.visible: hovered && !Theme.touch
        ToolTip.delay: 400
        ToolTip.text: "By mark: " + marks.said
        onClicked: Backend.setLaneMark(marks.lane, Backend.nextMark(marks.value))
        Tag { name: "lanemark:" + marks.lane }
    }
}
