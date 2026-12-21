import QtQuick
import P99

Rectangle {
    id: seg
    property var options: []
    property string value: ""
    property string tag: ""
    signal chose(string value)

    property int face: Theme.control
    implicitHeight: Theme.reach(face)
    implicitWidth: row.implicitWidth + 4
    color: "transparent"

    Rectangle {
        objectName: "pill"
        anchors.centerIn: parent
        width: parent.width
        height: seg.face
        radius: Theme.pill(height)
        color: Theme.raised
    }

    Row {
        id: row
        anchors.fill: parent
        anchors.leftMargin: 2
        anchors.rightMargin: 2
        anchors.topMargin: (seg.height - seg.face) / 2 + 2
        anchors.bottomMargin: (seg.height - seg.face) / 2 + 2
        Repeater {
            model: seg.options
            delegate: Rectangle {
                id: opt
                required property var modelData
                readonly property bool on: seg.value === modelData.id
                objectName: "pill"
                width: Math.max(height, label.implicitWidth + 20, (seg.width - 4) / seg.options.length)
                height: row.height
                radius: Theme.pill(height)
                color: on ? Theme.panel : "transparent"
                border.width: on ? 1 : 0
                border.color: Theme.hairline
                Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
                Row {
                    anchors.centerIn: parent
                    spacing: 6
                    KindDot { visible: opt.modelData.kind !== undefined; kind: opt.modelData.kind || ""; anchors.verticalCenter: parent.verticalCenter }
                    Icon { visible: opt.modelData.glyph !== undefined; name: opt.modelData.glyph || ""; size: 14; colour: opt.modelData.glyph === "check" ? Theme.good : Theme.bad; anchors.verticalCenter: parent.verticalCenter }
                    Words { id: label; text: opt.modelData.name; size: Theme.controlText; strong: opt.on; tone: opt.on ? "ink" : "soft"; anchors.verticalCenter: parent.verticalCenter }
                }
                TapHandler { margin: (seg.height - opt.height) / 2; onTapped: seg.chose(opt.modelData.id) }
                Tag { name: seg.tag.length ? seg.tag + opt.modelData.id : "" }
            }
        }
    }
}
