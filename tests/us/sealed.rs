use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use serde_json::{Value, json};

use crate::desk::{Item, Pushed, Shared, Tweak, World, serve};
use crate::home::{self, Home};
use crate::stub::{KEY, Reply, Req, Stub};

const MAIN_TITLE: &str = "Cart total stays at zero";
const WORK_TITLE: &str = "Export waits for the tester";

fn people(names: &[&str]) -> Vec<Value> {
    names
        .iter()
        .map(|u| json!({"username": u, "name": u.replace('.', " "), "role": "editor"}))
        .collect()
}

fn replies(req: &Req, world: &mut World) -> Option<Reply> {
    let rest = req.path.strip_prefix("/_p99/v1/")?;
    let parts: Vec<&str> = rest.split('/').collect();
    match (req.method.as_str(), parts.as_slice()) {
        ("POST", ["cards"]) => {
            let body = req.json();
            let id = world.items.iter().map(|i| i.id).max().unwrap_or(0) + 1;
            world
                .items
                .push(Item::new(id, body["title"].as_str().unwrap_or_default()));
            let at = "2026-10-02T10:00:00.000Z";
            Some(Reply::json(
                201,
                json!({"card": {
                    "key": format!("BUG-{id}"), "kind": "bug", "project": body["project"], "status": "new",
                    "label": "New", "lane": 1, "title": body["title"], "host": null,
                    "reporter": {"name": "Ada Lovelace", "username": "ada.lovelace"},
                    "created_at": at, "changed_at": at, "changed_by": null, "comments": 0, "links": [],
                }}),
            ))
        }
        ("PUT", ["issues", key, "comments", id, "reactions", _]) => Some(Reply::ok(json!({
            "key": key, "comment": id.parse::<i64>().unwrap_or(0), "emoji": "👍", "on": true, "reactions": [],
        }))),
        ("POST", ["cards", key, "dismiss"]) => {
            Some(Reply::ok(json!({"key": key, "dismissed": true})))
        }
        _ => None,
    }
}

fn worker(world: World) -> (Stub, Shared) {
    let shared: Shared = Arc::new(Mutex::new(world));
    let pushed: Pushed = Arc::default();
    let tweak: Tweak = Box::new(replies);
    let inner = Arc::clone(&shared);
    let stub = Stub::new(move |req| serve(&inner, &tweak, &pushed, req));
    (stub, shared)
}

fn config(main: &str, work: Option<&str>) -> String {
    let mut text = home::config(main);
    if let Some(work) = work {
        text.push_str(&format!(
            "\n[spaces.work]\nname = \"Client Co\"\naccount_id = \"acc2\"\ntoken = \"cf-token-work\"\nkey = \"{KEY}\"\nurl = \"{work}/_p99\"\n\n[spaces.work.projects]\nShop = [\"work.example.org\"]\n\n[hosts.\"work.example.org\"]\nspace = \"work\"\n"
        ));
    }
    text
}

struct Two {
    home: Home,
    work: Stub,
    work_world: Shared,
    main_world: Shared,
}

impl Two {
    fn new(name: &str) -> Two {
        let mut main_items = vec![Item::new(1, MAIN_TITLE), Item::new(2, "Header overlaps")];
        main_items[1].project = Some("Blog".to_owned());
        let mut main = World::new(main_items).named("main", "Acme Co");
        main.people = Some(people(&["ada.lovelace", "grace.hopper"]));
        let mut work = World::new(vec![Item::new(1, WORK_TITLE)]).named("work", "Client Co");
        work.people = Some(people(&["grace.hopper", "mary.jackson"]));
        let (main_stub, main_world) = worker(main);
        let (work, work_world) = worker(work);
        let text = config(&main_stub.base, Some(&work.base));
        let home = Home::with_config(name, main_stub, &text);
        Two {
            home,
            work,
            work_world,
            main_world,
        }
    }

    fn p99(&self, args: &[&str]) -> crate::home::Out {
        self.home.p99(args)
    }

    fn work_down(&self) {
        self.home
            .write(&config(&self.home.stub.base, Some(&Stub::closed())));
    }

    fn work_up(&self) {
        self.home
            .write(&config(&self.home.stub.base, Some(&self.work.base)));
    }

    fn main_writes(&self) -> Vec<String> {
        writes(&self.home.stub)
    }

    fn work_writes(&self) -> Vec<String> {
        writes(&self.work)
    }

    fn data(&self) -> PathBuf {
        self.home.dir.join("data").join("p99")
    }
}

fn writes(stub: &Stub) -> Vec<String> {
    stub.writes()
        .iter()
        .filter(|r| r.path.starts_with("/_p99/"))
        .map(|r| format!("{} {}", r.method, r.path))
        .collect()
}

fn titles(list: &Value, field: &str) -> Vec<(String, String)> {
    let mut found: Vec<(String, String)> = list[field]
        .as_array()
        .unwrap_or_else(|| panic!("no {field}: {list}"))
        .iter()
        .map(|item| {
            (
                item["space"].as_str().unwrap_or("-").to_owned(),
                item["title"].as_str().unwrap_or("-").to_owned(),
            )
        })
        .collect();
    found.sort();
    found
}

fn pair(space: &str, title: &str) -> (String, String) {
    (space.to_owned(), title.to_owned())
}

fn rows(db: &Path, sql: &str, space: &str) -> i64 {
    let conn = rusqlite::Connection::open(db).unwrap();
    conn.query_row(sql, [space], |row| row.get(0)).unwrap()
}

fn kept(dir: &Path, space: &str) -> i64 {
    let db = dir.join("p99.db");
    [
        "SELECT COUNT(*) FROM spaces WHERE slug = ?1",
        "SELECT COUNT(*) FROM cards WHERE space = ?1",
        "SELECT COUNT(*) FROM people WHERE space = ?1",
        "SELECT COUNT(*) FROM threads WHERE space = ?1",
        "SELECT COUNT(*) FROM search WHERE space = ?1",
        "SELECT COUNT(*) FROM outbox WHERE space = ?1",
        "SELECT COUNT(*) FROM renamed WHERE space = ?1",
    ]
    .iter()
    .map(|sql| rows(&db, sql, space))
    .sum()
}

#[test]
fn us_sealed_001_the_cli_reads_one_space_with_space_and_labels_each_item_without_it() {
    let two = Two::new("us-sealed-reads");
    two.p99(&["sync"]).ok();

    let work = two.p99(&["list", "--space", "work", "--json"]);
    work.ok();
    assert_eq!(
        titles(&work.json(), "issues"),
        [pair("work", WORK_TITLE)],
        "{}",
        work.stdout
    );

    let all = two.p99(&["list", "--all", "--json"]);
    all.ok();
    assert_eq!(
        titles(&all.json(), "issues"),
        [
            pair("main", MAIN_TITLE),
            pair("main", "Header overlaps"),
            pair("work", WORK_TITLE)
        ]
    );
    let text = two.p99(&["list", "--all"]);
    text.ok();
    let line = |title: &str| {
        text.stdout
            .lines()
            .find(|l| l.contains(title))
            .unwrap_or_else(|| panic!("{title} missing:\n{}", text.stdout))
            .to_owned()
    };
    assert!(line(MAIN_TITLE).starts_with("main  "), "{}", text.stdout);
    assert!(line(WORK_TITLE).starts_with("work  "), "{}", text.stdout);

    for (args, space, title) in [
        (vec!["show", "BUG-1", "--space", "work"], "work", WORK_TITLE),
        (vec!["show", "BUG-1"], "main", MAIN_TITLE),
        (
            vec!["card", "show", "BUG-1", "--space", "work"],
            "work",
            WORK_TITLE,
        ),
    ] {
        let mut args = args.clone();
        args.push("--json");
        let shown = two.p99(&args);
        shown.ok();
        let said = shown.json();
        assert_eq!(said["space"], space, "{args:?}: {said}");
        let card = if said["issue"].is_object() {
            &said["issue"]
        } else {
            &said["card"]
        };
        assert_eq!(card["title"], title, "{args:?}: {said}");
    }

    let cards = two.p99(&["cards", "--space", "work", "--json"]);
    cards.ok();
    let cards = cards.json();
    assert_eq!(cards["space"], "work");
    let shown: Vec<&str> = cards["cards"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| c["title"].as_str().unwrap())
        .collect();
    assert_eq!(shown, [WORK_TITLE], "{cards}");

    let folk = |args: &[&str]| -> Vec<(String, String)> {
        let out = two.p99(args);
        out.ok();
        let mut found: Vec<(String, String)> = out.json()["people"]
            .as_array()
            .unwrap()
            .iter()
            .map(|p| {
                (
                    p["space"].as_str().unwrap().to_owned(),
                    p["username"].as_str().unwrap().to_owned(),
                )
            })
            .collect();
        found.sort();
        found
    };
    assert_eq!(
        folk(&["people", "--space", "work", "--json"]),
        [pair("work", "grace.hopper"), pair("work", "mary.jackson")]
    );
    assert_eq!(
        folk(&["people", "--json"]),
        [
            pair("main", "ada.lovelace"),
            pair("main", "grace.hopper"),
            pair("work", "grace.hopper"),
            pair("work", "mary.jackson"),
        ]
    );

    two.work_down();
    let copy = two.p99(&["list", "--space", "work", "--json"]);
    copy.ok();
    assert_eq!(titles(&copy.json(), "issues"), [pair("work", WORK_TITLE)]);
    assert!(two.main_writes().is_empty(), "{:?}", two.main_writes());
}

#[test]
fn us_sealed_001_a_write_from_the_cli_lands_only_on_its_own_spaces_card() {
    let two = Two::new("us-sealed-writes");
    two.p99(&["sync"]).ok();
    let commands: [&[&str]; 8] = [
        &["card", "comment", "BUG-1", "Seen on the export page."],
        &["card", "comment", "BUG-1", "--reply", "31", "Same here."],
        &["react", "BUG-1", "31", "👍"],
        &["assign", "BUG-1", "grace.hopper"],
        &["card", "move", "BUG-1", "--to", "Planned"],
        &["mark", "BUG-1", "check", "--note", "lgtm"],
        &["edit", "BUG-1", "--title", "Export waits for Grace"],
        &["dismiss", "BUG-1"],
    ];
    for command in commands {
        let mut args = command.to_vec();
        args.extend(["--space", "work"]);
        let before = two.work_writes().len();
        two.p99(&args).ok();
        assert!(
            two.work_writes().len() > before,
            "{args:?} reached no Worker"
        );
        assert!(
            two.main_writes().is_empty(),
            "{args:?} wrote to the other space: {:?}",
            two.main_writes()
        );
    }
    assert_eq!(
        two.work_world.lock().unwrap().items[0].title,
        "Export waits for Grace"
    );
    assert_eq!(two.main_world.lock().unwrap().items[0].title, MAIN_TITLE);
    assert_eq!(
        two.work_world.lock().unwrap().items[0].assignee.as_deref(),
        Some("grace.hopper")
    );
    assert_eq!(two.main_world.lock().unwrap().items[0].assignee, None);
}

#[test]
fn us_sealed_001_a_write_queued_offline_lands_only_on_its_own_spaces_card_after_sync() {
    let two = Two::new("us-sealed-queued");
    two.p99(&["sync"]).ok();
    two.work_down();
    let commands: [&[&str]; 5] = [
        &["card", "comment", "BUG-1", "Seen on the train."],
        &["assign", "BUG-1", "grace.hopper"],
        &["mark", "BUG-1", "check", "--note", "lgtm"],
        &["edit", "BUG-1", "--title", "Export waits offline"],
        &["card", "move", "BUG-1", "--to", "Planned"],
    ];
    for command in commands {
        let mut args = command.to_vec();
        args.extend(["--space", "work", "--json"]);
        let out = two.p99(&args);
        out.ok();
        assert_eq!(out.json()["queued"], true, "{args:?}: {}", out.stdout);
    }
    let filed = two.p99(&[
        "card",
        "new",
        "--project",
        "Shop",
        "--title",
        "Filed offline",
        "--space",
        "work",
        "--json",
    ]);
    filed.ok();
    assert_eq!(filed.json()["write"]["key"], "~6", "{}", filed.stdout);
    let queue = two.p99(&["queue", "--json"]);
    queue.ok();
    let waiting = queue.json()["writes"].as_array().unwrap().clone();
    assert_eq!(waiting.len(), 6, "{waiting:?}");
    assert!(waiting.iter().all(|w| w["space"] == "work"), "{waiting:?}");

    two.work_up();
    two.p99(&["sync"]).ok();
    assert!(
        two.main_writes().is_empty(),
        "the queue wrote to the other space: {:?}",
        two.main_writes()
    );
    let work = two.work_world.lock().unwrap().items.clone();
    assert_eq!(work[0].title, "Export waits offline");
    assert_eq!(work[0].assignee.as_deref(), Some("grace.hopper"));
    assert_eq!(work[0].mark.as_deref(), Some("check"));
    assert_eq!(work[0].label, "Planned");
    let main = two.main_world.lock().unwrap().items.clone();
    assert_eq!(main[0].title, MAIN_TITLE);
    assert_eq!(
        (main[0].assignee.clone(), main[0].mark.clone()),
        (None, None)
    );
    assert_eq!(main[0].label, "New");
    assert_eq!(
        two.work_world.lock().unwrap().comments.len(),
        1,
        "the comment reached the work card once"
    );

    two.p99(&["card", "comment", "~6", "--space", "main", "Not here."])
        .refused("~6 waits to be filed; it gets its real key once p99 sync sends it");
    assert!(two.main_writes().is_empty(), "{:?}", two.main_writes());
    two.p99(&["card", "comment", "~6", "--space", "work", "Here."])
        .ok();
    assert_eq!(
        two.work
            .calls("POST", "/_p99/v1/cards/BUG-2/comments")
            .len(),
        1
    );
}

#[test]
fn us_sealed_001_a_space_out_of_the_config_leaves_no_local_copy_and_the_others_keep_theirs() {
    let two = Two::new("us-sealed-left");
    two.p99(&["sync"]).ok();
    two.p99(&["show", "BUG-1", "--space", "work"]).ok();
    two.p99(&["show", "BUG-1", "--space", "main"]).ok();
    two.work_down();
    two.p99(&["card", "comment", "BUG-1", "--space", "work", "Waiting."])
        .ok();
    let dir = two.data();
    assert!(kept(&dir, "work") > 0, "work has no local copy");
    let main_before = kept(&dir, "main");
    assert!(main_before > 0, "main has no local copy");

    two.home.write(&config(&two.home.stub.base, None));
    let out = two.p99(&["sync", "--json"]);
    out.ok();
    assert_eq!(out.json()["left"], json!(["work"]), "{}", out.stdout);
    assert_eq!(kept(&dir, "work"), 0, "the left space's rows stay");
    assert!(!dir.join("answers").join("work").exists());
    assert!(!dir.join("files").join("work").exists());
    assert_eq!(kept(&dir, "main"), main_before, "the other space lost rows");
    let queue = two.p99(&["queue", "--json"]);
    queue.ok();
    assert_eq!(queue.json()["writes"], json!([]));

    two.home.write(&config(&Stub::closed(), None));
    let copy = two.p99(&["list", "--json"]);
    copy.ok();
    assert_eq!(
        titles(&copy.json(), "issues"),
        [pair("main", MAIN_TITLE), pair("main", "Header overlaps")]
    );
}
