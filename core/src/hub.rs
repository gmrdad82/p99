use std::collections::BTreeMap;
use std::fs::{File, OpenOptions};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Ipv4Addr, Shutdown, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::client::Client;
use crate::config::Config;
use crate::local::{Local, private_dir, private_file, read, write_atomically};
use crate::stream::Heard;

const DOOR: &str = "sync.json";
const LOCK: &str = "sync.lock";
const LOG: &str = "sync.log";
const LINGER: Duration = Duration::from_secs(300);
const BEAT: Duration = Duration::from_secs(1);
const HELLO: Duration = Duration::from_secs(5);
const STALL: Duration = Duration::from_secs(2);

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "say", rename_all = "lowercase")]
pub enum Said {
    Welcome,
    Stale,
    Live {
        space: String,
        again: bool,
    },
    Dropped {
        space: String,
        why: String,
        wait: u64,
    },
    Refused {
        space: String,
        why: String,
    },
    Changed {
        space: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        event: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        missed: Option<String>,
    },
    Caught {
        space: String,
        said: String,
    },
    Notice(crate::api::Notice),
    Update(crate::api::Update),
}

impl Said {
    fn changed(space: String) -> Said {
        Said::Changed {
            space,
            event: None,
            missed: None,
        }
    }

    pub fn space(&self) -> Option<&str> {
        match self {
            Said::Live { space, .. }
            | Said::Dropped { space, .. }
            | Said::Refused { space, .. }
            | Said::Changed { space, .. }
            | Said::Caught { space, .. } => Some(space),
            Said::Welcome | Said::Stale | Said::Notice(_) | Said::Update(_) => None,
        }
    }

    fn line(&self) -> String {
        let mut line = serde_json::to_string(self).unwrap_or_default();
        line.push('\n');
        line
    }
}

#[derive(Serialize, Deserialize, PartialEq, Eq)]
struct Door {
    port: u16,
    token: String,
    pid: u32,
}

#[derive(Serialize, Deserialize)]
struct Hello {
    token: String,
    config: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    wrote: Option<String>,
}

pub fn fingerprint(config: &Config) -> String {
    let text = toml::to_string(config).unwrap_or_default();
    crate::sign::hex(&Sha256::digest(text.as_bytes()))
}

fn token() -> Result<String, String> {
    crate::random::hex_of(24)
}

fn held<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

struct Shared {
    faces: Mutex<Vec<(u64, TcpStream)>>,
    links: Mutex<BTreeMap<String, Said>>,
    alone: Mutex<Option<Instant>>,
    next: AtomicU64,
    alive: AtomicBool,
    stale: AtomicBool,
    stay: AtomicBool,
    strict: bool,
    print: Mutex<String>,
    token: String,
    waiting: Mutex<Option<Spaces>>,
    followed: Mutex<Option<Spaces>>,
    round: AtomicU64,
    config_file: Mutex<Option<PathBuf>>,
    kept: Mutex<BTreeMap<String, Sender<Got>>>,
    update: Mutex<Option<Said>>,
}

#[derive(Clone)]
struct Spaces {
    config: Config,
    local: Local,
    gaps: &'static [Duration],
}

impl Shared {
    fn alive(&self) -> bool {
        self.alive.load(Ordering::SeqCst)
    }

    fn tell(&self, said: &Said) {
        let line = said.line();
        if matches!(said, Said::Update(_)) {
            *held(&self.update) = Some(said.clone());
        }
        let mut links = held(&self.links);
        if !matches!(said, Said::Changed { .. } | Said::Caught { .. })
            && let Some(space) = said.space()
        {
            links.insert(space.to_owned(), said.clone());
        }
        let mut faces = held(&self.faces);
        reach(&mut faces, &line);
        if faces.is_empty() {
            held(&self.alone).get_or_insert_with(Instant::now);
        }
    }

    fn welcome(&self, id: u64, mut conn: TcpStream) -> bool {
        let links = held(&self.links);
        let mut faces = held(&self.faces);
        let mut lines = Said::Welcome.line();
        for said in links.values() {
            let said = match said {
                Said::Live { space, .. } => Said::Live {
                    space: space.clone(),
                    again: false,
                },
                other => other.clone(),
            };
            lines.push_str(&said.line());
        }
        if let Some(said) = held(&self.update).as_ref() {
            lines.push_str(&said.line());
        }
        if conn.write_all(lines.as_bytes()).is_err() {
            return false;
        }
        faces.push((id, conn));
        *held(&self.alone) = None;
        true
    }

    fn wrote(&self, space: String) {
        let kept = held(&self.kept).get(&space).cloned();
        if kept.is_none_or(|kept| kept.send(Got::Wrote).is_err()) {
            self.tell(&Said::changed(space));
        }
    }

    fn leave(&self, id: u64) {
        let mut faces = held(&self.faces);
        faces.retain(|(at, _)| *at != id);
        if faces.is_empty() {
            held(&self.alone).get_or_insert_with(Instant::now);
        }
    }

    fn current(&self, round: u64) -> bool {
        self.alive() && self.round.load(Ordering::SeqCst) == round
    }

    fn print(&self) -> String {
        held(&self.print).clone()
    }

    fn begin(shared: &Arc<Shared>) {
        let spaces = held(&shared.waiting).take();
        if let Some(spaces) = spaces {
            *held(&shared.followed) = Some(spaces.clone());
            follow_spaces(&spaces.config, &spaces.local, spaces.gaps, shared);
        }
    }

    fn reread(&self) -> Option<Config> {
        let file = held(&self.config_file).clone()?;
        Config::load_from(&file).ok()
    }

    fn refollow(shared: &Arc<Shared>, config: Config) -> bool {
        let print = fingerprint(&config);
        if *held(&shared.print) == print {
            return false;
        }
        *held(&shared.print) = print;
        if let Some(waiting) = held(&shared.waiting).as_mut() {
            waiting.config = config;
            return true;
        }
        let Some(mut spaces) = held(&shared.followed).take() else {
            return true;
        };
        let moved = following(&spaces.config) != following(&config);
        spaces.config = config;
        *held(&shared.followed) = Some(spaces.clone());
        if !moved {
            return true;
        }
        shared.round.fetch_add(1, Ordering::SeqCst);
        held(&shared.kept).clear();
        held(&shared.links).retain(|slug, _| spaces.config.accounts.contains_key(slug));
        follow_spaces(&spaces.config, &spaces.local, spaces.gaps, shared);
        true
    }

    fn face(shared: &Arc<Shared>, conn: TcpStream, dir: &Path) {
        let this = shared.as_ref();
        let _ = conn.set_read_timeout(Some(HELLO));
        let _ = conn.set_write_timeout(Some(STALL));
        let Ok(mut reader) = conn.try_clone().map(BufReader::new) else {
            return;
        };
        let mut line = String::new();
        if reader.read_line(&mut line).is_err() {
            return;
        }
        let Ok(hello) = serde_json::from_str::<Hello>(&line) else {
            return;
        };
        if hello.token != this.token {
            return;
        }
        if let Some(space) = hello.wrote {
            this.wrote(space);
            return;
        }
        if this.strict && hello.config != this.print() && this.stay.load(Ordering::SeqCst) {
            if let Some(config) = this.reread() {
                Shared::refollow(shared, config);
            }
            if hello.config != this.print() {
                let _ = (&conn).write_all(Said::Stale.line().as_bytes());
                let _ = conn.shutdown(Shutdown::Both);
                return;
            }
        }
        if this.strict && hello.config != this.print() {
            let _ = (&conn).write_all(Said::Stale.line().as_bytes());
            let _ = conn.shutdown(Shutdown::Both);
            this.stale.store(true, Ordering::SeqCst);
            retire(dir, this.token.as_str());
            std::process::exit(0);
        }
        let id = this.next.fetch_add(1, Ordering::SeqCst);
        let Ok(writer) = conn.try_clone() else {
            return;
        };
        if !this.welcome(id, writer) {
            return;
        }
        Shared::begin(shared);
        let _ = conn.set_read_timeout(None);
        let mut sink = [0u8; 256];
        while matches!(reader.read(&mut sink), Ok(n) if n > 0) {}
        this.leave(id);
    }
}

fn reach(faces: &mut Vec<(u64, TcpStream)>, line: &str) {
    faces.retain_mut(|(_, conn)| {
        let told = conn.write_all(line.as_bytes()).is_ok();
        if !told {
            let _ = conn.shutdown(Shutdown::Both);
        }
        told
    });
}

fn retire(dir: &Path, token: &str) {
    let file = dir.join(DOOR);
    if read::<Door>(&file)
        .ok()
        .flatten()
        .is_some_and(|door| door.token == token)
    {
        let _ = std::fs::remove_file(file);
    }
}

pub struct Hosted {
    shared: Arc<Shared>,
    port: u16,
    dir: PathBuf,
    accept: Option<JoinHandle<()>>,
}

impl Drop for Hosted {
    fn drop(&mut self) {
        self.shared.alive.store(false, Ordering::SeqCst);
        let _ = TcpStream::connect((Ipv4Addr::LOCALHOST, self.port));
        if let Some(accept) = self.accept.take() {
            let _ = accept.join();
        }
    }
}

impl Hosted {
    fn done(&self) -> bool {
        if self.shared.stale.load(Ordering::SeqCst) {
            return true;
        }
        let ours = read::<Door>(&self.dir.join(DOOR))
            .ok()
            .flatten()
            .is_some_and(|door| door.token == self.shared.token && door.port == self.port);
        let alone = held(&self.shared.alone).is_some_and(|since| since.elapsed() >= LINGER);
        !ours || (alone && !self.kept_on())
    }

    fn kept_on(&self) -> bool {
        self.shared.stay.load(Ordering::SeqCst)
            || crate::mailbox::Mailbox::here().claimed()
            || crate::turns::Desk::here().opted()
    }

    pub fn follow(&self) {
        Shared::begin(&self.shared);
    }
}

pub enum Opened {
    Hosting(Hosted),
    Running,
}

enum Got {
    Open,
    Dropped,
    Wrote,
    Event(String),
}

fn count(n: usize, one: &str, many: &str) -> Option<String> {
    match n {
        0 => None,
        1 => Some(format!("1 {one}")),
        n => Some(format!("{n} {many}")),
    }
}

pub fn while_away(old: &serde_json::Value, new: &serde_json::Value) -> Option<String> {
    let cards = |board: &serde_json::Value| -> BTreeMap<String, (String, String)> {
        board["cards"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|card| {
                let field = |name: &str| card[name].as_str().unwrap_or_default().to_owned();
                Some((
                    card["key"].as_str()?.to_owned(),
                    (field("status"), field("changed_at")),
                ))
            })
            .collect()
    };
    let (was, now) = (cards(old), cards(new));
    let (mut filed, mut moved, mut changed) = (0, 0, 0);
    for (key, (lane, at)) in &now {
        match was.get(key) {
            None => filed += 1,
            Some((before, _)) if before != lane => moved += 1,
            Some((_, before)) if before != at => changed += 1,
            Some(_) => {}
        }
    }
    let gone = was.keys().filter(|key| !now.contains_key(*key)).count();
    let parts: Vec<String> = [
        count(filed, "new card", "new cards"),
        count(moved, "moved", "moved"),
        count(changed, "updated", "updated"),
        count(gone, "deleted", "deleted"),
    ]
    .into_iter()
    .flatten()
    .collect();
    (!parts.is_empty()).then(|| parts.join(", "))
}

fn renames(event: &str) -> bool {
    serde_json::from_str::<serde_json::Value>(event)
        .is_ok_and(|event| event["type"].as_str() == Some("people"))
}

pub fn host(
    config: &Config,
    local: &Local,
    gaps: &'static [Duration],
    strict: bool,
) -> Result<Opened, String> {
    let dir = local.dir().to_path_buf();
    private_dir(&dir)?;
    let at = dir.join(LOCK);
    let lock = private_file(OpenOptions::new().write(true).create(true).truncate(false))
        .open(&at)
        .map_err(|e| format!("{}: {e}", at.display()))?;
    let Some(lock) = crate::filelock::try_hold(lock, &at)? else {
        return Ok(Opened::Running);
    };
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let door = Door {
        port,
        token: token()?,
        pid: std::process::id(),
    };
    write_atomically(&dir.join(DOOR), &door)?;
    let shared = Arc::new(Shared {
        faces: Mutex::new(Vec::new()),
        links: Mutex::new(BTreeMap::new()),
        alone: Mutex::new(Some(Instant::now())),
        next: AtomicU64::new(0),
        alive: AtomicBool::new(true),
        stale: AtomicBool::new(false),
        stay: AtomicBool::new(false),
        strict,
        print: Mutex::new(fingerprint(config)),
        token: door.token,
        waiting: Mutex::new(Some(Spaces {
            config: config.clone(),
            local: local.clone(),
            gaps,
        })),
        followed: Mutex::new(None),
        round: AtomicU64::new(0),
        config_file: Mutex::new(None),
        kept: Mutex::new(BTreeMap::new()),
        update: Mutex::new(None),
    });
    let accept = {
        let (shared, dir) = (Arc::clone(&shared), dir.clone());
        thread::spawn(move || {
            for conn in listener.incoming() {
                if !shared.alive() {
                    break;
                }
                let Ok(conn) = conn else { continue };
                let (shared, dir) = (Arc::clone(&shared), dir.clone());
                thread::spawn(move || Shared::face(&shared, conn, &dir));
            }
            retire(&dir, &shared.token);
            for (_, conn) in held(&shared.faces).drain(..) {
                let _ = conn.shutdown(Shutdown::Both);
            }
            drop(lock);
        })
    };
    Ok(Opened::Hosting(Hosted {
        shared,
        port,
        dir,
        accept: Some(accept),
    }))
}

fn following(config: &Config) -> String {
    let mut kept = config.clone();
    kept.window = crate::config::Window::default();
    kept.auto_update = false;
    kept.default_account = None;
    fingerprint(&kept)
}

fn follow_spaces(config: &Config, local: &Local, gaps: &'static [Duration], shared: &Arc<Shared>) {
    let holder = crate::config::key_holder(config);
    let round = shared.round.load(Ordering::SeqCst);
    for (slug, account) in &config.accounts {
        let (config, local, holder) = (config.clone(), local.clone(), holder.clone());
        let (slug, name) = (slug.clone(), account.title(slug).to_owned());
        let shared = Arc::clone(shared);
        thread::spawn(move || {
            let reached =
                crate::merged::reach_client(&config, &slug, &holder, gaps, |why, wait| {
                    shared.tell(&Said::Refused {
                        space: slug.clone(),
                        why: why.to_owned(),
                    });
                    let Some(wait) = wait else {
                        return false;
                    };
                    thread::sleep(wait);
                    shared.current(round)
                });
            let Some(client) = reached else {
                return;
            };
            if !shared.current(round) {
                return;
            }
            let client = client.keeping(local.clone());
            let (send, take) = channel();
            held(&shared.kept).insert(slug.clone(), send.clone());
            keep(
                slug.clone(),
                name,
                client.clone(),
                local,
                take,
                Arc::clone(&shared),
                round,
            );
            listen(slug, client, gaps, send, shared, round);
        });
    }
}

fn keep(
    slug: String,
    name: String,
    client: Client,
    local: Local,
    take: Receiver<Got>,
    shared: Arc<Shared>,
    round: u64,
) {
    thread::spawn(move || {
        let mut pinger = crate::pinger::Pinger::new(crate::mailbox::Mailbox::here());
        let desk = crate::turns::Desk::here();
        crate::turns::reached(&slug, &client);
        let mut last = local.copy(&slug).ok().flatten().map(|copy| copy.board);
        let mut away: Option<serde_json::Value> = None;
        let mut open = false;
        while let Ok(first) = take.recv() {
            if !shared.current(round) {
                return;
            }
            let mut batch = vec![first];
            batch.extend(take.try_iter());
            let (mut back, mut wrote) = (false, false);
            let mut events = Vec::new();
            for got in batch {
                match got {
                    Got::Open => (open, back) = (true, true),
                    Got::Wrote => wrote = true,
                    Got::Dropped => {
                        open = false;
                        if away.is_none() {
                            away.clone_from(&last);
                        }
                    }
                    Got::Event(text) => events.push(text),
                }
            }
            if (open || back || !events.is_empty()) && local.waiting(&slug).unwrap_or(false) {
                send_waiting(&local, &client, &slug);
            }
            if back && desk.any() {
                desk.want(&slug);
            }
            for event in &events {
                desk.heard(&slug, event);
            }
            if !back && events.is_empty() {
                if wrote {
                    shared.tell(&Said::changed(slug.clone()));
                }
                continue;
            }
            let renamed = events.iter().any(|event| renames(event));
            let moved = if renamed {
                local.people_moved(&client, &slug).ok().flatten()
            } else {
                None
            };
            let caught = if moved == Some(true) {
                local.whole(&client, &slug, &name)
            } else {
                local.catch_up(&client, &slug, &name)
            };
            if caught.is_ok() && renamed && moved.is_none() {
                let _ = local.people(&client, &slug);
            }
            let summary = match &caught {
                Ok(copy) if open => away.take().and_then(|old| while_away(&old, &copy.board)),
                _ => None,
            };
            let before = match &caught {
                Ok(copy) => last.replace(copy.board.clone()),
                Err(_) => None,
            };
            let missed = caught.err();
            if let Some(why) = &missed {
                eprintln!("p99: {slug}: {why}");
            }
            if events.is_empty() {
                shared.tell(&Said::Changed {
                    space: slug.clone(),
                    event: None,
                    missed: missed.clone(),
                });
            }
            for event in events {
                shared.tell(&Said::Changed {
                    space: slug.clone(),
                    event: Some(event),
                    missed: missed.clone(),
                });
            }
            if let Some(said) = summary {
                shared.tell(&Said::Caught {
                    space: slug.clone(),
                    said,
                });
            }
            if let (None, Some(board)) = (&missed, &last) {
                local.fill_threads(&client, &slug, board, before.as_ref());
                let now = crate::client::now();
                for ping in pinger.heard(&slug, &client, &local, board, before.as_ref(), now) {
                    let title = title_of(board, &ping.key);
                    shared.tell(&Said::Notice(crate::api::Notice::of_ping(&ping, &title)));
                }
            }
        }
    });
}

fn title_of(board: &serde_json::Value, key: &str) -> String {
    board["cards"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|card| card["key"].as_str() == Some(key))
        .and_then(|card| card["title"].as_str())
        .unwrap_or_default()
        .to_owned()
}

fn send_waiting(local: &Local, client: &Client, slug: &str) {
    if let Ok(flushed) = local.send(client, slug) {
        for said in flushed.notices {
            eprintln!("p99: {slug}: {said}");
        }
    }
}

pub fn host_pid(dir: &Path) -> Option<u32> {
    read::<Door>(&dir.join(DOOR))
        .ok()
        .flatten()
        .map(|door| door.pid)
}

pub fn wrote(dir: &Path, space: &str) {
    let _ = greet(dir, "", Some(space));
}

fn listen(
    slug: String,
    client: Client,
    gaps: &'static [Duration],
    send: Sender<Got>,
    shared: Arc<Shared>,
    round: u64,
) {
    thread::spawn(move || {
        loop {
            let ended = crate::stream::follow(&client, gaps, |heard| {
                if !shared.current(round) {
                    return false;
                }
                match heard {
                    Heard::Open { again } => {
                        shared.tell(&Said::Live {
                            space: slug.clone(),
                            again,
                        });
                        send.send(Got::Open).is_ok()
                    }
                    Heard::Event(text) => send.send(Got::Event(text.to_owned())).is_ok(),
                    Heard::Dropped(why, wait) => {
                        shared.tell(&Said::Dropped {
                            space: slug.clone(),
                            why: why.to_owned(),
                            wait: wait.as_secs(),
                        });
                        let _ = send.send(Got::Dropped);
                        true
                    }
                }
            });
            let Err(why) = ended else { return };
            if !shared.current(round) {
                return;
            }
            shared.tell(&Said::Refused {
                space: slug.clone(),
                why,
            });
            thread::sleep(crate::reach::gap(gaps, usize::MAX));
            if !shared.current(round) {
                return;
            }
        }
    });
}

#[cfg(not(any(target_os = "ios", target_os = "android")))]
pub fn update_of(outcome: crate::update::Outcome) -> crate::api::Update {
    match outcome {
        crate::update::Outcome::Available { version } => crate::api::Update::Available { version },
        crate::update::Outcome::Staged { version } => crate::api::Update::Staged { version },
        crate::update::Outcome::Failed { why } => crate::api::Update::Failed { why },
    }
}

type Slot = Arc<Mutex<Option<Arc<Shared>>>>;

fn tell_slot(slot: &Slot, said: &Said) {
    if let Some(shared) = held(slot).as_ref() {
        shared.tell(said);
    }
}

#[cfg(not(any(target_os = "ios", target_os = "android")))]
fn updates(slot: Slot, config: Config) {
    if cfg!(debug_assertions) && std::env::var_os("P99_UPDATE_TEST_FEED").is_none() {
        return;
    }
    let _ = thread::Builder::new()
        .name("p99-updates".to_owned())
        .spawn(move || {
            let pass = || {
                let auto = Config::load().map_or(config.auto_update, |c| c.auto_update);
                crate::update::auto_pass(&crate::update::shipped(), auto).map(update_of)
            };
            watch_updates(&slot, crate::update::EVERY, BEAT, &pass, &|| true);
        });
}

#[cfg(not(any(target_os = "ios", target_os = "android")))]
fn host_of(slot: &Slot) -> Option<String> {
    held(slot).as_ref().map(|shared| shared.token.clone())
}

#[cfg(not(any(target_os = "ios", target_os = "android")))]
fn watch_updates(
    slot: &Slot,
    every: Duration,
    beat: Duration,
    pass: &dyn Fn() -> Option<crate::api::Update>,
    going: &dyn Fn() -> bool,
) {
    let mut last: Option<crate::api::Update> = None;
    let mut told: Option<String> = None;
    let mut noticed = false;
    let mut due = Instant::now();
    while going() {
        if Instant::now() >= due {
            if let Some(update) = pass().filter(|u| last.as_ref() != Some(u)) {
                last = Some(update);
                told = None;
                noticed = false;
            }
            due = Instant::now() + every;
        }
        if let Some(update) = &last {
            let host = host_of(slot);
            if host.is_some() && host != told {
                tell_slot(slot, &Said::Update(update.clone()));
                if !noticed && let Some(notice) = update.notice() {
                    tell_slot(slot, &Said::Notice(notice));
                }
                noticed = true;
                told = host;
            }
        }
        thread::sleep(
            beat.min(due.saturating_duration_since(Instant::now()))
                .max(Duration::from_millis(1)),
        );
    }
}

pub const STANDBY: Duration = Duration::from_secs(5);
pub const WAITS: &str = "running; this one takes over when it stops";

#[derive(Clone, Copy)]
pub struct Stay {
    pub gaps: &'static [Duration],
    pub standby: Duration,
    pub beat: Duration,
}

impl Default for Stay {
    fn default() -> Stay {
        Stay {
            gaps: &crate::stream::WATCH,
            standby: STANDBY,
            beat: BEAT,
        }
    }
}

fn stamp(file: &Path) -> Option<(std::time::SystemTime, u64)> {
    let meta = std::fs::metadata(file).ok()?;
    Some((meta.modified().ok()?, meta.len()))
}

impl Hosted {
    fn lost_door(&self) -> bool {
        !read::<Door>(&self.dir.join(DOOR))
            .ok()
            .flatten()
            .is_some_and(|door| door.token == self.shared.token && door.port == self.port)
    }

    fn reclaim(&self) -> Result<(), String> {
        write_atomically(
            &self.dir.join(DOOR),
            &Door {
                port: self.port,
                token: self.shared.token.clone(),
                pid: std::process::id(),
            },
        )
    }
}

fn stay_on(
    file: &Path,
    first: Config,
    local: &Local,
    stay: Stay,
    slot: &Slot,
    going: &dyn Fn() -> bool,
    say: &mut dyn FnMut(&str),
) -> Result<(), String> {
    let mut config = first;
    let mut waited = false;
    while going() {
        let hosted = match host(&config, local, stay.gaps, true)? {
            Opened::Running => {
                if !waited {
                    say(WAITS);
                    waited = true;
                }
                thread::sleep(stay.standby);
                if let Ok(fresh) = Config::load_from(file) {
                    config = fresh;
                }
                continue;
            }
            Opened::Hosting(hosted) => hosted,
        };
        waited = false;
        hosted.shared.stay.store(true, Ordering::SeqCst);
        *held(&hosted.shared.config_file) = Some(file.to_path_buf());
        *held(slot) = Some(Arc::clone(&hosted.shared));
        say("ready");
        hosted.follow();
        let mut seen = stamp(file);
        while going() {
            if hosted.lost_door() {
                hosted.reclaim()?;
            }
            let now = stamp(file);
            if now != seen {
                seen = now;
                if let Some(fresh) = hosted.shared.reread() {
                    if Shared::refollow(&hosted.shared, fresh.clone()) {
                        say("the config changed; following its spaces again");
                    }
                    config = fresh;
                }
            }
            thread::sleep(stay.beat);
        }
        *held(slot) = None;
    }
    Ok(())
}

pub fn serve(config: &Config, local: &Local, stay: bool) -> Result<(), String> {
    let mut out = std::io::stdout();
    let slot: Slot = Arc::default();
    let start_extras = |slot: &Slot| {
        let told = Arc::clone(slot);
        let _ = crate::inbox::serve(
            crate::mailbox::Mailbox::here(),
            config.clone(),
            move |notice| tell_slot(&told, &Said::Notice(notice)),
        );
        let _ = crate::turns::serve(crate::inbox::config_dirs);
        #[cfg(not(any(target_os = "ios", target_os = "android")))]
        updates(Arc::clone(slot), config.clone());
    };
    if stay {
        start_extras(&slot);
        return stay_on(
            &crate::config::path(),
            config.clone(),
            local,
            Stay::default(),
            &slot,
            &|| true,
            &mut |line| {
                let _ = writeln!(out, "{line}");
                let _ = out.flush();
            },
        );
    }
    match host(config, local, &crate::stream::WATCH, true)? {
        Opened::Running => {
            let _ = writeln!(out, "running");
            Ok(())
        }
        Opened::Hosting(hosted) => {
            let _ = writeln!(out, "ready");
            let _ = out.flush();
            *held(&slot) = Some(Arc::clone(&hosted.shared));
            start_extras(&slot);
            let mut following = false;
            while !hosted.done() {
                if !following && hosted.kept_on() {
                    hosted.follow();
                    following = true;
                }
                thread::sleep(BEAT);
            }
            drop(hosted);
            std::process::exit(0);
        }
    }
}

pub enum Start {
    Spawn(PathBuf),
    Within(Box<Config>, &'static [Duration]),
}

pub struct Face {
    conn: TcpStream,
    reader: BufReader<TcpStream>,
    _hosted: Option<Hosted>,
}

type Line = (TcpStream, BufReader<TcpStream>);

fn greet(dir: &Path, config: &str, wrote: Option<&str>) -> Result<(TcpStream, u16), String> {
    let door = read::<Door>(&dir.join(DOOR))?.ok_or("no sync process runs")?;
    let mut conn = TcpStream::connect_timeout(&(Ipv4Addr::LOCALHOST, door.port).into(), HELLO)
        .map_err(|e| format!("the sync process on port {}: {e}", door.port))?;
    let hello = serde_json::to_string(&Hello {
        token: door.token,
        config: config.to_owned(),
        wrote: wrote.map(str::to_owned),
    })
    .map_err(|e| e.to_string())?;
    conn.set_read_timeout(Some(HELLO))
        .and_then(|()| conn.set_write_timeout(Some(STALL)))
        .and_then(|()| conn.write_all(format!("{hello}\n").as_bytes()))
        .map_err(|e| e.to_string())?;
    Ok((conn, door.port))
}

fn knock(dir: &Path, print: &str) -> Result<Line, String> {
    let (conn, port) = greet(dir, print, None)?;
    let mut reader = BufReader::new(conn.try_clone().map_err(|e| e.to_string())?);
    let mut first = String::new();
    reader.read_line(&mut first).map_err(|e| e.to_string())?;
    match serde_json::from_str::<Said>(&first) {
        Ok(Said::Welcome) => {
            conn.set_read_timeout(None).map_err(|e| e.to_string())?;
            Ok((conn, reader))
        }
        Ok(Said::Stale) => Err("the sync process runs with another config file".to_owned()),
        _ => Err(format!("port {port} isn't P99's sync process")),
    }
}

fn spawn(exe: &Path, dir: &Path) -> Result<(), String> {
    crate::platform::may_spawn("the sync process")?;
    private_dir(dir)?;
    let log = dir.join(LOG);
    let err = private_file(OpenOptions::new().write(true).create(true).truncate(true))
        .open(&log)
        .map_err(|e| format!("{}: {e}", log.display()))?;
    let mut command = Command::new(exe);
    command
        .args(["sync", "--serve"])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::from(err));
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0000_0008 | 0x0000_0200);
    }
    let mut child = command
        .spawn()
        .map_err(|e| format!("{}: {e}", exe.display()))?;
    let mut said = String::new();
    if let Some(out) = child.stdout.take() {
        let _ = BufReader::new(out).read_line(&mut said);
    }
    thread::spawn(move || {
        let _ = child.wait();
    });
    match said.trim() {
        "ready" | "running" => Ok(()),
        _ => {
            let mut why = String::new();
            let _ = File::open(&log).and_then(|mut f| f.read_to_string(&mut why));
            Err(match why.trim() {
                "" => "the sync process didn't start".to_owned(),
                why => format!("the sync process didn't start: {why}"),
            })
        }
    }
}

fn hand_over() {
    #[cfg(not(any(test, target_os = "ios", target_os = "android")))]
    {
        static ONCE: std::sync::Once = std::sync::Once::new();
        ONCE.call_once(|| {
            let _ = crate::turns::serve(crate::inbox::config_dirs);
        });
    }
}

impl Face {
    pub fn join(local: &Local, config: &Config, start: &Start) -> Result<Face, String> {
        let dir = local.dir();
        let print = fingerprint(config);
        let mut why = String::new();
        for _ in 0..3 {
            match knock(dir, &print) {
                Ok(conn) => return Face::over(conn, None),
                Err(said) => why = said,
            }
            match start {
                Start::Spawn(exe) => spawn(exe, dir)?,
                Start::Within(config, gaps) => {
                    if let Opened::Hosting(hosted) = host(config, local, gaps, false)? {
                        hand_over();
                        return Face::over(knock(dir, &print)?, Some(hosted));
                    }
                }
            }
        }
        match knock(dir, &print) {
            Ok(conn) => Face::over(conn, None),
            Err(said) => Err(if said.is_empty() { why } else { said }),
        }
    }

    fn over((conn, reader): Line, hosted: Option<Hosted>) -> Result<Face, String> {
        Ok(Face {
            conn,
            reader,
            _hosted: hosted,
        })
    }

    pub fn closer(&self) -> Option<TcpStream> {
        self.conn.try_clone().ok()
    }

    pub fn hear(&mut self) -> Option<Said> {
        loop {
            let mut line = String::new();
            match self.reader.read_line(&mut line) {
                Ok(0) | Err(_) => return None,
                Ok(_) => {
                    if let Ok(said) = serde_json::from_str::<Said>(&line) {
                        return Some(said);
                    }
                }
            }
        }
    }
}

#[cfg(test)]
#[allow(clippy::duplicate_mod)]
#[path = "../../tests/cli/stub.rs"]
mod stub;

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::RecvTimeoutError;

    use super::stub::{KEY, Reply, Stub};
    use crate::config::{Account, Secret};

    static QUICK: [Duration; 2] = [Duration::from_millis(10), Duration::from_millis(20)];

    const SOON: Duration = Duration::from_secs(10);

    fn with_space(url: &str) -> Config {
        let mut config = Config::default();
        config.accounts.insert(
            "acme".into(),
            Account {
                url: Some(url.to_owned()),
                key: Secret::from(KEY),
                ..Account::default()
            },
        );
        config
    }

    struct Staying {
        file: PathBuf,
        going: Arc<AtomicBool>,
        said: Arc<Mutex<Vec<String>>>,
        run: Option<JoinHandle<Result<(), String>>>,
    }

    impl Staying {
        fn start(local: &Local, config: Config, beat: Duration) -> Staying {
            let file = local.dir().join("config.toml");
            config.save_to(&file).unwrap();
            let going = Arc::new(AtomicBool::new(true));
            let said = Arc::new(Mutex::new(Vec::new()));
            let run = {
                let (file, local) = (file.clone(), local.clone());
                let (going, said) = (Arc::clone(&going), Arc::clone(&said));
                thread::spawn(move || {
                    let slot: Slot = Arc::default();
                    let stay = Stay {
                        gaps: &QUICK,
                        standby: Duration::from_millis(50),
                        beat,
                    };
                    stay_on(
                        &file,
                        config,
                        &local,
                        stay,
                        &slot,
                        &|| going.load(Ordering::SeqCst),
                        &mut |line| said.lock().unwrap().push(line.to_owned()),
                    )
                })
            };
            Staying {
                file,
                going,
                said,
                run: Some(run),
            }
        }

        fn wait_for(&self, line: &str, times: usize) {
            let until = Instant::now() + SOON;
            while self
                .said
                .lock()
                .unwrap()
                .iter()
                .filter(|l| *l == line)
                .count()
                < times
            {
                assert!(
                    Instant::now() < until,
                    "never said {line}: {:?}",
                    self.said.lock().unwrap()
                );
                thread::sleep(Duration::from_millis(10));
            }
        }

        fn running(&self) -> bool {
            self.run.as_ref().is_some_and(|run| !run.is_finished())
        }
    }

    impl Drop for Staying {
        fn drop(&mut self) {
            self.going.store(false, Ordering::SeqCst);
            if let Some(run) = self.run.take() {
                let _ = run.join();
            }
        }
    }

    fn heard_by(mut face: Face) -> Receiver<Said> {
        let (send, take) = channel();
        thread::spawn(move || {
            while let Some(said) = face.hear() {
                if send.send(said).is_err() {
                    return;
                }
            }
        });
        take
    }

    fn until(take: &Receiver<Said>, want: impl Fn(&Said) -> bool) -> Said {
        let end = Instant::now() + SOON;
        loop {
            match take.recv_timeout(end.saturating_duration_since(Instant::now())) {
                Ok(said) if want(&said) => return said,
                Ok(_) => {}
                Err(RecvTimeoutError::Timeout) => panic!("nothing wanted was heard in time"),
                Err(RecvTimeoutError::Disconnected) => panic!("the host hung up"),
            }
        }
    }

    #[test]
    fn a_staying_host_welcomes_a_face_with_a_newer_config_and_follows_its_new_space() {
        let local = scratch("stay-newer");
        let staying = Staying::start(&local, Config::default(), Duration::from_secs(2));
        staying.wait_for("ready", 1);
        let joined = with_space(&Stub::closed());
        joined.save_to(&staying.file).unwrap();
        let start = Start::Within(Box::new(joined.clone()), &QUICK);
        let face = Face::join(&local, &joined, &start).expect("the newer config is welcomed");
        let take = heard_by(face);
        until(&take, |said| said.space() == Some("acme"));
        assert!(staying.running(), "the staying host is still up");
        assert_eq!(host_pid(local.dir()), Some(std::process::id()));
    }

    #[test]
    fn a_staying_host_follows_the_config_file_when_it_changes_with_no_face_asking() {
        let local = scratch("stay-file");
        let staying = Staying::start(&local, Config::default(), Duration::from_millis(20));
        staying.wait_for("ready", 1);
        let start = Start::Within(Box::default(), &QUICK);
        let take = heard_by(Face::join(&local, &Config::default(), &start).unwrap());
        with_space(&Stub::closed()).save_to(&staying.file).unwrap();
        staying.wait_for("the config changed; following its spaces again", 1);
        until(&take, |said| said.space() == Some("acme"));
        assert!(staying.running());
    }

    #[test]
    fn a_staying_host_waits_while_another_holds_the_folder_and_takes_over_when_it_stops() {
        let local = scratch("stay-standby");
        let Opened::Hosting(other) = host(&Config::default(), &local, &[], false).unwrap() else {
            panic!("a fresh folder has no sync process");
        };
        let staying = Staying::start(&local, Config::default(), Duration::from_millis(20));
        staying.wait_for(WAITS, 1);
        thread::sleep(Duration::from_millis(200));
        assert!(staying.running(), "a busy folder is no reason to leave");
        assert!(!staying.said.lock().unwrap().iter().any(|l| l == "ready"));
        let token = other.shared.token.clone();
        drop(other);
        staying.wait_for("ready", 1);
        let door = read::<Door>(&local.dir().join(DOOR)).unwrap().unwrap();
        assert_ne!(
            door.token, token,
            "the staying host opened a door of its own"
        );
        assert!(staying.running());
    }

    #[test]
    fn an_update_found_while_another_holds_the_folder_reaches_every_host_that_follows() {
        let local = scratch("update-standby");
        let slot: Slot = Arc::default();
        let going = Arc::new(AtomicBool::new(true));
        let passes = Arc::new(AtomicU64::new(0));
        let staged = crate::api::Update::Staged {
            version: "1.99.0".to_owned(),
        };
        let watcher = {
            let (slot, going, passes, staged) = (
                Arc::clone(&slot),
                Arc::clone(&going),
                Arc::clone(&passes),
                staged.clone(),
            );
            thread::spawn(move || {
                let pass = || {
                    passes.fetch_add(1, Ordering::SeqCst);
                    Some(staged.clone())
                };
                watch_updates(
                    &slot,
                    Duration::from_secs(3600),
                    Duration::from_millis(10),
                    &pass,
                    &|| going.load(Ordering::SeqCst),
                );
            })
        };
        let until_passed = Instant::now() + SOON;
        while passes.load(Ordering::SeqCst) == 0 {
            assert!(Instant::now() < until_passed, "the watcher never looked");
            thread::sleep(Duration::from_millis(5));
        }
        thread::sleep(Duration::from_millis(50));
        for _ in 0..2 {
            let Opened::Hosting(hosted) = host(&Config::default(), &local, &[], false).unwrap()
            else {
                panic!("nothing else holds the folder");
            };
            *held(&slot) = Some(Arc::clone(&hosted.shared));
            let start = Start::Within(Box::default(), &QUICK);
            let take = heard_by(Face::join(&local, &Config::default(), &start).unwrap());
            let heard = until(&take, |said| matches!(said, Said::Update(_)));
            assert_eq!(heard, Said::Update(staged.clone()));
            *held(&slot) = None;
            drop(hosted);
        }
        assert_eq!(
            passes.load(Ordering::SeqCst),
            1,
            "one look, told to each host"
        );
        going.store(false, Ordering::SeqCst);
        watcher.join().unwrap();
    }

    #[test]
    fn a_staying_host_puts_its_door_back_when_the_file_goes() {
        let local = scratch("stay-door");
        let staying = Staying::start(&local, Config::default(), Duration::from_millis(20));
        staying.wait_for("ready", 1);
        std::fs::remove_file(local.dir().join(DOOR)).unwrap();
        let until = Instant::now() + SOON;
        while !local.dir().join(DOOR).exists() {
            assert!(Instant::now() < until, "the door never came back");
            thread::sleep(Duration::from_millis(10));
        }
        let start = Start::Within(Box::default(), &QUICK);
        assert!(Face::join(&local, &Config::default(), &start).is_ok());
        assert!(staying.running());
    }

    #[test]
    fn a_stream_closed_by_a_redeploy_a_daily_limit_a_401_or_a_426_is_tried_again_until_it_is_live()
    {
        let calls = Arc::new(AtomicU64::new(0));
        let counted = Arc::clone(&calls);
        let worker = Stub::new(move |req| {
            if !req.is("GET", "/_p99/v1/stream") {
                return Reply::problem(404, "no such route");
            }
            match counted.fetch_add(1, Ordering::SeqCst) {
                0 => Reply::socket(&[], true),
                1 => Reply::problem(
                    503,
                    "This space's Cloudflare account reached its free daily D1 read limit",
                ),
                2 => Reply::problem(401, "this key isn't known here"),
                3 => Reply::problem(426, "this p99 is too old; update it"),
                _ => Reply::socket(&[], false),
            }
        });
        let local = scratch("stream-again");
        let config = with_space(&worker.worker());
        let Opened::Hosting(_hosted) = host(&config, &local, &QUICK, false).unwrap() else {
            panic!("a fresh folder has no sync process");
        };
        let start = Start::Within(Box::new(config.clone()), &QUICK);
        let take = heard_by(Face::join(&local, &config, &start).unwrap());
        let mut seen = Vec::new();
        loop {
            let said = until(&take, |said| {
                matches!(
                    said,
                    Said::Live { .. } | Said::Dropped { .. } | Said::Refused { .. }
                )
            });
            let live = matches!(said, Said::Live { .. });
            seen.push(said);
            if live && calls.load(Ordering::SeqCst) >= 5 {
                break;
            }
        }
        let words: Vec<&str> = seen
            .iter()
            .map(|said| match said {
                Said::Live { .. } => "live",
                Said::Dropped { .. } => "dropped",
                Said::Refused { .. } => "refused",
                _ => "other",
            })
            .collect();
        assert_eq!(
            words,
            ["live", "dropped", "dropped", "refused", "refused", "live"]
        );
        let Said::Refused { why, .. } = &seen[4] else {
            panic!("a 426 is said")
        };
        assert!(why.contains("too old"), "{why}");
    }

    fn scratch(name: &str) -> Local {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join("hub-tests")
            .join(format!("{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        Local::at(dir)
    }

    #[test]
    fn one_host_per_folder_and_every_face_hears_the_same_news_in_order() {
        let local = scratch("one");
        let config = Config::default();
        let Opened::Hosting(hosted) = host(&config, &local, &[], false).unwrap() else {
            panic!("a fresh folder has no sync process");
        };
        assert!(matches!(
            host(&config, &local, &[], false).unwrap(),
            Opened::Running
        ));
        let start = Start::Within(Box::new(config.clone()), &[]);
        let mut first = Face::join(&local, &config, &start).unwrap();
        let mut second = Face::join(&local, &config, &start).unwrap();
        let live = Said::Live {
            space: "main".into(),
            again: false,
        };
        hosted.shared.tell(&live);
        let changed = Said::Changed {
            space: "main".into(),
            event: Some("{\"type\":\"item\"}".into()),
            missed: None,
        };
        hosted.shared.tell(&changed);
        for face in [&mut first, &mut second] {
            assert_eq!(face.hear(), Some(live.clone()));
            assert_eq!(face.hear(), Some(changed.clone()));
        }
        let mut late = Face::join(&local, &config, &start).unwrap();
        assert_eq!(
            late.hear(),
            Some(live),
            "a late face hears where each space stands"
        );
        drop(hosted);
        assert_eq!(first.hear(), None, "a stopped sync process hangs up");
        assert!(!local.dir().join(DOOR).exists());
        assert!(matches!(
            host(&config, &local, &[], false).unwrap(),
            Opened::Hosting(_)
        ));
    }

    #[test]
    fn a_write_recorded_on_this_machine_reaches_every_face_and_never_stales_the_host() {
        let local = scratch("wrote");
        let config = Config::default();
        let Opened::Hosting(hosted) = host(&config, &local, &[], true).unwrap() else {
            panic!("a fresh folder has no sync process");
        };
        let start = Start::Within(Box::new(config.clone()), &[]);
        let mut face = Face::join(&local, &config, &start).unwrap();
        wrote(local.dir(), "main");
        assert_eq!(
            face.hear(),
            Some(Said::Changed {
                space: "main".into(),
                event: None,
                missed: None,
            })
        );
        assert!(
            !hosted.done(),
            "a write from another config leaves the host up"
        );
        drop(hosted);
        wrote(local.dir(), "main");
    }

    #[test]
    fn a_face_without_the_token_hears_nothing() {
        let local = scratch("token");
        let config = Config::default();
        let Opened::Hosting(hosted) = host(&config, &local, &[], false).unwrap() else {
            panic!("a fresh folder has no sync process");
        };
        let mut conn = TcpStream::connect((Ipv4Addr::LOCALHOST, hosted.port)).unwrap();
        conn.write_all(b"{\"token\":\"guess\",\"config\":\"\"}\n")
            .unwrap();
        hosted.shared.tell(&Said::Live {
            space: "main".into(),
            again: false,
        });
        let mut heard = String::new();
        conn.set_read_timeout(Some(HELLO)).unwrap();
        let _ = conn.read_to_string(&mut heard);
        assert_eq!(heard, "");
    }

    fn board(cards: &[(&str, &str, &str)]) -> serde_json::Value {
        serde_json::json!({
            "cards": cards
                .iter()
                .map(|(key, status, at)| serde_json::json!({"key": key, "status": status, "changed_at": at}))
                .collect::<Vec<_>>()
        })
    }

    #[test]
    fn what_changed_while_away_is_said_in_one_line_and_nothing_is_said_when_nothing_changed() {
        let old = board(&[
            ("BUG-1", "new", "2026-12-07T09:00:00Z"),
            ("BUG-2", "new", "2026-12-07T09:00:00Z"),
            ("BUG-3", "new", "2026-12-07T09:00:00Z"),
            ("BUG-4", "done", "2026-12-07T09:00:00Z"),
        ]);
        let new = board(&[
            ("BUG-1", "planned", "2026-12-07T10:00:00Z"),
            ("BUG-2", "new", "2026-12-07T10:00:00Z"),
            ("BUG-3", "new", "2026-12-07T09:00:00Z"),
            ("BUG-5", "new", "2026-12-07T10:00:00Z"),
            ("BUG-6", "new", "2026-12-07T10:01:00Z"),
        ]);
        assert_eq!(
            while_away(&old, &new).as_deref(),
            Some("2 new cards, 1 moved, 1 updated, 1 deleted")
        );
        assert_eq!(while_away(&old, &old), None);
        assert_eq!(
            while_away(&board(&[]), &board(&[("BUG-9", "new", "")])).as_deref(),
            Some("1 new card")
        );
    }

    #[test]
    fn a_face_the_host_can_no_longer_write_to_hears_the_end() {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let mut face = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
        let (conn, _) = listener.accept().unwrap();
        let reading = conn.try_clone().unwrap();
        conn.set_write_timeout(Some(Duration::from_millis(20)))
            .unwrap();
        let mut faces = vec![(0, conn)];
        let line = format!("{}\n", "x".repeat(1 << 16));
        for _ in 0..10_000 {
            if faces.is_empty() {
                break;
            }
            reach(&mut faces, &line);
        }
        assert!(
            faces.is_empty(),
            "a face that reads nothing stalls the host"
        );
        face.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        let mut heard = Vec::new();
        assert!(
            face.read_to_end(&mut heard).is_ok(),
            "the face waits on a host that no longer writes to it"
        );
        drop(reading);
    }

    #[test]
    fn a_summary_is_never_replayed_to_a_face_that_joins_later() {
        let local = scratch("caught");
        let config = Config::default();
        let Opened::Hosting(hosted) = host(&config, &local, &[], false).unwrap() else {
            panic!("a fresh folder has no sync process");
        };
        hosted.shared.tell(&Said::Caught {
            space: "main".into(),
            said: "1 new card".into(),
        });
        assert!(held(&hosted.shared.links).is_empty());
    }
}
