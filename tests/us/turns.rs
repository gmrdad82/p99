use std::io::{BufRead, BufReader};
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde_json::{Value, json};

use crate::fake;
use crate::home::{Home, Out};
use crate::stub::{Line, Reply, Req, thread};

const AT: &str = "2026-10-02T09:00:00.000Z";

#[derive(Default)]
struct Card {
    old: bool,
    talk: Value,
    turns: Vec<Value>,
    answer_to: Value,
    held: bool,
}

type Shared = Arc<Mutex<Card>>;

fn turn(id: i64, to: &str, state: &str, revision: i64) -> Value {
    json!({
        "id": id, "kind": "comment", "comment": 31, "revision": revision,
        "from": if to == "codex" { "claude" } else { "codex" }, "to": to, "state": state,
        "opened_at": AT, "sent_at": null, "taken_at": null, "ended_at": null, "answered_by": null,
        "unseen_at": "2026-10-02T09:30:00.000Z", "mine": true
    })
}

fn talk(state: &str, agent: &str, other: Option<&str>) -> Value {
    json!({"state": state, "agent": agent, "other": other, "turns": 1, "most": 8, "comment": null, "revision": null, "at": AT})
}

fn answer(card: &Shared, req: &Req) -> Reply {
    let mut card = card.lock().unwrap();
    let to_turns = req.path.ends_with("/settle")
        || req.path.ends_with("/agree")
        || req.path.contains("/turns");
    if to_turns && card.old {
        return Reply::problem(404, "no such route");
    }
    match (req.method.as_str(), req.path.as_str()) {
        ("GET", "/_p99/v1/issues/12") => {
            let mut shown = thread(12, "The total does not update");
            shown["comments"] = json!([
                {"id": 30, "author": {"email": "grace@example.com", "name": "Grace Hopper"}, "body": "Which tax rate?",
                 "internal": true, "created_at": AT, "revision": 1, "to": null},
                {"id": 31, "author": {"email": "ada@example.com", "name": "Ada Lovelace", "agent": true}, "body": "Sum once, on save.",
                 "internal": false, "created_at": AT, "revision": 2, "to": "codex"}
            ]);
            if !card.old {
                shown["answer_to"] = card.answer_to.clone();
                shown["turns"] = json!(card.turns);
                shown["talk"] = card.talk.clone();
            }
            Reply::ok(shown)
        }
        ("POST", "/_p99/v1/cards/12/settle") => {
            let with = req.json()["with"].as_str().map(str::to_owned);
            let state = if with.is_some() { "talking" } else { "alone" };
            let me = if req.actor()["via"] == "codex" {
                "codex"
            } else {
                "claude"
            };
            card.talk = talk(state, me, with.as_deref());
            Reply::json(201, json!({"key": "BUG-12", "talk": card.talk}))
        }
        ("POST", "/_p99/v1/cards/12/turns") => Reply::json(
            201,
            json!({"key": "BUG-12", "comment": {"id": 32, "revision": 1, "to": req.json()["to"], "parent_id": 31, "body": req.json()["body"], "created_at": AT},
                   "turn": turn(6, "claude", "waiting", 1), "talk": talk("talking", "claude", Some("codex"))}),
        ),
        ("POST", "/_p99/v1/cards/12/agree") => Reply::ok(
            json!({"key": "BUG-12", "agreed": true, "waits_for": null, "talk": talk("agreed", "claude", Some("codex"))}),
        ),
        ("POST", "/_p99/v1/turns/5/take") if card.held => {
            Reply::problem(409, "another session of Codex has this turn")
        }
        ("POST", "/_p99/v1/turns/5/take") => {
            let mut taken = turn(5, "codex", "taken", 2);
            taken["taken_at"] = json!(AT);
            card.turns = vec![taken.clone()];
            Reply::ok(json!({"turn": taken, "taken": true}))
        }
        ("POST", "/_p99/v1/cards/12/comments") => Reply::json(
            201,
            json!({"key": "BUG-12", "comment": {"id": 40, "parent_id": req.json()["parent"], "author": {"name": "Ada Lovelace", "username": "ada", "agent": true, "via": null},
                   "body": req.json()["body"], "internal": req.json()["internal"], "created_at": AT}}),
        ),
        _ => fake::any(req),
    }
}

fn home(name: &str) -> (Home, Shared) {
    let card = Shared::default();
    let shared = Arc::clone(&card);
    (Home::new(name, move |req: &Req| answer(&shared, req)), card)
}

fn claude(home: &Home, args: &[&str]) -> Out {
    let pid = std::process::id().to_string();
    home.p99_env(
        args,
        &[
            ("CLAUDE_CODE_SESSION_ID", "claude-session-1"),
            ("CLAUDE_PID", &pid),
        ],
    )
}

fn codex(home: &Home, args: &[&str]) -> Out {
    home.p99_env(args, &[("CODEX_THREAD_ID", "codex-thread-1")])
}

fn parties(home: &Home) -> PathBuf {
    home.dir.join("state/p99/mailbox/turns/sessions")
}

#[test]
fn us_turns_001_settle_with_one_agent_says_so_and_with_two_opens_the_talk() {
    let (home, _) = home("us-turns-settle");
    let alone = claude(&home, &["card", "settle", "BUG-12", "--agent"]);
    alone.ok();
    assert!(
        alone.stdout.contains("no other agent is connected here")
            && alone.stdout.contains("p99 reader ask BUG-12"),
        "{}",
        alone.stdout
    );
    let sent = home.stub.call("POST", "/_p99/v1/cards/12/settle");
    assert_eq!(sent.json(), json!({}));
    let both = codex(&home, &["card", "settle", "BUG-12", "--agent", "--json"]);
    both.ok();
    let said = both.json();
    assert_eq!(
        (&said["with"], &said["session"]),
        (&json!("claude"), &json!(true))
    );
    assert_eq!(said["talk"]["state"], "talking");
    assert_eq!(said["sync"], "off");
    let sent = home.stub.calls("POST", "/_p99/v1/cards/12/settle");
    assert_eq!(
        sent[1].json(),
        json!({"with": "claude"}),
        "the agent list names it"
    );
    let status = home.p99(&["reader", "status", "--json"]).json();
    let agents: Vec<&str> = status["turns"]
        .as_array()
        .unwrap()
        .iter()
        .map(|party| party["agent"].as_str().unwrap())
        .collect();
    assert_eq!(agents, ["claude", "codex"]);
    assert_eq!(status["claims"], json!([]), "no reader claim is made");
}

#[test]
fn us_turns_002_more_than_one_other_agent_is_the_persons_choice() {
    let (home, _) = home("us-turns-three");
    codex(&home, &["reader", "claim", "--turns"]).ok();
    home.p99_env(
        &["reader", "claim", "--turns", "--session", "gpt-own-name"],
        &[("P99_AGENT", "gpt")],
    )
    .ok();
    let asked = claude(&home, &["card", "settle", "BUG-12", "--agent"]);
    asked.refused("Codex and GPT are here: ask your person which one settles this card with you, then p99 card settle BUG-12 --with <agent>");
    assert!(home.stub.writes().is_empty(), "nothing was written");
    let named = claude(
        &home,
        &["card", "settle", "BUG-12", "--with", "codex", "--agent"],
    );
    named.ok();
    assert!(
        named.stdout.contains("you settle BUG-12 with Codex"),
        "{}",
        named.stdout
    );
    let person = home.p99(&["card", "settle", "BUG-12"]);
    person.refused("only an agent settles a card with another agent; add --agent");
}

#[test]
fn us_turns_003_the_addressed_agent_takes_the_turn_by_reading_the_card_and_nobody_else_does() {
    let (home, card) = home("us-turns-take");
    card.lock().unwrap().turns = vec![turn(5, "codex", "sent", 2)];
    codex(&home, &["show", "BUG-12"]).ok();
    assert!(
        home.stub.under("POST", "/_p99/v1/turns/").is_empty(),
        "a session with no part in the card takes nothing"
    );
    assert!(!parties(&home).exists(), "and is subscribed to nothing");
    claude(
        &home,
        &["card", "settle", "BUG-12", "--with", "codex", "--agent"],
    )
    .ok();
    claude(&home, &["show", "BUG-12"]).ok();
    assert!(home.stub.under("POST", "/_p99/v1/turns/").is_empty());
    codex(
        &home,
        &["card", "settle", "BUG-12", "--with", "claude", "--agent"],
    )
    .ok();
    let read = codex(&home, &["show", "BUG-12"]);
    read.ok();
    assert!(
        read.stderr
            .contains("this turn is yours: comment 31 from Claude, revision 2"),
        "{}",
        read.stderr
    );
    assert!(
        read.stdout
            .contains("said to Codex (comment 31, revision 2); Codex reads it"),
        "{}",
        read.stdout
    );
    let took = home.stub.call("POST", "/_p99/v1/turns/5/take").json();
    assert_eq!(
        (&took["revision"], &took["agent"]),
        (&json!(2), &json!("codex"))
    );
    let session = took["session"].as_str().unwrap();
    assert!(
        session.len() == 24 && !session.contains("codex"),
        "{session}"
    );
    codex(&home, &["card", "show", "BUG-12"]).code.unwrap();
    assert_eq!(home.stub.calls("POST", "/_p99/v1/turns/5/take").len(), 1);

    let agreed = codex(
        &home,
        &["card", "agree", "BUG-12", "--comment", "31", "--agent"],
    );
    agreed.ok();
    assert!(
        agreed.stdout.contains("waits for the person's go"),
        "{}",
        agreed.stdout
    );
    let sent = home.stub.call("POST", "/_p99/v1/cards/12/agree").json();
    assert_eq!(
        sent,
        json!({"comment": 31, "revision": 2}),
        "the revision it read"
    );
    let again = codex(
        &home,
        &["card", "agree", "BUG-12", "--comment", "31", "--agent"],
    );
    assert_eq!(again.code, Some(1));
    assert!(
        again.stderr.contains("read comment 31 first"),
        "{}",
        again.stderr
    );
}

#[test]
fn us_turns_004_a_second_session_of_the_agent_is_told_the_turn_is_held() {
    let (home, card) = home("us-turns-held");
    {
        let mut card = card.lock().unwrap();
        card.turns = vec![turn(5, "codex", "waiting", 2)];
        card.held = true;
    }
    codex(&home, &["reader", "claim", "--turns", "--space", "main"]).ok();
    let read = codex(&home, &["show", "BUG-12"]);
    read.ok();
    assert!(
        read.stderr
            .contains("p99: another session of Codex has this turn"),
        "{}",
        read.stderr
    );
    assert!(
        read.stdout.contains("Codex has not seen it yet"),
        "{}",
        read.stdout
    );
}

#[test]
fn us_turns_005_a_comment_to_an_agent_is_a_turn_and_without_to_an_ordinary_comment() {
    let (home, _) = home("us-turns-to");
    let said = claude(
        &home,
        &[
            "card",
            "comment",
            "BUG-12",
            "Sum once.",
            "--to",
            "codex",
            "--agent",
            "--json",
        ],
    );
    said.ok();
    let said = said.json();
    assert_eq!(
        (&said["comment"]["to"], &said["turn"]["state"]),
        (&json!("codex"), &json!("waiting"))
    );
    let sent = home.stub.call("POST", "/_p99/v1/cards/12/turns").json();
    assert_eq!(
        (&sent["body"], &sent["to"]),
        (&json!("Sum once."), &json!("codex"))
    );
    assert!(
        home.stub
            .calls("POST", "/_p99/v1/cards/12/comments")
            .is_empty()
    );
    claude(&home, &["card", "comment", "BUG-12", "Fixed.", "--agent"]).ok();
    assert_eq!(home.stub.calls("POST", "/_p99/v1/cards/12/turns").len(), 1);
    let person = home.p99(&["card", "comment", "BUG-12", "x", "--to", "codex"]);
    person.refused("only an agent settles a card with another agent; add --agent");
    let mixed = claude(
        &home,
        &[
            "card",
            "comment",
            "BUG-12",
            "x",
            "--to",
            "codex",
            "--internal",
        ],
    );
    assert_eq!(mixed.code, Some(2), "{}", mixed.stderr);
}

#[test]
fn us_turns_006_answer_replies_to_the_one_who_asked_and_never_opens_a_talk() {
    let (home, card) = home("us-turns-answer");
    let nobody = claude(&home, &["card", "answer", "BUG-12", "Twenty.", "--agent"]);
    nobody.refused(
        "nobody waits for an answer on BUG-12: ask your person whom to answer; nothing was written",
    );
    assert!(home.stub.writes().is_empty());
    card.lock().unwrap().answer_to = json!({"comment": 30, "author": {"name": "Grace Hopper", "username": "grace", "agent": false, "via": null}, "at": AT});
    let shown = claude(&home, &["show", "BUG-12", "--json"]).json();
    assert_eq!(shown["answer_to"]["comment"], 30);
    let done = claude(
        &home,
        &["card", "answer", "BUG-12", "Twenty.", "--agent", "--json"],
    );
    done.ok();
    assert_eq!(done.json()["answered"]["author"]["username"], "grace");
    let sent = home.stub.call("POST", "/_p99/v1/cards/12/comments").json();
    assert_eq!(
        (&sent["parent"], &sent["answers"], &sent["internal"]),
        (&json!(30), &json!(30), &json!(true))
    );
    claude(
        &home,
        &["card", "answer", "BUG-12", "Twenty.", "--comment", "29", "--agent"],
    )
    .refused("Grace Hopper waits for an answer on BUG-12 now, not the one you read: read it with p99 show BUG-12 and ask your person; nothing was written");
    assert_eq!(
        home.stub.calls("POST", "/_p99/v1/cards/12/comments").len(),
        1
    );
    card.lock().unwrap().answer_to =
        json!({"comment": null, "author": {"name": "Grace Hopper", "username": "grace"}, "at": AT});
    claude(
        &home,
        &[
            "card",
            "answer",
            "BUG-12",
            "Twenty.",
            "--comment",
            "0",
            "--agent",
        ],
    )
    .ok();
    let sent = home.stub.calls("POST", "/_p99/v1/cards/12/comments")[1].json();
    assert_eq!((sent.get("parent"), &sent["answers"]), (None, &json!(0)));
    assert!(
        home.stub
            .under("POST", "/_p99/v1/cards/12/turns")
            .is_empty()
    );
}

#[test]
fn us_turns_007_an_older_space_says_it_must_be_updated_and_shows_cards_as_before() {
    let (home, card) = home("us-turns-old");
    card.lock().unwrap().old = true;
    let must = "this space can't pass a card between agents yet; the space must be updated first: run p99 deploy";
    claude(&home, &["card", "settle", "BUG-12", "--agent"]).refused(must);
    claude(
        &home,
        &["card", "comment", "BUG-12", "x", "--to", "codex", "--agent"],
    )
    .refused(must);
    claude(
        &home,
        &[
            "card",
            "agree",
            "BUG-12",
            "--comment",
            "31",
            "--revision",
            "1",
            "--agent",
        ],
    )
    .refused(must);
    claude(&home, &["card", "answer", "BUG-12", "x", "--agent"]).refused(must);
    let shown = claude(&home, &["show", "BUG-12", "--json"]);
    shown.ok();
    assert_eq!(shown.json().get("answer_to"), Some(&Value::Null));
    claude(&home, &["card", "comment", "BUG-12", "Fixed.", "--agent"]).ok();
}

#[test]
fn us_turns_008_a_session_hears_turns_beside_the_reader_and_hands_them_over() {
    let (home, card) = home("us-turns-reader");
    claude(&home, &["reader", "claim", "--space", "main"]).ok();
    let before = std::fs::read_to_string(home.dir.join("state/p99/mailbox/claim")).unwrap();
    let opted = codex(
        &home,
        &["reader", "claim", "--turns", "--space", "main", "--json"],
    );
    opted.ok();
    let opted = opted.json();
    assert_eq!(opted["turns"]["agent"], "codex");
    assert_eq!(
        opted["turns"]["scopes"],
        json!([{"space": "main", "project": null}])
    );
    let after = std::fs::read_to_string(home.dir.join("state/p99/mailbox/claim")).unwrap();
    assert_eq!(before, after, "the reader's claim is left alone");

    let mut open = turn(5, "codex", "waiting", 2);
    open["key"] = json!("BUG-12");
    open["title"] = json!("The total does not update");
    open["project"] = json!("Shop");
    card.lock().unwrap().turns = vec![turn(5, "codex", "waiting", 2)];
    let dir = home.dir.join("state/p99/mailbox/turns/open");
    std::fs::create_dir_all(&dir).unwrap();
    let held = json!({"space": "main", "turn": open}).to_string();
    std::fs::write(dir.join("main-5.json"), &held).unwrap();

    let status = home.p99(&["reader", "status"]);
    assert!(
        status
            .stdout
            .contains("turns: codex-thread-1 (Codex), space main, 1 waiting"),
        "{}",
        status.stdout
    );
    let nothing = claude(&home, &["reader", "take", "--json"]).json();
    assert_eq!(nothing["turns"], json!([]));
    let waited = codex(&home, &["reader", "wait", "--json"]);
    waited.ok();
    let line = waited.json()["turns"][0]["line"]
        .as_str()
        .unwrap()
        .to_owned();
    assert!(
        line.contains("Claude wrote comment 31 to you on main BUG-12"),
        "{line}"
    );
    assert!(
        home.stub.under("POST", "/_p99/v1/turns/").is_empty(),
        "handed over is not taken"
    );
    let taken = codex(&home, &["reader", "take", "--json"]);
    taken.ok();
    let taken = taken.json();
    assert_eq!(taken["turns"][0]["body"], "Sum once, on save.");
    assert_eq!(taken["turns"][0]["turn"]["state"], "taken");
    assert_eq!(
        codex(&home, &["reader", "take", "--json"]).json()["turns"],
        json!([])
    );

    let left = codex(&home, &["reader", "release", "--turns", "--json"]).json();
    assert_eq!(left["released"], 1);
    assert_eq!(
        home.p99(&["reader", "status", "--json"]).json()["turns"],
        json!([])
    );
    assert!(home.dir.join("state/p99/mailbox/claim").is_file());
}

#[cfg(unix)]
fn posted(listener: &std::os::unix::net::UnixListener, until: Instant) -> Option<Value> {
    listener.set_nonblocking(true).unwrap();
    while Instant::now() < until {
        if let Ok((conn, _)) = listener.accept() {
            conn.set_nonblocking(false).unwrap();
            conn.set_read_timeout(Some(Duration::from_secs(1))).unwrap();
            let said = BufReader::new(conn)
                .lines()
                .map_while(Result::ok)
                .filter_map(|line| serde_json::from_str::<Value>(&line).ok())
                .find(|frame| frame["type"] == "user");
            if said.is_some() {
                return said;
            }
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    None
}

#[test]
#[cfg(unix)]
fn us_turns_009_the_sync_process_hands_a_live_turn_to_the_session_and_says_sent() {
    let card = Shared::default();
    let shared = Arc::clone(&card);
    let line = Line::default();
    let stream = line.clone();
    let home = Home::new("us-turns-live", move |req: &Req| match req.path.as_str() {
        "/_p99/v1/stream" => Reply::Line(stream.clone()),
        "/_p99/v1/turns" => Reply::ok(json!({"turns": shared.lock().unwrap().turns})),
        "/_p99/v1/turns/5/sent" => {
            Reply::ok(json!({"turn": turn(5, "claude", "sent", 2), "sent": true}))
        }
        _ => answer(&shared, req),
    });
    let socket = home.dir.join("s.sock");
    let listener = std::os::unix::net::UnixListener::bind(&socket).unwrap();
    let pid = std::process::id().to_string();
    let socket = socket.display().to_string();
    let envs = [
        ("CLAUDE_CODE_SESSION_ID", "claude-session-1"),
        ("CLAUDE_PID", pid.as_str()),
        ("CLAUDE_CODE_MESSAGING_SOCKET", socket.as_str()),
    ];
    let settled = home.p99_env(
        &[
            "card", "settle", "BUG-12", "--with", "codex", "--agent", "--json",
        ],
        &envs,
    );
    settled.ok();
    assert_eq!(settled.json()["inbox"], true);
    let mut sync = home
        .command(&["sync", "--serve"], &[])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .unwrap();
    let until = Instant::now() + Duration::from_secs(4);
    while home.stub.calls("GET", "/_p99/v1/turns").is_empty() && Instant::now() < until {
        std::thread::sleep(Duration::from_millis(10));
    }
    let mut open = turn(5, "claude", "waiting", 2);
    open["key"] = json!("BUG-12");
    open["title"] = json!("The total does not update");
    open["project"] = json!("Shop");
    card.lock().unwrap().turns = vec![open];
    line.say(
        &json!({"type": "turn", "key": "BUG-12", "title": "The total does not update", "space": "main", "project": "Shop",
                "at": AT, "turn": {"id": 5, "kind": "comment", "comment": 31, "revision": 2, "from": "codex", "to": "claude", "state": "waiting"}, "talk": "talking"})
        .to_string(),
    );
    let frame = posted(&listener, until);
    while home.stub.calls("POST", "/_p99/v1/turns/5/sent").is_empty() && Instant::now() < until {
        std::thread::sleep(Duration::from_millis(10));
    }
    sync.kill().unwrap();
    sync.wait().unwrap();
    let frame = frame.expect("the session is handed the turn");
    let text = frame["message"]["content"].as_str().unwrap();
    assert!(
        text.contains("Codex wrote comment 31 to you on main BUG-12"),
        "{text}"
    );
    let sent = home.stub.call("POST", "/_p99/v1/turns/5/sent").json();
    assert_eq!(sent["revision"], 2);
}
