import QtQuick
import P99

Rectangle {
    id: door
    objectName: "door"
    color: Theme.ground
    property string step: "start"
    property string email: ""
    property string error: ""
    property bool calm: false
    property bool totp: false
    property bool longer: false
    property string target: ""
    property bool restoring: false
    readonly property var asks: ["askCode", "signIn", "join", "joinDoor", "relink", "acceptInvite", "declineInvite"]
    readonly property string targetName: target.length ? nameOf(target) : Nav.relinkSpace.length ? nameOf(Nav.relinkSpace) : ""

    function nameOf(slug) {
        for (let i = 0; i < Backend.doorSpaces.count; ++i)
            if (Backend.doorSpaces.get(i).slug === slug)
                return Backend.doorSpaces.get(i).name
        const s = Backend.spaceInfo(slug)
        return s ? s.name : slug
    }

    function hostOf(address) {
        return Backend.hostOf(address)
    }

    function toInvites() {
        if (visible && step === "start" && !emailField.text.length && !Backend.demo && !Nav.relinkSpace.length && Backend.signedIn.length && Backend.doorInvites.count > 0)
            go("spaces")
    }

    function joinNow() {
        const code = joinField.text.trim()
        const second = totp ? totpBoxes.code : ""
        if (!code.length || totp && second.length !== 6 || joinButton.waiting)
            return
        error = ""
        if (target.length)
            joinButton.track(Backend.joinDoor(target, code, second))
        else if (Nav.relinkSpace.length)
            joinButton.track(Backend.relink(Nav.relinkSpace, code, second))
        else
            joinButton.track(Backend.join(code, second, addressField.text.trim()))
    }

    function signInNow() {
        const code = longer ? longField.text.replace(/[\s-]/g, "") : codeBoxes.code
        if (code.length !== (longer ? 16 : 6) || signInButton.waiting)
            return
        error = ""
        signInButton.track(Backend.signIn(email, code))
    }

    function sendNow() {
        if (sendCode.waiting)
            return
        email = emailField.text.trim()
        error = ""
        sendCode.track(Backend.askCode(email))
    }

    function forget() {
        emailField.clear()
        joinField.clear()
        addressField.clear()
        joinField.shown = false
        codeBoxes.clear()
        longField.clear()
        longer = false
        totpBoxes.clear()
        totp = false
    }

    function go(next) {
        forget()
        error = ""
        if (next !== "code")
            email = ""
        step = next
    }

    function keep() {
        if (restoring)
            return
        Nav.doorDraft = visible ? { step: step, email: email, target: target, totp: totp, typed: emailField.text, address: addressField.text, join: joinField.text, shown: joinField.shown, code: codeBoxes.code, longer: longer, long: longField.text, second: totpBoxes.code } : null
    }

    function restore() {
        const kept = Nav.doorDraft
        if (!visible || !kept) {
            Nav.doorDraft = null
            return
        }
        restoring = true
        target = kept.target
        email = kept.email
        step = kept.step
        totp = kept.totp
        longer = !!kept.longer
        longField.text = kept.long || ""
        emailField.text = kept.typed
        addressField.text = kept.address
        joinField.text = kept.join
        joinField.shown = kept.shown
        if (kept.code.length < codeBoxes.count)
            codeBoxes.settle(kept.code, kept.code.length)
        if (kept.second.length < totpBoxes.count)
            totpBoxes.settle(kept.second, kept.second.length)
        restoring = false
        keep()
    }

    Component.onCompleted: restore()
    onStepChanged: keep()
    onEmailChanged: keep()
    onTargetChanged: keep()
    onTotpChanged: keep()
    onLongerChanged: keep()

    onVisibleChanged: {
        go(visible && Nav.relinkSpace.length ? "join" : Backend.signedIn.length && step === "spaces" ? "spaces" : "start")
        if (!visible) {
            target = ""
            Nav.relinkSpace = ""
            keep()
        } else if (Backend.signedIn.length && !Backend.demo && !Nav.relinkSpace.length) {
            toInvites()
            Backend.loadDoorSpaces()
        }
    }

    Connections {
        target: Backend.doorInvites
        function onCountChanged() { door.toInvites() }
    }

    Connections {
        target: Backend
        function onCodeSent(email) { door.go("code") }
        function onDesktopFirst() { if (!door.visible) return; door.go("desktop") }
        function onNeedsTotp() { door.totp = true; door.error = ""; totpBoxes.clear(); totpBoxes.take() }
        function onJoined(space) { door.go("start"); door.target = ""; Nav.relinkSpace = ""; Nav.view = "board" }
        function onFailed(message) {
            if (!door.visible)
                return
            door.calm = false
            door.error = message
            if (door.asks.indexOf(Backend.failing) < 0)
                return
            if (door.step === "code") {
                codeBoxes.wrong()
            } else if (door.step === "join") {
                if (door.totp)
                    totpBoxes.wrong()
                joinField.clear()
                joinField.shown = false
                addressField.clear()
            }
        }
        function onPaused(message) { if (door.visible) { door.calm = true; door.error = message } }
        function onCodeTaken() { door.go("spaces") }
        function onSignedInChanged() {
            if (!Backend.signedIn.length) {
                if (door.step === "spaces" || door.target.length) {
                    door.target = ""
                    door.go("start")
                }
            } else if (!Backend.demo && (door.step === "code" || door.step === "start" && Backend.spaces.count === 0)) {
                door.go("spaces")
            }
        }
    }

    CommandBar { id: offer; active: door.visible; tag: "door-command-bar"; y: Nav.safeTop; width: parent.width; z: 1 }

    Flickable {
        flickDeceleration: Theme.flickDeceleration
        maximumFlickVelocity: Theme.flickVelocity
        anchors.fill: parent
        anchors.topMargin: Nav.safeTop + offer.height
        anchors.bottomMargin: Nav.lift
        contentHeight: Math.max(height, box.height + (hall.visible ? 160 : 80))
        clip: true
        boundsBehavior: Flickable.StopAtBounds

        Rectangle {
            id: hall
            visible: door.width >= 600 && door.height >= 560
            x: box.x - 40
            y: box.y - 40
            width: box.width + 80
            height: box.height + 80
            radius: Theme.radiusLane
            color: Theme.panel
            border.width: 1
            border.color: Theme.hairline
        }

        Column {
            id: box
            readonly property bool tight: Nav.keyboard > 0 && parent.height < 600
            width: Math.min(420, parent.width - 48)
            x: (parent.width - width) / 2
            y: Math.max(tight ? Theme.gapMedium : hall.visible ? 80 : 32, (parent.height - height) / 2 - (tight || hall.visible ? 0 : 40))
            spacing: Theme.gapMedium

            AppIcon { size: 64; height: box.tight ? 0 : 64; opacity: box.tight ? 0 : 1; visible: height > 0; clip: true; anchors.horizontalCenter: parent.horizontalCenter; Behavior on height { NumberAnimation { duration: Theme.fast; easing.type: Theme.easing } } }
            Words {
                anchors.horizontalCenter: parent.horizontalCenter
                text: door.step === "desktop" ? "Start on your computer" : door.step === "code" ? "Check your mail" : door.step === "spaces" ? "Your spaces" : door.step === "join" ? (Nav.relinkSpace.length ? "Link " + door.targetName + " again" : door.target.length ? "Join " + door.targetName : "Join a space") : "Open P99"
                size: Theme.title
                strong: true
            }
            Words {
                width: parent.width
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.Wrap
                tone: "soft"
                text: door.step === "desktop" ? Backend.desktopFirstSaid
                    : door.step === "code" && door.longer ? "When codes are asked for many times, P99 mails one longer code to " + door.email + ", maybe earlier today. It works once, for 12 hours."
                    : door.step === "code" && Backend.mailsCapped ? Backend.mailsCappedSaid + " If a code still reached " + door.email + ", enter it here."
                    : door.step === "code" ? "We mailed a six-digit code to " + door.email + "."
                    : door.step === "spaces" ? "Join the spaces you work in. A space you join stays on this device."
                    : door.step === "join" && Nav.relinkSpace.length ? "Paste a new P99 code for this space. Its cards and your changes stay on this device."
                    : door.step === "join" && door.target.length ? "Paste the P99 code from your invite to this space."
                    : door.step === "join" ? "Enter your space's address and the P99 code from your invite, or paste the invite link. No sign-in needed."
                    : Backend.desktop ? "Sign in with your e-mail, or join a space by its address with the P99 code from your invite."
                    : "Sign in with the e-mail you use for P99 on your computer, or with your space's address and P99 code."
                Tag { name: "door:said" }
            }

            Repeater {
                model: door.step === "desktop" ? Backend.desktopDownloads : []
                Rectangle {
                    required property var modelData
                    width: box.width
                    height: Theme.fit(56)
                    radius: Theme.radius
                    color: Theme.panel
                    border.width: 1
                    border.color: Theme.hairline
                    Column {
                        x: Theme.gapLarge
                        width: parent.width - 2 * Theme.gapLarge
                        anchors.verticalCenter: parent.verticalCenter
                        Words { text: modelData.system; strong: true }
                        Words { width: parent.width; text: modelData.url.replace(/^https:\/\//, ""); size: Theme.small; tone: "accent"; elide: Text.ElideMiddle }
                    }
                    TapHandler { onTapped: Qt.openUrlExternally(modelData.url) }
                    Tag { name: "door:desktop:" + modelData.system.toLowerCase() }
                }
            }

            Item { width: 1; height: 4 }

            Field {
                id: emailField
                visible: door.step === "start"
                width: parent.width
                placeholderText: "you@example.com"
                inputMethodHints: Qt.ImhEmailCharactersOnly | Qt.ImhNoAutoUppercase
                Tag { name: "door:email" }
                onTextChanged: door.keep()
                onAccepted: sendCode.press()
            }
            Btn {
                id: sendCode
                visible: door.step === "start"
                width: parent.width
                look: "primary"
                text: "Mail me a code"
                onClicked: door.sendNow()
                Tag { name: "door:send" }
            }
            Btn {
                visible: (door.step === "start" || door.step === "desktop") && !Backend.demo
                width: parent.width
                look: "plain"
                face: Theme.controlLarge
                text: "Try P99 with sample data"
                onClicked: { door.error = ""; Backend.startDemo() }
                Tag { name: "door:sample" }
            }

            CodeBoxes {
                id: codeBoxes
                visible: door.step === "code" && !door.longer
                width: parent.width
                tag: "door:code"
                onCodeChanged: door.keep()
                onFilled: door.signInNow()
            }
            Field {
                id: longField
                visible: door.step === "code" && door.longer
                width: parent.width
                placeholderText: "Longer code"
                inputMethodHints: Qt.ImhNoPredictiveText | Qt.ImhPreferUppercase
                Tag { name: "door:long" }
                onTextChanged: door.keep()
                onAccepted: signInButton.press()
            }
            Btn {
                id: signInButton
                visible: door.step === "code"
                width: parent.width
                look: "primary"
                text: "Sign in"
                onClicked: door.signInNow()
                Tag { name: "door:signin" }
            }
            Btn {
                visible: door.step === "code" && (Backend.codeLonger || door.longer)
                width: parent.width
                look: "plain"
                face: Theme.controlLarge
                text: door.longer ? "I have a 6-digit code" : "I have a longer code"
                onClicked: { door.error = ""; door.longer = !door.longer; if (door.longer) longField.forceActiveFocus(); else codeBoxes.take() }
                Tag { name: "door:longer" }
            }

            Words {
                visible: door.step === "spaces" && Backend.doorInvites.count > 0
                width: parent.width
                text: "Invitations"
                strong: true
                Tag { name: "door:invites" }
            }
            Words {
                visible: door.step === "spaces" && Backend.doorInvites.count > 0
                width: parent.width
                wrapMode: Text.Wrap
                tone: "soft"
                size: Theme.small
                text: "These spaces invited " + Backend.signedIn + ". Check the address, then accept the ones you know: only then are they in your list."
                Tag { name: "door:invites:said" }
            }
            Repeater {
                model: door.step === "spaces" ? Backend.doorInvites : null
                Rectangle {
                    id: inviteRow
                    required property var model
                    width: box.width
                    height: inviteBody.height + 2 * Theme.gapMedium
                    radius: Theme.radius
                    color: Theme.panel
                    border.width: 1
                    border.color: Theme.hairline
                    Column {
                        id: inviteBody
                        x: Theme.gapLarge
                        y: Theme.gapMedium
                        width: parent.width - 2 * Theme.gapLarge
                        spacing: Theme.gap
                        Column {
                            width: parent.width
                            Words {
                                width: parent.width
                                text: door.hostOf(inviteRow.model.address)
                                strong: true
                                elide: Text.ElideMiddle
                                Tag { name: "door:invite:address:" + inviteRow.model.handle }
                            }
                            Words {
                                visible: text.length > 0
                                width: parent.width
                                text: inviteRow.model.name
                                size: Theme.small
                                tone: "faint"
                                elide: Text.ElideRight
                                Tag { name: "door:invite:name:" + inviteRow.model.handle }
                            }
                        }
                        Row {
                            spacing: Theme.gap
                            Btn {
                                id: declineButton
                                look: "ghost"
                                text: "Decline"
                                enabled: !acceptButton.waiting
                                onClicked: { door.error = ""; declineButton.track(Backend.declineInvite(inviteRow.model.handle)) }
                                Tag { name: "door:decline:" + inviteRow.model.handle }
                            }
                            Btn {
                                id: acceptButton
                                look: "primary"
                                text: "Accept"
                                enabled: !declineButton.waiting
                                onClicked: { door.error = ""; acceptButton.track(Backend.acceptInvite(inviteRow.model.handle)) }
                                Tag { name: "door:accept:" + inviteRow.model.handle }
                            }
                        }
                    }
                    Tag { name: "door:invite:" + inviteRow.model.handle }
                }
            }
            Words {
                visible: door.step === "spaces" && Backend.doorInvites.count > 0 && Backend.doorSpaces.count > 0
                width: parent.width
                text: "Your spaces"
                strong: true
                Tag { name: "door:listed" }
            }

            Repeater {
                model: door.step === "spaces" ? Backend.doorSpaces : null
                Rectangle {
                    required property var model
                    width: box.width
                    height: Theme.fit(60)
                    radius: Theme.radius
                    color: Theme.panel
                    border.width: 1
                    border.color: Theme.hairline
                    Column {
                        x: Theme.gapLarge
                        width: parent.width - 2 * Theme.gapLarge - spaceButton.width - 10
                        anchors.verticalCenter: parent.verticalCenter
                        Words { width: parent.width; text: model.name; strong: true; elide: Text.ElideRight }
                        Words {
                            width: parent.width
                            text: door.hostOf(model.address)
                            size: Theme.small
                            tone: "faint"
                            elide: Text.ElideMiddle
                            Tag { name: "door:address:" + model.slug }
                        }
                    }
                    Btn {
                        id: spaceButton
                        anchors.right: parent.right
                        anchors.rightMargin: 10
                        anchors.verticalCenter: parent.verticalCenter
                        look: model.joined ? "ghost" : "primary"
                        text: model.joined ? "Open" : "Join"
                        onClicked: model.joined ? (Backend.selectSpace(model.slug), Nav.view = "board") : (door.target = model.slug, door.go("join"))
                        Tag { name: "door:join:" + model.slug }
                    }
                }
            }

            Words {
                visible: door.step === "spaces" && Backend.doorSpaces.count === 0 && Backend.doorInvites.count === 0 || door.step === "start" && Backend.spaces.count === 0
                width: parent.width
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.Wrap
                tone: "faint"
                text: Backend.desktop ? "No space yet. Join one by its address and the code from an invite, or create one on your Cloudflare account." : Backend.desktopFirstSaid
                Tag { name: "door:nospace" }
            }
            Btn {
                visible: Backend.desktop && (door.step === "spaces" && Backend.doorSpaces.count === 0 && Backend.doorInvites.count === 0 || door.step === "start" && Backend.spaces.count === 0)
                width: parent.width
                text: "Create a space"
                onClicked: Nav.go("newspace")
                Tag { name: "door:newspace" }
            }

            Field {
                id: addressField
                visible: door.step === "join" && !door.target.length && !Nav.relinkSpace.length
                width: parent.width
                placeholderText: "Space address, such as p99.example.com"
                inputMethodHints: Qt.ImhUrlCharactersOnly | Qt.ImhNoAutoUppercase | Qt.ImhNoPredictiveText
                Tag { name: "door:address" }
                onTextChanged: door.keep()
                onAccepted: joinField.forceActiveFocus()
            }
            SecretField {
                id: joinField
                visible: door.step === "join"
                width: parent.width
                tag: "door:joincode"
                onTextChanged: door.keep()
                onShownChanged: door.keep()
                placeholderText: addressField.visible ? "P99 code or invite link" : "P99 code"
                onAccepted: door.joinNow()
            }
            Words {
                visible: door.step === "join" && door.totp
                width: parent.width
                horizontalAlignment: Text.AlignHCenter
                tone: "soft"
                text: "The six digits from your authenticator"
            }
            CodeBoxes {
                id: totpBoxes
                visible: door.step === "join" && door.totp
                width: parent.width
                tag: "door:totp"
                onCodeChanged: door.keep()
                onFilled: door.joinNow()
            }
            Btn {
                id: joinButton
                visible: door.step === "join"
                width: parent.width
                look: "primary"
                text: "Join"
                onClicked: door.joinNow()
                Tag { name: "door:joinbutton" }
            }

            Words {
                visible: door.error.length > 0 || Backend.broken.length > 0
                width: parent.width
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.Wrap
                text: door.error.length ? door.error : Backend.broken
                tone: door.error.length && door.calm ? "warn" : "bad"
                Tag { name: "door:error" }
            }

            Item { width: 1; height: 8 }

            Flow {
                id: ways
                anchors.horizontalCenter: parent.horizontalCenter
                function wide() {
                    let sum = 0
                    let least = 0
                    for (const c of [toJoin, toBack, toBoard]) {
                        if (!c.visible)
                            continue
                        sum += c.implicitWidth + (sum > 0 ? spacing : 0)
                        least = Math.max(least, c.implicitWidth)
                    }
                    return sum <= parent.width ? sum : least
                }
                width: Math.ceil(wide())
                spacing: Theme.gapLarge
                Words {
                    id: toJoin
                    visible: door.step !== "join"
                    text: "Join by address and code"
                    tone: "accent"
                    TapHandler { onTapped: door.go("join") }
                    Tag { name: "door:tojoin" }
                }
                Words {
                    id: toBack
                    visible: door.step !== "start"
                    text: "Back"
                    tone: "accent"
                    TapHandler { onTapped: { door.go(door.target.length ? "spaces" : "start"); door.target = ""; Nav.relinkSpace = "" } }
                    Tag { name: "door:back" }
                }
                Words {
                    id: toBoard
                    visible: Backend.spaces.count > 0
                    text: "Back to the board"
                    tone: "accent"
                    TapHandler { onTapped: Nav.view = "board" }
                }
            }
        }
    }
}
