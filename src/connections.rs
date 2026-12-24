use serde_json::{Value, json};

use crate::cli::{Global, away_line, chosen, each_space, space_name};
use p99::client::Client;
use p99::config::Config;
use p99::connections::{Connect, Connected, Connection, ENDED_BY_OLD};
use p99::wire::{out, print_json};

const PERSON_ENDS: &str =
    "only a person disconnects Claude or ChatGPT; run it without --agent, at your own terminal";

#[derive(clap::Args)]
pub struct Args {
    #[command(subcommand)]
    pub action: Option<Action>,
}

#[derive(clap::Subcommand)]
pub enum Action {
    #[command(
        about = "show how to connect Claude or ChatGPT: the space's address to paste and the steps for each"
    )]
    Add,
    #[command(
        about = "disconnect one, by the id p99 connections shows; its next call is refused. With more than one space, name it with --space"
    )]
    End {
        #[arg(
            value_name = "ID",
            help = "the connection's id, as p99 connections lists it"
        )]
        id: i64,
    },
}

pub struct Heard {
    pub space: String,
    pub name: String,
    pub connected: Connected,
}

pub fn run(args: &Args, global: &Global) -> Result<(), String> {
    let config = Config::load()?;
    match &args.action {
        None => read(&config, global).and_then(|(heard, missed)| show(&heard, &missed, global)),
        Some(Action::Add) => {
            read(&config, global).and_then(|(heard, missed)| help(&heard, &missed, global))
        }
        Some(Action::End { id }) => end(&config, *id, global),
    }
}

pub fn sample(args: &Args, global: &Global) -> Result<(), String> {
    let core = p99::api::Core::open_demo(|_| {});
    let wanted = crate::cli::named(global);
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
    match &args.action {
        None => show(&heard, &[], global),
        Some(Action::Add) => help(&heard, &[], global),
        Some(Action::End { id }) => {
            if global.agent.is_some() {
                return Err(PERSON_ENDS.to_owned());
            }
            let [one] = heard.as_slice() else {
                return Err(name_one(heard.iter().map(|h| h.space.as_str())));
            };
            core.end_connection(&one.space, *id)
                .map_err(|e| e.message)?;
            ended(&one.space, &one.name, *id, true, global)
        }
    }
}

fn read(config: &Config, global: &Global) -> Result<(Vec<Heard>, Vec<Value>), String> {
    let slugs: Vec<&String> = chosen(config, global)?.into_iter().map(|r| r.0).collect();
    if slugs.is_empty() {
        return Err("no space yet; run p99 setup".into());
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
    if heard.is_empty() {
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
    Ok((heard, missed))
}

fn name_one<'a>(spaces: impl Iterator<Item = &'a str>) -> String {
    format!(
        "an id belongs to one space; name it with --space: {}",
        spaces.collect::<Vec<_>>().join(", ")
    )
}

fn end(config: &Config, id: i64, global: &Global) -> Result<(), String> {
    let rows = chosen(config, global)?;
    let slug = match rows.as_slice() {
        [] => return Err("no space yet; run p99 setup".into()),
        [one] => one.0,
        _ => return Err(name_one(rows.iter().map(|r| r.0.as_str()))),
    };
    let client = Client::for_account(config, slug, &global.agent)?;
    if client.actor.agent {
        return Err(PERSON_ENDS.to_owned());
    }
    client.end_connection(id).map_err(crate::card::refusal)?;
    ended(slug, space_name(config, slug), id, false, global)
}

fn ended(space: &str, name: &str, id: i64, sample: bool, global: &Global) -> Result<(), String> {
    if global.json {
        let mut value = json!({ "space": space, "id": id, "ended": true });
        if sample {
            value["sample"] = json!(true);
        }
        return print_json(&value);
    }
    out!("{name}: connection {id} is ended; its next call is refused");
    Ok(())
}

fn answer(rows: Vec<Value>, missed: &[Value]) -> Result<(), String> {
    let mut value = json!({ "spaces": rows });
    if !missed.is_empty() {
        value["missed"] = json!(missed);
    }
    print_json(&value)
}

fn show(heard: &[Heard], missed: &[Value], global: &Global) -> Result<(), String> {
    if global.json {
        let rows = heard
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
        return answer(rows, missed);
    }
    for h in heard {
        let whose = if h.connected.everyone {
            "everyone's"
        } else {
            "yours"
        };
        out!("{} ({}): {whose}", h.name, h.space);
        if h.connected.connections.is_empty() {
            out!("  no one is connected through Claude or ChatGPT");
        }
        for c in &h.connected.connections {
            out!("{}", line(c));
        }
    }
    out!("p99 connections add shows how to connect Claude or ChatGPT");
    Ok(())
}

fn line(c: &Connection) -> String {
    let day = |at: &str| at.get(..10).unwrap_or(at).to_owned();
    let who = match &c.person.username {
        Some(username) => format!("{} @{username}", c.person.name),
        None => c.person.name.clone(),
    };
    let yours = if c.yours { " (you)" } else { "" };
    let state = match (&c.ended_at, &c.last_used_at) {
        (Some(at), _) => format!("ended {}: {ENDED_BY_OLD}", day(at)),
        (None, Some(at)) => format!(
            "last used {} {} UTC",
            day(at),
            at.get(11..16).unwrap_or_default()
        ),
        (None, None) => "not used yet".to_owned(),
    };
    format!(
        "{:>4}  {}  {who}{yours}  since {}  {state}",
        c.id,
        c.client,
        day(&c.started_at)
    )
}

fn help(heard: &[Heard], missed: &[Value], global: &Global) -> Result<(), String> {
    if global.json {
        let rows = heard
            .iter()
            .map(|h| json!({ "space": h.space, "name": h.name, "connect": h.connected.connect }))
            .collect();
        return answer(rows, missed);
    }
    for (at, h) in heard.iter().enumerate() {
        if at > 0 {
            out!("");
        }
        match &h.connected.connect {
            Some(connect) => steps(connect),
            None => out!(
                "{}: this space has no address of its own, so Claude and ChatGPT can't reach it",
                h.name
            ),
        }
    }
    Ok(())
}

fn steps(connect: &Connect) {
    out!("{}: {}", connect.name, connect.address);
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
