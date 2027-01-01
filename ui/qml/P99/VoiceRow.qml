import QtQuick
import P99

Item {
    id: row
    signal ready()

    objectName: "voice-row"
    height: Voices.any ? line.height + Theme.gap : 0
    visible: height > 0
    clip: true
    Behavior on height { enabled: Theme.normal > 0; NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }

    Connections {
        target: Voices
        function onReady() { row.ready() }
    }

    Item {
        id: line
        width: parent.width
        height: Math.max(Theme.tap, drop.height) + 4

        Row {
            visible: Voices.recording
            x: Theme.gapMedium
            anchors.verticalCenter: parent.verticalCenter
            spacing: Theme.gap
            Rectangle { objectName: "voice-dot"; width: Theme.glyph(10); height: width; radius: Theme.pill(width); color: Theme.bad; anchors.verticalCenter: parent.verticalCenter }
            Words { objectName: "voice-taken"; text: Voices.clock(Voices.taken); strong: true; numbers: true; anchors.verticalCenter: parent.verticalCenter }
            Words { text: "Recording, up to 5 minutes"; size: Theme.small + 1; tone: "soft"; anchors.verticalCenter: parent.verticalCenter; width: Math.max(0, Math.min(implicitWidth, drop.x - x - parent.x - Theme.gap)) }
        }

        Loader {
            active: !Voices.recording && Voices.held !== null
            width: drop.x - Theme.gap
            anchors.verticalCenter: parent.verticalCenter
            sourceComponent: VoicePlayer {
                path: Voices.held ? Voices.held.path : ""
                ms: Voices.held ? Voices.held.ms : 0
            }
        }

        Btn {
            id: drop
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            look: "ghost"
            glyph: "close"
            text: ""
            Accessible.name: "Discard the voice note"
            onClicked: Voices.discard()
            Tag { name: "detail:voice-drop" }
        }
    }
}
