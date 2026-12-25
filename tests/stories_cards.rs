use crate::exe;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::path::PathBuf;
use std::process::{Command, Output, Stdio};
use std::sync::{Arc, Mutex};

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde_json::{Value, json};

const CARD: &str = r#"{"key":"FTR-41","kind":"feature","project":"Catalog","status":"releasing","label":"Releasing","lane":3,
 "title":"Export keeps every audio track",
 "reporter":{"name":"Ada Lovelace","username":"ada","agent":false,"via":null},
 "created_at":"2026-10-22T08:00:00.000Z","changed_at":"2026-10-22T09:12:00.000Z",
 "changed_by":{"name":"Ada Lovelace","username":"ada","agent":true,"via":"pci·catalog·writer"},
 "comments":4,
 "links":[{"ref":"pci#2700","note":"Catalog export","by":{"name":"Ada Lovelace","username":"ada","agent":true,"via":"pci"},"at":"2026-10-22T08:05:00.000Z"}]}"#;

const COMMENT: &str = r#"{"id":9,"parent_id":null,"author":{"name":"Ada Lovelace","username":"ada","agent":true,"via":"pci"},"body":"Blocked on the mixer.","internal":false,"created_at":"2026-10-22T09:12:00.000Z","mentions":[]}"#;

#[derive(Debug, Clone)]
struct Seen {
    method: String,
    path: String,
    actor: Value,
    body: Value,
}

type Answer = fn(&str, &str, &Value) -> (u16, String);

struct Worker {
    url: String,
    seen: Arc<Mutex<Vec<Seen>>>,
}

impl Worker {
    fn start(answer: Answer) -> Worker {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/_p99", listener.local_addr().unwrap());
        let seen: Arc<Mutex<Vec<Seen>>> = Arc::default();
        let log = seen.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { return };
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut line = String::new();
                if reader.read_line(&mut line).is_err() {
                    continue;
                }
                let mut parts = line.split_whitespace();
                let method = parts.next().unwrap_or_default().to_owned();
                let path = parts.next().unwrap_or_default().to_owned();
                let mut length = 0;
                let mut actor = Value::Null;
                loop {
                    let mut header = String::new();
                    reader.read_line(&mut header).unwrap();
                    if header.trim().is_empty() {
                        break;
                    }
                    let (k, v) = header.split_once(':').unwrap_or_default();
                    if k.eq_ignore_ascii_case("content-length") {
                        length = v.trim().parse().unwrap_or(0);
                    }
                    if k.eq_ignore_ascii_case("x-p99-actor") {
                        let bytes = URL_SAFE_NO_PAD.decode(v.trim()).unwrap();
                        actor = serde_json::from_slice(&bytes).unwrap();
                    }
                }
                let mut body = vec![0; length];
                reader.read_exact(&mut body).unwrap();
                let body: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
                let path = path.strip_prefix("/_p99").unwrap_or(&path).to_owned();
                let (status, reply) = answer(&method, &path, &body);
                log.lock().unwrap().push(Seen {
                    method,
                    path,
                    actor,
                    body,
                });
                let _ = write!(
                    stream,
                    "HTTP/1.1 {status} X\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{reply}",
                    reply.len()
                );
            }
        });
        Worker { url, seen }
    }

    fn seen(&self) -> Vec<Seen> {
        self.seen.lock().unwrap().clone()
    }

    fn last(&self) -> Seen {
        self.seen().pop().expect("the CLI asked the Worker")
    }
}

fn config(name: &str, url: &str) -> PathBuf {
    config_with(name, url, "", "")
}

fn config_with(name: &str, url: &str, me: &str, account: &str) -> PathBuf {
    let dir = exe::tmp_root().join("stories_cards").join(name);
    std::fs::create_dir_all(&dir).unwrap();
    let file = dir.join("config.toml");
    std::fs::write(
        &file,
        format!(
            "[me]\nname = \"Ada Lovelace\"\nemail = \"ada@example.com\"\n{me}\n[spaces.main]\naccount_id = \"a1\"\ntoken = \"t\"\nkey = \"k\"\nurl = \"{url}\"\n{account}"
        ),
    )
    .unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o600)).unwrap();
    }
    file
}

struct Run {
    code: Option<i32>,
    stdout: String,
    stderr: String,
}

fn p99(config: &PathBuf, args: &[&str], env: &[(&str, &str)], stdin: Option<&str>) -> Run {
    let mut command = Command::new(exe::p99());
    command
        .args(args)
        .env("P99_CONFIG", config)
        .env("XDG_DATA_HOME", config.with_file_name("data"))
        .env("NO_COLOR", "1")
        .env_remove("P99_AGENT")
        .env_remove("P99_TOKEN")
        .stdin(if stdin.is_some() {
            Stdio::piped()
        } else {
            Stdio::null()
        })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    for (k, v) in env {
        command.env(k, v);
    }
    let mut child = command.spawn().unwrap();
    if let Some(text) = stdin {
        child
            .stdin
            .take()
            .unwrap()
            .write_all(text.as_bytes())
            .unwrap();
    }
    let Output {
        status,
        stdout,
        stderr,
    } = child.wait_with_output().unwrap();
    Run {
        code: status.code(),
        stdout: String::from_utf8(stdout).unwrap(),
        stderr: String::from_utf8(stderr).unwrap(),
    }
}

fn run(worker: &Worker, name: &str, args: &[&str]) -> Run {
    p99(&config(name, &worker.url), args, &[], None)
}

fn json_of(run: &Run) -> Value {
    assert_eq!(run.code, Some(0), "{}", run.stderr);
    serde_json::from_str(&run.stdout).expect("exactly one JSON document")
}

fn card() -> Value {
    serde_json::from_str(CARD).unwrap()
}

fn answers(method: &str, path: &str, body: &Value) -> (u16, String) {
    let route = path.split('?').next().unwrap_or(path);
    let card = card();
    let comment: Value = serde_json::from_str(COMMENT).unwrap();
    let reply = match (method, route) {
        ("GET", "/v1/cards") if path.contains("cursor=c2") => {
            json!({"cards":[],"next_cursor":null})
        }
        ("GET", "/v1/cards") => json!({"cards":[card],"next_cursor":"c2"}),
        ("GET", "/v1/cards/FTR-99") => return (404, r#"{"message":"no item FTR-99"}"#.into()),
        ("GET", "/v1/cards/BUG-12")
        | ("POST", "/v1/cards/BUG-12/status")
        | ("POST", "/v1/cards/BUG-12/comments") => {
            return (
                409,
                r#"{"message":"BUG-12 isn't a card; give it a project with p99 edit BUG-12 --project <name>"}"#.into(),
            );
        }
        ("GET", "/v1/cards/FTR-41") | ("GET", "/v1/cards/41") => {
            let mut with_body = card.clone();
            with_body["body"] = json!("Every track, in sync.");
            json!({"card":with_body,"comments":[comment],"events":[
                {"kind":"project","detail":{"from":null,"to":"Catalog"},"by":{"name":"Ada Lovelace","username":"ada","agent":false,"via":null},"at":"2026-10-22T08:00:00.000Z"},
                {"kind":"label","detail":{"from":"New","to":"Releasing"},"by":{"name":"Ada Lovelace","username":"ada","agent":true,"via":"pci"},"at":"2026-10-22T09:12:00.000Z"}
            ]})
        }
        ("POST", "/v1/cards") => {
            let mut made = card.clone();
            made["project"] = body["project"].clone();
            if body["page"].is_object() {
                made["page"] = body["page"].clone();
            }
            json!({"card":made})
        }
        ("POST", "/v1/cards/FTR-41/status") if body["status"] == "done" => {
            let mut closed = card.clone();
            closed["status"] = json!("done");
            closed["label"] = json!("Done");
            closed["lane"] = json!(null);
            json!({"card":closed})
        }
        ("POST", "/v1/cards/FTR-41/status") if body["status"] == "validating" => {
            let mut moved = card.clone();
            moved["status"] = json!("validating");
            moved["label"] = json!("Validating");
            moved["lane"] = json!(1);
            if body["note"].is_string() {
                let mut noted = comment.clone();
                noted["body"] = body["note"].clone();
                json!({"card":moved,"comment":noted})
            } else {
                json!({"card":moved})
            }
        }
        ("POST", "/v1/cards/FTR-41/status") if body["note"].is_string() => {
            json!({"card":card,"comment":comment})
        }
        ("POST", "/v1/cards/FTR-41/status") => json!({"card":card}),
        ("POST", "/v1/cards/FTR-41/comments") => json!({"key":"FTR-41","comment":comment}),
        ("POST", "/v1/cards/FTR-41/links") => json!({"key":"FTR-41","link":{
            "ref":body["ref"],"note":body["note"],"by":{"name":"Ada Lovelace","username":"ada","agent":false,"via":null},"at":"2026-10-22T09:30:00.000Z"}}),
        ("GET", "/v1/space") => {
            json!({"space":{"slug":"main","name":"Acme Co"},"projects":[
                {"name":"Paper","open":0,"closed":2},
                {"name":"Catalog","open":3,"closed":1}]})
        }
        ("POST", "/v1/projects") => json!({"project":{"name":body["name"]}}),
        ("PUT", "/v1/projects/Paper/icon") => json!({"icon":"/_p99/api/icons/1?v=ab12"}),
        ("PUT", "/v1/space/icon") => json!({"icon":"/_p99/api/icons/space?v=ab12"}),
        ("DELETE", "/v1/projects/Paper/icon" | "/v1/space/icon") => {
            json!({"icon":null,"removed":true})
        }
        ("PATCH", "/v1/projects/Paper") => json!({"project":{"name":body["name"]}}),
        ("PATCH", "/v1/issues/12") if body["project"].is_string() => {
            let mut made = card.clone();
            made["key"] = json!("BUG-12");
            made["status"] = json!("new");
            made["label"] = json!("New");
            made["lane"] = json!(1);
            json!({"card":made})
        }
        ("GET", "/v1/issues/12") => {
            json!({"issue":{"id":12,"key":"BUG-12","kind":"bug","title":"Broken","project":"Catalog","label":"New"},"comments":[],"events":[]})
        }
        ("POST", "/v1/issues/12/comments") => json!({"id":31,"client_uid":body["client_uid"],
            "author":{"email":"ada@example.com","name":"Ada Lovelace","agent":false},"body":body["body"],
            "internal":false,"created_at":"2026-10-22T09:30:00.000Z","attachments":[]}),
        ("POST", "/v1/move") if body["key"] == "12" => {
            json!({"card":{"key":"BUG-12","title":"Broken","label":body["to"]}})
        }
        ("GET", "/v1/issues/13") => {
            json!({"issue":{"id":13,"key":"BUG-13","kind":"bug","title":"Plain","project":null},"comments":[],"events":[]})
        }
        ("PATCH", "/v1/issues/12") => {
            json!({"id":12,"key":"BUG-12","kind":"bug","title":"Broken","status":"open","stage":"inbox","project":null,"comments":0})
        }
        _ => return (404, r#"{"message":"no such route"}"#.into()),
    };
    (
        if method == "POST" && route != "/v1/cards/FTR-41/status" {
            201
        } else {
            200
        },
        reply.to_string(),
    )
}

fn old_worker(_: &str, _: &str, _: &Value) -> (u16, String) {
    (404, r#"{"message":"no such route"}"#.into())
}

fn old_issue_patch(_: &str, _: &str, _: &Value) -> (u16, String) {
    (
        200,
        r#"{"id":12,"key":"BUG-12","kind":"bug","title":"Broken"}"#.into(),
    )
}

fn refused(run: &Run, line: &str) {
    assert_eq!(run.code, Some(1), "{}", run.stderr);
    assert_eq!(run.stderr, format!("p99: {line}\n"));
    assert!(run.stdout.is_empty(), "{}", run.stdout);
}

fn unparsed(args: &[&str], first: &str, usage: Option<&str>) {
    for json in [false, true] {
        let mut all: Vec<&str> = args.to_vec();
        if json {
            all.push("--json");
        }
        let run = p99(
            &config("unparsed", "http://127.0.0.1:9/_p99"),
            &all,
            &[],
            None,
        );
        assert_eq!(run.code, Some(2), "{all:?}: {}", run.stderr);
        assert!(run.stdout.is_empty(), "{all:?}");
        assert!(run.stderr.starts_with(first), "{all:?}: {}", run.stderr);
        let line = run
            .stderr
            .split("\n\n")
            .find(|part| part.starts_with("Usage: "));
        match usage {
            Some(usage) => assert!(
                line.is_some_and(|line| line.starts_with(usage) && !line.contains('\n')),
                "{all:?}: {}",
                run.stderr
            ),
            None => assert!(line.is_none(), "{all:?}: {}", run.stderr),
        }
        assert!(
            run.stderr
                .ends_with("\n\nFor more information, try '--help'.\n")
        );
    }
}

#[test]
fn every_parse_error_is_claps_on_stderr_with_exit_2_and_nothing_on_stdout() {
    unparsed(
        &["card"],
        "error: 'p99 card' requires a subcommand but one was not provided\n",
        Some("Usage: p99 card "),
    );
    unparsed(
        &[
            "card",
            "new",
            "--project",
            "Catalog",
            "--title",
            "x",
            "--host",
            "shop.example.com",
        ],
        "error: unexpected argument '--host' found",
        Some("Usage: p99 card new "),
    );
    unparsed(
        &["--agent", "pci", "cards"],
        "error: unrecognized subcommand 'pci'",
        Some("Usage: p99 "),
    );
    unparsed(
        &["edit", "BUG-12", "--project", "Catalog", "--title", "x"],
        "error: the argument '--project <name>' cannot be used with '--title <TITLE>'",
        Some("Usage: p99 edit "),
    );
    unparsed(
        &["edit", "BUG-12", "--no-project"],
        "error: unexpected argument '--no-project' found",
        Some("Usage: p99 edit "),
    );
    unparsed(
        &["cards", "--limit", "501"],
        "error: invalid value '501' for '--limit <n>'",
        None,
    );
    unparsed(
        &["cards", "--source", "robot"],
        "error: invalid value 'robot' for '--source <SOURCE>'",
        None,
    );
    unparsed(
        &["card", "new", "--title", "x"],
        "error: the following required arguments were not provided:\n  --project <name>\n",
        Some("Usage: p99 card new "),
    );
    unparsed(
        &[
            "card",
            "new",
            "--project",
            "P",
            "--title",
            "x",
            "--kind",
            "epic",
        ],
        "error: invalid value 'epic' for '--kind <KIND>'",
        None,
    );
    unparsed(
        &["card", "link", "FTR-41"],
        "error: the following required arguments were not provided:\n  <REF>\n",
        Some("Usage: p99 card link "),
    );
    unparsed(
        &["projects", "extra"],
        "error: unrecognized subcommand 'extra'",
        Some("Usage: p99 projects"),
    );
    unparsed(
        &["projects", "add"],
        "error: the following required arguments were not provided:\n  <NAME>\n",
        Some("Usage: p99 projects add "),
    );
    unparsed(
        &["projects", "rename", "Paper"],
        "error: the following required arguments were not provided:\n  <NEW>\n",
        Some("Usage: p99 projects rename "),
    );
}

#[test]
fn cards_lists_in_json_exactly_as_the_worker_answers_and_reads_on_with_the_cursor() {
    let worker = Worker::start(answers);
    let first = json_of(&run(&worker, "cards_json", &["cards", "--json"]));
    let mut linked = card();
    linked["url"] = json!("https://p99.pitomd.com/main/FTR-41");
    linked["app_url"] = json!("p99://card/main/FTR-41");
    assert_eq!(
        first,
        json!({"cards":[linked],"next_cursor":"c2","space":"main"})
    );
    let seen = worker.last();
    assert_eq!(
        (seen.method.as_str(), seen.path.as_str()),
        ("GET", "/v1/cards?limit=200")
    );
    let next = json_of(&run(
        &worker,
        "cards_json",
        &["cards", "--cursor", "c2", "--json"],
    ));
    assert_eq!(next, json!({"cards":[],"next_cursor":null,"space":"main"}));
    assert_eq!(worker.last().path, "/v1/cards?limit=200&cursor=c2");
}

#[test]
fn cards_passes_every_filter_and_turns_an_age_into_a_time() {
    let worker = Worker::start(answers);
    let out = run(
        &worker,
        "cards_filters",
        &[
            "cards",
            "--project",
            " Catalog ",
            "--project",
            "Paper",
            "--status",
            "releasing",
            "--status",
            "landed",
            "--source",
            "agent",
            "--limit",
            "5",
            "--since",
            "2026-10-22T10:00:00+02:00",
            "--json",
        ],
    );
    json_of(&out);
    assert_eq!(
        worker.last().path,
        "/v1/cards?project=Catalog&project=Paper&status=releasing&status=done&since=2026-10-22T08%3A00%3A00Z&source=agent&limit=5"
    );
    json_of(&run(
        &worker,
        "cards_filters",
        &["cards", "--since", "6h", "--json"],
    ));
    let path = worker.last().path;
    let since = path
        .split("since=")
        .nth(1)
        .and_then(|s| s.split('&').next())
        .unwrap()
        .replace("%3A", ":");
    assert_eq!(since.len(), 20, "{since}");
    assert!(
        since.ends_with('Z') && since.as_bytes()[10] == b'T',
        "{since}"
    );
}

#[test]
fn cards_text_shows_one_line_a_card_with_the_robot_and_says_more_follow() {
    let worker = Worker::start(answers);
    let out = run(&worker, "cards_text", &["cards"]);
    assert_eq!(out.code, Some(0), "{}", out.stderr);
    let lines: Vec<&str> = out.stdout.lines().collect();
    assert_eq!(lines.len(), 2, "{}", out.stdout);
    assert!(lines[0].starts_with(
        "FTR-41   releasing   Catalog      Export keeps every audio track  Ada Lovelace ✻ "
    ));
    assert_eq!(lines[1], "more cards follow; read on with --cursor c2");
    assert!(!out.stdout.contains('*'));
    let empty = run(&worker, "cards_text", &["cards", "--cursor", "c2"]);
    assert_eq!(empty.stdout, "no cards\n");
}

#[test]
fn a_bad_since_or_project_is_refused_before_asking() {
    let worker = Worker::start(answers);
    for bad in ["yesterday", "6w", "2026-10-22", ""] {
        refused(
            &run(
                &worker,
                "cards_refused",
                &["cards", "--since", bad, "--json"],
            ),
            "--since takes a time like 2026-10-22T08:00:00Z or an age like 6h",
        );
    }
    let long = "a".repeat(41);
    for args in [
        vec!["cards", "--project", long.as_str()],
        vec!["card", "new", "--project", "  ", "--title", "x"],
        vec![
            "card",
            "new",
            "--project",
            long.as_str(),
            "--title",
            "x",
            "--json",
        ],
        vec!["edit", "BUG-12", "--project", "\u{1}"],
    ] {
        refused(
            &run(&worker, "cards_refused", &args),
            "a project name has 1 to 40 characters",
        );
    }
    assert!(worker.seen().is_empty());
}

#[test]
fn an_old_worker_says_deploy_on_every_card_command() {
    let worker = Worker::start(old_worker);
    for args in [
        vec!["cards"],
        vec!["cards", "--json"],
        vec!["card", "show", "FTR-41"],
        vec!["card", "new", "--project", "Catalog", "--title", "x"],
        vec!["card", "comment", "FTR-41", "hi"],
        vec!["card", "status", "FTR-41", "releasing"],
        vec!["card", "link", "FTR-41", "pci#1"],
        vec!["projects", "--json"],
    ] {
        refused(
            &run(&worker, "old_worker", &args),
            "this Worker has no cards yet; run p99 deploy",
        );
    }
    let patch = Worker::start(old_issue_patch);
    for args in [
        vec!["edit", "BUG-12", "--project", "Catalog"],
        vec!["edit", "BUG-12", "--project", "Catalog", "--json"],
    ] {
        refused(
            &run(&patch, "old_worker", &args),
            "this Worker has no cards yet; run p99 deploy",
        );
    }
}

#[test]
fn the_contracts_refusals_come_through_as_one_line() {
    let worker = Worker::start(answers);
    refused(
        &run(&worker, "refusals", &["card", "show", "FTR-99"]),
        "no item FTR-99",
    );
    refused(
        &run(&worker, "refusals", &["card", "show", "BUG-12", "--json"]),
        "BUG-12 isn't a card; give it a project with p99 edit BUG-12 --project <name>",
    );
    for args in [
        vec!["card", "status", "BUG-12", "releasing"],
        vec!["card", "comment", "BUG-12", "hi"],
    ] {
        refused(
            &run(&worker, "refusals", &args),
            "BUG-12 isn't a card; give it a project with p99 edit BUG-12 --project <name>",
        );
    }
    let run = run(&worker, "refusals", &["card", "show", "FE AT"]);
    assert_eq!(run.code, Some(1));
    assert!(run.stdout.is_empty());
}

#[test]
fn an_unreachable_worker_is_exit_1_with_nothing_on_stdout() {
    let closed = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/_p99", closed.local_addr().unwrap());
    drop(closed);
    let out = p99(
        &config("unreachable", &url),
        &["cards", "--json"],
        &[],
        None,
    );
    assert_eq!(out.code, Some(1));
    assert!(out.stdout.is_empty());
    assert!(
        out.stderr.starts_with("p99: cannot reach "),
        "{}",
        out.stderr
    );
}

#[test]
fn card_show_gives_the_thread_in_json_and_in_text() {
    let worker = Worker::start(answers);
    let thread = json_of(&run(&worker, "show", &["card", "show", "FTR-41", "--json"]));
    assert_eq!(thread["card"]["body"], "Every track, in sync.");
    assert_eq!(thread["card"]["key"], "FTR-41");
    assert_eq!(thread["comments"][0]["author"]["via"], "pci");
    assert_eq!(thread["events"][1]["detail"]["to"], "Releasing");
    assert!(!thread.to_string().contains("email"));
    let expected = answers("GET", "/v1/cards/FTR-41", &Value::Null).1;
    let mut expected = serde_json::from_str::<Value>(&expected).unwrap();
    expected["space"] = json!("main");
    expected["answer_to"] = Value::Null;
    expected["card"]["url"] = json!("https://p99.pitomd.com/main/FTR-41");
    expected["card"]["app_url"] = json!("p99://card/main/FTR-41");
    assert_eq!(thread, expected);
    let text = run(&worker, "show", &["card", "show", "41"]);
    assert_eq!(text.code, Some(0), "{}", text.stderr);
    assert_eq!(worker.last().path, "/v1/cards/41");
    assert!(text.stdout.starts_with(
        "FTR-41  Idea  Catalog  Releasing (#3 in its lane)\nExport keeps every audio track\n"
    ));
    assert!(
        text.stdout
            .contains("link pci#2700 (Catalog export)  Ada Lovelace ✻ via pci")
    );
    assert!(
        text.stdout
            .contains("Ada Lovelace ✻ via pci  2026-10-22 09:12\n  Blocked on the mixer.")
    );
    assert!(
        text.stdout
            .contains("lane New -> Releasing  Ada Lovelace ✻ via pci")
    );
}

#[test]
fn card_new_files_into_its_project_with_a_client_uid_and_the_body_from_stdin() {
    let worker = Worker::start(answers);
    let file = config("new", &worker.url);
    let out = p99(
        &file,
        &[
            "card",
            "new",
            "--project",
            "Catalog",
            "--title",
            "Export keeps every audio track",
            "--body",
            "-",
            "--json",
        ],
        &[],
        Some("Every track.\n\n"),
    );
    let printed = json_of(&out);
    let calls = worker.seen();
    assert_eq!(calls.len(), 1);
    let filed = &calls[0];
    assert_eq!(
        (filed.method.as_str(), filed.path.as_str()),
        ("POST", "/v1/cards")
    );
    assert_eq!(filed.body["project"], "Catalog");
    assert_eq!(filed.body["title"], "Export keeps every audio track");
    assert_eq!(filed.body["body"], "Every track.");
    assert_eq!(filed.body["kind"], "feature");
    assert!(filed.body.get("host").is_none());
    assert_eq!(filed.body["client_uid"].as_str().unwrap().len(), 36);
    assert_eq!(printed.as_object().unwrap().len(), 2);
    assert_eq!(printed["card"]["project"], "Catalog");
    assert_eq!(printed["card"]["host"], Value::Null);
    assert_eq!(printed["space"], json!({"slug": "main", "name": "main"}));

    let text = p99(
        &file,
        &[
            "card",
            "new",
            "--project",
            "catalog",
            "--title",
            "t",
            "--kind",
            "bug",
        ],
        &[],
        None,
    );
    assert_eq!(text.code, Some(0), "{}", text.stderr);
    let filed = worker.last();
    assert_eq!(worker.seen().len(), 2);
    assert!(filed.body.get("host").is_none());
    assert_eq!(filed.body["kind"], "bug");
    assert_eq!(filed.body["body"], "");
    assert_eq!(
        text.stdout,
        "FTR-41 filed in catalog: Export keeps every audio track\n"
    );
    assert_ne!(calls[0].body["client_uid"], filed.body["client_uid"]);
    let bare = p99(
        &file,
        &["card", "new", "--project", "Catalog", "--title", "t"],
        &[],
        None,
    );
    assert_eq!(
        bare.stdout,
        "FTR-41 filed in Catalog: Export keeps every audio track\n"
    );
}

#[test]
fn card_comment_reads_stdin_and_answers_key_and_comment() {
    let worker = Worker::start(answers);
    let file = config("comment", &worker.url);
    let out = p99(
        &file,
        &["card", "comment", "FTR-41", "-", "--internal", "--json"],
        &[],
        Some("Blocked.\n"),
    );
    let printed = json_of(&out);
    assert_eq!(
        printed,
        json!({"key":"FTR-41","comment":serde_json::from_str::<Value>(COMMENT).unwrap()})
    );
    let seen = worker.last();
    assert_eq!(seen.path, "/v1/cards/FTR-41/comments");
    assert_eq!(seen.body["body"], "Blocked.");
    assert_eq!(seen.body["internal"], true);
    assert_eq!(seen.body["client_uid"].as_str().unwrap().len(), 36);
    let text = p99(&file, &["card", "comment", "FTR-41", "Seen."], &[], None);
    assert_eq!(text.stdout, "commented on FTR-41\n");
    assert_eq!(worker.last().body["internal"], false);
}

#[test]
fn card_status_moves_with_an_optional_note_from_stdin() {
    let worker = Worker::start(answers);
    let file = config("status", &worker.url);
    let noted = json_of(&p99(
        &file,
        &[
            "card",
            "status",
            "FTR-41",
            "releasing",
            "--note",
            "-",
            "--json",
        ],
        &[],
        Some("mixer\n"),
    ));
    assert_eq!(noted["card"], card());
    assert_eq!(noted["comment"]["id"], 9);
    let seen = worker.last();
    assert_eq!(seen.path, "/v1/cards/FTR-41/status");
    assert_eq!(seen.body["status"], "releasing");
    assert_eq!(seen.body["note"], "mixer");
    assert_eq!(seen.body["client_uid"].as_str().unwrap().len(), 36);
    let plain = json_of(&p99(
        &file,
        &["card", "status", "FTR-41", "in-progress", "--json"],
        &[],
        None,
    ));
    assert_eq!(plain, json!({"card":card()}));
    assert_eq!(worker.last().body["note"], Value::Null);
    assert_eq!(worker.last().body["status"], "in-progress");
    let text = p99(
        &file,
        &["card", "status", "FTR-41", "releasing", "--note", "why"],
        &[],
        None,
    );
    assert_eq!(
        text.stdout,
        "FTR-41 is now Releasing (releasing, #3 in its lane), with a note\n"
    );
}

#[test]
fn card_link_sends_ref_and_note_and_answers_key_and_link() {
    let worker = Worker::start(answers);
    let printed = json_of(&run(
        &worker,
        "link",
        &[
            "card",
            "link",
            "FTR-41",
            "pci#2700",
            "--note",
            "Catalog export",
            "--json",
        ],
    ));
    assert_eq!(printed["key"], "FTR-41");
    assert_eq!(printed["link"]["ref"], "pci#2700");
    assert_eq!(printed["link"]["note"], "Catalog export");
    assert_eq!(
        printed["link"]["by"],
        json!({"name":"Ada Lovelace","username":"ada","agent":false,"via":null})
    );
    assert_eq!(
        worker.last().body,
        json!({"ref":"pci#2700","note":"Catalog export"})
    );
    let text = run(&worker, "link", &["card", "link", "FTR-41", "v1.2.0"]);
    assert_eq!(text.stdout, "linked FTR-41 to v1.2.0\n");
    assert_eq!(worker.last().body, json!({"ref":"v1.2.0","note":null}));
}

#[test]
fn projects_lists_names_and_counts() {
    let worker = Worker::start(answers);
    let printed = json_of(&run(&worker, "projects", &["projects", "--json"]));
    assert_eq!(
        printed,
        json!({"space":{"slug":"main","name":"Acme Co"},"projects":[
            {"name":"Paper","open":0,"closed":2,"tint":0,"active":null,"archived":false,"forgotten":true},
            {"name":"Catalog","open":3,"closed":1,"tint":0,"active":null,"archived":false,"forgotten":true}]})
    );
    let text = run(&worker, "projects", &["projects"]);
    let row = |name: &str, open: &str, closed: &str| format!("{name:<7}  {open:>4}  {closed:>6}");
    assert_eq!(
        text.stdout,
        row("PROJECT", "OPEN", "CLOSED")
            + "\n"
            + &row("Paper", "0", "2")
            + "  forgotten\n"
            + &row("Catalog", "3", "1")
            + "  forgotten\n"
    );
    assert_eq!(worker.last().path, "/v1/space");
}

#[test]
fn projects_add_and_rename_call_the_worker_and_keep_the_configs_mapping() {
    let worker = Worker::start(answers);
    let file = config("projects_write", &worker.url);
    let added = p99(&file, &["projects", "add", "  Docs "], &[], None);
    assert_eq!(added.code, Some(0), "{}", added.stderr);
    assert_eq!(added.stdout, "added the project Docs to main\n");
    let seen = worker.last();
    assert_eq!(
        (seen.method.as_str(), seen.path.as_str()),
        ("POST", "/v1/projects")
    );
    assert_eq!(seen.body, json!({"name":"Docs"}));
    let saved = std::fs::read_to_string(&file).unwrap();
    assert!(saved.contains("[spaces.main.projects]"), "{saved}");
    assert!(saved.contains("Docs = []"), "{saved}");
    let renamed = p99(
        &file,
        &["projects", "rename", "Paper", "Notes", "--json"],
        &[],
        None,
    );
    let printed: Value = serde_json::from_str(&renamed.stdout).unwrap();
    assert_eq!(printed["renamed"], json!({"from":"Paper","to":"Notes"}));
    let seen = worker.last();
    assert_eq!(
        (seen.method.as_str(), seen.path.as_str()),
        ("PATCH", "/v1/projects/Paper")
    );
    assert_eq!(seen.body, json!({"name":"Notes"}));
    let blank = p99(&file, &["projects", "add", "   "], &[], None);
    assert_eq!(blank.code, Some(1));
    assert!(
        blank
            .stderr
            .ends_with("p99: a project name has 1 to 40 characters\n"),
        "{}",
        blank.stderr
    );
}

#[test]
fn an_icon_is_set_and_removed_for_a_project_and_for_the_space() {
    let worker = Worker::start(answers);
    let file = config("icons", &worker.url);
    let folder = file.parent().unwrap();
    let png = folder.join("icon.png");
    std::fs::write(&png, b"\x89PNG\r\n\x1a\nmade-up").unwrap();
    let png = png.to_str().unwrap();
    let asked = |args: &[&str]| {
        let out = p99(&file, args, &[], None);
        assert_eq!(out.code, Some(0), "{args:?}: {}", out.stderr);
        let seen = worker.last();
        (out.stdout, format!("{} {}", seen.method, seen.path))
    };
    assert_eq!(
        asked(&["projects", "icon", "Paper", png]),
        (
            "the project Paper in main has its icon\n".into(),
            "PUT /v1/projects/Paper/icon".into()
        )
    );
    assert_eq!(
        asked(&["spaces", "icon", "main", png]),
        (
            "main has its icon; everyone in the space sees it\n".into(),
            "PUT /v1/space/icon".into()
        )
    );
    assert_eq!(
        asked(&["projects", "icon", "Paper", "--remove"]).1,
        "DELETE /v1/projects/Paper/icon"
    );
    let (said, path) = asked(&["spaces", "icon", "main", "--remove", "--json"]);
    assert_eq!(path, "DELETE /v1/space/icon");
    let said: Value = serde_json::from_str(&said).unwrap();
    assert_eq!(
        said,
        json!({"icon":null,"space":{"slug":"main","name":"main"}})
    );
    let calls = worker.seen().len();
    let svg = folder.join("icon.svg");
    std::fs::write(&svg, "<svg/>").unwrap();
    let refused = p99(
        &file,
        &["projects", "icon", "Paper", svg.to_str().unwrap()],
        &[],
        None,
    );
    assert_eq!(refused.code, Some(1));
    assert!(
        refused.stderr.contains("isn't a PNG, JPEG or WebP image"),
        "{}",
        refused.stderr
    );
    assert_eq!(worker.seen().len(), calls);
}

#[test]
fn edit_moves_a_card_to_another_project_and_never_out_of_one() {
    let worker = Worker::start(answers);
    let made = json_of(&run(
        &worker,
        "edit",
        &["edit", "BUG-12", "--project", "Catalog", "--json"],
    ));
    assert_eq!(made.as_object().unwrap().len(), 1);
    assert_eq!(made["card"]["key"], "BUG-12");
    assert_eq!(made["card"]["status"], "new");
    let seen = worker.last();
    assert_eq!(
        (seen.method.as_str(), seen.path.as_str()),
        ("PATCH", "/v1/issues/12")
    );
    assert_eq!(seen.body, json!({"project":"Catalog"}));
    let text = run(&worker, "edit", &["edit", "12", "--project", "Catalog"]);
    assert_eq!(text.stdout, "BUG-12 is a card of Catalog, in New\n");
    let calls = worker.seen().len();
    let out = run(&worker, "edit", &["edit", "BUG-12", "--no-project"]);
    assert_eq!(out.code, Some(2), "{}", out.stderr);
    assert_eq!(
        worker.seen().len(),
        calls,
        "a refused flag reached the Worker"
    );
    assert!(
        worker
            .seen()
            .iter()
            .all(|s| s.body.get("project") != Some(&Value::Null)),
        "{:?}",
        worker.seen()
    );
}

fn actor_for(worker: &Worker, args: &[&str], env: &[(&str, &str)]) -> Value {
    let mut all: Vec<&str> = args.to_vec();
    all.extend(["projects", "--json"]);
    let out = p99(&config("agents", &worker.url), &all, env, None);
    assert_eq!(out.code, Some(0), "{args:?} {env:?}: {}", out.stderr);
    worker.last().actor
}

#[test]
fn the_agent_forms_reach_the_signed_actor_in_their_order() {
    let worker = Worker::start(answers);
    let ada = json!({"email":"ada@example.com","name":"Ada Lovelace"});
    let marked = |via: Option<&str>| {
        let mut actor = ada.clone();
        actor["agent"] = json!(true);
        if let Some(via) = via {
            actor["via"] = json!(via);
        }
        actor
    };
    assert_eq!(actor_for(&worker, &[], &[]), ada);
    assert_eq!(actor_for(&worker, &["--agent"], &[]), marked(None));
    assert_eq!(
        actor_for(&worker, &["--agent=pci·catalog·writer"], &[]),
        marked(Some("pci·catalog·writer"))
    );
    assert_eq!(
        actor_for(&worker, &[], &[("P99_AGENT", "pci")]),
        marked(Some("pci"))
    );
    assert_eq!(actor_for(&worker, &[], &[("P99_AGENT", "1")]), marked(None));
    assert_eq!(
        actor_for(&worker, &[], &[("P99_AGENT", "true")]),
        marked(None)
    );
    assert_eq!(actor_for(&worker, &[], &[("P99_AGENT", "")]), ada);
    assert_eq!(actor_for(&worker, &[], &[("P99_AGENT", "0")]), ada);
    assert_eq!(
        actor_for(&worker, &["--agent=cli"], &[("P99_AGENT", "env")]),
        marked(Some("cli"))
    );
    assert_eq!(
        actor_for(&worker, &["--agent"], &[("P99_AGENT", "env")]),
        marked(Some("env"))
    );
    let long = format!("--agent={}", "x".repeat(100));
    assert_eq!(
        actor_for(&worker, &[long.as_str()], &[]),
        marked(Some(&"x".repeat(80)))
    );
    assert_eq!(
        actor_for(&worker, &["--agent= \u{1}pci "], &[]),
        marked(Some("pci"))
    );
}

fn nobody_changed(method: &str, path: &str, body: &Value) -> (u16, String) {
    let route = path.split('?').next().unwrap_or(path);
    let mut system = card();
    system["key"] = json!("FTR-42");
    system["changed_by"] = Value::Null;
    match (method, route) {
        ("GET", "/v1/cards") => (
            200,
            json!({"cards":[card(), system],"next_cursor":null}).to_string(),
        ),
        ("GET", "/v1/cards/FTR-42") => {
            system["body"] = json!("");
            (
                200,
                json!({"card":system,"comments":[],"events":[
                    {"kind":"link","detail":{"ref":"https://github.com/example/shop/pull/1"},"by":null,"at":"2026-10-22T09:12:00.000Z"}
                ]})
                .to_string(),
            )
        }
        _ => answers(method, path, body),
    }
}

#[test]
fn p99_agent_zero_unmarks_a_person_whose_config_says_agent() {
    let worker = Worker::start(answers);
    let ada = json!({"email":"ada@example.com","name":"Ada Lovelace"});
    let marked = json!({"email":"ada@example.com","name":"Ada Lovelace","agent":true});
    for (name, me, account) in [
        ("agent_me", "agent = true\n", ""),
        ("agent_account", "", "\n[spaces.main.me]\nagent = true\n"),
    ] {
        let file = config_with(name, &worker.url, me, account);
        let args = ["card", "comment", "FTR-41", "mine", "--json"];
        json_of(&p99(&file, &args, &[], None));
        assert_eq!(worker.last().actor, marked, "{name}");
        json_of(&p99(&file, &args, &[("P99_AGENT", "0")], None));
        assert_eq!(worker.last().actor, ada, "{name}");
        json_of(&p99(&file, &args, &[("P99_AGENT", "")], None));
        assert_eq!(worker.last().actor, marked, "{name}");
        json_of(&p99(&file, &args, &[("P99_AGENT", "false")], None));
        assert_eq!(worker.last().actor, ada, "{name}");
        let mut flagged = vec!["--agent=pci"];
        flagged.extend(args);
        json_of(&p99(&file, &flagged, &[("P99_AGENT", "0")], None));
        let mut labelled = marked.clone();
        labelled["via"] = json!("pci");
        assert_eq!(worker.last().actor, labelled, "{name}");
    }
}

#[test]
fn a_card_whose_last_change_has_no_person_lists_and_shows_as_p99() {
    let worker = Worker::start(nobody_changed);
    let list = json_of(&run(&worker, "nobody", &["cards", "--json"]));
    assert_eq!(list["cards"][1]["changed_by"], Value::Null);
    assert_eq!(list["cards"][0]["changed_by"]["via"], "pci·catalog·writer");
    let text = run(&worker, "nobody", &["cards"]);
    assert_eq!(text.code, Some(0), "{}", text.stderr);
    let lines: Vec<&str> = text.stdout.lines().collect();
    assert_eq!(lines.len(), 2, "{}", text.stdout);
    assert!(lines[1].starts_with("FTR-42 "), "{}", lines[1]);
    assert!(lines[1].contains("  P99 "), "{}", lines[1]);
    let shown = run(&worker, "nobody", &["card", "show", "FTR-42"]);
    assert_eq!(shown.code, Some(0), "{}", shown.stderr);
    assert!(
        shown.stdout.contains("\nchanged by P99 "),
        "{}",
        shown.stdout
    );
    assert!(
        shown
            .stdout
            .ends_with("linked https://github.com/example/shop/pull/1  P99\n"),
        "{}",
        shown.stdout
    );
    let thread = json_of(&run(
        &worker,
        "nobody",
        &["card", "show", "FTR-42", "--json"],
    ));
    assert_eq!(thread["card"]["changed_by"], Value::Null);
}

#[test]
fn cards_sends_no_host_in_its_query() {
    let worker = Worker::start(answers);
    json_of(&run(
        &worker,
        "cards_host",
        &["cards", "--source", "human", "--json"],
    ));
    assert_eq!(worker.last().path, "/v1/cards?source=human&limit=200");
}

fn waiting_card(key: &str, status: &str, label: &str, at: &str) -> Value {
    let mut one = card();
    one["key"] = json!(key);
    one["status"] = json!(status);
    one["label"] = json!(label);
    one["changed_at"] = json!(at);
    one
}

fn waiting_list() -> Value {
    json!({"count": 2, "cards": [
        waiting_card("FTR-43", "validating", "Validating", "2026-10-22T09:30:00.000Z"),
        waiting_card("FTR-41", "releasing", "Releasing", "2026-10-22T09:12:00.000Z"),
    ]})
}

fn waiting(method: &str, path: &str, _: &Value) -> (u16, String) {
    match (method, path) {
        ("GET", "/v1/cards/waiting") => (200, waiting_list().to_string()),
        _ => (404, r#"{"message":"no such route"}"#.into()),
    }
}

fn nothing_waiting(_: &str, path: &str, _: &Value) -> (u16, String) {
    if path == "/v1/cards/waiting" {
        return (200, r#"{"count":0,"cards":[]}"#.into());
    }
    (404, r#"{"message":"no such route"}"#.into())
}

#[test]
fn an_agents_card_status_done_closes_the_card_as_its_person_would() {
    let worker = Worker::start(answers);
    let file = config("agent_done", &worker.url);
    let done = p99(
        &file,
        &["card", "status", "FTR-41", "done"],
        &[("P99_AGENT", "pci")],
        None,
    );
    assert_eq!(done.code, Some(0), "{}", done.stderr);
    assert_eq!(done.stdout, "FTR-41 is now Done (done)\n");
    let seen = worker.last();
    assert_eq!(seen.body["status"], "done");
    assert_eq!(seen.actor["agent"], true);
}

#[test]
fn the_old_landed_word_closes_a_card_as_done_and_prints_done() {
    let worker = Worker::start(answers);
    let file = config("landed_word", &worker.url);
    let closed = p99(
        &file,
        &["card", "status", "FTR-41", "landed"],
        &[("P99_AGENT", "pci")],
        None,
    );
    assert_eq!(closed.code, Some(0), "{}", closed.stderr);
    assert_eq!(closed.stdout, "FTR-41 is now Done (done)\n");
    assert!(!closed.stdout.contains("anded"), "{}", closed.stdout);
    assert_eq!(worker.last().body["status"], "done");
}

#[test]
fn needs_you_is_set_with_a_note_and_its_alias_with_the_space_is_the_same_word() {
    let worker = Worker::start(answers);
    let file = config("needs_you", &worker.url);
    let noted = json_of(&p99(
        &file,
        &[
            "card",
            "status",
            "FTR-41",
            "validating",
            "--note",
            "Look at the export clip: https://example.com/clip",
            "--json",
        ],
        &[("P99_AGENT", "pci")],
        None,
    ));
    assert_eq!(noted["card"]["status"], "validating");
    assert_eq!(noted["card"]["label"], "Validating");
    assert_eq!(
        noted["comment"]["body"],
        "Look at the export clip: https://example.com/clip"
    );
    let seen = worker.last();
    assert_eq!(seen.path, "/v1/cards/FTR-41/status");
    assert_eq!(seen.body["status"], "validating");
    assert_eq!(seen.actor["agent"], true);
    assert_eq!(seen.actor["via"], "pci");

    for word in ["validating", "validating"] {
        let out = p99(&file, &["card", "status", "FTR-41", word], &[], None);
        assert_eq!(out.code, Some(0), "{word}: {}", out.stderr);
        assert_eq!(
            out.stdout,
            "FTR-41 is now Validating (validating, #1 in its lane)\n"
        );
        assert_eq!(worker.last().body["status"], "validating", "{word}");
    }

    let listed = p99(
        &file,
        &[
            "cards",
            "--status",
            "validating",
            "--status",
            "releasing",
            "--json",
        ],
        &[],
        None,
    );
    assert_eq!(listed.code, Some(0), "{}", listed.stderr);
    assert_eq!(
        worker.last().path,
        "/v1/cards?status=validating&status=releasing&limit=200"
    );
}

#[test]
fn an_unknown_lane_word_lists_the_six_and_waiting_conflicts_with_every_filter() {
    for (args, first) in [
        (
            vec!["cards", "--status", "waiting"],
            "error: invalid value 'waiting' for '--status <word>'\n  [possible values: new, planned, in-progress, validating, releasing, done]\n",
        ),
        (
            vec!["cards", "--status", "Needs_You"],
            "error: invalid value 'Needs_You' for '--status <word>'\n  [possible values: new, planned, in-progress, validating, releasing, done]\n",
        ),
    ] {
        unparsed(&args, first, None);
    }
    for other in [
        vec!["--project", "Catalog"],
        vec!["--status", "releasing"],
        vec!["--since", "6h"],
        vec!["--source", "agent"],
        vec!["--mark", "none"],
        vec!["--limit", "5"],
        vec!["--cursor", "c2"],
    ] {
        let mut args = vec!["cards", "--waiting"];
        args.extend(other.iter().copied());
        unparsed(
            &args,
            "error: the argument '--waiting' cannot be used with",
            Some("Usage: p99 cards "),
        );
    }
}

#[test]
fn cards_waiting_in_json_is_the_workers_list_oldest_or_newest_first() {
    let worker = Worker::start(waiting);
    let doc = json_of(&run(
        &worker,
        "waiting_json",
        &["cards", "--waiting", "--json"],
    ));
    let served = waiting_list();
    assert_eq!(
        doc,
        json!({"count": 2, "cards": [served["cards"][1], served["cards"][0]]})
    );
    let seen = worker.last();
    assert_eq!(
        (seen.method.as_str(), seen.path.as_str()),
        ("GET", "/v1/cards/waiting")
    );
    let file = config("waiting_newest", &worker.url);
    let kept = std::fs::read_to_string(&file).unwrap();
    std::fs::write(&file, format!("{kept}\n[window]\nwaiting = \"newest\"\n")).unwrap();
    let newest = json_of(&p99(&file, &["cards", "--waiting", "--json"], &[], None));
    assert_eq!(newest, served);
}

#[test]
fn cards_waiting_text_puts_the_count_first_then_one_line_a_card() {
    let worker = Worker::start(waiting);
    let out = run(&worker, "waiting_text", &["cards", "--waiting"]);
    assert_eq!(out.code, Some(0), "{}", out.stderr);
    let lines: Vec<&str> = out.stdout.lines().collect();
    assert_eq!(lines.len(), 3, "{}", out.stdout);
    assert_eq!(lines[0], "2 cards wait on you");
    assert!(
        lines[2].starts_with("FTR-43   validating  Catalog      Export keeps every audio track"),
        "{}",
        lines[2]
    );
    assert!(
        lines[1].starts_with("FTR-41   releasing   Catalog "),
        "{}",
        lines[1]
    );

    let empty = Worker::start(nothing_waiting);
    let none = run(&empty, "waiting_empty", &["cards", "--waiting"]);
    assert_eq!(none.code, Some(0), "{}", none.stderr);
    assert_eq!(none.stdout, "nothing waits on you\n");
    let doc = json_of(&run(
        &empty,
        "waiting_empty",
        &["cards", "--waiting", "--json"],
    ));
    assert_eq!(doc, json!({"count": 0, "cards": []}));
}

#[test]
fn cards_waiting_on_an_older_worker_says_deploy() {
    let worker = Worker::start(old_worker);
    for args in [
        vec!["cards", "--waiting"],
        vec!["cards", "--waiting", "--json"],
    ] {
        refused(
            &run(&worker, "waiting_old", &args),
            "this Worker has no cards yet; run p99 deploy",
        );
    }
}

fn filing(method: &str, path: &str, body: &Value) -> (u16, String) {
    let route = path.split('?').next().unwrap_or(path);
    match (method, route) {
        ("PUT", put) if put.starts_with("/v1/issues/") && put.contains("/attachments/") => (
            201,
            json!({"id":51,"client_uid":"u","role":"file","name":"notes.txt","type":"text/plain","bytes":9})
                .to_string(),
        ),
        _ => answers(method, path, body),
    }
}

#[test]
fn card_new_attaches_its_files_and_sends_its_page_with_the_card() {
    let worker = Worker::start(filing);
    let file = config("new_files", &worker.url);
    let dir = file.parent().unwrap().to_path_buf();
    std::fs::write(dir.join("notes.txt"), "line one\n").unwrap();
    let notes = dir.join("notes.txt");
    let notes = notes.to_str().unwrap();
    let printed = json_of(&p99(
        &file,
        &[
            "card",
            "new",
            "--project",
            "Catalog",
            "--title",
            "Export keeps every audio track",
            "--attach",
            notes,
            "--json",
        ],
        &[],
        None,
    ));
    let calls = worker.seen();
    assert_eq!(calls.len(), 2, "{calls:?}");
    assert_eq!(calls[0].path, "/v1/cards");
    assert!(calls[1].path.starts_with("/v1/issues/41/attachments/"));
    assert!(calls[1].path.contains("name=notes.txt"));
    assert_eq!(printed["card"]["key"], "FTR-41");
    assert_eq!(printed["attachments"][0]["id"], 51);
    assert_eq!(printed["space"]["slug"], "main");

    let text = p99(
        &file,
        &[
            "card",
            "new",
            "--project",
            "Catalog",
            "--page",
            "https://shop.example.com/export?take=2",
            "--title",
            "Export keeps every audio track",
        ],
        &[],
        None,
    );
    assert_eq!(text.code, Some(0), "{}", text.stderr);
    assert_eq!(
        text.stdout,
        "FTR-41 filed in Catalog: Export keeps every audio track\n"
    );
    let calls = worker.seen();
    assert_eq!(calls.len(), 3, "{calls:?}");
    assert_eq!(calls[2].path, "/v1/cards");
    assert_eq!(
        calls[2].body["page"],
        json!({"url": "https://shop.example.com/export?take=2", "path": "/export", "title": ""})
    );
    assert!(calls[2].body.get("host").is_none());
}
