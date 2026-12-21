use serde_json::json;

use crate::desk::{Desk, Item};

#[test]
fn us_board_001_p99_card_move_places_a_card_by_lane_and_beside_another() {
    let desk = Desk::new(
        "us-board-001-card-move",
        vec![
            Item::new(1, "First card"),
            Item::new(2, "Second card").in_lane("Releasing"),
        ],
    );
    let h = &desk.home;
    let by_word = h.p99(&[
        "card",
        "move",
        "BUG-1",
        "--to",
        "releasing",
        "--after",
        "BUG-2",
    ]);
    by_word.ok();
    assert!(by_word.stderr.is_empty(), "{}", by_word.stderr);
    assert_eq!(by_word.stdout, "BUG-1 is in Releasing\n");
    let by_name = h.p99(&["card", "move", "1", "--to", "Validating", "--json"]);
    by_name.ok();
    assert_eq!(by_name.json()["card"]["label"], "Validating");
    assert_eq!(
        desk.moves(),
        [
            json!({"key": "1", "from": "New", "to": "releasing", "after": "2"}),
            json!({"key": "1", "from": "Releasing", "to": "Validating"}),
        ]
    );
    h.p99(&[
        "card", "move", "BUG-1", "--to", "new", "--before", "BUG-2", "--after", "BUG-2",
    ])
    .clap("the argument '--before <KEY>' cannot be used with '--after <KEY>'");
    assert_eq!(desk.moves().len(), 2);
    desk.all_signed();
}

#[test]
fn us_board_001_the_old_p99_move_is_gone() {
    let desk = Desk::new("us-board-001-move-gone", vec![Item::new(1, "First card")]);
    let out = desk.home.p99(&["move", "BUG-1", "--to", "validating"]);
    assert_eq!(out.code, Some(2), "{}", out.stderr);
    assert!(
        out.stderr.contains("unrecognized subcommand 'move'"),
        "{}",
        out.stderr
    );
    assert!(desk.moves().is_empty());
}

const FIXED_NOW: &str = "1791979200";

fn on_the_clock(desk: &Desk, args: &[&str]) -> crate::home::Out {
    desk.home
        .p99_env(args, &[("P99_NOW", FIXED_NOW), ("TZ", "Europe/Madrid")])
}

fn edge_days(name: &str) -> Desk {
    Desk::new(
        name,
        vec![
            Item::new(1, "Monday at midnight").done_at("2026-10-11T22:00:00Z"),
            Item::new(2, "Sunday before midnight").done_at("2026-10-11T21:59:00Z"),
            Item::new(3, "Today").done_at("2026-10-14T09:00:00Z"),
            Item::new(4, "First of the month").done_at("2026-09-30T22:00:00Z"),
            Item::new(5, "Last of September").done_at("2026-09-30T21:59:00Z"),
            Item::new(6, "First of the year").done_at("2025-12-31T23:00:00Z"),
            Item::new(7, "Last year").done_at("2025-12-31T22:59:00Z"),
            Item::new(8, "Still in New"),
        ],
    )
}

fn keys_of(value: &serde_json::Value) -> Vec<String> {
    let mut keys: Vec<String> = value["keys"]
        .as_array()
        .unwrap()
        .iter()
        .map(|k| k.as_str().unwrap().to_owned())
        .collect();
    keys.sort();
    keys
}

fn counts(done: &serde_json::Value) -> Vec<(String, u64)> {
    done["periods"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| {
            (
                p["id"].as_str().unwrap().to_owned(),
                p["count"].as_u64().unwrap(),
            )
        })
        .collect()
}

fn done_keys(board: &serde_json::Value) -> Vec<String> {
    let mut keys: Vec<String> = board["cards"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|c| c["status"] == "done")
        .map(|c| c["key"].as_str().unwrap().to_owned())
        .collect();
    keys.sort();
    keys
}

#[test]
fn us_board_003_the_done_lane_lists_this_week_and_counts_this_month_and_this_year_at_every_edge() {
    let desk = edge_days("us-board-003-edges");
    let json = on_the_clock(&desk, &["board", "--json"]);
    json.ok();
    let board: serde_json::Value = serde_json::from_str(&json.stdout).unwrap();
    let done = &board["done"];
    assert_eq!(done["total"], 7);
    assert_eq!(done["period"]["id"], "this-week");
    assert_eq!(done["period"]["label"], "This week");
    assert_eq!(done["period"]["from"], "2026-10-12");
    assert_eq!(done["period"]["to"], "2026-10-14");
    assert_eq!(done["period"]["count"], 2);
    assert_eq!(keys_of(&done["period"]), ["BUG-1", "BUG-3"]);
    assert_eq!(
        counts(done),
        [
            ("this-week".to_owned(), 2),
            ("this-month".to_owned(), 4),
            ("this-year".to_owned(), 6)
        ]
    );
    assert_eq!(done["periods"][1]["from"], "2026-10-01");
    assert_eq!(done["periods"][2]["from"], "2026-01-01");
    assert_eq!(done_keys(&board), ["BUG-1", "BUG-3"]);
    assert_eq!(board["cards"].as_array().unwrap().len(), 3);

    let text = on_the_clock(&desk, &["board"]);
    text.ok();
    for line in [
        "Done (7), closes",
        "  This week (2)",
        "  This month (4)",
        "  This year (6)",
    ] {
        assert!(text.stdout.contains(line), "{line}: {}", text.stdout);
    }
    assert!(
        text.stdout.contains("Monday at midnight"),
        "{}",
        text.stdout
    );
    assert!(
        !text.stdout.contains("Sunday before midnight"),
        "{}",
        text.stdout
    );

    let all = on_the_clock(&desk, &["board", "--json", "--all"]);
    all.ok();
    assert_eq!(all.json()["cards"].as_array().unwrap().len(), 8);
}

#[test]
fn us_board_003_a_month_a_year_or_a_range_lists_its_own_done_cards() {
    let desk = edge_days("us-board-003-periods");
    let picked = |args: &[&str]| {
        let out = on_the_clock(&desk, args);
        out.ok();
        out.json()
    };
    let month = picked(&["board", "--json", "--this-month"]);
    assert_eq!(month["done"]["period"]["id"], "this-month");
    assert_eq!(done_keys(&month), ["BUG-1", "BUG-2", "BUG-3", "BUG-4"]);
    let year = picked(&["board", "--json", "--this-year"]);
    assert_eq!(year["done"]["period"]["count"], 6);
    assert_eq!(
        done_keys(&year),
        ["BUG-1", "BUG-2", "BUG-3", "BUG-4", "BUG-5", "BUG-6"]
    );
    for (from, to) in [("2026-09-30", "2026-10-11"), ("2026-10-11", "2026-09-30")] {
        let range = picked(&["board", "--json", "--from", from, "--to", to]);
        let period = &range["done"]["period"];
        assert_eq!(period["id"], "range");
        assert_eq!(period["label"], "30 Sep – 11 Oct");
        assert_eq!(period["from"], "2026-09-30");
        assert_eq!(period["to"], "2026-10-11");
        assert_eq!(period["count"], 3);
        assert_eq!(done_keys(&range), ["BUG-2", "BUG-4", "BUG-5"]);
    }
    let text = on_the_clock(
        &desk,
        &["board", "--from", "2026-10-13", "--to", "2026-10-13"],
    );
    text.ok();
    assert!(text.stdout.contains("  13 Oct (0)"), "{}", text.stdout);
    assert!(
        text.stdout.contains("  nothing done in 13 Oct"),
        "{}",
        text.stdout
    );
    let bad = on_the_clock(
        &desk,
        &["board", "--from", "2026-13-01", "--to", "2026-10-01"],
    );
    assert_eq!(bad.code, Some(1), "{}", bad.stderr);
    assert!(
        bad.stderr.contains("2026-13-01 is not a day"),
        "{}",
        bad.stderr
    );
    on_the_clock(&desk, &["board", "--from", "2026-10-01"])
        .clap("the following required arguments were not provided");
    on_the_clock(&desk, &["board", "--this-week", "--this-year"])
        .clap("the argument '--this-week' cannot be used with '--this-year'");
}

#[test]
fn us_board_003_an_empty_week_says_so_and_the_periods_still_count() {
    let desk = Desk::new(
        "us-board-003-empty-week",
        vec![
            Item::new(1, "Old fix").done_at("2026-10-02T12:00:00Z"),
            Item::new(2, "Older fix").done_at("2026-05-01T12:00:00Z"),
        ],
    );
    let text = on_the_clock(&desk, &["board"]);
    text.ok();
    assert!(text.stdout.contains("Done (2), closes"), "{}", text.stdout);
    assert!(
        text.stdout.contains("  nothing done this week"),
        "{}",
        text.stdout
    );
    assert!(text.stdout.contains("  This month (1)"), "{}", text.stdout);
    assert!(text.stdout.contains("  This year (2)"), "{}", text.stdout);
    let json = on_the_clock(&desk, &["board", "--json"]);
    json.ok();
    let board: serde_json::Value = serde_json::from_str(&json.stdout).unwrap();
    assert_eq!(board["done"]["total"], 2);
    assert_eq!(keys_of(&board["done"]["period"]), Vec::<String>::new());
}
