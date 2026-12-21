use serde_json::{Value, json};

use crate::desk::{Desk, Item, has_key};

const THIS_WEEK: &str = "2099-01-01T00:00:00.000Z";
const LONG_AGO: &str = "2000-01-01T00:00:00.000Z";
const CHECKED: [i64; 5] = [2, 4, 7, 10, 13];
const CROSSED: [i64; 5] = [3, 5, 8, 9, 12];
const UNMARKED: [i64; 3] = [1, 6, 11];
const DONE: [i64; 5] = [9, 10, 11, 12, 13];

fn marked_board() -> Vec<Item> {
    let card = |id: i64| Item::new(id, &format!("Card number {id}"));
    vec![
        card(1),
        card(2).marked("check"),
        card(3).in_lane("Planned").marked("cross"),
        card(4).in_lane("In progress").marked("check"),
        card(5)
            .in_lane("In progress")
            .marked("cross")
            .in_project("Blog"),
        card(6).in_lane("Validating"),
        card(7).in_lane("Validating").marked("check"),
        card(8).in_lane("Releasing").marked("cross"),
        card(9)
            .done_at(THIS_WEEK)
            .marked("cross")
            .in_project("Blog"),
        card(10).done_at(THIS_WEEK).marked("check"),
        card(11).done_at(THIS_WEEK),
        card(12).done_at(LONG_AGO).marked("cross"),
        card(13).done_at(LONG_AGO).marked("check"),
    ]
}

fn number(card: &Value) -> i64 {
    let key = card["key"].as_str().unwrap();
    key.rsplit('-').next().unwrap().parse().unwrap()
}

fn numbers(cards: &Value) -> Vec<i64> {
    let mut found: Vec<i64> = cards.as_array().unwrap().iter().map(number).collect();
    found.sort();
    found
}

fn fields(answer: &Value) -> Vec<&String> {
    answer.as_object().unwrap().keys().collect()
}

#[test]
fn us_mark_001_p99_mark_sets_and_clears_it_from_the_terminal() {
    let desk = Desk::new(
        "us-mark-001-cli",
        vec![Item::new(12, "The total does not update")],
    );
    let set = desk
        .home
        .p99(&["mark", "BUG-12", "check", "--note", "lgtm"]);
    set.ok();
    assert_eq!(set.stdout, "BUG-12 is marked ✓\n");
    let crossed = desk
        .home
        .p99(&["mark", "12", "cross", "--note", "Fails", "--json"]);
    assert_eq!(crossed.json()["mark"], "cross");
    let cleared = desk.home.p99(&["mark", "BUG-12", "none"]);
    cleared.ok();
    assert_eq!(cleared.stdout, "BUG-12 has no mark\n");
    let sent: Vec<_> = desk
        .calls("PATCH", "/_p99/v1/issues/12")
        .into_iter()
        .chain(desk.calls("PATCH", "/_p99/v1/issues/BUG-12"))
        .map(|r| r.json())
        .collect();
    assert_eq!(sent.len(), 3, "{sent:?}");
    for want in [
        json!({"mark": "check", "note": "lgtm"}),
        json!({"mark": "cross", "note": "Fails"}),
        json!({"mark": null}),
    ] {
        assert!(sent.contains(&want), "{want} in {sent:?}");
    }
    desk.home
        .p99(&["mark", "BUG-12", "maybe"])
        .clap("invalid value 'maybe'");
    let thumbs = desk
        .home
        .p99(&["mark", "BUG-12", "check", "--note", "👍", "--json"]);
    thumbs.ok();
    assert_eq!(thumbs.json()["mark"], "check");
    let sent: Vec<_> = desk
        .calls("PATCH", "/_p99/v1/issues/12")
        .into_iter()
        .chain(desk.calls("PATCH", "/_p99/v1/issues/BUG-12"))
        .map(|r| r.json())
        .collect();
    assert_eq!(sent.len(), 4, "{sent:?}");
    assert!(
        sent.contains(&json!({"mark": "check", "note": "👍"})),
        "{sent:?}"
    );
}

#[test]
fn us_mark_001_p99_mark_needs_a_note_and_card_show_names_who_set_it() {
    let desk = Desk::new(
        "us-mark-001-why",
        vec![
            Item::new(12, "The total does not update")
                .in_lane("Validating")
                .marked("cross")
                .marked_by("Ada Lovelace", false),
            Item::new(13, "Moved to Done")
                .done_at(THIS_WEEK)
                .marked("check")
                .marked_by("Grace Hopper", true),
            Item::new(14, "Never marked").in_lane("Validating"),
        ],
    );
    let sent = || -> Vec<Value> {
        desk.calls("PATCH", "/_p99/v1/issues/14")
            .into_iter()
            .chain(desk.calls("PATCH", "/_p99/v1/issues/BUG-14"))
            .map(|r| r.json())
            .collect()
    };
    let bare = desk.home.p99(&["mark", "BUG-14", "cross"]);
    bare.refused("a cross comes with --note saying why; a check needs none");
    assert!(sent().is_empty());
    let checked = desk.home.p99(&["mark", "BUG-14", "check"]);
    checked.ok();
    assert_eq!(checked.stdout, "BUG-14 is marked ✓\n");
    assert_eq!(sent(), [json!({"mark": "check"})]);
    desk.home.p99(&["mark", "BUG-14", "none"]).ok();
    let shown = desk.home.p99(&["card", "show", "BUG-12"]);
    shown.ok();
    assert!(
        shown
            .stdout
            .contains("Validating (#1 in its lane)  ✗ by Ada Lovelace"),
        "{}",
        shown.stdout
    );
    let auto = desk.home.p99(&["card", "show", "BUG-13"]);
    assert!(
        auto.stdout
            .contains("Done  ✓ by P99, as Grace Hopper moved it"),
        "{}",
        auto.stdout
    );
    let json = desk.home.p99(&["card", "show", "BUG-12", "--json"]).json();
    assert_eq!(json["card"]["mark_by"]["name"], "Ada Lovelace");
    assert_eq!(json["card"]["mark_by"]["auto"], false);
    let bare = desk.home.p99(&["card", "show", "BUG-14"]);
    assert_eq!(
        bare.stdout.lines().next(),
        Some("BUG-14  Bug  Shop  Validating (#1 in its lane)")
    );
}

#[test]
fn us_mark_001_p99_card_status_done_takes_a_mark_with_its_note() {
    let desk = Desk::new(
        "us-mark-001-status",
        vec![Item::new(12, "The total does not update").in_lane("Validating")],
    );
    let bare = desk
        .home
        .p99(&["card", "status", "BUG-12", "done", "--mark", "cross"]);
    bare.refused("a cross comes with --note saying why; a check needs none");
    let outside = desk.home.p99(&[
        "card",
        "status",
        "BUG-12",
        "releasing",
        "--mark",
        "check",
        "--note",
        "lgtm",
    ]);
    outside.refused("--mark goes with validating or done: a check or a cross lives only there");
    desk.home
        .p99(&[
            "card", "status", "BUG-12", "done", "--mark", "maybe", "--note", "x",
        ])
        .clap("invalid value 'maybe'");
    assert!(
        desk.calls("POST", "/_p99/v1/cards/BUG-12/status")
            .is_empty()
    );
    let done = desk.home.p99(&[
        "card", "status", "BUG-12", "done", "--mark", "cross", "--note", "Iceboxed",
    ]);
    done.ok();
    assert_eq!(
        done.stdout,
        "BUG-12 is now Done (done), marked ✗, with a note\n"
    );
    let sent: Vec<Value> = desk
        .calls("POST", "/_p99/v1/cards/BUG-12/status")
        .iter()
        .map(|r| r.json())
        .collect();
    assert_eq!(sent.len(), 1, "{sent:?}");
    assert_eq!(
        [&sent[0]["status"], &sent[0]["mark"], &sent[0]["note"]],
        [&json!("done"), &json!("cross"), &json!("Iceboxed")]
    );
    let plain = desk.home.p99(&[
        "card",
        "status",
        "BUG-12",
        "validating",
        "--note",
        "Back for a look",
    ]);
    plain.ok();
    let last = desk
        .calls("POST", "/_p99/v1/cards/BUG-12/status")
        .pop()
        .unwrap()
        .json();
    assert!(last.get("mark").is_none(), "{last}");
    let checked = desk
        .home
        .p99(&["card", "status", "BUG-12", "validating", "--mark", "check"]);
    checked.ok();
    let last = desk
        .calls("POST", "/_p99/v1/cards/BUG-12/status")
        .pop()
        .unwrap()
        .json();
    assert_eq!(
        [&last["status"], &last["mark"], &last["note"]],
        [&json!("validating"), &json!("check"), &Value::Null]
    );
}

#[test]
fn us_mark_001_p99_card_move_and_status_move_several_cards_at_once() {
    let desk = Desk::new(
        "us-mark-001-several",
        vec![
            Item::new(12, "The total does not update").in_lane("Validating"),
            Item::new(13, "The coupon is refused").in_lane("Validating"),
            Item::new(14, "The cart empties itself").in_lane("Validating"),
        ],
    );
    let moved = desk
        .home
        .p99(&["card", "move", "BUG-12", "13", "--to", "releasing"]);
    moved.ok();
    assert_eq!(
        moved.stdout,
        "BUG-12 is in Releasing\nBUG-13 is in Releasing\n"
    );
    let shipped = desk.home.p99(&[
        "card",
        "status",
        "BUG-12",
        "BUG-13",
        "BUG-14",
        "done",
        "--note",
        "Shipped in 3.1",
        "--json",
    ]);
    shipped.ok();
    let answers = shipped.json();
    let keys: Vec<&str> = answers
        .as_array()
        .unwrap()
        .iter()
        .map(|a| a["card"]["key"].as_str().unwrap())
        .collect();
    assert_eq!(keys, ["BUG-12", "BUG-13", "BUG-14"]);
    for id in [12, 13, 14] {
        let notes: Vec<Value> = desk
            .calls("POST", &format!("/_p99/v1/cards/BUG-{id}/status"))
            .iter()
            .map(|r| r.json()["note"].clone())
            .collect();
        assert_eq!(notes, [json!("Shipped in 3.1")], "BUG-{id}");
    }
    let placed = desk.home.p99(&[
        "card", "move", "BUG-12", "BUG-13", "--to", "new", "--after", "BUG-14",
    ]);
    placed.refused("--before and --after place one card; move several without them");
    let missing = desk.home.p99(&[
        "card", "move", "BUG-12", "BUG-99", "BUG-13", "--to", "planned",
    ]);
    assert_eq!(missing.code, Some(1), "{}", missing.stderr);
    assert_eq!(missing.stdout, "BUG-12 is in Planned\n");
    assert!(
        missing.stderr.starts_with("p99: BUG-99: "),
        "{}",
        missing.stderr
    );
    let one = desk
        .home
        .p99(&["card", "move", "BUG-14", "--to", "planned", "--json"])
        .json();
    assert_eq!(one["card"]["key"], "BUG-14", "one card keeps its own shape");
}

#[test]
fn us_mark_002_p99_board_and_p99_cards_list_only_the_cards_with_the_marks_asked_for() {
    let desk = Desk::new("us-mark-002-cli", marked_board());
    let run = |command: &[&str], flags: &[&str]| {
        let mut args = command.to_vec();
        args.extend_from_slice(flags);
        let out = desk.home.p99(&args);
        out.ok();
        out
    };
    let every_lane = [
        "cards",
        "--json",
        "--status",
        "new",
        "--status",
        "planned",
        "--status",
        "in-progress",
        "--status",
        "validating",
        "--status",
        "releasing",
        "--status",
        "done",
    ];
    let board = run(&["board", "--all", "--json"], &[]).json();
    let list = run(&every_lane, &[]).json();
    assert_eq!(numbers(&board["cards"]), (1..=13).collect::<Vec<_>>());
    assert_eq!(numbers(&list["cards"]), (1..=13).collect::<Vec<_>>());
    let mut both = [CHECKED, CROSSED].concat();
    both.sort();
    let asked: [(&[&str], &[i64]); 4] = [
        (&["--mark", "check"], &CHECKED),
        (&["--mark", "cross"], &CROSSED),
        (&["--mark", "none"], &UNMARKED),
        (&["--mark", "check", "--mark", "cross"], &both),
    ];
    for (flags, want) in asked {
        let narrowed = run(&["board", "--all", "--json"], flags).json();
        assert_eq!(numbers(&narrowed["cards"]), want, "board {flags:?}");
        assert_eq!(fields(&narrowed), fields(&board));
        assert_eq!(narrowed["board"], board["board"]);
        let whole = board["cards"].as_array().unwrap();
        for card in narrowed["cards"].as_array().unwrap() {
            assert!(whole.contains(card), "{card}");
        }
        assert_eq!(
            narrowed["done"]["total"],
            json!(want.iter().filter(|id| DONE.contains(id)).count()),
            "board {flags:?}"
        );
        let cards = run(&every_lane, flags).json();
        assert_eq!(numbers(&cards["cards"]), want, "cards {flags:?}");
        assert_eq!(fields(&cards), fields(&list));
        assert_eq!(cards["next_cursor"], Value::Null);
        let whole = list["cards"].as_array().unwrap();
        for card in cards["cards"].as_array().unwrap() {
            assert!(whole.contains(card), "{card}");
        }
    }
    let open = run(&["cards", "--json"], &["--mark", "check"]).json();
    assert_eq!(numbers(&open["cards"]), [2, 4, 7]);

    let text = run(&["board"], &["--mark", "cross"]).stdout;
    for head in [
        "New (0)",
        "Planned (1)",
        "In progress (1)",
        "Validating (0)",
        "Releasing (1)",
        "Done (2), closes",
    ] {
        assert!(text.lines().any(|l| l == head), "{head}:\n{text}");
    }
    for id in 1..=13 {
        let listed = [3, 5, 8, 9].contains(&id);
        assert_eq!(
            has_key(&text, &format!("BUG-{id}")),
            listed,
            "{id}:\n{text}"
        );
    }
    let text = run(&["cards"], &["--mark", "none"]).stdout;
    for id in 1..=13 {
        let listed = [1, 6].contains(&id);
        assert_eq!(
            has_key(&text, &format!("BUG-{id}")),
            listed,
            "{id}:\n{text}"
        );
    }

    for command in ["board", "cards"] {
        desk.home
            .p99(&[command, "--mark", "maybe"])
            .clap("invalid value 'maybe' for '--mark <word>'");
    }
    desk.home
        .p99(&["cards", "--waiting", "--mark", "check"])
        .clap("the argument '--waiting' cannot be used with");
    let asked_for: Vec<String> = desk
        .home
        .stub
        .seen()
        .into_iter()
        .map(|r| r.target)
        .collect();
    assert!(
        asked_for[..2].iter().all(|target| !target.contains("mark")),
        "{asked_for:?}"
    );
    assert!(
        asked_for[2..].iter().all(|target| target.contains("mark=")),
        "{asked_for:?}"
    );
    assert!(
        asked_for.contains(&"/_p99/v1/board?mark=cross&done=50".to_owned()),
        "{asked_for:?}"
    );
    desk.all_signed();
}

#[test]
fn us_mark_002_p99_cards_with_a_mark_reads_on_through_pages_until_it_has_the_cards_asked_for() {
    let crossed = [1100, 650, 640, 5];
    let items = (1..=1200)
        .map(|id| {
            let card = Item::new(id, "One of many");
            if crossed.contains(&id) {
                card.marked("cross")
            } else {
                card
            }
        })
        .collect();
    let desk = Desk::new("us-mark-002-pages", items);
    let page = |flags: &[&str]| {
        let mut args = vec!["cards", "--mark", "cross", "--json"];
        args.extend_from_slice(flags);
        let out = desk.home.p99(&args);
        out.ok();
        let answer = out.json();
        let found: Vec<i64> = answer["cards"]
            .as_array()
            .unwrap()
            .iter()
            .map(number)
            .collect();
        (found, answer["next_cursor"].as_str().map(str::to_owned))
    };
    assert_eq!(page(&[]), (crossed.to_vec(), None));
    let asked = desk.calls("GET", "/_p99/v1/cards");
    assert_eq!(asked.len(), 1);
    assert!(
        asked[0].target.contains("mark=cross"),
        "{}",
        asked[0].target
    );

    for limit in 1..=3 {
        let size = limit.to_string();
        let mut read: Vec<i64> = Vec::new();
        let mut cursor: Option<String> = None;
        loop {
            let mut flags = vec!["--limit", size.as_str()];
            if let Some(cursor) = &cursor {
                flags.extend(["--cursor", cursor.as_str()]);
            }
            let (found, next) = page(&flags);
            assert!(found.len() <= limit, "--limit {limit}: {found:?}");
            if next.is_some() {
                assert_eq!(found.len(), limit, "--limit {limit}: {found:?}");
            }
            read.extend(found);
            assert!(read.len() <= crossed.len(), "--limit {limit}: {read:?}");
            cursor = next;
            if cursor.is_none() {
                break;
            }
        }
        assert_eq!(read, crossed, "--limit {limit}");
    }
}

#[test]
fn us_mark_003_a_mark_leaves_the_lane_alone_and_drop_moves_cards_from_several_lanes_to_done_with_a_cross_and_the_reason()
 {
    let desk = Desk::new(
        "us-mark-003-drop",
        vec![
            Item::new(12, "The total does not update").in_lane("Validating"),
            Item::new(13, "The coupon is refused"),
            Item::new(14, "The cart empties itself").in_lane("Planned"),
            Item::new(15, "The banner flickers").in_lane("In progress"),
        ],
    );
    desk.home.p99(&["mark", "BUG-12", "check"]).ok();
    assert!(
        desk.calls("POST", "/_p99/v1/cards/BUG-12/status")
            .is_empty(),
        "a mark moves nothing"
    );
    desk.home
        .p99(&["card", "drop", "BUG-13"])
        .clap("the following required arguments were not provided");
    let dropped = desk.home.p99(&[
        "card",
        "drop",
        "BUG-13",
        "BUG-14",
        "BUG-15",
        "--note",
        "Not needed after the redesign",
        "--json",
    ]);
    dropped.ok();
    let answers = dropped.json();
    let keys: Vec<&str> = answers
        .as_array()
        .unwrap()
        .iter()
        .map(|a| a["card"]["key"].as_str().unwrap())
        .collect();
    assert_eq!(keys, ["BUG-13", "BUG-14", "BUG-15"]);
    for id in [13, 14, 15] {
        let sent: Vec<Value> = desk
            .calls("POST", &format!("/_p99/v1/cards/BUG-{id}/status"))
            .iter()
            .map(|r| r.json())
            .collect();
        assert_eq!(sent.len(), 1, "BUG-{id}: {sent:?}");
        assert_eq!(
            [&sent[0]["status"], &sent[0]["mark"], &sent[0]["note"]],
            [
                &json!("done"),
                &json!("cross"),
                &json!("Not needed after the redesign")
            ],
            "BUG-{id}"
        );
    }
    let said = desk
        .home
        .p99(&["card", "drop", "BUG-12", "--note", "Superseded"]);
    said.ok();
    assert_eq!(
        said.stdout,
        "BUG-12 is now Done (done), marked ✗, with a note\n"
    );
}
