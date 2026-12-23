use serde::Deserialize;
use std::sync::LazyLock;

pub const TABLE: &str = include_str!("../agents.json");
const PART: char = '·';

#[derive(Debug, Deserialize)]
pub struct Agent {
    pub id: String,
    pub sign: String,
    pub words: Vec<(String, String)>,
    #[serde(default)]
    pub env: Vec<String>,
    #[serde(default)]
    pub detected: Option<String>,
}

#[derive(Debug, PartialEq, Eq)]
pub struct Known {
    pub id: &'static str,
    pub name: &'static str,
    pub rest: Option<String>,
    pub said: String,
}

static AGENTS: LazyLock<Vec<Agent>> =
    LazyLock::new(|| serde_json::from_str(TABLE).expect("core/agents.json is the table of agents"));

impl Agent {
    fn name_of(&self, word: &str) -> Option<&str> {
        self.words
            .iter()
            .find(|(w, _)| w == word)
            .map(|(_, name)| name.as_str())
    }
}

pub fn known(via: Option<&str>) -> Known {
    let label = via.unwrap_or_default().trim();
    let parts: Vec<(&str, String)> = label
        .split(PART)
        .map(str::trim)
        .filter(|p| !p.is_empty())
        .map(|p| (p, p.to_lowercase()))
        .collect();
    let first = &AGENTS[0];
    let found = parts
        .iter()
        .find_map(|(_, word)| AGENTS.iter().find(|a| a.name_of(word).is_some()))
        .unwrap_or(first);
    let filled = |text: String| (!text.is_empty()).then_some(text);
    if found.id == first.id {
        return Known {
            id: &found.id,
            name: &found.words[0].1,
            rest: filled(label.to_owned()),
            said: found.sign.clone(),
        };
    }
    let name = found
        .words
        .iter()
        .find(|(word, _)| parts.iter().any(|(_, p)| p == word))
        .map_or(found.words[0].1.as_str(), |(_, name)| name);
    let rest: Vec<&str> = parts
        .iter()
        .filter(|(_, word)| found.name_of(word).is_none())
        .map(|(part, _)| *part)
        .collect();
    Known {
        id: &found.id,
        name,
        rest: filled(rest.join("·")),
        said: format!("{} {name}", found.sign),
    }
}

pub fn detected(set: impl Fn(&str) -> bool) -> Option<String> {
    AGENTS
        .iter()
        .find(|a| a.env.iter().any(|name| set(name)))
        .and_then(|a| a.detected.clone())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_label_names_its_agent_as_the_shared_cases_say() {
        let cases: Vec<(Option<String>, String, String, String)> =
            serde_json::from_str(include_str!("../tests/fixtures/agents-cases.json")).unwrap();
        for (via, id, name, rest) in cases {
            let got = known(via.as_deref());
            assert_eq!(
                (got.id, got.name, got.rest.unwrap_or_default()),
                (id.as_str(), name.as_str(), rest),
                "{via:?}"
            );
        }
        assert_eq!(known(Some("runner")).said, "✻");
        assert_eq!(known(Some("astra·cards")).said, "⬡ Astra");
    }

    #[test]
    fn codex_is_found_by_the_ids_it_gives_its_commands_and_claude_needs_no_label() {
        assert_eq!(detected(|_| false), None);
        assert_eq!(detected(|v| v == "CLAUDECODE"), None);
        assert_eq!(detected(|v| v == "CODEX_HOME"), None);
        for name in ["CODEX_THREAD_ID", "CODEX_SESSION_ID"] {
            assert_eq!(detected(|v| v == name).as_deref(), Some("codex"));
        }
    }
}
