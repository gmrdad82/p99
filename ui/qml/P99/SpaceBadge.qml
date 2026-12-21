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
    color: Theme.spaceAccent(info ? info.tint : 0)
    text: info ? Backend.initials(info.name) : ""
    ink: Theme.dark ? "#131417" : "#ffffff"
}
