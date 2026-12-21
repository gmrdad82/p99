use std::path::PathBuf;
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use serde_json::{Value, json};

use crate::desk::{Desk, Item, World, lane_of};
use crate::home::{self, Home};
use crate::stub::{KEY, Reply, Req, Stub};

const AT: &str = "2026-10-02T10:00:00.000Z";

fn strict(req: &Req, world: &mut World) -> Option<Reply> {
    if req.method != "POST" || req.path != "/_p99/v1/move" {
        return None;
    }
    let body = req.json();
    let item = world.item(body["key"].as_str()?)?;
    let seen = lane_of(body["from"].as_str()?).map(|l| l.0);
    (seen != lane_of(&item.label).map(|l| l.0))
        .then(|| Reply::problem(409, "this card moved; refreshed"))
}

pub(crate) fn remember(req: &Req, world: &mut World) -> Option<Reply> {
    let rest = req.path.strip_prefix("/_p99/v1/cards/")?;
    let key = rest.strip_suffix("/comments")?.to_owned();
    if req.method != "POST" {
        return None;
    }
    let body = req.json();
    if !world
        .comments
        .iter()
        .any(|c| c["client_uid"] == body["client_uid"])
    {
        let mut kept = body.clone();
        kept["card"] = json!(key);
        world.comments.push(kept);
    }
    Some(Reply::json(
        201,
        json!({"key": key, "comment": {
            "id": 31,
            "author": {"name": "Ada Lovelace", "username": "ada.lovelace"},
            "body": body["body"],
            "internal": body["internal"],
            "created_at": AT,
        }}),
    ))
}

fn items() -> Vec<Item> {
    vec![Item::new(1, "First card"), Item::new(2, "Second card")]
}

fn desk(name: &str) -> Desk {
    Desk::with(name, World::new(items()), |req, world| {
        strict(req, world).or_else(|| remember(req, world))
    })
}

fn stop(home: &Home) {
    home.write(&home::config(&Stub::closed()));
}

fn start(home: &Home) {
    home.write(&home::config(&home.stub.base));
}

fn folder(home: &Home) -> PathBuf {
    home.dir.join("data").join("p99")
}

fn copy(home: &Home, slug: &str) -> Value {
    let db = rusqlite::Connection::open(folder(home).join("p99.db")).unwrap();
    let (name, read_at, head, people, projects): (String, String, String, bool, bool) = db
        .query_row(
            "SELECT name, read_at, head, people, projects FROM spaces WHERE slug = ?1",
            [slug],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .unwrap_or_else(|e| panic!("no copy of {slug}: {e}"));
    let column = |sql: &str| -> Value {
        let mut statement = db.prepare(sql).unwrap();
        let rows = statement
            .query_map([slug], |r| r.get::<_, String>(0))
            .unwrap()
            .map(|raw| serde_json::from_str::<Value>(&raw.unwrap()).unwrap())
            .collect();
        Value::Array(rows)
    };
    let mut board: Value = serde_json::from_str(&head).unwrap();
    board["cards"] =
        column("SELECT card FROM cards WHERE space = ?1 AND card IS NOT NULL ORDER BY place");
    if people {
        board["people"] = column("SELECT person FROM people WHERE space = ?1 ORDER BY place");
    }
    if projects {
        board["projects"] = column("SELECT project FROM projects WHERE space = ?1 ORDER BY place");
    }
    json!({
        "space": {"slug": slug, "name": name},
        "read_at": read_at,
        "board": board,
        "issues": column("SELECT issue FROM cards WHERE space = ?1 AND issue IS NOT NULL ORDER BY listed"),
    })
}

pub(crate) fn outbox(home: &Home) -> Vec<Value> {
    let db = rusqlite::Connection::open(folder(home).join("p99.db")).unwrap();
    let mut statement = db.prepare("SELECT entry FROM outbox ORDER BY n").unwrap();
    statement
        .query_map([], |r| r.get::<_, String>(0))
        .unwrap()
        .map(|raw| serde_json::from_str(&raw.unwrap()).unwrap())
        .collect()
}

fn kept_spaces(home: &Home) -> Vec<String> {
    let db = rusqlite::Connection::open(folder(home).join("p99.db")).unwrap();
    let mut statement = db.prepare("SELECT slug FROM spaces ORDER BY slug").unwrap();
    statement
        .query_map([], |r| r.get::<_, String>(0))
        .unwrap()
        .map(Result::unwrap)
        .collect()
}

fn waiting(home: &Home) -> Vec<Value> {
    let out = home.p99(&["queue", "--json"]);
    out.ok();
    out.json()["writes"].as_array().unwrap().clone()
}

fn queued(home: &Home, args: &[&str]) {
    queued_env(home, args, &[]);
}

pub(crate) fn queued_env(home: &Home, args: &[&str], envs: &[(&str, &str)]) {
    let out = home.p99_env(args, envs);
    out.ok();
    assert!(
        out.stdout.starts_with("queued, not sent yet: "),
        "{args:?}: {}{}",
        out.stdout,
        out.stderr
    );
    assert!(out.stderr.contains("cannot reach "), "{}", out.stderr);
}

fn offline(desk: &Desk) {
    desk.home.p99(&["sync"]).ok();
    stop(&desk.home);
}

fn sent(desk: &Desk) -> Vec<Req> {
    desk.home
        .stub
        .seen()
        .into_iter()
        .filter(|r| r.method != "GET")
        .collect()
}

fn label(desk: &Desk, id: i64) -> String {
    desk.world(|w| w.get(id).label)
}

#[test]
fn us_sync_001_sync_keeps_each_spaces_board_and_card_summaries_in_its_own_file_read_with_its_own_key()
 {
    let second = Stub::new(|req: &Req| {
        let mut world = World::new(vec![Item::new(7, "Only in the second space")]);
        match (req.path.as_str(), req.param("cursor")) {
            ("/_p99/v1/issues", None) => Reply::ok(json!({
                "issues": [world.get(7).summary()],
                "next_cursor": "more",
            })),
            ("/_p99/v1/issues", Some(_)) => Reply::ok(json!({
                "issues": [Item::new(6, "On the second page").summary()],
                "next_cursor": null,
            })),
            _ => world.answer(req),
        }
    });
    let d = desk("us-sync-001-files");
    let text = home::config(&d.home.stub.base)
        + &format!(
            "\n[spaces.second]\nname = \"Initech\"\naccount_id = \"acc2\"\ntoken = \"cf-token\"\ndatabase_id = \"db2\"\nkey = \"second-secret\"\nurl = \"{}\"\n",
            second.worker()
        );
    d.home.write(&text);
    let out = d
        .home
        .p99_env(&["sync", "--json"], &[("P99_NOW", "1791972000")]);
    out.ok();
    let report = out.json();
    assert_eq!(report["spaces"].as_array().unwrap().len(), 2);
    for space in report["spaces"].as_array().unwrap() {
        assert_eq!(space["read"], true);
        assert_eq!(space["error"], Value::Null);
    }
    let main = copy(&d.home, "main");
    assert_eq!(main["space"], json!({"slug": "main", "name": "Acme Co"}));
    assert_eq!(main["read_at"], "2026-10-14T10:00:00Z");
    let wanted: Vec<Value> = d.world(|w| [2, 1].map(|id| w.get(id).summary()).to_vec());
    assert_eq!(main["issues"], json!(wanted));
    assert_eq!(main["board"]["cards"].as_array().unwrap().len(), 2);
    assert_eq!(main["board"]["board"]["lanes"][1]["label"], "Planned");
    assert!(!main.to_string().contains("second space"), "{main}");
    let initech = copy(&d.home, "second");
    assert_eq!(
        initech["space"],
        json!({"slug": "second", "name": "Initech"})
    );
    let titles: Vec<&str> = initech["issues"]
        .as_array()
        .unwrap()
        .iter()
        .map(|i| i["title"].as_str().unwrap())
        .collect();
    assert_eq!(titles, ["Only in the second space", "On the second page"]);
    assert!(!initech.to_string().contains("First card"), "{initech}");
    let ours = d.home.stub.seen();
    let theirs = second.seen();
    assert!(!ours.is_empty() && !theirs.is_empty());
    assert!(ours.iter().all(|r| r.signed_by(KEY)));
    assert!(
        theirs
            .iter()
            .all(|r| r.signed_by("second-secret") && !r.signed_by(KEY))
    );
    assert_eq!(kept_spaces(&d.home), ["main", "second"]);
    assert!(!folder(&d.home).join("spaces").exists());
    assert_eq!(
        report["spaces"][0]["file"],
        folder(&d.home).join("p99.db").display().to_string()
    );
}

#[test]
fn us_sync_001_a_space_out_of_reach_keeps_its_last_copy_and_sync_says_so() {
    let d = desk("us-sync-001-kept");
    d.home.p99(&["sync"]).ok();
    let before = copy(&d.home, "main");
    stop(&d.home);
    let out = d.home.p99(&["sync", "--space", "main", "--json"]);
    assert_eq!(out.code, Some(1), "{}", out.stderr);
    let space = &out.json()["spaces"][0];
    assert_eq!(space["read"], false);
    assert!(
        space["error"]
            .as_str()
            .unwrap()
            .starts_with("cannot reach "),
        "{space}"
    );
    assert!(
        out.stderr.starts_with("p99: main: cannot reach "),
        "{}",
        out.stderr
    );
    assert_eq!(copy(&d.home, "main"), before);
}

#[test]
fn us_sync_001_a_move_made_with_the_worker_stopped_waits_in_the_queue_and_p99_queue_lists_it() {
    let d = desk("us-sync-001-stopped");
    offline(&d);
    let out = d
        .home
        .p99(&["card", "move", "BUG-1", "--to", "planned", "--json"]);
    out.ok();
    let said = out.json();
    assert_eq!(said["queued"], true);
    assert_eq!(said["write"]["n"], 1);
    assert!(said["why"].as_str().unwrap().starts_with("cannot reach "));
    let list = waiting(&d.home);
    assert_eq!(list.len(), 1);
    let entry = &list[0];
    for (field, value) in [
        ("n", json!(1)),
        ("space", json!("main")),
        ("key", json!("BUG-1")),
        ("kind", json!("move")),
        ("from", json!("New")),
        ("to", json!("planned")),
        ("refused", Value::Null),
    ] {
        assert_eq!(entry[field], value, "{field}: {entry}");
    }
    assert_eq!(outbox(&d.home)[0], *entry);
    assert!(!folder(&d.home).join("queue.json").exists());
    let text = d.home.p99(&["queue"]);
    text.ok();
    assert_eq!(text.stdout, "1  main  BUG-1  move New -> planned\n");
    assert!(sent(&d).is_empty());
    assert_eq!(label(&d, 1), "New");
}

#[test]
fn us_sync_001_with_the_worker_back_sync_sends_the_waiting_writes_in_order_and_the_card_moves() {
    let d = desk("us-sync-001-drain");
    offline(&d);
    queued(&d.home, &["card", "move", "BUG-1", "--to", "planned"]);
    queued(
        &d.home,
        &["card", "status", "1", "in-progress", "--agent=reviewer"],
    );
    queued(&d.home, &["card", "comment", "BUG-1", "On it."]);
    queued(&d.home, &["edit", "BUG-1", "--title", "A better title"]);
    queued(&d.home, &["assign", "BUG-1", "@grace.hopper"]);
    let list = waiting(&d.home);
    assert_eq!(list.len(), 5);
    assert_eq!(list[1]["from"], "Planned");
    start(&d.home);
    let out = d.home.p99(&["sync"]);
    out.ok();
    assert_eq!(
        out.stdout,
        "main: copy refreshed, 2 cards on the board; sent 5 writes\n"
    );
    let calls = sent(&d);
    let order: Vec<String> = calls
        .iter()
        .map(|r| format!("{} {}", r.method, r.path))
        .collect();
    assert_eq!(
        order,
        [
            "POST /_p99/v1/move",
            "POST /_p99/v1/move",
            "POST /_p99/v1/cards/BUG-1/comments",
            "PATCH /_p99/v1/issues/1",
            "PATCH /_p99/v1/issues/1",
        ]
    );
    assert_eq!(calls[1].json()["from"], "Planned");
    assert_eq!(calls[1].actor()["agent"], true);
    assert_eq!(calls[1].actor()["via"], "reviewer");
    assert_ne!(calls[0].actor()["agent"], true);
    assert!(waiting(&d.home).is_empty());
    d.world(|w| {
        let card = w.get(1);
        assert_eq!(card.label, "In progress");
        assert_eq!(card.title, "A better title");
        assert_eq!(card.assignee.as_deref(), Some("grace.hopper"));
        assert_eq!(w.comments.len(), 1);
    });
    let kept = copy(&d.home, "main");
    assert!(kept.to_string().contains("A better title"), "{kept}");
    d.home.p99(&["sync"]).ok();
    assert_eq!(sent(&d).len(), 5);
}

#[test]
fn us_sync_001_a_move_another_change_raced_stays_in_the_queue_named_with_the_cards_new_state() {
    let d = desk("us-sync-001-raced");
    offline(&d);
    queued(&d.home, &["card", "move", "BUG-1", "--to", "planned"]);
    queued(&d.home, &["card", "move", "BUG-2", "--to", "planned"]);
    d.world(|w| w.item("1").unwrap().label = "Releasing".to_owned());
    start(&d.home);
    let said = "BUG-1 moved to Releasing meanwhile; run it again to move it from there";
    let out = d.home.p99(&["sync"]);
    out.ok();
    assert!(out.stdout.contains("sent 1 write\n"), "{}", out.stdout);
    assert!(
        out.stdout.contains(&format!(
            "1  main  BUG-1  move New -> planned\n   refused: {said}\n   the card now: Releasing  First card\n"
        )),
        "{}",
        out.stdout
    );
    let list = waiting(&d.home);
    assert_eq!(list.len(), 1, "{list:?}");
    assert_eq!(list[0]["n"], 1);
    assert_eq!(list[0]["refused"], said);
    assert_eq!(
        list[0]["now"],
        json!({"label": "Releasing", "title": "First card", "assignee": null})
    );
    assert_eq!(label(&d, 1), "Releasing");
    assert_eq!(label(&d, 2), "Planned");
    d.world(|w| w.item("1").unwrap().label = "New".to_owned());
    d.home.p99(&["sync"]).ok();
    assert_eq!(sent(&d).len(), 2);
    assert_eq!(label(&d, 1), "New");
    assert_eq!(waiting(&d.home).len(), 1);
}

#[test]
fn us_sync_001_a_status_change_with_a_note_is_held_with_its_note_when_the_card_moved() {
    let d = desk("us-sync-001-note");
    offline(&d);
    queued(
        &d.home,
        &["card", "status", "BUG-1", "validating", "--note", "Ready."],
    );
    d.world(|w| w.item("1").unwrap().label = "Releasing".to_owned());
    start(&d.home);
    d.home.p99(&["sync"]).ok();
    assert!(sent(&d).is_empty());
    let list = waiting(&d.home);
    assert_eq!(list[0]["note"], "Ready.");
    assert_eq!(
        list[0]["refused"],
        "BUG-1 moved to Releasing meanwhile; run it again to move it from there"
    );
}

fn dropping(name: &str, wanted: &'static str) -> Desk {
    let dropped = AtomicBool::new(false);
    Desk::with(name, World::new(items()), move |req, world| {
        let answer = strict(req, world).or_else(|| remember(req, world));
        if req.method == "POST"
            && req.path.ends_with(wanted)
            && !dropped.swap(true, Ordering::SeqCst)
        {
            if answer.is_none() {
                world.answer(req);
            }
            return Some(Reply::Drop);
        }
        answer
    })
}

#[test]
fn us_sync_001_a_comment_whose_answer_was_lost_reaches_the_card_once() {
    let d = dropping("us-sync-001-comment-once", "/comments");
    queued(&d.home, &["card", "comment", "BUG-1", "Only once."]);
    assert_eq!(d.world(|w| w.comments.len()), 1);
    d.home.p99(&["sync"]).ok();
    let posts = sent(&d);
    assert_eq!(posts.len(), 2);
    assert_eq!(posts[0].json()["client_uid"], posts[1].json()["client_uid"]);
    assert_eq!(d.world(|w| w.comments.len()), 1);
    assert!(waiting(&d.home).is_empty());
}

pub(crate) const BEFORE_THE_MOVE: &str = "1790935200";

fn moved_with_its_answer_lost(name: &str) -> Desk {
    let d = dropping(name, "/move");
    let out = d.home.p99_env(
        &["card", "move", "BUG-1", "--to", "planned"],
        &[("P99_NOW", BEFORE_THE_MOVE)],
    );
    out.ok();
    assert!(
        out.stdout.starts_with("queued, not sent yet: "),
        "{}",
        out.stdout
    );
    assert_eq!(label(&d, 1), "Planned");
    d
}

fn moves_sent(d: &Desk) -> usize {
    sent(d).iter().filter(|r| r.path.ends_with("/move")).count()
}

#[test]
fn us_sync_001_a_move_whose_answer_was_lost_is_not_applied_twice() {
    let d = moved_with_its_answer_lost("us-sync-001-move-once");
    d.home.p99(&["sync"]).ok();
    assert_eq!(label(&d, 1), "Planned");
    assert_eq!(moves_sent(&d), 1);
    assert!(waiting(&d.home).is_empty());
}

#[test]
fn us_sync_001_a_move_whose_answer_was_lost_does_not_undo_a_later_move_back() {
    let d = moved_with_its_answer_lost("us-sync-001-move-back");
    d.world(|w| {
        let item = w.item("BUG-1").unwrap();
        item.events.push(json!({"kind": "label", "detail": {"from": "Planned", "to": "New"}, "at": "2026-10-02T10:10:00.000Z"}));
        item.label = "New".to_owned();
    });
    d.home.p99(&["sync"]).ok();
    assert_eq!(label(&d, 1), "New");
    assert_eq!(moves_sent(&d), 1);
    assert!(waiting(&d.home).is_empty());
}

#[test]
fn us_sync_001_a_write_made_while_others_wait_is_sent_after_them() {
    let d = desk("us-sync-001-after");
    offline(&d);
    queued(&d.home, &["edit", "BUG-1", "--title", "Written offline"]);
    start(&d.home);
    let out = d.home.p99(&["edit", "BUG-1", "--title", "Written later"]);
    out.ok();
    assert_eq!(out.stdout, "BUG-1 edited: title\n");
    assert_eq!(out.stderr, "p99: sent 1 write that waited for main first\n");
    let titles: Vec<Value> = sent(&d).iter().map(|r| r.json()["title"].clone()).collect();
    assert_eq!(titles, [json!("Written offline"), json!("Written later")]);
    assert_eq!(d.world(|w| w.get(1).title), "Written later");
    assert!(waiting(&d.home).is_empty());
    stop(&d.home);
    queued(&d.home, &["assign", "BUG-1", "me"]);
    start(&d.home);
    let out = d.home.p99(&["edit", "BUG-9", "--title", "No such card"]);
    assert_eq!(out.code, Some(1), "{}", out.stdout);
    assert_eq!(
        out.stderr,
        "p99: sent 1 write that waited for main first\np99: no such item (404)\n"
    );
    assert!(waiting(&d.home).is_empty());
}

#[test]
fn us_sync_001_a_write_refused_for_another_reason_stays_named_and_the_ones_behind_it_still_go() {
    let d = Desk::with("us-sync-001-refused", World::new(items()), |req, _| {
        (req.method == "PATCH" && req.json().get("title").is_some())
            .then(|| Reply::problem(403, "a Viewer only comments"))
    });
    offline(&d);
    queued(&d.home, &["edit", "BUG-1", "--title", "Not allowed"]);
    queued(&d.home, &["assign", "BUG-2", "me"]);
    start(&d.home);
    d.home.p99(&["sync"]).ok();
    let list = waiting(&d.home);
    assert_eq!(list.len(), 1, "{list:?}");
    assert_eq!(list[0]["title"], "Not allowed");
    assert_eq!(list[0]["refused"], "a Viewer only comments");
    assert_eq!(d.world(|w| w.get(2).assignee), Some("me".to_owned()));
}

#[test]
fn us_sync_001_an_answer_that_may_pass_keeps_every_write_waiting_in_order() {
    let d = Desk::with("us-sync-001-passing", World::new(items()), |req, _| {
        (req.method == "PATCH").then(|| Reply::problem(401, "the signature does not match"))
    });
    offline(&d);
    queued(&d.home, &["edit", "BUG-1", "--title", "First"]);
    queued(&d.home, &["edit", "BUG-2", "--title", "Second"]);
    start(&d.home);
    let out = d.home.p99(&["sync"]);
    assert_eq!(out.code, Some(1), "{}", out.stderr);
    assert!(
        out.stdout.contains("main: 2 writes still to send\n"),
        "{}",
        out.stdout
    );
    assert_eq!(sent(&d).len(), 1);
    let list = waiting(&d.home);
    assert_eq!(list.len(), 2);
    assert!(list.iter().all(|w| w["refused"] == Value::Null));
}

#[test]
fn us_sync_001_a_dropped_write_is_never_sent_and_the_others_keep_their_numbers() {
    let d = desk("us-sync-001-drop");
    offline(&d);
    for text in ["one", "two", "three"] {
        queued(&d.home, &["card", "comment", "BUG-1", text]);
    }
    let out = d.home.p99(&["queue", "drop", "2"]);
    out.ok();
    assert_eq!(out.stdout, "dropped 2  main  BUG-1  comment: two\n");
    let numbers: Vec<Value> = waiting(&d.home).iter().map(|w| w["n"].clone()).collect();
    assert_eq!(numbers, [json!(1), json!(3)]);
    d.home
        .p99(&["queue", "drop", "2"])
        .refused("nothing waits as 2; p99 queue lists what waits");
    start(&d.home);
    d.home.p99(&["sync"]).ok();
    let said: Vec<Value> = d.world(|w| w.comments.iter().map(|c| c["body"].clone()).collect());
    assert_eq!(said, [json!("one"), json!("three")]);
    let none = d.home.p99(&["queue"]);
    none.ok();
    assert_eq!(none.stdout, "nothing waits to be sent\n");
}

#[test]
fn us_sync_001_writes_queued_at_the_same_moment_are_all_kept_and_two_syncs_send_each_once() {
    let d = desk("us-sync-001-together");
    offline(&d);
    let spawn = |args: &[&str]| {
        let mut command = d.home.command(args, &[]);
        command
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        command.spawn().unwrap()
    };
    let texts: Vec<String> = (0..8).map(|n| format!("comment {n}")).collect();
    let writers: Vec<_> = texts
        .iter()
        .map(|text| spawn(&["card", "comment", "BUG-1", text]))
        .collect();
    for writer in writers {
        assert!(writer.wait_with_output().unwrap().status.success());
    }
    let list = waiting(&d.home);
    let mut numbers: Vec<u64> = list.iter().map(|w| w["n"].as_u64().unwrap()).collect();
    numbers.sort();
    assert_eq!(numbers, (1..=8).collect::<Vec<u64>>());
    start(&d.home);
    let syncs = [spawn(&["sync"]), spawn(&["sync"])];
    for sync in syncs {
        let out = sync.wait_with_output().unwrap();
        assert!(
            out.status.success(),
            "{}",
            String::from_utf8_lossy(&out.stderr)
        );
    }
    assert_eq!(sent(&d).len(), 8);
    let mut said: Vec<String> = d.world(|w| {
        w.comments
            .iter()
            .map(|c| c["body"].as_str().unwrap().to_owned())
            .collect()
    });
    said.sort();
    assert_eq!(said, texts);
    assert!(waiting(&d.home).is_empty());
}

#[test]
fn us_sync_001_a_move_with_no_local_copy_is_refused_out_loud() {
    let d = desk("us-sync-001-refuse");
    stop(&d.home);
    let out = d.home.p99(&["card", "move", "BUG-1", "--to", "planned"]);
    assert_eq!(out.code, Some(1), "{}", out.stderr);
    assert!(
        out.stderr.starts_with("p99: cannot reach ")
            && out.stderr.ends_with(
                "; p99 has no copy of BUG-1 to queue the move from; run p99 sync while the space answers\n"
            ),
        "{}",
        out.stderr
    );
    assert!(waiting(&d.home).is_empty());
}

#[test]
fn us_sync_001_a_queue_file_p99_cannot_read_is_left_as_it_is() {
    let d = desk("us-sync-001-broken");
    let file = folder(&d.home).join("queue.json");
    std::fs::create_dir_all(folder(&d.home)).unwrap();
    std::fs::write(&file, "{\"last\": 3, \"writes\": [").unwrap();
    stop(&d.home);
    for args in [
        &["queue"][..],
        &["card", "comment", "BUG-1", "text"],
        &["queue", "drop", "1"],
    ] {
        let out = d.home.p99(args);
        assert_eq!(out.code, Some(1), "{args:?}: {}", out.stdout);
        assert!(
            out.stderr.contains("p99 leaves it as it is"),
            "{}",
            out.stderr
        );
    }
    assert_eq!(
        std::fs::read_to_string(&file).unwrap(),
        "{\"last\": 3, \"writes\": ["
    );
}

fn card_of(item: &Item) -> Value {
    let (_, word, _, closes) = lane_of(&item.label).unwrap();
    json!({
        "key": item.key(),
        "kind": "bug",
        "project": item.project,
        "status": word,
        "label": item.label,
        "lane": if closes { Value::Null } else { json!(1) },
        "title": item.title,
        "reporter": {"name": "Grace Hopper", "username": "grace.hopper"},
        "created_at": AT,
        "changed_at": AT,
        "changed_by": null,
        "comments": 0,
    })
}

fn note_of(comment: &Value) -> Value {
    json!({
        "id": 31,
        "author": {"name": "Ada Lovelace", "username": "ada.lovelace"},
        "body": comment["body"],
        "internal": false,
        "created_at": AT,
    })
}

fn status_route(req: &Req, world: &mut World) -> Option<Reply> {
    let key = req
        .path
        .strip_prefix("/_p99/v1/cards/")?
        .strip_suffix("/status")?;
    if req.method != "POST" {
        return None;
    }
    let body = req.json();
    let item = world.item(key)?.clone();
    let uid = body["client_uid"].clone();
    let note = body["note"].as_str();
    if note.is_some()
        && let Some(seen) = world.comments.iter().find(|c| c["client_uid"] == uid)
    {
        return Some(Reply::ok(
            json!({"card": card_of(&item), "comment": note_of(seen)}),
        ));
    }
    let (_, _, label, closes) = lane_of(body["status"].as_str()?)?;
    let moved = {
        let held = world.item(key)?;
        held.label = label.to_owned();
        held.resolution = closes.then(|| "fixed".to_owned());
        held.clone()
    };
    let mut answer = json!({"card": card_of(&moved)});
    if let Some(note) = note {
        let comment = json!({"card": moved.key(), "client_uid": uid, "body": note});
        answer["comment"] = note_of(&comment);
        world.comments.push(comment);
    }
    Some(Reply::ok(answer))
}

fn thread_route(req: &Req, world: &mut World) -> Option<Reply> {
    let key = req.path.strip_prefix("/_p99/v1/issues/")?;
    if req.method != "GET" || key.contains('/') {
        return None;
    }
    let item = world.item(key)?.clone();
    let comments: Vec<Value> = world
        .comments
        .iter()
        .filter(|c| c["card"] == item.key())
        .map(|c| json!({"id": 31, "client_uid": c["client_uid"], "body": c["body"]}))
        .collect();
    Some(Reply::ok(json!({
        "issue": item.issue(),
        "comments": comments,
        "attachments": [],
        "events": [],
    })))
}

type Changes = Arc<Mutex<Vec<(String, String, String)>>>;

fn project_route(req: &Req, world: &mut World, changes: &Changes) -> Option<Reply> {
    let key = req.path.strip_prefix("/_p99/v1/issues/")?;
    let body = req.json();
    if req.method != "PATCH" || body.get("project").is_none() {
        return None;
    }
    if body.as_object().is_some_and(|fields| fields.len() != 1) {
        return Some(Reply::problem(400, "project is changed on its own"));
    }
    let name = body["project"].as_str()?.to_owned();
    let item = world.item(key)?;
    let from = item.project.replace(name.clone()).unwrap_or_default();
    if from != name {
        changes.lock().unwrap().push((item.key(), from, name));
    }
    let card = card_of(item);
    Some(Reply::ok(json!({"card": card})))
}

fn merge_route(req: &Req, world: &mut World) -> Option<Reply> {
    if req.method != "POST" || req.path != "/_p99/v1/merge" {
        return None;
    }
    let body = req.json();
    let into = world.item(body["into"].as_str()?)?.key();
    let mut merged = Vec::new();
    for key in body["items"].as_array()? {
        let item = world.item(key.as_str()?)?;
        item.label = "Done".to_owned();
        item.resolution = Some("duplicate".to_owned());
        merged.push(item.key());
    }
    Some(Reply::ok(
        json!({"into": into, "merged": merged, "unchanged": []}),
    ))
}

fn whole(req: &Req, world: &mut World, changes: &Changes) -> Option<Reply> {
    strict(req, world)
        .or_else(|| remember(req, world))
        .or_else(|| status_route(req, world))
        .or_else(|| thread_route(req, world))
        .or_else(|| project_route(req, world, changes))
        .or_else(|| merge_route(req, world))
}

fn full(name: &str) -> (Desk, Changes) {
    let changes: Changes = Arc::default();
    let seen = Arc::clone(&changes);
    let desk = Desk::with(name, World::new(items()), move |req, world| {
        whole(req, world, &seen)
    });
    (desk, changes)
}

fn losing(name: &str, method: &'static str, tail: &'static str) -> (Desk, Changes) {
    let changes: Changes = Arc::default();
    let seen = Arc::clone(&changes);
    let lost = AtomicBool::new(false);
    let desk = Desk::with(name, World::new(items()), move |req, world| {
        let answer = whole(req, world, &seen);
        if req.method == method && req.path.ends_with(tail) && !lost.swap(true, Ordering::SeqCst) {
            if answer.is_none() {
                world.answer(req);
            }
            return Some(Reply::Drop);
        }
        answer
    });
    (desk, changes)
}

fn lane_in_copy(home: &Home, key: &str) -> (String, String) {
    let kept = copy(home, "main");
    let card = kept["board"]["cards"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| c["key"] == key)
        .unwrap_or_else(|| panic!("no {key} in {kept}"))
        .clone();
    let text = |field: &str| card[field].as_str().unwrap().to_owned();
    (text("label"), text("status"))
}

fn drained(desk: &Desk, said: &str) {
    start(&desk.home);
    let out = desk.home.p99(&["sync"]);
    out.ok();
    assert!(out.stdout.contains(said), "{}{}", out.stdout, out.stderr);
    let left = waiting(&desk.home);
    assert!(left.is_empty(), "{left:?}");
}

fn posts(desk: &Desk, path: &str) -> Vec<Req> {
    desk.calls("POST", path)
}

fn notes(desk: &Desk) -> Vec<String> {
    desk.world(|w| {
        w.comments
            .iter()
            .map(|c| c["body"].as_str().unwrap().to_owned())
            .collect()
    })
}

type Walk<'a> = (&'a [&'a str], &'a str, &'a str, &'a [&'a str], &'a str);

#[test]
fn us_sync_001_a_move_made_offline_after_your_own_online_move_starts_where_that_move_left_the_card()
{
    let (d, _) = full("us-sync-001-own");
    d.home.p99(&["sync"]).ok();
    let walks: [Walk; 6] = [
        (
            &["card", "move", "BUG-1", "--to", "planned"],
            "Planned",
            "planned",
            &["card", "move", "BUG-1", "--to", "in-progress"],
            "In progress",
        ),
        (
            &["card", "status", "BUG-1", "validating"],
            "Validating",
            "validating",
            &["card", "move", "BUG-1", "--to", "releasing"],
            "Releasing",
        ),
        (
            &["card", "status", "BUG-1", "planned", "--note", "Back."],
            "Planned",
            "planned",
            &["card", "status", "BUG-1", "validating", "--note", "Again."],
            "Validating",
        ),
        (
            &["card", "status", "BUG-1", "In progress"],
            "In progress",
            "in-progress",
            &["card", "status", "BUG-1", "releasing"],
            "Releasing",
        ),
        (
            &["card", "status", "BUG-1", "abandoned"],
            "Done",
            "done",
            &["card", "move", "BUG-1", "--to", "new"],
            "New",
        ),
        (
            &["merge", "BUG-1", "--into", "BUG-2"],
            "Done",
            "done",
            &["card", "move", "BUG-1", "--to", "planned"],
            "Planned",
        ),
    ];
    for (online, left, word, offline, ends) in walks {
        d.home.p99(online).ok();
        assert_eq!(
            lane_in_copy(&d.home, "BUG-1"),
            (left.to_owned(), word.to_owned()),
            "{online:?}"
        );
        stop(&d.home);
        queued(&d.home, offline);
        assert_eq!(waiting(&d.home)[0]["from"], left, "{online:?}");
        drained(&d, "sent 1 write\n");
        assert_eq!(label(&d, 1), ends, "{online:?}");
    }
    assert_eq!(notes(&d), ["Back.", "Again."]);
}

#[test]
fn us_sync_001_a_move_made_online_is_where_a_later_offline_move_starts() {
    let (d, _) = full("us-sync-001-online");
    d.home.p99(&["sync"]).ok();
    let key = "BUG-1".to_owned();
    let id = 1;
    d.home.p99(&["card", "move", &key, "--to", "planned"]).ok();
    let moves = d.moves();
    assert_eq!(moves.len(), 1, "{moves:?}");
    assert_eq!(moves[0]["key"], "1", "{moves:?}");
    assert_eq!(
        lane_in_copy(&d.home, &key),
        ("Planned".to_owned(), "planned".to_owned())
    );
    stop(&d.home);
    queued(&d.home, &["card", "move", &key, "--to", "in-progress"]);
    assert_eq!(waiting(&d.home)[0]["from"], "Planned");
    drained(&d, "sent 1 write\n");
    assert_eq!(label(&d, id), "In progress");
}

#[test]
fn us_sync_001_a_waiting_move_sent_ahead_of_a_new_write_leaves_the_copy_where_it_put_the_card() {
    let (d, _) = full("us-sync-001-flushed");
    offline(&d);
    queued(&d.home, &["card", "move", "BUG-1", "--to", "planned"]);
    queued(
        &d.home,
        &["card", "status", "BUG-2", "validating", "--note", "Ready."],
    );
    start(&d.home);
    let out = d.home.p99(&["assign", "BUG-2", "me"]);
    out.ok();
    assert_eq!(
        out.stderr,
        "p99: sent 2 writes that waited for main first\n"
    );
    assert_eq!(
        lane_in_copy(&d.home, "BUG-1"),
        ("Planned".to_owned(), "planned".to_owned())
    );
    assert_eq!(
        lane_in_copy(&d.home, "BUG-2"),
        ("Validating".to_owned(), "validating".to_owned())
    );
    stop(&d.home);
    queued(&d.home, &["card", "move", "BUG-1", "--to", "in-progress"]);
    queued(&d.home, &["card", "move", "BUG-2", "--to", "releasing"]);
    let starts: Vec<Value> = waiting(&d.home).iter().map(|w| w["from"].clone()).collect();
    assert_eq!(starts, [json!("Planned"), json!("Validating")]);
    drained(&d, "sent 2 writes\n");
    assert_eq!(label(&d, 1), "In progress");
    assert_eq!(label(&d, 2), "Releasing");
}

#[test]
fn us_sync_001_a_refused_move_run_again_offline_starts_where_the_refusal_said_the_card_is() {
    let (d, _) = full("us-sync-001-again");
    offline(&d);
    queued(&d.home, &["card", "move", "BUG-1", "--to", "planned"]);
    queued(
        &d.home,
        &["card", "status", "BUG-2", "planned", "--note", "Next."],
    );
    d.world(|w| {
        w.item("1").unwrap().label = "Releasing".to_owned();
        w.item("2").unwrap().label = "Validating".to_owned();
    });
    start(&d.home);
    let out = d.home.p99(&["card", "comment", "BUG-1", "Anyone there?"]);
    out.ok();
    assert_eq!(
        out.stderr.matches(" stays in the queue: ").count(),
        2,
        "{}",
        out.stderr
    );
    let held: Vec<Value> = waiting(&d.home)
        .iter()
        .map(|w| w["refused"].clone())
        .collect();
    assert_eq!(
        held,
        [
            json!("BUG-1 moved to Releasing meanwhile; run it again to move it from there"),
            json!("BUG-2 moved to Validating meanwhile; run it again to move it from there"),
        ]
    );
    stop(&d.home);
    queued(&d.home, &["card", "move", "BUG-1", "--to", "planned"]);
    queued(
        &d.home,
        &["card", "status", "BUG-2", "planned", "--note", "Next."],
    );
    start(&d.home);
    d.home.p99(&["sync"]).ok();
    let left: Vec<Value> = waiting(&d.home).iter().map(|w| w["n"].clone()).collect();
    assert_eq!(left, [json!(1), json!(2)]);
    assert_eq!(label(&d, 1), "Planned");
    assert_eq!(label(&d, 2), "Planned");
    assert_eq!(notes(&d), ["Anyone there?", "Next."]);
}

#[test]
fn us_sync_001_a_move_refused_while_the_space_answers_leaves_the_copy_where_the_card_is() {
    let raced = AtomicBool::new(false);
    let d = Desk::with(
        "us-sync-001-live-race",
        World::new(items()),
        move |req, world| {
            let moving = req.method == "POST" && req.path == "/_p99/v1/move";
            if moving && !raced.swap(true, Ordering::SeqCst) {
                world.item("1").unwrap().label = "Releasing".to_owned();
            }
            strict(req, world)
        },
    );
    d.home.p99(&["sync"]).ok();
    d.home
        .p99(&["card", "move", "BUG-1", "--to", "planned"])
        .refused("BUG-1 moved to Releasing meanwhile; run it again to move it from there");
    stop(&d.home);
    queued(&d.home, &["card", "move", "BUG-1", "--to", "planned"]);
    assert_eq!(waiting(&d.home)[0]["from"], "Releasing");
    drained(&d, "sent 1 write\n");
    assert_eq!(label(&d, 1), "Planned");
}

#[test]
fn us_sync_001_a_queued_status_with_a_note_reaches_the_card_exactly_once() {
    let (d, _) = full("us-sync-001-note-once");
    offline(&d);
    queued(
        &d.home,
        &[
            "card",
            "status",
            "BUG-1",
            "planned",
            "--note",
            "Ready to plan.",
        ],
    );
    let held = waiting(&d.home);
    assert_eq!(held[0]["kind"], "status");
    assert_eq!(held[0]["note"], "Ready to plan.");
    assert!(sent(&d).is_empty());
    drained(&d, "sent 1 write\n");
    let calls = sent(&d);
    assert_eq!(calls.len(), 1, "{calls:?}");
    assert_eq!(calls[0].path, "/_p99/v1/cards/BUG-1/status");
    assert_eq!(
        calls[0].json(),
        json!({"status": "planned", "note": "Ready to plan.", "client_uid": held[0]["client_uid"]})
    );
    assert_eq!(label(&d, 1), "Planned");
    assert_eq!(notes(&d), ["Ready to plan."]);
    d.home.p99(&["sync"]).ok();
    assert_eq!(sent(&d).len(), 1);
    assert_eq!(notes(&d), ["Ready to plan."]);
}

#[test]
fn us_sync_001_a_status_note_whose_answer_was_lost_reaches_the_card_exactly_once() {
    let note = &["card", "status", "BUG-1", "planned", "--note", "Only once."];
    let path = "/_p99/v1/cards/BUG-1/status";
    let one_note = |d: &Desk| {
        let tries = posts(d, path);
        assert_eq!(tries.len(), 2, "{tries:?}");
        assert_eq!(tries[0].json(), tries[1].json());
        assert_eq!(notes(d), ["Only once."]);
        assert_eq!(label(d, 1), "Planned");
        d.home.p99(&["sync"]).ok();
        assert_eq!(posts(d, path).len(), 2);
        assert!(waiting(&d.home).is_empty());
    };

    let (d, _) = losing("us-sync-001-note-lost-queued", "POST", "/status");
    offline(&d);
    queued(&d.home, note);
    start(&d.home);
    let out = d.home.p99(&["sync"]);
    assert_eq!(out.code, Some(1), "{}{}", out.stdout, out.stderr);
    assert!(
        out.stderr.starts_with("p99: main: cannot reach "),
        "{}",
        out.stderr
    );
    let held = waiting(&d.home);
    assert_eq!(held.len(), 1);
    assert_eq!(held[0]["refused"], Value::Null);
    assert_eq!(notes(&d), ["Only once."]);
    drained(&d, "sent 1 write\n");
    one_note(&d);

    let (d, _) = losing("us-sync-001-note-lost-direct", "POST", "/status");
    d.home.p99(&["sync"]).ok();
    queued(&d.home, note);
    assert_eq!(notes(&d), ["Only once."]);
    drained(&d, "sent 1 write\n");
    one_note(&d);
}

#[test]
fn us_sync_001_a_note_already_on_the_card_is_not_refused_when_the_card_has_since_moved_on() {
    let (d, _) = losing("us-sync-001-note-moved-on", "POST", "/status");
    d.home.p99(&["sync"]).ok();
    queued(
        &d.home,
        &["card", "status", "BUG-1", "planned", "--note", "Taken."],
    );
    d.world(|w| w.item("1").unwrap().label = "Releasing".to_owned());
    drained(&d, "sent 1 write\n");
    assert_eq!(label(&d, 1), "Releasing");
    assert_eq!(notes(&d), ["Taken."]);
    assert_eq!(
        lane_in_copy(&d.home, "BUG-1"),
        ("Releasing".to_owned(), "releasing".to_owned())
    );
}

#[test]
fn us_sync_001_a_queued_change_of_project_reaches_the_card_exactly_once() {
    let moved = vec![("BUG-1".to_owned(), "Shop".to_owned(), "Blog".to_owned())];
    let edit = &["edit", "BUG-1", "--project", "Blog"];

    let (d, changes) = full("us-sync-001-project-once");
    offline(&d);
    queued(&d.home, edit);
    let held = waiting(&d.home);
    assert_eq!(held[0]["kind"], "project");
    assert_eq!(held[0]["project"], "Blog");
    assert!(sent(&d).is_empty());
    drained(&d, "sent 1 write\n");
    let calls = sent(&d);
    assert_eq!(calls.len(), 1, "{calls:?}");
    assert_eq!(
        (calls[0].method.as_str(), calls[0].path.as_str()),
        ("PATCH", "/_p99/v1/issues/1")
    );
    assert_eq!(calls[0].json(), json!({"project": "Blog"}));
    assert_eq!(*changes.lock().unwrap(), moved);
    assert_eq!(d.world(|w| w.get(1).project), Some("Blog".to_owned()));
    assert_eq!(
        copy(&d.home, "main")["board"]["cards"][1]["project"],
        "Blog"
    );
    d.home.p99(&["sync"]).ok();
    assert_eq!(sent(&d).len(), 1);

    let (d, changes) = losing("us-sync-001-project-lost", "PATCH", "/issues/1");
    offline(&d);
    queued(&d.home, edit);
    start(&d.home);
    let out = d.home.p99(&["sync"]);
    assert_eq!(out.code, Some(1), "{}{}", out.stdout, out.stderr);
    assert_eq!(waiting(&d.home)[0]["refused"], Value::Null);
    drained(&d, "sent 1 write\n");
    let tries = sent(&d);
    assert_eq!(tries.len(), 2, "{tries:?}");
    assert!(tries.iter().all(|r| r.json() == json!({"project": "Blog"})));
    assert_eq!(*changes.lock().unwrap(), moved);
    d.home.p99(&["sync"]).ok();
    assert_eq!(sent(&d).len(), 2);
}

#[test]
fn us_sync_001_dropping_a_waiting_move_lets_the_next_move_of_that_card_start_where_the_card_is() {
    let (d, _) = full("us-sync-001-drop-move");
    offline(&d);
    for lane in ["planned", "in-progress", "validating", "releasing"] {
        queued(&d.home, &["card", "move", "BUG-1", "--to", lane]);
    }
    queued(&d.home, &["card", "move", "BUG-2", "--to", "planned"]);
    d.home.p99(&["queue", "drop", "1"]).ok();
    d.home.p99(&["queue", "drop", "3"]).ok();
    let starts: Vec<(Value, Value)> = waiting(&d.home)
        .iter()
        .map(|w| (w["from"].clone(), w["to"].clone()))
        .collect();
    assert_eq!(
        starts,
        [
            (json!("New"), json!("in-progress")),
            (json!("In progress"), json!("releasing")),
            (json!("New"), json!("planned")),
        ]
    );
    drained(&d, "sent 3 writes\n");
    assert_eq!(label(&d, 1), "Releasing");
    assert_eq!(label(&d, 2), "Planned");
}

const SPENT: &str = "This space's database has used up today's free Cloudflare reads; it works again after midnight UTC, or on a paid Workers plan";

#[test]
fn us_sync_001_writes_the_space_answers_with_a_server_error_wait_in_the_queue_a_new_card_too_and_a_refusal_still_fails()
 {
    let down = Arc::new(AtomicBool::new(false));
    let held = Arc::clone(&down);
    let d = Desk::with(
        "us-sync-001-server-error",
        World::new(items()),
        move |req, world| {
            if req.method != "GET" && held.load(Ordering::SeqCst) {
                return Some(Reply::problem(503, SPENT));
            }
            if req.method == "POST" && req.path == "/_p99/v1/cards" {
                let body = req.json();
                if body["title"] == "Refused" {
                    return Some(Reply::problem(400, "title must be 1 to 200 characters"));
                }
                world.comments.push(json!({"filed": body}));
                return Some(Reply::json(
                    201,
                    json!({"card": {
                        "key": "BUG-3", "kind": "bug", "project": body["project"], "status": "new", "label": "New", "lane": 1,
                        "title": body["title"], "host": "", "reporter": {"name": "Ada Lovelace", "username": "ada.lovelace"},
                        "created_at": AT, "changed_at": AT, "changed_by": null, "comments": 0, "links": [],
                    }}),
                ));
            }
            strict(req, world).or_else(|| remember(req, world))
        },
    );
    d.home.p99(&["sync"]).ok();
    down.store(true, Ordering::SeqCst);
    let out = d.home.p99(&[
        "card",
        "new",
        "--project",
        "Shop",
        "--title",
        "The export drops a column",
        "--json",
    ]);
    out.ok();
    let said = out.json();
    assert_eq!(said["queued"], true, "{said}");
    assert_eq!(said["write"]["kind"], "new");
    assert_eq!(said["why"], format!("{SPENT} (503)"));
    let text = d.home.p99(&["card", "comment", "BUG-1", "Seen again."]);
    text.ok();
    assert!(
        text.stdout.starts_with("queued, not sent yet: "),
        "{}",
        text.stdout
    );
    assert!(
        text.stderr.contains(SPENT),
        "the space's own words come through: {}",
        text.stderr
    );
    d.home
        .p99(&["card", "move", "BUG-1", "--to", "planned", "--json"])
        .ok();
    d.home.p99(&["assign", "BUG-2", "me", "--json"]).ok();
    assert_eq!(waiting(&d.home).len(), 4);
    down.store(false, Ordering::SeqCst);
    let refused = d
        .home
        .p99(&["card", "new", "--project", "Shop", "--title", "Refused"]);
    assert_eq!(refused.code, Some(1), "{}", refused.stdout);
    assert!(
        refused.stderr.contains("title must be 1 to 200 characters"),
        "{}",
        refused.stderr
    );
    assert!(
        waiting(&d.home).is_empty(),
        "the waiting writes went first, before the refused one"
    );
    assert_eq!(
        d.world(|w| w
            .comments
            .iter()
            .filter(|c| c["filed"]["title"] == "The export drops a column")
            .count()),
        1
    );
    assert_eq!(label(&d, 1), "Planned");
    assert_eq!(d.world(|w| w.get(2).assignee), Some("me".to_owned()));
}

fn dated_card(item: &Item) -> Value {
    let (at, word, _, closes) = lane_of(&item.label).unwrap();
    json!({
        "key": item.key(),
        "kind": "bug",
        "project": item.project,
        "status": word,
        "label": item.label,
        "lane": if closes { Value::Null } else { json!(at) },
        "title": item.title,
        "assignee": item.assignee,
        "mark": item.mark,
        "order": null,
        "changed_at": format!("2026-10-02T10:00:{:02}.000Z", item.id),
        "done_at": item.done_at,
        "changed_by": null,
        "created_at": format!("2026-10-01T10:00:{:02}.000Z", item.id),
    })
}

fn dated_board(req: &Req, world: &mut World) -> Option<Reply> {
    if req.method != "GET" || req.path != "/_p99/v1/board" {
        return None;
    }
    let since: i64 = match req.param("since") {
        Some(cursor) => cursor.split('|').nth(1)?.parse().ok()?,
        None => 0,
    };
    let newest = world.items.iter().map(|i| i.id).max().unwrap_or(0);
    let cards: Vec<Value> = world
        .items
        .iter()
        .filter(|i| i.id > since || !lane_of(&i.label).is_some_and(|l| l.3))
        .map(dated_card)
        .collect();
    Some(Reply::ok(json!({
        "board": {"lanes": crate::desk::LANES
            .iter()
            .map(|(word, label, closes)| json!({"word": word, "label": label, "closes": closes}))
            .collect::<Vec<_>>()},
        "cards": cards,
        "projects": ["Shop"],
        "cursor": format!("2026-10-02T10:00:{newest:02}.000Z|{newest}|0"),
    })))
}

const SYNCED: &str = "1791972000";

fn keys_listed(out: &crate::home::Out) -> Vec<String> {
    out.json()["issues"]
        .as_array()
        .unwrap()
        .iter()
        .map(|i| i["key"].as_str().unwrap().to_owned())
        .collect()
}

#[test]
fn us_sync_001_cards_filed_on_the_worker_show_in_list_after_a_local_catch_up_that_reads_only_the_changes()
 {
    let shipped = Item::new(1, "Shipped long ago").done_at("2026-10-01T00:00:00.000Z");
    let world = World::new(vec![shipped, Item::new(2, "Second card")]);
    let d = Desk::with("us-sync-001-catch-up", world, dated_board);
    d.home.p99_env(&["sync"], &[("P99_NOW", SYNCED)]).ok();
    d.world(|w| w.items.push(Item::new(3, "Filed on the web board")));
    let before = d.home.stub.seen().len();
    let soon = d
        .home
        .p99_env(&["list", "--json"], &[("P99_NOW", "1791972030")]);
    soon.ok();
    assert_eq!(keys_listed(&soon), ["BUG-2"]);
    assert_eq!(
        d.home.stub.seen().len(),
        before,
        "a copy under a minute old is read without the network"
    );
    let later = d
        .home
        .p99_env(&["list", "--json"], &[("P99_NOW", "1791972120")]);
    later.ok();
    assert_eq!(keys_listed(&later), ["BUG-3", "BUG-2"]);
    assert_eq!(later.json()["issues"][0]["title"], "Filed on the web board");
    assert!(later.json().get("as_of").is_none());
    let asked: Vec<Req> = d.home.stub.seen()[before..].to_vec();
    assert_eq!(asked.len(), 1, "{asked:?}");
    assert_eq!(asked[0].path, "/_p99/v1/board");
    assert_eq!(
        asked[0].param("since"),
        Some("2026-10-02T10:00:02.000Z|2|0")
    );
    let found = d.home.p99_env(
        &["list", "--json", "-q", "web boa"],
        &[("P99_NOW", "1791972130")],
    );
    found.ok();
    assert_eq!(keys_listed(&found), ["BUG-3"]);
    let every = d.home.p99_env(
        &["list", "--json", "--status", "any"],
        &[("P99_NOW", "1791972130")],
    );
    every.ok();
    assert_eq!(keys_listed(&every), ["BUG-3", "BUG-2", "BUG-1"]);
    let closed = d.home.p99_env(
        &["list", "--json", "--status", "closed"],
        &[("P99_NOW", "1791972130")],
    );
    assert_eq!(keys_listed(&closed), ["BUG-1"]);
    let board = d
        .home
        .p99_env(&["board", "--all", "--json"], &[("P99_NOW", "1791972140")]);
    board.ok();
    assert_eq!(board.json()["cards"].as_array().unwrap().len(), 3);
    assert_eq!(d.home.stub.seen().len(), before + 1);
}

#[test]
fn us_sync_001_with_the_space_out_of_reach_list_and_show_read_the_local_copy_and_say_as_of_when() {
    let d = Desk::with("us-sync-001-as-of", World::new(items()), dated_board);
    d.home.p99_env(&["sync"], &[("P99_NOW", SYNCED)]).ok();
    d.home
        .p99_env(&["show", "BUG-1"], &[("P99_NOW", "1791972010")])
        .ok();
    stop(&d.home);
    let out = d.home.p99_env(&["list"], &[("P99_NOW", "1791975600")]);
    out.ok();
    assert!(
        out.stdout.contains("BUG-2") && out.stdout.contains("BUG-1"),
        "{}",
        out.stdout
    );
    assert_eq!(
        out.stderr,
        "Acme Co is out of reach; this is P99's copy as of 2026-10-14 10:00\n"
    );
    let json = d
        .home
        .p99_env(&["list", "--json"], &[("P99_NOW", "1791975600")]);
    json.ok();
    assert_eq!(
        json.json()["as_of"],
        json!({"main": "2026-10-14T10:00:00Z"})
    );
    let shown = d
        .home
        .p99_env(&["show", "BUG-1", "--json"], &[("P99_NOW", "1791975600")]);
    shown.ok();
    assert_eq!(shown.json()["issue"]["key"], "BUG-1");
    assert_eq!(shown.json()["as_of"], "2026-10-14T10:00:00Z");
    let never = d
        .home
        .p99_env(&["show", "BUG-2"], &[("P99_NOW", "1791975600")]);
    assert_eq!(never.code, Some(1), "{}", never.stdout);
    assert!(never.stderr.contains("cannot reach "), "{}", never.stderr);
}

#[test]
fn us_sync_001_a_json_copy_from_before_moves_into_the_local_database_once_and_is_removed() {
    let d = desk("us-sync-001-moved");
    let spaces = folder(&d.home).join("spaces");
    std::fs::create_dir_all(&spaces).unwrap();
    let old = json!({
        "space": {"slug": "main", "name": "Acme Co"},
        "read_at": "2026-10-01T08:00:00Z",
        "board": {
            "board": {"lanes": [{"word": "new", "label": "New"}, {"word": "done", "label": "Done", "closes": true}]},
            "cards": [{"key": "BUG-5", "kind": "bug", "status": "new", "label": "New", "title": "Kept from before",
                "host": "shop.example.com", "changed_at": "2026-10-01T07:00:00.000Z"}],
            "projects": ["Shop"],
        },
        "issues": [{"id": 5, "key": "BUG-5", "kind": "bug", "title": "Kept from before"}],
    });
    std::fs::write(spaces.join("main.json"), old.to_string()).unwrap();
    stop(&d.home);
    let out = d.home.p99(&["list", "--json"]);
    out.ok();
    assert_eq!(keys_listed(&out), ["BUG-5"]);
    assert_eq!(out.json()["as_of"]["main"], "2026-10-01T08:00:00Z");
    assert!(!spaces.exists());
    assert_eq!(copy(&d.home, "main"), old);
    d.home.p99(&["list"]).ok();
    assert_eq!(copy(&d.home, "main"), old);
}

#[test]
fn us_sync_001_a_profile_change_reaches_the_local_people_on_the_next_sync() {
    let world = World::new(vec![Item::new(1, "Coupon empties the cart")]);
    let d = Desk::with("us-sync-001-people", world, dated_board);
    d.world(|w| {
        w.people = Some(vec![
            json!({"username": "ada.lovelace", "name": "Ada Lovelace"}),
            json!({"username": "grace.hopper", "name": "Grace Hopper"}),
        ])
    });
    d.home.p99_env(&["sync"], &[("P99_NOW", SYNCED)]).ok();
    let people = |home: &Home| -> Vec<(String, String)> {
        copy(home, "main")["board"]["people"]
            .as_array()
            .cloned()
            .unwrap_or_default()
            .iter()
            .map(|p| {
                (
                    p["username"].as_str().unwrap_or_default().to_owned(),
                    p["name"].as_str().unwrap_or_default().to_owned(),
                )
            })
            .collect()
    };
    assert!(
        people(&d.home).contains(&("ada.lovelace".into(), "Ada Lovelace".into())),
        "the first sync keeps the space's people: {:?}",
        people(&d.home)
    );
    d.world(|w| {
        w.people = Some(vec![
            json!({"username": "ada.king", "name": "Ada King"}),
            json!({"username": "grace.hopper", "name": "Grace Hopper"}),
        ])
    });
    d.home.p99_env(&["sync"], &[("P99_NOW", "1791972120")]).ok();
    let now = people(&d.home);
    assert!(
        now.contains(&("ada.king".into(), "Ada King".into())),
        "the new name and username reach the local copy: {now:?}"
    );
    assert!(
        !now.iter().any(|(u, _)| u == "ada.lovelace"),
        "the old username is gone from the local copy: {now:?}"
    );
}

pub(crate) fn first_time(seen: &Mutex<Vec<String>>, what: &str) -> bool {
    let mut seen = seen.lock().unwrap();
    let first = !seen.iter().any(|s| s == what);
    if first {
        seen.push(what.to_owned());
    }
    first
}

fn lost_once(req: &Req, world: &mut World, uids: &Mutex<Vec<String>>) -> (&'static str, Reply) {
    let rest = req.path.strip_prefix("/_p99/v1/").unwrap_or_default();
    let parts: Vec<&str> = rest.split('/').collect();
    match (req.method.as_str(), parts.as_slice()) {
        ("POST", ["cards"]) => ("new", super::local::filing(req, world, uids).unwrap()),
        ("POST", ["cards", _, "comments"]) => ("comment", remember(req, world).unwrap()),
        ("PUT", ["issues", _, "attachments", uid]) => {
            first_time(uids, uid);
            let reply = json!({"id": 100, "client_uid": uid, "role": "file", "name": req.param("name"), "type": "text/plain", "bytes": req.body.len()});
            ("file", Reply::json(201, reply))
        }
        ("POST", ["move"]) => (
            "move",
            strict(req, world).unwrap_or_else(|| world.answer(req)),
        ),
        ("PATCH", ["issues", _]) => ("mark", world.answer(req)),
        _ => ("", world.answer(req)),
    }
}

#[test]
fn us_sync_001_every_kind_of_write_lands_once_through_a_cut_or_a_lost_answer_and_the_copy_converges()
 {
    let uids = Arc::new(Mutex::new(Vec::new()));
    let kept = Arc::clone(&uids);
    let lost = Mutex::new(Vec::new());
    let d = Desk::with(
        "us-sync-001-converges",
        World::new(items()),
        move |req, world| {
            let (kind, reply) = lost_once(req, world, &kept);
            Some(if !kind.is_empty() && first_time(&lost, kind) {
                Reply::Drop
            } else {
                reply
            })
        },
    );
    std::fs::write(d.home.dir.join("notes.txt"), "the steps").unwrap();
    offline(&d);
    let at = [("P99_NOW", BEFORE_THE_MOVE)];
    queued_env(
        &d.home,
        &[
            "card",
            "new",
            "--project",
            "Shop",
            "--title",
            "Filed offline",
            "--attach",
            "notes.txt",
        ],
        &at,
    );
    queued_env(&d.home, &["card", "comment", "BUG-1", "Only once."], &at);
    queued_env(&d.home, &["card", "move", "BUG-2", "--to", "planned"], &at);
    queued_env(&d.home, &["mark", "BUG-2", "check", "--note", "lgtm"], &at);
    assert_eq!(outbox(&d.home).len(), 5);
    start(&d.home);
    for _ in 0..6 {
        if outbox(&d.home).is_empty() {
            break;
        }
        d.home.p99(&["sync"]);
    }
    assert!(waiting(&d.home).is_empty());
    let posts = |path: &str| d.calls("POST", path).len();
    assert_eq!(
        posts("/_p99/v1/cards"),
        2,
        "the lost new card is sent again"
    );
    assert_eq!(
        posts("/_p99/v1/cards/BUG-1/comments"),
        2,
        "the lost comment is sent again"
    );
    let sends = sent(&d);
    assert_eq!(
        sends.iter().filter(|r| r.method == "PUT").count(),
        2,
        "the lost file is sent again"
    );
    assert_eq!(moves_sent(&d), 1, "a move that landed is not sent again");
    let worker = d.world(|w| {
        assert_eq!(
            w.items
                .iter()
                .filter(|i| i.title == "Filed offline")
                .count(),
            1
        );
        assert_eq!(w.comments.len(), 1);
        let second = w.get(2);
        assert_eq!(second.label, "Planned");
        assert_eq!(second.events.len(), 1, "moved once");
        assert_eq!(second.mark.as_deref(), Some("check"));
        let mut rows: Vec<Value> = w
            .items
            .iter()
            .map(|i| json!([i.key(), i.title, i.label, i.mark]))
            .collect();
        rows.sort_by_key(Value::to_string);
        rows
    });
    assert_eq!(uids.lock().unwrap().len(), 2, "one card and one file");
    d.home.p99(&["sync"]).ok();
    assert_eq!(sent(&d).len(), sends.len(), "nothing is sent twice");
    let mut kept: Vec<Value> = copy(&d.home, "main")["board"]["cards"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| json!([c["key"], c["title"], c["label"], c["mark"]]))
        .collect();
    kept.sort_by_key(Value::to_string);
    assert_eq!(kept, worker);
}
