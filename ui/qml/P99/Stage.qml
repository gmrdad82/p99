pragma Singleton
import QtQuick
import QtQuick.Window

QtObject {
    id: stage

    property bool keeps: Qt.platform.os !== "ios" && Qt.platform.os !== "android"
    property bool keepsInSoftware: false
    property var window: null
    readonly property real density: window && window.devicePixelRatio ? window.devicePixelRatio : window && window.screen ? window.screen.devicePixelRatio : 1
    readonly property point stretch: window && window.width > 0 && window.height > 0 ? Qt.point(Math.round(window.width * density) / (window.width * density), Math.round(window.height * density) / (window.height * density)) : Qt.point(1, 1)
    property int state: Qt.application.state
    readonly property int margin: 120
    readonly property int unseenAfter: 120
    readonly property var marks: new Set()
    readonly property var pictures: new Set()
    property var groups: []
    property bool stale: true
    property int lit: 0
    property int undrawn: 0
    property bool ticked: false

    property Timer clock: Timer {
        interval: stage.state === Qt.ApplicationActive ? 17 : 34
        repeat: true
        running: stage.lit > 0
        onTriggered: stage.beat()
    }

    property Timer sorting: Timer { onTriggered: stage.sort() }

    property Connections frames: Connections {
        target: stage.window
        function onAfterAnimating() { stage.drawn() }
    }

    function join(mark) {
        marks.add(mark)
        Qt.callLater(look)
    }

    function leave(mark) {
        if (!marks.delete(mark))
            return
        mark.lit = false
        Qt.callLater(look)
    }

    function keep(picture) {
        if (!keeps)
            return
        pictures.add(picture)
        stale = true
        soon(160)
    }

    function drop(picture) {
        pictures.delete(picture)
        stale = true
    }

    function soon(wait) {
        if (sorting.running && sorting.interval <= wait)
            return
        sorting.interval = wait
        sorting.restart()
    }

    function seen(item, spare) {
        if (!item || !item.visible)
            return false
        let left = 0, top = 0, right = item.width, bottom = item.height
        for (let at = item; at; at = at.parent) {
            if (at.opacity <= 0)
                return false
            if (at !== item && (at.clip || !at.parent)) {
                left = Math.max(left, -spare)
                top = Math.max(top, -spare)
                right = Math.min(right, at.width + spare)
                bottom = Math.min(bottom, at.height + spare)
                if (left >= right || top >= bottom)
                    return false
            }
            left += at.x
            right += at.x
            top += at.y
            bottom += at.y
        }
        return true
    }

    function look() {
        let n = 0
        for (const mark of marks) {
            if (mark.window && mark.window !== window)
                window = mark.window
            mark.lit = seen(mark.mark, 0)
            if (mark.lit)
                ++n
        }
        const shown = window && window.visibility !== Window.Hidden && window.visibility !== Window.Minimized
        lit = shown ? n : 0
    }

    function beat() {
        if (++undrawn > unseenAfter) {
            lit = 0
            return
        }
        look()
        const now = Date.now()
        for (const mark of marks)
            if (mark.lit)
                mark.now = now
        ticked = true
    }

    function drawn() {
        undrawn = 0
        if (lit === 0 && marks.size > 0)
            look()
        follow()
        if (pictures.size > 0)
            soon(ticked ? 1000 : 160)
        ticked = false
    }

    function follow() {
        if (stale) {
            const found = new Map()
            for (const picture of pictures) {
                if (!picture.on)
                    continue
                picture.place()
                const ground = picture.parent ? picture.parent.parent : null
                if (!ground)
                    continue
                if (!found.has(ground)) {
                    const at = ground.mapToItem(null, 0, 0)
                    found.set(ground, { ground: ground, x: at.x, y: at.y, pictures: [] })
                }
                found.get(ground).pictures.push(picture)
            }
            groups = Array.from(found.values())
            stale = false
            return
        }
        for (const group of groups) {
            const at = group.ground.mapToItem(null, 0, 0)
            if (at.x === group.x && at.y === group.y)
                continue
            group.x = at.x
            group.y = at.y
            for (const picture of group.pictures)
                if (picture.on)
                    picture.place()
        }
    }

    function sort() {
        let moving = false
        for (const picture of pictures) {
            if (picture.window && picture.window !== window)
                window = picture.window
            if (picture.wanted && seen(picture, margin))
                moving = !picture.settle() || moving
            else
                picture.on = false
        }
        if (moving)
            soon(160)
    }
}
