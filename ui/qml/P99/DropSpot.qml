import QtQuick
import P99

Item {
    id: spot
    property bool row: false
    property bool eased: false
    objectName: "drop-spot"
    y: Carry.slotY
    height: Carry.slotTall
    Component.onCompleted: eased = true
    Behavior on y { enabled: spot.eased && Theme.normal > 0; NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
    Tag { name: "drop:spot" }

    Rectangle {
        id: bed
        x: spot.row ? Theme.gapMedium : 0
        width: parent.width - x * 2
        height: parent.height
        radius: Theme.radiusCard
        color: Theme.tint(Theme.accent, Theme.dark ? 0.16 : 0.1)
    }

    CardTile {
        x: bed.x
        width: bed.width
        ghost: true
        slot: true
        card: Carry.card
        opacity: 0.45
        layer.enabled: true
        layer.smooth: true
    }

    Rectangle {
        anchors.fill: bed
        radius: Theme.radiusCard
        color: "transparent"
        border.width: 2
        border.color: Theme.accent
    }
}
