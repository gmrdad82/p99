use std::fs;
use std::path::PathBuf;

fn read(path: &str) -> String {
    fs::read_to_string(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(path))
        .unwrap_or_else(|e| panic!("{path}: {e}"))
}

#[test]
fn the_android_banner_reads_what_the_worker_sends_and_mark_as_read_is_declared() {
    let push = read("ui/android/src/com/pitomd/p99/P99Push.java");
    let receiver = read("ui/android/src/com/pitomd/p99/P99Read.java");
    let manifest = read("ui/android-push/firebase.cmake");
    let fcm = read("worker/src/fcm.js");
    for field in [
        "badge",
        "person",
        "picture",
        "picture_v",
        "read",
        "read_url",
    ] {
        assert!(
            push.contains(&format!("\"{field}\"")) || receiver.contains(&format!("\"{field}\"")),
            "Android does not read {field}"
        );
        assert!(
            fcm.contains(&format!("{field}:")),
            "the Worker does not send {field}"
        );
    }
    assert!(manifest.contains("android:name=\\\"com.pitomd.p99.P99Read\\\""));
    assert!(manifest.contains("android:exported=\\\"false\\\" />"));
    assert!(push.contains("SEMANTIC_ACTION_MARK_AS_READ"));
    assert!(push.contains("new Notification.MessagingStyle("));
    assert!(push.contains(".setNumber(badge)"));
    assert!(push.contains("channel.setShowBadge(true)"));
    assert!(receiver.contains("goAsync()"));
    assert!(receiver.contains("put(\"key\", key).put(\"token\", token).put(\"device\", device)"));
}
