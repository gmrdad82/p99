import QtQuick
import P99

Rectangle {
    id: viewer
    property string url: ""
    property string name: ""
    property bool zoomed: false
    readonly property bool open: url.length > 0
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
        zoomed = false
    }

    Keys.onEscapePressed: close()
    Keys.onSpacePressed: zoomed = !zoomed
    Keys.onPressed: e => { if (e.key === Qt.Key_Z) zoomed = !zoomed }

    Connections {
        target: Backend
        function onAttachmentReady(id, url, contentType, name) {
            if (contentType.indexOf("image/") === 0)
                viewer.show(url, name)
            else if (!Nav.touring)
                Qt.openUrlExternally(url)
        }
    }

    TapHandler { onTapped: viewer.close() }

    Flickable {
        flickDeceleration: Theme.flickDeceleration
        maximumFlickVelocity: Theme.flickVelocity
        id: area
        anchors.fill: parent
        anchors.topMargin: 56 + Nav.safeTop
        anchors.bottomMargin: Nav.safeBottom + 16
        contentWidth: viewer.zoomed ? Math.max(width, picture.implicitWidth) : width
        contentHeight: viewer.zoomed ? Math.max(height, picture.implicitHeight) : height
        clip: true
        interactive: viewer.zoomed
        Image {
            id: picture
            width: area.contentWidth
            height: area.contentHeight
            source: viewer.url
            fillMode: viewer.zoomed ? Image.Pad : Image.PreserveAspectFit
            asynchronous: true
            smooth: true
            TapHandler { onTapped: viewer.zoomed = !viewer.zoomed }
        }
    }

    Item {
        y: Nav.safeTop
        width: parent.width
        height: 56
        Words { x: Theme.gapLarge; anchors.verticalCenter: parent.verticalCenter; text: viewer.name; color: "#ffffff"; strong: true; width: parent.width - 140 }
        Words { anchors.right: shut.left; anchors.rightMargin: 12; anchors.verticalCenter: parent.verticalCenter; text: viewer.zoomed ? "Fit" : "Full size"; color: "#c8cbd2"; size: Theme.small + 1; TapHandler { onTapped: viewer.zoomed = !viewer.zoomed } }
        Btn { id: shut; look: "ghost"; glyph: "close"; text: ""; fore: "#ffffff"; anchors.right: parent.right; anchors.rightMargin: 8; anchors.verticalCenter: parent.verticalCenter; onClicked: viewer.close(); Tag { name: "viewer:close" } }
    }
}
