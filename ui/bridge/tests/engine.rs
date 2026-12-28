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
    assert_eq!(settings["font"], "default");
    assert_eq!(settings["code_font"], "jetbrains-mono");
    assert_eq!(settings["go_with"], "claude");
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
    let answer = json!({ "card": { "space": "acme", "key": "BUG-1" }, "go": false, "note": "Smaller steps" });
    assert_eq!(
        engine.call("answerAsk", answer).unwrap_err().kind,
        "Offline"
    );
    let picked =
        json!({ "card": { "space": "acme", "key": "BUG-1" }, "go": true, "with": "codex" });
    assert_eq!(
        engine.call("answerAsk", picked).unwrap_err().kind,
        "Offline"
    );
    let half = json!({ "card": { "space": "acme", "key": "BUG-1" } });
    assert_eq!(engine.call("answerAsk", half).unwrap_err().kind, "Invalid");
    let unknown = engine.call("nothing", Value::Null).unwrap_err();
    assert_eq!(unknown.kind, "Invalid");
}

#[test]
fn a_go_that_did_not_arrive_is_kept_until_it_is_read() {
    let home = home("unheard");
    let file = home.join(".local/share/p99/unheard-answers.json");
    let card = json!({ "space": "acme", "key": "BUG-1" });
    let press = |go: bool| json!({ "card": card, "go": go, "talkAt": "2026-12-20T10:00:00.000Z" });
    let engine = engine_at(&home);
    assert_eq!(
        engine.call("unheardAnswers", Value::Null).unwrap(),
        json!([])
    );
    assert!(!file.exists());
    assert!(engine.call("answerAsk", press(true)).is_err());
    assert!(engine.call("answerAsk", press(false)).is_err());
    drop(engine);
    let engine = engine_at(&home);
    let left = engine.call("unheardAnswers", Value::Null).unwrap();
    assert_eq!(left, json!([press(false)]), "the last press on a card");
    let mut picked = press(true);
    picked["with"] = json!("codex");
    assert!(engine.call("answerAsk", picked.clone()).is_err());
    assert_eq!(
        engine.call("unheardAnswers", Value::Null).unwrap(),
        json!([picked]),
        "the picked agent is kept with the press"
    );
    engine.call("answerHeard", json!({ "card": card })).unwrap();
    assert_eq!(
        engine.call("unheardAnswers", Value::Null).unwrap(),
        json!([])
    );
}

#[test]
fn a_go_in_the_sample_data_is_kept_nowhere() {
    let home = home("unheard-sample");
    let engine = engine_at(&home);
    engine.call("demoStart", Value::Null).unwrap();
    let press = json!({ "card": { "space": "juniper", "key": "BUG-12" }, "go": true });
    let _ = engine.call("answerAsk", press);
    assert_eq!(
        engine.call("unheardAnswers", Value::Null).unwrap(),
        json!([])
    );
    assert!(!home.join(".local/share/p99/unheard-answers.json").exists());
}

#[test]
fn the_facade_additions_read_through_the_engine() {
    let (engine, _) = engine("more");
    let card = json!({ "space": "acme", "key": "BUG-1" });
    let more = engine.call("cardMore", card.clone()).unwrap();
    assert_eq!(more["key"], "BUG-1");
    assert!(more["links"].is_array());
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
        ("connections", json!({ "space": "acme" })),
        ("endConnection", json!({ "space": "acme", "id": 2 })),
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
fn the_window_learns_at_once_which_keys_of_a_text_are_cards_once_every_space_is_at_hand() {
    let engine = engine_at(&many_spaces("card-links"));
    let ask = json!({ "space": "acme", "written": ["BUG-1", "TASK-5", "lab/BUG-4", "UTF-8"] });
    assert!(engine.at_once("cardLinks", ask.clone(), true).is_none());
    let found = engine.call("cardLinks", ask.clone()).unwrap();
    let named: Vec<String> = found
        .as_array()
        .unwrap()
        .iter()
        .map(|n| {
            format!(
                "{} {}/{}",
                n["written"].as_str().unwrap(),
                n["space"].as_str().unwrap(),
                n["key"].as_str().unwrap()
            )
        })
        .collect();
    assert_eq!(
        named,
        [
            "BUG-1 acme/BUG-1",
            "TASK-5 lab/TSK-5",
            "lab/BUG-4 lab/BUG-4"
        ]
    );
    assert_eq!(found[0]["title"], "Checkout button does nothing");
    assert_eq!(engine.at_once("cardLinks", ask, true), Some(found));
    engine.call("demoStart", Value::Null).unwrap();
    let sample = json!({ "space": "juniper", "written": ["BUG-12", "TSK-5", "UTF-8"] });
    let sample = engine.call("cardLinks", sample).unwrap();
    assert_eq!(sample[0]["space"], "juniper", "{sample}");
    assert_eq!(sample[1]["space"], "studio", "{sample}");
    assert_eq!(sample.as_array().unwrap().len(), 2);
}

#[test]
fn the_window_reads_its_page_at_once_and_a_warm_ask_never_reads_the_disk() {
    let engine = engine_at(&many_spaces("at-once"));
    let of = |slug: &str| json!({ "space": slug, "projects": [], "kinds": [], "marks": [], "assignee": null });
    let every = json!({ "projects": [], "kinds": [], "marks": [], "assignee": null });
    assert!(engine.at_once("board", of("acme"), true).is_none());
    let board = engine.at_once("board", of("acme"), false).unwrap();
    assert_eq!(board, engine.call("board", of("acme")).unwrap());
    assert!(engine.at_once("board", of("acme"), true).is_some());
    assert!(engine.at_once("board", of("lab"), true).is_none());
    assert!(engine.at_once("boardAll", every.clone(), true).is_none());
    let all = engine.at_once("boardAll", every.clone(), false).unwrap();
    assert_eq!(all["unread"], json!([]), "{all}");
    assert!(engine.at_once("boardAll", every, true).is_some());
    assert!(
        engine
            .at_once("comment", json!({ "space": "acme" }), false)
            .is_none(),
        "a write never runs in the window's own turn"
    );
    assert!(engine.call("waitingUnread", json!({})).unwrap().is_array());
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
fn a_push_challenge_reaches_the_core_and_a_malformed_one_is_refused() {
    let (engine, _) = engine("push-proof");
    let proved = engine
        .call("pushProof", json!({ "challenge": "c".repeat(43) }))
        .unwrap();
    assert_eq!(
        proved,
        json!(false),
        "no token is held, so nothing is proved"
    );
    let refused = engine
        .call("pushProof", json!({ "challenge": "short" }))
        .unwrap_err();
    assert_eq!(refused.kind, "Invalid");
}

fn echoing_door() -> String {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            use std::io::{BufRead, BufReader, Read, Write};
            let mut reader = BufReader::new(&stream);
            let mut length = 0;
            loop {
                let mut line = String::new();
                if reader.read_line(&mut line).unwrap_or(0) == 0 || line == "\r\n" {
                    break;
                }
                if let Some(value) = line.to_ascii_lowercase().strip_prefix("content-length:") {
                    length = value.trim().parse().unwrap_or(0);
                }
            }
            let mut body = vec![0; length];
            let _ = reader.read_exact(&mut body);
            let asked: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
            let code = asked["code"].as_str().unwrap_or_default();
            let answer =
                json!({ "error": "refused", "message": format!("{code} isn't a code we know") })
                    .to_string();
            let mut out = &stream;
            let _ = write!(
                out,
                "HTTP/1.1 401 Unauthorized\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{answer}",
                answer.len()
            );
        }
    });
    base
}

fn kept_in(dir: &Path, needle: &str, found: &mut Vec<PathBuf>) {
    for entry in std::fs::read_dir(dir).unwrap().flatten() {
        let path = entry.path();
        if path.is_dir() {
            kept_in(&path, needle, found);
        } else if std::fs::read(&path)
            .unwrap_or_default()
            .windows(needle.len())
            .any(|w| w == needle.as_bytes())
        {
            found.push(path);
        }
    }
}

#[test]
fn a_refused_code_or_personal_code_is_held_nowhere_once_its_call_returns() {
    let door = echoing_door();
    unsafe { std::env::set_var("P99_DOOR", &door) };
    let (engine, heard) = engine("codes-held-nowhere");
    let refused = engine
        .call(
            "signIn",
            json!({ "email": "ada@example.com", "code": "135790" }),
        )
        .unwrap_err();
    assert!(!refused.message.contains("135790"), "{}", refused.message);
    assert!(refused.message.contains('…'), "{}", refused.message);
    let refused = engine
        .call(
            "join",
            json!({ "code": "abcd-efgh-jkmn", "totp": "246810", "address": door }),
        )
        .unwrap_err();
    assert!(
        !refused.message.contains("abcd-efgh-jkmn"),
        "{}",
        refused.message
    );
    assert!(refused.message.contains('…'), "{}", refused.message);
    let queued = engine.call("queued", json!({})).unwrap().to_string();
    let said = heard.lock().unwrap().join("\n");
    let home = Path::new(env!("CARGO_TARGET_TMPDIR")).join("codes-held-nowhere");
    for code in ["135790", "abcd-efgh-jkmn", "246810"] {
        assert!(!said.contains(code), "{code} reached an event");
        assert!(!queued.contains(code), "{code} reached the queue");
        let mut found = Vec::new();
        kept_in(&home, code, &mut found);
        assert!(found.is_empty(), "{code} is kept in {found:?}");
    }
}

type Asked = Arc<Mutex<Vec<(String, String, Value)>>>;

fn inviting_door() -> (String, Asked) {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let asked: Asked = Arc::new(Mutex::new(Vec::new()));
    let keep = Arc::clone(&asked);
    std::thread::spawn(move || {
        let mut seats = vec![("harbor", "pending"), ("lab", "pending")];
        let shown = |handle: &str| {
            json!({ "handle": handle, "slug": handle, "name": format!("The {handle} space"),
                "url": format!("https://p99.{handle}.example.net/_p99/"), "linked": true, "version": "1.8.11" })
        };
        for stream in listener.incoming().flatten() {
            use std::io::{BufRead, BufReader, Read, Write};
            let mut reader = BufReader::new(&stream);
            let mut first = String::new();
            let _ = reader.read_line(&mut first);
            let mut words = first.split_whitespace();
            let method = words.next().unwrap_or_default().to_owned();
            let path = words.next().unwrap_or_default().to_owned();
            let mut length = 0;
            let mut signed = false;
            let mut tag = String::new();
            loop {
                let mut line = String::new();
                if reader.read_line(&mut line).unwrap_or(0) == 0 || line == "\r\n" {
                    break;
                }
                let lower = line.to_ascii_lowercase();
                if let Some(value) = lower.strip_prefix("content-length:") {
                    length = value.trim().parse().unwrap_or(0);
                }
                signed |= lower.starts_with("authorization: bearer ");
                if lower.starts_with("if-none-match:") {
                    tag = line["if-none-match:".len()..].trim().to_owned();
                }
            }
            let mut body = vec![0; length];
            let _ = reader.read_exact(&mut body);
            let given: Value = if tag.is_empty() {
                serde_json::from_slice(&body).unwrap_or(Value::Null)
            } else {
                json!({ "if-none-match": tag })
            };
            let handle = given["handle"].as_str().unwrap_or_default().to_owned();
            keep.lock()
                .unwrap()
                .push((method.clone(), path.clone(), given.clone()));
            let of = |seats: &[(&str, &str)], state: &str| -> Vec<Value> {
                seats
                    .iter()
                    .filter(|s| s.1 == state)
                    .map(|s| shown(s.0))
                    .collect()
            };
            let etag = format!(
                "\"{}\"",
                seats.iter().map(|s| &s.1[..1]).collect::<String>()
            );
            let (status, answer) = match (signed, method.as_str(), path.as_str()) {
                (false, "POST", "/id/api/code") => (
                    202,
                    if given["email"] == "late@example.net" {
                        json!({ "sent": true, "capped": true })
                    } else {
                        json!({ "sent": true })
                    },
                ),
                (false, _, _) => (
                    401,
                    json!({ "error": "refused", "message": "sign in again" }),
                ),
                (true, "GET", "/id/api/signins") => (
                    200,
                    json!({ "signins": [
                        { "id": "a".repeat(16), "device": "P99 on Linux", "at": "2026-12-01T09:00:00.000Z", "seen_at": "2026-12-24T09:00:00.000Z", "expires_at": "2027-01-20T09:00:00.000Z", "current": true },
                        { "id": "b".repeat(16), "device": null, "at": "2026-12-01T09:00:00.000Z", "seen_at": null, "expires_at": "2027-01-20T09:00:00.000Z", "current": false },
                    ] }),
                ),
                (true, "POST", "/id/api/signins/end") => (
                    200,
                    json!({ "ended": if given["others"] == true { 3 } else { 1 } }),
                ),
                (true, "GET", "/id/api/spaces") if tag == etag => (304, Value::Null),
                (true, "GET", "/id/api/spaces") => (
                    200,
                    json!({ "email": "ada@example.com", "spaces": of(&seats, "accepted"), "invites": of(&seats, "pending") }),
                ),
                (true, "POST", "/id/api/accept") | (true, "POST", "/id/api/decline") => {
                    let accept = path.ends_with("accept");
                    match seats.iter_mut().find(|s| s.0 == handle) {
                        Some(seat) if accept => {
                            seat.1 = "accepted";
                            (200, json!({ "accepted": true, "space": shown(&handle) }))
                        }
                        Some(seat) => {
                            seat.1 = "declined";
                            (200, json!({ "declined": true, "handle": handle }))
                        }
                        None => (
                            404,
                            json!({ "error": "not_found", "message": "no invitation from that space waits for you" }),
                        ),
                    }
                }
                _ => (
                    404,
                    json!({ "error": "not_found", "message": "no such route" }),
                ),
            };
            let answer = if status == 304 {
                String::new()
            } else {
                answer.to_string()
            };
            let mut out = &stream;
            let _ = write!(
                out,
                "HTTP/1.1 {status} Said\r\ncontent-type: application/json\r\netag: {etag}\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{answer}",
                answer.len()
            );
        }
    });
    (base, asked)
}

#[test]
fn a_code_request_tells_the_window_when_the_days_mail_limit_was_reached() {
    let (door, _) = inviting_door();
    unsafe { std::env::set_var("P99_DOOR", &door) };
    let (engine, _) = engine("door-capped");
    assert_eq!(
        engine
            .call("askCode", json!({ "email": "late@example.net" }))
            .unwrap(),
        json!({ "capped": true, "longer": false })
    );
    assert_eq!(
        engine
            .call("askCode", json!({ "email": "ada@example.com" }))
            .unwrap(),
        json!({ "capped": false, "longer": false })
    );
}

#[test]
fn the_window_lists_the_sign_ins_and_ends_one_or_all_others() {
    let (door, _) = inviting_door();
    unsafe { std::env::set_var("P99_DOOR", &door) };
    let (engine, _) = engine("door-signins");
    let listed = engine.call("signIns", json!({})).unwrap();
    assert_eq!(listed.as_array().unwrap().len(), 2);
    assert_eq!(listed[0]["current"], true);
    assert_eq!(listed[1]["device"], Value::Null);
    let one = engine.call("endSignIn", json!({ "id": "b".repeat(16) }));
    assert_eq!(one.unwrap(), json!(1));
    assert_eq!(engine.call("endSignIn", json!({})).unwrap(), json!(3));
}

#[test]
fn a_read_nobody_asked_for_sends_the_lists_tag_and_a_read_she_asked_for_never_does() {
    let (door, asked) = inviting_door();
    unsafe { std::env::set_var("P99_DOOR", &door) };
    let (engine, _) = engine("door-calm");
    let first = engine.call("doorSpaces", json!({})).unwrap();
    assert_eq!(first["invites"].as_array().unwrap().len(), 2);
    let calm = engine.call("doorSpaces", json!({ "calm": true })).unwrap();
    assert_eq!(calm, first, "a 304 gives the list that was kept");
    engine
        .call("acceptInvite", json!({ "handle": "harbor" }))
        .unwrap();
    let moved = engine.call("doorSpaces", json!({ "calm": true })).unwrap();
    assert_eq!(moved["invites"].as_array().unwrap().len(), 1);
    assert_eq!(moved["spaces"][0]["slug"], "harbor");
    let asked_for = engine.call("doorSpaces", json!({})).unwrap();
    assert_eq!(asked_for, moved);
    let asked = asked.lock().unwrap();
    let tags: Vec<&Value> = asked
        .iter()
        .filter(|(m, p, _)| m == "GET" && p == "/id/api/spaces")
        .map(|(_, _, given)| given)
        .collect();
    assert_eq!(
        tags,
        [
            &Value::Null,
            &json!({ "if-none-match": "\"pp\"" }),
            &json!({ "if-none-match": "\"pp\"" }),
            &Value::Null,
        ]
    );
}

#[test]
fn the_door_list_carries_invitations_apart_and_accept_and_decline_reach_the_door() {
    let (door, asked) = inviting_door();
    unsafe { std::env::set_var("P99_DOOR", &door) };
    let (engine, _) = engine("door-invites");
    let first = engine.call("doorSpaces", json!({})).unwrap();
    assert_eq!(first["spaces"], json!([]));
    assert_eq!(
        first["invites"],
        json!([
            { "handle": "harbor", "name": "The harbor space", "address": "https://p99.harbor.example.net/_p99/" },
            { "handle": "lab", "name": "The lab space", "address": "https://p99.lab.example.net/_p99/" }
        ])
    );
    let accepted = engine
        .call("acceptInvite", json!({ "handle": "harbor" }))
        .unwrap();
    assert_eq!(
        accepted,
        json!({ "slug": "harbor", "name": "The harbor space", "address": "https://p99.harbor.example.net/_p99/", "joined": false, "handle": "harbor", "linked": true }),
        "an accepted space is listed; joining it still takes its code"
    );
    assert_eq!(
        engine
            .call("declineInvite", json!({ "handle": "lab" }))
            .unwrap(),
        Value::Null
    );
    let after = engine.call("doorSpaces", json!({})).unwrap();
    assert_eq!(after["invites"], json!([]));
    assert_eq!(after["spaces"].as_array().unwrap().len(), 1);
    assert_eq!(after["spaces"][0]["slug"], "harbor");
    assert_eq!(
        (&after["spaces"][0]["handle"], &after["spaces"][0]["linked"]),
        (&json!("harbor"), &json!(true)),
        "an accepted self-linked space says so, with the handle a leave takes"
    );
    let refused = engine
        .call("acceptInvite", json!({ "handle": "nobody" }))
        .unwrap_err();
    assert_eq!(refused.kind, "Refused");
    let asked = asked.lock().unwrap();
    let calls: Vec<(&str, &str, &Value)> = asked
        .iter()
        .map(|(m, p, b)| (m.as_str(), p.as_str(), b))
        .collect();
    assert_eq!(
        calls,
        [
            ("GET", "/id/api/spaces", &Value::Null),
            ("POST", "/id/api/renew", &json!({})),
            ("POST", "/id/api/accept", &json!({ "handle": "harbor" })),
            ("POST", "/id/api/decline", &json!({ "handle": "lab" })),
            ("GET", "/id/api/spaces", &Value::Null),
            ("POST", "/id/api/accept", &json!({ "handle": "nobody" })),
        ]
    );
    let spaces = engine.call("spaces", json!({})).unwrap();
    assert!(
        spaces
            .as_array()
            .unwrap()
            .iter()
            .all(|s| s["slug"] != "harbor"),
        "nothing joins by itself"
    );
    drop(asked);
    assert_eq!(
        engine
            .call("declineInvite", json!({ "handle": "harbor" }))
            .unwrap(),
        Value::Null,
        "an accepted space leaves the list the same way"
    );
    assert_eq!(
        engine
            .call("forgetSpace", json!({ "slug": "harbor" }))
            .unwrap(),
        json!(false),
        "a space this device never joined has nothing to remove"
    );
    let left = engine.call("doorSpaces", json!({})).unwrap();
    assert_eq!(
        (&left["spaces"], &left["invites"]),
        (&json!([]), &json!([]))
    );
}

#[test]
fn forgetting_a_space_this_device_only_joined_removes_it_and_its_kept_copy() {
    let home = many_spaces("forget");
    let engine = engine_at(&home);
    assert_eq!(
        engine
            .call("forgetSpace", json!({ "slug": "lab" }))
            .unwrap(),
        json!(true)
    );
    let spaces = engine.call("spaces", json!({})).unwrap();
    let slugs: Vec<&str> = spaces
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|s| s["slug"].as_str())
        .collect();
    assert_eq!(slugs, ["acme", "attic"]);
    let config = std::fs::read_to_string(home.join(".config/p99/config.toml")).unwrap();
    assert!(!config.contains("[spaces.lab]"), "{config}");
    assert!(config.contains("[spaces.acme]") && config.contains("[spaces.attic]"));
    let gone = engine
        .call(
            "board",
            json!({ "space": "lab", "projects": [], "kinds": [], "marks": [], "assignee": null }),
        )
        .unwrap_err();
    assert_eq!(gone.kind, "NoSpace", "{}", gone.message);
    let waiting = engine.call("waiting", json!({})).unwrap();
    assert!(
        waiting
            .as_array()
            .unwrap()
            .iter()
            .all(|w| w["card"]["space"] != "lab"),
        "{waiting}"
    );
    assert_eq!(
        engine
            .call("forgetSpace", json!({ "slug": "lab" }))
            .unwrap(),
        json!(false)
    );
}

#[test]
fn a_link_is_made_local_by_the_library_and_two_entries_that_share_a_handle_open_by_the_links_address()
 {
    let home = Path::new(env!("CARGO_TARGET_TMPDIR")).join("local-link");
    let _ = std::fs::remove_dir_all(&home);
    let dir = home.join(".config/p99");
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::create_dir_all(home.join(".local/share/p99")).unwrap();
    let config = dir.join("config.toml");
    std::fs::write(
        &config,
        "default_space = \"main\"\n\n[spaces.main]\nname = \"Main\"\nurl = \"https://p99.example.com/_p99\"\nsession = \"made-up-session\"\n\n[spaces.main-2]\nname = \"Main\"\nhandle = \"main\"\nurl = \"https://p99.example.org/_p99\"\nsession = \"made-up-session\"\n",
    )
    .unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&config, std::fs::Permissions::from_mode(0o600)).unwrap();
    }
    let engine = engine_at(&home);
    for (link, local) in [
        (
            "https://p99.example.com/main/BUG-1",
            "p99://card/main/BUG-1",
        ),
        (
            "https://p99.example.org/main/BUG-1",
            "p99://card/main-2/BUG-1",
        ),
        (
            "https://p99.example.org/_p99/BUG-1",
            "p99://card/main-2/BUG-1",
        ),
        ("https://p99.example.org/main", "p99://board?space=main-2"),
        ("p99://card/main-2/BUG-1", "p99://card/main-2/BUG-1"),
        ("p99://card/main/BUG-1", "p99://card/main-2/BUG-1"),
        ("p99://card/BUG-1", "p99://card/BUG-1"),
        (
            "https://elsewhere.example.net/other/BUG-1",
            "https://elsewhere.example.net/other/BUG-1",
        ),
    ] {
        assert_eq!(engine.local_link(link), local, "{link}");
        assert_eq!(
            engine.local_link(link),
            p99_core::card_link::local_link(
                &p99_core::config::Config::load_from(&config).unwrap(),
                link
            ),
            "the engine answers what the library answers for {link}"
        );
    }
}
