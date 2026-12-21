use crate::exe;

use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;
use std::process::Command;

fn root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

fn read(path: &str) -> String {
    std::fs::read_to_string(root().join(path)).unwrap()
}

#[derive(Default)]
struct Section {
    flags: BTreeMap<String, bool>,
    words: BTreeSet<String>,
}

struct Tree {
    commands: BTreeMap<String, Section>,
    global: BTreeMap<String, bool>,
}

fn spans(text: &str) -> Vec<String> {
    text.split('`')
        .enumerate()
        .filter(|(at, _)| at % 2 == 1)
        .map(|(_, span)| span.to_owned())
        .collect()
}

fn flags_of(cell: &str) -> Vec<String> {
    cell.split(|c: char| c.is_whitespace() || c == ',')
        .filter(|w| w.starts_with('-') && w.len() > 1)
        .map(str::to_owned)
        .collect()
}

fn tree_of(docs: &str) -> Tree {
    let mut commands: BTreeMap<String, Section> = BTreeMap::new();
    let mut global = BTreeMap::new();
    let mut at: Option<String> = None;
    let mut in_global = false;
    for line in docs.lines() {
        if line.starts_with('#') {
            let title = line.trim_start_matches('#').trim();
            in_global = title == "Global options";
            at = title.starts_with("p99 ").then(|| title.to_owned());
            if let Some(path) = &at {
                commands.entry(path.clone()).or_default();
            }
            continue;
        }
        let row = line.starts_with("| `");
        if in_global && row {
            let cell = &spans(line)[0];
            for flag in flags_of(cell) {
                global.insert(flag, cell.contains('<'));
            }
        }
        let Some(path) = &at else { continue };
        let section = commands.get_mut(path).unwrap();
        if row {
            let cell = spans(line)[0].clone();
            for flag in flags_of(&cell) {
                section.flags.insert(flag, cell.contains('<'));
            }
        }
        for span in spans(line) {
            section.words.insert(span);
        }
    }
    Tree { commands, global }
}

fn docs_cli() -> Tree {
    let out = Command::new(exe::p99())
        .arg("docs-cli")
        .env("HOME", exe::tmp_root().join("cli-parity-home"))
        .output()
        .unwrap();
    assert!(
        out.status.success(),
        "{}",
        String::from_utf8_lossy(&out.stderr)
    );
    tree_of(&String::from_utf8(out.stdout).unwrap())
}

fn check(named: &str, tree: &Tree) -> Vec<String> {
    let words: Vec<&str> = named.split_whitespace().collect();
    if words.first() != Some(&"p99") {
        return Vec::new();
    }
    let mut path = "p99".to_owned();
    let mut rest = 1;
    for (at, word) in words.iter().enumerate().skip(1) {
        let longer = format!("{path} {word}");
        if !tree.commands.contains_key(&longer) {
            break;
        }
        path = longer;
        rest = at + 1;
    }
    let section = tree.commands.get(&path);
    let mut wrong = Vec::new();
    let mut value_next = false;
    for word in &words[rest..] {
        if std::mem::take(&mut value_next) {
            continue;
        }
        if word.starts_with('-') {
            let takes = section
                .and_then(|s| s.flags.get(*word))
                .or_else(|| tree.global.get(*word));
            match takes {
                Some(takes) => value_next = *takes,
                None => wrong.push(format!("`{named}`: {path} has no {word}")),
            }
        } else if word.starts_with('<') {
            continue;
        } else if !section.is_some_and(|s| s.words.contains(*word)) {
            wrong.push(format!("`{named}`: {path} has no command or value {word}"));
        }
    }
    wrong
}

fn part<'a>(doc: &'a str, heading: &str) -> &'a str {
    let start = doc
        .find(&format!("\n## {heading}\n"))
        .unwrap_or_else(|| panic!("docs/cli-parity.md has no ## {heading}"));
    let body = &doc[start + heading.len() + 5..];
    body.find("\n## ").map_or(body, |end| &body[..end])
}

fn rows(table: &str) -> Vec<Vec<String>> {
    table
        .lines()
        .filter(|l| l.starts_with('|') && !l.starts_with("| ---") && !l.starts_with("| feature"))
        .map(|l| {
            let mut cells = Vec::new();
            let mut cell = String::new();
            let mut code = false;
            for c in l.trim().trim_matches('|').chars() {
                match c {
                    '`' => {
                        code = !code;
                        cell.push(c);
                    }
                    '|' if !code => cells.push(std::mem::take(&mut cell).trim().to_owned()),
                    c => cell.push(c),
                }
            }
            cells.push(cell.trim().to_owned());
            cells
        })
        .collect()
}

fn bridge_calls() -> BTreeSet<String> {
    let engine = read("ui/bridge/src/engine.rs");
    let mut calls = BTreeSet::new();
    for line in engine.lines() {
        let line = line.trim();
        let Some((left, _)) = line.split_once(" =>") else {
            continue;
        };
        let names: Vec<&str> = left.split(" | ").collect();
        if names
            .iter()
            .all(|n| n.len() > 2 && n.starts_with('"') && n.ends_with('"'))
        {
            calls.extend(names.iter().map(|n| n.trim_matches('"').to_owned()));
        }
    }
    let backend = read("ui/bridge/src/backend.rs");
    let mut invokable = false;
    let mut named: Option<String> = None;
    for line in backend.lines() {
        let line = line.trim();
        if line == "#[qinvokable]" {
            invokable = true;
        } else if let Some(name) = line.strip_prefix("#[cxx_name = \"") {
            named = Some(name.trim_end_matches("\"]").to_owned());
        } else if invokable && let Some(rest) = line.strip_prefix("fn ") {
            let own = rest.split(['(', '<']).next().unwrap().to_owned();
            calls.insert(named.take().unwrap_or(own));
            invokable = false;
        }
    }
    calls
}

#[test]
fn every_command_the_parity_page_names_is_in_p99s_own_tree() {
    let doc = read("docs/cli-parity.md");
    let tree = docs_cli();
    let mut wrong = Vec::new();
    for heading in [
        "Bridge calls",
        "App screens without a bridge call",
        "Web board",
    ] {
        for row in rows(part(&doc, heading)) {
            assert_eq!(row.len(), 4, "a row of {heading} needs four cells: {row:?}");
            for named in spans(&row[2]) {
                wrong.extend(check(&named, &tree));
            }
        }
    }
    for line in part(&doc, "Window-only").lines() {
        for named in spans(line) {
            wrong.extend(check(&named, &tree));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn every_bridge_call_has_a_row_and_every_row_a_call() {
    let doc = read("docs/cli-parity.md");
    let calls = bridge_calls();
    assert!(calls.len() > 80, "{calls:?}");
    let rowed: BTreeSet<String> = rows(part(&doc, "Bridge calls"))
        .iter()
        .map(|row| spans(&row[0]).first().cloned().unwrap_or_default())
        .collect();
    let missing: Vec<&String> = calls.difference(&rowed).collect();
    let gone: Vec<&String> = rowed.difference(&calls).collect();
    assert!(
        missing.is_empty(),
        "bridge calls with no row in docs/cli-parity.md: {missing:?}"
    );
    assert!(
        gone.is_empty(),
        "rows for calls the bridge no longer has: {gone:?}"
    );
}

#[test]
fn the_open_list_is_empty() {
    let doc = read("docs/cli-parity.md");
    assert_eq!(part(&doc, "Open").trim(), "Nothing.");
}

#[test]
fn the_checker_catches_a_missing_command_flag_and_value() {
    let tree = tree_of(
        "## Global options\n| `--json` | x |\n## p99 board\n| `--kind <kind>` | One of `bug` |\n| `--all` | x |\n### p99 board show\n",
    );
    assert!(check("p99 board --kind task --all --json", &tree).is_empty());
    assert!(check("p99 board show <KEY>", &tree).is_empty());
    assert_eq!(check("p99 board --nope", &tree).len(), 1);
    assert_eq!(check("p99 board hide", &tree).len(), 1);
    assert_eq!(check("p99 boards", &tree).len(), 1);
    assert!(check("p99 board bug", &tree).is_empty());
}
