import QtQuick
import P99

Row {
    id: answers
    property var builders: []
    property bool brief: false
    property int face: Theme.control
    property string tag: ""
    property string about: ""
    property Item sent: null
    readonly property string order: Backend.goFirst(builders).join(",")
    readonly property var agents: order.length ? order.split(",") : []
    readonly property bool picks: agents.length > 1
    readonly property bool waiting: sent !== null && sent.waiting
    readonly property real mark: Theme.glyph(18)
    readonly property int pad: padded(brief)
    readonly property real full: across(false, picks ? agents.map(a => label.advanceWidth(words(a))) : [label.advanceWidth("Go")])
    readonly property real least: across(true, picks ? agents.map(() => label.advanceWidth("Go") + 6 + mark) : [label.advanceWidth("Go")])
    signal go(string agent, var button)
    signal no(var button)

    objectName: "answers"
    spacing: 6

    function words(agent) {
        return "Go with " + Backend.agentNamed(agent)
    }

    function padded(brief) {
        return brief ? Math.min(10, Math.round(face * 0.3)) : Math.round(face * 0.39)
    }

    function across(brief, goes) {
        const seat = label.font.pixelSize > 0 ? w => Math.max(Theme.reach(face), Math.ceil(w) + 2 * padded(brief)) : w => w
        return goes.concat([label.advanceWidth("No")]).reduce((sum, w) => sum + seat(w), spacing * goes.length)
    }

    FontMetrics { id: label; font.family: Theme.sans; font.weight: Font.DemiBold; font.pixelSize: answers.face > Theme.control + 2 ? Theme.body : Theme.controlText }

    function press() {
        goes.itemAt(0).press()
    }

    Repeater {
        id: goes
        model: answers.picks ? answers.agents : [""]
        Btn {
            id: goButton
            required property string modelData
            required property int index
            look: index === 0 ? "primary" : "plain"
            face: answers.face
            leftPadding: answers.pad
            rightPadding: answers.pad
            text: answers.picks && !answers.brief ? answers.words(modelData) : "Go"
            via: answers.picks && answers.brief ? modelData : ""
            enabled: !answers.waiting || answers.sent === goButton
            Accessible.name: (answers.picks ? answers.words(modelData) : "Go") + answers.about
            onClicked: { answers.sent = goButton; answers.go(modelData, goButton) }
            Tag { name: answers.tag.length ? answers.tag + "go" + (answers.picks ? ":" + goButton.modelData : "") : "" }
        }
    }
    Btn {
        id: noButton
        look: answers.picks ? "ghost" : "plain"
        face: answers.face
        leftPadding: answers.pad
        rightPadding: answers.pad
        text: "No"
        enabled: !answers.waiting || answers.sent === noButton
        Accessible.name: "No" + answers.about
        onClicked: { answers.sent = noButton; answers.no(noButton) }
        Tag { name: answers.tag.length ? answers.tag + "no" : "" }
    }
}
