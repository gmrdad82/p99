use serde_json::{Value, json};

use crate::fake;
use crate::home::Home;
use crate::stub::{KEY, Reply, Req};

fn agent_thread() -> Value {
    let mut thread = crate::stub::thread(12, "The total does not update");
    thread["comments"] = json!([{
        "id": 3,
        "author": {"email": "ada@example.com", "name": "Ada Lovelace", "agent": true, "via": "writer"},
        "body": "Checking the cart service.",
        "internal": false,
        "created_at": "2026-10-02T10:00:00.000Z",
    }]);
    thread["events"] = json!([{
        "actor": "ada@example.com",
        "actor_name": "Ada Lovelace",
        "agent": true,
        "via": "writer",
        "kind": "status",
        "detail": {"from": "received", "to": "dropped"},
        "at": "2026-10-02T10:05:00.000Z",
    }]);
    thread
}

#[test]
fn us_agent_001_an_agents_command_is_signed_and_shown_as_adas_name_with_the_robot_mark() {
    let h = Home::new("us-agent-mark", |req: &Req| {
        if req.is("GET", "/_p99/v1/issues/12") {
            Reply::ok(agent_thread())
        } else {
            fake::any(req)
        }
    });
    h.p99(&["list", "--agent"]).ok();
    h.p99(&["list", "--agent=writer"]).ok();
    h.p99_env(&["list"], &[("P99_AGENT", "writer")]).ok();
    h.p99_env(&["list", "--agent=writer"], &[("P99_KEY", KEY)])
        .ok();
    h.p99_env(&["list"], &[("P99_AGENT", "0")]).ok();
    let calls = h.stub.calls("GET", "/_p99/v1/issues");
    assert_eq!(calls.len(), 5);
    assert!(calls.iter().all(|c| c.signed), "every call is signed");
    assert_eq!(calls[0].actor()["agent"], true);
    assert!(calls[0].actor().get("via").is_none());
    for labelled in &calls[1..4] {
        assert_eq!(labelled.actor()["agent"], true);
        assert_eq!(labelled.actor()["via"], "writer");
        assert_eq!(labelled.actor()["name"], "Ada Lovelace");
        assert_eq!(labelled.actor()["email"], "ada@example.com");
    }
    assert!(calls[4].actor().get("agent").is_none());

    let shown = h.p99(&["show", "12"]);
    shown.ok();
    assert!(
        shown.stdout.matches("Ada Lovelace ✻ (writer)").count() >= 2,
        "{}",
        shown.stdout
    );
    assert!(!shown.stdout.contains("Lovelace*"), "{}", shown.stdout);
}

#[test]
fn us_agent_001_a_parse_error_exits_2_and_a_refusal_exits_1_in_one_line() {
    let h = Home::new("us-agent-exit", |req: &Req| {
        if req.under("POST", "/_p99/v1/cards/") {
            Reply::problem(409, "this card moved; refreshed")
        } else {
            fake::any(req)
        }
    });
    let parse = h.p99(&["--agent", "card", "comment"]);
    parse.clap("the following required arguments were not provided:");
    assert!(parse.stdout.is_empty(), "{}", parse.stdout);
    let refused = h.p99(&["--agent=writer", "card", "status", "FTR-41", "releasing"]);
    refused.refused("this card moved; refreshed");
    assert!(refused.stdout.is_empty(), "{}", refused.stdout);
    assert_eq!(refused.stderr.lines().count(), 1, "{}", refused.stderr);
    let bad_key = h.p99(&["--agent", "show", "x"]);
    bad_key.refused("x is not a card key; try BUG-12 or 12");
    assert_eq!(bad_key.stderr.lines().count(), 1, "{}", bad_key.stderr);
}

#[test]
fn us_agent_003_show_marks_an_agents_card_with_the_spark_and_its_label() {
    let h = Home::new("us-agent-spark", |req: &Req| {
        if req.is("GET", "/_p99/v1/issues/12") {
            Reply::ok(agent_thread())
        } else {
            fake::any(req)
        }
    });
    let shown = h.p99(&["show", "12"]);
    shown.ok();
    assert!(
        shown.stdout.contains("Ada Lovelace ✻ (writer)"),
        "{}",
        shown.stdout
    );
    assert!(!shown.stdout.contains('\u{1f916}'), "{}", shown.stdout);

    let sample = h.p99(&["show", "26", "--demo"]);
    sample.ok();
    assert!(
        sample.stdout.contains("Jun Takahashi ✻ (runner)"),
        "{}",
        sample.stdout
    );
    let json = h.p99(&["show", "26", "--demo", "--json"]);
    json.ok();
    assert_eq!(json.json()["issue"]["reporter"]["agent"], true);
    assert_eq!(json.json()["issue"]["reporter"]["via"], "runner");
}

#[test]
fn us_agent_004_a_marked_write_from_codex_is_labelled_and_an_unmarked_one_stays_unmarked() {
    let h = Home::new("us-agent-codex", fake::any);
    let codex = ("CODEX_THREAD_ID", "0199-example");
    h.p99_env(&["list", "--agent"], &[codex]).ok();
    h.p99_env(&["list"], &[codex, ("P99_AGENT", "1")]).ok();
    h.p99_env(&["list", "--agent=astra"], &[codex]).ok();
    h.p99_env(&["list"], &[codex, ("P99_AGENT", "astra")]).ok();
    h.p99_env(&["list", "--agent"], &[("CLAUDECODE", "1")]).ok();
    h.p99_env(&["list"], &[codex]).ok();
    h.p99_env(&["list"], &[codex, ("P99_AGENT", "0")]).ok();
    let calls = h.stub.calls("GET", "/_p99/v1/issues");
    let said: Vec<(bool, Option<String>)> = calls
        .iter()
        .map(|c| {
            let actor = c.actor();
            (
                actor.get("agent") == Some(&json!(true)),
                actor.get("via").and_then(Value::as_str).map(str::to_owned),
            )
        })
        .collect();
    assert_eq!(
        said,
        [
            (true, Some("codex".to_owned())),
            (true, Some("codex".to_owned())),
            (true, Some("astra".to_owned())),
            (true, Some("astra".to_owned())),
            (true, None),
            (false, None),
            (false, None),
        ]
    );
}

#[test]
fn us_agent_004_show_names_codex_for_an_astra_label_with_the_task_after_it() {
    let h = Home::new("us-agent-astra", |req: &Req| {
        if req.is("GET", "/_p99/v1/issues/12") {
            let mut thread = agent_thread();
            thread["comments"][0]["author"]["via"] = json!("astra·cards");
            thread["events"][0]["via"] = json!("astra");
            Reply::ok(thread)
        } else {
            fake::any(req)
        }
    });
    let shown = h.p99(&["show", "12"]);
    shown.ok();
    assert!(
        shown.stdout.contains("Ada Lovelace ⬡ Codex (cards)\n"),
        "{}",
        shown.stdout
    );
    assert!(
        shown.stdout.contains("Ada Lovelace ⬡ Codex  status"),
        "{}",
        shown.stdout
    );
    assert!(!shown.stdout.contains('✻'), "{}", shown.stdout);
}

#[test]
fn us_agent_003_no_robot_is_left_in_anything_people_read() {
    let robot = "\u{1f916}";
    let built = std::fs::read(crate::exe::p99()).unwrap();
    assert!(
        !built.windows(4).any(|w| w == robot.as_bytes()),
        "the built p99 still carries the robot"
    );
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
    let mut read = vec![root.join("README.md")];
    let mut dirs = vec![root.join("docs"), root.join("skills")];
    while let Some(dir) = dirs.pop() {
        for entry in std::fs::read_dir(dir).unwrap().flatten() {
            let path = entry.path();
            if path.is_dir() {
                dirs.push(path);
            } else if path.extension().is_some_and(|e| e == "md") {
                read.push(path);
            }
        }
    }
    for path in read {
        let text = std::fs::read_to_string(&path).unwrap();
        assert!(
            !text.contains(robot),
            "{} still shows the robot",
            path.display()
        );
    }
    let h = Home::new("us-agent-no-robot", fake::any);
    let help = h.p99(&["--help"]);
    help.ok();
    assert!(
        help.stdout.contains("the Claude spark ✻, or ⬡ Codex"),
        "{}",
        help.stdout
    );
}
