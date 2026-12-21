use serde_json::json;

use p99::api::moderation::{NewReport, ReportView, checked};
use p99::blocks::{Across, Missed};

use super::{Global, client_for, key_of, named, print_json};
use crate::client::Client;
use crate::config::Config;
use crate::local::Local;
use crate::wire::out;

#[derive(Debug, clap::Args)]
pub struct ReportArgs {
    #[arg(help = "the card, such as BUG-12")]
    pub key: String,
    #[arg(
        long,
        value_name = "id",
        help = "flag this comment of the card, by its id from p99 show --json; without it, the card itself"
    )]
    pub comment: Option<i64>,
    #[arg(
        long,
        value_name = "spam|abuse|other",
        value_parser = ["spam", "abuse", "other"],
        help = "why: spam, abuse (or harassment) or other"
    )]
    pub reason: String,
    #[arg(
        long,
        value_name = "text",
        help = "anything the Owners should know, up to 500 characters"
    )]
    pub note: Option<String>,
}

#[derive(Debug, clap::Args)]
pub struct ReportsArgs {
    #[arg(
        long,
        help = "also the 50 most recent closed ones, after the open ones"
    )]
    pub all: bool,
    #[command(subcommand)]
    pub action: Option<ReportsAction>,
}

#[derive(Debug, clap::Subcommand)]
pub enum ReportsAction {
    #[command(about = "close a flag without changing anything else; Owners only")]
    Dismiss(DismissArgs),
}

#[derive(Debug, clap::Args)]
pub struct DismissArgs {
    #[arg(help = "the flag's id, from p99 reports")]
    pub id: i64,
}

#[derive(Debug, clap::Args)]
pub struct BlockArgs {
    #[arg(help = "their username, such as lena.b")]
    pub username: String,
}

fn spaced(mut report: ReportView, space: &str) -> ReportView {
    report.space = space.to_owned();
    report
}

fn who(person: Option<&p99::api::ReportPerson>) -> String {
    person.map_or_else(
        || "someone".to_owned(),
        |p| match (&p.username, p.name.is_empty()) {
            (Some(u), true) => format!("@{u}"),
            (Some(u), false) => format!("{} (@{u})", p.name),
            (None, _) => p.name.clone(),
        },
    )
}

fn line(report: &ReportView) -> String {
    let what = match (report.comment, &report.excerpt) {
        (Some(id), Some(excerpt)) => format!("comment {id}: \"{excerpt}\""),
        (Some(id), None) => format!("comment {id}"),
        (None, _) => format!("the card: {}", report.title),
    };
    let mut said = format!(
        "{}  {}  {}  {} {what}\n    by {}; flagged by {} at {}",
        report.id,
        report.state,
        report.reason,
        report.key,
        who(report.author.as_ref()),
        who(report.by.as_ref()),
        report.at
    );
    if !report.note.is_empty() {
        said.push_str(&format!("\n    note: {}", report.note));
    }
    said
}

pub fn report(config: &Config, global: &Global, args: &ReportArgs) -> Result<(), String> {
    let report = checked(&NewReport {
        comment: args.comment,
        reason: args.reason.clone(),
        note: args.note.clone(),
    })?;
    let (client, space) = client_for(config, global)?;
    let number = key_of(&args.key, &space)?;
    let done = client.report(&number, &report)?;
    let view = spaced(done.report, &space);
    if global.json {
        return print_json(&json!({"space": space, "report": view, "said": done.said}));
    }
    out!("{}", done.said);
    Ok(())
}

pub fn reports(config: &Config, global: &Global, args: &ReportsArgs) -> Result<(), String> {
    let (client, space) = client_for(config, global)?;
    if let Some(ReportsAction::Dismiss(dismiss)) = &args.action {
        let view = spaced(client.dismiss_report(dismiss.id)?, &space);
        if global.json {
            return print_json(&json!({"space": space, "report": view}));
        }
        out!("Dismissed report {} on {}", view.id, view.key);
        return Ok(());
    }
    let found: Vec<ReportView> = client
        .reports(args.all)?
        .into_iter()
        .map(|r| spaced(r, &space))
        .collect();
    if global.json {
        return print_json(&json!({"space": space, "reports": found}));
    }
    if found.is_empty() {
        out!("No open reports in {space}.");
    }
    for report in &found {
        out!("{}", line(report));
    }
    Ok(())
}

fn mine() -> Vec<String> {
    Local::open()
        .kept_profile()
        .map(|kept| p99::profile::Profile::read(&kept["profile"]).username)
        .into_iter()
        .filter(|u| !u.is_empty())
        .collect()
}

fn said(missed: Missed) -> String {
    match missed {
        Missed::Invalid(why) | Missed::Space(why) => why,
    }
}

fn across(across: &Across) -> serde_json::Value {
    json!({"username": across.username, "name": across.name, "spaces": across.spaces, "at": across.at})
}

pub fn block(config: &Config, global: &Global, args: &BlockArgs, on: bool) -> Result<(), String> {
    let username = p99::blocks::username_of(&args.username, &mine()).map_err(said)?;
    let local = Local::open();
    let took = p99::blocks::set(config, &local, &username, on, named(global), |slug| {
        Client::for_account(config, slug, &global.agent)
    })
    .map_err(said)?;
    if global.json {
        return print_json(&across(&took));
    }
    if on {
        out!(
            "Blocked {} (@{}) in {}; they aren't told",
            took.name,
            took.username,
            took.spaces.join(", ")
        );
    } else {
        out!(
            "Unblocked {} (@{}) in {}",
            took.name,
            took.username,
            took.spaces.join(", ")
        );
    }
    Ok(())
}

pub fn blocked(config: &Config, global: &Global) -> Result<(), String> {
    let local = Local::open();
    let found = p99::blocks::refresh(config, &local, named(global), |slug| {
        Client::for_account(config, slug, &global.agent)
    });
    if global.json {
        let rows: Vec<serde_json::Value> = found.iter().map(across).collect();
        return print_json(&json!({ "blocked": rows }));
    }
    if found.is_empty() {
        out!("You haven't blocked anyone.");
    }
    for one in &found {
        out!(
            "{}  {}  {}  since {}",
            one.username,
            one.name,
            one.spaces.join(", "),
            one.at
        );
    }
    Ok(())
}
