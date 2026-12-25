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
    readonly property int deskWords: Math.ceil(deskTitle.height * leading * lines)
    readonly property int rowWords: Math.ceil(rowTitle.height * leading * lines)
    function hang(face) {
        return Math.max(6, Math.ceil(face / 28 * 6) + 1)
    }

    readonly property int desk: Math.max(Theme.share >= 1 ? 160 : 0, tall(deskWords, Theme.face))
    readonly property int row: tall(rowWords, Theme.faceLarge)

    readonly property real key: { Theme.dense; Theme.mono; return Math.ceil(code.advanceWidth("IMP-88888")) }
    readonly property real due: { Theme.dense; Theme.sans; return sign + 4 + Math.ceil(Math.max(small.advanceWidth("Tomorrow"), small.advanceWidth("Yesterday"), small.advanceWidth("Dec 28"))) }

    function tall(words, face) {
        return top + head + 4 + words + 4 + meta + 6 + face + hang(face) + strip
    }

    function crowd(room) {
        const need = gap => glyph + key + mark + due + gap * 3
        return need(breath) <= room ? 0 : need(least) <= room ? 1 : 2
    }
}
