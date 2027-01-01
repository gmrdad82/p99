pragma Singleton
import QtQuick

QtObject {
    id: theme

    property string mode: "system"
    property bool touch: Qt.platform.os === "ios" || Qt.platform.os === "android"
    property bool phone: false
    property string platform: Qt.platform.os
    readonly property bool apple: platform === "osx" || platform === "macos" || platform === "ios"
    property QtObject device: typeof p99Device !== "undefined" ? p99Device : null
    readonly property bool systemDark: device ? device.dark : Qt.styleHints.colorScheme === Qt.ColorScheme.Dark
    property real textScale: device ? device.textScale : 1
    readonly property bool dark: mode === "dark" || (mode === "system" && systemDark)
    property real shade: dark ? 1 : 0
    property bool turning: false

    property FontLoader fontRegular: FontLoader { source: "fonts/sans.ttf" }
    property FontLoader fontMedium: FontLoader { source: "fonts/sans-medium.ttf" }
    property FontLoader fontSemi: FontLoader { source: "fonts/sans-semi.ttf" }
    property FontLoader fontBold: FontLoader { source: "fonts/sans-bold.ttf" }
    property FontLoader fontItalic: FontLoader { source: "fonts/sans-italic.ttf" }
    property FontLoader fontCode: FontLoader { source: "fonts/mono.ttf" }
    property FontLoader fontMark: FontLoader { source: "fonts/mark.ttf" }

    property string font: "default"
    property string codeFont: "jetbrains-mono"
    readonly property string sans: font !== "system" ? "P99 Sans" : device && device.systemFont.length ? device.systemFont : Qt.application.font.family
    readonly property string mono: codeFont !== "system" ? "P99 Mono" : device && device.systemMono.length ? device.systemMono : "monospace"

    function mix(light, darkColour) {
        const a = Qt.color(light)
        const b = Qt.color(darkColour)
        return Qt.rgba(a.r + (b.r - a.r) * shade, a.g + (b.g - a.g) * shade, a.b + (b.b - a.b) * shade, 1)
    }

    function veil(light, darkColour) {
        const a = Qt.color(light)
        const b = Qt.color(darkColour)
        return Qt.rgba(a.r + (b.r - a.r) * shade, a.g + (b.g - a.g) * shade, a.b + (b.b - a.b) * shade, a.a + (b.a - a.a) * shade)
    }

    function toward(from, to, share) {
        const a = Qt.color(from)
        const b = Qt.color(to)
        return Qt.rgba(a.r + (b.r - a.r) * share, a.g + (b.g - a.g) * share, a.b + (b.b - a.b) * share, 1)
    }

    function shaded(v, share, lift) {
        return toward(toward(rgb(v), ink, share * (1 - shade)), "#ffffff", lift * shade)
    }

    readonly property color ground: mix("#f0f5fd", "#0b1220")
    readonly property color rail: mix("#e4ecf9", "#0b111d")
    readonly property color lane: mix("#e5edfa", "#111c2e")
    readonly property color panel: mix("#ffffff", "#1d2d45")
    readonly property color panelEnd: mix("#ffffff", "#19263b")
    readonly property color panelHover: mix("#f7faff", "#213350")
    readonly property color panelOn: mix("#e8effc", "#24395a")
    readonly property color raised: mix("#dfe8f7", "#22334d")
    readonly property color lifted: mix("#d7e2f5", "#283a57")
    readonly property color hairline: mix("#cad8ec", "#2b3c55")
    readonly property color edge: mix("#647b9d", "#7389ab")
    readonly property color ink: mix("#0d203c", "#f4f7ff")
    readonly property color soft: mix("#354c6d", "#9baec8")
    readonly property color faint: mix("#4a6080", "#94a8c3")
    readonly property color accent: mix("#164fd0", "#84b6ff")
    readonly property color accentHover: mix("#1243b3", "#9cc4ff")
    readonly property color accentPress: mix("#0e3796", "#b3d1ff")
    readonly property color accentInk: mix("#ffffff", "#0a1830")
    readonly property color focus: mix("#164fd0", "#84b6ff")
    readonly property color good: mix("#0b6b45", "#5fd6a2")
    readonly property color warn: mix("#8a5a00", "#f3bb5c")
    readonly property color bad: mix("#b3202f", "#ff8f98")
    readonly property color danger: mix("#b3202f", "#ff8f98")
    readonly property color dangerPress: mix("#8c1522", "#ffb3b9")
    readonly property color dangerInk: mix("#ffffff", "#2b080c")
    readonly property color work: mix("#e1eafb", "#24406b")
    readonly property color workInk: mix("#164fd0", "#a5caff")
    readonly property color wait: mix("#f9eed7", "#46371f")
    readonly property color waitInk: mix("#855600", "#f3bb5c")
    readonly property color toast: mix("#0d203c", "#2f4465")
    readonly property color toastInk: mix("#f4f7ff", "#f4f7ff")
    readonly property color seen: mix("#2f73b8", "#6aa8e8")
    readonly property color seenInk: mix("#ffffff", "#0a1830")
    readonly property color kindInk: mix("#ffffff", "#0b1220")
    readonly property color scrim: veil("#660d203c", "#99040914")
    readonly property color shadow: veil("#240d203c", "#66000000")
    readonly property color claude: "#d97757"
    readonly property color badge: "#ffffff"
    readonly property color badgeInk: "#0b0c10"

    readonly property var kinds: ["bug", "feature", "improvement", "question", "task", "video"]
    readonly property var kindNames: ({ bug: "Bug", feature: "Feature", improvement: "Improvement", question: "Question", task: "Task", video: "Video" })
    readonly property var kindRgb: [[1.0, 0.0, 0.03], [0.55, 0.3, 0.88], [0.0, 0.55, 0.52], [0.8, 0.5, 0.0], [0.2, 0.42, 0.9], [0.2, 0.65, 0.0]]
    readonly property var projectRgb: [[0.426, 0.259, 0.016], [0.003, 0.327, 0.467], [0.641, 0.35, 0.801], [0.008, 0.37, 0.062], [0.552, 0.012, 0.314], [0.409, 0.13, 0.588], [0.513, 0.53, 0.043], [0.032, 0.581, 0.53], [0.762, 0.295, 0.633], [0.217, 0.597, 0.107], [0.041, 0.354, 0.296], [0.501, 0.052, 0.467], [0.648, 0.466, 0.064], [0.294, 0.325, 0.007], [0.014, 0.596, 0.39], [0.75, 0.395, 0.024], [0.549, 0.388, 0.868], [0.395, 0.566, 0.025], [0.027, 0.343, 0.38], [0.017, 0.363, 0.207], [0.351, 0.162, 0.632], [0.699, 0.324, 0.736], [0.459, 0.095, 0.532], [0.368, 0.294, 0.007], [0.531, 0.025, 0.391], [0.587, 0.498, 0.054], [0.204, 0.349, 0.01], [0.047, 0.601, 0.308], [0.698, 0.435, 0.025], [0.732, 0.309, 0.686], [0.597, 0.368, 0.838], [0.03, 0.588, 0.472]]
    readonly property var spaceRgb: [[0.439, 0.212, 0.818], [0.88, 0.372, 0.038], [0.008, 0.62, 0.448], [0.698, 0.008, 0.42], [0.721, 0.42, 0.722], [0.007, 0.529, 0.943], [0.087, 0.419, 0.008], [0.891, 0.179, 0.91], [0.502, 0.242, 0.551], [0.888, 0.041, 0.222], [0.71, 0.011, 0.689], [0.994, 0.192, 0.517]]
    readonly property var spaceRgbDark: [[0.593, 0.406, 0.999], [0.996, 0.417, 0.002], [0.317, 0.854, 0.655], [0.967, 0.049, 0.591], [0.997, 0.699, 0.994], [0.356, 0.66, 0.989], [0.232, 0.891, 0.057], [0.989, 0.427, 0.998], [0.775, 0.5, 0.827], [0.99, 0.153, 0.278], [0.891, 0.022, 0.864], [0.997, 0.416, 0.601]]

    function rgb(v, toWhite) {
        const w = toWhite || 0
        return Qt.rgba(v[0] + (1 - v[0]) * w, v[1] + (1 - v[1]) * w, v[2] + (1 - v[2]) * w, 1)
    }

    function kind(id) {
        const at = kinds.indexOf(id)
        return at < 0 ? soft : shaded(kindRgb[at], kindInkShare, kindLift)
    }

    readonly property real kindInkShare: 0.24
    readonly property real kindLift: 0.25
    readonly property real laneInkShare: 0.25
    readonly property real laneLift: 0.3
    readonly property real laneTintShare: 0.18
    readonly property var laneRgb: [[0.45, 0.47, 0.52], [0.29, 0.27, 0.84], [0.8, 0.5, 0.0], [0.55, 0.3, 0.88], [0.0, 0.55, 0.52], [0.12, 0.54, 0.36]]
    function laneInk(index) {
        if (index === undefined || index === null || index < 0)
            return soft
        return shaded(laneRgb[Math.min(index, laneRgb.length - 1)], laneInkShare, laneLift)
    }

    readonly property var laneIcons: ["lane-new", "lane-planned", "lane-progress", "lane-validating", "lane-releasing", "lane-done"]
    function laneIcon(index) {
        return laneIcons[Math.max(0, Math.min(index || 0, laneIcons.length - 1))]
    }

    function laneTint(index) {
        return tint(laneInk(index), laneTintShare)
    }

    function kindName(id) {
        return kindNames[id] || id
    }

    readonly property real projectInkShare: 0.3
    readonly property real projectLift: 0.5
    readonly property real projectGroundShare: dark ? 0.2 : 0.15

    function projectInk(tint) {
        if (tint === undefined || tint === null || tint < 0)
            return soft
        return shaded(projectRgb[tint % projectRgb.length], projectInkShare, projectLift)
    }

    function projectGround(tint) {
        if (tint === undefined || tint === null || tint < 0)
            return raised
        return toward(panel, rgb(projectRgb[tint % projectRgb.length]), projectGroundShare)
    }

    function spaceAccent(tint) {
        const n = tint === undefined || tint === null || tint < 0 ? 0 : tint
        return rgb((dark ? spaceRgbDark : spaceRgb)[n % 12], 0)
    }

    readonly property real spaceEdgeShare: 0.85
    function spaceEdge(tint) {
        const c = spaceAccent(tint)
        const e = Qt.color(hairline)
        return Qt.rgba(e.r + (c.r - e.r) * spaceEdgeShare, e.g + (c.g - e.g) * spaceEdgeShare, e.b + (c.b - e.b) * spaceEdgeShare, 1)
    }

    readonly property int stripe: 4
    property real pixelRatio: Qt.application.screens.length ? Qt.application.screens[0].devicePixelRatio : 1
    function px(v) { return Math.max(1, Math.round(v * pixelRatio)) / pixelRatio }
    readonly property int radiusSmall: 6
    readonly property int radiusControl: 10
    readonly property int radiusChip: 8
    readonly property int radiusMenu: 12
    readonly property int radiusCard: 12
    readonly property int radiusLane: 16
    readonly property int radius: radiusControl
    readonly property int radiusLarge: radiusMenu
    readonly property int radiusEditor: radiusControl
    readonly property int radiusMark: 5
    readonly property int radiusBlunt: 18
    function pill(height) { return height / 2 }
    function centred(size, face) { return Math.round(size) + (Math.round(size) + Math.round(face)) % 2 }
    readonly property real spaceCorner: 0.28
    function spaceRadius(side) { return side * spaceCorner }

    readonly property int gap: 8
    readonly property int gapMedium: 12
    readonly property int gapLarge: 16
    readonly property int gapWide: 24

    readonly property Flickable stockFlick: Flickable {}
    readonly property real pointsPerInch: Qt.application.screens.length ? Qt.application.screens[0].pixelDensity * 25.4 : 160
    readonly property var androidFling: {
        const ppi = pointsPerInch
        const velocity = 8000 * ppi / 160
        const resistance = 0.015 * 9.80665 * 39.37 * ppi * 0.84
        const rate = Math.log(0.78) / Math.log(0.9)
        const distance = resistance * Math.exp(rate / (rate - 1) * Math.log(0.35 * velocity / resistance))
        return { deceleration: velocity * velocity / (2 * distance), velocity: velocity }
    }
    readonly property var iosFling: {
        const reach = -1 / Math.log(0.998) / 1000
        const fast = 5000
        return { deceleration: fast / (2 * reach), velocity: 100000 }
    }
    readonly property var fling: !touch ? null : platform === "ios" ? iosFling : platform === "android" ? androidFling : null
    readonly property real flickDeceleration: fling ? fling.deceleration : stockFlick.flickDeceleration
    readonly property real flickVelocity: fling ? fling.velocity : stockFlick.maximumFlickVelocity

    readonly property real phoneBase: phone ? 1.25 : 1
    function sp(size) {
        const base = size * phoneBase
        if (textScale <= 1)
            return Math.max(8, Math.round(base * textScale))
        if (base <= 14)
            return Math.round(base * textScale)
        return Math.round(14 * textScale + (base - 14) * Math.max(0.3, 1 - (textScale - 1) * 0.35))
    }
    readonly property real share: sp(phone ? 12 : 14) / (phone ? 12 : 14)
    readonly property int line: Math.round((sp(phone ? 12 : 14) - (phone ? 12 : 14)) * 1.36)
    function fit(height, lines) {
        const grown = height + line * (lines === undefined ? 1 : lines)
        return touch && height >= hit ? Math.max(hit, grown) : grown
    }
    function tile(width) { return Math.round(width * (1 + Math.max(0, share - 1) * 0.4)) }
    readonly property int fileCell: tile(phone ? 86 : 112)
    readonly property int fileCellSmall: tile(phone ? 86 : 92)
    readonly property int filePicture: tile(phone ? 77 : 82)
    readonly property int filePictureSmall: tile(phone ? 68 : 72)
    function span(width) { return Math.round(width * Math.max(1, share)) }
    function glyph(size) { return Math.round(size * Math.max(1, Math.min(1.5, share))) }

    readonly property int tap: touch ? hit : fit(34)
    readonly property int control: fit(28)
    readonly property int knob: Math.min(control, 36)
    readonly property int controlText: sp(phone ? 12 : 13)
    readonly property int controlLarge: fit(34)
    readonly property int fab: 48
    readonly property int face: glyph(24)
    readonly property int faceLarge: glyph(28)
    readonly property int hit: 44
    function reach(face) { return touch ? Math.max(hit, face) : face }
    function shape(kind, face) { return face > controlLarge + 2 ? "circle-fab" : face > control + 2 ? kind + "-large" : kind }
    readonly property int railWidth: Math.round(240 * Math.max(1, Math.min(1.5, share)))
    readonly property int iconRail: 64
    readonly property int drawerWidth: Math.round(560 * Math.max(1, Math.min(1.5, share)))
    readonly property int laneFloor: span(260)
    readonly property int laneLeast: span(226)
    readonly property int lanePage: span(300)
    readonly property int lanePhone: span(244)
    readonly property int laneLarge: span(360)
    readonly property int laneLargeFrom: 2300
    function laneFixed(room) { return room >= laneLargeFrom ? laneLarge : lanePage }
    readonly property int ribbon: fit(touch ? 44 : 40)

    readonly property int small: sp(phone ? 11 : 12)
    readonly property int dense: Math.min(small, Math.round((phone ? 11 : 12) * phoneBase * 1.5))
    function snug(height) { return height + Math.round((dense - (phone ? 11 : 12)) * 1.36) }
    readonly property int chip: control
    property FontMetrics ruler: FontMetrics {}
    property var capsKept: ({})
    function caps(size, weight) {
        const key = sans + size + "/" + weight
        if (!capsKept[key]) {
            ruler.font = Qt.font({ family: sans, pixelSize: size, weight: weight })
            const ink = ruler.tightBoundingRect("H")
            capsKept[key] = { "top": Math.round(ruler.ascent) + Math.round(ink.y), "tall": Math.max(1, Math.round(ink.height)) }
        }
        return capsKept[key]
    }
    function around(height, size, weight) { return height + (Math.round(height) + caps(size, weight).tall) % 2 }
    function seat(height, size, weight) { const ink = caps(size, weight); return Math.round((height - ink.tall) / 2 - ink.top) }
    readonly property int chipPad: 11
    readonly property int chipText: sp(phone ? 12 : 13)
    readonly property int body: sp(phone ? 12 : 14)
    readonly property int medium: sp(phone ? 13 : 16)
    readonly property int large: sp(phone ? 18 : 20)
    readonly property int title: sp(phone ? 23 : 26)

    property bool still: device ? device.stillMotion : false
    readonly property int fast: still ? 0 : 140
    readonly property int normal: still ? 0 : 200
    readonly property int easing: Easing.OutCubic

    function tone(name) {
        switch (name) {
        case "accent": return accent
        case "good": return good
        case "warn": return warn
        case "bad": return bad
        case "faint": return faint
        case "soft": return soft
        default: return ink
        }
    }

    function toneInk(name) {
        return name === "accent" ? accentInk : name === "bad" ? dangerInk : panel
    }

    readonly property real tintShare: dark ? 0.1 : 0.07
    function toneGround(name) {
        return tint(tone(name), tintShare)
    }

    function tint(base, strength) {
        return Qt.rgba(base.r, base.g, base.b, strength)
    }

    function short(n) {
        n = Math.max(0, Math.floor(Number(n) || 0))
        if (n < 1000)
            return String(n)
        let digits = String(n).length
        const scale = Math.pow(10, digits - 3)
        let kept = Math.floor((n + Math.floor(scale / 2)) / scale)
        if (kept >= 1000) {
            kept = Math.floor(kept / 10)
            digits += 1
        }
        const unit = digits <= 6 ? [3, "K"] : digits <= 9 ? [6, "M"] : [9, "B"]
        const whole = digits - unit[0]
        let text = String(kept)
        if (whole >= 3)
            text += "0".repeat(whole - 3)
        else
            text = (text.slice(0, whole) + "." + text.slice(whole)).replace(/0+$/, "").replace(/\.$/, "")
        return text + unit[1]
    }
}
