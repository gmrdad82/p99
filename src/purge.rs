use serde_json::{Value, json};

use crate::cli::{Global, client_for, print_json, when};
use crate::config::Config;
use crate::wire::out;

pub const ASK_FIRST: &str =
    "look at p99 hosts purge --dry-run first, then pass --yes to purge for good";
const PATH: &str = "/v1/hosts/purge";

#[derive(Debug, clap::Args)]
#[command(group(clap::ArgGroup::new("how").args(["dry_run", "yes"])))]
pub struct PurgeArgs {
    #[arg(
        long,
        help = "say what the purge would drop and what every card keeps; changes nothing"
    )]
    pub dry_run: bool,
    #[arg(
        long,
        help = "purge for good: drop the site tables, the host columns and their indexes, and rebuild the counts per project"
    )]
    pub yes: bool,
}

pub fn run(config: &Config, global: &Global, args: &PurgeArgs) -> Result<(), String> {
    if !args.dry_run && !args.yes {
        return Err(ASK_FIRST.into());
    }
    let (client, space) = client_for(config, global)?;
    let database = config
        .accounts
        .get(&space)
        .map_or_else(|| "p99".to_owned(), |a| a.database.clone());
    if !args.yes {
        let mut answer: Value = client.json("GET", PATH, None)?;
        if global.json {
            answer["space"] = json!(space);
            answer["database"] = json!(database);
            return print_json(&answer);
        }
        for line in lines(&space, &database, &answer) {
            out!("{line}");
        }
        return Ok(());
    }
    let mut did = Vec::new();
    for _ in 0..MAX_STEPS {
        let mut answer: Value = client.json("POST", PATH, Some(json!({"yes": true})))?;
        if answer["nothing"].is_string() || answer["purged"] == true {
            if let Some(step) = answer["did"].as_str() {
                did.push(json!(step));
                if !global.json {
                    out!("{}", step_line(&answer));
                }
            }
            if global.json {
                answer["space"] = json!(space);
                answer["database"] = json!(database);
                answer["did"] = json!(did);
                return print_json(&answer);
            }
            for line in lines(&space, &database, &answer) {
                out!("{line}");
            }
            return Ok(());
        }
        did.push(answer["did"].clone());
        if !global.json {
            out!("{}", step_line(&answer));
        }
    }
    Err(format!(
        "the purge is still going after {MAX_STEPS} steps; run p99 hosts purge --yes again to carry on"
    ))
}

const MAX_STEPS: usize = 500;

fn step_line(answer: &Value) -> String {
    format!(
        "step {} of {}: {}",
        count(&answer["step"]),
        count(&answer["of"]),
        text(&answer["did"])
    )
}

fn count(value: &Value) -> u64 {
    value.as_u64().unwrap_or(0)
}

fn rows(n: u64, one: &str, many: &str) -> String {
    format!("{n} {}", if n == 1 { one } else { many })
}

fn text(value: &Value) -> &str {
    value.as_str().unwrap_or("")
}

fn list(value: &Value) -> &[Value] {
    value.as_array().map_or(&[], Vec::as_slice)
}

fn table<const N: usize>(rows: Vec<[String; N]>) -> Vec<String> {
    let mut widths = [0; N];
    for row in &rows {
        for (w, cell) in widths.iter_mut().zip(row) {
            *w = (*w).max(cell.chars().count());
        }
    }
    rows.iter()
        .map(|row| {
            let mut line = String::from(" ");
            for (i, cell) in row.iter().enumerate() {
                line.push(' ');
                if i + 1 == N {
                    line.push_str(cell);
                } else {
                    line.push_str(&format!("{cell:<w$} ", w = widths[i]));
                }
            }
            line.trim_end().to_owned()
        })
        .collect()
}

fn untouched(database: &str) -> String {
    format!(
        "Nothing else in this Cloudflare account is touched: only the D1 database `{database}` of this space."
    )
}

pub fn lines(space: &str, database: &str, answer: &Value) -> Vec<String> {
    let mut out = Vec::new();
    if let Some(nothing) = answer["nothing"].as_str() {
        out.push(format!("{space}: {nothing}"));
        let last = &answer["last"];
        if last.is_object() {
            let by = text(&last["by"]);
            out.push(format!(
                "purged {}{}; {} moved into their projects",
                when(text(&last["at"])),
                if by.is_empty() {
                    String::new()
                } else {
                    format!(" by {by}")
                },
                rows(count(&last["moved"]), "card", "cards")
            ));
        }
        return out;
    }
    if answer["purged"] == true {
        out.push(format!(
            "Purged the sites of the space {space} in {}; {} moved into their projects.",
            rows(count(&answer["step"]), "step", "steps"),
            rows(count(&answer["moved"]), "card", "cards")
        ));
        out.push(untouched(database));
        return out;
    }
    out.push(format!(
        "Purge the sites of the space {space}: a dry run, nothing changes."
    ));
    let started = &answer["started"];
    if started.is_object() {
        let by = text(&started["by"]);
        out.push(format!(
            "A purge started {}{} has done {}; --yes carries on from there.",
            when(text(&started["at"])),
            if by.is_empty() {
                String::new()
            } else {
                format!(" by {by}")
            },
            rows(count(&started["steps_done"]), "step", "steps")
        ));
    }
    let rebuilt: Vec<&str> = list(&answer["rebuilt"]).iter().map(text).collect();
    let tables = list(&answer["tables"]);
    if !tables.is_empty() {
        out.push(String::new());
        out.push("Tables to drop".to_owned());
        out.extend(table(
            tables
                .iter()
                .map(|t| {
                    [
                        text(&t["name"]).to_owned(),
                        rows(count(&t["rows"]), "row", "rows"),
                    ]
                })
                .collect(),
        ));
    }
    let columns = list(&answer["columns"]);
    if !columns.is_empty() {
        out.push(String::new());
        out.push("Columns to drop".to_owned());
        out.extend(table(
            columns
                .iter()
                .map(|c| {
                    let name = text(&c["table"]);
                    let filled = format!("{} filled", rows(count(&c["filled"]), "row", "rows"));
                    [
                        format!("{name}.{}", text(&c["column"])),
                        if rebuilt.contains(&name) {
                            format!("{filled}; the table is rebuilt per project")
                        } else {
                            filled
                        },
                    ]
                })
                .collect(),
        ));
    }
    let indexes: Vec<&str> = list(&answer["indexes"]).iter().map(text).collect();
    if !indexes.is_empty() {
        out.push(format!(
            "Indexes to drop: {} (items_label and boards_owner come back without the site)",
            indexes.join(", ")
        ));
    }
    let hosts = list(&answer["hosts"]);
    if !hosts.is_empty() {
        out.push(String::new());
        out.push("Sites".to_owned());
        out.extend(table(hosts.iter().map(site_row).collect()));
        out.push(String::new());
        let lost: Vec<String> = hosts.iter().filter_map(lost_line).collect();
        if lost.is_empty() {
            out.push(
                "Not carried over: nothing; every hook and GitHub link is on its project."
                    .to_owned(),
            );
        } else {
            out.push("Not carried over".to_owned());
            out.extend(lost.into_iter().map(|l| format!("  {l}")));
        }
    }
    let cards = &answer["cards"];
    if cards.is_object() {
        out.push(String::new());
        out.push(format!(
            "Cards: {} in all, {} on a page, {} without a project; {}, {} of them screenshots.",
            count(&cards["total"]),
            count(&cards["with_page"]),
            count(&cards["without_project"]),
            rows(count(&cards["attachments"]), "attachment", "attachments"),
            count(&cards["screenshots"])
        ));
    }
    let keeps = list(&answer["keeps"]);
    if !keeps.is_empty() {
        out.push("Every card keeps:".to_owned());
        for keep in keeps {
            out.push(format!("  - {}", text(keep)));
        }
    }
    out.push(String::new());
    let steps = count(&answer["steps"]);
    out.push(format!(
        "The purge runs in {}, each one short request: p99 hosts purge --space {space} --yes runs them all, and run again it carries on where it stopped.",
        rows(steps, "step", "steps")
    ));
    out.push(untouched(database));
    out
}

fn site_row(host: &Value) -> [String; 3] {
    let place = match host["project"].as_str() {
        Some(project) => format!("project {project}"),
        None => "no project".to_owned(),
    };
    let mut what = vec![
        rows(count(&host["cards"]), "card", "cards"),
        rows(count(&host["attachments"]), "attachment", "attachments"),
    ];
    let shots = count(&host["screenshots"]);
    if shots > 0 {
        what.push(rows(shots, "screenshot", "screenshots"));
    }
    let unplaced = count(&host["without_project"]);
    let mut said = what.join(", ");
    if unplaced > 0 && host["project"].is_null() {
        said.push_str(&format!(
            "; {} without a project",
            if unplaced == 1 {
                "the card stays".to_owned()
            } else {
                format!("the {unplaced} cards stay")
            }
        ));
    }
    [text(&host["host"]).to_owned(), place, said]
}

fn lost_line(host: &Value) -> Option<String> {
    let hooks = count(&host["hooks_lost"]);
    let github = host["github_lost"].as_str();
    if hooks == 0 && github.is_none() {
        return None;
    }
    let mut what = Vec::new();
    if hooks > 0 {
        what.push(rows(hooks, "hook", "hooks"));
    }
    if let Some(repo) = github {
        what.push(format!("the GitHub link {repo}"));
    }
    let why = if host["project"].is_null() {
        "the site has no project".to_owned()
    } else {
        format!("{} already has its own", text(&host["project"]))
    };
    Some(format!(
        "{}: {} ({why})",
        text(&host["host"]),
        what.join(" and ")
    ))
}
