import QtQuick
import P99

Item {
    id: edge
    required property Flickable view
    property color colour: Theme.rail
    property int size: 28
    property int inset: 0
    readonly property bool above: view.contentY > 1
    readonly property bool below: view.contentY + view.height < view.contentHeight - 1
    x: view.x
    y: view.y
    width: view.width - inset
    height: view.height
    z: 2

    function selectedIn(item) {
        for (const c of item.children) {
            if (!c.visible)
                continue
            if (c.selected === true && c.height > 0)
                return c
            const found = selectedIn(c)
            if (found)
                return found
        }
        return null
    }

    function clamp() {
        const most = Math.max(0, view.contentHeight - view.height)
        if (view.contentY > most)
            view.contentY = most
        else if (view.contentY < 0)
            view.contentY = 0
    }

    function reveal() {
        Qt.callLater(edge.revealNow)
    }

    function revealNow() {
        const item = selectedIn(view.contentItem)
        if (!item)
            return
        const top = item.mapToItem(view.contentItem, 0, 0).y
        const room = edge.size
        const most = Math.max(0, view.contentHeight - view.height)
        let to = view.contentY
        if (top < view.contentY + room)
            to = top - room
        else if (top + item.height > view.contentY + view.height - room)
            to = top + item.height + room - view.height
        to = Math.max(0, Math.min(most, to))
        if (Math.abs(to - view.contentY) < 0.5)
            return
        slide.stop()
        if (Theme.still) {
            view.contentY = to
            return
        }
        slide.to = to
        slide.start()
    }

    NumberAnimation { id: slide; target: edge.view; property: "contentY"; duration: Theme.normal; easing.type: Theme.easing }

    Connections {
        target: edge.view
        function onHeightChanged() { slide.stop(); edge.clamp() }
        function onContentHeightChanged() { edge.clamp(); edge.reveal() }
        function onMovementStarted() { slide.stop() }
    }
    Connections {
        target: Backend
        function onProjectChanged() { edge.reveal() }
        function onSpaceChanged() { edge.reveal() }
        function onAllSpacesChanged() { edge.reveal() }
        function onReadyChanged() { edge.reveal() }
    }
    Connections {
        target: Nav
        function onViewChanged() { edge.reveal() }
    }
    Component.onCompleted: reveal()

    Rectangle {
        objectName: "fade:top"
        width: parent.width
        height: edge.size
        opacity: edge.above ? 1 : 0
        visible: opacity > 0
        gradient: Gradient {
            GradientStop { position: 0; color: edge.colour }
            GradientStop { position: 1; color: Theme.tint(edge.colour, 0) }
        }
        Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
    }

    Rectangle {
        objectName: "fade:bottom"
        anchors.bottom: parent.bottom
        width: parent.width
        height: edge.size
        opacity: edge.below ? 1 : 0
        visible: opacity > 0
        gradient: Gradient {
            GradientStop { position: 0; color: Theme.tint(edge.colour, 0) }
            GradientStop { position: 1; color: edge.colour }
        }
        Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
    }
}
