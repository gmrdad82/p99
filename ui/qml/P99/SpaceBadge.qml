import QtQuick
import P99

Rectangle {
    id: badge
    property string space: Backend.space
    property var row: null
    readonly property var info: badge.row ? badge.row : Backend.spaces.count >= 0 && Backend.spacesRev >= 0 ? Backend.spaceInfo(space) : null
    property real size: 32
    property bool letters: true
    width: size
    height: size
    objectName: "avatar"
    radius: Theme.pill(height)
    color: Theme.spaceAccent(info ? info.tint : 0)
    InkCentred { visible: badge.letters; objectName: "letter"; text: badge.info ? Backend.initials(badge.info.name) : ""; strong: true; size: Math.max(9, Math.round(badge.size * 0.4)); color: Theme.dark ? "#131417" : "#ffffff" }
}
