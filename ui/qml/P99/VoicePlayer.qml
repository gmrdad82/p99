import QtQuick
import P99

Item {
    id: player
    property string path: ""
    property int file: 0
    property int ms: 0
    readonly property var side: Voices.side
    readonly property var kept: path.length ? null : Backend.fileOf(file)
    readonly property string source: path.length ? path : Backend.fileShown[file] || ""
    readonly property bool mine: Voices.can && source.length > 0 && side.source === source
    readonly property bool sounding: mine && side.sounding
    readonly property real at: mine ? side.at : 0
    property bool wanted: false
    property bool broken: false
    readonly property bool failed: broken || !path.length && !!Backend.fileFailed[file]

    objectName: "voice-player"
    height: Math.max(Theme.tap, button.height) + 4

    function start(from) {
        broken = false
        if (!source.length) {
            wanted = true
            if (Backend.fileFailed[file])
                Backend.retryFile(file)
            else
                Backend.wantFile(file)
        } else if (Voices.can) {
            side.play(source, kept ? kept.contentType : "", ms, from)
        } else {
            Backend.openAttachment(file, [file])
        }
    }

    function press() {
        if (sounding)
            side.pause()
        else
            start(at)
    }

    function seek(part) {
        if (Voices.can && source.length)
            start(Math.max(0, Math.min(0.98, part)))
    }

    onSourceChanged: {
        if (!wanted || !source.length)
            return
        wanted = false
        start(0)
    }

    Connections {
        target: Voices.side
        function onUnplayable(source) {
            if (source === player.source)
                player.broken = true
        }
    }

    Rectangle {
        anchors.fill: parent
        radius: Math.min(Theme.pill(height), Theme.radiusBlunt)
        color: Theme.raised
    }

    Btn {
        id: button
        x: 2
        anchors.verticalCenter: parent.verticalCenter
        look: "primary"
        round: true
        text: ""
        glyph: player.sounding ? "pause" : "play"
        face: Theme.control
        busy: player.wanted && !player.failed
        Accessible.name: (player.sounding ? "Pause" : "Play") + ", voice note, " + Voices.clock(player.ms)
        Keys.onLeftPressed: player.seek(player.at - 5000 / Math.max(1, player.ms))
        Keys.onRightPressed: player.seek(player.at + 5000 / Math.max(1, player.ms))
        Keys.onReturnPressed: press()
        Keys.onEnterPressed: press()
        onClicked: player.press()
        Tag { name: "voice:" + (player.path.length ? "held" : player.file) }
    }

    Item {
        id: track
        objectName: "voice-track"
        anchors.left: button.right
        anchors.leftMargin: Theme.gap
        anchors.right: time.left
        anchors.rightMargin: Theme.gapMedium
        height: parent.height
        visible: !player.failed
        Rectangle {
            anchors.verticalCenter: parent.verticalCenter
            width: parent.width
            height: 4
            radius: Theme.pill(height)
            color: Theme.tint(Theme.edge, 0.4)
        }
        Rectangle {
            objectName: "voice-played"
            anchors.verticalCenter: parent.verticalCenter
            width: parent.width * player.at
            height: 4
            radius: Theme.pill(height)
            color: Theme.accent
        }
        TapHandler { onTapped: point => player.seek(point.position.x / Math.max(1, track.width)) }
    }

    Words {
        id: time
        objectName: "voice-time"
        anchors.right: parent.right
        anchors.rightMargin: Theme.gapMedium
        anchors.verticalCenter: parent.verticalCenter
        width: player.failed ? parent.width - button.width - Theme.gapMedium * 2 : implicitWidth
        horizontalAlignment: Text.AlignRight
        text: player.failed ? "The sound can't be played" : Voices.clock(player.at > 0 ? player.at * player.ms : Math.max(1000, player.ms))
        size: Theme.small + 1
        tone: "soft"
        numbers: true
    }
}
