use std::collections::BTreeSet;
use std::io::ErrorKind as IoKind;
use std::net::TcpListener;
use std::path::Path;
use std::sync::{Arc, Mutex};

use super::*;
use crate::api::Core;

fn day() -> Clock {
    Clock::on(crate::card::civil_day("2026-12-19").unwrap())
}

fn folder(name: &str) -> PathBuf {
    crate::paths::base(crate::paths::Kind::Cache)
        .join("p99-demo-tests")
        .join(name)
}

fn demo(name: &str) -> (Demo, Arc<Mutex<Vec<Event>>>) {
    let heard = Arc::new(Mutex::new(Vec::new()));
    let kept = Arc::clone(&heard);
    let demo = Demo::with(day(), Some(folder(name)), move |e| {
        kept.lock().unwrap().push(e)
    });
    (demo, heard)
}

fn card(space: &str, key: &str) -> CardRef {
    CardRef {
        space: space.into(),
        key: key.into(),
    }
}

fn board(demo: &Demo, space: &str) -> Board {
    demo.board(&BoardQuery {
        space: space.into(),
        ..Default::default()
    })
    .unwrap()
}

fn lane_of(demo: &Demo, space: &str, key: &str) -> String {
    board(demo, space)
        .lanes
        .into_iter()
        .find(|l| l.cards.iter().any(|c| c.key == key))
        .map(|l| l.lane)
        .unwrap_or_default()
}

#[test]
fn the_sample_holds_a_whole_board_for_every_screen() {
    let (demo, _) = demo("whole");
    let spaces = demo.spaces();
    assert!(spaces.len() >= 2, "{spaces:?}");
    let tints: BTreeSet<_> = spaces.iter().map(|s| s.tint).collect();
    assert_eq!(tints.len(), spaces.len(), "each space its own colour");
    let mut cards = 0;
    let mut kinds = BTreeSet::new();
    for space in &spaces {
        assert!(!demo.projects(&space.slug).unwrap().is_empty());
        for lane in board(&demo, &space.slug).lanes {
            cards += lane.total;
            kinds.extend(lane.cards.iter().map(|c| c.kind.clone()));
        }
    }
    assert!(cards >= 40, "{cards} cards");
    assert_eq!(kinds.len(), KINDS.len(), "{kinds:?}");
    let first = board(&demo, &spaces[0].slug);
    assert!(
        first.lanes.iter().all(|l| l.total > 0),
        "every lane holds cards"
    );
    let all: Vec<CardSummary> = first.lanes.into_iter().flat_map(|l| l.cards).collect();
    assert!(all.iter().any(|c| c.due.is_some()));
    assert!(all.iter().any(|c| c.mark.as_deref() == Some("check")));
    assert!(all.iter().any(|c| c.mark.as_deref() == Some("cross")));
    assert!(
        all.iter()
            .any(|c| c.assignee_avatar.as_ref().is_some_and(|p| p.is_file()))
    );
    let detail = demo.card(&card("juniper", "BUG-12")).unwrap();
    let reactions: Vec<_> = detail.comments.iter().flat_map(|c| &c.reactions).collect();
    assert!(reactions.iter().all(|r| r.givers.len() == r.by.len()));
    assert!(
        reactions
            .iter()
            .flat_map(|r| &r.givers)
            .any(|g| g.agent && g.via.as_deref() == Some("codex"))
    );
    assert!(detail.comments.iter().any(|c| c.body.contains("@tomas.r")));
    assert!(detail.comments.iter().any(|c| c.parent.is_some()));
    let image = detail
        .attachments
        .iter()
        .find(|a| a.content_type == "image/png")
        .unwrap();
    assert!(image.path.as_ref().unwrap().is_file());
    let people = demo.people("juniper").unwrap();
    assert!(
        people
            .iter()
            .all(|p| p.avatar.as_ref().is_some_and(|a| a.is_file()))
    );
    let waiting = demo.waiting().unwrap();
    assert!(waiting.len() >= 3);
    assert!(waiting[0].pinned, "the pinned card leads");
    assert!(waiting.iter().any(|w| w.reason == "ask" && w.ask.is_some()));
    assert!(!demo.codes("juniper").unwrap().is_empty());
    assert!(!demo.agent_activity("7d").unwrap().is_empty());
}

#[test]
fn due_days_and_times_follow_today_alone() {
    let (a, _) = demo("today-a");
    let later = Demo::with(Clock::on(day().day() + 40), Some(folder("today-b")), |_| {});
    let due = |d: &Demo| {
        d.card(&card("juniper", "BUG-12"))
            .unwrap()
            .summary
            .due
            .unwrap()
    };
    assert_eq!(due(&a), "2026-12-20");
    assert_eq!(due(&later), "2027-01-29");
    let (again, _) = demo("today-c");
    let whole = |d: &Demo| {
        let detail = d.card(&card("juniper", "BUG-12")).unwrap();
        (
            serde_json::to_string(&board(d, "juniper")).unwrap(),
            serde_json::to_string(&detail).unwrap(),
            serde_json::to_string(&d.waiting().unwrap()).unwrap(),
        )
    };
    let (left, right) = (whole(&a), whole(&again));
    assert_eq!(
        left.0.replace("today-a", ""),
        right.0.replace("today-c", "")
    );
    assert_eq!(
        left.1.replace("today-a", ""),
        right.1.replace("today-c", "")
    );
    assert_eq!(
        left.2.replace("today-a", ""),
        right.2.replace("today-c", "")
    );
    let stamp = a.card(&card("juniper", "BUG-12")).unwrap().created_at;
    assert_eq!(
        stamp,
        again.card(&card("juniper", "BUG-12")).unwrap().created_at
    );
}

#[test]
fn every_write_lands_in_memory_and_reset_brings_the_sample_back() {
    let (demo, heard) = demo("writes");
    let bug = card("juniper", "BUG-31");
    demo.move_card(
        &bug,
        &MoveTo {
            lane: "done".into(),
            ..Default::default()
        },
    )
    .unwrap();
    assert_eq!(lane_of(&demo, "juniper", "BUG-31"), "done");
    assert!(
        heard
            .lock()
            .unwrap()
            .iter()
            .any(|e| matches!(e, Event::BoardChanged { space } if space == "juniper"))
    );
    demo.comment(
        &bug,
        &NewComment {
            body: "Seen it, @jun.".into(),
            ..Default::default()
        },
    )
    .unwrap();
    demo.set_mark(&bug, Some("check"), None).unwrap();
    demo.assign(&bug, Some("lena.b")).unwrap();
    demo.set_due(&bug, Some("2026-12-24")).unwrap();
    let shown = demo.card(&bug).unwrap();
    assert_eq!(shown.comments.last().unwrap().body, "Seen it, @jun.");
    assert_eq!(shown.summary.mark.as_deref(), Some("check"));
    assert_eq!(shown.summary.assignee.as_deref(), Some("lena.b"));
    assert_eq!(shown.summary.due.as_deref(), Some("2026-12-24"));
    let uid = demo
        .new_card(&NewCard {
            space: "juniper".into(),
            project: "Checkout".into(),
            kind: "bug".into(),
            title: "Gift card balance hides behind the keyboard".into(),
            body: String::new(),
        })
        .unwrap();
    let filed = heard
        .lock()
        .unwrap()
        .iter()
        .find_map(|e| match e {
            Event::CardFiled {
                client_uid, key, ..
            } if *client_uid == uid => key.clone(),
            _ => None,
        })
        .unwrap();
    assert_eq!(lane_of(&demo, "juniper", &filed), "new");
    demo.pin(&card("juniper", "BUG-31"), true).unwrap();
    assert!(
        demo.waiting()
            .unwrap()
            .iter()
            .any(|w| w.card.key == "BUG-31" && w.pinned)
    );
    demo.dismiss(&card("juniper", "BUG-24")).unwrap();
    assert!(
        !demo
            .waiting()
            .unwrap()
            .iter()
            .any(|w| w.card.key == "BUG-24")
    );
    demo.react(&card("juniper", "BUG-12"), 103, "🎉", true)
        .unwrap();
    demo.set_sorts(&SortPrefs {
        sort_spaces: Some("manual".into()),
        sort_projects: None,
        space_order: Some(vec!["lantern".into(), "studio".into(), "juniper".into()]),
    })
    .unwrap();
    assert_eq!(demo.spaces()[0].slug, "lantern");
    demo.reset();
    assert_eq!(lane_of(&demo, "juniper", "BUG-31"), "new");
    assert_eq!(lane_of(&demo, "juniper", &filed), "");
    assert_eq!(demo.spaces()[0].slug, "juniper");
    assert!(
        demo.waiting()
            .unwrap()
            .iter()
            .any(|w| w.card.key == "BUG-24")
    );
    assert!(demo.card(&bug).unwrap().summary.mark.is_none());
}

#[test]
fn every_open_card_of_yours_with_a_due_day_waits_soonest_first_until_seen_undated_or_done() {
    let (demo, _) = demo("due-waits");
    let mine = card("juniper", "BUG-31");
    let listed = || demo.waiting().unwrap();
    let at = |key: &str| listed().iter().position(|w| w.card.key == key);
    assert_eq!(at("BUG-31"), None);
    demo.set_due(&mine, Some("2027-06-01")).unwrap();
    assert_eq!(at("BUG-31"), None, "someone else's card");
    demo.assign(&mine, Some("mira")).unwrap();
    let found = listed();
    let place = found.iter().position(|w| w.card.key == "BUG-31").unwrap();
    assert_eq!(found[place].reason, "due");
    let days: Vec<_> = found
        .iter()
        .skip_while(|w| w.pinned)
        .map(|w| w.card.due.clone())
        .collect();
    let dated = days.iter().take_while(|d| d.is_some()).count();
    assert!(dated >= 4, "{days:?}");
    assert!(days[..dated].is_sorted(), "{days:?}");
    assert!(days[dated..].iter().all(Option::is_none), "{days:?}");
    demo.dismiss(&mine).unwrap();
    assert_eq!(at("BUG-31"), None, "seen");
    demo.undismiss(&mine).unwrap();
    assert!(at("BUG-31").is_some());
    demo.set_due(&mine, None).unwrap();
    assert_eq!(at("BUG-31"), None, "no day");
}

#[test]
fn a_mark_ends_the_wait_for_one_and_clearing_it_brings_the_card_back() {
    let (demo, _) = demo("marked");
    let reason = |key: &str| {
        demo.waiting()
            .unwrap()
            .into_iter()
            .find(|w| w.card.key == key)
            .map(|w| w.reason)
    };
    let checked = card("juniper", "FTR-14");
    assert_eq!(reason("FTR-14").as_deref(), Some("check"));
    demo.set_mark(&checked, Some("check"), None).unwrap();
    assert_eq!(reason("FTR-14"), None);
    demo.pin(&checked, true).unwrap();
    assert_eq!(reason("FTR-14").as_deref(), Some("pinned"));
    demo.pin(&checked, false).unwrap();
    demo.set_mark(&checked, None, None).unwrap();
    assert_eq!(reason("FTR-14").as_deref(), Some("check"));
    assert_eq!(
        reason("BUG-24").as_deref(),
        Some("reply"),
        "a marked card still waits for a reply"
    );
}

#[test]
fn what_needs_the_world_says_so_in_one_sentence() {
    let core = Core::sample(Demo::with(day(), Some(folder("refused")), |_| {}));
    for refused in [
        core.ask_code("ada@example.com").err(),
        core.sign_in("ada@example.com", "123456").err(),
        core.join("p99c-made-up", None).err(),
        core.sign_out().err(),
    ] {
        let error = refused.unwrap();
        assert_eq!(error.kind, ErrorKind::Refused);
        assert_eq!(error.message, NO_SIGN_IN);
    }
    let invite = Invite {
        name: "Grace Hopper".into(),
        email: "grace@example.com".into(),
        role: Role::Editor,
        projects: Vec::new(),
    };
    assert_eq!(
        core.invite("juniper", &invite).unwrap_err().message,
        NO_INVITE
    );
    assert!(core.queued().unwrap().is_empty());
    assert!(core.is_demo());
}

fn tree(dir: &Path) -> Vec<(PathBuf, Vec<u8>)> {
    let mut out = Vec::new();
    let Ok(entries) = std::fs::read_dir(dir) else {
        return out;
    };
    for entry in entries.flatten() {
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

#[test]
fn the_sample_opens_no_socket_and_leaves_the_config_and_local_copy_alone() {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let port = listener.local_addr().unwrap().port();
    let home = crate::paths::base(crate::paths::Kind::Config).join("p99");
    std::fs::create_dir_all(&home).unwrap();
    let config = crate::config::path();
    std::fs::create_dir_all(config.parent().unwrap()).unwrap();
    std::fs::write(
        &config,
        format!(
            "[door]\nurl = \"http://127.0.0.1:{port}\"\nemail = \"ada@example.com\"\n\n[spaces.shop]\nname = \"Example Shop\"\nurl = \"http://127.0.0.1:{port}\"\nkey = \"made-up-key\"\n"
        ),
    )
    .unwrap();
    let data = crate::local::data_dir();
    std::fs::create_dir_all(&data).unwrap();
    std::fs::write(data.join("p99.db"), b"the real local copy").unwrap();
    let before = (tree(config.parent().unwrap()), tree(&data));

    let core = Core::open_demo(|_| {});
    let space = "juniper";
    let bug = card(space, "BUG-12");
    let _ = core.spaces();
    let _ = core.board(&BoardQuery {
        space: space.into(),
        ..Default::default()
    });
    let _ = core.card(&bug);
    let _ = core.card_more(&bug);
    let _ = core.waiting();
    let _ = core.search("coupon");
    let _ = core.people(space);
    let _ = core.me();
    let _ = core.profile();
    let _ = core.codes(space);
    let _ = core.connections(space);
    let _ = core.end_connection(space, 4);
    let _ = core.shared_connections();
    let _ = core.add_to_connection(9, "lantern");
    let _ = core.remove_from_connection(9, "lantern");
    let _ = core.end_shared_connection(9);
    let _ = core.project_activity(space);
    let _ = core.attachment(&bug, 1);
    core.sync_now();
    let _ = core.move_card(
        &bug,
        &MoveTo {
            lane: "validating".into(),
            ..Default::default()
        },
    );
    let _ = core.comment(
        &bug,
        &NewComment {
            body: "Looks right now.".into(),
            ..Default::default()
        },
    );
    let _ = core.set_mark(&bug, Some("check"), None);
    let _ = core.assign(&bug, Some("jun"));
    let _ = core.pin(&bug, true);
    let _ = core.dismiss(&card(space, "BUG-24"));
    let _ = core.answer_ask(&card(space, "FTR-17"), true, None, None, Some("codex"));
    let _ = core.set_settings(&Settings {
        theme: Theme::Dark,
        font: crate::config::Font::System,
        code_font: crate::config::CodeFont::System,
        notifications: true,
        auto_update: true,
        rail: crate::config::Rail::Folded,
        waiting: crate::config::Order::Newest,
        go_with: crate::config::Builder::Codex,
    });
    let _ = core.set_profile(&ProfileEdit {
        name: Some("Ada Lovelace".into()),
        username: None,
    });
    let _ = core.set_sorts(&SortPrefs {
        sort_spaces: Some("manual".into()),
        sort_projects: None,
        space_order: Some(vec!["studio".into()]),
    });
    let _ = core.ask_code("ada@example.com");
    let _ = core.sign_in("ada@example.com", "123456");
    let _ = core.join("p99c-made-up", None);
    let _ = core.join_door("shop", "p99c-made-up", None);
    let _ = core.door_spaces();
    let _ = core.set_push_token("00ff", "sandbox", "iPhone");
    let _ = core.store_secret("door.token", "made-up");
    let _ = core.sign_out();
    let _ = core.invite(
        space,
        &Invite {
            name: "Grace Hopper".into(),
            email: "grace@example.com".into(),
            role: Role::Editor,
            projects: Vec::new(),
        },
    );
    #[cfg(not(any(target_os = "ios", target_os = "android")))]
    let _ = core.check_for_updates();
    let _ = core.reset_demo();
    drop(core);
    std::thread::sleep(std::time::Duration::from_millis(200));

    match listener.accept() {
        Err(e) if e.kind() == IoKind::WouldBlock => {}
        Ok((_, from)) => panic!("the sample data opened a socket, from {from}"),
        Err(e) => panic!("{e}"),
    }
    let after = (tree(config.parent().unwrap()), tree(&data));
    assert!(before == after, "the config or the local copy changed");
    std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
    std::thread::sleep(std::time::Duration::from_millis(50));
    assert!(
        listener.accept().is_ok(),
        "the listener hears a real connection"
    );
}

#[test]
fn a_sample_card_shows_everyone_who_took_part_newest_first() {
    let demo = Demo::bare();
    let cards: Vec<_> = demo
        .spaces()
        .iter()
        .flat_map(|s| board(&demo, &s.slug).lanes)
        .flat_map(|l| l.cards)
        .collect();
    assert!(cards.len() > 20);
    for card in &cards {
        assert_eq!(card.last.as_ref(), card.people.first(), "{}", card.key);
        let mut once = std::collections::HashSet::new();
        for p in &card.people {
            assert!(
                once.insert((
                    p.username.clone(),
                    p.agent.then(|| crate::agents::known(p.via.as_deref()).id)
                )),
                "{}: {} is there twice",
                card.key,
                p.name
            );
        }
    }
    let of = |key: &str| {
        cards
            .iter()
            .find(|c| c.key == key)
            .unwrap()
            .people
            .iter()
            .map(|p| {
                (
                    p.username.as_deref().unwrap_or(""),
                    p.agent,
                    p.via.as_deref(),
                )
            })
            .collect::<Vec<_>>()
    };
    assert_eq!(
        of("FTR-17"),
        [
            ("mira", true, Some("claude")),
            ("mira", true, Some("astra")),
            ("mira", false, None)
        ]
    );
    assert_eq!(
        of("BUG-24"),
        [
            ("tomas.r", false, None),
            ("mira", true, Some("claude")),
            ("lena.b", false, None),
            ("jun", true, Some("codex")),
            ("mira", false, None)
        ]
    );
    let bug = CardRef {
        space: cards
            .iter()
            .find(|c| c.key == "BUG-24")
            .unwrap()
            .space
            .clone(),
        key: "BUG-24".into(),
    };
    demo.move_card(
        &bug,
        &MoveTo {
            lane: "in-progress".into(),
            ..Default::default()
        },
    )
    .unwrap();
    let after = demo.card(&bug).unwrap().summary.people;
    assert_eq!(
        after
            .iter()
            .map(|p| (p.username.as_deref().unwrap_or(""), p.agent))
            .collect::<Vec<_>>(),
        [
            ("mira", false),
            ("tomas.r", false),
            ("mira", true),
            ("lena.b", false),
            ("jun", true)
        ]
    );
}

#[test]
fn the_sample_lists_connections_per_space_and_ends_only_a_live_one() {
    let (demo, _) = demo("connections");
    let juniper = demo.connections("juniper").unwrap();
    assert!(juniper.everyone);
    assert_eq!(juniper.connections.len(), 4);
    assert!(juniper.connections[0].yours);
    assert_eq!(juniper.connections[1].via.as_deref(), Some("chatgpt"));
    let old = juniper
        .connections
        .iter()
        .find(|c| c.ended_at.is_some())
        .unwrap();
    assert_eq!(old.ended_by.as_deref(), Some("old_token"));
    let connect = juniper.connect.unwrap();
    assert!(connect.shared);
    assert_eq!(connect.address, "https://p99.example.com/mcp");
    assert_eq!(connect.ways.len(), 3);
    assert!(demo.connections("lantern").unwrap().connections.is_empty());
    assert!(demo.connections("nope").is_err());

    assert!(demo.end_connection("juniper", old.id).is_err());
    demo.end_connection("juniper", 4).unwrap();
    assert!(demo.end_connection("juniper", 4).is_err());
    assert_eq!(demo.connections("juniper").unwrap().connections.len(), 3);
    assert_eq!(demo.connections("studio").unwrap().connections.len(), 1);
}

#[test]
fn the_samples_one_connector_takes_a_space_on_and_off_and_ends_everywhere() {
    let (demo, _) = demo("one-connector");
    let mine = |space: &str| {
        demo.connections(space)
            .unwrap()
            .connections
            .iter()
            .filter(|c| c.yours && c.client == "Claude")
            .count()
    };
    let reach = |id: i64| -> Vec<String> {
        demo.shared_connections()
            .one(id)
            .map(|one| one.live().map(|s| s.space.clone()).collect())
            .unwrap_or_default()
    };
    assert_eq!(reach(9), ["juniper", "studio"]);
    assert_eq!(
        (mine("juniper"), mine("studio"), mine("lantern")),
        (1, 1, 0)
    );
    assert!(demo.add_to_connection(9, "studio").is_err());
    demo.add_to_connection(9, "lantern").unwrap();
    assert_eq!((reach(9).len(), mine("lantern")), (3, 1));
    assert_eq!(demo.remove_from_connection(9, "studio").unwrap().left, 2);
    assert!(demo.remove_from_connection(9, "studio").is_err());
    assert_eq!(mine("studio"), 0);
    demo.end_connection("juniper", 4).unwrap();
    assert_eq!(reach(9), ["lantern"]);
    assert!(demo.end_shared_connection(5).is_err(), "it ended before");
    demo.end_shared_connection(9).unwrap();
    assert_eq!((reach(9).len(), mine("lantern")), (0, 0));
    assert_eq!(demo.remove_from_connection(8, "juniper").unwrap().left, 0);
    assert!(demo.shared_connections().one(8).is_err());
}

#[test]
fn a_comment_keeps_its_files_under_it_and_an_unreadable_one_writes_nothing() {
    let demo = Demo::bare();
    let bug = card("juniper", "BUG-31");
    let before = demo.card(&bug).unwrap();
    let here = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
    let said = |files| NewComment {
        body: "Look at the face.".into(),
        files,
        ..Default::default()
    };
    let gone = said(vec![here.join("gone.png")]);
    assert!(demo.comment(&bug, &gone).is_err());
    let shown = demo.card(&bug).unwrap();
    assert_eq!(shown.comments.len(), before.comments.len());
    let two = vec![
        here.join("tests/fixtures/face.webp"),
        here.join("Cargo.toml"),
    ];
    demo.comment(&bug, &said(two)).unwrap();
    let shown = demo.card(&bug).unwrap();
    let id = shown.comments.last().unwrap().id;
    let names: Vec<&str> = shown
        .attachments
        .iter()
        .filter(|file| file.comment == Some(id))
        .map(|file| file.name.as_str())
        .collect();
    assert_eq!(names, ["face.webp", "Cargo.toml"]);
}

#[test]
fn a_voice_note_shows_its_player_with_or_without_words() {
    let demo = Demo::bare();
    let bug = card("juniper", "BUG-31");
    let sound =
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../worker/test/fixtures/voice.ogg");
    let said = |body: &str| NewComment {
        body: body.into(),
        voice: Some(sound.clone()),
        ..Default::default()
    };
    demo.comment(&bug, &said(" ")).unwrap();
    demo.comment(&bug, &said("The cart.")).unwrap();
    let shown = demo.card(&bug).unwrap();
    let last: Vec<_> = shown.comments.iter().rev().take(2).collect();
    let voice = |at: usize| last[at].voice.clone().unwrap();
    assert_eq!((voice(1).ms, voice(1).alone), (3000, true));
    assert_eq!(last[1].body, "Voice note, 0:03");
    assert_eq!((voice(0).ms, voice(0).alone), (3000, false));
    assert_eq!(last[0].body, "The cart.");
    let file = shown.attachments.iter().find(|f| f.id == voice(0).file);
    assert_eq!(file.unwrap().comment, Some(last[0].id));
    let none = NewComment::default();
    assert!(demo.comment(&bug, &none).is_err());
}
