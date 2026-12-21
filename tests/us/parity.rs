use serde_json::{Value, json};

use crate::fake;
use crate::home::Home;
use crate::stub::{Reply, Req, scratch};

fn echoing(name: &str) -> Home {
    Home::new(name, |req: &Req| {
        if req.method == "PATCH" && req.path.starts_with("/_p99/v1/issues/") {
            let n: i64 = req.path.rsplit('/').next().unwrap().parse().unwrap();
            let mut changed = crate::stub::issue(n, "The total does not update");
            let body = req.json();
            if let Some(kind) = body["kind"].as_str() {
                changed["kind"] = json!(kind);
                changed["key"] = json!(format!("TSK-{n}"));
            }
            if let Some(mark) = body.get("mark") {
                changed["mark"] = mark.clone();
            }
            if let Some(due) = body.get("due") {
                changed["due"] = due.clone();
            }
            if let Some(assignee) = body.get("assignee") {
                changed["assignee"] = match assignee.as_str() {
                    Some(name) => json!({"username": name}),
                    None => Value::Null,
                };
            }
            return Reply::ok(changed);
        }
        fake::any(req)
    })
}

#[test]
fn us_parity_001_card_attach_puts_files_on_a_card_with_no_comment() {
    let h = Home::new("us-parity-001-attach", fake::any);
    let dir = scratch("us-parity-001-files");
    let shot = dir.join("cart.png");
    std::fs::write(&shot, b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR").unwrap();
    let notes = dir.join("notes.txt");
    std::fs::write(&notes, b"steps").unwrap();

    let out = h.p99(&[
        "card",
        "attach",
        "BUG-12",
        shot.to_str().unwrap(),
        notes.to_str().unwrap(),
        "--json",
    ]);
    let said = out.ok().json();
    assert_eq!(said["key"], "BUG-12");
    assert_eq!(said["space"]["slug"], "main");
    assert_eq!(said["attachments"].as_array().unwrap().len(), 2);
    let puts: Vec<_> = h
        .stub
        .writes()
        .into_iter()
        .filter(|r| r.method == "PUT" && r.path.starts_with("/_p99/v1/issues/12/attachments/"))
        .collect();
    assert_eq!(puts.len(), 2);
    assert!(puts.iter().all(|r| r.param("comment").is_none()));
    assert!(
        h.stub
            .calls("POST", "/_p99/v1/cards/BUG-12/comments")
            .is_empty()
    );

    h.p99(&["card", "attach", "BUG-12"])
        .clap("the following required arguments were not provided:");
    let gone = dir.join("gone.png");
    h.p99(&["card", "attach", "BUG-12", gone.to_str().unwrap()])
        .refused(&format!(
            "{}: No such file or directory (os error 2)",
            gone.display()
        ));
}

#[test]
fn us_parity_002_edit_kind_changes_what_a_card_is() {
    let h = echoing("us-parity-002-kind");
    let out = h.p99(&["edit", "BUG-12", "--kind", "task"]);
    out.ok();
    assert_eq!(out.stdout, "TSK-12 is a task\n");
    assert_eq!(
        h.stub.call("PATCH", "/_p99/v1/issues/12").json(),
        json!({"kind": "task"})
    );
    h.p99(&["edit", "BUG-12", "--kind", "chore"])
        .clap("invalid value 'chore' for '--kind <KIND>'");
    h.p99(&["edit", "BUG-12", "--kind", "task", "--project", "Shop"])
        .clap("the argument '--kind <KIND>' cannot be used with '--project <name>'");
}

#[test]
fn us_parity_003_mark_assign_and_due_take_several_cards_as_the_select_bar_does() {
    let h = echoing("us-parity-003-bulk");

    let marked = h.p99(&["mark", "BUG-12", "13", "check"]);
    marked.ok();
    assert_eq!(
        marked.stdout,
        "BUG-12 is marked ✓ check\nBUG-13 is marked ✓ check\n"
    );
    assert_eq!(
        h.stub.call("PATCH", "/_p99/v1/issues/13").json(),
        json!({"mark": "check"})
    );

    let assigned = h.p99(&["assign", "BUG-12", "BUG-13", "@ada.lovelace", "--json"]);
    let list = assigned.ok().json();
    assert_eq!(list.as_array().unwrap().len(), 2);
    assert_eq!(list[1]["key"], "BUG-13");
    assert_eq!(list[1]["assignee"], json!({"username": "ada.lovelace"}));

    let cleared = h.p99(&["assign", "12", "13", "--none"]);
    assert_eq!(
        cleared.ok().stdout,
        "BUG-12 is assigned to no one\nBUG-13 is assigned to no one\n"
    );

    let due = h.p99(&["edit", "12", "13", "--due", "2026-12-24", "--json"]);
    let list = due.ok().json();
    assert_eq!(list[0]["due"], "2026-12-24");
    assert_eq!(list[1]["due"], "2026-12-24");

    h.p99(&["edit", "12", "13", "--title", "One title"])
        .refused(
            "--title, --text and --project change one card; name several only with --due or --kind",
        );
    let before = h.stub.writes().len();
    h.p99(&["mark", "12", "nope", "check"])
        .refused("nope is not a card key; try BUG-12 or 12");
    assert_eq!(h.stub.writes().len(), before, "a bad key stops every write");
}

#[test]
fn us_parity_004_board_narrows_by_kind_and_person_as_the_filter_sheet_does() {
    let mut given = crate::desk::Item::new(12, "The total does not update").in_lane("Planned");
    given.assignee = Some("ada.lovelace".to_owned());
    let desk = crate::desk::Desk::new(
        "us-parity-004-board",
        vec![
            given,
            crate::desk::Item::new(13, "The coupon is refused").in_lane("In progress"),
        ],
    );
    let keys = |args: &[&str]| -> Vec<String> {
        let out = desk.home.p99(args);
        out.ok().json()["cards"]
            .as_array()
            .unwrap()
            .iter()
            .map(|c| c["key"].as_str().unwrap().to_owned())
            .collect()
    };
    assert_eq!(
        keys(&["board", "--json", "--assignee", "@ada.lovelace"]),
        ["BUG-12"]
    );
    assert_eq!(keys(&["board", "--json", "--assignee", "none"]), ["BUG-13"]);
    assert_eq!(keys(&["board", "--json", "--kind", "bug"]).len(), 2);
    assert!(keys(&["board", "--json", "--kind", "task"]).is_empty());
    let narrowed = desk
        .home
        .p99(&["board", "--json", "--assignee", "ada.lovelace"])
        .json();
    assert!(narrowed.get("done").is_none() || narrowed["done"].is_object());
    desk.home
        .p99(&["board", "--kind", "chore"])
        .clap("invalid value 'chore' for '--kind <kind>'");
    desk.home
        .p99(&["board", "--all-spaces", "--project", "Shop"])
        .clap("the argument '--all-spaces' cannot be used with '--project <name>'");
}

#[test]
fn us_parity_005_the_sample_board_shows_every_space_and_its_filters() {
    let h = Home::new("us-parity-005-demo", fake::any);
    let every = h.p99(&["--demo", "--json", "board", "--all-spaces"]).json();
    let spaces: Vec<&str> = every["boards"]
        .as_array()
        .unwrap()
        .iter()
        .map(|b| b["space"].as_str().unwrap())
        .collect();
    assert_eq!(spaces, ["juniper", "studio", "lantern"]);
    let bugs = h
        .p99(&["--demo", "--json", "board", "--kind", "bug"])
        .json();
    for lane in bugs["board"]["lanes"].as_array().unwrap() {
        for card in lane["cards"].as_array().unwrap() {
            assert_eq!(card["kind"], "bug");
        }
    }
}

#[test]
fn us_parity_006_show_reads_the_thread_newest_or_oldest_first_as_the_card_can() {
    let h = Home::new("us-parity-006-newest", |req: &Req| {
        if req.is("GET", "/_p99/v1/issues/12") {
            let mut thread = crate::stub::thread(12, "The total does not update");
            thread["comments"] = json!([
                {"id": 1, "author": {"email": "ada@example.com", "name": "Ada Lovelace"}, "body": "First", "internal": false, "created_at": "2026-10-01T09:00:00.000Z"},
                {"id": 2, "author": {"email": "grace@example.com", "name": "Grace Hopper"}, "body": "Second", "internal": false, "created_at": "2026-10-02T09:00:00.000Z"},
            ]);
            return Reply::ok(thread);
        }
        fake::any(req)
    });
    let ids = |args: &[&str]| -> Vec<i64> {
        h.p99(args).ok().json()["comments"]
            .as_array()
            .unwrap()
            .iter()
            .map(|c| c["id"].as_i64().unwrap())
            .collect()
    };
    assert_eq!(ids(&["show", "BUG-12", "--json"]), [1, 2]);
    assert_eq!(
        ids(&["show", "BUG-12", "--json", "--order", "newest"]),
        [2, 1]
    );
    assert_eq!(
        ids(&["show", "BUG-12", "--json", "--order", "oldest"]),
        [1, 2]
    );
    let at = |args: &[&str]| {
        let ran = h.p99(args);
        let out = &ran.ok().stdout;
        out.find("Second").unwrap() < out.find("First").unwrap()
    };
    assert!(at(&["show", "BUG-12"]));
    assert!(at(&["show", "BUG-12", "--order", "newest"]));
    assert!(!at(&["show", "BUG-12", "--order", "oldest"]));
    h.p99(&["show", "BUG-12", "--order", "sideways"])
        .clap("invalid value 'sideways' for '--order <ORDER>'");
}

#[test]
fn us_parity_007_licences_prints_the_licence_and_the_notices_as_settings_about_does() {
    let h = Home::new("us-parity-007-licences", fake::any);
    let text = h.p99(&["licences"]);
    let out = &text.ok().stdout;
    assert!(out.starts_with("MIT License\n"), "{}", &out[..40]);
    assert!(out.contains("===== Rust crates in p99 and p99-core ====="));
    let json = h.p99(&["licences", "--json"]).json();
    assert_eq!(json["licence"], "MIT");
    assert!(json["notices"].as_str().unwrap().starts_with("P99\n"));
    assert!(h.stub.seen().is_empty());
    assert!(
        h.p99(&["--demo", "licences"])
            .ok()
            .stdout
            .starts_with("MIT License")
    );
}

#[test]
fn us_parity_008_merge_off_takes_a_card_out_of_its_duplicate_as_the_web_does() {
    let h = Home::new("us-parity-008-unmerge", |req: &Req| {
        if req.method == "PATCH" && req.path == "/_p99/v1/issues/14" {
            assert_eq!(req.json(), json!({"duplicate_of": null}));
            return Reply::ok(crate::stub::issue(14, "Coupon refused twice"));
        }
        if req.method == "PATCH" && req.path == "/_p99/v1/issues/15" {
            return Reply::problem(400, "a duplicate needs duplicate_of");
        }
        fake::any(req)
    });
    let out = h.p99(&["merge", "--off", "BUG-14"]);
    assert_eq!(out.ok().stdout, "BUG-14 is no longer a duplicate\n");
    let json = h.p99(&["merge", "--off", "BUG-14", "--json"]).json();
    assert_eq!(json["key"], "BUG-14");
    h.p99(&["merge", "--off", "BUG-15"]).refused(
        "BUG-15 is closed as a duplicate: move it back to a lane first, p99 card status BUG-15 new",
    );
    h.p99(&["merge", "--off", "--into", "BUG-1", "BUG-14"])
        .clap("the argument '--off' cannot be used with '--into <KEY>'");
    h.p99(&["merge", "BUG-14"])
        .clap("the following required arguments were not provided");
}
