import QtQuick
import P99

Item {
    id: fan
    objectName: "all-spaces"
    property var model: Backend.spaces
    property real size: 32
    property int most: 3
    property color ring: Theme.panel
    property bool lift: false
    property bool open: true
    property real chipShare: most > 3 ? 0.72 : 0.62
    property real stepShare: 0.3
    property real tilt: 5
    readonly property int total: model ? model.count : 0
    readonly property int shown: Math.min(total, most)
    readonly property int more: Math.max(0, total - most)
    readonly property real chip: Math.round(size * (shown > 1 ? chipShare : 1))
    readonly property real step: shown > 1 ? (most > 3 ? Math.round(chip * stepShare) : (size - chip) / (shown - 1)) : 0
    readonly property real ringWidth: Math.max(1, Math.round(size / 18))
    property bool awake: false
    readonly property real spread: awake && visible && open ? (lift || hover.hovered ? 1.3 : 1) : 0
    property real shownSpread: spread
    Behavior on shownSpread { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
    width: shown > 1 ? chip + step * (shown - 1) : size
    height: size
    Component.onCompleted: Qt.callLater(() => fan.awake = true)

    HoverHandler { id: hover }

    Repeater {
        model: fan.model
        delegate: Item {
            id: card
            required property int index
            required property string slug
            required property string name
            required property int tint
            required property string icon
            readonly property real middle: (fan.shown - 1) / 2
            readonly property real angle: (index - middle) * fan.tilt * fan.shownSpread
            visible: index < fan.shown
            objectName: "fan-chip"
            width: fan.chip
            height: fan.chip
            z: fan.shown - index
            x: (fan.shown > 1 ? 0 : (fan.size - fan.chip) / 2) + index * fan.step * fan.shownSpread
            y: (fan.size - fan.chip) / 2 + (1 - Math.cos(angle * Math.PI / 180)) * fan.chip * 1.6
            rotation: angle
            Rectangle {
                anchors.centerIn: parent
                width: parent.width + fan.ringWidth * 2
                height: width
                radius: Theme.spaceRadius(fan.chip) + fan.ringWidth
                color: fan.ring
                visible: fan.shown > 1
            }
            SpaceBadge { anchors.fill: parent; letters: card.index === 0 || fan.shown === 1; size: fan.chip; space: card.slug; row: ({ slug: card.slug, name: card.name, tint: card.tint, icon: card.icon }) }
        }
    }

    Rectangle {
        objectName: "fan-more"
        visible: fan.more > 0
        z: fan.most + 1
        height: Math.max(10, Math.round(fan.size * 0.36))
        width: Math.max(height, moreText.implicitWidth + height * 0.5)
        radius: Theme.pill(height)
        x: fan.width - width + fan.ringWidth + (fan.shown - 1) * fan.step * (fan.shownSpread - 1)
        y: fan.size - height + fan.ringWidth
        color: Theme.lifted
        border.width: fan.ringWidth
        border.color: fan.ring
        InkCentred { id: moreText; objectName: "fan-more-text"; text: "+" + fan.more; strong: true; size: Math.max(8, Math.round(fan.size * 0.26)); color: Theme.ink }
    }
}
