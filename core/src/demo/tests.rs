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
    assert!(detail.comments.iter().any(|c| !c.reactions.is_empty()));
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
    let _ = core.due_cards();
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
    let _ = core.answer_ask(&card(space, "FTR-17"), true, None);
    let _ = core.set_settings(&Settings {
        theme: Theme::Dark,
        notifications: true,
        auto_update: true,
        rail: crate::config::Rail::Folded,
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
    let _ = core.report(
        &bug,
        &NewReport {
            comment: Some(103),
            reason: "spam".into(),
            note: None,
        },
    );
    let _ = core.reports(space, true);
    let _ = core.dismiss_report(space, 1);
    let _ = core.delete_comment(&bug, 105);
    let _ = core.block("lena.b");
    let _ = core.blocked();
    let _ = core.unblock("lena.b");
    let _ = core.delete_profile();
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
fn reports_blocks_and_a_deleted_comment_change_only_the_sample_in_memory() {
    let (demo, heard) = demo("moderation");
    let seeded = demo.reports("juniper", false).unwrap();
    assert_eq!(seeded.len(), 1);
    let seed = &seeded[0];
    assert_eq!(
        (seed.key.as_str(), seed.reason.as_str(), seed.state.as_str()),
        ("ASK-9", "spam", "open")
    );
    assert_eq!(seed.comment, None);
    assert_eq!(seed.note, "Posted twice, I think by mistake.");
    assert_eq!(seed.by.as_ref().unwrap().name, "Jun Takahashi");
    assert_eq!(
        seed.author.as_ref().unwrap().username.as_deref(),
        Some("noor")
    );
    assert_eq!(seed.at, "2026-12-19T08:25:00Z");
    let flag = NewReport {
        comment: Some(103),
        reason: "abuse".into(),
        note: Some("  Not the first time.  ".into()),
    };
    let sent = demo.report(&card("juniper", "BUG-12"), &flag).unwrap();
    assert_eq!(
        sent.said,
        "Thanks. The Owners of Juniper Goods will look at it. Only they see that it came from you."
    );
    assert_eq!(sent.report.note, "Not the first time.");
    assert_eq!(
        sent.report.excerpt.as_deref(),
        Some("Customers wrote about this twice today. Can it go out before the weekend?")
    );
    let again = demo.report(&card("juniper", "BUG-12"), &flag).unwrap();
    assert_eq!(
        again.report.id, sent.report.id,
        "the same flag again is the same one"
    );
    assert_eq!(
        demo.report(
            &card("juniper", "BUG-12"),
            &NewReport {
                reason: "rude".into(),
                ..NewReport::default()
            }
        )
        .unwrap_err()
        .kind,
        ErrorKind::Invalid
    );
    assert_eq!(
        demo.reports("juniper", false).unwrap()[0].id,
        sent.report.id
    );
    assert_eq!(
        demo.dismiss_report("juniper", seed.id).unwrap().state,
        "dismissed"
    );
    let deleted = demo
        .delete_comment(&card("juniper", "BUG-12"), 103)
        .unwrap();
    assert_eq!((deleted.comment, deleted.reports), (103, 1));
    let thread = demo.card(&card("juniper", "BUG-12")).unwrap().comments;
    assert!(thread.iter().all(|c| c.id != 103));
    assert_eq!(thread.iter().find(|c| c.id == 104).unwrap().parent, None);
    assert!(demo.reports("juniper", false).unwrap().is_empty());
    let all = demo.reports("juniper", true).unwrap();
    assert_eq!(all.len(), 2);
    assert!(all.iter().any(|r| r.state == "removed"));

    assert!(
        board(&demo, "juniper")
            .lanes
            .iter()
            .any(|l| l.cards.iter().any(|c| c.key == "TSK-41"))
    );
    heard.lock().unwrap().clear();
    let blocked = demo.set_block("@Lena.B", true).unwrap();
    assert_eq!(blocked.name, "Lena Brandt");
    assert_eq!(blocked.spaces, ["juniper", "studio", "lantern"]);
    assert!(blocked.avatar.as_ref().is_some_and(|a| a.is_file()));
    assert!(heard.lock().unwrap().contains(&Event::WaitingChanged {
        space: "juniper".into()
    }));
    assert!(
        !board(&demo, "juniper")
            .lanes
            .iter()
            .any(|l| l.cards.iter().any(|c| c.key == "TSK-41"))
    );
    assert!(
        !demo
            .waiting()
            .unwrap()
            .iter()
            .any(|w| w.card.key == "TSK-41")
    );
    assert!(demo.search("winter banner").unwrap().is_empty());
    let comments = demo.card(&card("juniper", "BUG-12")).unwrap().comments;
    assert!(
        comments
            .iter()
            .all(|c| c.blocked == (c.author.username.as_deref() == Some("lena.b")))
    );
    assert_eq!(demo.blocked().unwrap().len(), 1);
    assert_eq!(
        demo.set_block("mira", true).unwrap_err().message,
        crate::blocks::MYSELF
    );
    assert_eq!(
        demo.set_block("grace", true).unwrap_err().message,
        crate::blocks::no_one("grace")
    );
    demo.set_block("lena.b", false).unwrap();
    assert!(demo.blocked().unwrap().is_empty());
    assert!(
        board(&demo, "juniper")
            .lanes
            .iter()
            .any(|l| l.cards.iter().any(|c| c.key == "TSK-41"))
    );
    let gone = demo.delete_profile();
    assert!(gone.sample && gone.email.is_empty() && gone.left.is_empty());
    demo.set_block("jun", true).unwrap();
    demo.reset();
    assert!(demo.blocked().unwrap().is_empty());
    assert_eq!(demo.reports("juniper", true).unwrap().len(), 1);
}
