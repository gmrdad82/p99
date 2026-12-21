use super::{Global, client_for, every_key, key_of, print_json};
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
    #[arg(
        long,
        value_name = "KEY",
        required_unless_present = "off",
        help = "the card they fold into"
    )]
    pub into: Option<String>,
    #[arg(
        long,
        conflicts_with = "into",
        help = "take the cards out of the card they were folded into, as the web's Not a duplicate; a card closed as a duplicate goes back to a lane first"
    )]
    pub off: bool,
}

pub fn merge(config: &Config, global: &Global, args: &MergeArgs) -> Result<(), String> {
    let (client, space) = client_for(config, global)?;
    let Some(into) = &args.into else {
        every_key(&args.items, &space)?;
        return crate::boards::each(global, &args.items, |raw| {
            let issue = client
                .unmerge(&key_of(raw, &space)?)
                .map_err(|why| crate::wire::unmerge_refusal(raw.trim(), why))?;
            let line = format!("{} is no longer a duplicate", issue.key);
            Ok(Some(crate::boards::Said::of(&issue, line)?))
        });
    };
    let into = key_of(into, &space)?;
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
