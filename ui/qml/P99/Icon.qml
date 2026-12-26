import QtQuick
import QtQuick.Shapes
import P99

Item {
    id: icon
    property string name: ""
    property color colour: Theme.soft
    property real size: 20
    property color bg: Theme.panel
    property bool slashed: false
    property real pen: 1.8
    readonly property real s: size / 20
    readonly property real line: Math.max(1.5, 1.8 * s)

    width: size
    height: size

    readonly property var drawings: ({"lane-new": {"line": "M8.48 3.17A7 7 0 0 1 11.52 3.17M13.76 4.1A7 7 0 0 1 15.9 6.24M16.83 8.48A7 7 0 0 1 16.83 11.52M15.9 13.76A7 7 0 0 1 13.76 15.9M11.52 16.83A7 7 0 0 1 8.48 16.83M6.24 15.9A7 7 0 0 1 4.1 13.76M3.17 11.52A7 7 0 0 1 3.17 8.48M4.1 6.24A7 7 0 0 1 6.24 4.1", "fill": ""}, "lane-planned": {"line": "M3 10A7 7 0 1 0 17 10A7 7 0 1 0 3 10Z", "fill": ""}, "lane-progress": {"line": "M3 10A7 7 0 1 0 17 10A7 7 0 1 0 3 10Z", "fill": "M10 5.8A4.2 4.2 0 0 1 10 14.2Z"}, "lane-validating": {"line": "M3 10A7 7 0 1 0 17 10A7 7 0 1 0 3 10Z", "fill": "M10 10V5.8A4.2 4.2 0 1 1 5.8 10Z"}, "lane-releasing": {"line": "M3 10A7 7 0 1 0 17 10A7 7 0 1 0 3 10Z", "fill": "M7 10A3 3 0 1 0 13 10A3 3 0 1 0 7 10Z"}, "lane-done": {"line": "", "fill": "M2 10A8 8 0 1 0 18 10A8 8 0 1 0 2 10ZM7.07 9.63L5.73 10.97L9.03 14.27L14.5 8.24L13.1 6.96L8.97 11.53Z"}, "kind-bug": {"line": "M6.4 9.4A3.6 3.6 0 0 1 13.6 9.4V12.6A3.6 3.6 0 0 1 6.4 12.6ZM6.4 9.2L3.6 7.6M6.4 11.6H2.8M6.8 14L4 16M13.6 9.2L16.4 7.6M13.6 11.6H17.2M13.2 14L16 16M8.2 6.1L6.9 3.9M11.8 6.1L13.1 3.9", "fill": ""}, "kind-feature": {"line": "", "fill": "M10 2C10.7 7 13 9.3 18 10C13 10.7 10.7 13 10 18C9.3 13 7 10.7 2 10C7 9.3 9.3 7 10 2Z"}, "kind-improvement": {"line": "M5 10L10 5L15 10M5 15.5L10 10.5L15 15.5", "fill": ""}, "kind-question": {"line": "M2.5 10A7.5 7.5 0 1 0 17.5 10A7.5 7.5 0 1 0 2.5 10ZM7.8 8.1A2.3 2.3 0 1 1 11.2 10.1C10.4 10.6 10 11 10 11.7", "fill": "M8.9 14.2A1.1 1.1 0 1 0 11.1 14.2A1.1 1.1 0 1 0 8.9 14.2Z"}, "kind-task": {"line": "M6 3H14A3 3 0 0 1 17 6V14A3 3 0 0 1 14 17H6A3 3 0 0 1 3 14V6A3 3 0 0 1 6 3ZM6.6 10.3L9 12.7L13.5 7.6", "fill": ""}, "kind-video": {"line": "M5.1 4.3H14.9A2.8 2.8 0 0 1 17.7 7.1V12.9A2.8 2.8 0 0 1 14.9 15.7H5.1A2.8 2.8 0 0 1 2.3 12.9V7.1A2.8 2.8 0 0 1 5.1 4.3Z", "fill": "M8.3 7.2V12.8L13 10Z"}, "play": {"line": "", "fill": "M7 4.6C7 3.8 7.9 3.3 8.6 3.7L16.6 9.1C17.2 9.5 17.2 10.5 16.6 10.9L8.6 16.3C7.9 16.7 7 16.2 7 15.4Z"}, "calendar": {"line": "M5.6 4H14.4A2.6 2.6 0 0 1 17 6.6V14.6A2.6 2.6 0 0 1 14.4 17.2H5.6A2.6 2.6 0 0 1 3 14.6V6.6A2.6 2.6 0 0 1 5.6 4ZM3 8.3H17M7 2.4V5.2M13 2.4V5.2", "fill": ""}, "comment": {"line": "M5.2 3.5H14.8A2.6 2.6 0 0 1 17.4 6.1V11.2A2.6 2.6 0 0 1 14.8 13.8H9.8L6 17V13.8H5.2A2.6 2.6 0 0 1 2.6 11.2V6.1A2.6 2.6 0 0 1 5.2 3.5Z", "fill": ""}, "filters": {"line": "M3 6H10M14.6 6H17M3 14H5.4M10 14H17M10 6A2.3 2.3 0 1 0 14.6 6A2.3 2.3 0 1 0 10 6ZM5.4 14A2.3 2.3 0 1 0 10 14A2.3 2.3 0 1 0 5.4 14Z", "fill": ""}, "nobody": {"line": "M8.61 2.12A8 8 0 0 1 11.39 2.12M13.51 2.81A8 8 0 0 1 15.75 4.44M17.06 6.24A8 8 0 0 1 17.92 8.89M17.92 11.11A8 8 0 0 1 17.06 13.76M15.75 15.56A8 8 0 0 1 13.51 17.19M11.39 17.88A8 8 0 0 1 8.61 17.88M6.49 17.19A8 8 0 0 1 4.25 15.56M2.94 13.76A8 8 0 0 1 2.08 11.11M2.08 8.89A8 8 0 0 1 2.94 6.24M4.25 4.44A8 8 0 0 1 6.49 2.81M7.9 8.2A2.1 2.1 0 1 0 12.1 8.2A2.1 2.1 0 1 0 7.9 8.2ZM6.3 14.3A4 3.4 0 0 1 13.7 14.3", "fill": ""}})
    readonly property var drawing: drawings[name] || null
    readonly property var glyphs: ({ "link": glyphLink, "copy": glyphCopy, "trash": glyphTrash, "plus": glyphPlus, "check": glyphCheck, "cross": glyphCross, "pencil": glyphPencil, "more": glyphMore, "grip": glyphGrip, "sun": glyphSun, "moon": glyphMoon, "display": glyphDisplay, "handset": glyphHandset, "p99": glyphP99, "cog": glyphCog, "refresh": glyphRefresh, "restart": glyphRestart, "cloud": glyphCloud, "image": glyphImage, "eye": glyphEye, "lock": glyphLock, "reply": glyphReply, "smile": glyphSmile, "close": glyphClose, "back": glyphBack, "down": glyphBack, "up": glyphBack, "right": glyphBack, "search": glyphSearch, "board": glyphBoard, "waiting": glyphWaiting, "me": glyphMe, "all": glyphAll, "archive": glyphArchive, "clip": glyphClip, "send": glyphSend, "pin": glyphPin, "unpin": glyphPin, "fold": glyphRail, "unfold": glyphRail, "terminal": glyphTerminal })

    Loader {
        anchors.fill: parent
        sourceComponent: icon.drawing ? glyphDrawn : icon.glyphs[icon.name] || null
    }

    Component {
        id: glyphDrawn
        Shape {
            anchors.fill: parent
            preferredRendererType: Shape.CurveRenderer
            layer.enabled: GraphicsInfo.api === GraphicsInfo.Software
            ShapePath {
                scale: Qt.size(icon.s, icon.s)
                fillColor: "transparent"
                strokeColor: icon.drawing && icon.drawing.line.length ? icon.colour : "transparent"
                strokeWidth: icon.pen * icon.s
                capStyle: ShapePath.RoundCap
                joinStyle: ShapePath.RoundJoin
                PathSvg { path: icon.drawing ? icon.drawing.line : "" }
            }
            ShapePath {
                scale: Qt.size(icon.s, icon.s)
                fillColor: icon.colour
                fillRule: ShapePath.OddEvenFill
                strokeColor: "transparent"
                strokeWidth: 0
                PathSvg { path: icon.drawing ? icon.drawing.fill : "" }
            }
        }
    }

    Component {
        id: glyphPlus
        Item {
            anchors.fill: parent
            Rectangle { anchors.centerIn: parent; width: 14 * icon.s; height: icon.line; radius: height / 2; color: icon.colour }
            Rectangle { anchors.centerIn: parent; width: icon.line; height: 14 * icon.s; radius: width / 2; color: icon.colour }
        }
    }

    Component {
        id: glyphCheck
        Item {
            anchors.fill: parent
            Rectangle { x: 3.6 * icon.s; y: 10.2 * icon.s - height / 2; width: 5.6 * icon.s + height / 2; height: icon.line * 1.15; radius: height / 2; transformOrigin: Item.Left; rotation: 45; color: icon.colour }
            Rectangle { x: 7.6 * icon.s; y: 14.2 * icon.s - height / 2; width: 11.3 * icon.s; height: icon.line * 1.15; radius: height / 2; transformOrigin: Item.Left; rotation: -45; color: icon.colour }
        }
    }

    Component {
        id: glyphCross
        Item {
            anchors.fill: parent
            Rectangle { anchors.centerIn: parent; width: 13 * icon.s; height: icon.line * 1.15; radius: height / 2; rotation: 45; color: icon.colour }
            Rectangle { anchors.centerIn: parent; width: 13 * icon.s; height: icon.line * 1.15; radius: height / 2; rotation: -45; color: icon.colour }
        }
    }

    Component {
        id: glyphPencil
        Shape {
            width: 20
            height: 20
            scale: icon.s
            transformOrigin: Item.TopLeft
            preferredRendererType: Shape.CurveRenderer
            ShapePath {
                fillColor: icon.colour
                strokeColor: "transparent"
                strokeWidth: 0
                PathSvg { path: "M3.39 17.3Q2.46 17.54 2.7 16.61L3.83 12.05Q3.96 11.54 4.34 11.91L8.09 15.66Q8.46 16.04 7.95 16.17ZM5.31 10.94Q4.94 10.57 5.31 10.19L9.43 6.08Q9.8 5.7 10.18 6.08L13.92 9.82Q14.3 10.2 13.92 10.57L9.81 14.69Q9.43 15.06 9.06 14.69ZM15.65 8.85Q15.27 9.22 14.9 8.85L11.15 5.1Q10.78 4.73 11.15 4.35L12.06 3.44A3.18 3.18 0 0 1 16.56 7.94Z" }
            }
        }
    }

    Component {
        id: glyphLink
        Shape {
            width: 20
            height: 20
            scale: icon.s
            transformOrigin: Item.TopLeft
            preferredRendererType: Shape.CurveRenderer
            ShapePath {
                fillColor: "transparent"
                strokeColor: icon.colour
                strokeWidth: 2.81
                capStyle: ShapePath.RoundCap
                joinStyle: ShapePath.RoundJoin
                PathSvg { path: "M11.09 9.44A3.65 3.65 0 0 1 10.84 14.32L9.82 15.34A3.65 3.65 0 0 1 4.66 10.18L5.18 9.66M8.91 10.56A3.65 3.65 0 0 1 9.16 5.68L10.18 4.66A3.65 3.65 0 0 1 15.34 9.82L14.82 10.34" }
            }
        }
    }

    Component {
        id: glyphCopy
        Item {
            anchors.fill: parent
            Rectangle { x: 3 * icon.s; y: 3 * icon.s; width: 10 * icon.s; height: 10 * icon.s; radius: 2.4 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Rectangle { x: 7 * icon.s; y: 7 * icon.s; width: 10 * icon.s; height: 10 * icon.s; radius: 2.4 * icon.s; color: icon.bg; border.width: icon.line; border.color: icon.colour }
        }
    }

    Component {
        id: glyphTrash
        Item {
            anchors.fill: parent
            Rectangle { x: 3 * icon.s; y: 5 * icon.s - height / 2; width: 14 * icon.s; height: icon.line; radius: height / 2; color: icon.colour }
            Rectangle { x: 7.5 * icon.s; y: 2.5 * icon.s; width: 5 * icon.s; height: 3 * icon.s; topLeftRadius: 1.2 * icon.s; topRightRadius: 1.2 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Rectangle { x: 4.8 * icon.s; y: 5 * icon.s; width: 10.4 * icon.s; height: 12.5 * icon.s; bottomLeftRadius: 2.2 * icon.s; bottomRightRadius: 2.2 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Rectangle { x: 8.4 * icon.s - width / 2; y: 8.5 * icon.s; width: icon.line; height: 5.6 * icon.s; radius: width / 2; color: icon.colour }
            Rectangle { x: 11.6 * icon.s - width / 2; y: 8.5 * icon.s; width: icon.line; height: 5.6 * icon.s; radius: width / 2; color: icon.colour }
        }
    }

    Component {
        id: glyphMore
        Item {
            anchors.fill: parent
            Repeater {
                model: 3
                Rectangle { required property int index; x: (4 + index * 6) * icon.s - width / 2 + 0.5 * icon.s; y: 10 * icon.s - height / 2; width: 2.6 * icon.s; height: width; radius: width / 2; color: icon.colour }
            }
        }
    }

    Component {
        id: glyphGrip
        Item {
            anchors.fill: parent
            Repeater {
                model: 6
                Rectangle { required property int index; x: (index % 2 === 0 ? 7.5 : 12.5) * icon.s - width / 2; y: (5 + Math.floor(index / 2) * 5) * icon.s - height / 2; width: 2.6 * icon.s; height: width; radius: width / 2; color: icon.colour }
            }
        }
    }

    Component {
        id: glyphSun
        Item {
            anchors.fill: parent
            Rectangle { x: 6.8 * icon.s; y: 6.8 * icon.s; width: 6.4 * icon.s; height: width; radius: width / 2; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Repeater {
                model: 8
                Item {
                    required property int index
                    anchors.fill: parent
                    rotation: index * 45
                    Rectangle { x: 10 * icon.s - width / 2; y: 1 * icon.s; width: icon.line; height: 2.6 * icon.s; radius: width / 2; color: icon.colour }
                }
            }
        }
    }

    Component {
        id: glyphMoon
        Item {
            anchors.fill: parent
            Rectangle { x: 3 * icon.s; y: 3 * icon.s; width: 14 * icon.s; height: width; radius: width / 2; color: icon.colour }
            Rectangle { x: 7.2 * icon.s; y: 0.6 * icon.s; width: 11.6 * icon.s; height: width; radius: width / 2; color: icon.bg }
        }
    }

    Component {
        id: glyphDisplay
        Item {
            anchors.fill: parent
            Rectangle { x: 2.5 * icon.s; y: 3 * icon.s; width: 15 * icon.s; height: 10.5 * icon.s; radius: 2 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Rectangle { x: 10 * icon.s - width / 2; y: 13 * icon.s; width: icon.line; height: 3.4 * icon.s; color: icon.colour }
            Rectangle { x: 6.5 * icon.s; y: 16.2 * icon.s; width: 7 * icon.s; height: icon.line; radius: height / 2; color: icon.colour }
        }
    }

    Component {
        id: glyphHandset
        Item {
            anchors.fill: parent
            Rectangle { x: 5.25 * icon.s; y: 2.25 * icon.s; width: 9.5 * icon.s; height: 15.5 * icon.s; radius: 2.25 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Rectangle { x: 10 * icon.s - width / 2; y: 5 * icon.s; width: 2.6 * icon.s; height: icon.line * 0.8; radius: height / 2; color: icon.colour }
        }
    }

    Component {
        id: glyphP99
        Shape {
            readonly property real k: icon.size / 239.2
            y: (icon.size - 100 * k) / 2
            width: 239.2
            height: 100
            scale: k
            transformOrigin: Item.TopLeft
            preferredRendererType: Shape.CurveRenderer
            ShapePath {
                fillColor: icon.colour
                strokeColor: "transparent"
                strokeWidth: 0
                PathSvg { path: "M23.5 0L20.9 8L27.9 14L0 100L28 100L40.4 62L53 62L49.3 52.6L68.1 62L76.3 62L82.2 57.6L77.6 50.9L92.1 6.3L97.9 2L96.5 0ZM69.7 27L65.5 40L47.5 40L53.3 22L66.3 22ZM164.5 0L110.5 0L97.2 10L84.2 50L91 60L120.2 60L117.3 52.6L151.8 69.9L153.9 63.2L145.6 50.9L160.1 6.3L165.9 2ZM139.3 22L133.5 40L115.5 40L120 26L125.3 22ZM120.5 80L90.5 80L60.5 64.9L74 100L132 100L134.8 97.9L123.9 69.6ZM178.5 0L232.5 0L239.2 10L213.2 90L200 100L142 100L128.5 64.9L158.5 80L188.5 80L195 60L159 60L152.2 50L165.2 10ZM193.3 22L207.3 22L201.5 40L183.5 40L188 26Z" }
            }
        }
    }

    Component {
        id: glyphCog
        Item {
            anchors.fill: parent
            Repeater {
                model: 8
                Item {
                    required property int index
                    anchors.fill: parent
                    rotation: index * 45
                    Rectangle { x: 10 * icon.s - width / 2; y: 1.6 * icon.s; width: 2.8 * icon.s; height: 3 * icon.s; radius: 0.8 * icon.s; color: icon.colour }
                }
            }
            Rectangle { x: 4.2 * icon.s; y: 4.2 * icon.s; width: 11.6 * icon.s; height: width; radius: width / 2; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Rectangle { x: 7.6 * icon.s; y: 7.6 * icon.s; width: 4.8 * icon.s; height: width; radius: width / 2; color: "transparent"; border.width: icon.line; border.color: icon.colour }
        }
    }

    Component {
        id: glyphRefresh
        Item {
            anchors.fill: parent
            Rectangle { x: 3 * icon.s; y: 3 * icon.s; width: 14 * icon.s; height: width; radius: width / 2; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Rectangle { x: 12 * icon.s; y: 1 * icon.s; width: 6 * icon.s; height: 5 * icon.s; color: icon.bg }
            Rectangle { x: 13 * icon.s; y: 2.4 * icon.s; width: 4.6 * icon.s; height: icon.line; radius: height / 2; color: icon.colour }
            Rectangle { x: 17 * icon.s - width / 2; y: 2.4 * icon.s; width: icon.line; height: 4.6 * icon.s; radius: width / 2; color: icon.colour }
        }
    }

    Component {
        id: glyphCloud
        Item {
            anchors.fill: parent
            Rectangle { x: 2 * icon.s; y: 8 * icon.s; width: 16 * icon.s; height: 8 * icon.s; radius: 4 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Rectangle { x: 6 * icon.s; y: 4 * icon.s; width: 8 * icon.s; height: 8 * icon.s; radius: 4 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Rectangle { x: 6.5 * icon.s; y: 9 * icon.s; width: 7 * icon.s; height: 5 * icon.s; color: icon.bg }
            Rectangle { anchors.centerIn: parent; width: 19 * icon.s; height: icon.line; radius: height / 2; rotation: 40; color: icon.colour; visible: icon.slashed }
        }
    }

    Component {
        id: glyphImage
        Item {
            anchors.fill: parent
            Rectangle { x: 2.5 * icon.s; y: 3.5 * icon.s; width: 15 * icon.s; height: 13 * icon.s; radius: 2 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Rectangle { x: 6 * icon.s; y: 6.5 * icon.s; width: 3 * icon.s; height: width; radius: width / 2; color: icon.colour }
            Rectangle { x: 5 * icon.s; y: 14 * icon.s - height / 2; width: 6 * icon.s; height: icon.line; radius: height / 2; transformOrigin: Item.Left; rotation: -40; color: icon.colour }
            Rectangle { x: 9.5 * icon.s; y: 10.2 * icon.s - height / 2; width: 6.5 * icon.s; height: icon.line; radius: height / 2; transformOrigin: Item.Left; rotation: 35; color: icon.colour }
        }
    }

    Component {
        id: glyphEye
        Item {
            anchors.fill: parent
            Rectangle { anchors.centerIn: parent; width: 12 * icon.s; height: width; rotation: 45; topLeftRadius: width * 0.86; bottomRightRadius: width * 0.86; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Rectangle { anchors.centerIn: parent; width: 4.4 * icon.s; height: width; radius: width / 2; color: icon.colour }
            Rectangle { anchors.centerIn: parent; width: 19 * icon.s; height: icon.line * 2.6; rotation: 40; color: icon.bg; visible: icon.slashed }
            Rectangle { anchors.centerIn: parent; width: 19 * icon.s; height: icon.line; radius: height / 2; rotation: 40; color: icon.colour; visible: icon.slashed }
        }
    }

    Component {
        id: glyphLock
        Item {
            anchors.fill: parent
            Rectangle { x: 4 * icon.s; y: 9 * icon.s; width: 12 * icon.s; height: 9 * icon.s; radius: 2 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Item {
                x: 6.5 * icon.s; y: 3 * icon.s; width: 7 * icon.s; height: 6.2 * icon.s; clip: true
                Rectangle { width: parent.width; height: 12 * icon.s; radius: 3.5 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            }
        }
    }

    Component {
        id: glyphReply
        Item {
            anchors.fill: parent
            Rectangle { x: 4 * icon.s; y: 9 * icon.s - height / 2; width: 5.5 * icon.s; height: icon.line; radius: height / 2; transformOrigin: Item.Left; rotation: -45; color: icon.colour }
            Rectangle { x: 4 * icon.s; y: 9 * icon.s - height / 2; width: 5.5 * icon.s; height: icon.line; radius: height / 2; transformOrigin: Item.Left; rotation: 45; color: icon.colour }
            Rectangle { x: 4 * icon.s; y: 9 * icon.s - height / 2; width: 9 * icon.s; height: icon.line; radius: height / 2; color: icon.colour }
            Item {
                x: 9 * icon.s; y: 9 * icon.s - icon.line / 2; width: 7 * icon.s; height: 7.5 * icon.s; clip: true
                Rectangle { x: -7 * icon.s; width: 14 * icon.s; height: 14 * icon.s; radius: 7 * icon.s; y: -6.5 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            }
        }
    }

    Component {
        id: glyphSmile
        Item {
            anchors.fill: parent
            Rectangle { x: 2.5 * icon.s; y: 2.5 * icon.s; width: 15 * icon.s; height: width; radius: width / 2; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Rectangle { x: 7 * icon.s; y: 7 * icon.s; width: 1.8 * icon.s; height: width; radius: width / 2; color: icon.colour }
            Rectangle { x: 11.2 * icon.s; y: 7 * icon.s; width: 1.8 * icon.s; height: width; radius: width / 2; color: icon.colour }
            Item {
                x: 6 * icon.s; y: 11 * icon.s; width: 8 * icon.s; height: 3.4 * icon.s; clip: true
                Rectangle { y: -4.6 * icon.s; width: 8 * icon.s; height: 8 * icon.s; radius: 4 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            }
        }
    }

    Component {
        id: glyphClose
        Item {
            anchors.fill: parent
            Rectangle { anchors.centerIn: parent; width: 15 * icon.s; height: icon.line; radius: height / 2; rotation: 45; color: icon.colour }
            Rectangle { anchors.centerIn: parent; width: 15 * icon.s; height: icon.line; radius: height / 2; rotation: -45; color: icon.colour }
        }
    }

    Component {
        id: glyphBack
        Item {
            anchors.fill: parent
            rotation: icon.name === "down" ? -90 : icon.name === "up" ? 90 : icon.name === "right" ? 180 : 0
            Rectangle { x: 6.5 * icon.s; y: 10 * icon.s - height / 2; width: 8.5 * icon.s; height: icon.line; radius: height / 2; transformOrigin: Item.Left; rotation: -45; color: icon.colour }
            Rectangle { x: 6.5 * icon.s; y: 10 * icon.s - height / 2; width: 8.5 * icon.s; height: icon.line; radius: height / 2; transformOrigin: Item.Left; rotation: 45; color: icon.colour }
        }
    }

    Component {
        id: glyphTerminal
        Item {
            anchors.fill: parent
            Rectangle { x: 2 * icon.s; y: 3.5 * icon.s; width: 16 * icon.s; height: 13 * icon.s; radius: 2.5 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Rectangle { x: 5.6 * icon.s; y: 7.6 * icon.s - height / 2; width: 4 * icon.s; height: icon.line; radius: height / 2; transformOrigin: Item.Left; rotation: 40; color: icon.colour }
            Rectangle { x: 5.6 * icon.s; y: 12.4 * icon.s - height / 2; width: 4 * icon.s; height: icon.line; radius: height / 2; transformOrigin: Item.Left; rotation: -40; color: icon.colour }
            Rectangle { x: 10.5 * icon.s; y: 12.4 * icon.s - height / 2; width: 4.5 * icon.s; height: icon.line; radius: height / 2; color: icon.colour }
        }
    }

    Component {
        id: glyphSearch
        Item {
            anchors.fill: parent
            Rectangle { x: 2.5 * icon.s; y: 2.5 * icon.s; width: 11 * icon.s; height: width; radius: width / 2; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Rectangle { x: 12 * icon.s; y: 12 * icon.s - height / 2; width: 7 * icon.s; height: icon.line * 1.1; radius: height / 2; transformOrigin: Item.Left; rotation: 45; color: icon.colour }
        }
    }

    Component {
        id: glyphBoard
        Item {
            anchors.fill: parent
            Rectangle { x: 2.5 * icon.s; y: 3 * icon.s; width: 4 * icon.s; height: 14 * icon.s; radius: 1.5 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Rectangle { x: 8 * icon.s; y: 3 * icon.s; width: 4 * icon.s; height: 10 * icon.s; radius: 1.5 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Rectangle { x: 13.5 * icon.s; y: 3 * icon.s; width: 4 * icon.s; height: 12 * icon.s; radius: 1.5 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
        }
    }

    Component {
        id: glyphWaiting
        Item {
            anchors.fill: parent
            Rectangle { x: 2 * icon.s; y: 2 * icon.s; width: 16 * icon.s; height: width; radius: width / 2; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Rectangle { x: 10 * icon.s - width / 2; y: 5.5 * icon.s; width: icon.line; height: 5 * icon.s; radius: width / 2; color: icon.colour }
            Rectangle { x: 10 * icon.s - icon.line / 2; y: 10 * icon.s - height / 2; width: 4 * icon.s; height: icon.line; radius: height / 2; color: icon.colour }
        }
    }

    Component {
        id: glyphMe
        Item {
            anchors.fill: parent
            Rectangle { x: 6.5 * icon.s; y: 2.5 * icon.s; width: 7 * icon.s; height: width; radius: width / 2; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Item {
                x: 3 * icon.s; y: 12 * icon.s; width: 14 * icon.s; height: 6 * icon.s; clip: true
                Rectangle { width: parent.width; height: 12 * icon.s; radius: 6 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            }
        }
    }

    Component {
        id: glyphAll
        Item {
            anchors.fill: parent
            Repeater {
                model: [[2.5, 2.5], [11, 2.5], [2.5, 11], [11, 11]]
                Rectangle { required property var modelData; x: modelData[0] * icon.s; y: modelData[1] * icon.s; width: 6.5 * icon.s; height: width; radius: 1.8 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            }
        }
    }

    Component {
        id: glyphArchive
        Item {
            anchors.fill: parent
            Rectangle { x: 2 * icon.s; y: 3 * icon.s; width: 16 * icon.s; height: 4.5 * icon.s; radius: 1.5 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Rectangle { x: 3.5 * icon.s; y: 7.5 * icon.s; width: 13 * icon.s; height: 9.5 * icon.s; radius: 1.5 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Rectangle { x: 8 * icon.s; y: 10.5 * icon.s; width: 4 * icon.s; height: icon.line; radius: height / 2; color: icon.colour }
        }
    }

    Component {
        id: glyphClip
        Item {
            anchors.fill: parent
            Rectangle { x: 4 * icon.s; y: 2 * icon.s; width: 12 * icon.s; height: 16 * icon.s; radius: 2 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
            Rectangle { x: 7 * icon.s; y: 7 * icon.s; width: 6 * icon.s; height: icon.line; color: icon.colour }
            Rectangle { x: 7 * icon.s; y: 10.5 * icon.s; width: 6 * icon.s; height: icon.line; color: icon.colour }
        }
    }

    Component {
        id: glyphSend
        Item {
            anchors.fill: parent
            Rectangle { anchors.horizontalCenter: parent.horizontalCenter; y: 4 * icon.s; width: icon.line; height: 13 * icon.s; radius: width / 2; color: icon.colour }
            Item {
                anchors.fill: parent
                rotation: 90
                Rectangle { x: 4 * icon.s; y: 10 * icon.s - height / 2; width: 7 * icon.s; height: icon.line; radius: height / 2; transformOrigin: Item.Left; rotation: -45; color: icon.colour }
                Rectangle { x: 4 * icon.s; y: 10 * icon.s - height / 2; width: 7 * icon.s; height: icon.line; radius: height / 2; transformOrigin: Item.Left; rotation: 45; color: icon.colour }
            }
        }
    }

    Component {
        id: glyphPin
        Item {
            anchors.fill: parent
            Item {
                anchors.fill: parent
                rotation: 35
                Rectangle { anchors.horizontalCenter: parent.horizontalCenter; y: 2.5 * icon.s; width: 7 * icon.s; height: 7.5 * icon.s; radius: 1.5 * icon.s; color: "transparent"; border.width: icon.line; border.color: icon.colour }
                Rectangle { anchors.horizontalCenter: parent.horizontalCenter; y: 10 * icon.s - height / 2; width: 11 * icon.s; height: icon.line; radius: height / 2; color: icon.colour }
                Rectangle { anchors.horizontalCenter: parent.horizontalCenter; y: 10 * icon.s; width: icon.line; height: 8 * icon.s; radius: width / 2; color: icon.colour }
            }
            Rectangle { anchors.centerIn: parent; width: 19 * icon.s; height: icon.line * 2.6; rotation: -40; color: icon.bg; visible: icon.slashed || icon.name === "unpin" }
            Rectangle { anchors.centerIn: parent; width: 19 * icon.s; height: icon.line; radius: height / 2; rotation: -40; color: icon.colour; visible: icon.slashed || icon.name === "unpin" }
        }
    }

    Component {
        id: glyphRail
        Shape {
            width: 20
            height: 20
            scale: icon.s
            transformOrigin: Item.TopLeft
            preferredRendererType: Shape.CurveRenderer
            ShapePath {
                fillColor: "transparent"
                strokeColor: icon.colour
                strokeWidth: 2.3
                capStyle: ShapePath.RoundCap
                joinStyle: ShapePath.RoundJoin
                PathSvg { path: icon.name === "unfold" ? "M5.2 3.4H14.8A3 3 0 0 1 17.8 6.4V13.6A3 3 0 0 1 14.8 16.6H5.2A3 3 0 0 1 2.2 13.6V6.4A3 3 0 0 1 5.2 3.4ZM7.4 3.4V16.6M11.4 7.6L13.8 10L11.4 12.4" : "M5.2 3.4H14.8A3 3 0 0 1 17.8 6.4V13.6A3 3 0 0 1 14.8 16.6H5.2A3 3 0 0 1 2.2 13.6V6.4A3 3 0 0 1 5.2 3.4ZM7.4 3.4V16.6M13.8 7.6L11.4 10L13.8 12.4" }
            }
        }
    }

    Component {
        id: glyphRestart
        Shape {
            width: 20
            height: 20
            scale: icon.s
            transformOrigin: Item.TopLeft
            preferredRendererType: Shape.CurveRenderer
            ShapePath {
                fillColor: "transparent"
                strokeColor: icon.colour
                strokeWidth: 2.1
                capStyle: ShapePath.RoundCap
                joinStyle: ShapePath.RoundJoin
                PathSvg { path: "M16.5 10A6.5 6.5 0 1 1 13.25 4.37" }
            }
            ShapePath {
                fillColor: icon.colour
                strokeColor: icon.colour
                strokeWidth: 1
                joinStyle: ShapePath.RoundJoin
                PathSvg { path: "M15.6 5.75L11.3 6.45L14.1 1.75Z" }
            }
        }
    }
}
