use serde::{Deserialize, Serialize};

pub const TABLE: &str = include_str!("../keys.json");

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Table {
    pub groups: Vec<String>,
    pub keys: Vec<Key>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Key {
    pub id: String,
    pub group: String,
    pub on: String,
    pub caps: Vec<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub join: Option<String>,
    pub says: String,
    #[serde(rename = "match")]
    pub matches: Vec<serde_json::Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub by: Option<String>,
}

pub fn table() -> Table {
    serde_json::from_str(TABLE).expect("core/keys.json is the app's key table")
}

impl Key {
    pub fn keys(&self) -> String {
        let join = match self.join.as_deref() {
            Some("–") => "–".to_owned(),
            Some(word) => format!(" {word} "),
            None => "  ".to_owned(),
        };
        self.caps
            .iter()
            .map(|combo| combo.join(" "))
            .collect::<Vec<_>>()
            .join(&join)
    }

    pub fn screen(&self) -> &str {
        match self.on.as_str() {
            "always" | "anywhere" | "chord" => "anywhere",
            other => other,
        }
    }
}

pub fn lines() -> String {
    let table = table();
    let wide = table
        .keys
        .iter()
        .map(|k| k.keys().chars().count())
        .max()
        .unwrap_or(0);
    let mut out = Vec::new();
    for group in &table.groups {
        out.push(group.clone());
        for key in table.keys.iter().filter(|k| &k.group == group) {
            let caps = key.keys();
            let pad = wide - caps.chars().count();
            let screen = match key.screen() {
                "anywhere" => String::new(),
                other => format!("  ({other})"),
            };
            out.push(format!("  {caps}{}  {}{screen}", " ".repeat(pad), key.says));
        }
        out.push(String::new());
    }
    out.pop();
    out.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_table_reads_and_every_key_sits_in_a_group_once() {
        let table = table();
        let mut ids: Vec<&str> = table.keys.iter().map(|k| k.id.as_str()).collect();
        let n = ids.len();
        ids.sort();
        ids.dedup();
        assert_eq!(ids.len(), n);
        for key in &table.keys {
            assert!(table.groups.contains(&key.group), "{}", key.id);
            assert!(
                ["always", "anywhere", "chord", "board", "card", "waiting"]
                    .contains(&key.on.as_str()),
                "{}",
                key.id
            );
            assert!(
                !key.says.contains("check") && !key.says.contains("cross"),
                "{}",
                key.id
            );
            assert!(key.by.is_some() || !key.matches.is_empty(), "{}", key.id);
        }
        assert!(table.keys.iter().any(|k| k.id == "keys" && k.keys() == "?"));
        assert!(lines().contains("Shift X"));
    }
}
