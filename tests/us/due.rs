use serde_json::json;

use crate::fake;
use crate::home::Home;
use crate::stub::{Reply, Req, issue, thread};

fn dated(id: i64, title: &str, due: Option<&str>, overdue: bool) -> serde_json::Value {
    let mut card = issue(id, title);
    card["due"] = json!(due);
    card["overdue"] = json!(overdue);
    card
}

#[test]
fn us_due_001_p99_edit_due_sets_a_day_or_a_word_and_none_clears_it() {
    let h = Home::new("us-due-001-edit", |req: &Req| {
        if req.is("PATCH", "/_p99/v1/issues/12") {
            let asked = req.json();
            let day = match asked["due"].as_str() {
                Some("fri") => Some("2026-12-11"),
                other => other,
            };
            Reply::ok(dated(12, "Ship the gift cards", day, false))
        } else {
            fake::any(req)
        }
    });
    let set = h.p99(&["edit", "BUG-12", "--due", "2026-12-24"]);
    set.ok();
    assert_eq!(set.stdout, "BUG-12 due 2026-12-24\n");
    let word = h.p99(&["edit", "12", "--due", "Fri", "--json"]);
    word.ok();
    assert_eq!(word.json()["due"], "2026-12-11");
    let cleared = h.p99(&["edit", "BUG-12", "--due", "none"]);
    cleared.ok();
    assert_eq!(cleared.stdout, "BUG-12 has no due date\n");
    let sent: Vec<_> = h
        .stub
        .calls("PATCH", "/_p99/v1/issues/12")
        .iter()
        .map(|r| r.json())
        .collect();
    assert_eq!(
        sent,
        vec![
            json!({"due": "2026-12-24"}),
            json!({"due": "fri"}),
            json!({"due": null})
        ],
        "a word goes to the space, which reads it in its own time zone"
    );

    for bad in ["next week", "24/12/2026", "2026-12-24T10:00"] {
        let refused = h.p99(&["edit", "BUG-12", "--due", bad]);
        assert_ne!(refused.code, Some(0), "{bad}");
        assert!(
            refused.stderr.contains(
                "due must be a day like 2026-12-24, today, tomorrow, a weekday such as fri, or none"
            ),
            "{}",
            refused.stderr
        );
    }
    assert_eq!(
        h.stub.calls("PATCH", "/_p99/v1/issues/12").len(),
        3,
        "a refused day sends nothing"
    );
}

#[test]
fn us_due_001_p99_list_due_and_p99_cards_due_list_the_dated_cards_soonest_first() {
    let h = Home::new("us-due-001-list", |req: &Req| {
        if req.is("GET", "/_p99/v1/issues") && req.param("due") == Some("1") {
            Reply::ok(json!({"issues": [
                dated(14, "Renew the certificate", Some("2026-12-20"), true),
                dated(12, "Ship the gift cards", Some("2026-12-24"), false)
            ], "next_cursor": null}))
        } else if req.is("GET", "/_p99/v1/cards") && req.param("due") == Some("1") {
            Reply::ok(json!({"cards": [
                super::mention::waiting_card("BUG-14", "new", "x"),
            ], "next_cursor": null}))
        } else {
            fake::any(req)
        }
    });
    let listed = h.p99(&["list", "--due"]);
    listed.ok();
    let lines: Vec<&str> = listed.stdout.lines().collect();
    assert!(
        lines[0].contains("BUG-14") && lines[0].contains("overdue since 2026-12-20"),
        "{}",
        listed.stdout
    );
    assert!(
        lines[1].contains("BUG-12") && lines[1].contains("due 2026-12-24"),
        "{}",
        listed.stdout
    );
    let json = h.p99(&["list", "--due", "--json"]);
    json.ok();
    assert_eq!(json.json()["issues"][0]["due"], "2026-12-20");
    assert_eq!(json.json()["issues"][0]["overdue"], true);

    let cards = h.p99(&["cards", "--due", "--json"]);
    cards.ok();
    let asked = h.stub.calls("GET", "/_p99/v1/cards");
    assert_eq!(asked.last().unwrap().param("due"), Some("1"));
    let refused = h.p99(&["cards", "--due", "--status", "new"]);
    assert_eq!(refused.code, Some(2), "{}", refused.stderr);
}

#[test]
fn us_due_001_p99_show_and_its_json_carry_due_and_overdue() {
    let h = Home::new("us-due-001-show", |req: &Req| {
        if req.is("GET", "/_p99/v1/issues/12") {
            let mut shown = thread(12, "Ship the gift cards");
            shown["issue"]["due"] = json!("2026-12-24");
            shown["issue"]["overdue"] = json!(true);
            Reply::ok(shown)
        } else {
            fake::any(req)
        }
    });
    let shown = h.p99(&["show", "12"]);
    shown.ok();
    assert!(
        shown
            .stdout
            .lines()
            .any(|l| l == "overdue since 2026-12-24"),
        "{}",
        shown.stdout
    );
    let json = h.p99(&["show", "12", "--json"]);
    json.ok();
    assert_eq!(json.json()["issue"]["due"], "2026-12-24");
    assert_eq!(json.json()["issue"]["overdue"], true);
}

#[test]
fn us_due_001_p99_cards_waiting_puts_the_due_days_first_soonest_first_with_the_day() {
    let h = Home::new("us-due-001-waiting", |req: &Req| {
        if req.is("GET", "/_p99/v1/cards/waiting") {
            let mut asked = super::mention::waiting_card("BUG-9", "new", "mention");
            asked["changed_at"] = json!("2026-10-01T09:00:00.000Z");
            let mut soon = super::mention::waiting_card("BUG-12", "new", "due");
            soon["due"] = json!("2027-12-24");
            let mut late = super::mention::waiting_card("BUG-14", "planned", "due");
            late["due"] = json!("2026-12-20");
            late["overdue"] = json!(true);
            Reply::ok(json!({"count": 3, "cards": [asked, soon, late]}))
        } else {
            fake::any(req)
        }
    });
    let text = h.p99(&["cards", "--waiting"]);
    text.ok();
    let lines: Vec<&str> = text.stdout.lines().collect();
    assert_eq!(lines[0], "3 cards wait on you");
    assert!(
        lines[1].starts_with("BUG-14") && lines[1].ends_with("overdue since 2026-12-20"),
        "{}",
        text.stdout
    );
    assert!(
        lines[2].starts_with("BUG-12") && lines[2].ends_with("due 2027-12-24"),
        "{}",
        text.stdout
    );
    assert!(lines[3].starts_with("BUG-9"), "{}", text.stdout);
    let json = h.p99(&["cards", "--waiting", "--json"]);
    json.ok();
    assert_eq!(json.json()["cards"][0]["overdue"], true);
    assert_eq!(json.json()["cards"][1]["reason"], "due");
}
