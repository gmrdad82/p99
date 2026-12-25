import QtQuick
import P99

Rectangle {
    id: banner
    readonly property bool shown: Backend.offline || Backend.queued > 0 || Backend.reading.length > 0
    readonly property var info: Backend.syncBySpace && Backend.spaceInfo(Backend.space)
    readonly property string read: {
        if (!Backend.offline || !info || !info.readAt)
            return ""
        const a = Backend.ago(info.readAt)
        return a === "now" ? "Showing what was just read. " : a.length ? "Showing what was read " + (/^\d/.test(a) ? a + " ago" : "on " + a) + ". " : ""
    }
    function sentences(text) {
        return text.replace(/[.\s]+$/, "").split("; ").map(s => /[._\/@0-9]/.test(s.split(" ")[0]) ? s : s.charAt(0).toUpperCase() + s.slice(1)).join(". ") + "."
    }
    height: shown ? row.implicitHeight + 16 : 0
    visible: height > 0
    clip: true
    color: Backend.offline ? Theme.wait : Theme.work
    Behavior on height { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }
    Rectangle { anchors.bottom: parent.bottom; width: parent.width; height: 1; color: Theme.hairline }
    Tag { name: "banner" }

    Row {
        id: row
        x: Theme.gapLarge
        anchors.verticalCenter: parent.verticalCenter
        width: parent.width - Theme.gapLarge * 2
        spacing: 10
        Icon { name: "cloud"; slashed: Backend.offline && !Backend.resting; size: 18; bg: banner.color; colour: Backend.offline ? Theme.waitInk : Theme.workInk; anchors.verticalCenter: parent.verticalCenter }
        Words {
            id: words
            anchors.verticalCenter: parent.verticalCenter
            width: parent.width - 40
            wrapMode: Text.Wrap
            maximumLineCount: Backend.resting ? 4 : 3
            size: Theme.small + 1
            tone: "ink"
            text: !Backend.offline && Backend.reading.length ? Backend.reading + (Backend.queued > 0 ? " " + Backend.queued + (Backend.queued === 1 ? " change waits" : " changes wait") + " to go out." : "")
                : Backend.resting ? Backend.offlineReason + (Backend.queued > 0 ? "\n" + Backend.queued + (Backend.queued === 1 ? " change waits" : " changes wait") + " to go out." : "")
                : (Backend.offline ? "Offline. " + (Backend.offlineReason.length ? banner.sentences(Backend.offlineReason) + " " : "You can keep working. ") + banner.read : "Sending. ")
                + (Backend.queued > 0 ? Backend.queued + (Backend.queued === 1 ? " change waits" : " changes wait") + " to go out." : "Nothing waits to go out.")
            Tag { name: "banner:words" }
        }
    }
}
