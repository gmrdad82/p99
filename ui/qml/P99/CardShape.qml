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

    function most(list, width, row) {
        const font = row ? rowTitle : deskTitle
        const room = width - (row ? 14 : Theme.gapMedium) * 2 - 2
        const out = { lines: 1, strip: false }
        for (let i = 0; list && i < list.count && (out.lines < lines || !out.strip); ++i) {
            const card = list.get(i)
            if (out.lines < lines && (card.title.indexOf("\n") >= 0 || Math.ceil(font.advanceWidth(card.title)) + 1 > room))
                out.lines = lines
            if (card.handling && card.handling.length)
                out.strip = true
        }
        return out
    }

    readonly property real key: { Theme.dense; Theme.mono; return Math.ceil(code.advanceWidth("IMP-88888")) }
    readonly property real due: { Theme.dense; Theme.sans; return sign + 4 + Math.ceil(Math.max(small.advanceWidth("Tomorrow"), small.advanceWidth("Yesterday"), small.advanceWidth("Dec 28"))) }

    function crowd(room) {
        const need = gap => glyph + 6 + key + meta + mark + due + gap * 3
        return need(breath) <= room ? 0 : need(least) <= room ? 1 : 2
    }
}
