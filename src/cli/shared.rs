use super::{Global, client_for, print_json, when};
use crate::config::Config;
use crate::wire::{Happened, out};

pub const PERSON_OPENS: &str =
    "only a person opens the shared board's connections again; run it without --agent";

pub const HELP: &str = "Shows whether the shared board is shut, how many sign-ins it holds, and its record: sign-ins, linked spaces and connections made and ended, for the last 90 days, with no card text and no e-mail. \
p99 shared shut stops every banner it relays, every phone registration and every connector to Claude or ChatGPT at once, with no deploy; the board, signing in and the apps go on working. \
p99 shared open starts them again; a linked space sends banners again within an hour. \
It needs the key of the space that holds the shared profile store, so it runs where p99 setup ran.";

#[derive(Debug, clap::Args)]
pub struct Args {
    #[command(subcommand)]
    pub action: Option<Action>,
    #[arg(
        long,
        value_name = "e-mail",
        help = "show only what is on record for this person"
    )]
    pub email: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, clap::Subcommand)]
pub enum Action {
    #[command(about = "stop relayed banners and every connector at once, with no deploy")]
    Shut,
    #[command(about = "start them again")]
    Open,
}

fn said(kind: &str) -> &str {
    match kind {
        "signed_in" => "signed in",
        "signed_out" => "signed out",
        "sign_in_ended" => "sign-in ended",
        "space_linked" => "space linked",
        "space_unlinked" => "space unlinked",
        "space_lapsed" => "space silent too long, unlinked",
        "connection_made" => "connection made",
        "connection_ended" => "connection ended",
        "shut" => "shut",
        "opened" => "opened again",
        "restored" => "store restored from its backup",
        other => other,
    }
}

fn line(h: &Happened) -> String {
    let mut text = format!("{}  {}", when(&h.at), said(&h.kind));
    if let Some(what) = &h.what {
        text.push_str(&format!("  {what}"));
    }
    if let Some(who) = &h.who {
        text.push_str(&format!("  person {who}"));
    }
    text
}

pub fn run(config: &Config, global: &Global, args: &Args) -> Result<(), String> {
    if args.action == Some(Action::Open) && global.agent.is_some() {
        return Err(PERSON_OPENS.to_owned());
    }
    let (client, _) = client_for(config, global)?;
    if client.in_session() {
        return Err(
            "the shared board's switch and record need the space's key: run p99 shared where p99 setup ran"
                .into(),
        );
    }
    let view = client.shared(
        args.action.map(|a| a == Action::Shut),
        args.email.as_deref(),
    )?;
    if global.json {
        return print_json(&view);
    }
    match (view.shut, &view.since) {
        (true, Some(since)) => out!(
            "Shut since {} UTC: no banner is relayed and no connector answers; p99 shared open starts them again",
            when(since)
        ),
        (true, None) => out!("Shut: no banner is relayed and no connector answers"),
        (false, _) => out!("Open: banners are relayed and connectors answer"),
    }
    out!("Sign-ins held now: {}", view.sign_ins);
    if args.action.is_some() {
        return Ok(());
    }
    if view.record.is_empty() {
        out!("Nothing is on record in the last 90 days");
        return Ok(());
    }
    out!("On record, newest first, in UTC:");
    for h in &view.record {
        out!("{}", line(h));
    }
    Ok(())
}
