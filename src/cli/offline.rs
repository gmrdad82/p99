use serde::Serialize;
use serde_json::json;

use crate::card::NewComment;
use crate::cli::{Global, named, print_json};
use crate::client::Client;
use crate::config::Config;
use crate::local::{Attaching, Draft, Flushed, Local, Outcome, Queued, Renamed, Under, Upload};
use crate::wire::out;

#[derive(Debug, clap::Args)]
pub struct QueueArgs {
    #[command(subcommand)]
    pub action: Option<QueueAction>,
}

#[derive(Debug, clap::Subcommand)]
pub enum QueueAction {
    #[command(about = "drop one waiting write; it is never sent")]
    Drop {
        #[arg(help = "the write's number, from p99 queue")]
        n: u64,
    },
}

fn line(entry: &Queued) -> String {
    format!(
        "{}  {}  {}  {}",
        entry.n,
        entry.space,
        entry.key,
        entry.write.words()
    )
}

fn kept(entry: &Queued) -> Vec<String> {
    let mut lines = Vec::new();
    if let Some(refused) = &entry.refused {
        lines.push(format!("   refused: {refused}"));
    }
    if let Some(card) = &entry.now {
        let mut said = format!(
            "   the card now: {}  {}",
            card.label.as_deref().unwrap_or("-"),
            card.title
        );
        if let Some(who) = &card.assignee {
            said.push_str(&format!("  @{who}"));
        }
        lines.push(said);
    }
    lines
}

fn tell(flushed: &Flushed, space: &str) {
    if !flushed.sent.is_empty() {
        eprintln!(
            "{}: sent {} that waited for {space} first",
            crate::NAME,
            writes(flushed.sent.len())
        );
    }
    for renamed in &flushed.renamed {
        eprintln!("{}: {}", crate::NAME, renamed_line(renamed));
    }
    for notice in &flushed.notices {
        eprintln!("{}: {notice}", crate::NAME);
    }
    for entry in &flushed.refused {
        eprintln!(
            "{}: the waiting write {} stays in the queue: {}",
            crate::NAME,
            entry.n,
            crate::wire::clean(entry.refused.as_deref().unwrap_or_default())
        );
    }
}

fn renamed_line(renamed: &Renamed) -> String {
    format!("the card filed as {} is {}", renamed.temp, renamed.key)
}

fn writes(count: usize) -> String {
    format!("{count} write{}", if count == 1 { "" } else { "s" })
}

pub(crate) enum Wrote<T> {
    Sent(T),
    Queued(Box<Queued>, String),
}

pub(crate) fn send<T>(
    client: &Client,
    space: &str,
    direct: impl FnOnce(&str) -> Result<T, String>,
    later: impl Fn() -> Draft,
) -> Result<Wrote<T>, String> {
    let card = client.acts().map(|_| later().key);
    let through = Local::open().through(client, space, direct, later)?;
    tell(&through.flushed, space);
    if let (Some(card), Ok(Outcome::Sent(_))) = (&card, &through.outcome) {
        crate::turns::wrote(client, space, card);
    }
    Ok(match through.outcome? {
        Outcome::Sent(done) => Wrote::Sent(done),
        Outcome::Queued { write, why } => Wrote::Queued(write, why),
    })
}

pub(crate) fn queued(
    global: &Global,
    write: &Queued,
    why: &str,
    files: &[Queued],
    already: Option<bool>,
) -> Result<(), String> {
    if global.json {
        let mut said = json!({"queued": true, "write": write, "why": why});
        if !files.is_empty() {
            said["attachments"] = json!(files);
        }
        if let Some(already) = already {
            said["already"] = json!(already);
        }
        return print_json(&said);
    }
    eprintln!("{}: {}", crate::NAME, crate::wire::clean(why));
    for entry in std::iter::once(write).chain(files) {
        out!("queued, not sent yet: {}", line(entry));
    }
    println!("p99 sync sends it when the space answers");
    Ok(())
}

pub(crate) fn write<T>(
    client: &Client,
    space: &str,
    global: &Global,
    direct: impl FnOnce(&str) -> Result<T, String>,
    later: impl Fn() -> Draft,
) -> Result<Option<T>, String> {
    let wrote = send(client, space, direct, &later)?;
    if let Some(agent) = client.acts() {
        let draft = later();
        p99::mailbox::Mailbox::here().note(&p99::mailbox::LogEntry {
            at: crate::card::iso(crate::client::now()),
            what: "did".to_owned(),
            space: draft.space.clone(),
            key: draft.key.clone(),
            text: draft.write.words(),
            agent,
            ..p99::mailbox::LogEntry::default()
        });
    }
    match wrote {
        Wrote::Sent(done) => Ok(Some(done)),
        Wrote::Queued(write, why) => {
            queued(global, &write, &why, &[], None)?;
            Ok(None)
        }
    }
}

pub(crate) fn hold_voice(comment: &NewComment) -> Result<(), String> {
    Local::open().hold_voice(comment)
}

pub(crate) fn attach(
    client: &Client,
    space: &str,
    key: &str,
    files: &[Upload],
    under: Under<'_>,
) -> Result<Attaching, String> {
    if files.is_empty() {
        return Ok(Attaching::default());
    }
    let done = Local::open().attach(client, space, key, files, under)?;
    tell(&done.flushed, space);
    Ok(done)
}

pub(crate) fn waiting_lines(done: &Attaching) {
    if let Some(why) = &done.why {
        eprintln!("{}: {}", crate::NAME, crate::wire::clean(why));
    }
    for entry in &done.queued {
        out!("queued, not sent yet: {}", line(entry));
    }
    if !done.queued.is_empty() {
        println!("p99 sync sends it when the space answers");
    }
}

#[derive(Debug, Serialize)]
struct Synced {
    space: String,
    read: bool,
    cards: Option<usize>,
    file: Option<String>,
    sent: Vec<Queued>,
    refused: Vec<Queued>,
    renamed: Vec<Renamed>,
    notices: Vec<String>,
    threads: usize,
    waiting: usize,
    error: Option<String>,
}

impl Synced {
    fn failed(slug: &str, why: String) -> Synced {
        Synced {
            error: Some(why),
            ..Synced::of(slug)
        }
    }

    fn of(slug: &str) -> Synced {
        Synced {
            space: slug.to_owned(),
            read: false,
            cards: None,
            file: None,
            sent: Vec::new(),
            refused: Vec::new(),
            renamed: Vec::new(),
            notices: Vec::new(),
            threads: 0,
            waiting: 0,
            error: None,
        }
    }
}

fn sync_one(
    config: &Config,
    global: &Global,
    local: &Local,
    holder: Option<&str>,
    slug: &str,
) -> Synced {
    let mut synced = Synced::of(slug);
    let done = (|| -> Result<(), String> {
        let client = Client::among(config, slug, holder, &global.agent)?;
        let flushed = local.send(&client, slug)?;
        synced.sent = flushed.sent;
        synced.renamed = flushed.renamed;
        synced.notices = flushed.notices;
        if let Some(why) = flushed.stopped {
            synced.error = Some(why);
        }
        let name = config.accounts.get(slug).map_or(slug, |s| s.title(slug));
        let before = local.copy(slug).ok().flatten().map(|copy| copy.board);
        let moved = local.people_moved(&client, slug).unwrap_or(None);
        let copy = if moved == Some(true) {
            local.whole(&client, slug, name)?
        } else {
            local.catch_up(&client, slug, name)?
        };
        if moved.is_none() {
            let _ = local.people(&client, slug);
        }
        synced.threads = local.fill_threads(&client, slug, &copy.board, before.as_ref());
        synced.read = true;
        synced.cards = Some(copy.board["cards"].as_array().map_or(0, Vec::len));
        synced.file = Some(local.db_file().display().to_string());
        Ok(())
    })();
    if let Err(why) = done {
        synced.error.get_or_insert(why);
    }
    match local.queue() {
        Ok(queue) => {
            let mine = queue.into_iter().filter(|w| w.space == slug);
            let (held, waiting): (Vec<_>, Vec<_>) = mine.partition(|w| w.refused.is_some());
            synced.refused = held;
            synced.waiting = waiting.len();
        }
        Err(why) => {
            synced.error.get_or_insert(why);
        }
    }
    synced
}

pub fn sync(config: &Config, global: &Global) -> Result<(), String> {
    let slugs: Vec<String> = match named(global) {
        Some(name) => vec![config.account(Some(name))?.0.to_owned()],
        None => config.accounts.keys().cloned().collect(),
    };
    if slugs.is_empty() {
        return Err("no space yet; run p99 setup".into());
    }
    let holder = crate::config::key_holder(config)?;
    let local = Local::open();
    let held: Vec<&str> = config.accounts.keys().map(String::as_str).collect();
    let left = local.keep_only(&held)?;
    let done: Vec<Synced> = super::each_space(&slugs, |slug| {
        Ok(sync_one(config, global, &local, holder.as_deref(), slug))
    })
    .into_iter()
    .map(|(slug, synced)| synced.unwrap_or_else(|why| Synced::failed(slug, why)))
    .collect();
    if global.json {
        print_json(&json!({"spaces": done, "left": left}))?;
    } else {
        for slug in &left {
            out!("{slug}: no longer in the config; its local copy is removed");
        }
        for space in &done {
            match space.cards {
                Some(cards) => out!(
                    "{}: copy refreshed, {cards} cards on the board; sent {}",
                    space.space,
                    writes(space.sent.len())
                ),
                None => out!(
                    "{}: copy left as it was; sent {}",
                    space.space,
                    writes(space.sent.len())
                ),
            }
            for renamed in &space.renamed {
                out!("{}: {}", space.space, renamed_line(renamed));
            }
            for notice in &space.notices {
                out!("{}: {notice}", space.space);
            }
            if space.waiting > 0 {
                out!("{}: {} still to send", space.space, writes(space.waiting));
            }
            for entry in &space.refused {
                out!("{}", line(entry));
                for said in kept(entry) {
                    out!("{said}");
                }
            }
        }
    }
    let failed: Vec<String> = done
        .iter()
        .filter_map(|s| s.error.as_ref().map(|why| format!("{}: {why}", s.space)))
        .collect();
    if failed.is_empty() {
        Ok(())
    } else {
        Err(failed.join("; "))
    }
}

pub fn queue(global: &Global, args: &QueueArgs) -> Result<(), String> {
    let local = Local::open();
    if let Some(QueueAction::Drop { n }) = args.action {
        let dropped = local.drop_write(n)?;
        if global.json {
            return print_json(&json!({"dropped": dropped}));
        }
        out!("dropped {}", line(&dropped));
        return Ok(());
    }
    let mut waiting = local.queue()?;
    if let Some(name) = named(global) {
        waiting.retain(|w| w.space == name);
    }
    if global.json {
        return print_json(&json!({"writes": waiting}));
    }
    if waiting.is_empty() {
        println!("nothing waits to be sent");
    }
    for entry in &waiting {
        out!("{}", line(entry));
        for said in kept(entry) {
            out!("{said}");
        }
    }
    Ok(())
}
