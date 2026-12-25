import QtQuick
import QtQuick.Controls.Basic
import P99

ToolTip {
    id: tip
    objectName: "givers"
    property var people: []
    popupType: Popup.Item
    leftPadding: 12
    rightPadding: 12
    topPadding: 7
    bottomPadding: 7
    margins: 8
    background: MenuPanel { radius: Theme.radiusMenu }
    contentItem: Item {
        implicitWidth: Math.min(names.whole, 336)
        implicitHeight: names.height
        Flow {
            id: names
            readonly property real whole: {
                let sum = 0
                for (let i = 0; i < each.count; ++i) {
                    const one = each.itemAt(i)
                    sum += one ? one.width : 0
                }
                return Math.ceil(sum)
            }
            width: parent.width
            Repeater { id: each; model: tip.people; delegate: giver }
        }
    }
    enter: Transition {
        NumberAnimation { property: "opacity"; from: 0; to: 1; duration: Theme.fast; easing.type: Theme.easing }
        NumberAnimation { property: "scale"; from: 0.97; to: 1; duration: Theme.fast; easing.type: Theme.easing }
    }
    exit: Transition { NumberAnimation { property: "opacity"; from: 1; to: 0; duration: Theme.fast; easing.type: Theme.easing } }

    Component {
        id: giver
        Row {
            required property var modelData
            required property int index
            readonly property bool more: index < tip.people.length - 1
            Words { id: name; text: modelData.name; size: Theme.small + 1 }
            Item { visible: spark.visible; width: 4; height: 1 }
            Spark { id: spark; visible: !!modelData.agent; via: modelData.via || ""; person: modelData.name; size: Theme.small + 1; anchors.verticalCenter: parent.verticalCenter }
            Words { visible: parent.more; text: ", "; size: Theme.small + 1 }
        }
    }
}
