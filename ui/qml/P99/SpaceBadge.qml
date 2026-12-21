import QtQuick
import P99

Rectangle {
    id: badge
    property string space: Backend.space
    property bool all: false
    readonly property var info: Backend.spaces.count >= 0 && Backend.spacesRev >= 0 ? Backend.spaceInfo(space) : null
    property real size: 32
    width: size
    height: size
    objectName: "avatar"
    radius: Theme.pill(height)
    color: badge.all ? Theme.raised : Theme.spaceAccent(info ? info.tint : 0)
    InkCentred { visible: !badge.all; objectName: "letter"; text: badge.info ? Backend.initials(badge.info.name) : ""; strong: true; size: Math.max(9, Math.round(badge.size * 0.4)); color: Theme.dark ? "#131417" : "#ffffff" }
    Icon { visible: badge.all; objectName: "all-spaces"; name: "board"; size: Math.round(badge.size * 0.64); colour: Theme.soft; anchors.centerIn: parent }
}
