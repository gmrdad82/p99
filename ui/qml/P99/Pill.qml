import QtQuick
import P99

Rectangle {
    id: pill
    property string text: ""
    property string tone: "soft"
    property bool filled: false
    property int textSize: Theme.small
    objectName: "pill"
    implicitWidth: Math.max(implicitHeight, label.implicitWidth + 16)
    implicitHeight: Theme.fit(22)
    radius: Theme.corner(Theme.radiusChip, height)
    color: filled ? Theme.tone(tone) : tone === "soft" || tone === "faint" ? Theme.raised : Theme.toneGround(tone)
    Words {
        id: label
        anchors.centerIn: parent
        text: pill.text
        size: pill.textSize
        strong: true
        numbers: true
        color: pill.filled ? Theme.toneInk(pill.tone) : Theme.tone(pill.tone)
    }
}
