use std::time::Duration;

use serde::Serialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::cloudflare::Cloudflare;
use crate::config::{Account, Config, LINK_SELF, Leaving};

pub const WISH: &str = "PROFILES_LINK";
pub const SECRET: &str = "LINK_KEY";
pub const STORE_SECRET: &str = "PROFILES_KEY";
pub const STORE_HOST: &str = "P99_PROFILES";
const VERSION: u64 = 1;
const NOT_YET: &str = "not_yet";
const STILL_LINKED: &str = "still_linked";
pub const LAPSES: &str = "it lapses by itself within 30 days";
const TRIES: usize = 3;
const WAIT: Duration = Duration::from_secs(2);
const LONGEST_WAIT: u64 = 15;
const TIMEOUT: Duration = Duration::from_secs(15);
const PROOF_WAITS: [u64; 5] = [2, 4, 6, 8, 10];
const MAX_WHY_CHARS: usize = 200;
const DEFAULT_SLUG: &str = "main";
const DEFAULT_WORKER: &str = "p99";
const MAX_HANDLE: usize = 63;

#[derive(Debug, Clone, Default, Serialize)]
pub struct Shared {
    pub state: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub handle: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub door: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub why: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub accepted: Option<bool>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub next: Vec<String>,
    #[serde(skip)]
    pub resumed: bool,
}

impl Shared {
    pub fn linked(handle: &str, door: Option<&str>, why: Option<String>) -> Shared {
        Shared {
            state: "linked",
            handle: Some(handle.to_owned()),
            door: door.map(str::to_owned),
            why,
            ..Shared::default()
        }
    }

    pub fn none(why: &str) -> Shared {
        Shared {
            state: "none",
            why: Some(why.to_owned()),
            ..Shared::default()
        }
    }

    pub fn off(handle: Option<&str>, door: Option<&str>, why: Option<String>) -> Shared {
        Shared {
            state: "none",
            handle: handle.map(str::to_owned),
            door: door.map(str::to_owned),
            why,
            ..Shared::default()
        }
    }

    pub fn failed(door: Option<&str>, why: &str) -> Shared {
        Shared {
            state: "failed",
            handle: None,
            door: door.map(str::to_owned),
            why: Some(why.to_owned()),
            ..Shared::default()
        }
    }

    pub fn line(&self) -> String {
        match (self.state, &self.handle, &self.door) {
            ("linked", Some(handle), Some(door)) => format!("{handle} at {door}"),
            ("linked", Some(handle), None) => handle.clone(),
            ("failed", _, _) => "not linked yet".to_owned(),
            _ => "off".to_owned(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum OnWorker {
    Linked(String),
    Stale,
    Store,
    Never,
}

fn text_of<'a>(bindings: &'a [Value], name: &str) -> Option<&'a str> {
    bindings
        .iter()
        .find(|b| b["name"] == name && b["type"] == "plain_text")
        .and_then(|b| b["text"].as_str())
        .map(str::trim)
        .filter(|t| !t.is_empty())
}

pub fn on_worker(bindings: &[Value], secrets: &[String], space: &str) -> OnWorker {
    if secrets.iter().any(|s| s == STORE_SECRET) {
        return OnWorker::Store;
    }
    if text_of(bindings, WISH) != Some(LINK_SELF) {
        return OnWorker::Never;
    }
    if !secrets.iter().any(|s| s == SECRET) {
        return OnWorker::Stale;
    }
    OnWorker::Linked(text_of(bindings, "HANDLE").unwrap_or(space).to_owned())
}

pub fn door_on(bindings: &[Value]) -> Option<String> {
    text_of(bindings, "DOOR")
        .map(|door| door.trim_end_matches('/'))
        .filter(|door| door.starts_with("https://") || door.starts_with("http://"))
        .map(str::to_owned)
}

pub fn kept_door(bindings: &[Value]) -> Option<String> {
    (text_of(bindings, WISH) == Some(LINK_SELF))
        .then(|| door_on(bindings))
        .flatten()
}

fn toward(bindings: &[Value], door: &str) -> Vec<Value> {
    let mut all: Vec<Value> = bound(bindings, true)
        .into_iter()
        .filter(|b| b["name"] != "DOOR")
        .collect();
    all.push(json!({ "type": "plain_text", "name": "DOOR", "text": door.trim_end_matches('/') }));
    all
}

pub fn handle_on(bindings: &[Value]) -> Option<String> {
    text_of(bindings, "HANDLE").map(str::to_owned)
}

pub fn same_door(one: &str, other: &str) -> bool {
    one.trim()
        .trim_end_matches('/')
        .eq_ignore_ascii_case(other.trim().trim_end_matches('/'))
}

pub fn bound(bindings: &[Value], on: bool) -> Vec<Value> {
    let mut all: Vec<Value> = bindings
        .iter()
        .filter(|b| b["name"] != WISH)
        .cloned()
        .collect();
    if on {
        all.push(json!({ "type": "plain_text", "name": WISH, "text": LINK_SELF }));
    }
    all
}

pub fn store_path() -> bool {
    crate::profiles::env(STORE_HOST).is_some()
}

pub fn hint(space: &str, door: &str) -> String {
    format!(
        "this space is not on the shared sign-in {door}; p99 spaces link {space} lists it there for the people it invites"
    )
}

fn handle_from(raw: &str) -> Option<String> {
    let mut out = String::new();
    for c in raw.trim().chars() {
        let c = c.to_ascii_lowercase();
        if c.is_ascii_lowercase() || c.is_ascii_digit() {
            out.push(c);
        } else if !out.is_empty() && !out.ends_with('-') {
            out.push('-');
        }
    }
    let out: String = out.chars().take(MAX_HANDLE).collect();
    let out = out.trim_end_matches('-');
    (!out.is_empty()).then(|| out.to_owned())
}

pub fn want(space: &str, account: &Account, host: &str, zone: Option<&str>) -> String {
    let saved = account
        .handle
        .as_deref()
        .and_then(handle_from)
        .filter(|h| h != DEFAULT_SLUG);
    let slug = handle_from(space).filter(|s| s != DEFAULT_SLUG);
    let first = |name: &str| name.split('.').next().and_then(handle_from);
    let placed = match host.strip_suffix(".workers.dev") {
        Some(rest) => handle_from(&account.worker)
            .filter(|w| w != DEFAULT_WORKER)
            .or_else(|| rest.rsplit('.').next().and_then(handle_from)),
        None => zone.and_then(first).or_else(|| {
            let labels: Vec<&str> = host.split('.').collect();
            labels
                .len()
                .checked_sub(2)
                .and_then(|at| handle_from(labels[at]))
        }),
    };
    saved
        .or(slug)
        .or(placed)
        .unwrap_or_else(|| DEFAULT_SLUG.to_owned())
}

pub fn key_hash(key: &str) -> String {
    p99::sign::hex(&Sha256::digest(key.as_bytes()))
}

fn origin(door: &str) -> String {
    let door = door.trim().trim_end_matches('/');
    match door.strip_prefix("https://") {
        Some(host) if crate::setup::local_hosts().is_some() => crate::setup::host_origin(host),
        _ => door.to_owned(),
    }
}

struct Said {
    status: u16,
    body: Value,
}

impl Said {
    fn wait(&self) -> Option<Duration> {
        self.body["wait"]
            .as_u64()
            .map(|seconds| Duration::from_secs(seconds.clamp(1, LONGEST_WAIT)))
    }

    fn why(&self, door: &str) -> String {
        match self.body["error"].as_str().filter(|e| !e.is_empty()) {
            Some(said) => crate::wire::cut(said, MAX_WHY_CHARS),
            None => format!("the shared sign-in {door} answered {}", self.status),
        }
    }
}

static AGENT: std::sync::LazyLock<ureq::Agent> =
    std::sync::LazyLock::new(|| p99::client::http(TIMEOUT));

fn shown(host: &str, handle: &str, key: &str) -> Result<(), String> {
    let url = format!("{}/_p99/link", crate::setup::host_origin(host));
    let hash = key_hash(key);
    let mut last = String::new();
    for n in 0..=PROOF_WAITS.len() {
        if n > 0 {
            std::thread::sleep(Duration::from_secs(PROOF_WAITS[n - 1]));
        }
        match AGENT.get(&url).call() {
            Ok(mut r) if r.status().as_u16() == 200 => {
                let said: Value = r
                    .body_mut()
                    .with_config()
                    .limit(1 << 10)
                    .read_json()
                    .unwrap_or(Value::Null);
                if said["handle"] == handle && said["key_hash"] == hash.as_str() {
                    return Ok(());
                }
                last = "shows another link".to_owned();
            }
            Ok(r) => {
                let location = r
                    .headers()
                    .get("location")
                    .and_then(|v| v.to_str().ok())
                    .unwrap_or("");
                if r.status().is_redirection() && crate::client::is_access(location) {
                    return Err(format!(
                        "{host} is behind Cloudflare Access, so the shared sign-in cannot read its link"
                    ));
                }
                last = format!("answers HTTP {}", r.status().as_u16());
            }
            Err(e) => last = e.to_string(),
        }
    }
    Err(format!(
        "https://{host}/_p99/link {last}; the route or DNS may need a minute"
    ))
}

fn post(door: &str, route: &str, body: &Value) -> Result<Said, String> {
    let url = format!("{}/id/link/{route}", origin(door));
    let request = ureq::http::Request::builder()
        .method("POST")
        .uri(&url)
        .header("Content-Type", "application/json")
        .header("X-P99-Version", p99::client::WIRE)
        .body(body.to_string().into_bytes())
        .map_err(|e| e.to_string())?;
    let mut response = AGENT
        .run(request)
        .map_err(|e| format!("cannot reach the shared sign-in {door}: {e}"))?;
    let status = response.status().as_u16();
    let bytes = response
        .body_mut()
        .with_config()
        .limit(1 << 16)
        .read_to_vec()
        .map_err(|e| format!("cannot read the answer of the shared sign-in {door}: {e}"))?;
    Ok(Said {
        status,
        body: serde_json::from_slice(&bytes).unwrap_or(Value::Null),
    })
}

pub struct Held {
    pub handle: String,
    key: String,
}

pub fn reserve(door: &str, host: &str, want: &str, name: &str) -> Result<Held, String> {
    let key = crate::setup::new_key()?;
    let said = post(
        door,
        "reserve",
        &json!({ "host": host, "want": want, "name": name, "key_hash": key_hash(&key), "v": VERSION }),
    )?;
    if said.status >= 300 {
        return Err(said.why(door));
    }
    let handle = said.body["handle"]
        .as_str()
        .and_then(handle_from)
        .filter(|h| said.body["handle"] == h.as_str())
        .ok_or_else(|| format!("the shared sign-in {door} granted no handle"))?;
    Ok(Held { handle, key })
}

#[derive(Debug, PartialEq, Eq)]
pub enum Confirm {
    Live,
    Gone(String),
    Trouble(String),
}

pub fn confirm(door: &str, handle: &str, host: &str) -> Confirm {
    let body = json!({ "handle": handle, "host": host, "v": VERSION });
    let mut last = String::new();
    let mut wait = WAIT;
    for n in 0..TRIES {
        if n > 0 {
            std::thread::sleep(wait);
        }
        let said = match post(door, "confirm", &body) {
            Ok(said) => said,
            Err(why) => return Confirm::Trouble(why),
        };
        if said.status < 300 {
            return if said.body["state"] == "live" {
                Confirm::Live
            } else {
                Confirm::Trouble(format!(
                    "the shared sign-in {door} did not say the link is live"
                ))
            };
        }
        last = said.why(door);
        if said.status == 404 {
            return Confirm::Gone(last);
        }
        if said.body["code"] != NOT_YET {
            return Confirm::Trouble(last);
        }
        wait = said.wait().unwrap_or(WAIT);
    }
    Confirm::Trouble(last)
}

#[derive(Debug, PartialEq, Eq)]
pub enum Unlinked {
    Gone,
    Absent,
    Kept(String),
}

pub fn unlink(door: &str, handle: &str) -> Unlinked {
    let body = json!({ "handle": handle, "v": VERSION });
    let mut last = String::new();
    let mut wait = WAIT;
    for n in 0..TRIES {
        if n > 0 {
            std::thread::sleep(wait);
        }
        let said = match post(door, "unlink", &body) {
            Ok(said) => said,
            Err(why) => return Unlinked::Kept(why),
        };
        if said.status < 300 {
            return Unlinked::Gone;
        }
        if said.status == 404 {
            return Unlinked::Absent;
        }
        last = said.why(door);
        if said.body["code"] != STILL_LINKED && said.wait().is_none() {
            return Unlinked::Kept(last);
        }
        wait = said.wait().unwrap_or(WAIT);
    }
    Unlinked::Kept(last)
}

pub const MAILS_SPENT: &str = "the shared sign-in has sent this space's sign-in mails for today: the people invited today can sign in from tomorrow, and more can be invited then";

pub fn mails_spent(said: Option<&str>) -> bool {
    said == Some("spent")
}

pub fn sync(config: &Config, space: &str) -> Result<bool, String> {
    let client = crate::setup::space_client(config, space)?;
    let said: Value = client.json("POST", "/v1/link/sync", None)?;
    Ok(mails_spent(said["sign_in_mails"].as_str()))
}

fn spent_note(spent: bool) -> Option<String> {
    spent.then(|| MAILS_SPENT.to_owned())
}

pub struct Linked {
    pub handle: String,
    pub note: Option<String>,
}

pub enum Attempt {
    Linked(Linked),
    Unreserved(String),
    Broken(String),
    Unconfirmed(String),
}

fn synced(config: &Config, space: &str, handle: String) -> Linked {
    match sync(config, space) {
        Ok(spent) => Linked {
            handle,
            note: spent_note(spent),
        },
        Err(why) => Linked {
            handle,
            note: Some(format!(
                "the member list goes to the shared sign-in with the space's next request ({why})"
            )),
        },
    }
}

pub type Upload<'a> = dyn FnMut(&Account, &[Value]) -> Result<(), String> + 'a;

#[allow(clippy::too_many_arguments)]
pub fn link_self(
    config: &mut Config,
    space: &str,
    door: &str,
    host: &str,
    want: &str,
    cf: &Cloudflare,
    upload: &mut Upload,
    bindings: &[Value],
    from: Option<&Leaving>,
) -> Attempt {
    let Some(mut account) = config.accounts.get(space).cloned() else {
        return Attempt::Unreserved(format!("no space is called {space}"));
    };
    let held = match reserve(door, host, want, account.title(space)) {
        Ok(held) => held,
        Err(why) => return Attempt::Unreserved(why),
    };
    account.handle = Some(held.handle.clone());
    account.link = Some(LINK_SELF.to_owned());
    config.accounts.insert(space.to_owned(), account.clone());
    if let Err(why) = config.save() {
        return Attempt::Broken(why);
    }
    if let Err(why) = upload(&account, &toward(bindings, door)) {
        return Attempt::Broken(why);
    }
    if let Some(from) = from.filter(|from| !account.leaving.contains(from)) {
        account.leaving.push(from.clone());
        config.accounts.insert(space.to_owned(), account.clone());
        if let Err(why) = config.save() {
            return Attempt::Broken(why);
        }
    }
    if let Err(why) = cf.put_secret(&account.account_id, &account.worker, SECRET, &held.key) {
        return Attempt::Unconfirmed(why.to_string());
    }
    if let Err(why) = shown(host, &held.handle, &held.key) {
        return Attempt::Unconfirmed(why);
    }
    match confirm(door, &held.handle, host) {
        Confirm::Live => Attempt::Linked(synced(config, space, held.handle)),
        Confirm::Gone(why) | Confirm::Trouble(why) => Attempt::Unconfirmed(why),
    }
}

pub fn left(config: &mut Config, space: &str, now: Option<(&str, &str)>) -> Vec<String> {
    let Some(waiting) = config.accounts.get(space).map(|a| a.leaving.clone()) else {
        return Vec::new();
    };
    let mut said = Vec::new();
    let mut kept = Vec::new();
    for one in waiting {
        let (door, handle) = (one.door.as_str(), one.handle.as_str());
        if now.is_some_and(|(there, as_handle)| same_door(there, door) && as_handle == handle) {
            continue;
        }
        match unlink(door, handle) {
            Unlinked::Gone => said.push(format!(
                "it is off the shared sign-in {door}, where it was listed as {handle}"
            )),
            Unlinked::Absent => said.push(format!(
                "the shared sign-in {door} no longer lists it as {handle}"
            )),
            Unlinked::Kept(why) => {
                said.push(format!(
                    "its listing as {handle} on the shared sign-in {door} stays for now ({why}): {LAPSES}"
                ));
                kept.push(one);
            }
        }
    }
    if let Some(entry) = config.accounts.get_mut(space)
        && entry.leaving != kept
    {
        entry.leaving = kept;
        if let Err(why) = config.save() {
            said.push(format!("the config was not updated: {why}"));
        }
    }
    said
}

pub enum Resume {
    Live(Linked),
    Gone,
    Trouble(String),
}

pub fn resume(
    config: &Config,
    space: &str,
    door: Option<&str>,
    host: &str,
    handle: &str,
) -> Resume {
    let why = match sync(config, space) {
        Ok(spent) => {
            return Resume::Live(Linked {
                handle: handle.to_owned(),
                note: spent_note(spent),
            });
        }
        Err(why) => why,
    };
    if p99::client::status_of(&why) != Some(409) {
        return Resume::Trouble(why);
    }
    let Some(door) = door else {
        return Resume::Trouble(why);
    };
    match confirm(door, handle, host) {
        Confirm::Live => Resume::Live(synced(config, space, handle.to_owned())),
        Confirm::Gone(_) => Resume::Gone,
        Confirm::Trouble(why) => Resume::Trouble(why),
    }
}

pub enum Line {
    Done(String),
    Note(String),
}

pub type Typed<'a> = dyn FnMut(&str) -> Option<String> + 'a;
pub type Say<'a> = dyn FnMut(Line) + 'a;
pub type MayMail<'a> = dyn FnMut(&str) -> bool + 'a;

const CODE_TRIES: usize = 3;

fn signed_in(
    config: &mut Config,
    base: &str,
    door: &str,
    email: &str,
    store: Option<&p99::keychain::Store>,
    typed: &mut Typed,
    say: &mut Say,
) -> Option<(String, p99::door::Listed)> {
    let device = p99::door::device_key(&p99::local::data_dir());
    match p99::door::ask_code_at(base, email, device.as_deref()) {
        Ok(asked) if asked.capped => say(Line::Note(p99::door::MAILS_CAPPED.to_owned())),
        Ok(_) => {}
        Err(why) => {
            say(Line::Note(format!(
                "the shared sign-in {door} sent no code to {email}: {why}"
            )));
            return None;
        }
    }
    for _ in 0..CODE_TRIES {
        let code = typed(email)?;
        match p99::door::check_at(base, email, &code, device.as_deref()) {
            Ok(signed) => {
                p99::door::keep_signed(config, &signed);
                p99::door::adopt(config, &signed.spaces);
                let store = store
                    .cloned()
                    .unwrap_or_else(|| p99::keychain::Store::default_of(config));
                let unkept = config.keep_secret("door.token", &store).err();
                if let Err(why) = config.save() {
                    say(Line::Note(format!("your sign-in was not kept: {why}")));
                } else if let Some(why) = unkept {
                    say(Line::Note(format!(
                        "your sign-in is kept in the config file (mode 0600): {why}"
                    )));
                }
                say(Line::Done(format!(
                    "signed in at the shared sign-in {door} as {}",
                    signed.email
                )));
                return Some((
                    signed.token,
                    p99::door::Listed {
                        spaces: signed.spaces,
                        invites: signed.invites,
                        declined: Vec::new(),
                    },
                ));
            }
            Err(why) => say(Line::Note(crate::wire::cut(&why, MAX_WHY_CHARS))),
        }
    }
    None
}

pub fn welcome(
    config: &mut Config,
    space: &str,
    shared: &mut Shared,
    store: Option<&p99::keychain::Store>,
    typed: Option<&mut Typed>,
    may_mail: &mut MayMail,
    say: &mut Say,
) {
    let (Some(handle), Some(door)) = (shared.handle.clone(), shared.door.clone()) else {
        return;
    };
    let mine = p99::door::address_of(Some(config));
    if shared.state != "linked" || !mine.is_some_and(|mine| same_door(&mine, &door)) {
        return;
    }
    let email = config.me_for(space).email.trim().to_lowercase();
    let base = origin(&door);
    let signin = format!("p99 signin {email}");
    let accept = format!("p99 spaces accept {handle}");
    shared.accepted = Some(false);
    let mut held = None;
    if let Some(token) = p99::door::token_of(config) {
        match p99::door::listed_at(&base, &token) {
            Ok(listed) => held = Some((token, listed)),
            Err(why) if why == p99::door::SIGNED_OUT => {
                p99::door::forget(config);
                let _ = config.save();
            }
            Err(why) => {
                say(Line::Note(format!(
                    "the shared sign-in {door} could not be asked for your invitation: {}",
                    crate::wire::cut(&why, MAX_WHY_CHARS)
                )));
                shared.next = vec![accept];
                return;
            }
        }
    }
    if held.is_none() {
        held = match typed {
            Some(typed) if email.contains('@') && (!shared.resumed || may_mail(&email)) => {
                signed_in(config, &base, &door, &email, store, typed, say)
            }
            _ => None,
        };
    }
    let Some((token, listed)) = held else {
        shared.next = vec![signin, accept];
        return;
    };
    if listed.spaces.iter().any(|s| s.handle == handle) {
        shared.accepted = Some(true);
        say(Line::Done(format!(
            "{handle} is in your list on the shared sign-in {door}"
        )));
        return;
    }
    if !listed.invites.iter().any(|i| i.handle == handle) {
        let who = config.door.email.trim().to_lowercase();
        say(Line::Note(format!(
            "the shared sign-in {door} holds no invitation to {handle} for {who} yet"
        )));
        shared.next = if who == email {
            vec![accept]
        } else {
            vec![signin, accept]
        };
        return;
    }
    match p99::door::accept_at(&base, &token, &handle) {
        Ok(_) => {
            shared.accepted = Some(true);
            say(Line::Done(format!(
                "you accepted {handle} on the shared sign-in {door}: it is in your own list there, on the web board and in the apps"
            )));
        }
        Err(why) => {
            say(Line::Note(format!(
                "the shared sign-in {door} did not take your acceptance of {handle}: {}",
                crate::wire::cut(&why, MAX_WHY_CHARS)
            )));
            shared.next = vec![accept];
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn account(handle: Option<&str>, worker: &str) -> Account {
        Account {
            handle: handle.map(str::to_owned),
            worker: worker.to_owned(),
            ..Account::default()
        }
    }

    #[test]
    fn the_wanted_handle_is_the_saved_one_then_the_slug_then_the_address() {
        let zone = Some("example.com");
        let host = "board.example.com";
        assert_eq!(
            want("acme", &account(Some("Acme-Co"), "p99"), host, zone),
            "acme-co"
        );
        assert_eq!(
            want("My_Space", &account(None, "p99"), host, zone),
            "my-space"
        );
        assert_eq!(want("main", &account(None, "p99"), host, zone), "example");
        assert_eq!(
            want("main", &account(Some("main"), "p99"), host, zone),
            "example"
        );
        assert_eq!(
            want("main", &account(None, "p99"), "board.example.org", None),
            "example"
        );
        assert_eq!(
            want("main", &account(None, "p99"), "p99.ada.workers.dev", None),
            "ada"
        );
        assert_eq!(
            want(
                "main",
                &account(None, "boards"),
                "boards.ada.workers.dev",
                None
            ),
            "boards"
        );
    }

    #[test]
    fn a_worker_is_self_linked_only_with_the_wish_and_the_key() {
        let wish = json!({ "type": "plain_text", "name": WISH, "text": "self" });
        let handle = json!({ "type": "plain_text", "name": "HANDLE", "text": "acme-2" });
        let both = [wish.clone(), handle.clone()];
        let key = [SECRET.to_owned()];
        assert_eq!(
            on_worker(&both, &key, "main"),
            OnWorker::Linked("acme-2".into())
        );
        assert_eq!(
            on_worker(std::slice::from_ref(&wish), &key, "main"),
            OnWorker::Linked("main".into())
        );
        assert_eq!(on_worker(&both, &[], "main"), OnWorker::Stale);
        assert_eq!(on_worker(&[handle], &key, "main"), OnWorker::Never);
        assert_eq!(
            on_worker(&both, &[SECRET.to_owned(), STORE_SECRET.to_owned()], "main"),
            OnWorker::Store
        );
        assert_eq!(bound(&both, false).len(), 1);
        assert_eq!(bound(&both, true).len(), 2);
        assert_eq!(bound(&[], true), [wish]);
    }

    #[test]
    fn the_key_hash_is_the_sha256_of_the_key_text() {
        assert_eq!(
            key_hash("abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }
}
