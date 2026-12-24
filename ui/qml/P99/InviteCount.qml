import QtQuick
import P99

Pill {
    id: count
    property string where: ""
    property bool shown: true
    readonly property int n: Backend.waitingInvites
    visible: shown && n > 0
    text: n > 99 ? "99+" : String(n)
    tone: "accent"
    filled: true
    implicitHeight: Theme.fit(18)
    Accessible.role: Accessible.StaticText
    Accessible.name: n === 1 ? "1 invitation waits" : n + " invitations wait"
    Tag { name: count.where.length ? "invites:" + count.where : "" }
}
