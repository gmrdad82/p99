use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use p99_core::api::OpenOptions;
use p99_ui_bridge::CoreEngine;
use serde_json::{Value, json};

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

fn home(name: &str) -> PathBuf {
    let home = Path::new(env!("CARGO_TARGET_TMPDIR")).join(name);
    let _ = std::fs::remove_dir_all(&home);
    let fixture =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../core/tests/fixtures/home-4.2.16");
    copy(&fixture, &home);
    let config = home.join(".config/p99/config.toml");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&config, std::fs::Permissions::from_mode(0o600)).unwrap();
    }
    home
}

fn engine(name: &str) -> (CoreEngine, Arc<Mutex<Vec<String>>>) {
    let home = home(name);
    let heard = Arc::new(Mutex::new(Vec::new()));
    let sink = heard.clone();
    let engine = CoreEngine::open(
        OpenOptions {
            config: Some(home.join(".config/p99/config.toml")),
            data: Some(home.join(".local/share/p99")),
            offline: true,
        },
        Arc::new(move |text: String| sink.lock().unwrap().push(text)),
    )
    .unwrap();
    (engine, heard)
}

#[test]
fn a_returning_home_reads_through_the_engine() {
    let (engine, _) = engine("returning");
    let spaces = engine.call("spaces", json!({})).unwrap();
    let slugs: Vec<&str> = spaces
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|s| s["slug"].as_str())
        .collect();
    assert!(slugs.contains(&"acme"), "{spaces}");
    let board = engine
        .call(
            "board",
            json!({ "space": "acme", "projects": [], "kinds": [], "marks": [], "assignee": null }),
        )
        .unwrap();
    assert_eq!(board["lanes"].as_array().unwrap().len(), 6);
    let cards: usize = board["lanes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|lane| lane["cards"].as_array().unwrap().len())
        .sum();
    assert!(cards > 0, "{board}");
    let card = engine
        .call("card", json!({ "space": "acme", "key": "BUG-1" }))
        .unwrap();
    assert_eq!(card["summary"]["key"], "BUG-1");
    assert!(card["filed_by"].is_object());
    let settings = engine.call("settings", json!({})).unwrap();
    assert!(settings["theme"].is_string());
    assert!(engine.call("queued", json!({})).unwrap().is_array());
    assert!(
        engine
            .call("people", json!({ "space": "acme" }))
            .unwrap()
            .is_array()
    );
}

#[test]
fn an_offline_write_is_refused_in_words_and_a_bad_call_is_refused() {
    let (engine, _) = engine("writes");
    let moved = engine.call(
        "move",
            json!({ "card": { "space": "acme", "key": "BUG-1" }, "to": { "lane": "validating", "before": null, "after": null, "note": null } }),
    );
    let failure = moved.unwrap_err();
    assert_eq!(failure.kind, "Offline");
    assert!(!failure.message.is_empty());
    let refused = engine
        .call(
            "due",
            json!({ "card": { "space": "acme", "key": "BUG-1" }, "due": "soon" }),
        )
        .unwrap_err();
    assert_eq!(refused.kind, "Invalid");
    let unknown = engine.call("nothing", Value::Null).unwrap_err();
    assert_eq!(unknown.kind, "Invalid");
}

#[test]
fn the_facade_additions_read_through_the_engine() {
    let (engine, _) = engine("more");
    let card = json!({ "space": "acme", "key": "BUG-1" });
    let more = engine.call("cardMore", card.clone()).unwrap();
    assert_eq!(more["key"], "BUG-1");
    assert!(more["links"].is_array());
    let due = engine.call("dueList", json!({})).unwrap();
    assert!(due.is_array());
    let done = engine
        .call(
            "done",
            json!({ "space": "acme", "period": "range", "from": "2000-01-01", "to": "2100-01-01" }),
        )
        .unwrap();
    assert!(done["cards"].is_array());
    let activity = engine
        .call("projectActivity", json!({ "space": "acme" }))
        .unwrap();
    assert!(activity.as_array().is_some_and(|a| !a.is_empty()));
    let refused = engine
        .call("deleteCard", json!({ "card": card }))
        .unwrap_err();
    assert_eq!(refused.kind, "Offline");
    for (what, args) in [
        ("codes", json!({ "space": "acme" })),
        (
            "invite",
            json!({ "space": "acme", "invite": { "name": "Mary Somerville", "email": "mary@example.com", "role": "viewer", "projects": [] } }),
        ),
        ("relinkCode", json!({ "space": "acme", "id": 2 })),
        (
            "setCodeRole",
            json!({ "space": "acme", "id": 2, "role": "owner" }),
        ),
        ("revokeCode", json!({ "space": "acme", "id": 2 })),
        ("deleteCode", json!({ "space": "acme", "id": 2 })),
    ] {
        assert_eq!(
            engine.call(what, args).unwrap_err().kind,
            "Offline",
            "{what}"
        );
    }
    assert_eq!(
        engine
            .call(
                "setCodeRole",
                json!({ "space": "acme", "id": 2, "role": "boss" })
            )
            .unwrap_err()
            .kind,
        "Invalid"
    );
}

#[test]
fn every_space_board_reads_at_once_as_it_does_one_by_one() {
    let (engine, _) = engine("every");
    let engine = Arc::new(engine);
    let spaces = engine.call("spaces", json!({})).unwrap();
    let slugs: Vec<String> = spaces
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|s| s["slug"].as_str().map(str::to_owned))
        .collect();
    assert!(slugs.len() > 1, "{spaces}");
    let count = |board: &Value| -> usize {
        board["lanes"]
            .as_array()
            .unwrap()
            .iter()
            .map(|lane| lane["cards"].as_array().unwrap().len())
            .sum()
    };
    let ask = |slug: &str| json!({ "space": slug, "projects": [], "kinds": [], "marks": [], "assignee": null });
    let alone: Vec<usize> = slugs
        .iter()
        .map(|slug| count(&engine.call("board", ask(slug)).unwrap()))
        .collect();
    let threads: Vec<_> = slugs
        .iter()
        .map(|slug| {
            let engine = engine.clone();
            let query = ask(slug);
            std::thread::spawn(move || engine.call("board", query))
        })
        .collect();
    let together: Vec<usize> = threads
        .into_iter()
        .map(|t| count(&t.join().unwrap().unwrap()))
        .collect();
    assert_eq!(alone, together);
    assert!(together.iter().sum::<usize>() > 0, "{together:?}");
}

fn lanes() -> Vec<Value> {
    [
        ("new", "New"),
        ("planned", "Planned"),
        ("in-progress", "In progress"),
        ("validating", "Validating"),
        ("releasing", "Releasing"),
        ("done", "Done"),
    ]
    .iter()
    .map(|(word, label)| json!({"word": word, "label": label, "closes": *word == "done"}))
    .collect()
}

fn kept_card(key: &str, project: &str, status: &str, title: &str) -> Value {
    let label = match status {
        "new" => "New",
        "planned" => "Planned",
        "in-progress" => "In progress",
        "done" => "Done",
        _ => "New",
    };
    let mut card = json!({"key": key, "kind": if key.starts_with("BUG") { "bug" } else { "task" },
        "project": project, "status": status, "label": label, "title": title,
        "changed_at": "2026-12-18T08:00:00Z", "created_at": "2026-12-17T10:00:00Z"});
    if status == "done" {
        card["done_at"] = json!("2026-12-18T08:00:00Z");
    }
    card
}

fn waiting_card(key: &str, project: &str, title: &str) -> Value {
    json!({"key": key, "kind": "task", "project": project, "status": "in-progress", "label": "In progress",
        "lane": null, "title": title, "reporter": {"name": "Grace Hopper", "username": "grace"},
        "created_at": "2026-12-17T10:00:00Z", "changed_at": "2026-12-18T08:00:00Z", "changed_by": null,
        "comments": 0, "reason": "asked", "ask": "Can you check this?"})
}

pub fn many_spaces(name: &str) -> PathBuf {
    let home = Path::new(env!("CARGO_TARGET_TMPDIR")).join(name);
    let _ = std::fs::remove_dir_all(&home);
    let config = home.join(".config/p99/config.toml");
    let data = home.join(".local/share/p99");
    std::fs::create_dir_all(config.parent().unwrap()).unwrap();
    let mut text = String::from(
        "default_space = \"acme\"\n\n[me]\nname = \"Ada Lovelace\"\nemail = \"ada@example.com\"\n\n[door]\nemail = \"ada@example.com\"\n",
    );
    for (slug, title, colour) in [
        ("acme", "Acme", 3),
        ("lab", "Lab", 5),
        ("attic", "Attic", 7),
    ] {
        text.push_str(&format!(
            "\n[spaces.{slug}]\nname = \"{title}\"\nurl = \"https://p99.{slug}.example.com\"\nsession = \"made-up-session\"\nhandle = \"ada\"\ncolour = {colour}\n"
        ));
    }
    std::fs::write(&config, text).unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&config, std::fs::Permissions::from_mode(0o600)).unwrap();
    }
    p99_core::local::private_dir(&data).unwrap();
    let people = json!([
        {"username": "ada", "name": "Ada Lovelace", "role": "owner"},
        {"username": "grace", "name": "Grace Hopper", "role": "editor"}
    ]);
    let spaces = [
        (
            "acme",
            "Acme",
            vec![
                kept_card("BUG-1", "Shop", "new", "Checkout button does nothing"),
                kept_card("TASK-2", "Shop", "in-progress", "Renew the certificate"),
                kept_card("TASK-3", "Blog", "done", "Write the launch post"),
            ],
        ),
        (
            "lab",
            "Lab",
            vec![
                kept_card("BUG-4", "Rig", "planned", "The rig loses its clock"),
                kept_card("TASK-5", "Rig", "in-progress", "Label the cables"),
            ],
        ),
        (
            "attic",
            "Attic",
            vec![kept_card("TASK-6", "Boxes", "new", "Sort the old boxes")],
        ),
    ];
    {
        let mut store = p99_core::store::Store::open(&data).unwrap();
        for (slug, title, cards) in &spaces {
            let projects: Vec<String> = cards
                .iter()
                .filter_map(|c| c["project"].as_str().map(str::to_owned))
                .fold(Vec::new(), |mut all, p| {
                    if !all.contains(&p) {
                        all.push(p);
                    }
                    all
                });
            store
                .put(&p99_core::store::Kept {
                    slug: (*slug).into(),
                    name: (*title).into(),
                    read_at: "2026-12-18T09:00:00Z".into(),
                    board: json!({"board": {"lanes": lanes()}, "cards": cards, "projects": projects,
                        "people": people, "today": "2026-12-18"}),
                    issues: Vec::new(),
                })
                .unwrap();
        }
    }
    let local = p99_core::local::Local::at(data);
    for (slug, key, project, title) in [
        ("acme", "TASK-2", "Shop", "Renew the certificate"),
        ("lab", "TASK-5", "Rig", "Label the cables"),
    ] {
        let waiting: p99_core::one_board::Waiting = serde_json::from_value(
            json!({"count": 1, "cards": [waiting_card(key, project, title)]}),
        )
        .unwrap();
        local.keep_waiting(slug, &waiting).unwrap();
    }
    home
}

fn engine_at(home: &Path) -> CoreEngine {
    CoreEngine::open(
        OpenOptions {
            config: Some(home.join(".config/p99/config.toml")),
            data: Some(home.join(".local/share/p99")),
            offline: true,
        },
        Arc::new(|_: String| {}),
    )
    .unwrap()
}

#[test]
fn a_home_of_three_kept_spaces_reads_every_board_and_waits_across_them() {
    let engine = engine_at(&many_spaces("many"));
    let spaces = engine.call("spaces", json!({})).unwrap();
    assert_eq!(spaces.as_array().unwrap().len(), 3, "{spaces}");
    let open = |slug: &str| -> usize {
        let board = engine
            .call("board", json!({ "space": slug, "projects": [], "kinds": [], "marks": [], "assignee": null }))
            .unwrap();
        board["lanes"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|lane| lane["lane"] != "done")
            .map(|lane| lane["cards"].as_array().unwrap().len())
            .sum()
    };
    assert_eq!((open("acme"), open("lab"), open("attic")), (2, 2, 1));
    let waiting = engine.call("waiting", json!({})).unwrap();
    let mut from: Vec<&str> = waiting
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|w| w["card"]["space"].as_str())
        .collect();
    from.sort();
    assert_eq!(from, ["acme", "lab"], "{waiting}");
}

#[test]
fn all_spaces_is_one_read_of_every_kept_copy_with_each_card_marked_with_its_space() {
    let engine = engine_at(&many_spaces("every-kept"));
    let all = engine
        .call(
            "boardAll",
            json!({ "projects": [], "kinds": [], "marks": [], "assignee": null }),
        )
        .unwrap();
    assert_eq!(all["spaces"], json!(["acme", "attic", "lab"]), "{all}");
    assert_eq!(all["missed"], json!([]));
    let lanes = all["lanes"].as_array().unwrap();
    assert_eq!(lanes.len(), 6);
    let mut open: Vec<String> = lanes
        .iter()
        .filter(|lane| lane["lane"] != "done")
        .flat_map(|lane| lane["cards"].as_array().unwrap().iter())
        .map(|card| {
            format!(
                "{}/{}",
                card["space"].as_str().unwrap(),
                card["key"].as_str().unwrap()
            )
        })
        .collect();
    open.sort();
    assert_eq!(
        open,
        [
            "acme/BUG-1",
            "acme/TSK-2",
            "attic/TSK-6",
            "lab/BUG-4",
            "lab/TSK-5"
        ]
    );
    let done = lanes.iter().find(|lane| lane["lane"] == "done").unwrap();
    assert_eq!(done["cards"].as_array().unwrap().len(), 1);
    let week = engine
        .call(
            "boardAll",
            json!({ "projects": [], "kinds": [], "marks": [], "assignee": null, "period": "range", "from": "2000-01-01", "to": "2100-01-01" }),
        )
        .unwrap();
    assert!(week["done"]["periods"].is_array(), "{week}");
    let only_rig = engine
        .call(
            "boardAll",
            json!({ "projects": ["Rig"], "kinds": [], "marks": [], "assignee": null }),
        )
        .unwrap();
    let rig: usize = only_rig["lanes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|lane| lane["cards"].as_array().unwrap().len())
        .sum();
    assert_eq!(rig, 2);
}

#[test]
fn an_android_token_registers_through_the_engine() {
    let (engine, _) = engine("android-push");
    let token = format!("eXaMpLe-_:APA91b{}", "Qz".repeat(70));
    let told = engine
        .call(
            "pushToken",
            json!({ "token": token, "environment": "fcm", "name": "Pixel" }),
        )
        .unwrap();
    assert!(told.as_array().is_some_and(Vec::is_empty), "{told}");
    let home = Path::new(env!("CARGO_TARGET_TMPDIR")).join("android-push");
    let held: Value =
        serde_json::from_slice(&std::fs::read(home.join(".local/share/p99/push.json")).unwrap())
            .unwrap();
    assert_eq!(
        held,
        json!({ "platform": "android", "token": token, "environment": "production", "name": "Pixel" })
    );
    let refused = engine
        .call(
            "pushToken",
            json!({ "token": "not a token", "environment": "fcm", "name": "Pixel" }),
        )
        .unwrap_err();
    assert_eq!(refused.kind, "Invalid");
}

#[test]
fn reports_blocks_and_profile_deletion_go_through_the_engine() {
    let (engine, _) = engine("moderation");
    let offline = engine
        .call(
            "report",
            json!({ "space": "acme", "key": "BUG-1", "report": { "comment": null, "reason": "spam", "note": null } }),
        )
        .unwrap_err();
    assert_eq!(offline.kind, "Offline");
    assert!(engine.slow("report") && engine.slow("blocked") && engine.slow("deleteProfile"));
    engine.call("demoStart", json!({})).unwrap();
    let sent = engine
        .call(
            "report",
            json!({ "space": "juniper", "key": "BUG-12", "report": { "comment": 103, "reason": "abuse", "note": "Rude." } }),
        )
        .unwrap();
    assert_eq!(sent["report"]["comment"], 103);
    assert!(
        sent["said"].as_str().unwrap().contains("Juniper Goods"),
        "{sent}"
    );
    let open = engine
        .call("reports", json!({ "space": "juniper", "all": false }))
        .unwrap();
    assert!(open.as_array().unwrap().len() >= 2, "{open}");
    let id = sent["report"]["id"].as_i64().unwrap();
    let dismissed = engine
        .call("dismissReport", json!({ "space": "juniper", "id": id }))
        .unwrap();
    assert_eq!(dismissed["state"], "dismissed");
    let gone = engine
        .call(
            "deleteComment",
            json!({ "space": "juniper", "key": "BUG-12", "comment": 105 }),
        )
        .unwrap();
    assert_eq!(gone["comment"], 105);
    let blocked = engine
        .call("block", json!({ "username": "lena.b" }))
        .unwrap();
    assert_eq!(blocked["username"], "lena.b");
    let list = engine.call("blocked", json!({})).unwrap();
    assert_eq!(list.as_array().unwrap().len(), 1, "{list}");
    let card = engine
        .call("card", json!({ "space": "juniper", "key": "BUG-12" }))
        .unwrap();
    let lena = card["comments"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| c["id"] == 103)
        .unwrap();
    assert_eq!(lena["blocked"], true);
    engine
        .call("unblock", json!({ "username": "lena.b" }))
        .unwrap();
    assert!(
        engine
            .call("blocked", json!({}))
            .unwrap()
            .as_array()
            .unwrap()
            .is_empty()
    );
    let profile = engine.call("deleteProfile", json!({})).unwrap();
    assert_eq!(profile["sample"], true);
}
