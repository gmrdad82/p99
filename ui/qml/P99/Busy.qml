import QtQuick
import P99

QtObject {
    id: work
    property bool busy: false
    property int flight: 0
    readonly property bool flying: busy || Backend.flying(flight)
    property bool waiting: false
    property bool showing: false
    property real shownAt: 0
    property real breath: 1
    property real sweep: 0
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

    property Animation breathing: SequentialAnimation {
        running: work.showing && !Theme.still
        loops: Animation.Infinite
        onStopped: work.breath = 1
        NumberAnimation { target: work; property: "breath"; from: 1; to: 0.4; duration: work.period / 2; easing.type: Easing.InOutSine }
        NumberAnimation { target: work; property: "breath"; from: 0.4; to: 1; duration: work.period / 2; easing.type: Easing.InOutSine }
    }

    property Animation sweeping: SequentialAnimation {
        running: work.showing && !Theme.still
        loops: Animation.Infinite
        onStopped: work.sweep = 0
        NumberAnimation { target: work; property: "sweep"; from: 0; to: 1; duration: work.period / 2; easing.type: Easing.InOutSine }
        NumberAnimation { target: work; property: "sweep"; from: 1; to: 0; duration: work.period / 2; easing.type: Easing.InOutSine }
    }
}
