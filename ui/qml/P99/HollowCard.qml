import QtQuick
import P99

Rectangle {
    id: card
    property bool row: false
    property int nth: 0
    property real apron: 0
    readonly property int lines: nth % 3 === 1 ? 1 : 2
    readonly property real inset: CardShape.pad(row) + 2
    readonly property real room: width - inset * 2 + 2
    readonly property real face: row ? Theme.faceLarge : Theme.face
    readonly property real line: CardShape.words(row, 1)

    objectName: "hollow-card"
    implicitHeight: CardShape.tall(row, CardShape.words(row, lines), false) + apron
    radius: Theme.radiusCard
    color: Theme.panel
    border.width: 1
    border.color: Theme.hairline

    Hollow { x: card.inset; y: CardShape.top + (CardShape.head - height) / 2; width: CardShape.glyph; height: width; radius: Theme.radiusMark }
    Hollow { x: card.inset + CardShape.glyph + 6; y: CardShape.top + (CardShape.head - height) / 2; width: Math.min(card.room * 0.3, Theme.span(66)) }
    Repeater {
        model: card.lines
        Hollow {
            required property int index
            x: card.inset
            y: CardShape.top + CardShape.head + 4 + card.line * index + (card.line - height) / 2
            width: card.room * (card.lines === 1 ? 0.74 : index === 0 ? 0.96 : 0.44 + 0.13 * (card.nth % 3))
            height: Theme.fit(card.row ? 13 : 12)
        }
    }
    Hollow { x: card.inset; y: card.height - card.apron - CardShape.foot(card.face) - height; width: card.face; height: width; radius: Theme.pill(width) }
    Hollow { x: card.inset + card.face + 8; y: card.height - card.apron - CardShape.foot(card.face) - (card.face + height) / 2; width: Theme.span(34) }
    Hollow { x: card.width - card.inset - width + 2; y: card.height - card.apron - CardShape.foot(card.face) - height; width: card.face; height: width; radius: Theme.pill(width) }
    Sheen { anchors.margins: 1; lead: Math.min(0.5, card.nth * 0.07) }
}
