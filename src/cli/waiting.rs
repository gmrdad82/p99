use super::{Global, client_for, key_of, offline, print_json, write_key};
use crate::config::{Config, Order};
use crate::local::{Draft, Local, Pending};
use crate::one_board::Waiting;
use crate::waits::Place;
use crate::wire::out;

#[derive(Debug, clap::Args)]
pub struct DismissArgs {
    #[arg(help = "the card's key, such as BUG-12, or its number")]
    pub key: String,
    #[arg(
        long,
        help = "take the dismissal back: the mention or reply waits on you again"
    )]
    pub off: bool,
}

#[derive(Debug, clap::Args)]
pub struct PinArgs {
    #[arg(help = "the card's key, such as BUG-12, or its number")]
    pub key: String,
    #[arg(long, help = "unpin it")]
    pub off: bool,
}

pub const PIN_MARK: &str = "📌";

pub fn heading(count: u64) -> String {
    match count {
        0 => "nothing waits on you".to_owned(),
        1 => "1 card waits on you".to_owned(),
        n => format!("{n} cards wait on you"),
    }
}

pub fn lines(list: &Waiting, now: i64) -> Vec<String> {
    let mut lines = vec![heading(list.count)];
    lines.extend(list.cards.iter().map(|c| {
        let line = super::card::card_line(c, now);
        let line = if c.pinned {
            format!("{PIN_MARK} {line}")
        } else {
            line
        };
        match c.reason.as_deref() {
            Some("mention") => format!("{line}  mentioned you"),
            Some("reply") => format!("{line}  replied to you"),
            Some("ask") => format!(
                "{line}  your reader asks: {}",
                c.ask.as_deref().unwrap_or_default()
            ),
            _ => line,
        }
    }));
    lines
}

fn in_order(list: &mut Waiting, board: Option<&serde_json::Value>, way: Order) {
    list.cards.sort_by(|a, b| {
        let [a, b] = [a, b].map(|c| Place {
            space: "",
            key: &c.key,
            pinned: c.pinned,
            pinned_at: c.pinned_at.as_deref(),
            due: c.due.as_deref(),
            since: board
                .and_then(|b| crate::waits::began(&b["waits"], &c.key))
                .or(Some(c.changed_at.as_str())),
        });
        crate::waits::order(a, b, way)
    });
}

pub fn waiting(config: &Config, global: &Global) -> Result<(), String> {
    let (client, space) = client_for(config, global)?;
    let mut list = client.waiting().map_err(crate::card::refusal)?;
    let copy = Local::open().copy(&space).ok().flatten();
    in_order(
        &mut list,
        copy.as_ref().map(|c| &c.board),
        config.window.waiting,
    );
    if global.json {
        return print_json(&list);
    }
    for line in lines(&list, super::card::now()) {
        out!("{line}");
    }
    Ok(())
}

pub fn dismiss(config: &Config, global: &Global, args: &DismissArgs) -> Result<(), String> {
    let (client, space) = client_for(config, global)?;
    write_key(&args.key, &space)?;
    let done = offline::write(
        &client,
        &space,
        global,
        |key| match args.off {
            true => client.undismiss(&key_of(key, &space)?),
            false => client.dismiss(&key_of(key, &space)?),
        },
        || Draft {
            space: space.clone(),
            key: args.key.clone(),
            write: match args.off {
                true => Pending::Undismiss,
                false => Pending::Dismiss,
            },
        },
    )?;
    let Some(done) = done else { return Ok(()) };
    if global.json {
        return print_json(&done);
    }
    if args.off {
        match done.restored {
            Some(true) => out!("{} waits on you again", done.key),
            _ => out!("{} has no dismissal of yours to take back", done.key),
        }
    } else if done.dismissed {
        out!("{} is off your waiting list; nobody is told", done.key);
    } else {
        out!("{} does not wait on you", done.key);
    }
    Ok(())
}

pub fn pin(config: &Config, global: &Global, args: &PinArgs) -> Result<(), String> {
    let (client, space) = client_for(config, global)?;
    write_key(&args.key, &space)?;
    let on = !args.off;
    let done = offline::write(
        &client,
        &space,
        global,
        |key| client.pin(&key_of(key, &space)?, on),
        || Draft {
            space: space.clone(),
            key: args.key.clone(),
            write: Pending::Pin { on },
        },
    )?;
    let Some(done) = done else { return Ok(()) };
    if global.json {
        return print_json(&done);
    }
    match (on, done.unpinned) {
        (true, _) => out!(
            "{PIN_MARK} {} is pinned at the top of your waiting list until you unpin it; nobody is told",
            done.key
        ),
        (false, Some(true)) => out!("{} is unpinned", done.key),
        (false, _) => out!("{} was not pinned", done.key),
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_heading_counts_none_one_and_many() {
        assert_eq!(heading(0), "nothing waits on you");
        assert_eq!(heading(1), "1 card waits on you");
        assert_eq!(heading(12), "12 cards wait on you");
    }
}
