use std::cell::RefCell;

use serde_json::Value;

#[cfg(test)]
use crate::card::Lane;
use crate::card::Mark;
use crate::card::refusal;
use crate::cli::{Global, client_for, print_json};
use crate::client::Client;
use crate::config::Config;
use crate::local::{Draft, Pending};
pub use crate::one_board::raced;
use crate::one_board::{BoardQuery, OneBoard, board_lines, lane_lines, lane_named, lanes_from};
#[cfg(test)]
use crate::one_board::{LaneInfo, lane_name, meanwhile};
use crate::wire::{MoveTo, MovedCard, out};

#[derive(Debug, clap::Args)]
pub struct MoveArgs {
    #[arg(
        required = true,
        num_args = 1..,
        value_name = "KEY",
        help = "the card's key, such as BUG-12, or its number; name several to move them together"
    )]
    pub keys: Vec<String>,
    #[arg(
        long,
        value_name = "lane",
        help = "a lane's word (`new`, `planned`, `in-progress`, `validating`, `releasing`, `done`) or its name"
    )]
    pub to: String,
    #[arg(
        long,
        value_name = "KEY",
        conflicts_with = "after",
        help = "place it just above this card in its lane"
    )]
    pub before: Option<String>,
    #[arg(
        long,
        value_name = "KEY",
        help = "place it just below this card in its lane"
    )]
    pub after: Option<String>,
}

#[derive(Debug, clap::Args)]
pub struct BoardArgs {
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
        help = "only the cards with this mark, none for the ones without; repeat it for several"
    )]
    pub mark: Vec<Mark>,
    #[arg(
        long,
        value_parser = crate::wire::KINDS,
        value_name = "kind",
        help = "only the cards of this kind; repeat it for several"
    )]
    pub kind: Vec<String>,
    #[arg(
        long,
        value_name = "username|none",
        help = "only the cards assigned to this person, or none for the unassigned ones"
    )]
    pub assignee: Option<String>,
    #[arg(
        long,
        conflicts_with = "project",
        help = "every space of the config on one board, each space's lanes in turn, as the app's All spaces"
    )]
    pub all_spaces: bool,
    #[arg(
        long,
        visible_alias = "last-35-days",
        help = "every Done card in the cards, the last 35 days; without it Done carries only the cards of its period"
    )]
    pub all: bool,
    #[arg(
        long,
        group = "period",
        help = "Done lists the cards done this week, from Monday, in your time zone (the default)"
    )]
    pub this_week: bool,
    #[arg(
        long,
        group = "period",
        help = "Done lists the cards done this calendar month, in your time zone"
    )]
    pub this_month: bool,
    #[arg(
        long,
        group = "period",
        help = "Done lists the cards done this calendar year, in your time zone"
    )]
    pub this_year: bool,
    #[arg(
        long,
        value_name = "YYYY-MM-DD",
        group = "period",
        requires = "to",
        help = "Done lists the cards done from this day through --to, both days included"
    )]
    pub from: Option<String>,
    #[arg(
        long,
        value_name = "YYYY-MM-DD",
        requires = "from",
        help = "the last day of the --from range"
    )]
    pub to: Option<String>,
}

pub fn pick_of(args: &BoardArgs) -> Result<crate::done::Pick, String> {
    use crate::done::{Pick, Stretch};
    if let (Some(from), Some(to)) = (&args.from, &args.to) {
        let day = |text: &str| {
            crate::card::civil_day(text.trim()).ok_or_else(|| {
                format!("{text} isn't a day; write it as YYYY-MM-DD, such as 2026-12-03")
            })
        };
        return Ok(Pick::range(day(from)?, day(to)?));
    }
    let stretch = if args.this_month {
        Stretch::Month
    } else if args.this_year {
        Stretch::Year
    } else {
        Stretch::Week
    };
    Ok(Pick {
        stretch,
        range: None,
    })
}

#[derive(Debug, clap::Args)]
pub struct LabelsArgs {
    #[command(subcommand)]
    pub action: Option<LabelsAction>,
}

#[derive(Debug, clap::Subcommand)]
pub enum LabelsAction {
    #[command(about = "rename a lane for everyone; its word stays")]
    Rename {
        #[arg(help = "the lane's name now, or its word (validating)")]
        from: String,
        #[arg(help = "its new name")]
        to: String,
        #[arg(long, help = "kept for scripts; a lane's rename never asks")]
        yes: bool,
    },
}

fn client(config: &Config, global: &Global) -> Result<Client, String> {
    let (client, _) = client_for(config, global)?;
    Ok(client)
}

pub struct Moving<'a> {
    pub raw: &'a str,
    pub to: &'a str,
    pub before: Option<&'a str>,
    pub after: Option<&'a str>,
}

pub fn moved(
    client: &Client,
    key: &str,
    wanted: &Moving,
    seen: &RefCell<String>,
) -> Result<MovedCard, String> {
    let from = match client.waiting_from(key) {
        Some(from) => from,
        None => client
            .thread(key)?
            .issue
            .label
            .ok_or_else(|| format!("{key} shows no label; only an Owner moves cards"))?,
    };
    seen.replace(from.clone());
    let key_in = |raw: &str| crate::cli::key_of(raw, client.slug());
    client
        .move_to(&MoveTo {
            key: key.to_owned(),
            from,
            to: wanted.to.trim().to_owned(),
            board: None,
            before: wanted.before.map(key_in).transpose()?,
            after: wanted.after.map(key_in).transpose()?,
            over: None,
            under: None,
        })
        .map_err(|error| raced(client, key, wanted.to, error))
}

fn place(config: &Config, global: &Global, wanted: &Moving) -> Result<Option<Said>, String> {
    let (client, space) = client_for(config, global)?;
    let key_in = |raw: &str| crate::cli::key_of(raw, &space);
    crate::cli::write_key(wanted.raw, &space)?;
    let before = wanted.before.map(key_in).transpose()?;
    let after = wanted.after.map(key_in).transpose()?;
    let seen = RefCell::new(String::new());
    let done = crate::cli::offline::write(
        &client,
        &space,
        global,
        |key| moved(&client, &key_in(key)?, wanted, &seen),
        || Draft {
            space: space.clone(),
            key: wanted.raw.to_owned(),
            write: Pending::Move {
                from: seen.borrow().clone(),
                to: wanted.to.trim().to_owned(),
                before: before.clone(),
                after: after.clone(),
                over: None,
                under: None,
            },
        },
    )?;
    let Some(moved) = done else { return Ok(None) };
    let line = format!("{} is in {}", moved.card.key, moved.card.label);
    Ok(Some(Said::of(&moved, line)?))
}

pub fn label_move(
    config: &Config,
    global: &Global,
    raw: &str,
    to: &str,
) -> Result<Option<Said>, String> {
    let wanted = Moving {
        raw,
        to,
        before: None,
        after: None,
    };
    place(config, global, &wanted)
}

pub fn run_move(config: &Config, global: &Global, args: &MoveArgs) -> Result<(), String> {
    if args.keys.len() > 1 && (args.before.is_some() || args.after.is_some()) {
        return Err("--before and --after place one card; move several without them".into());
    }
    each(global, &args.keys, |raw| {
        let wanted = Moving {
            raw,
            to: &args.to,
            before: args.before.as_deref(),
            after: args.after.as_deref(),
        };
        place(config, global, &wanted)
    })
}

pub struct Said {
    pub json: serde_json::Value,
    pub line: String,
}

impl Said {
    pub fn of<T: serde::Serialize>(value: &T, line: String) -> Result<Said, String> {
        let json = serde_json::to_value(value).map_err(|e| e.to_string())?;
        Ok(Said { json, line })
    }
}

pub fn each(
    global: &Global,
    keys: &[String],
    mut run: impl FnMut(&str) -> Result<Option<Said>, String>,
) -> Result<(), String> {
    let many = keys.len() > 1;
    let mut said = Vec::new();
    let mut failed = None;
    for raw in keys {
        match run(raw) {
            Ok(Some(one)) => said.push(one),
            Ok(None) => {}
            Err(why) if many => {
                failed = Some(format!("{}: {why}", raw.trim()));
                break;
            }
            Err(why) => return Err(why),
        }
    }
    if global.json {
        match (many, said.as_slice()) {
            (false, [one]) => print_json(&one.json)?,
            (false, _) => {}
            (true, _) => print_json(&said.iter().map(|s| &s.json).collect::<Vec<_>>())?,
        }
    } else {
        for one in &said {
            out!("{}", one.line);
        }
    }
    failed.map_or(Ok(()), Err)
}

const DONE_PAGE: u32 = 50;

struct Shown {
    raw: Value,
    board: OneBoard,
    as_of: Option<String>,
}

fn space_board(
    config: &Config,
    global: &Global,
    args: &BoardArgs,
    account: &str,
) -> Result<Shown, String> {
    let projects = args
        .project
        .iter()
        .map(|p| crate::card::project(p))
        .collect::<Result<Vec<_>, _>>()?;
    let pick = pick_of(args)?;
    let paged = !args.all
        && matches!(
            pick.stretch,
            crate::done::Stretch::Week | crate::done::Stretch::Month
        );
    let q = BoardQuery {
        projects,
        done: paged.then_some(DONE_PAGE),
        marks: args.mark.clone(),
        ..BoardQuery::default()
    };
    let client =
        Client::for_account(config, account, &global.agent)?.keeping(crate::local::Local::open());
    let current = crate::local::Local::open().current(
        &client,
        account,
        crate::cli::space_name(config, account),
    )?;
    let (mut raw, as_of) = match current {
        Some(current) => (copied_board(current.copy.board, &q), current.as_of),
        None => (client.one_board(&q).map_err(refusal)?, None),
    };
    crate::one_board::narrow(&mut raw, &args.kind, args.assignee.as_deref());
    if let Some(cards) = raw.get_mut("cards").and_then(Value::as_array_mut) {
        crate::one_board::in_lane_order_json(cards);
    }
    let mut board: OneBoard = serde_json::from_value(raw.clone())
        .map_err(|e| format!("the Worker answered an odd board: {e}"))?;
    if let Some(figures) = board.done.as_mut() {
        crate::done::keep_marks(figures, &args.mark);
    }
    let now = crate::client::now();
    let zone = crate::done::Zone::Local;
    if global.json {
        let summary = crate::done::summary(&board, now, zone, pick);
        if !args.all {
            keep_period(&mut raw, &board, &summary);
        }
        if let Some(map) = raw.as_object_mut().filter(|_| !summary.is_null()) {
            map.insert("done".to_owned(), summary);
        }
        if let Some(at) = &as_of {
            raw["as_of"] = Value::String(at.clone());
        }
    }
    Ok(Shown { raw, board, as_of })
}

pub fn run_board(config: &Config, global: &Global, args: &BoardArgs) -> Result<(), String> {
    let pick = pick_of(args)?;
    let accounts: Vec<String> = if args.all_spaces && global.account.is_none() {
        config.accounts.keys().cloned().collect()
    } else {
        vec![crate::cli::account_of(config, global)?]
    };
    if accounts.is_empty() {
        return Err("no space yet; run p99 setup".into());
    }
    let heard = crate::cli::each_space(&accounts, |account| {
        space_board(config, global, args, account)
    });
    let several = args.all_spaces;
    let now = crate::client::now();
    let zone = crate::done::Zone::Local;
    let mut shown = Vec::new();
    let mut missed = Vec::new();
    for (account, answer) in heard {
        match answer {
            Ok(one) => shown.push((account, one)),
            Err(why) if several => missed.push((account, why)),
            Err(why) => return Err(why),
        }
    }
    if shown.is_empty()
        && let Some((_, why)) = missed.first()
    {
        return Err(why.clone());
    }
    if global.json {
        if !several {
            return print_json(&shown[0].1.raw);
        }
        let spaces: Vec<Value> = shown
            .iter()
            .map(|(account, one)| {
                let mut raw = one.raw.clone();
                raw["space"] = crate::cli::space_ref(config, account);
                raw
            })
            .collect();
        let cards: Vec<Value> = spaces
            .iter()
            .flat_map(|s| s["cards"].as_array().cloned().unwrap_or_default())
            .collect();
        let mut value = serde_json::json!({
            "spaces": spaces,
            "figures": crate::one_board::figures(&cards),
        });
        if !missed.is_empty() {
            value["missed"] = missed
                .iter()
                .map(|(account, why)| serde_json::json!({"space": account, "reason": why}))
                .collect();
        }
        return print_json(&value);
    }
    for (account, why) in &missed {
        eprintln!(
            "{} is out of reach: {why}; showing the others",
            crate::cli::space_name(config, account)
        );
    }
    for (account, one) in &shown {
        if several {
            out!("== {} ({account})", crate::cli::space_name(config, account));
        }
        if let Some(at) = &one.as_of {
            eprintln!(
                "{}",
                crate::cli::as_of_line(crate::cli::space_name(config, account), at)
            );
        }
        for line in board_lines(&one.board, now, zone, pick) {
            out!("{line}");
        }
    }
    Ok(())
}

fn copied_board(mut board: Value, q: &BoardQuery) -> Value {
    let narrowed = !q.projects.is_empty();
    if let Some(cards) = board.get_mut("cards").and_then(Value::as_array_mut) {
        cards.retain(|card| {
            (q.projects.is_empty()
                || card["project"]
                    .as_str()
                    .is_some_and(|p| q.projects.iter().any(|w| w.eq_ignore_ascii_case(p))))
                && Mark::keeps(&q.marks, card["mark"].as_str())
        });
    }
    if let Some(map) = board.as_object_mut() {
        map.remove("people");
        if narrowed {
            map.remove("done");
        }
    }
    board
}

fn keep_period(raw: &mut Value, board: &OneBoard, summary: &Value) {
    let Some(done) = board.board.lanes.iter().find(|lane| lane.closes) else {
        return;
    };
    let word = done.word.word();
    let keys: std::collections::HashSet<&str> = summary["period"]["keys"]
        .as_array()
        .map(|keys| keys.iter().filter_map(Value::as_str).collect())
        .unwrap_or_default();
    if let Some(cards) = raw.get_mut("cards").and_then(Value::as_array_mut) {
        cards.retain(|card| {
            card["status"].as_str() != Some(word)
                || card["key"].as_str().is_some_and(|key| keys.contains(key))
        });
    }
}

pub fn run_labels(config: &Config, global: &Global, args: &LabelsArgs) -> Result<(), String> {
    let client = client(config, global)?;
    let labels = client.label_list()?;
    let Some(LabelsAction::Rename { from, to, .. }) = &args.action else {
        if global.json {
            return print_json(&serde_json::json!({ "labels": labels }));
        }
        let lanes = lanes_from(&labels);
        for line in lane_lines(&labels, &lanes) {
            out!("{line}");
        }
        return Ok(());
    };
    let lanes = lanes_from(&labels);
    let label = lane_named(&labels, &lanes, from)
        .ok_or_else(|| format!("no lane is called {from}; p99 labels lists them"))?;
    let renamed = client.rename_label(label.id, to.trim())?;
    if global.json {
        return print_json(&renamed);
    }
    out!("{} is now {}", label.name, renamed.name);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn meanwhile_says_where_the_card_is_now_and_what_to_do() {
        assert_eq!(
            meanwhile("BUG-12", "Review", "Doing"),
            "BUG-12 moved to Review meanwhile; run it again to move it from there"
        );
        assert_eq!(
            meanwhile("BUG-12", "review", "Review"),
            "BUG-12 moved to review meanwhile; nothing left to move"
        );
    }

    #[test]
    fn a_lane_word_resolves_to_the_boards_name_for_it_and_a_name_stays_itself() {
        let mut lanes: Vec<LaneInfo> = Vec::new();
        assert_eq!(lane_name("validating", &lanes), "Validating");
        assert_eq!(lane_name(" in-progress ", &lanes), "In progress");
        assert_eq!(lane_name(" QA ready ", &lanes), "QA ready");
        lanes.push(LaneInfo {
            word: Lane::Validating,
            label: "Waiting on me".to_owned(),
            closes: false,
        });
        assert_eq!(lane_name("validating", &lanes), "Waiting on me");
        assert_eq!(lane_name("validating", &lanes), "Waiting on me");
        assert_eq!(lane_name("releasing", &lanes), "Releasing");
        assert_eq!(
            meanwhile("FTR-41", "Waiting on me", &lane_name("validating", &lanes)),
            "FTR-41 moved to Waiting on me meanwhile; nothing left to move"
        );
        assert_eq!(
            meanwhile("FTR-41", "Validating", &lane_name("validating", &[])),
            "FTR-41 moved to Validating meanwhile; nothing left to move"
        );
    }
}
