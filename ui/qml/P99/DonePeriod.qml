import QtQuick
import P99

Combo {
    id: pick
    readonly property var choices: [{ id: "week", name: "This week" }, { id: "month", name: "This month" }, { id: "year", name: "This year" }]
    readonly property int shown: Math.max(0, choices.findIndex(c => c.id === Backend.donePeriod))
    face: Theme.control
    implicitWidth: Theme.span(132)
    textRole: "name"
    model: choices
    currentIndex: shown
    onActivated: index => {
        Backend.setDonePeriod(choices[index].id)
        currentIndex = Qt.binding(() => pick.shown)
    }
    Tag { name: "done:period" }
}
