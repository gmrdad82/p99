import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: dot
    readonly property bool restart: Backend.desktop && Backend.installNewer
    property bool compact: false
    readonly property bool ready: restart || Backend.updateStaged.length > 0
    readonly property bool asIcon: ready
    readonly property bool asDot: compact && !ready
    readonly property bool marked: asIcon || asDot
    readonly property string tip: restart ? "Restart to use the newer P99"
        : Backend.updateStaged.length ? "Restart to update · P99 " + Backend.updateStaged
        : "P99 " + Backend.updateVersion + " is available."
    readonly property bool shown: Backend.desktop && (Backend.updateVersion.length > 0 || Backend.updateStaged.length > 0 || Backend.installNewer)
    readonly property string message: restart ? "A newer P99 is installed. Restart to use it."
        : Backend.updateStaged.length ? "P99 " + Backend.updateStaged + " is ready. Restart to update."
        : "P99 " + Backend.updateVersion + " is available."
    readonly property string action: restart ? "Restart" : Backend.updateStaged.length ? "Restart to update" : "Update"
    Busy { id: work; busy: Backend.updateChecking }
    function act() {
        news.close()
        if (work.waiting)
            return
        if (restart)
            work.track(Backend.restartApp())
        else if (Backend.updateStaged.length)
            work.track(Backend.restartToUpdate())
        else
            work.track(Backend.updateNow())
    }
    function press() {
        if (work.waiting)
            return
        if (compact && ready)
            act()
        else
            news.open()
    }
    visible: shown
    width: asIcon ? 28 : asDot ? 24 : pill.implicitWidth
    height: asIcon ? 28 : asDot ? 24 : pill.implicitHeight

    Btn {
        id: pill
        visible: !dot.marked
        look: "primary"
        face: Theme.control
        text: "Update"
        busy: Backend.updateChecking
        onClicked: track(Backend.updateNow())
        Tag { name: "rail:update" }
    }
    Rectangle {
        id: halo
        visible: dot.asDot
        anchors.centerIn: parent
        width: 10
        height: 10
        radius: Theme.pill(height)
        color: Theme.accent
        SequentialAnimation on scale {
            running: halo.visible && !Theme.still
            loops: Animation.Infinite
            NumberAnimation { from: 1; to: 2.2; duration: 1400; easing.type: Easing.OutCubic }
            NumberAnimation { from: 2.2; to: 1; duration: 0 }
        }
        SequentialAnimation on opacity {
            running: halo.visible && !Theme.still
            loops: Animation.Infinite
            NumberAnimation { from: 0.5; to: 0; duration: 1400; easing.type: Easing.OutCubic }
            NumberAnimation { from: 0; to: 0.5; duration: 0 }
        }
    }
    Rectangle {
        visible: dot.asDot
        anchors.centerIn: parent
        objectName: "circle"
        width: 10
        height: 10
        radius: Theme.pill(height)
        color: Theme.accent
        SequentialAnimation on opacity {
            running: dot.asDot && dot.shown && !Theme.still
            loops: Animation.Infinite
            NumberAnimation { from: 1; to: 0.65; duration: 1400; easing.type: Easing.InOutSine }
            NumberAnimation { from: 0.65; to: 1; duration: 1400; easing.type: Easing.InOutSine }
        }
    }
    Rectangle {
        id: ring
        visible: dot.asIcon
        anchors.centerIn: parent
        objectName: "circle"
        width: 20
        height: 20
        radius: Theme.pill(height)
        color: "transparent"
        border.width: 1.5
        border.color: Theme.accent
        SequentialAnimation on scale {
            running: ring.visible && !Theme.still
            loops: Animation.Infinite
            NumberAnimation { from: 1; to: 1.5; duration: 1400; easing.type: Easing.OutCubic }
            NumberAnimation { from: 1.5; to: 1; duration: 0 }
        }
        SequentialAnimation on opacity {
            running: ring.visible && !Theme.still
            loops: Animation.Infinite
            NumberAnimation { from: 0.5; to: 0; duration: 1400; easing.type: Easing.OutCubic }
            NumberAnimation { from: 0; to: 0.5; duration: 0 }
        }
    }
    Rectangle {
        visible: dot.asIcon && (hit.activeFocus || over.hovered)
        anchors.fill: parent
        objectName: "pill"
        radius: Theme.corner(Theme.radiusControl, height)
        color: over.hovered ? Theme.tint(Theme.accent, Theme.dark ? 0.2 : 0.12) : "transparent"
        border.width: hit.activeFocus ? 2 : 0
        border.color: Theme.accent
    }
    Icon {
        id: glyph
        visible: dot.asIcon
        anchors.centerIn: parent
        name: "restart"
        size: 16
        colour: Theme.accent
        SequentialAnimation on opacity {
            running: dot.asIcon && dot.shown && !Theme.still
            loops: Animation.Infinite
            NumberAnimation { from: 1; to: 0.65; duration: 1400; easing.type: Easing.InOutSine }
            NumberAnimation { from: 0.65; to: 1; duration: 1400; easing.type: Easing.InOutSine }
        }
        Tag { name: dot.compact ? "rail:restart" : "update-dot:icon" }
    }
    Item {
        id: hit
        visible: dot.marked
        anchors.fill: parent
        activeFocusOnTab: true
        Accessible.role: Accessible.Button
        Accessible.name: dot.tip
        Accessible.onPressAction: dot.press()
        Keys.onPressed: e => {
            if (e.key === Qt.Key_Space || e.key === Qt.Key_Return || e.key === Qt.Key_Enter) {
                e.accepted = true
                dot.press()
            }
        }
        HoverHandler { id: over; cursorShape: Qt.PointingHandCursor }
        ToolTip.visible: over.hovered && !news.opened
        ToolTip.text: dot.tip
        ToolTip.delay: 300
        TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: dot.press() }
        Tag { name: "update-dot:hit" }
    }
    Tag { name: "update-dot" }

    Popup {
        id: news
        objectName: "update-dot:popup"
        popupType: Popup.Item
        x: -6
        y: {
            const at = dot.mapToItem(null, 0, 0)
            const room = (dot.Window.height || 900) - at.y - dot.height - 16
            return room < implicitHeight ? -implicitHeight - 8 : dot.height + 8
        }
        width: Math.min(330, (dot.Window.width || 350) - 16)
        padding: 14
        margins: 8
        closePolicy: Popup.CloseOnEscape | Popup.CloseOnPressOutside
        background: MenuPanel {}
        enter: Transition {
            NumberAnimation { property: "opacity"; from: 0; to: 1; duration: Theme.fast; easing.type: Theme.easing }
            NumberAnimation { property: "scale"; from: 0.97; to: 1; duration: Theme.fast; easing.type: Theme.easing }
        }
        exit: Transition { NumberAnimation { property: "opacity"; from: 1; to: 0; duration: Theme.fast; easing.type: Theme.easing } }
        contentItem: Column {
            spacing: 12
            Words {
                width: parent.width
                wrapMode: Text.Wrap
                text: dot.message
                Tag { name: "update-dot:words" }
            }
            Btn {
                look: "primary"
                text: dot.action
                enabled: !Backend.updateChecking
                onClicked: dot.act()
                Tag { name: "update-dot:act" }
            }
        }
    }
    function show() {
        news.open()
    }
}
