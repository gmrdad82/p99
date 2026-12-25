use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::local::private_dir;
use crate::paths::{Kind, base, write_private};

pub const KEEP: i64 = 14 * 24 * 60 * 60;
pub const MOST: usize = 500;
pub const UNREAD: i64 = 30 * 60;
pub const MARK: &str = "mark";
const CLAIM: &str = "claim";
const TAKEN: &str = "taken";
const PID: &str = "pid";
const SEEN: &str = "seen";
const DOORS: &str = "doors";
const LOG: &str = "log.jsonl";
const WORKING: &str = "working";
const LOG_KEEP: i64 = 90 * 24 * 60 * 60;

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct By {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub username: Option<String>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Ping {
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub id: String,
    pub space: String,
    #[serde(default)]
    pub project: Option<String>,
    pub key: String,
    pub kind: String,
    #[serde(default)]
    pub by: By,
    pub line: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mark: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    #[serde(default)]
    pub at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub taken_by: Option<String>,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub reason: String,
}

impl Ping {
    pub fn new(
        space: &str,
        project: Option<&str>,
        key: &str,
        kind: &str,
        by: By,
        line: String,
    ) -> Ping {
        Ping {
            space: space.to_owned(),
            project: project.map(str::to_owned),
            key: key.to_owned(),
            kind: kind.to_owned(),
            by,
            line,
            ..Ping::default()
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct LogEntry {
    pub at: String,
    pub what: String,
    #[serde(default)]
    pub space: String,
    #[serde(default)]
    pub key: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub by: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub agent: Option<String>,
}

impl LogEntry {
    pub fn of_ping(ping: &Ping, agent: Option<String>, now: i64) -> LogEntry {
        LogEntry {
            at: crate::card::iso(now),
            what: "ping".to_owned(),
            space: ping.space.clone(),
            key: ping.key.clone(),
            text: ping.line.clone(),
            reason: Some(ping.reason.clone()).filter(|r| !r.is_empty()),
            by: ping.by.username.clone().or(ping.by.name.clone()),
            agent,
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Claim {
    #[serde(default)]
    pub session: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub agent: Option<String>,
    #[serde(default)]
    pub pid: Option<u32>,
    #[serde(default)]
    pub space: Option<String>,
    #[serde(default)]
    pub project: Option<String>,
    #[serde(default)]
    pub at: String,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub from_space: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub gone: bool,
}

#[derive(Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Door {
    pub socket: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub token: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub record: Option<PathBuf>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub codex: Option<Codex>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Codex {
    pub thread: String,
    pub program: PathBuf,
    pub home: PathBuf,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub search: Option<String>,
}

impl std::fmt::Debug for Door {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Door")
            .field("socket", &self.socket)
            .field("token", &self.token.as_ref().map(|_| "<hidden>"))
            .field("record", &self.record)
            .field("codex", &self.codex)
            .finish()
    }
}

pub fn same(want: Option<&str>, have: Option<&str>) -> bool {
    want.is_none_or(|want| have.is_some_and(|have| have.eq_ignore_ascii_case(want)))
}

fn alike(a: Option<&str>, b: Option<&str>) -> bool {
    match (a, b) {
        (None, None) => true,
        (Some(a), Some(b)) => a.eq_ignore_ascii_case(b),
        _ => false,
    }
}

impl Claim {
    pub fn covers(&self, ping: &Ping) -> bool {
        same(self.space.as_deref(), Some(&ping.space))
            && same(self.project.as_deref(), ping.project.as_deref())
    }

    pub fn scope(&self) -> String {
        match (&self.space, &self.project) {
            (None, None) => "everything".to_owned(),
            (Some(space), None) => format!("space {space}"),
            (None, Some(project)) => format!("project {project}"),
            (Some(space), Some(project)) => format!("project {project} in space {space}"),
        }
    }

    pub fn same_scope(&self, space: Option<&str>, project: Option<&str>) -> bool {
        alike(self.space.as_deref(), space) && alike(self.project.as_deref(), project)
    }

    fn narrow(&self) -> u8 {
        u8::from(self.space.is_some()) + 2 * u8::from(self.project.is_some())
    }

    pub fn held_by(&self, session: &str) -> bool {
        !self.gone && self.of(session)
    }

    fn of(&self, session: &str) -> bool {
        self.session.as_deref() == Some(session)
    }

    fn in_space(&self, space: &str) -> bool {
        alike(self.space.as_deref(), Some(space))
    }
}

pub fn route<'a>(claims: &'a [Claim], ping: &Ping) -> Option<&'a Claim> {
    claims
        .iter()
        .filter(|claim| claim.covers(ping))
        .max_by_key(|claim| claim.narrow())
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Ledger {
    #[serde(default)]
    pub born: i64,
    #[serde(default)]
    pub since: Option<String>,
    #[serde(default, deserialize_with = "by_card")]
    pub due: BTreeMap<String, String>,
    #[serde(default)]
    pub told: BTreeSet<i64>,
    #[serde(default)]
    pub heard_from: i64,
    #[serde(default, deserialize_with = "newest_by_card")]
    pub heard: BTreeMap<String, i64>,
}

pub fn card_id(key: &str) -> String {
    crate::wire::any_number(key).map_or_else(|| key.trim().to_owned(), |n| n.to_string())
}

fn by_card<'de, D, V>(d: D) -> Result<BTreeMap<String, V>, D::Error>
where
    D: serde::Deserializer<'de>,
    V: Deserialize<'de>,
{
    let keyed = BTreeMap::<String, V>::deserialize(d)?;
    Ok(keyed
        .into_iter()
        .map(|(key, value)| (card_id(&key), value))
        .collect())
}

fn newest_by_card<'de, D>(d: D) -> Result<BTreeMap<String, i64>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let mut heard = BTreeMap::new();
    for (key, at) in BTreeMap::<String, i64>::deserialize(d)? {
        let kept = heard.entry(card_id(&key)).or_insert(at);
        *kept = (*kept).max(at);
    }
    Ok(heard)
}

const REMEMBER: usize = 2_000;

impl Ledger {
    pub fn new(now: i64) -> Ledger {
        Ledger {
            born: now,
            ..Ledger::default()
        }
    }

    pub fn settle(&mut self, now: i64) {
        if self.heard_from == 0 {
            self.heard_from = now;
        }
    }

    pub fn trim(&mut self, now: i64) {
        while self.told.len() > REMEMBER {
            self.told.pop_first();
        }
        let horizon = horizon(self.heard_from, now);
        self.heard.retain(|_, mark| *mark > horizon);
    }
}

pub fn horizon(from: i64, now: i64) -> i64 {
    from.max(now - KEEP) * 1000 - 1
}

pub(crate) fn safe(part: &str) -> String {
    part.chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

#[cfg(unix)]
pub fn alive(pid: u32) -> bool {
    let Ok(pid) = libc::pid_t::try_from(pid) else {
        return false;
    };
    pid > 0
        && (unsafe { libc::kill(pid, 0) } == 0
            || std::io::Error::last_os_error().raw_os_error() == Some(libc::EPERM))
}

#[cfg(windows)]
pub fn alive(pid: u32) -> bool {
    use windows_sys::Win32::Foundation::{
        CloseHandle, ERROR_ACCESS_DENIED, GetLastError, STILL_ACTIVE,
    };
    use windows_sys::Win32::System::Threading::{
        GetExitCodeProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION,
    };
    if pid == 0 {
        return false;
    }
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if process.is_null() {
            return GetLastError() == ERROR_ACCESS_DENIED;
        }
        let mut code = 0u32;
        let read = GetExitCodeProcess(process, &mut code) != 0;
        CloseHandle(process);
        !read || code == STILL_ACTIVE as u32
    }
}

#[cfg(not(any(unix, windows)))]
pub fn alive(_pid: u32) -> bool {
    true
}

pub(crate) fn put(file: &Path, bytes: &[u8]) -> Result<(), String> {
    private_dir(file.parent().unwrap_or(Path::new(".")))?;
    write_private(file, bytes)
}

fn json(id: &str) -> String {
    format!("{id}.json")
}

fn born(id: &str) -> Option<i64> {
    id.split('-').next()?.parse().ok()
}

pub(crate) fn ids_in(dir: &Path) -> Vec<String> {
    let mut ids: Vec<String> = fs::read_dir(dir)
        .map(|entries| {
            entries
                .flatten()
                .filter_map(|entry| entry.file_name().into_string().ok())
                .filter_map(|name| name.strip_suffix(".json").map(str::to_owned))
                .collect()
        })
        .unwrap_or_default();
    ids.sort();
    ids
}

fn pings_in(dir: &Path) -> Vec<Ping> {
    ids_in(dir)
        .into_iter()
        .filter_map(|id| {
            let text = fs::read_to_string(dir.join(json(&id))).ok()?;
            let mut ping: Ping = serde_json::from_str(&text).ok()?;
            ping.id = id;
            Some(ping)
        })
        .collect()
}

fn subdirs(dir: &Path) -> Vec<PathBuf> {
    let mut found: Vec<PathBuf> = fs::read_dir(dir)
        .map(|entries| {
            entries
                .flatten()
                .filter(|entry| entry.file_type().is_ok_and(|t| t.is_dir()))
                .map(|entry| entry.path())
                .collect()
        })
        .unwrap_or_default();
    found.sort();
    found
}

pub struct Mailbox {
    root: PathBuf,
    most: usize,
}

impl Mailbox {
    pub fn here() -> Mailbox {
        Mailbox::at(base(Kind::State).join("p99").join("mailbox"))
    }

    pub fn at(root: PathBuf) -> Mailbox {
        Mailbox { root, most: MOST }
    }

    pub(crate) fn root(&self) -> &Path {
        &self.root
    }

    fn taken_dir(&self) -> PathBuf {
        self.root.join(TAKEN)
    }

    fn taken_by(&self, session: &str) -> PathBuf {
        self.taken_dir().join(safe(session))
    }

    pub fn claims(&self) -> Vec<Claim> {
        let Ok(text) = fs::read_to_string(self.root.join(CLAIM)) else {
            return Vec::new();
        };
        let claims = serde_json::from_str::<Vec<Claim>>(&text)
            .or_else(|_| serde_json::from_str::<Claim>(&text).map(|one| vec![one]))
            .unwrap_or_default();
        claims
            .into_iter()
            .filter(|claim| claim.session.is_some())
            .collect()
    }

    pub fn claimed(&self) -> bool {
        !self.claims().is_empty()
    }

    fn keep_claims(&self, claims: &[Claim]) -> Result<(), String> {
        let text = serde_json::to_string_pretty(claims).map_err(|e| e.to_string())?;
        put(&self.root.join(CLAIM), text.as_bytes())
    }

    pub fn set_claim(&self, claim: &Claim) -> Result<(), String> {
        let mut claims = self.claims();
        claims.retain(|held| !held.same_scope(claim.space.as_deref(), claim.project.as_deref()));
        claims.push(claim.clone());
        self.keep_claims(&claims)
    }

    pub fn claim_space(&self, space: &str, made: &[Claim]) -> Result<Vec<Claim>, String> {
        let mut claims = self.claims();
        claims
            .retain(|held| !(held.in_space(space) && (held.project.is_none() || held.from_space)));
        let made: Vec<Claim> = made
            .iter()
            .filter(|claim| {
                !claims
                    .iter()
                    .any(|held| held.same_scope(claim.space.as_deref(), claim.project.as_deref()))
            })
            .cloned()
            .collect();
        claims.extend(made.iter().cloned());
        self.keep_claims(&claims)?;
        Ok(made)
    }

    pub fn release(&self, keep: impl Fn(&Claim) -> bool) -> Result<Vec<Claim>, String> {
        let (kept, dropped): (Vec<Claim>, Vec<Claim>) =
            self.claims().into_iter().partition(|claim| keep(claim));
        if !dropped.is_empty() {
            self.keep_claims(&kept)?;
        }
        self.drop_doors(&dropped, &kept);
        Ok(dropped)
    }

    pub fn vacate(&self, live: impl Fn(&Claim, Option<&Door>) -> bool) -> Vec<Claim> {
        let mut claims = self.claims();
        let mut judged: BTreeMap<(Option<String>, Option<u32>), bool> = BTreeMap::new();
        let mut gone = Vec::new();
        for claim in claims.iter_mut().filter(|claim| !claim.gone) {
            let lives = *judged
                .entry((claim.session.clone(), claim.pid))
                .or_insert_with(|| {
                    let door = claim.session.as_deref().and_then(|s| self.door(s));
                    live(claim, door.as_ref())
                });
            if !lives {
                claim.gone = true;
                gone.push(claim.clone());
            }
        }
        if !gone.is_empty() && self.keep_claims(&claims).is_ok() {
            let live: Vec<Claim> = claims.into_iter().filter(|claim| !claim.gone).collect();
            self.drop_doors(&gone, &live);
        }
        gone
    }

    fn drop_doors(&self, dropped: &[Claim], kept: &[Claim]) {
        for session in dropped.iter().filter_map(|claim| claim.session.as_deref()) {
            if !kept.iter().any(|held| held.of(session)) {
                self.drop_door(session);
            }
        }
    }

    pub fn has_claim(&self, session: &str) -> bool {
        self.claims().iter().any(|claim| claim.of(session))
    }

    fn door_file(&self, session: &str) -> PathBuf {
        self.root.join(DOORS).join(json(&safe(session)))
    }

    pub fn set_door(&self, session: &str, door: &Door) -> Result<(), String> {
        let text = serde_json::to_string(door).map_err(|e| e.to_string())?;
        put(&self.door_file(session), text.as_bytes())
    }

    pub fn door(&self, session: &str) -> Option<Door> {
        let text = fs::read_to_string(self.door_file(session)).ok()?;
        serde_json::from_str(&text).ok()
    }

    pub fn drop_door(&self, session: &str) {
        let _ = fs::remove_file(self.door_file(session));
    }

    pub fn sessions(&self) -> Vec<String> {
        let mut found: Vec<String> = self
            .claims()
            .into_iter()
            .filter(|claim| !claim.gone)
            .filter_map(|claim| claim.session)
            .collect();
        found.sort();
        found.dedup();
        found
    }

    pub fn put_back(&self, session: &str, ids: &[String]) {
        let dir = self.taken_by(session);
        for id in ids {
            let name = json(id.trim_end_matches(".json"));
            let _ = fs::rename(dir.join(&name), self.root.join(&name));
        }
        tidy(&dir);
    }

    fn join(&self, claims: &mut Vec<Claim>, pings: &[&Ping]) {
        let mut joined = false;
        for ping in pings {
            let Some(project) = ping.project.as_deref() else {
                continue;
            };
            let Some(space) = route(claims, ping)
                .filter(|claim| claim.space.is_some() && claim.project.is_none())
                .cloned()
            else {
                continue;
            };
            claims.push(Claim {
                project: Some(project.to_owned()),
                from_space: true,
                ..space
            });
            joined = true;
        }
        if joined {
            let _ = self.keep_claims(claims);
        }
    }

    pub fn post(&self, pings: &[&Ping], now: i64) -> Result<Vec<String>, String> {
        if pings.is_empty() {
            return Ok(Vec::new());
        }
        let mut claims = self.claims();
        self.join(&mut claims, pings);
        let mut wrote = Vec::new();
        for ping in pings {
            let stem = [
                format!("{now:010}"),
                safe(&ping.space),
                safe(&ping.key),
                safe(&ping.kind),
            ]
            .into_iter()
            .filter(|part| !part.is_empty())
            .collect::<Vec<_>>()
            .join("-");
            let id = std::iter::once(stem.clone())
                .chain((2..).map(|n| format!("{stem}-{n}")))
                .find(|id| !self.root.join(json(id)).exists())
                .unwrap_or_default();
            let kept = Ping {
                id: String::new(),
                at: crate::card::iso(now),
                ..(*ping).clone()
            };
            let text = serde_json::to_string_pretty(&kept).map_err(|e| e.to_string())?;
            put(&self.root.join(json(&id)), text.as_bytes())?;
            wrote.push(id);
        }
        self.drop_old(now);
        Ok(wrote)
    }

    pub fn waiting(&self) -> Vec<Ping> {
        pings_in(&self.root)
    }

    pub fn waiting_count(&self) -> usize {
        ids_in(&self.root).len()
    }

    pub fn taken_count(&self) -> usize {
        subdirs(&self.taken_dir())
            .iter()
            .map(|dir| ids_in(dir).len())
            .sum()
    }

    pub fn holds(&self, session: &str) -> bool {
        self.claims().iter().any(|claim| claim.held_by(session))
    }

    pub fn take(&self, session: &str, pid: Option<u32>) -> Result<Vec<Ping>, String> {
        self.take_where(session, pid, |_| true)
    }

    pub fn take_where(
        &self,
        session: &str,
        pid: Option<u32>,
        wanted: impl Fn(&Ping) -> bool,
    ) -> Result<Vec<Ping>, String> {
        let mut claims = self.claims();
        let mut moved = false;
        for claim in claims.iter_mut().filter(|claim| claim.of(session)) {
            moved |= claim.gone || (pid.is_some() && claim.pid != pid);
            claim.pid = pid.or(claim.pid);
            claim.gone = false;
        }
        if !claims.iter().any(|claim| claim.held_by(session)) {
            return Ok(Vec::new());
        }
        if moved {
            let _ = self.keep_claims(&claims);
        }
        self.give_back(alive);
        let wanted: Vec<Ping> = self
            .waiting()
            .into_iter()
            .filter(|ping| route(&claims, ping).is_some_and(|claim| claim.held_by(session)))
            .filter(|ping| wanted(ping))
            .collect();
        if wanted.is_empty() {
            return Ok(Vec::new());
        }
        let dir = self.taken_by(session);
        private_dir(&dir)?;
        if let Some(pid) = pid.map(|pid| pid.to_string())
            && fs::read_to_string(dir.join(PID)).ok().as_deref() != Some(pid.as_str())
        {
            let _ = write_private(&dir.join(PID), pid.as_bytes());
        }
        Ok(wanted
            .into_iter()
            .filter(|ping| {
                let name = json(&ping.id);
                fs::rename(self.root.join(&name), dir.join(&name)).is_ok()
            })
            .collect())
    }

    pub fn exists(&self) -> bool {
        self.root.is_dir()
    }

    pub fn watch(&self) -> Watch {
        Watch::on(&self.root)
    }

    fn ledger_file(&self, space: &str) -> PathBuf {
        self.root.join(SEEN).join(json(&safe(space)))
    }

    pub fn ledger(&self, space: &str) -> Option<Ledger> {
        let text = fs::read_to_string(self.ledger_file(space)).ok()?;
        serde_json::from_str(&text).ok()
    }

    pub fn keep_ledger(&self, space: &str, ledger: &Ledger, now: i64) -> Result<(), String> {
        let mut ledger = ledger.clone();
        ledger.trim(now);
        let text = serde_json::to_string(&ledger).map_err(|e| e.to_string())?;
        put(&self.ledger_file(space), text.as_bytes())
    }

    fn given_back(&self, id: &str, session: Option<&str>) -> bool {
        let wanted = session.map(safe);
        fs::read_to_string(self.root.join(json(id)))
            .ok()
            .and_then(|text| serde_json::from_str::<Ping>(&text).ok())
            .and_then(|ping| ping.taken_by)
            .is_some_and(|by| wanted.is_none_or(|want| by == want))
    }

    pub fn ack(&self, session: Option<&str>, ids: &[String]) -> Result<usize, String> {
        let dirs = match session {
            Some(session) => vec![self.taken_by(session)],
            None => subdirs(&self.taken_dir()),
        };
        let mut files = Vec::new();
        let mut unknown = Vec::new();
        for id in ids {
            let id = id.trim_end_matches(".json");
            let name = json(id);
            let found = dirs
                .iter()
                .map(|dir| dir.join(&name))
                .find(|f| f.is_file())
                .or_else(|| self.given_back(id, session).then(|| self.root.join(&name)));
            match found {
                Some(file) => files.push(file),
                None => unknown.push(id),
            }
        }
        if !unknown.is_empty() {
            return Err(format!("no taken ping named {}", unknown.join(", ")));
        }
        for file in &files {
            fs::remove_file(file).map_err(|e| format!("{}: {e}", file.display()))?;
        }
        for dir in &dirs {
            tidy(dir);
        }
        Ok(files.len())
    }

    pub fn ack_all(&self, session: &str) -> Result<usize, String> {
        let mut ids = ids_in(&self.taken_by(session));
        ids.extend(
            ids_in(&self.root)
                .into_iter()
                .filter(|id| self.given_back(id, Some(session))),
        );
        self.ack(Some(session), &ids)
    }

    pub fn give_back(&self, alive: impl Fn(u32) -> bool) -> usize {
        let held: Vec<(String, Option<u32>)> = self
            .claims()
            .into_iter()
            .filter(|claim| !claim.gone)
            .filter_map(|claim| Some((safe(claim.session.as_deref()?), claim.pid)))
            .collect();
        let mut back = 0;
        for dir in subdirs(&self.taken_dir()) {
            let pid = fs::read_to_string(dir.join(PID))
                .ok()
                .and_then(|text| text.trim().parse::<u32>().ok());
            let Some(name) = dir.file_name().and_then(|name| name.to_str()) else {
                continue;
            };
            let claimed = held.iter().any(|(session, _)| session == name);
            if claimed && pid.is_none_or(&alive) {
                continue;
            }
            let same_process = held
                .iter()
                .find(|(_, by)| !claimed && pid.is_some() && *by == pid);
            let by = Some(same_process.map_or(name, |(session, _)| session).to_owned());
            for ping in pings_in(&dir) {
                let name = json(&ping.id);
                let stamped = Ping {
                    id: String::new(),
                    taken_by: by.clone(),
                    ..ping
                };
                let moved = serde_json::to_string(&stamped).ok().is_some_and(|text| {
                    write_private(&self.root.join(&name), text.as_bytes()).is_ok()
                });
                if moved && fs::remove_file(dir.join(&name)).is_ok() {
                    back += 1;
                }
            }
            tidy(&dir);
        }
        back
    }

    pub fn drop_old(&self, now: i64) {
        let mut dirs = vec![self.root.clone()];
        dirs.extend(subdirs(&self.taken_dir()));
        let mut kept: Vec<(String, PathBuf)> = Vec::new();
        for dir in dirs {
            for id in ids_in(&dir) {
                if born(&id).is_some_and(|at| now - at > KEEP) {
                    let _ = fs::remove_file(dir.join(json(&id)));
                } else {
                    kept.push((id, dir.clone()));
                }
            }
        }
        kept.sort();
        let over = kept.len().saturating_sub(self.most);
        for (id, dir) in kept.into_iter().take(over) {
            let _ = fs::remove_file(dir.join(json(&id)));
        }
    }

    pub fn delivered(&self, session: &str, pings: &[Ping], now: i64) {
        let agent = self
            .claims()
            .into_iter()
            .find(|claim| claim.of(session))
            .and_then(|claim| claim.agent);
        for ping in pings {
            self.note(&LogEntry::of_ping(ping, agent.clone(), now));
        }
        self.want_working(pings);
    }

    pub fn want_working(&self, pings: &[Ping]) {
        let dir = self.root.join(WORKING);
        for ping in pings
            .iter()
            .filter(|p| !p.key.is_empty() && !p.space.is_empty() && p.kind != "test")
        {
            let name = json(&format!("{}-{}", safe(&ping.space), safe(&ping.key)));
            let text = serde_json::json!({ "space": ping.space, "key": ping.key }).to_string();
            let _ = put(&dir.join(name), text.as_bytes());
        }
    }

    pub fn take_working(&self) -> Vec<(String, String)> {
        let dir = self.root.join(WORKING);
        let mut out = Vec::new();
        for id in ids_in(&dir) {
            let file = dir.join(json(&id));
            let read = fs::read_to_string(&file)
                .ok()
                .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok());
            let _ = fs::remove_file(&file);
            if let Some(value) = read
                && let (Some(space), Some(key)) = (value["space"].as_str(), value["key"].as_str())
            {
                out.push((space.to_owned(), key.to_owned()));
            }
        }
        out
    }

    pub fn backlog(&self) -> Vec<Ping> {
        let claims: Vec<Claim> = self.claims().into_iter().filter(|c| !c.gone).collect();
        self.waiting()
            .into_iter()
            .filter(|ping| route(&claims, ping).is_none())
            .collect()
    }

    pub fn note(&self, entry: &LogEntry) {
        let Ok(mut line) = serde_json::to_string(entry) else {
            return;
        };
        line.push('\n');
        let file = self.root.join(LOG);
        if private_dir(&self.root).is_err() {
            return;
        }
        let mut options = fs::OpenOptions::new();
        options.create(true).append(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        if let Ok(mut out) = options.open(&file) {
            use std::io::Write;
            let _ = out.write_all(line.as_bytes());
        }
    }

    pub fn asked_by(&self, space: &str, key: &str) -> Option<String> {
        self.log(0)
            .into_iter()
            .rev()
            .find(|e| e.what == "asked" && e.space == space && crate::local::same_card(&e.key, key))
            .and_then(|e| e.agent)
    }

    pub fn log(&self, since: i64) -> Vec<LogEntry> {
        let Ok(text) = fs::read_to_string(self.root.join(LOG)) else {
            return Vec::new();
        };
        let all: Vec<LogEntry> = text
            .lines()
            .filter_map(|line| serde_json::from_str(line).ok())
            .collect();
        let floor = crate::client::now() - LOG_KEEP;
        let old = all
            .iter()
            .filter(|e| crate::card::rfc3339(&e.at).is_some_and(|at| at < floor))
            .count();
        if old > 0 {
            let kept: String = all[old..]
                .iter()
                .filter_map(|e| serde_json::to_string(e).ok())
                .map(|line| line + "\n")
                .collect();
            let _ = write_private(&self.root.join(LOG), kept.as_bytes());
        }
        all.into_iter()
            .skip(old)
            .filter(|e| crate::card::rfc3339(&e.at).is_some_and(|at| at >= since))
            .collect()
    }
}

#[cfg(target_os = "linux")]
pub struct Watch(libc::c_int);

#[cfg(target_os = "linux")]
impl Watch {
    pub(crate) fn on(dir: &Path) -> Watch {
        use std::os::unix::ffi::OsStrExt;
        let fd = unsafe { libc::inotify_init1(libc::IN_CLOEXEC | libc::IN_NONBLOCK) };
        if fd >= 0
            && let Ok(path) = std::ffi::CString::new(dir.as_os_str().as_bytes())
        {
            let mask = libc::IN_MOVED_TO | libc::IN_CLOSE_WRITE | libc::IN_CREATE;
            unsafe { libc::inotify_add_watch(fd, path.as_ptr(), mask) };
        }
        Watch(fd)
    }

    pub fn also(&self, dir: &Path) {
        use std::os::unix::ffi::OsStrExt;
        if self.0 >= 0
            && let Ok(path) = std::ffi::CString::new(dir.as_os_str().as_bytes())
        {
            let mask = libc::IN_MOVED_TO | libc::IN_CLOSE_WRITE | libc::IN_CREATE;
            unsafe { libc::inotify_add_watch(self.0, path.as_ptr(), mask) };
        }
    }

    pub fn wait(&self, most: Duration) {
        if self.0 < 0 {
            std::thread::sleep(STEP);
            return;
        }
        let mut poll = libc::pollfd {
            fd: self.0,
            events: libc::POLLIN,
            revents: 0,
        };
        let millis = libc::c_int::try_from(most.as_millis()).unwrap_or(libc::c_int::MAX);
        unsafe { libc::poll(&mut poll, 1, millis) };
        let mut drained = [0u8; 4096];
        while unsafe { libc::read(self.0, drained.as_mut_ptr().cast(), drained.len()) } > 0 {}
    }
}

#[cfg(target_os = "linux")]
impl Drop for Watch {
    fn drop(&mut self) {
        if self.0 >= 0 {
            unsafe { libc::close(self.0) };
        }
    }
}

#[cfg(not(target_os = "linux"))]
pub struct Watch;

#[cfg(not(target_os = "linux"))]
impl Watch {
    pub(crate) fn on(_dir: &Path) -> Watch {
        Watch
    }

    pub fn also(&self, _dir: &Path) {}

    pub fn wait(&self, most: Duration) {
        std::thread::sleep(most.min(STEP));
    }
}

const STEP: Duration = Duration::from_secs(1);

fn tidy(dir: &Path) {
    if ids_in(dir).is_empty() {
        let _ = fs::remove_file(dir.join(PID));
        let _ = fs::remove_dir(dir);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ping(space: &str, key: &str) -> Ping {
        Ping {
            space: space.to_owned(),
            project: Some("Shop".to_owned()),
            key: key.to_owned(),
            kind: "mention".to_owned(),
            line: format!("Grace Hopper mentioned you on {key}"),
            ..Ping::default()
        }
    }

    #[test]
    fn a_ping_waits_with_no_reader_for_fourteen_days_and_the_last_five_hundred() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join(format!("p99-mailbox-keep-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let mailbox = Mailbox {
            root: root.clone(),
            most: 25,
        };
        assert_eq!(Mailbox::at(root.clone()).most, 500);
        assert_eq!(
            mailbox
                .post(&[&ping("acme", "BUG-1"), &ping("acme", "BUG-1")], 1_000)
                .unwrap(),
            [
                "0000001000-acme-BUG-1-mention",
                "0000001000-acme-BUG-1-mention-2"
            ],
            "no session claims yet, and the pings wait for one"
        );
        let kept = mailbox.waiting();
        assert_eq!(kept[0].id, "0000001000-acme-BUG-1-mention");
        assert_eq!(kept[0].at, crate::card::iso(1_000));
        mailbox
            .post(&[&ping("acme", "BUG-2")], 1_000 + KEEP + 1)
            .unwrap();
        let left: Vec<String> = mailbox.waiting().into_iter().map(|p| p.key).collect();
        assert_eq!(left, ["BUG-2"]);
        mailbox
            .keep_ledger(
                "acme",
                &Ledger {
                    born: 7,
                    told: (0..2_500).collect(),
                    ..Ledger::default()
                },
                1_000,
            )
            .unwrap();
        let kept = mailbox.ledger("acme").unwrap();
        assert_eq!((kept.born, kept.told.len()), (7, REMEMBER));
        assert_eq!(kept.told.first(), Some(&500));
        assert_eq!(mailbox.waiting().len(), 1, "the ledger is no ping");
        let many: Vec<Ping> = (0..mailbox.most + 20)
            .map(|n| ping("acme", &format!("BUG-{}", n + 10)))
            .collect();
        let refs: Vec<&Ping> = many.iter().collect();
        mailbox.post(&refs, 2_000 + KEEP).unwrap();
        let left = mailbox.waiting();
        assert_eq!(left.len(), mailbox.most);
        assert!(left.iter().all(|p| p.key != "BUG-2"), "the oldest go first");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn a_scoped_claim_covers_its_space_and_project_only() {
        let claim = Claim {
            session: Some("s".to_owned()),
            space: Some("acme".to_owned()),
            project: Some("shop".to_owned()),
            ..Claim::default()
        };
        assert!(claim.covers(&ping("acme", "A-1")));
        assert!(!claim.covers(&ping("initech", "A-1")));
        let mut other = ping("acme", "A-1");
        other.project = None;
        assert!(!claim.covers(&other));
        assert_eq!(claim.scope(), "project shop in space acme");
    }

    #[test]
    fn a_ping_goes_to_the_narrowest_claim_that_covers_it() {
        let claim = |session: &str, space: Option<&str>, project: Option<&str>| Claim {
            session: Some(session.to_owned()),
            space: space.map(str::to_owned),
            project: project.map(str::to_owned),
            ..Claim::default()
        };
        let claims = [
            claim("all", None, None),
            claim("initech", Some("initech"), None),
            claim("payroll", Some("INITECH"), Some("payroll")),
        ];
        let to = |space: &str, project: &str| {
            let mut ping = ping(space, "A-1");
            ping.project = Some(project.to_owned());
            route(&claims, &ping).and_then(|claim| claim.session.clone())
        };
        assert_eq!(to("initech", "Payroll").as_deref(), Some("payroll"));
        assert_eq!(to("initech", "Storefront").as_deref(), Some("initech"));
        assert_eq!(to("acme", "Shop").as_deref(), Some("all"));
        assert_eq!(route(&claims[1..], &ping("acme", "A-1")), None);
    }
}
