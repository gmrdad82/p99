use serde_json::{Value, json};

use super::{Global, print_json};
use crate::cloudflare::Cloudflare;
use crate::config::{Account, Config, LINK_NONE, LINK_SELF};
use crate::door_link::{self, Attempt, LAPSES, OnWorker, Resume, SECRET, Shared, Unlinked};
use crate::setup::{TAKEN, d1_id, find_binding};
use crate::wire::out;

pub const LINK_HELP: &str = "Lists a space this machine set up on the shared sign-in ([door] address, by default https://p99.pitomd.com), with the space's own Cloudflare token and nothing of anyone else's: \
it asks the shared sign-in for a handle, uploads the Worker once with it, gives the Worker a link key of its own (the secret LINK_KEY), has the shared sign-in read that key's hash at the space's address and sends the member list. \
A person finds the space there only after they accept it once, signed in with their own e-mail; everyone still joins it once per device with the code the space gave them. \
A space that is already linked is checked and left as it is; one linked to another shared sign-in address is taken off that one first. \
It refuses a space linked with the profile store's token, a space you only joined, and a space whose database waits for p99 deploy. \
Nothing is listed until the last step, so if it stops half-way, run it again.";

pub const UNLINK_HELP: &str = "Takes a space this machine set up off the shared sign-in: it deletes the Worker's link key (the secret LINK_KEY), so the space no longer proves the link, \
then tells the shared sign-in, which reads the space's address and drops the listing and every seat it held, and writes link = \"none\" for the space in the config. \
The space, its people, cards and codes stay as they are, and everyone keeps reaching it by its own address. \
If the shared sign-in can't be told, the listing lapses by itself within 30 days. p99 spaces link <slug> lists the space again.";

#[derive(Debug, clap::Args)]
pub struct SpaceLinkArgs {
    #[arg(help = "the space's slug, as p99 spaces lists it")]
    pub slug: String,
}

fn own(config: &Config, slug: &str, doing: &str) -> Result<Account, String> {
    let Some(account) = config.accounts.get(slug) else {
        return Err(format!("no space is called {slug}; p99 spaces lists them"));
    };
    if !super::space_delete::set_up_here(account) {
        return Err(format!(
            "{slug} is a space you joined, not one this machine set up: {doing} it takes its Cloudflare token"
        ));
    }
    Ok(account.clone())
}

fn ours(account: &Account, bindings: &[Value]) -> Result<(), String> {
    let same = find_binding(bindings, "d1", Some("DB"))
        .is_some_and(|db| !account.database_id.is_empty() && d1_id(db) == account.database_id);
    if same {
        return Ok(());
    }
    Err(format!(
        "a Worker called {} {TAKEN}: it is not this space's Worker, so nothing is changed",
        account.worker
    ))
}

fn record(config: &mut Config, slug: &str, handle: Option<&str>, link: &str) -> Result<(), String> {
    let Some(entry) = config.accounts.get_mut(slug) else {
        return Ok(());
    };
    let named = handle.is_none_or(|h| entry.handle_of(slug) == h);
    if named && entry.link.as_deref() == Some(link) {
        return Ok(());
    }
    if let Some(handle) = handle.filter(|_| !named) {
        entry.handle = Some(handle.to_owned());
    }
    entry.link = Some(link.to_owned());
    config.save()
}

fn told(
    global: &Global,
    slug: &str,
    shared: &Shared,
    extra: (&str, bool),
    line: &str,
) -> Result<(), String> {
    if global.json {
        let mut said = serde_json::to_value(shared).map_err(|e| e.to_string())?;
        said["space"] = json!(slug);
        said[extra.0] = json!(extra.1);
        return print_json(&said);
    }
    out!("{line}");
    Ok(())
}

fn own_list(config: &mut Config, slug: &str, shared: &mut Shared, mut line: String) -> String {
    let mut said = Vec::new();
    door_link::welcome(config, slug, shared, None, None, &mut |one| {
        said.push(match one {
            door_link::Line::Done(what) | door_link::Line::Note(what) => what,
        });
    });
    for what in said {
        line.push_str(&format!("\n{what}"));
    }
    if !shared.next.is_empty() {
        line.push_str("\nSee the space in your own list on the shared sign-in:");
        for next in &shared.next {
            line.push_str(&format!("\n  {next}"));
        }
    }
    line
}

pub fn link(config: &mut Config, global: &Global, args: &SpaceLinkArgs) -> Result<(), String> {
    let slug = args.slug.as_str();
    let account = own(config, slug, "linking")?;
    if door_link::store_path() {
        return Err(format!(
            "P99_PROFILES is set, so p99 deploy links {slug} with the profile store's token; unset it to link the space by itself"
        ));
    }
    let Some(door) = p99::door::address_of(Some(config)) else {
        return Err(format!(
            "this machine has no shared sign-in address ([door] address is none), so there is nowhere to link {slug}"
        ));
    };
    let cf = Cloudflare::new(&crate::config::token(&account)?);
    let id = account.account_id.as_str();
    let bindings = cf.bindings(id, &account.worker)?.ok_or_else(|| {
        format!(
            "the account has no Worker called {}; run p99 setup",
            account.worker
        )
    })?;
    ours(&account, &bindings)?;
    let secrets = cf.secrets(id, &account.worker)?;
    let on = door_link::on_worker(&bindings, &secrets, slug);
    if on == OnWorker::Store {
        return Err(format!(
            "{slug} is linked with the profile store's token (its Worker holds PROFILES_KEY), so it is on the shared sign-in already; p99 spaces link is for a space that has no such link"
        ));
    }
    let host = crate::setup::page_of(config, slug, &account)?
        .map(|page| page.host().to_owned())
        .ok_or_else(|| format!("the space {slug} has no address yet; run p99 deploy first"))?;
    crate::setup::hush(global.json);
    let ready = || -> Result<(), String> {
        let before = crate::setup::applied(&cf, id, &account.database_id)?;
        if crate::setup::pending(crate::bundle::MIGRATIONS, &before).is_empty() {
            return Ok(());
        }
        Err(format!(
            "the database of {slug} waits for changes this p99 brings; run p99 deploy --space {slug} first, then p99 spaces link {slug}"
        ))
    };
    let mut moved = None;
    if let OnWorker::Linked(handle) = &on {
        let there = door_link::door_on(&bindings);
        if there
            .as_deref()
            .is_none_or(|there| door_link::same_door(there, &door))
        {
            record(config, slug, Some(handle), LINK_SELF)?;
            let why = match door_link::resume(config, slug, Some(&door), &host, handle) {
                Resume::Live(linked) => Some(linked.note),
                Resume::Trouble(why) => Some(Some(format!(
                    "the shared sign-in could not be checked for it: {why}"
                ))),
                Resume::Gone => None,
            };
            if let Some(why) = why {
                let mut line =
                    format!("{slug} is already linked as {handle} on the shared sign-in {door}.");
                if let Some(why) = &why {
                    line.push_str(&format!("\n{why}"));
                }
                let mut shared = Shared::linked(handle, Some(&door), why);
                let line = own_list(config, slug, &mut shared, line);
                return told(global, slug, &shared, ("already", true), &line);
            }
        } else if let Some(there) = there {
            ready()?;
            cf.delete_secret(id, &account.worker, SECRET)?;
            moved = Some(match door_link::unlink(&there, handle) {
                Unlinked::Gone | Unlinked::Absent => {
                    format!("it is off the shared sign-in {there}, where it was listed as {handle}")
                }
                Unlinked::Kept(why) => format!(
                    "its listing as {handle} on the shared sign-in {there} stays for now ({why}): {LAPSES}"
                ),
            });
        }
    }
    if moved.is_none() {
        ready()?;
    }
    let zone = cf
        .zones(id)
        .ok()
        .and_then(|zones| crate::cloudflare::zone_of(&zones, &host).map(|z| z.name.clone()));
    let tag = cf.migration_tag(id, &account.worker)?;
    let mut send = |account: &Account, bindings: &[Value]| -> Result<(), String> {
        crate::setup::upload(
            &cf,
            slug,
            account,
            bindings,
            None,
            None,
            tag.as_deref(),
            None,
        )
        .map(|_| ())
    };
    let want = door_link::want(slug, &account, &host, zone.as_deref());
    match door_link::link_self(config, slug, &door, &host, &want, &cf, &mut send, &bindings) {
        Attempt::Linked(linked) => {
            let mut line = format!(
                "The space {slug} is on the shared sign-in {door} as {}: the people it invites find it there once they accept it.",
                linked.handle
            );
            for why in [&moved, &linked.note].into_iter().flatten() {
                line.push_str(&format!("\n{why}"));
            }
            let why = match (moved, linked.note) {
                (Some(moved), Some(note)) => Some(format!("{moved}; {note}")),
                (moved, note) => moved.or(note),
            };
            let mut shared = Shared::linked(&linked.handle, Some(&door), why);
            let line = own_list(config, slug, &mut shared, line);
            told(global, slug, &shared, ("already", false), &line)
        }
        Attempt::Unreserved(why) => Err(format!(
            "the shared sign-in {door} did not take the space {slug}: {why}"
        )),
        Attempt::Unconfirmed(why) => Err(format!(
            "the space {slug} is not on the shared sign-in {door} yet: {why}; it works without, and p99 spaces link {slug} finishes it"
        )),
        Attempt::Broken(why) => Err(why),
    }
}

pub fn unlink(config: &mut Config, global: &Global, args: &SpaceLinkArgs) -> Result<(), String> {
    let slug = args.slug.as_str();
    let account = own(config, slug, "unlinking")?;
    let cf = Cloudflare::new(&crate::config::token(&account)?);
    let id = account.account_id.as_str();
    let bindings = cf.bindings(id, &account.worker)?;
    let on = match &bindings {
        Some(bindings) => {
            ours(&account, bindings)?;
            let secrets = cf.secrets(id, &account.worker)?;
            door_link::on_worker(bindings, &secrets, slug)
        }
        None if account.linked() => OnWorker::Stale,
        None => OnWorker::Never,
    };
    let held = bindings.as_deref().unwrap_or_default();
    let handle = match &on {
        OnWorker::Store => {
            return Err(format!(
                "{slug} is linked with the profile store's token, not by itself; p99 spaces unlink only takes off a link the space made with its own token"
            ));
        }
        OnWorker::Never => {
            record(config, slug, None, LINK_NONE)?;
            let why = "it was not on the shared sign-in".to_owned();
            let line = format!("The space {slug} was not on the shared sign-in; it stays off.");
            let shared = Shared::off(None, None, Some(why));
            return told(global, slug, &shared, ("unlinked", false), &line);
        }
        OnWorker::Linked(handle) => handle.clone(),
        OnWorker::Stale => {
            door_link::handle_on(held).unwrap_or_else(|| account.handle_of(slug).to_owned())
        }
    };
    if matches!(on, OnWorker::Linked(_)) {
        cf.delete_secret(id, &account.worker, SECRET)?;
    }
    let door = door_link::door_on(held).or_else(|| p99::door::address_of(Some(config)));
    record(config, slug, None, LINK_NONE)?;
    let Some(door) = door else {
        let why = format!("no shared sign-in address is known, so none was told; {LAPSES}");
        let line = format!("The space {slug} no longer proves its link as {handle}, and {why}.");
        let shared = Shared::off(Some(&handle), None, Some(why));
        return told(global, slug, &shared, ("unlinked", false), &line);
    };
    let (unlinked, why, line) = match door_link::unlink(&door, &handle) {
        Unlinked::Gone => (
            true,
            None,
            format!(
                "The space {slug} is off the shared sign-in {door}, where it was listed as {handle}."
            ),
        ),
        Unlinked::Absent => (
            true,
            Some(format!("the shared sign-in listed nothing as {handle}")),
            format!(
                "The space {slug} is off the shared sign-in: {door} listed nothing as {handle}."
            ),
        ),
        Unlinked::Kept(why) => (
            false,
            Some(format!("{why}; {LAPSES}")),
            format!(
                "The space {slug} no longer proves its link, but its listing as {handle} on the shared sign-in {door} stays for now ({why}): {LAPSES}."
            ),
        ),
    };
    let shared = Shared::off(Some(&handle), Some(&door), why);
    told(global, slug, &shared, ("unlinked", unlinked), &line)
}
