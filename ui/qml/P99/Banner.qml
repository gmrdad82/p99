import QtQuick
import P99

Floater {
    id: banner
    readonly property bool sending: !Backend.offline && !Backend.reading.length && Backend.queued > 0
    readonly property bool wanted: Backend.offline || Backend.reading.length > 0 || Backend.queued > 0
    readonly property string what: !wanted ? "" : Backend.resting ? "resting" : Backend.offline ? "offline" : sending ? "sending" : "reading"
    readonly property var info: Backend.syncBySpace && Backend.spaceInfo(Backend.space)
    readonly property string read: {
        if (!Backend.offline || !info || !info.readAt)
            return ""
        const a = Backend.ago(info.readAt)
        return a === "now" ? "Showing what was just read. " : a.length ? "Showing what was read " + (/^\d/.test(a) ? a + " ago" : "on " + a) + ". " : ""
    }
    readonly property string waits: Backend.queued > 0 ? Backend.queued + (Backend.queued === 1 ? " change waits" : " changes wait") + " to go out." : ""
    readonly property string brief: what === "reading" ? Backend.reading
        : what === "sending" ? "Sending " + Backend.queued + (Backend.queued === 1 ? " change…" : " changes…")
        : (what === "resting" ? "Taking a break" : "Offline") + (Backend.queued > 0 ? " · " + Backend.queued + (Backend.queued === 1 ? " change waits" : " changes wait") : "")
    readonly property string whole: what === "reading" ? Backend.reading + (waits.length ? " " + waits : "")
        : what === "resting" ? Backend.offlineReason + (waits.length ? "\n" + waits : "")
        : what === "offline" ? "Offline. " + (Backend.offlineReason.length ? sentences(Backend.offlineReason) + " " : "You can keep working. ") + read + (waits.length ? waits : "Nothing waits to go out.")
        : brief
    property bool open: false
    property string said: ""
    property string saidWhole: ""

    function sentences(text) {
        return text.replace(/[.\s]+$/, "").split("; ").map(s => /[._\/@0-9]/.test(s.split(" ")[0]) ? s : s.charAt(0).toUpperCase() + s.slice(1)).join(". ") + "."
    }
    function tell() {
        if (!wanted)
            return
        open = whole !== brief
        shown = true
        rest.stop()
    }
    function keep() {
        if (wanted) {
            said = brief
            saidWhole = whole
        }
    }

    onBriefChanged: keep()
    onWholeChanged: keep()
    onWhatChanged: {
        open = false
        rest.stop()
        if (!wanted) {
            soon.stop()
            shown = false
            return
        }
        keep()
        if (!shown)
            soon.restart()
        else if (what !== "reading")
            rest.restart()
    }
    onShownChanged: if (shown && !open && what !== "reading") rest.restart()
    Component.onCompleted: if (wanted) { keep(); soon.restart() }

    Timer { id: soon; interval: banner.sending ? 2500 : 800; onTriggered: if (banner.wanted) banner.shown = true }
    Timer { id: rest; interval: 6000; onTriggered: if (hover.hovered) restart(); else banner.shown = false }
    Connections { target: Nav; function onSayingSync() { banner.tell() } }

    width: Math.min(room, row.implicitWidth + 28)
    height: Math.max(Theme.fit(34), words.height + 16)
    color: Backend.offline ? Theme.wait : Theme.work
    Behavior on color { enabled: !Theme.turning; ColorAnimation { duration: Theme.normal; easing.type: Theme.easing } }
    Behavior on height { enabled: banner.visible; NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
    Accessible.role: Accessible.StaticText
    Accessible.name: saidWhole
    Tag { name: "banner" }

    HoverHandler { id: hover }
    MouseArea {
        anchors.fill: parent
        cursorShape: Qt.PointingHandCursor
        onClicked: if (banner.open || banner.saidWhole === banner.said) banner.shown = false; else banner.tell()
    }

    Row {
        id: row
        x: 14
        anchors.verticalCenter: parent.verticalCenter
        spacing: 8
        Icon { id: cloud; name: "cloud"; slashed: Backend.offline && !Backend.resting; size: 18; bg: banner.color; colour: Backend.offline ? Theme.waitInk : Theme.workInk; anchors.verticalCenter: parent.verticalCenter }
        Words {
            id: words
            anchors.verticalCenter: parent.verticalCenter
            width: Math.min(Math.ceil(implicitWidth), banner.room - 28 - cloud.width - row.spacing)
            wrapMode: banner.open ? Text.Wrap : Text.NoWrap
            elide: banner.open ? Text.ElideNone : Text.ElideRight
            size: Theme.small + 1
            tone: "ink"
            text: banner.open ? banner.saidWhole : banner.said
            Tag { name: "banner:words" }
        }
    }
}
