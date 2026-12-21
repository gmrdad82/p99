use std::io::{self, IsTerminal};

use serde_json::json;

use super::{Global, client_for, print_json};
use crate::config::Config;
use crate::profiles::STORE;
use crate::wire::{BACKUPS_LINE, Backup, out};

const STORE_LINE: &str = "The profile store's backups: one a day, keeping the last 14";

pub const RESTORE_HELP: &str = "Puts the space back as it was at one of its daily backups (p99 backups lists them). \
Its cards, comments, events, lanes, projects, hosts, codes, people, hooks and settings are replaced by the backup's rows, \
so everything changed since that backup is lost. Card keys used since are never handed out again. \
Files are not part of it: screenshots and attachments stay in R2 as they are, so the files of a card deleted since the backup are gone for good. \
Sign-ins on the P99 page stay for the codes the backup holds. \
Backups pause while it runs; if it stops half-way, run it again with the same date. \
It needs the space's key, so it runs where p99 setup ran. It shows what it will do and asks for the space's slug typed back; --yes skips that. \
With --store it restores the shared profile store instead (names, usernames, pictures, seats and preferences), through the space that holds it, and asks for p99-profiles typed back.";

#[derive(Debug, clap::Args)]
pub struct BackupsArgs {
    #[arg(
        long,
        help = "list the shared profile store's backups instead, through the space that holds it"
    )]
    pub store: bool,
}

#[derive(Debug, clap::Args)]
pub struct RestoreArgs {
    #[arg(
        long,
        value_name = "YYYY-MM-DD",
        help = "the date of the backup to bring back; p99 backups lists them"
    )]
    pub date: String,
    #[arg(
        long,
        help = "restore without asking, for scripts and agents; there is no undo"
    )]
    pub yes: bool,
    #[arg(
        long,
        help = "restore the shared profile store instead, through the space that holds it"
    )]
    pub store: bool,
}

fn size(bytes: u64) -> String {
    const KB: f64 = 1024.0;
    let b = bytes as f64;
    if b < KB {
        format!("{bytes} B")
    } else if b < KB * KB {
        format!("{:.1} KB", b / KB)
    } else if b < KB * KB * KB {
        format!("{:.1} MB", b / (KB * KB))
    } else {
        format!("{:.1} GB", b / (KB * KB * KB))
    }
}

fn row(b: &Backup) -> String {
    format!(
        "{}  {:<7}  {:>9}  {} rows",
        b.date,
        if b.done { "done" } else { "partial" },
        size(b.bytes),
        b.rows
    )
}

pub fn backups(config: &Config, global: &Global, args: &BackupsArgs) -> Result<(), String> {
    let (client, _) = client_for(config, global)?;
    let view = client.backups(args.store)?;
    if global.json {
        return print_json(&view);
    }
    out!("{}", if args.store { STORE_LINE } else { BACKUPS_LINE });
    if view.backups.is_empty() {
        out!("No backup yet: the first is taken within 15 minutes, then one a day after 03:00 UTC");
    }
    for b in &view.backups {
        out!("{}", row(b));
    }
    if let Some(r) = &view.restoring {
        out!(
            "A restore of {} stopped half-way: run p99 restore{} --date {} again to finish it",
            r.date,
            if args.store { " --store" } else { "" },
            r.date
        );
    }
    Ok(())
}

fn valid_date(raw: &str) -> bool {
    let b = raw.as_bytes();
    b.len() == 10
        && b[4] == b'-'
        && b[7] == b'-'
        && b.iter()
            .enumerate()
            .all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit())
}

fn typed_back(space: &str, b: &Backup, store: bool) -> Result<bool, String> {
    let finished = b
        .finished_at
        .as_deref()
        .map(super::when)
        .unwrap_or_default();
    let said = if store {
        format!(
            "Restore the profile store to its backup of {} (finished {finished} UTC, {} rows):\n  - every person's name, username, picture, space seats and preferences go back to how they were then, in every space;\n  - everything changed since is lost;\n  - pictures stay in R2 as they are, so one changed since may show none;\n  - its backups pause until it finishes.",
            b.date, b.rows
        )
    } else {
        format!(
            "Restore the space {space} to its backup of {} (finished {finished} UTC, {} rows):\n  - its cards, comments, lanes, projects, hosts, codes, people and settings go back to how they were then;\n  - everything changed since is lost, and keys used since are never handed out again;\n  - files stay in R2 as they are, so those of cards deleted since are gone for good;\n  - backups pause until it finishes.",
            b.date, b.rows
        )
    };
    let line = super::confirm(
        &mut io::stdin().lock(),
        &mut io::stderr(),
        &said,
        &format!("Type {space} to restore it"),
    )?;
    Ok(line == space)
}

pub fn restore(config: &Config, global: &Global, args: &RestoreArgs) -> Result<(), String> {
    let date = args.date.trim();
    if !valid_date(date) {
        return Err(format!("--date takes YYYY-MM-DD, not {date}"));
    }
    let (client, slug) = client_for(config, global)?;
    let store = args.store;
    let space = if store { STORE.to_owned() } else { slug };
    let what = if store {
        "the profile store".to_owned()
    } else {
        space.clone()
    };
    let flag = if store { " --store" } else { "" };
    if client.in_session() {
        return Err(
            "restoring a backup needs the space's key: run p99 restore where p99 setup ran".into(),
        );
    }
    let held = client.backups(store)?;
    let Some(backup) = held.done(date).cloned() else {
        let dates: Vec<&str> = held
            .backups
            .iter()
            .filter(|b| b.done)
            .map(|b| b.date.as_str())
            .collect();
        return Err(if dates.is_empty() {
            format!("there is no finished backup of {date}, and none yet in {what}")
        } else {
            format!(
                "there is no finished backup of {date}; {what} holds {}",
                dates.join(", ")
            )
        });
    };
    if !args.yes {
        if !io::stdin().is_terminal() {
            return Err(format!(
                "restoring {what} needs --yes when no one is at a terminal to type {} back",
                if store { STORE } else { "the space" }
            ));
        }
        if !typed_back(&space, &backup, store)? {
            return Err(format!(
                "{what} is kept as it is: the {} typed back didn't match",
                if store { "name" } else { "slug" }
            ));
        }
    }
    let mut last: Option<(u64, u64)> = None;
    let step = loop {
        let step = client.restore_step(date, store)?;
        if step.done {
            break step;
        }
        let moved = (step.table, step.rows.values().sum::<u64>());
        if last == Some(moved) {
            return Err(format!(
                "the restore of {what} stopped moving; run p99 restore{flag} --date {date} again to finish it"
            ));
        }
        last = Some(moved);
        if !global.json {
            eprintln!(
                "{}: restoring {what}: {} of {} tables",
                crate::NAME,
                step.table,
                step.tables
            );
        }
    };
    let total: u64 = step.rows.values().sum();
    if global.json {
        let mut answer = json!({
            "date": date,
            "rows": step.rows,
            "total": total,
        });
        answer[if store { "store" } else { "space" }] = json!(space);
        return print_json(&answer);
    }
    out!(
        "{what} is back to its backup of {date}: {total} rows in {} tables",
        step.rows.len()
    );
    out!(
        "{} stay in R2 as they are; everything changed since {date} is gone",
        if store { "Pictures" } else { "Files" }
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_date_is_ten_characters_of_digits_and_two_dashes() {
        assert!(valid_date("2026-12-04"));
        for bad in ["2026-1-04", "2026/12/04", "20261204", "2026-12-0x", ""] {
            assert!(!valid_date(bad), "{bad}");
        }
    }

    #[test]
    fn sizes_read_in_the_nearest_unit() {
        assert_eq!(size(512), "512 B");
        assert_eq!(size(1536), "1.5 KB");
        assert_eq!(size(3 * 1024 * 1024), "3.0 MB");
    }
}
