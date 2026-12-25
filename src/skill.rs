use std::fs;
use std::path::{Path, PathBuf};

use p99_core::tools::{CLAUDE_SKILL, SHARED_SKILL, Tool};
use serde_json::json;

pub const FILES: [(&str, &str); 10] = [
    ("SKILL.md", include_str!("../skills/p99/SKILL.md")),
    ("reading.md", include_str!("../skills/p99/reading.md")),
    ("reader.md", include_str!("../skills/p99/reader.md")),
    ("settling.md", include_str!("../skills/p99/settling.md")),
    (
        "working-as-the-person.md",
        include_str!("../skills/p99/working-as-the-person.md"),
    ),
    ("invites.md", include_str!("../skills/p99/invites.md")),
    (
        "spaces-and-projects.md",
        include_str!("../skills/p99/spaces-and-projects.md"),
    ),
    ("importing.md", include_str!("../skills/p99/importing.md")),
    (
        "connections.md",
        include_str!("../skills/p99/connections.md"),
    ),
    (
        "troubleshooting.md",
        include_str!("../skills/p99/troubleshooting.md"),
    ),
];

const HOMES: [(&str, &str); 2] = [
    ("Claude skill", CLAUDE_SKILL),
    ("Agents skill", SHARED_SKILL),
];

#[derive(clap::Args)]
pub struct Args {
    #[command(subcommand)]
    pub action: Action,
}

#[derive(clap::Subcommand)]
pub enum Action {
    #[command(
        about = "write the P99 skill for every agent: ~/.claude/skills/p99 for Claude Code, ~/.agents/skills/p99 for Codex, Pi, OpenCode, Gemini CLI and any other that reads that folder; add the reader's hook (p99 reader hook) to Claude Code's settings.json once, and say which agents on this computer have the skill"
    )]
    Install,
    #[command(
        about = "show each agent found on this computer and whether the P99 skill is installed for it, and the reader's hook in Claude Code's settings.json"
    )]
    Status,
    #[command(
        about = "remove the P99 skill from each agent's home and only P99's own hook from Claude Code's settings.json"
    )]
    Uninstall,
}

use crate::paths::home_or_err as home;

const VERSION: &str = p99_core::VERSION;

fn matched(dir: &Path) -> bool {
    let mut have: Vec<String> = fs::read_dir(dir)
        .map(|entries| {
            entries
                .flatten()
                .map(|entry| entry.file_name().to_string_lossy().into_owned())
                .collect()
        })
        .unwrap_or_default();
    have.sort();
    let mut want: Vec<&str> = FILES.iter().map(|(name, _)| *name).collect();
    want.sort();
    have == want
        && FILES
            .iter()
            .all(|(name, text)| fs::read_to_string(dir.join(name)).is_ok_and(|have| have == *text))
}

fn state(dir: &Path) -> Standing {
    if matched(dir) {
        Standing::Installed
    } else if dir.exists() {
        Standing::Outdated
    } else {
        Standing::Missing
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Standing {
    Installed,
    Outdated,
    Missing,
}

impl Standing {
    pub fn word(self) -> &'static str {
        match self {
            Standing::Installed => "installed",
            Standing::Outdated => "outdated",
            Standing::Missing => "missing",
        }
    }

    fn state(self) -> &'static str {
        match self {
            Standing::Installed => "matched",
            Standing::Outdated => "stale",
            Standing::Missing => "not installed",
        }
    }
}

pub fn standing(home: &Path) -> Standing {
    let each = HOMES.map(|(_, rel)| state(&home.join(rel)));
    if each[0] == each[1] {
        each[0]
    } else {
        Standing::Outdated
    }
}

pub fn for_tool(home: &Path, tool: &Tool) -> Standing {
    state(&home.join(tool.skill))
}

pub fn install_into(home: &Path) -> Result<(), String> {
    HOMES.iter().try_for_each(|(_, rel)| write(&home.join(rel)))
}

fn prune(dir: &Path) -> Result<(), String> {
    let entries = fs::read_dir(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if FILES.iter().any(|(kept, _)| *kept == name) {
            continue;
        }
        let path = entry.path();
        let gone = if path.is_dir() && !path.is_symlink() {
            fs::remove_dir_all(&path)
        } else {
            fs::remove_file(&path)
        };
        gone.map_err(|e| format!("{}: {e}", path.display()))?;
    }
    Ok(())
}

fn write(dir: &Path) -> Result<(), String> {
    if dir.is_symlink() {
        fs::remove_file(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    }
    fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    for (name, text) in FILES {
        fs::write(dir.join(name), text)
            .map_err(|e| format!("{}: {e}", dir.join(name).display()))?;
    }
    prune(dir)
}

fn remove(dir: &Path) -> Result<(), String> {
    let gone = if dir.is_symlink() {
        fs::remove_file(dir)
    } else if dir.exists() {
        fs::remove_dir_all(dir)
    } else {
        Ok(())
    };
    gone.map_err(|e| format!("{}: {e}", dir.display()))
}

const HOOK: &str = "Claude Code hook";

fn shown(path: &Path, home: &Path) -> String {
    match path.strip_prefix(home) {
        Ok(rest) => format!("~/{}", rest.display()),
        Err(_) => path.display().to_string(),
    }
}

fn report(
    home: &Path,
    json: bool,
    hooks: &[(PathBuf, Result<bool, String>)],
) -> Result<(), String> {
    let rows: Vec<(&str, PathBuf, Standing)> = HOMES
        .iter()
        .map(|(label, rel)| {
            let dir = home.join(rel);
            let word = state(&dir);
            (*label, dir, word)
        })
        .collect();
    let search = std::env::var_os("PATH").unwrap_or_default();
    let agents = p99_core::tools::here(home, &search);
    if json {
        let agents: Vec<_> = agents
            .iter()
            .map(|tool| {
                let word = for_tool(home, tool);
                json!({"name": tool.name, "via": tool.via, "path": home.join(tool.skill), "installed": word == Standing::Installed, "state": word.state()})
            })
            .collect();
        let value: Vec<_> = rows
            .iter()
            .map(|(label, dir, word)| {
                json!({"name": label, "path": dir, "installed": *word == Standing::Installed, "state": word.state(), "version": VERSION})
            })
            .collect();
        let hooks: Vec<_> = hooks
            .iter()
            .map(|(path, state)| {
                let mut row = json!({"name": HOOK, "path": path, "command": crate::claude_hook::COMMAND, "installed": matches!(state, Ok(true))});
                if let Err(why) = state {
                    row["error"] = json!(why);
                }
                row
            })
            .collect();
        return crate::wire::print_json(
            &json!({"agents": agents, "skills": value, "hooks": hooks}),
        );
    }
    for (label, _, word) in &rows {
        match *word {
            Standing::Installed => println!("{label}: installed, matches p99 {VERSION}"),
            Standing::Outdated => println!(
                "{label}: installed, does not match p99 {VERSION}; p99 skill install refreshes it"
            ),
            Standing::Missing => println!("{label}: not installed"),
        }
    }
    for tool in agents {
        let said = match for_tool(home, tool) {
            Standing::Installed => "has the skill",
            Standing::Outdated => "has an older skill",
            Standing::Missing => "does not have the skill",
        };
        println!("{} on this computer: {said}", tool.name);
    }
    for (path, state) in hooks {
        let path = shown(path, home);
        match state {
            Ok(true) => println!("{HOOK}: installed in {path}"),
            Ok(false) => println!("{HOOK}: not in {path}"),
            Err(why) => println!("{HOOK}: {path} left as it is: {why}"),
        }
    }
    Ok(())
}

pub fn run(args: &Args, json: bool) -> Result<(), String> {
    let home = home()?;
    let change = match args.action {
        Action::Install => {
            install_into(&home)?;
            Some(true)
        }
        Action::Uninstall => {
            HOMES
                .iter()
                .try_for_each(|(_, rel)| remove(&home.join(rel)))?;
            Some(false)
        }
        Action::Status => None,
    };
    let hooks = crate::claude_hook::apply(&home, change);
    report(&home, json, &hooks)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_file_has_text() {
        assert!(FILES.iter().all(|(_, text)| !text.trim().is_empty()));
    }
}
