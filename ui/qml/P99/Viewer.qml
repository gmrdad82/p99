import QtQuick
import P99

Rectangle {
    id: viewer
    property string url: ""
    property string name: ""
    property int current: 0
    property var ids: []
    property bool zoomed: false
    readonly property bool open: url.length > 0 || current > 0
    readonly property int at: ids.indexOf(current)
    readonly property bool many: ids.length > 1 && at >= 0
    readonly property var file: current > 0 ? Backend.fileOf(current) : null
    readonly property bool picture: file ? file.image : url.length > 0
    readonly property bool lost: file !== null && !!Backend.fileFailed[current]
    visible: opacity > 0
    opacity: open ? 1 : 0
    color: Theme.dark ? "#f00b0c0e" : "#f0101114"
    Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }

    function show(u, n) {
        zoomed = false
        name = n
        url = u
        forceActiveFocus()
    }

    function close() {
        url = ""
        current = 0
        ids = []
        zoomed = false
        focus = false
    }

    function step(d) {
        if (!many)
            return
        const id = ids[(at + d + ids.length) % ids.length]
        const f = Backend.fileOf(id)
        if (!f)
            return
        zoomed = false
        url = ""
        current = id
        name = f.name
        if (f.image)
            Backend.openAttachment(id, ids)
    }

    Keys.onSpacePressed: if (picture) zoomed = !zoomed
    Keys.onLeftPressed: step(-1)
    Keys.onRightPressed: step(1)
    Keys.onPressed: e => { if (e.key === Qt.Key_Z && picture) zoomed = !zoomed }

    Connections {
        target: Backend
        function onAttachmentReady(id, url, contentType, name) {
            if (contentType.indexOf("image/") === 0) {
                if (viewer.open && viewer.current !== id && viewer.ids.indexOf(id) >= 0)
                    return
                viewer.current = id
                viewer.ids = Backend.filesBeside
                viewer.show(url, name)
            } else if (!Nav.touring)
                Qt.openUrlExternally(url)
        }
    }

    TapHandler { onTapped: viewer.close() }

    DragHandler {
        id: swipe
        target: null
        enabled: viewer.many && !viewer.zoomed
        yAxis.enabled: false
        property real moved: 0
        onActiveTranslationChanged: if (active) moved = activeTranslation.x
        onActiveChanged: {
            if (active)
                moved = 0
            else if (Math.abs(moved) > 48)
                viewer.step(moved < 0 ? 1 : -1)
        }
    }

    Flickable {
        flickDeceleration: Theme.flickDeceleration
        maximumFlickVelocity: Theme.flickVelocity
        id: area
        visible: viewer.picture && !viewer.lost
        anchors.fill: parent
        anchors.topMargin: 56 + Nav.safeTop
        anchors.bottomMargin: Nav.safeBottom + 16
        contentWidth: viewer.zoomed ? Math.max(width, picture.implicitWidth) : width
        contentHeight: viewer.zoomed ? Math.max(height, picture.implicitHeight) : height
        clip: true
        interactive: viewer.zoomed
        Image {
            id: picture
            objectName: "viewer-picture"
            width: area.contentWidth
            height: area.contentHeight
            source: viewer.url
            fillMode: viewer.zoomed ? Image.Pad : Image.PreserveAspectFit
            asynchronous: true
            smooth: true
            opacity: status === Image.Ready ? 1 : 0
            Behavior on opacity { enabled: Theme.fast > 0 && picture.status === Image.Ready; NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
            TapHandler { onTapped: viewer.zoomed = !viewer.zoomed }
        }
    }

    Column {
        id: other
        objectName: "viewer-other"
        visible: viewer.file !== null && (!viewer.picture || viewer.lost)
        anchors.centerIn: parent
        width: Math.min(parent.width - 128, 360)
        spacing: Theme.gapMedium
        Icon { anchors.horizontalCenter: parent.horizontalCenter; name: viewer.file && viewer.file.video ? "play" : viewer.picture ? "image" : "clip"; size: 48; bg: viewer.color; colour: "#c8cbd2" }
        Words { width: parent.width; horizontalAlignment: Text.AlignHCenter; wrapMode: Text.Wrap; text: viewer.name; color: "#ffffff"; strong: true }
        Words { width: parent.width; horizontalAlignment: Text.AlignHCenter; wrapMode: Text.Wrap; text: viewer.lost ? "It didn't load." : viewer.file && viewer.file.bytes > 0 ? Backend.sizeSaid(viewer.file.bytes) : ""; visible: text.length > 0; color: "#c8cbd2"; size: Theme.small + 1 }
        Btn {
            anchors.horizontalCenter: parent.horizontalCenter
            text: viewer.lost ? "Try again" : "Open"
            busy: viewer.current > 0 && Backend.fetching(viewer.current)
            onClicked: Backend.openAttachment(viewer.current, viewer.ids)
            Tag { name: "viewer:open" }
        }
    }

    Repeater {
        model: viewer.many ? [-1, 1] : []
        Btn {
            required property int modelData
            look: "ghost"
            glyph: modelData < 0 ? "back" : "right"
            text: ""
            fore: "#ffffff"
            x: modelData < 0 ? Nav.safeLeft + 8 : viewer.width - width - Nav.safeRight - 8
            anchors.verticalCenter: viewer.verticalCenter
            Accessible.name: modelData < 0 ? "Previous file" : "Next file"
            onClicked: viewer.step(modelData)
            Tag { name: modelData < 0 ? "viewer:previous" : "viewer:next" }
        }
    }

    Item {
        y: Nav.safeTop
        width: parent.width
        height: Theme.fit(56)
        Words { x: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; text: viewer.name; color: "#ffffff"; strong: true; width: Math.min(implicitWidth, count.x - x - (count.visible ? Theme.gap : 0)); id: title }
        Words { id: count; objectName: "viewer-count"; visible: viewer.many; anchors.right: full.left; anchors.rightMargin: visible ? 12 : 0; width: visible ? implicitWidth : 0; anchors.verticalCenter: parent.verticalCenter; text: (viewer.at + 1) + " / " + viewer.ids.length; numbers: true; color: "#c8cbd2"; size: Theme.small + 1 }
        Words { id: full; visible: area.visible; anchors.right: shut.left; anchors.rightMargin: 12; anchors.verticalCenter: parent.verticalCenter; text: viewer.zoomed ? "Fit" : "Full size"; color: "#c8cbd2"; size: Theme.small + 1; TapHandler { onTapped: viewer.zoomed = !viewer.zoomed } }
        Btn { id: shut; look: "ghost"; glyph: "close"; text: ""; fore: "#ffffff"; anchors.right: parent.right; anchors.rightMargin: 8; anchors.verticalCenter: parent.verticalCenter; onClicked: viewer.close(); Tag { name: "viewer:close" } }
    }
}
