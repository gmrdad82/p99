use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use p99_core::api::more::DoneQuery;
use p99_core::api::{BoardQuery, CardRef, Core, OpenOptions};
use p99_core::store::{Kept, Store};
use serde_json::{Value, json};

static NEXT: AtomicUsize = AtomicUsize::new(0);

const LANES: [(&str, &str); 6] = [
    ("new", "New"),
    ("planned", "Planned"),
    ("in-progress", "In progress"),
    ("validating", "Validating"),
    ("releasing", "Releasing"),
    ("done", "Done"),
];

fn card(n: usize) -> Value {
    let (word, label) = LANES[n % 6];
    json!({"key": format!("BUG-{n}"), "kind": "bug", "status": word, "label": label, "title": format!("Card {n}"),
        "project": "Shop", "order": format!("a{n:04}"), "changed_at": "2026-12-18T08:00:00Z",
        "created_at": "2026-12-17T08:00:00Z", "done_at": (word == "done").then_some("2026-12-18T08:00:00Z")})
}

fn home(spaces: &[&str], read: &[&str]) -> PathBuf {
    let home = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tmp")
        .join("opening")
        .join(format!(
            "{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::SeqCst)
        ));
    assert!(!home.exists());
    std::fs::create_dir_all(home.join("data")).unwrap();
    let mut config = String::from("[me]\nname = \"Ada Lovelace\"\nemail = \"ada@example.com\"\n");
    for slug in spaces {
        config.push_str(&format!(
            "[spaces.{slug}]\nname = \"{slug}\"\nurl = \"https://{slug}.example.com\"\nsession = \"made-up-session\"\n"
        ));
    }
    let file = home.join("config.toml");
    std::fs::write(&file, config).unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o600)).unwrap();
        std::fs::set_permissions(home.join("data"), std::fs::Permissions::from_mode(0o700))
            .unwrap();
    }
    let mut store = Store::open(&home.join("data")).unwrap();
    for slug in read {
        store
            .put(&Kept {
                slug: (*slug).to_owned(),
                name: (*slug).to_owned(),
                read_at: "2026-12-18T09:00:00Z".into(),
                board: json!({
                    "board": {"lanes": LANES.iter().map(|(word, label)| json!({"word": word, "label": label, "closes": *word == "done"})).collect::<Vec<_>>()},
                    "cards": (1..=300).map(card).collect::<Vec<_>>(),
                    "projects": ["Shop"], "tints": [3], "cursor": "c|1",
                    "people": [{"username": "ada", "name": "Ada Lovelace", "role": "owner"}],
                }),
                issues: Vec::new(),
            })
            .unwrap();
    }
    home
}

fn still(home: &Path) -> (Core, Arc<Mutex<usize>>) {
    let heard = Arc::new(Mutex::new(0));
    let count = Arc::clone(&heard);
    let core = Core::open_still(
        OpenOptions {
            config: Some(home.join("config.toml")),
            data: Some(home.join("data")),
            offline: false,
        },
        move |_| *count.lock().unwrap() += 1,
    )
    .unwrap();
    (core, heard)
}

fn of(space: &str) -> BoardQuery {
    BoardQuery {
        space: space.into(),
        done: Some(50),
        ..BoardQuery::default()
    }
}

#[test]
fn the_page_on_show_comes_from_one_reading_of_its_own_space_before_anything_is_asked() {
    let home = home(&["acme", "lab", "moss"], &["acme", "lab", "moss"]);
    let (core, heard) = still(&home);
    let spaces = core.spaces();
    assert_eq!(spaces.len(), 3);
    assert!(
        spaces
            .iter()
            .all(|s| s.read_at.as_deref() == Some("2026-12-18T09:00:00Z"))
    );
    assert_eq!(core.shelf_reads(), 0, "a list of spaces reads no card");
    assert!(!core.at_hand("acme"));
    let board = core.board(&of("acme")).unwrap();
    assert_eq!(
        board.lanes.iter().map(|l| l.cards.len()).sum::<usize>(),
        300
    );
    assert_eq!(board.lanes[0].cards[0].key, "BUG-6");
    let done = core
        .done(&DoneQuery {
            board: of("acme"),
            period: "this-year".into(),
            from: None,
            to: None,
        })
        .unwrap();
    assert_eq!(done.label, "Done");
    assert_eq!(core.projects("acme").unwrap()[0].cards, 250);
    assert_eq!(core.people("acme").unwrap()[0].username, "ada");
    assert_eq!(core.project_activity("acme").unwrap().len(), 1);
    let opened = core
        .card(&CardRef {
            space: "acme".into(),
            key: "BUG-7".into(),
        })
        .unwrap();
    assert_eq!(opened.summary.title, "Card 7");
    assert!(!opened.read, "its details were never read on this device");
    assert_eq!(core.shelf_reads(), 1);
    assert!(core.at_hand("acme") && !core.at_hand("lab"));
    assert_eq!(*heard.lock().unwrap(), 0, "nothing was started for it");
}

#[test]
fn a_change_another_program_kept_shows_at_the_next_look_and_a_forgotten_space_shows_nothing() {
    let home = home(&["acme"], &["acme"]);
    let (core, _) = still(&home);
    core.board(&of("acme")).unwrap();
    let mut other = Store::open(&home.join("data")).unwrap();
    let mut changed = card(6);
    changed["title"] = json!("A new title");
    other.set_card("acme", 6, Some(&changed), None).unwrap();
    assert!(!core.at_hand("acme"));
    assert_eq!(
        core.board(&of("acme")).unwrap().lanes[0].cards[0].title,
        "A new title"
    );
    other.forget("acme").unwrap();
    let gone = core.board(&of("acme")).unwrap();
    assert_eq!(gone.read_at, None);
    assert!(gone.lanes.iter().all(|lane| lane.cards.is_empty()));
}

#[test]
fn a_space_never_read_here_says_so_and_is_not_an_empty_board() {
    let home = home(&["acme", "lab"], &["acme"]);
    let (core, _) = still(&home);
    assert_eq!(core.spaces()[1].read_at, None);
    assert_eq!(core.board(&of("lab")).unwrap().read_at, None);
    assert_eq!(core.waiting_unread(), ["acme", "lab"]);
    let store = Store::open(&home.join("data")).unwrap();
    store
        .set_waiting("acme", &json!({"count": 0, "cards": []}))
        .unwrap();
    assert_eq!(core.waiting_unread(), ["lab"]);
    assert!(core.waiting().unwrap().is_empty());
}

#[test]
fn a_space_s_icon_comes_from_its_own_row_without_reading_a_card() {
    let home = home(&["acme", "lab"], &["acme", "lab"]);
    let mut store = Store::open(&home.join("data")).unwrap();
    assert_eq!(store.icon("acme").unwrap(), None);
    store
        .put(&Kept {
            slug: "acme".into(),
            name: "acme".into(),
            read_at: "2026-12-18T09:00:00Z".into(),
            board: json!({
                "board": {"lanes": []}, "cards": [card(1)], "projects": ["Shop"], "tints": [3],
                "icon": "/_p99/api/icons/space?v=ab12", "icons": ["/_p99/api/icons/1?v=cd34"],
            }),
            issues: Vec::new(),
        })
        .unwrap();
    assert_eq!(
        store.icon("acme").unwrap().as_deref(),
        Some("/_p99/api/icons/space?v=ab12")
    );
    assert_eq!(store.icon("lab").unwrap(), None);
    let shown = store.shown("acme").unwrap().unwrap().board;
    assert_eq!(shown.icons, [Some("/_p99/api/icons/1?v=cd34".to_owned())]);
}

#[test]
fn a_space_and_a_project_with_an_icon_not_kept_yet_are_listed_at_once() {
    p99_core::paths::sandbox(Path::new(env!("CARGO_MANIFEST_DIR")));
    let home = home(&["acme", "lab"], &["lab"]);
    Store::open(&home.join("data"))
        .unwrap()
        .put(&Kept {
            slug: "acme".into(),
            name: "acme".into(),
            read_at: "2026-12-18T09:00:00Z".into(),
            board: json!({
                "board": {"lanes": []}, "cards": [], "projects": ["Shop"], "tints": [3],
                "icon": "/_p99/api/icons/space?v=ab12", "icons": ["/_p99/api/icons/1?v=cd34"],
            }),
            issues: Vec::new(),
        })
        .unwrap();
    let (said, listed) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let (core, _) = still(&home);
        for _ in 0..2 {
            said.send((core.spaces().len(), core.projects("acme").unwrap().len()))
                .unwrap();
        }
    });
    let wait = std::time::Duration::from_secs(5);
    assert_eq!(listed.recv_timeout(wait), Ok((2, 1)));
    assert_eq!(listed.recv_timeout(wait), Ok((2, 1)));
}
