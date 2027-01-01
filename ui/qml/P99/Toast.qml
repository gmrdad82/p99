import QtQuick
import P99

Rectangle {
    id: toast
    property string text: ""
    property string action: ""
    property var run: null
    property var held: null
    readonly property bool holding: !text.length && held !== null
    readonly property string saying: holding ? held.text : text
    readonly property string doing: holding ? here ? "" : "Open" : action
    property string shown: ""
    property bool kept: false
    property bool here: false
    onSayingChanged: {
        if (!saying.length)
            return
        shown = saying
        kept = holding
    }
    signal heldRead()
    signal heldOpened()
    width: Math.max(height, Math.min(parent.width - 32, words.implicitWidth + (act.visible ? act.implicitWidth + 12 : 0) + 48))
    height: words.height + 24
    objectName: "toast"
    radius: Math.min(Theme.pill(height), Theme.radiusBlunt)
    color: Theme.toast
    opacity: saying.length ? 1 : 0
    visible: opacity > 0
    Behavior on opacity { NumberAnimation { duration: Theme.normal; easing.type: Theme.easing } }

    function capital(t) {
        const s = String(t || "")
        return /[._\/@0-9]/.test(s.split(" ")[0]) ? s : s.charAt(0).toUpperCase() + s.slice(1)
    }

    function show(t) {
        action = ""
        run = null
        text = capital(t)
        hide.restart()
    }

    function offer(t, label, then) {
        text = capital(t)
        action = label
        run = then
        hide.restart()
    }

    Timer { id: hide; interval: 4200; onTriggered: { toast.text = ""; toast.action = ""; toast.run = null } }

    MouseArea { anchors.fill: parent; enabled: toast.saying.length > 0; onClicked: if (toast.holding) toast.heldRead(); else toast.text = "" }

    Row {
        anchors.centerIn: parent
        spacing: 12
        Words {
            id: words
            width: Math.min(implicitWidth, toast.parent.width - 72 - (act.visible ? act.implicitWidth + 12 : 0))
            text: toast.shown
            color: Theme.toastInk
            wrapMode: Text.Wrap
            anchors.verticalCenter: parent.verticalCenter
        }
        Words {
            id: act
            visible: toast.doing.length > 0
            text: toast.doing
            strong: true
            font.underline: true
            color: Theme.toastInk
            anchors.verticalCenter: parent.verticalCenter
            MouseArea {
                anchors.fill: parent
                anchors.margins: -Math.max(0, (Theme.reach(toast.height) - act.height) / 2)
                cursorShape: Qt.PointingHandCursor
                onClicked: {
                    if (toast.holding)
                        return toast.heldOpened()
                    const then = toast.run
                    toast.text = ""
                    toast.action = ""
                    toast.run = null
                    if (then)
                        then()
                }
            }
            Tag { name: toast.doing.length ? "toast:action" : "" }
        }
    }
}
