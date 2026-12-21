use serde_json::json;

use crate::fake;
use crate::home::Home;
use crate::stub::{Reply, Req, thread};

fn replied_thread() -> serde_json::Value {
    let mut shown = thread(12, "The total does not update");
    shown["comments"] = json!([
        {"id": 7, "client_uid": "a", "parent_id": null, "author": {"email": "grace@example.com", "name": "Grace Hopper"},
         "body": "It stays at zero after I add a second item to the cart and reload the page twice.", "internal": false,
         "created_at": "2026-10-02T09:00:00.000Z", "attachments": [], "mentions": []},
        {"id": 8, "client_uid": "b", "parent_id": 7, "author": {"email": "ada@example.com", "name": "Ada Lovelace"},
         "body": "Which browser?", "internal": false, "created_at": "2026-10-02T10:00:00.000Z", "attachments": [], "mentions": []},
        {"id": 9, "client_uid": "c", "parent_id": 5, "author": {"email": "grace@example.com", "name": "Grace Hopper"},
         "body": "Firefox.", "internal": false, "created_at": "2026-10-02T11:00:00.000Z", "attachments": [], "mentions": []}
    ]);
    shown
}

#[test]
fn us_reply_001_p99_card_comment_reply_sends_the_parent_and_p99_show_quotes_it_newest_first() {
    let h = Home::new("us-reply-001-cli", |req: &Req| {
        if req.is("GET", "/_p99/v1/issues/12") {
            Reply::ok(replied_thread())
        } else {
            fake::any(req)
        }
    });
    h.p99(&["card", "comment", "BUG-12", "Firefox 128.", "--reply", "8"])
        .ok();
    let sent = h.stub.call("POST", "/_p99/v1/cards/BUG-12/comments");
    assert_eq!(sent.json()["parent"], 8);
    assert_eq!(sent.json()["body"], "Firefox 128.");
    h.p99(&["card", "comment", "BUG-12", "Plain."]).ok();
    let plain = h.stub.calls("POST", "/_p99/v1/cards/BUG-12/comments");
    assert!(
        plain[1].json().get("parent").is_none(),
        "{}",
        plain[1].json()
    );
    let bad = h.p99(&["card", "comment", "BUG-12", "x", "--reply", "eight"]);
    assert_eq!(bad.code, Some(2), "{}", bad.stderr);

    let shown = h.p99(&["show", "12"]);
    shown.ok();
    let out = &shown.stdout;
    let at = |text: &str| out.find(text).unwrap_or_else(|| panic!("{text} in {out}"));
    assert!(at("Firefox.") < at("Which browser?"), "newest first: {out}");
    assert!(at("Which browser?") < at("reload the page twice."), "{out}");
    assert!(
        out.contains(
            "replying to Grace Hopper: It stays at zero after I add a second item to the cart and…\nWhich browser?"
        ),
        "{out}"
    );
    assert!(
        out.contains("replying to a deleted comment\nFirefox."),
        "{out}"
    );

    let json = h.p99(&["show", "12", "--json"]);
    json.ok();
    let value: serde_json::Value = serde_json::from_str(&json.stdout).unwrap();
    let parents: Vec<_> = value["comments"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| (c["id"].clone(), c["parent_id"].clone()))
        .collect();
    assert_eq!(
        parents,
        vec![
            (json!(7), json!(null)),
            (json!(8), json!(7)),
            (json!(9), json!(5))
        ],
        "--json stays oldest first, flat"
    );
}

#[test]
fn us_reply_001_p99_cards_waiting_marks_a_reply_and_p99_dismiss_takes_it_off_without_telling_anyone()
 {
    let h = Home::new("us-reply-001-dismiss", |req: &Req| {
        if req.is("GET", "/_p99/v1/cards/waiting") {
            Reply::ok(
                json!({"count": 1, "cards": [super::mention::waiting_card("BUG-12", "new", "reply")]}),
            )
        } else if req.is("POST", "/_p99/v1/cards/12/dismiss") {
            Reply::ok(json!({"key": "BUG-12", "dismissed": true, "reason": "reply"}))
        } else if req.is("POST", "/_p99/v1/cards/14/dismiss") {
            Reply::ok(json!({"key": "BUG-14", "dismissed": false, "reason": null}))
        } else {
            fake::any(req)
        }
    });
    let text = h.p99(&["cards", "--waiting"]);
    text.ok();
    let lines: Vec<&str> = text.stdout.lines().collect();
    assert_eq!(lines[0], "1 card waits on you");
    assert!(
        lines[1].starts_with("BUG-12") && lines[1].ends_with("replied to you"),
        "{}",
        text.stdout
    );
    let listed = h.p99(&["cards", "--waiting", "--json"]);
    listed.ok();
    assert_eq!(listed.json()["cards"][0]["reason"], "reply");

    let gone = h.p99(&["dismiss", "BUG-12"]);
    gone.ok();
    assert_eq!(
        gone.stdout,
        "BUG-12 is off your waiting list; nobody is told\n"
    );
    let nothing = h.p99(&["dismiss", "14", "--json"]);
    nothing.ok();
    assert_eq!(
        nothing.json(),
        json!({"key": "BUG-14", "dismissed": false, "reason": null})
    );
    assert!(
        h.stub
            .call("POST", "/_p99/v1/cards/12/dismiss")
            .body
            .is_empty(),
        "dismiss sends no body"
    );
}
