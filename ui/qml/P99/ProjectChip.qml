import QtQuick
import P99

Rectangle {
    id: chip
    property string project: ""
    property int tint: -1
    property bool long: false
    property real most: 180
    property int textSize: Theme.small
    objectName: "pill"
    implicitWidth: Math.max(implicitHeight, Math.min(label.implicitWidth + 16, most))
    implicitHeight: Theme.fit(20)
    visible: project.length > 0
    radius: Theme.corner(Theme.radiusChip, height)
    color: Theme.projectGround(tint)
    border.width: 1
    border.color: Theme.tint(Theme.projectInk(tint), 0.32)
    Words {
        id: label
        anchors.centerIn: parent
        width: Math.min(implicitWidth, chip.width - 12)
        text: chip.long ? chip.project : Backend.shortProject(chip.project)
        elide: Text.ElideMiddle
        size: chip.textSize
        strong: true
        color: Theme.projectInk(chip.tint)
    }
}
