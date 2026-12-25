import QtQuick
import P99

Item {
    id: shimmer
    property string text: ""
    property color colour: Theme.accent
    property color glint: Theme.ink
    property real depth: Theme.dark ? 0.72 : 0.62
    property int size: Theme.small
    property bool strong: true
    property string seed: ""
    property bool running: visible
    readonly property int stir: Math.abs(hash(seed + "|" + text.length))
    property int period: 2100 + stir % 520
    property real low: 1
    property real offset: (stir % 997) / 997
    property real phase: 0
    readonly property real at: 0.5 - 0.5 * Math.cos(Math.PI * ((phase + offset) % 1))
    readonly property real band: Math.max(whole.implicitWidth / 3, size * 2)
    readonly property real centre: -band + at * (whole.implicitWidth + band * 2)

    objectName: "shimmer"
    implicitWidth: whole.implicitWidth
    implicitHeight: whole.implicitHeight
    clip: width < implicitWidth - 0.5

    function hash(s) {
        let h = 7
        for (let i = 0; i < s.length; ++i)
            h = (h * 31 + s.charCodeAt(i)) | 0
        return h
    }

    function lift(x) {
        const d = Math.abs(x - centre) / band
        if (d >= 1)
            return 0
        const c = Math.cos(d * Math.PI / 2)
        return c * c
    }

    function spot(index, font) {
        return metrics.advanceWidth(text.slice(0, index))
    }

    function tone(x) {
        if (low < 1)
            return Qt.rgba(colour.r, colour.g, colour.b, colour.a * (low + (1 - low) * lift(x)))
        return Qt.tint(colour, Qt.rgba(glint.r, glint.g, glint.b, lift(x) * depth))
    }

    Words {
        id: whole
        visible: false
        text: shimmer.text
        size: shimmer.size
        strong: shimmer.strong
        elide: Text.ElideNone
    }

    FontMetrics { id: metrics; font: whole.font }

    Repeater {
        model: shimmer.visible ? shimmer.text.length : 0
        delegate: Words {
            required property int index
            readonly property real lead: shimmer.spot(index, metrics.font)
            x: lead
            height: shimmer.height
            text: shimmer.text.charAt(index)
            size: shimmer.size
            strong: shimmer.strong
            elide: Text.ElideNone
            color: shimmer.tone(lead + implicitWidth / 2)
        }
    }

    Timer {
        id: beat
        objectName: "shimmer-beat"
        interval: Qt.application.state === Qt.ApplicationActive ? 16 : 33
        repeat: true
        running: shimmer.running && !Theme.still
        onTriggered: shimmer.phase = (Date.now() % shimmer.period) / shimmer.period
    }
}
