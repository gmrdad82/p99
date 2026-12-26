import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: preview
    property var file: ({})
    property var beside: []
    property Item view: null
    property bool pending: false
    property real most: 200
    property bool near: false
    readonly property bool framed: !!file.image || !!file.video
    readonly property int side: Theme.filePreview
    readonly property string source: !file.image ? "" : pending ? file.url : Backend.fileShown[file.id] || ""
    readonly property bool failed: !pending && !!file.image && (!!Backend.fileFailed[file.id] || picture.broken)
    readonly property bool boxed: framed && !failed
    readonly property bool pickedNow: !pending && Nav.picking === JSON.stringify({ kind: "file", id: file.id })
    readonly property string sized: file.bytes > 0 ? Backend.sizeSaid(file.bytes) : ""
    readonly property real edge: Math.round((height - glyph.height) / 2)
    signal removed()

    objectName: "file-preview"
    height: framed ? side : Theme.control
    width: boxed ? side : Math.min(most, Math.ceil(edge + glyph.width + 6 + words.implicitWidth + (bulk.visible ? 6 + bulk.implicitWidth : 0) + edge + (pending ? cut.width : 0)))
    Accessible.role: Accessible.Button
    Accessible.name: (failed ? "Try again: " : file.video ? "Video: " : "") + (file.name || "") + (boxed || !sized.length ? "" : ", " + sized)
    Accessible.onPressAction: preview.press()
    activeFocusOnTab: !pending
    Keys.onReturnPressed: press()
    Keys.onSpacePressed: press()

    function press() {
        if (pending)
            return
        if (failed)
            Backend.retryFile(file.id)
        else
            Backend.openAttachment(file.id, beside)
    }

    function look() {
        if (near || pending || !file.image)
            return
        if (view) {
            const y = mapToItem(view, 0, 0).y
            if (y > view.height * 1.5 || y + height < -view.height / 2)
                return
        }
        near = true
    }

    function ask() {
        if (near && !source.length && !failed)
            Backend.wantFile(file.id)
    }

    onNearChanged: ask()
    onFailedChanged: ask()
    Component.onCompleted: Qt.callLater(look)

    Connections {
        target: preview.near ? null : preview.view
        ignoreUnknownSignals: true
        function onLookedChanged() { preview.look() }
    }

    Rectangle {
        id: ground
        anchors.fill: parent
        radius: Theme.corner(Theme.radiusChip, height)
        color: over.hovered && !preview.pending ? Theme.lifted : Theme.raised
        border.width: preview.boxed ? 0 : 1
        border.color: Theme.hairline
    }

    Icon {
        id: glyph
        objectName: "file-preview-glyph"
        visible: !preview.file.video && !(preview.boxed && picture.ready)
        x: preview.boxed ? (parent.width - width) / 2 : preview.edge
        anchors.verticalCenter: parent.verticalCenter
        name: preview.failed ? "refresh" : preview.file.image ? "image" : "clip"
        size: Theme.glyph(preview.boxed ? 18 : 14)
        bg: ground.color
        colour: Theme.faint
    }

    Picture {
        id: picture
        anchors.fill: parent
        faceName: "file-preview-picture"
        visible: preview.boxed && !!preview.file.image
        source: visible && (preview.near || preview.pending || preview.source.length) ? preview.source : ""
        size: preview.side
        corner: ground.radius
        opacity: ready ? 1 : 0
        Behavior on opacity { enabled: Theme.normal > 0; NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
    }

    Icon {
        objectName: "file-preview-play"
        visible: !!preview.file.video
        anchors.centerIn: parent
        name: "play"
        size: Theme.glyph(20)
        colour: Theme.soft
    }

    Words {
        id: words
        objectName: "file-preview-name"
        visible: !preview.boxed
        x: glyph.x + glyph.width + 6
        width: Math.max(0, preview.width - x - preview.edge - (bulk.visible ? bulk.implicitWidth + 6 : 0) - (preview.pending ? cut.width : 0))
        anchors.verticalCenter: parent.verticalCenter
        text: preview.file.name || ""
        elide: Text.ElideMiddle
        size: Theme.small + 1
        tone: "soft"
    }
    Words {
        id: bulk
        objectName: "file-preview-size"
        visible: !preview.boxed && !preview.failed && preview.sized.length > 0
        x: words.x + words.width + 6
        anchors.verticalCenter: parent.verticalCenter
        text: preview.sized
        size: Theme.small
        tone: "faint"
        numbers: true
    }

    Rectangle {
        visible: picture.visible && picture.ready
        anchors.fill: parent
        radius: ground.radius
        color: "transparent"
        border.width: 1
        border.color: Theme.hairline
    }
    Rectangle {
        visible: preview.pickedNow
        anchors.fill: parent
        radius: ground.radius
        color: "transparent"
        border.width: 2
        border.color: Theme.accent
    }
    FocusRing { around: ground; shown: preview.activeFocus }

    HoverHandler { id: over; cursorShape: preview.pending ? Qt.ArrowCursor : Qt.PointingHandCursor }
    ToolTip.visible: over.hovered && !Theme.touch && preview.boxed
    ToolTip.delay: 400
    ToolTip.text: preview.file.name || ""
    TapHandler { enabled: !preview.pending; margin: Theme.touch ? Math.min(3, Math.max(0, (Theme.hit - preview.height) / 2)) : 0; onTapped: preview.press() }

    AbstractButton {
        id: cut
        objectName: "file-preview-cut"
        visible: preview.pending
        readonly property real dot: Theme.glyph(18)
        padding: 0
        width: preview.boxed ? Math.min(preview.width, Math.max(dot, Theme.reach(dot) / 2 + dot / 2)) : Math.max(dot, Theme.reach(dot) - 12)
        height: preview.boxed ? width : parent.height
        x: preview.width - width + (preview.boxed ? dot / 3 : 0)
        y: preview.boxed ? -dot / 3 : 0
        focusPolicy: Qt.TabFocus
        hoverEnabled: true
        Accessible.name: "Take out " + (preview.file.name || "")
        onClicked: preview.removed()
        background: Item {
            Rectangle {
                objectName: "circle"
                x: preview.boxed ? parent.width - width : (parent.width - width) / 2
                y: preview.boxed ? 0 : (parent.height - height) / 2
                width: cut.dot
                height: width
                radius: width / 2
                color: cut.hovered || cut.down ? Theme.lifted : Theme.panel
                border.width: preview.boxed ? 1 : 0
                border.color: Theme.hairline
                Icon { anchors.centerIn: parent; name: "close"; size: Theme.glyph(11); colour: Theme.soft }
                FocusRing { shown: cut.visualFocus; gap: 0 }
            }
        }
        contentItem: null
        Tag { name: preview.pending ? "clip:cut:" + preview.file.name : "" }
    }

    Tag { name: preview.pending ? "" : "file:" + (preview.file.name || "") }
}
