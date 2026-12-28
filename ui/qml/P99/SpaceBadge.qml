import QtQuick
import P99

Monogram {
    id: badge
    property string space: Backend.space
    property var row: null
    readonly property var info: badge.row ? badge.row : Backend.spaces.count >= 0 && Backend.spacesRev >= 0 ? Backend.spaceInfo(space) : null
    size: 32
    objectName: "space-chip"
    square: true
    color: picture.ready ? "transparent" : Theme.spaceAccent(info ? info.tint : 0)
    text: info && !picture.ready ? Backend.initials(info.name) : ""
    ink: Theme.dark ? "#131417" : "#ffffff"

    Picture {
        id: picture
        faceName: "space-picture"
        size: badge.size
        corner: badge.radius
        source: badge.info && badge.info.icon ? badge.info.icon : ""
    }

    Rectangle {
        objectName: "space-outline"
        anchors.fill: parent
        radius: badge.radius
        color: "transparent"
        border.width: Math.max(1, Math.round(badge.size / 32))
        border.color: Theme.edge
    }
}
