import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: spot
    property string tag: ""
    property string says: "Change picture"
    property real size: 30
    property real corner: Theme.pill(size)
    property bool able: true
    property bool has: false
    property bool centred: false
    property bool quiet: false
    readonly property alias work: pictureWork
    readonly property bool lit: enabled && (hover.hovered || activeFocus || pictureMenu.opened)
    default property alias content: held.data
    signal chosen(string url)
    signal cleared()
    width: size
    height: size
    enabled: able && !pictureWork.waiting
    activeFocusOnTab: able
    Accessible.role: able ? Accessible.Button : Accessible.Graphic
    Accessible.name: says
    Accessible.onPressAction: pictureMenu.show(true)
    Keys.onPressed: e => {
        if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter || e.key === Qt.Key_Space) {
            e.accepted = true
            pictureMenu.show(true)
        }
    }

    function choose() {
        if (Backend.pictureChooser) {
            const url = Backend.pictureChooser()
            if (url)
                spot.chosen(url)
            return
        }
        picker.active = true
        picker.item.open()
    }

    Tag { name: spot.tag + ":avatar" }

    Loader {
        id: picker
        active: false
        sourceComponent: Component {
            FilePicker { onAccepted: if (selectedFiles.length) spot.chosen(String(selectedFiles[0])) }
        }
    }

    Busy { id: pictureWork; mark: spot }

    Item {
        id: held
        anchors.fill: parent
        opacity: pictureWork.showing ? pictureWork.breath : 1
    }
    Rectangle {
        anchors.fill: parent
        radius: spot.corner
        color: Theme.scrim
        opacity: spot.lit && !Theme.touch ? 0.55 : 0
        Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
    }
    Rectangle {
        objectName: spot.tag + ":badge"
        readonly property int side: spot.quiet ? 16 : Theme.touch ? 30 : 26
        width: side
        height: side
        radius: Theme.pill(width)
        x: parent.width - width + (spot.quiet ? 5 : 2)
        y: parent.height - height + (spot.quiet ? 5 : 2)
        color: Theme.accent
        border.width: spot.quiet ? 1 : 2
        border.color: Theme.panel
        visible: spot.enabled && opacity > 0
        opacity: Theme.touch && !spot.quiet || spot.lit ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
        Icon { anchors.centerIn: parent; name: "pencil"; size: spot.quiet ? 10 : 14; colour: Theme.accentInk }
    }
    Rectangle {
        anchors.fill: parent
        anchors.margins: -4
        radius: spot.corner + 4
        color: "transparent"
        border.width: 2
        border.color: Theme.accent
        visible: spot.activeFocus
    }
    HoverHandler { id: hover; enabled: spot.enabled; cursorShape: Qt.PointingHandCursor }
    MouseArea {
        anchors.fill: parent
        anchors.margins: Math.min(0, (spot.size - (Theme.touch ? Theme.hit : spot.size)) / 2)
        enabled: spot.enabled
        onClicked: pictureMenu.show(false)
    }

    component MenuRow: Rectangle {
        id: menuRow
        property string text: ""
        property string tone: "ink"
        property string tag: ""
        property string glyph: ""
        signal chosen()
        width: parent ? parent.width : 0
        height: Theme.touch ? Theme.hit : 34
        radius: Theme.pill(height)
        color: activeFocus || rowHover.hovered ? Theme.raised : "transparent"
        activeFocusOnTab: visible
        Accessible.role: Accessible.MenuItem
        Accessible.name: text
        Accessible.onPressAction: chosen()
        Keys.onPressed: e => {
            if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter || e.key === Qt.Key_Space) {
                e.accepted = true
                chosen()
            }
        }
        Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
        Icon { visible: menuRow.glyph.length > 0; x: 12; anchors.verticalCenter: parent.verticalCenter; name: menuRow.glyph; size: 16; colour: menuRow.tone === "bad" ? Theme.bad : Theme.soft; bg: menuRow.color.a > 0 ? menuRow.color : Theme.panel }
        Words { x: menuRow.glyph.length ? 38 : 12; anchors.verticalCenter: parent.verticalCenter; width: parent.width - x - 12; text: menuRow.text; tone: menuRow.tone }
        HoverHandler { id: rowHover; cursorShape: Qt.PointingHandCursor }
        TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: menuRow.chosen() }
        Tag { name: menuRow.tag }
    }

    Popup {
        id: pictureMenu
        objectName: spot.tag + ":pictureMenu"
        popupType: Popup.Item
        property bool byKeys: false
        function show(keys) {
            byKeys = keys
            open()
        }
        width: 224
        x: spot.centred ? (spot.width - width) / 2 : 0
        y: spot.height + Theme.gap
        margins: Theme.gap
        padding: 6
        focus: true
        closePolicy: Popup.CloseOnEscape | Popup.CloseOnPressOutside
        transformOrigin: spot.centred ? Popup.Top : Popup.TopLeft
        onOpened: {
            Nav.menu = pictureMenu
            if (byKeys)
                chooseRow.forceActiveFocus()
        }
        onClosed: {
            if (Nav.menu === pictureMenu)
                Nav.menu = null
            if (byKeys)
                spot.forceActiveFocus()
        }
        enter: Transition {
            NumberAnimation { property: "opacity"; from: 0; to: 1; duration: Theme.fast; easing.type: Theme.easing }
            NumberAnimation { property: "scale"; from: 0.96; to: 1; duration: Theme.fast; easing.type: Theme.easing }
        }
        exit: Transition {
            NumberAnimation { property: "opacity"; from: 1; to: 0; duration: Theme.fast; easing.type: Theme.easing }
        }
        background: MenuPanel { objectName: spot.tag + ":menuPanel" }
        contentItem: Column {
            objectName: spot.tag + ":menu"
            spacing: 2
            MenuRow {
                id: chooseRow
                text: "Choose a picture…"
                glyph: "image"
                tag: spot.tag + ":picture"
                KeyNavigation.down: removeRow.visible ? removeRow : null
                onChosen: { pictureMenu.close(); spot.choose() }
            }
            MenuRow {
                id: removeRow
                visible: spot.has
                text: "Remove picture"
                glyph: "trash"
                tone: "bad"
                tag: spot.tag + ":nopicture"
                KeyNavigation.up: chooseRow
                onChosen: { pictureMenu.close(); spot.cleared() }
            }
        }
    }
}
