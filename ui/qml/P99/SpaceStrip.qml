import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: strip
    objectName: "space-strip"
    property real room: 320
    property int size: Theme.glyph(28)
    readonly property int space: Theme.touch ? Math.max(12, Theme.hit - size) : 12
    readonly property int step: size + space
    readonly property var all: {
        Backend.spacesRev
        const out = []
        for (let i = 0; i < Backend.spaces.count; ++i) {
            const s = Backend.spaces.get(i)
            if (!Backend.quietSpaces[s.slug] || !Backend.allSpaces && s.slug === Backend.space)
                out.push({ slug: s.slug, name: s.name, tint: s.tint, icon: s.icon })
        }
        return out
    }
    readonly property bool single: Backend.spaces.count < 2
    readonly property int fits: Math.max(2, Math.floor((room + space) / step))
    readonly property int most: all.length <= fits ? all.length : fits - 1
    readonly property int more: all.length - most
    readonly property var shown: {
        const first = all.slice(0, most)
        const at = Backend.allSpaces ? -1 : all.findIndex(s => s.slug === Backend.space)
        return at >= most && most > 0 ? first.slice(0, most - 1).concat([all[at]]) : first
    }
    implicitWidth: single ? alone.width : shown.length * step - space + (more > 0 ? space + rest.width : 0)
    implicitHeight: Theme.reach(size)
    Accessible.role: Accessible.Grouping
    Accessible.name: "Spaces"

    function press(slug) {
        if (!Backend.allSpaces && Backend.space === slug)
            Backend.setAllSpaces(true)
        else
            Backend.selectSpace(slug)
    }

    Row {
        id: alone
        visible: strip.single && Backend.spaces.count > 0
        spacing: 10
        anchors.verticalCenter: parent.verticalCenter
        SpaceBadge { size: strip.size; anchors.verticalCenter: parent.verticalCenter }
        Words {
            text: strip.all.length ? strip.all[0].name : ""
            size: Theme.controlText + 1
            strong: true
            width: Math.min(implicitWidth, Math.max(60, strip.room - strip.size - 10))
            anchors.verticalCenter: parent.verticalCenter
            Tag { name: "top:space-name" }
        }
    }

    Repeater {
        model: strip.single ? [] : strip.shown
        Item {
            id: one
            required property var modelData
            required property int index
            readonly property bool on: !Backend.allSpaces && Backend.space === modelData.slug
            readonly property real radius: badge.radius
            objectName: "strip-space"
            x: index * strip.step
            width: strip.size
            height: strip.size
            anchors.verticalCenter: parent.verticalCenter
            activeFocusOnTab: !Theme.touch
            Accessible.role: Accessible.CheckBox
            Accessible.name: modelData.name
            Accessible.description: on ? "Show all spaces" : "Show only this space"
            Accessible.checked: on
            Accessible.onPressAction: strip.press(modelData.slug)
            Keys.onPressed: e => {
                if (e.key === Qt.Key_Space || e.key === Qt.Key_Return || e.key === Qt.Key_Enter) {
                    e.accepted = true
                    strip.press(one.modelData.slug)
                }
            }
            ToolTip.visible: over.hovered
            ToolTip.text: modelData.name + (on ? " · show all spaces" : "")
            ToolTip.delay: 300
            Rectangle {
                objectName: "strip-frame"
                anchors.fill: parent
                anchors.margins: -4
                radius: badge.radius + 4
                color: "transparent"
                border.width: 2
                border.color: Theme.accent
                visible: opacity > 0
                opacity: one.on ? 1 : 0
                Behavior on opacity { enabled: !Theme.turning; NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
            }
            SpaceBadge {
                id: badge
                size: strip.size
                space: one.modelData.slug
                row: one.modelData
                opacity: one.on || Backend.allSpaces ? 1 : over.hovered || one.activeFocus ? 0.85 : 0.45
                Behavior on opacity { enabled: !Theme.turning; NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
            }
            FocusRing { shown: one.activeFocus; gap: one.on ? 5 : 2 }
            HoverHandler { id: over; enabled: !Theme.touch; cursorShape: Qt.PointingHandCursor }
            TapHandler { margin: Theme.touch ? (Theme.hit - strip.size) / 2 : strip.space / 2; onTapped: strip.press(one.modelData.slug) }
            Tag { name: "top:space:" + one.modelData.slug }
        }
    }

    Rectangle {
        id: rest
        visible: !strip.single && strip.more > 0
        x: strip.shown.length * strip.step
        width: Math.max(strip.size, restWords.implicitWidth + 12)
        height: strip.size
        radius: Theme.spaceRadius(strip.size)
        anchors.verticalCenter: parent.verticalCenter
        color: restOver.hovered ? Theme.lifted : Theme.raised
        activeFocusOnTab: !Theme.touch
        Accessible.role: Accessible.Button
        Accessible.name: strip.more + (strip.more === 1 ? " more space" : " more spaces")
        Accessible.onPressAction: Nav.spaceSheet = true
        Keys.onPressed: e => {
            if (e.key === Qt.Key_Space || e.key === Qt.Key_Return || e.key === Qt.Key_Enter) {
                e.accepted = true
                Nav.spaceSheet = true
            }
        }
        Words { id: restWords; anchors.centerIn: parent; text: "+" + strip.more; size: Theme.small; strong: true; tone: "soft" }
        FocusRing { shown: rest.activeFocus }
        HoverHandler { id: restOver; enabled: !Theme.touch; cursorShape: Qt.PointingHandCursor }
        TapHandler { margin: Theme.touch ? (Theme.hit - strip.size) / 2 : 0; onTapped: Nav.spaceSheet = true }
        Tag { name: "top:spaces" }
    }
}
