import QtQuick
import QtQuick.Controls.Basic
import P99

ComboBox {
    id: box
    property int face: Theme.control
    property int at: -2
    property bool kinds: false
    property bool marks: false
    readonly property int markSize: 18
    property var dots: []
    property bool squareDots: false
    readonly property string shownKind: kinds && currentIndex >= 0 && model && model[currentIndex] ? model[currentIndex].id || "" : ""
    readonly property string shownMark: marks && currentIndex >= 0 && model && model[currentIndex] ? model[currentIndex].id || "" : ""
    readonly property real inset: face / 2
    readonly property int row: Theme.touch ? 44 : 34
    implicitHeight: Theme.reach(face)
    font.family: Theme.sans
    font.pixelSize: Theme.controlText
    leftPadding: inset
    rightPadding: inset + 8 + 6
    onAtChanged: if (at > -2) currentIndex = at
    onModelChanged: if (at > -2 && currentIndex !== at) currentIndex = at
    focusPolicy: Theme.touch ? Qt.NoFocus : Qt.StrongFocus

    function dotAt(i) {
        return dots && i >= 0 && i < dots.length ? dots[i] : null
    }

    contentItem: Item {
        implicitWidth: shownText.implicitWidth + (shownMark.visible ? shownMark.width + 8 : 0)
        implicitHeight: shownText.implicitHeight
        Item {
            id: shownMark
            visible: box.shownKind.length > 0 || box.shownMark.length > 0 || box.dotAt(box.currentIndex) !== null
            width: box.marks ? box.markSize : 14
            height: width
            anchors.verticalCenter: parent.verticalCenter
            Mark {
                objectName: "combo-mark"
                visible: box.shownMark.length > 0
                value: box.shownMark
                size: box.markSize
            }
            KindDot {
                objectName: "combo-kind"
                visible: box.shownKind.length > 0
                kind: box.shownKind.length ? box.shownKind : "task"
                size: 14
            }
            Rectangle {
                objectName: "combo-dot"
                visible: box.shownKind.length === 0 && box.shownMark.length === 0 && box.dotAt(box.currentIndex) !== null
                anchors.centerIn: parent
                width: 10
                height: 10
                radius: box.squareDots ? Theme.spaceRadius(width) : width / 2
                color: box.dotAt(box.currentIndex) || "transparent"
            }
        }
        Words {
            id: shownText
            x: shownMark.visible ? shownMark.width + 8 : 0
            width: parent.width - x
            height: parent.height
            text: box.displayText
            strong: true
            elide: Text.ElideRight
            verticalAlignment: Text.AlignVCenter
        }
    }

    indicator: Icon {
        objectName: "chevron"
        name: "down"
        size: 14
        colour: Theme.faint
        x: box.width - box.inset - width / 2
        anchors.verticalCenter: parent.verticalCenter
        rotation: box.popup.visible ? 180 : 0
        Behavior on rotation { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
    }

    background: Rectangle {
        objectName: Theme.shape("pill", box.face)
        anchors.centerIn: parent
        width: parent.width
        height: box.face
        radius: Theme.pill(height)
        color: box.down || box.popup.visible ? Theme.lifted : hoverArea.hovered ? Theme.lifted : Theme.raised
        border.width: box.visualFocus ? 2 : 1
        border.color: box.visualFocus ? Theme.accent : Theme.hairline
        HoverHandler { id: hoverArea; enabled: box.enabled; cursorShape: Qt.PointingHandCursor }
    }

    delegate: ItemDelegate {
        id: option
        required property var modelData
        required property int index
        readonly property bool current: box.currentIndex === index
        objectName: "combo-option"
        width: ListView.view ? ListView.view.width : box.width
        height: box.row
        padding: 0
        hoverEnabled: true
        Accessible.name: option.modelData && option.modelData.aria ? option.modelData.aria : label.text
        Accessible.checked: current
        contentItem: Item {
            Item {
                id: mark
                x: 12
                width: box.marks ? box.markSize : 14
                height: width
                anchors.verticalCenter: parent.verticalCenter
                visible: box.marks || (box.kinds && !!option.modelData.id) || box.dotAt(option.index) !== null
                Mark {
                    objectName: "combo-mark"
                    visible: box.marks && !!option.modelData.id
                    value: box.marks && option.modelData.id ? option.modelData.id : ""
                    size: box.markSize
                }
                KindDot {
                    objectName: "combo-kind"
                    visible: box.kinds && !!option.modelData.id
                    kind: box.kinds && option.modelData.id ? option.modelData.id : "task"
                    size: 14
                }
                Rectangle {
                    objectName: "combo-dot"
                    visible: !box.kinds && !box.marks && box.dotAt(option.index) !== null
                    anchors.centerIn: parent
                    width: 10
                    height: 10
                    radius: box.squareDots ? Theme.spaceRadius(width) : width / 2
                    color: box.dotAt(option.index) || "transparent"
                }
            }
            Words {
                id: label
                x: mark.visible ? mark.x + mark.width + 10 : 14
                width: parent.width - x - 36
                anchors.verticalCenter: parent.verticalCenter
                text: box.textRole ? option.modelData[box.textRole] : option.modelData
                strong: option.current
                size: Theme.touch ? Theme.body + 1 : Theme.body
            }
            Icon {
                objectName: "combo-tick"
                visible: option.current
                name: "check"
                size: 16
                colour: Theme.accent
                bg: Theme.panel
                anchors.right: parent.right
                anchors.rightMargin: 12
                anchors.verticalCenter: parent.verticalCenter
            }
        }
        background: Rectangle {
            radius: Theme.radiusSmall
            color: option.highlighted || option.hovered || option.pressed ? Theme.raised : "transparent"
        }
        highlighted: box.highlightedIndex === index
    }

    Connections {
        target: box.popup
        function onOpened() { Nav.menu = box.popup }
        function onClosed() { if (Nav.menu === box.popup) Nav.menu = null }
    }
    popup.popupType: Popup.Item
    popup.y: box.height + 4
    popup.width: Math.max(box.width, 200)
    popup.margins: 8
    popup.padding: 6
    popup.height: Math.min(box.count * (box.row + 2) - 2 + 12, (box.Window.height || 600) - 16)
    popup.contentItem: ListView {
        clip: true
        model: box.delegateModel
        currentIndex: box.highlightedIndex
        boundsBehavior: Flickable.StopAtBounds
        spacing: 2
        ScrollIndicator.vertical: ScrollIndicator {}
    }
    popup.background: MenuPanel { objectName: "combo-panel" }
    popup.enter: Transition {
        NumberAnimation { property: "opacity"; from: 0; to: 1; duration: Theme.fast; easing.type: Theme.easing }
        NumberAnimation { property: "scale"; from: 0.97; to: 1; duration: Theme.fast; easing.type: Theme.easing }
    }
    popup.exit: Transition {
        NumberAnimation { property: "opacity"; from: 1; to: 0; duration: Theme.fast; easing.type: Theme.easing }
    }
}
