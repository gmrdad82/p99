use serde_json::{Value, json};

use crate::cli::{Global, away_line, chosen, each_space, named, space_name};
use p99::client::Client;
use p99::config::Config;
use p99::connections::{
    Connect, Connected, Connection, ENDED_BY_OLD, Shared, SharedConnection, handle_of,
};
use p99::door;
use p99::wire::{out, print_json};

const PERSON_ENDS: &str = "only a person changes what Claude or ChatGPT may use; run it without --agent, at your own terminal";
const NAME_ONE: &str = "name the space with --space, by the name p99 spaces shows";

#[derive(clap::Args)]
pub struct Args {
    #[command(subcommand)]
    pub action: Option<Action>,
}

#[derive(clap::Subcommand)]
pub enum Action {
    #[command(
        about = "show how to connect Claude, Claude Code, ChatGPT or Codex: the one address to paste and the steps for each. With an id and --space, let that connection use one more of your spaces"
    )]
    Add {
        #[arg(
            value_name = "ID",
            help = "the connection that gets the space named with --space, as p99 connections lists it"
        )]
        id: Option<i64>,
    },
    #[command(
        about = "take the space named with --space off a connection; its other spaces stay, and without the last one the connection ends"
    )]
    Remove {
        #[arg(
            value_name = "ID",
            help = "the connection's id, as p99 connections lists it"
        )]
        id: i64,
    },
    #[command(
        about = "disconnect one in every space, by the id p99 connections shows; its next call is refused. With --space, end the one with that id in that space's own list, there only"
    )]
    End {
        #[arg(
            value_name = "ID",
            help = "the connection's id, as p99 connections lists it"
        )]
        id: i64,
    },
}

struct Heard {
    space: String,
    name: String,
    connected: Connected,
}

struct Read {
    shared: Result<Shared, String>,
    heard: Vec<Heard>,
    missed: Vec<Value>,
}

pub fn run(args: &Args, global: &Global) -> Result<(), String> {
    let config = Config::load()?;
    match &args.action {
        None => show(&read(&config, global)?, global),
        Some(Action::Add { id: None }) => help(&read(&config, global)?, global),
        Some(Action::Add { id: Some(id) }) => {
            let (door, token) = person(&config, global)?;
            let rows = chosen(&config, global)?;
            let (Some(_), [(slug, entry)]) = (named(global), rows.as_slice()) else {
                return Err(NAME_ONE.to_owned());
            };
            let client = Client::for_account(&config, slug, &global.agent)?;
            if client.actor.agent {
                return Err(PERSON_ENDS.to_owned());
            }
            let handle = entry.handle_of(slug);
            p99::connections::add_space(&door, &token, &client, handle, *id)
                .map_err(|why| refused(&config, why))?;
            added(*id, handle, space_name(&config, slug), false, global)
        }
        Some(Action::Remove { id }) => {
            let (door, token) = person(&config, global)?;
            let space = named(global).ok_or(NAME_ONE)?;
            let gone =
                door::drop_connection_space_at(&door, &token, *id, &handle_of(&config, space))
                    .map_err(|why| refused(&config, why))?;
            removed(
                *id,
                &gone.space,
                gone.left,
                space_name(&config, space),
                false,
                global,
            )
        }
        Some(Action::End { id }) => match named(global) {
            Some(_) => end_in_space(&config, *id, global),
            None => {
                let (door, token) = person(&config, global)?;
                door::end_connection_at(&door, &token, *id).map_err(|why| refused(&config, why))?;
                ended(None, *id, false, global)
            }
        },
    }
}

pub fn sample(args: &Args, global: &Global) -> Result<(), String> {
    let core = p99::api::Core::open_demo(|_| {});
    let wanted = named(global);
    let mut heard = Vec::new();
    for space in core.spaces() {
        if wanted.is_none_or(|w| w == space.slug) {
            heard.push(Heard {
                connected: core.connections(&space.slug).map_err(|e| e.message)?,
                space: space.slug,
                name: space.name,
            });
        }
    }
    if heard.is_empty() {
        return Err(format!(
            "the sample data has no space called {}",
            wanted.unwrap_or_default()
        ));
    }
    if args.action.as_ref().is_some_and(changes) && global.agent.is_some() {
        return Err(PERSON_ENDS.to_owned());
    }
    let one = || match (wanted, heard.as_slice()) {
        (Some(_), [one]) => Ok(one),
        _ => Err(NAME_ONE.to_owned()),
    };
    match &args.action {
        None | Some(Action::Add { id: None }) => {
            let shared = core.shared_connections().map_err(|e| e.message)?;
            let read = Read {
                shared: shared.ok_or_else(String::new),
                heard,
                missed: Vec::new(),
            };
            match args.action {
                None => show(&read, global),
                Some(_) => help(&read, global),
            }
        }
        Some(Action::Add { id: Some(id) }) => {
            let one = one()?;
            core.add_to_connection(*id, &one.space)
                .map_err(|e| e.message)?;
            added(*id, &one.space, &one.name, true, global)
        }
        Some(Action::Remove { id }) => {
            let one = one()?;
            let gone = core
                .remove_from_connection(*id, &one.space)
                .map_err(|e| e.message)?;
            removed(*id, &one.space, gone.left, &one.name, true, global)
        }
        Some(Action::End { id }) if wanted.is_none() => {
            core.end_shared_connection(*id).map_err(|e| e.message)?;
            ended(None, *id, true, global)
        }
        Some(Action::End { id }) => {
            let one = one()?;
            core.end_connection(&one.space, *id)
                .map_err(|e| e.message)?;
            ended(Some((&one.space, &one.name)), *id, true, global)
        }
    }
}

fn changes(action: &Action) -> bool {
    !matches!(action, Action::Add { id: None })
}

fn person(config: &Config, global: &Global) -> Result<(String, String), String> {
    if p99::config::agent(&global.agent, &config.me).0 {
        return Err(PERSON_ENDS.to_owned());
    }
    crate::signin::session(config)
}

fn refused(config: &Config, why: String) -> String {
    if why == door::SIGNED_OUT {
        crate::signin::ended(config.clone(), &why)
    } else {
        crate::card::refusal(why)
    }
}

fn read(config: &Config, global: &Global) -> Result<Read, String> {
    let shared = match crate::signin::session(config) {
        Ok((door, token)) => {
            door::connections_at(&door, &token).map_err(|why| refused(config, why))
        }
        Err(why) => Err(why),
    };
    let slugs: Vec<&String> = chosen(config, global)?.into_iter().map(|r| r.0).collect();
    if slugs.is_empty() {
        return match shared {
            Ok(shared) => Ok(Read {
                shared: Ok(shared),
                heard: Vec::new(),
                missed: Vec::new(),
            }),
            Err(_) => Err("no space yet; run p99 setup".into()),
        };
    }
    let holder = p99::config::key_holder(config)?;
    let answers = each_space(&slugs, |slug| {
        Client::among(config, slug, holder.as_deref(), &global.agent)?.connections()
    });
    let mut heard = Vec::new();
    let mut away = Vec::new();
    for (slug, answer) in answers {
        let name = space_name(config, slug).to_owned();
        match answer {
            Ok(connected) => heard.push(Heard {
                space: slug.to_string(),
                name,
                connected,
            }),
            Err(why) => away.push((slug, name, why)),
        }
    }
    if heard.is_empty() && (shared.is_err() || named(global).is_some()) {
        return Err(crate::card::refusal(away.swap_remove(0).2));
    }
    let at = p99::client::now();
    let missed = away
        .into_iter()
        .map(|(slug, name, why)| {
            let reason = if p99::local::out_of_reach(&why) || p99::reach::paused(&why).is_some() {
                let reason = p99::reach::Reach::of(Some(&why), at).said();
                if !global.json {
                    eprintln!("{}", away_line(&name, &why, &reason));
                }
                reason
            } else {
                let reason = crate::card::refusal(why);
                if !global.json {
                    eprintln!("{name}: {reason}");
                }
                reason
            };
            json!({ "space": slug, "reason": reason })
        })
        .collect();
    Ok(Read {
        shared,
        heard,
        missed,
    })
}

fn end_in_space(config: &Config, id: i64, global: &Global) -> Result<(), String> {
    let rows = chosen(config, global)?;
    let slug = rows.first().ok_or(NAME_ONE)?.0;
    let client = Client::for_account(config, slug, &global.agent)?;
    if client.actor.agent {
        return Err(PERSON_ENDS.to_owned());
    }
    client.end_connection(id).map_err(crate::card::refusal)?;
    ended(Some((slug, space_name(config, slug))), id, false, global)
}

fn told(mut value: Value, said: &str, sample: bool, global: &Global) -> Result<(), String> {
    if global.json {
        if sample {
            value["sample"] = json!(true);
        }
        return print_json(&value);
    }
    out!("{said}");
    Ok(())
}

fn ended(
    space: Option<(&str, &str)>,
    id: i64,
    sample: bool,
    global: &Global,
) -> Result<(), String> {
    let (value, said) = match space {
        Some((space, name)) => (
            json!({ "space": space, "id": id, "ended": true }),
            format!("{name}: connection {id} is ended there; its next call is refused"),
        ),
        None => (
            json!({ "id": id, "ended": true }),
            format!("connection {id} is ended in every space; its next call is refused"),
        ),
    };
    told(value, &said, sample, global)
}

fn added(id: i64, space: &str, name: &str, sample: bool, global: &Global) -> Result<(), String> {
    told(
        json!({ "id": id, "space": space, "added": true }),
        &format!("connection {id} may use {name} from now on"),
        sample,
        global,
    )
}

fn removed(
    id: i64,
    space: &str,
    left: i64,
    name: &str,
    sample: bool,
    global: &Global,
) -> Result<(), String> {
    let said = if left == 0 {
        format!("connection {id} can no longer use {name}; it was its last space, so it is ended")
    } else {
        format!("connection {id} can no longer use {name}")
    };
    told(
        json!({ "id": id, "space": space, "ended": true, "left": left }),
        &said,
        sample,
        global,
    )
}

fn answer(read: &Read, rows: Vec<Value>) -> Result<(), String> {
    let mut value = json!({ "shared": read.shared.as_ref().ok(), "spaces": rows });
    if let Err(why) = &read.shared {
        value["shared_why"] = json!(why);
    }
    if !read.missed.is_empty() {
        value["missed"] = json!(read.missed);
    }
    print_json(&value)
}

fn show(read: &Read, global: &Global) -> Result<(), String> {
    if global.json {
        let rows = read
            .heard
            .iter()
            .map(|h| {
                json!({
                    "space": h.space,
                    "name": h.name,
                    "everyone": h.connected.everyone,
                    "address": h.connected.connect.as_ref().map(|c| &c.address),
                    "connections": h.connected.connections,
                })
            })
            .collect();
        return answer(read, rows);
    }
    let whole = named(global).is_none();
    let linked = |h: &Heard| h.connected.connect.as_ref().is_some_and(|c| c.shared);
    let linked_here = read.heard.iter().any(linked);
    match &read.shared {
        Ok(shared) if whole => {
            out!("Your connections ({})", shared.connect.address);
            if shared.connections.is_empty() {
                out!("  you aren't connected through Claude or ChatGPT");
            }
            for c in &shared.connections {
                out!("{}", shared_line(c));
            }
        }
        Err(why) if whole && (linked_here || why != crate::signin::NO_SHARED) => {
            out!("Your connections: {why}");
        }
        _ => {}
    }
    let hides = whole && read.shared.is_ok();
    for h in &read.heard {
        let rows: Vec<&Connection> = h
            .connected
            .connections
            .iter()
            .filter(|c| !(hides && c.shared && c.yours))
            .collect();
        let linked = linked(h);
        if whole && linked && rows.is_empty() {
            continue;
        }
        let whose = match (h.connected.everyone, hides && linked) {
            (true, true) => "everyone else's",
            (true, false) => "everyone's",
            (false, _) => "yours",
        };
        out!("{} ({}): {whose}", h.name, h.space);
        if rows.is_empty() {
            out!("  no one is connected through Claude or ChatGPT");
        }
        for c in rows {
            out!("{}", line(c));
        }
    }
    out!("p99 connections add shows how to connect Claude or ChatGPT");
    Ok(())
}

fn day(at: &str) -> &str {
    at.get(..10).unwrap_or(at)
}

fn state(ended: Option<&str>, used: Option<&str>) -> String {
    match (ended, used) {
        (Some(at), _) => format!("ended {}: {ENDED_BY_OLD}", day(at)),
        (None, Some(at)) => format!(
            "last used {} {} UTC",
            day(at),
            at.get(11..16).unwrap_or_default()
        ),
        (None, None) => "not used yet".to_owned(),
    }
}

fn shared_line(c: &SharedConnection) -> String {
    let spaces: Vec<String> = c
        .live()
        .map(|s| format!("{} ({})", s.name, s.space))
        .collect();
    let uses = if spaces.is_empty() {
        String::new()
    } else {
        format!("  uses {}", spaces.join(", "))
    };
    format!(
        "{:>4}  {}  since {}  {}{uses}",
        c.id,
        c.client,
        day(&c.started_at),
        state(c.ended_at.as_deref(), c.last_used_at.as_deref())
    )
}

fn line(c: &Connection) -> String {
    let who = match &c.person.username {
        Some(username) => format!("{} @{username}", c.person.name),
        None => c.person.name.clone(),
    };
    let yours = if c.yours { " (you)" } else { "" };
    format!(
        "{:>4}  {}  {who}{yours}  since {}  {}",
        c.id,
        c.client,
        day(&c.started_at),
        state(c.ended_at.as_deref(), c.last_used_at.as_deref())
    )
}

fn help(read: &Read, global: &Global) -> Result<(), String> {
    if global.json {
        let rows = read
            .heard
            .iter()
            .map(|h| json!({ "space": h.space, "name": h.name, "connect": h.connected.connect }))
            .collect();
        return answer(read, rows);
    }
    let shared = read.shared.as_ref().ok().map(|s| &s.connect).or_else(|| {
        read.heard
            .iter()
            .filter_map(|h| h.connected.connect.as_ref())
            .find(|c| c.shared)
    });
    let mut first = true;
    let mut gap = || {
        if !std::mem::take(&mut first) {
            out!("");
        }
    };
    if let Some(connect) = shared {
        gap();
        steps(connect, true);
    }
    for h in &read.heard {
        match &h.connected.connect {
            Some(connect) if connect.shared => {}
            Some(connect) => {
                gap();
                steps(connect, false);
            }
            None => {
                gap();
                out!(
                    "{}: this space has no address of its own, so Claude and ChatGPT can't reach it",
                    h.name
                );
            }
        }
    }
    Ok(())
}

fn steps(connect: &Connect, shared: bool) {
    out!("{}: {}", connect.name, connect.address);
    if shared {
        out!("  one address for all your spaces; you tick the ones it may use when you sign in");
    }
    for way in &connect.ways {
        out!("\n  {}", way.client);
        if let Some(note) = &way.note {
            out!("  {note}");
        }
        for (n, step) in way.steps.iter().enumerate() {
            out!("    {}. {step}", n + 1);
            if let (0, Some(command)) = (n, &way.command) {
                out!("       {command}");
            }
        }
    }
}
