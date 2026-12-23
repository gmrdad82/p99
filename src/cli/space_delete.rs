use std::io::{self, IsTerminal};

use serde_json::{Value, json};

use super::{Global, print_json};
use crate::cloudflare::Cloudflare;
use crate::config::{Account, Config, Secret};
use crate::door_link::{LAPSES, OnWorker, SECRET, Unlinked};
use crate::profiles::{STORE, Unlink};
use crate::setup::{Snapshot, TAKEN, d1_id, error_of, find_binding, held, sweep};
use crate::wire::out;

pub const HELP: &str = "Deletes a space this machine set up, for good: the routes, Custom Domains and placeholder DNS records its Worker holds, \
the Worker with its Durable Object and secrets, the D1 database, every file in the R2 bucket and the bucket, \
its listing on the shared sign-in when it linked itself there, its link in the shared profile store when a token reaches the store, then its [spaces.<slug>] table, the secrets kept for it and its local copy. \
It only deletes the Worker, database and bucket the config names, and refuses a Worker of that name that uses another database. \
A space you only joined is refused: leaving a joined space is not deleting it. \
The space that holds the profile store is refused while other spaces are linked to that store. \
Every step checks what exists first, so if it stops half-way, run it again. \
There is no undo: p99 export --to <dir> --space <slug> keeps a copy. \
It shows what it will delete and asks for the space's slug typed back; --yes skips that when no one is at a terminal, and --dry-run only shows the list.";

const ROUNDS: usize = 20;

#[derive(Debug, clap::Args)]
pub struct SpaceDeleteArgs {
    #[arg(help = "the space's slug, as p99 spaces lists it")]
    pub slug: String,
    #[arg(
        long,
        help = "delete without asking, for scripts with no terminal; there is no undo"
    )]
    pub yes: bool,
    #[arg(long, help = "show what would be deleted and change nothing")]
    pub dry_run: bool,
}

struct Listed {
    handle: String,
    door: Option<String>,
    key: bool,
}

struct Found {
    shared: Option<Listed>,
    worker: bool,
    linked: bool,
    database: bool,
    stray_database: bool,
    bucket: bool,
    files: Vec<String>,
    routes: Vec<String>,
    domains: Vec<String>,
    unread: Option<String>,
    holds_store: bool,
    store_reached: bool,
    secrets: Vec<String>,
}

struct Told {
    json: bool,
    deleted: Vec<String>,
    left: Vec<String>,
}

impl Told {
    fn step(&self, step: &str, state: &str, message: &str) {
        if self.json {
            out!(
                "{}",
                json!({ "step": step, "state": state, "message": message })
            );
        }
    }

    fn deleted(&mut self, step: &str, what: String) {
        if self.json {
            self.step(step, "ok", &what);
        } else {
            out!("  ok  {what}");
        }
        self.deleted.push(what);
    }

    fn gone(&self, step: &str, what: &str) {
        if self.json {
            self.step(step, "ok", what);
        } else {
            out!("  --  {what}");
        }
    }

    fn left(&mut self, step: &str, what: String) {
        if self.json {
            self.step(step, "left", &what);
        } else {
            out!("  --  {what}");
        }
        self.left.push(what);
    }
}

fn plural(n: usize, one: &str) -> String {
    if n == 1 {
        format!("1 {one}")
    } else {
        format!("{n} {one}s")
    }
}

pub(super) fn set_up_here(account: &Account) -> bool {
    !account.account_id.trim().is_empty()
        && (!account.token.is_blank()
            || std::env::var("P99_TOKEN").is_ok_and(|v| !v.trim().is_empty()))
}

fn slots(account: &Account) -> Vec<&Secret> {
    [Some(&account.token), Some(&account.key)]
        .into_iter()
        .chain([
            account.session.as_ref(),
            account.code.as_ref(),
            account.resend_key.as_ref(),
            account.apns_key.as_ref(),
            account.fcm_key.as_ref(),
            account.access_client_secret.as_ref(),
            account.authenticator.as_ref(),
        ])
        .flatten()
        .collect()
}

fn in_keychain(account: &Account) -> Vec<String> {
    slots(account)
        .into_iter()
        .filter_map(|secret| match secret {
            Secret::Text(text) => p99::keychain::named(text).map(str::to_owned),
            _ => None,
        })
        .collect()
}

fn shared_names(config: &Config, slug: &str) -> Vec<String> {
    config
        .accounts
        .iter()
        .filter(|(name, _)| name.as_str() != slug)
        .flat_map(|(_, other)| in_keychain(other))
        .collect()
}

fn kept_elsewhere(account: &Account) -> usize {
    slots(account)
        .into_iter()
        .filter(|secret| matches!(secret.kind(), "vault" | "file" | "env" | "command"))
        .count()
}

fn count(cf: &Cloudflare, id: &str, db: &str, sql: &str, params: &[Value]) -> Result<u64, String> {
    match cf.query(id, db, sql, params) {
        Ok(rows) => Ok(rows.first().and_then(|r| r["n"].as_u64()).unwrap_or(0)),
        Err(e) if e.message.contains("no such table") => Ok(0),
        Err(e) => Err(e.message),
    }
}

fn others_on_store(
    cf: &Cloudflare,
    id: &str,
    databases: &[crate::cloudflare::Named],
    slug: &str,
) -> Result<u64, String> {
    let holder = cf
        .bindings(id, STORE)?
        .unwrap_or_default()
        .iter()
        .find(|b| b["name"] == "HOLDER")
        .and_then(|b| b["text"].as_str().map(str::to_owned));
    if holder.as_deref() != Some(slug) {
        return Ok(0);
    }
    let Some(db) = databases.iter().find(|db| db.name == STORE) else {
        return Ok(0);
    };
    let own = count(
        cf,
        id,
        &db.id,
        "SELECT count(*) AS n FROM spaces WHERE slug != ?1",
        &[json!(slug)],
    )?;
    let linked = count(cf, id, &db.id, "SELECT count(*) AS n FROM links", &[])?;
    Ok(own + linked)
}

fn survey(
    cf: &Cloudflare,
    slug: &str,
    account: &Account,
    door: Option<String>,
) -> Result<Found, String> {
    let id = account.account_id.as_str();
    let bindings = cf.bindings(id, &account.worker)?;
    if let Some(bindings) = &bindings {
        let ours = find_binding(bindings, "d1", Some("DB"))
            .is_some_and(|db| !account.database_id.is_empty() && d1_id(db) == account.database_id);
        if !ours {
            return Err(format!(
                "a Worker called {} {TAKEN}: it is not this space's Worker, so nothing is deleted",
                account.worker
            ));
        }
        if let Some(bucket) = find_binding(bindings, "r2_bucket", Some("BUCKET"))
            && bucket["bucket_name"].as_str() != Some(account.bucket.as_str())
        {
            return Err(format!(
                "the Worker {} keeps its files in another R2 bucket than {}, the one the config names, so nothing is deleted",
                account.worker, account.bucket
            ));
        }
    }
    let worker = bindings.is_some();
    let on = match &bindings {
        Some(bindings) => {
            let secrets = cf.secrets(id, &account.worker)?;
            crate::door_link::on_worker(bindings, &secrets, slug)
        }
        None if account.linked() => OnWorker::Stale,
        None => OnWorker::Never,
    };
    let linked = on == OnWorker::Store;
    let bound = bindings.as_deref().unwrap_or_default();
    let shared = match &on {
        OnWorker::Linked(handle) => Some(Listed {
            handle: handle.clone(),
            door: crate::door_link::door_on(bound).or(door),
            key: true,
        }),
        OnWorker::Stale => Some(Listed {
            handle: crate::door_link::handle_on(bound)
                .unwrap_or_else(|| account.handle_of(slug).to_owned()),
            door: crate::door_link::door_on(bound).or(door),
            key: false,
        }),
        _ => None,
    };
    let databases = cf.databases(id)?;
    let database = match databases.iter().find(|db| db.id == account.database_id) {
        Some(db) if db.name != account.database => {
            return Err(format!(
                "the D1 database {} is called {}, not {} as the config names it, so nothing is deleted",
                db.id, db.name, account.database
            ));
        }
        found => found.is_some(),
    };
    let stray_database = !database && databases.iter().any(|db| db.name == account.database);
    let bucket = cf.buckets(id)?.contains(&account.bucket);
    let files = if bucket {
        keys(cf, account)?
    } else {
        Vec::new()
    };
    let (routes, domains, unread) =
        match Snapshot::take(cf, id).and_then(|snap| held(&snap, &account.worker)) {
            Ok((routes, domains)) => (routes, domains, None),
            Err(why) => (Vec::new(), Vec::new(), Some(why)),
        };
    let holds_store = cf.scripts(id)?.iter().any(|name| name == STORE);
    if holds_store {
        let others = others_on_store(cf, id, &databases, slug)?;
        if others > 0 {
            return Err(format!(
                "the space {slug} holds the profile store {STORE}, and {} linked to it: deleting {slug} would cut their shared sign-in, so nothing is deleted; unlink or delete those spaces first",
                if others == 1 {
                    "1 other space is".to_owned()
                } else {
                    format!("{others} other spaces are")
                }
            ));
        }
    }
    let store_reached =
        crate::profiles::store_token().is_some() || databases.iter().any(|db| db.name == STORE);
    Ok(Found {
        shared,
        worker,
        linked,
        database,
        stray_database,
        bucket,
        files,
        routes,
        domains,
        unread,
        holds_store,
        store_reached,
        secrets: Vec::new(),
    })
}

fn keys(cf: &Cloudflare, account: &Account) -> Result<Vec<String>, String> {
    Ok(cf
        .objects(&account.account_id, &account.bucket)?
        .iter()
        .filter_map(|object| object["key"].as_str().map(str::to_owned))
        .collect())
}

fn listing(slug: &str, account: &Account, found: &Found) -> String {
    let mut lines = vec![format!(
        "Delete the space {slug} ({}) for good, on the Cloudflare account {}:",
        account.title(slug),
        account.account_id
    )];
    let mut add = |line: String| lines.push(format!("  - {line}"));
    for route in &found.routes {
        add(format!("the route {route}"));
    }
    for domain in &found.domains {
        add(format!("the Custom Domain {domain}"));
    }
    if let Some(why) = &found.unread {
        add(format!(
            "no route or Custom Domain: they couldn't be read ({why}), so they stay"
        ));
    }
    if found.worker {
        add(format!(
            "the Worker {}, with its Durable Object and secrets",
            account.worker
        ));
    } else {
        add(format!("no Worker: {} is already gone", account.worker));
    }
    if found.database {
        add(format!(
            "the D1 database {} ({}), with every card, comment and code",
            account.database, account.database_id
        ));
    } else {
        add(format!(
            "no D1 database: {} is already gone",
            account.database
        ));
    }
    if found.bucket {
        add(format!(
            "the R2 bucket {} and its {}, backups included",
            account.bucket,
            plural(found.files.len(), "file")
        ));
    } else {
        add(format!("no R2 bucket: {} is already gone", account.bucket));
    }
    match &found.shared {
        Some(Listed {
            handle,
            door: Some(door),
            ..
        }) => add(format!(
            "its listing on the shared sign-in {door} as {handle}"
        )),
        Some(listed) => add(format!(
            "not its listing as {} on the shared sign-in: this machine knows no address for it; {LAPSES}",
            listed.handle
        )),
        None => {}
    }
    if found.linked && found.store_reached {
        add(format!("its link in the profile store {STORE}"));
    } else if found.linked {
        add(format!(
            "not its link in the profile store {STORE}: set P99_PROFILES_TOKEN to a token that reaches the store to remove it too"
        ));
    }
    let kept = found.secrets.len();
    add(format!(
        "[spaces.{slug}] in the config{} and its local copy",
        if kept == 0 {
            String::new()
        } else {
            format!(", its {} in the keychain", plural(kept, "secret"))
        }
    ));
    lines.push(format!(
        "There is no undo. p99 export --to <dir> --space {slug} keeps a copy."
    ));
    lines.join("\n")
}

fn plan(slug: &str, account: &Account, found: &Found) -> Value {
    json!({
        "space": slug,
        "name": account.title(slug),
        "account_id": account.account_id,
        "worker": {"name": account.worker, "exists": found.worker},
        "database": {
            "name": account.database,
            "id": account.database_id,
            "exists": found.database,
        },
        "bucket": {
            "name": account.bucket,
            "exists": found.bucket,
            "files": found.files.len(),
        },
        "routes": found.routes,
        "domains": found.domains,
        "profile_store": {"linked": found.linked, "reached": found.store_reached},
        "shared_sign_in": found.shared.as_ref().map(|listed| json!({
            "handle": listed.handle,
            "door": listed.door,
        })),
        "keychain": found.secrets.len(),
        "export": format!("p99 export --to <dir> --space {slug}"),
    })
}

pub fn run(config: &mut Config, global: &Global, args: &SpaceDeleteArgs) -> Result<(), String> {
    let stepped = global.json && !args.dry_run;
    let result = delete(config, global, args);
    if let (true, Err(why)) = (stepped, &result) {
        out!(
            "{}",
            json!({ "step": "delete", "state": "failed", "message": why })
        );
        out!("{}", error_of(why));
    }
    result
}

fn delete(config: &mut Config, global: &Global, args: &SpaceDeleteArgs) -> Result<(), String> {
    let slug = args.slug.as_str();
    let Some(account) = config.accounts.get(slug).cloned() else {
        return Err(format!("no space is called {slug}; p99 spaces lists them"));
    };
    if !set_up_here(&account) {
        return Err(format!(
            "{slug} is a space you joined, not one this machine set up: leaving a joined space is not deleting it"
        ));
    }
    if !args.yes && !args.dry_run && !io::stdin().is_terminal() {
        return Err(format!(
            "deleting the space {slug} needs --yes when no one is at a terminal to type the slug back"
        ));
    }
    let cf = Cloudflare::new(&crate::config::token(&account)?);
    let id = account.account_id.as_str();
    let mut found = survey(&cf, slug, &account, p99::door::address_of(Some(config)))?;
    let shared = shared_names(config, slug);
    found.secrets = in_keychain(&account)
        .into_iter()
        .filter(|name| !shared.contains(name))
        .collect();
    let said = listing(slug, &account, &found);
    if args.dry_run {
        if global.json {
            let mut plan = plan(slug, &account, &found);
            plan["dry_run"] = json!(true);
            return print_json(&plan);
        }
        out!("{said}");
        out!("Dry run: nothing was changed.");
        return Ok(());
    }
    if args.yes {
        if !global.json {
            out!("{said}");
        }
    } else {
        let line = super::confirm(
            &mut io::stdin().lock(),
            &mut io::stderr(),
            &said,
            &format!("Type {slug} to delete it"),
        )?;
        if line != slug {
            return Err(format!(
                "the space {slug} is kept as it is: the slug typed back didn't match"
            ));
        }
    }
    let mut told = Told {
        json: global.json,
        deleted: Vec::new(),
        left: Vec::new(),
    };
    if let Some(listed) = &found.shared {
        told.step("shared", "start", "the shared sign-in");
        if listed.key {
            cf.delete_secret(id, &account.worker, SECRET)?;
        }
        let handle = &listed.handle;
        match &listed.door {
            Some(door) => match crate::door_link::unlink(door, handle) {
                Unlinked::Gone => told.deleted(
                    "shared",
                    format!(
                        "took it off the shared sign-in {door}, where it was listed as {handle}"
                    ),
                ),
                Unlinked::Absent => told.gone(
                    "shared",
                    &format!("the shared sign-in {door} listed nothing as {handle}"),
                ),
                Unlinked::Kept(why) => told.left(
                    "shared",
                    format!(
                        "its listing as {handle} on the shared sign-in {door} ({why}): {LAPSES}"
                    ),
                ),
            },
            None => told.left(
                "shared",
                format!(
                    "its listing as {handle} on the shared sign-in, whose address this machine doesn't know: {LAPSES}"
                ),
            ),
        }
    }

    for one in &account.leaving {
        let (door, handle) = (one.door.as_str(), one.handle.as_str());
        if found
            .shared
            .as_ref()
            .is_some_and(|l| l.handle == handle && l.door.as_deref() == Some(door))
        {
            continue;
        }
        match crate::door_link::unlink(door, handle) {
            Unlinked::Gone => told.deleted(
                "shared",
                format!("took it off the shared sign-in {door}, where it was listed as {handle}"),
            ),
            Unlinked::Absent => told.gone(
                "shared",
                &format!("the shared sign-in {door} listed nothing as {handle}"),
            ),
            Unlinked::Kept(why) => told.left(
                "shared",
                format!("its listing as {handle} on the shared sign-in {door} ({why}): {LAPSES}"),
            ),
        }
    }

    told.step("routes", "start", "routes, Custom Domains and DNS records");
    match &found.unread {
        Some(why) => told.left(
            "routes",
            format!("its routes and Custom Domains, if it had any: they couldn't be read ({why})"),
        ),
        None if found.routes.is_empty() && found.domains.is_empty() => {
            told.gone("routes", "no route or Custom Domain leads to it");
        }
        None => {
            let snap = Snapshot::take(&cf, id)?;
            for line in sweep(&snap, &account.worker, &[], true) {
                if line.starts_with("couldn't ") {
                    return Err(format!("{line}; nothing else was deleted, run it again"));
                }
                let what = line
                    .split(": the space no longer uses")
                    .next()
                    .unwrap_or(&line);
                told.deleted("routes", what.to_owned());
            }
        }
    }

    told.step("worker", "start", &format!("the Worker {}", account.worker));
    if found.worker {
        cf.delete_script(id, &account.worker)?;
        told.deleted(
            "worker",
            format!(
                "deleted the Worker {} with its Durable Object and secrets",
                account.worker
            ),
        );
    } else {
        told.gone(
            "worker",
            &format!("the Worker {} was already gone", account.worker),
        );
    }

    told.step(
        "database",
        "start",
        &format!("the D1 database {}", account.database),
    );
    if found.database {
        cf.delete_database(id, &account.database_id)?;
        told.deleted(
            "database",
            format!(
                "deleted the D1 database {} ({})",
                account.database, account.database_id
            ),
        );
    } else if found.stray_database {
        told.left(
            "database",
            format!(
                "a D1 database called {} that is not the one the config names by id: it stays",
                account.database
            ),
        );
    } else {
        told.gone(
            "database",
            &format!("the D1 database {} was already gone", account.database),
        );
    }

    told.step(
        "bucket",
        "start",
        &format!("the R2 bucket {}", account.bucket),
    );
    if found.bucket {
        let removed = empty(&cf, &account, found.files.clone(), global.json)?;
        cf.delete_bucket(id, &account.bucket)?;
        told.deleted(
            "bucket",
            format!(
                "deleted the R2 bucket {} with its {}",
                account.bucket,
                plural(removed, "file")
            ),
        );
    } else {
        told.gone(
            "bucket",
            &format!("the R2 bucket {} was already gone", account.bucket),
        );
    }

    told.step("profiles", "start", &format!("the profile store {STORE}"));
    let unlinked = if found.worker && !found.linked {
        Ok(Unlink::NoStore)
    } else if found.worker {
        crate::profiles::unlink(slug, &cf, id, None)
    } else {
        let at: Vec<&str> = [account.url.as_deref(), account.board.as_deref()]
            .into_iter()
            .flatten()
            .chain(
                config
                    .hosts
                    .iter()
                    .filter(|(_, host)| host.account == slug)
                    .map(|(name, _)| name.as_str()),
            )
            .collect();
        crate::profiles::unlink(slug, &cf, id, Some(&at))
    };
    match unlinked {
        Ok(Unlink::Removed) if found.linked => told.deleted(
            "profiles",
            format!("removed its link in the profile store {STORE}"),
        ),
        Ok(Unlink::Removed) => told.gone(
            "profiles",
            &format!("the profile store {STORE} holds nothing of it any more"),
        ),
        Ok(Unlink::Other(host)) => told.gone(
            "profiles",
            &format!(
                "the profile store {STORE} links the name {slug} to another space, at {host}: its rows stay"
            ),
        ),
        Ok(Unlink::NoStore) if found.linked => told.left(
            "profiles",
            format!(
                "its link in the profile store {STORE}: no token for the store's account was given; remove the rows of {slug} from the store's tables spaces, seats, member_checks and door_spaces in the Cloudflare dashboard"
            ),
        ),
        Ok(Unlink::NoStore) if found.worker => {
            told.gone("profiles", "it was linked to no profile store")
        }
        Ok(Unlink::NoStore) => told.gone("profiles", "it was linked to no profile store this token reaches"),
        Err(why) => told.left(
            "profiles",
            format!(
                "its link in the profile store {STORE} ({why}); remove the rows of {slug} from the store's tables spaces, seats, member_checks and door_spaces in the Cloudflare dashboard"
            ),
        ),
    }
    if found.holds_store {
        told.left(
            "profiles",
            format!(
                "the profile store {STORE} on this account, with its D1 and R2: other spaces may use it"
            ),
        );
    }

    told.step("config", "start", &format!("[spaces.{slug}]"));
    let mut forgotten = 0;
    for name in in_keychain(&account) {
        if shared.contains(&name) {
            told.left(
                "config",
                format!("the secret {name} in the keychain: another space in the config reads it"),
            );
            continue;
        }
        match p99::keychain::forget(&name) {
            Ok(_) => forgotten += 1,
            Err(why) => told.left("config", format!("a secret in the keychain ({why})")),
        }
    }
    let elsewhere = kept_elsewhere(&account);
    config.accounts.remove(slug);
    config.hosts.retain(|_, host| host.account != slug);
    if config.default_account.as_deref() == Some(slug) {
        config.default_account = None;
    }
    config.save()?;
    told.deleted(
        "config",
        format!(
            "removed [spaces.{slug}] from the config{}",
            if forgotten == 0 {
                String::new()
            } else {
                format!(" and its {} from the keychain", plural(forgotten, "secret"))
            }
        ),
    );
    if elsewhere > 0 {
        told.left(
            "config",
            format!(
                "{} the config read from your password manager, a file, the environment or a command: P99 never wrote there",
                plural(elsewhere, "secret")
            ),
        );
    }
    let held: Vec<&str> = config.accounts.keys().map(String::as_str).collect();
    match crate::local::Local::open().keep_only(&held) {
        Ok(_) => told.deleted("config", "removed its local copy".to_owned()),
        Err(why) => told.left(
            "config",
            format!("its local copy ({why}); the next p99 sync drops it"),
        ),
    }
    told.left(
        "config",
        "the Cloudflare API token itself: it stays valid until you delete it in the Cloudflare dashboard".to_owned(),
    );

    if global.json {
        out!(
            "{}",
            json!({
                "done": true,
                "space": slug,
                "deleted": told.deleted,
                "left": told.left,
            })
        );
        return Ok(());
    }
    out!("The space {slug} is deleted.");
    out!("Deleted:");
    for line in &told.deleted {
        out!("  - {line}");
    }
    out!("Left:");
    for line in &told.left {
        out!("  - {line}");
    }
    Ok(())
}

fn empty(
    cf: &Cloudflare,
    account: &Account,
    mut files: Vec<String>,
    quiet: bool,
) -> Result<usize, String> {
    let mut removed = 0;
    for _ in 0..ROUNDS {
        if files.is_empty() {
            return Ok(removed);
        }
        for key in &files {
            cf.delete_object(&account.account_id, &account.bucket, key)?;
            removed += 1;
            if !quiet && removed % 200 == 0 {
                eprintln!(
                    "{}: emptying the R2 bucket {}: {removed} files removed",
                    crate::NAME,
                    account.bucket
                );
            }
        }
        files = keys(cf, account)?;
    }
    Err(format!(
        "the R2 bucket {} still holds {}; run it again",
        account.bucket,
        plural(files.len(), "file")
    ))
}
