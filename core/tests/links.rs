use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use p99_core::api::{Core, Event, OpenOptions};
use p99_core::card_link::Named;
use p99_core::store::{Kept, Store};
use serde_json::{Value, json};

#[path = "../../tests/cli/stub.rs"]
mod stub;

use stub::{Reply, Req, Stub};

type Cards = &'static [(&'static str, &'static str, &'static str)];

const ACME: Cards = &[
    ("BUG-1", "bug", "The total is wrong"),
    ("FTR-2", "feature", "Sort by name"),
    ("TSK-3", "task", "Write the help"),
];
const LAB: Cards = &[
    ("BUG-1", "bug", "The lamp blinks"),
    ("ASK-7", "question", "Which lamp?"),
    ("TSK-40", "task", "Order the lamps"),
];
const DOCS: Cards = &[("ASK-7", "question", "Which page?")];

fn board(cards: Cards) -> Value {
    let cards: Vec<Value> = cards
        .iter()
        .map(|(key, kind, title)| {
            json!({"key": key, "kind": kind, "status": "done", "label": "Done", "title": title, "project": "Shop", "order": "a1",
                "changed_at": "2026-12-18T08:00:00Z", "created_at": "2026-12-17T08:00:00Z", "done_at": "2026-12-18T08:00:00Z"})
        })
        .collect();
    json!({"board": {"lanes": [{"word": "new", "label": "New", "closes": false}, {"word": "done", "label": "Done", "closes": true}]},
        "cards": cards, "projects": ["Shop"], "tints": [3], "people": []})
}

fn home(name: &str, acme: &str) -> PathBuf {
    let home = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tmp")
        .join("links")
        .join(format!("{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&home);
    std::fs::create_dir_all(home.join("data")).unwrap();
    for (var, path) in p99_core::paths::homes(&home, home.join("run")) {
        unsafe { std::env::set_var(var, path) };
    }
    let file = home.join("config.toml");
    let mut config = String::from(
        "[me]\nname = \"Ada Lovelace\"\nemail = \"ada@example.com\"\n\n[door]\naddress = \"https://p99.example.com\"\n",
    );
    for (slug, url, held) in [
        ("acme", acme, true),
        ("lab", "http://127.0.0.1:9/_p99/", true),
        ("docs", "http://127.0.0.1:9/_p99/", true),
        ("left", "http://127.0.0.1:9/_p99/", false),
    ] {
        config.push_str(&format!(
            "\n[spaces.{slug}]\nname = \"{slug}\"\nurl = \"{url}\"\n"
        ));
        if held {
            config.push_str("session = \"made-up-session\"\n");
        }
    }
    config.push_str("handle = \"gone\"\n");
    std::fs::write(&file, config).unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o600)).unwrap();
        std::fs::set_permissions(home.join("data"), std::fs::Permissions::from_mode(0o700))
            .unwrap();
    }
    let mut store = Store::open(&home.join("data")).unwrap();
    for (slug, cards) in [("acme", ACME), ("lab", LAB), ("docs", DOCS), ("left", LAB)] {
        store
            .put(&Kept {
                slug: slug.to_owned(),
                name: slug.to_owned(),
                read_at: "2026-12-18T09:00:00Z".into(),
                board: board(cards),
                issues: Vec::new(),
            })
            .unwrap();
    }
    home
}

fn options(home: &Path, offline: bool) -> OpenOptions {
    OpenOptions {
        config: Some(home.join("config.toml")),
        data: Some(home.join("data")),
        offline,
    }
}

fn found(core: &Core, space: &str, written: &[&str]) -> Vec<(String, String)> {
    let written: Vec<String> = written.iter().map(|w| (*w).to_owned()).collect();
    core.card_links(space, &written)
        .unwrap()
        .into_iter()
        .map(|n| (n.written, format!("{}/{}", n.space, n.key)))
        .collect()
}

fn pairs(list: &[(&str, &str)]) -> Vec<(String, String)> {
    list.iter()
        .map(|(a, b)| ((*a).to_owned(), (*b).to_owned()))
        .collect()
}

#[test]
fn a_key_is_looked_for_in_its_own_space_first_and_elsewhere_only_when_one_space_has_it() {
    let home = home("home-first", "http://127.0.0.1:9/_p99/");
    let core = Core::open(options(&home, true), |_| {}).unwrap();
    assert_eq!(
        core.card_links("acme", &["BUG-1".into()]).unwrap(),
        [Named {
            written: "BUG-1".into(),
            space: "acme".into(),
            handle: "acme".into(),
            key: "BUG-1".into(),
            title: "The total is wrong".into(),
        }]
    );
    assert_eq!(
        found(
            &core,
            "acme",
            &[
                "BUG-1",
                "FEAT-2",
                "TASK-3",
                "TSK-40",
                "ASK-7",
                "BUG-99",
                "UTF-8",
                "lab/BUG-1",
                "lab/BUG-2",
                "nowhere/BUG-1"
            ]
        ),
        pairs(&[
            ("BUG-1", "acme/BUG-1"),
            ("FEAT-2", "acme/FTR-2"),
            ("TASK-3", "acme/TSK-3"),
            ("TSK-40", "lab/TSK-40"),
            ("lab/BUG-1", "lab/BUG-1"),
        ]),
        "ASK-7 is in two other spaces"
    );
    assert_eq!(
        found(&core, "lab", &["BUG-1", "ASK-7"]),
        pairs(&[("BUG-1", "lab/BUG-1"), ("ASK-7", "lab/ASK-7")])
    );
    assert!(core.card_links("nowhere", &["BUG-1".into()]).is_err());
}

#[test]
fn a_full_link_is_a_card_only_at_an_address_of_the_space() {
    let home = home("addresses", "https://board.acme.example/_p99/");
    let core = Core::open(options(&home, true), |_| {}).unwrap();
    assert_eq!(
        found(
            &core,
            "docs",
            &[
                "https://p99.example.com/lab/TSK-40",
                "https://board.acme.example/_p99/BUG-1",
                "p99://card/acme/BUG-1",
                "p99://card/ASK-7",
                "https://tracker.example.org/lab/TSK-40",
                "https://p99.example.com/lab/TSK-41",
                "p99://card/left/TSK-40",
                "p99://card/gone/TSK-40",
            ]
        ),
        pairs(&[
            ("https://p99.example.com/lab/TSK-40", "lab/TSK-40"),
            ("https://board.acme.example/_p99/BUG-1", "acme/BUG-1"),
            ("p99://card/acme/BUG-1", "acme/BUG-1"),
            ("p99://card/ASK-7", "docs/ASK-7"),
        ]),
        "a space the person left keeps nothing open"
    );
}

#[test]
fn a_number_under_another_kind_is_a_card_only_when_the_card_had_that_key() {
    let space = Stub::new(|req: &Req| {
        if req.path.starts_with("/_p99/api/known") {
            Reply::ok(
                json!({ "cards": { "TSK-1": { "key": "BUG-1", "title": "The total is wrong" } } }),
            )
        } else if req.path.starts_with("/_p99/api/board") {
            Reply::ok(board(ACME))
        } else {
            Reply::json(404, json!({ "error": "no such route" }))
        }
    });
    let home = home("another-kind", &format!("{}/_p99/", space.base));
    let told = Arc::new(Mutex::new(0));
    let count = Arc::clone(&told);
    let core = Core::open(options(&home, false), move |event| {
        if matches!(event, Event::LinksChanged) {
            *count.lock().unwrap() += 1;
        }
    })
    .unwrap();
    let text = ["TSK-1", "BUG-2", "IMP-3"];
    assert_eq!(found(&core, "acme", &text), []);
    let end = Instant::now() + Duration::from_secs(10);
    while *told.lock().unwrap() == 0 {
        assert!(Instant::now() < end, "waited 10 s for the space's answer");
        std::thread::sleep(Duration::from_millis(20));
    }
    for _ in 0..3 {
        assert_eq!(
            found(&core, "acme", &text),
            pairs(&[("TSK-1", "acme/BUG-1")])
        );
    }
    let asked: Vec<String> = space
        .seen()
        .into_iter()
        .map(|r| r.path)
        .filter(|p| p.contains("/known"))
        .collect();
    assert_eq!(asked.len(), 1, "each key is asked once: {asked:?}");
}
