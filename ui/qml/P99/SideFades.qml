import QtQuick
import P99

Item {
    id: sides
    required property Flickable view
    required property Item held
    property int size: 56
    readonly property var cut: {
        const from = view.contentX
        for (const one of held.children) {
            if (!one.visible || one.width <= 0 || one.x >= from || one.x + one.width <= from)
                continue
            return { gone: from - one.x, left: one.x + one.width - from }
        }
        return { gone: 0, left: 0 }
    }
    readonly property real rest: {
        const to = view.contentX + view.width
        for (const one of held.children)
            if (one.visible && one.width > 0 && one.x < to && one.x + one.width > to)
                return one.x + one.width - to
        return 0
    }
    x: view.contentX
    width: view.width
    height: view.height

    Rectangle {
        objectName: "fade:left"
        width: Math.min(sides.size, sides.cut.left)
        height: parent.height
        opacity: Math.min(1, Math.max(0, sides.cut.gone - 2) / sides.size)
        visible: opacity > 0 && width > 0
        gradient: Gradient {
            orientation: Gradient.Horizontal
            GradientStop { position: 0; color: Theme.ground }
            GradientStop { position: 1; color: Theme.tint(Theme.ground, 0) }
        }
    }

    Rectangle {
        objectName: "fade:right"
        anchors.right: parent.right
        width: sides.size
        height: parent.height
        opacity: Math.min(1, Math.max(0, sides.rest - 2) / sides.size)
        visible: opacity > 0
        gradient: Gradient {
            orientation: Gradient.Horizontal
            GradientStop { position: 0; color: Theme.tint(Theme.ground, 0) }
            GradientStop { position: 1; color: Theme.ground }
        }
    }
}
