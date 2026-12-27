pragma Singleton
import QtQuick

QtObject {
    id: voices
    property var side: typeof p99Voice !== "undefined" ? p99Voice : null
    readonly property bool can: side !== null && side.available
    property string about: ""
    property bool goes: false
    readonly property bool asking: can && side.stage === "asking"
    readonly property bool running: can && (side.stage === "recording" || side.stage === "ending")
    readonly property bool recording: running && about === Nav.ref
    readonly property var held: Drafts.get("voice:" + Nav.ref, null)
    readonly property bool any: recording || held !== null
    readonly property int taken: can ? side.taken : 0
    signal ready()

    function clock(ms) {
        const s = Math.max(0, Math.round(ms / 1000))
        return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0")
    }

    function press() {
        if (!can || asking)
            return
        if (recording) {
            finish(false)
        } else if (!running && held === null && Nav.ref.length) {
            about = Nav.ref
            goes = false
            side.record()
        }
    }

    function finish(send) {
        goes = goes || send
        side.finish()
    }

    function discard() {
        if (recording) {
            side.discard()
        } else if (held) {
            const path = held.path
            Drafts.drop("voice:" + Nav.ref)
            side.remove(path)
        }
    }

    function sent(where, path) {
        const was = Drafts.get("voice:" + where, null)
        if (was && was.path === path)
            Drafts.drop("voice:" + where)
        if (can)
            side.remove(path)
    }

    function leave() {
        if (!can)
            return
        if (asking)
            side.discard()
        else if (running && about !== Nav.ref)
            side.finish()
        side.pause()
    }

    property Connections cards: Connections {
        target: Nav
        function onRefChanged() { voices.leave() }
    }

    property Connections renames: Connections {
        target: Backend
        function onCardRenamed(from, to) {
            if (voices.about === from)
                voices.about = to
        }
    }

    property Connections sounds: Connections {
        target: voices.side
        function onHeard(path, ms) {
            const go = voices.goes && voices.about === Nav.ref
            voices.goes = false
            Drafts.put("voice:" + voices.about, { path: path, ms: ms }, null)
            if (go)
                voices.ready()
        }
        function onRefused(why) {
            voices.goes = false
            Backend.failed(why)
        }
    }
}
