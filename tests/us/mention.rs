use serde_json::json;

use crate::fake;
use crate::home::Home;
use crate::stub::{Reply, Req, thread};

pub(crate) fn waiting_card(key: &str, status: &str, reason: &str) -> serde_json::Value {
    json!({"key": key, "kind": "bug", "project": "Shop", "status": status, "label": status, "lane": null,
           "title": format!("{key} title"), "host": "shop.example.com",
           "reporter": {"name": "Grace Hopper", "username": "grace", "agent": false, "via": null},
           "created_at": "2026-10-02T09:00:00.000Z", "changed_at": "2026-10-02T10:00:00.000Z",
           "changed_by": {"name": "Grace Hopper", "username": "grace", "agent": false, "via": null},
           "comments": 1, "links": [], "reason": reason})
}

#[test]
fn us_mention_001_p99_cards_waiting_marks_a_mention_and_p99_show_json_carries_mentions() {
    let h = Home::new("us-mention-001-cli", |req: &Req| {
        if req.is("GET", "/_p99/v1/cards/waiting") {
            Reply::ok(json!({"count": 2, "cards": [
                waiting_card("BUG-12", "new", "mention"),
                waiting_card("BUG-14", "validating", "validating")
            ]}))
        } else if req.is("GET", "/_p99/v1/issues/12") {
            let mut shown = thread(12, "The total does not update");
            shown["comments"] = json!([{"id": 7, "client_uid": "a", "parent_id": null,
                "author": {"email": "grace@example.com", "name": "Grace Hopper"},
                "body": "@ada can you check?", "internal": false, "created_at": "2026-10-02T09:00:00.000Z",
                "attachments": [], "mentions": [{"username": "ada", "email": "ada@example.com"}]}]);
            Reply::ok(shown)
        } else {
            fake::any(req)
        }
    });
    let text = h.p99(&["cards", "--waiting"]);
    text.ok();
    let lines: Vec<&str> = text.stdout.lines().collect();
    assert_eq!(lines[0], "2 cards wait on you");
    assert!(
        lines[1].starts_with("BUG-12") && lines[1].ends_with("mentioned you"),
        "{}",
        text.stdout
    );
    assert!(
        lines[2].starts_with("BUG-14") && !lines[2].contains("mentioned"),
        "{}",
        text.stdout
    );
    let listed = h.p99(&["cards", "--waiting", "--json"]);
    listed.ok();
    let value: serde_json::Value = serde_json::from_str(&listed.stdout).unwrap();
    assert_eq!(value["cards"][0]["reason"], "mention");
    assert_eq!(value["cards"][1]["reason"], "validating");

    let shown = h.p99(&["show", "12", "--json"]);
    shown.ok();
    let value: serde_json::Value = serde_json::from_str(&shown.stdout).unwrap();
    assert_eq!(
        value["comments"][0]["mentions"],
        json!([{"username": "ada", "email": "ada@example.com"}])
    );
}
