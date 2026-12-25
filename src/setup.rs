use std::cell::{OnceCell, RefCell};
use std::collections::{BTreeSet, HashMap};
use std::io::{self, BufRead, IsTerminal, Read, Write};
use std::time::Duration;

use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;
use serde_json::{Value, json};

use crate::bundle::{self, ModuleInfo};
use crate::cli::Global;
use crate::cloudflare::{Answer, ApiError, CRON, Cloudflare, Named, Route};
use crate::config::{Account, AccountMe, Config, Secret};
use crate::door_link::Shared;
use crate::vault;
use p99::address::is_hostname;
pub use p99::random::random;

const VERSION: &str = p99::lane::WEB;

static QUIET: AtomicBool = AtomicBool::new(false);
static STEPS: AtomicBool = AtomicBool::new(false);
static AT: std::sync::Mutex<&'static str> = std::sync::Mutex::new("token");

fn mark(step: &'static str, state: &str, message: &str) {
    if let Ok(mut at) = AT.lock() {
        *at = step;
    }
    if STEPS.load(Ordering::Relaxed) {
        println!(
            "{}",
            json!({ "step": step, "state": state, "message": message })
        );
    }
}

pub const BAD_TOKEN: &str = "Cloudflare doesn't accept this token";
pub const LACKS: &str = "the token lacks ";
pub const TAKEN: &str = "already exists in the account and uses another database";

macro_rules! say {
    ($($arg:tt)*) => {
        if QUIET.load(Ordering::Relaxed) {
            eprintln!($($arg)*)
        } else {
            println!($($arg)*)
        }
    };
}

macro_rules! sayn {
    ($($arg:tt)*) => {
        if QUIET.load(Ordering::Relaxed) {
            eprint!($($arg)*)
        } else {
            print!($($arg)*)
        }
    };
}

fn flush() -> io::Result<()> {
    if QUIET.load(Ordering::Relaxed) {
        io::stderr().flush()
    } else {
        io::stdout().flush()
    }
}

use crate::wire::print_json as emit;

#[derive(Debug, Default, Serialize)]
struct Migrated {
    applied: Vec<String>,
    already: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    accepted: Option<String>,
}

#[derive(Debug, Serialize)]
pub(crate) struct Uploaded {
    bindings: Vec<String>,
}

struct Routed {
    notes: Vec<String>,
    created: bool,
}

#[derive(Debug, Serialize)]
struct Health {
    host: String,
    ok: bool,
    version: Option<String>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    access: bool,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    unresolved: bool,
}

#[derive(Debug, Serialize)]
struct Board {
    url: String,
    ok: bool,
    status: Option<u16>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    access: bool,
    #[serde(skip)]
    site: bool,
}

#[derive(Debug, Serialize)]
struct RouteReport {
    host: String,
    pattern: String,
    created: bool,
    notes: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

#[derive(Debug, Default, Serialize)]
struct DeployReport {
    account: String,
    account_id: String,
    worker: String,
    version: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    app: Option<String>,
    modules: Vec<ModuleInfo>,
    migrations: Migrated,
    routes: Vec<RouteReport>,
    health: Vec<Health>,
    boards: Vec<Board>,
    shared_sign_in: SharedSignIn,
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

#[derive(Debug, Serialize)]
struct SharedSignIn {
    linked: bool,
    handle: Option<String>,
    door: Option<String>,
    how: &'static str,
}

impl Default for SharedSignIn {
    fn default() -> SharedSignIn {
        SharedSignIn {
            linked: false,
            handle: None,
            door: None,
            how: "none",
        }
    }
}

impl SharedSignIn {
    fn on(how: &'static str, handle: &str, door: Option<String>) -> SharedSignIn {
        SharedSignIn {
            linked: true,
            handle: Some(handle.to_owned()),
            door,
            how,
        }
    }
}
const RESERVED_NAMESPACES: [u64; 2] = [7301, 7302];
const FIRST_NAMESPACE: u64 = 1001;
const RATE_LIMIT: u64 = 120;
const RATE_PERIOD: u64 = 60;
const HUB_CLASS: &str = "P99Hub";
const HUB_TAG: &str = "p99-hub-1";
const BACKUPS_ON: &str = "daily backups on, keeping the last 7";

const PERMISSIONS: [(&str, &str); 5] = [
    (
        "Account › Workers Scripts: Edit",
        "upload the P99 Worker with its Durable Object, set its secrets and its cron schedule",
    ),
    (
        "Account › D1: Edit",
        "create the D1 database and apply its migrations",
    ),
    (
        "Account › Workers R2 Storage: Edit",
        "create the R2 bucket that keeps attachments and backups",
    ),
    (
        "Zone › Workers Routes: Edit",
        "add the route <host>/_p99/* on each host's zone",
    ),
    ("Zone › Zone: Read", "find the zone each host belongs to"),
];

#[derive(Default, clap::Args)]
pub struct Access {
    #[arg(
        long,
        value_name = "token",
        help = "the Cloudflare API token, or where it comes from: env:NAME, file:PATH or command:WORDS; P99_TOKEN in the environment keeps it out of the shell history"
    )]
    pub token: Option<String>,
    #[arg(
        long,
        visible_alias = "account",
        value_name = "id",
        help = "the Cloudflare account id"
    )]
    pub account_id: Option<String>,
    #[arg(long, value_name = "name", help = "your name, as P99 shows it")]
    pub name: Option<String>,
    #[arg(
        long,
        value_name = "email",
        help = "your e-mail, which becomes an Owner"
    )]
    pub email: Option<String>,
    #[arg(
        long,
        value_name = "vault",
        help = "keep the token and the key in this vault of the password manager CLI"
    )]
    pub vault: Option<String>,
    #[arg(long, help = "keep the secrets in the config file (mode 0600)")]
    pub no_vault: bool,
    #[arg(long, help = "take the default for every question, never ask")]
    pub yes: bool,
}

#[derive(clap::Args)]
pub struct SetupArgs {
    #[command(flatten)]
    pub access: Access,
    #[arg(long, value_name = "name", help = "the Worker's script name (p99)")]
    pub worker: Option<String>,
    #[arg(long, value_name = "name", help = "the D1 database's name (p99)")]
    pub database: Option<String>,
    #[arg(long, value_name = "name", help = "the R2 bucket's name (p99)")]
    pub bucket: Option<String>,
    #[arg(
        long = "host",
        value_name = "host",
        help = "a host this space serves; repeat it"
    )]
    pub hosts: Vec<String>,
    #[arg(
        long,
        value_name = "id",
        help = "the rate-limiting namespace id, when setup can't pick a free one"
    )]
    pub rate_namespace: Option<u64>,
    #[arg(
        long,
        value_name = "key",
        help = "a Resend API key, or where it comes from: env:NAME, file:PATH or command:WORDS; turns mail on; P99_RESEND_KEY in the environment keeps it out of the shell history"
    )]
    pub resend_key: Option<String>,
    #[arg(
        long,
        value_name = "key",
        help = "a P99 key that already exists, or where it comes from: env:NAME, file:PATH or command:WORDS, instead of making a new one"
    )]
    pub key_from: Option<String>,
    #[arg(
        long,
        value_name = "from",
        help = "the mail sender, such as \"P99 <p99@example.com>\""
    )]
    pub mail_from: Option<String>,
    #[arg(long, help = "leave mail off without asking")]
    pub no_mail: bool,
    #[arg(
        long,
        conflicts_with = "no_mail",
        help = "with mail on: also mail you your new code and authenticator key"
    )]
    pub mail_me: bool,
    #[arg(
        long,
        value_name = "hash",
        help = "the hash `p99 migrate --plan` printed, which data-changing migrations need"
    )]
    pub accept_plan: Option<String>,
    #[arg(
        long,
        help = "no questions: read the Cloudflare token from standard input, and with --json print one line per step"
    )]
    pub token_stdin: bool,
    #[arg(
        long,
        value_name = "slug",
        help = "the space's slug, as --space names it"
    )]
    pub slug: Option<String>,
    #[arg(long, value_name = "name", help = "the space's name, as P99 shows it")]
    pub space_name: Option<String>,
    #[arg(long, value_name = "where", help = p99::keychain::STORE_HELP)]
    pub store: Option<String>,
    #[arg(
        long,
        help = "keep a new space off the shared sign-in: nobody finds it there, and people join it with its own address"
    )]
    pub no_shared_sign_in: bool,
}

#[derive(Debug, clap::Args)]
pub struct DeployArgs {
    #[arg(long, help = "skip the health check of the space's hosts")]
    pub no_check: bool,
    #[arg(
        long,
        help = "remove the routes, Custom Domains and placeholder DNS records this space's Worker holds for hosts it no longer uses; without it deploy only lists them"
    )]
    pub remove_unused: bool,
    #[arg(
        long,
        value_name = "hash",
        help = "the hash `p99 migrate --plan` printed, which data-changing migrations need"
    )]
    pub accept_plan: Option<String>,
}

struct Ask {
    yes: bool,
}

impl Ask {
    fn line(&self, question: &str, default: Option<&str>, flag: &str) -> Result<String, String> {
        if self.yes {
            return default
                .map(str::to_owned)
                .ok_or_else(|| format!("{question}: give it with {flag}"));
        }
        match default {
            Some(d) if !d.is_empty() => sayn!("{question} [{d}]: "),
            _ => sayn!("{question}: "),
        }
        flush().map_err(|e| e.to_string())?;
        let mut line = String::new();
        let read = io::stdin()
            .lock()
            .read_line(&mut line)
            .map_err(|e| e.to_string())?;
        if read == 0 {
            return Err(format!("{question}: no answer (give it with {flag})"));
        }
        let line = line.trim();
        if line.is_empty() {
            return match default {
                Some(d) => Ok(d.to_owned()),
                None => self.line(question, default, flag),
            };
        }
        Ok(line.to_owned())
    }

    fn confirm(&self, question: &str, default: bool) -> Result<bool, String> {
        if self.yes {
            return Ok(default);
        }
        let hint = if default { "Y/n" } else { "y/N" };
        loop {
            sayn!("{question} [{hint}]: ");
            flush().map_err(|e| e.to_string())?;
            let mut line = String::new();
            if io::stdin()
                .lock()
                .read_line(&mut line)
                .map_err(|e| e.to_string())?
                == 0
            {
                return Ok(default);
            }
            match line.trim().to_ascii_lowercase().as_str() {
                "" => return Ok(default),
                "y" | "yes" => return Ok(true),
                "n" | "no" => return Ok(false),
                _ => say!("  Answer y or n."),
            }
        }
    }

    fn choice(&self) -> Result<u8, String> {
        loop {
            sayn!("Choice [1]: ");
            flush().map_err(|e| e.to_string())?;
            let mut line = String::new();
            if io::stdin()
                .lock()
                .read_line(&mut line)
                .map_err(|e| e.to_string())?
                == 0
            {
                return Ok(1);
            }
            match line.trim() {
                "" | "1" => return Ok(1),
                "2" => return Ok(2),
                "3" => return Ok(3),
                "4" => return Ok(4),
                _ => say!("  Answer 1, 2, 3 or 4."),
            }
        }
    }

    fn origin(
        &self,
        what: &str,
        first: &str,
        flag: &str,
    ) -> Result<Option<(Secret, String)>, String> {
        loop {
            say!("      Where does {what} come from?");
            say!("        1. {first}");
            say!("        2. a file only you can read");
            say!("        3. an environment variable");
            say!("        4. a command that prints it (pass show …, bw get …)");
            let secret = match self.choice()? {
                1 => return Ok(None),
                2 => Secret::File(self.line("The file's path", None, flag)?),
                3 => Secret::Env(self.line("The variable's name", None, flag)?),
                _ => {
                    let words = self.line(
                        "The command (no shell: words split on spaces, quotes keep a run whole)",
                        None,
                        flag,
                    )?;
                    match crate::secret::split_words(&words) {
                        Ok(words) => Secret::Command(words),
                        Err(why) => {
                            say!("  !!  {why}");
                            continue;
                        }
                    }
                }
            };
            match secret.read() {
                Ok(plain) => return Ok(Some((secret, plain))),
                Err(why) => say!("  !!  {why}"),
            }
        }
    }

    fn secret(&self, question: &str, flag: &str) -> Result<String, String> {
        if self.yes {
            return Err(format!("{question}: give it with {flag}"));
        }
        let quiet = io::stdin().is_terminal().then(Echo::off);
        sayn!("{question} (hidden): ");
        flush().map_err(|e| e.to_string())?;
        let value = if let Some(quiet) = quiet {
            hidden(quiet)?
        } else {
            let mut line = String::new();
            io::stdin()
                .lock()
                .read_line(&mut line)
                .map_err(|e| e.to_string())?;
            line
        };
        let value = value.trim().to_owned();
        if value.is_empty() {
            return Err(format!("{question}: an answer is needed"));
        }
        Ok(value)
    }

    fn pick<'a>(&self, what: &str, items: &'a [Named]) -> Result<&'a Named, String> {
        if items.len() == 1 {
            return Ok(&items[0]);
        }
        for (i, item) in items.iter().enumerate() {
            say!("  {}. {} ({})", i + 1, item.name, item.id);
        }
        if self.yes {
            return Err(format!("several {what}s; name one with --account-id"));
        }
        loop {
            let answer = self.line(
                &format!("Which {what}? (1-{})", items.len()),
                None,
                "--account-id",
            )?;
            match answer.parse::<usize>() {
                Ok(n) if n >= 1 && n <= items.len() => return Ok(&items[n - 1]),
                _ => {
                    if let Some(item) = items.iter().find(|i| i.id == answer || i.name == answer) {
                        return Ok(item);
                    }
                    say!("  Pick a number from the list.");
                }
            }
        }
    }
}

fn hidden(quiet: Echo) -> Result<String, String> {
    let mut value = Vec::new();
    let mut input = io::stdin().lock();
    let mut byte = [0u8; 1];
    let read = loop {
        match input.read(&mut byte) {
            Ok(0) => break Ok(()),
            Ok(_) if matches!(byte[0], b'\n' | b'\r') => break Ok(()),
            Ok(_) => value.push(byte[0]),
            Err(e) if e.kind() == io::ErrorKind::Interrupted => {}
            Err(e) => break Err(e),
        }
    };
    drop(input);
    drop(quiet);
    say!();
    read.map_err(|e| e.to_string())?;
    String::from_utf8(value).map_err(|_| "the answer isn't text".to_owned())
}

#[cfg(unix)]
struct Echo(Option<libc::termios>);

#[cfg(unix)]
impl Echo {
    fn off() -> Echo {
        let mut saved = std::mem::MaybeUninit::<libc::termios>::uninit();
        if unsafe { libc::tcgetattr(libc::STDIN_FILENO, saved.as_mut_ptr()) } != 0 {
            return Echo(None);
        }
        let saved = unsafe { saved.assume_init() };
        let mut quiet = saved;
        quiet.c_lflag &= !libc::ECHO;
        quiet.c_iflag |= libc::ICRNL;
        let set = unsafe { libc::tcsetattr(libc::STDIN_FILENO, libc::TCSANOW, &quiet) } == 0;
        Echo(set.then_some(saved))
    }
}

#[cfg(unix)]
impl Drop for Echo {
    fn drop(&mut self) {
        if let Some(saved) = self.0.take() {
            unsafe { libc::tcsetattr(libc::STDIN_FILENO, libc::TCSANOW, &saved) };
        }
    }
}

#[cfg(windows)]
mod console {
    pub type Handle = *mut core::ffi::c_void;
    pub const INPUT: u32 = -10i32 as u32;
    pub const ECHO: u32 = 0x0004;

    unsafe extern "system" {
        pub fn GetStdHandle(which: u32) -> Handle;
        pub fn GetConsoleMode(console: Handle, mode: *mut u32) -> i32;
        pub fn SetConsoleMode(console: Handle, mode: u32) -> i32;
    }

    pub fn mode() -> Option<u32> {
        let mut mode = 0;
        (unsafe { GetConsoleMode(GetStdHandle(INPUT), &mut mode) } != 0).then_some(mode)
    }

    pub fn set(mode: u32) -> bool {
        unsafe { SetConsoleMode(GetStdHandle(INPUT), mode) != 0 }
    }
}

#[cfg(windows)]
struct Echo(bool);

#[cfg(windows)]
impl Echo {
    fn off() -> Echo {
        Echo(console::mode().is_some_and(|mode| console::set(mode & !console::ECHO)))
    }
}

#[cfg(windows)]
impl Drop for Echo {
    fn drop(&mut self) {
        if self.0
            && let Some(mode) = console::mode()
        {
            console::set(mode | console::ECHO);
        }
    }
}

pub(crate) fn new_key() -> Result<String, String> {
    p99::random::hex_of(32)
}

fn pepper(cf: &Cloudflare, id: &str, worker: &str, secrets: &[String]) -> Result<(), String> {
    if secrets.iter().any(|s| s == "CODE_PEPPER") {
        done("secret CODE_PEPPER is kept as it is");
        return Ok(());
    }
    cf.put_secret(id, worker, "CODE_PEPPER", &new_key()?)?;
    done("secret CODE_PEPPER");
    Ok(())
}

pub const APNS_SECRETS: [&str; 3] = ["APNS_KEY", "APNS_KEY_ID", "APNS_TEAM_ID"];

fn push_secrets(
    cf: &Cloudflare,
    id: &str,
    worker: &str,
    account: &Account,
) -> Result<Option<String>, String> {
    let kid = account
        .apns_kid
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty());
    let team = account
        .apns_team
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty());
    let (key, kid, team) = match (&account.apns_key, kid, team) {
        (None, None, None) => return Ok(None),
        (Some(key), Some(kid), Some(team)) => (key, kid, team),
        _ => {
            return Err(
                "push to Apple devices needs apns_key, apns_kid and apns_team together in the space's config; set all three or none"
                    .to_owned(),
            );
        }
    };
    let pem = key.read()?;
    if !pem.contains("PRIVATE KEY") {
        return Err("apns_key must give the .p8 key Apple made, from -----BEGIN PRIVATE KEY----- to its end".to_owned());
    }
    for (name, value) in APNS_SECRETS.iter().zip([pem.as_str(), kid, team]) {
        cf.put_secret(id, worker, name, value)?;
    }
    Ok(Some(
        "secrets APNS_KEY, APNS_KEY_ID and APNS_TEAM_ID: push to Apple devices is on".to_owned(),
    ))
}

fn fcm_secrets(
    cf: &Cloudflare,
    id: &str,
    worker: &str,
    account: &Account,
) -> Result<Option<String>, String> {
    let Some(key) = &account.fcm_key else {
        return Ok(None);
    };
    let found = p99::push::service_account(&key.read()?)?;
    for (name, value) in p99::push::FCM_SECRETS.iter().zip([
        found.private_key.as_str(),
        found.project_id.as_str(),
        found.client_email.as_str(),
    ]) {
        cf.put_secret(id, worker, name, value)?;
    }
    Ok(Some(format!(
        "secrets FCM_KEY, FCM_PROJECT_ID and FCM_CLIENT_EMAIL: push to Android devices is on, through Firebase project {}",
        found.project_id
    )))
}

pub(crate) fn push_keys(
    cf: &Cloudflare,
    id: &str,
    worker: &str,
    account: &Account,
) -> Result<Vec<String>, String> {
    Ok([
        push_secrets(cf, id, worker, account)?,
        fcm_secrets(cf, id, worker, account)?,
    ]
    .into_iter()
    .flatten()
    .collect())
}

fn step(n: usize, total: usize, title: &str, why: &str) {
    say!("\n[{n}/{total}] {title}");
    for line in why.lines() {
        say!("      {line}");
    }
}

pub(crate) fn hush(quiet: bool) {
    QUIET.store(quiet, Ordering::Relaxed);
}

pub(crate) fn page_of(
    config: &Config,
    name: &str,
    account: &Account,
) -> Result<Option<crate::app::Address>, String> {
    Ok(match p99::address::own(account, &config.hosts_of(name))? {
        Some(own) => Some(own),
        None => match config.hosts_of(name).first() {
            Some(host) => Some(crate::app::Address::Site((*host).to_owned())),
            None => account
                .url
                .as_deref()
                .and_then(|url| url.strip_prefix("https://"))
                .and_then(|rest| rest.strip_suffix("/_p99"))
                .filter(|host| host.ends_with(".workers.dev"))
                .map(|host| crate::app::Address::WorkersDev(host.to_owned())),
        },
    })
}

pub(crate) fn done(what: &str) {
    say!("  ok  {what}");
}

fn note(what: &str) {
    say!("  --  {what}");
}

struct Session<'a> {
    ask: Ask,
    access: &'a Access,
    hosts: Vec<String>,
    vault: Option<Option<String>>,
    given: Option<String>,
    store: Option<p99::keychain::Store>,
    space: String,
}

impl Session<'_> {
    fn vault(&mut self) -> Result<Option<String>, String> {
        if let Some(choice) = &self.vault {
            return Ok(choice.clone());
        }
        let choice = if self.access.no_vault {
            None
        } else if let Some(v) = &self.access.vault {
            Some(v.clone())
        } else if self.ask.yes || !vault::available() {
            None
        } else {
            say!(
                "      {} is installed: P99 can keep its secrets there and write only references to the config.",
                vault::tool()
            );
            if self.ask.confirm(
                &format!(
                    "Keep the token, the key and your sign-in in {}?",
                    vault::tool()
                ),
                true,
            )? {
                Some(self.ask.line("Which vault?", Some("Private"), "--vault")?)
            } else {
                None
            }
        };
        self.vault = Some(choice.clone());
        Ok(choice)
    }

    fn keep(&mut self, title: &str, field: &str, secret: Secret) -> Result<Secret, String> {
        let Secret::Text(text) = &secret else {
            return Ok(secret);
        };
        if vault::is_reference(text) {
            return Ok(secret);
        }
        if let Some(store) = &self.store {
            let kept = store.keep(&format!("{}.{field}", self.space), secret.clone())?;
            done(&format!("{title} {}", kept.kept()));
            return Ok(kept);
        }
        match self.vault()? {
            Some(v) => {
                let reference = vault::store(&v, title, text)?;
                done(&format!("{title} kept in the vault {v}"));
                Ok(Secret::Text(reference))
            }
            None => Ok(secret),
        }
    }

    fn me(&self, config: &mut Config, account: &str) -> Result<AccountMe, String> {
        let known = config.accounts.get(account).map(|a| a.me.clone());
        if config.me.email.is_empty() {
            if let Some(name) = &self.access.name {
                config.me.name = name.clone();
            }
            if let Some(email) = &self.access.email {
                config.me.email = email.clone();
            }
            if config.me.name.is_empty() {
                config.me.name = self
                    .ask
                    .line("Your name, as P99 shows it", None, "--name")?;
            }
            while !config.me.email.contains('@') {
                config.me.email = self.ask.line(
                    "Your e-mail (it becomes the space's first Owner)",
                    None,
                    "--email",
                )?;
            }
            return Ok(known.unwrap_or_default());
        }
        let mut over = known.clone().unwrap_or_default();
        let mut name = self.access.name.clone();
        let mut email = self.access.email.clone();
        if name.is_none() && email.is_none() && known.is_none() {
            let who = format!("{} <{}>", config.me.name, config.me.email);
            if !self
                .ask
                .confirm(&format!("Act as {who} in this space?"), true)?
            {
                name = Some(self.ask.line(
                    "Your name in this space, as P99 shows it",
                    Some(&config.me.name),
                    "--name",
                )?);
                email = Some(self.ask.line(
                    "Your e-mail in this space (it becomes its first Owner)",
                    None,
                    "--email",
                )?);
            }
        }
        if let Some(name) = name {
            over.name = (name != config.me.name).then_some(name);
        }
        if let Some(email) = email {
            over.email = (email != config.me.email).then_some(email);
        }
        if config.me.name.is_empty() && over.name.is_none() {
            config.me.name = self
                .ask
                .line("Your name, as P99 shows it", None, "--name")?;
        }
        while !over
            .email
            .as_deref()
            .unwrap_or(&config.me.email)
            .contains('@')
        {
            over.email = Some(self.ask.line(
                "Your e-mail in this space (it becomes its first Owner)",
                None,
                "--email",
            )?);
        }
        Ok(over)
    }

    fn token(&mut self, existing: Option<&Account>) -> Result<(Secret, Cloudflare, Named), String> {
        let configured = existing.map(|a| a.token.clone()).filter(|t| !t.is_empty());
        let mut stored = match (self.given.take(), self.access.token.as_deref()) {
            (Some(plain), _) => Some(Secret::Text(plain)),
            (None, Some(spec)) => Some(Secret::from_spec(spec)?),
            (None, None) => from_env("P99_TOKEN")
                .map(Secret::Text)
                .or_else(|| configured.clone()),
        };
        if stored.is_none() {
            say!("      P99 needs a Cloudflare API token with these permissions:");
            for (permission, why) in PERMISSIONS {
                say!("        {permission:<38} to {why}");
            }
            say!(
                "      Create one in the dashboard under My Profile › API Tokens › Create Token › Custom token,"
            );
            say!("      or for a token the account owns, Manage Account › Account API Tokens.");
            say!("      Limit it to the account and the zones of your hosts.");
        }
        loop {
            let (raw, plain) = match stored.take() {
                Some(secret) => {
                    let plain = secret.read()?;
                    (secret, plain)
                }
                None => {
                    let picked = if self.ask.yes {
                        None
                    } else {
                        self.ask.origin("the token", "paste it now", "--token")?
                    };
                    match picked {
                        Some(pair) => pair,
                        None => {
                            let raw = Secret::Text(self.ask.secret("Paste the token", "--token")?);
                            let plain = raw.read()?;
                            (raw, plain)
                        }
                    }
                }
            };
            let cf = Cloudflare::new(&plain);
            mark("token", "start", "checking the token with Cloudflare");
            let accounts = match reach(&cf) {
                Ok(accounts) => accounts,
                Err(why) => {
                    say!("  !!  {why}");
                    if self.ask.yes {
                        return Err(why);
                    }
                    continue;
                }
            };
            done("Cloudflare accepts the token");
            mark("token", "done", "Cloudflare accepts the token");
            let wanted = self.access.account_id.clone().or_else(|| {
                existing
                    .map(|a| a.account_id.clone())
                    .filter(|a| !a.is_empty())
            });
            let account = match wanted {
                Some(id) => accounts
                    .iter()
                    .find(|a| a.id == id)
                    .cloned()
                    .unwrap_or(Named {
                        id,
                        name: String::new(),
                    }),
                None if accounts.is_empty() => Named {
                    id: self
                        .ask
                        .line("The Cloudflare account id", None, "--account-id")?,
                    name: String::new(),
                },
                None => {
                    say!("      The token reaches these accounts:");
                    self.ask.pick("account", &accounts)?.clone()
                }
            };
            done(&format!(
                "account {} {}",
                account.id,
                if account.name.is_empty() {
                    ""
                } else {
                    &account.name
                }
            ));
            mark("account", "done", &format!("account {}", account.id));
            let missing = probe(&cf, &account.id, &self.hosts)?;
            if missing.is_empty() {
                done(if self.hosts.is_empty() {
                    "the token can list Workers, D1 and R2"
                } else {
                    "the token can list Workers, D1 and R2, and the routes of the hosts' zones"
                });
                let kept = if configured.as_ref() == Some(&raw) {
                    raw
                } else {
                    self.keep("P99 Cloudflare token", "token", raw)?
                };
                return Ok((kept, cf, account));
            }
            say!("  !!  The token lacks:");
            for m in &missing {
                say!("        {m}");
            }
            if self.ask.yes {
                return Err(format!("{LACKS}{}", missing.join(", ")));
            }
            say!("      Edit the token in the dashboard to add them, then paste it again.");
        }
    }
}

fn reach(cf: &Cloudflare) -> Result<Vec<Named>, String> {
    match cf.verify() {
        Ok(v) if v["status"].as_str().is_none_or(|s| s == "active") => {
            return cf.accounts().map_err(String::from);
        }
        Ok(v) => return Err(inactive(&v)),
        Err(_) => {}
    }
    let accounts = cf.accounts().map_err(|e| format!("{BAD_TOKEN} ({e})"))?;
    for account in &accounts {
        if let Ok(v) = cf.verify_account(&account.id) {
            if v["status"].as_str().is_none_or(|s| s == "active") {
                return Ok(accounts);
            }
            return Err(inactive(&v));
        }
    }
    Err(BAD_TOKEN.into())
}

fn inactive(verified: &Value) -> String {
    format!(
        "the token {}",
        verified["status"].as_str().map_or_else(
            || "isn't active".to_owned(),
            |status| format!("is {status}")
        )
    )
}

fn probe(cf: &Cloudflare, account: &str, hosts: &[String]) -> Result<Vec<String>, String> {
    let mut missing = Vec::new();
    let mut check = |result: Result<(), ApiError>, permission: String| match result {
        Ok(()) => Ok(()),
        Err(e) if e.denied() => {
            missing.push(permission);
            Ok(())
        }
        Err(e) => Err(e.message),
    };
    check(cf.scripts(account).map(drop), PERMISSIONS[0].0.into())?;
    check(cf.databases(account).map(drop), PERMISSIONS[1].0.into())?;
    check(cf.buckets(account).map(drop), PERMISSIONS[2].0.into())?;
    if hosts.is_empty() {
        note("no host is named yet; zones and routes are checked when hosts are added");
        return Ok(missing);
    }
    let zones = cf.zones(account);
    let found = zones.as_ref().map(|z| z.to_vec()).unwrap_or_default();
    let listed = zones.is_ok();
    check(zones.map(drop), PERMISSIONS[4].0.into())?;
    if !listed {
        return Ok(missing);
    }
    let mut seen = Vec::new();
    let mut blind = Vec::new();
    for host in hosts {
        let Some(zone) = crate::cloudflare::zone_of(&found, host) else {
            blind.push(format!("{} on the zone of {host}", PERMISSIONS[4].0));
            continue;
        };
        if seen.contains(&zone.id) {
            continue;
        }
        seen.push(zone.id.clone());
        check(
            cf.routes(&zone.id).map(drop),
            format!("{} on {} (for {host})", PERMISSIONS[3].0, zone.name),
        )?;
    }
    missing.extend(blind);
    Ok(missing)
}

pub(crate) fn ensure_database(
    cf: &Cloudflare,
    account: &str,
    id: &str,
    name: &str,
) -> Result<Named, String> {
    let all = cf.databases(account)?;
    if let Some(db) = all
        .iter()
        .find(|d| (!id.is_empty() && d.id == id) || (id.is_empty() && d.name == name))
    {
        done(&format!("D1 database {} ({}) is there", db.name, db.id));
        return Ok(db.clone());
    }
    let db = cf.create_database(account, name)?;
    done(&format!("created the D1 database {} ({})", db.name, db.id));
    Ok(db)
}

pub fn pending<'a>(all: &[(&'a str, &'a str)], applied: &[String]) -> Vec<(&'a str, &'a str)> {
    let mut todo: Vec<(&str, &str)> = all
        .iter()
        .filter(|(name, _)| !applied.iter().any(|a| a == name))
        .copied()
        .collect();
    todo.sort_by(|a, b| a.0.cmp(b.0));
    todo
}

pub fn migration_sql(name: &str, sql: &str) -> String {
    format!(
        "{}\nINSERT INTO d1_migrations (name) VALUES ('{}');",
        sql.trim_end(),
        name.replace('\'', "''")
    )
}

const MIGRATIONS_TABLE: &str = "CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP);";

pub fn applied(cf: &Cloudflare, account: &str, db: &str) -> Result<Vec<String>, String> {
    let rows = cf.query(
        account,
        db,
        "SELECT name FROM d1_migrations ORDER BY id",
        &[],
    );
    match rows {
        Ok(rows) => Ok(rows
            .iter()
            .filter_map(|r| r["name"].as_str().map(str::to_owned))
            .collect()),
        Err(e) if e.message.contains("no such table") => Ok(Vec::new()),
        Err(e) => Err(e.message),
    }
}

struct Steps {
    todo: Vec<(&'static str, &'static str)>,
    already: Vec<String>,
    accepted: Option<String>,
}

fn steps(cf: &Cloudflare, entry: &Account, accept: Option<&str>) -> Result<Steps, String> {
    let before = applied(cf, &entry.account_id, &entry.database_id)?;
    let accepted = crate::migrate::gate(cf, entry, &before, accept)?;
    let already: Vec<String> = bundle::MIGRATIONS
        .iter()
        .filter(|(name, _)| before.iter().any(|a| a == name))
        .map(|(name, _)| (*name).to_owned())
        .collect();
    Ok(Steps {
        todo: pending(bundle::MIGRATIONS, &before),
        already,
        accepted,
    })
}

const ONE_RUN: &str = "0017";

type Step = (&'static str, &'static str);

fn runs(todo: Vec<Step>, whole: bool) -> Vec<Vec<Step>> {
    let mut out: Vec<Vec<Step>> = Vec::new();
    for step in todo {
        match out.last_mut() {
            Some(run) if whole || (step.0 >= ONE_RUN && run[0].0 >= ONE_RUN) => run.push(step),
            _ => out.push(vec![step]),
        }
    }
    out
}

fn run_sql(run: &[Step]) -> String {
    run.iter()
        .map(|(name, sql)| migration_sql(name, sql))
        .collect::<Vec<_>>()
        .join("\n")
}

fn apply(cf: &Cloudflare, entry: &Account, steps: Steps) -> Result<Migrated, String> {
    let (account, db) = (entry.account_id.as_str(), entry.database_id.as_str());
    if !steps.todo.is_empty() {
        cf.query(account, db, MIGRATIONS_TABLE, &[])?;
    }
    if steps.todo.is_empty() {
        done("every migration is applied");
    }
    let whole = steps.accepted.is_some();
    let mut out = Migrated {
        applied: Vec::new(),
        already: steps.already,
        accepted: steps.accepted,
    };
    for run in runs(steps.todo, whole) {
        cf.query(account, db, &run_sql(&run), &[])
            .map_err(|e| e.message)?;
        for (name, _) in run {
            done(&format!("applied {name}"));
            out.applied.push(name.to_owned());
        }
    }
    Ok(out)
}

fn migrate(cf: &Cloudflare, entry: &Account, accept: Option<&str>) -> Result<Migrated, String> {
    apply(cf, entry, steps(cf, entry, accept)?)
}

pub(crate) fn ensure_bucket(cf: &Cloudflare, account: &str, name: &str) -> Result<(), String> {
    if cf.buckets(account)?.iter().any(|b| b == name) {
        done(&format!("R2 bucket {name} is there"));
        return Ok(());
    }
    cf.create_bucket(account, name)?;
    done(&format!("created the R2 bucket {name}"));
    Ok(())
}

fn binding_name(binding: &Value) -> &str {
    binding["name"].as_str().unwrap_or_default()
}

pub(crate) fn find_binding<'a>(
    bindings: &'a [Value],
    kind: &str,
    name: Option<&str>,
) -> Option<&'a Value> {
    bindings
        .iter()
        .find(|b| b["type"] == kind && name.is_none_or(|n| binding_name(b) == n))
}

pub(crate) fn d1_id(binding: &Value) -> String {
    binding["database_id"]
        .as_str()
        .or_else(|| binding["id"].as_str())
        .unwrap_or_default()
        .to_owned()
}

const RETIRED: [&str; 4] = ["SPACES", "LICENSE_STATE", "LICENSE_LINK", "BUILD_DATE"];

fn merge_bindings(existing: &[Value], ours: Vec<Value>) -> Vec<Value> {
    let names: BTreeSet<String> = ours.iter().map(|b| binding_name(b).to_owned()).collect();
    let mut all = ours;
    if let Some(door) = crate::door_link::kept_door(existing) {
        for binding in all.iter_mut().filter(|b| b["name"] == "DOOR") {
            binding["text"] = json!(door);
        }
    }
    all.extend(
        existing
            .iter()
            .filter(|b| !matches!(b["type"].as_str(), Some("secret_text" | "secret_key")))
            .filter(|b| !names.contains(binding_name(b)) && !RETIRED.contains(&binding_name(b)))
            .cloned(),
    );
    all
}

fn hub_migration(tag: Option<&str>) -> Option<Value> {
    if tag == Some(HUB_TAG) {
        return None;
    }
    let mut step = json!({ "new_tag": HUB_TAG, "new_sqlite_classes": [HUB_CLASS] });
    if let Some(tag) = tag {
        step["old_tag"] = json!(tag);
    }
    Some(step)
}

fn our_bindings(
    space: &str,
    account: &Account,
    rate: Option<u64>,
    app: Option<&str>,
    spaces: Option<&str>,
) -> Vec<Value> {
    let mut ours = vec![
        json!({ "type": "d1", "name": "DB", "database_id": account.database_id }),
        json!({ "type": "r2_bucket", "name": "BUCKET", "bucket_name": account.bucket }),
        json!({ "type": "plain_text", "name": "VERSION", "text": VERSION }),
        json!({ "type": "plain_text", "name": "BUNDLE", "text": crate::bundle::stamp() }),
        json!({ "type": "plain_text", "name": "SPACE", "text": space }),
        json!({ "type": "plain_text", "name": "SPACE_NAME", "text": account.title(space) }),
        json!({ "type": "durable_object_namespace", "name": "HUB", "class_name": HUB_CLASS }),
        json!({ "type": "plain_text", "name": "DOOR", "text": p99::door::address().unwrap_or_default() }),
        json!({ "type": "plain_text", "name": "HANDLE", "text": account.handle_of(space) }),
        json!({ "type": "plain_text", "name": "TIME_ZONE", "text": account.zone() }),
        json!({ "type": "plain_text", "name": "HTTPS_ONLY", "text": "1" }),
    ];
    if let Some(host) = app {
        ours.push(json!({ "type": "plain_text", "name": "APP_HOST", "text": host }));
    }
    if let Some(list) = spaces {
        ours.push(json!({ "type": "plain_text", "name": "SPACES", "text": list }));
    }
    if let Some(ns) = rate {
        ours.push(json!({
            "type": "ratelimit",
            "name": "RATE",
            "namespace_id": ns.to_string(),
            "simple": { "limit": RATE_LIMIT, "period": RATE_PERIOD },
        }));
    }
    ours
}

fn from_env(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|v| !v.trim().is_empty())
}

fn rate_namespace(
    cf: &Cloudflare,
    ask: &Ask,
    account: &str,
    worker: &str,
    flag: Option<u64>,
) -> Result<u64, String> {
    if let Some(ns) = flag {
        return Ok(ns);
    }
    let used = (|| -> Result<BTreeSet<u64>, ApiError> {
        let mut used = BTreeSet::new();
        for script in cf.scripts(account)? {
            if script == worker {
                continue;
            }
            for b in cf.bindings(account, &script)?.unwrap_or_default() {
                if b["type"] == "ratelimit" {
                    let ns = &b["namespace_id"];
                    if let Some(n) = ns
                        .as_u64()
                        .or_else(|| ns.as_str().and_then(|s| s.parse().ok()))
                    {
                        used.insert(n);
                    }
                }
            }
        }
        Ok(used)
    })();
    match used {
        Ok(used) => {
            let ns = (FIRST_NAMESPACE..)
                .find(|n| !used.contains(n) && !RESERVED_NAMESPACES.contains(n))
                .unwrap_or(FIRST_NAMESPACE);
            done(&format!(
                "rate-limiting namespace {ns} (the account's other Workers use {})",
                if used.is_empty() {
                    "none".to_owned()
                } else {
                    used.iter()
                        .map(u64::to_string)
                        .collect::<Vec<_>>()
                        .join(", ")
                }
            ));
            Ok(ns)
        }
        Err(e) => {
            say!("  !!  Couldn't read the other Workers' rate-limiting namespaces: {e}");
            say!(
                "      Pick a whole number no other Worker in the account uses (never 7301 or 7302)."
            );
            loop {
                let answer = ask.line("Rate-limiting namespace id", None, "--rate-namespace")?;
                match answer.parse::<u64>() {
                    Ok(n) if n > 0 && !RESERVED_NAMESPACES.contains(&n) => return Ok(n),
                    _ => say!("  Give a positive whole number other than 7301 and 7302."),
                }
            }
        }
    }
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn upload(
    cf: &Cloudflare,
    space: &str,
    account: &Account,
    existing: &[Value],
    rate: Option<u64>,
    app: Option<&str>,
    tag: Option<&str>,
    spaces: Option<&str>,
) -> Result<Uploaded, String> {
    name_fits(space, account)?;
    let bindings = merge_bindings(existing, our_bindings(space, account, rate, app, spaces));
    let migrations = hub_migration(tag);
    cf.upload(
        &account.account_id,
        &account.worker,
        bundle::MAIN,
        &bindings,
        migrations.clone(),
        &bundle::modules(),
    )?;
    let names: Vec<String> = bindings
        .iter()
        .map(|b| binding_name(b).to_owned())
        .collect();
    done(&format!(
        "uploaded the Worker {} ({VERSION}) with {}",
        account.worker,
        names.join(", ")
    ));
    if migrations.is_some() {
        done(&format!(
            "Durable Object {HUB_CLASS} created ({HUB_TAG}), which holds the live streams of the app, the sync process and the board page"
        ));
    }
    cf.put_schedules(&account.account_id, &account.worker, &[CRON])?;
    done(&format!("cron schedule {CRON}"));
    done(BACKUPS_ON);
    Ok(Uploaded { bindings: names })
}

pub struct HostSpec {
    pub host: String,
}

fn parse_host(spec: &str) -> Result<HostSpec, String> {
    let host = spec.split_once('=').map_or(spec, |(host, _)| host);
    let host = p99::config::host_key(host);
    if host.is_empty() {
        return Err(format!("the host is missing in --host {spec:?}"));
    }
    if !is_hostname(&host) {
        return Err(format!("{host} isn't a hostname"));
    }
    Ok(HostSpec { host })
}

fn route_pattern(host: &str) -> String {
    format!("{host}/_p99/*")
}

pub(crate) struct Snapshot<'a> {
    cf: &'a Cloudflare,
    account: &'a str,
    zones: Vec<Named>,
    domains: OnceCell<Answer<Vec<(String, String, String)>>>,
    pages: OnceCell<Answer<Value>>,
    routes: RefCell<HashMap<String, Answer<Vec<Route>>>>,
}

impl<'a> Snapshot<'a> {
    pub(crate) fn take(cf: &'a Cloudflare, account: &'a str) -> Result<Snapshot<'a>, String> {
        Ok(Snapshot::of(cf, account, cf.zones(account)?))
    }

    pub(crate) fn of(cf: &'a Cloudflare, account: &'a str, zones: Vec<Named>) -> Snapshot<'a> {
        Snapshot {
            cf,
            account,
            zones,
            domains: OnceCell::new(),
            pages: OnceCell::new(),
            routes: RefCell::default(),
        }
    }

    fn zone(&self, host: &str) -> Result<&Named, String> {
        crate::cloudflare::zone_for(&self.zones, host)
    }

    fn domains(&self) -> Answer<&[(String, String, String)]> {
        self.domains
            .get_or_init(|| self.cf.domains(self.account))
            .as_deref()
            .map_err(Clone::clone)
    }

    fn domain(&self, host: &str) -> Answer<Option<String>> {
        Ok(self
            .domains()?
            .iter()
            .find(|(_, name, _)| name == host)
            .map(|(_, _, service)| service.clone()))
    }

    fn pages_project(&self, host: &str) -> Answer<Option<String>> {
        let projects = self
            .pages
            .get_or_init(|| self.cf.pages_projects(self.account))
            .as_ref()
            .map_err(Clone::clone)?;
        Ok(crate::cloudflare::pages_project_of(projects, host))
    }

    fn routes(&self, zone: &str) -> Answer<Vec<Route>> {
        self.routes
            .borrow_mut()
            .entry(zone.to_owned())
            .or_insert_with(|| self.cf.routes(zone))
            .clone()
    }
}

pub(crate) enum Placed {
    Route {
        zone: String,
        pattern: String,
        notes: Vec<String>,
        there: bool,
    },
    Domain {
        zone: String,
        host: String,
        notes: Vec<String>,
        there: bool,
    },
}

fn place(snap: &Snapshot, worker: &str, host: &str, pattern: &str) -> Result<Placed, String> {
    let mut notes = Vec::new();
    let zone = snap.zone(host)?;
    notes.push(format!("{host} is on the zone {}", zone.name));
    match snap.domain(host) {
        Ok(Some(service)) => notes.push(format!(
            "the Worker {service} serves {host} as a Custom Domain; it stays, and the route runs in front of it for /_p99/*"
        )),
        Ok(None) => {}
        Err(e) => notes.push(format!("couldn't check Custom Domains: {e}")),
    }
    match snap.pages_project(host) {
        Ok(Some(project)) => notes.push(format!(
            "the Pages project {project} serves {host}; it stays, and the route runs in front of it for /_p99/*"
        )),
        Ok(None) => {}
        Err(e) if e.denied() => notes.push("couldn't check Pages projects (the token has no Pages read; nothing needs it)".into()),
        Err(e) => notes.push(format!("couldn't check Pages projects: {e}")),
    }
    let routes = snap.routes(&zone.id)?;
    for r in routes
        .iter()
        .filter(|r| r.pattern != pattern && covers(&r.pattern, host))
    {
        notes.push(format!(
            "the route {} runs {}; P99's more specific route takes /_p99/* only",
            r.pattern,
            if r.script.is_empty() {
                "no Worker"
            } else {
                &r.script
            }
        ));
    }
    let there = match routes.iter().find(|r| r.pattern == pattern) {
        Some(r) if r.script == worker => {
            notes.push(format!("the route {pattern} is there"));
            true
        }
        Some(r) => {
            return Err(format!(
                "the route {pattern} already runs the Worker {}; P99 leaves it alone (remove it in the dashboard to give it to {worker})",
                if r.script.is_empty() {
                    "(none)"
                } else {
                    &r.script
                }
            ));
        }
        None => false,
    };
    Ok(Placed::Route {
        zone: zone.id.clone(),
        pattern: pattern.to_owned(),
        notes,
        there,
    })
}

fn put(snap: &Snapshot, worker: &str, placed: Placed) -> Result<Routed, String> {
    match placed {
        Placed::Route {
            zone,
            pattern,
            mut notes,
            there,
        } => {
            if !there {
                snap.cf.create_route(&zone, &pattern, worker)?;
                notes.push(format!("added the route {pattern} → {worker}"));
            }
            Ok(Routed {
                notes,
                created: !there,
            })
        }
        Placed::Domain {
            zone,
            host,
            mut notes,
            there,
        } => {
            snap.cf.enable_subdomain(snap.account, worker)?;
            if there {
                notes.push(format!("{host} is the Worker's Custom Domain"));
            } else {
                snap.cf.attach_domain(snap.account, &zone, &host, worker)?;
                notes.push(format!("{host} is now the Worker's Custom Domain"));
            }
            Ok(Routed {
                notes,
                created: !there,
            })
        }
    }
}

fn route(snap: &Snapshot, worker: &str, host: &str) -> Result<Routed, String> {
    put(
        snap,
        worker,
        place(snap, worker, host, &route_pattern(host))?,
    )
}

pub(crate) fn place_app(
    snap: &Snapshot,
    worker: &str,
    address: &crate::app::Address,
) -> Result<Option<Placed>, String> {
    match address {
        crate::app::Address::Own(host) => {
            let zone = snap.zone(host)?;
            let there = match snap.domain(host)? {
                Some(service) if service == worker => true,
                Some(service) => {
                    return Err(format!(
                        "{host} is already the Custom Domain of the Worker {service}; P99 leaves it alone"
                    ));
                }
                None => false,
            };
            Ok(Some(Placed::Domain {
                zone: zone.id.clone(),
                host: host.clone(),
                notes: vec![format!("{host} is on the zone {}", zone.name)],
                there,
            }))
        }
        crate::app::Address::Site(host) => {
            place(snap, worker, host, &format!("{host}/_p99")).map(Some)
        }
        crate::app::Address::WorkersDev(_) => Ok(None),
    }
}

const CONNECTOR_DOCUMENTS: [&str; 2] = [
    "/.well-known/oauth-protected-resource/_p99*",
    "/.well-known/oauth-authorization-server/_p99*",
];

fn place_documents(
    snap: &Snapshot,
    worker: &str,
    address: &crate::app::Address,
) -> Result<Vec<Placed>, String> {
    let crate::app::Address::Site(host) = address else {
        return Ok(Vec::new());
    };
    CONNECTOR_DOCUMENTS
        .iter()
        .map(|path| {
            let pattern = format!("{host}{path}");
            let mut placed = place(snap, worker, host, &pattern)?;
            if let Placed::Route { notes, .. } = &mut placed {
                notes.retain(|note| note.starts_with(&format!("the route {pattern} ")));
            }
            Ok(placed)
        })
        .collect()
}

pub(crate) fn open_placed(
    snap: &Snapshot,
    worker: &str,
    address: &crate::app::Address,
    placed: Option<Placed>,
) -> Result<Vec<String>, String> {
    match placed {
        Some(placed) => Ok(put(snap, worker, placed)?.notes),
        None => {
            snap.cf.enable_subdomain(snap.account, worker)?;
            Ok(vec![format!(
                "the Worker answers on its workers.dev address {}",
                address.host()
            )])
        }
    }
}

fn route_host(pattern: &str) -> Option<&str> {
    let host = pattern.split('/').next()?;
    (!host.contains('*') && !host.is_empty()).then_some(host)
}

pub(crate) fn held(snap: &Snapshot, worker: &str) -> Result<(Vec<String>, Vec<String>), String> {
    let mut routes = Vec::new();
    for zone in &snap.zones {
        routes.extend(
            snap.routes(&zone.id)?
                .into_iter()
                .filter(|r| r.script == worker)
                .map(|r| r.pattern),
        );
    }
    let domains = snap
        .domains()?
        .iter()
        .filter(|(_, _, service)| service == worker)
        .map(|(_, host, _)| host.clone())
        .collect();
    Ok((routes, domains))
}

pub(crate) fn sweep(snap: &Snapshot, worker: &str, wanted: &[String], remove: bool) -> Vec<String> {
    let cf = snap.cf;
    let kept = |host: &str| wanted.iter().any(|w| w.eq_ignore_ascii_case(host));
    let mut said = Vec::new();
    const LEFT: &str = "left as it is; p99 deploy --remove-unused removes it";
    for zone in &snap.zones {
        let Ok(routes) = snap.routes(&zone.id) else {
            continue;
        };
        let mut left: Vec<String> = Vec::new();
        for r in &routes {
            match route_host(&r.pattern) {
                Some(host) if r.script == worker && !kept(host) && !remove => said.push(format!(
                    "the route {} serves {host}, which the space no longer uses: {LEFT}",
                    r.pattern
                )),
                Some(host) if r.script == worker && !kept(host) => {
                    match cf.delete_route(&zone.id, &r.id) {
                        Ok(()) => {
                            said.push(format!(
                                "removed the route {}: the space no longer uses {host}",
                                r.pattern
                            ));
                            left.push(host.to_owned());
                        }
                        Err(e) => {
                            said.push(format!("couldn't remove the route {}: {e}", r.pattern))
                        }
                    }
                }
                _ => {}
            }
        }
        left.sort();
        left.dedup();
        for host in left {
            if routes
                .iter()
                .any(|r| r.script != worker && covers(&r.pattern, &host))
            {
                continue;
            }
            let Ok(records) = cf.dns_records(&zone.id, &host) else {
                continue;
            };
            if !originless(&records) {
                continue;
            }
            for record in &records {
                let id = record["id"].as_str().unwrap_or_default();
                if !id.is_empty() && cf.delete_record(&zone.id, id).is_ok() {
                    said.push(format!(
                        "removed the placeholder DNS record of {host}, which only led to P99"
                    ));
                }
            }
        }
    }
    if let Ok(domains) = snap.domains() {
        for (id, host, service) in domains {
            if service == worker && !kept(host) && !remove {
                said.push(format!(
                    "the Custom Domain {host} leads to this space, which no longer uses it: {LEFT}"
                ));
            } else if service == worker && !kept(host) {
                match cf.delete_domain(snap.account, id) {
                    Ok(()) => said.push(format!(
                        "removed the Custom Domain {host}: the space no longer uses it"
                    )),
                    Err(e) => said.push(format!("couldn't remove the Custom Domain {host}: {e}")),
                }
            }
        }
    }
    said
}

fn originless(records: &[Value]) -> bool {
    let mut addresses = records
        .iter()
        .filter(|r| matches!(r["type"].as_str(), Some("A" | "AAAA" | "CNAME")))
        .peekable();
    addresses.peek().is_some()
        && addresses.all(|r| {
            let content = r["content"].as_str().unwrap_or_default();
            r["proxied"] == true && (content == "100::" || content.starts_with("192.0.2."))
        })
}

fn place_root(
    snap: &Snapshot,
    space: &str,
    worker: &str,
    address: &crate::app::Address,
) -> Result<Option<Placed>, String> {
    let crate::app::Address::Site(host) = address else {
        return Ok(None);
    };
    let Some(zone) = crate::cloudflare::zone_of(&snap.zones, host) else {
        return Ok(None);
    };
    let records = snap.cf.dns_records(&zone.id, host).map_err(|e| {
        let allow = if e.denied() {
            format!("; give the token Zone › DNS: Read on the zone {}", zone.name)
        } else {
            String::new()
        };
        format!("couldn't read the DNS records of {host}, so the space {space} isn't deployed: {e}{allow}")
    })?;
    if !originless(&records) {
        return Ok(None);
    }
    if snap.domain(host).is_ok_and(|s| s.is_some())
        || snap
            .routes(&zone.id)?
            .iter()
            .any(|r| r.script != worker && covers(&r.pattern, host))
    {
        return Ok(None);
    }
    let mut placed = place(snap, worker, host, &format!("{host}/*"))?;
    if let Placed::Route { notes, .. } = &mut placed {
        notes.push(format!(
            "{host} has no server behind its DNS record, so the whole host goes to {worker}; remove the route {host}/* before putting a site there"
        ));
    }
    Ok(Some(placed))
}

fn read_back(agent: &ureq::Agent, url: &str, site: bool) -> Board {
    let bare = url.trim_start_matches("https://");
    let (host, path) = bare.split_once('/').unwrap_or((bare, ""));
    let local = local_hosts();
    let origin = host_origin(host);
    let mut board = Board {
        url: url.to_owned(),
        ok: false,
        status: None,
        access: false,
        site,
    };
    for attempt in 0..6 {
        if attempt > 0 && local.is_none() {
            p99::pace::pause(Duration::from_secs(5));
        }
        let mut at = format!("/{path}");
        for _ in 0..3 {
            let Ok(r) = agent.get(format!("{origin}{at}")).call() else {
                board.status = None;
                break;
            };
            board.status = Some(r.status().as_u16());
            let location = r
                .headers()
                .get("location")
                .and_then(|v| v.to_str().ok())
                .unwrap_or_default();
            if !r.status().is_redirection() {
                break;
            }
            if crate::client::is_access(location) {
                board.access = true;
                break;
            }
            if !location.starts_with('/') || location.starts_with("//") {
                break;
            }
            at = location.to_owned();
        }
        board.ok = board.access
            || board
                .status
                .is_some_and(|s| if site { s < 500 } else { s == 200 });
        if board.ok {
            break;
        }
    }
    board
}

fn said_board(board: &Board) {
    let url = &board.url;
    match board.status {
        _ if board.access => done(&format!("{url} is behind Cloudflare Access")),
        Some(status) if board.ok => done(&format!("{url} answers {status}")),
        _ if board.site => say!("  !!  the bare host {url} doesn't answer"),
        _ => say!("  !!  the board at {url} doesn't answer 200"),
    }
}

fn covers(pattern: &str, host: &str) -> bool {
    let pattern = pattern
        .trim_start_matches("https://")
        .trim_start_matches("http://");
    let pattern_host = pattern.split('/').next().unwrap_or_default();
    match pattern_host.strip_prefix('*') {
        Some(rest) => host.ends_with(rest),
        None => pattern_host == host,
    }
}

enum Said {
    Ok(String),
    Warn(String),
}

impl Said {
    fn say(&self) {
        match self {
            Said::Ok(line) => done(line),
            Said::Warn(line) => say!("{line}"),
        }
    }
}

fn agent() -> ureq::Agent {
    p99::client::http(Duration::from_secs(10))
}

pub(crate) fn local_hosts() -> Option<String> {
    from_env("P99_HOST_URL")
}

pub(crate) fn host_origin(host: &str) -> String {
    match local_hosts() {
        Some(t) => t.replace("{host}", host).trim_end_matches('/').to_owned(),
        None => format!("https://{host}"),
    }
}

fn health_of(agent: &ureq::Agent, host: &str) -> (Health, Said) {
    let url = format!("https://{host}/_p99/health");
    if local_hosts().is_none() && std::net::ToSocketAddrs::to_socket_addrs(&(host, 443)).is_err() {
        return (
            Health {
                host: host.to_owned(),
                ok: false,
                version: None,
                access: false,
                unresolved: true,
            },
            Said::Warn(format!(
                "  --  {host} has no DNS record yet, so its check is skipped; p99 deploy checks it once it resolves"
            )),
        );
    }
    let fetch = format!("{}/_p99/health", host_origin(host));
    let mut last = String::new();
    let mut answered = None;
    let mut access = false;
    for attempt in 0..6 {
        if attempt > 0 {
            p99::pace::pause(Duration::from_secs(5));
        }
        match agent.get(&fetch).call() {
            Ok(mut r) if r.status().as_u16() == 200 => {
                let body: Value = r.body_mut().read_json().unwrap_or_default();
                let version = body["version"].as_str().unwrap_or_default();
                answered = Some(version.to_owned());
                if version == VERSION {
                    last.clear();
                    break;
                }
                last = format!("answers version {version}, not {VERSION} yet");
            }
            Ok(r) => {
                let location = r
                    .headers()
                    .get("location")
                    .and_then(|v| v.to_str().ok())
                    .unwrap_or("");
                if r.status().is_redirection() && crate::client::is_access(location) {
                    access = true;
                    last.clear();
                    break;
                }
                last = format!("answers HTTP {}", r.status().as_u16());
            }
            Err(e) => last = e.to_string(),
        }
    }
    let said = if access {
        Said::Ok(format!(
            "{url} is behind Cloudflare Access, as expected for a private host"
        ))
    } else if last.is_empty() {
        Said::Ok(format!("{url} answers {VERSION}"))
    } else {
        Said::Warn(format!(
            "  !!  {url} {last}; the route or DNS may need a minute (is the host proxied through Cloudflare?)"
        ))
    };
    (
        Health {
            host: host.to_owned(),
            ok: last.is_empty(),
            version: answered,
            access,
            unresolved: false,
        },
        said,
    )
}

fn joined<T: Send>(runs: Vec<std::thread::ScopedJoinHandle<'_, T>>) -> Vec<T> {
    runs.into_iter()
        .map(|run| run.join().unwrap_or_else(|p| std::panic::resume_unwind(p)))
        .collect()
}

fn checks(hosts: &[&str], boards: &[(String, bool)]) -> (Vec<Health>, Vec<Board>) {
    let agent = agent();
    let (healths, boards) = std::thread::scope(|s| {
        let healths: Vec<_> = hosts
            .iter()
            .map(|host| s.spawn(|| health_of(&agent, host)))
            .collect();
        let boards: Vec<_> = boards
            .iter()
            .map(|(url, site)| s.spawn(|| read_back(&agent, url, *site)))
            .collect();
        (joined(healths), joined(boards))
    });
    let healths = healths
        .into_iter()
        .map(|(health, said)| {
            said.say();
            health
        })
        .collect();
    boards.iter().for_each(said_board);
    (healths, boards)
}

fn health(hosts: &[&str]) -> Vec<Health> {
    checks(hosts, &[]).0
}

pub fn setup(args: &SetupArgs, global: &Global) -> Result<(), String> {
    if !args.token_stdin {
        return set_up(args, global, None);
    }
    STEPS.store(global.json, Ordering::Relaxed);
    let token = read_token().inspect_err(|why| failed("token", why))?;
    set_up(args, global, Some(token)).inspect_err(|why| {
        let at = AT.lock().map(|at| *at).unwrap_or("token");
        failed(at, why);
    })
}

fn read_token() -> Result<String, String> {
    let mut text = String::new();
    io::stdin()
        .lock()
        .read_to_string(&mut text)
        .map_err(|e| format!("reading the token from standard input: {e}"))?;
    let token = text.trim();
    if token.is_empty() || token.contains(char::is_whitespace) {
        return Err(format!(
            "{BAD_TOKEN}: give one token alone on standard input"
        ));
    }
    Ok(token.to_owned())
}

pub fn error_of(why: &str) -> Value {
    let (code, permission) = if why.starts_with(BAD_TOKEN) || why.starts_with("the token is ") {
        ("bad-token", None)
    } else if let Some(missing) = why.strip_prefix(LACKS) {
        ("missing-permission", Some(missing.to_owned()))
    } else if why.contains(TAKEN) {
        ("name-taken", None)
    } else if why.contains(": give it with --") {
        ("missing-answer", None)
    } else {
        ("failed", None)
    };
    let mut error = json!({ "code": code, "message": why });
    if let Some(permission) = permission {
        error["permission"] = json!(permission);
    }
    json!({ "error": error })
}

fn failed(step: &'static str, why: &str) {
    if STEPS.load(Ordering::Relaxed) {
        mark(step, "failed", why);
        println!("{}", error_of(why));
    }
}

fn set_up(args: &SetupArgs, global: &Global, given: Option<String>) -> Result<(), String> {
    QUIET.store(global.json, Ordering::Relaxed);
    let stepped = given.is_some();
    let mut config = Config::load()?;
    let store = match args.store.as_deref() {
        Some(text) => Some(p99::keychain::Store::parse(text)?),
        None if config.secrets.default == "keychain" => Some(p99::keychain::Store::Keychain),
        None => None,
    };
    let mut s = Session {
        given,
        store,
        space: String::new(),
        ask: Ask {
            yes: args.access.yes || stepped,
        },
        access: &args.access,
        hosts: args
            .hosts
            .iter()
            .map(|spec| parse_host(spec).map(|h| h.host))
            .collect::<Result<_, _>>()?,
        vault: None,
    };
    let total = 10;
    say!(
        "P99 setup puts P99 on a Cloudflare account: one D1 database, one R2 bucket and one Worker."
    );
    say!("Every step checks what exists first, so it is safe to run again: it picks up where it");
    say!("stopped, and the config is saved after each step.");

    step(
        1,
        total,
        "You",
        "P99 acts as you in the CLI and the app, and your e-mail is the space's first Owner.",
    );
    let name = match (&args.slug, &global.account) {
        (Some(name), _) | (None, Some(name)) => name.clone(),
        (None, None) if config.accounts.is_empty() => "main".to_owned(),
        (None, None) => {
            let names: Vec<&str> = config.accounts.keys().map(String::as_str).collect();
            say!(
                "      The config has the space{} {}. Name one to continue its setup, or a new name to add a space.",
                if names.len() == 1 { "" } else { "s" },
                names.join(", ")
            );
            s.ask.line("Space name", None, "--slug")?
        }
    };
    s.space = name.clone();
    if !name
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
    {
        return Err(format!(
            "{name}: use letters, digits, - and _ in a space name"
        ));
    }
    let me = s.me(&mut config, &name)?;
    if let Some(entry) = config.accounts.get_mut(&name) {
        entry.me = me.clone();
    }
    if config.accounts.contains_key(&name) {
        note(&format!("continuing the setup of the space {name}"));
    } else {
        note(&format!(
            "adding the space {name}; other spaces stay as they are"
        ));
    }
    config.save()?;

    step(
        2,
        total,
        "The Cloudflare token",
        "P99 talks to Cloudflare's API with a token you create, limited to what it needs.\nThe token is checked against Cloudflare before anything is created.",
    );
    let existing = config.accounts.get(&name).cloned();
    let (token, cf, cf_account) = s.token(existing.as_ref())?;
    let fresh = existing.is_none();
    let mut account = existing.unwrap_or_default();
    if fresh && args.no_shared_sign_in {
        account.link = Some(p99::config::LINK_NONE.to_owned());
    } else if fresh
        && !crate::door_link::store_path()
        && p99::door::address_of(Some(&config)).is_some()
    {
        account.link = Some(p99::config::LINK_SELF.to_owned());
    }
    account.me = me;
    if let Some(shown) = &args.space_name {
        account.name = Some(shown.clone());
    }
    if account.account_id != cf_account.id {
        account.database_id.clear();
    }
    account.account_id = cf_account.id.clone();
    account.token = token;
    if let Some(w) = &args.worker {
        account.worker = w.clone();
    }
    if let Some(d) = &args.database {
        if *d != account.database {
            account.database_id.clear();
        }
        account.database = d.clone();
    }
    if let Some(b) = &args.bucket {
        account.bucket = b.clone();
    }
    let id = account.account_id.clone();
    let save = |config: &mut Config, account: &Account| -> Result<(), String> {
        config.accounts.insert(name.clone(), account.clone());
        if config.default_account.is_none() {
            config.default_account = Some(name.clone());
        }
        config.save()
    };
    save(&mut config, &account)?;

    step(
        3,
        total,
        "The D1 database",
        "D1 keeps cards, comments, events, people and codes.",
    );
    mark(
        "database",
        "start",
        &format!("the D1 database {}", account.database),
    );
    let db = ensure_database(&cf, &id, &account.database_id, &account.database)?;
    account.database = db.name;
    account.database_id = db.id;
    save(&mut config, &account)?;
    mark(
        "database",
        "done",
        &format!(
            "the D1 database {} ({})",
            account.database, account.database_id
        ),
    );

    step(
        4,
        total,
        "The schema",
        "Migrations are applied in order and recorded in d1_migrations, as wrangler records them.",
    );
    mark("migrations", "start", "applying the migrations");
    migrate(&cf, &account, args.accept_plan.as_deref())?;
    mark("migrations", "done", "the schema is current");

    step(
        5,
        total,
        "The R2 bucket",
        "R2 keeps attachments and the daily backups.",
    );
    mark(
        "files",
        "start",
        &format!("the R2 bucket {}", account.bucket),
    );
    ensure_bucket(&cf, &id, &account.bucket)?;
    save(&mut config, &account)?;
    mark(
        "files",
        "done",
        &format!("the R2 bucket {}", account.bucket),
    );

    step(
        6,
        total,
        "The key",
        "The CLI and the app sign every request with the space's key; the Worker holds\nthe same key as its secret KEY_P99.",
    );
    if account.key.is_empty() {
        let given = match args.key_from.as_deref() {
            Some(spec) => {
                let secret = Secret::from_spec(spec)?;
                let plain = secret.read()?;
                Some((secret, plain))
            }
            None if !s.ask.yes => s
                .ask
                .origin("the P99 key", "make a new one", "--key-from")?,
            None => None,
        };
        match given {
            Some((secret, _)) => {
                account.key = s.keep("P99 key", "key", secret)?;
                done(&format!("the key is {}", account.key.kept()));
            }
            None => {
                let key = new_key()?;
                account.key = s.keep("P99 key", "key", Secret::Text(key))?;
                done("made a new key (32 random bytes)");
            }
        }
    } else {
        done("the space has its key");
    }
    save(&mut config, &account)?;

    step(
        7,
        total,
        "Mail (optional)",
        "P99 sends no mail by default: the app and the web board show the cards. With a Resend API key it mails\nOwners about new cards and the people who filed them about replies and fixes.",
    );
    let mut key = match args.resend_key.as_deref() {
        Some(spec) => {
            let secret = Secret::from_spec(spec)?;
            let plain = secret.read()?;
            Some((secret, plain))
        }
        None => from_env("P99_RESEND_KEY").map(|plain| (Secret::Text(plain.clone()), plain)),
    };
    if key.is_none()
        && account.resend_key.is_none()
        && !args.no_mail
        && !s.ask.yes
        && s.ask.confirm("Turn mail on through Resend?", false)?
    {
        key = match s
            .ask
            .origin("the Resend API key", "paste it now", "--resend-key")?
        {
            Some(pair) => Some(pair),
            None => {
                let plain = s.ask.secret("Resend API key", "--resend-key")?;
                Some((Secret::Text(plain.clone()), plain))
            }
        };
    }
    let mut resend_source = None;
    let mail = match key {
        Some((secret, key)) => {
            if !matches!(secret, Secret::Text(_)) {
                resend_source = Some(secret);
            }
            let from = match &args.mail_from {
                Some(f) => f.clone(),
                None => s.ask.line(
                    "Mail sender, such as P99 <p99@example.com>",
                    None,
                    "--mail-from",
                )?,
            };
            let note = crate::email::check_sender(&key, &from)?;
            Some((key, from, note))
        }
        None => None,
    };
    let mail_on = mail.is_some() || account.resend_key.is_some();
    if mail_on {
        done("mail is on");
    } else {
        done("mail stays off");
    }

    step(
        8,
        total,
        "The Worker",
        "One Worker serves every host of the space. It is uploaded with its bindings (DB, BUCKET,\nRATE, VERSION, BUNDLE, SPACE, SPACE_NAME, HUB) and its secrets (KEY_P99, MANAGERS, and\nCODE_PEPPER, which keys the stored hashes of the personal codes so the database alone can't\nrecover one).",
    );
    mark("worker", "start", &format!("the Worker {}", account.worker));
    let existing = cf.bindings(&id, &account.worker)?;
    if let Some(bindings) = &existing
        && let Some(db) = find_binding(bindings, "d1", Some("DB"))
        && d1_id(db) != account.database_id
    {
        return Err(format!(
            "a Worker called {} {TAKEN}; give P99's Worker another name with --worker",
            account.worker
        ));
    }
    let bindings = existing.unwrap_or_default();
    let rate = match find_binding(&bindings, "ratelimit", Some("RATE")) {
        Some(_) => None,
        None => Some(rate_namespace(
            &cf,
            &s.ask,
            &id,
            &account.worker,
            args.rate_namespace,
        )?),
    };
    let tag = cf.migration_tag(&id, &account.worker)?;
    upload(
        &cf,
        &name,
        &account,
        &bindings,
        rate,
        None,
        tag.as_deref(),
        crate::app::switch(&config, &name).as_deref(),
    )?;
    let secrets = cf.secrets(&id, &account.worker)?;
    cf.put_secret(&id, &account.worker, "KEY_P99", &account.key.read()?)?;
    done("secret KEY_P99");
    if !secrets.iter().any(|s| s == "MANAGERS") {
        let manager = config.me_for(&name).email;
        cf.put_secret(&id, &account.worker, "MANAGERS", &manager)?;
        done(&format!("secret MANAGERS = {manager}"));
    } else {
        done("secret MANAGERS is kept as it is");
    }
    pepper(&cf, &id, &account.worker, &secrets)?;
    if let Some((key, from, checked)) = &mail {
        crate::email::store(&cf, &account, "resend", Some(from), checked.as_deref())?;
        cf.put_secret(&id, &account.worker, "RESEND_API_KEY", key)?;
        done(&format!("secret RESEND_API_KEY, mail from {from}"));
        if let Some(source) = resend_source {
            account.resend_key = Some(source);
            save(&mut config, &account)?;
        }
        if let Some(why) = checked {
            note(why);
        }
    } else if let Some(k) = &account.resend_key {
        cf.put_secret(&id, &account.worker, "RESEND_API_KEY", &k.read()?)?;
        done("secret RESEND_API_KEY");
        if crate::email::adopt_legacy(&cf, &account)? {
            done("the mail sender moved from the config to the database");
        }
    }

    mark(
        "worker",
        "done",
        &format!("the Worker {} ({VERSION})", account.worker),
    );
    step(
        9,
        total,
        "Custom addresses (optional)",
        "A hostname on one of the account's zones gets the route <host>/_p99/*, and the space answers there.\nLeave it blank to use the Worker's workers.dev address, which p99 deploy turns on.",
    );
    let mut specs = Vec::new();
    for spec in &args.hosts {
        specs.push(parse_host(spec)?);
    }
    if specs.is_empty() {
        let known: Vec<&str> = config.hosts_of(&name);
        let default = known.join(", ");
        if default.is_empty() {
            say!("      Leave it blank to use the workers.dev address.");
        }
        let answer = s.ask.line(
            "Hostnames for this space, comma separated",
            Some(default.as_str()),
            "--host",
        )?;
        for host in answer.split([',', ' ']).filter(|h| !h.is_empty()) {
            let host = p99::config::host_key(host);
            if !is_hostname(&host) {
                return Err(format!("{host} isn't a hostname"));
            }
            specs.push(HostSpec { host });
        }
    }
    let snap = Snapshot::take(&cf, &id)?;
    let mut failed = Vec::new();
    let mut routed: Vec<(String, Routed)> = Vec::new();
    for spec in &specs {
        if let Some(other) = config.hosts.get(&spec.host).filter(|h| h.account != name) {
            say!(
                "  !!  {} belongs to the space {}; skipped",
                spec.host,
                other.account
            );
            failed.push(spec.host.clone());
            continue;
        }
        match route(&snap, &account.worker, &spec.host) {
            Ok(routes) => {
                routes.notes.iter().for_each(|n| done(n));
                routed.push((spec.host.clone(), routes));
            }
            Err(why) => {
                say!("  !!  {why}");
                failed.push(spec.host.clone());
                continue;
            }
        }
        let mut entry = config.hosts.get(&spec.host).cloned().unwrap_or_default();
        entry.account = name.clone();
        config.hosts.insert(spec.host.clone(), entry);
        save(&mut config, &account)?;
    }

    if config.hosts_of(&name).is_empty() && account.url.is_none() {
        let found = match crate::app::address(&cf, &account, &[])? {
            Some(found) => Some(found),
            None => crate::app::name_workers_dev(&cf, &name, &account)?,
        };
        match found {
            Some(address) => {
                cf.enable_subdomain(&id, &account.worker)?;
                account.url = Some(format!("https://{}/_p99", address.host()));
                save(&mut config, &account)?;
                done(&format!("the space answers on {}", address.url()));
            }
            None => note(crate::app::NO_SUBDOMAIN),
        }
    }
    let page = page_of(&config, &name, &account)?;
    let shared = match page {
        Some(page) => {
            let bindings = cf.bindings(&id, &account.worker)?.unwrap_or_default();
            let tag = cf.migration_tag(&id, &account.worker)?;
            let switch = crate::app::switch(&config, &name);
            let binding = page.binding();
            let mut send = |account: &Account, bindings: &[Value]| -> Result<(), String> {
                upload(
                    &cf,
                    &name,
                    account,
                    bindings,
                    None,
                    Some(&binding),
                    tag.as_deref(),
                    switch.as_deref(),
                )
                .map(|_| ())
            };
            save(&mut config, &account)?;
            let host = page.host().to_owned();
            let zone = crate::cloudflare::zone_of(&snap.zones, &host).map(|z| z.name.clone());
            let shared = share(
                &mut config,
                &name,
                &cf,
                &host,
                zone.as_deref(),
                &bindings,
                &secrets,
                args.no_shared_sign_in,
                &mut send,
            )?;
            if let Some(held) = config.accounts.get(&name) {
                account = held.clone();
            }
            done(&format!("the P99 page and its links use {}", page.url()));
            shared
        }
        None => Shared::none("the space has no address yet"),
    };

    let hosts: Vec<&str> = config.hosts_of(&name);
    let mut checked = Vec::new();
    if !hosts.is_empty() {
        say!("\nChecking the hosts answer this version:");
        checked = health(&hosts);
    }

    step(
        10,
        total,
        "Your sign-in",
        "The first Owner gets a personal code with an authenticator: your link to the board and\nthe 6-digit codes that sign you in on the P99 page. Neither is printed.",
    );
    mark("sign-in", "start", "your personal code and authenticator");
    let signed =
        owner_sign_in(&mut s, &mut config, &name, args.mail_me, mail_on).unwrap_or_else(|why| {
            say!("  !!  your sign-in isn't ready: {why}; run p99 setup again");
            SignIn::failed(why)
        });
    if signed.error.is_none()
        && let Some(store) = s.store.clone()
    {
        for field in ["code", "authenticator"] {
            config.keep_secret(&format!("{name}.{field}"), &store)?;
        }
        config.save()?;
    }
    match &signed.error {
        Some(why) => mark("sign-in", "failed", why),
        None => mark("sign-in", "done", "your sign-in is kept"),
    }
    let hosts: Vec<String> = config
        .hosts_of(&name)
        .into_iter()
        .map(str::to_owned)
        .collect();
    say!("\nThe space {name} is set up:");
    say!("  Cloudflare account  {}", account.account_id);
    say!("  Worker              {} ({VERSION})", account.worker);
    say!(
        "  D1 database         {} ({})",
        account.database,
        account.database_id
    );
    say!("  R2 bucket           {}", account.bucket);
    say!("  backups             on: one a day, keeping the last 7");
    say!("  key                 p99, {}", account.key.kept());
    say!(
        "  mail                {}",
        if mail_on { "on" } else { "off" }
    );
    for host in &hosts {
        say!("  host                {host}");
    }
    say!("  shared sign-in      {}", shared.line());
    say!("  config              {}", crate::config::path().display());
    if !failed.is_empty() {
        say!(
            "\nNot added: {}. Fix what's named above and run p99 setup again.",
            failed.join(", ")
        );
    }
    say!("\nInvite people:");
    let invite = "p99 invite --space --name \"Grace Hopper\" --email grace@example.com".to_owned();
    say!("  {invite}");
    let mut shared = shared;
    own_list(&s, &mut config, &name, &mut shared, global.json);
    if stepped {
        mark("done", "done", &format!("the space {name} is set up"));
        if STEPS.load(Ordering::Relaxed) {
            println!(
                "{}",
                json!({
                    "done": true,
                    "space": {
                        "slug": name,
                        "name": account.name.clone().unwrap_or_else(|| name.clone()),
                        "account_id": account.account_id,
                        "worker": account.worker,
                        "version": VERSION,
                        "database": {"name": account.database, "id": account.database_id},
                        "bucket": account.bucket,
                        "token": account.token.kind(),
                        "key": account.key.kind(),
                        "mail": mail_on,
                        "hosts": hosts,
                        "sign_in": signed,
                        "shared_sign_in": shared,
                    },
                })
            );
        }
        return Ok(());
    }
    if global.json {
        let hosts_json: Vec<Value> = hosts
            .iter()
            .map(|h| {
                let did = routed.iter().find(|(r, _)| r == h).map(|(_, r)| r);
                json!({
                    "host": h,
                    "routes": [route_pattern(h)],
                    "created": did.map(|r| r.created),
                    "notes": did.map(|r| r.notes.clone()).unwrap_or_default(),
                    "health": checked.iter().find(|c| c.host == *h),
                })
            })
            .collect();
        emit(&json!({
            "account": name,
            "account_id": account.account_id,
            "worker": account.worker,
            "version": VERSION,
            "database": {"name": account.database, "id": account.database_id},
            "bucket": account.bucket,
            "key": account.key.kind(),
            "mail": mail_on,
            "hosts": hosts_json,
            "failed": failed,
            "config": crate::config::path().display().to_string(),
            "next": invite,
            "sign_in": signed,
            "shared_sign_in": shared,
            "ok": failed.is_empty() && signed.error.is_none(),
        }))?;
    }
    Ok(())
}

pub(crate) fn space_client(config: &Config, name: &str) -> Result<crate::client::Client, String> {
    match (local_hosts(), config.hosts_of(name).first()) {
        (Some(_), Some(host)) => {
            crate::client::Client::at(config, name, format!("{}/_p99", host_origin(host)))
        }
        _ => crate::client::Client::among(config, name, None, &None),
    }
}

#[allow(clippy::too_many_arguments)]
fn share(
    config: &mut Config,
    name: &str,
    cf: &Cloudflare,
    host: &str,
    zone: Option<&str>,
    bindings: &[Value],
    secrets: &[String],
    opted_out: bool,
    send: &mut crate::door_link::Upload,
) -> Result<Shared, String> {
    use crate::door_link::{Attempt, OnWorker, Resume};
    let door = p99::door::address_of(Some(config));
    let mut account = config
        .accounts
        .get(name)
        .cloned()
        .ok_or_else(|| format!("no space is called {name}"))?;
    let on = crate::door_link::on_worker(bindings, secrets, name);
    if on == OnWorker::Store {
        if account.linked() {
            account.link = None;
            config.accounts.insert(name.to_owned(), account.clone());
            config.save()?;
        }
        send(&account, bindings)?;
        return Ok(Shared::none(
            "this space is linked with the profile store's token",
        ));
    }
    if let OnWorker::Linked(handle) = &on {
        let mine = door.clone();
        let door = crate::door_link::door_on(bindings).or(mine.clone());
        if let (Some(there), Some(mine)) = (&door, &mine)
            && !crate::door_link::same_door(there, mine)
        {
            note(&format!(
                "the space is on the shared sign-in {there}, not on {mine}, the one this machine names; p99 spaces link {name} moves it"
            ));
        }
        if account.handle_of(name) != handle || !account.linked() {
            account.handle = Some(handle.clone());
            account.link = Some(p99::config::LINK_SELF.to_owned());
            config.accounts.insert(name.to_owned(), account.clone());
            config.save()?;
        }
        if opted_out {
            send(&account, bindings)?;
            note(&format!(
                "the space is on the shared sign-in as {handle}; p99 spaces unlink {name} takes it off"
            ));
            return Ok(Shared::linked(handle, door.as_deref(), None));
        }
        match crate::door_link::resume(config, name, door.as_deref(), host, handle) {
            Resume::Live(linked) => {
                send(&account, bindings)?;
                done(&format!("the space is on the shared sign-in as {handle}"));
                if let Some(why) = &linked.note {
                    note(why);
                }
                let mut shared = Shared::linked(handle, door.as_deref(), linked.note);
                shared.resumed = true;
                return Ok(shared);
            }
            Resume::Trouble(why) => {
                send(&account, bindings)?;
                note(&format!(
                    "the shared sign-in couldn't be checked for this space: {why}; run p99 setup again"
                ));
                return Ok(Shared::failed(door.as_deref(), &why));
            }
            Resume::Gone => {}
        }
    }
    let plain = crate::door_link::bound(bindings, false);
    if opted_out {
        if !account.unlinked() {
            account.link = Some(p99::config::LINK_NONE.to_owned());
            config.accounts.insert(name.to_owned(), account.clone());
            config.save()?;
        }
        send(&account, &plain)?;
        note("the space stays off the shared sign-in; people join it with its own address");
        return Ok(Shared::none("--no-shared-sign-in was given"));
    }
    if crate::door_link::store_path() {
        send(&account, &plain)?;
        return Ok(Shared::none(
            "P99_PROFILES is set: p99 deploy links this space with the profile store's token",
        ));
    }
    let Some(door) = door else {
        send(&account, &plain)?;
        return Ok(Shared::none(
            "this machine has no shared sign-in address ([door] address is none)",
        ));
    };
    if !account.linked() {
        send(&account, &plain)?;
        let why = if account.unlinked() {
            format!(
                "this space was kept off the shared sign-in; p99 spaces link {name} lists it there"
            )
        } else {
            let hint = crate::door_link::hint(name, &door);
            note(&hint);
            hint
        };
        return Ok(Shared::none(&why));
    }
    let want = crate::door_link::want(name, &account, host, zone);
    match crate::door_link::link_self(config, name, &door, host, &want, cf, send, bindings, None) {
        Attempt::Linked(linked) => {
            done(&format!(
                "the space is on the shared sign-in {door} as {}; the people it invites find it there once they accept it",
                linked.handle
            ));
            if let Some(why) = &linked.note {
                note(why);
            }
            Ok(Shared::linked(&linked.handle, Some(&door), linked.note))
        }
        Attempt::Unreserved(why) => {
            send(&account, &plain)?;
            note(&format!(
                "the space isn't on the shared sign-in {door}: {why}; it works without, and p99 setup tries again"
            ));
            Ok(Shared::failed(Some(&door), &why))
        }
        Attempt::Unconfirmed(why) => {
            note(&format!(
                "the space isn't on the shared sign-in {door} yet: {why}; it works without, and p99 setup tries again"
            ));
            Ok(Shared::failed(Some(&door), &why))
        }
        Attempt::Broken(why) => Err(why),
    }
}

fn own_list(s: &Session, config: &mut Config, name: &str, shared: &mut Shared, json: bool) {
    if shared.state != "linked" {
        return;
    }
    let at_terminal = !s.ask.yes && !json && io::stdin().is_terminal();
    let resumed = shared.resumed;
    let mut asked = false;
    let mut typed = |email: &str| -> Option<String> {
        if !asked {
            asked = true;
            if resumed {
                say!("      A 6-digit code is on its way to {email}.");
            } else {
                say!("\nYour own list on the shared sign-in");
                say!(
                    "      The space shows in your list there, on the web board and in the apps, once you\n      accept it under your own e-mail. A 6-digit code is on its way to {email}."
                );
            }
        }
        sayn!("The 6-digit code (Enter skips): ");
        flush().ok()?;
        let mut line = String::new();
        io::stdin().lock().read_line(&mut line).ok()?;
        let code = line.trim().to_owned();
        (!code.is_empty()).then_some(code)
    };
    let mut said = |line: crate::door_link::Line| match line {
        crate::door_link::Line::Done(what) => done(&what),
        crate::door_link::Line::Note(what) => note(&what),
    };
    crate::door_link::welcome(
        config,
        name,
        shared,
        s.store.as_ref(),
        if at_terminal { Some(&mut typed) } else { None },
        &mut |email: &str| {
            say!("\nYour own list on the shared sign-in");
            say!(
                "      This space is already on the shared sign-in and you haven't accepted it yet\n      under {email}. Accepting it takes a 6-digit code mailed to that address."
            );
            s.ask
                .confirm(&format!("Mail a code to {email} now?"), false)
                .unwrap_or(false)
        },
        &mut said,
    );
    if !shared.next.is_empty() {
        say!("\nSee the space in your own list on the shared sign-in:");
        for line in &shared.next {
            say!("  {line}");
        }
    }
}

#[derive(Debug, Default, Serialize)]
struct SignIn {
    state: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    code_id: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    kept: Option<&'static str>,
    mailed: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

impl SignIn {
    fn failed(why: String) -> SignIn {
        SignIn {
            state: "failed",
            error: Some(why),
            ..SignIn::default()
        }
    }
}

fn owner_sign_in(
    s: &mut Session,
    config: &mut Config,
    name: &str,
    mail_me: bool,
    mail_on: bool,
) -> Result<SignIn, String> {
    if !config.has_base(name) {
        return Err(
            "the space has no host to reach the Worker through; add one with --host".into(),
        );
    }
    let client = space_client(config, name)?;
    let me = config.me_for(name);
    let held = client.codes()?;
    let mine = held
        .iter()
        .filter(|c| c.revoked_at.is_none() && c.email.eq_ignore_ascii_case(&me.email))
        .max_by_key(|c| c.totp);
    if let Some(code) = mine {
        let id = code.id;
        if code.totp {
            note(&format!(
                "{} already has code {id} with an authenticator; it is left as it is",
                me.email
            ));
        } else {
            note(&format!(
                "{} already has code {id} with no authenticator; it is left as it is (p99 invites totp {id} adds one)",
                me.email
            ));
        }
        return Ok(SignIn {
            state: "there",
            code_id: Some(id),
            ..SignIn::default()
        });
    }
    let key = config.accounts.get(name).map(|a| a.key.clone());
    if let Some(Secret::Text(key)) = &key
        && s.access.vault.is_none()
        && !s.access.no_vault
        && let Some(held) = vault::vault_of(key)
    {
        s.vault = Some(Some(held.to_owned()));
    }
    let chosen = s.vault()?;
    let minted = client.mint(&crate::wire::NewCode {
        client_uid: crate::client::uid(),
        name: me.name.clone(),
        email: me.email.clone(),
        grant: crate::wire::Grant::whole(),
        role: crate::one_board::Role::Owner,
        totp: true,
        mail: mail_me && mail_on,
    })?;
    let id = minted.code.id;
    let place = match keep_sign_in(config, name, chosen.as_deref(), &me.email, &minted) {
        Ok(place) => place,
        Err(why) => {
            let undone = match client.revoke(id) {
                Ok(_) => format!("code {id} is revoked"),
                Err(_) => format!("revoke code {id} with p99 revoke {id}"),
            };
            return Err(format!("{why}; nothing kept the new code, so {undone}"));
        }
    };
    done(&match &chosen {
        Some(vault) => format!(
            "your sign-in (personal code and authenticator) is in the vault {vault}, item \"{place}\""
        ),
        None => format!(
            "your sign-in (personal code and authenticator) is in {place}, as code and authenticator under [spaces.{name}]"
        ),
    });
    let mailed = minted.mail.as_deref() == Some("sent");
    if mail_me {
        if !mail_on {
            note("mail is off for this space, so nothing was mailed");
        } else if mailed && minted.totp_mail.as_deref() == Some("sent") {
            done(&format!(
                "mailed the code and the authenticator key to {}",
                me.email
            ));
        } else {
            note("the sign-in mail didn't go out");
        }
    }
    Ok(SignIn {
        state: "made",
        code_id: Some(id),
        kept: Some(if chosen.is_some() { "vault" } else { "config" }),
        mailed,
        error: None,
    })
}

fn keep_sign_in(
    config: &mut Config,
    name: &str,
    chosen: Option<&str>,
    email: &str,
    minted: &crate::wire::Minted,
) -> Result<String, String> {
    let (Some(code), Some(key)) = (&minted.secret, &minted.totp_key) else {
        return Err("the Worker gave no code and authenticator".into());
    };
    let otpauth = crate::cli::otpauth(email, key, crate::cli::space_name(config, name));
    let (code, otpauth, place) = match chosen {
        Some(vault) => {
            let title = format!("P99 sign-in ({name})");
            let (code, otpauth) = vault::store_sign_in(vault, &title, email, code, &otpauth)?;
            (code, otpauth, title)
        }
        None => (
            code.clone(),
            otpauth,
            format!("{} (mode 0600)", crate::config::path().display()),
        ),
    };
    let entry = config
        .accounts
        .get_mut(name)
        .ok_or_else(|| format!("no space is called {name}"))?;
    entry.code = Some(Secret::Text(code));
    entry.authenticator = Some(Secret::Text(otpauth));
    config.save()?;
    Ok(place)
}

pub fn deploy(args: &DeployArgs, global: &Global) -> Result<(), String> {
    QUIET.store(global.json, Ordering::Relaxed);
    let mut report = DeployReport {
        version: VERSION,
        modules: bundle::listing(),
        ..Default::default()
    };
    let result = deploy_into(args, global, &mut report);
    report.ok = result.is_ok();
    if let Err(why) = &result {
        report.error = Some(why.clone());
    }
    if global.json {
        emit(&report)?;
    }
    result
}

fn deploy_into(
    args: &DeployArgs,
    global: &Global,
    report: &mut DeployReport,
) -> Result<(), String> {
    let mut config = Config::load()?;
    let (name, account) = config.account(global.account.as_deref())?;
    let name = name.to_owned();
    let account = &account.clone();
    let name = name.as_str();
    report.account = name.to_owned();
    report.account_id = account.account_id.clone();
    report.worker = account.worker.clone();
    let cf = Cloudflare::new(&crate::config::token(account)?);
    let id = &account.account_id;
    say!("Deploying P99 {VERSION} to the space {name} ({id}):");
    let bindings = cf.bindings(id, &account.worker)?.ok_or_else(|| {
        format!(
            "the account has no Worker called {}; run p99 setup",
            account.worker
        )
    })?;
    let secrets = cf.secrets(id, &account.worker)?;
    let on = crate::door_link::on_worker(&bindings, &secrets, name);
    let mine = p99::door::address_of(Some(&config));
    report.shared_sign_in = match &on {
        crate::door_link::OnWorker::Linked(handle) => SharedSignIn::on(
            "self",
            handle,
            crate::door_link::door_on(&bindings).or_else(|| mine.clone()),
        ),
        crate::door_link::OnWorker::Store => SharedSignIn::on(
            "token",
            account.handle_of(name),
            crate::door_link::door_on(&bindings).or_else(|| mine.clone()),
        ),
        _ => SharedSignIn::default(),
    };
    crate::profiles::guard(name, account, &cf, &on)?;
    let steps = steps(&cf, account, args.accept_plan.as_deref())?;
    let rate = match find_binding(&bindings, "ratelimit", Some("RATE")) {
        Some(_) => None,
        None => Some(
            rate_namespace(&cf, &Ask { yes: true }, id, &account.worker, None).map_err(|e| {
                format!(
                    "couldn't pick a rate-limiting namespace: {e}; run p99 setup --rate-namespace <id>"
                )
            })?,
        ),
    };
    let hosts: Vec<String> = config
        .hosts_of(name)
        .into_iter()
        .map(str::to_owned)
        .collect();
    let hosts: Vec<&str> = hosts.iter().map(String::as_str).collect();
    let app = match crate::app::address(&cf, account, &hosts)? {
        Some(found) => Some(found),
        None => {
            let named = crate::app::name_workers_dev(&cf, name, account)?;
            if let Some(address) = &named {
                done(&format!(
                    "the account had no workers.dev name; it is now {}",
                    address.host()
                ));
            }
            named
        }
    };
    let mut moved = None;
    let account = &match &app {
        Some(address) => {
            let base = format!("https://{}/_p99", address.host());
            let mut held = account.clone();
            if held.url.as_deref() != Some(base.as_str()) {
                held.url = Some(base.clone());
                moved = Some(base);
            }
            held
        }
        None => account.clone(),
    };
    let tag = cf.migration_tag(id, &account.worker)?;
    let (account, bindings) = &match &on {
        crate::door_link::OnWorker::Linked(handle) => {
            let mut held = account.clone();
            if held.handle_of(name) != handle || !held.linked() {
                held.handle = Some(handle.clone());
                held.link = Some(p99::config::LINK_SELF.to_owned());
            }
            (held, bindings)
        }
        crate::door_link::OnWorker::Stale => {
            let mut held = account.clone();
            held.link = Some(p99::config::LINK_NONE.to_owned());
            (held, crate::door_link::bound(&bindings, false))
        }
        _ => (account.clone(), bindings),
    };
    if let Some(entry) = config.accounts.get_mut(name)
        && (entry.handle != account.handle || entry.link != account.link)
    {
        entry.handle = account.handle.clone();
        entry.link = account.link.clone();
        config.save()?;
    }
    let snap = Snapshot::take(&cf, id)?;
    let mut placed = Vec::new();
    let mut failed = Vec::new();
    for host in &hosts {
        let pattern = route_pattern(host);
        match place(&snap, &account.worker, host, &pattern) {
            Ok(p) => placed.push((*host, p)),
            Err(why) => {
                say!("  !!  {why}");
                report.routes.push(RouteReport {
                    host: (*host).to_owned(),
                    pattern,
                    created: false,
                    notes: Vec::new(),
                    error: Some(why),
                });
                failed.push(*host);
            }
        }
    }
    if !failed.is_empty() {
        return Err(format!("no route for {}", failed.join(", ")));
    }
    let app_placed = match &app {
        Some(address) => place_app(&snap, &account.worker, address)
            .map_err(|why| format!("no address for the P99 page: {why}"))?,
        None => None,
    };
    let documents = match &app {
        Some(address) => place_documents(&snap, &account.worker, address)
            .map_err(|why| format!("no address for the connector's two documents: {why}"))?,
        None => Vec::new(),
    };
    let root = match &app {
        Some(address) => place_root(&snap, name, &account.worker, address)
            .map_err(|why| format!("no address for the P99 page: {why}"))?,
        None => None,
    };
    let whole = root.is_some();
    report.migrations = apply(&cf, account, steps)?;
    upload(
        &cf,
        name,
        account,
        bindings,
        rate,
        app.as_ref().map(|a| a.binding()).as_deref(),
        tag.as_deref(),
        crate::app::switch(&config, name).as_deref(),
    )?;
    done("secrets kept");
    pepper(&cf, id, &account.worker, &secrets)?;
    for line in push_keys(&cf, id, &account.worker, account)? {
        done(&line);
    }
    let stored = crate::profiles::deploy_step(name, account)?;
    if !stored.is_empty() {
        report.shared_sign_in = SharedSignIn::on("token", account.handle_of(name), mine.clone());
    }
    for line in stored {
        done(&line);
    }
    match &on {
        crate::door_link::OnWorker::Linked(handle) => {
            done(&format!(
                "the space stays on the shared sign-in as {handle}"
            ));
        }
        crate::door_link::OnWorker::Stale => note(&format!(
            "the space is no longer on the shared sign-in: its link key is gone; p99 spaces link {name} lists it again"
        )),
        crate::door_link::OnWorker::Never => {
            if let Some(door) = p99::door::address_of(Some(&config))
                && !crate::door_link::store_path()
                && !account.unlinked()
            {
                note(&crate::door_link::hint(name, &door));
            }
        }
        crate::door_link::OnWorker::Store => {}
    }
    if crate::email::adopt_legacy(&cf, account)? {
        done("the mail sender moved from the config to the database");
    }
    for (host, p) in placed {
        let pattern = route_pattern(host);
        match put(&snap, &account.worker, p) {
            Ok(routed) => {
                routed.notes.iter().for_each(|n| done(n));
                report.routes.push(RouteReport {
                    host: host.to_owned(),
                    pattern,
                    created: routed.created,
                    notes: routed.notes,
                    error: None,
                });
            }
            Err(why) => {
                say!("  !!  {why}");
                report.routes.push(RouteReport {
                    host: host.to_owned(),
                    pattern,
                    created: false,
                    notes: Vec::new(),
                    error: Some(why),
                });
                failed.push(host);
            }
        }
    }
    let mut app_error = match &app {
        Some(address) => match open_placed(&snap, &account.worker, address, app_placed) {
            Ok(notes) => {
                notes.iter().for_each(|n| done(n));
                done(&format!("the P99 page answers on {}", address.url()));
                report.app = Some(address.url());
                None
            }
            Err(why) => {
                say!("  !!  {why}");
                Some(why)
            }
        },
        None => {
            note(crate::app::NO_SUBDOMAIN);
            None
        }
    };
    for more in documents.into_iter().chain(root) {
        if app_error.is_some() {
            break;
        }
        match put(&snap, &account.worker, more) {
            Ok(routed) => routed.notes.iter().for_each(|n| done(n)),
            Err(why) => {
                say!("  !!  {why}");
                app_error = Some(why);
            }
        }
    }
    if !args.no_check {
        let mut boards = Vec::new();
        if let Some(address) = app.as_ref().filter(|_| app_error.is_none()) {
            boards.push((address.url(), false));
            if matches!(address, crate::app::Address::Site(_)) {
                boards.push((format!("https://{}/", address.host()), !whole));
            }
        }
        (report.health, report.boards) = checks(&hosts, &boards);
    }
    if !failed.is_empty() {
        return Err(format!("no route for {}", failed.join(", ")));
    }
    if let Some(why) = app_error {
        return Err(format!("no address for the P99 page: {why}"));
    }
    let mut wanted: Vec<String> = hosts.iter().map(|h| h.to_ascii_lowercase()).collect();
    if let Some(address) = app
        .as_ref()
        .filter(|a| !matches!(a, crate::app::Address::WorkersDev(_)))
    {
        wanted.push(address.host().to_ascii_lowercase());
    }
    if let Some(base) = moved {
        if let Some(entry) = config.accounts.get_mut(name) {
            entry.url = Some(base.clone());
        }
        config.save()?;
        done(&format!("the space's address is now {base}"));
    }
    match cf
        .query(id, &account.database_id, "SELECT host FROM hosts", &[])
        .or_else(|why| {
            if why.message.contains("no such table: hosts") {
                Ok(Vec::new())
            } else {
                Err(why)
            }
        }) {
        Ok(sites) => {
            wanted.extend(
                sites
                    .iter()
                    .filter_map(|r| r["host"].as_str())
                    .map(str::to_ascii_lowercase),
            );
            for gone in sweep(&snap, &account.worker, &wanted, args.remove_unused) {
                done(&gone);
            }
        }
        Err(why) => note(&format!(
            "old routes and Custom Domains stay: the space's sites couldn't be read ({why})"
        )),
    }
    let unhealthy: Vec<&str> = report
        .health
        .iter()
        .filter(|h| !h.ok && !h.unresolved)
        .map(|h| h.host.as_str())
        .collect();
    if !unhealthy.is_empty() {
        return Err(format!(
            "no answer of version {VERSION} from {}",
            unhealthy.join(", ")
        ));
    }
    let down: Vec<String> = report
        .boards
        .iter()
        .filter(|b| !b.ok)
        .map(|b| {
            let answer = b
                .status
                .map_or_else(|| "nothing".to_owned(), |s| format!("HTTP {s}"));
            if b.site {
                format!("the bare host {} answers {answer}", b.url)
            } else {
                format!("the board at {} answers {answer}, not 200", b.url)
            }
        })
        .collect();
    if down.is_empty() {
        Ok(())
    } else {
        Err(down.join("; "))
    }
}

pub const MAX_NAME_CHARS: usize = 64;

pub fn name_fits(space: &str, account: &Account) -> Result<(), String> {
    let name = account.title(space);
    let n = name.chars().count();
    if n > MAX_NAME_CHARS {
        return Err(format!(
            "space {space}: its name is {n} characters; keep it to {MAX_NAME_CHARS} (name = \"…\" under [spaces.{space}] in the config)"
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_space_name_over_64_characters_is_refused_and_64_fits() {
        let named = |n: usize| Account {
            name: Some("é".repeat(n)),
            ..Account::default()
        };
        assert!(name_fits("main", &named(64)).is_ok());
        let refused = name_fits("main", &named(65)).unwrap_err();
        assert!(
            refused.contains("65 characters") && refused.contains("64"),
            "{refused}"
        );
    }

    #[test]
    fn migrations_run_in_order_and_skip_the_recorded() {
        let all = [
            ("0002_y.sql", "B"),
            ("0001_p99.sql", "A"),
            ("0003_x.sql", "C"),
        ];
        fn names<'a>(v: Vec<(&'a str, &'a str)>) -> Vec<&'a str> {
            v.into_iter().map(|t| t.0).collect()
        }
        assert_eq!(
            names(pending(&all, &[])),
            ["0001_p99.sql", "0002_y.sql", "0003_x.sql"]
        );
        assert_eq!(
            names(pending(&all, &["0001_p99.sql".to_owned()])),
            ["0002_y.sql", "0003_x.sql"]
        );
        assert!(pending(&all[..2], &["0002_y.sql".into(), "0001_p99.sql".into()]).is_empty());
        assert_eq!(
            migration_sql("0002_y.sql", "CREATE TABLE t (a);\n"),
            "CREATE TABLE t (a);\nINSERT INTO d1_migrations (name) VALUES ('0002_y.sql');"
        );
        let bundled: Vec<&str> = bundle::MIGRATIONS.iter().map(|m| m.0).collect();
        let mut sorted = bundled.clone();
        sorted.sort();
        assert_eq!(bundled, sorted);
    }

    #[test]
    fn a_redeploy_drops_the_retired_licence_bindings() {
        let account = Account::default();
        let stale = vec![
            json!({ "type": "plain_text", "name": "LICENSE_STATE", "text": "pro" }),
            json!({ "type": "plain_text", "name": "LICENSE_LINK", "text": "hideable" }),
            json!({ "type": "plain_text", "name": "BUILD_DATE", "text": "2026-11-05" }),
        ];
        let merged = merge_bindings(&stale, our_bindings("main", &account, None, None, None));
        for gone in ["LICENSE_STATE", "LICENSE_LINK", "BUILD_DATE"] {
            assert!(merged.iter().all(|b| binding_name(b) != gone), "{gone}");
        }
    }

    #[test]
    fn hostnames_are_lowercase_dotted_labels_without_edge_dashes() {
        let widest = format!("{}.com", "a".repeat(63));
        for good in [
            "example.com",
            "shop.example.com",
            "a-b.example.co",
            "x1.example.com",
            widest.as_str(),
        ] {
            assert!(is_hostname(good), "{good}");
        }
        let long_label = format!("{}.com", "a".repeat(64));
        let long_host = format!("{}.com", vec!["a".repeat(63); 4].join("."));
        for bad in [
            "",
            "localhost",
            "Shop.example.com",
            "shop..example.com",
            ".example.com",
            "example.com.",
            "-shop.example.com",
            "shop-.example.com",
            "shop_1.example.com",
            "shop.example.com/",
            "shop.example.com:8080",
            long_label.as_str(),
            long_host.as_str(),
        ] {
            assert!(!is_hostname(bad), "{bad}");
        }
    }

    #[test]
    fn a_host_spec_is_a_hostname() {
        let spec = |s: &str| parse_host(s).map(|h| h.host);
        assert_eq!(spec(" Shop.Example.com "), Ok("shop.example.com".into()));
        assert_eq!(spec("shop.example.com="), Ok("shop.example.com".into()));
        assert_eq!(spec("shop"), Err("shop isn't a hostname".into()));
        assert_eq!(
            spec("=dev"),
            Err("the host is missing in --host \"=dev\"".into())
        );
        assert_eq!(spec(""), Err("the host is missing in --host \"\"".into()));
    }

    #[test]
    fn a_route_pattern_covers_its_host_and_wildcards_cover_subdomains() {
        assert_eq!(route_pattern("shop.example.com"), "shop.example.com/_p99/*");
        for (pattern, host) in [
            ("example.com/*", "example.com"),
            ("https://example.com/_p99/*", "example.com"),
            ("http://shop.example.com", "shop.example.com"),
            ("*.example.com/*", "shop.example.com"),
            ("*example.com/*", "example.com"),
            ("*example.com/*", "shop.example.com"),
        ] {
            assert!(covers(pattern, host), "{pattern} should cover {host}");
        }
        for (pattern, host) in [
            ("*.example.com/*", "example.com"),
            ("shop.example.com/*", "blog.example.com"),
            ("example.com/*", "shop.example.com"),
            ("*.example.org/*", "shop.example.com"),
        ] {
            assert!(!covers(pattern, host), "{pattern} shouldn't cover {host}");
        }
    }

    #[test]
    fn an_inactive_token_is_named_by_its_status_without_quotes() {
        assert_eq!(
            inactive(&json!({"status": "disabled"})),
            "the token is disabled"
        );
        assert_eq!(inactive(&json!({"status": 3})), "the token isn't active");
        assert_eq!(inactive(&json!({})), "the token isn't active");
    }

    #[test]
    fn the_hub_is_migrated_once_from_whatever_tag_it_had() {
        assert_eq!(
            hub_migration(None),
            Some(json!({ "new_tag": HUB_TAG, "new_sqlite_classes": [HUB_CLASS] }))
        );
        assert_eq!(hub_migration(Some(HUB_TAG)), None);
        assert_eq!(
            hub_migration(Some("v0")),
            Some(json!({ "new_tag": HUB_TAG, "new_sqlite_classes": [HUB_CLASS], "old_tag": "v0" }))
        );
    }

    #[test]
    fn our_bindings_replace_theirs_keep_hand_added_ones_and_drop_every_secret() {
        let account = Account {
            database_id: "db9".into(),
            bucket: "files".into(),
            ..Account::default()
        };
        let bare = our_bindings("main", &account, None, None, None);
        assert!(find_binding(&bare, "ratelimit", None).is_none());
        assert!(find_binding(&bare, "plain_text", Some("APP_HOST")).is_none());
        let ours = our_bindings(
            "main",
            &account,
            Some(1004),
            Some("p99.example.workers.dev"),
            Some("{}"),
        );
        assert_eq!(
            find_binding(&ours, "plain_text", Some("SPACES")).unwrap()["text"],
            "{}"
        );
        assert!(find_binding(&bare, "plain_text", Some("SPACES")).is_none());
        let rate = find_binding(&ours, "ratelimit", Some("RATE")).unwrap();
        assert_eq!(rate["namespace_id"], "1004");
        assert_eq!(rate["simple"], json!({ "limit": 120, "period": 60 }));
        assert_eq!(
            find_binding(&ours, "plain_text", Some("APP_HOST")).unwrap()["text"],
            "p99.example.workers.dev"
        );
        let existing = vec![
            json!({ "type": "secret_text", "name": "CODE_PEPPER" }),
            json!({ "type": "secret_key", "name": "SIGNING" }),
            json!({ "type": "plain_text", "name": "HOOK_URL", "text": "https://hooks.example.com/x" }),
            json!({ "type": "plain_text", "name": "VERSION", "text": "0.1.0" }),
            json!({ "type": "d1", "name": "DB", "id": "db-old" }),
        ];
        let merged = merge_bindings(&existing, ours.clone());
        assert_eq!(&merged[..ours.len()], &ours[..]);
        assert_eq!(merged.len(), ours.len() + 1);
        assert_eq!(binding_name(&merged[ours.len()]), "HOOK_URL");
        assert!(
            merged
                .iter()
                .all(|b| b["type"] != "secret_text" && b["type"] != "secret_key")
        );
        assert_eq!(
            find_binding(&merged, "plain_text", Some("VERSION")).unwrap()["text"],
            VERSION
        );
        let db = find_binding(&merged, "d1", None).unwrap();
        assert_eq!(d1_id(db), "db9");
        assert_eq!(
            find_binding(&merged, "r2_bucket", Some("BUCKET")).unwrap()["bucket_name"],
            "files"
        );
        assert!(find_binding(&merged, "plain_text", Some("DB")).is_none());
        assert_eq!(d1_id(&existing[4]), "db-old");
        assert_eq!(
            d1_id(&json!({ "database_id": "db-new", "id": "db-old" })),
            "db-new"
        );
        assert_eq!(d1_id(&json!({ "type": "d1" })), "");
        assert_eq!(binding_name(&json!({})), "");
    }

    #[test]
    fn the_worker_is_bound_to_its_space_by_slug_and_by_the_name_the_config_shows() {
        let named = Account {
            name: Some("Acme Co".into()),
            ..Account::default()
        };
        let ours = our_bindings("acme", &named, None, None, None);
        assert_eq!(
            find_binding(&ours, "plain_text", Some("SPACE")).unwrap()["text"],
            "acme"
        );
        assert_eq!(
            find_binding(&ours, "plain_text", Some("SPACE_NAME")).unwrap()["text"],
            "Acme Co"
        );
        let bare = our_bindings("initech", &Account::default(), None, None, None);
        assert_eq!(
            find_binding(&bare, "plain_text", Some("SPACE_NAME")).unwrap()["text"],
            "initech"
        );
        let stale = vec![
            json!({ "type": "plain_text", "name": "SPACE", "text": "main" }),
            json!({ "type": "plain_text", "name": "SPACE_NAME", "text": "Old" }),
        ];
        let merged = merge_bindings(&stale, ours);
        assert_eq!(
            merged
                .iter()
                .filter(|b| binding_name(b).starts_with("SPACE"))
                .map(|b| b["text"].as_str().unwrap())
                .collect::<Vec<_>>(),
            ["acme", "Acme Co"]
        );
    }

    #[test]
    fn an_accepted_plan_runs_every_pending_migration_as_one_batch_and_without_one_only_0017_and_0018_share_one()
     {
        let todo: Vec<Step> = vec![
            ("0011_lanes.sql", "A;"),
            ("0016_one_board.sql", "B;"),
            ("0017_delete_archived.sql", "C;"),
            ("0018_spaces.sql", "D;"),
        ];
        let names = |runs: Vec<Vec<Step>>| -> Vec<Vec<&str>> {
            runs.iter()
                .map(|r| r.iter().map(|(n, _)| *n).collect())
                .collect()
        };
        assert_eq!(
            names(runs(todo.clone(), false)),
            [
                vec!["0011_lanes.sql"],
                vec!["0016_one_board.sql"],
                vec!["0017_delete_archived.sql", "0018_spaces.sql"],
            ]
        );
        assert_eq!(
            names(runs(todo.clone(), true)),
            [vec![
                "0011_lanes.sql",
                "0016_one_board.sql",
                "0017_delete_archived.sql",
                "0018_spaces.sql"
            ]]
        );
        assert_eq!(
            names(runs(todo[3..].to_vec(), true)),
            [vec!["0018_spaces.sql"]]
        );
        assert!(runs(Vec::new(), true).is_empty());
        assert!(runs(Vec::new(), false).is_empty());
        assert_eq!(
            run_sql(&todo[2..]),
            "C;\nINSERT INTO d1_migrations (name) VALUES ('0017_delete_archived.sql');\nD;\nINSERT INTO d1_migrations (name) VALUES ('0018_spaces.sql');"
        );
    }

    #[test]
    fn a_migration_name_is_quoted_and_its_sql_trimmed() {
        assert_eq!(
            migration_sql("0099_o'k.sql", "SELECT 1;\n\n  "),
            "SELECT 1;\nINSERT INTO d1_migrations (name) VALUES ('0099_o''k.sql');"
        );
        assert!(MIGRATIONS_TABLE.starts_with("CREATE TABLE IF NOT EXISTS d1_migrations"));
    }

    #[test]
    fn yes_takes_every_default_and_names_the_flag_when_there_is_none() {
        let ask = Ask { yes: true };
        assert_eq!(
            ask.line("Host of x", Some("production"), "--host"),
            Ok("production".into())
        );
        assert_eq!(ask.line("Hosts", Some(""), "--host"), Ok(String::new()));
        assert_eq!(
            ask.line("Your name", None, "--name"),
            Err("Your name: give it with --name".into())
        );
        assert_eq!(ask.confirm("Turn mail on?", false), Ok(false));
        assert_eq!(ask.confirm("Act as Ada?", true), Ok(true));
        assert_eq!(
            ask.secret("Paste the token", "--token"),
            Err("Paste the token: give it with --token".into())
        );
        let one = [Named {
            id: "acc1".into(),
            name: "Example".into(),
        }];
        assert_eq!(ask.pick("account", &one).map(|n| n.id.as_str()), Ok("acc1"));
        let two = [
            one[0].clone(),
            Named {
                id: "acc2".into(),
                name: "Other".into(),
            },
        ];
        assert_eq!(
            ask.pick("account", &two).map(|n| n.id.as_str()),
            Err("several accounts; name one with --account-id".into())
        );
    }

    #[test]
    fn a_new_key_is_32_random_bytes_in_hex() {
        let a = new_key().unwrap();
        let b = new_key().unwrap();
        assert_eq!(a.len(), 64);
        assert!(
            a.chars()
                .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
        );
        assert_ne!(a, b);
    }
}
