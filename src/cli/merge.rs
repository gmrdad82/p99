use super::{Global, client_for, key_of, print_json};
use crate::config::Config;
use crate::wire::{Merged, out};

#[derive(Debug, clap::Args)]
pub struct MergeArgs {
    #[arg(
        required = true,
        value_name = "KEYS",
        help = "the cards that repeat it, such as BUG-14 BUG-15"
    )]
    pub items: Vec<String>,
    #[arg(long, value_name = "KEY", help = "the card they fold into")]
    pub into: String,
}

pub fn merge(config: &Config, global: &Global, args: &MergeArgs) -> Result<(), String> {
    let (client, space) = client_for(config, global)?;
    let into = key_of(&args.into, &space)?;
    let items = args
        .items
        .iter()
        .map(|k| key_of(k, &space))
        .collect::<Result<Vec<_>, _>>()?;
    let done = client.merge(&items, &into)?;
    if global.json {
        return print_json(&done);
    }
    if !done.merged.is_empty() {
        out!("{} merged into {}", done.merged.join(", "), done.into);
    }
    if !done.unchanged.is_empty() {
        out!("{} already in {}", done.unchanged.join(", "), done.into);
    }
    Ok(())
}

pub fn merged_lines(merged: &[Merged]) -> Vec<String> {
    merged
        .iter()
        .map(|m| {
            let name = [&m.reporter["name"], &m.reporter["username"]]
                .into_iter()
                .filter_map(serde_json::Value::as_str)
                .find(|s| !s.trim().is_empty())
                .unwrap_or("someone");
            format!("  {}  {}  ({name})", m.key, m.title)
        })
        .collect()
}
