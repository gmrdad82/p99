use serde_json::json;

use crate::fake;
use crate::home::Home;
use crate::stub::{Reply, Req};

fn pinned(key: &str, at: &str, reason: &str) -> serde_json::Value {
    let mut card = super::mention::waiting_card(key, "new", reason);
    card["pinned"] = json!(true);
    card["pinned_at"] = json!(at);
    card
}

#[test]
fn us_pin_001_p99_cards_waiting_shows_pinned_cards_first_in_the_order_pinned_with_a_mark() {
    let h = Home::new("us-pin-001-list", |req: &Req| {
        if req.is("GET", "/_p99/v1/cards/waiting") {
            Reply::ok(json!({"count": 4, "cards": [
                super::mention::waiting_card("BUG-14", "validating", "validating"),
                super::mention::waiting_card("BUG-12", "new", "mention"),
                pinned("BUG-20", "2026-10-03T09:00:00.000Z", "pinned"),
                pinned("BUG-16", "2026-10-01T09:00:00.000Z", "mention")
            ]}))
        } else {
            fake::any(req)
        }
    });
    let text = h.p99(&["cards", "--waiting"]);
    text.ok();
    let lines: Vec<&str> = text.stdout.lines().collect();
    assert_eq!(lines[0], "4 cards wait on you");
    assert!(lines[1].starts_with("📌 BUG-16"), "{}", text.stdout);
    assert!(lines[1].ends_with("mentioned you"), "{}", text.stdout);
    assert!(lines[2].starts_with("📌 BUG-20"), "{}", text.stdout);
    assert!(lines[3].starts_with("BUG-12"), "{}", text.stdout);
    assert!(lines[4].starts_with("BUG-14"), "{}", text.stdout);

    let listed = h.p99(&["cards", "--waiting", "--json"]);
    listed.ok();
    let cards = listed.json()["cards"].clone();
    assert_eq!(cards[0]["key"], "BUG-16");
    assert_eq!(cards[0]["pinned"], true);
    assert_eq!(cards[0]["pinned_at"], "2026-10-01T09:00:00.000Z");
    assert_eq!(cards[0]["reason"], "mention");
    assert_eq!(cards[1]["reason"], "pinned");
    assert!(cards[2].get("pinned").is_none(), "{}", cards[2]);
    assert!(cards[2].get("pinned_at").is_none(), "{}", cards[2]);
}

#[test]
fn us_pin_002_p99_pin_pins_and_off_unpins_privately_and_dismiss_off_takes_a_seen_back() {
    let h = Home::new("us-pin-002-write", |req: &Req| {
        if req.is("PUT", "/_p99/v1/cards/12/pin") {
            Reply::ok(
                json!({"key": "BUG-12", "pinned": true, "pinned_at": "2026-10-02T09:00:00.000Z"}),
            )
        } else if req.is("DELETE", "/_p99/v1/cards/12/pin") {
            Reply::ok(json!({"key": "BUG-12", "pinned": false, "unpinned": true}))
        } else if req.is("DELETE", "/_p99/v1/cards/14/pin") {
            Reply::ok(json!({"key": "BUG-14", "pinned": false, "unpinned": false}))
        } else if req.is("DELETE", "/_p99/v1/cards/12/dismiss") {
            Reply::ok(
                json!({"key": "BUG-12", "dismissed": false, "restored": true, "reason": "reply"}),
            )
        } else {
            fake::any(req)
        }
    });
    let on = h.p99(&["pin", "BUG-12"]);
    on.ok();
    assert_eq!(
        on.stdout,
        "📌 BUG-12 is pinned at the top of your waiting list until you unpin it; nobody is told\n"
    );
    assert!(h.stub.call("PUT", "/_p99/v1/cards/12/pin").body.is_empty());
    let off = h.p99(&["pin", "12", "--off", "--json"]);
    off.ok();
    assert_eq!(
        off.json(),
        json!({"key": "BUG-12", "pinned": false, "unpinned": true})
    );
    let never = h.p99(&["pin", "BUG-14", "--off"]);
    never.ok();
    assert_eq!(never.stdout, "BUG-14 was not pinned\n");
    let back = h.p99(&["dismiss", "BUG-12", "--off"]);
    back.ok();
    assert_eq!(back.stdout, "BUG-12 waits on you again\n");
    let json = h.p99(&["dismiss", "BUG-12", "--off", "--json"]);
    assert_eq!(
        json.json(),
        json!({"key": "BUG-12", "dismissed": false, "restored": true, "reason": "reply"})
    );
}

#[test]
fn us_pin_003_an_older_worker_says_the_space_needs_its_worker_updated() {
    let h = Home::new("us-pin-003-old", fake::any);
    h.p99(&["pin", "BUG-12"]).refused(
        "this space's Worker has no pins yet; it needs its Worker updated: run p99 deploy",
    );
    h.p99(&["pin", "BUG-12", "--off"]).refused(
        "this space's Worker has no pins yet; it needs its Worker updated: run p99 deploy",
    );
    h.p99(&["dismiss", "BUG-12", "--off"]).refused(
        "this space's Worker can't take back a seen yet; it needs its Worker updated: run p99 deploy",
    );
}

#[test]
fn us_pin_004_the_demo_waiting_list_has_a_pinned_sample_first() {
    let h = Home::new("us-pin-004-demo", fake::any);
    let out = h.p99(&["--demo", "cards", "--waiting", "--json"]);
    out.ok();
    let first = out.json()["cards"][0].clone();
    assert_eq!(first["pinned"], true, "{first}");
    assert!(first["pinned_at"].is_string(), "{first}");
    let text = h.p99(&["--demo", "cards", "--waiting"]);
    text.ok();
    assert!(
        text.stdout.lines().nth(1).unwrap().starts_with("📌 "),
        "{}",
        text.stdout
    );
}
