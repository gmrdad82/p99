import QtQuick
import P99

Item {
    id: page
    property Item viewer: null
    property int index: 0
    property int small: 0
    readonly property int file: viewer && index < viewer.ids.length ? viewer.ids[index] : 0
    readonly property var about: Backend.fileOf(file)
    readonly property bool here: !!viewer && index === viewer.at
    readonly property bool lost: about !== null && !!Backend.fileFailed[file]
    readonly property bool pictured: about !== null && about.image && !lost
    readonly property string source: pictured ? Backend.fileShown[file] || "" : ""
    readonly property bool close: !!viewer && Math.abs(index - viewer.near) <= 2
    readonly property bool drawn: big.status === Image.Ready || hint.status === Image.Ready
    readonly property bool film: about !== null && about.video && !lost
    readonly property int frame: film && about.frame ? -file : 0
    readonly property int most: Math.ceil(Math.max(Screen.width, Screen.height) * Screen.devicePixelRatio)
    objectName: "viewer-page"

    function aim(tapped) { area.aim(tapped) }
    function play() { Backend.openAttachment(file, viewer.ids) }
    function ask() {
        if (frame !== 0 && close && !Backend.fileShown[frame])
            Backend.wantFile(frame)
    }
    onFrameChanged: ask()
    onCloseChanged: ask()
    Component.onCompleted: ask()

    Flickable {
        id: area
        objectName: "viewer-area"
        readonly property real shape: full.status === Image.Ready ? full.implicitWidth / full.implicitHeight : big.status === Image.Ready ? big.implicitWidth / big.implicitHeight : hint.status === Image.Ready ? hint.implicitWidth / hint.implicitHeight : 1
        readonly property real fitWide: Math.min(width, height * shape)
        readonly property real fitTall: fitWide / shape
        readonly property real wide: fitWide + (full.implicitWidth - fitWide) * grown
        readonly property real tall: fitTall + (full.implicitHeight - fitTall) * grown
        property real grown: page.here && page.viewer.zoomed && full.status === Image.Ready ? 1 : 0
        property point spot: Qt.point(0.5, 0.5)
        property point from: Qt.point(width / 2, height / 2)
        Behavior on grown { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
        function aim(tapped) {
            if (tapped) {
                const p = contentItem.mapToItem(holder, tapped)
                spot = Qt.point(p.x / holder.width, p.y / holder.height)
                from = contentItem.mapToItem(area, tapped)
            } else {
                from = Qt.point(width / 2, height / 2)
                spot = Qt.point((contentX + from.x - holder.x) / holder.width, (contentY + from.y - holder.y) / holder.height)
            }
        }
        onGrownChanged: {
            if (grown === 0) {
                contentX = 0
                contentY = 0
                return
            }
            contentX = Math.max(0, Math.min(contentWidth - width, spot.x * wide + holder.x - from.x))
            contentY = Math.max(0, Math.min(contentHeight - height, spot.y * tall + holder.y - from.y))
        }
        visible: page.pictured
        anchors.fill: parent
        anchors.topMargin: page.viewer ? page.viewer.headroom : 0
        anchors.bottomMargin: page.viewer ? page.viewer.footroom : 0
        contentWidth: Math.max(width, wide)
        contentHeight: Math.max(height, tall)
        clip: grown > 0
        interactive: grown === 1
        flickDeceleration: Theme.flickDeceleration
        maximumFlickVelocity: Theme.flickVelocity

        Item {
            id: holder
            objectName: "viewer-picture"
            x: (area.contentWidth - width) / 2
            y: (area.contentHeight - height) / 2
            width: area.wide
            height: area.tall
            visible: page.drawn
            Image {
                id: hint
                anchors.fill: parent
                visible: big.opacity < 1 && !full.visible
                source: page.source
                sourceSize.height: page.small
                asynchronous: true
                smooth: true
            }
            Image {
                id: big
                objectName: "viewer-big"
                anchors.fill: parent
                visible: !full.visible
                source: page.close ? page.source : ""
                sourceSize: Qt.size(page.most, page.most)
                fillMode: Image.PreserveAspectFit
                asynchronous: true
                smooth: true
                opacity: status === Image.Ready ? 1 : 0
                Behavior on opacity { enabled: Theme.fast > 0 && big.status === Image.Ready; NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
            }
            Image {
                id: full
                objectName: "viewer-full"
                anchors.fill: parent
                visible: area.grown > 0
                source: page.here && page.viewer.near === page.index && big.status === Image.Ready ? page.source : ""
                asynchronous: true
                smooth: true
            }
        }

        TapHandler {
            onTapped: point => {
                const p = area.contentItem.mapToItem(holder, point.position)
                if (p.x < 0 || p.y < 0 || p.x > holder.width || p.y > holder.height)
                    return page.viewer.close()
                page.viewer.flip(point.position)
            }
        }
    }

    Timer { id: slow; interval: 160; running: page.pictured && !page.drawn }

    Column {
        objectName: "viewer-waits"
        visible: page.pictured && !page.drawn && (!slow.running || !page.here)
        anchors.centerIn: parent
        width: Math.min(parent.width - 136, 360)
        spacing: Theme.gapMedium
        Icon { anchors.horizontalCenter: parent.horizontalCenter; name: "image"; size: 48; bg: page.viewer ? page.viewer.ground : "#0b0c0e"; colour: "#c8cbd2" }
        Words { width: parent.width; horizontalAlignment: Text.AlignHCenter; wrapMode: Text.Wrap; text: page.about ? page.about.name : ""; color: "#ffffff"; strong: true }
    }

    Item {
        objectName: "viewer-film"
        visible: page.film
        anchors.fill: area

        Image {
            id: still
            objectName: "viewer-still"
            readonly property real part: implicitWidth > 0 ? Math.min(parent.width / implicitWidth, parent.height / implicitHeight) : 0
            anchors.centerIn: parent
            width: implicitWidth * part
            height: implicitHeight * part
            source: page.frame !== 0 && page.close ? Backend.fileShown[page.frame] || "" : ""
            asynchronous: true
            smooth: true
            opacity: status === Image.Ready ? 1 : 0
            Behavior on opacity { enabled: Theme.fast > 0; NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } }
            TapHandler { onTapped: page.play() }
        }
        Btn {
            id: start
            anchors.centerIn: parent
            look: "primary"
            round: true
            text: ""
            glyph: "play"
            drawn: 34
            face: Theme.fit(72)
            busy: page.file > 0 && Backend.fetching(page.file)
            Accessible.name: "Play " + (page.about ? page.about.name : "")
            onClicked: page.play()
            Tag { name: page.here && page.film ? "viewer:play" : "" }
        }
        Words {
            anchors.top: start.bottom
            anchors.topMargin: Theme.gapMedium
            anchors.horizontalCenter: parent.horizontalCenter
            visible: still.status !== Image.Ready && text.length > 0
            text: page.about && page.about.bytes > 0 ? Backend.sizeSaid(page.about.bytes) : ""
            color: "#c8cbd2"
            size: Theme.small + 1
        }
    }

    Column {
        objectName: "viewer-other"
        visible: page.about !== null && !page.pictured && !page.film
        anchors.centerIn: parent
        width: Math.min(parent.width - 136, 360)
        spacing: Theme.gapMedium
        Icon { anchors.horizontalCenter: parent.horizontalCenter; name: page.about && page.about.image ? "image" : "clip"; size: 48; bg: page.viewer ? page.viewer.ground : "#0b0c0e"; colour: "#c8cbd2" }
        Words { width: parent.width; horizontalAlignment: Text.AlignHCenter; wrapMode: Text.Wrap; text: page.about ? page.about.name : ""; color: "#ffffff"; strong: true }
        Words { width: parent.width; horizontalAlignment: Text.AlignHCenter; wrapMode: Text.Wrap; text: page.lost ? "It didn't load." : page.about && page.about.bytes > 0 ? Backend.sizeSaid(page.about.bytes) : ""; visible: text.length > 0; color: "#c8cbd2"; size: Theme.small + 1 }
        Btn {
            anchors.horizontalCenter: parent.horizontalCenter
            text: page.lost ? "Try again" : "Open"
            busy: page.file > 0 && Backend.fetching(page.file)
            onClicked: page.about.image ? Backend.retryFile(page.file) : Backend.openAttachment(page.file, page.viewer.ids)
            Tag { name: page.here ? "viewer:open" : "" }
        }
    }
}
