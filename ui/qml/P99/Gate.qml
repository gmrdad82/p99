import QtQuick
import P99

Rectangle {
    id: gate
    property var card: null
    property int side: Theme.gapLarge
    property bool calm: false
    readonly property var now: card && card.gate ? card.gate : null
    readonly property var asked: now ? now.asked : null
    readonly property string stand: now ? now.state : ""
    readonly property bool settled: stand === "agreed" || stand === "stopped"
    readonly property int line: Theme.fit(34)
    signal read(int comment, bool stop)

    objectName: "gate"
    color: Theme.panel
    clip: true
    height: calm ? 0 : rows.height
    Behavior on height { enabled: gate.card !== null && Theme.normal > 0; NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }

    function answer(go, button, agent) {
        button.track(Backend.answerAsk(gate.card.key, go, "", gate.now ? gate.now.at : "", null, null, agent))
    }

    Column {
        id: rows
        width: parent.width

        Item {
            objectName: "gate-asked"
            visible: gate.asked !== null
            width: parent.width
            height: Theme.reach(gate.line)
            Accessible.role: Accessible.Button
            Accessible.name: question.text
            Accessible.onPressAction: gate.read(gate.asked.comment, false)
            Rectangle { width: parent.width; height: 1; color: Theme.hairline }
            Rectangle { anchors.fill: parent; anchors.topMargin: 1; visible: askedHover.hovered; color: Theme.raised }
            Avatar { id: asker; x: gate.side; size: Theme.glyph(18); who: gate.asked ? gate.asked.who : ""; name: gate.asked ? gate.asked.name : ""; url: gate.asked ? gate.asked.avatar : ""; anchors.verticalCenter: parent.verticalCenter }
            Words { id: question; objectName: "gate-question"; x: asker.x + asker.width + Theme.gap; width: Math.min(implicitWidth, parent.width - x - gate.side); text: !gate.asked ? "" : gate.asked.mine ? "Your question has no answer yet" : gate.asked.name + " still waits for an answer"; size: Theme.small + 1; strong: true; anchors.verticalCenter: parent.verticalCenter }
            Words { objectName: "gate-what"; x: question.x + question.width + Theme.gap; width: Math.max(0, parent.width - x - gate.side); visible: width > Theme.span(40); text: gate.asked ? gate.asked.what : ""; size: Theme.small + 1; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
            HoverHandler { id: askedHover; cursorShape: Qt.PointingHandCursor }
            TapHandler { onTapped: gate.read(gate.asked.comment, false) }
            Tag { name: gate.asked ? "gate:asked" : "" }
        }

        Item {
            id: turning
            objectName: "gate-turn"
            visible: gate.stand.length > 0
            width: parent.width
            readonly property real room: width - gate.side * 2
            readonly property real long: probe.advanceWidth(said.text)
            readonly property bool wide: !answers.picks || room - Theme.gap - answers.full >= long * 0.62
            readonly property bool beside: wide || room - Theme.gap - answers.least >= long * 0.62
            height: !gate.settled ? gate.line : beside ? Math.max(Theme.reach(Theme.control) + 8, said.height + 12) : answers.y + answers.height + 8
            FontMetrics { id: probe; font: said.font }
            Rectangle { width: parent.width; height: 1; color: Theme.hairline }
            Pair { id: marks; x: gate.side; visible: !answers.picks || !turning.beside || turning.room - width - Theme.gap * 2 - (turning.wide ? answers.full : answers.least) >= turning.long; agents: gate.now ? gate.now.agents : []; anchors.verticalCenter: said.verticalCenter }
            Words {
                id: said
                objectName: "gate-said"
                x: marks.visible ? marks.x + marks.width + Theme.gap : gate.side
                y: turning.beside ? Math.round((parent.height - height) / 2) : 10
                width: (gate.settled && turning.beside ? answers.x - Theme.gap : parent.width - gate.side) - x
                wrapMode: Text.Wrap
                maximumLineCount: turning.beside ? 2 : 3
                readonly property string names: gate.now ? Backend.namesSaid(gate.now.agents.map(Backend.agentNamed)) : ""
                text: gate.stand === "agreed" ? names + " agreed on a plan" : gate.stand === "stopped" ? names + " stopped without one plan" : gate.stand === "unseen" ? names + " hasn't answered yet" : names + "\u2019s turn"
                size: Theme.small + 1
                strong: true
                tone: gate.settled ? "ink" : gate.stand === "unseen" ? "warn" : "soft"
                Accessible.role: gate.settled ? Accessible.Button : Accessible.StaticText
                Accessible.name: text
                Accessible.onPressAction: if (gate.settled) gate.read(gate.now.plan, gate.stand === "stopped")
                HoverHandler { enabled: gate.settled; cursorShape: Qt.PointingHandCursor }
                TapHandler { enabled: gate.settled; onTapped: gate.read(gate.now.plan, gate.stand === "stopped") }
                Tag { name: "gate:said" }
            }
            Answers {
                id: answers
                visible: gate.settled
                builders: gate.now ? gate.now.builders : []
                brief: turning.beside ? !turning.wide : full > turning.room
                tag: "gate:"
                x: turning.beside ? parent.width - gate.side - width : gate.side
                y: turning.beside ? Math.round((parent.height - height) / 2) : said.y + said.height + (Theme.touch ? 4 : 8)
                onGo: (agent, button) => gate.answer(true, button, agent)
                onNo: button => gate.answer(false, button, "")
            }
        }
    }
}
