use serde_json::{Value, json};

use crate::home::Home;
use crate::stub::{Reply, Req};

const OLD: &str = "this space's Worker can't connect Claude or ChatGPT yet; it needs its Worker updated: run p99 deploy";

fn listed() -> Value {
    json!({
        "everyone": true,
        "connect": {
            "name": "P99 Main", "address": "https://99.example.com/_p99/mcp",
            "ways": [
                { "client": "Claude Code", "via": null, "note": null, "command": "claude mcp add p99-main", "steps": ["Run this command in a terminal.", "Sign in."] },
                { "client": "ChatGPT", "via": "chatgpt", "note": "Use ChatGPT on the web.", "steps": ["Create a connector."] },
            ],
        },
        "connections": [
            { "id": 7, "client": "ChatGPT", "via": "chatgpt", "person": { "name": "Ada Lovelace", "username": "ada" }, "yours": true,
              "started_at": "2026-12-20T09:00:00.000Z", "last_used_at": "2026-12-21T10:15:00.000Z", "ended_at": null },
            { "id": 5, "client": "Claude", "via": null, "person": { "name": "Grace Hopper", "username": null }, "yours": false,
              "started_at": "2026-12-18T09:00:00.000Z", "last_used_at": null, "ended_at": "2026-12-19T09:00:00.000Z", "ended_by": "old_token" },
        ],
    })
}

fn home(name: &str) -> Home {
    Home::new(name, |req: &Req| {
        if req.is("GET", "/_p99/v1/connections") {
            Reply::ok(listed())
        } else if req.is("POST", "/_p99/v1/connections/7/end") {
            Reply::ok(json!({ "id": 7, "ended": true }))
        } else if req.is("POST", "/_p99/v1/connections/9/end") {
            Reply::json(
                404,
                json!({ "error": "not_found", "message": "no such connection, or it has ended" }),
            )
        } else {
            Reply::json(404, json!({ "error": "no such route" }))
        }
    })
}

#[test]
fn us_connector_001_the_list_says_who_through_what_since_when_and_last_used() {
    let h = home("us-connector-001-list");
    let answer = h.p99(&["connections", "--json"]).ok().json();
    let space = &answer["spaces"][0];
    assert_eq!(space["space"], "main");
    assert_eq!(space["everyone"], true);
    assert_eq!(space["address"], "https://99.example.com/_p99/mcp");
    assert_eq!(space["connections"], listed()["connections"]);
    let shown = h.p99(&["connections"]);
    let text = &shown.ok().stdout;
    assert!(
        text.contains(
            "7  ChatGPT  Ada Lovelace @ada (you)  since 2026-12-20  last used 2026-12-21 10:15 UTC"
        ),
        "{text}"
    );
    assert!(
        text.contains("5  Claude  Grace Hopper  since 2026-12-18  ended 2026-12-19: an old sign-in was used again"),
        "{text}"
    );
}

#[test]
fn us_connector_002_add_shows_the_address_and_the_steps_with_the_command_under_its_step() {
    let h = home("us-connector-002-add");
    let answer = h.p99(&["connections", "add", "--json"]).ok().json();
    assert_eq!(
        answer["spaces"][0]["connect"]["ways"][1]["client"],
        "ChatGPT"
    );
    let shown = h.p99(&["connections", "add"]);
    let text = &shown.ok().stdout;
    assert!(
        text.starts_with("P99 Main: https://99.example.com/_p99/mcp\n"),
        "{text}"
    );
    assert!(
        text.contains("    1. Run this command in a terminal.\n       claude mcp add p99-main\n    2. Sign in.\n"),
        "{text}"
    );
}

#[test]
fn us_connector_003_only_a_person_ends_one_and_a_gone_one_is_said() {
    let h = home("us-connector-003-end");
    let ended = h.p99(&["connections", "end", "7", "--json"]).ok().json();
    assert_eq!(ended, json!({ "space": "main", "id": 7, "ended": true }));
    h.p99(&["connections", "end", "9"])
        .refused("no such connection, or it has ended");
    h.p99(&["connections", "end", "7", "--agent"]).refused(
        "only a person disconnects Claude or ChatGPT; run it without --agent, at your own terminal",
    );
    assert_eq!(h.stub.calls("POST", "/_p99/v1/connections/7/end").len(), 1);
}

#[test]
fn us_connector_004_a_space_on_an_older_p99_says_so() {
    let h = Home::new("us-connector-004-old", |_: &Req| {
        Reply::problem(404, "no such route")
    });
    let out = h.p99(&["connections"]);
    assert_eq!(out.code, Some(1));
    assert!(out.stderr.contains(OLD), "{}", out.stderr);
}
