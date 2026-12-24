use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use p99_core::api::OpenOptions;
use p99_ui_bridge::CoreEngine;
use serde_json::json;

p99_core::test_home!();

fn copy(from: &Path, to: &Path) {
    std::fs::create_dir_all(to).unwrap();
    for entry in std::fs::read_dir(from).unwrap().flatten() {
        let target = to.join(entry.file_name());
        if entry.path().is_dir() {
            copy(&entry.path(), &target);
        } else {
            std::fs::copy(entry.path(), &target).unwrap();
        }
    }
}

fn tree(dir: &Path) -> Vec<(PathBuf, Vec<u8>)> {
    let mut out = Vec::new();
    for entry in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let path = entry.path();
        if path.is_dir() {
            out.extend(tree(&path));
        } else {
            out.push((path.clone(), std::fs::read(&path).unwrap_or_default()));
        }
    }
    out.sort();
    out
}

fn slugs(engine: &CoreEngine) -> Vec<String> {
    engine
        .call("spaces", json!({}))
        .unwrap()
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|s| s["slug"].as_str().map(str::to_owned))
        .collect()
}

#[test]
fn a_signed_in_person_opens_the_sample_and_leaves_with_their_own_spaces_untouched() {
    let home = Path::new(env!("CARGO_TARGET_TMPDIR")).join("sample-visit");
    let _ = std::fs::remove_dir_all(&home);
    copy(
        &Path::new(env!("CARGO_MANIFEST_DIR")).join("../../core/tests/fixtures/home-4.2.16"),
        &home,
    );
    let config = home.join(".config/p99/config.toml");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&config, std::fs::Permissions::from_mode(0o600)).unwrap();
    }
    let heard = Arc::new(Mutex::new(Vec::<String>::new()));
    let sink = heard.clone();
    let engine = CoreEngine::open(
        OpenOptions {
            config: Some(config),
            data: Some(home.join(".local/share/p99")),
            offline: true,
        },
        Arc::new(move |text: String| sink.lock().unwrap().push(text)),
    )
    .unwrap();
    let own = slugs(&engine);
    assert!(own.contains(&"acme".to_owned()), "{own:?}");
    let before = tree(&home);

    let said = engine.call("demoStart", json!({})).unwrap();
    assert_eq!(said["on"], true);
    assert_eq!(
        said["said"],
        "This is sample data. Nothing is saved. Sign in to use your own space."
    );
    assert_eq!(slugs(&engine), ["juniper", "studio", "lantern"]);
    let card = json!({ "space": "juniper", "key": "BUG-31" });
    engine
        .call("move", json!({ "card": card, "to": { "lane": "done" } }))
        .unwrap();
    let moved = engine.call("card", card.clone()).unwrap();
    assert_eq!(moved["summary"]["lane"], "done");
    engine
        .call(
            "comment",
            json!({ "card": card, "comment": { "body": "Looks right to me." } }),
        )
        .unwrap();
    let refused = engine
        .call(
            "invite",
            json!({ "space": "juniper", "invite": { "name": "Grace Hopper", "email": "grace@example.com", "role": "editor" } }),
        )
        .unwrap_err();
    assert_eq!(
        refused.message,
        "Sample data sends no invites. Leave it to invite people to your own space."
    );
    #[cfg(not(any(target_os = "ios", target_os = "android")))]
    {
        let refused = engine.call("createSpace", json!({})).unwrap_err();
        assert_eq!(
            refused.message,
            "Sample data has no Cloudflare account. Leave it to create your own space."
        );
    }
    engine.keep_view("p99://card/juniper/BUG-31");

    engine.call("demoReset", json!({})).unwrap();
    let back = engine.call("card", card).unwrap();
    assert_eq!(back["summary"]["lane"], "new");

    let left = engine.call("demoLeave", json!({})).unwrap();
    assert_eq!(left["on"], false);
    assert_eq!(slugs(&engine), own);
    assert!(
        engine
            .last_view()
            .is_none_or(|link| !link.contains("juniper"))
    );
    assert!(
        tree(&home) == before,
        "the sample changed the person's config or local copy"
    );
    assert!(
        heard
            .lock()
            .unwrap()
            .iter()
            .any(|text| text.contains("\"board-changed\"")),
        "the sample's writes told the app nothing"
    );
}
