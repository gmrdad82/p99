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
    implicitHeight: Theme.around(Theme.fit(22), textSize, Font.DemiBold)
    radius: Theme.corner(Theme.radiusChip, height)
    color: filled ? Theme.tone(tone) : tone === "soft" || tone === "faint" ? Theme.raised : Theme.toneGround(tone)
    Words {
        id: label
        anchors.horizontalCenter: parent.horizontalCenter
        y: Theme.seat(pill.height, size, font.weight)
        text: pill.text
        size: pill.textSize
        strong: true
        numbers: true
        color: pill.filled ? Theme.toneInk(pill.tone) : Theme.tone(pill.tone)
    }
}
