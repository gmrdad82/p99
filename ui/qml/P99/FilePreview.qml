import QtQuick
import QtQuick.Shapes
import QtQuick.Controls.Basic
import P99

Item {
    id: preview
    property var file: ({})
    property var beside: []
    property Item view: null
    property bool pending: false
    property bool near: false
    readonly property bool framed: !!file.image || !!file.video
    readonly property int shot: file.image ? file.id || 0 : file.video && file.frame ? -file.id : 0
    readonly property string source: pending ? (file.image ? file.url : "") : Backend.fileShown[shot] || ""
    readonly property bool failed: !pending && !!file.image && (!!Backend.fileFailed[file.id] || face.status === Image.Error)
    readonly property bool pictured: (!!file.image || shot < 0) && !failed && face.status === Image.Ready
    readonly property bool pickedNow: !pending && Nav.picking === JSON.stringify({ kind: "file", id: file.id })
    readonly property string sized: failed ? "Try again" : file.bytes > 0 ? Backend.sizeSaid(file.bytes) : pending ? "" : "Sending…"
    readonly property string ending: (/\.([a-z0-9]{1,4})$/i.exec(file.name || "") || ["", ""])[1].toUpperCase()
    property int picture: Theme.filePicture
    readonly property int pad: 4
    readonly property int broad: Math.min(width - pad * 2, picture)
    signal removed()

    objectName: "file-preview"
    height: bulk.y + (bulk.visible ? bulk.height : 0) + pad + 2
    Accessible.role: Accessible.Button
    Accessible.name: (failed ? "Try again: " : file.video ? "Video: " : "") + (file.name || "") + (file.video && file.seconds > 0 ? ", " + Backend.longSaid(file.seconds) : "") + (file.bytes > 0 ? ", " + Backend.sizeSaid(file.bytes) : "")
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
        if (near || pending || shot === 0)
            return
        if (view) {
            const y = mapToItem(view, 0, 0).y
            if (y > view.height * 1.5 || y + height < -view.height / 2)
                return
        }
        near = true
    }

    function ask() {
        if (near && shot !== 0 && !source.length && !failed)
            Backend.wantFile(shot)
    }

    function folded(name, room) {
        if (room <= 0 || ruler.advanceWidth(name) <= room)
            return name
        const all = Array.from(name)
        let most = 1
        for (let low = 2, high = all.length; low <= high;) {
            const at = (low + high) >> 1
            if (ruler.advanceWidth(all.slice(0, at).join("")) <= room) {
                most = at
                low = at + 1
            } else
                high = at - 1
        }
        let cut = most
        for (let n = most; n > most / 2; --n)
            if (/[\s_-]/.test(all[n - 1])) {
                cut = n
                break
            }
        return all.slice(0, cut).join("") + "\n" + ruler.elidedText(all.slice(cut).join(""), Qt.ElideMiddle, room)
    }

    onNearChanged: ask()
    onShotChanged: {
        look()
        ask()
    }
    onFailedChanged: ask()
    Component.onCompleted: Qt.callLater(look)

    Connections {
        target: preview.near ? null : preview.view
        ignoreUnknownSignals: true
        function onLookedChanged() { preview.look() }
    }

    Busy { id: fetch; mark: preview; busy: !preview.pending && !!preview.file.id && Backend.fetching(preview.file.id) }
    FontMetrics { id: ruler; font: words.font }

    Rectangle {
        id: ground
        objectName: "file-preview-ground"
        anchors.fill: parent
        radius: Theme.radiusControl
        color: preview.pending ? "transparent" : tap.pressed ? Theme.lifted : over.hovered || preview.activeFocus ? Theme.raised : Theme.tint(Theme.raised, 0)
        Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.fast; easing.type: Theme.easing } }
        Rectangle {
            visible: preview.pickedNow
            anchors.fill: parent
            radius: parent.radius
            color: "transparent"
            border.width: 2
            border.color: Theme.accent
        }
        FocusRing { shown: preview.activeFocus; gap: 0 }
    }

    Item {
        id: stand
        objectName: "file-preview-stand"
        x: Math.round((preview.width - width) / 2)
        y: preview.pad + 2
        width: preview.broad
        height: Math.round(width * 0.86)

        Rectangle {
            id: slab
            objectName: "file-preview-slab"
            visible: preview.framed && !preview.pictured
            anchors.centerIn: parent
            width: Math.min(parent.width, Math.round(parent.height * 1.1))
            height: Math.round(width * 0.7)
            radius: Theme.radiusSmall
            color: ground.color.a > 0.5 ? Theme.panel : Theme.raised
            border.width: 1
            border.color: Theme.hairline
            Icon {
                objectName: "file-preview-glyph"
                anchors.centerIn: parent
                name: preview.failed ? "refresh" : preview.file.video ? "play" : "image"
                size: Math.round(slab.height * 0.42)
                bg: slab.color
                colour: Theme.faint
            }
        }

        Shape {
            id: page
            objectName: "file-preview-page"
            visible: !preview.framed
            readonly property real fold: Math.round(width * 0.3)
            anchors.centerIn: parent
            height: Math.round(parent.height * 0.88)
            width: Math.round(height * 0.77)
            preferredRendererType: Shape.CurveRenderer
            layer.enabled: visible && GraphicsInfo.api === GraphicsInfo.Software
            ShapePath {
                fillColor: Theme.dark ? Theme.lifted : Theme.panel
                strokeColor: Theme.tint(Theme.edge, 0.7)
                strokeWidth: 1
                joinStyle: ShapePath.RoundJoin
                PathSvg { path: "M4.5 0.5H" + (page.width - page.fold) + "L" + (page.width - 0.5) + " " + page.fold + "V" + (page.height - 4.5) + "A4 4 0 0 1 " + (page.width - 4.5) + " " + (page.height - 0.5) + "H4.5A4 4 0 0 1 0.5 " + (page.height - 4.5) + "V4.5A4 4 0 0 1 4.5 0.5Z" }
            }
            ShapePath {
                fillColor: Theme.hairline
                strokeColor: Theme.tint(Theme.edge, 0.7)
                strokeWidth: 1
                joinStyle: ShapePath.RoundJoin
                PathSvg { path: "M" + (page.width - page.fold) + " 0.5V" + (page.fold - 3) + "A3 3 0 0 0 " + (page.width - page.fold + 3) + " " + page.fold + "H" + (page.width - 0.5) + "Z" }
            }
            Words {
                objectName: "file-preview-ending"
                visible: text.length > 0
                anchors.horizontalCenter: parent.horizontalCenter
                y: Math.round(page.height * 0.62 - height / 2)
                text: preview.ending
                strong: true
                size: Math.max(8, Math.round(page.width * 0.25))
                tone: "soft"
            }
        }

        Image {
            id: face
            objectName: "file-preview-picture"
            readonly property real ratio: Screen.devicePixelRatio || 1
            readonly property int fine: Math.ceil(Math.ceil(stand.width / 64) * 64 * ratio)
            visible: preview.pictured
            anchors.fill: parent
            scale: paintedWidth > 0 ? Math.min(1, implicitWidth / ratio / paintedWidth) : 1
            source: preview.near || preview.pending || preview.source.length ? preview.source : ""
            sourceSize: Qt.size(fine, fine)
            fillMode: Image.PreserveAspectFit
            asynchronous: true
            smooth: true
            opacity: preview.pictured ? 1 : 0
            Behavior on opacity { enabled: Theme.normal > 0; NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
            Rectangle {
                anchors.centerIn: parent
                width: Math.round(face.paintedWidth)
                height: Math.round(face.paintedHeight)
                color: "transparent"
                border.width: 1
                border.color: Theme.tint(Theme.edge, 0.35)
            }
            Rectangle {
                objectName: "file-preview-play"
                visible: preview.shot < 0
                anchors.centerIn: parent
                width: Math.round(Math.min(stand.height * 0.3, Theme.glyph(26)))
                height: width
                radius: Theme.pill(width)
                color: "#8c000000"
                Icon { anchors.centerIn: parent; name: "play"; size: Math.round(parent.width * 0.6); bg: "#000000"; colour: "#ffffff" }
            }
            Rectangle {
                objectName: "file-preview-long"
                visible: preview.shot < 0 && preview.file.seconds > 0
                x: Math.round((face.width + face.paintedWidth) / 2 - width - 2)
                y: Math.round((face.height + face.paintedHeight) / 2 - height - 2)
                width: long.implicitWidth + 6
                height: long.implicitHeight
                radius: Theme.radiusMark
                color: "#9e000000"
                Words { id: long; anchors.centerIn: parent; text: Backend.longSaid(preview.file.seconds || 0); color: "#ffffff"; numbers: true; size: Theme.sp(Theme.phone ? 8 : 9) }
            }
        }
    }

    Words {
        id: words
        objectName: "file-preview-name"
        x: preview.pad
        y: stand.y + stand.height + 5
        width: preview.width - preview.pad * 2
        horizontalAlignment: Text.AlignHCenter
        text: preview.folded(preview.file.name || "", width)
        maximumLineCount: 2
        elide: Text.ElideNone
        size: Theme.sp(Theme.phone ? 10 : 11)
        lineHeight: 1.05
        opacity: fetch.showing ? fetch.breath : 1
    }
    Words {
        id: bulk
        objectName: "file-preview-size"
        visible: text.length > 0
        x: preview.pad
        y: words.y + words.height + 1
        width: words.width
        horizontalAlignment: Text.AlignHCenter
        text: preview.sized
        size: Theme.sp(Theme.phone ? 9 : 10)
        tone: preview.failed ? "accent" : "faint"
        numbers: true
    }

    HoverHandler { id: over; enabled: !preview.pending; cursorShape: Qt.PointingHandCursor }
    ToolTip.visible: over.hovered && !Theme.touch
    ToolTip.delay: 400
    ToolTip.text: preview.file.name || ""
    TapHandler { id: tap; enabled: !preview.pending; gesturePolicy: Theme.touch ? TapHandler.DragThreshold : TapHandler.WithinBounds; onTapped: preview.press() }

    AbstractButton {
        id: cut
        objectName: "file-preview-cut"
        visible: preview.pending
        readonly property real dot: Theme.glyph(20)
        padding: 0
        width: Theme.reach(dot)
        height: width
        x: preview.width - (width + dot) / 2
        y: -(height - dot) / 2
        focusPolicy: Qt.TabFocus
        hoverEnabled: true
        Accessible.name: "Take out " + (preview.file.name || "")
        onClicked: preview.removed()
        background: Item {
            Rectangle {
                objectName: "circle"
                anchors.centerIn: parent
                width: cut.dot
                height: width
                radius: Theme.pill(width)
                color: cut.hovered || cut.down ? Theme.lifted : Theme.panel
                border.width: 1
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
