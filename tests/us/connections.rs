use serde_json::{Value, json};

use crate::home::{Home, config};
use crate::stub::{Reply, Req, Stub};

const PERSON: &str = "only a person changes what Claude or ChatGPT may use; run it without --agent, at your own terminal";
const NOT_SIGNED_IN: &str =
    "the shared sign-in is not set up on this device; run p99 signin <your e-mail>";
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

const DOOR_TOKEN: &str = "made-up-door-session";
const ADDRESS: &str = "https://p99.example.com/mcp";

fn at_the_board() -> Value {
    json!({
        "connect": {
            "name": "P99", "address": ADDRESS, "shared": true,
            "ways": [{ "client": "Claude", "via": null, "note": null, "command": null, "steps": ["Open Settings.", "Paste the address."] }],
        },
        "spaces": [{ "space": "acme", "name": "Acme Co" }, { "space": "shop", "name": "Shop" }],
        "connections": [
            { "id": 4, "kind": "claude-code", "client": "Claude Code", "via": null, "started_at": "2026-12-22T09:00:00.000Z", "last_used_at": "2026-12-23T08:05:00.000Z",
              "until": "2027-03-22T09:00:00.000Z", "ended_at": null,
              "spaces": [{ "space": "shop", "name": "Shop", "added_at": "2026-12-22T09:00:00.000Z", "ended_at": null },
                         { "space": "acme", "name": "Acme Co", "added_at": "2026-12-22T09:00:00.000Z", "ended_at": "2026-12-23T09:00:00.000Z" }] },
            { "id": 2, "kind": "claude", "client": "Claude", "via": null, "started_at": "2026-12-01T09:00:00.000Z", "last_used_at": null,
              "until": "2027-03-01T09:00:00.000Z", "ended_at": "2026-12-02T09:00:00.000Z", "ended_by": "old_token", "spaces": [] },
        ],
    })
}

fn in_the_space() -> Value {
    let mut space = listed();
    space["connect"] = at_the_board()["connect"].clone();
    for row in space["connections"].as_array_mut().unwrap() {
        row["shared"] = json!(true);
    }
    space
}

fn answers(req: &Req) -> Reply {
    if req.target.starts_with("/id/api/")
        && req.header("authorization") != Some(&format!("Bearer {DOOR_TOKEN}"))
    {
        return Reply::json(401, json!({ "error": "sign in again" }));
    }
    match (req.method.as_str(), req.target.as_str()) {
        ("GET", "/id/api/connections") => Reply::ok(at_the_board()),
        ("POST", "/id/api/connections/4/end") => Reply::ok(json!({ "id": 4, "ended": true })),
        ("POST", "/id/api/connections/4/spaces") => {
            Reply::ok(json!({ "id": 4, "space": "acme", "added": true }))
        }
        ("POST", "/id/api/connections/4/spaces/shop/end") => {
            Reply::ok(json!({ "id": 4, "space": "shop", "ended": true, "left": 0 }))
        }
        ("GET", "/_p99/v1/connections") => Reply::ok(in_the_space()),
        ("POST", "/_p99/v1/connections/grant") => {
            Reply::ok(json!({ "grant": "p99g_made-up", "until": "2026-12-24T09:02:00.000Z" }))
        }
        ("POST", "/_p99/v1/connections/7/end") => Reply::ok(json!({ "id": 7, "ended": true })),
        _ => Reply::json(404, json!({ "error": "no such route" })),
    }
}

fn joined(name: &str, token: &str, reply: impl Fn(&Req) -> Reply + Send + Sync + 'static) -> Home {
    let stub = Stub::new(reply);
    let text = config(&stub.base).replace(
        "name = \"Acme Co\"\n",
        "name = \"Acme Co\"\nhandle = \"acme\"\n",
    );
    let door = format!(
        "[door]\naddress = \"{}\"\nemail = \"ada@example.com\"\ntoken = \"{token}\"\n",
        stub.base
    );
    Home::with_config(name, stub, &format!("{text}\n{door}"))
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
    assert_eq!(answer["shared"], Value::Null);
    assert_eq!(answer["shared_why"], NOT_SIGNED_IN);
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
        !text.contains("Your connections"),
        "nothing here is on the shared sign-in: {text}"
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
    let ended = h
        .p99(&["connections", "end", "7", "--space", "main", "--json"])
        .ok()
        .json();
    assert_eq!(ended, json!({ "space": "main", "id": 7, "ended": true }));
    h.p99(&["connections", "end", "9", "--space", "main"])
        .refused("no such connection, or it has ended");
    h.p99(&["connections", "end", "7", "--space", "main", "--agent"])
        .refused(PERSON);
    h.p99(&["connections", "end", "7"]).refused(NOT_SIGNED_IN);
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

#[test]
fn us_connector_005_the_one_connector_is_listed_once_with_the_spaces_it_uses() {
    let h = joined("us-connector-005-list", DOOR_TOKEN, answers);
    let answer = h.p99(&["connections", "--json"]).ok().json();
    let mut shared = at_the_board();
    shared["connect"]["ways"][0] = answer["shared"]["connect"]["ways"][0].clone();
    assert_eq!(answer["shared"], shared);
    assert_eq!(answer.get("shared_why"), None);
    assert_eq!(answer["spaces"][0]["address"], ADDRESS);
    assert_eq!(answer["spaces"][0]["connections"][0]["shared"], true);
    let shown = h.p99(&["connections"]);
    let text = &shown.ok().stdout;
    assert!(
        text.starts_with(&format!("Your connections ({ADDRESS})\n   4  Claude Code  since 2026-12-22  last used 2026-12-23 08:05 UTC  uses Shop (shop)\n   2  Claude  since 2026-12-01  ended 2026-12-02: ")),
        "{text}"
    );
    assert!(
        text.contains("Acme Co (main): everyone else's\n   5  Claude  Grace Hopper"),
        "{text}"
    );
    assert!(
        !text.contains("(you)"),
        "their own part is not shown twice: {text}"
    );
    let one = h.p99(&["connections", "--space", "main"]);
    let text = &one.ok().stdout;
    assert!(
        text.starts_with("Acme Co (main): everyone's\n   7  ChatGPT  Ada Lovelace @ada (you)"),
        "{text}"
    );
    let steps = h.p99(&["connections", "add"]);
    let text = &steps.ok().stdout;
    assert!(text.starts_with(&format!("P99: {ADDRESS}\n")), "{text}");
    assert_eq!(
        text.matches(ADDRESS).count(),
        1,
        "one address, shown once: {text}"
    );
    h.p99(&["connections", "--agent"]).ok();
}

#[test]
fn us_connector_006_a_space_is_added_with_its_own_grant_and_taken_off() {
    let h = joined("us-connector-006-add", DOOR_TOKEN, answers);
    let added = h
        .p99(&["connections", "add", "4", "--space", "main", "--json"])
        .ok()
        .json();
    assert_eq!(added, json!({ "id": 4, "space": "acme", "added": true }));
    let asked = h.stub.call("POST", "/_p99/v1/connections/grant");
    assert_eq!(asked.json(), json!({ "client": "claude-code" }));
    assert!(
        !format!("{asked:?}").contains(DOOR_TOKEN),
        "the space never gets the board's session"
    );
    let sent = h.stub.call("POST", "/id/api/connections/4/spaces");
    assert_eq!(
        sent.json(),
        json!({ "space": "acme", "grant": "p99g_made-up" })
    );
    h.p99(&["connections", "add", "2", "--space", "main"])
        .refused("no such connection, or it has ended");
    h.p99(&["connections", "add", "4"])
        .refused("name the space with --space, by the name p99 spaces shows");
    let gone = h.p99(&["connections", "remove", "4", "--space", "shop"]);
    assert_eq!(
        gone.ok().stdout,
        "connection 4 can no longer use shop; it was its last space, so it is ended\n"
    );
    let all = h.p99(&["connections", "end", "4", "--json"]).ok().json();
    assert_eq!(all, json!({ "id": 4, "ended": true }));
    let there = h
        .p99(&["connections", "end", "7", "--space", "main", "--json"])
        .ok()
        .json();
    assert_eq!(there, json!({ "space": "main", "id": 7, "ended": true }));
    assert_eq!(h.stub.calls("POST", "/id/api/connections/4/end").len(), 1);
}

#[test]
fn us_connector_007_an_agent_changes_nothing() {
    let h = joined("us-connector-007-agent", DOOR_TOKEN, answers);
    for args in [
        ["connections", "add", "4", "--space", "main", "--agent"].as_slice(),
        &["connections", "remove", "4", "--space", "main", "--agent"],
        &["connections", "end", "4", "--agent"],
        &["connections", "end", "7", "--space", "main", "--agent"],
    ] {
        h.p99(args).refused(PERSON);
        let mut sample = vec!["--demo"];
        sample.extend(
            args.iter()
                .map(|a| if *a == "main" { "juniper" } else { a }),
        );
        h.p99(&sample).refused(PERSON);
    }
    assert!(h.stub.seen().is_empty(), "nothing was asked");
}

#[test]
fn us_connector_008_a_sign_in_that_ended_and_an_older_board_are_said_and_the_spaces_still_listed() {
    let h = joined("us-connector-008-ended", "made-up-old-session", answers);
    let shown = h.p99(&["connections"]);
    let text = &shown.ok().stdout;
    assert!(text.starts_with("Your connections: sign in again: the shared sign-in ended on this device and your spaces here stay; run p99 signin <your e-mail>\nAcme Co (main): everyone's\n   7  ChatGPT  Ada Lovelace @ada (you)"), "{text}");
    let h = joined("us-connector-008-older", DOOR_TOKEN, |req: &Req| {
        if req.target.starts_with("/id/") {
            Reply::json(404, json!({ "error": "no such route" }))
        } else {
            answers(req)
        }
    });
    let answer = h.p99(&["connections", "--json"]).ok().json();
    assert_eq!(answer["shared"], Value::Null);
    assert_eq!(
        answer["shared_why"],
        "the shared board has no P99 connector yet; it runs an older P99"
    );
}

#[test]
fn us_connector_009_the_android_app_leaves_the_connectors_addresses_to_the_browser() {
    let manifest = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("ui/android/AndroidManifest.xml"),
    )
    .unwrap();
    let out = manifest
        .split("<uri-relative-filter-group android:allow=\"false\">")
        .skip(1)
        .map(|group| group.split("</uri-relative-filter-group>").next().unwrap())
        .collect::<Vec<_>>();
    assert_eq!(out.len(), 2);
    assert!(out[0].contains("android:pathPrefix=\"/connect/\""));
    assert!(out[1].contains("android:path=\"/mcp\""));
}
