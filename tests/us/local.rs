use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use serde_json::{Value, json};

use crate::desk::{Desk, Item, World};
use crate::home::{self, Home};
use crate::stub::{Reply, Req, Stub};

const AT: &str = "2026-10-02T10:00:00.000Z";

fn stop(home: &Home) {
    home.write(&home::config(&Stub::closed()));
}

fn start(home: &Home) {
    home.write(&home::config(&home.stub.base));
}

fn outbox(home: &Home) -> Vec<Value> {
    let out = home.p99(&["queue", "--json"]);
    out.ok();
    out.json()["writes"].as_array().unwrap().clone()
}

fn listed(home: &Home) -> Vec<Value> {
    let out = home.p99(&["list", "--json"]);
    out.ok();
    out.json()["issues"].as_array().unwrap().clone()
}

fn one<'a>(issues: &'a [Value], key: &str) -> Option<&'a Value> {
    issues.iter().find(|issue| issue["key"] == key)
}

pub(crate) fn filing(req: &Req, world: &mut World, uids: &Mutex<Vec<String>>) -> Option<Reply> {
    if req.method != "POST" || req.path != "/_p99/v1/cards" {
        return None;
    }
    let body = req.json();
    let uid = body["client_uid"].as_str().unwrap_or_default().to_owned();
    let mut seen = uids.lock().unwrap();
    if !seen.contains(&uid) {
        seen.push(uid);
        let id = world.items.iter().map(|i| i.id).max().unwrap_or(0) + 1;
        let mut item = Item::new(id, body["title"].as_str().unwrap_or_default());
        item.project = body["project"].as_str().map(str::to_owned);
        world.items.push(item);
    }
    let item = world.items.last().unwrap().clone();
    Some(Reply::json(
        201,
        json!({"card": {
            "key": item.key(), "kind": "bug", "project": item.project, "status": "new", "label": "New", "lane": 1,
            "title": item.title, "reporter": {"name": "Ada Lovelace", "username": "ada.lovelace"},
            "created_at": AT, "changed_at": AT, "changed_by": null, "comments": 0, "links": [],
        }}),
    ))
}

fn filed(world: &World, title: &str) -> usize {
    world.items.iter().filter(|i| i.title == title).count()
}

#[test]
fn us_local_001_a_card_filed_offline_shows_at_once_marked_sending_and_gets_its_real_key_on_sync() {
    let uids = Arc::new(Mutex::new(Vec::new()));
    let seen = Arc::clone(&uids);
    let d = Desk::with(
        "us-local-001-filed",
        World::new(vec![Item::new(1, "First card")]),
        move |req, world| filing(req, world, &seen),
    );
    d.home.p99(&["sync"]).ok();
    stop(&d.home);
    let out = d.home.p99(&[
        "card",
        "new",
        "--project",
        "Shop",
        "--title",
        "Filed on the train",
        "--json",
    ]);
    out.ok();
    let said = out.json();
    assert_eq!(said["queued"], true, "{said}");
    assert_eq!(said["write"]["key"], "~1");
    let issues = listed(&d.home);
    let waiting = one(&issues, "~1").unwrap_or_else(|| panic!("{issues:?}"));
    assert_eq!(waiting["title"], "Filed on the train");
    assert_eq!(waiting["sending"], true);
    let text = d.home.p99(&["list"]);
    text.ok();
    assert!(
        text.stdout
            .lines()
            .any(|line| line.contains("~1") && line.ends_with("(sending)")),
        "{}",
        text.stdout
    );
    let out = d.home.p99(&[
        "card",
        "comment",
        "~1",
        "Written on the train too.",
        "--json",
    ]);
    out.ok();
    let said = out.json();
    assert_eq!(said["queued"], true, "{said}");
    assert_eq!(said["write"]["key"], "~1", "{said}");
    start(&d.home);
    let out = d.home.p99(&["sync"]);
    out.ok();
    assert!(
        out.stdout.contains("main: the card filed as ~1 is BUG-2\n"),
        "{}",
        out.stdout
    );
    assert!(outbox(&d.home).is_empty());
    let issues = listed(&d.home);
    assert!(one(&issues, "~1").is_none(), "{issues:?}");
    let real = one(&issues, "BUG-2").unwrap_or_else(|| panic!("{issues:?}"));
    assert_eq!(real["title"], "Filed on the train");
    assert!(real.get("sending").is_none(), "{real}");
    d.home
        .p99(&["card", "comment", "~1", "Now it has a key."])
        .ok();
    let comments = d.calls("POST", "/_p99/v1/cards/BUG-2/comments");
    assert_eq!(
        comments.len(),
        2,
        "the waiting comment and the old key both reach the real card"
    );
    assert_eq!(comments[0].json()["body"], "Written on the train too.");
    assert_eq!(d.world(|w| filed(w, "Filed on the train")), 1);
}

#[test]
fn us_local_001_writes_on_a_card_filed_offline_follow_it_to_its_real_key() {
    let uids = Arc::new(Mutex::new(Vec::new()));
    let seen = Arc::clone(&uids);
    let d = Desk::with(
        "us-local-001-follow",
        World::new(vec![Item::new(1, "First card")]),
        move |req, world| filing(req, world, &seen),
    );
    d.home.p99(&["sync"]).ok();
    stop(&d.home);
    d.home
        .p99(&[
            "card",
            "new",
            "--project",
            "Shop",
            "--title",
            "Filed on the train",
        ])
        .ok();
    for args in [
        &["card", "comment", "~1", "Steps inside."][..],
        &["card", "move", "~1", "--to", "planned"],
        &["mark", "~1", "check", "--note", "lgtm"],
        &["assign", "~1", "grace.hopper"],
    ] {
        let out = d.home.p99(args);
        assert_eq!(out.code, Some(0), "{args:?}: {}", out.stderr);
        assert!(
            out.stdout.starts_with("queued, not sent yet: "),
            "{args:?}: {}",
            out.stdout
        );
    }
    let waiting = outbox(&d.home);
    let keys: Vec<&str> = waiting.iter().filter_map(|w| w["key"].as_str()).collect();
    assert_eq!(keys, ["~1"; 5]);
    let kinds: Vec<&str> = waiting.iter().filter_map(|w| w["kind"].as_str()).collect();
    assert_eq!(kinds, ["new", "comment", "move", "mark", "assign"]);
    let issues = listed(&d.home);
    let shown = one(&issues, "~1").unwrap_or_else(|| panic!("{issues:?}"));
    assert_eq!(shown["label"], "Planned", "{shown}");
    assert_eq!(shown["mark"], "check", "{shown}");
    assert_eq!(shown["sending"], true, "{shown}");

    start(&d.home);
    let out = d.home.p99(&["sync"]);
    out.ok();
    assert!(
        out.stdout.contains("main: the card filed as ~1 is BUG-2\n"),
        "{}",
        out.stdout
    );
    assert!(outbox(&d.home).is_empty());
    assert_eq!(d.calls("POST", "/_p99/v1/cards/BUG-2/comments").len(), 1);
    let moves = d.moves();
    assert_eq!(moves.len(), 1, "{moves:?}");
    assert_eq!(moves[0]["key"], "2", "{moves:?}");
    assert_eq!(d.calls("PATCH", "/_p99/v1/issues/2").len(), 2);
    let card = d.world(|w| w.get(2));
    assert_eq!(card.label, "Planned");
    assert_eq!(card.mark.as_deref(), Some("check"));
    assert_eq!(card.assignee.as_deref(), Some("grace.hopper"));
    let issues = listed(&d.home);
    assert!(one(&issues, "~1").is_none(), "{issues:?}");
    assert_eq!(one(&issues, "BUG-2").unwrap()["label"], "Planned");
}

#[test]
fn us_local_001_a_due_day_set_offline_shows_at_once_and_lands_on_sync() {
    let d = Desk::new("us-local-001-due", vec![Item::new(1, "First card")]);
    d.home.p99(&["sync"]).ok();
    stop(&d.home);
    let thursday = [("P99_NOW", "1798113600")];
    let out = d
        .home
        .p99_env(&["edit", "BUG-1", "--due", "2026-12-31"], &thursday);
    out.ok();
    assert!(
        out.stdout
            .starts_with("queued, not sent yet: 1  main  BUG-1  due 2026-12-31"),
        "{}",
        out.stdout
    );
    for (word, day) in [("tomorrow", "2026-12-25"), ("mon", "2026-12-28")] {
        let out = d
            .home
            .p99_env(&["edit", "BUG-1", "--due", word, "--json"], &thursday);
        out.ok();
        let said = out.json();
        assert_eq!(said["queued"], true, "{said}");
        assert_eq!(said["write"]["kind"], "due", "{said}");
        assert_eq!(said["write"]["due"], day, "{word}: {said}");
    }
    let issues = listed(&d.home);
    let shown = one(&issues, "BUG-1").unwrap();
    assert_eq!(shown["due"], "2026-12-28", "{shown}");
    assert_eq!(shown["sending"], true, "{shown}");

    start(&d.home);
    d.home.p99(&["sync"]).ok();
    let dues: Vec<Value> = d
        .calls("PATCH", "/_p99/v1/issues/1")
        .iter()
        .map(|req| req.json()["due"].clone())
        .collect();
    assert_eq!(
        dues,
        [
            json!("2026-12-31"),
            json!("2026-12-25"),
            json!("2026-12-28")
        ]
    );
    assert!(outbox(&d.home).is_empty());
}

#[test]
fn us_local_001_a_write_sent_twice_lands_once() {
    let uids = Arc::new(Mutex::new(Vec::new()));
    let seen = Arc::clone(&uids);
    let dropped = AtomicBool::new(false);
    let d = Desk::with(
        "us-local-001-twice",
        World::new(vec![Item::new(1, "First card")]),
        move |req, world| {
            let answer = filing(req, world, &seen);
            if answer.is_some() && !dropped.swap(true, Ordering::SeqCst) {
                return Some(Reply::Drop);
            }
            answer
        },
    );
    d.home.p99(&["sync"]).ok();
    let out = d.home.p99(&[
        "card",
        "new",
        "--project",
        "Shop",
        "--title",
        "Only once",
        "--json",
    ]);
    out.ok();
    assert_eq!(out.json()["queued"], true, "{}", out.stdout);
    assert_eq!(d.world(|w| filed(w, "Only once")), 1);
    let out = d.home.p99(&["sync"]);
    out.ok();
    assert!(
        out.stdout.contains("the card filed as ~1 is BUG-2"),
        "{}",
        out.stdout
    );
    let posts = d.calls("POST", "/_p99/v1/cards");
    assert_eq!(posts.len(), 2);
    assert_eq!(posts[0].json()["client_uid"], posts[1].json()["client_uid"]);
    assert_eq!(d.world(|w| filed(w, "Only once")), 1);
    assert!(outbox(&d.home).is_empty());
    d.home.p99(&["sync"]).ok();
    assert_eq!(d.calls("POST", "/_p99/v1/cards").len(), 2);
}

#[test]
fn us_local_001_a_text_edit_that_clashes_keeps_both_texts_in_the_cards_history_and_says_so() {
    let events: Arc<Mutex<Vec<Value>>> = Arc::new(Mutex::new(Vec::new()));
    let told = Arc::clone(&events);
    let d = Desk::with(
        "us-local-001-clash",
        World::new(vec![Item::new(1, "First card")]),
        move |req, world| {
            if req.method == "GET" && req.path == "/_p99/v1/issues/1" {
                return Some(Reply::ok(json!({
                    "issue": world.get(1).issue(),
                    "comments": [],
                    "attachments": [],
                    "events": *told.lock().unwrap(),
                })));
            }
            None
        },
    );
    let titles = |d: &Desk| -> Vec<Value> {
        d.calls("PATCH", "/_p99/v1/issues/1")
            .iter()
            .map(|r| r.json()["title"].clone())
            .collect()
    };
    d.home.p99(&["sync"]).ok();
    stop(&d.home);
    d.home
        .p99(&["edit", "BUG-1", "--title", "Mine, offline"])
        .ok();
    let issues = listed(&d.home);
    assert_eq!(one(&issues, "BUG-1").unwrap()["title"], "Mine, offline");
    assert_eq!(one(&issues, "BUG-1").unwrap()["sending"], true);
    d.world(|w| w.item("1").unwrap().title = "Theirs, later".to_owned());
    *events.lock().unwrap() = vec![json!({"kind": "title", "at": "2099-01-01T00:00:00.000Z"})];
    start(&d.home);
    let out = d.home.p99(&["sync"]);
    out.ok();
    assert!(
        out.stdout.contains(
            "main: BUG-1's title changed after yours; the newer one stays and yours is in its history\n"
        ),
        "{}",
        out.stdout
    );
    assert_eq!(
        titles(&d),
        [json!("Mine, offline"), json!("Theirs, later")],
        "both texts reach the card's history"
    );
    assert_eq!(d.world(|w| w.get(1).title), "Theirs, later");
    stop(&d.home);
    d.home
        .p99(&["edit", "BUG-1", "--title", "Mine, newer"])
        .ok();
    d.world(|w| w.item("1").unwrap().title = "Theirs, earlier".to_owned());
    *events.lock().unwrap() = vec![json!({"kind": "title", "at": "2000-01-01T00:00:00.000Z"})];
    start(&d.home);
    let out = d.home.p99(&["sync"]);
    out.ok();
    assert!(
        out.stdout.contains(
            "main: BUG-1's title changed meanwhile; yours is newer and replaced it, and both are in its history\n"
        ),
        "{}",
        out.stdout
    );
    assert_eq!(titles(&d).len(), 3);
    assert_eq!(d.world(|w| w.get(1).title), "Mine, newer");
    assert!(outbox(&d.home).is_empty());
}

#[test]
fn us_local_001_a_clashing_edit_whose_answer_was_lost_lands_once() {
    let dropped = AtomicBool::new(false);
    let d = Desk::with(
        "us-local-001-clash-lost",
        World::new(vec![Item::new(1, "First card")]),
        move |req, world| {
            if req.method == "PATCH" && req.path == "/_p99/v1/issues/1" {
                let to = req.json()["title"].as_str().unwrap_or_default().to_owned();
                let item = world.item("1").unwrap();
                item.events.push(json!({
                    "kind": "title", "at": "2099-01-01T00:00:01.000Z",
                    "detail": {"from": item.title, "to": to},
                }));
                item.title = to;
                if item.title == "Theirs, later" && !dropped.swap(true, Ordering::SeqCst) {
                    return Some(Reply::Drop);
                }
            }
            None
        },
    );
    d.home.p99(&["sync"]).ok();
    stop(&d.home);
    d.home
        .p99(&["edit", "BUG-1", "--title", "Mine, offline"])
        .ok();
    d.world(|w| {
        let item = w.item("1").unwrap();
        item.title = "Theirs, later".to_owned();
        item.events = vec![json!({"kind": "title", "at": "2099-01-01T00:00:00.000Z"})];
    });
    start(&d.home);
    d.home.p99(&["sync"]);
    assert_eq!(d.calls("PATCH", "/_p99/v1/issues/1").len(), 2);
    assert_eq!(outbox(&d.home).len(), 1, "the lost answer keeps the edit");
    let out = d.home.p99(&["sync"]);
    out.ok();
    assert!(
        out.stdout.contains(
            "main: BUG-1's title changed after yours; the newer one stays and yours is in its history\n"
        ),
        "{}",
        out.stdout
    );
    assert_eq!(
        d.calls("PATCH", "/_p99/v1/issues/1").len(),
        2,
        "the edit already on the card isn't sent again"
    );
    assert_eq!(d.world(|w| w.get(1).title), "Theirs, later");
    assert!(outbox(&d.home).is_empty());
}

#[test]
fn us_local_001_a_mark_made_offline_shows_at_once_and_lands_on_sync() {
    let d = Desk::new(
        "us-local-001-mark",
        vec![Item::new(1, "First card"), Item::new(2, "Second card")],
    );
    d.home.p99(&["sync"]).ok();
    stop(&d.home);
    let out = d.home.p99(&["mark", "BUG-2", "check", "--note", "lgtm"]);
    out.ok();
    assert!(
        out.stdout
            .starts_with("queued, not sent yet: 1  main  BUG-2  mark ✓"),
        "{}",
        out.stdout
    );
    let issues = listed(&d.home);
    assert_eq!(one(&issues, "BUG-2").unwrap()["mark"], "check");
    assert_eq!(one(&issues, "BUG-2").unwrap()["sending"], true);
    assert_eq!(d.world(|w| w.get(2).mark.clone()), None);
    start(&d.home);
    d.home.p99(&["sync"]).ok();
    let patches = d.calls("PATCH", "/_p99/v1/issues/2");
    assert_eq!(patches.len(), 1);
    assert_eq!(patches[0].json()["mark"], "check");
    assert_eq!(patches[0].json()["note"], "lgtm");
    assert_eq!(d.world(|w| w.get(2).mark.clone()), Some("check".to_owned()));
    assert!(outbox(&d.home).is_empty());
}

fn worked_offline(req: &Req, world: &mut World, uids: &Mutex<Vec<String>>) -> Option<Reply> {
    if let Some(filed) = filing(req, world, uids) {
        return Some(filed);
    }
    let rest = req.path.strip_prefix("/_p99/v1/").unwrap_or_default();
    let parts: Vec<&str> = rest.split('/').collect();
    match (req.method.as_str(), parts.as_slice()) {
        ("GET", ["files", "77"]) => Some(Reply::Answer {
            status: 200,
            headers: vec![
                ("content-type".to_owned(), "text/plain".to_owned()),
                (
                    "content-disposition".to_owned(),
                    "attachment; filename=\"seen.txt\"".to_owned(),
                ),
            ],
            body: b"seen before".to_vec(),
        }),
        ("PUT", ["issues", n, "attachments", uid]) => Some(Reply::json(
            201,
            json!({"id": 100 + world.comments.len() as i64 + n.parse::<i64>().unwrap_or(0),
                "client_uid": uid, "role": "file", "name": req.param("name"),
                "type": "text/plain", "bytes": req.body.len()}),
        )),
        ("POST", ["cards", key, "comments"]) => {
            let body = req.json();
            world.comments.push(body.clone());
            Some(Reply::json(
                201,
                json!({"key": key, "comment": {
                    "id": 40 + world.comments.len() as i64,
                    "author": {"name": "Ada Lovelace", "username": "ada.lovelace"},
                    "body": body["body"], "internal": false, "created_at": AT,
                }}),
            ))
        }
        ("GET", ["issues", "1"]) => {
            let comments: Vec<Value> = world
                .comments
                .iter()
                .enumerate()
                .map(|(at, c)| {
                    json!({"id": 41 + at as i64, "client_uid": c["client_uid"], "body": c["body"],
                        "author": {"name": "Ada Lovelace"}, "created_at": AT})
                })
                .collect();
            Some(Reply::ok(json!({
                "issue": world.get(1).issue(),
                "comments": comments,
                "attachments": [],
                "events": [],
            })))
        }
        _ => None,
    }
}

#[test]
fn us_local_002_a_session_of_writes_and_reads_with_the_network_cut_all_syncs_once_it_is_back() {
    let uids = Arc::new(Mutex::new(Vec::new()));
    let seen = Arc::clone(&uids);
    let d = Desk::with(
        "us-local-002-session",
        World::new(vec![
            Item::new(1, "First card"),
            Item::new(2, "Second card"),
        ]),
        move |req, world| worked_offline(req, world, &seen),
    );
    let dir = d.home.dir.clone();
    std::fs::write(dir.join("notes.txt"), "the steps").unwrap();
    std::fs::write(dir.join("log.txt"), "the log").unwrap();
    d.home.p99(&["sync"]).ok();
    d.home.p99(&["show", "BUG-1"]).ok();
    d.home.p99(&["download", "77", "-o", "first.txt"]).ok();
    stop(&d.home);

    let out = d.home.p99(&[
        "card",
        "new",
        "--project",
        "Shop",
        "--title",
        "Filed offline",
        "--attach",
        "notes.txt",
        "--json",
    ]);
    out.ok();
    let said = out.json();
    assert_eq!(said["queued"], true, "{said}");
    assert_eq!(said["attachments"][0]["kind"], "attach", "{said}");
    assert_eq!(said["attachments"][0]["key"], "~1", "{said}");
    let out = d.home.p99(&[
        "card",
        "comment",
        "BUG-1",
        "See the log.",
        "--attach",
        "log.txt",
    ]);
    out.ok();
    assert!(
        out.stdout
            .contains("queued, not sent yet: 4  main  BUG-1  attach log.txt\n"),
        "{}",
        out.stdout
    );
    for args in [
        &["card", "move", "BUG-2", "--to", "planned"][..],
        &["mark", "BUG-2", "check", "--note", "lgtm"],
        &["assign", "BUG-1", "grace.hopper"],
        &["edit", "BUG-1", "--title", "Renamed offline"],
    ] {
        let out = d.home.p99(args);
        assert_eq!(out.code, Some(0), "{args:?}: {}", out.stderr);
        assert!(
            out.stdout.starts_with("queued, not sent yet: "),
            "{args:?}: {}",
            out.stdout
        );
    }

    let found = d.home.p99(&["list", "--query", "Second", "--json"]);
    found.ok();
    let issues = found.json()["issues"].as_array().unwrap().clone();
    let keys: Vec<&str> = issues.iter().filter_map(|i| i["key"].as_str()).collect();
    assert_eq!(keys, ["BUG-2"]);
    d.home.p99(&["show", "BUG-1"]).ok();
    d.home.p99(&["board"]).ok();
    let card = d.home.p99(&["card", "show", "BUG-1", "--json"]);
    card.ok();
    assert_eq!(card.json()["card"]["key"], "BUG-1");
    assert_eq!(
        card.json()["card"]["title"],
        "Renamed offline",
        "{}",
        card.stdout
    );
    let later = (std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_secs()
        + 120)
        .to_string();
    let card = d
        .home
        .p99_env(&["card", "show", "BUG-1", "--json"], &[("P99_NOW", &later)]);
    card.ok();
    assert!(card.json()["as_of"].is_string(), "{}", card.stdout);
    assert!(
        card.stderr
            .contains("is out of reach; this is P99's copy as of "),
        "{}",
        card.stderr
    );
    let cards = d.home.p99(&["cards", "--json"]);
    cards.ok();
    assert!(cards.json()["as_of"].is_string(), "{}", cards.stdout);
    assert!(
        cards.json()["cards"]
            .as_array()
            .unwrap()
            .iter()
            .any(|c| c["key"] == "BUG-1" && c["title"] == "Renamed offline"),
        "{}",
        cards.stdout
    );
    let again = d.home.p99(&["download", "77", "-o", "again.txt", "--json"]);
    again.ok();
    assert_eq!(again.json()["name"], "seen.txt");
    assert_eq!(
        std::fs::read(dir.join("again.txt")).unwrap(),
        b"seen before"
    );
    let refused = d.home.p99(&["invites"]);
    assert_eq!(refused.code, Some(1));
    assert!(
        refused
            .stderr
            .ends_with("; p99 invites needs the space itself, so run it again once it answers\n"),
        "{}",
        refused.stderr
    );
    let kinds: Vec<String> = outbox(&d.home)
        .iter()
        .map(|w| w["kind"].as_str().unwrap().to_owned())
        .collect();
    assert_eq!(
        kinds,
        [
            "new", "attach", "comment", "attach", "move", "mark", "assign", "edit"
        ]
    );

    start(&d.home);
    let out = d.home.p99(&["sync"]);
    out.ok();
    assert!(
        out.stdout.contains("main: the card filed as ~1 is BUG-3\n"),
        "{}",
        out.stdout
    );
    assert!(outbox(&d.home).is_empty());
    let puts: Vec<Req> = d
        .home
        .stub
        .seen()
        .into_iter()
        .filter(|r| r.method == "PUT" && r.path.contains("/attachments/"))
        .collect();
    assert_eq!(puts.len(), 2, "each file sent once");
    assert!(puts[0].path.starts_with("/_p99/v1/issues/3/attachments/"));
    assert_eq!(puts[0].param("name"), Some("notes.txt"));
    assert_eq!(puts[0].param("comment"), None);
    assert_eq!(puts[0].body, b"the steps");
    assert!(puts[1].path.starts_with("/_p99/v1/issues/1/attachments/"));
    assert_eq!(puts[1].param("name"), Some("log.txt"));
    assert_eq!(
        puts[1].param("comment"),
        Some("41"),
        "the file goes under its comment"
    );
    assert_eq!(d.world(|w| w.get(2).mark.clone()), Some("check".to_owned()));
    assert_eq!(d.world(|w| w.get(1).title), "Renamed offline");
    assert_eq!(
        d.world(|w| w.get(1).assignee.clone()),
        Some("grace.hopper".to_owned())
    );
    assert_eq!(d.world(|w| w.get(2).label.clone()), "Planned");
    let held = dir.join("data").join("p99").join("outbox");
    assert!(
        std::fs::read_dir(&held).map_or(true, |mut files| files.next().is_none()),
        "the files that waited are gone once sent"
    );
    d.home.p99(&["sync"]).ok();
    assert_eq!(
        d.home
            .stub
            .seen()
            .iter()
            .filter(|r| r.method == "PUT")
            .count(),
        2
    );
}

const FILLED: &str = "1791972000";
const SOON: &str = "1791972030";
const LATER: &str = "1791975600";

#[derive(Default)]
struct Mirror {
    stamps: std::collections::BTreeMap<i64, String>,
    comments: std::collections::BTreeMap<i64, Vec<Value>>,
}

type Mirrored = Arc<Mutex<Mirror>>;

fn stamp_of(mirror: &Mirror, id: i64) -> String {
    mirror
        .stamps
        .get(&id)
        .cloned()
        .unwrap_or_else(|| format!("2026-10-02T10:00:{id:02}.000Z"))
}

fn mirrored(req: &Req, world: &mut World, mirror: &Mirrored) -> Option<Reply> {
    if req.method != "GET" {
        return None;
    }
    let mirror = mirror.lock().unwrap();
    if req.path == "/_p99/v1/board" {
        let mut items: Vec<&Item> = world.items.iter().collect();
        items.sort_by_key(|i| std::cmp::Reverse(i.id));
        let cards: Vec<Value> = items
            .into_iter()
            .map(|item| {
                json!({
                    "key": item.key(), "kind": "bug", "project": item.project, "status": "new",
                    "label": item.label, "lane": 1, "title": item.title,
                    "assignee": item.assignee, "mark": item.mark, "order": null,
                    "changed_at": stamp_of(&mirror, item.id), "done_at": null, "changed_by": null,
                    "created_at": format!("2026-10-01T10:00:{:02}.000Z", item.id),
                })
            })
            .collect();
        let newest = world.items.iter().map(|i| i.id).max().unwrap_or(0);
        return Some(Reply::ok(json!({
            "board": {"lanes": crate::desk::LANES
                .iter()
                .map(|(word, label, closes)| json!({"word": word, "label": label, "closes": closes}))
                .collect::<Vec<_>>()},
            "cards": cards,
            "projects": ["Shop"],
            "cursor": format!("{}|{newest}|0", mirror.stamps.values().max().map_or(AT, String::as_str)),
        })));
    }
    if let Some(key) = req.path.strip_prefix("/_p99/v1/cards/") {
        let item = world.item(key)?;
        let mut shown = item.shown(mirror.comments.get(&item.id).cloned().unwrap_or_default());
        shown["card"]["changed_at"] = json!(stamp_of(&mirror, item.id));
        return Some(Reply::ok(shown));
    }
    let key = req.path.strip_prefix("/_p99/v1/issues/")?;
    let item = world.item(key)?.clone();
    let mut issue = item.issue();
    issue["updated_at"] = json!(stamp_of(&mirror, item.id));
    let comments = mirror.comments.get(&item.id).cloned().unwrap_or_default();
    issue["comments"] = json!(comments.len());
    Some(Reply::ok(json!({
        "issue": issue,
        "comments": comments,
        "attachments": [],
        "events": [],
        "url": format!("https://p99.example.com/{}", item.key()),
    })))
}

fn mirror_desk(name: &str, items: Vec<Item>) -> (Desk, Mirrored) {
    let mirror: Mirrored = Arc::default();
    let held = Arc::clone(&mirror);
    let mut world = World::new(items);
    world.people = Some(vec![
        json!({"username": "ada.lovelace", "name": "Ada Lovelace", "role": "owner"}),
        json!({"username": "grace.hopper", "name": "Grace Hopper", "role": "editor", "projects": ["Shop"]}),
    ]);
    let d = Desk::with(name, world, move |req, world| mirrored(req, world, &held));
    (d, mirror)
}

fn said_on(mirror: &Mirrored, id: i64, at: &str, body: &str) {
    let mut mirror = mirror.lock().unwrap();
    mirror.stamps.insert(id, at.to_owned());
    let n = mirror.comments.values().map(Vec::len).sum::<usize>() as i64 + 1;
    mirror.comments.entry(id).or_default().push(json!({
        "id": n,
        "author": {"name": "Grace Hopper", "email": "grace@example.com"},
        "body": body,
        "internal": false,
        "created_at": at,
    }));
}

fn at(home: &Home, args: &[&str], now: &str) -> crate::home::Out {
    let out = home.p99_env(args, &[("P99_NOW", now)]);
    out.ok();
    out
}

fn db(home: &Home) -> rusqlite::Connection {
    rusqlite::Connection::open(home.dir.join("data").join("p99").join("p99.db")).unwrap()
}

fn rows(home: &Home, table: &str) -> i64 {
    db(home)
        .query_row(
            &format!("SELECT count(*) FROM {table} WHERE space = 'main'"),
            [],
            |r| r.get(0),
        )
        .unwrap()
}

fn asked(d: &Desk, since: usize) -> Vec<String> {
    d.home.stub.seen()[since..]
        .iter()
        .filter(|r| r.path.starts_with("/_p99/"))
        .map(|r| format!("{} {}", r.method, r.path))
        .collect()
}

fn keys(out: &crate::home::Out, field: &str) -> Vec<String> {
    out.json()[field]
        .as_array()
        .unwrap()
        .iter()
        .map(|i| i["key"].as_str().unwrap().to_owned())
        .collect()
}

#[test]
fn us_local_003_a_fresh_copy_fills_with_the_board_people_and_search_words() {
    let (d, _) = mirror_desk(
        "us-local-003-fills",
        vec![
            Item::new(1, "Café total stays at zero"),
            Item::new(2, "Footer link"),
        ],
    );
    let out = at(&d.home, &["sync", "--json"], FILLED);
    let synced = &out.json()["spaces"][0];
    assert_eq!(synced["read"], true, "{synced}");
    assert_eq!(synced["cards"], 2);
    assert_eq!(rows(&d.home, "cards"), 2);
    assert_eq!(rows(&d.home, "search"), 2);
    assert_eq!(rows(&d.home, "people"), 2);
    assert_eq!(rows(&d.home, "projects"), 1);
    let before = d.home.stub.seen().len();
    let listed = at(&d.home, &["list", "--json"], SOON);
    assert_eq!(keys(&listed, "issues"), ["BUG-2", "BUG-1"]);
    let people = at(&d.home, &["people", "--json"], SOON);
    let people = people.json();
    let named: Vec<(&str, &str)> = people["people"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| (p["username"].as_str().unwrap(), p["role"].as_str().unwrap()))
        .collect();
    assert_eq!(
        named,
        [("ada.lovelace", "Owner"), ("grace.hopper", "Editor")]
    );
    assert!(
        asked(&d, before).is_empty(),
        "a fresh copy answers without the network: {:?}",
        asked(&d, before)
    );
}

#[test]
fn us_local_003_reads_work_with_the_network_off() {
    let (d, mirror) = mirror_desk(
        "us-local-003-offline",
        vec![
            Item::new(1, "Coupon empties the cart"),
            Item::new(2, "Footer link"),
        ],
    );
    said_on(
        &mirror,
        1,
        "2026-10-02T11:00:00.000Z",
        "Seen on the phone too.",
    );
    at(&d.home, &["sync"], FILLED);
    at(&d.home, &["show", "BUG-1"], FILLED);
    let before = d.home.stub.seen().len();
    for args in [
        &["list", "--json"][..],
        &["list", "--json", "-q", "coupon"],
        &["board", "--json"],
        &["people", "--json"],
    ] {
        at(&d.home, args, SOON);
    }
    assert!(
        asked(&d, before).is_empty(),
        "every read answers from the copy: {:?}",
        asked(&d, before)
    );
    stop(&d.home);
    let list = at(&d.home, &["list", "--json"], LATER);
    assert_eq!(keys(&list, "issues"), ["BUG-1", "BUG-2"]);
    assert_eq!(list.json()["as_of"]["main"], "2026-10-14T10:00:00Z");
    let shown = at(&d.home, &["show", "BUG-1", "--json"], LATER);
    assert_eq!(
        shown.json()["comments"][0]["body"],
        "Seen on the phone too."
    );
    assert_eq!(shown.json()["as_of"], "2026-10-14T10:00:00Z");
    let card = at(&d.home, &["card", "show", "BUG-1", "--json"], LATER);
    assert_eq!(card.json()["comments"][0]["body"], "Seen on the phone too.");
    assert_eq!(card.json()["card"]["reporter"]["name"], "Grace Hopper");
    assert_eq!(card.json()["as_of"], "2026-10-14T10:00:00Z");
    let people = d.home.p99_env(&["people"], &[("P99_NOW", LATER)]);
    people.ok();
    assert!(
        people
            .stdout
            .contains("main  @grace.hopper  Grace Hopper  Editor  Shop"),
        "{}",
        people.stdout
    );
    assert_eq!(
        people.stderr,
        "Acme Co is out of reach; this is P99's copy as of 2026-10-14 10:00\n"
    );
    let board = at(&d.home, &["board", "--json"], LATER);
    assert_eq!(board.json()["cards"].as_array().unwrap().len(), 2);
}

#[test]
fn us_local_003_a_change_on_the_server_arrives_in_the_copy_within_a_sync() {
    let (d, mirror) = mirror_desk(
        "us-local-003-arrives",
        vec![
            Item::new(1, "Coupon empties the cart"),
            Item::new(2, "Footer link"),
            Item::new(4, "Quiet card"),
        ],
    );
    at(&d.home, &["sync"], FILLED);
    at(&d.home, &["show", "BUG-1"], FILLED);
    said_on(&mirror, 1, "2026-10-02T12:00:00.000Z", "Fixed on staging.");
    said_on(
        &mirror,
        2,
        "2026-10-02T12:01:00.000Z",
        "The link goes to the old blog.",
    );
    d.world(|w| w.items.push(Item::new(5, "Filed on the web board")));
    said_on(&mirror, 5, "2026-10-02T12:02:00.000Z", "Filed with a note.");
    let before = d.home.stub.seen().len();
    let out = at(&d.home, &["sync", "--json"], FILLED);
    assert_eq!(out.json()["spaces"][0]["threads"], 3, "{}", out.stdout);
    let mut read: Vec<String> = asked(&d, before)
        .into_iter()
        .filter(|r| r.starts_with("GET /_p99/v1/issues/"))
        .collect();
    read.sort();
    assert_eq!(
        read,
        [
            "GET /_p99/v1/issues/BUG-1",
            "GET /_p99/v1/issues/BUG-2",
            "GET /_p99/v1/issues/BUG-5"
        ],
        "only the cards that changed are read again"
    );
    stop(&d.home);
    for (key, said) in [
        ("BUG-1", "Fixed on staging."),
        ("BUG-2", "The link goes to the old blog."),
        ("BUG-5", "Filed with a note."),
    ] {
        let shown = at(&d.home, &["show", key, "--json"], LATER);
        let shown = shown.json();
        let bodies: Vec<&str> = shown["comments"]
            .as_array()
            .unwrap()
            .iter()
            .map(|c| c["body"].as_str().unwrap())
            .collect();
        assert!(bodies.contains(&said), "{key}: {bodies:?}");
    }
    let listed = at(&d.home, &["list", "--json"], LATER);
    assert!(keys(&listed, "issues").contains(&"BUG-5".to_owned()));
}

#[test]
fn us_local_003_a_comment_made_on_the_web_within_a_minute_of_a_read_shows_at_once() {
    let (d, mirror) = mirror_desk(
        "us-local-003-web-comment",
        vec![Item::new(1, "Coupon empties the cart")],
    );
    at(&d.home, &["sync"], FILLED);
    let first = at(&d.home, &["show", "BUG-1", "--json"], FILLED);
    assert_eq!(first.json()["comments"], json!([]), "{}", first.stdout);
    at(&d.home, &["card", "show", "BUG-1", "--json"], FILLED);
    said_on(
        &mirror,
        1,
        "2026-10-02T12:00:00.000Z",
        "Added on the web board.",
    );
    let shown = at(&d.home, &["show", "BUG-1", "--json"], SOON);
    assert_eq!(
        shown.json()["comments"][0]["body"],
        "Added on the web board.",
        "{}",
        shown.stdout
    );
    assert!(shown.json()["as_of"].is_null(), "{}", shown.stdout);
    let card = at(&d.home, &["card", "show", "BUG-1", "--json"], SOON);
    assert_eq!(
        card.json()["comments"][0]["body"],
        "Added on the web board.",
        "{}",
        card.stdout
    );
    assert!(card.json()["as_of"].is_null(), "{}", card.stdout);
    stop(&d.home);
    let offline = at(&d.home, &["show", "BUG-1", "--json"], LATER);
    assert_eq!(
        offline.json()["comments"][0]["body"],
        "Added on the web board.",
        "the newer thread is the one kept: {}",
        offline.stdout
    );
}

#[test]
fn us_local_003_search_uses_the_local_index() {
    let (d, _) = mirror_desk(
        "us-local-003-search",
        vec![
            Item::new(1, "Café total stays at zero"),
            Item::new(2, "Footer link"),
            Item::new(3, "Cafeteria menu typo"),
        ],
    );
    at(&d.home, &["sync"], FILLED);
    let before = d.home.stub.seen().len();
    let found = at(&d.home, &["list", "--json", "-q", "cafe tot"], SOON);
    assert_eq!(keys(&found, "issues"), ["BUG-1"]);
    let both = at(&d.home, &["list", "--json", "-q", "caf"], SOON);
    assert_eq!(keys(&both, "issues"), ["BUG-3", "BUG-1"]);
    assert!(
        asked(&d, before).is_empty(),
        "search never asks the space: {:?}",
        asked(&d, before)
    );
    let words: Vec<String> = db(&d.home)
        .prepare("SELECT n FROM search WHERE search MATCH 'zero' AND space = 'main'")
        .unwrap()
        .query_map([], |r| r.get::<_, i64>(0))
        .unwrap()
        .map(|n| format!("BUG-{}", n.unwrap()))
        .collect();
    assert_eq!(words, ["BUG-1"]);
    stop(&d.home);
    let offline = at(&d.home, &["list", "--json", "-q", "footer"], LATER);
    assert_eq!(keys(&offline, "issues"), ["BUG-2"]);
}

fn shared_card(req: &Req, world: &mut World, lost: &Mutex<Vec<String>>) -> Option<Reply> {
    let lose = |what: &str| super::sync::first_time(lost, what);
    match (req.method.as_str(), req.path.as_str()) {
        ("PATCH", "/_p99/v1/issues/1") => {
            let body = req.json();
            let reply = world.answer(req);
            let Some(to) = body["title"].as_str() else {
                return Some(reply);
            };
            let item = world.item("1").unwrap();
            let at = format!("2026-10-02T11:00:{:02}.000Z", item.events.len());
            item.events
                .push(json!({"kind": "title", "at": at, "detail": {"to": to}}));
            Some(if to == "Web title" && lose("put back") {
                Reply::Drop
            } else {
                reply
            })
        }
        ("POST", "/_p99/v1/move") => {
            let reply = world.answer(req);
            Some(if lose("move") { Reply::Drop } else { reply })
        }
        _ => super::sync::remember(req, world),
    }
}

#[test]
fn us_local_001_two_machines_and_the_web_writing_one_card_lose_nothing_and_land_nothing_twice() {
    let lost = Arc::new(Mutex::new(Vec::new()));
    let (first, second) = (Arc::clone(&lost), Arc::clone(&lost));
    let d = Desk::with(
        "us-local-001-machines",
        World::new(vec![Item::new(1, "First card")]),
        move |req, world| shared_card(req, world, &first),
    );
    let (world, pushed) = (Arc::clone(&d.world), Arc::clone(&d.pushed));
    let tweak: crate::desk::Tweak = Box::new(move |req, world| shared_card(req, world, &second));
    let stub = Stub::new(move |req| crate::desk::serve(&world, &tweak, &pushed, req));
    let text = home::config(&stub.base);
    let other = Home::with_config("us-local-001-machines-two", stub, &text);
    let machines = [&d.home, &other];
    for home in machines {
        home.p99(&["sync"]).ok();
        stop(home);
    }
    let write = |home: &Home, args: &[&str]| {
        super::sync::queued_env(home, args, &[("P99_NOW", super::sync::BEFORE_THE_MOVE)]);
    };
    write(&d.home, &["edit", "BUG-1", "--title", "Ada's title"]);
    write(&d.home, &["card", "comment", "BUG-1", "From the laptop."]);
    write(&d.home, &["mark", "BUG-1", "check"]);
    write(&other, &["card", "move", "BUG-1", "--to", "planned"]);
    write(&other, &["card", "comment", "BUG-1", "From the desktop."]);
    write(&other, &["edit", "BUG-1", "--title", "Grace's title"]);
    d.world(|w| {
        let item = w.item("1").unwrap();
        item.title = "Web title".to_owned();
        item.events
            .push(json!({"kind": "title", "at": "2026-10-02T10:30:00.000Z", "detail": {"to": "Web title"}}));
    });
    for home in machines {
        start(home);
    }
    for _ in 0..6 {
        if machines
            .iter()
            .all(|home| super::sync::outbox(home).is_empty())
        {
            break;
        }
        for home in machines {
            home.p99(&["sync"]);
        }
    }
    for home in machines {
        assert!(outbox(home).is_empty(), "{:?}", outbox(home));
    }
    let card = d.world(|w| w.get(1));
    assert_eq!(card.title, "Web title", "the newer web title stays");
    assert_eq!(card.label, "Planned");
    assert_eq!(card.mark.as_deref(), Some("check"));
    let landed = |kind: &str, to: &str| {
        card.events
            .iter()
            .filter(|e| e["kind"] == kind && e["detail"]["to"] == to)
            .count()
    };
    assert_eq!(landed("title", "Ada's title"), 1, "{:?}", card.events);
    assert_eq!(landed("title", "Grace's title"), 1, "{:?}", card.events);
    assert_eq!(landed("label", "Planned"), 1, "{:?}", card.events);
    let titles_sent = |title: &str| {
        machines
            .iter()
            .flat_map(|home| home.stub.calls("PATCH", "/_p99/v1/issues/1"))
            .filter(|r| r.json()["title"] == title)
            .count()
    };
    assert_eq!(
        titles_sent("Ada's title"),
        1,
        "an edit already on the card isn't sent again"
    );
    assert_eq!(titles_sent("Grace's title"), 1);
    assert_eq!(
        titles_sent("Web title"),
        2,
        "each clash puts the newer title back once"
    );
    let bodies: Vec<Value> = d.world(|w| w.comments.iter().map(|c| c["body"].clone()).collect());
    assert_eq!(
        bodies,
        [json!("From the laptop."), json!("From the desktop.")]
    );
    for home in machines {
        let copy = listed(home);
        let kept = one(&copy, "BUG-1").unwrap();
        assert_eq!(
            [&kept["title"], &kept["label"], &kept["mark"]],
            [&json!("Web title"), &json!("Planned"), &json!("check")],
            "each machine's copy converges on the Worker's card"
        );
    }
}

#[test]
fn us_local_001_a_card_filed_twice_with_the_same_key_offline_is_one_waiting_write_and_one_card() {
    let uids = Arc::new(Mutex::new(Vec::new()));
    let seen = Arc::clone(&uids);
    let d = Desk::with(
        "us-local-001-own-key",
        World::new(vec![Item::new(1, "First card")]),
        move |req, world| {
            if req.method == "PUT" {
                let uid = req.path.rsplit('/').next().unwrap();
                return Some(Reply::json(
                    201,
                    json!({"id": 100, "client_uid": uid, "role": "file", "name": req.param("name"), "type": "text/plain", "bytes": req.body.len()}),
                ));
            }
            let known = req.path == "/_p99/v1/cards"
                && seen
                    .lock()
                    .unwrap()
                    .iter()
                    .any(|uid| *uid == req.json()["client_uid"]);
            let mut reply = filing(req, world, &seen)?;
            if let Reply::Answer { body, .. } = &mut reply {
                let mut said: Value = serde_json::from_slice(body).unwrap();
                said["already"] = json!(known);
                *body = said.to_string().into_bytes();
            }
            Some(reply)
        },
    );
    let file = |title: &str, key: &str| {
        d.home.p99(&[
            "card",
            "new",
            "--project",
            "Shop",
            "--title",
            title,
            "--key",
            key,
            "--attach",
            "notes.txt",
            "--json",
        ])
    };
    std::fs::write(d.home.dir.join("notes.txt"), "the steps").unwrap();
    d.home.p99(&["sync"]).ok();
    stop(&d.home);
    let first = file("Request seven", "request.7").ok().json();
    let again = file("Request seven, again", "request.7").ok().json();
    assert_eq!(
        (&first["queued"], &first["already"]),
        (&json!(true), &json!(false))
    );
    assert_eq!(
        (&again["queued"], &again["already"]),
        (&json!(true), &json!(true))
    );
    assert_eq!(first["write"], again["write"]);
    assert_eq!(first["write"]["client_uid"], "request.7");
    assert_eq!(
        super::sync::outbox(&d.home).len(),
        2,
        "the card and its file"
    );
    start(&d.home);
    let sent = file("Request seven, once more", "request.7").ok().json();
    assert_eq!(sent["already"], true, "{sent}");
    assert_eq!(sent["card"]["title"], "Request seven");
    assert!(super::sync::outbox(&d.home).is_empty());
    let online = file("Request eight", "request.8").ok().json();
    assert_eq!(online["already"], false, "{online}");
    let replay = file("Request eight", "request.8").ok().json();
    assert_eq!(
        (&replay["already"], &replay["card"]["key"]),
        (&json!(true), &online["card"]["key"])
    );
    d.world(|w| {
        assert_eq!(w.items.len(), 3);
        assert_eq!(filed(w, "Request seven"), 1);
        assert_eq!(filed(w, "Request eight"), 1);
    });
    let puts = d.home.stub.seen();
    assert_eq!(
        puts.iter().filter(|r| r.method == "PUT").count(),
        2,
        "a repeat sends no file again"
    );
    let kept = |key: &str| d.home.p99(&["show", key, "--json"]).ok().json()["issue"]["key"].clone();
    assert_eq!(
        kept(first["write"]["key"].as_str().unwrap()),
        sent["card"]["key"]
    );
    for bad in ["", "two words", "a/b", &"x".repeat(65)] {
        let out = file("Bad key", bad);
        assert_eq!(out.code, Some(2), "{bad}: {}", out.stderr);
        assert!(
            out.stderr
                .contains("a key is 1 to 64 letters, digits, dots, dashes or underscores"),
            "{}",
            out.stderr
        );
    }
}
