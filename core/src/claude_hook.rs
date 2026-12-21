use std::fmt;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use serde::de::{Deserialize, Deserializer, MapAccess, Visitor};
use serde_json::value::RawValue;
use serde_json::{Value, json};

pub const COMMAND: &str = "p99 reader hook";
pub const EVENTS: [&str; 2] = ["UserPromptSubmit", "PostToolUse"];
const TIMEOUT: u64 = 10;

struct Fields(Vec<(String, Box<RawValue>)>);

impl<'de> Deserialize<'de> for Fields {
    fn deserialize<D: Deserializer<'de>>(from: D) -> Result<Fields, D::Error> {
        struct Walk;
        impl<'de> Visitor<'de> for Walk {
            type Value = Fields;
            fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
                f.write_str("a JSON object")
            }
            fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Fields, A::Error> {
                let mut fields = Vec::new();
                while let Some(entry) = map.next_entry::<String, Box<RawValue>>()? {
                    fields.push(entry);
                }
                Ok(Fields(fields))
            }
        }
        from.deserialize_map(Walk)
    }
}

pub fn claude_dirs(home: &Path) -> Vec<PathBuf> {
    let mut dirs = vec![home.join(".claude")];
    if let Some(dir) = crate::paths::var("CLAUDE_CONFIG_DIR") {
        let dir = PathBuf::from(dir);
        let real = |d: &Path| fs::canonicalize(d).unwrap_or_else(|_| d.to_path_buf());
        if real(&dir) != real(&dirs[0]) {
            dirs.push(dir);
        }
    }
    dirs
}

pub fn settings_files(home: &Path) -> Vec<PathBuf> {
    claude_dirs(home)
        .into_iter()
        .map(|dir| dir.join("settings.json"))
        .collect()
}

fn ours(hook: &Value) -> bool {
    hook["command"].as_str().is_some_and(|command| {
        command
            .trim()
            .strip_suffix(COMMAND)
            .is_some_and(|rest| rest.is_empty() || rest.ends_with(['/', '\\']))
    })
}

fn holds_ours(group: &Value) -> bool {
    group["hooks"]
        .as_array()
        .is_some_and(|hooks| hooks.iter().any(ours))
}

fn our_group(event: &str) -> Value {
    let hooks = json!([{ "type": "command", "command": COMMAND, "timeout": TIMEOUT }]);
    if event == "PostToolUse" {
        json!({ "matcher": "*", "hooks": hooks })
    } else {
        json!({ "hooks": hooks })
    }
}

fn pad(depth: usize) -> String {
    "  ".repeat(depth)
}

fn key(name: &str) -> String {
    serde_json::to_string(name).unwrap_or_default()
}

fn block(open: char, close: char, lines: &[String], depth: usize) -> String {
    if lines.is_empty() {
        return format!("{open}{close}");
    }
    let inner = pad(depth + 1);
    let body: Vec<String> = lines.iter().map(|line| format!("{inner}{line}")).collect();
    format!("{open}\n{}\n{}{close}", body.join(",\n"), pad(depth))
}

fn object(entries: &[(String, String)], depth: usize) -> String {
    let lines: Vec<String> = entries
        .iter()
        .map(|(name, value)| format!("{}: {value}", key(name)))
        .collect();
    block('{', '}', &lines, depth)
}

fn array(items: &[String], depth: usize) -> String {
    block('[', ']', items, depth)
}

fn at(value: &Value, depth: usize) -> String {
    serde_json::to_string_pretty(value)
        .unwrap_or_default()
        .replace('\n', &format!("\n{}", pad(depth)))
}

fn parse<'a, T: Deserialize<'a>>(text: &'a str, what: &str) -> Result<T, String> {
    serde_json::from_str(text).map_err(|e| format!("{what} is not what Claude Code writes: {e}"))
}

fn event_groups(name: &str, raw: &str, add: bool) -> Result<Option<Vec<String>>, String> {
    let what = format!("hooks.{name}");
    let groups: Vec<Box<RawValue>> = parse(raw, &what)?;
    let values: Vec<Value> = groups
        .iter()
        .map(|group| parse(group.get(), &what))
        .collect::<Result<_, _>>()?;
    let found = values.iter().any(holds_ours);
    if add == found || (add && !EVENTS.contains(&name)) {
        return Ok(None);
    }
    let mut kept = Vec::new();
    for (group, mut value) in groups.iter().zip(values) {
        if !holds_ours(&value) {
            kept.push(group.get().to_owned());
        } else if let Some(hooks) = value["hooks"].as_array_mut() {
            hooks.retain(|hook| !ours(hook));
            if !hooks.is_empty() {
                kept.push(at(&value, 3));
            }
        }
    }
    if add {
        kept.push(at(&our_group(name), 3));
    }
    Ok(Some(kept))
}

fn edit(text: &str, add: bool) -> Result<Option<String>, String> {
    let top: Fields = if text.trim().is_empty() {
        Fields(Vec::new())
    } else {
        parse(text, "the file")?
    };
    let at_hooks = top.0.iter().position(|(name, _)| name == "hooks");
    let mut events: Vec<(String, String)> = match at_hooks {
        Some(i) => parse::<Fields>(top.0[i].1.get(), "hooks")?
            .0
            .into_iter()
            .map(|(name, raw)| (name, raw.get().to_owned()))
            .collect(),
        None => Vec::new(),
    };
    if add {
        for event in EVENTS {
            if !events.iter().any(|(name, _)| name == event) {
                events.push((event.to_owned(), "[]".to_owned()));
            }
        }
    }
    let mut changed = false;
    let mut rendered: Vec<(String, String)> = Vec::new();
    for (name, raw) in events {
        match event_groups(&name, &raw, add)? {
            None => rendered.push((name, raw)),
            Some(groups) => {
                changed = true;
                if !groups.is_empty() {
                    rendered.push((name, array(&groups, 2)));
                }
            }
        }
    }
    if !changed {
        return Ok(None);
    }
    let hooks = (!rendered.is_empty()).then(|| ("hooks".to_owned(), object(&rendered, 1)));
    let mut entries: Vec<(String, String)> = top
        .0
        .iter()
        .map(|(name, raw)| (name.clone(), raw.get().to_owned()))
        .collect();
    match (at_hooks, hooks) {
        (Some(i), Some(hooks)) => entries[i] = hooks,
        (Some(i), None) => {
            entries.remove(i);
        }
        (None, Some(hooks)) => entries.push(hooks),
        (None, None) => {}
    }
    Ok(Some(format!("{}\n", object(&entries, 0))))
}

fn installed(text: &str) -> Result<bool, String> {
    if text.trim().is_empty() {
        return Ok(false);
    }
    let value: Value = parse(text, "the file")?;
    Ok(EVENTS.iter().all(|event| {
        value["hooks"][event]
            .as_array()
            .is_some_and(|groups| groups.iter().any(holds_ours))
    }))
}

fn save(file: &Path, text: &str) -> Result<(), String> {
    let target = fs::canonicalize(file).unwrap_or_else(|_| file.to_path_buf());
    let dir = target.parent().unwrap_or(Path::new("."));
    fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    crate::paths::write_private(&target, text.as_bytes())
}

fn one(file: &Path, change: Option<bool>) -> Result<bool, String> {
    let text = match fs::read_to_string(file) {
        Ok(text) => text,
        Err(e) if e.kind() == ErrorKind::NotFound => String::new(),
        Err(e) => return Err(e.to_string()),
    };
    if let Some(add) = change
        && let Some(new) = edit(&text, add)?
    {
        save(file, &new)?;
        return Ok(add);
    }
    installed(&text)
}

pub fn apply(home: &Path, change: Option<bool>) -> Vec<(PathBuf, Result<bool, String>)> {
    settings_files(home)
        .into_iter()
        .map(|file| {
            let state = one(&file, change);
            (file, state)
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const THEIRS: &str = r#"{
  "model": "opus",
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "guard.py"
          }
        ]
      }
    ],
    "PostToolUse": [
      {
        "matcher": "Edit",
        "hooks": [
          {
            "type": "command",
            "command": "fmt.sh"
          }
        ]
      }
    ]
  },
  "env": {
    "Z": "1",
    "A": "2"
  }
}
"#;

    #[test]
    fn install_adds_once_and_uninstall_gives_back_the_file_byte_for_byte() {
        let added = edit(THEIRS, true).unwrap().unwrap();
        assert!(installed(&added).unwrap());
        assert!(edit(&added, true).unwrap().is_none());
        let value: Value = serde_json::from_str(&added).unwrap();
        assert_eq!(value["hooks"]["PostToolUse"].as_array().unwrap().len(), 2);
        assert_eq!(
            value["hooks"]["PreToolUse"][0]["hooks"][0]["command"],
            "guard.py"
        );
        assert!(added.find("\"Z\"").unwrap() < added.find("\"A\"").unwrap());
        assert!(added.find("\"model\"").unwrap() < added.find("\"hooks\"").unwrap());
        assert_eq!(edit(&added, false).unwrap().unwrap(), THEIRS);
        assert!(edit(THEIRS, false).unwrap().is_none());
    }

    #[test]
    fn an_empty_file_gets_only_the_hook_and_loses_it_again() {
        let added = edit("", true).unwrap().unwrap();
        assert!(installed(&added).unwrap());
        assert_eq!(edit(&added, false).unwrap().unwrap(), "{}\n");
        assert!(edit("[1]", true).is_err());
    }

    #[test]
    fn a_group_shared_with_another_hook_keeps_the_other() {
        let shared = json!({"hooks": {"UserPromptSubmit": [{"hooks": [
            {"type": "command", "command": "other"},
            {"type": "command", "command": "/home/ada/.local/bin/p99 reader hook"}
        ]}]}});
        let text = serde_json::to_string_pretty(&shared).unwrap();
        let back: Value = serde_json::from_str(&edit(&text, false).unwrap().unwrap()).unwrap();
        assert_eq!(
            back["hooks"]["UserPromptSubmit"][0]["hooks"],
            json!([{"type": "command", "command": "other"}])
        );
    }
}
