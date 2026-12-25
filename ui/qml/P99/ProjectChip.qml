import QtQuick
import P99

Rectangle {
    id: chip
    property string project: ""
    property int tint: -1
    property bool long: false
    property bool dotted: false
    property int cut: Text.ElideMiddle
    property string space: Backend.space
    readonly property real seen: mark.pictured ? mark.size : 6
    readonly property real lead: mark.pictured ? mark.size + 4 : dotted ? 11 : 0
    readonly property bool bare: lead > 0 && width < 40 && width < label.implicitWidth + 24
    readonly property bool shortened: bare || label.truncated || label.text !== project
    property real most: 180
    property int textSize: Theme.small
    objectName: "pill"
    implicitWidth: Math.max(implicitHeight, Math.min(Math.ceil(label.implicitWidth) + 16 + lead, most))
    implicitHeight: Theme.around(Theme.fit(20), textSize, Font.DemiBold)
    visible: project.length > 0
    radius: Theme.corner(Theme.radiusChip, height)
    color: Theme.projectGround(tint)
    border.width: 1
    border.color: Theme.tint(Theme.projectInk(tint), 0.32)
    Words {
        id: label
        visible: !chip.bare
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.horizontalCenterOffset: chip.lead / 2
        y: Theme.seat(chip.height, size, font.weight)
        width: Math.max(0, Math.min(implicitWidth, chip.width - 12 - chip.lead))
        text: chip.long ? chip.project : Backend.shortProject(chip.project)
        elide: chip.cut
        size: chip.textSize
        strong: true
        color: Theme.projectInk(chip.tint)
    }
    ProjectMark {
        id: mark
        visible: chip.dotted || pictured
        dotName: "chip-dot"
        project: chip.project
        space: chip.space
        tint: chip.tint
        dot: 6 + chip.height % 2
        size: Math.max(12, Math.round(chip.height * 0.7))
        x: Math.round(chip.bare ? (chip.width - width) / 2 : label.x - chip.lead)
        anchors.verticalCenter: parent.verticalCenter
    }
}
