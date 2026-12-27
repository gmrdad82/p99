mod backups;
pub(crate) mod card;
pub(crate) mod codes;
mod delete;
pub(crate) mod demo;
mod merge;
pub(crate) mod offline;
mod react;
mod shared;
mod space_delete;
mod space_link;
mod waiting;

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::process::Command as Process;
use std::thread;

use serde_json::{Value, json};

use crate::client::Client;
use crate::config::{Config, WHOLE};
use crate::local::{Draft, Pending};
use crate::local_media::Cure;
use crate::trailers;
use crate::wire::{
    Announced, Build, BuildItem, Change, Code, Grant, Issue, KINDS, ListQuery, NewCode, Summary,
    Thread, out,
};

#[derive(Debug, Default, clap::Args)]
pub struct Global {
    #[arg(long, global = true, help = "answer in JSON, for agents and scripts")]
    pub json: bool,
    #[arg(
        long = "space",
        global = true,
        value_name = "slug",
        num_args = 0..=1,
        default_missing_value = WHOLE,
        help = "the space to use, when the config has several; p99 invite and p99 invites set read it alone as the whole space"
    )]
    pub account: Option<String>,
    #[arg(
        long,
        global = true,
        value_name = "label",
        num_args = 0..=1,
        require_equals = true,
        help = "act as an agent of the configured person, shown as their name marked with that agent's own mark: the Claude spark ✻, or ⬡ Codex, which is found by itself; --agent=<label> says which (or P99_AGENT=<label>)"
    )]
    pub agent: Option<Option<String>>,
    #[arg(
        long,
        global = true,
        help = "use P99's sample data: two spaces of cards, people and comments, with no account, config or network; writes last for that one run"
    )]
    pub demo: bool,
}

#[derive(Debug, clap::Subcommand)]
pub enum Command {
    #[command(about = "list the spaces the config holds: slug, name, Worker and projects")]
    Spaces(SpacesArgs),
    #[command(
        hide = true,
        subcommand_required = true,
        arg_required_else_help = false
    )]
    Hosts(HostsArgs),
    #[command(about = "mint a personal code for a person on a whole space or some of its projects")]
    Invite(InviteArgs),
    #[command(
        about = "list the personal codes with what each grants; change a grant, add an authenticator or delete a revoked one",
        visible_alias = "codes"
    )]
    Invites(InvitesArgs),
    #[command(about = "revoke a personal code")]
    Revoke(RevokeArgs),
    #[command(
        about = "give a person a new code in place of their current one, which stops working; mails the new link"
    )]
    Relink(crate::links::RelinkArgs),
    #[command(about = "open your own P99 link in the browser, from the code your config keeps")]
    Link(crate::links::LinkArgs),
    #[command(
        about = "list the people of each space, each with its space, or with --space of that one; rename moves a person's cards, comments, events and codes to another e-mail"
    )]
    People(PeopleArgs),
    #[command(
        about = "list cards, newest first; filter by project, kind, label, words, page or source"
    )]
    List(ListArgs),
    #[command(about = "show a card with its comments, files, events and landings")]
    Show(ShowArgs),
    #[command(about = "list cards in lane order, or the ones waiting on you")]
    Cards(card::CardsArgs),
    #[command(
        about = "file, show, comment on, move, close or link one card",
        subcommand_required = true,
        arg_required_else_help = false
    )]
    Card(card::CardArgs),
    #[command(
        about = "list the space's projects with their counts; add, rename or remove one",
        subcommand_required = false,
        arg_required_else_help = false
    )]
    Projects(ProjectsArgs),
    #[command(about = "print the one board: its six lanes and their cards")]
    Board(crate::boards::BoardArgs),
    #[command(
        about = "refresh P99's local copy of each space and send the writes waiting for it; --space syncs one"
    )]
    Sync(SyncArgs),
    #[command(
        about = "list the writes waiting for a space to answer, or drop one",
        subcommand_required = false,
        arg_required_else_help = false
    )]
    Queue(offline::QueueArgs),
    #[command(about = "assign a card to someone, or to no one")]
    Assign(AssignArgs),
    #[command(
        about = "react to a comment with one of 👍 👎 👀 ✅ 🎉 instead of writing thanks or ok; --off takes it back"
    )]
    React(react::ReactArgs),
    #[command(
        about = "take a card off your waiting list without telling anyone, when it needs nothing from you (a mention, reply, ask, Validating or due card); --off takes it back"
    )]
    Dismiss(waiting::DismissArgs),
    #[command(
        about = "pin a card at the top of your waiting list until you unpin it, without telling anyone; --off unpins it"
    )]
    Pin(waiting::PinArgs),
    #[command(
        about = "set a card's mark to check or cross, or clear it with none; Editors and Owners"
    )]
    Mark(MarkArgs),
    #[command(
        about = "change a card's title or details; the history keeps the old and new text, and no one is mailed"
    )]
    Edit(EditArgs),
    #[command(about = "download an attachment")]
    Download(DownloadArgs),
    #[command(
        about = "open an HTML or PDF attachment in the browser's sealed viewer, through a link to that one file"
    )]
    View(ViewArgs),
    #[command(about = "tell P99 which cards this checkout's commits fixed or referred to")]
    Announce(AnnounceArgs),
    #[command(about = "bring cards over from another tracker, keeping their keys and numbers")]
    Import(crate::import::ImportArgs),
    #[command(
        about = "post a project's new cards, comments, status changes and shipped fixes to Slack or Discord"
    )]
    Hooks(crate::hooks::HooksArgs),
    #[command(
        about = "link a project to a GitHub repository, and open GitHub issues for cards",
        subcommand_required = true,
        arg_required_else_help = false
    )]
    Github(crate::github::GithubArgs),
    #[command(about = "list the lanes, the one board's columns; rename one")]
    Labels(crate::boards::LabelsArgs),
    #[command(
        about = "fold duplicates into one card; the people who filed them follow it and get its updates"
    )]
    Merge(merge::MergeArgs),
    #[command(
        about = "delete a card for good, with its comments, notes, events and files; asks for the key typed back"
    )]
    Delete(delete::DeleteArgs),
    #[command(
        about = "list the space's daily backups, the last 7 kept; Owners of the whole space only"
    )]
    Backups(backups::BackupsArgs),
    #[command(
        about = "put the space back as it was at one of its backups; asks for the space typed back",
        long_about = backups::RESTORE_HELP
    )]
    Restore(backups::RestoreArgs),
    #[command(
        about = "the shared board's record and its off switch, from the space that holds it: shut stops relayed banners and connectors at once, open starts them again",
        long_about = shared::HELP,
        arg_required_else_help = false
    )]
    Shared(shared::Args),
}

#[derive(Debug, clap::Args)]
pub struct SyncArgs {
    #[arg(long, hide = true)]
    pub serve: bool,
    #[arg(long, hide = true, requires = "serve")]
    pub stay: bool,
    #[command(subcommand)]
    pub service: Option<crate::service::SyncAction>,
}

#[derive(Debug, clap::Args)]
pub struct WatchArgs {
    #[arg(long, value_name = "name", help = "only this project's cards")]
    pub project: Option<String>,
}

#[derive(Debug, clap::Args)]
pub struct PeopleArgs {
    #[command(subcommand)]
    pub action: Option<PeopleAction>,
}

#[derive(Debug, clap::Subcommand)]
pub enum PeopleAction {
    #[command(
        about = "move everything filed, said or held under one e-mail to another, on the whole space"
    )]
    Rename {
        #[arg(help = "the e-mail the cards are under now")]
        from: String,
        #[arg(help = "the e-mail they move to")]
        to: String,
    },
    #[command(
        about = "a person's uploaded picture, as the window shows it: fetched once per version, then from the cache"
    )]
    Picture {
        #[arg(help = "their username, with or without @")]
        username: String,
        #[arg(long, help = "also write the picture to this file")]
        out: Option<PathBuf>,
    },
}

#[derive(Debug, clap::Args)]
pub struct ProjectsArgs {
    #[command(subcommand)]
    pub action: Option<ProjectsAction>,
}

#[derive(Debug, clap::Args)]
pub struct IconArgs {
    #[arg(
        required_unless_present = "remove",
        conflicts_with = "remove",
        help = "a square PNG, JPEG or WebP of at most 256 KB; 256×256 is plenty"
    )]
    pub file: Option<PathBuf>,
    #[arg(long, help = "remove the icon")]
    pub remove: bool,
}

#[derive(Debug, clap::Subcommand)]
pub enum ProjectsAction {
    #[command(
        about = "create a project in the space; an Owner or an Editor whose code reaches the whole space, never a Viewer"
    )]
    Add {
        #[arg(help = "the project's name, 1 to 40 characters, unique in the space without case")]
        name: String,
    },
    #[command(about = "rename a project; its cards stay with it; Owners only")]
    Rename {
        #[arg(help = "the project's name now")]
        old: String,
        #[arg(help = "its new name")]
        new: String,
    },
    #[command(
        about = "archive a project: it leaves the board's project row for the Archived chip, and its cards leave the board and search until it is picked; Owners only"
    )]
    Archive {
        #[arg(help = "the project's name")]
        name: String,
    },
    #[command(about = "bring an archived project back to the board; Owners only")]
    Unarchive {
        #[arg(help = "the project's name")]
        name: String,
    },
    #[command(
        about = "set a project's icon, shown in a circle beside its name; --remove brings its coloured dot back; Owners only"
    )]
    Icon {
        #[arg(help = "the project's name")]
        name: String,
        #[command(flatten)]
        picture: IconArgs,
    },
    #[command(
        about = "remove an empty project; Owners of the whole space only, and refused while it holds cards"
    )]
    Remove {
        #[arg(help = "the project's name")]
        name: String,
    },
    #[command(
        about = "put the projects in your own order, remembered for you in the window, the board page and here; one you leave out follows the ones you name"
    )]
    Order {
        #[arg(
            required_unless_present = "reset",
            conflicts_with = "reset",
            help = "the projects, first to last"
        )]
        names: Vec<String>,
        #[arg(long, help = "forget your order: the space's own, by name")]
        reset: bool,
    },
}

#[derive(Debug, clap::Args)]
pub struct HostsArgs {
    #[command(subcommand)]
    pub action: HostsAction,
}

#[derive(Debug, clap::Subcommand)]
pub enum HostsAction {
    #[command(
        about = "drop the old site tables and host columns; every card keeps its project, page address and files"
    )]
    Purge(crate::purge::PurgeArgs),
}

#[derive(Debug, clap::Args)]
pub struct InviteArgs {
    #[arg(
        long,
        value_name = "name",
        help = "grant this project; repeat it for several (--space alone grants the whole space)"
    )]
    pub project: Vec<String>,
    #[arg(long, help = "the person's name, as P99 shows it")]
    pub name: String,
    #[arg(long, help = "the person's e-mail, which ties their cards to them")]
    pub email: String,
    #[arg(
        long,
        value_enum,
        conflicts_with = "owner",
        help = "what the person may do on the projects the code grants: owner (everything, and manages people), editor (files, edits, moves, assigns, comments, closes; the default) or viewer (sees every card and comments)"
    )]
    pub role: Option<crate::one_board::Role>,
    #[arg(long, help = "the same as --role owner")]
    pub owner: bool,
    #[arg(
        long,
        help = "also ask for a 6-digit code from an authenticator app the first time each browser uses the link"
    )]
    pub totp: bool,
    #[arg(long, help = "print the link here instead of mailing it")]
    pub no_mail: bool,
    #[arg(
        long,
        conflicts_with = "no_mail",
        help = "when you invite yourself, also mail you the link; it is printed here either way"
    )]
    pub mail_me: bool,
}

#[derive(Debug, clap::Args)]
pub struct GrantArgs {
    #[arg(help = "the code's id, from p99 invites")]
    pub id: i64,
    #[arg(
        long,
        value_enum,
        help = "change the person's role: owner, editor or viewer; with no --project or --park the grant stays"
    )]
    pub role: Option<crate::one_board::Role>,
    #[arg(
        long,
        value_name = "name",
        conflicts_with = "park",
        help = "grant exactly these projects; repeat it for several (--space alone grants the whole space)"
    )]
    pub project: Vec<String>,
    #[arg(long, help = "grant nothing: the code opens nothing and isn't revoked")]
    pub park: bool,
}

#[derive(Debug, clap::Args)]
pub struct InvitesArgs {
    #[arg(
        long,
        value_name = "name",
        help = "only the codes that reach this project"
    )]
    pub project: Option<String>,
    #[arg(long, value_enum, help = "only the codes of this role")]
    pub role: Option<crate::one_board::Role>,
    #[arg(
        short,
        long,
        value_name = "text",
        help = "only the codes whose person, grant, role or state hold all these words"
    )]
    pub query: Option<String>,
    #[command(subcommand)]
    pub action: Option<InvitesAction>,
}

#[derive(Debug, clap::Subcommand)]
pub enum InvitesAction {
    #[command(
        about = "add an authenticator to a code, or replace it; the person's link stays, every browser asks for a 6-digit code again"
    )]
    Totp {
        #[arg(help = "the code's id, from p99 invites")]
        id: i64,
        #[arg(long, help = "print the key here instead of mailing it to the person")]
        no_mail: bool,
    },
    #[command(
        about = "delete a revoked code, or an invite never used, for good, with its devices; asks for its last four characters typed back"
    )]
    Delete(codes::CodeDeleteArgs),
    #[command(
        about = "mail a pending invite again, the same code and link, as the web board's Resend does; Owners only"
    )]
    Resend {
        #[arg(help = "the invite's id, from p99 invites")]
        id: i64,
    },
    #[command(
        about = "change what a code grants (--space for the whole space, --project for some, --park for nothing) or its role (--role); no one is mailed"
    )]
    Set(GrantArgs),
}

#[derive(Debug, clap::Args)]
pub struct RevokeArgs {
    #[arg(help = "the code's id, from p99 invites")]
    pub id: i64,
}

#[derive(Debug, clap::Args)]
pub struct ListArgs {
    #[arg(
        long,
        value_name = "name",
        help = "only this project's cards; repeat it for several"
    )]
    pub project: Vec<String>,
    #[arg(long, help = "every space's cards")]
    pub all: bool,
    #[arg(long, default_value = "open", help = "open, closed, any or one status")]
    pub status: String,
    #[arg(
        long,
        help = "only this kind: bug, feature, improvement, question, task or video"
    )]
    pub kind: Option<String>,
    #[arg(long, help = "only the cards you filed")]
    pub mine: bool,
    #[arg(
        short = 'q',
        long = "query",
        value_name = "text",
        help = "cards whose title or text holds these words, accents ignored"
    )]
    pub query: Option<String>,
    #[arg(long, value_name = "name", help = "only cards with this label")]
    pub label: Option<String>,
    #[arg(
        long,
        value_name = "url",
        conflicts_with = "mine",
        help = "only the cards filed on this page, its full address such as https://example.com/checkout"
    )]
    pub page: Option<String>,
    #[arg(
        long,
        value_enum,
        help = "only the cards whose last change was a person's or an agent's"
    )]
    pub source: Option<crate::card::Source>,
    #[arg(long, help = "only the cards with a due date, soonest first")]
    pub due: bool,
    #[arg(
        long,
        default_value_t = 50,
        value_parser = clap::value_parser!(u64).range(1..),
        help = "at most this many cards in all"
    )]
    pub limit: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, clap::ValueEnum)]
pub enum Order {
    Newest,
    Oldest,
}

pub fn put_in_order<C, E>(comments: &mut [C], events: &mut [E], order: Option<Order>, text: bool) {
    let Some(order) = order else { return };
    let newest = order == Order::Newest;
    if newest != text {
        comments.reverse();
    }
    if newest {
        events.reverse();
    }
}

#[derive(Debug, clap::Args)]
pub struct ShowArgs {
    #[arg(help = "the card's key, such as BUG-12, or its number")]
    pub key: String,
    #[arg(
        long,
        value_enum,
        help = "the comments and events newest or oldest first, as the card's Newest first and Oldest first in the app; without it --json keeps the Worker's oldest first and the text shows comments newest first"
    )]
    pub order: Option<crate::cli::Order>,
}

#[derive(Debug, clap::Args)]
pub struct AssignArgs {
    #[arg(
        required = true,
        num_args = 1..,
        value_name = "KEY... WHO",
        help = "the card's key, such as BUG-12, or its number, then a username such as @ada.lovelace or me; name several keys to assign them together"
    )]
    pub words: Vec<String>,
    #[arg(long, help = "leave it unassigned; every word is then a card's key")]
    pub none: bool,
}

impl AssignArgs {
    pub fn split(&self) -> Result<(&[String], Option<String>), String> {
        if self.none {
            return Ok((&self.words, None));
        }
        match self.words.split_last() {
            Some((who, keys)) if !keys.is_empty() => {
                Ok((keys, Some(who.trim().trim_start_matches('@').to_owned())))
            }
            _ => Err("say who after the card's key, or --none to leave it unassigned".into()),
        }
    }
}

#[derive(Debug, clap::Args)]
pub struct MarkArgs {
    #[arg(
        required = true,
        num_args = 1..,
        value_name = "KEY",
        help = "the card's key, such as BUG-12, or its number; name several to mark them together"
    )]
    pub keys: Vec<String>,
    #[arg(value_parser = ["check", "cross", "none"], help = "check, cross, or none to clear it")]
    pub mark: String,
    #[arg(
        long,
        value_name = "text|-",
        help = "the comment that says why, needed for a cross and optional for a check, or - for standard input"
    )]
    pub note: Option<String>,
}

#[derive(Debug, clap::Args)]
#[command(group(clap::ArgGroup::new("change").required(true).multiple(true).args(["title", "text", "text_file", "project", "due", "kind"])))]
pub struct EditArgs {
    #[arg(
        required = true,
        num_args = 1..,
        value_name = "KEY",
        help = "the card's key, such as BUG-12, or its number; name several to change their --due or --kind together"
    )]
    pub keys: Vec<String>,
    #[arg(long, help = "the new title")]
    pub title: Option<String>,
    #[arg(long, help = "the new details, or - to read them from standard input")]
    pub text: Option<String>,
    #[arg(
        long,
        value_name = "path",
        conflicts_with = "text",
        help = "read the new details from a file, or - for standard input"
    )]
    pub text_file: Option<PathBuf>,
    #[arg(
        long,
        value_name = "name",
        conflicts_with_all = ["title", "text", "text_file"],
        help = "move the card to this project; it keeps its lane"
    )]
    pub project: Option<String>,
    #[arg(
        long,
        value_name = "day",
        conflicts_with = "project",
        help = "the day it is due, in the space's time zone: 2026-12-24, today, tomorrow, a weekday such as fri, or none to clear it; it waits on its assignee, or its filer, from the day before"
    )]
    pub due: Option<String>,
    #[arg(
        long,
        value_parser = KINDS,
        conflicts_with = "project",
        help = "what it is; its key takes the kind's letters, and the old key still finds it"
    )]
    pub kind: Option<String>,
}

#[derive(Debug, clap::Args)]
pub struct DownloadArgs {
    #[arg(help = "the file's id, from p99 show")]
    pub id: i64,
    #[arg(
        short = 'o',
        long,
        value_name = "path",
        help = "where to save it (its own name by default)"
    )]
    pub out: Option<PathBuf>,
}

#[derive(Debug, clap::Args)]
pub struct ViewArgs {
    #[arg(help = "the file's id, from p99 show")]
    pub id: i64,
    #[arg(long, help = "print the link instead of opening it")]
    pub print: bool,
}

#[derive(Debug, clap::Args)]
pub struct AnnounceArgs {
    #[arg(help = "the host the build went to (the space's only host by default)")]
    pub host: Option<String>,
    #[arg(long, help = "the branch (the current one by default)")]
    pub branch: Option<String>,
    #[arg(long, help = "the version (git describe by default)")]
    pub version: Option<String>,
    #[arg(
        long,
        value_name = "range",
        help = "a git range; the default is the last 500 commits"
    )]
    pub rev: Option<String>,
}

fn only_online(command: &Command) -> Option<&'static str> {
    Some(match command {
        Command::Invite(_) => "p99 invite",
        Command::Invites(_) => "p99 invites",
        Command::Revoke(_) => "p99 revoke",
        Command::Relink(_) => "p99 relink",
        Command::People(PeopleArgs { action: Some(_) }) => "p99 people",
        Command::Hosts(_) => "p99 hosts",
        Command::View(_) => "p99 view",
        Command::Announce(_) => "p99 announce",
        Command::Import(_) => "p99 import",
        Command::Merge(_) => "p99 merge",
        Command::Delete(_) => "p99 delete",
        Command::React(_) => "p99 react",
        Command::Dismiss(_) => "p99 dismiss",
        Command::Pin(_) => "p99 pin",
        Command::Backups(_) => "p99 backups",
        Command::Restore(_) => "p99 restore",
        Command::Shared(_) => "p99 shared",
        Command::Labels(_) => "p99 labels",
        Command::Card(card::CardArgs { action }) => match action {
            card::CardAction::Answer(_) => "p99 card answer",
            card::CardAction::Settle(_) => "p99 card settle",
            card::CardAction::Agree(_) => "p99 card agree",
            card::CardAction::Comment(a) if a.to.is_some() => "p99 card comment --to",
            _ => return None,
        },
        Command::Hooks(_) => "p99 hooks",
        Command::Github(_) => "p99 github",
        _ => return None,
    })
}

pub fn run(command: Command, global: &Global) -> Result<(), String> {
    let online = only_online(&command);
    run_one(command, global).map_err(|why| match online {
        Some(what) if why.starts_with("cannot reach ") => {
            format!("{why}; {what} needs the space itself, so run it again once it answers")
        }
        _ => why,
    })
}

fn names_its_space(command: &Command, global: &Global) -> Result<(), String> {
    let Command::Spaces(SpacesArgs {
        action: Some(action),
    }) = command
    else {
        return Ok(());
    };
    let (word, takes) = match action {
        SpacesAction::Delete(_) => ("delete", "slug"),
        SpacesAction::Link(_) => ("link", "slug"),
        SpacesAction::Unlink(_) => ("unlink", "slug"),
        SpacesAction::Accept(_) => ("accept", "handle"),
        SpacesAction::Decline(_) => ("decline", "handle"),
        SpacesAction::Icon { .. } => ("icon", "slug"),
        SpacesAction::Zone { .. } => return Ok(()),
    };
    if global.account.is_none() {
        return Ok(());
    }
    Err(format!(
        "p99 spaces {word} names its space itself, as p99 spaces {word} <{takes}>: leave out --space"
    ))
}

fn run_one(command: Command, global: &Global) -> Result<(), String> {
    names_its_space(&command, global)?;
    let mut config = Config::load()?;
    match command {
        Command::Spaces(SpacesArgs {
            action: Some(SpacesAction::Zone { slug, zone }),
            ..
        }) => spaces_zone(&mut config, global, &slug, zone.as_deref()),
        Command::Spaces(SpacesArgs {
            action: Some(SpacesAction::Icon { slug, picture }),
        }) => space_icon(&config, global, &slug, &picture),
        Command::Spaces(SpacesArgs {
            action: Some(SpacesAction::Delete(a)),
        }) => space_delete::run(&mut config, global, &a),
        Command::Spaces(SpacesArgs {
            action: Some(SpacesAction::Link(a)),
        }) => space_link::link(&mut config, global, &a),
        Command::Spaces(SpacesArgs {
            action: Some(SpacesAction::Unlink(a)),
        }) => space_link::unlink(&mut config, global, &a),
        Command::Spaces(SpacesArgs {
            action: Some(SpacesAction::Accept(a)),
        }) => crate::signin::accept(&mut config, global, &a),
        Command::Spaces(SpacesArgs {
            action: Some(SpacesAction::Decline(a)),
        }) => crate::signin::decline(&mut config, global, &a),
        Command::Spaces(SpacesArgs { action: None }) => spaces(&config, global),
        Command::Hosts(HostsArgs {
            action: HostsAction::Purge(a),
        }) => crate::purge::run(&config, global, &a),
        Command::Invite(a) => invite(&config, global, &a),
        Command::Invites(a) => invites(&config, global, &a),
        Command::Revoke(a) => revoke(&config, global, &a),
        Command::Relink(a) => crate::links::relink(&config, global, &a),
        Command::Link(a) => crate::links::link(&config, global, &a),
        Command::People(PeopleArgs {
            action: Some(PeopleAction::Rename { from, to }),
        }) => rename(&config, global, &from, &to),
        Command::People(PeopleArgs {
            action: Some(PeopleAction::Picture { username, out }),
        }) => picture(&config, global, &username, out.as_deref()),
        Command::People(PeopleArgs { action: None }) => people(&config, global),
        Command::List(a) => list(&config, global, &a),
        Command::Show(a) => show(&config, global, &a),
        Command::Board(a) => crate::boards::run_board(&config, global, &a),
        Command::Sync(SyncArgs {
            serve: true, stay, ..
        }) => crate::hub::serve(&config, &crate::local::Local::open(), stay),
        Command::Sync(SyncArgs {
            service: Some(crate::service::SyncAction::Service { action }),
            ..
        }) => crate::service::run(global, &action),
        Command::Sync(_) => offline::sync(&config, global),
        Command::Queue(a) => offline::queue(global, &a),
        Command::Cards(a) => card::cards(&config, global, &a),
        Command::Card(a) => card::card(&config, global, &a),
        Command::Projects(a) => card::projects(&mut config, global, &a),
        Command::Assign(a) => assign(&config, global, &a),
        Command::React(a) => react::react(&config, global, &a),
        Command::Dismiss(a) => waiting::dismiss(&config, global, &a),
        Command::Pin(a) => waiting::pin(&config, global, &a),
        Command::Mark(a) => mark(&config, global, &a),
        Command::Edit(a) => edit(&config, global, &a),
        Command::Download(a) => download(&config, global, &a),
        Command::View(a) => view(&config, global, &a),
        Command::Announce(a) => announce(&config, global, &a),
        Command::Import(a) => import(&config, global, &a),
        Command::Hooks(a) => crate::hooks::run(&config, global, &a),
        Command::Github(a) => crate::github::run(&config, global, &a),
        Command::Labels(a) => crate::boards::run_labels(&config, global, &a),
        Command::Merge(a) => merge::merge(&config, global, &a),
        Command::Delete(a) => delete::delete(&config, global, &a),
        Command::Backups(a) => backups::backups(&config, global, &a),
        Command::Restore(a) => backups::restore(&config, global, &a),
        Command::Shared(a) => shared::run(&config, global, &a),
    }
}

fn import(
    config: &Config,
    global: &Global,
    args: &crate::import::ImportArgs,
) -> Result<(), String> {
    if let Some(crate::import::ImportFrom::Jira(jira)) = &args.from {
        return crate::jira::run(config, global, jira);
    }
    let (client, _) = client_for(config, global)?;
    crate::import::run(&client, args, global.json)
}

pub(crate) fn account_of(config: &Config, global: &Global) -> Result<String, String> {
    if let Some(name) = &global.account {
        return config.account(Some(name)).map(|(n, _)| n.to_owned());
    }
    config.account(None).map(|(n, _)| n.to_owned())
}

pub(crate) fn away_line(name: &str, why: &str, reason: &str) -> String {
    match p99::reach::paused(why) {
        Some(calm) => format!("{name}: {calm} Showing the others."),
        None => format!("{name} is out of reach: {reason}; showing the others"),
    }
}

pub(crate) fn calm(why: String) -> String {
    p99::reach::paused(&why).unwrap_or(why)
}

pub(crate) fn client_for(config: &Config, global: &Global) -> Result<(Client, String), String> {
    let account = account_of(config, global)?;
    let client =
        Client::for_account(config, &account, &global.agent)?.keeping(crate::local::Local::open());
    Ok((client, account))
}

pub(crate) use crate::wire::print_json;

pub(crate) fn confirm(
    input: &mut impl std::io::BufRead,
    err: &mut impl std::io::Write,
    said: &str,
    ask: &str,
) -> Result<String, String> {
    let _ = writeln!(err, "{said}");
    let _ = write!(err, "{ask}: ");
    let _ = err.flush();
    let mut line = String::new();
    input.read_line(&mut line).map_err(|e| e.to_string())?;
    Ok(line.trim().to_owned())
}

pub(crate) fn key_of(raw: &str, space: &str) -> Result<String, String> {
    let real = real_key(raw, space)?;
    crate::wire::item_number(&real)
        .map(|n| n.to_string())
        .ok_or_else(|| format!("{raw} isn't a card key; try BUG-12 or 12"))
}

pub(crate) fn write_key(raw: &str, space: &str) -> Result<String, String> {
    let raw = raw.trim();
    if raw.starts_with('~') && crate::local::Local::open().waits_to_file(space, raw) {
        return Ok(raw.to_owned());
    }
    let real = real_key(raw, space)?;
    crate::wire::item_number(&real)
        .ok_or_else(|| format!("{raw} isn't a card key; try BUG-12 or 12"))?;
    Ok(real)
}

pub(crate) fn real_key(raw: &str, space: &str) -> Result<String, String> {
    let raw = raw.trim();
    if !raw.starts_with('~') {
        return Ok(raw.to_owned());
    }
    crate::local::Local::open()
        .renamed(space, raw)?
        .ok_or_else(|| {
            format!("{raw} waits to be filed; it gets its real key once p99 sync sends it")
        })
}

pub(crate) fn when(stamp: &str) -> String {
    stamp.replace('T', " ").chars().take(16).collect()
}

fn who_via(username: &str, name: &str, agent: bool, via: Option<&str>) -> String {
    let base = [name.trim(), username.trim()]
        .into_iter()
        .find(|s| !s.is_empty())
        .unwrap_or("someone");
    if !agent {
        return base.to_owned();
    }
    let by = p99::agents::known(via);
    match by.rest {
        Some(label) => format!("{base} {} ({label})", by.said),
        None => format!("{base} {}", by.said),
    }
}

fn read_stdin() -> Result<String, String> {
    std::io::read_to_string(std::io::stdin()).map_err(|e| format!("standard input: {e}"))
}

pub(crate) fn voice_line(file: Option<i64>, seconds: Option<u64>) -> Option<String> {
    let long = p99::voice::clock(seconds.unwrap_or_default() * 1000);
    file.map(|id| format!("voice note {long}, hear it: p99 download {id}"))
}

pub(crate) fn text_arg(value: &str) -> Result<String, String> {
    if value == "-" {
        Ok(read_stdin()?.trim_end().to_owned())
    } else {
        Ok(value.to_owned())
    }
}

pub fn named(global: &Global) -> Option<&str> {
    global.account.as_deref().filter(|name| *name != WHOLE)
}

fn without_whole(global: &Global) -> Global {
    Global {
        json: global.json,
        account: named(global).map(str::to_owned),
        agent: global.agent.clone(),
        demo: global.demo,
    }
}

pub(crate) fn chosen<'a>(
    config: &'a Config,
    global: &Global,
) -> Result<Vec<(&'a String, &'a crate::config::Account)>, String> {
    let rows: Vec<_> = config
        .accounts
        .iter()
        .filter(|(slug, _)| named(global).is_none_or(|n| n == slug.as_str()))
        .collect();
    match named(global) {
        Some(wanted) if rows.is_empty() => Err(format!(
            "no space is called {wanted}; p99 spaces lists them"
        )),
        _ => Ok(rows),
    }
}

fn colours_of(config: &Config) -> BTreeMap<String, usize> {
    let local = p99::local::Local::open();
    let person = local
        .kept_profile()
        .map(|kept| p99::profile::Profile::read(&kept["profile"]))
        .unwrap_or_default();
    let names = local.space_names();
    let slots = p99::colours::of_config(config, &person, &names);
    config
        .accounts
        .keys()
        .filter_map(|slug| {
            let slot = slots.get(p99::colours::server_slug(config, &names, slug))?;
            Some((slug.clone(), *slot))
        })
        .collect()
}

fn colour_json(slot: Option<usize>) -> Value {
    slot.map_or(Value::Null, |slot| json!(p99::colours::space_colour(slot)))
}

fn spaces(config: &Config, global: &Global) -> Result<(), String> {
    let rows = chosen(config, global)?;
    let colours = colours_of(config);
    let known = p99::local::Local::open().space_names();
    let title = |slug: &str, space: &crate::config::Account| -> String {
        known
            .get(slug)
            .map(|(_, name)| name.clone())
            .unwrap_or_else(|| space.title(slug).to_owned())
    };
    let url = |slug: &str| {
        config
            .bases(slug, None)
            .ok()
            .and_then(|bases| bases.into_iter().next())
    };
    if global.json {
        let local = p99::local::Local::open();
        let now = crate::client::now();
        let spaces: Vec<Value> = rows
            .iter()
            .map(|(slug, space)| {
                let projects: Vec<Value> = space
                    .projects
                    .keys()
                    .map(|name| json!({"name": name}))
                    .collect();
                let active = local.copy(slug).ok().flatten().map(|copy| {
                    let board: p99::one_board::OneBoard =
                        serde_json::from_value(copy.board).unwrap_or_default();
                    p99::forgotten::space_active(&board)
                });
                let forgotten = active
                    .as_ref()
                    .map(|at| p99::forgotten::forgotten(at.as_deref(), now));
                json!({
                    "slug": slug,
                    "name": title(slug, space),
                    "url": url(slug),
                    "default": config.default_account.as_deref() == Some(slug.as_str()),
                    "projects": projects,
                    "colour": colour_json(colours.get(*slug).copied()),
                    "active": active.flatten(),
                    "forgotten": forgotten,
                })
            })
            .collect();
        let (invites, asked) = invites_shown(config, global, true);
        return print_json(
            &json!({"spaces": spaces, "invites": invites, "shared_sign_in": asked.word()}),
        );
    }
    if rows.is_empty() {
        println!("no spaces yet; run p99 setup");
        invites_shown(config, global, false);
        return Ok(());
    }
    let width = |f: &dyn Fn(&(&String, &crate::config::Account)) -> usize, least: usize| {
        rows.iter().map(f).max().unwrap_or(least).max(least)
    };
    let slugs = width(&|r| r.0.chars().count(), 5);
    let names = width(&|r| title(r.0, r.1).chars().count(), 4);
    let urls = width(&|r| url(r.0).map_or(1, |u| u.chars().count()), 6);
    println!(
        "{:<slugs$}  {:<names$}  {:<urls$}  PROJECTS",
        "SPACE", "NAME", "WORKER"
    );
    for (slug, space) in &rows {
        let projects: Vec<&str> = space.projects.keys().map(String::as_str).collect();
        out!(
            "{slug:<slugs$}  {:<names$}  {:<urls$}  {}",
            title(slug, space),
            url(slug).unwrap_or_else(|| "-".to_owned()),
            if projects.is_empty() {
                "-".to_owned()
            } else {
                projects.join(", ")
            }
        );
    }
    invites_shown(config, global, false);
    Ok(())
}

fn invites_shown(
    config: &Config,
    global: &Global,
    quiet: bool,
) -> (Vec<Value>, crate::signin::Asked) {
    if named(global).is_some() {
        return (Vec::new(), crate::signin::Asked::Skipped);
    }
    crate::signin::spaces_invites(config, quiet)
}

#[derive(Debug, clap::Args)]
pub struct SpacesArgs {
    #[command(subcommand)]
    pub action: Option<SpacesAction>,
}

#[derive(Debug, clap::Subcommand)]
pub enum SpacesAction {
    #[command(
        about = "show a space's time zone for due days, or set it to an IANA zone such as Europe/Madrid; the space's Worker takes it on its next deploy"
    )]
    Zone {
        #[arg(help = "the space's slug, as p99 spaces lists it")]
        slug: String,
        #[arg(help = "an IANA zone name, such as Europe/Madrid or UTC")]
        zone: Option<String>,
    },
    #[command(
        about = "set a space's icon, shown in its rounded square for everyone in it; --remove brings its initials back; Owners of the whole space only"
    )]
    Icon {
        #[arg(help = "the space's slug, as p99 spaces lists it")]
        slug: String,
        #[command(flatten)]
        picture: IconArgs,
    },
    #[command(
        about = "delete a space this machine set up, for good: its Worker, database, files, routes and config; asks for the slug typed back",
        long_about = space_delete::HELP
    )]
    Delete(space_delete::SpaceDeleteArgs),
    #[command(
        about = "list a space this machine set up on the shared sign-in, with its own Cloudflare token; people see it there once they accept it",
        long_about = space_link::LINK_HELP
    )]
    Link(space_link::SpaceLinkArgs),
    #[command(
        about = "take a space this machine set up off the shared sign-in; the space and its people stay as they are",
        long_about = space_link::UNLINK_HELP
    )]
    Unlink(space_link::SpaceLinkArgs),
    #[command(
        about = "accept an invitation the shared sign-in holds for your e-mail: the space then shows in your own list there; joining it still takes the code it gave you"
    )]
    Accept(crate::signin::InviteArgs),
    #[command(
        about = "decline an invitation, or take a space you accepted off your own list on the shared sign-in; a space this machine only joined is also signed out of and removed from it, and one it set up or holds a key for stays"
    )]
    Decline(crate::signin::InviteArgs),
}

fn space_icon(
    config: &Config,
    global: &Global,
    slug: &str,
    picture: &IconArgs,
) -> Result<(), String> {
    let (slug, _) = config.account(Some(slug))?;
    let client = Client::for_account(config, slug, &global.agent)?;
    let reply = send_icon(&client, None, picture).map_err(crate::card::refusal)?;
    if global.json {
        return print_json(&json!({"icon": reply["icon"], "space": space_ref(config, slug)}));
    }
    if picture.remove {
        out!("{slug} has no icon now; it shows its initials");
    } else {
        out!("{slug} has its icon; everyone in the space sees it");
    }
    Ok(())
}

pub(crate) fn send_icon(
    client: &Client,
    project: Option<&str>,
    picture: &IconArgs,
) -> Result<Value, String> {
    match &picture.file {
        Some(file) => {
            let (kind, bytes) = p99::profile::picture_in(file)?;
            client.set_icon(project, kind, &bytes)
        }
        None => client.clear_icon(project),
    }
}

const ZONES: &str = include_str!("zones.txt");

fn spaces_zone(
    config: &mut Config,
    global: &Global,
    slug: &str,
    zone: Option<&str>,
) -> Result<(), String> {
    let Some(space) = config.accounts.get_mut(slug) else {
        return Err(format!("no space is called {slug}; p99 spaces lists them"));
    };
    let set = zone.map(str::trim);
    if let Some(z) = set {
        if !ZONES.lines().any(|l| l == z) {
            return Err(format!(
                "{z} isn't an IANA time zone; use a name such as Europe/Madrid, America/New_York or UTC"
            ));
        }
        space.zone = Some(z.to_string());
    }
    let now = space.zone().to_string();
    let set = set.is_some();
    if set {
        config.save()?;
    }
    if global.json {
        return print_json(&json!({"slug": slug, "zone": now, "set": set}));
    }
    if set {
        println!("{slug}: due days now follow {now}; the space takes it on its next deploy");
    } else {
        println!("{slug}: {now}");
    }
    Ok(())
}

fn account_for(config: &Config, scoped: &Global, projects: &[String]) -> Result<String, String> {
    match account_of(config, scoped) {
        Ok(account) => Ok(account),
        Err(why) => {
            let hits: Vec<&String> = config
                .accounts
                .iter()
                .filter(|(_, space)| {
                    !projects.is_empty()
                        && projects.iter().all(|p| space.project_named(p).is_some())
                })
                .map(|(slug, _)| slug)
                .collect();
            match hits.as_slice() {
                [one] => Ok((*one).clone()),
                _ => Err(why),
            }
        }
    }
}

fn invite(config: &Config, global: &Global, args: &InviteArgs) -> Result<(), String> {
    if crate::import::placeholder(&args.email) {
        return Err(crate::import::UNKNOWN_REFUSED.into());
    }
    let projects = args
        .project
        .iter()
        .map(|p| crate::card::project(p))
        .collect::<Result<Vec<_>, _>>()?;
    if projects.is_empty() && global.account.is_none() {
        return Err(
            "say what the code grants: --space for the whole space, or --project <name> (repeat it)"
                .into(),
        );
    }
    let scoped = without_whole(global);
    let account = account_for(config, &scoped, &projects)?;
    let client = Client::for_account(config, &account, &global.agent)?;
    let grant = if projects.is_empty() {
        whole_note(config, global, &account, Some(role_of(args)));
        Grant::whole()
    } else {
        Grant::of(projects)
    };
    let mine = crate::links::owner(config, &account, &args.email);
    let asked = crate::links::mailing(mine, args.no_mail, args.mail_me);
    let minted = client.mint(&NewCode {
        client_uid: crate::client::uid(),
        name: args.name.clone(),
        email: args.email.clone(),
        grant,
        role: role_of(args),
        totp: args.totp,
        mail: asked,
    })?;
    if minted.secret.is_none() {
        return Err("this invite was already minted; revoke it and invite again".into());
    }
    if global.json {
        let mut value = crate::links::shown(&minted)?;
        value["space"] = space_ref(config, &account);
        return print_json(&value);
    }
    crate::links::report(&minted, space_name(config, &account), mine, asked)
}

fn role_of(args: &InviteArgs) -> crate::one_board::Role {
    if args.owner {
        crate::one_board::Role::Owner
    } else {
        args.role.unwrap_or_default()
    }
}

fn whole_note(
    config: &Config,
    global: &Global,
    account: &str,
    role: Option<crate::one_board::Role>,
) {
    if named(global).is_none() {
        return;
    }
    let name = config
        .accounts
        .get(account)
        .map_or(account, |s| s.title(account));
    let role = role.map_or(String::new(), |r| format!(" as {}", r.said()));
    eprintln!(
        "{}: --space {account} with no --project grants the whole space {name}{role}; --project <name> grants less",
        crate::NAME
    );
}

pub(crate) fn space_ref(config: &Config, slug: &str) -> Value {
    let name = config.accounts.get(slug).map_or(slug, |s| s.title(slug));
    json!({"slug": slug, "name": name})
}

fn grant_set(config: &Config, global: &Global, args: &GrantArgs) -> Result<(), String> {
    let projects = args
        .project
        .iter()
        .map(|p| crate::card::project(p))
        .collect::<Result<Vec<_>, _>>()?;
    let grant = if args.park {
        Some(Grant::of(Vec::new()))
    } else if !projects.is_empty() {
        Some(Grant::of(projects.clone()))
    } else if args.role.is_some() {
        None
    } else if global.account.is_some() {
        Some(Grant::whole())
    } else {
        return Err(
            "say what changes: --space for the whole space, --project <name> for some, --park for nothing, or --role"
                .into(),
        );
    };
    let scoped = without_whole(global);
    let account = account_for(config, &scoped, &projects)?;
    if grant.as_ref().is_some_and(|g| g.space) {
        whole_note(config, global, &account, args.role);
    }
    let client = Client::for_account(config, &account, &global.agent)?;
    let code = client
        .set_code(args.id, grant.as_ref(), args.role)
        .map_err(crate::card::refusal)?;
    if global.json {
        let mut value = serde_json::to_value(&code).map_err(|e| e.to_string())?;
        value["space"] = space_ref(config, &account);
        return print_json(&value);
    }
    let role = code.role().said();
    let held = grant.map(|asked| code.grant.clone().unwrap_or(asked));
    let given = args.role.map_or(String::new(), |_| format!(" as {role}"));
    match held {
        Some(held) if held.parked() => out!(
            "code {} of {} <{}> is parked: it opens nothing and isn't revoked; no one was mailed",
            code.id,
            code.name,
            code.email
        ),
        Some(held) => out!(
            "code {} of {} <{}> now grants {}{given}; no one was mailed",
            code.id,
            code.name,
            code.email,
            held.words()
        ),
        None => out!(
            "code {} of {} <{}> is now {role}; no one was mailed",
            code.id,
            code.name,
            code.email
        ),
    }
    Ok(())
}

pub(crate) fn otpauth(email: &str, key: &str, space: &str) -> String {
    let words = std::iter::once("P99").chain(
        space
            .split(|c: char| c.is_whitespace() || c == ':')
            .filter(|word| !word.is_empty()),
    );
    let issuer = crate::client::encode(&words.collect::<Vec<_>>().join(" "));
    format!(
        "otpauth://totp/{issuer}:{}?secret={key}&issuer={issuer}&algorithm=SHA1&digits=6&period=30",
        crate::client::encode(email).replace("%40", "@")
    )
}

pub(crate) fn print_totp(code: &Code, key: &str, space: &str) {
    out!(
        "key:    {key}   (paste it as a one-time password or setup key; totp is the same as a link)"
    );
    out!("totp:   {}", otpauth(&code.email, key, space));
    println!("send these apart from the link; each browser asks for its 6-digit code once");
}

fn totp(config: &Config, global: &Global, id: i64, mail: bool) -> Result<(), String> {
    let (client, account) = client_for(config, global)?;
    let space = space_name(config, &account);
    let set = client.totp(id, mail)?;
    let mailed = set.mail.as_deref() == Some("sent");
    if global.json {
        let mut value = serde_json::to_value(&set).map_err(|e| e.to_string())?;
        if mailed && let Some(fields) = value.as_object_mut() {
            fields.remove("totp_key");
        } else {
            value["otpauth"] = json!(otpauth(&set.code.email, &set.totp_key, space));
        }
        return print_json(&value);
    }
    out!(
        "code {} of {} <{}> now asks for an authenticator code",
        set.code.id,
        set.code.name,
        set.code.email
    );
    if mailed {
        out!("mailed the authenticator key to {}", set.code.email);
        return Ok(());
    }
    let note = match set.mail.as_deref() {
        None => "",
        Some("off") => "mail is off for this space, so nothing was mailed; send the key yourself",
        Some("skipped") => "this e-mail takes no mail; send the key yourself",
        Some(_) => "the authenticator mail didn't go out; send the key yourself",
    };
    if !note.is_empty() {
        out!("{note}");
    }
    print_totp(&set.code, &set.totp_key, space);
    println!("this is the only time the key is shown");
    Ok(())
}

fn code_state(code: &Code) -> &'static str {
    if code.revoked_at.is_some() {
        "revoked"
    } else {
        "active"
    }
}

fn code_holds(code: &Code, query: &str) -> bool {
    let text = [
        code.name.as_str(),
        code.email.as_str(),
        &code.reach(),
        code.role().word(),
        code_state(code),
    ]
    .join(" ")
    .to_lowercase();
    query
        .split_whitespace()
        .all(|word| text.contains(&word.to_lowercase()))
}

fn invites(config: &Config, global: &Global, args: &InvitesArgs) -> Result<(), String> {
    match &args.action {
        Some(InvitesAction::Totp { id, no_mail }) => {
            return totp(config, global, *id, !no_mail);
        }
        Some(InvitesAction::Delete(a)) => {
            return codes::delete(config, global, a);
        }
        Some(InvitesAction::Set(a)) => return grant_set(config, global, a),
        Some(InvitesAction::Resend { id }) => return resend(config, global, *id),
        None => {}
    }
    let mut codes = match demo(global) {
        Some(d) => d.codes(&d.space(global)?),
        None => client_for(config, global)?.0.codes()?,
    };
    if let Some(project) = &args.project {
        codes.retain(|c| c.reaches(Some(project.trim())));
    }
    if let Some(role) = args.role {
        codes.retain(|c| c.role() == role);
    }
    if let Some(query) = &args.query {
        codes.retain(|c| code_holds(c, query));
    }
    if global.json {
        return print_json(&json!({"codes": codes}));
    }
    if codes.is_empty() {
        println!("no codes");
    }
    for code in &codes {
        let role = code.role().word();
        let role = if code.totp {
            format!("{role}, totp")
        } else {
            role.to_owned()
        };
        out!(
            "{:>4}  {}  {} <{}>  {role}  ...{}  {}  grant: {}  last used: {}",
            code.id,
            code_state(code),
            code.name,
            code.email,
            code.hint,
            when(&code.created_at),
            code.reach(),
            code.last_used_at
                .as_deref()
                .map_or("never".to_owned(), when),
        );
    }
    Ok(())
}

fn resend(config: &Config, global: &Global, id: i64) -> Result<(), String> {
    let (client, _) = client_for(config, global)?;
    let answer = client.resend(id)?;
    if global.json {
        return print_json(&answer);
    }
    let email = answer["code"]["email"].as_str().unwrap_or("the person");
    match answer["mail"].as_str() {
        Some("sent") => out!("mailed the invite to {email} again"),
        Some(why) => out!("the invite to {email} wasn't mailed: {why}"),
        None => out!("mailed the invite to {email} again"),
    }
    Ok(())
}

fn revoke(config: &Config, global: &Global, args: &RevokeArgs) -> Result<(), String> {
    let (client, _) = client_for(config, global)?;
    let code = client.revoke(args.id)?;
    if global.json {
        return print_json(&code);
    }
    out!("revoked code {} of {} <{}>", code.id, code.name, code.email);
    Ok(())
}

fn people(config: &Config, global: &Global) -> Result<(), String> {
    let slugs: Vec<&String> = chosen(config, global)?.into_iter().map(|r| r.0).collect();
    if slugs.is_empty() {
        return Err("no space yet; run p99 setup".into());
    }
    let holder = crate::config::key_holder(config)?;
    let local = crate::local::Local::open();
    let heard = each_space(&slugs, |slug| {
        let client = Client::among(config, slug, holder.as_deref(), &global.agent)?;
        match local.people_now(&client, slug)? {
            Some(kept) => Ok(kept),
            None => Ok((client.people()?, None)),
        }
    });
    let mut people: Vec<(Value, String)> = Vec::new();
    let mut missed: Vec<(&String, String)> = Vec::new();
    let mut as_of = serde_json::Map::new();
    for (slug, answer) in heard {
        match answer {
            Ok((members, at)) => {
                if let Some(at) = at {
                    if !global.json {
                        eprintln!("{}", as_of_line(space_name(config, slug), &at));
                    }
                    as_of.insert(slug.to_string(), json!(at));
                }
                people.extend(members.iter().map(|m| {
                    let mut person = json!({
                        "space": slug,
                        "username": m.username,
                        "name": m.name,
                        "role": m.role().word(),
                        "projects": m.projects,
                        "avatar": m.avatar,
                    });
                    if !m.roles.is_empty() {
                        person["roles"] = m
                            .roles
                            .iter()
                            .map(|r| json!({"role": r.role.word(), "projects": r.projects}))
                            .collect();
                    }
                    (person, crate::wire::roles_said(&m.roles))
                }))
            }
            Err(why) => missed.push((slug, why)),
        }
    }
    if missed.len() == slugs.len() {
        return Err(missed.swap_remove(0).1);
    }
    let at = crate::client::now();
    let missed: Vec<Value> = missed
        .into_iter()
        .map(|(slug, why)| {
            let reason = p99::reach::Reach::of(Some(&why), at).said();
            if !global.json {
                let name = space_name(config, slug);
                eprintln!("{}", away_line(name, &why, &reason));
            }
            json!({"space": slug, "reason": reason})
        })
        .collect();
    if global.json {
        let listed: Vec<&Value> = people.iter().map(|(person, _)| person).collect();
        let mut value = json!({ "people": listed });
        if !missed.is_empty() {
            value["missed"] = Value::Array(missed);
        }
        if !as_of.is_empty() {
            value["as_of"] = Value::Object(as_of);
        }
        return print_json(&value);
    }
    for (person, roles) in &people {
        let projects = person["projects"]
            .as_array()
            .map(|list| {
                list.iter()
                    .filter_map(Value::as_str)
                    .collect::<Vec<_>>()
                    .join(", ")
            })
            .unwrap_or_else(|| "every project".to_owned());
        let held = if roles.is_empty() {
            format!(
                "{}  {projects}",
                person["role"].as_str().unwrap_or_default()
            )
        } else {
            roles.clone()
        };
        out!(
            "{}  @{}  {}  {held}",
            person["space"].as_str().unwrap_or_default(),
            person["username"].as_str().unwrap_or_default(),
            person["name"].as_str().unwrap_or_default(),
        );
    }
    Ok(())
}

fn rename(config: &Config, global: &Global, from: &str, to: &str) -> Result<(), String> {
    let (client, _) = client_for(config, global)?;
    let moved = client.rename(from, to)?;
    if global.json {
        return print_json(&moved);
    }
    let n = |k: &str| moved[k].as_i64().unwrap_or(0);
    out!(
        "moved {} to {}: {} cards, {} assigned, {} comments, {} events, {} attachments, {} codes",
        moved["from"].as_str().unwrap_or(from),
        moved["to"].as_str().unwrap_or(to),
        n("items"),
        n("assigned"),
        n("comments"),
        n("events"),
        n("attachments"),
        n("codes")
    );
    println!("set the same e-mail in your config's [me] so new work lands there too");
    Ok(())
}

fn picture(
    config: &Config,
    global: &Global,
    username: &str,
    out: Option<&Path>,
) -> Result<(), String> {
    let (client, space) = client_for(config, global)?;
    let username = username.trim().trim_start_matches('@').to_lowercase();
    let member = client
        .people()?
        .into_iter()
        .find(|m| m.username == username)
        .ok_or_else(|| format!("@{username} isn't among the people of {space}"))?;
    let Some(version) = member.avatar.as_deref().and_then(p99::faces::version) else {
        if global.json {
            return print_json(&json!({
                "space": space, "username": username, "version": null, "path": null, "fetched": false,
            }));
        }
        out!("@{username} has no picture; P99 shows their marble");
        return Ok(());
    };
    let face = p99::faces::Faces::here().get(&client, &space, &username, version)?;
    if let Some(out) = out {
        std::fs::write(out, &face.bytes).map_err(|e| format!("{}: {e}", out.display()))?;
    }
    if global.json {
        return print_json(&json!({
            "space": space,
            "username": username,
            "version": version,
            "path": face.path,
            "fetched": face.fetched,
            "bytes": face.bytes.len(),
        }));
    }
    let came = if face.fetched {
        "fetched"
    } else {
        "from the cache"
    };
    out!("@{username}'s picture, {came}: {}", face.path.display());
    Ok(())
}

fn state_text<'a>(label: Option<&'a str>, stage: &'a str) -> &'a str {
    label.unwrap_or_else(|| crate::wire::stage_word(stage))
}

fn summary_line(item: &Summary) -> String {
    let mut line = format!(
        "{}{:<8} {:<11} {:<11} {}",
        if item.unread { "*" } else { " " },
        item.key,
        state_text(item.label.as_deref(), &item.stage),
        item.project.as_deref().unwrap_or("-"),
        item.title
    );
    if let Some(assignee) = &item.assignee {
        line.push_str(&format!("  -> {assignee}"));
    }
    if let Some(day) = &item.due {
        line.push_str(&format!("  {}", due_text(day, item.overdue)));
    }
    if item.sending {
        line.push_str("  (sending)");
    }
    if item.comments > 0 {
        line.push_str(&format!("  [{} comments]", item.comments));
    }
    let landed: Vec<&str> = item.landing.hosts.iter().map(|e| e.host.as_str()).collect();
    if !landed.is_empty() {
        line.push_str(&format!("  landed: {}", landed.join(", ")));
    } else if item.landing.branch {
        line.push_str("  fixed on a branch");
    }
    line
}

fn demo(global: &Global) -> Option<demo::Demo> {
    global.demo.then(demo::Demo::new)
}

fn demo_list(global: &Global, args: &ListArgs) -> Option<Vec<Summary>> {
    let sample = demo(global)?;
    let me = sample.email();
    let space = (!args.all).then(|| sample.space(global).unwrap_or_default());
    let wanted = |s: &Summary| {
        let status = match args.status.as_str() {
            "any" => true,
            "open" => crate::wire::open(&s.status),
            "closed" => !crate::wire::open(&s.status),
            one => s.status == one,
        };
        let text = args.query.as_deref().map(str::to_lowercase);
        status
            && args.kind.as_ref().is_none_or(|k| &s.kind == k)
            && (args.project.is_empty()
                || s.project
                    .as_ref()
                    .is_some_and(|p| args.project.iter().any(|w| w.eq_ignore_ascii_case(p))))
            && (!args.mine || s.reporter.email == me)
            && text.is_none_or(|t| s.title.to_lowercase().contains(&t))
            && args.label.iter().all(|l| {
                s.labels
                    .iter()
                    .any(|t| t.name.to_lowercase() == l.to_lowercase())
            })
    };
    let mut found: Vec<Summary> = sample
        .list(space.as_deref())
        .into_iter()
        .filter(wanted)
        .collect();
    found.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    found.truncate(args.limit as usize);
    Some(found)
}

fn list(config: &Config, global: &Global, args: &ListArgs) -> Result<(), String> {
    if let Some(found) = demo_list(global, args) {
        return listed(
            config,
            found,
            false,
            global,
            Vec::new(),
            None,
            BTreeMap::new(),
        );
    }
    let projects = args
        .project
        .iter()
        .map(|p| crate::card::project(p))
        .collect::<Result<Vec<_>, _>>()?;
    let accounts: Vec<String> = if args.all && global.account.is_none() {
        config.accounts.keys().cloned().collect()
    } else {
        vec![account_of(config, global)?]
    };
    let holder = crate::config::key_holder(config)?;
    if accounts.is_empty() {
        return Err("no space yet; run p99 setup".into());
    }
    let path = match args.page.as_deref() {
        Some(raw) => Some(crate::wire::page_of_url(raw)?.path),
        None => None,
    };
    let scope = match (&path, args.mine) {
        (Some(_), _) => "page",
        (None, true) => "mine",
        (None, false) => "all",
    };
    let agent = &global.agent;
    let limit = args.limit as usize;
    let local = crate::local::Local::open();
    let answerable =
        !args.mine && path.is_none() && args.label.is_none() && args.source.is_none() && !args.due;
    type Read = Result<(Vec<Summary>, bool, Option<String>), String>;
    let read = |account: &str| -> Read {
        let client = Client::among(config, account, holder.as_deref(), agent)?;
        if answerable
            && let Some(current) = local.current(&client, account, space_name(config, account))?
        {
            let (found, more) = from_copy(&local, account, &current.copy, args, &projects, limit)?;
            return Ok((found, more, current.as_of));
        }
        let mut found: Vec<Summary> = Vec::new();
        let mut cursor: Option<String> = None;
        let mut taken = 0;
        while taken < limit {
            let query = ListQuery {
                scope: scope.to_owned(),
                path: path.clone(),
                status: Some(args.status.clone()),
                kind: args.kind.clone(),
                q: args.query.clone(),
                cursor: cursor.clone(),
                project: projects.clone(),
                label: args.label.iter().cloned().collect(),
                source: args.source.map(|s| s.word().to_owned()),
                limit: (limit - taken).min(100) as i64,
                due: args.due,
            };
            let page = client.list(&query)?;
            if page.issues.is_empty() {
                cursor = None;
                break;
            }
            taken += page.issues.len();
            found.extend(page.issues);
            cursor = page.next_cursor;
            if cursor.is_none() {
                break;
            }
        }
        Ok((found, cursor.is_some(), None))
    };
    let mut found: Vec<Summary> = Vec::new();
    let mut more = false;
    let mut answered: Vec<&String> = Vec::new();
    let mut missed: Vec<(&String, String)> = Vec::new();
    let read = |account: &String| -> Read {
        let (mut found, more, as_of) = read(account)?;
        for card in &mut found {
            card.space = Some(account.clone());
        }
        Ok((found, more, as_of))
    };
    let mut as_of: Vec<(&String, String)> = Vec::new();
    if let [account] = accounts.as_slice() {
        let (cards, cut, kept) = read(account)?;
        found = cards;
        more = cut;
        answered.push(account);
        as_of.extend(kept.map(|at| (account, at)));
    } else {
        let heard = each_space(&accounts, read);
        for (account, answer) in heard {
            match answer {
                Ok((cards, cut, kept)) => {
                    found.extend(cards);
                    more |= cut;
                    answered.push(account);
                    as_of.extend(kept.map(|at| (account, at)));
                }
                Err(why) => missed.push((account, why)),
            }
        }
        if answered.is_empty()
            && let Some((_, why)) = missed.first()
        {
            return Err(why.clone());
        }
    }
    more |= if args.due {
        soonest(&mut found, limit)
    } else {
        newest(&mut found, limit)
    };
    let at = crate::client::now();
    let missed: Vec<Value> = missed
        .into_iter()
        .map(|(account, why)| {
            let reason = p99::reach::Reach::of(Some(&why), at).said();
            if !global.json {
                let name = config
                    .accounts
                    .get(account)
                    .map_or(account.as_str(), |a| a.title(account));
                eprintln!("{}", away_line(name, &why, &reason));
            }
            json!({"space": account, "reason": reason})
        })
        .collect();
    let spaces = answered.iter().map(|a| space_ref(config, a)).collect();
    let as_of: BTreeMap<String, String> = as_of
        .into_iter()
        .map(|(account, at)| {
            if !global.json {
                eprintln!("{}", as_of_line(space_name(config, account), &at));
            }
            (account.clone(), at)
        })
        .collect();
    listed(
        config,
        found,
        more,
        global,
        spaces,
        (accounts.len() > 1).then_some(missed),
        as_of,
    )
}

pub(crate) fn each_space<'a, S, T>(
    slugs: &'a [S],
    ask: impl Fn(&'a S) -> Result<T, String> + Sync,
) -> Vec<(&'a S, Result<T, String>)>
where
    S: Sync,
    T: Send,
{
    if let [one] = slugs {
        return vec![(one, ask(one))];
    }
    let ask = &ask;
    thread::scope(|scope| {
        let asked: Vec<_> = slugs
            .iter()
            .map(|slug| (slug, scope.spawn(move || ask(slug))))
            .collect();
        asked
            .into_iter()
            .map(|(slug, asked)| {
                let answer = asked
                    .join()
                    .unwrap_or_else(|_| Err("the read stopped".to_owned()));
                (slug, answer)
            })
            .collect()
    })
}

pub(crate) fn space_name<'a>(config: &'a Config, account: &'a str) -> &'a str {
    config
        .accounts
        .get(account)
        .map_or(account, |a| a.title(account))
}

pub(crate) fn as_of_line(name: &str, at: &str) -> String {
    format!(
        "{name} is out of reach; this is P99's copy as of {}",
        when(at)
    )
}

fn from_copy(
    local: &crate::local::Local,
    account: &str,
    copy: &crate::local::SpaceCopy,
    args: &ListArgs,
    projects: &[String],
    limit: usize,
) -> Result<(Vec<Summary>, bool), String> {
    let lanes = copy.board["board"]["lanes"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    let closes = |word: &str| {
        lanes
            .iter()
            .any(|lane| lane["word"] == word && lane["closes"] == true)
    };
    let hits: Option<std::collections::BTreeSet<i64>> = match args.query.as_deref() {
        Some(words) if !words.trim().is_empty() => {
            Some(local.search(account, words)?.into_iter().collect())
        }
        _ => None,
    };
    let issues: BTreeMap<i64, &Value> = copy
        .issues
        .iter()
        .filter_map(|issue| Some((crate::wire::item_number(issue["key"].as_str()?)?, issue)))
        .collect();
    let mut found = Vec::new();
    for card in copy.board["cards"].as_array().into_iter().flatten() {
        let Some(n) = card["key"]
            .as_str()
            .and_then(crate::wire::item_number)
            .or_else(|| card["id"].as_i64())
        else {
            continue;
        };
        let word = card["status"].as_str().unwrap_or_default();
        let label = card["label"].as_str().unwrap_or_default();
        let status = match args.status.as_str() {
            "any" => true,
            "open" => !closes(word),
            "closed" => closes(word),
            one => word.eq_ignore_ascii_case(one) || label.eq_ignore_ascii_case(one),
        };
        let wanted = status
            && args
                .kind
                .as_ref()
                .is_none_or(|k| card["kind"].as_str() == Some(k))
            && (projects.is_empty()
                || card["project"]
                    .as_str()
                    .is_some_and(|p| projects.iter().any(|w| w.eq_ignore_ascii_case(p))))
            && hits.as_ref().is_none_or(|hits| hits.contains(&n));
        if !wanted {
            continue;
        }
        let summary = p99::store::summary_from(card, issues.get(&n).copied());
        found.push(
            serde_json::from_value::<Summary>(summary)
                .map_err(|e| format!("the local copy holds an odd card: {e}"))?,
        );
    }
    let more = newest(&mut found, limit);
    Ok((found, more))
}

fn soonest(found: &mut Vec<Summary>, limit: usize) -> bool {
    found.sort_by(|a, b| a.due.cmp(&b.due).then(a.id.cmp(&b.id)));
    let cut = found.len() > limit;
    found.truncate(limit);
    cut
}

fn newest(found: &mut Vec<Summary>, limit: usize) -> bool {
    found.sort_by(|a, b| b.updated_at.cmp(&a.updated_at).then(b.id.cmp(&a.id)));
    let cut = found.len() > limit;
    found.truncate(limit);
    cut
}

fn listed(
    config: &Config,
    found: Vec<Summary>,
    more: bool,
    global: &Global,
    mut spaces: Vec<Value>,
    missed: Option<Vec<Value>>,
    as_of: BTreeMap<String, String>,
) -> Result<(), String> {
    if global.json {
        let mut value = json!({"issues": found, "more": more});
        p99::card_link::add_each(value.get_mut("issues"), config, "");
        if !as_of.is_empty() {
            value["as_of"] = json!(as_of);
        }
        if spaces.len() == 1 && missed.is_none() {
            value["space"] = spaces.remove(0);
        } else if !spaces.is_empty() {
            value["spaces"] = Value::Array(spaces);
        }
        if let Some(missed) = missed {
            value["missed"] = Value::Array(missed);
        }
        return print_json(&value);
    }
    if found.is_empty() {
        println!("no cards");
    }
    let several = spaces.len() > 1;
    for item in &found {
        match item.space.as_deref().filter(|_| several) {
            Some(space) => out!("{space}  {}", summary_line(item)),
            None => out!("{}", summary_line(item)),
        }
    }
    if more {
        eprintln!("more cards follow; raise --limit");
    }
    Ok(())
}

const QUOTE_CHARS: usize = 60;

pub(crate) fn replying_to(answered: Option<(&str, &str)>) -> String {
    let Some((name, body)) = answered else {
        return "replying to a deleted comment".to_owned();
    };
    let first = body
        .lines()
        .find(|l| !l.trim().is_empty())
        .unwrap_or("")
        .trim();
    let words = if first.chars().count() <= QUOTE_CHARS {
        first.to_owned()
    } else {
        let cut: String = first.chars().take(QUOTE_CHARS).collect();
        let kept = cut.rsplit_once(' ').map_or(cut.as_str(), |(head, _)| head);
        format!("{}…", kept.trim_end())
    };
    format!("replying to {name}: {words}")
}

pub(crate) fn to_agent(
    comment: i64,
    revision: Option<i64>,
    to: Option<&str>,
    turns: Option<&[p99::turns::Turn]>,
    now: i64,
) -> Option<String> {
    let name = p99::turns::agent_name(to?);
    let place = format!("comment {comment}, revision {}", revision.unwrap_or(1));
    let state = p99::turns::on_comment(turns.unwrap_or_default(), comment)
        .and_then(|turn| p99::turns::line_of(turn, now))
        .map_or_else(String::new, |said| format!("; {said}"));
    Some(format!("said to {name} ({place}){state}"))
}

fn print_thread(thread: &Thread, links: Option<&p99::card_link::Links>) {
    let issue: &Issue = &thread.issue;
    out!(
        "{}  {}  {}",
        issue.key,
        crate::wire::kind_word(&issue.kind),
        state_text(issue.label.as_deref(), &issue.stage)
    );
    out!("{}", issue.title);
    let reporter = &issue.reporter;
    let text = |field: &str| reporter.get(field).and_then(Value::as_str).unwrap_or("");
    let agent = reporter
        .get("agent")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    out!(
        "filed by {} in {}  {}",
        who_via(
            text("username"),
            text("name"),
            agent,
            reporter.get("via").and_then(Value::as_str)
        ),
        issue.project.as_deref().unwrap_or("-"),
        when(&issue.created_at)
    );
    match links {
        Some(links) => {
            out!("link: {}", links.url);
            out!("app:  {}", links.app_url);
        }
        None => {
            if let Some(url) = &thread.url {
                out!("link: {url}");
            }
        }
    }
    if !issue.page.path.is_empty() && !issue.page.url.is_empty() {
        out!("page: {}", issue.page.url);
    }
    if let Some(assignee) = &issue.assignee {
        out!("assigned to {assignee}");
    }
    if let Some(day) = &issue.due {
        out!("{}", due_text(day, issue.overdue));
    }
    if let Some(of) = &issue.duplicate_of {
        out!("merged into {of}");
    }
    if !issue.merged.is_empty() {
        println!("merged here");
        for line in merge::merged_lines(&issue.merged) {
            out!("{line}");
        }
    }
    if let Some(board) = &issue.board {
        out!("on the board {board}");
    }
    for link in &issue.github {
        out!(
            "github {} #{} ({}): {}",
            if link.kind == "pull" {
                "pull request"
            } else {
                "issue"
            },
            link.number,
            link.rel,
            link.url
        );
    }
    if issue.label.is_some() && !issue.stage.is_empty() {
        out!("{}", crate::wire::stage_word(&issue.stage).to_lowercase());
    }
    for reached in &issue.landing.hosts {
        out!(
            "landed on {} {}  {}{}",
            reached.host,
            when(&reached.at),
            reached.sha.chars().take(8).collect::<String>(),
            reached
                .version
                .as_deref()
                .map_or(String::new(), |v| format!("  {v}"))
        );
    }
    if issue.landing.branch {
        println!("a fix sits on a branch no host carries yet");
    }
    if let Some(said) = thread.talk.as_ref().and_then(p99::turns::Talk::said) {
        out!("{said}");
    }
    if let Some(asked) = &thread.asked {
        out!("{}", crate::turns::asked_text(asked));
    }
    if !issue.body.is_empty() {
        out!("\n{}", issue.body);
    }
    if !issue.commits.is_empty() {
        println!("\ncommits");
        for commit in &issue.commits {
            out!(
                "  {} {} {}  [{}]",
                commit.sha.chars().take(8).collect::<String>(),
                commit.rel,
                commit.subject,
                commit.hosts.join(", ")
            );
        }
    }
    if !thread.attachments.is_empty() {
        println!("\nattachments");
        for a in &thread.attachments {
            out!("  {}  {}  {}  {} bytes", a.id, a.role, a.name, a.bytes);
        }
    }
    for comment in thread.comments.iter().rev() {
        let author = &comment.author;
        out!(
            "\n{} {}",
            when(&comment.created_at),
            who_via(
                author.username.as_deref().unwrap_or_default(),
                &author.name,
                author.agent,
                author.via.as_deref()
            )
        );
        if let Some(said) = to_agent(
            comment.id,
            comment.revision,
            comment.to.as_deref(),
            thread.turns.as_deref(),
            crate::client::now(),
        ) {
            out!("{said}");
        }
        if let Some(parent) = comment.parent_id {
            let answered = thread.comments.iter().find(|c| c.id == parent).map(|c| {
                let name = [
                    c.author.name.as_str(),
                    c.author.username.as_deref().unwrap_or_default(),
                ]
                .into_iter()
                .find(|s| !s.trim().is_empty())
                .unwrap_or("someone");
                (name, c.body.as_str())
            });
            out!("{}", replying_to(answered));
        }
        out!("{}", comment.body);
        if let Some(line) = voice_line(comment.voice_file, comment.voice_seconds) {
            out!("  {line}");
        }
        for id in &comment.attachments {
            if comment.voice_file != Some(*id) {
                out!("  attachment {id}");
            }
        }
        if !comment.reactions.is_empty() {
            out!("  reactions  {}", react::counts(&comment.reactions));
        }
    }
    let mut events = thread
        .events
        .iter()
        .filter(|e| !p99::card::repeats_a_comment(&e.kind, &e.detail))
        .peekable();
    if events.peek().is_some() {
        println!("\nevents");
        for e in events {
            let word = |name: &str| e.detail.get(name).and_then(Value::as_str);
            let detail = match &e.detail {
                _ if e.kind == "answer" && word("with").is_some() => {
                    let go = p99::turns::go_with(word("with").unwrap_or_default());
                    word("note").map_or(go.clone(), |note| format!("{go}: {note}"))
                }
                Value::Null => String::new(),
                Value::String(s) => s.clone(),
                other => other.to_string(),
            };
            out!(
                "  {}  {}  {}  {}",
                when(&e.at),
                who_via(
                    e.by.as_ref()
                        .and_then(|p| p.username.as_deref())
                        .or(e.actor.is_none().then_some("-"))
                        .unwrap_or_default(),
                    e.actor_name
                        .as_deref()
                        .or_else(|| e.by.as_ref().and_then(|p| p.name.as_deref()))
                        .unwrap_or_default(),
                    e.agent,
                    e.via.as_deref(),
                ),
                e.kind,
                detail
            );
        }
    }
}

fn show(config: &Config, global: &Global, args: &ShowArgs) -> Result<(), String> {
    let (mut thread, as_of, space) = match demo(global) {
        Some(d) => (d.thread(&d.space(global)?, &args.key)?, None, None),
        None => {
            let (client, account) = client_for(config, global)?;
            let key = key_of(&args.key, &account)?;
            let (mut thread, as_of) = read_thread(&client, &account, &key)?;
            if as_of.is_none() {
                let comments: Vec<_> = thread.comments.iter().map(|c| (c.id, c.revision)).collect();
                crate::turns::seen(
                    &client,
                    &account,
                    &thread.issue,
                    thread.turns.as_mut(),
                    &comments,
                );
                crate::turns::saw(&account, &thread.issue.key, thread.asked.as_ref());
            }
            (thread, as_of, Some(account))
        }
    };
    put_in_order(
        &mut thread.comments,
        &mut thread.events,
        args.order,
        !global.json,
    );
    let links = space
        .as_deref()
        .map(|space| p99::card_link::card(config, space, &thread.issue.key));
    if global.json {
        let mut value = serde_json::to_value(&thread).map_err(|e| e.to_string())?;
        value["app_links"] = app_links(&thread).into();
        if let Some(links) = &links {
            value["url"] = json!(links.url);
            value["app_url"] = json!(links.app_url);
        }
        if let Some(at) = as_of {
            value["as_of"] = json!(at);
        }
        if let Some(space) = space {
            value["space"] = json!(space);
        }
        return print_json(&value);
    }
    if let (Some(at), Some(space)) = (&as_of, &space) {
        eprintln!("{}", as_of_line(space_name(config, space), at));
    }
    print_thread(&thread, links.as_ref());
    Ok(())
}

fn read_thread(
    client: &Client,
    account: &str,
    key: &str,
) -> Result<(Thread, Option<String>), String> {
    let local = crate::local::Local::open();
    match client.thread(key) {
        Ok(thread) => {
            local.keep_read(account, &thread);
            Ok((thread, None))
        }
        Err(why) if crate::local::out_of_reach(&why) => {
            let read_at = local.copy(account)?.map(|copy| copy.read_at);
            match (local.kept_thread(account, key), read_at) {
                (Some(thread), Some(at)) => Ok((thread, Some(at))),
                _ => Err(why),
            }
        }
        Err(why) => Err(why),
    }
}

fn app_links(thread: &crate::wire::Thread) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let texts = std::iter::once(thread.issue.body.as_str())
        .chain(thread.comments.iter().map(|c| c.body.as_str()));
    let refs = thread
        .events
        .iter()
        .filter(|e| e.kind == "link")
        .filter_map(|e| e.detail.get("ref").and_then(serde_json::Value::as_str))
        .filter(|r| crate::markdown::app_link(r).is_some())
        .map(str::to_owned);
    for url in texts.flat_map(crate::markdown::app_links).chain(refs) {
        if !out.contains(&url) {
            out.push(url);
        }
    }
    out
}

pub fn due_text(day: &str, overdue: bool) -> String {
    if overdue {
        format!("overdue since {day}")
    } else {
        format!("due {day}")
    }
}

pub fn due_arg(raw: &str) -> Result<Option<String>, String> {
    const WORDS: [&str; 16] = [
        "today",
        "tomorrow",
        "mon",
        "tue",
        "wed",
        "thu",
        "fri",
        "sat",
        "sun",
        "monday",
        "tuesday",
        "wednesday",
        "thursday",
        "friday",
        "saturday",
        "sunday",
    ];
    let word = raw.trim().to_ascii_lowercase();
    match word.as_str() {
        "none" => Ok(None),
        w if crate::card::civil_day(w).is_some() || WORDS.contains(&w) => Ok(Some(word)),
        _ => Err(DUE_RULE.to_owned()),
    }
}

pub fn due_day(word: &str, today: i64) -> String {
    const DAYS: [&str; 7] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
    let day = match word {
        "today" => today,
        "tomorrow" => today + 1,
        named => match DAYS.iter().position(|d| named.starts_with(d)) {
            Some(wanted) => today + (wanted as i64 - (today + 4).rem_euclid(7)).rem_euclid(7),
            None => return word.to_owned(),
        },
    };
    crate::card::day_name(day)
}

pub const DUE_RULE: &str =
    "due must be a day like 2026-12-24, today, tomorrow, a weekday such as fri, or none";

fn edit(config: &Config, global: &Global, args: &EditArgs) -> Result<(), String> {
    if args.keys.len() > 1
        && (args.title.is_some()
            || args.text.is_some()
            || args.text_file.is_some()
            || args.project.is_some())
    {
        return Err(
            "--title, --text and --project change one card; name several only with --due or --kind"
                .into(),
        );
    }
    if let Some(project) = &args.project {
        return card::edit_project(config, global, &args.keys[0], project);
    }
    let due = args.due.as_deref().map(due_arg).transpose()?;
    let body = match (&args.text, &args.text_file) {
        (Some(text), _) => Some(text_arg(text)?),
        (None, Some(path)) if path.as_os_str() == "-" => Some(read_stdin()?.trim_end().to_owned()),
        (None, Some(path)) => Some(
            std::fs::read_to_string(path)
                .map_err(|e| format!("{}: {e}", path.display()))?
                .trim_end()
                .to_owned(),
        ),
        (None, None) => None,
    };
    let (client, space) = client_for(config, global)?;
    every_key(&args.keys, &space)?;
    let texts = [args.title.as_deref(), body.as_deref()];
    edited_media(&client, &space, &args.keys, &texts)?;
    crate::boards::each(global, &args.keys, |raw| {
        edit_one(
            &client,
            &space,
            global,
            args,
            raw,
            due.as_ref(),
            body.as_ref(),
        )
    })
}

fn edited_media(
    client: &Client,
    space: &str,
    keys: &[String],
    texts: &[Option<&str>],
) -> Result<(), String> {
    let texts: Vec<&str> = texts.iter().copied().flatten().collect();
    if client.acts().is_none() || texts.is_empty() {
        return Ok(());
    }
    let mut found = crate::local_media::unattached(&texts, &[]);
    if !found.is_empty()
        && let Ok(thread) = key_of(&keys[0], space).and_then(|key| client.thread(&key))
    {
        let stood = [thread.issue.title.as_str(), thread.issue.body.as_str()];
        let stood = crate::local_media::unattached(&stood, &[]);
        found.retain(|one| !stood.iter().any(|was| was.path == one.path));
    }
    if found.is_empty() {
        return Ok(());
    }
    Err(crate::local_media::refused(&found, &Cure::Card(keys)))
}

fn edit_one(
    client: &Client,
    space: &str,
    global: &Global,
    args: &EditArgs,
    raw: &str,
    due: Option<&Option<String>>,
    body: Option<&String>,
) -> Result<Option<crate::boards::Said>, String> {
    write_key(raw, space)?;
    let mut writes = Vec::new();
    if let Some(due) = due {
        let day = due
            .as_deref()
            .map(|word| due_day(word, crate::local::Local::open().space_day(space)));
        let change = Change {
            due: Some(due.clone()),
            ..Change::default()
        };
        writes.push((change, Pending::Due { due: day }));
    }
    if args.title.is_some() || body.is_some() {
        let change = Change {
            title: args.title.clone(),
            body: body.cloned(),
            ..Change::default()
        };
        let edit = Pending::Edit {
            title: args.title.clone(),
            body: body.cloned(),
            seen_title: None,
            seen_body: None,
        };
        writes.push((change, edit));
    }
    if let Some(kind) = &args.kind {
        let change = Change {
            kind: Some(kind.clone()),
            ..Change::default()
        };
        writes.push((change, Pending::Kind { kind: kind.clone() }));
    }
    let mut done = None;
    let mut asked = raw.to_owned();
    for (change, write) in writes {
        let wrote = offline::write(
            client,
            space,
            global,
            |key| client.change(&key_of(key, space)?, &change),
            || Draft {
                space: space.to_owned(),
                key: asked.clone(),
                write: write.clone(),
            },
        )?;
        if let Some(issue) = &wrote {
            asked = issue.key.clone();
        }
        done = wrote.or(done);
    }
    let Some(issue) = done else { return Ok(None) };
    let line = edited_lines(args, body, &issue).join("\n");
    Ok(Some(crate::boards::Said::of(&issue, line)?))
}

fn edited_lines(args: &EditArgs, body: Option<&String>, issue: &Issue) -> Vec<String> {
    let mut lines = Vec::new();
    let what: Vec<&str> = [
        args.title.as_ref().map(|_| "title"),
        body.map(|_| "details"),
    ]
    .into_iter()
    .flatten()
    .collect();
    if !what.is_empty() {
        lines.push(format!("{} edited: {}", issue.key, what.join(" and ")));
    }
    if args.due.is_some() {
        lines.push(match &issue.due {
            Some(day) => format!("{} {}", issue.key, due_text(day, issue.overdue)),
            None => format!("{} has no due date", issue.key),
        });
    }
    if args.kind.is_some() {
        lines.push(format!("{} is a {}", issue.key, issue.kind));
    }
    lines
}

fn mark(config: &Config, global: &Global, args: &MarkArgs) -> Result<(), String> {
    let (client, space) = client_for(config, global)?;
    let mark = (args.mark != "none").then(|| args.mark.clone());
    let note = crate::cli::card::optional_text(&args.note)?;
    if mark.as_deref() == Some("cross") && note.is_none() {
        return Err(MARK_NEEDS_NOTE.into());
    }
    let change = Change {
        mark: Some(mark.clone()),
        note: note.clone(),
        ..Change::default()
    };
    every_key(&args.keys, &space)?;
    crate::local_media::check(
        &client,
        &[note.as_deref().unwrap_or_default()],
        &[],
        Cure::Card(&args.keys),
    )?;
    crate::boards::each(global, &args.keys, |raw| {
        write_key(raw, &space)?;
        let done = offline::write(
            &client,
            &space,
            global,
            |key| client.change(&key_of(key, &space)?, &change),
            || Draft {
                space: space.clone(),
                key: raw.to_owned(),
                write: Pending::Mark {
                    mark: mark.clone(),
                    note: note.clone(),
                },
            },
        )?;
        let Some(issue) = done else { return Ok(None) };
        let line = mark_line(&issue.key, issue.mark.as_deref());
        Ok(Some(crate::boards::Said::of(&issue, line)?))
    })
}

pub(crate) fn every_key(keys: &[String], space: &str) -> Result<(), String> {
    keys.iter()
        .try_for_each(|raw| write_key(raw, space).map(drop))
}

pub const MARK_NEEDS_NOTE: &str = "a cross comes with --note saying why; a check needs none";

pub fn mark_line(key: &str, mark: Option<&str>) -> String {
    match mark {
        Some("check") => format!("{key} is marked ✓"),
        Some("cross") => format!("{key} is marked ✗"),
        _ => format!("{key} has no mark"),
    }
}

fn assign(config: &Config, global: &Global, args: &AssignArgs) -> Result<(), String> {
    let (keys, assignee) = args.split()?;
    let (client, space) = client_for(config, global)?;
    let change = Change {
        assignee: Some(assignee.clone()),
        ..Change::default()
    };
    every_key(keys, &space)?;
    crate::boards::each(global, keys, |raw| {
        write_key(raw, &space)?;
        let done = offline::write(
            &client,
            &space,
            global,
            |key| client.change(&key_of(key, &space)?, &change),
            || Draft {
                space: space.clone(),
                key: raw.to_owned(),
                write: Pending::Assign {
                    assignee: assignee.clone(),
                },
            },
        )?;
        let Some(issue) = done else { return Ok(None) };
        let line = match &issue.assignee {
            Some(who) => format!("{} is assigned to {who}", issue.key),
            None => format!("{} is assigned to no one", issue.key),
        };
        Ok(Some(crate::boards::Said::of(&issue, line)?))
    })
}

fn view(config: &Config, global: &Global, args: &ViewArgs) -> Result<(), String> {
    let (client, _) = client_for(config, global)?;
    let link = client.view(args.id)?;
    if !args.print {
        crate::links::launch(&link.url, "p99 view --print")?;
    }
    if global.json {
        return print_json(&json!({
            "id": link.id,
            "name": link.name,
            "type": link.content_type,
            "url": link.url,
            "opened": !args.print,
        }));
    }
    if args.print {
        out!("{}", link.url);
    } else {
        out!("opened {} in the browser", link.name);
    }
    Ok(())
}

fn download(config: &Config, global: &Global, args: &DownloadArgs) -> Result<(), String> {
    let (client, _) = client_for(config, global)?;
    let file = client.download(args.id)?;
    let target = match &args.out {
        Some(path) => path.clone(),
        None => {
            let name = Path::new(&file.name)
                .file_name()
                .and_then(|n| n.to_str())
                .filter(|n| !n.is_empty() && *n != "." && *n != "..")
                .map_or_else(|| format!("file-{}", args.id), str::to_owned);
            PathBuf::from(name)
        }
    };
    std::fs::write(&target, &file.bytes).map_err(|e| format!("{}: {e}", target.display()))?;
    if global.json {
        return print_json(&json!({
            "id": args.id,
            "name": file.name,
            "type": file.content_type,
            "bytes": file.bytes.len(),
            "path": target.display().to_string(),
        }));
    }
    out!("{} bytes saved to {}", file.bytes.len(), target.display());
    Ok(())
}

pub(crate) fn git(args: &[&str]) -> Result<String, String> {
    let out = Process::new("git")
        .args(args)
        .output()
        .map_err(|e| format!("git: {e}"))?;
    if !out.status.success() {
        let why = String::from_utf8_lossy(&out.stderr);
        return Err(format!(
            "git {}: {}",
            args.first().unwrap_or(&""),
            why.trim()
        ));
    }
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

fn announce(config: &Config, global: &Global, args: &AnnounceArgs) -> Result<(), String> {
    let (client, account) = client_for(config, global)?;
    let host = match &args.host {
        Some(host) => config.host(host)?,
        None => {
            let hosts = config.hosts_of(&account);
            match hosts.as_slice() {
                [only] => (*only).to_owned(),
                _ => return Err("name a host".into()),
            }
        }
    };
    let format = format!("--format={}", trailers::FORMAT);
    let log = match &args.rev {
        Some(range) => git(&["log", &format, range])?,
        None => git(&["log", "-n", "500", &format])?,
    };
    let items: Vec<BuildItem> = trailers::parse_log(&log)
        .into_iter()
        .map(|i| BuildItem {
            id: i.id,
            rel: i.rel.to_owned(),
            sha: i.sha,
            subject: i.subject,
        })
        .collect();
    let sha = git(&["rev-parse", "HEAD"])?.trim().to_owned();
    let branch = match &args.branch {
        Some(branch) => branch.clone(),
        None => git(&["rev-parse", "--abbrev-ref", "HEAD"])?
            .trim()
            .to_owned(),
    };
    let version = match &args.version {
        Some(version) => version.clone(),
        None => git(&["describe", "--tags", "--always"])?.trim().to_owned(),
    };
    let dirty = !git(&["status", "--porcelain"])?.trim().is_empty();
    let fixes = items.iter().filter(|i| i.rel == "fixes").count();
    let build = Build {
        sha: sha.clone(),
        branch: branch.clone(),
        version: version.clone(),
        dirty,
        host: Some(host.clone()),
        items,
    };
    client.announce(&build)?;
    if global.json {
        return print_json(&Announced {
            sha,
            branch,
            version,
            dirty,
            items: build.items.len(),
            sent: true,
        });
    }
    println!(
        "announced {} {branch} {version}{} to {host}: {} cards ({fixes} fixes)",
        sha.chars().take(8).collect::<String>(),
        if dirty { " (dirty)" } else { "" },
        build.items.len(),
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{ListArgs, Summary, due_day, key_of, newest};
    use clap::Parser;

    #[test]
    fn keys_take_a_kind_prefix_or_a_bare_number() {
        for raw in ["BUG-12", "bug-12", "12", " ftr-12 ", "VID-12"] {
            assert_eq!(key_of(raw, "main").unwrap(), "12", "{raw}");
        }
        for raw in ["", "BUG-", "BUG-x", "12abc", "-3", "../x", "XYZ-12"] {
            assert!(key_of(raw, "main").is_err(), "{raw}");
        }
    }

    #[derive(Parser)]
    struct Listing {
        #[command(flatten)]
        list: ListArgs,
    }

    fn limit(args: &[&str]) -> Result<u64, clap::Error> {
        Listing::try_parse_from(std::iter::once("list").chain(args.iter().copied()))
            .map(|l| l.list.limit)
    }

    fn item(key: &str, updated_at: &str) -> Summary {
        Summary {
            key: key.to_owned(),
            updated_at: updated_at.to_owned(),
            ..Summary::default()
        }
    }

    #[test]
    fn a_limit_is_fifty_by_default_and_any_count_from_one() {
        assert_eq!(limit(&[]).unwrap(), 50);
        assert_eq!(limit(&["--limit", "1"]).unwrap(), 1);
        assert_eq!(limit(&["--limit", "520"]).unwrap(), 520);
    }

    #[test]
    fn a_limit_of_zero_or_less_or_no_number_is_clap_s_own_error() {
        for bad in ["0", "-1", "three", ""] {
            let error = limit(&["--limit", bad]).unwrap_err();
            assert_eq!(error.exit_code(), 2, "{bad}");
        }
        let zero = limit(&["--limit", "0"]).unwrap_err().to_string();
        assert!(
            zero.starts_with("error: invalid value '0' for '--limit"),
            "{zero}"
        );
    }

    #[test]
    fn newest_keeps_the_most_recent_across_accounts_and_says_when_it_cut() {
        let mut found = vec![
            item("BUG-1", "2026-10-01"),
            item("BUG-101", "2026-10-05"),
            item("BUG-2", "2026-10-03"),
            item("BUG-102", "2026-10-02"),
            item("BUG-3", "2026-10-04"),
        ];
        assert!(newest(&mut found, 3));
        let keys: Vec<&str> = found.iter().map(|s| s.key.as_str()).collect();
        assert_eq!(keys, ["BUG-101", "BUG-3", "BUG-2"]);
    }

    #[test]
    fn newest_keeps_everything_at_or_under_the_limit() {
        let mut found = vec![item("BUG-1", "2026-10-01"), item("BUG-2", "2026-10-02")];
        assert!(!newest(&mut found, 2));
        assert_eq!(found.len(), 2);
        assert!(!newest(&mut found, 50));
        assert_eq!(found[0].key, "BUG-2");
        let mut none: Vec<Summary> = Vec::new();
        assert!(!newest(&mut none, 1));
    }

    #[test]
    fn a_due_word_turns_into_the_day_it_names_from_today() {
        let thursday = crate::card::civil_day("2026-12-24").unwrap();
        for (word, day) in [
            ("today", "2026-12-24"),
            ("tomorrow", "2026-12-25"),
            ("thu", "2026-12-24"),
            ("fri", "2026-12-25"),
            ("monday", "2026-12-28"),
            ("wed", "2026-12-30"),
            ("2027-01-02", "2027-01-02"),
        ] {
            assert_eq!(due_day(word, thursday), day, "{word}");
        }
    }

    #[test]
    fn an_authenticator_entry_carries_the_spaces_name_as_the_worker_writes_it() {
        assert_eq!(
            super::otpauth("ada@example.com", "AB", " Lab:  north & co "),
            "otpauth://totp/P99%20Lab%20north%20%26%20co:ada@example.com?secret=AB&issuer=P99%20Lab%20north%20%26%20co&algorithm=SHA1&digits=6&period=30"
        );
    }
}
