use crate::desk;
use crate::exe;
use crate::fake;
use crate::home;
use crate::stub;

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;

use serde_json::{Value, json};

use desk::{Item, World, lane_of};
use home::Home;
use stub::{Reply, Req};

const FILES: [&str; 10] = [
    "SKILL.md",
    "reading.md",
    "reader.md",
    "settling.md",
    "working-as-the-person.md",
    "invites.md",
    "spaces-and-projects.md",
    "importing.md",
    "connections.md",
    "troubleshooting.md",
];

fn root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

fn skill(name: &str) -> String {
    std::fs::read_to_string(root().join("skills/p99").join(name)).unwrap()
}

struct Token {
    text: String,
    quoted: bool,
}

fn tokens(line: &str) -> Vec<Token> {
    let mut out = Vec::new();
    let mut text = String::new();
    let mut quote: Option<char> = None;
    let mut quoted = false;
    let mut open = false;
    for c in line.chars() {
        match (quote, c) {
            (Some(q), c) if c == q => quote = None,
            (Some(_), c) => text.push(c),
            (None, '"' | '\'') => {
                quote = Some(c);
                quoted = true;
                open = true;
            }
            (None, '#') if !open => break,
            (None, c) if c.is_whitespace() => {
                if open {
                    out.push(Token {
                        text: std::mem::take(&mut text),
                        quoted,
                    });
                    quoted = false;
                    open = false;
                }
            }
            (None, c) => {
                text.push(c);
                open = true;
            }
        }
    }
    if open {
        out.push(Token { text, quoted });
    }
    out
}

struct Snippets {
    spans: Vec<String>,
    lines: Vec<(String, String)>,
}

fn snippets(text: &str) -> Snippets {
    let mut spans = Vec::new();
    let mut lines = Vec::new();
    let mut fence: Option<String> = None;
    for line in text.lines() {
        if let Some(open) = line.strip_prefix("```") {
            fence = match fence {
                Some(_) => None,
                None => Some(open.trim().to_owned()),
            };
            continue;
        }
        match &fence {
            Some(lang) => lines.push((lang.clone(), line.to_owned())),
            None => spans.extend(
                line.split('`')
                    .skip(1)
                    .step_by(2)
                    .map(str::to_owned)
                    .collect::<Vec<_>>(),
            ),
        }
    }
    Snippets { spans, lines }
}

struct Help {
    cache: HashMap<String, String>,
}

impl Help {
    fn new() -> Help {
        Help {
            cache: HashMap::new(),
        }
    }

    fn of(&mut self, path: &[String]) -> String {
        let key = path.join(" ");
        if let Some(text) = self.cache.get(&key) {
            return text.clone();
        }
        let out = Command::new(exe::p99())
            .args(path)
            .arg("--help")
            .env_clear()
            .env("HOME", env!("CARGO_TARGET_TMPDIR"))
            .env("NO_COLOR", "1")
            .output()
            .unwrap();
        assert!(out.status.success(), "p99 {key} --help failed");
        let text = String::from_utf8(out.stdout).unwrap();
        self.cache.insert(key, text.clone());
        text
    }

    fn commands(&mut self, path: &[String]) -> Vec<String> {
        let help = self.of(path);
        help.lines()
            .skip_while(|l| *l != "Commands:")
            .skip(1)
            .take_while(|l| !l.trim().is_empty())
            .filter_map(|l| l.split_whitespace().next())
            .filter(|name| *name != "help")
            .map(str::to_owned)
            .collect()
    }

    fn everything(&mut self) -> String {
        let mut all = String::new();
        let mut todo: Vec<Vec<String>> = vec![Vec::new()];
        while let Some(path) = todo.pop() {
            all.push_str(&self.of(&path));
            for name in self.commands(&path) {
                let mut deeper = path.clone();
                deeper.push(name);
                todo.push(deeper);
            }
        }
        all
    }
}

fn word_end(c: Option<char>) -> bool {
    !c.is_some_and(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn mentions(help: &str, flag: &str) -> bool {
    if !flag.starts_with("--") {
        return help.contains(&format!("{flag},"));
    }
    help.match_indices(flag)
        .any(|(at, _)| word_end(help[at + flag.len()..].chars().next()))
}

fn flag_of(word: &str) -> Option<String> {
    let flag = word.split('=').next().unwrap();
    let body = flag.trim_start_matches('-');
    let dashes = flag.len() - body.len();
    let named = body.chars().next().is_some_and(|c| c.is_ascii_alphabetic())
        && body.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    ((dashes == 1 && body.len() == 1 || dashes == 2) && named).then(|| flag.to_owned())
}

fn check_command(words: &[Token], help: &mut Help, shown: &str) -> Vec<String> {
    let mut wrong = Vec::new();
    let mut path: Vec<String> = Vec::new();
    for word in words {
        let subs = help.commands(&path);
        if subs.is_empty() || word.quoted {
            break;
        }
        let text = word.text.trim_end_matches('*');
        if text.is_empty() || text.starts_with('-') || text.starts_with('<') {
            break;
        }
        if subs.iter().any(|s| s == text) {
            path.push(text.to_owned());
        } else {
            wrong.push(format!(
                "`{shown}`: p99 {} has no command {text}",
                path.join(" ")
            ));
            return wrong;
        }
    }
    let here = help.of(&path);
    for word in words.iter().filter(|w| !w.quoted) {
        if let Some(flag) = flag_of(&word.text)
            && !mentions(&here, &flag)
        {
            wrong.push(format!("`{shown}`: p99 {} has no {flag}", path.join(" ")));
        }
    }
    wrong
}

fn check_span(span: &str, help: &mut Help, every: &str) -> Vec<String> {
    let words = tokens(span);
    if words.first().is_some_and(|w| w.text == "p99") {
        return check_command(&words[1..], help, span);
    }
    span.split(|c: char| c.is_whitespace() || "/|,".contains(c))
        .filter_map(flag_of)
        .filter(|flag| !mentions(every, flag))
        .map(|flag| format!("`{span}`: no p99 command has {flag}"))
        .collect()
}

fn allowed(text: &str) -> Vec<String> {
    let head = text.split("\n---\n").next().unwrap();
    head.split("Bash(")
        .skip(1)
        .filter_map(|rest| rest.split(')').next())
        .map(str::to_owned)
        .collect()
}

#[test]
fn every_command_and_flag_the_skill_names_is_in_p99s_help() {
    let mut help = Help::new();
    let every = help.everything();
    let mut wrong = Vec::new();
    for name in FILES {
        let text = skill(name);
        for entry in allowed(&text) {
            wrong.extend(
                check_span(&entry, &mut help, &every)
                    .into_iter()
                    .map(|w| format!("{name} allowed-tools {w}")),
            );
        }
        let found = snippets(&text);
        let mut named = found.spans.clone();
        named.extend(
            found
                .lines
                .iter()
                .filter(|(lang, _)| lang == "bash")
                .map(|(_, line)| line.clone()),
        );
        for span in named {
            wrong.extend(
                check_span(&span, &mut help, &every)
                    .into_iter()
                    .map(|w| format!("{name}: {w}")),
            );
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn the_checker_catches_a_missing_command_and_a_missing_flag() {
    let mut help = Help::new();
    let every = help.everything();
    assert!(check_span("p99 cards --waiting --json", &mut help, &every).is_empty());
    assert!(check_span("p99 card comment BUG-12 \"x\" --agent", &mut help, &every).is_empty());
    assert!(check_span("-q/--query", &mut help, &every).is_empty());
    for (span, said) in [
        ("p99 cards --cursor c1 --nonsense", "has no --nonsense"),
        ("p99 list --cursor c1", "has no --cursor"),
        ("p99 card comet BUG-12", "has no command comet"),
        ("p99 nonsense", "has no command nonsense"),
        ("--no", "no p99 command has --no"),
        ("p99 invite --no", "has no --no"),
    ] {
        let found = check_span(span, &mut help, &every);
        assert!(found.iter().any(|w| w.contains(said)), "{span}: {found:?}");
    }
}

fn named_in(text: &str, phrase: &str) -> bool {
    text.match_indices(phrase)
        .any(|(at, _)| word_end(text[at + phrase.len()..].chars().next()))
}

#[cfg(unix)]
#[test]
fn the_skill_names_every_key_and_word_of_deploys_shared_sign_in() {
    let page = skill("spaces-and-projects.md");
    let at = page
        .find("`p99 deploy --json` says where the space stands in `shared_sign_in`")
        .expect("the page does not document p99 deploy --json's shared_sign_in");
    let told = &page[at..page[at..].find('\n').map_or(page.len(), |end| at + end)];
    for how in ["self", "token", "none"] {
        let said = crate::us::deploy::deploy_json(&format!("skill-deploy-shared-{how}"), how);
        let shared = said["shared_sign_in"]
            .as_object()
            .unwrap_or_else(|| panic!("deploy --json has no shared_sign_in: {said}"));
        let keys: Vec<String> = shared.keys().map(|k| format!("\"{k}\"")).collect();
        let mut named: Vec<&str> = keys.iter().map(String::as_str).collect();
        named.sort_by_key(|k| told.find(k).unwrap_or(usize::MAX));
        assert!(
            told.contains(&format!("{{{}}}", named.join(","))),
            "the page's shape is not {keys:?}"
        );
        assert_eq!(shared["how"], how);
        assert_eq!(shared["linked"], how != "none");
        assert!(
            told.contains(&format!("`{how}`")),
            "the page does not name {how}"
        );
    }
}

const KEPT_UNTAUGHT: [&str; 3] = ["p99 gui", "p99 hosts", "p99 hosts purge"];

#[test]
fn every_command_p99_has_is_named_in_the_skill() {
    let mut help = Help::new();
    let text: String = FILES.iter().map(|name| skill(name)).collect();
    let mut paths = Vec::new();
    for command in help.commands(&[]) {
        let subs = help.commands(std::slice::from_ref(&command));
        paths.push(format!("p99 {command}"));
        paths.extend(subs.into_iter().map(|sub| format!("p99 {command} {sub}")));
    }
    assert!(paths.len() >= 60, "only {} commands found", paths.len());
    assert!(!named_in(&text, "p99 car"));
    let missing: Vec<&String> = paths
        .iter()
        .filter(|p| !KEPT_UNTAUGHT.contains(&p.as_str()) && !named_in(&text, p))
        .collect();
    assert!(
        missing.is_empty(),
        "no skill page names these commands:\n{}",
        missing
            .iter()
            .map(|p| p.as_str())
            .collect::<Vec<_>>()
            .join("\n")
    );
}

fn source(dir: &Path, into: &mut String) {
    for entry in std::fs::read_dir(dir).unwrap().flatten() {
        let path = entry.path();
        if path.is_dir() {
            source(&path, into);
        } else if path.extension().is_some_and(|e| e == "rs") {
            into.push_str(&std::fs::read_to_string(path).unwrap());
        }
    }
}

#[test]
fn every_environment_variable_the_skill_names_is_read_by_p99() {
    let mut code = String::new();
    source(&root().join("src"), &mut code);
    source(&root().join("core/src"), &mut code);
    let mut named = 0;
    for name in FILES {
        let text = skill(name);
        for word in text.split(|c: char| !(c.is_ascii_alphanumeric() || c == '_')) {
            if word.starts_with("P99_") && word.len() > 4 {
                named += 1;
                assert!(
                    code.contains(&format!("\"{word}\"")),
                    "{name} names {word}, which p99 doesn't read"
                );
            }
        }
    }
    assert!(named >= 5, "{named}");
}

fn card_of(item: &Item) -> Value {
    let (_, word, label, closes) = lane_of(&item.label).unwrap_or((0, "new", "New", false));
    json!({
        "key": item.key(),
        "kind": "bug",
        "project": item.project,
        "status": word,
        "label": label,
        "lane": if closes { Value::Null } else { json!(1) },
        "title": item.title,
        "assignee": item.assignee,
        "order": null,
        "reporter": {"name": "Grace Hopper", "username": "grace.hopper", "agent": false, "via": null},
        "created_at": "2026-10-02T10:00:00.000Z",
        "changed_at": "2026-10-02T10:00:00.000Z",
        "done_at": item.done_at,
        "changed_by": {"name": "Ada Lovelace", "username": "ada.lovelace", "agent": true, "via": null},
        "comments": 0,
        "links": [],
    })
}

fn cards_route(world: &Mutex<World>, req: &Req, parts: &[&str]) -> Option<Reply> {
    let mut world = world.lock().unwrap();
    let author =
        json!({"name": "Ada Lovelace", "username": "ada.lovelace", "agent": true, "via": null});
    let body = req.json();
    Some(match (req.method.as_str(), parts) {
        ("GET", []) => {
            let lanes = req.params("status");
            let projects = req.params("project");
            let cards: Vec<Value> = world
                .items
                .iter()
                .map(card_of)
                .filter(|c| {
                    let lane = c["status"].as_str().unwrap_or_default();
                    (lanes.is_empty() && lane != "done") || lanes.contains(&lane)
                })
                .filter(|c| {
                    projects.is_empty() || projects.contains(&c["project"].as_str().unwrap_or(""))
                })
                .collect();
            Reply::ok(json!({"cards": cards, "next_cursor": null}))
        }
        ("GET", ["waiting"]) => {
            let cards: Vec<Value> = world
                .items
                .iter()
                .map(card_of)
                .filter(|c| matches!(c["status"].as_str(), Some("validating" | "releasing")))
                .enumerate()
                .map(|(at, mut c)| {
                    c["reason"] = c["status"].clone();
                    if at == 0 {
                        c["pinned"] = json!(true);
                        c["pinned_at"] = json!("2026-10-02T09:00:00.000Z");
                    }
                    c
                })
                .collect();
            Reply::ok(json!({"count": cards.len(), "cards": cards}))
        }
        ("POST", []) => {
            let mut made = card_of(&Item::new(21, body["title"].as_str().unwrap_or("")));
            made["kind"] = body["kind"].clone();
            made["project"] = body["project"].clone();
            Reply::json(201, json!({"card": made}))
        }
        (method, [key, rest @ ..]) => {
            let Some(item) = world.item(key) else {
                return Some(Reply::problem(404, &format!("no item {key}")));
            };
            match (method, rest) {
                ("GET", []) => {
                    let mut card = card_of(item);
                    card["body"] = json!("The total stays at zero.");
                    Reply::ok(json!({"card": card, "comments": [], "events": []}))
                }
                ("POST", ["status"]) => {
                    if let Some((_, _, label, _)) = body["status"].as_str().and_then(lane_of) {
                        item.label = label.to_owned();
                    }
                    let mut reply = json!({"card": card_of(item)});
                    if let Some(note) = body["note"].as_str() {
                        reply["comment"] = json!({"id": 9, "author": author, "body": note,
                            "created_at": "2026-10-02T10:00:00.000Z"});
                    }
                    Reply::ok(reply)
                }
                ("POST", ["comments"]) => Reply::json(
                    201,
                    json!({"key": item.key(), "comment": {"id": 9, "author": author,
                        "body": body["body"],
                        "created_at": "2026-10-02T10:00:00.000Z"}}),
                ),
                ("POST", ["dismiss"]) => {
                    Reply::ok(json!({"key": item.key(), "dismissed": true, "reason": "reply"}))
                }
                ("DELETE", ["dismiss"]) => Reply::ok(
                    json!({"key": item.key(), "dismissed": false, "restored": true, "reason": "reply"}),
                ),
                ("PUT", ["pin"]) => Reply::ok(
                    json!({"key": item.key(), "pinned": true, "pinned_at": "2026-10-02T09:00:00.000Z"}),
                ),
                ("DELETE", ["pin"]) => {
                    Reply::ok(json!({"key": item.key(), "pinned": false, "unpinned": true}))
                }
                ("POST", ["links"]) => Reply::json(
                    201,
                    json!({"key": item.key(), "link": {"ref": body["ref"], "note": body["note"],
                        "by": author, "at": "2026-10-02T10:00:00.000Z"}}),
                ),
                _ => Reply::problem(404, "no such route"),
            }
        }
        _ => return None,
    })
}

fn fixture(name: &str) -> Home {
    let world = Mutex::new(World::new(vec![
        Item::new(12, "The total doesn't update"),
        Item::new(14, "The cart forgets an item").in_lane("Validating"),
        Item::new(15, "The coupon field rejects lowercase codes").in_lane("In progress"),
    ]));
    Home::new(name, move |req: &Req| -> Reply {
        let path = req.path.strip_prefix("/_p99/v1/").unwrap_or("");
        let parts: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();
        if parts.first() == Some(&"cards")
            && let Some(reply) = cards_route(&world, req, &parts[1..])
        {
            return reply;
        }
        let method = req.method.as_str();
        if let ("PUT" | "DELETE", ["issues", key, "comments", id, "reactions", _]) =
            (method, parts.as_slice())
        {
            return Reply::ok(
                json!({"key": format!("BUG-{key}"), "comment": id.parse::<i64>().unwrap_or(0),
                "emoji": "👍", "on": method == "PUT", "reactions": [{"emoji": "👍", "count": 1, "mine": true}]}),
            );
        }
        let desk = matches!(
            (method, parts.as_slice()),
            ("GET", ["issues" | "board" | "labels"])
                | ("GET" | "PATCH", ["issues", _])
                | ("POST", ["move"] | ["issues", _, "comments"])
        );
        if desk {
            world.lock().unwrap().answer(req)
        } else {
            fake::any(req)
        }
    })
}

#[test]
fn every_example_in_the_skill_runs_as_written_against_the_fixture() {
    let home = fixture("skill-examples");
    std::fs::write(home.dir.join("shot.png"), "a picture").unwrap();
    std::fs::write(
        home.dir.join("note.m4a"),
        include_bytes!("../worker/test/fixtures/voice.ogg"),
    )
    .unwrap();
    let mut ran = 0;
    let mut failed = Vec::new();
    for name in FILES {
        for (lang, line) in snippets(&skill(name)).lines {
            if lang != "bash" {
                continue;
            }
            let words = tokens(&line);
            if words.first().is_none_or(|w| w.text != "p99") {
                continue;
            }
            let args: Vec<&str> = words[1..].iter().map(|w| w.text.as_str()).collect();
            let out = home.p99(&args);
            ran += 1;
            if out.code != Some(0) {
                failed.push(format!(
                    "{name}: {line}\n  exit {:?}: {}{}",
                    out.code,
                    out.stdout.trim(),
                    out.stderr.trim()
                ));
            }
        }
    }
    assert!(failed.is_empty(), "{}", failed.join("\n"));
    assert!(ran >= 40, "only {ran} examples ran");
}

#[test]
fn a_skill_write_with_agent_is_signed_and_marked_as_the_person_with_the_robot() {
    let home = fixture("skill-marked");
    home.p99(&[
        "card",
        "comment",
        "BUG-12",
        "Fixed in the next build.",
        "--agent",
    ])
    .ok();
    home.p99(&["card", "status", "BUG-12", "done", "--agent=reviewer"])
        .ok();
    let writes: Vec<Req> = home
        .stub
        .seen()
        .into_iter()
        .filter(|r| r.method == "POST" && r.path.starts_with("/_p99/v1/cards/"))
        .collect();
    assert_eq!(writes.len(), 2);
    for write in &writes {
        assert!(write.signed);
        assert_eq!(write.actor()["agent"], true);
        assert_eq!(write.actor()["name"], "Ada Lovelace");
    }
    assert_eq!(writes[1].actor()["via"], "reviewer");
}

fn two_spaces(name: &str) -> Home {
    let stub = stub::Stub::new(fake::any);
    let text = home::config(&stub.base).replace("default_space = \"main\"\n", "")
        + &format!(
            "\n[spaces.second]\nname = \"Second\"\naccount_id = \"acc2\"\ntoken = \"cf-token\"\ndatabase_id = \"db2\"\nkey = \"{}\"\nurl = \"{}/_p99\"\n",
            stub::KEY,
            stub.base
        );
    Home::with_config(name, stub, &text)
}

#[test]
fn every_refusal_the_skill_quotes_is_what_p99_says() {
    let guide = skill("troubleshooting.md");
    let quoted = |said: &str| {
        assert!(
            guide.contains(&format!("`{said}`")),
            "troubleshooting.md does not quote `{said}`"
        );
    };

    let several = "several spaces; name one with --space";
    quoted(several);
    two_spaces("skill-several").p99(&["cards"]).refused(several);

    let unknown = "no space is called nope";
    quoted(unknown);
    fixture("skill-unknown")
        .p99(&["list", "--space", "nope"])
        .refused(unknown);

    let old = "this Worker has no cards yet; run p99 deploy";
    quoted(old);
    Home::new("skill-old", fake::any)
        .p99(&["cards"])
        .refused(old);

    let grants =
        "say what the code grants: --space for the whole space, or --project <name> (repeat it)";
    quoted(grants);
    fixture("skill-grants")
        .p99(&[
            "invite",
            "--name",
            "Grace Hopper",
            "--email",
            "grace@example.com",
        ])
        .refused(grants);

    let delete = "deleting BUG-12 needs --yes when no one is at a terminal to type the key back";
    quoted(delete);
    fixture("skill-delete")
        .p99(&["delete", "BUG-12"])
        .refused(delete);

    let empty = "P99_KEY is set but empty; unset it or give the key";
    quoted(empty);
    fixture("skill-empty")
        .p99_env(&["cards"], &[("P99_KEY", "")])
        .refused(empty);

    let moved = "meanwhile; run it again to move it from there";
    assert!(
        guide.contains(moved),
        "troubleshooting.md does not quote {moved}"
    );
    let stale = Home::new("skill-moved", |req: &Req| {
        if req.is("POST", "/_p99/v1/move") {
            Reply::problem(409, "this card moved; refreshed")
        } else {
            fake::any(req)
        }
    })
    .p99(&["card", "move", "BUG-15", "--to", "releasing"]);
    assert_eq!(stale.code, Some(1), "{}", stale.stderr);
    assert!(
        stale.stderr.starts_with("p99: BUG-15 moved to ") && stale.stderr.contains(moved),
        "{}",
        stale.stderr
    );

    let owners = "only an Owner may do this";
    quoted(owners);
    Home::new("skill-owners", |req: &Req| {
        if req.under("GET", "/_p99/v1/cards") {
            Reply::problem(403, owners)
        } else {
            fake::any(req)
        }
    })
    .p99(&["cards"])
    .refused(owners);

    let home = fixture("skill-clap");
    home.p99(&["cards", "--cursor"])
        .clap("a value is required for '--cursor");
    for other in [
        ["--project", "Shop"],
        ["--status", "releasing"],
        ["--since", "1d"],
        ["--source", "human"],
        ["--mark", "check"],
        ["--limit", "5"],
        ["--cursor", "c1"],
    ] {
        home.p99(&["cards", "--waiting", other[0], other[1]])
            .clap("the argument '--waiting' cannot be used with");
    }
}

fn named_paths(shape: &str) -> Vec<Vec<String>> {
    let mut paths = Vec::new();
    let mut open: Vec<Option<String>> = Vec::new();
    let mut last: Option<String> = None;
    let mut chars = shape.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '"' => {
                let word: String = chars.by_ref().take_while(|c| *c != '"').collect();
                if chars.peek() == Some(&':') {
                    let mut path: Vec<String> = open.iter().flatten().cloned().collect();
                    path.push(word.clone());
                    paths.push(path);
                    last = Some(word);
                }
            }
            '{' | '[' => open.push(last.take()),
            '}' | ']' => {
                open.pop();
            }
            _ => {}
        }
    }
    paths
}

fn at<'a>(value: &'a Value, path: &[String]) -> Option<&'a Value> {
    path.iter().try_fold(value, |v, key| v.get(key))
}

#[test]
fn every_json_shape_the_skill_names_is_what_p99_answers() {
    let home = fixture("skill-shapes");
    let mut rows = 0;
    for line in skill("reading.md")
        .lines()
        .filter(|l| l.starts_with("| `p99 "))
    {
        let spans: Vec<&str> = line.split('`').skip(1).step_by(2).collect();
        let (command, shape, fields) = (spans[0], spans[1], &spans[2..]);
        let words = tokens(command);
        let args: Vec<&str> = words[1..].iter().map(|w| w.text.as_str()).collect();
        let out = home.p99(&args);
        assert_eq!(out.code, Some(0), "{command}: {}", out.stderr);
        let answer = out.json();
        let named = named_paths(shape);
        let mut top: Vec<&str> = named
            .iter()
            .filter(|p| p.len() == 1)
            .map(|p| p[0].as_str())
            .collect();
        let mut real: Vec<&str> = answer
            .as_object()
            .unwrap()
            .keys()
            .map(String::as_str)
            .collect();
        top.sort();
        real.sort();
        assert_eq!(
            top, real,
            "{command}: the skill names other keys than p99 answers"
        );
        for path in &named {
            assert!(
                at(&answer, path).is_some(),
                "{command}: no {}",
                path.join(".")
            );
        }
        let card = ["cards", "issues"]
            .iter()
            .find_map(|k| answer[k].as_array().and_then(|a| a.first()))
            .or_else(|| ["card", "issue"].iter().find_map(|k| answer.get(k)))
            .unwrap_or_else(|| panic!("{command}: no card in the answer"));
        for field in fields {
            assert!(
                card.get(field).is_some(),
                "{command}: a card has no {field}"
            );
        }
        rows += 1;
    }
    assert_eq!(rows, 6);
}

#[test]
fn the_json_shape_check_catches_a_key_p99_does_not_answer() {
    let named = named_paths(r#"{"issues":[…],"next_cursor":…,"board":{"lanes":[…]}}"#);
    let paths: Vec<String> = named.iter().map(|p| p.join(".")).collect();
    assert_eq!(paths, ["issues", "next_cursor", "board", "board.lanes"]);
    let real = fixture("skill-shapes-catch")
        .p99(&["list", "--json"])
        .json();
    assert!(at(&real, &named[1]).is_none());
    assert!(at(&real, &named[0]).is_some());
}

#[test]
fn every_command_and_flag_the_setup_guide_names_is_in_p99s_help() {
    let mut help = Help::new();
    let every = help.everything();
    let text = std::fs::read_to_string(root().join("docs/guides/setup.md")).unwrap();
    let found = snippets(&text);
    let mut named: Vec<String> = found
        .spans
        .iter()
        .filter(|s| s.starts_with("p99 "))
        .cloned()
        .collect();
    named.extend(
        found
            .lines
            .iter()
            .filter(|(lang, _)| lang == "sh")
            .map(|(_, line)| line.clone()),
    );
    assert!(named.len() >= 15, "only {} commands found", named.len());
    let wrong: Vec<String> = named
        .iter()
        .flat_map(|span| check_span(span, &mut help, &every))
        .collect();
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}
