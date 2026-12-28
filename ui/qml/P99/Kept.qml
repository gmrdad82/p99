import QtQuick
import P99

Item {
    id: kept
    default property alias inside: room.data
    property bool wanted: true
    property bool on: false
    readonly property var window: Window.window
    readonly property point own: Qt.point(x + (parent ? parent.x : 0), y + (parent ? parent.y : 0))
    readonly property real density: Stage.density
    readonly property point stretch: Stage.stretch
    property point was: Qt.point(-1, -1)
    property point slip: Qt.point(0, 0)
    readonly property size pixels: Qt.size(whole(slip.x + width, stretch.x), whole(slip.y + height, stretch.y))

    function whole(length, by) { return Math.ceil(length * by * density - 0.01) }

    function short(at, by) {
        const far = at * by * density
        return Math.max(0, far - Math.floor(far + 0.01)) / (by * density)
    }

    function place() {
        const at = mapToItem(null, 0, 0)
        const same = Math.abs(at.x - was.x) <= 0.001 && Math.abs(at.y - was.y) <= 0.001
        if (!same)
            was = at
        if (on && !fits()) {
            on = false
            Stage.soon(160)
        }
        return same
    }

    function fits() {
        return Math.abs(short(was.x, stretch.x) - slip.x) <= 0.001 && Math.abs(short(was.y, stretch.y) - slip.y) <= 0.001
    }

    function settle() {
        if (!place())
            return false
        if (!on) {
            slip = Qt.point(short(was.x, stretch.x), short(was.y, stretch.y))
            on = width > 0 && height > 0
        }
        return true
    }

    function redraw() {
        on = false
        Stage.soon(160)
    }

    onOwnChanged: if (on) place()
    onOnChanged: Stage.stale = true
    onWantedChanged: {
        if (!wanted)
            on = false
        else if (Stage.keeps)
            Stage.soon(160)
    }
    onDensityChanged: redraw()
    onStretchChanged: redraw()
    onWindowChanged: if (window) Stage.keep(kept)
    Component.onCompleted: if (window) Stage.keep(kept)
    Component.onDestruction: Stage.drop(kept)

    Item {
        id: shift
        x: kept.on ? -kept.slip.x : 0
        y: kept.on ? -kept.slip.y : 0
        transform: Scale { xScale: kept.on ? 1 / kept.stretch.x : 1; yScale: kept.on ? 1 / kept.stretch.y : 1 }

        Item {
            width: kept.on ? kept.pixels.width / kept.density : kept.width
            height: kept.on ? kept.pixels.height / kept.density : kept.height
            layer.enabled: kept.on && (Stage.keepsInSoftware || GraphicsInfo.api !== GraphicsInfo.Software)
            layer.smooth: true
            layer.textureSize: kept.pixels

            Item {
                id: room
                x: -shift.x * (kept.on ? kept.stretch.x : 1)
                y: -shift.y * (kept.on ? kept.stretch.y : 1)
                width: kept.width
                height: kept.height
                transform: Scale { xScale: kept.on ? kept.stretch.x : 1; yScale: kept.on ? kept.stretch.y : 1 }
            }
        }
    }
}
