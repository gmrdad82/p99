import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Shapes
import P99
import "Agents.js" as Agents

Item {
    id: spark
    property real size: 14
    property string via: ""
    property string person: ""
    property bool hushed: false
    property color ink: Theme.ink
    readonly property var known: Agents.agentOf(via)
    readonly property var view: known.agent.view.split(" ").map(Number)
    readonly property string said: person.length ? known.name + " for " + person : known.name
    width: size
    height: size
    Accessible.role: Accessible.Graphic
    Accessible.name: said
    HoverHandler { id: over; enabled: spark.person.length > 0 && !spark.hushed }
    ToolTip.visible: over.hovered && spark.person.length > 0 && !spark.hushed
    ToolTip.delay: 400
    ToolTip.text: said

    Loader {
        anchors.fill: parent
        sourceComponent: spark.known.agent.colour ? picture : drawn
    }

    Component {
        id: picture
        Image {
            source: "marks/" + spark.known.agent.picture.replace("-64.png", ".svg")
            sourceSize: Qt.size(Math.ceil(spark.size * Screen.devicePixelRatio), Math.ceil(spark.size * Screen.devicePixelRatio))
            smooth: true
            fillMode: Image.PreserveAspectFit
        }
    }

    Component {
        id: drawn
        Item {
            layer.enabled: GraphicsInfo.api === GraphicsInfo.Software
            Shape {
                objectName: "agent-shape"
                x: -spark.view[0] * scale
                y: -spark.view[1] * scale
                width: spark.view[0] + spark.view[2]
                height: spark.view[1] + spark.view[3]
                scale: spark.size / spark.view[2]
                transformOrigin: Item.TopLeft
                preferredRendererType: Shape.CurveRenderer
                ShapePath {
                    fillColor: spark.ink
                    fillRule: spark.known.agent.rule === "evenodd" ? ShapePath.OddEvenFill : ShapePath.WindingFill
                    strokeColor: "transparent"
                    strokeWidth: 0
                    PathSvg { path: spark.known.agent.path }
                }
            }
        }
    }
}
