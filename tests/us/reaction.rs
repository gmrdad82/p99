use serde_json::json;

use crate::fake;
use crate::home::Home;
use crate::stub::{Reply, Req, thread};

const AGREE: &str = "/_p99/v1/issues/12/comments/7/reactions/%F0%9F%91%8D";
const NICE: &str = "/_p99/v1/issues/12/comments/7/reactions/%F0%9F%8E%89";

fn reacted(emoji: &str, on: bool, reactions: serde_json::Value) -> Reply {
    Reply::ok(
        json!({"key": "BUG-12", "comment": 7, "emoji": emoji, "on": on, "reactions": reactions}),
    )
}

#[test]
fn us_reaction_001_p99_react_sends_one_of_five_and_off_takes_it_back() {
    let h = Home::new("us-reaction-001-cli", |req: &Req| {
        if req.is("PUT", AGREE) {
            reacted(
                "👍",
                true,
                json!([{"emoji": "👍", "count": 2, "mine": true}]),
            )
        } else if req.is("DELETE", AGREE) {
            reacted(
                "👍",
                false,
                json!([{"emoji": "👍", "count": 1, "mine": false}]),
            )
        } else if req.is("PUT", NICE) {
            reacted(
                "🎉",
                true,
                json!([{"emoji": "👍", "count": 1, "mine": false}, {"emoji": "🎉", "count": 1, "mine": true}]),
            )
        } else {
            fake::any(req)
        }
    });
    let on = h.p99(&["react", "BUG-12", "7", "👍"]);
    on.ok();
    assert_eq!(
        on.stdout, "BUG-12 comment 7: reacted 👍  (👍 2 (you))\n",
        "{}",
        on.stdout
    );
    let off = h.p99(&["react", "BUG-12", "7", "agree", "--off", "--json"]);
    off.ok();
    assert_eq!(
        off.json(),
        json!({"key": "BUG-12", "comment": 7, "emoji": "👍", "on": false, "reactions": [{"emoji": "👍", "count": 1, "mine": false}]})
    );
    let word = h.p99(&["react", "12", "7", "Nice"]);
    word.ok();
    assert!(word.stdout.contains("reacted 🎉"), "{}", word.stdout);
    assert_eq!(h.stub.calls("PUT", AGREE).len(), 1);
    assert_eq!(h.stub.calls("DELETE", AGREE).len(), 1);
    assert_eq!(h.stub.calls("PUT", NICE).len(), 1);
    assert!(
        h.stub.calls("PUT", AGREE)[0].body.is_empty(),
        "the emoji rides in the path"
    );
}

#[test]
fn us_reaction_001_p99_react_refuses_anything_outside_the_five_and_sends_nothing() {
    let h = Home::new("us-reaction-001-refused", fake::any);
    for raw in ["❤️", "+1", "thanks"] {
        h.p99(&["react", "BUG-12", "7", raw]).refused(&format!(
            "{raw} is not a reaction; give one of 👍 agree, 👎 disagree, 👀 looking, ✅ done, 🎉 nice"
        ));
    }
    assert!(
        h.stub
            .seen()
            .iter()
            .all(|r| !r.path.contains("/reactions/")),
        "nothing reached the space"
    );
}

#[test]
fn us_reaction_001_p99_show_json_carries_each_comments_reactions() {
    let h = Home::new("us-reaction-001-show", |req: &Req| {
        if req.is("GET", "/_p99/v1/issues/12") {
            let mut shown = thread(12, "The total does not update");
            shown["comments"] = json!([{"id": 7, "client_uid": "a", "parent_id": null,
                "author": {"email": "grace@example.com", "name": "Grace Hopper"},
                "body": "Fixed on staging.", "internal": false, "created_at": "2026-10-02T09:00:00.000Z",
                "attachments": [], "mentions": [],
                "reactions": [{"emoji": "👍", "count": 2, "mine": true}, {"emoji": "🎉", "count": 1, "mine": false}]}]);
            Reply::ok(shown)
        } else {
            fake::any(req)
        }
    });
    let shown = h.p99(&["show", "12", "--json"]);
    shown.ok();
    assert_eq!(
        shown.json()["comments"][0]["reactions"],
        json!([{"emoji": "👍", "count": 2, "mine": true}, {"emoji": "🎉", "count": 1, "mine": false}])
    );
}
