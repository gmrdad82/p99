import QtQuick
import P99

Combo {
    id: pick
    readonly property var choices: [{ id: "", name: "Recent" }, { id: "week", name: "This week" }, { id: "month", name: "This month" }, { id: "year", name: "This year" }, { id: "35d", name: "Last 35 days" }, { id: "range", name: "Date range…" }]
    readonly property int shown: Math.max(0, choices.findIndex(c => c.id === Backend.donePeriod))
    face: 28
    width: 150
    textRole: "name"
    model: choices
    currentIndex: shown
    onActivated: index => {
        const id = choices[index].id
        if (id === "range") {
            currentIndex = Qt.binding(() => pick.shown)
            Nav.sheet = "range"
        } else {
            Backend.setDonePeriod(id)
            currentIndex = Qt.binding(() => pick.shown)
        }
    }
    Tag { name: "done:period" }
}
