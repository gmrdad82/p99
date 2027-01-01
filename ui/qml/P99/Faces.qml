import QtQuick
import QtQuick.Controls.Basic
import P99
import "Agents.js" as Agents

Item {
    id: faces
    property string people: ""
    property string space: ""
    property string time: ""
    property int comments: 0
    property string commentsSaid: ""
    property color ground: Theme.panel
    property real size: 28
    property int textSize: Theme.small
    property real room: 1000
    property bool hushed: false
    readonly property int most: 4
    readonly property var all: people.length ? JSON.parse(people) : []
    readonly property real unit: size / 28
    readonly property real step: unit * 27
    readonly property int count: {
        for (let n = Math.min(most, all.length); n > 1; --n)
            if (reach(n) <= room)
                return n
        return Math.min(1, all.length)
    }
    readonly property int hidden: all.length - count
    readonly property bool counted: hidden > 0 && reach(count) <= room
    readonly property string tookPart: all.length ? "Took part: " + all.map(saidOf).join("; ") : ""

    readonly property real start: all.length ? (counted ? plus.x + plus.width : size + (count - 1) * step) + unit * 12 : 0
    readonly property real chat: comments > 0 ? CardShape.sign + 4 + Math.ceil(said.implicitWidth) + unit * 12 : 0

    width: ago.x + ago.width
    height: size
    visible: all.length > 0 || comments > 0 || time.length > 0
    Accessible.role: Accessible.Graphic
    Accessible.name: tookPart
    Accessible.ignored: all.length === 0

    function nameOf(p) {
        const known = p.who.length ? Backend.person(p.who, space) : null
        return p.name.length ? p.name : known ? known.name : p.who
    }

    function saidOf(p) {
        const name = nameOf(p)
        return (p.agent ? Agents.agentOf(p.via).name + " for " + name : name) + ", " + Backend.ago(p.at)
    }

    function plusWidth(n) {
        return Math.max(size, plusFont.advanceWidth("+" + n) + unit * 10)
    }

    function reach(n) {
        const faces = size + (n - 1) * step
        return faces + (all.length > n ? unit * 7 + plusWidth(all.length - n) : 0) + unit * 12 + chat + Math.ceil(ago.implicitWidth)
    }

    FontMetrics { id: plusFont; font: plusText.font }

    Repeater {
        model: faces.all.slice(0, faces.most)
        Face {
            required property var modelData
            required property int index
            objectName: index === 0 ? "card-last" : "card-next"
            visible: index < faces.count
            x: index * faces.step
            z: faces.most - index
            who: modelData.who
            space: faces.space
            name: faces.nameOf(modelData)
            agent: modelData.agent
            via: modelData.via
            size: faces.size
            ground: faces.ground
            ringed: true
            hushed: faces.hushed
            said: faces.saidOf(modelData)
            Accessible.ignored: true
        }
    }

    Rectangle {
        id: plus
        objectName: "card-more"
        visible: faces.counted
        x: faces.size + (faces.count - 1) * faces.step + faces.unit * 7
        width: faces.plusWidth(faces.hidden)
        height: faces.size
        radius: Theme.pill(height)
        color: Theme.lifted
        Words {
            id: plusText
            anchors.centerIn: parent
            text: "+" + faces.hidden
            size: Math.max(8, Math.min(faces.textSize, Theme.dense) - 1)
            strong: true
            tone: "soft"
        }
        HoverHandler { id: over; enabled: !faces.hushed }
        ToolTip.visible: over.hovered && !faces.hushed
        ToolTip.delay: 400
        ToolTip.text: faces.all.slice(faces.count).map(faces.saidOf).join("\n")
    }

    Item {
        id: talk
        objectName: "card-comments"
        visible: faces.comments > 0
        x: faces.start
        width: said.x + said.implicitWidth
        height: parent.height
        Accessible.role: Accessible.StaticText
        Accessible.name: faces.commentsSaid
        Icon { name: "comment"; size: CardShape.sign; colour: Theme.faint; anchors.verticalCenter: parent.verticalCenter }
        Words { id: said; objectName: "card-comments-count"; x: CardShape.sign + 4; text: Theme.short(faces.comments); size: faces.textSize; tone: "faint"; numbers: true; anchors.verticalCenter: parent.verticalCenter }
        HoverHandler { id: talkHover; enabled: !faces.hushed }
        ToolTip.visible: talkHover.hovered && !faces.hushed
        ToolTip.delay: 400
        ToolTip.text: faces.commentsSaid
    }

    Words {
        id: ago
        objectName: "card-ago"
        x: faces.start + faces.chat
        anchors.verticalCenter: parent.verticalCenter
        text: faces.time
        size: faces.textSize
        tone: "faint"
    }
}
