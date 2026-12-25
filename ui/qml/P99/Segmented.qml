import QtQuick
import P99

Rectangle {
    id: seg
    property var options: []
    property string value: ""
    property string tag: ""
    signal chose(string value)
    property string asked: ""
    readonly property bool waiting: work.waiting

    function track(id) {
        return work.track(id)
    }

    Busy { id: work }

    property int face: Theme.control
    implicitHeight: Theme.reach(face)
    implicitWidth: need + 4
    color: "transparent"

    Rectangle {
        objectName: "pill"
        anchors.centerIn: parent
        width: parent.width
        height: seg.face
        radius: Theme.corner(Theme.radiusControl, height)
        color: Theme.raised
    }

    readonly property real need: {
        let sum = 0
        for (let i = 0; i < seats.count; ++i) {
            const seat = seats.itemAt(i)
            sum += seat ? seat.need : 0
        }
        return sum
    }
    readonly property real widest: {
        let most = 0
        for (let i = 0; i < seats.count; ++i) {
            const seat = seats.itemAt(i)
            most = Math.max(most, seat ? seat.need : 0)
        }
        return most
    }
    readonly property bool tight: width > 0 && widest * seats.count > width - 4 + 0.5

    Row {
        id: row
        anchors.fill: parent
        anchors.leftMargin: 2
        anchors.rightMargin: 2
        anchors.topMargin: (seg.height - seg.face) / 2 + 2
        anchors.bottomMargin: (seg.height - seg.face) / 2 + 2
        Repeater {
            id: seats
            model: seg.options
            delegate: Rectangle {
                id: opt
                required property var modelData
                readonly property bool on: seg.value === modelData.id
                objectName: "pill"
                readonly property real need: Math.max(seg.face - 4, label.implicitWidth + 20 + (modelData.kind !== undefined ? 22 : 0) + (modelData.glyph !== undefined ? 20 : 0))
                width: seg.tight ? (seg.width - 4) * need / seg.need : (seg.width - 4) / seg.options.length
                height: row.height
                radius: Theme.corner(Theme.radiusChip, height)
                color: on ? Theme.accent : "transparent"
                Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
                Row {
                    id: marks
                    anchors.centerIn: parent
                    spacing: 6
                    KindDot { visible: opt.modelData.kind !== undefined; kind: opt.modelData.kind || ""; anchors.verticalCenter: parent.verticalCenter }
                    Icon { visible: opt.modelData.glyph !== undefined; name: opt.modelData.glyph || ""; size: 14; colour: opt.on ? Theme.accentInk : opt.modelData.glyph === "check" ? Theme.good : Theme.bad; anchors.verticalCenter: parent.verticalCenter }
                    Item {
                        implicitWidth: label.implicitWidth
                        implicitHeight: label.implicitHeight
                        width: Math.min(implicitWidth, opt.width - 12)
                        anchors.verticalCenter: parent.verticalCenter
                        Words { id: label; width: parent.width; fontSizeMode: Text.HorizontalFit; minimumPixelSize: 8; text: opt.modelData.name; size: Theme.controlText; strong: opt.on; color: opt.on ? Theme.accentInk : Theme.soft; opacity: opt.busy ? 0 : 1 }
                        Shimmer { objectName: "seg-busy"; visible: opt.busy; anchors.fill: parent; text: opt.modelData.name; size: label.size; strong: opt.on; colour: label.color; low: 0.45; period: work.period; offset: 0 }
                    }
                }
                readonly property bool busy: work.showing && seg.asked === modelData.id
                TapHandler { margin: (seg.height - opt.height) / 2; onTapped: if (!work.waiting) { seg.asked = opt.modelData.id; seg.chose(opt.modelData.id) } }
                Tag { name: seg.tag.length ? seg.tag + opt.modelData.id : "" }
            }
        }
    }
}
