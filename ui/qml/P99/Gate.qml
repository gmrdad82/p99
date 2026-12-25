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

    function answer(go, button) {
        const id = Backend.answerAsk(gate.card.key, go, "", gate.now ? gate.now.at : "")
        if (button)
            button.track(id)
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
            objectName: "gate-turn"
            visible: gate.stand.length > 0
            width: parent.width
            height: gate.settled ? Math.max(Theme.reach(Theme.control) + 8, said.height + 12) : gate.line
            Rectangle { width: parent.width; height: 1; color: Theme.hairline }
            Pair { id: marks; x: gate.side; agents: gate.now ? gate.now.agents : []; anchors.verticalCenter: parent.verticalCenter }
            Words {
                id: said
                objectName: "gate-said"
                x: marks.x + marks.width + Theme.gap
                width: (gate.settled ? answers.x : parent.width - gate.side) - x - Theme.gap
                wrapMode: Text.Wrap
                maximumLineCount: 2
                anchors.verticalCenter: parent.verticalCenter
                readonly property string names: gate.now ? Backend.namesSaid(gate.now.agents.map(Backend.agentNamed)) : ""
                text: gate.stand === "agreed" ? names + " agreed on a plan" : gate.stand === "stopped" ? names + " stopped without one plan" : gate.stand === "unseen" ? names + " has not seen it yet" : names + "\u2019s turn"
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
            Row {
                id: answers
                visible: gate.settled
                anchors.right: parent.right
                anchors.rightMargin: gate.side
                anchors.verticalCenter: parent.verticalCenter
                spacing: Theme.gap
                Btn { id: goButton; look: "primary"; face: Theme.control; text: "Go"; enabled: !noButton.waiting; onClicked: gate.answer(true, goButton); Tag { name: "gate:go" } }
                Btn { id: noButton; face: Theme.control; text: "No"; enabled: !goButton.waiting; onClicked: gate.answer(false, noButton); Tag { name: "gate:no" } }
            }
        }
    }
}
