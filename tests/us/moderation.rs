#![cfg(unix)]

use serde_json::{Value, json};

use crate::fake;
use crate::home::Home;
use crate::stub::{Reply, Req};

fn flagged(id: i64, state: &str) -> Value {
    json!({"id": id, "key": "BUG-12", "title": "The total does not update", "comment": 103,
        "excerpt": "Customers wrote about this twice today.",
        "author": {"username": "lena.b", "name": "Lena Brandt"}, "reason": "spam", "note": "",
        "at": "2026-12-19T09:15:00Z", "state": state, "by": {"username": "jun", "name": "Jun Takahashi"}})
}

fn moderation_home(name: &str) -> Home {
    Home::new(name, |req: &Req| {
        let path = req.path.as_str();
        match (req.method.as_str(), path) {
            ("POST", "/_p99/v1/cards/12/report") => Reply::json(
                201,
                json!({"report": flagged(3, "open"),
                    "said": "Thanks. The Owners of Acme Co will look at it. Only they see that it came from you."}),
            ),
            ("GET", "/_p99/v1/reports") if req.param("all") == Some("1") => {
                Reply::ok(json!({"reports": [flagged(3, "open"), flagged(2, "dismissed")]}))
            }
            ("GET", "/_p99/v1/reports") => Reply::ok(json!({"reports": [flagged(3, "open")]})),
            ("POST", "/_p99/v1/reports/3/dismiss") => {
                Reply::ok(json!({"report": flagged(3, "dismissed")}))
            }
            ("POST", "/_p99/v1/reports/9/dismiss") => {
                Reply::problem(403, "only an Owner may do this")
            }
            ("DELETE", "/_p99/v1/cards/12/comments/103") => {
                Reply::ok(json!({"key": "BUG-12", "comment": 103, "files": 1, "reports": 1}))
            }
            ("PUT", "/_p99/v1/blocks/lena.b") => Reply::ok(
                json!({"blocked": {"username": "lena.b", "name": "Lena Brandt", "at": "2026-12-19T10:00:00Z"}}),
            ),
            ("PUT", "/_p99/v1/blocks/ada") => Reply::problem(400, "you can't block yourself"),
            ("PUT" | "DELETE", "/_p99/v1/blocks/nobody") => Reply::problem(404, "no such person"),
            ("DELETE", "/_p99/v1/blocks/lena.b") => Reply::ok(json!({"unblocked": "lena.b"})),
            ("GET", "/_p99/v1/blocks") => Reply::ok(json!({"blocked": [
                {"username": "lena.b", "name": "Lena Brandt", "at": "2026-12-19T10:00:00Z"}]})),
            _ => fake::any(req),
        }
    })
}

fn kept_blocks(h: &Home) -> Value {
    let file = h.dir.join("data/p99/blocks.json");
    serde_json::from_str(&std::fs::read_to_string(file).unwrap_or_default()).unwrap_or(Value::Null)
}

#[test]
fn us_moderation_001_a_person_flags_a_comment_to_the_owners_and_hears_only_the_thanks() {
    let h = moderation_home("us-moderation-001");
    let out = h.p99(&[
        "report",
        "BUG-12",
        "--comment",
        "103",
        "--reason",
        "spam",
        "--note",
        "  Posted twice  ",
        "--json",
    ]);
    out.ok();
    let answer = out.json();
    assert_eq!(answer["space"], "main");
    assert_eq!(answer["report"]["id"], 3);
    assert_eq!(answer["report"]["state"], "open");
    assert!(
        answer["said"]
            .as_str()
            .unwrap()
            .starts_with("Thanks. The Owners of Acme Co")
    );
    let sent = h.stub.call("POST", "/_p99/v1/cards/12/report");
    assert!(sent.signed);
    assert_eq!(
        sent.json(),
        json!({"comment": 103, "reason": "spam", "note": "Posted twice"})
    );
    let plain = h.p99(&["report", "BUG-12", "--reason", "abuse"]);
    plain.ok();
    assert_eq!(
        plain.stdout,
        "Thanks. The Owners of Acme Co will look at it. Only they see that it came from you.\n"
    );
    assert_eq!(
        h.stub.calls("POST", "/_p99/v1/cards/12/report")[1].json(),
        json!({"comment": null, "reason": "abuse", "note": ""})
    );

    let checked = moderation_home("us-moderation-001-checked");
    let long = "x".repeat(501);
    checked
        .p99(&["report", "BUG-12", "--reason", "spam", "--note", &long])
        .refused("a note is at most 500 characters");
    checked
        .p99(&["report", "BUG-12", "--reason", "rude"])
        .clap("invalid value 'rude' for '--reason <spam|abuse|other>'");
    assert!(checked.stub.seen().is_empty(), "nothing reaches the Worker");
}

#[test]
fn us_moderation_002_an_owner_reads_the_open_reports_and_dismisses_one() {
    let h = moderation_home("us-moderation-002");
    let open = h.p99(&["reports", "--json"]);
    open.ok();
    let open = open.json();
    assert_eq!(open["space"], "main");
    assert_eq!(open["reports"].as_array().unwrap().len(), 1);
    assert_eq!(open["reports"][0]["by"]["name"], "Jun Takahashi");
    let all = h.p99(&["reports", "--all", "--json"]);
    all.ok();
    assert_eq!(all.json()["reports"][1]["state"], "dismissed");
    let shown = h.p99(&["reports"]);
    shown.ok();
    assert!(
        shown
            .stdout
            .starts_with("3  open  spam  BUG-12 comment 103: \"Customers wrote about this twice today.\"\n    by Lena Brandt (@lena.b); flagged by Jun Takahashi (@jun) at 2026-12-19T09:15:00Z\n"),
        "{}",
        shown.stdout
    );
    let dismissed = h.p99(&["reports", "dismiss", "3", "--json"]);
    dismissed.ok();
    assert_eq!(dismissed.json()["report"]["state"], "dismissed");
    assert_eq!(h.stub.calls("POST", "/_p99/v1/reports/3/dismiss").len(), 1);
    h.p99(&["reports", "dismiss", "9"])
        .refused("only an Owner may do this (403)");
}

#[test]
fn us_moderation_003_an_owner_deletes_one_flagged_comment_and_its_card_stays() {
    let h = moderation_home("us-moderation-003");
    h.p99(&["delete", "BUG-12", "--comment", "103"])
        .refused("deleting comment 103 of BUG-12 needs --yes when no one is at a terminal to type the comment id back");
    assert!(h.stub.seen().is_empty());
    let typed = crate::live::at_terminal(&h, &["delete", "BUG-12", "--comment", "103"], b"104\n");
    typed.refused("comment 103 is kept: the id typed back didn't match");
    let typed = crate::live::at_terminal(&h, &["delete", "BUG-12", "--comment", "103"], b"103\n");
    typed.ok();
    assert!(
        typed.stderr.contains("Type 103 to delete it: "),
        "{}",
        typed.stderr
    );
    assert_eq!(
        typed.stdout,
        "BUG-12: comment 103 deleted with 1 file\n1 open report on it closed as removed\n"
    );
    let out = h.p99(&["delete", "BUG-12", "--comment", "103", "--yes", "--json"]);
    out.ok();
    assert_eq!(
        out.json(),
        json!({"key": "BUG-12", "comment": 103, "files": 1, "reports": 1})
    );
    assert_eq!(
        h.stub
            .calls("DELETE", "/_p99/v1/cards/12/comments/103")
            .len(),
        2
    );
    assert!(h.stub.calls("DELETE", "/_p99/v1/issues/12").is_empty());
}

#[test]
fn us_moderation_004_a_person_blocks_someone_quietly_lists_them_and_unblocks() {
    let h = moderation_home("us-moderation-004");
    let out = h.p99(&["block", "@Lena.B", "--json"]);
    out.ok();
    assert_eq!(
        out.json(),
        json!({"username": "lena.b", "name": "Lena Brandt", "spaces": ["main"], "at": "2026-12-19T10:00:00Z"})
    );
    assert!(h.stub.call("PUT", "/_p99/v1/blocks/lena.b").signed);
    assert_eq!(kept_blocks(&h)["main"][0]["username"], "lena.b");
    let listed = h.p99(&["blocked", "--json"]);
    listed.ok();
    assert_eq!(
        listed.json(),
        json!({"blocked": [{"username": "lena.b", "name": "Lena Brandt", "spaces": ["main"], "at": "2026-12-19T10:00:00Z"}]})
    );
    h.p99(&["block", "ada"])
        .refused("You can't block yourself.");
    h.p99(&["block", "nobody"])
        .refused("No one called nobody is in your spaces.");
    let back = h.p99(&["unblock", "lena.b"]);
    back.ok();
    assert_eq!(back.stdout, "Unblocked Lena Brandt (@lena.b) in main\n");
    assert!(kept_blocks(&h).get("main").is_none(), "{}", kept_blocks(&h));
}

#[test]
fn us_moderation_005_the_sample_data_holds_a_report_and_keeps_every_moderation_write_in_memory() {
    let h = Home::new("us-moderation-005", fake::any);
    let seeded = h.p99(&["--demo", "reports", "--json"]);
    seeded.ok();
    let seeded = seeded.json();
    assert_eq!(seeded["reports"][0]["key"], "ASK-9");
    assert_eq!(seeded["reports"][0]["by"]["username"], "jun");
    let blocked = h.p99(&["--demo", "block", "lena.b", "--json"]);
    blocked.ok();
    assert_eq!(
        blocked.json()["spaces"],
        json!(["juniper", "studio", "lantern"])
    );
    let deleted = h.p99(&["--demo", "delete", "BUG-12", "--comment", "103", "--json"]);
    deleted.ok();
    assert_eq!(deleted.json()["comment"], 103);
    h.p99(&["--demo", "blocked", "--json"]).ok();
    assert!(h.stub.seen().is_empty(), "the sample reaches no Worker");
}
