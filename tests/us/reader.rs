use std::collections::HashSet;
use std::path::PathBuf;
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{Value, json};

use crate::home::Home;
use crate::stub::Reply;

fn home(name: &str) -> Home {
    Home::new(name, |_| Reply::raw(404, "", b""))
}

fn mailbox(home: &Home) -> PathBuf {
    home.dir.join("state").join("p99").join("mailbox")
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_secs()
}

fn drop_ping(home: &Home, at: u64, space: &str, project: &str, key: &str, kind: &str) -> String {
    let dir = mailbox(home);
    std::fs::create_dir_all(&dir).unwrap();
    let id = format!("{at:010}-{space}-{key}-{kind}");
    let ping = json!({
        "space": space, "project": project, "key": key, "kind": kind,
        "by": {"name": "Grace Hopper", "username": "grace.hopper"},
        "line": format!("Grace Hopper mentioned you on {key}"),
        "at": "2026-12-08T10:00:00Z",
    });
    std::fs::write(dir.join(format!("{id}.json")), ping.to_string()).unwrap();
    id
}

fn as_session(home: &Home, args: &[&str], session: &str, pid: u32) -> Value {
    let pid = pid.to_string();
    let mut all = vec!["reader"];
    all.extend_from_slice(args);
    all.push("--json");
    let out = home.p99_env(
        &all,
        &[("CLAUDE_CODE_SESSION_ID", session), ("CLAUDE_PID", &pid)],
    );
    out.ok();
    out.json()
}

fn taken_ids(answer: &Value) -> Vec<String> {
    answer["pings"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| p["id"].as_str().unwrap().to_owned())
        .collect()
}

fn me() -> u32 {
    std::process::id()
}

fn gone_pid() -> u32 {
    let mut child = Command::new("true").spawn().unwrap();
    let pid = child.id();
    child.wait().unwrap();
    pid
}

#[test]
fn us_reader_001_a_claim_makes_this_session_the_reader() {
    let home = home("us-reader-claim");
    let claimed = as_session(&home, &["claim"], "session-a", me());
    assert_eq!(claimed["claims"][0]["session"], "session-a");
    assert_eq!(claimed["claims"][0]["pid"], me());
    assert!(mailbox(&home).join("claim").is_file());
    let at = now();
    let id = drop_ping(&home, at, "acme", "Shop", "BUG-1", "mention");
    let status = as_session(&home, &["status"], "anyone", me());
    assert_eq!(status["claims"][0]["session"], "session-a");
    assert_eq!(status["claims"][0]["space"], Value::Null);
    assert_eq!(status["claims"][0]["waiting"], 1);
    assert_eq!(
        (status["waiting"].as_u64(), status["taken"].as_u64()),
        (Some(1), Some(0))
    );
    let taken = as_session(&home, &["take"], "session-a", me());
    assert_eq!(taken_ids(&taken), std::slice::from_ref(&id));
    assert_eq!(
        taken["pings"][0]["line"],
        "Grace Hopper mentioned you on BUG-1"
    );
    assert_eq!(taken["pings"][0]["by"]["username"], "grace.hopper");
    let status = as_session(&home, &["status"], "anyone", me());
    assert_eq!(
        (status["waiting"].as_u64(), status["taken"].as_u64()),
        (Some(0), Some(1))
    );
    let acked = as_session(&home, &["ack", &id], "session-a", me());
    assert_eq!(acked["acked"], 1);
    let status = as_session(&home, &["status"], "anyone", me());
    assert_eq!(status["taken"], 0);
    let text = home.p99(&["reader", "status"]);
    text.ok();
    assert!(
        text.stdout.starts_with("reader: session-a"),
        "{}",
        text.stdout
    );
    let socket = home.dir.join("inbox.sock");
    std::fs::write(&socket, "").unwrap();
    let socket = socket.display().to_string();
    let pid = me().to_string();
    let woken = home.p99_env(
        &["reader", "claim", "--space", "initech", "--json"],
        &[
            ("CLAUDE_CODE_SESSION_ID", "session-b"),
            ("CLAUDE_PID", &pid),
            ("CLAUDE_CODE_MESSAGING_SOCKET", &socket),
            ("CLAUDE_CODE_MESSAGING_TOKEN", "t0ken-never-shown"),
        ],
    );
    woken.ok();
    assert!(!woken.stdout.contains("t0ken"), "{}", woken.stdout);
    assert_eq!(woken.json()["inbox"], true);
    let status = home.p99(&["reader", "status", "--json"]);
    assert!(!status.stdout.contains("t0ken"), "{}", status.stdout);
    let b = status.json()["claims"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| c["session"] == "session-b")
        .cloned()
        .unwrap();
    assert_eq!((&b["alive"], &b["inbox"]), (&json!(true), &json!(true)));
    std::fs::remove_file(&socket).unwrap();
    let status = home.p99(&["reader", "status", "--json"]).json();
    let b = status["claims"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| c["session"] == "session-b")
        .cloned()
        .unwrap();
    assert_eq!(
        (&b["alive"], &b["inbox"]),
        (&json!(false), &json!(false)),
        "a closed inbox drops the claim and forgets the inbox"
    );
    as_session(&home, &["release"], "session-b", me());
    let released = as_session(&home, &["release"], "anyone", me());
    assert_eq!(released["released"], 0, "another session releases nothing");
    let released = as_session(&home, &["release"], "session-a", me());
    assert_eq!(released["released"], 1);
    drop_ping(&home, at, "acme", "Shop", "BUG-2", "reply");
    assert!(taken_ids(&as_session(&home, &["take"], "session-a", me())).is_empty());
    let status = as_session(&home, &["status"], "anyone", me());
    assert_eq!(
        (status["claims"].clone(), status["waiting"].as_u64()),
        (json!([]), Some(1))
    );
}

#[test]
fn us_reader_001_a_later_claim_from_another_session_takes_over() {
    let home = home("us-reader-takeover");
    as_session(&home, &["claim"], "session-a", me());
    as_session(&home, &["claim"], "session-b", me());
    let id = drop_ping(&home, now(), "acme", "Shop", "BUG-1", "assigned");
    assert!(taken_ids(&as_session(&home, &["take"], "session-a", me())).is_empty());
    let plain = home.p99(&["reader", "take"]);
    plain.ok();
    assert!(plain.stdout.is_empty(), "no session took: {}", plain.stdout);
    assert_eq!(
        taken_ids(&as_session(&home, &["take"], "session-b", me())),
        [id]
    );
    assert!(taken_ids(&as_session(&home, &["take"], "session-b", me())).is_empty());
}

#[test]
fn us_reader_001_a_scoped_claim_takes_only_its_space_or_project() {
    let home = home("us-reader-scoped");
    let at = now();
    let shop = drop_ping(&home, at, "initech", "Storefront", "ASK-61", "mention");
    drop_ping(&home, at, "initech", "Payroll", "J-7", "mention");
    drop_ping(&home, at, "acme", "Shop", "BUG-1", "mention");
    let claimed = as_session(
        &home,
        &["claim", "--space", "initech", "--project", "Storefront"],
        "session-a",
        me(),
    );
    assert_eq!(claimed["claims"][0]["space"], "initech");
    assert_eq!(claimed["claims"][0]["project"], "Storefront");
    assert_eq!(
        taken_ids(&as_session(&home, &["take"], "session-a", me())),
        [shop]
    );
    as_session(&home, &["claim", "--space", "acme"], "session-a", me());
    let acme = as_session(&home, &["take"], "session-a", me());
    assert_eq!(acme["pings"][0]["key"], "BUG-1");
    assert_eq!(taken_ids(&acme).len(), 1);
    let status = as_session(&home, &["status"], "anyone", me());
    assert_eq!(
        (status["waiting"].as_u64(), status["taken"].as_u64()),
        (Some(1), Some(2))
    );
}

#[test]
fn us_reader_001_two_takers_at_once_get_each_ping_exactly_once() {
    let home = home("us-reader-twice");
    as_session(&home, &["claim"], "session-a", me());
    let at = now();
    let all: HashSet<String> = (0..60)
        .map(|n| drop_ping(&home, at, "acme", "Shop", &format!("BUG-{n}"), "mention"))
        .collect();
    let (one, two) = std::thread::scope(|scope| {
        let first = scope.spawn(|| taken_ids(&as_session(&home, &["take"], "session-a", me())));
        let second = scope.spawn(|| taken_ids(&as_session(&home, &["take"], "session-a", me())));
        (first.join().unwrap(), second.join().unwrap())
    });
    let a: HashSet<String> = one.into_iter().collect();
    let b: HashSet<String> = two.into_iter().collect();
    assert!(a.is_disjoint(&b), "a ping was taken twice");
    assert_eq!(a.union(&b).cloned().collect::<HashSet<_>>(), all);
    let acked = as_session(&home, &["ack", "--all"], "session-a", me());
    assert_eq!(acked["acked"], 60);
    let status = as_session(&home, &["status"], "anyone", me());
    assert_eq!(
        (status["waiting"].as_u64(), status["taken"].as_u64()),
        (Some(0), Some(0))
    );
}

#[test]
fn us_reader_001_a_gone_sessions_pings_go_back_to_wait() {
    let home = home("us-reader-gone");
    let gone = gone_pid();
    as_session(&home, &["claim"], "session-a", gone);
    let id = drop_ping(&home, now(), "acme", "Shop", "BUG-1", "reply");
    assert_eq!(
        taken_ids(&as_session(&home, &["take"], "session-a", gone)),
        std::slice::from_ref(&id)
    );
    let status = as_session(&home, &["status"], "anyone", me());
    assert_eq!(
        (status["waiting"].as_u64(), status["taken"].as_u64()),
        (Some(1), Some(0))
    );
    as_session(&home, &["claim"], "session-b", me());
    assert_eq!(
        taken_ids(&as_session(&home, &["take"], "session-b", me())),
        [id]
    );
    let status = as_session(&home, &["status"], "anyone", me());
    assert_eq!(status["taken"], 1, "a live session keeps what it took");
}

#[test]
fn us_reader_001_without_a_claim_nothing_is_written() {
    let home = home("us-reader-none");
    for args in [
        &["reader", "status"][..],
        &["reader", "take", "--session", "a"],
        &["reader", "release"],
    ] {
        home.p99(args).ok();
    }
    assert!(!home.dir.join("state").exists());
    home.p99(&["reader", "claim"])
        .refused("p99 reader claim needs --session <id>, a name for this session: neither CLAUDE_CODE_SESSION_ID nor CODEX_THREAD_ID is set");
    assert!(!home.dir.join("state").exists());
}

fn hook(home: &Home, session: &str, event: &str) -> crate::home::Out {
    let input = json!({
        "session_id": session,
        "transcript_path": "/tmp/t.jsonl",
        "cwd": "/tmp",
        "hook_event_name": event,
        "prompt": "go on",
    });
    let out = home.p99_in(&["reader", "hook"], &input.to_string());
    out.ok();
    out
}

#[test]
fn us_reader_001_the_reader_hook_speaks_only_to_the_claiming_session() {
    let home = home("us-reader-hook");
    let id = drop_ping(&home, now(), "initech", "Storefront", "ASK-61", "mention");
    let none = hook(&home, "session-a", "UserPromptSubmit");
    assert!(
        none.stdout.is_empty(),
        "no claim, no words: {}",
        none.stdout
    );
    as_session(&home, &["claim"], "session-a", me());
    let other = hook(&home, "session-b", "UserPromptSubmit");
    assert!(other.stdout.is_empty(), "{}", other.stdout);
    let status = as_session(&home, &["status"], "anyone", me());
    assert_eq!(status["waiting"], 1, "an unclaimed session leaves the ping");
    let said = hook(&home, "session-a", "PostToolUse");
    let answer: Value = serde_json::from_str(&said.stdout).unwrap();
    let out = &answer["hookSpecificOutput"];
    assert_eq!(out["hookEventName"], "PostToolUse");
    let text = out["additionalContext"].as_str().unwrap();
    assert!(text.starts_with("P99 reader: "), "{text}");
    assert!(
        text.contains("- initech Storefront ASK-61: Grace Hopper mentioned you on ASK-61. Read it with `p99 show ASK-61 --space initech`."),
        "{text}"
    );
    assert!(!text.contains(&id), "{text}");
    let status = as_session(&home, &["status"], "anyone", me());
    assert_eq!(
        (status["waiting"].as_u64(), status["taken"].as_u64()),
        (Some(0), Some(0)),
        "handed over and acknowledged"
    );
    assert!(
        hook(&home, "session-a", "UserPromptSubmit")
            .stdout
            .is_empty()
    );
    drop_ping(&home, now(), "acme", "Shop", "BUG-2", "reply");
    let prompt: Value =
        serde_json::from_str(&hook(&home, "session-a", "UserPromptSubmit").stdout).unwrap();
    assert_eq!(
        prompt["hookSpecificOutput"]["hookEventName"],
        "UserPromptSubmit"
    );
    drop_ping(&home, now(), "acme", "Shop", "BUG-3", "reply");
    assert!(hook(&home, "session-a", "Stop").stdout.is_empty());
    assert_eq!(as_session(&home, &["status"], "anyone", me())["waiting"], 1);
}

#[test]
fn us_reader_001_the_reader_channel_pushes_each_ping_to_the_claiming_session() {
    use std::io::{BufRead, BufReader, Write};
    let home = home("us-reader-channel");
    as_session(&home, &["claim"], "session-a", me());
    drop_ping(&home, now(), "acme", "Shop", "BUG-1", "assigned");
    let mut child = home
        .command(
            &["reader", "channel"],
            &[("CLAUDE_CODE_SESSION_ID", "session-a")],
        )
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null())
        .spawn()
        .unwrap();
    let mut input = child.stdin.take().unwrap();
    let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
    let mut next = || -> Value { serde_json::from_str(&lines.next().unwrap().unwrap()).unwrap() };
    let init = json!({"jsonrpc": "2.0", "id": 1, "method": "initialize",
        "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "claude-code", "version": "2"}}});
    writeln!(input, "{init}").unwrap();
    let ready = next();
    assert_eq!(ready["id"], 1);
    assert_eq!(
        ready["result"]["capabilities"]["experimental"]["claude/channel"],
        json!({})
    );
    writeln!(
        input,
        "{}",
        json!({"jsonrpc": "2.0", "method": "notifications/initialized"})
    )
    .unwrap();
    let pushed = next();
    assert_eq!(pushed["method"], "notifications/claude/channel");
    assert_eq!(
        pushed["params"]["meta"],
        json!({"space": "acme", "key": "BUG-1", "kind": "assigned", "project": "Shop"})
    );
    assert!(
        pushed["params"]["content"]
            .as_str()
            .unwrap()
            .ends_with("Read it with `p99 show BUG-1 --space acme`."),
        "{pushed}"
    );
    writeln!(
        input,
        "{}",
        json!({"jsonrpc": "2.0", "id": 2, "method": "ping"})
    )
    .unwrap();
    assert_eq!(next()["id"], 2);
    drop(input);
    assert!(child.wait().unwrap().success());
    let status = as_session(&home, &["status"], "anyone", me());
    assert_eq!(
        (status["waiting"].as_u64(), status["taken"].as_u64()),
        (Some(0), Some(0))
    );
}

fn kinds(answer: &Value) -> Vec<(String, String)> {
    answer["pings"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| {
            (
                p["key"].as_str().unwrap().to_owned(),
                p["kind"].as_str().unwrap().to_owned(),
            )
        })
        .collect()
}

#[test]
fn us_reader_001_a_test_ping_reaches_the_claiming_session() {
    let home = home("us-reader-test");
    home.p99(&["reader", "test"]).refused(
        "no session has claimed the reader; run `p99 reader claim` in the session that should hear pings, then test again",
    );
    assert!(!home.dir.join("state").exists());
    as_session(&home, &["claim", "--space", "initech"], "session-a", me());
    home.p99(&["reader", "test", "--space", "acme"]).refused(
        "no claim covers space acme; name a claimed space with --space and its project with --project",
    );
    let sent = home.p99(&["reader", "test", "--space", "initech", "--json"]);
    sent.ok();
    let sent = sent.json();
    assert_eq!(sent["ping"]["kind"], "test");
    assert_eq!(sent["ping"]["key"], "");
    assert_eq!(sent["ping"]["line"], "P99 reader test ping");
    assert_eq!(sent["to"]["session"], "session-a");
    let said = hook(&home, "session-a", "UserPromptSubmit");
    let answer: Value = serde_json::from_str(&said.stdout).unwrap();
    let text = answer["hookSpecificOutput"]["additionalContext"]
        .as_str()
        .unwrap();
    assert!(
        text.contains(
            "- initech: P99 reader test ping. There is no card to read: the reader hears its pings."
        ),
        "{text}"
    );
    let status = as_session(&home, &["status"], "anyone", me());
    assert_eq!(
        (status["waiting"].as_u64(), status["taken"].as_u64()),
        (Some(0), Some(0))
    );
    let text = home.p99(&["reader", "test", "--space", "initech"]);
    text.ok();
    assert!(
        text.stdout.starts_with("test ping ")
            && text.stdout.contains(" waits for reader: session-a"),
        "{}",
        text.stdout
    );
}

#[test]
fn us_reader_001_wait_hands_the_next_ping_to_the_waiting_session_and_exits() {
    use std::io::{BufRead, BufReader};
    let home = home("us-reader-wait");
    home.p99_env(
        &["reader", "wait"],
        &[("CLAUDE_CODE_SESSION_ID", "session-a")],
    )
    .refused("session-a holds no reader claim; run `p99 reader claim` in this session first");
    as_session(
        &home,
        &["claim", "--space", "initech", "--project", "Payroll"],
        "session-a",
        me(),
    );
    as_session(&home, &["claim", "--space", "initech"], "session-b", me());
    let theirs = drop_ping(&home, now(), "initech", "Storefront", "ASK-61", "mention");
    let mut child = home
        .command(
            &["reader", "wait", "--json"],
            &[("CLAUDE_CODE_SESSION_ID", "session-a")],
        )
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .spawn()
        .unwrap();
    let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
    let mine = drop_ping(&home, now(), "initech", "Payroll", "TSK-45", "assigned");
    let said: Value = serde_json::from_str(&lines.next().unwrap().unwrap()).unwrap();
    assert!(child.wait().unwrap().success());
    assert_eq!(taken_ids(&said), [mine]);
    assert_eq!(said["pings"][0]["kind"], "assigned");
    let status = as_session(&home, &["status"], "anyone", me());
    assert_eq!(
        (status["waiting"].as_u64(), status["taken"].as_u64()),
        (Some(1), Some(0)),
        "acknowledged once printed; session-b's ping still waits"
    );
    assert_eq!(
        taken_ids(&as_session(&home, &["take"], "session-b", me())),
        [theirs]
    );
}

#[test]
fn us_reader_001_claims_of_different_scopes_hear_side_by_side() {
    let home = home("us-reader-side");
    as_session(&home, &["claim", "--space", "initech"], "session-a", me());
    let both = as_session(
        &home,
        &[
            "claim",
            "--space",
            "initech",
            "--project",
            "Payroll",
            "--project",
            "Backoffice",
        ],
        "session-b",
        me(),
    );
    assert_eq!(both["claims"].as_array().unwrap().len(), 2);
    as_session(&home, &["claim", "--space", "acme"], "session-c", me());
    let at = now();
    drop_ping(&home, at, "initech", "Payroll", "TSK-45", "assigned");
    drop_ping(&home, at, "initech", "Backoffice", "F-9", "reply");
    drop_ping(&home, at, "initech", "Storefront", "ASK-61", "mention");
    drop_ping(&home, at, "acme", "Shop", "BUG-1", "reactions");
    let status = as_session(&home, &["status"], "anyone", me());
    let held: Vec<(String, Value, u64)> = status["claims"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| {
            (
                c["session"].as_str().unwrap().to_owned(),
                c["project"].clone(),
                c["waiting"].as_u64().unwrap(),
            )
        })
        .collect();
    assert_eq!(
        held,
        [
            ("session-a".to_owned(), Value::Null, 1),
            ("session-b".to_owned(), json!("Payroll"), 1),
            ("session-b".to_owned(), json!("Backoffice"), 1),
            ("session-c".to_owned(), Value::Null, 1),
        ]
    );
    let b = as_session(&home, &["take"], "session-b", me());
    assert_eq!(
        kinds(&b),
        [
            ("F-9".to_owned(), "reply".to_owned()),
            ("TSK-45".to_owned(), "assigned".to_owned())
        ]
    );
    as_session(&home, &["claim", "--space", "initech"], "session-d", me());
    assert!(
        taken_ids(&as_session(&home, &["take"], "session-a", me())).is_empty(),
        "a claim of the same scope takes over"
    );
    assert_eq!(
        kinds(&as_session(&home, &["take"], "session-d", me())),
        [("ASK-61".to_owned(), "mention".to_owned())]
    );
    assert_eq!(
        kinds(&as_session(&home, &["take"], "session-c", me())),
        [("BUG-1".to_owned(), "reactions".to_owned())]
    );
    let gone = as_session(
        &home,
        &["release", "--space", "initech", "--project", "Payroll"],
        "anyone",
        me(),
    );
    assert_eq!(gone["released"], 1);
    assert_eq!(
        as_session(&home, &["release"], "session-b", me())["released"],
        1
    );
    let left = as_session(&home, &["status"], "anyone", me());
    let sessions: Vec<&str> = left["claims"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| c["session"].as_str().unwrap())
        .collect();
    assert_eq!(sessions, ["session-c", "session-d"]);
}

#[test]
fn us_reader_001_a_claim_outlives_its_process_and_a_resumed_session_refreshes_it() {
    let home = home("us-reader-resume");
    let gone = gone_pid();
    as_session(&home, &["claim"], "session-a", gone);
    let id = drop_ping(&home, now(), "initech", "Storefront", "ASK-61", "mention");
    let status = as_session(&home, &["status"], "anyone", me());
    assert_eq!(status["claims"][0]["pid"], gone, "the scope stays held");
    assert_eq!(status["claims"][0]["alive"], false, "its session is gone");
    assert_eq!(status["claims"][0]["waiting"], 1);
    let said = hook(&home, "session-a", "SessionStart");
    assert!(said.stdout.contains("ASK-61"), "{}", said.stdout);
    let id_gone = drop_ping(&home, now(), "initech", "Storefront", "ASK-62", "reply");
    assert_ne!(id, id_gone);
    assert_eq!(
        taken_ids(&as_session(&home, &["take"], "session-a", me())),
        [id_gone]
    );
    let status = as_session(&home, &["status"], "anyone", me());
    assert_eq!(
        status["claims"][0]["pid"],
        me(),
        "the resumed session's pid"
    );
    assert_eq!(status["claims"][0]["session"], "session-a");
    assert_eq!(status["taken"], 1, "a live session keeps what it took");
}

#[test]
fn us_reader_001_wait_delivers_once_and_ack_clears_what_an_earlier_process_took() {
    use std::io::{BufRead, BufReader};
    let home = home("us-reader-once");
    as_session(&home, &["claim", "--space", "initech"], "session-a", me());
    let first = drop_ping(&home, now(), "initech", "Payroll", "TSK-1", "mention");
    let waited = |home: &Home| {
        home.command(
            &["reader", "wait", "--json"],
            &[
                ("CLAUDE_CODE_SESSION_ID", "session-a"),
                ("CLAUDE_PID", &me().to_string()),
            ],
        )
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .spawn()
        .unwrap()
    };
    let mut child = waited(&home);
    let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
    let said: Value = serde_json::from_str(&lines.next().unwrap().unwrap()).unwrap();
    assert!(child.wait().unwrap().success());
    assert_eq!(taken_ids(&said), std::slice::from_ref(&first));
    assert!(lines.next().is_none(), "one ping, then wait exits");
    let status = as_session(&home, &["status"], "anyone", me());
    assert_eq!(
        (status["waiting"].as_u64(), status["taken"].as_u64()),
        (Some(0), Some(0)),
        "what wait printed is delivered"
    );

    let mut child = waited(&home);
    let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
    let second = drop_ping(&home, now(), "initech", "Payroll", "TSK-2", "reply");
    let said: Value = serde_json::from_str(&lines.next().unwrap().unwrap()).unwrap();
    assert!(child.wait().unwrap().success());
    assert_eq!(
        taken_ids(&said),
        [second],
        "the first ping never comes twice"
    );

    let earlier = gone_pid();
    let third = drop_ping(&home, now(), "initech", "Payroll", "TSK-3", "assigned");
    assert_eq!(
        taken_ids(&as_session(&home, &["take"], "session-a", earlier)),
        std::slice::from_ref(&third)
    );
    let status = as_session(&home, &["status"], "anyone", me());
    assert_eq!(
        (status["waiting"].as_u64(), status["taken"].as_u64()),
        (Some(1), Some(0)),
        "the earlier process is gone, so its ping waits again"
    );
    let acked = as_session(&home, &["ack", "--all"], "session-a", me());
    assert_eq!(
        acked["acked"], 1,
        "the same session clears what it took before"
    );

    let fourth = drop_ping(&home, now(), "initech", "Payroll", "TSK-4", "due");
    as_session(&home, &["take"], "session-a", earlier);
    as_session(&home, &["status"], "anyone", me());
    let acked = as_session(&home, &["ack", &fourth], "session-a", me());
    assert_eq!(acked["acked"], 1);
    let status = as_session(&home, &["status"], "anyone", me());
    assert_eq!(
        (status["waiting"].as_u64(), status["taken"].as_u64()),
        (Some(0), Some(0))
    );
}

#[test]
fn us_reader_001_ack_all_clears_what_an_ended_or_unclaimed_taker_of_the_session_left() {
    let home = home("us-reader-left");
    let earlier = gone_pid();
    as_session(
        &home,
        &["claim", "--space", "initech"],
        "session-a",
        earlier,
    );
    as_session(&home, &["claim", "--space", "acme"], "old-wait", earlier);
    let left = drop_ping(&home, now(), "acme", "Shop", "BUG-1", "mention");
    assert_eq!(
        taken_ids(&as_session(&home, &["take"], "old-wait", earlier)),
        std::slice::from_ref(&left)
    );
    as_session(&home, &["release"], "old-wait", earlier);
    let gone = drop_ping(&home, now(), "initech", "Payroll", "TSK-1", "reply");
    assert_eq!(
        taken_ids(&as_session(&home, &["take"], "session-a", earlier)),
        std::slice::from_ref(&gone)
    );
    let acked = as_session(&home, &["ack", "--all"], "session-a", me());
    assert_eq!(
        acked["acked"], 2,
        "a later process of session-a clears what its ended process took, and what it took under a session that holds no claim"
    );
    let status = as_session(&home, &["status"], "anyone", me());
    assert_eq!(
        (status["waiting"].as_u64(), status["taken"].as_u64()),
        (Some(0), Some(0))
    );

    let mine = me();
    as_session(&home, &["claim", "--space", "acme"], "old-wait", mine);
    as_session(&home, &["claim", "--space", "initech"], "session-a", mine);
    let stuck = drop_ping(&home, now(), "acme", "Shop", "BUG-2", "assigned");
    as_session(&home, &["take"], "old-wait", mine);
    as_session(&home, &["release"], "old-wait", mine);
    let status = as_session(&home, &["status"], "anyone", mine);
    assert_eq!(
        status["taken"], 0,
        "a ping whose taker holds no claim is no longer counted taken"
    );
    let acked = as_session(&home, &["ack", &stuck], "session-a", mine);
    assert_eq!(acked["acked"], 1, "it is the same process's to clear");
}

fn asks_home(name: &str) -> Home {
    Home::new(name, |req| {
        let body: Value = serde_json::from_slice(&req.body).unwrap_or(Value::Null);
        if req.is("POST", "/_p99/v1/cards/TSK-9/ask") {
            return Reply::json(
                201,
                json!({"key": "TSK-9", "asked": true, "text": body["text"]}),
            );
        }
        if req.is("POST", "/_p99/v1/cards/TSK-9/answer") {
            return Reply::ok(json!({
                "key": "TSK-9", "go": body["go"], "note": body["note"],
                "ask": "Grace wants a CSV export; I propose --csv",
            }));
        }
        Reply::problem(404, "no such card")
    })
}

#[test]
fn us_reader_002_the_reader_asks_and_only_the_person_answers_go_or_no() {
    let home = asks_home("us-reader-asks");
    let asked = home
        .p99_env(
            &[
                "reader",
                "ask",
                "TSK-9",
                "Grace wants a CSV export; I propose --csv",
                "--json",
            ],
            &[("P99_AGENT", "reader")],
        )
        .ok()
        .json();
    assert_eq!(asked["asked"], true);
    let sent = home.stub.calls("POST", "/_p99/v1/cards/TSK-9/ask");
    assert_eq!(sent.len(), 1);
    assert_eq!(
        sent[0].json()["text"],
        "Grace wants a CSV export; I propose --csv"
    );

    home.p99_env(&["reader", "go", "TSK-9"], &[("P99_AGENT", "reader")])
        .refused("an agent session can't answer for the person: he answers with p99 reader go or no in his own terminal, or in the app or on the web");
    home.p99(&["reader", "go", "TSK-9", "--agent"])
        .refused("an agent session can't answer for the person: he answers with p99 reader go or no in his own terminal, or in the app or on the web");
    assert!(
        home.stub
            .calls("POST", "/_p99/v1/cards/TSK-9/answer")
            .is_empty()
    );

    home.p99(&["reader", "go", "TSK-9", "CSV only"]).ok();
    home.p99(&["reader", "no", "TSK-9"]).ok();
    let answers: Vec<Value> = home
        .stub
        .calls("POST", "/_p99/v1/cards/TSK-9/answer")
        .iter()
        .map(|r| r.json())
        .collect();
    assert_eq!(
        answers,
        [
            json!({"go": true, "note": "CSV only"}),
            json!({"go": false, "note": null}),
        ]
    );

    let log = home.p99(&["reader", "log", "--json"]).ok().json();
    let said: Vec<(String, String)> = log["log"]
        .as_array()
        .unwrap()
        .iter()
        .map(|e| {
            (
                e["what"].as_str().unwrap().to_owned(),
                e["text"].as_str().unwrap().to_owned(),
            )
        })
        .collect();
    assert_eq!(
        said,
        [
            (
                "asked".to_owned(),
                "Grace wants a CSV export; I propose --csv".to_owned()
            ),
            ("answer".to_owned(), "go: CSV only".to_owned()),
            ("answer".to_owned(), "no".to_owned()),
        ]
    );
}

#[test]
fn us_reader_002_the_person_gives_the_go_to_one_of_the_two_agents() {
    let home = Home::new("us-reader-go-with", |req| {
        let body: Value = serde_json::from_slice(&req.body).unwrap_or(Value::Null);
        if req.is("POST", "/_p99/v1/cards/TSK-8/answer") {
            return Reply::problem(
                400,
                "go must be true or false, and note at most 2000 characters",
            );
        }
        if req.is("POST", "/_p99/v1/cards/TSK-9/answer") {
            return Reply::ok(json!({
                "key": "TSK-9", "go": true, "with": body["with"], "note": body["note"], "ask": "The plan",
            }));
        }
        Reply::problem(404, "no such card")
    });
    home.p99_env(
        &["reader", "go", "TSK-9", "--with", "codex"],
        &[("P99_AGENT", "reader")],
    )
    .refused("an agent session can't answer for the person: he answers with p99 reader go or no in his own terminal, or in the app or on the web");
    let answers = |key: &str| {
        home.stub
            .calls("POST", &format!("/_p99/v1/cards/{key}/answer"))
            .iter()
            .map(|r| r.json())
            .collect::<Vec<Value>>()
    };
    assert!(answers("TSK-9").is_empty());

    let done = home
        .p99(&[
            "reader",
            "go",
            "TSK-9",
            "small steps",
            "--with",
            "codex",
            "--json",
        ])
        .ok()
        .json();
    assert_eq!(
        (&done["go"], &done["with"]),
        (&json!(true), &json!("codex"))
    );
    let said = home.p99(&["reader", "go", "TSK-9", "--with", "claude"]);
    assert!(said.ok().stdout.contains("Go with Claude on TSK-9"));
    assert_eq!(
        answers("TSK-9"),
        [
            json!({"with": "codex", "note": "small steps"}),
            json!({"with": "claude", "note": null}),
        ]
    );

    home.p99(&["reader", "go", "TSK-8", "--with", "codex"])
        .refused("this space can't give the go to one agent yet, so nothing was said; the space must be updated first: run p99 deploy");
    assert_eq!(
        answers("TSK-8").len(),
        1,
        "it is not sent again as a plain go"
    );
    let log = home.p99(&["reader", "log", "--json"]).ok().json();
    let texts: Vec<&str> = log["log"]
        .as_array()
        .unwrap()
        .iter()
        .map(|e| e["text"].as_str().unwrap())
        .collect();
    assert_eq!(texts, ["go with Codex: small steps", "go with Claude"]);
}

#[test]
fn us_reader_002_the_person_hands_their_own_unsettled_card_to_one_agent_and_sees_where_it_stands() {
    let home = Home::new("us-reader-go-straight", |req| {
        if !req.is("POST", "/_p99/v1/cards/TSK-9/answer") {
            return Reply::problem(404, "no such card");
        }
        let body: Value = serde_json::from_slice(&req.body).unwrap_or(Value::Null);
        if body["with"] == "cursor" {
            return Reply::problem(400, "no agent is called cursor: name claude or codex");
        }
        let again = body["note"].is_null();
        Reply::ok(json!({
            "key": "TSK-9", "go": true, "with": "codex", "note": body["note"], "already": again,
            "turn": {"id": 17, "kind": "go", "straight": true, "comment": null, "revision": null, "from": null, "to": "codex",
                     "state": if again { "sent" } else { "waiting" }, "opened_at": "2026-10-02T09:00:00.000Z", "mine": true},
        }))
    });
    for envs in [
        [("P99_AGENT", "reader")],
        [("CODEX_THREAD_ID", "codex-thread-1")],
        [("CLAUDE_CODE_SESSION_ID", "claude-session-1")],
    ] {
        home.p99_env(&["reader", "go", "TSK-9", "--with", "codex"], &envs)
            .refused("an agent session can't answer for the person: he answers with p99 reader go or no in his own terminal, or in the app or on the web");
    }
    assert!(home.stub.seen().is_empty());
    let first = home.p99(&["reader", "go", "TSK-9", "first", "--with", "codex"]);
    assert_eq!(
        first.ok().stdout,
        "Go with Codex on TSK-9: waits for Codex\n"
    );
    let again = home.p99(&["reader", "go", "TSK-9", "--with", "codex"]);
    assert_eq!(
        again.ok().stdout,
        "Go with Codex on TSK-9: sent to Codex, from the go you gave before\n"
    );
    let said = home
        .p99(&["reader", "go", "TSK-9", "--with", "codex", "--json"])
        .ok()
        .json();
    assert_eq!(
        (
            &said["turn"]["id"],
            &said["turn"]["state"],
            &said["already"]
        ),
        (&json!(17), &json!("sent"), &json!(true))
    );
    home.p99(&["reader", "go", "TSK-9", "--with", "cursor"])
        .refused("no agent is called cursor: name claude or codex");
    let log = home.p99(&["reader", "log", "--json"]).ok().json();
    assert_eq!(
        log["log"].as_array().unwrap().len(),
        1,
        "a repeat is no second answer"
    );
}

#[test]
fn us_reader_002_with_no_reader_pings_wait_as_a_backlog_and_arrive_as_one_catch_up() {
    let home = home("us-reader-backlog");
    let first = drop_ping(&home, now() - 3, "initech", "Payroll", "TSK-1", "mention");
    let second = drop_ping(&home, now() - 2, "initech", "Payroll", "TSK-2", "reply");
    let other = drop_ping(&home, now() - 1, "acme", "Shop", "BUG-1", "assigned");
    let status = as_session(&home, &["status"], "anyone", me());
    let mut backlog: Vec<(String, String, u64)> = status["backlog"]
        .as_array()
        .unwrap()
        .iter()
        .map(|b| {
            (
                b["space"].as_str().unwrap().to_owned(),
                b["project"].as_str().unwrap().to_owned(),
                b["waiting"].as_u64().unwrap(),
            )
        })
        .collect();
    backlog.sort();
    assert_eq!(
        backlog,
        [
            ("acme".to_owned(), "Shop".to_owned(), 1),
            ("initech".to_owned(), "Payroll".to_owned(), 2),
        ]
    );

    as_session(&home, &["claim", "--space", "initech"], "session-a", me());
    assert_eq!(
        taken_ids(&as_session(&home, &["take"], "session-a", me())),
        [first, second],
        "the claim catches up on its scope's backlog, in order"
    );
    let status = as_session(&home, &["status"], "anyone", me());
    assert_eq!(status["backlog"][0]["space"], "acme");
    as_session(&home, &["claim"], "session-a", me());
    assert_eq!(
        taken_ids(&as_session(&home, &["take"], "session-a", me())),
        [other]
    );
    let log = as_session(&home, &["log"], "anyone", me());
    assert_eq!(log["log"].as_array().unwrap().len(), 3, "{log}");
}

#[test]
fn us_reader_003_a_codex_session_claims_by_its_own_id_and_the_log_names_it() {
    let home = home("us-reader-codex");
    let thread = "01a2a9c2-93e2-7a11-90f8-3145f8f155c7";
    let envs = [
        ("CODEX_THREAD_ID", thread),
        ("CLAUDE_CODE_SESSION_ID", "the-claude-that-started-codex"),
    ];
    let claimed = home.p99_env(&["reader", "claim", "--space", "initech", "--json"], &envs);
    let claimed = claimed.ok().json();
    assert_eq!(claimed["claims"][0]["session"], thread);
    assert_eq!(claimed["claims"][0]["agent"], "codex");
    assert_eq!(claimed["claims"][0]["pid"], Value::Null);
    assert_eq!(claimed["inbox"], false);
    drop_ping(&home, now(), "initech", "Payroll", "TSK-45", "assigned");
    let heard = home.p99_env(&["reader", "wait"], &envs);
    assert!(heard.ok().stdout.contains("mentioned you on TSK-45"));
    let log = home.p99(&["reader", "log", "--json"]).ok().json();
    assert_eq!(log["log"][0]["agent"], "codex");
    assert_eq!(log["log"][0]["key"], "TSK-45");
    let said = home.p99(&["reader", "log"]);
    assert!(
        said.ok().stdout.contains("⬡ Codex  ping"),
        "{}",
        said.stdout
    );
    home.p99_env(&["reader", "go", "TSK-45"], &[("CODEX_THREAD_ID", thread)])
        .refused("an agent session can't answer for the person: he answers with p99 reader go or no in his own terminal, or in the app or on the web");
}

#[test]
fn us_reader_003_any_agent_waits_under_a_name_of_its_own() {
    let home = home("us-reader-any");
    home.p99(&[
        "reader",
        "claim",
        "--session",
        "gemini-1",
        "--space",
        "initech",
    ])
    .ok();
    drop_ping(&home, now(), "initech", "Payroll", "TSK-46", "assigned");
    let heard = home.p99(&["reader", "wait", "--session", "gemini-1", "--json"]);
    assert_eq!(heard.ok().json()["pings"][0]["key"], "TSK-46");
}

#[cfg(target_os = "linux")]
#[test]
fn us_reader_003_a_codex_claim_keeps_the_program_the_session_runs_in() {
    let home = home("us-reader-codex-program");
    let thread = "01a2a9c2-93e2-7a11-90f8-3145f8f155c7";
    let codex_home = home.dir.join("codex-home");
    let locks = codex_home.join("thread-writer-locks");
    std::fs::create_dir_all(&locks).unwrap();
    let held = std::fs::File::create(locks.join(format!("{thread}.lock"))).unwrap();
    held.lock().unwrap();
    let program = home.dir.join("codex");
    std::fs::copy(std::fs::canonicalize("/bin/sh").unwrap(), &program).unwrap();
    let asked = home.command(
        &["reader", "claim", "--json"],
        &[
            ("CODEX_THREAD_ID", thread),
            ("CODEX_HOME", codex_home.to_str().unwrap()),
        ],
    );
    let mut inside = Command::new(&program);
    inside
        .args(["-c", "\"$@\"; exit $?", "codex"])
        .arg(asked.get_program())
        .args(asked.get_args());
    for (name, value) in asked.get_envs() {
        match value {
            Some(value) => inside.env(name, value),
            None => inside.env_remove(name),
        };
    }
    let out = inside.output().unwrap();
    let said: Value = serde_json::from_slice(&out.stdout).unwrap();
    assert_eq!(said["inbox"], true, "{said}");
    let kept = std::fs::read_dir(mailbox(&home).join("doors"))
        .unwrap()
        .next()
        .unwrap()
        .unwrap();
    let kept: Value = serde_json::from_slice(&std::fs::read(kept.path()).unwrap()).unwrap();
    assert_eq!(kept["codex"]["program"], program.to_str().unwrap());
    assert_eq!(kept["codex"]["thread"], thread);
}

#[cfg(unix)]
#[test]
fn us_reader_004_bufinda_tells_one_exact_conversation_with_no_config_and_no_network() {
    use std::os::unix::fs::PermissionsExt;
    let home = home("us-reader-tell");
    std::fs::remove_file(home.file()).unwrap();
    let thread = "01a2a9c2-93e2-7a11-90f8-3145f8f155c7";
    let codex_home = home.dir.join(".codex");
    let locks = codex_home.join("thread-writer-locks");
    std::fs::create_dir_all(&locks).unwrap();
    let bin = home.dir.join("bin");
    std::fs::create_dir_all(&bin).unwrap();
    let program = bin.join("codex");
    std::fs::write(
        &program,
        "#!/bin/sh\nprintf '%s\\n' \"$@\" >> \"$CODEX_HOME/queued\"\n",
    )
    .unwrap();
    std::fs::set_permissions(&program, std::fs::Permissions::from_mode(0o755)).unwrap();
    let path = format!("{}:/usr/bin:/bin", bin.display());
    let env = [("PATH", path.as_str())];
    let args = |session: &'static str, with: &'static str| {
        [
            "reader",
            "tell",
            "--session",
            session,
            "--with",
            with,
            "--key",
            "small-blind-7",
            "--json",
        ]
    };
    let words = Some("Read the notes of take 3 in Bufinda.\n");
    let tell = || home.run(&args(thread, "codex"), &env, words);

    let closed = tell();
    assert_eq!(
        closed.ok().json(),
        json!({"ok": true, "state": "waiting", "why": "this conversation is not open on this computer"})
    );
    assert!(!codex_home.join("queued").exists());

    let held = std::fs::File::create(locks.join(format!("{thread}.lock"))).unwrap();
    held.lock().unwrap();
    for _ in 0..2 {
        assert_eq!(
            tell().ok().json(),
            json!({"ok": true, "state": "sent", "why": null})
        );
    }
    let queued = std::fs::read_to_string(codex_home.join("queued")).unwrap();
    assert_eq!(
        queued,
        format!(
            "queue\n--thread\n{thread}\n--message=From P99, not typed by the person.\nBufinda sent this through P99; the person did not type it.\n\nRead the notes of take 3 in Bufinda.\n"
        )
    );

    home.run(&args("the-small-blind", "codex"), &env, words)
        .refused("--session takes the conversation's full id, such as 01a2a9c2-93e2-7a11-90f8-3145f8f155c7");
    home.run(&args(thread, "pi"), &env, words)
        .refused("--with takes codex or claude");
    home.run(&args(thread, "codex"), &env, None)
        .refused("give the message on standard input, 1 to 20000 characters");
    assert!(!home.file().exists());
    assert!(home.stub.seen().is_empty());
    assert!(!mailbox(&home).join("claim").exists());
}
