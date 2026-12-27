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
    keeps_no_files: bool,
    refuses: String,
    kept: Vec<(String, String, String)>,
    told: Vec<Value>,
    asked: Value,
    withdrawn: Vec<String>,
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
        || req.path.ends_with("/done")
        || req.path.contains("/turns");
    if to_turns && card.old {
        return Reply::problem(404, "no such route");
    }
    match (req.method.as_str(), req.path.as_str()) {
        ("GET", "/_p99/v1/issues/12") => {
            let mut shown = thread(12, "The total doesn't update");
            shown["comments"] = json!([
                {"id": 30, "author": {"email": "grace@example.com", "name": "Grace Hopper"}, "body": "Which tax rate?",
                 "created_at": AT, "revision": 1, "to": null},
                {"id": 31, "author": {"email": "ada@example.com", "name": "Ada Lovelace", "agent": true}, "body": "Sum once, on save.",
                 "created_at": AT, "revision": 2, "to": "codex"}
            ]);
            if !card.old {
                shown["answer_to"] = card.answer_to.clone();
                shown["turns"] = json!(card.turns);
                shown["talk"] = card.talk.clone();
                shown["asked"] = card.asked.clone();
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
        ("POST", "/_p99/v1/cards/12/turns/check") if card.keeps_no_files => {
            Reply::problem(404, "no such route")
        }
        ("POST", "/_p99/v1/cards/12/turns/check") => {
            let sent = req.json();
            let files: Vec<Option<&str>> = sent["files"]
                .as_array()
                .unwrap()
                .iter()
                .map(|file| {
                    let found = card
                        .kept
                        .iter()
                        .find(|one| file["sha256"] == one.2 && file["name"] == one.1);
                    found.map(|one| one.0.as_str())
                })
                .collect();
            let said = card
                .told
                .iter()
                .any(|one| one["client_uid"] == sent["client_uid"]);
            Reply::ok(json!({"said": said, "stops": false, "seen": "31.2", "files": files}))
        }
        ("PUT", path) if path.starts_with("/_p99/v1/issues/12/attachments/") => {
            assert_eq!(req.param("for"), Some("turn"));
            let name = req.param("name").unwrap().to_owned();
            if name == card.refuses {
                return Reply::problem(500, "the store is away");
            }
            let uid = req.path.rsplit('/').next().unwrap().to_owned();
            let sha = sha(&req.body);
            card.kept.push((uid.clone(), name.clone(), sha));
            Reply::json(
                201,
                json!({"id": 40 + card.kept.len(), "client_uid": uid, "role": "file", "name": name, "bytes": req.body.len()}),
            )
        }
        ("POST", "/_p99/v1/cards/12/turns") => {
            let sent = req.json();
            card.told.push(sent.clone());
            let files: Vec<Value> = sent["files"]
                .as_array()
                .into_iter()
                .flatten()
                .map(|uid| {
                    let at = card.kept.iter().position(|one| *uid == one.0).unwrap();
                    json!({"id": 41 + at, "client_uid": uid, "role": "file", "name": card.kept[at].1, "comment_id": 32})
                })
                .collect();
            Reply::json(
                201,
                json!({"key": "BUG-12", "comment": {"id": 32, "revision": 1, "to": sent["to"], "parent_id": 31, "body": sent["body"], "created_at": AT},
                       "turn": turn(6, "claude", "waiting", 1), "talk": talk("talking", "claude", Some("codex")), "attachments": files}),
            )
        }
        ("POST", "/_p99/v1/cards/12/agree") => Reply::ok(
            json!({"key": "BUG-12", "agreed": true, "waits_for": null, "talk": talk("agreed", "claude", Some("codex"))}),
        ),
        ("POST", "/_p99/v1/cards/12/turns/last") => {
            let sent = req.json();
            card.told.push(sent.clone());
            let mut last = turn(7, "claude", "waiting", 1);
            last["kind"] = json!("last");
            Reply::json(
                201,
                json!({"key": "BUG-12", "comment": {"id": 33, "revision": 1, "to": sent["to"], "parent_id": 31, "body": sent["body"], "created_at": AT},
                       "turn": last, "talk": talk("ended", "claude", Some("codex")), "attachments": []}),
            )
        }
        ("POST", "/_p99/v1/turns/7/take") => {
            let mut over = turn(7, "codex", "answered", 2);
            over["kind"] = json!("last");
            Reply::ok(json!({"turn": over, "taken": true}))
        }
        ("POST", "/_p99/v1/cards/12/agree/done") => Reply::ok(
            json!({"key": "BUG-12", "agreed": true, "waits_for": null, "done": req.json()["done"], "already": false, "talk": talk("ended", "claude", Some("codex"))}),
        ),
        ("POST", "/_p99/v1/cards/BUG-12/ask") => {
            card.asked = json!({"at": "2026-10-02T11:00:00.000Z", "text": req.json()["text"]});
            Reply::json(
                201,
                json!({"key": "BUG-12", "asked": true, "text": req.json()["text"], "at": card.asked["at"]}),
            )
        }
        ("POST", "/_p99/v1/cards/12/ask/done") => {
            let sent = req.json();
            let at = sent["asked"].as_str().unwrap().to_owned();
            let already = card.withdrawn.contains(&at);
            if !already && card.asked["at"] != sent["asked"] {
                return Reply::problem(
                    409,
                    "a newer question waits for the person on this card now, so nothing was changed",
                );
            }
            if !already {
                card.withdrawn.push(at);
                card.asked = Value::Null;
            }
            Reply::ok(
                json!({"key": "BUG-12", "withdrawn": true, "already": already, "done": sent["done"], "talk": null}),
            )
        }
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
                   "body": req.json()["body"], "created_at": AT}}),
        ),
        _ => fake::any(req),
    }
}

fn sha(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    crate::stub::hex(&Sha256::digest(bytes))
}

fn picture(home: &Home, name: &str) -> String {
    let path = home.dir.join(name);
    std::fs::write(&path, format!("picture {name}")).unwrap();
    std::fs::canonicalize(path)
        .unwrap()
        .to_str()
        .unwrap()
        .to_owned()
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
        read.stdout.contains("Codex hasn't answered yet"),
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
            "card", "comment", "BUG-12", "x", "--to", "codex", "--reply", "30",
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
        (&sent["parent"], &sent["answers"]),
        (&json!(30), &json!(30))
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
    open["title"] = json!("The total doesn't update");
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
        "handed over isn't taken"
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
    open["title"] = json!("The total doesn't update");
    open["project"] = json!("Shop");
    card.lock().unwrap().turns = vec![open];
    line.say(
        &json!({"type": "turn", "key": "BUG-12", "title": "The total doesn't update", "space": "main", "project": "Shop",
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

const PUTS: &str = "/_p99/v1/issues/12/attachments/";

fn steps(home: &Home) -> Vec<String> {
    home.stub
        .writes()
        .iter()
        .map(|req| match req.param("name") {
            Some(name) => format!("file {name}"),
            None => req.path.rsplit('/').next().unwrap().to_owned(),
        })
        .collect()
}

#[test]
fn us_turns_020_a_comment_to_an_agent_sends_its_files_first_and_then_the_turn_that_names_them() {
    let (home, card) = home("us-turns-files");
    let (cart, total) = (picture(&home, "cart.png"), picture(&home, "total.png"));
    let say = [
        "card",
        "comment",
        "BUG-12",
        "Compare the two totals.",
        "--to",
        "codex",
        "--attach",
        &cart,
        "--attach",
        &total,
        "--agent",
        "--json",
    ];
    let said = claude(&home, &say);
    said.ok();
    assert_eq!(
        steps(&home),
        ["check", "file cart.png", "file total.png", "turns"]
    );
    let said = said.json();
    let names: Vec<&str> = said["attachments"]
        .as_array()
        .unwrap()
        .iter()
        .map(|file| file["name"].as_str().unwrap())
        .collect();
    assert_eq!(names, ["cart.png", "total.png"]);
    assert_eq!(said["attachments"][0]["comment_id"], 32);
    let sent = home.stub.call("POST", "/_p99/v1/cards/12/turns").json();
    let kept: Vec<String> = card
        .lock()
        .unwrap()
        .kept
        .iter()
        .map(|one| one.0.clone())
        .collect();
    assert_eq!(
        (&sent["files"], &sent["seen"]),
        (&json!(kept), &json!("31.2"))
    );
    let again = claude(&home, &say);
    again.ok();
    assert_eq!(again.json()["already"], true);
    assert_eq!(home.stub.under("PUT", PUTS).len(), 2, "no file goes twice");
    let turns = home.stub.calls("POST", "/_p99/v1/cards/12/turns");
    assert_eq!(turns[0].json()["client_uid"], turns[1].json()["client_uid"]);
}

#[test]
fn us_turns_021_a_file_that_fails_is_named_and_nothing_is_said_until_the_retry_sends_what_is_missing()
 {
    let (home, card) = home("us-turns-file-fails");
    card.lock().unwrap().refuses = "total.png".into();
    let (cart, total) = (picture(&home, "cart.png"), picture(&home, "total.png"));
    let say = [
        "card", "comment", "BUG-12", "Compare.", "--to", "codex", "--attach", &cart, "--attach",
        &total, "--agent",
    ];
    claude(&home, &say).refused("total.png wasn't attached, so nothing was said to Codex: the store is away. Run the same command again: a file that is already there isn't sent twice");
    assert!(
        home.stub
            .calls("POST", "/_p99/v1/cards/12/turns")
            .is_empty()
    );
    card.lock().unwrap().refuses.clear();
    claude(&home, &say).ok();
    let names: Vec<String> = card
        .lock()
        .unwrap()
        .kept
        .iter()
        .map(|one| one.1.clone())
        .collect();
    assert_eq!(names, ["cart.png", "total.png"]);
    assert_eq!(home.stub.calls("POST", "/_p99/v1/cards/12/turns").len(), 1);
}

#[test]
fn us_turns_022_one_bad_file_or_an_older_space_sends_nothing() {
    let (home, card) = home("us-turns-bad-file");
    let cart = picture(&home, "cart.png");
    let gone = home.dir.join("gone.png");
    let gone = gone.to_str().unwrap();
    let bad = claude(
        &home,
        &[
            "card", "comment", "BUG-12", "See.", "--to", "codex", "--attach", &cart, "--attach",
            gone, "--agent",
        ],
    );
    assert_eq!(bad.code, Some(1));
    assert!(bad.stderr.contains("gone.png: "), "{}", bad.stderr);
    assert!(home.stub.writes().is_empty(), "not even a check");
    card.lock().unwrap().keeps_no_files = true;
    claude(
        &home,
        &[
            "card", "comment", "BUG-12", "See.", "--to", "codex", "--attach", &cart, "--agent",
        ],
    )
    .refused("this space can't take files with a comment to another agent yet, so nothing was written; the space must be updated first: run p99 deploy");
    assert_eq!(steps(&home), ["check"]);
}

#[test]
fn us_turns_023_an_agents_text_that_names_a_local_picture_is_refused_until_it_is_attached() {
    let (home, _) = home("us-turns-named");
    let cart = picture(&home, "cart.png");
    let text = format!("The total is wrong in {cart}.");
    let refusal = format!(
        "your text names {cart}, a file only this computer can open, so nothing was written. Run it again with --attach {cart} and say in the text what to look at. If it is on the card already, name it by file name and id from p99 show instead of the path."
    );
    for more in [&["--to", "codex"][..], &[][..]] {
        let mut say = vec!["card", "comment", "BUG-12", &text, "--agent"];
        say.extend(more);
        claude(&home, &say).refused(&refusal);
    }
    claude(&home, &["card", "answer", "BUG-12", &text, "--agent"]).refused(&refusal);
    let first = format!(
        "This command takes no files: run p99 card attach BUG-12 {cart} first, then name it in the text by file name, without the path."
    );
    for takes_none in [
        &["reader", "ask", "BUG-12", &text][..],
        &["edit", "BUG-12", "--text", &text, "--agent"][..],
        &["mark", "BUG-12", "cross", "--note", &text, "--agent"][..],
        &[
            "card", "status", "BUG-12", "planned", "--note", &text, "--agent",
        ][..],
        &[
            "card", "link", "BUG-12", "abc1234", "--note", &text, "--agent",
        ][..],
    ] {
        let out = claude(&home, takes_none);
        assert_eq!(out.code, Some(1), "{takes_none:?} {}", out.stderr);
        assert!(out.stderr.contains(&first), "{takes_none:?} {}", out.stderr);
    }
    let filed = claude(
        &home,
        &[
            "card",
            "new",
            "--project",
            "Shop",
            "--title",
            "Wrong total",
            "--body",
            &text,
            "--agent",
        ],
    );
    assert!(
        filed.stderr.contains("Run it again with --attach"),
        "{}",
        filed.stderr
    );
    assert!(
        home.stub.writes().is_empty(),
        "nothing was written: {:?}",
        steps(&home)
    );
    claude(
        &home,
        &[
            "card", "comment", "BUG-12", &text, "--to", "codex", "--attach", &cart, "--agent",
        ],
    )
    .ok();
    assert_eq!(steps(&home), ["check", "file cart.png", "turns"]);
}

#[test]
fn us_turns_024_code_missing_files_and_a_persons_own_words_go_through() {
    let (home, _) = home("us-turns-plain");
    let cart = picture(&home, "cart.png");
    let code = picture(&home, "total.rs");
    let gone = home.dir.join("gone.png").display().to_string();
    for text in [
        format!("fixed in {code}:12"),
        format!("{gone} is not there"),
        format!("```sh\npcod probe {cart}\n```"),
        "https://example.com/shots/cart.png and cart.png on the card".to_owned(),
    ] {
        claude(&home, &["card", "comment", "BUG-12", &text, "--agent"]).ok();
    }
    home.p99(&["card", "comment", "BUG-12", &format!("see {cart}")])
        .ok();
    assert_eq!(home.stub.writes().len(), 5);
}

#[test]
fn us_turns_025_a_go_straight_to_an_agent_is_taken_by_that_agents_session_reading_the_card() {
    let (home, card) = home("us-turns-straight");
    let mut go = turn(5, "codex", "waiting", 1);
    for (field, value) in [
        ("kind", json!("go")),
        ("straight", json!(true)),
        ("from", Value::Null),
        ("comment", Value::Null),
        ("revision", Value::Null),
    ] {
        go[field] = value;
    }
    card.lock().unwrap().turns = vec![go.clone()];
    go["key"] = json!("BUG-12");
    go["title"] = json!("The total doesn't update");
    go["project"] = json!("Shop");
    let claim = ["reader", "claim", "--turns", "--space", "main"];
    claude(&home, &claim).ok();
    codex(&home, &claim).ok();
    let dir = home.dir.join("state/p99/mailbox/turns/open");
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(
        dir.join("main-5.json"),
        json!({"space": "main", "turn": go}).to_string(),
    )
    .unwrap();
    assert_eq!(
        claude(&home, &["reader", "take", "--json"]).json()["turns"],
        json!([])
    );
    claude(&home, &["show", "BUG-12"]).ok();
    assert!(home.stub.under("POST", "/_p99/v1/turns/").is_empty());
    let heard = codex(&home, &["reader", "wait", "--json"]);
    heard.ok();
    let line = heard.json()["turns"][0]["line"]
        .as_str()
        .unwrap()
        .to_owned();
    assert!(
        line.contains("the person asked you to take main BUG-12") && !line.contains("agreed"),
        "{line}"
    );
    codex(&home, &["show", "BUG-12"]).ok();
    let took = home.stub.calls("POST", "/_p99/v1/turns/5/take");
    assert_eq!(took.len(), 1);
    assert_eq!(took[0].json()["agent"], "codex");
}

const WORDS: &str = "He said in this chat: take the two projects";

#[test]
fn us_turns_026_a_last_note_is_its_own_request_and_promises_nobody_an_answer() {
    let (home, card) = home("us-turns-last");
    let said = codex(
        &home,
        &[
            "card",
            "comment",
            "BUG-12",
            "Nothing is needed.",
            "--to",
            "claude",
            "--last",
            "--agent",
        ],
    );
    said.ok();
    assert!(
        said.stdout.contains(
            "last note to Claude on BUG-12: comment 33; it is told once, nobody has a turn"
        ),
        "{}",
        said.stdout
    );
    assert!(
        !said.stderr.contains("answer comes with"),
        "{}",
        said.stderr
    );
    let sent = home
        .stub
        .call("POST", "/_p99/v1/cards/12/turns/last")
        .json();
    assert_eq!(
        (&sent["to"], &sent["body"]),
        (&json!("claude"), &json!("Nothing is needed."))
    );
    assert!(
        home.stub
            .calls("POST", "/_p99/v1/cards/12/turns")
            .is_empty()
    );
    let json = codex(
        &home,
        &[
            "card", "comment", "BUG-12", "Done.", "--to", "claude", "--last", "--agent", "--json",
        ],
    )
    .json();
    assert_eq!(
        (&json["turn"]["kind"], &json["talk"]["state"]),
        (&json!("last"), &json!("ended"))
    );
    let alone = codex(
        &home,
        &["card", "comment", "BUG-12", "Done.", "--last", "--agent"],
    );
    assert_eq!(alone.code, Some(2), "--last needs --to");
    card.lock().unwrap().old = true;
    let old = codex(
        &home,
        &[
            "card", "comment", "BUG-12", "Done.", "--to", "claude", "--last", "--agent",
        ],
    );
    old.refused("this space can't do this yet, so nothing was changed; the space must be updated first: run p99 deploy");
}

#[test]
fn us_turns_027_a_plan_the_person_had_allowed_is_accepted_with_their_words_and_waits_for_nothing() {
    let (home, _) = home("us-turns-allowed");
    let args = [
        "card",
        "agree",
        "BUG-12",
        "--comment",
        "31",
        "--done",
        WORDS,
        "--agent",
    ];
    let unread = codex(&home, &args);
    assert!(
        unread.stderr.contains("read comment 31 first"),
        "{}",
        unread.stderr
    );
    let mut named = args.to_vec();
    named.extend(["--revision", "2"]);
    let done = codex(&home, &named);
    done.ok();
    assert!(
        done.stdout.contains("the person had already allowed")
            && !done.stdout.contains("waits for the person's go"),
        "{}",
        done.stdout
    );
    let sent = home
        .stub
        .call("POST", "/_p99/v1/cards/12/agree/done")
        .json();
    assert_eq!(sent, json!({"comment": 31, "revision": 2, "done": WORDS}));
    assert!(
        home.stub
            .calls("POST", "/_p99/v1/cards/12/agree")
            .is_empty()
    );
}

#[test]
fn us_turns_028_the_question_taken_back_is_the_one_this_session_saw_and_a_newer_one_stays() {
    let (home, card) = home("us-turns-ask-done");
    let done = ["reader", "ask", "BUG-12", "--done", WORDS];
    card.lock().unwrap().asked = json!({"at": AT, "text": "Shall I add --csv?"});
    let unread = claude(&home, &done);
    assert!(
        unread.stderr.contains("read the question first"),
        "{}",
        unread.stderr
    );
    let shown = claude(&home, &["show", "BUG-12"]);
    shown.ok();
    assert!(
        shown
            .stdout
            .contains("waits for the person:\nShall I add --csv?"),
        "{}",
        shown.stdout
    );
    codex(&home, &["reader", "ask", "BUG-12", "Shall I add --tsv?"]).ok();
    let newer = claude(&home, &done);
    assert!(
        newer.stderr.contains("a newer question waits"),
        "{}",
        newer.stderr
    );
    assert_eq!(card.lock().unwrap().asked["text"], "Shall I add --tsv?");
    let own = codex(&home, &done);
    own.ok();
    assert!(
        own.stdout
            .contains(&format!("BUG-12 no longer asks the person: {WORDS}")),
        "{}",
        own.stdout
    );
    claude(&home, &["reader", "ask", "BUG-12", "Shall I add --json?"]).ok();
    let late = codex(&home, &done);
    late.ok();
    assert!(late.stdout.contains("from before"), "{}", late.stdout);
    assert_eq!(card.lock().unwrap().asked["text"], "Shall I add --json?");
    let sent: Vec<Value> = home
        .stub
        .calls("POST", "/_p99/v1/cards/12/ask/done")
        .iter()
        .map(|req| req.json()["asked"].clone())
        .collect();
    assert_eq!(
        sent,
        [AT, "2026-10-02T11:00:00.000Z", "2026-10-02T11:00:00.000Z"]
    );
    let both = codex(&home, &["reader", "ask", "BUG-12", "Why?", "--done", WORDS]);
    assert_eq!(both.code, Some(2));
    assert_eq!(codex(&home, &["reader", "ask", "BUG-12"]).code, Some(2));
}

#[test]
fn us_turns_029_a_card_two_agents_dont_agree_on_says_so_with_both_positions_and_what_to_decide() {
    let (home, card) = home("us-turns-disagree");
    let words = "Claude and Codex don't agree: after 8 turns there is still no one plan.\nCodex: Keep one table.\nClaude: Split the table.\nClaude recommends: Split the table.\nYou decide: go with Claude, go with Codex, or say no and write what you want instead.";
    {
        let mut card = card.lock().unwrap();
        card.talk = talk("stopped", "claude", Some("codex"));
        card.asked = json!({"at": AT, "text": words});
    }
    let shown = home.p99(&["show", "BUG-12"]);
    shown.ok();
    assert!(
        shown
            .stdout
            .contains("Claude and Codex don't agree, waits for your decision")
            && shown.stdout.contains(words)
            && !shown.stdout.to_lowercase().contains("stopped"),
        "{}",
        shown.stdout
    );
    assert_eq!(
        home.p99(&["show", "BUG-12", "--json"]).json()["asked"]["text"],
        words
    );
}

#[test]
fn us_turns_030_a_last_note_is_handed_over_once_with_its_words_and_is_over() {
    let (home, _) = home("us-turns-last-take");
    codex(&home, &["reader", "claim", "--turns", "--agent"]).ok();
    let mut open = turn(7, "codex", "waiting", 2);
    open["kind"] = json!("last");
    open["key"] = json!("BUG-12");
    open["title"] = json!("The total doesn't update");
    let dir = home.dir.join("state/p99/mailbox/turns/open");
    std::fs::create_dir_all(&dir).unwrap();
    let held = json!({"space": "main", "turn": open}).to_string();
    std::fs::write(dir.join("main-7.json"), &held).unwrap();
    let taken = codex(&home, &["reader", "take", "--json"]);
    taken.ok();
    let taken = taken.json();
    assert_eq!(taken["turns"][0]["body"], "Sum once, on save.");
    assert_eq!(taken["turns"][0]["turn"]["state"], "answered");
    assert_eq!(home.stub.calls("POST", "/_p99/v1/turns/7/take").len(), 1);
    assert!(!dir.join("main-7.json").exists());
    std::fs::write(dir.join("main-7.json"), &held).unwrap();
    let read = codex(&home, &["show", "BUG-12"]);
    read.ok();
    assert!(
        read.stderr
            .contains("comment 31 is a last note from Claude; it needs no answer"),
        "{}",
        read.stderr
    );
    assert!(!dir.join("main-7.json").exists());
}
