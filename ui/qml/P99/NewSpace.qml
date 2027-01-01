import QtQuick
import QtQuick.Controls.Basic
import P99

Page {
    id: page
    property string step: "token"
    property string error: ""
    property string errorKind: ""
    property string token: ""
    property bool slugTouched: false
    property var progress: ({})
    readonly property var steps: [
        { id: "token", name: "Token checked" },
        { id: "account", name: "Cloudflare account" },
        { id: "database", name: "Database" },
        { id: "migrations", name: "Tables" },
        { id: "files", name: "File store" },
        { id: "worker", name: "Worker" },
        { id: "sign-in", name: "First sign-in" }
    ]
    readonly property string tokenPage: "https://dash.cloudflare.com/profile/api-tokens"

    readonly property string sharedSaid: sharedOf(Backend.sharedSignIn)

    function sharedOf(shared) {
        if (!shared || !shared.state)
            return ""
        const door = String(shared.door || "").replace(/^https?:\/\//i, "").replace(/[\/?#].*$/, "")
        const at = door.length ? " " + door : ""
        if (shared.state === "linked") {
            const as = shared.handle ? " as " + shared.handle : ""
            return shared.accepted
                ? "It is on the shared sign-in" + at + as + " and in your own list there. The people you invite see it there once they accept it."
                : "It is on the shared sign-in" + at + as + ". Sign in there with your e-mail and accept its invitation to see it in your list; the people you invite do the same."
        }
        if (shared.state === "failed")
            return "It isn't on the shared sign-in" + at + " yet" + (shared.why ? ": " + shared.why : "") + ". It works without, and people join it with its own address."
        return "It isn't on the shared sign-in. People join it with its own address."
    }

    function slugOf(name) {
        return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 31)
    }

    function start() {
        step = "token"
        error = ""
        errorKind = ""
        token = ""
        progress = {}
        slugTouched = false
        tokenField.text = ""
        nameField.text = ""
        slugField.text = ""
        personField.text = ""
        emailField.text = ""
        Backend.setupPerson(p => {
            if (!personField.text.length)
                personField.text = p.name || ""
            if (!emailField.text.length)
                emailField.text = p.email || ""
        })
    }

    function stepBack() {
        if (step !== "name")
            return false
        token = ""
        error = ""
        step = "token"
        return true
    }

    function takeToken() {
        if (!tokenField.text.trim().length)
            return
        token = tokenField.take()
        error = ""
        step = "name"
        nameField.forceActiveFocus()
    }

    function create() {
        error = ""
        errorKind = ""
        progress = {}
        step = "progress"
        createBtn.track(Backend.createSpace(token, nameField.text.trim(), slugField.text.trim(), personField.text.trim(), emailField.text.trim()))
    }

    onVisibleChanged: { token = ""; tokenField.clear(); if (visible) start() }
    Component.onCompleted: start()

    Connections {
        target: Drafts
        function onEmptied() { tokenField.clear(); page.start() }
    }

    Connections {
        target: Backend
        function onSetupStep(id, status) {
            const p = Object.assign({}, page.progress)
            p[id] = status
            page.progress = p
        }
        function onSpaceCreated(slug) {
            page.token = ""
            page.step = "done"
        }
        function onSetupFailed(kind, message) {
            page.errorKind = kind
            page.error = message
            if (kind === "BadToken" || kind === "MissingPermission") {
                page.token = ""
                page.step = "token"
            } else if (kind === "NameTaken" || kind === "MissingAnswer" || kind === "Invalid") {
                page.step = "name"
            } else {
                page.token = ""
                page.step = "failed"
            }
        }
    }

    Column {
        width: parent.width
        spacing: Theme.gapMedium
        Tag { name: "newspace:page" }

        Item { width: 1; height: Nav.cls === "narrow" ? Theme.gapLarge : 0 }

        Column {
            x: Nav.cls === "narrow" ? Theme.gapLarge : 0
            width: parent.width - x * 2
            spacing: Theme.gapMedium

            Words {
                width: parent.width
                text: "A space lives on your own Cloudflare account and fits its free plan."
                strong: true
                size: Theme.medium
                wrapMode: Text.WordWrap
            }
            Words {
                width: parent.width
                text: "P99 creates a database, a file store and a Worker there with a token you make, and you become the space's first Owner."
                tone: "soft"
                wrapMode: Text.WordWrap
            }

            Rectangle {
                visible: page.error.length > 0 && page.step !== "progress"
                width: parent.width
                height: visible ? errorWords.implicitHeight + Theme.gapLarge * 2 : 0
                radius: Theme.radius
                color: Theme.toneGround("bad")
                border.width: 1
                border.color: Theme.tint(Theme.bad, 0.4)
                Words {
                    id: errorWords
                    x: Theme.gapLarge
                    y: Theme.gapLarge
                    width: parent.width - Theme.gapLarge * 2
                    text: page.error
                    tone: "bad"
                    wrapMode: Text.WordWrap
                    Tag { name: "newspace:error" }
                }
            }

            Column {
                visible: page.step === "token"
                width: parent.width
                spacing: Theme.gap
                Words { text: "1 · A Cloudflare API token"; strong: true }
                Words {
                    width: parent.width
                    text: "On Cloudflare's token page, create a custom token with exactly these permissions:"
                    tone: "soft"
                    wrapMode: Text.WordWrap
                }
                Repeater {
                    model: Backend.setupPermissions
                    Row {
                        required property var modelData
                        width: parent.width
                        spacing: Theme.gap
                        Icon { name: "check"; size: 16; colour: Theme.good; anchors.verticalCenter: label.verticalCenter }
                        Column {
                            id: label
                            width: parent.width - 24
                            Words { width: parent.width; text: modelData[0]; strong: true; size: Theme.small + 1; wrapMode: Text.WordWrap }
                            Words { width: parent.width; text: modelData[1]; tone: "faint"; size: Theme.small; wrapMode: Text.WordWrap }
                        }
                        Tag { name: "newspace:permission:" + modelData[0] }
                    }
                }
                Btn {
                    look: "ghost"
                    text: "Open Cloudflare's token page"
                    glyph: "cloud"
                    onClicked: Qt.openUrlExternally(page.tokenPage)
                    Tag { name: "newspace:tokenpage" }
                }
                SecretField {
                    id: tokenField
                    width: parent.width
                    placeholderText: "Paste the token"
                    onAccepted: page.takeToken()
                    tag: "newspace:token"
                }
                Words {
                    width: parent.width
                    text: "P99 keeps the token with your other keys. It is never shown again or written to a log."
                    tone: "faint"
                    size: Theme.small
                    wrapMode: Text.WordWrap
                }
                Btn {
                    look: "primary"
                    text: "Next"
                    enabled: tokenField.text.trim().length > 0
                    onClicked: page.takeToken()
                    Tag { name: "newspace:next" }
                }
            }

            Column {
                visible: page.step === "name"
                width: parent.width
                spacing: Theme.gap
                Words { text: "2 · Its name"; strong: true }
                Field {
                    id: nameField
                    width: parent.width
                    placeholderText: "Name, such as Example Shop"
                    maximumLength: 80
                    onTextChanged: if (!page.slugTouched) slugField.text = page.slugOf(text)
                    onAccepted: slugField.forceActiveFocus()
                    Tag { name: "newspace:name" }
                }
                Field {
                    id: slugField
                    width: parent.width
                    placeholderText: "Short name, such as example-shop"
                    maximumLength: 31
                    inputMethodHints: Qt.ImhNoAutoUppercase | Qt.ImhNoPredictiveText
                    validator: RegularExpressionValidator { regularExpression: /[a-z0-9-]*/ }
                    onTextEdited: page.slugTouched = true
                    onAccepted: if (createBtn.enabled) page.create()
                    Tag { name: "newspace:slug" }
                }
                Words {
                    width: parent.width
                    text: "The short name names the space in links and on the command line."
                    tone: "faint"
                    size: Theme.small
                    wrapMode: Text.WordWrap
                }
                Words { text: "You, its first Owner"; strong: true; topPadding: Theme.gap }
                Field {
                    id: personField
                    width: parent.width
                    placeholderText: "Your name"
                    maximumLength: 80
                    Tag { name: "newspace:person" }
                }
                Field {
                    id: emailField
                    width: parent.width
                    placeholderText: "Your e-mail"
                    maximumLength: 200
                    inputMethodHints: Qt.ImhEmailCharactersOnly | Qt.ImhNoAutoUppercase
                    onAccepted: if (createBtn.enabled) page.create()
                    Tag { name: "newspace:email" }
                }
                Row {
                    spacing: Theme.gap
                    Btn {
                        id: createBtn
                        look: "primary"
                        text: "Create the space"
                        enabled: page.token.length > 0 && nameField.text.trim().length > 0 && slugField.text.length >= 2 && personField.text.trim().length > 0 && emailField.text.indexOf("@") > 0
                        onClicked: page.create()
                        Tag { name: "newspace:create" }
                    }
                    Btn { look: "ghost"; text: "Back"; onClicked: page.stepBack(); Tag { name: "newspace:back" } }
                }
            }

            Column {
                visible: page.step === "progress" || page.step === "done"
                width: parent.width
                spacing: Theme.gap
                Words { text: page.step === "done" ? "Your space is ready" : "Creating " + nameField.text.trim(); strong: true }
                Repeater {
                    model: page.steps
                    Row {
                        required property var modelData
                        readonly property string status: page.progress[modelData.id] || ""
                        spacing: Theme.gapMedium
                        height: Theme.fit(32)
                        Rectangle {
                            objectName: "circle"
                            width: 22
                            height: 22
                            radius: Theme.pill(height)
                            anchors.verticalCenter: parent.verticalCenter
                            color: parent.status === "done" ? Theme.good : parent.status === "failed" ? Theme.bad : "transparent"
                            border.width: parent.status === "done" || parent.status === "failed" ? 0 : 2
                            border.color: parent.status === "working" ? Theme.accent : Theme.hairline
                            Icon { visible: parent.parent.status === "done"; name: "check"; size: 14; colour: Theme.accentInk; anchors.centerIn: parent }
                        }
                        Words {
                            anchors.verticalCenter: parent.verticalCenter
                            text: modelData.name
                            tone: parent.status.length ? "ink" : "faint"
                            strong: parent.status === "working"
                        }
                        Tag { name: "newspace:step:" + modelData.id }
                    }
                }
                Words {
                    visible: page.step === "done"
                    width: parent.width
                    text: "It is in your spaces with you as its Owner. Invite people from its menu."
                    tone: "soft"
                    wrapMode: Text.WordWrap
                }
                Words {
                    visible: page.step === "done" && page.sharedSaid.length > 0
                    width: parent.width
                    text: page.sharedSaid
                    tone: Backend.sharedSignIn && Backend.sharedSignIn.state === "failed" ? "warn" : "soft"
                    wrapMode: Text.WordWrap
                    Tag { name: "newspace:shared" }
                }
                Btn {
                    visible: page.step === "done"
                    look: "primary"
                    text: "Open the board"
                    onClicked: Nav.go("board")
                    Tag { name: "newspace:open" }
                }
            }

            Column {
                visible: page.step === "failed"
                width: parent.width
                spacing: Theme.gap
                Btn { look: "primary"; text: "Start again"; onClicked: page.start(); Tag { name: "newspace:again" } }
            }
        }
    }
}
