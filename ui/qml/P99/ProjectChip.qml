import QtQuick
import P99

Rectangle {
    id: chip
    property string project: ""
    property int tint: -1
    property bool long: false
    property bool dotted: false
    property int cut: Text.ElideMiddle
    readonly property real lead: dotted ? 11 : 0
    readonly property bool bare: dotted && width < 40 && width < label.implicitWidth + 24
    readonly property bool shortened: bare || label.truncated || label.text !== project
    property real most: 180
    property int textSize: Theme.small
    objectName: "pill"
    implicitWidth: Math.max(implicitHeight, Math.min(label.implicitWidth + 16 + lead, most))
    implicitHeight: Theme.fit(20)
    visible: project.length > 0
    radius: Theme.corner(Theme.radiusChip, height)
    color: Theme.projectGround(tint)
    border.width: 1
    border.color: Theme.tint(Theme.projectInk(tint), 0.32)
    Words {
        id: label
        visible: !chip.bare
        anchors.centerIn: parent
        anchors.horizontalCenterOffset: chip.lead / 2
        width: Math.max(0, Math.min(implicitWidth, chip.width - 12 - chip.lead))
        text: chip.long ? chip.project : Backend.shortProject(chip.project)
        elide: chip.cut
        size: chip.textSize
        strong: true
        color: Theme.projectInk(chip.tint)
    }
    Rectangle {
        objectName: "chip-dot"
        visible: chip.dotted
        width: 6
        height: 6
        radius: 3
        x: chip.bare ? (chip.width - width) / 2 : label.x - chip.lead
        anchors.verticalCenter: parent.verticalCenter
        color: Theme.projectInk(chip.tint)
    }
}
