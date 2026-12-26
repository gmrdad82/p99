use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};

use p99_core::api::{
    BoardQuery, CardRef, Core, ErrorKind, Event, OpenOptions, Settings, Theme, html,
};

static NEXT: AtomicUsize = AtomicUsize::new(0);

fn copy_tree(from: &Path, to: &Path) {
    fs::create_dir_all(to).unwrap();
    for entry in fs::read_dir(from).unwrap() {
        let entry = entry.unwrap();
        let target = to.join(entry.file_name());
        if entry.file_type().unwrap().is_dir() {
            copy_tree(&entry.path(), &target);
        } else {
            fs::copy(entry.path(), &target).unwrap();
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                fs::set_permissions(&target, fs::Permissions::from_mode(0o600)).unwrap();
            }
        }
    }
}

fn old_home() -> PathBuf {
    let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
    let home = manifest.join("tmp").join("upgrade").join(format!(
        "{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::SeqCst)
    ));
    assert!(!home.exists());
    copy_tree(&manifest.join("tests/fixtures/home-4.2.16"), &home);
    home
}

fn open(home: &Path) -> Core {
    Core::open(
        OpenOptions {
            config: Some(home.join(".config/p99/config.toml")),
            data: Some(home.join(".local/share/p99")),
            offline: true,
        },
        |_: Event| {},
    )
    .unwrap()
}

fn card(key: &str) -> CardRef {
    CardRef {
        space: "acme".into(),
        key: key.into(),
    }
}

#[test]
fn a_home_written_by_4_2_16_opens_signed_in_with_its_spaces_copy_and_queue() {
    let home = old_home();
    let core = open(&home);
    let spaces = core.spaces();
    let slugs: Vec<&str> = spaces.iter().map(|s| s.slug.as_str()).collect();
    assert_eq!(slugs, ["acme", "lab"]);
    assert_eq!(spaces[0].name, "Acme");
    assert_eq!(spaces[0].tint, Some(3));
    assert_eq!(spaces[0].read_at.as_deref(), Some("2026-12-18T09:00:00Z"));
    assert_eq!(core.signed_in().as_deref(), Some("ada@example.com"));
    let queued = core.queued().unwrap();
    assert_eq!(queued.len(), 2);
    assert_eq!(queued[0].key, "BUG-1");
    assert!(queued[0].what.starts_with("comment"), "{}", queued[0].what);
    assert!(queued[1].what.contains("In progress"), "{}", queued[1].what);
    let me = core.me();
    assert_eq!(me[0].email, "ada@example.com");
    assert_eq!(me[0].name, "Ada Lovelace");
}

#[test]
fn the_board_reads_from_the_old_copy_with_queued_writes_shown() {
    let home = old_home();
    let core = open(&home);
    let board = core
        .board(&BoardQuery {
            space: "acme".into(),
            ..BoardQuery::default()
        })
        .unwrap();
    let lanes: Vec<&str> = board.lanes.iter().map(|l| l.lane.as_str()).collect();
    assert_eq!(
        lanes,
        [
            "new",
            "planned",
            "in-progress",
            "validating",
            "releasing",
            "done"
        ]
    );
    let all: Vec<_> = board.lanes.iter().flat_map(|l| &l.cards).collect();
    let bug = all.iter().find(|c| c.key == "BUG-1").unwrap();
    assert_eq!(bug.lane, "in-progress");
    assert!(bug.queued);
    assert_eq!(bug.project.as_deref(), Some("Shop"));
    assert_eq!(bug.tint, Some(3));
    assert_eq!(bug.assignee.as_deref(), Some("grace"));
    assert_eq!(bug.due.as_deref(), Some("2026-12-20"));
    assert!(bug.last.as_ref().unwrap().agent);
    assert_eq!(
        bug.people,
        [bug.last.clone().unwrap()],
        "a copy kept before cards had people shows the last one"
    );
    let done = &board.lanes[5].cards;
    assert_eq!(done[0].key, "TSK-3");
    assert_eq!(done[0].mark.as_deref(), Some("check"));
    assert!(done[0].done_at.is_some());
    assert!(board.lanes.iter().all(|l| l.total == l.cards.len()));
    let cut = core
        .board(&BoardQuery {
            space: "acme".into(),
            done: Some(1),
            ..BoardQuery::default()
        })
        .unwrap();
    assert_eq!(cut.lanes[5].cards.len(), 1);
    assert_eq!(cut.lanes[5].cards[0].key, "TSK-3");
    assert_eq!(cut.lanes[5].total, done.len());
    let none = core
        .board(&BoardQuery {
            space: "acme".into(),
            done: Some(0),
            ..BoardQuery::default()
        })
        .unwrap();
    assert!(none.lanes[5].cards.is_empty());
    assert_eq!(none.lanes[5].total, done.len());
    for (open, full) in none.lanes[..5].iter().zip(&board.lanes[..5]) {
        assert_eq!(open.cards.len(), full.cards.len());
    }
    let blog = core
        .board(&BoardQuery {
            space: "acme".into(),
            projects: vec!["Blog".into()],
            kinds: vec!["feature".into()],
            ..BoardQuery::default()
        })
        .unwrap();
    let keys: Vec<&str> = blog
        .lanes
        .iter()
        .flat_map(|l| &l.cards)
        .map(|c| c.key.as_str())
        .collect();
    assert_eq!(keys, ["FTR-2"]);
    let projects = core.projects("acme").unwrap();
    assert_eq!(projects[0].name, "Shop");
    assert_eq!(projects[0].cards, 1);
    assert_eq!(projects[1].tint, 5);
}

#[test]
fn a_card_its_thread_people_and_search_come_from_the_old_copy() {
    let home = old_home();
    let core = open(&home);
    let detail = core.card(&card("BUG-1")).unwrap();
    assert_eq!(detail.body, "Press **Pay** and nothing happens.");
    assert_eq!(
        detail.body_html,
        "<p>Press <strong>Pay</strong> and nothing happens.</p>"
    );
    assert_eq!(detail.comments[0].body, "Seen on Safari too.");
    assert!(detail.comments[0].author.agent);
    assert_eq!(detail.comments[0].reactions[0].emoji, "👀");
    assert!(detail.comments[0].reactions[0].mine);
    assert!(
        !detail.comments[0].reactions[0]
            .givers
            .iter()
            .any(|g| g.agent)
    );
    assert_eq!(detail.events[0].said, "moved it to Planned");
    assert_eq!(detail.filed_by.as_ref().unwrap().name, "Ada Lovelace");
    let people = core.people("acme").unwrap();
    let names: Vec<&str> = people.iter().map(|p| p.username.as_str()).collect();
    assert_eq!(names, ["ada", "grace"]);
    assert_eq!(
        people[1].projects.as_deref(),
        Some(&["Shop".to_owned()][..])
    );
    let found = core.search("checkout").unwrap();
    assert_eq!(found[0].key, "BUG-1");
    assert_eq!(
        core.card(&card("BUG-99")).unwrap_err().kind,
        ErrorKind::NoCard
    );
}

#[test]
fn writes_and_settings_answer_plainly_when_opened_offline() {
    let home = old_home();
    let core = open(&home);
    let err = core
        .set_due(&card("BUG-1"), Some("2026-13-40"))
        .unwrap_err();
    assert_eq!(err.kind, ErrorKind::Invalid);
    let err = core
        .set_due(&card("BUG-1"), Some("2026-12-24"))
        .unwrap_err();
    assert_eq!(err.kind, ErrorKind::Offline);
    assert_eq!(
        core.board(&BoardQuery {
            space: "nope".into(),
            ..BoardQuery::default()
        })
        .unwrap_err()
        .kind,
        ErrorKind::NoSpace
    );
    assert_eq!(core.settings().go_with, p99_core::config::Builder::Claude);
    assert_eq!(core.settings().theme, Theme::System);
    assert_eq!(core.settings().font, p99_core::config::Font::Default);
    assert_eq!(
        core.settings().code_font,
        p99_core::config::CodeFont::JetbrainsMono
    );
    core.set_settings(&Settings {
        theme: Theme::Dark,
        font: p99_core::config::Font::System,
        code_font: p99_core::config::CodeFont::System,
        notifications: false,
        auto_update: true,
        rail: p99_core::config::Rail::Folded,
        waiting: p99_core::config::Order::Newest,
        go_with: p99_core::config::Builder::Codex,
    })
    .unwrap();
    let again = open(&home);
    assert_eq!(again.settings().rail, p99_core::config::Rail::Folded);
    assert_eq!(again.settings().waiting, p99_core::config::Order::Newest);
    assert_eq!(again.settings().go_with, p99_core::config::Builder::Codex);
    assert_eq!(again.settings().theme, Theme::Dark);
    assert_eq!(again.settings().font, p99_core::config::Font::System);
    assert_eq!(
        again.settings().code_font,
        p99_core::config::CodeFont::System
    );
    assert!(!again.settings().notifications);
    assert!(again.settings().auto_update);
    again.set_auto_update(false).unwrap();
    assert!(!open(&home).settings().auto_update);
    assert_eq!(again.queued().unwrap().len(), 2);
    assert_eq!(again.spaces().len(), 2);
}

#[test]
fn markdown_renders_to_safe_html() {
    assert_eq!(
        html("# Hi\n\n- one\n- `two`\n\n[x](javascript:alert(1)) <b>"),
        "<h1>Hi</h1><ul><li><p>one</p></li><li><p><code>two</code></p></li></ul><p>[x](javascript:alert(1)) &lt;b&gt;</p>"
    );
}

#[test]
fn waiting_is_the_spaces_own_answer_kept_in_the_copy_and_read_offline() {
    let home = old_home();
    assert!(open(&home).waiting().unwrap().is_empty());
    let local = p99_core::local::Local::at(home.join(".local/share/p99"));
    let answer: p99_core::one_board::Waiting = serde_json::from_value(serde_json::json!({
        "count": 3,
        "cards": [
            {"key": "FTR-2", "kind": "feature", "project": "Blog", "status": "validating", "label": "Validating",
             "lane": 3, "title": "RSS feed", "reporter": {"name": null, "username": null},
             "created_at": "2026-12-01T00:00:00Z", "changed_at": "2026-12-01T00:00:00Z", "changed_by": null, "comments": 0},
            {"key": "BUG-1", "kind": "bug", "project": "Shop", "status": "in-progress", "label": "In progress",
             "lane": 2, "title": "Checkout", "reporter": {"name": null, "username": null},
             "created_at": "2026-12-01T00:00:00Z", "changed_at": "2026-12-01T00:00:00Z", "changed_by": null,
             "comments": 1, "reason": "mention"},
            {"key": "TSK-40", "kind": "task", "project": "Shop", "status": "planned", "label": "Planned",
             "lane": 1, "title": "Only on the server", "reporter": {"name": null, "username": null},
             "created_at": "2026-12-01T00:00:00Z", "changed_at": "2026-12-01T00:00:00Z", "changed_by": null,
             "comments": 0, "reason": "due", "due": "2026-12-19"}
        ]
    }))
    .unwrap();
    local.keep_waiting("acme", &answer).unwrap();
    let core = open(&home);
    let waiting = core.waiting().unwrap();
    let shown: Vec<(&str, &str)> = waiting
        .iter()
        .map(|w| (w.card.key.as_str(), w.reason.as_str()))
        .collect();
    assert_eq!(
        shown,
        [
            ("TSK-40", "due"),
            ("BUG-1", "mention"),
            ("FTR-2", "validating")
        ]
    );
    assert!(waiting[1].card.queued);
    assert_eq!(waiting[0].card.title, "Only on the server");
    assert!(waiting.iter().all(|w| w.waits_at.is_none()));
}

#[test]
fn a_config_written_before_the_link_wish_loads_and_saves_without_one() {
    use p99_core::config::Config;
    let home = old_home();
    let file = home.join(".config/p99/config.toml");
    let before = fs::read_to_string(&file).unwrap();
    assert!(!before.contains("link"), "{before}");
    let config = Config::load_from(&file).unwrap();
    assert_eq!(config.accounts.len(), 2);
    for account in config.accounts.values() {
        assert_eq!(account.link, None);
        assert!(!account.linked() && !account.unlinked());
    }
    assert_eq!(config.accounts["acme"].handle.as_deref(), Some("acme"));
    config.save_to(&file).unwrap();
    let saved = fs::read_to_string(&file).unwrap();
    assert!(!saved.contains("link"), "{saved}");
    let mut again = Config::load_from(&file).unwrap();
    assert_eq!(again.accounts["acme"].handle.as_deref(), Some("acme"));
    again.accounts.get_mut("acme").unwrap().link = Some("self".into());
    again.accounts.get_mut("lab").unwrap().link = Some("none".into());
    again.save_to(&file).unwrap();
    let wished = Config::load_from(&file).unwrap();
    assert!(wished.accounts["acme"].linked());
    assert!(wished.accounts["lab"].unlinked());
    assert_eq!(
        wished.accounts["acme"].session,
        config.accounts["acme"].session
    );
    let core = open(&home);
    let slugs: Vec<String> = core.spaces().into_iter().map(|s| s.slug).collect();
    assert_eq!(slugs, ["acme", "lab"]);
}
