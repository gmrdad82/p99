import QtQuick
import P99

Item {
    id: mark
    property string project: ""
    property string space: Backend.space
    property int tint: -1
    property real dot: 12
    property real size: 20
    property bool lettered: false
    property string dotName: "circle"
    readonly property string icon: Backend.projectIcon(project, space)
    readonly property bool pictured: icon.length > 0
    readonly property bool large: pictured || lettered
    width: large ? size : dot
    height: width

    Monogram {
        visible: mark.lettered && !picture.ready
        size: mark.size
        color: Theme.tint(Theme.projectInk(mark.tint), Theme.dark ? 0.28 : 0.16)
        text: Backend.initials(mark.project)
        textSize: Math.max(8, Math.round(mark.size * 0.38))
        ink: Theme.projectInk(mark.tint)
    }

    Rectangle {
        objectName: mark.dotName
        visible: !mark.lettered && !picture.ready
        anchors.centerIn: parent
        width: mark.dot
        height: mark.dot
        radius: Theme.pill(width)
        color: Theme.projectInk(mark.tint)
    }

    Picture {
        id: picture
        faceName: "project-picture"
        size: mark.size
        visible: mark.pictured
        source: mark.icon
    }
}
