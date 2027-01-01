import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: row
    property string title: ""
    property var options: []
    property string value: ""
    property string tag: ""
    property bool line: true
    signal chose(string value)

    readonly property var current: options.find(o => o.id === value) || options[0] || ({ id: "", name: "" })
    readonly property bool marked: options.some(o => o.glyph !== undefined)
    readonly property bool open: menu.visible

    width: parent ? parent.width : 0
    height: Math.max(Theme.fit(56, 2), words.implicitHeight + Theme.gapMedium * 2)
    activeFocusOnTab: !Theme.touch
    Accessible.role: Accessible.ComboBox
    Accessible.name: title + ", " + current.name
    Accessible.onPressAction: show()
    Keys.onPressed: e => {
        if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter || e.key === Qt.Key_Space || e.key === Qt.Key_Down) {
            e.accepted = true
            show(true)
        }
    }

    function show(byKeys) {
        if (menu.visible)
            return
        menu.byKeys = byKeys === true
        menu.at = Math.max(0, options.indexOf(current))
        menu.open()
    }

    function choose(id) {
        menu.close()
        if (id !== value)
            chose(id)
    }

    Rectangle {
        anchors.fill: parent
        anchors.margins: 1
        radius: Nav.cls === "narrow" ? 0 : Theme.radius - 1
        color: menu.visible || hover.hovered || row.activeFocus ? Theme.raised : "transparent"
        opacity: row.activeFocus && !menu.visible ? 1 : 0.5
        Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
    }
    Rectangle { visible: row.line; x: Theme.gapLarge; width: parent.width - x; height: 1; color: Theme.hairline }
    HoverHandler { id: hover; cursorShape: Qt.PointingHandCursor }
    TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: row.show() }

    Column {
        id: words
        x: Theme.gapLarge
        anchors.verticalCenter: parent.verticalCenter
        width: chevron.x - x - Theme.gap
        spacing: 2
        Words { objectName: "pick-title"; width: parent.width; text: row.title }
        Words { objectName: "pick-now"; width: parent.width; text: row.current.name; size: Theme.small; tone: "faint" }
    }
    Icon {
        id: chevron
        name: "down"
        size: Theme.glyph(14)
        colour: Theme.faint
        anchors.right: parent.right
        anchors.rightMargin: Theme.gapLarge
        anchors.verticalCenter: parent.verticalCenter
        rotation: menu.visible ? 180 : 0
        Behavior on rotation { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
    }
    Tag { name: row.tag.length ? row.tag + "row" : "" }

    Popup {
        id: menu
        objectName: row.tag + "menu"
        property int at: 0
        property bool byKeys: false
        readonly property real room: (row.Window.width || 400) - 16
        x: Theme.gapLarge - 6
        y: row.height + 4
        margins: 8
        padding: 6
        width: Math.min(room, Math.max(Theme.span(200), choices.need + padding * 2))
        popupType: Popup.Item
        focus: true
        closePolicy: Popup.CloseOnEscape | Popup.CloseOnPressOutside
        transformOrigin: Popup.TopLeft
        onOpened: Nav.menu = menu
        onClosed: {
            if (Nav.menu === menu)
                Nav.menu = null
            if (byKeys)
                row.forceActiveFocus()
        }
        enter: Transition {
            NumberAnimation { property: "opacity"; from: 0; to: 1; duration: Theme.fast; easing.type: Theme.easing }
            NumberAnimation { property: "scale"; from: 0.97; to: 1; duration: Theme.fast; easing.type: Theme.easing }
        }
        exit: Transition {
            NumberAnimation { property: "opacity"; from: 1; to: 0; duration: Theme.fast; easing.type: Theme.easing }
        }
        background: MenuPanel { objectName: "pick-panel" }
        contentItem: Column {
            id: choices
            spacing: 2
            focus: true
            readonly property real need: {
                let most = 0
                for (let i = 0; i < seats.count; ++i) {
                    const seat = seats.itemAt(i)
                    most = Math.max(most, seat ? seat.need : 0)
                }
                return most
            }
            Keys.onPressed: e => {
                const last = row.options.length - 1
                const to = e.key === Qt.Key_Down ? menu.at + 1 : e.key === Qt.Key_Up ? menu.at - 1 : e.key === Qt.Key_Home ? 0 : e.key === Qt.Key_End ? last : -2
                if (to > -2) {
                    e.accepted = true
                    menu.at = (to + last + 1) % (last + 1)
                } else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter || e.key === Qt.Key_Space) {
                    e.accepted = true
                    row.choose(row.options[menu.at].id)
                }
            }
            Repeater {
                id: seats
                model: row.options
                Rectangle {
                    id: seat
                    required property var modelData
                    required property int index
                    readonly property bool on: row.current.id === modelData.id
                    readonly property real need: label.x + label.implicitWidth + 14 + tick.width + 12
                    objectName: "pick-option"
                    width: choices.width
                    height: Theme.touch ? Math.max(Theme.hit, Theme.fit(34)) : Theme.fit(34)
                    radius: Theme.pill(height)
                    color: over.hovered || menu.at === index ? Theme.raised : "transparent"
                    Accessible.role: Accessible.RadioButton
                    Accessible.name: modelData.name
                    Accessible.checkable: true
                    Accessible.checked: on
                    Accessible.onPressAction: row.choose(modelData.id)
                    Item {
                        id: mark
                        visible: row.marked
                        x: 12
                        width: visible ? Theme.glyph(34) : 0
                        height: parent.height
                        Icon {
                            objectName: "pick-icon"
                            anchors.centerIn: parent
                            name: seat.modelData.glyph || ""
                            size: Theme.glyph(name === "p99" ? 32 : 18)
                            colour: Theme.ink
                        }
                    }
                    Words {
                        id: label
                        objectName: "pick-name"
                        x: row.marked ? mark.x + mark.width + 10 : 12
                        width: Math.max(0, Math.min(implicitWidth, seat.width - x - tick.width - 24))
                        anchors.verticalCenter: parent.verticalCenter
                        text: seat.modelData.name
                        strong: seat.on
                        size: Theme.touch ? Theme.body + 1 : Theme.body
                        font.family: seat.modelData.family || Theme.sans
                    }
                    Icon {
                        id: tick
                        objectName: "pick-tick"
                        visible: seat.on
                        name: "check"
                        size: Theme.glyph(16)
                        colour: Theme.accent
                        bg: Theme.panel
                        anchors.right: parent.right
                        anchors.rightMargin: 12
                        anchors.verticalCenter: parent.verticalCenter
                    }
                    HoverHandler { id: over; cursorShape: Qt.PointingHandCursor; onHoveredChanged: if (hovered) menu.at = seat.index }
                    TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: row.choose(seat.modelData.id) }
                    Tag { name: row.tag.length ? row.tag + seat.modelData.id : "" }
                }
            }
        }
    }
}
