import QtQuick
import P99

Item {
    id: fold
    property string key: ""
    property var agents: []
    property string said: ""
    property string at: ""
    property var list: []
    property Flickable view: null
    readonly property bool open: !!Backend.openTalks[key]
    property real shown: open ? 1 : 0
    objectName: "talk-fold"
    implicitHeight: line.height + body.height * shown
    height: implicitHeight
    Behavior on shown { enabled: Theme.normal > 0; NumberAnimation { duration: Theme.normal + 40; easing.type: Theme.easing } }

    Rectangle {
        id: line
        objectName: "talk-line"
        width: parent.width
        height: Math.max(Theme.reach(Theme.control), Theme.fit(32))
        radius: Theme.radiusControl
        color: over.hovered ? Theme.raised : "transparent"
        border.width: 1
        border.color: Theme.hairline
        Accessible.role: Accessible.Button
        Accessible.name: words.text
        Accessible.description: fold.open ? "Open" : "Closed"
        Accessible.onPressAction: Backend.showTalk(fold.key, !fold.open)
        activeFocusOnTab: true
        readonly property real room: width - words.x - turn.width - Theme.gapMedium * 2
        Keys.onReturnPressed: Backend.showTalk(fold.key, !fold.open)
        Keys.onSpacePressed: Backend.showTalk(fold.key, !fold.open)
        Pair { id: marks; x: Theme.gapMedium; agents: fold.agents; anchors.verticalCenter: parent.verticalCenter }
        Words { id: words; objectName: "talk-said"; x: marks.x + marks.width + Theme.gap; width: Math.min(implicitWidth, line.room); text: fold.said; size: Theme.small + 1; strong: true; tone: "soft"; anchors.verticalCenter: parent.verticalCenter }
        Words { id: when; visible: words.implicitWidth + Theme.gap + implicitWidth <= line.room; x: words.x + words.width + Theme.gap; text: "· " + Backend.ago(fold.at); size: Theme.small; tone: "faint"; anchors.verticalCenter: parent.verticalCenter }
        Icon { id: turn; name: "down"; size: 14; colour: Theme.faint; anchors.right: parent.right; anchors.rightMargin: Theme.gapMedium; anchors.verticalCenter: parent.verticalCenter; transform: Rotation { origin.x: turn.width / 2; origin.y: turn.height / 2; angle: fold.shown * 180 } }
        HoverHandler { id: over; cursorShape: Qt.PointingHandCursor }
        TapHandler { onTapped: Backend.showTalk(fold.key, !fold.open) }
        FocusRing { around: line; shown: line.activeFocus }
        Tag { name: "talk:" + fold.key }
    }
    Item {
        y: line.height
        width: parent.width
        height: body.height * fold.shown
        clip: fold.shown < 1
        visible: fold.shown > 0
        opacity: fold.shown
        Rectangle { x: Theme.gapMedium; y: Theme.gapMedium; width: 1; height: Math.max(0, body.height - Theme.gapMedium); color: Theme.hairline }
        Loader {
            id: body
            active: fold.open || fold.shown > 0
            width: parent.width
            sourceComponent: Column {
                topPadding: Theme.gapMedium
                spacing: Theme.gapMedium
                Repeater {
                    model: fold.list
                    TalkNote { required property var modelData; x: Theme.gapWide; width: body.width - x; said: modelData; view: fold.view }
                }
            }
        }
    }
}
