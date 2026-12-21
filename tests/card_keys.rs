use crate::exe;
use crate::fake;
use crate::home::Home;
use crate::stub::{self, Reply, Req};
use serde_json::{Value, json};
use std::process::{Command, Output, Stdio};

fn p99(args: &[&str]) -> Output {
    let home = exe::tmp_root().join("p99-card-keys-home");
    Command::new(exe::p99())
        .args(args)
        .env("HOME", &home)
        .env("XDG_CONFIG_HOME", home.join("config"))
        .env("XDG_DATA_HOME", home.join("data"))
        .env_remove("P99_AGENT")
        .stdin(Stdio::null())
        .output()
        .unwrap()
}

fn json(args: &[&str]) -> Value {
    let out = p99(args);
    assert_eq!(
        out.status.code(),
        Some(0),
        "{}",
        String::from_utf8_lossy(&out.stderr)
    );
    serde_json::from_slice(&out.stdout).unwrap()
}

#[test]
fn card_keys_show_three_letters_and_old_keys_find_the_same_card() {
    let listed = json(&[
        "--demo", "--json", "list", "--status", "any", "--limit", "200",
    ]);
    let issues = listed["issues"].as_array().unwrap();
    for issue in issues {
        let key = issue["key"].as_str().unwrap();
        let (head, _) = key.split_once('-').unwrap();
        assert_eq!(head.len(), 3, "{key}");
        assert_eq!(head, p99::wire::prefix(issue["kind"].as_str().unwrap()));
    }
    for (old, now, kind) in [
        ("FEAT", "FTR", "feature"),
        ("TASK", "TSK", "task"),
        ("Q", "ASK", "question"),
    ] {
        let card = issues
            .iter()
            .find(|issue| issue["kind"] == kind)
            .unwrap_or_else(|| panic!("the sample board has a {kind}"));
        let number = card["key"].as_str().unwrap().split_once('-').unwrap().1;
        for asked in [
            format!("{old}-{number}"),
            format!("{}-{number}", old.to_lowercase()),
        ] {
            let shown = json(&["--demo", "--json", "show", &asked]);
            assert_eq!(shown["issue"]["key"], format!("{now}-{number}"), "{asked}");
        }
    }
}

#[test]
fn card_keys_refuse_an_unknown_prefix() {
    let out = p99(&["--demo", "show", "XYZ-23"]);
    assert_ne!(out.status.code(), Some(0));
    assert!(
        String::from_utf8_lossy(&out.stderr).contains("XYZ-23 is not a card key"),
        "{}",
        String::from_utf8_lossy(&out.stderr)
    );
}

fn merges() -> Value {
    let by = json!({"name": "Ada Lovelace", "username": "ada", "agent": false, "via": null});
    json!([
        {"kind": "merge", "detail": {"into": "FEAT-12"}, "by": by, "at": "2026-12-01T08:00:00.000Z"},
        {"kind": "merge", "detail": {"item": "TASK-7"}, "by": by, "at": "2026-12-01T08:01:00.000Z"},
        {"kind": "merge", "detail": {"item": "Q-9"}, "by": by, "at": "2026-12-01T08:02:00.000Z"},
        {"kind": "merge", "detail": {"into": "FEAT-12 later"}, "by": by, "at": "2026-12-01T08:03:00.000Z"},
        {"kind": "title", "detail": {"into": "FEAT-12"}, "by": by, "at": "2026-12-01T08:04:00.000Z"}
    ])
}

fn merged(req: &Req) -> Reply {
    if req.under("GET", "/_p99/v1/issues/") {
        let mut thread = stub::thread(9101, "Export keeps every audio track");
        thread["issue"]["key"] = json!("TSK-9101");
        thread["events"] = merges();
        for event in thread["events"].as_array_mut().unwrap() {
            event["actor"] = json!("ada@example.com");
        }
        return Reply::ok(thread);
    }
    if req.under("GET", "/_p99/v1/cards/") {
        return Reply::ok(json!({
            "card": {"key": "TSK-9101", "kind": "task", "project": "Shop", "status": "in-progress",
                "label": "In progress", "lane": 2, "title": "Export keeps every audio track", "host": "",
                "reporter": {"name": "Ada Lovelace", "username": "ada", "agent": false, "via": null},
                "created_at": "2026-10-22T08:00:00.000Z", "changed_at": "2026-10-22T09:12:00.000Z",
                "changed_by": null, "comments": 0, "links": [], "body": ""},
            "comments": [],
            "events": merges(),
        }));
    }
    fake::any(req)
}

#[test]
fn card_keys_old_keys_in_merge_events_read_as_today() {
    let h = Home::new("card-keys-merges", merged);
    for args in [
        &["show", "TASK-9101", "--json"][..],
        &["card", "show", "TASK-9101", "--json"],
    ] {
        let out = h.p99(args);
        out.ok();
        let events = out.json()["events"].clone();
        let details: Vec<Value> = events
            .as_array()
            .unwrap()
            .iter()
            .map(|e| e["detail"].clone())
            .collect();
        assert_eq!(
            details,
            vec![
                json!({"into": "FTR-12"}),
                json!({"item": "TSK-7"}),
                json!({"item": "ASK-9"}),
                json!({"into": "FEAT-12 later"}),
                json!({"into": "FEAT-12"}),
            ],
            "{args:?}"
        );
    }
}
