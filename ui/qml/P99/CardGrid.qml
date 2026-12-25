import QtQuick
import QtQuick.Controls.Basic
import P99

GridView {
    id: grid
    property bool whole: false
    property bool lanes: false
    property string match: ""
    property string tag: "grid"
    readonly property bool narrow: Nav.cls === "narrow"
    readonly property int least: Theme.laneFixed(width - Theme.gap) - Theme.gap * 2
    readonly property int columns: Math.max(1, Math.floor(width / (least + Theme.gap)))
    readonly property real foot: lanes ? Theme.fit(30) : 0

    property int measured: 0
    readonly property var most: { measured; Theme.body; Theme.sans; return CardShape.most(model, cellWidth - Theme.gap, narrow) }

    signal stepped(Item tile)

    function measure() { ++measured }

    Connections {
        target: grid.model
        function onDataChanged() { Qt.callLater(grid.measure) }
        function onRowsInserted() { Qt.callLater(grid.measure) }
        function onRowsRemoved() { Qt.callLater(grid.measure) }
        function onModelReset() { Qt.callLater(grid.measure) }
    }

    flickDeceleration: Theme.flickDeceleration
    maximumFlickVelocity: Theme.flickVelocity
    boundsBehavior: Flickable.StopAtBounds
    interactive: !whole
    height: whole ? Math.max(0, contentHeight - Theme.gap) : 0
    cellWidth: Math.max(1, Math.floor(width / columns))
    cellHeight: Math.ceil(ruler.implicitHeight) + Theme.gap
    reuseItems: !whole
    highlightFollowsCurrentItem: !whole
    activeFocusOnTab: count > 0
    keyNavigationEnabled: false
    onActiveFocusChanged: if (activeFocus) step(Math.max(0, currentIndex))

    function step(to) {
        if (!count)
            return
        currentIndex = Math.max(0, Math.min(count - 1, to))
        if (!whole)
            positionViewAtIndex(currentIndex, GridView.Contain)
        if (currentItem)
            stepped(currentItem)
    }

    Keys.onPressed: e => {
        if (e.modifiers & (Qt.ControlModifier | Qt.MetaModifier | Qt.AltModifier))
            return
        const k = e.key, t = e.text, at = Math.max(0, currentIndex)
        if (k === Qt.Key_Left || t === "k")
            step(at - 1)
        else if (k === Qt.Key_Right || t === "j")
            step(at + 1)
        else if (k === Qt.Key_Up)
            step(at < columns ? at : at - columns)
        else if (k === Qt.Key_Down)
            step(Math.floor(at / columns) === Math.floor((count - 1) / columns) ? at : at + columns)
        else if ((k === Qt.Key_Return || k === Qt.Key_Enter || k === Qt.Key_Space) && currentItem)
            Nav.open(currentItem.cardKey, currentItem.card.space)
        else
            return
        e.accepted = true
    }

    CardTile {
        id: ruler
        visible: false
        ghost: true
        row: grid.narrow
        width: grid.cellWidth - Theme.gap
        blankLines: grid.most.lines
        blankStrip: grid.most.strip
        apron: grid.foot
    }

    delegate: CardTile {
        id: tile
        required property var model
        required property int index
        objectName: "grid-card"
        width: grid.cellWidth - Theme.gap
        height: grid.cellHeight - Theme.gap
        card: model
        row: grid.narrow
        fixed: true
        highlight: grid.match
        apron: grid.foot
        chosen: grid.activeFocus && index === grid.currentIndex
        GridView.onReused: reuse()
        GridView.onPooled: pool()
        Tag { name: grid.tag + ":" + tile.key }

        Item {
            visible: grid.lanes
            x: tile.stripe
            y: tile.height - tile.apron
            width: tile.width - tile.stripe - tile.line
            height: Math.max(0, tile.apron - tile.line)
            Rectangle {
                anchors.fill: parent
                bottomLeftRadius: Math.max(0, tile.radius - tile.stripe - tile.line)
                bottomRightRadius: Math.max(0, tile.radius - tile.line)
                color: Qt.tint(tile.surfaceEnd, Theme.tint(Theme.soft, Theme.dark ? 0.07 : 0.036))
            }
            Rectangle { width: parent.width; height: Theme.px(1); color: Theme.tint(Theme.soft, Theme.dark ? 0.3 : 0.2) }
            Words {
                objectName: "grid-lane"
                x: tile.inset - tile.stripe
                width: parent.width - x - tile.pad
                anchors.verticalCenter: parent.verticalCenter
                text: tile.card ? Backend.laneLabel(tile.card.lane) : ""
                size: Theme.small
                strong: true
                tone: "soft"
            }
        }
    }
}
