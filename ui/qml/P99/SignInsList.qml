import QtQuick
import P99

Column {
    id: held
    objectName: "settings:signins"
    width: parent ? parent.width : 0
    visible: Backend.signedIn.length > 0 && !Backend.demo
    property string ending: ""
    readonly property var rows: Backend.signIns.list
    readonly property int others: rows.filter(s => !s.current).length

    function read() { if (visible) Backend.loadSignIns() }
    function reason(button) { return button.visualFocus ? Qt.TabFocusReason : Qt.OtherFocusReason }

    Component.onCompleted: read()
    onVisibleChanged: { ending = ""; read() }
    Tag { name: "signins:list" }

    component Line: Rectangle {
        x: Theme.gapLarge
        width: parent.width - x
        height: 1
        color: Theme.hairline
    }

    component Sure: Column {
        id: asked
        property string key: ""
        property string said: ""
        property string row: ""
        property string act: ""
        property Item from: null
        function take(why) { cancel.forceActiveFocus(why) }
        spacing: Theme.gap
        Words { width: parent.width; wrapMode: Text.Wrap; text: asked.said; Tag { name: "signin:ask:" + asked.key } }
        Flow {
            width: parent.width
            spacing: Theme.gap
            Btn {
                id: sure
                look: "danger"
                text: asked.act
                onClicked: track(Backend.endSignIn(asked.row, () => { held.ending = "" }))
                Tag { name: "signin:sure:" + asked.key }
            }
            Btn {
                id: cancel
                look: "ghost"
                face: Theme.controlLarge
                text: "Cancel"
                enabled: !sure.waiting
                onClicked: { const why = held.reason(cancel); held.ending = ""; if (asked.from) asked.from.forceActiveFocus(why) }
                Tag { name: "signin:cancel:" + asked.key }
            }
        }
    }

    Item {
        width: parent.width
        height: head.height + Theme.gapMedium * 2
        Line {}
        Column {
            id: head
            x: Theme.gapLarge
            y: Theme.gapMedium
            width: parent.width - x * 2
            Words { width: parent.width; text: "Signed in on"; strong: true }
            Words {
                width: parent.width
                wrapMode: Text.Wrap
                size: Theme.small
                tone: "faint"
                text: Backend.signIns.error.length ? Backend.signIns.error : !Backend.signIns.read ? "Reading…" : "End one you don't know. That device has to sign in again."
                Tag { name: "signins:said" }
            }
        }
    }

    Repeater {
        model: held.rows
        Item {
            id: row
            required property var modelData
            readonly property string ref: modelData.id
            readonly property bool asking: held.ending === ref
            readonly property string device: modelData.device || "A device not used lately"
            width: parent ? parent.width : 0
            height: Math.max(Theme.fit(56), body.height + Theme.gapMedium * 2)
            Tag { name: "signin:" + row.ref }
            Line {}
            Column {
                id: body
                x: Theme.gapLarge
                width: parent.width - x * 2
                anchors.verticalCenter: parent.verticalCenter
                Item {
                    visible: !row.asking
                    width: parent.width
                    height: Math.max(names.height, endButton.visible ? endButton.height : 0)
                    Column {
                        id: names
                        width: parent.width - (endButton.visible ? endButton.width + Theme.gap : 0)
                        anchors.verticalCenter: parent.verticalCenter
                        Words { width: parent.width; wrapMode: Text.Wrap; text: row.device; strong: true; Tag { name: "signin:device:" + row.ref } }
                        Words { width: parent.width; wrapMode: Text.Wrap; size: Theme.small; tone: "faint"; text: (row.modelData.current ? "This device. " : "") + Backend.signInSaid(row.modelData); Tag { name: "signin:said:" + row.ref } }
                    }
                    Btn {
                        id: endButton
                        visible: !row.modelData.current
                        anchors.right: parent.right
                        anchors.verticalCenter: parent.verticalCenter
                        look: "ghost"
                        text: "End"
                        Accessible.name: "End the sign-in on " + row.device
                        onClicked: { const why = held.reason(endButton); held.ending = row.ref; one.take(why) }
                        Tag { name: "signin:end:" + row.ref }
                    }
                }
                Sure {
                    id: one
                    visible: row.asking
                    width: parent.width
                    key: row.ref
                    row: row.ref
                    from: endButton
                    act: "End"
                    said: "End the sign-in on " + row.device + "? It has to sign in again."
                }
            }
        }
    }

    Item {
        visible: held.others > 1 || held.ending === "others"
        width: parent.width
        height: visible ? foot.height + Theme.gapMedium * 2 : 0
        Line {}
        Column {
            id: foot
            x: Theme.gapLarge
            y: Theme.gapMedium
            width: parent.width - x * 2
            Btn {
                id: othersButton
                visible: held.ending !== "others"
                x: Math.min(0, (parent.width - width) / 2)
                look: "plain"
                text: "End all but this device"
                onClicked: { const why = held.reason(othersButton); held.ending = "others"; all.take(why) }
                Tag { name: "signin:end:others" }
            }
            Sure {
                id: all
                visible: held.ending === "others"
                width: parent.width
                key: "others"
                from: othersButton
                act: "End all"
                said: "End all " + held.others + " other sign-ins? Those devices have to sign in again."
            }
        }
    }
}
