import QtQuick
import P99

Item {
    id: icon
    property string name: ""
    property color colour: Theme.soft
    property real size: 20
    property color bg: Theme.panel
    property bool slashed: false
    readonly property real s: size / 20
    readonly property real line: Math.max(1.5, 1.8 * s)

    width: size
    height: size

    readonly property var glyphs: ({ "link": glyphLink, "copy": glyphCopy, "trash": glyphTrash, "plus": glyphPlus, "check": glyphCheck, "cross": glyphCross, "pencil": glyphPencil, "more": glyphMore, "grip": glyphGrip, "sun": glyphSun, "moon": glyphMoon, "display": glyphDisplay, "cog": glyphCog, "refresh": glyphRefresh, "cloud": glyphCloud, "image": glyphImage, "eye": glyphEye, "lock": glyphLock, "reply": glyphReply, "smile": glyphSmile, "close": glyphClose, "back": glyphBack, "down": glyphBack, "up": glyphBack, "right": glyphBack, "search": glyphSearch, "board": glyphBoard, "waiting": glyphWaiting, "me": glyphMe, "all": glyphAll, "archive": glyphArchive, "clip": glyphClip, "send": glyphSend, "pin": glyphPin, "unpin": glyphPin })

    Loader {
        anchors.fill: parent
        sourceComponent: icon.glyphs[icon.name] || null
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
        Item {
            anchors.fill: parent
            Rectangle { x: 4 * icon.s; y: 16 * icon.s - height / 2; width: 15 * icon.s; height: 3.6 * icon.s; radius: 1 * icon.s; transformOrigin: Item.Left; rotation: -45; color: "transparent"; border.width: icon.line; border.color: icon.colour }
        }
    }

    Component {
        id: glyphLink
        Item {
            anchors.fill: parent
            Item {
                anchors.centerIn: parent
                width: 19 * icon.s
                height: 7.4 * icon.s
                rotation: -45
                Rectangle { x: 0; width: 11.4 * icon.s; height: parent.height; radius: height / 2; color: "transparent"; border.width: icon.line; border.color: icon.colour }
                Rectangle { x: parent.width - width; width: 11.4 * icon.s; height: parent.height; radius: height / 2; color: "transparent"; border.width: icon.line; border.color: icon.colour }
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
}
