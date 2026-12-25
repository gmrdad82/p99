import QtQuick
import P99

Row {
    id: pair
    property var agents: []
    property real size: Theme.small + 2
    objectName: "pair"
    spacing: 4
    Repeater {
        model: pair.agents
        Spark {
            required property var modelData
            via: modelData
            size: pair.size
        }
    }
}
