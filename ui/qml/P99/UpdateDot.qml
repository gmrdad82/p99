import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: dot
    readonly property bool restart: Backend.desktop && Backend.installNewer
    readonly property bool shown: Backend.desktop && (Backend.updateVersion.length > 0 || Backend.installNewer)
    readonly property string message: restart ? "A newer P99 is installed. Restart to use it."
        : Backend.updateStaged.length ? "P99 " + Backend.updateStaged + " is ready. Restart to update."
        : "P99 " + Backend.updateVersion + " is available."
    readonly property string action: restart ? "Restart" : Backend.updateStaged.length ? "Restart to update" : "Update"
    function act() {
        news.close()
        if (restart)
            Backend.restartApp()
        else if (Backend.updateStaged.length)
            Backend.restartToUpdate()
        else
            Backend.updateNow()
    }
    visible: shown
    width: 10
    height: 10

    Rectangle {
        anchors.fill: parent
        objectName: "circle"
        radius: Theme.pill(height)
        color: Theme.accent
        border.width: 2
        border.color: Theme.ground
    }
    Item {
        anchors.centerIn: parent
        width: 24
        height: 24
        Accessible.role: Accessible.Button
        Accessible.name: dot.message
        Accessible.onPressAction: news.open()
        HoverHandler { id: over; cursorShape: Qt.PointingHandCursor }
        ToolTip.visible: over.hovered && !news.opened
        ToolTip.text: dot.message
        ToolTip.delay: 500
        TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: news.open() }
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
