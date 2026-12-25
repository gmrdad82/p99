pragma Singleton
import QtQuick
import P99

QtObject {
    id: shape

    readonly property int glyph: Theme.glyph(16)
    readonly property int sign: Theme.glyph(14)
    readonly property real mark: 20
    readonly property int breath: 8
    readonly property int least: 4

    readonly property int top: 10
    readonly property int head: Math.max(Math.ceil(mark), Theme.snug(22))
    readonly property int meta: Theme.snug(20)
    readonly property int strip: Theme.snug(24)
    readonly property int lines: Theme.share >= 1.6 ? 3 : 2

    property FontMetrics small: FontMetrics { font.family: Theme.sans; font.pixelSize: Theme.dense; font.weight: Font.DemiBold }
    property FontMetrics code: FontMetrics { font.family: Theme.mono; font.pixelSize: Theme.dense; font.weight: Font.Medium }
    property FontMetrics deskTitle: FontMetrics { font.family: Theme.sans; font.pixelSize: Theme.body; font.weight: Font.DemiBold }
    property FontMetrics rowTitle: FontMetrics { font.family: Theme.sans; font.pixelSize: Theme.medium; font.weight: Font.DemiBold }

    readonly property real leading: 1.15
    function words(row, count) {
        return Math.ceil((row ? rowTitle : deskTitle).height * leading * count)
    }
    function hang(face) {
        return Math.max(6, Math.ceil(face / 28 * 6) + 1)
    }

    function foot(face) {
        return Math.max(top, hang(face) + 2)
    }

    function tall(row, words, lower) {
        const face = row ? Theme.faceLarge : Theme.face
        return top + head + (lower ? 4 + meta : 0) + 4 + words + 8 + face + foot(face)
    }

    property Words sample: Words { wrapMode: Text.WordWrap; maximumLineCount: shape.lines; strong: true; lineHeight: shape.leading }
    property var counted: ({})
    property int countedSize: 0

    function pad(row) {
        return row ? 14 : Theme.gapMedium
    }

    function room(width, row) {
        return width - pad(row) * 2 - 2
    }

    function lit(text, match) {
        const safe = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;")
        const q = match.trim().toLowerCase()
        const at = q.length ? text.toLowerCase().indexOf(q) : -1
        if (at < 0)
            return safe(text)
        return safe(text.slice(0, at)) + "<font color=\"" + Theme.accent + "\">" + safe(text.slice(at, at + q.length)) + "</font>" + safe(text.slice(at + q.length))
    }

    function face(row) {
        const font = row ? rowTitle : deskTitle
        return [font.font.family, font.font.pixelSize, font.height, font.averageCharacterWidth, lines].join(" ")
    }

    function stamp(width, row) {
        return [room(width, row), face(row), tall(row, words(row, 1), crowd(room(width, row)) > 1), strip].join(" ")
    }

    function linesOf(title, room, row, match) {
        const at = [room, face(row), match, title].join("\n")
        if (counted[at])
            return counted[at]
        if (countedSize > 6000) {
            counted = {}
            countedSize = 0
        }
        sample.size = row ? Theme.medium : Theme.body
        sample.width = room
        sample.textFormat = match.length ? Text.StyledText : Text.PlainText
        sample.text = match.length ? lit(title, match) : title
        ++countedSize
        return counted[at] = Math.max(1, sample.lineCount)
    }

    function natural(card, width, row, match) {
        const inside = room(width, row)
        return tall(row, words(row, linesOf(card.title, inside, row, match)), crowd(inside) > 1) + (card.handling && card.handling.length ? strip : 0)
    }

    readonly property real key: { Theme.dense; Theme.mono; return Math.ceil(code.advanceWidth("IMP-88888")) }
    readonly property real due: { Theme.dense; Theme.sans; return sign + 4 + Math.ceil(Math.max(small.advanceWidth("Tomorrow"), small.advanceWidth("Yesterday"), small.advanceWidth("Dec 28"))) }

    function crowd(room) {
        const need = gap => glyph + 6 + key + meta + mark + due + gap * 3
        return need(breath) <= room ? 0 : need(least) <= room ? 1 : 2
    }
}
