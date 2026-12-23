import QtQuick
import P99

Row {
    id: who
    property string person: ""
    property string space: ""
    property string fallback: ""
    property string url: ""
    property bool agent: false
    property string via: ""
    property real size: 24
    property int textSize: Theme.body
    property bool strong: true
    property string tone: "ink"
    property real maxWidth: 1000
    readonly property var p: person.length ? Backend.person(person, space) : null

    spacing: Math.round(size * 0.3)

    Avatar { who: who.person; space: who.space; url: who.url; name: who.p ? who.p.name : who.fallback; size: who.size; anchors.verticalCenter: parent.verticalCenter }

    Words {
        id: name
        anchors.verticalCenter: parent.verticalCenter
        text: who.p ? who.p.username : who.person.length ? who.person : who.fallback.length ? who.fallback : "No one"
        size: who.textSize
        strong: who.strong && (who.p !== null || who.person.length > 0)
        tone: who.p || who.person.length || who.fallback.length ? who.tone : "faint"
        width: Math.min(implicitWidth, Math.max(24, who.maxWidth - who.size - who.spacing - (spark.visible ? spark.width + who.spacing : 0)))
    }

    Spark { id: spark; visible: who.agent; via: who.via; person: name.text; size: who.textSize; anchors.verticalCenter: parent.verticalCenter }
}
