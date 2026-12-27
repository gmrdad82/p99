import QtQuick
import P99

QtObject {
    id: work
    property Item mark: null
    property bool busy: false
    property int flight: 0
    readonly property bool flying: busy || Backend.flying(flight)
    property bool waiting: false
    property bool showing: false
    property real shownAt: 0
    readonly property real sweep: pulse.wanted ? pulse.wave(period) : 0
    readonly property real breath: 1 - 0.6 * sweep
    readonly property int appearAfter: 150
    readonly property int holdAtLeast: 300
    readonly property int period: 1200

    function track(id) {
        if (id > 0) {
            flight = id
            if (Backend.flying(id))
                waiting = true
        }
        return id
    }

    onFlyingChanged: {
        if (flying) {
            waiting = true
            settle.stop()
            if (!showing)
                appear.restart()
        } else if (showing) {
            settle.interval = Math.max(1, holdAtLeast - (Date.now() - shownAt))
            settle.restart()
        } else {
            appear.stop()
            waiting = false
        }
    }

    property Timer appear: Timer {
        interval: work.appearAfter
        onTriggered: if (work.flying) { work.showing = true; work.shownAt = Date.now() }
    }

    property Timer settle: Timer {
        onTriggered: if (!work.flying) { work.showing = false; work.waiting = false }
    }

    property Pulse pulse: Pulse { mark: work.mark; wanted: work.showing && !Theme.still }
}
