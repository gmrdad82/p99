use std::fs;
use std::path::PathBuf;

const EXTENSION: &str = "com.pitomd.p99.notifications";
const TIME_SENSITIVE: &str = "com.apple.developer.usernotifications.time-sensitive";
const COMMUNICATION: &str = "com.apple.developer.usernotifications.communication";

fn read(path: &str) -> String {
    fs::read_to_string(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(path))
        .unwrap_or_else(|e| panic!("{path}: {e}"))
}

fn value_after(text: &str, key: &str) -> String {
    let at = text
        .find(&format!("<key>{key}</key>"))
        .unwrap_or_else(|| panic!("no {key}"));
    let rest = &text[at..];
    let open = rest.find("<string>").unwrap() + "<string>".len();
    let close = rest.find("</string>").unwrap();
    rest[open..close].to_string()
}

#[test]
fn the_ios_notification_extension_is_built_embedded_and_named_the_same_everywhere() {
    let cmake = read("ui/ios-notifications/notifications.cmake");
    let plist = read("ui/ios-notifications/Info.plist.in");
    let source = read("ui/ios-notifications/NotificationService.m");
    let app = read("ui/qml/P99/CMakeLists.txt");
    assert!(cmake.contains(&format!("set(P99_NOTICE_ID {EXTENSION})")));
    assert!(cmake.contains("XCODE_PRODUCT_TYPE com.apple.product-type.app-extension"));
    assert!(cmake.contains("BUNDLE_EXTENSION appex"));
    assert!(cmake.contains("XCODE_EMBED_APP_EXTENSIONS p99notifications"));
    assert!(cmake.contains("OUTPUT_NAME p99-notifications"));
    assert!(app.contains("include(${PROJECT_SOURCE_DIR}/ios-notifications/notifications.cmake)"));
    assert_eq!(
        value_after(&plist, "CFBundleExecutable"),
        "p99-notifications"
    );
    assert_eq!(value_after(&plist, "CFBundleIdentifier"), "@P99_NOTICE_ID@");
    assert_eq!(
        value_after(&plist, "CFBundleShortVersionString"),
        "@P99_APP_VERSION@"
    );
    assert_eq!(value_after(&plist, "CFBundleVersion"), "@P99_IOS_BUILD@");
    assert_eq!(
        value_after(&plist, "NSExtensionPointIdentifier"),
        "com.apple.usernotifications.service"
    );
    let principal = value_after(&plist, "NSExtensionPrincipalClass");
    assert!(
        source.contains(&format!("@implementation {principal}")),
        "the principal class {principal} is not implemented"
    );
    assert!(source.contains(&format!(
        "@interface {principal} : UNNotificationServiceExtension"
    )));
    for script in ["ui/package/ios/device", "ui/package/ios/store"] {
        let text = read(script);
        assert!(
            text.contains(&format!("notice_id={EXTENSION}")),
            "{script} does not name the extension"
        );
        assert!(
            text.contains("$app/PlugIns/p99-notifications.appex"),
            "{script} does not find the extension where the build puts it"
        );
        assert!(
            text.contains("cp \"$notice_provision\" \"$notice/embedded.mobileprovision\""),
            "{script} does not embed the extension's profile"
        );
        let signs_extension = text
            .find("--entitlements \"$notice_entitlements\"")
            .unwrap_or_else(|| panic!("{script} does not sign the extension"));
        let signs_app = text
            .find("--entitlements \"$entitlements\" --timestamp=none \"$app\"")
            .unwrap_or_else(|| panic!("{script} does not sign the app"));
        assert!(
            signs_extension < signs_app,
            "{script} signs the app before the extension inside it"
        );
        assert!(text.contains("asc bundle \"$identifier\" P99 PUSH_NOTIFICATIONS ?USERNOTIFICATIONS_TIMESENSITIVE ?USERNOTIFICATIONS_COMMUNICATION"));
        assert!(text.contains(
            "asc bundle \"$notice_id\" \"P99 Notifications\" ?USERNOTIFICATIONS_COMMUNICATION"
        ));
    }
    for script in ["ui/package/ios/device", "ui/package/ios/store"] {
        let text = read(script);
        assert!(
            !text.contains("Time Sensitive Notifications entitlement'"),
            "{script} fails for an optional capability"
        );
        assert!(text.contains(&format!("optional \"$entitlements\" {TIME_SENSITIVE} ")));
        assert!(text.contains(&format!("optional \"$entitlements\" {COMMUNICATION} ")));
        assert!(text.contains(&format!(
            "optional \"$notice_entitlements\" {COMMUNICATION} "
        )));
    }
    let store = read("ui/package/ios/store");
    assert!(store.contains("asc store-profile \"$identifier\" \"$cert\" \"$profile_name\" \"$provision\" \"$time_sensitive\" \"$communication\""));
    assert!(store.contains(&format!("time_sensitive={TIME_SENSITIVE}")));
    assert!(store.contains(&format!("communication={COMMUNICATION}")));
    assert!(read("ui/package/ios/remote").contains("P99_NOTICE_PROFILE_FILE"));
    let device = read("ui/package/ios/device");
    assert!(device.contains("--no-install) install=0 ;;"));
    let picks = device.find("pick.mjs").unwrap();
    let guard = device.find("if [ \"$install\" = 1 ]; then").unwrap();
    assert!(guard < picks, "--no-install still looks for a device");
    assert!(
        device.contains("asc profile \"$identifier\" \"$cert\" \"$profile_name\" \"$provision\"")
    );
    assert!(read("ui/package/ios/remote").contains("''|--dry-run|--no-install) ;;"));
}

#[test]
fn an_app_installed_straight_on_a_device_is_a_production_push_build_like_the_store_one() {
    let device = read("ui/package/ios/device");
    let store = read("ui/package/ios/store");
    let identity = store
        .lines()
        .find(|line| line.starts_with("identity() {"))
        .expect("store finds no signing identity");
    assert!(identity.contains("Apple Distribution: "));
    assert!(
        device.contains(identity),
        "device signs with another identity than store"
    );
    assert!(!device.contains("Apple Development"));
    assert_eq!(device.matches("--sign \"$hash\"").count(), 3);
    assert!(device.contains("sdk=iphoneos build=\"$out/build-device\" aps=production"));
    assert!(device.contains("-DP99_APS_ENVIRONMENT=\"$aps\""));
    let signs = device.find("--sign \"$hash\"").unwrap();
    for check in [
        "-c 'Print :aps-environment' \"$entitlements\" 2>/dev/null)\" = \"$aps\" ]",
        "-c 'Print :get-task-allow' \"$entitlements\" 2>/dev/null)\" = false ]",
    ] {
        let at = device
            .find(check)
            .unwrap_or_else(|| panic!("device doesn't check {check}"));
        assert!(at < signs, "device signs before it checks {check}");
    }
    assert!(device.contains("-c 'Print :get-task-allow' \"$notice_entitlements\""));

    let asc = read("ui/package/ios/asc.mjs");
    let profile = between(&asc, "async profile(", "async show()");
    assert!(profile.contains("profileType: \"IOS_APP_ADHOC\""));
    assert!(profile.contains("devices: { data: devices.map("));
    assert!(!asc.contains("IOS_APP_DEVELOPMENT"));
    assert!(asc.contains("async function certificate(cer, type = \"DISTRIBUTION\")"));

    let cmake = read("ui/qml/P99/CMakeLists.txt");
    let production = between(
        &cmake,
        "if(P99_APS_ENVIRONMENT STREQUAL \"production\")",
        "else()",
    );
    assert!(production.contains("P99_APS_ENVIRONMENT=\"production\""));
    assert!(read("ui/app/push_ios.mm").contains("QStringLiteral(P99_APS_ENVIRONMENT)"));
}

#[test]
fn the_ios_banner_names_the_person_then_the_card_and_keeps_the_whole_text_for_the_fallback() {
    let source = read("ui/ios-notifications/NotificationService.m");
    assert!(
        source.contains("initWithRecipients:@[ sender, reader ]"),
        "iOS shows the card's name only for a conversation of more than one person"
    );
    assert!(source.contains("initWithSpokenPhrase:self.content.title"));
    assert!(source.contains("talk.body = spoken(who, self.content.body);"));
    assert!(source.contains("[talk contentByUpdatingWithProvider:intent"));
    assert!(source.contains("[me hand:me.content];"));
    assert!(!source.contains("self.content.body ="));
}

#[test]
fn the_ios_app_asks_for_badges_carries_the_entitlements_and_handles_mark_as_read() {
    let entitlements = read("ui/app/p99-ios.entitlements.in");
    assert!(entitlements.contains(&format!("<key>{TIME_SENSITIVE}</key><true/>")));
    assert!(entitlements.contains(&format!("<key>{COMMUNICATION}</key><true/>")));
    let push = read("ui/app/push_ios.mm");
    assert!(push.contains("UNAuthorizationOptionAlert | UNAuthorizationOptionBadge"));
    assert!(
        push.contains("@\"p99.read\"")
            && push.contains("title:@\"Mark as read\" options:UNNotificationActionOptionNone")
    );
    assert!(
        push.contains("didReceiveRemoteNotification:(NSDictionary*)info fetchCompletionHandler")
    );
    assert!(push.contains("setBadgeCount:"));
    let app = read("ui/qml/P99/CMakeLists.txt");
    assert!(app.contains("UIBackgroundModes -json \"[\\\"remote-notification\\\"]\""));
    assert!(app.contains("NSUserActivityTypes -json \"[\\\"INSendMessageIntent\\\"]\""));
    let asc = read("ui/package/ios/asc.mjs");
    assert!(asc.contains("bundle <identifier> <name> [capability...]"));
    assert!(asc.contains("holds(p, needs)"));
}

#[test]
fn the_phone_and_tablet_apps_register_p99_links_and_the_shared_board_names_them() {
    let manifest = read("ui/android/AndroidManifest.xml");
    assert!(manifest.contains(r#"<data android:scheme="p99" />"#));
    assert!(manifest.contains(r#"<intent-filter android:autoVerify="true">"#));
    for part in [
        r#"<data android:scheme="https" />"#,
        r#"<data android:host="p99.pitomd.com" />"#,
        r#"<data android:pathPattern="/..*" />"#,
    ] {
        assert!(manifest.contains(part), "{part}");
    }
    assert!(
        manifest.contains(r#"android:launchMode="singleTask""#),
        "a second activity makes Qt start P99 again without the link"
    );
    let cmake = read("ui/qml/P99/CMakeLists.txt");
    assert!(cmake.contains("plutil -replace CFBundleURLTypes"));
    for script in ["ui/package/ios/device", "ui/package/ios/store"] {
        let text = read(script);
        assert!(text.contains("?ASSOCIATED_DOMAINS"), "{script}");
        assert!(text.contains("applinks:p99.pitomd.com"), "{script}");
        assert!(
            text.contains("links \"$entitlements\" \"$identifier\""),
            "{script}"
        );
    }
    let main = read("ui/app/main.cpp");
    for scheme in ["p99", "https"] {
        assert!(main.contains(&format!(
            "QDesktopServices::setUrlHandler(QStringLiteral(\"{scheme}\"), &push, \"link\");"
        )));
    }
    let door = read("worker/src/door.js");
    assert!(door.contains("/.well-known/assetlinks.json"));
    assert!(door.contains("/.well-known/apple-app-site-association"));
}

#[test]
fn the_android_banner_reads_what_the_worker_sends_and_mark_as_read_is_declared() {
    let push = read("ui/android/src/com/pitomd/p99/P99Push.java");
    let receiver = read("ui/android/src/com/pitomd/p99/P99Read.java");
    let manifest = read("ui/android-push/firebase.cmake");
    let fcm = read("worker/src/fcm.js");
    for field in [
        "at",
        "channel",
        "agent",
        "person",
        "picture",
        "picture_v",
        "read",
        "read_url",
    ] {
        assert!(
            push.contains(&format!("\"{field}\"")) || receiver.contains(&format!("\"{field}\"")),
            "Android doesn't read {field}"
        );
        assert!(
            fcm.contains(&format!("{field}:")),
            "the Worker does not send {field}"
        );
    }
    assert!(manifest.contains("android:name=\\\"com.pitomd.p99.P99Read\\\""));
    let declared = between(
        &manifest,
        "android:name=\\\"com.pitomd.p99.P99Read\\\"",
        "</receiver>",
    );
    let (tag, inside) = declared.split_once('>').unwrap();
    assert!(tag.contains("android:exported=\\\"false\\\""));
    assert!(inside.contains("android.app.action.NOTIFICATION_CHANNEL_BLOCK_STATE_CHANGED"));
    assert!(push.contains("SEMANTIC_ACTION_MARK_AS_READ"));
    assert!(push.contains("new Notification.BigTextStyle()"));
    assert!(
        !push.contains("MessagingStyle"),
        "Android leaves the face out of a collapsed MessagingStyle banner"
    );
    assert!(
        !push.contains(".setSubText(subtitle)") && !push.contains("setSummaryText(subtitle)"),
        "the space takes the room of the card's title in a collapsed banner"
    );
    assert!(push.contains(".setAllowSystemGeneratedContextualActions(false)"));
    assert!(push.contains("if (count == 1)\n            summary.setContentIntent(card);"));
    assert!(receiver.contains("goAsync()"));
    assert!(receiver.contains("put(\"key\", key).put(\"token\", token).put(\"device\", device)"));
}

#[test]
fn the_android_banner_has_the_name_in_bold_and_says_which_agent_acts() {
    let push = read("ui/android/src/com/pitomd/p99/P99Push.java");
    let agents = read("worker/src/agents.js");
    for (name, sign, code) in [("CLAUDE", "✻", "\\u273B"), ("CODEX", "⬡", "\\u2B21")] {
        assert!(
            push.contains(&format!("String {name} = \"{code}\";")),
            "{name}"
        );
        assert!(agents.contains(&format!("\"sign\":\"{sign}\"")), "{sign}");
    }
    assert!(push.contains("? happened(who, body) : told(who, body))"));
    assert!(push.contains("whole.setBigContentTitle(signed(who));"));
    let signed = between(&push, "static String signed(", "\n    }");
    assert!(signed.contains("who.endsWith(\" \" + CLAUDE) ? who + \" Claude\" : who"));
    let told = between(&push, "CharSequence told(", "\n    }");
    assert!(told.contains("new StyleSpan(Typeface.BOLD), 0, named(who)"));
}

#[test]
fn an_android_banner_with_a_photo_says_only_what_happened() {
    let push = read("ui/android/src/com/pitomd/p99/P99Push.java");
    let show = between(&push, "public static void show(", "\n    }");
    let photo = show.find("picture(context").unwrap();
    let pictured = show
        .find("boolean pictured = named && face != null;")
        .unwrap();
    let initials = show.find("face(context, data.get(\"initials\")").unwrap();
    assert!(
        photo < pictured && pictured < initials,
        "initials alone keep the name"
    );
    assert!(show.contains("if (named && !pictured)"));
    let happened = between(&push, "static String happened(", "\n    }");
    assert!(happened.contains("\"^(Moved|Assigned|Set) it \", \"$1 \""));
}

#[test]
fn android_counts_one_for_each_card_that_waits_and_sets_no_number_of_its_own() {
    let push = read("ui/android/src/com/pitomd/p99/P99Push.java");
    assert!(!push.contains("setNumber("));
    assert!(push.contains("CHANNEL = \"waits\";"));
    assert!(push.contains("channel.setShowBadge(true)"));
    let summary = between(
        &push,
        "private static void summarize(",
        "\n    private static ",
    );
    assert!(summary.contains(".setGroupSummary(true)"));
    assert!(summary.contains(".setBadgeIconType(Notification.BADGE_ICON_NONE)"));
    assert!(
        between(&read("ui/app/push_android.cpp"), "void Push::badge(", "\n}")
            .trim_end()
            .ends_with('{')
    );
    let manifest = read("ui/android-push/firebase.cmake");
    let default = between(&manifest, "default_notification_channel_id", "/>");
    assert!(default.contains("android:value=\\\"waits\\\""));
}

#[test]
fn android_puts_one_kind_in_place_of_the_old_ones_and_keeps_every_off_the_person_chose() {
    let push = read("ui/android/src/com/pitomd/p99/P99Push.java");
    assert!(push.contains("BEFORE = { \"mentions\", \"assigned\", \"updates\", \"due\" };"));
    let channels = between(&push, "synchronized void channels(", "\n    static ");
    let made = channels.find("createNotificationChannel(channel)").unwrap();
    let retired = channels.find("deleteNotificationChannel(id)").unwrap();
    assert!(
        made < retired,
        "an old kind goes before its settings are kept"
    );
    for kept in [
        "getNotificationChannel(CHANNEL) != null",
        "before.getImportance()",
        "before.getSound()",
        "before.getVibrationPattern()",
        "before.shouldVibrate()",
        "none ? NotificationManager.IMPORTANCE_NONE",
        "edit.putStringSet(OFF, off)",
    ] {
        let at = channels.find(kept).unwrap_or_else(|| panic!("no {kept}"));
        assert!(at < retired, "{kept}");
    }
    assert!(push.contains("if (off(context, data.get(\"channel\"))"));
    let receiver = read("ui/android/src/com/pitomd/p99/P99Read.java");
    assert!(receiver.contains("ACTION_NOTIFICATION_CHANNEL_BLOCK_STATE_CHANGED"));
    assert!(receiver.contains("P99Push.chosen(context);"));
    assert!(
        read("ui/android-push/firebase.cmake")
            .contains("android.app.action.NOTIFICATION_CHANNEL_BLOCK_STATE_CHANGED")
    );
}

#[test]
fn a_late_banner_or_removal_of_an_older_state_changes_nothing_on_a_phone() {
    let push = read("ui/android/src/com/pitomd/p99/P99Push.java");
    let newer = between(&push, "static synchronized boolean newer(", "\n    static ");
    assert!(newer.contains("if (shows ? at <= last : at < last)\n            return false;"));
    assert!(newer.contains("edit.commit();"), "it outlives a restart");
    assert!(push.contains("newer(context, tag, data.get(\"at\"), true)"));
    assert!(push.contains("newer(context, tag, data.get(\"at\"), false)"));
    let ios = read("ui/app/push_ios.mm");
    let forget = between(&ios, "static void forgetThread(", "\n}\n");
    assert!(forget.contains("longLongValue] > until.longLongValue"));
    assert!(ios.contains("forgetThread(info[@\"tag\"], [info[@\"at\"]"));
}

fn between<'a>(text: &'a str, from: &str, to: &str) -> &'a str {
    let start = text.find(from).unwrap_or_else(|| panic!("no {from}"));
    let rest = &text[start..];
    let end = rest[from.len()..]
        .find(to)
        .map_or(rest.len(), |at| at + from.len());
    &rest[..end]
}

#[test]
fn a_proof_challenge_is_pushed_with_nothing_to_show_and_both_phones_hand_it_to_the_core() {
    let apns = read("worker/src/apns.js");
    let fcm = read("worker/src/fcm.js");
    let door = read("worker/src/door-id.js");
    assert!(apns.contains(
        r#"if (message.prove) return { aps: { "content-available": 1 }, type: "prove", challenge: message.challenge };"#
    ));
    assert!(apns.contains(r#""apns-push-type": message.prove ? "background" : "alert""#));
    let sent = between(&fcm, "if (message.prove) {", "if (message.quiet) {");
    assert!(sent.contains(r#"data: { type: "prove", challenge: message.challenge }"#));
    assert!(sent.contains(r#"priority: "NORMAL""#));
    assert!(
        !sent.contains("notification"),
        "the challenge is a data-only message"
    );
    assert!(door.contains(r#""POST /id/api/device/prove""#));
    assert!(read("core/src/door.rs").contains("{base}/id/api/device/prove"));

    let service = read("ui/android-push/firebase/src/com/pitomd/p99/P99Messaging.java");
    let handled = service
        .find("if (\"prove\".equals(data.get(\"type\"))) {\n            P99Push.prove(data.get(\"challenge\"));\n            return;\n        }")
        .expect("the Firebase service does not hand a challenge on");
    for shows in [
        "P99Push.show(this, data)",
        "P99Push.show(this, older)",
        "P99Push.clear(this, data)",
    ] {
        assert!(
            handled < service.find(shows).unwrap(),
            "a challenge could reach {shows}"
        );
    }
    let push = read("ui/android/src/com/pitomd/p99/P99Push.java");
    assert!(push.contains("private static native void challengeArrived(String challenge);"));
    let prove = between(
        &push,
        "public static synchronized void prove(String challenge) {",
        "\n    public static ",
    );
    assert!(prove.contains("challenge.matches(PROOF)"));
    assert!(prove.contains("challengeArrived(challenge);"));
    assert!(prove.contains("heldChallenge = challenge;"));
    for shown in ["Notification", "manager", "notify(", "count(", "channels("] {
        assert!(!prove.contains(shown), "a challenge reaches {shown}");
    }
    assert!(push.contains("private static final String PROOF = \"[A-Za-z0-9_-]{43}\";"));
    let attach = between(
        &push,
        "public static synchronized void attach(Context context) {",
        "\n    public static ",
    );
    assert!(
        attach.contains("heldChallenge = null;\n            challengeArrived(challenge);"),
        "a challenge that came before the app attached isn't handed on"
    );
    let jni = read("ui/app/push_android.cpp");
    assert!(jni.contains(
        "{ \"challengeArrived\", \"(Ljava/lang/String;)V\", reinterpret_cast<void*>(p99ChallengeArrived) },"
    ));
    assert!(jni.contains("registerNativeMethods(\"com/pitomd/p99/P99Push\", methods, 3)"));
    assert!(jni.contains("emit thePush->challengeArrived(text);"));

    let ios = read("ui/app/push_ios.mm");
    let tell = between(
        &ios,
        "static BOOL tellChallenge(NSDictionary* info)",
        "\n@interface ",
    );
    assert!(tell.contains("if (![info[@\"type\"] isEqual:@\"prove\"])\n        return NO;"));
    assert!(tell.contains("info[@\"challenge\"]"));
    assert!(tell.contains("emit thePush->challengeArrived(text);"));
    for shown in [
        "setBadge",
        "forgetThread",
        "UNMutableNotificationContent",
        "addNotificationRequest",
        "sound",
    ] {
        assert!(!tell.contains(shown), "a challenge reaches {shown}");
    }
    let present = between(&ios, "willPresentNotification:", "\n}\n");
    let quiet = present
        .find("if (tellChallenge(notification.request.content.userInfo)) {\n        completionHandler(UNNotificationPresentationOptionNone);\n        return;\n    }")
        .expect("a challenge in the foreground isn't kept off the screen");
    assert!(
        quiet
            < present
                .find("UNNotificationPresentationOptionBanner")
                .unwrap(),
        "a challenge could show a banner"
    );
    let remote = between(
        &ios,
        "didReceiveRemoteNotification:(NSDictionary*)info fetchCompletionHandler",
        "\n}\n",
    );
    let told = remote
        .find("if (tellChallenge(info)) {")
        .expect("a quiet push never reaches the challenge handler");
    assert!(told < remote.find("isEqual:@\"read\"").unwrap());

    assert!(read("ui/app/push.h").contains("void challengeArrived(const QString& challenge);"));
    assert!(
        read("ui/qml/P99/App.qml")
            .contains("function onChallengeArrived(challenge) { Backend.pushProof(challenge) }")
    );
    assert!(
        read("ui/qml/P99/Backend.qml")
            .contains("call(\"pushProof\", { challenge: challenge }, () => {}, () => {})")
    );
    let engine = read("ui/bridge/src/engine.rs");
    assert!(engine.contains("\"pushProof\" => out(core"));
    assert!(engine.contains(".prove_push(&text(&args, \"challenge\"))"));
}
