import QtQuick
import P99

Item {
    id: disc
    property string who: ""
    property string space: ""
    property string url: ""
    property string name: ""
    property real size: 24
    readonly property var person: who.length ? Backend.person(who, space) : null
    readonly property string source: url.length ? url : person ? person.avatar : ""
    readonly property string label: name.length ? name : person ? person.name : who
    readonly property int hue: Math.abs(hash(label)) % 32

    objectName: "avatar"
    width: size
    height: size

    function hash(s) {
        let h = 0
        for (let i = 0; i < s.length; ++i)
            h = (h * 31 + s.charCodeAt(i)) | 0
        return h
    }

    Monogram {
        anchors.fill: parent
        size: disc.size
        visible: !face.ready
        color: disc.label.length ? Theme.tint(Theme.projectInk(disc.hue), Theme.dark ? 0.35 : 0.18) : "transparent"
        text: Backend.initials(disc.label)
        textSize: Math.max(8, Math.round(disc.size * 0.38))
        ink: Theme.projectInk(disc.hue)
    }

    Loader {
        objectName: "avatar-nobody"
        anchors.fill: parent
        active: disc.label.length === 0
        visible: active
        sourceComponent: Component { Icon { name: "nobody"; pen: 1.2; size: disc.size; colour: Theme.faint } }
    }

    Picture {
        id: face
        faceName: "avatar-picture"
        size: disc.size
        source: disc.source
    }
}
