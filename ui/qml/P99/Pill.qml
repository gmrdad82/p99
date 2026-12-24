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
    radius: Theme.pill(height)
    color: filled ? Theme.tone(tone) : Theme.tint(Theme.tone(tone), Theme.dark ? 0.2 : 0.12)
    Words {
        id: label
        anchors.centerIn: parent
        text: pill.text
        size: pill.textSize
        strong: true
        numbers: true
        color: pill.filled ? Theme.accentInk : Theme.tone(pill.tone)
    }
}
