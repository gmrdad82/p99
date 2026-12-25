import QtQuick
import P99

CardFlow {
    id: grid
    property string current: ""

    eased: false
    apron: Theme.fit(30)
    activeFocusOnTab: count > 0
    onActiveFocusChanged: if (activeFocus) step(Math.max(0, indexNow()))

    function indexNow() {
        const at = places[current]
        return at === undefined ? -1 : at
    }

    function step(to) {
        if (!rows[to])
            return
        current = rows[to].key
        positionViewAtIndex(to, GridView.Contain)
    }

    Keys.onPressed: e => {
        if (e.modifiers & (Qt.ControlModifier | Qt.MetaModifier | Qt.AltModifier))
            return
        const at = indexNow(), card = rows[at]
        if ([Qt.Key_Left, Qt.Key_Right, Qt.Key_Up, Qt.Key_Down].indexOf(e.key) >= 0 || e.text === "j" || e.text === "k")
            step(stepFrom(at, e.key, e.text))
        else if ((e.key === Qt.Key_Return || e.key === Qt.Key_Enter || e.key === Qt.Key_Space) && card)
            Nav.open(card.cardKey, card.space)
        else
            return
        e.accepted = true
    }

    tile: Component {
        CardTile {
            id: found
            objectName: "grid-card"
            width: grid.tileWidth
            row: grid.narrow
            fixed: true
            highlight: grid.match
            apron: grid.apron
            chosen: grid.activeFocus && key === grid.current
            Tag { name: "found:" + found.key }

            Item {
                x: found.stripe
                y: found.height - found.apron
                width: found.width - found.stripe - found.line
                height: Math.max(0, found.apron - found.line)
                Rectangle {
                    anchors.fill: parent
                    bottomLeftRadius: Math.max(0, found.radius - found.stripe - found.line)
                    bottomRightRadius: Math.max(0, found.radius - found.line)
                    color: Qt.tint(found.surfaceEnd, Theme.tint(Theme.soft, Theme.dark ? 0.07 : 0.036))
                }
                Rectangle { width: parent.width; height: Theme.px(1); color: Theme.tint(Theme.soft, Theme.dark ? 0.3 : 0.2) }
                Words {
                    objectName: "grid-lane"
                    x: found.inset - found.stripe
                    width: parent.width - x - found.pad
                    anchors.verticalCenter: parent.verticalCenter
                    text: found.card ? Backend.laneLabel(found.card.lane) : ""
                    size: Theme.small
                    strong: true
                    tone: "soft"
                }
            }
        }
    }
}
