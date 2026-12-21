use serde_json::json;

use crate::desk::{Desk, Item, World};
use crate::home::Home;
use crate::stub::Reply;

#[test]
fn us_triage_002_p99_card_comment_ties_its_files_to_the_comment() {
    let h = Home::new("us-triage-002-card-comment", crate::fake::any);
    std::fs::write(h.dir.join("trace.log"), "boom").unwrap();
    std::fs::write(h.dir.join("cart.png"), [0x89, b'P', b'N', b'G']).unwrap();
    let out = h.p99_in(
        &[
            "card",
            "comment",
            "BUG-12",
            "-",
            "--internal",
            "--attach",
            "trace.log",
            "--attach",
            "cart.png",
        ],
        "Seen it twice.\n",
    );
    out.ok();
    assert!(out.stderr.is_empty(), "{}", out.stderr);
    assert_eq!(out.stdout, "commented on BUG-12 (internal)\n");
    let made = h.stub.call("POST", "/_p99/v1/cards/BUG-12/comments");
    assert_eq!(made.json()["body"], "Seen it twice.");
    assert_eq!(made.json()["internal"], true);
    let files = h.stub.under("PUT", "/_p99/v1/issues/12/attachments/");
    assert_eq!(files.len(), 2, "each file follows the comment once");
    assert!(files.iter().all(|f| f.param("comment") == Some("31")));
    assert_eq!(files[0].param("name"), Some("trace.log"));
    assert_eq!(files[1].header("content-type"), Some("image/png"));
    assert!(h.stub.seen().iter().all(|r| r.signed));

    h.p99(&["card", "comment", "BUG-12", "x", "--attach", "missing.txt"])
        .refused(&format!(
            "missing.txt: {}",
            std::io::Error::from_raw_os_error(2)
        ));
    assert_eq!(
        h.stub.calls("POST", "/_p99/v1/cards/BUG-12/comments").len(),
        1
    );
}

#[test]
fn us_triage_003_p99_card_status_closes_as_abandoned_or_duplicate() {
    let desk = Desk::new(
        "us-triage-003-card-close",
        vec![
            Item::new(12, "Checkout total is wrong"),
            Item::new(3, "Total wrong"),
        ],
    );
    let h = &desk.home;
    h.p99(&["card", "status", "BUG-12", "duplicate"])
        .refused("a duplicate needs --duplicate-of KEY");
    h.p99(&[
        "card",
        "status",
        "BUG-12",
        "releasing",
        "--duplicate-of",
        "BUG-3",
    ])
    .refused("--duplicate-of goes with duplicate");
    h.p99(&["card", "status", "BUG-12", "abandoned", "--note", "why"])
        .refused("--note goes with a lane; close it, then p99 card comment says why");
    assert!(h.stub.writes().is_empty(), "a refused close wrote");
    let dropped = h.p99(&["card", "status", "BUG-12", "abandoned"]);
    dropped.ok();
    assert_eq!(dropped.stdout, "BUG-12 is now dropped\n");
    assert_eq!(
        desk.world(|w| w.get(12).resolution),
        Some("abandoned".to_owned())
    );
    let twin = h.p99(&[
        "card",
        "status",
        "12",
        "duplicate",
        "--duplicate-of",
        "BUG-3",
    ]);
    twin.ok();
    assert_eq!(twin.stdout, "BUG-12 is now duplicate\n");
    assert_eq!(
        desk.world(|w| w.get(12).duplicate_of),
        Some("BUG-3".to_owned())
    );
    let back = h.p99(&["card", "status", "BUG-12", "in-progress"]);
    back.ok();
    assert_eq!(
        back.stdout,
        "BUG-12 is now In progress (in-progress, #1 in its lane)\n"
    );
    assert_eq!(desk.world(|w| w.get(12).resolution), None);
    desk.all_signed();
}

#[test]
fn us_triage_003_the_old_p99_comment_and_status_are_gone() {
    let desk = Desk::new(
        "us-triage-003-comment-status-gone",
        vec![Item::new(12, "Checkout total is wrong")],
    );
    for (word, args) in [
        ("comment", &["comment", "12", "Fixed on staging"][..]),
        ("status", &["status", "BUG-12", "In progress"]),
    ] {
        let out = desk.home.p99(args);
        assert_eq!(out.code, Some(2), "{}", out.stderr);
        assert!(
            out.stderr
                .contains(&format!("unrecognized subcommand '{word}'")),
            "{}",
            out.stderr
        );
    }
    assert!(desk.moves().is_empty());
    assert!(
        desk.home
            .stub
            .calls("POST", "/_p99/v1/issues/12/comments")
            .is_empty()
    );
}

#[test]
fn us_triage_001_p99_list_page_lists_the_cards_filed_on_that_page() {
    let h = Home::new("us-triage-001-list-page", crate::fake::any);
    let out = h.p99(&["list", "--page", "https://shop.example.com/checkout?step=2"]);
    out.ok();
    let asked = h.stub.call("GET", "/_p99/v1/issues");
    assert_eq!(asked.param("scope"), Some("page"));
    assert_eq!(asked.param("path"), Some("/checkout"));
    assert_eq!(asked.param("host"), None);
    assert!(out.stdout.contains("BUG-12"), "{}", out.stdout);
    for page in ["checkout", "/checkout"] {
        h.p99(&["list", "--page", page])
            .refused("a page needs its full address, such as https://example.com/checkout");
    }
    h.p99(&[
        "list",
        "--page",
        "https://shop.example.com/checkout",
        "--mine",
    ])
    .clap("the argument '--page <url>' cannot be used with '--mine'");
    assert_eq!(h.stub.calls("GET", "/_p99/v1/issues").len(), 1);
}

#[test]
fn us_triage_001_p99_list_source_keeps_the_cards_a_person_or_an_agent_changed_last() {
    let h = Home::new("us-triage-001-list-source", crate::fake::any);
    h.p99(&["list", "--source", "agent", "--kind", "bug", "-q", "total"])
        .ok();
    let asked = h.stub.call("GET", "/_p99/v1/issues");
    assert_eq!(asked.param("source"), Some("agent"));
    assert_eq!(asked.param("kind"), Some("bug"));
    assert_eq!(asked.param("q"), Some("total"));
    assert_eq!(asked.param("scope"), Some("all"));
    h.p99(&["list", "--source", "human"]).ok();
    assert_eq!(
        h.stub.calls("GET", "/_p99/v1/issues")[1].param("source"),
        Some("human")
    );
    h.p99(&["list", "--source", "robot"])
        .clap("invalid value 'robot' for '--source <SOURCE>'");
}

const APP_BODY: &str = "Cut from zine://item/launch-night and `zine://in/code`.\njavascript://x%0Aalert(1) data://x file:///etc/passwd blob://x vbscript://x";

fn app_desk(name: &str) -> Desk {
    Desk::with(
        name,
        World::new(vec![Item::new(12, "The total does not update")]),
        |req, world| match (req.method.as_str(), req.path.as_str()) {
            ("GET", "/_p99/v1/issues/BUG-12" | "/_p99/v1/issues/12") => {
                let mut issue = world.get(12).issue();
                issue["body"] = json!(APP_BODY);
                Some(Reply::ok(json!({
                    "issue": issue,
                    "comments": [{
                        "id": 1,
                        "author": {"email": "ada@example.com", "name": "Ada Lovelace", "manager": true, "agent": false},
                        "body": "The take: [take seven](tape+x://take/7), again zine://item/launch-night",
                        "internal": false,
                        "created_at": "2026-11-20T10:00:00Z",
                        "attachments": [],
                    }],
                    "attachments": [],
                    "events": [
                        {"actor": "ada@example.com", "actor_name": "Ada Lovelace", "kind": "link", "detail": {"ref": "shelf.app://row/1", "note": null}, "created_at": "2026-11-20T10:01:00Z"},
                        {"actor": "ada@example.com", "actor_name": "Ada Lovelace", "kind": "link", "detail": {"ref": "PR #42", "note": null}, "created_at": "2026-11-20T10:02:00Z"},
                    ],
                })))
            }
            ("POST", "/_p99/v1/cards/BUG-12/links") => Some(Reply::json(
                201,
                json!({"key": "BUG-12", "link": {"ref": req.json()["ref"], "note": null, "by": {"name": "Ada Lovelace", "username": "ada", "agent": false, "via": null}, "at": "2026-11-20T10:03:00Z"}}),
            )),
            _ => None,
        },
    )
}

#[test]
fn us_triage_008_p99_show_json_lists_the_app_links_a_card_points_into() {
    let desk = app_desk("us-triage-008-json");
    let out = desk.home.p99(&["show", "12", "--json"]);
    out.ok();
    let printed: serde_json::Value = serde_json::from_str(&out.stdout).unwrap();
    assert_eq!(
        printed["app_links"],
        json!([
            "zine://item/launch-night",
            "tape+x://take/7",
            "shelf.app://row/1"
        ])
    );
    assert_eq!(printed["issue"]["body"], json!(APP_BODY));
}

#[test]
fn us_triage_008_p99_card_link_takes_an_app_link() {
    let desk = app_desk("us-triage-008-link");
    let out = desk.home.p99(&["card", "link", "BUG-12", "zine://take/7"]);
    out.ok();
    assert_eq!(out.stdout, "linked BUG-12 to zine://take/7\n");
    let links = desk.calls("POST", "/_p99/v1/cards/BUG-12/links");
    assert_eq!(
        links[0].json(),
        json!({"ref": "zine://take/7", "note": null})
    );
}
