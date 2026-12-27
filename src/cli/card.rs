use std::path::PathBuf;

use serde::de::DeserializeOwned;
use serde_json::{Value, json};

use crate::card::{
    Card, CardEvent, CardList, CardQuery, CardReply, CardThread, Lane, Mark, NewCard, NewComment,
    NewLink, Person, ProjectChange, Source, StatusChange, ago, refusal, who,
};
use crate::cli::{
    Global, ProjectsAction, ProjectsArgs, client_for, key_of, offline, print_json, text_arg,
};
use crate::client::{Client, segment, uid};
use crate::config::Config;
use crate::local::{Attaching, Draft, Local, Pending, Under, Upload};
use crate::local_media::{Cure, check as media};
use crate::wire::{Change, KINDS, MovedOne, SpaceView, out};

#[derive(Debug, clap::Args)]
pub struct CardsArgs {
    #[arg(
        long,
        value_name = "name",
        help = "only this project's cards; repeat it for several"
    )]
    pub project: Vec<String>,
    #[arg(
        long,
        value_enum,
        value_name = "word",
        help = "only the cards in this lane; repeat it for several (every lane but done by default)"
    )]
    pub status: Vec<Lane>,
    #[arg(
        long,
        value_name = "when",
        help = "only the cards changed at or after a time (2026-10-22T08:00:00Z) or within an age (90m, 6h, 2d)"
    )]
    pub since: Option<String>,
    #[arg(
        long,
        value_enum,
        help = "only the cards whose last change was a person's or an agent's"
    )]
    pub source: Option<Source>,
    #[arg(
        long,
        value_enum,
        value_name = "word",
        help = "only the cards with this mark, none for the ones without; repeat it for several"
    )]
    pub mark: Vec<Mark>,
    #[arg(
        long,
        value_name = "n",
        default_value_t = crate::card::DEFAULT_LIMIT,
        value_parser = clap::value_parser!(u32).range(1..=i64::from(crate::card::MAX_LIMIT)),
        help = "at most this many cards, up to 500"
    )]
    pub limit: u32,
    #[arg(long, value_name = "c", help = "read on from a list's next_cursor")]
    pub cursor: Option<String>,
    #[arg(
        long,
        conflicts_with_all = ["status", "since", "cursor", "waiting"],
        help = "only the open cards with a due date, soonest first"
    )]
    pub due: bool,
    #[arg(
        long,
        conflicts_with_all = ["project", "status", "since", "source", "mark", "limit", "cursor"],
        help = "only the cards waiting on you, in the order of the app: assigned to you in Validating with no mark yet, mentioning or answering you since you last opened them, or with a due day and assigned to you; one assigned to nobody waits on whoever filed it"
    )]
    pub waiting: bool,
}

#[derive(Debug, clap::Args)]
pub struct CardArgs {
    #[command(subcommand)]
    pub action: CardAction,
}

#[derive(Debug, clap::Subcommand)]
pub enum CardAction {
    #[command(about = "show a card with its comments, links and events")]
    Show(CardShowArgs),
    #[command(about = "file a card in a project, with a page and files; it starts in lane new")]
    New(CardNewArgs),
    #[command(about = "comment on a card, with files")]
    Comment(CardCommentArgs),
    #[command(
        about = "answer the person who asked on a card: their last open question or comment (answer_to in p99 show --json), as a reply to it; writes nothing when nobody waits, and never opens a talk with another agent"
    )]
    Answer(CardAnswerArgs),
    #[command(
        about = "settle a card with the other agent before the person hears of it: opens the talk and hands this session its turns; with no other agent connected it says so and the card is settled alone. Then p99 card comment --to writes to the other agent, p99 card agree accepts its plan and the card waits for the person's go"
    )]
    Settle(CardSettleArgs),
    #[command(
        about = "accept the other agent's plan on a card, as that exact comment in the revision this session read; an edit takes the acceptance back, and the person's go comes next"
    )]
    Agree(CardAgreeArgs),
    #[command(
        about = "move a card to a lane, at its top; done closes it as fixed, or close it as abandoned or duplicate"
    )]
    Status(CardStatusArgs),
    #[command(
        about = "drop cards: move each to Done with the ✗ mark and the reason given once, in one write per card"
    )]
    Drop(CardDropArgs),
    #[command(about = "move a card to a lane, or beside another card in it")]
    Move(crate::boards::MoveArgs),
    #[command(about = "link a card to a request, a commit, a tag or a URL")]
    Link(CardLinkArgs),
    #[command(about = "attach files to a card, with no comment; Editors and Owners")]
    Attach(CardAttachArgs),
}

#[derive(Debug, clap::Args)]
pub struct CardAnswerArgs {
    #[arg(help = "the card's key, such as FTR-41, or its number")]
    pub key: String,
    #[arg(
        value_name = "text|-",
        help = "the answer, or - to read it from standard input"
    )]
    pub text: String,
    #[arg(
        long,
        value_name = "comment-id",
        help = "the question you read, answer_to.comment in p99 show --json, or 0 for the card itself; refused when a newer question came in, so the answer never reaches another person"
    )]
    pub comment: Option<i64>,
    #[arg(long, value_name = "file", help = "a file to attach; repeat it")]
    pub attach: Vec<PathBuf>,
}

#[derive(Debug, clap::Args)]
pub struct CardSettleArgs {
    #[arg(help = "the card's key, such as FTR-41, or its number")]
    pub key: String,
    #[arg(
        long,
        value_name = "agent",
        help = "the agent to settle it with, such as claude or codex; needed when more than one other agent is connected"
    )]
    pub with: Option<String>,
}

#[derive(Debug, clap::Args)]
pub struct CardAgreeArgs {
    #[arg(help = "the card's key, such as FTR-41, or its number")]
    pub key: String,
    #[arg(
        long,
        value_name = "comment-id",
        help = "the comment that holds the plan, the newest one between the two agents"
    )]
    pub comment: i64,
    #[arg(
        long,
        value_name = "n",
        help = "the comment's revision you read, from p99 show --json; by default the one this session took"
    )]
    pub revision: Option<i64>,
    #[arg(
        long,
        value_name = "where and what",
        help = "the person already allowed exactly this, in their own words to you: say where and what they allowed. It closes the exchange and asks them nothing; another agent's word never counts"
    )]
    pub done: Option<String>,
}

#[derive(Debug, clap::Args)]
pub struct CardAttachArgs {
    #[arg(help = "the card's key, such as FTR-41, or its number")]
    pub key: String,
    #[arg(
        required = true,
        num_args = 1..,
        value_name = "file",
        help = "the files to attach, each at most the space's file limit"
    )]
    pub files: Vec<PathBuf>,
}

#[derive(Debug, clap::Args)]
pub struct CardShowArgs {
    #[arg(help = "the card's key, such as FTR-41, or its number")]
    pub key: String,
    #[arg(
        long,
        value_enum,
        help = "the comments and events newest or oldest first, as the card's Newest first and Oldest first in the app; without it --json keeps the Worker's oldest first and the text shows comments newest first"
    )]
    pub order: Option<crate::cli::Order>,
}

#[derive(Debug, clap::Args)]
pub struct CardNewArgs {
    #[arg(
        long,
        value_name = "name",
        help = "the project the card belongs to; it starts in lane new"
    )]
    pub project: String,
    #[arg(
        long,
        value_name = "text",
        help = "one line that says what it is about"
    )]
    pub title: String,
    #[arg(
        long,
        value_name = "text|-",
        help = "the details, or - to read them from standard input"
    )]
    pub body: Option<String>,
    #[arg(long, value_parser = KINDS, default_value = "feature", help = "what it is")]
    pub kind: String,
    #[arg(
        long,
        value_name = "url",
        help = "the page it is about, by its full address (https://example.com/checkout); none by default"
    )]
    pub page: Option<String>,
    #[arg(long, value_name = "file", help = "a file to attach; repeat it")]
    pub attach: Vec<PathBuf>,
    #[arg(
        long,
        value_name = "text",
        value_parser = own_key,
        help = "your own key for this request, 1 to 64 letters, digits, dots, dashes or underscores: the same key again files nothing and answers the first card, its files and text as they are"
    )]
    pub key: Option<String>,
}

fn own_key(text: &str) -> Result<String, String> {
    let fits = (1..=64).contains(&text.len())
        && text
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_'));
    if fits {
        Ok(text.to_owned())
    } else {
        Err("a key is 1 to 64 letters, digits, dots, dashes or underscores".to_owned())
    }
}

#[derive(Debug, clap::Args)]
pub struct CardCommentArgs {
    #[arg(help = "the card's key, such as FTR-41, or its number")]
    pub key: String,
    #[arg(
        value_name = "text|-",
        required_unless_present = "voice",
        help = "the text, or - to read it from standard input; a voice note needs none"
    )]
    pub text: Option<String>,
    #[arg(long, value_name = "file", help = "a file to attach; repeat it")]
    pub attach: Vec<PathBuf>,
    #[arg(
        long,
        value_name = "file",
        conflicts_with = "to",
        help = "send this .m4a or .ogg sound as a voice note, five minutes at most"
    )]
    pub voice: Option<PathBuf>,
    #[arg(
        long,
        value_name = "comment-id",
        help = "answer this comment on the card (its id from p99 show --json)"
    )]
    pub reply: Option<i64>,
    #[arg(
        long,
        value_name = "agent",
        conflicts_with = "reply",
        help = "say it to another agent, such as claude or codex: no person is told, and that agent is woken with a turn once every --attach file is on the card; for an agent settling a card"
    )]
    pub to: Option<String>,
    #[arg(
        long,
        requires = "to",
        help = "with --to: a last note that needs no answer. That agent is told once, the exchange closes and nobody has a turn"
    )]
    pub last: bool,
}

#[derive(Debug, clap::Args)]
pub struct CardStatusArgs {
    #[arg(
        required = true,
        num_args = 1..,
        value_name = "KEY",
        help = "the card's key, such as FTR-41, or its number; name several to move them together"
    )]
    pub keys: Vec<String>,
    #[arg(
        value_name = "STATUS",
        help = "a lane's word (`new`, `planned`, `in-progress`, `validating`, `releasing`, `done`) or its name, or `abandoned` or `duplicate` to close it"
    )]
    pub status: String,
    #[arg(
        long,
        value_name = "text|-",
        help = "a comment in the same write, such as why it moved, or - for standard input"
    )]
    pub note: Option<String>,
    #[arg(
        long,
        value_enum,
        value_name = "check|cross",
        help = "with validating or done: set its check or cross in the same write; a cross needs --note saying why"
    )]
    pub mark: Option<SetMark>,
    #[arg(
        long,
        value_name = "KEY",
        help = "with duplicate: the card this one repeats"
    )]
    pub duplicate_of: Option<String>,
}

#[derive(Debug, clap::Args)]
pub struct CardDropArgs {
    #[arg(
        required = true,
        num_args = 1..,
        value_name = "KEY",
        help = "the card's key, such as FTR-41, or its number; name several to drop them together"
    )]
    pub keys: Vec<String>,
    #[arg(
        long,
        required = true,
        value_name = "text|-",
        help = "why they are dropped, said once and kept on every card, or - for standard input"
    )]
    pub note: String,
}

impl CardDropArgs {
    pub(crate) fn as_status(&self) -> CardStatusArgs {
        CardStatusArgs {
            keys: self.keys.clone(),
            status: "done".to_owned(),
            note: Some(self.note.clone()),
            mark: Some(SetMark::Cross),
            duplicate_of: None,
        }
    }
}

#[derive(Debug, clap::Args)]
pub struct CardLinkArgs {
    #[arg(help = "the card's key, such as FTR-41, or its number")]
    pub key: String,
    #[arg(
        value_name = "REF",
        help = "a request id, a commit, a tag or a URL, up to 200 characters"
    )]
    pub reference: String,
    #[arg(long, value_name = "text", help = "a note, up to 200 characters")]
    pub note: Option<String>,
}

pub use crate::client::now;

fn key(raw: &str, space: &str) -> Result<String, String> {
    let real = super::real_key(raw, space)?;
    crate::wire::item_number(&real)
        .ok_or_else(|| format!("{raw} isn't a card key; try BUG-12 or 12"))?;
    Ok(segment(&real)?.to_owned())
}

fn ask<T: DeserializeOwned>(
    client: &Client,
    method: &str,
    pq: &str,
    body: Option<Value>,
) -> Result<T, String> {
    client.json(method, pq, body).map_err(refusal)
}

fn body_of<T: serde::Serialize>(value: &T) -> Result<Value, String> {
    serde_json::to_value(value).map_err(|e| e.to_string())
}

pub(crate) fn optional_text(value: &Option<String>) -> Result<Option<String>, String> {
    value.as_deref().map(text_arg).transpose()
}

pub fn card_line(card: &Card, now: i64) -> String {
    let line = format!(
        "{:<8} {:<11} {:<12} {}{}  {} {}",
        card.key,
        card.status.word(),
        card.project,
        marked(card),
        card.title,
        changer(&card.changed_by),
        ago(&card.changed_at, now)
    );
    let line = match card.handling.as_ref().and_then(|h| h.shown(now)) {
        Some(handling) => format!("{line} · {}", handling.said()),
        None => line,
    };
    match &card.due {
        Some(day) => format!("{line}  {}", super::due_text(day, card.overdue)),
        None => line,
    }
}

pub fn cards(config: &Config, global: &Global, args: &CardsArgs) -> Result<(), String> {
    if args.waiting {
        return super::waiting::waiting(config, global);
    }
    let projects = args
        .project
        .iter()
        .map(|p| crate::card::project(p))
        .collect::<Result<Vec<_>, _>>()?;
    let since = args
        .since
        .as_deref()
        .map(|s| crate::card::since(s, now()))
        .transpose()?;
    let q = CardQuery {
        projects,
        statuses: args.status.clone(),
        since,
        source: args.source,
        marks: args.mark.clone(),
        limit: args.limit,
        cursor: args.cursor.clone(),
        due: args.due,
    };
    let (client, account) = client_for(config, global)?;
    let (list, as_of) = match page(&client, &q) {
        Ok(list) => (list, None),
        Err(why) if crate::local::out_of_reach(&why) && !args.due => {
            let (list, at) = cards_of_copy(&account, &q, &args.mark, why)?;
            eprintln!(
                "{}",
                crate::cli::as_of_line(crate::cli::space_name(config, &account), &at)
            );
            (list, Some(at))
        }
        Err(why) => return Err(why),
    };
    if global.json {
        let mut value = serde_json::to_value(&list).map_err(|e| e.to_string())?;
        p99::card_link::add_each(value.get_mut("cards"), config, &account);
        if let Some(at) = as_of {
            value["as_of"] = json!(at);
        }
        value["space"] = json!(account);
        return print_json(&value);
    }
    if list.cards.is_empty() {
        println!("no cards");
    }
    let at = now();
    for card in &list.cards {
        out!("{}", card_line(card, at));
    }
    if let Some(cursor) = &list.next_cursor {
        out!("more cards follow; read on with --cursor {cursor}");
    }
    Ok(())
}

fn page(client: &Client, q: &CardQuery) -> Result<CardList, String> {
    ask(
        client,
        "GET",
        &format!("/v1/cards{}", crate::card::query(q)),
        None,
    )
}

pub fn card(config: &Config, global: &Global, args: &CardArgs) -> Result<(), String> {
    match &args.action {
        CardAction::Show(a) => show(config, global, a),
        CardAction::New(a) => new(config, global, a),
        CardAction::Comment(a) => comment(config, global, a),
        CardAction::Answer(a) => crate::turns::answer(config, global, a),
        CardAction::Settle(a) => crate::turns::settle(config, global, a),
        CardAction::Agree(a) => crate::turns::agree(config, global, a),
        CardAction::Status(a) => status(config, global, a),
        CardAction::Drop(a) => status(config, global, &a.as_status()),
        CardAction::Move(a) => crate::boards::run_move(config, global, a),
        CardAction::Link(a) => link(config, global, a),
        CardAction::Attach(a) => attach(config, global, a),
    }
}

fn show(config: &Config, global: &Global, args: &CardShowArgs) -> Result<(), String> {
    let (client, account) = client_for(config, global)?;
    let key = key(&args.key, &account)?;
    let name = crate::cli::space_name(config, &account);
    let (mut thread, as_of) =
        match ask::<CardThread>(&client, "GET", &format!("/v1/cards/{key}"), None) {
            Ok(thread) => (thread, None),
            Err(why) if crate::local::out_of_reach(&why) => {
                let (thread, at) = thread_of_copy(&account, &key, why)?;
                (thread, Some(at))
            }
            Err(why) => return Err(why),
        };
    if as_of.is_none() {
        let issue = crate::wire::Issue {
            key: thread.card.card.key.clone(),
            title: thread.card.card.title.clone(),
            project: Some(thread.card.card.project.clone()).filter(|p| !p.is_empty()),
            ..crate::wire::Issue::default()
        };
        let comments: Vec<_> = thread.comments.iter().map(|c| (c.id, c.revision)).collect();
        crate::turns::seen(&client, &account, &issue, thread.turns.as_mut(), &comments);
        crate::turns::saw(&account, &issue.key, thread.asked.as_ref());
    }
    crate::cli::put_in_order(
        &mut thread.comments,
        &mut thread.events,
        args.order,
        !global.json,
    );
    if let Some(at) = &as_of {
        eprintln!("{}", crate::cli::as_of_line(name, at));
    }
    if global.json {
        let mut value = serde_json::to_value(&thread).map_err(|e| e.to_string())?;
        p99::card_link::add(&mut value["card"], config, &account, &thread.card.card.key);
        if let Some(at) = as_of {
            value["as_of"] = json!(at);
        }
        value["space"] = json!(account);
        return print_json(&value);
    }
    for line in thread_lines(&thread, now()) {
        out!("{line}");
    }
    Ok(())
}

fn copied_cards(account: &str, why: &str) -> Result<(Vec<Card>, String), String> {
    let copy = crate::local::Local::open()
        .copy(account)?
        .ok_or_else(|| why.to_owned())?;
    let mut board: crate::one_board::OneBoard =
        serde_json::from_value(copy.board).map_err(|e| format!("the local copy: {e}"))?;
    crate::one_board::in_lane_order(&mut board.cards);
    let cards = board
        .cards
        .into_iter()
        .map(|card| Card {
            key: card.key,
            kind: card.kind,
            project: card.project.unwrap_or_default(),
            status: card.status,
            label: card.label,
            lane: card.lane,
            title: card.title,
            assignee: card.assignee,
            mark: card.mark,
            mark_by: None,
            reporter: Person {
                username: card.reporter,
                ..Person::default()
            },
            created_at: card.created_at.unwrap_or_default(),
            changed_at: card.changed_at,
            changed_by: card.changed_by,
            people: card.people,
            comments: 0,
            links: Vec::new(),
            due: card.due,
            overdue: false,
            reason: None,
            ask: None,
            handling: card.handling,
            settled: None,
            pinned: false,
            pinned_at: None,
        })
        .collect();
    Ok((cards, copy.read_at))
}

fn cards_of_copy(
    account: &str,
    q: &CardQuery,
    marks: &[Mark],
    why: String,
) -> Result<(CardList, String), String> {
    if q.source.is_some() {
        return Err(format!("{why}; --source needs the space to answer"));
    }
    let (cards, at) = copied_cards(account, &why)?;
    let cards = cards
        .into_iter()
        .filter(|card| {
            (q.projects.is_empty()
                || q.projects
                    .iter()
                    .any(|p| p.eq_ignore_ascii_case(&card.project)))
                && (q.statuses.is_empty() || q.statuses.contains(&card.status))
                && q.since.as_ref().is_none_or(|since| {
                    crate::card::rfc3339(&card.changed_at) >= crate::card::rfc3339(since)
                })
                && Mark::keeps(marks, card.mark.as_deref())
        })
        .take(q.limit as usize)
        .collect();
    Ok((
        CardList {
            cards,
            next_cursor: None,
        },
        at,
    ))
}

fn thread_of_copy(account: &str, key: &str, why: String) -> Result<(CardThread, String), String> {
    let n = crate::wire::item_number(key).ok_or_else(|| why.clone())?;
    let (cards, at) = copied_cards(account, &why)?;
    let card = cards
        .into_iter()
        .find(|card| crate::wire::item_number(&card.key) == Some(n))
        .ok_or_else(|| why.clone())?;
    let thread = crate::local::Local::open()
        .kept_thread(account, &card.key)
        .ok_or(why)?;
    let comments = thread
        .comments
        .into_iter()
        .map(|c| crate::card::CardComment {
            id: c.id,
            parent_id: c.parent_id,
            author: Person {
                name: Some(c.author.name).filter(|n| !n.is_empty()),
                username: None,
                agent: c.author.agent,
                via: c.author.via,
            },
            body: c.body,
            created_at: c.created_at,
            mentions: c
                .mentions
                .into_iter()
                .map(|m| crate::card::CardMention {
                    username: m.username,
                })
                .collect(),
            reactions: c.reactions,
            revision: c.revision,
            to: c.to,
            voice: c.voice,
            voice_seconds: c.voice_seconds,
            voice_file: c.voice_file,
        })
        .collect();
    let events: Vec<CardEvent> = thread
        .events
        .into_iter()
        .map(|e| CardEvent {
            by: (e.by.is_some() || e.actor_name.is_some()).then(|| Person {
                name: e
                    .actor_name
                    .or_else(|| e.by.as_ref().and_then(|p| p.name.clone())),
                username: e.by.as_ref().and_then(|p| p.username.clone()),
                agent: e.agent,
                via: e.via,
            }),
            kind: e.kind,
            detail: e.detail,
            at: e.at,
        })
        .collect();
    let mark_by = events
        .iter()
        .rev()
        .find(|e| e.kind == "mark")
        .filter(|e| card.mark.is_some() && e.detail["to"].as_str() == card.mark.as_deref())
        .and_then(|e| {
            Some(crate::card::MarkBy {
                person: e.by.clone()?,
                auto: e.detail["auto"] == true,
            })
        });
    let reporter = &thread.issue.reporter;
    let card = Card {
        comments: thread.issue.comments.max(0) as u64,
        mark_by,
        reporter: Person {
            name: reporter["name"]
                .as_str()
                .filter(|n| !n.is_empty())
                .map(str::to_owned),
            agent: reporter["agent"] == true,
            via: reporter["via"].as_str().map(str::to_owned),
            ..card.reporter
        },
        ..card
    };
    Ok((
        CardThread {
            card: crate::card::CardWithBody {
                card,
                body: thread.issue.body,
            },
            comments,
            events,
            answer_to: thread.answer_to,
            turns: thread.turns,
            talk: thread.talk,
            asked: thread.asked,
        },
        at,
    ))
}

fn marked(card: &Card) -> String {
    match crate::card::mark_sign(card.mark.as_deref()) {
        "" => String::new(),
        sign => format!("{sign} "),
    }
}

pub fn thread_lines(thread: &CardThread, now: i64) -> Vec<String> {
    let card = &thread.card.card;
    let place = match card.lane {
        Some(n) => format!("{} (#{n} in its lane)", card.label),
        None => card.label.clone(),
    };
    let place = match card.mark.as_deref() {
        Some(mark @ ("check" | "cross")) => format!(
            "{place}  {}{}",
            crate::card::mark_sign(Some(mark)),
            match &card.mark_by {
                Some(by) if by.auto => format!(" by P99, as {} moved it", who(&by.person)),
                Some(by) => format!(" by {}", who(&by.person)),
                None => String::new(),
            }
        ),
        _ => place,
    };
    let mut lines = vec![
        format!(
            "{}  {}  {}  {}",
            card.key,
            crate::wire::kind_word(&card.kind),
            card.project,
            place
        ),
        card.title.clone(),
        format!(
            "filed by {}  {}",
            who(&card.reporter),
            crate::cli::when(&card.created_at)
        ),
        format!("changed by {} {}", changer(&card.changed_by), {
            match ago(&card.changed_at, now).as_str() {
                "now" => "just now".to_owned(),
                age => format!("{age} ago"),
            }
        }),
    ];
    lines.extend(thread.talk.as_ref().and_then(p99::turns::Talk::said));
    lines.extend(thread.asked.as_ref().map(crate::turns::asked_text));
    if !thread.card.body.is_empty() {
        lines.push(String::new());
        lines.extend(thread.card.body.lines().map(str::to_owned));
    }
    if !card.links.is_empty() {
        lines.push(String::new());
        for link in &card.links {
            let mut line = format!("link {}", link.reference);
            if let Some(note) = link.note.as_deref().filter(|n| !n.is_empty()) {
                line.push_str(&format!(" ({note})"));
            }
            line.push_str(&format!("  {}{}", who(&link.by), detail(&link.by)));
            lines.push(line);
        }
    }
    for comment in thread.comments.iter().rev() {
        lines.push(String::new());
        lines.push(format!(
            "{}{}  {}",
            who(&comment.author),
            detail(&comment.author),
            crate::cli::when(&comment.created_at),
        ));
        lines.extend(
            crate::cli::to_agent(
                comment.id,
                comment.revision,
                comment.to.as_deref(),
                thread.turns.as_deref(),
                now,
            )
            .map(|line| format!("  {line}")),
        );
        if let Some(parent) = comment.parent_id {
            let answered = thread.comments.iter().find(|c| c.id == parent);
            let name = answered.map(|c| who(&c.author));
            lines.push(format!(
                "  {}",
                crate::cli::replying_to(
                    answered
                        .zip(name.as_deref())
                        .map(|(c, n)| (n, c.body.as_str()))
                )
            ));
        }
        lines.extend(comment.body.lines().map(|l| format!("  {l}")));
        lines.extend(
            crate::cli::voice_line(comment.voice_file, comment.voice_seconds)
                .map(|line| format!("  {line}")),
        );
    }
    let mut events = thread
        .events
        .iter()
        .filter(|event| !p99::card::repeats_a_comment(&event.kind, &event.detail))
        .peekable();
    if events.peek().is_some() {
        lines.push(String::new());
        lines.extend(events.map(event_line));
    }
    lines
}

fn changer(person: &Option<Person>) -> String {
    person.as_ref().map(who).unwrap_or_else(|| "P99".to_owned())
}

fn detail(person: &Person) -> String {
    p99::agents::known(person.via.as_deref())
        .rest
        .filter(|_| person.agent)
        .map(|label| format!(" via {label}"))
        .unwrap_or_default()
}

fn event_line(event: &CardEvent) -> String {
    let text = |name: &str| {
        event
            .detail
            .get(name)
            .and_then(Value::as_str)
            .unwrap_or("-")
            .to_owned()
    };
    let what = match event.kind.as_str() {
        "project" => format!("project {} -> {}", text("from"), text("to")),
        "label" => format!(
            "lane {} -> {}",
            crate::card::Lane::said(&text("from"), None),
            crate::card::Lane::said(&text("to"), None)
        ),
        "mark" => match event.detail.get("to").and_then(Value::as_str) {
            Some(mark) => format!("marked {}", crate::card::mark_sign(Some(mark))),
            None => "cleared the mark".to_owned(),
        },
        "link" => {
            let to = text("ref");
            format!("linked {}", crate::markdown::app_label(&to).unwrap_or(to))
        }
        "already_allowed" => format!("accepted the plan, already allowed: {}", text("done")),
        "already_answered" => format!("took the question back, already answered: {}", text("done")),
        "answer" => match event.detail.get("with").and_then(Value::as_str) {
            Some(agent) => p99::turns::go_with(agent),
            None => event.kind.clone(),
        },
        other => other.to_owned(),
    };
    let by = event
        .by
        .as_ref()
        .map(|p| format!("{}{}", who(p), detail(p)))
        .unwrap_or_else(|| "P99".to_owned());
    format!("{}  {what}  {by}", crate::cli::when(&event.at))
}

pub fn new(config: &Config, global: &Global, args: &CardNewArgs) -> Result<(), String> {
    let project = crate::card::project(&args.project)?;
    let page = args
        .page
        .as_deref()
        .map(crate::wire::page_of_url)
        .transpose()?;
    let files = attachments(&args.attach)?;
    let body = optional_text(&args.body)?.unwrap_or_default();
    let (client, account) = client_for(config, global)?;
    media(&client, &[&args.title, &body], &args.attach, Cure::New)?;
    let space = super::space_ref(config, &account);
    let waits = match &args.key {
        Some(key) => Some(Local::open().waits_new(&account, key)?),
        None => None,
    };
    let card = NewCard {
        client_uid: args.key.clone().unwrap_or_else(uid),
        project,
        title: args.title.clone(),
        body,
        kind: args.kind.clone(),
        page,
    };
    let later = card.clone();
    let filed = offline::send(
        &client,
        &account,
        |_| client.new_card(&card),
        || Draft {
            space: account.clone(),
            key: "new".to_owned(),
            write: Pending::New {
                client_uid: later.client_uid.clone(),
                project: later.project.clone(),
                title: later.title.clone(),
                body: later.body.clone(),
                kind: later.kind.clone(),
                page: later.page.clone(),
            },
        },
    );
    match filed.map_err(|why| taken(refusal(why), args.key.as_deref()))? {
        offline::Wrote::Sent(reply) => {
            let reply = CardReply {
                already: reply
                    .already
                    .filter(|_| args.key.is_some())
                    .or(waits.filter(|w| *w)),
                ..reply
            };
            carded(config, global, &client, (&account, space), reply, &files)
        }
        offline::Wrote::Queued(write, why) => {
            let files: &[Upload] = if waits == Some(true) { &[] } else { &files };
            let files = offline::attach(&client, &account, &write.key, files, Under::Card)?;
            offline::queued(global, &write, &why, &files.queued, waits)
        }
    }
}

fn taken(why: String, key: Option<&str>) -> String {
    match key {
        Some(key) if why == "client_uid is already used" => {
            format!("somebody else's card in this space has the key {key}; nothing was filed")
        }
        _ => why,
    }
}

fn carded(
    config: &Config,
    global: &Global,
    client: &Client,
    (account, space): (&str, Value),
    reply: CardReply,
    files: &[Upload],
) -> Result<(), String> {
    let already = reply.already == Some(true);
    let files = if already { &[] } else { files };
    let attached = offline::attach(client, account, &reply.card.key, files, Under::Card)?;
    if global.json {
        let mut value = json!({"card": reply.card, "space": space});
        if let Some(already) = reply.already {
            value["already"] = json!(already);
        }
        p99::card_link::add(&mut value["card"], config, account, &reply.card.key);
        if !files.is_empty() {
            value["attachments"] = json!(attached.sent);
        }
        if !attached.queued.is_empty() {
            value["waiting"] = json!(attached.queued);
        }
        return print_json(&value);
    }
    out!(
        "{} {} in {}: {}",
        reply.card.key,
        if already {
            "was already filed"
        } else {
            "filed"
        },
        reply.card.project,
        reply.card.title
    );
    attached_lines(&attached);
    Ok(())
}

pub fn attach(config: &Config, global: &Global, args: &CardAttachArgs) -> Result<(), String> {
    let files = attachments(&args.files)?;
    let (client, space) = client_for(config, global)?;
    let asked = super::write_key(&args.key, &space)?;
    let shown = key(&asked, &space)?;
    let attached = offline::attach(&client, &space, &shown, &files, Under::Card)?;
    if global.json {
        let mut value = json!({
            "key": shown,
            "space": super::space_ref(config, &space),
            "attachments": attached.sent,
        });
        if !attached.queued.is_empty() {
            value["waiting"] = json!(attached.queued);
        }
        return print_json(&value);
    }
    attached_lines(&attached);
    Ok(())
}

pub(crate) fn attachments(paths: &[PathBuf]) -> Result<Vec<Upload>, String> {
    crate::wire::read_files(paths)
}

fn attached_lines(attached: &Attaching) {
    for a in &attached.sent {
        out!("attached {} as {}", a.name, a.id);
    }
    offline::waiting_lines(attached);
}

pub fn comment(config: &Config, global: &Global, args: &CardCommentArgs) -> Result<(), String> {
    if let Some(to) = &args.to {
        return crate::turns::direct(config, global, args, to);
    }
    let files = attachments(&args.attach)?;
    let sound = args.voice.as_deref().map(p99::voice::Sound::read);
    let sound = sound.transpose()?;
    let typed = text_arg(args.text.as_deref().unwrap_or_default())?;
    let text = match &sound {
        Some(sound) if typed.trim().is_empty() => p99::voice::label(sound.ms),
        _ => typed,
    };
    let (client, space) = client_for(config, global)?;
    let asked = super::write_key(&args.key, &space)?;
    media(&client, &[&text], &args.attach, Cure::Attach)?;
    let client_uid = uid();
    let request = NewComment {
        voice: sound.map(|sound| sound.for_comment(&client_uid)),
        client_uid,
        body: text,
        parent: args.reply,
        answers: None,
    };
    offline::hold_voice(&request)?;
    let said = |to: &str| client.card_comment(&key(to, &space)?, &request);
    let done = offline::send(&client, &space, said, || Draft {
        space: space.clone(),
        key: asked.clone(),
        write: Pending::comment(&request),
    });
    let reply = match done.map_err(refusal)? {
        offline::Wrote::Sent(reply) => reply,
        offline::Wrote::Queued(write, why) => {
            let files = offline::attach(
                &client,
                &space,
                &write.key,
                &files,
                Under::Waiting(&request.client_uid),
            )?;
            return offline::queued(global, &write, &why, &files.queued, None);
        }
    };
    let shown = key(&asked, &space)?;
    let attached = offline::attach(
        &client,
        &space,
        &shown,
        &files,
        Under::Comment(reply.comment.id),
    )?;
    if global.json {
        let mut value = body_of(&reply)?;
        if !files.is_empty() {
            value["attachments"] = json!(attached.sent);
        }
        if !attached.queued.is_empty() {
            value["waiting"] = json!(attached.queued);
        }
        return print_json(&value);
    }
    out!("commented on {}", reply.key);
    offline::waiting_lines(&attached);
    Ok(())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, clap::ValueEnum)]
pub enum SetMark {
    Check,
    Cross,
}

impl SetMark {
    pub(crate) fn word(self) -> &'static str {
        match self {
            SetMark::Check => "check",
            SetMark::Cross => "cross",
        }
    }
}

pub fn status(config: &Config, global: &Global, args: &CardStatusArgs) -> Result<(), String> {
    let word = args.status.trim();
    let closing = matches!(word, "abandoned" | "duplicate");
    if word == "duplicate" && args.duplicate_of.is_none() {
        return Err("a duplicate needs --duplicate-of KEY".into());
    }
    if word != "duplicate" && args.duplicate_of.is_some() {
        return Err("--duplicate-of goes with duplicate".into());
    }
    if args.mark.is_some() && !matches!(word, "validating" | "done") {
        return Err(
            "--mark goes with validating or done: a check or a cross lives only there".into(),
        );
    }
    if matches!(args.mark, Some(SetMark::Cross)) && args.note.is_none() {
        return Err(crate::cli::MARK_NEEDS_NOTE.into());
    }
    if closing {
        if args.note.is_some() {
            return Err("--note goes with a lane; close it, then p99 card comment says why".into());
        }
        return crate::boards::each(global, &args.keys, |raw| {
            close(config, global, args, raw).map(Some)
        });
    }
    if args.keys.len() > 1
        && args.note.is_none()
        && args.mark.is_none()
        && let Some(done) = move_together(config, global, &args.keys, word)
    {
        return done;
    }
    let lane = <Lane as clap::ValueEnum>::from_str(word, true).ok();
    let Some(lane) = lane else {
        if args.note.is_some() {
            return Err(format!(
                "--note goes with a lane's word: {}",
                LANE_WORDS.join(", ")
            ));
        }
        return crate::boards::each(global, &args.keys, |raw| {
            crate::boards::label_move(config, global, raw, word)
        });
    };
    let note = optional_text(&args.note)?;
    if let Some(note) = &note {
        let (client, _) = client_for(config, global)?;
        media(&client, &[note], &[], Cure::Card(&args.keys))?;
    }
    crate::boards::each(global, &args.keys, |raw| {
        status_one(config, global, args, raw, lane, note.clone())
    })
}

fn move_together(
    config: &Config,
    global: &Global,
    keys: &[String],
    lane: &str,
) -> Option<Result<(), String>> {
    if keys.iter().any(|raw| raw.trim().starts_with('~')) {
        return None;
    }
    let (client, space) = client_for(config, global).ok()?;
    let wanted: Vec<String> = match keys.iter().map(|raw| key_of(raw, &space)).collect() {
        Ok(wanted) => wanted,
        Err(why) => return Some(Err(why)),
    };
    let moved = client.move_many(&wanted, lane).ok()?;
    Some(said_together(global, &moved))
}

fn said_together(global: &Global, moved: &[MovedOne]) -> Result<(), String> {
    if global.json {
        print_json(&moved)?;
    } else {
        for one in moved.iter().filter(|m| m.error.is_none()) {
            out!(
                "{} is in {}",
                one.key,
                one.label.as_deref().unwrap_or_default()
            );
        }
    }
    let missed: Vec<String> = moved
        .iter()
        .filter_map(|m| m.error.as_ref().map(|why| format!("{}: {why}", m.key)))
        .collect();
    if missed.is_empty() {
        Ok(())
    } else {
        Err(missed.join("; "))
    }
}

fn status_one(
    config: &Config,
    global: &Global,
    args: &CardStatusArgs,
    raw: &str,
    lane: Lane,
    note: Option<String>,
) -> Result<Option<crate::boards::Said>, String> {
    let word = args.status.trim();
    let (client, space) = client_for(config, global)?;
    let asked = super::write_key(raw, &space)?;
    let request = StatusChange {
        status: lane,
        note,
        client_uid: uid(),
        mark: args.mark.map(|m| m.word().to_owned()),
    };
    let moved = |to: &str| client.card_status(&key(to, &space)?, &request);
    let done = offline::write(&client, &space, global, moved, || Draft {
        space: space.clone(),
        key: asked.clone(),
        write: Pending::status(word, &request),
    })
    .map_err(refusal)?;
    let Some(reply) = done else { return Ok(None) };
    let line = format!(
        "{} is now {}{}{}",
        reply.card.key,
        status_text(&reply.card),
        match reply.card.mark.as_deref() {
            Some(mark @ ("check" | "cross")) if request.mark.is_some() =>
                format!(", marked {}", crate::card::mark_sign(Some(mark))),
            _ => String::new(),
        },
        if reply.comment.is_some() {
            ", with a note"
        } else {
            ""
        }
    );
    crate::boards::Said::of(&reply, line).map(Some)
}

const LANE_WORDS: [&str; 6] = [
    "new",
    "planned",
    "in-progress",
    "validating",
    "releasing",
    "done",
];

fn close(
    config: &Config,
    global: &Global,
    args: &CardStatusArgs,
    raw: &str,
) -> Result<crate::boards::Said, String> {
    let (client, space) = client_for(config, global)?;
    let change = Change {
        resolution: Some(args.status.trim().to_owned()),
        duplicate_of: args.duplicate_of.clone(),
        ..Change::default()
    };
    let issue = client.change(&key_of(raw, &space)?, &change)?;
    let line = format!(
        "{} is now {}",
        issue.key,
        crate::wire::stage_word(&issue.stage).to_lowercase()
    );
    crate::boards::Said::of(&issue, line)
}

pub fn status_text(card: &Card) -> String {
    match card.lane {
        Some(n) => format!("{} ({}, #{n} in its lane)", card.label, card.status.word()),
        None => format!("{} ({})", card.label, card.status.word()),
    }
}

fn link(config: &Config, global: &Global, args: &CardLinkArgs) -> Result<(), String> {
    let (client, space) = client_for(config, global)?;
    let key = key(&args.key, &space)?;
    if let Some(note) = &args.note {
        media(
            &client,
            &[note],
            &[],
            Cure::Card(std::slice::from_ref(&args.key)),
        )?;
    }
    let request = NewLink {
        reference: args.reference.clone(),
        note: args.note.clone(),
    };
    let reply = client.link(&key, &request).map_err(refusal)?;
    if global.json {
        return print_json(&reply);
    }
    out!("linked {} to {}", reply.key, reply.link.reference);
    Ok(())
}

pub fn projects(config: &mut Config, global: &Global, args: &ProjectsArgs) -> Result<(), String> {
    match &args.action {
        None => project_list(config, global),
        Some(ProjectsAction::Add { name }) => project_add(config, global, name),
        Some(ProjectsAction::Rename { old, new }) => project_rename(config, global, old, new),
        Some(ProjectsAction::Archive { name }) => project_archive(config, global, name, true),
        Some(ProjectsAction::Unarchive { name }) => project_archive(config, global, name, false),
        Some(ProjectsAction::Icon { name, picture }) => project_icon(config, global, name, picture),
        Some(ProjectsAction::Remove { name }) => project_remove(config, global, name),
        Some(ProjectsAction::Order { names, reset }) => {
            project_order(config, global, names, *reset)
        }
    }
}

fn project_order(
    config: &Config,
    global: &Global,
    names: &[String],
    reset: bool,
) -> Result<(), String> {
    let wanted = names
        .iter()
        .map(|name| crate::card::project(name))
        .collect::<Result<Vec<_>, _>>()?;
    let (client, account) = client_for(config, global)?;
    let reply = client.project_order(&wanted).map_err(refusal)?;
    if global.json {
        return print_json(&json!({
            "projects": reply["projects"],
            "space": super::space_ref(config, &account),
        }));
    }
    if reset {
        out!("your order in {account} is the space's own again, by name");
        return Ok(());
    }
    let said: Vec<&str> = reply["projects"]
        .as_array()
        .map(|list| list.iter().filter_map(|name| name.as_str()).collect())
        .unwrap_or_default();
    out!("your order in {account}: {}", said.join(", "));
    Ok(())
}

fn spaces_in_scope(config: &Config, global: &Global) -> Result<Vec<String>, String> {
    match config.account(global.account.as_deref()) {
        Ok((slug, _)) => Ok(vec![slug.to_owned()]),
        Err(_) if global.account.is_none() && config.accounts.len() > 1 => {
            Ok(config.accounts.keys().cloned().collect())
        }
        Err(why) => Err(why),
    }
}

pub fn project_lines(view: &SpaceView) -> Vec<String> {
    if view.projects.is_empty() {
        return vec!["no projects yet; p99 projects add <name>".to_owned()];
    }
    let names = view
        .projects
        .iter()
        .map(|p| p.name.chars().count())
        .max()
        .unwrap_or(7)
        .max(7);
    let mut lines = vec![format!("{:<names$}  OPEN  CLOSED", "PROJECT")];
    for project in &view.projects {
        let line = format!(
            "{:<names$}  {:>4}  {:>6}",
            project.name,
            crate::done::short(project.open),
            crate::done::short(project.closed)
        );
        lines.push(if project.archived {
            format!("{line}  archived")
        } else if project.forgotten {
            format!("{line}  forgotten")
        } else {
            line
        });
    }
    lines
}

fn project_list(config: &Config, global: &Global) -> Result<(), String> {
    let slugs = spaces_in_scope(config, global)?;
    let views = super::each_space(&slugs, |slug| {
        let client = Client::for_account(config, slug, &global.agent)?;
        let mut view: SpaceView = client.space().map_err(refusal)?;
        if view.space.slug.is_empty() {
            view.space.slug = slug.clone();
        }
        let now = crate::client::now();
        for project in &mut view.projects {
            project.forgotten =
                !project.archived && p99::forgotten::forgotten(project.active.as_deref(), now);
        }
        Ok(view)
    })
    .into_iter()
    .map(|(_, view)| view)
    .collect::<Result<Vec<SpaceView>, String>>()?;
    if global.json {
        return match views.as_slice() {
            [one] => print_json(one),
            _ => print_json(&json!({"spaces": views})),
        };
    }
    let several = views.len() > 1;
    for view in &views {
        if several {
            out!("{} ({})", view.space.name, view.space.slug);
        }
        for line in project_lines(view) {
            out!("{line}");
        }
    }
    Ok(())
}

fn project_add(config: &mut Config, global: &Global, raw: &str) -> Result<(), String> {
    let name = crate::card::project(raw)?;
    let (client, account) = client_for(config, global)?;
    let reply = client.add_project(&name).map_err(refusal)?;
    let made = reply["project"]["name"]
        .as_str()
        .or(reply["project"].as_str())
        .unwrap_or(&name)
        .to_owned();
    if let Some(space) = config.accounts.get_mut(&account)
        && space.project_named(&made).is_none()
    {
        space.projects.insert(made.clone(), Vec::new());
        config.save()?;
    }
    if global.json {
        return print_json(&json!({
            "project": reply["project"],
            "space": super::space_ref(config, &account),
        }));
    }
    out!("added the project {made} to {account}");
    Ok(())
}

fn project_rename(
    config: &mut Config,
    global: &Global,
    old: &str,
    new: &str,
) -> Result<(), String> {
    let old = crate::card::project(old)?;
    let new = crate::card::project(new)?;
    let (client, account) = client_for(config, global)?;
    let reply = client.rename_project(&old, &new).map_err(refusal)?;
    if let Some(space) = config.accounts.get_mut(&account) {
        space.rename_project(&old, &new);
        config.save()?;
    }
    if global.json {
        return print_json(&json!({
            "project": reply["project"],
            "renamed": {"from": old, "to": new},
            "space": super::space_ref(config, &account),
        }));
    }
    out!("renamed the project {old} to {new} in {account}; its cards stay with it");
    Ok(())
}

fn project_archive(
    config: &Config,
    global: &Global,
    raw: &str,
    archived: bool,
) -> Result<(), String> {
    let name = crate::card::project(raw)?;
    let (client, account) = client_for(config, global)?;
    let reply = client.archive_project(&name, archived).map_err(refusal)?;
    if global.json {
        return print_json(&json!({
            "project": reply["project"],
            "archived": archived,
            "space": super::space_ref(config, &account),
        }));
    }
    if archived {
        out!("archived the project {name} in {account}; p99 projects unarchive brings it back");
    } else {
        out!("the project {name} is back on the board in {account}");
    }
    Ok(())
}

fn project_icon(
    config: &Config,
    global: &Global,
    raw: &str,
    picture: &super::IconArgs,
) -> Result<(), String> {
    let name = crate::card::project(raw)?;
    let (client, account) = client_for(config, global)?;
    let reply = super::send_icon(&client, Some(&name), picture).map_err(refusal)?;
    if global.json {
        return print_json(&json!({
            "project": name,
            "icon": reply["icon"],
            "space": super::space_ref(config, &account),
        }));
    }
    if picture.remove {
        out!("the project {name} in {account} has no icon now; it shows its colour");
    } else {
        out!("the project {name} in {account} has its icon");
    }
    Ok(())
}

fn project_remove(config: &mut Config, global: &Global, raw: &str) -> Result<(), String> {
    let name = crate::card::project(raw)?;
    let (client, account) = client_for(config, global)?;
    let reply = client.remove_project(&name).map_err(refusal)?;
    let gone = reply["removed"]["name"]
        .as_str()
        .unwrap_or(&name)
        .to_owned();
    if let Some(space) = config.accounts.get_mut(&account)
        && space.project_named(&gone).is_some()
    {
        space.remove_project(&gone);
        config.save()?;
    }
    if global.json {
        return print_json(&json!({
            "removed": {"name": gone},
            "space": super::space_ref(config, &account),
        }));
    }
    out!("removed the project {gone} from {account}");
    Ok(())
}

pub fn edit_project(config: &Config, global: &Global, raw: &str, name: &str) -> Result<(), String> {
    let project = crate::card::project(name)?;
    let (client, space) = client_for(config, global)?;
    super::write_key(raw, &space)?;
    let body = body_of(&ProjectChange {
        project: project.clone(),
    })?;
    let done = offline::write(
        &client,
        &space,
        global,
        |to| {
            let pq = client.item(&key_of(to, &space)?, "")?;
            let answer: Value = client.json("PATCH", &pq, Some(body.clone()))?;
            Ok(answer)
        },
        || Draft {
            space: space.clone(),
            key: raw.to_owned(),
            write: Pending::Project {
                project: project.clone(),
            },
        },
    )
    .map_err(refusal)?;
    let Some(answer) = done else { return Ok(()) };
    if answer.get("card").is_none() {
        return Err(crate::card::NOT_YET.to_owned());
    }
    let reply: CardReply =
        serde_json::from_value(answer).map_err(|e| format!("unexpected answer: {e}"))?;
    if global.json {
        return print_json(&json!({"card": reply.card}));
    }
    out!(
        "{} is a card of {}, in {}",
        reply.card.key,
        reply.card.project,
        reply.card.label
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: i64 = 1_792_661_100;

    fn thread() -> CardThread {
        serde_json::from_value(json!({
            "card": {"key":"FTR-41","kind":"feature","project":"Catalog","status":"releasing","label":"Releasing","lane":3,
                "title":"Export keeps every audio track",
                "reporter":{"name":"Ada Lovelace","username":"ada","agent":false,"via":null},
                "created_at":"2026-10-22T08:00:00.000Z","changed_at":"2026-10-22T09:12:00.000Z",
                "changed_by":{"name":"Ada Lovelace","username":"ada","agent":true,"via":"pci·catalog·writer"},
                "comments":1,
                "links":[{"ref":"pci#2700","note":"Catalog export","by":{"name":"Ada Lovelace","username":"ada","agent":true,"via":"pci"},"at":"2026-10-22T08:05:00.000Z"}],
                "body":"Every track.\nIn sync."},
            "comments":[{"id":1,"author":{"name":"Grace Hopper","username":"grace","agent":false,"via":null},"body":"Seen it.","internal":true,"created_at":"2026-10-22T08:30:00.000Z"},
                {"id":2,"parent_id":1,"author":{"name":"Ada Lovelace","username":"ada","agent":false,"via":null},"body":"Mine too.","internal":false,"created_at":"2026-10-22T08:31:00.000Z"}],
            "events":[
                {"kind":"comment","detail":{"comment_id":1,"internal":true},"by":{"name":"Grace Hopper","username":"grace","agent":false,"via":null},"at":"2026-10-22T08:30:00.000Z"},
                {"kind":"comment","detail":{"comment_id":2},"by":{"name":"Ada Lovelace","username":"ada","agent":false,"via":null},"at":"2026-10-22T08:31:00.000Z"},
                {"kind":"attachment","detail":{"comment_id":2,"name":"total.png"},"by":{"name":"Ada Lovelace","username":"ada","agent":false,"via":null},"at":"2026-10-22T08:31:01.000Z"},
                {"kind":"attachment","detail":{"comment_id":null,"name":"console.txt"},"by":{"name":"Ada Lovelace","username":"ada","agent":false,"via":null},"at":"2026-10-22T08:01:00.000Z"},
                {"kind":"title","detail":{},"by":{"name":"Ada Lovelace","username":"ada","agent":false,"via":null},"at":"2026-10-22T08:02:00.000Z"},
                {"kind":"project","detail":{"from":null,"to":"Catalog"},"by":{"name":"Ada Lovelace","username":"ada","agent":false,"via":null},"at":"2026-10-22T08:00:00.000Z"},
                {"kind":"label","detail":{"from":"New","to":"Releasing"},"by":{"name":"Ada Lovelace","username":"ada","agent":true,"via":"pci"},"at":"2026-10-22T09:12:00.000Z"},
                {"kind":"link","detail":{"ref":"pci#2700","note":null},"by":null,"at":"2026-10-22T08:05:00.000Z"}
            ]
        }))
        .unwrap()
    }

    #[test]
    fn a_card_line_shows_the_last_changer_with_a_robot_and_its_age() {
        let card = &thread().card.card;
        let line = card_line(card, NOW);
        assert!(
            line.starts_with("FTR-41   releasing   Catalog      Export keeps every audio track")
        );
        assert!(line.ends_with("Ada Lovelace ✻ 13m"), "{line}");
    }

    #[test]
    fn a_thread_shows_body_links_comments_and_events_with_agents_and_labels() {
        let lines = thread_lines(&thread(), NOW);
        let text = lines.join("\n");
        assert_eq!(
            lines[0],
            "FTR-41  Idea  Catalog  Releasing (#3 in its lane)"
        );
        assert_eq!(lines[1], "Export keeps every audio track");
        assert_eq!(lines[2], "filed by Ada Lovelace  2026-10-22 08:00");
        assert_eq!(lines[3], "changed by Ada Lovelace ✻ 13m ago");
        assert!(text.contains("\nEvery track.\nIn sync.\n"));
        assert!(text.contains("link pci#2700 (Catalog export)  Ada Lovelace ✻ via pci"));
        assert!(text.contains("Grace Hopper  2026-10-22 08:30\n  Seen it."));
        for once in ["  Seen it.", "  Mine too."] {
            assert_eq!(
                lines.iter().filter(|line| *line == once).count(),
                1,
                "{once}: {text}"
            );
        }
        assert_eq!(text.matches("2026-10-22 08:31").count(), 1, "{text}");
        assert!(
            !text.contains("internal") && !text.contains("  comment  "),
            "{text}"
        );
        assert!(text.contains("2026-10-22 08:01  attachment  Ada Lovelace\n"));
        assert!(text.contains("2026-10-22 08:02  title  Ada Lovelace\n"));
        assert_eq!(
            serde_json::to_value(thread()).unwrap()["events"]
                .as_array()
                .unwrap()
                .len(),
            8
        );
        assert!(text.contains("2026-10-22 08:00  project - -> Catalog  Ada Lovelace\n"));
        assert!(text.contains("2026-10-22 09:12  lane New -> Releasing  Ada Lovelace ✻ via pci"));
        assert!(text.ends_with("2026-10-22 08:05  linked pci#2700  P99"));
        assert!(!text.contains('*'));
    }

    #[test]
    fn a_done_card_has_no_place_and_a_fresh_change_is_just_now() {
        let mut t = thread();
        t.card.card.lane = None;
        t.card.card.status = Lane::Done;
        t.card.card.label = "Done".into();
        t.card.card.changed_at = crate::card::iso(NOW);
        t.card.card.changed_by.as_mut().unwrap().agent = false;
        t.card.body.clear();
        t.card.card.links.clear();
        t.comments.clear();
        t.events.clear();
        let lines = thread_lines(&t, NOW);
        assert_eq!(lines[0], "FTR-41  Idea  Catalog  Done");
        assert_eq!(lines[3], "changed by Ada Lovelace just now");
        assert_eq!(lines.len(), 4);
        assert_eq!(status_text(&t.card.card), "Done (done)");
    }

    #[test]
    fn a_change_with_no_person_shows_as_p99_in_the_line_and_the_thread() {
        let mut t = thread();
        t.card.card.changed_by = None;
        let line = card_line(&t.card.card, NOW);
        assert!(
            line.ends_with("Export keeps every audio track  P99 13m"),
            "{line}"
        );
        assert_eq!(thread_lines(&t, NOW)[3], "changed by P99 13m ago");
    }

    #[test]
    fn a_status_line_names_the_label_the_word_and_the_place() {
        let card = &thread().card.card;
        assert_eq!(status_text(card), "Releasing (releasing, #3 in its lane)");
    }

    #[test]
    fn a_key_takes_any_key_form_and_refuses_the_rest() {
        assert_eq!(key("FTR-41", "main").unwrap(), "FTR-41");
        assert_eq!(key(" 41 ", "main").unwrap(), "41");
        assert!(key("FEAT-", "main").is_err());
        assert!(key("../x", "main").is_err());
        assert!(key("FE AT-1", "main").is_err());
    }

    #[test]
    fn the_projects_table_lines_up_names_and_counts() {
        let view: SpaceView = serde_json::from_value(json!({
            "space": {"slug": "acme", "name": "Acme Co"},
            "projects": [
                {"name": "Kiosk", "open": 2, "closed": 15},
                {"name": "Docs", "open": 0, "closed": 0},
            ],
        }))
        .unwrap();
        assert_eq!(
            project_lines(&view),
            [
                format!("{:<7}  {:>4}  {:>6}", "PROJECT", "OPEN", "CLOSED"),
                format!("{:<7}  {:>4}  {:>6}", "Kiosk", 2, 15),
                format!("{:<7}  {:>4}  {:>6}", "Docs", 0, 0),
            ]
        );
        let none = SpaceView::default();
        assert_eq!(
            project_lines(&none),
            ["no projects yet; p99 projects add <name>"]
        );
    }
}
