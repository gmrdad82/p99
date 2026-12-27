use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use base64::Engine;
use serde_json::{Value, json};

use crate::cli::{Global, client_for};
use crate::client::Client;
use crate::config::Config;
use crate::import::{LANES, Scope, UNKNOWN, UNKNOWN_NAME};
use crate::wire::{ATTACHMENT_LIMIT, content_type, out, previews};

const PAGE: usize = 100;
const TRIES: u32 = 8;
const WORKERS: usize = 4;
const FILES_PER_CARD: usize = 30;
const BODY_CHARS: usize = 20000;
const TITLE_CHARS: usize = 200;
const JSON_LIMIT: u64 = 256 << 20;
const PROBE_RECORDS: usize = 200;
const SHOWN: usize = 20;

#[derive(Debug, clap::Args)]
pub struct JiraArgs {
    #[arg(
        long,
        value_name = "url",
        help = "the Jira Cloud site, such as https://example.atlassian.net"
    )]
    pub site: String,
    #[arg(
        long,
        value_name = "query",
        help = "the issues to bring over, as a Jira search (JQL), such as 'project = SHOP'"
    )]
    pub jql: String,
    #[arg(
        long,
        value_name = "dir",
        default_value = "jira-cache",
        help = "where the issues, comments, history and files are kept; a second run fetches only what changed"
    )]
    pub cache: PathBuf,
    #[arg(long, value_name = "name", help = "the project the cards go to")]
    pub project: Option<String>,
    #[arg(
        long,
        value_name = "jira=email",
        help = "a Jira accountId or e-mail and the P99 e-mail it becomes; repeat it for each person"
    )]
    pub person: Vec<String>,
    #[arg(
        long,
        value_name = "email",
        default_value = UNKNOWN,
        help = "the e-mail everyone not named with --person becomes, shown as John Doe"
    )]
    pub others: String,
    #[arg(
        long = "title-prefix",
        value_name = "component=prefix",
        help = "put this before the title of a card in that Jira component, such as 'API=[shop-api] '; repeat it"
    )]
    pub title_prefix: Vec<String>,
    #[arg(
        long,
        value_name = "status=lane",
        help = "put the cards in this Jira status in this lane (`new`, `planned`, `in-progress`, `validating`, `releasing` or `done`); repeat it"
    )]
    pub lane: Vec<String>,
    #[arg(
        long,
        value_name = "n",
        help = "add this to a Jira number that a card in the space already holds; only those move"
    )]
    pub offset: Option<i64>,
    #[arg(
        long,
        conflicts_with_all = ["project", "dry_run"],
        help = "fetch into the cache and import nothing"
    )]
    pub download_only: bool,
    #[arg(
        long,
        help = "fetch into the cache, show the plan and what the Worker would do, and write nothing to P99"
    )]
    pub dry_run: bool,
}

pub fn run(config: &Config, global: &Global, args: &JiraArgs) -> Result<(), String> {
    let site = site_of(&args.site)?;
    let email = std::env::var("JIRA_EMAIL").unwrap_or_default();
    let token = std::env::var("JIRA_TOKEN").unwrap_or_default();
    if email.trim().is_empty() || token.trim().is_empty() {
        return Err("set JIRA_EMAIL and JIRA_TOKEN: your Atlassian e-mail and an API token from id.atlassian.com, Security, API tokens".to_owned());
    }
    let people = People::parse(&args.person, &args.others)?;
    let prefixes = pairs(&args.title_prefix, "--title-prefix", "component=prefix")?;
    let lanes = lane_map(&args.lane)?;
    let scope = Scope::of(args.project.as_deref());
    if scope.is_none() && !args.download_only {
        return Err(
            "say where the cards go: --project <name>, or fetch only with --download-only"
                .to_owned(),
        );
    }
    let jira = Jira::new(&site, email.trim(), token.trim());
    std::fs::create_dir_all(&args.cache).map_err(|e| format!("{}: {e}", args.cache.display()))?;
    let cache =
        std::fs::canonicalize(&args.cache).map_err(|e| format!("{}: {e}", args.cache.display()))?;
    let found = jira.search(&args.jql)?;
    eprintln!("jira: {} issues match", found.len());
    let fetched = fetch_all(&jira, &cache, &found);
    let totals = json!({
        "issues": found.len(),
        "fetched": fetched.fetched,
        "unchanged": fetched.skipped,
        "files": fetched.files,
        "bytes": fetched.bytes,
        "failed": fetched.failed.iter().map(|(k, _)| k).collect::<Vec<_>>(),
    });
    eprintln!(
        "jira: {} fetched, {} unchanged, {} files ({} bytes) downloaded",
        fetched.fetched, fetched.skipped, fetched.files, fetched.bytes
    );
    if !fetched.failed.is_empty() {
        for (key, why) in &fetched.failed {
            eprintln!("jira: {key}: {why}");
        }
        return Err(format!(
            "{} issues couldn't be fetched; run it again to fetch the rest",
            fetched.failed.len()
        ));
    }
    let Some(scope) = scope else {
        if global.json {
            crate::cli::print_json(&totals)?;
        } else {
            out!("{}: {} issues in the cache", cache.display(), found.len());
        }
        return Ok(());
    };
    let rules = Rules {
        site: site.clone(),
        people,
        prefixes,
        lanes,
        cache: cache.clone(),
    };
    let mut cards = Vec::new();
    for (key, project, _) in &found {
        let issue = read_issue(&cache, project, key)?;
        cards.push(convert(&issue, &rules)?);
    }
    twins(&cards)?;
    let (client, account) = client_for(config, global)?;
    let keys_file = cache.join(format!("p99-keys-{}.json", file_safe(&account)));
    let known = read_keys(&keys_file);
    for card in &mut cards {
        if let Some(number) = known.get(&card.jira) {
            card.number = *number;
        }
    }
    let fresh: Vec<usize> = (0..cards.len())
        .filter(|i| !known.contains_key(&cards[*i].jira))
        .collect();
    let taken = probe(&client, &scope, &cards, &fresh)?;
    let moves = renumber(&mut cards, &taken, args.offset)?;
    if args.offset.is_some() && !moves.is_empty() {
        let moved: Vec<usize> = moves.iter().map(|m| m.index).collect();
        let still = probe(&client, &scope, &cards, &moved)?;
        if let Some(n) = still.iter().next() {
            return Err(format!(
                "--offset {}: number {n} is taken as well; pick a larger offset",
                args.offset.unwrap_or(0)
            ));
        }
    }
    let plan = plan_of(&cards, &moves, args.offset, found.len());
    if !global.json {
        print_plan(&plan);
    }
    if args.offset.is_none() && !moves.is_empty() && !args.dry_run {
        return Err(format!(
            "{} Jira numbers are already held by cards in this space; pass --offset <n> to move them (--dry-run lists them)",
            moves.len()
        ));
    }
    write_bundle(&cache, &cards)?;
    if !args.dry_run {
        write_keys(&keys_file, &cards)?;
    }
    crate::import::send(
        &client,
        &cache,
        &scope,
        args.dry_run,
        global.json,
        Some(plan),
    )
}

fn site_of(raw: &str) -> Result<String, String> {
    let site = raw.trim().trim_end_matches('/');
    let local = ["http://127.0.0.1:", "http://localhost:"]
        .iter()
        .any(|p| site.starts_with(p));
    if !(site.starts_with("https://") || local) || site.len() < 10 {
        return Err("--site must be the https:// address of the Jira site".to_owned());
    }
    Ok(site.to_owned())
}

fn file_safe(name: &str) -> String {
    name.chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

fn pairs(raw: &[String], flag: &str, shape: &str) -> Result<Vec<(String, String)>, String> {
    raw.iter()
        .map(|r| match r.split_once('=') {
            Some((a, b)) if !a.trim().is_empty() => Ok((a.trim().to_owned(), b.to_owned())),
            _ => Err(format!("{flag} takes {shape}, not {r}")),
        })
        .collect()
}

pub fn lane_map(raw: &[String]) -> Result<HashMap<String, &'static str>, String> {
    let mut map = HashMap::new();
    for (status, lane) in pairs(raw, "--lane", "status=lane")? {
        let word = lane.trim().to_ascii_lowercase().replace(' ', "-");
        let Some(lane) = LANES.iter().find(|l| **l == word) else {
            return Err(format!(
                "--lane {status}={lane}: the lane must be one of {}",
                LANES.join(", ")
            ));
        };
        map.insert(status.to_lowercase(), *lane);
    }
    Ok(map)
}

pub fn lane_of(
    status: &str,
    category: &str,
    overrides: &HashMap<String, &'static str>,
) -> &'static str {
    if let Some(lane) = overrides.get(&status.trim().to_lowercase()) {
        return lane;
    }
    match category {
        "indeterminate" => "in-progress",
        "done" => "done",
        _ => "new",
    }
}

pub fn resolution_of(status: &str, resolution: &str) -> &'static str {
    let said = format!("{} {}", status, resolution).to_lowercase();
    if said.contains("duplicate") {
        "duplicate"
    } else if [
        "won't",
        "wont",
        "won’t",
        "cannot",
        "can't",
        "declined",
        "rejected",
        "cancel",
        "not a bug",
        "incomplete",
        "obsolete",
        "icebox",
    ]
    .iter()
    .any(|w| said.contains(w))
    {
        "abandoned"
    } else {
        "fixed"
    }
}

pub fn kind_of(issue_type: &str) -> &'static str {
    match issue_type.trim().to_lowercase().as_str() {
        "bug" | "defect" => "bug",
        "story" | "new feature" | "feature" | "user story" => "feature",
        "improvement" | "enhancement" => "improvement",
        _ => "task",
    }
}

#[derive(Debug, Clone)]
pub struct People {
    map: HashMap<String, String>,
    others: String,
}

impl People {
    pub fn parse(raw: &[String], others: &str) -> Result<People, String> {
        let mut map = HashMap::new();
        for (who, email) in pairs(raw, "--person", "<accountId or e-mail>=<email>")? {
            let email = email.trim().to_lowercase();
            if !looks_like_email(&email) {
                return Err(format!(
                    "--person {who}={email}: the P99 side must be an e-mail"
                ));
            }
            map.insert(who.to_lowercase(), email);
        }
        let others = others.trim().to_lowercase();
        if !looks_like_email(&others) {
            return Err(format!("--others {others}: must be an e-mail"));
        }
        Ok(People { map, others })
    }

    fn mapped(&self, user: &Value) -> Option<&String> {
        ["accountId", "emailAddress"]
            .iter()
            .filter_map(|f| user[*f].as_str())
            .find_map(|id| self.map.get(&id.to_lowercase()))
    }

    pub fn who(&self, user: &Value) -> (String, String) {
        match self.mapped(user) {
            Some(email) => {
                let name = user["displayName"].as_str().unwrap_or(email).trim();
                let name: String = name.chars().take(200).collect();
                (
                    email.clone(),
                    if name.is_empty() { email.clone() } else { name },
                )
            }
            None => (self.others.clone(), UNKNOWN_NAME.to_owned()),
        }
    }

    pub fn mention(&self, id: &str, text: &str) -> String {
        match self.map.get(&id.to_lowercase()) {
            Some(_) => {
                let name = text.trim().trim_start_matches('@');
                format!("@{name}")
            }
            None => format!("@{UNKNOWN_NAME}"),
        }
    }
}

fn looks_like_email(value: &str) -> bool {
    value
        .split_once('@')
        .is_some_and(|(a, b)| !a.is_empty() && b.contains('.') && !b.contains('@'))
        && !value.chars().any(char::is_whitespace)
}

struct Jira {
    site: String,
    auth: String,
    agent: ureq::Agent,
}

enum Got {
    Json(Value),
    Saved(u64),
}

impl Jira {
    fn new(site: &str, email: &str, token: &str) -> Jira {
        let basic = base64::engine::general_purpose::STANDARD.encode(format!("{email}:{token}"));
        let agent = p99::client::agent(Duration::from_secs(300));
        Jira {
            site: site.to_owned(),
            auth: format!("Basic {basic}"),
            agent,
        }
    }

    fn url(&self, path: &str) -> String {
        if path.starts_with("http") {
            path.to_owned()
        } else {
            format!("{}{path}", self.site)
        }
    }

    fn call(
        &self,
        method: &str,
        path: &str,
        body: Option<&Value>,
        save: Option<&Path>,
    ) -> Result<Got, String> {
        let url = self.url(path);
        let shown = path.split('?').next().unwrap_or(path).to_owned();
        let mut last = String::new();
        for attempt in 0..TRIES {
            let sent = match (method, body) {
                ("POST", Some(b)) => self
                    .agent
                    .post(&url)
                    .header("Authorization", &self.auth)
                    .header("Accept", "application/json")
                    .send_json(b),
                _ => self
                    .agent
                    .get(&url)
                    .header("Authorization", &self.auth)
                    .header(
                        "Accept",
                        if save.is_some() {
                            "*/*"
                        } else {
                            "application/json"
                        },
                    )
                    .call(),
            };
            let mut answer = match sent {
                Ok(a) => a,
                Err(e) => {
                    last = format!("Jira {shown}: {e}");
                    wait(attempt, None);
                    continue;
                }
            };
            let status = answer.status().as_u16();
            if status == 429 || status >= 500 {
                let after = answer
                    .headers()
                    .get("retry-after")
                    .and_then(|v| v.to_str().ok())
                    .and_then(|v| v.trim().parse::<u64>().ok());
                last = format!("Jira {shown}: HTTP {status}");
                wait(attempt, after);
                continue;
            }
            if !(200..300).contains(&status) {
                let said: Value = answer.body_mut().read_json().unwrap_or(Value::Null);
                let message = said["errorMessages"]
                    .as_array()
                    .and_then(|m| m.first())
                    .and_then(Value::as_str)
                    .or_else(|| said["message"].as_str())
                    .unwrap_or("");
                let hint = if status == 401 {
                    "; check JIRA_EMAIL and JIRA_TOKEN"
                } else {
                    ""
                };
                return Err(format!(
                    "Jira {shown}: HTTP {status} {}{hint}",
                    crate::wire::clean(message)
                ));
            }
            if let Some(path) = save {
                let part = path.with_extension("part");
                let result = (|| -> std::io::Result<u64> {
                    let mut file = std::fs::File::create(&part)?;
                    let mut reader = answer.body_mut().with_config().limit(u64::MAX).reader();
                    let n = std::io::copy(&mut reader, &mut file)?;
                    file.flush()?;
                    Ok(n)
                })();
                match result {
                    Ok(n) => {
                        std::fs::rename(&part, path)
                            .map_err(|e| format!("{}: {e}", path.display()))?;
                        return Ok(Got::Saved(n));
                    }
                    Err(e) => {
                        let _ = std::fs::remove_file(&part);
                        last = format!("Jira {shown}: {e}");
                        wait(attempt, None);
                        continue;
                    }
                }
            }
            let bytes = answer
                .body_mut()
                .with_config()
                .limit(JSON_LIMIT)
                .read_to_vec()
                .map_err(|e| format!("Jira {shown}: {e}"))?;
            return serde_json::from_slice(&bytes)
                .map(Got::Json)
                .map_err(|e| format!("Jira {shown}: the answer isn't JSON: {e}"));
        }
        Err(last)
    }

    fn get(&self, path: &str) -> Result<Value, String> {
        match self.call("GET", path, None, None)? {
            Got::Json(v) => Ok(v),
            Got::Saved(_) => Err("unexpected download".to_owned()),
        }
    }

    fn search(&self, jql: &str) -> Result<Vec<(String, String, String)>, String> {
        let mut found = Vec::new();
        let mut token: Option<String> = None;
        loop {
            let mut body =
                json!({"jql": jql, "maxResults": PAGE, "fields": ["updated", "project"]});
            if let Some(t) = &token {
                body["nextPageToken"] = json!(t);
            }
            let page = match self.call("POST", "/rest/api/3/search/jql", Some(&body), None)? {
                Got::Json(v) => v,
                Got::Saved(_) => return Err("unexpected download".to_owned()),
            };
            for issue in page["issues"].as_array().into_iter().flatten() {
                let key = issue["key"].as_str().unwrap_or_default().to_owned();
                let project = issue["fields"]["project"]["key"]
                    .as_str()
                    .map(str::to_owned)
                    .unwrap_or_else(|| key.split('-').next().unwrap_or_default().to_owned());
                let updated = issue["fields"]["updated"]
                    .as_str()
                    .unwrap_or_default()
                    .to_owned();
                if !key.is_empty() && is_folder(&project) && is_folder(&key) {
                    found.push((key, project, updated));
                }
            }
            match page["nextPageToken"].as_str() {
                Some(t) if page["isLast"] != json!(true) => token = Some(t.to_owned()),
                _ => return Ok(found),
            }
        }
    }

    fn download(&self, url: &str, path: &Path) -> Result<u64, String> {
        match self.call("GET", url, None, Some(path))? {
            Got::Saved(n) => Ok(n),
            Got::Json(_) => Err("unexpected answer".to_owned()),
        }
    }
}

fn wait(attempt: u32, after: Option<u64>) {
    let seconds = after.unwrap_or_else(|| 1u64 << attempt.min(6)).min(120);
    std::thread::sleep(Duration::from_secs(seconds));
}

fn is_folder(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 64
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn issue_dir(cache: &Path, project: &str, key: &str) -> PathBuf {
    cache.join(project).join(key)
}

pub fn file_name(att: &Value) -> String {
    let id = att["id"].as_str().unwrap_or("0");
    let raw = att["filename"].as_str().unwrap_or("file");
    let clean: String = raw
        .chars()
        .map(|c| {
            if c == '/' || c == '\\' || c.is_control() {
                '_'
            } else {
                c
            }
        })
        .collect();
    let clean = clean.trim().to_owned();
    let clean = if clean.is_empty() || clean == "." || clean == ".." {
        "file".to_owned()
    } else {
        clean
    };
    let short: String = if clean.len() > 150 {
        match clean.rsplit_once('.') {
            Some((stem, ext)) if ext.len() <= 12 => {
                format!("{}.{ext}", stem.chars().take(100).collect::<String>())
            }
            _ => clean.chars().take(120).collect(),
        }
    } else {
        clean
    };
    format!("{id}_{short}")
}

fn read_issue(cache: &Path, project: &str, key: &str) -> Result<Value, String> {
    let path = issue_dir(cache, project, key).join("issue.json");
    let text = std::fs::read_to_string(&path).map_err(|e| format!("{}: {e}", path.display()))?;
    serde_json::from_str(&text).map_err(|e| format!("{}: {e}", path.display()))
}

fn complete(dir: &Path, updated: &str) -> bool {
    let Ok(text) = std::fs::read_to_string(dir.join("issue.json")) else {
        return false;
    };
    let Ok(issue) = serde_json::from_str::<Value>(&text) else {
        return false;
    };
    if issue["fields"]["updated"].as_str() != Some(updated) {
        return false;
    }
    issue["fields"]["attachment"]
        .as_array()
        .into_iter()
        .flatten()
        .all(|att| {
            let path = dir.join("attachments").join(file_name(att));
            std::fs::metadata(path).is_ok_and(|m| att["size"].as_u64().is_none_or(|s| s == m.len()))
        })
}

struct Fetched {
    fetched: usize,
    skipped: usize,
    files: usize,
    bytes: u64,
    failed: Vec<(String, String)>,
}

fn fetch_one(
    jira: &Jira,
    cache: &Path,
    key: &str,
    project: &str,
    updated: &str,
) -> Result<Option<(usize, u64)>, String> {
    let dir = issue_dir(cache, project, key);
    if complete(&dir, updated) {
        return Ok(None);
    }
    let mut issue = jira.get(&format!(
        "/rest/api/3/issue/{key}?fields=*all&expand=renderedFields,changelog,names"
    ))?;
    let listed = issue["changelog"]["histories"]
        .as_array()
        .map_or(0, Vec::len) as u64;
    let total = issue["changelog"]["total"].as_u64().unwrap_or(0);
    if total > listed {
        let mut histories = Vec::new();
        let mut start = 0;
        loop {
            let page = jira.get(&format!(
                "/rest/api/3/issue/{key}/changelog?startAt={start}&maxResults={PAGE}"
            ))?;
            let values = page["values"].as_array().cloned().unwrap_or_default();
            start += values.len();
            let last = values.is_empty() || page["isLast"] == json!(true);
            histories.extend(values);
            if last {
                break;
            }
        }
        issue["changelog"] = json!({"total": histories.len(), "histories": histories});
    }
    let mut comments = Vec::new();
    loop {
        let page = jira.get(&format!(
            "/rest/api/3/issue/{key}/comment?startAt={}&maxResults={PAGE}&orderBy=created&expand=renderedBody",
            comments.len()
        ))?;
        let values = page["comments"].as_array().cloned().unwrap_or_default();
        let empty = values.is_empty();
        comments.extend(values);
        if empty || comments.len() as u64 >= page["total"].as_u64().unwrap_or(0) {
            break;
        }
    }
    issue["comments"] = Value::Array(comments);
    let files = dir.join("attachments");
    std::fs::create_dir_all(&files).map_err(|e| format!("{}: {e}", files.display()))?;
    let mut keep = HashSet::new();
    let (mut count, mut bytes) = (0, 0);
    for att in issue["fields"]["attachment"]
        .as_array()
        .into_iter()
        .flatten()
    {
        let name = file_name(att);
        let path = files.join(&name);
        keep.insert(name);
        let size = att["size"].as_u64();
        if std::fs::metadata(&path).is_ok_and(|m| size.is_none_or(|s| s == m.len())) {
            continue;
        }
        let Some(url) = att["content"].as_str() else {
            continue;
        };
        bytes += jira.download(url, &path)?;
        count += 1;
    }
    if let Ok(entries) = std::fs::read_dir(&files) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if !keep.contains(&name) {
                let _ = std::fs::remove_file(entry.path());
            }
        }
    }
    let part = dir.join("issue.json.part");
    let text = serde_json::to_string_pretty(&issue).map_err(|e| e.to_string())?;
    std::fs::write(&part, text).map_err(|e| format!("{}: {e}", part.display()))?;
    std::fs::rename(&part, dir.join("issue.json"))
        .map_err(|e| format!("{}: {e}", dir.display()))?;
    Ok(Some((count, bytes)))
}

fn fetch_all(jira: &Jira, cache: &Path, found: &[(String, String, String)]) -> Fetched {
    let queue = Mutex::new(found.iter().collect::<VecDeque<_>>());
    let tally = Mutex::new(Fetched {
        fetched: 0,
        skipped: 0,
        files: 0,
        bytes: 0,
        failed: Vec::new(),
    });
    let total = found.len();
    std::thread::scope(|s| {
        for _ in 0..WORKERS.min(total.max(1)) {
            s.spawn(|| {
                loop {
                    let next = queue.lock().ok().and_then(|mut q| q.pop_front());
                    let Some((key, project, updated)) = next else {
                        return;
                    };
                    let result = fetch_one(jira, cache, key, project, updated);
                    let Ok(mut t) = tally.lock() else {
                        return;
                    };
                    match result {
                        Ok(None) => t.skipped += 1,
                        Ok(Some((files, bytes))) => {
                            t.fetched += 1;
                            t.files += files;
                            t.bytes += bytes;
                        }
                        Err(why) => t.failed.push((key.clone(), why)),
                    }
                    let done = t.fetched + t.skipped + t.failed.len();
                    if done % 50 == 0 || done == total {
                        eprintln!(
                            "jira: {done} of {total} ({} fetched, {} unchanged, {} failed, {} files)",
                            t.fetched,
                            t.skipped,
                            t.failed.len(),
                            t.files
                        );
                    }
                }
            });
        }
    });
    let mut t = tally.into_inner().unwrap_or_else(|e| e.into_inner());
    t.failed.sort();
    t
}

pub fn utc(stamp: &str) -> Option<String> {
    let b = stamp.as_bytes();
    if b.len() < 19 || b[4] != b'-' || b[10] != b'T' {
        return None;
    }
    let num = |r: std::ops::Range<usize>| stamp.get(r)?.parse::<i64>().ok();
    let (y, mo, d) = (num(0..4)?, num(5..7)?, num(8..10)?);
    let (h, mi, s) = (num(11..13)?, num(14..16)?, num(17..19)?);
    let mut rest = &stamp[19..];
    let mut millis = 0;
    if let Some(frac) = rest.strip_prefix('.') {
        let digits: String = frac.chars().take_while(char::is_ascii_digit).collect();
        rest = &frac[digits.len()..];
        millis = format!("{:0<3}", &digits[..digits.len().min(3)])
            .parse()
            .ok()?;
    }
    let offset = match rest {
        "" | "Z" => 0,
        _ => {
            let sign = match rest.as_bytes()[0] {
                b'+' => 1,
                b'-' => -1,
                _ => return None,
            };
            let digits: String = rest[1..].chars().filter(char::is_ascii_digit).collect();
            if digits.len() != 4 {
                return None;
            }
            sign * (digits[..2].parse::<i64>().ok()? * 60 + digits[2..].parse::<i64>().ok()?)
        }
    };
    let days = p99::card::days_of(y, mo, d);
    let total = days * 86400 + h * 3600 + mi * 60 + s - offset * 60;
    let (day, secs) = (total.div_euclid(86400), total.rem_euclid(86400));
    let (y, mo, d) = p99::card::civil(day);
    Some(format!(
        "{y:04}-{mo:02}-{d:02}T{:02}:{:02}:{:02}.{millis:03}Z",
        secs / 3600,
        secs % 3600 / 60,
        secs % 60
    ))
}

pub struct Markdown<'a> {
    people: &'a People,
    pub files: Vec<String>,
}

impl<'a> Markdown<'a> {
    pub fn new(people: &'a People) -> Markdown<'a> {
        Markdown {
            people,
            files: Vec::new(),
        }
    }

    pub fn doc(&mut self, node: &Value) -> String {
        match node {
            Value::Null => String::new(),
            Value::String(s) => s.trim().to_owned(),
            _ => self
                .blocks(node["content"].as_array().map_or(&[][..], Vec::as_slice))
                .trim()
                .to_owned(),
        }
    }

    fn blocks(&mut self, nodes: &[Value]) -> String {
        nodes
            .iter()
            .map(|n| self.block(n))
            .filter(|b| !b.trim().is_empty())
            .collect::<Vec<_>>()
            .join("\n\n")
    }

    fn content(&self, node: &Value) -> Vec<Value> {
        node["content"].as_array().cloned().unwrap_or_default()
    }

    fn block(&mut self, node: &Value) -> String {
        let kids = self.content(node);
        match node["type"].as_str().unwrap_or("") {
            "paragraph" => self.inline(&kids),
            "heading" => {
                let level = node["attrs"]["level"].as_u64().unwrap_or(1).clamp(1, 6) as usize;
                format!("{} {}", "#".repeat(level), self.inline(&kids))
            }
            "bulletList" => self.list(&kids, None),
            "orderedList" => self.list(&kids, Some(node["attrs"]["order"].as_u64().unwrap_or(1))),
            "taskList" => kids
                .iter()
                .map(|k| {
                    let mark = if k["attrs"]["state"] == "DONE" {
                        "x"
                    } else {
                        " "
                    };
                    let text = self.inline(&self.content(k));
                    format!("- [{mark}] {text}")
                })
                .collect::<Vec<_>>()
                .join("\n"),
            "decisionList" => kids
                .iter()
                .map(|k| format!("- {}", self.inline(&self.content(k))))
                .collect::<Vec<_>>()
                .join("\n"),
            "codeBlock" => {
                let lang = node["attrs"]["language"].as_str().unwrap_or("");
                let text: String = kids.iter().filter_map(|k| k["text"].as_str()).collect();
                format!("```{lang}\n{}\n```", text.trim_end_matches('\n'))
            }
            "blockquote" | "panel" => quote(&self.blocks(&kids)),
            "rule" => "---".to_owned(),
            "table" => self.table(&kids),
            "mediaSingle" | "mediaGroup" => kids
                .iter()
                .map(|k| self.media(k))
                .collect::<Vec<_>>()
                .join("\n"),
            "media" => self.media(node),
            "expand" | "nestedExpand" => {
                let title = node["attrs"]["title"].as_str().unwrap_or("").trim();
                let body = self.blocks(&kids);
                if title.is_empty() {
                    body
                } else {
                    format!("**{title}**\n\n{body}")
                }
            }
            "blockCard" | "embedCard" => node["attrs"]["url"].as_str().unwrap_or("").to_owned(),
            _ if !kids.is_empty() => {
                if kids.iter().all(is_inline) {
                    self.inline(&kids)
                } else {
                    self.blocks(&kids)
                }
            }
            _ => node["text"].as_str().unwrap_or("").to_owned(),
        }
    }

    fn list(&mut self, items: &[Value], start: Option<u64>) -> String {
        let mut out = Vec::new();
        for (i, item) in items.iter().enumerate() {
            let bullet = match start {
                Some(n) => format!("{}. ", n + i as u64),
                None => "- ".to_owned(),
            };
            let pad = " ".repeat(bullet.len());
            let kids = self.content(item);
            let text = kids
                .iter()
                .map(|k| self.block(k))
                .filter(|b| !b.trim().is_empty())
                .collect::<Vec<_>>()
                .join("\n");
            let mut lines = text.lines();
            let first = lines.next().unwrap_or("");
            let mut entry = format!("{bullet}{first}");
            for line in lines {
                entry.push('\n');
                if !line.is_empty() {
                    entry.push_str(&pad);
                }
                entry.push_str(line);
            }
            out.push(entry);
        }
        out.join("\n")
    }

    fn table(&mut self, rows: &[Value]) -> String {
        let mut lines = Vec::new();
        for (i, row) in rows.iter().enumerate() {
            let cells: Vec<String> = self
                .content(row)
                .iter()
                .map(|cell| {
                    self.blocks(&self.content(cell))
                        .replace('\n', " ")
                        .replace('|', "\\|")
                        .trim()
                        .to_owned()
                })
                .collect();
            lines.push(format!("| {} |", cells.join(" | ")));
            if i == 0 {
                lines.push(format!("|{}", " --- |".repeat(cells.len().max(1))));
            }
        }
        lines.join("\n")
    }

    fn media(&mut self, node: &Value) -> String {
        let name = node["attrs"]["alt"]
            .as_str()
            .or_else(|| node["attrs"]["filename"].as_str())
            .unwrap_or("")
            .trim()
            .to_owned();
        if name.is_empty() {
            return "[file]".to_owned();
        }
        self.files.push(name.clone());
        format!("[file: {name}]")
    }

    pub fn inline(&mut self, nodes: &[Value]) -> String {
        let mut out = String::new();
        for node in nodes {
            out.push_str(&match node["type"].as_str().unwrap_or("") {
                "text" => marked(node["text"].as_str().unwrap_or(""), &node["marks"]),
                "hardBreak" => "\n".to_owned(),
                "mention" => self.people.mention(
                    node["attrs"]["id"].as_str().unwrap_or(""),
                    node["attrs"]["text"].as_str().unwrap_or(""),
                ),
                "emoji" => node["attrs"]["text"]
                    .as_str()
                    .or_else(|| node["attrs"]["shortName"].as_str())
                    .unwrap_or("")
                    .to_owned(),
                "inlineCard" => node["attrs"]["url"].as_str().unwrap_or("").to_owned(),
                "status" => format!("[{}]", node["attrs"]["text"].as_str().unwrap_or("")),
                "date" => node["attrs"]["timestamp"]
                    .as_str()
                    .and_then(|t| t.parse::<i64>().ok())
                    .map(|ms| {
                        let (y, m, d) = p99::card::civil(ms.div_euclid(86_400_000));
                        format!("{y:04}-{m:02}-{d:02}")
                    })
                    .unwrap_or_default(),
                "mediaInline" | "media" => self.media(node),
                _ => {
                    let kids = self.content(node);
                    if kids.is_empty() {
                        node["text"].as_str().unwrap_or("").to_owned()
                    } else {
                        self.inline(&kids)
                    }
                }
            });
        }
        out
    }
}

fn is_inline(node: &Value) -> bool {
    matches!(
        node["type"].as_str().unwrap_or(""),
        "text"
            | "hardBreak"
            | "mention"
            | "emoji"
            | "inlineCard"
            | "status"
            | "date"
            | "mediaInline"
    )
}

fn quote(text: &str) -> String {
    text.lines()
        .map(|l| {
            if l.is_empty() {
                ">".to_owned()
            } else {
                format!("> {l}")
            }
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn marked(text: &str, marks: &Value) -> String {
    if text.is_empty() {
        return String::new();
    }
    let has = |t: &str| {
        marks
            .as_array()
            .into_iter()
            .flatten()
            .any(|m| m["type"] == t)
    };
    let lead = text.len() - text.trim_start().len();
    let trail = text.len() - text.trim_end().len();
    let core = text.trim();
    if core.is_empty() {
        return text.to_owned();
    }
    let mut s = if has("code") {
        format!("`{core}`")
    } else {
        core.to_owned()
    };
    if has("strong") {
        s = format!("**{s}**");
    }
    if has("em") {
        s = format!("*{s}*");
    }
    if has("strike") {
        s = format!("~~{s}~~");
    }
    if let Some(href) = marks
        .as_array()
        .into_iter()
        .flatten()
        .find(|m| m["type"] == "link")
        .and_then(|m| m["attrs"]["href"].as_str())
        && href != core
    {
        s = format!("[{s}]({href})");
    }
    format!("{}{s}{}", &text[..lead], &text[text.len() - trail..])
}

pub struct Rules {
    pub site: String,
    pub people: People,
    pub prefixes: Vec<(String, String)>,
    pub lanes: HashMap<String, &'static str>,
    pub cache: PathBuf,
}

#[derive(Debug, Clone)]
pub struct Card {
    pub jira: String,
    pub number: i64,
    pub kind: &'static str,
    pub status: String,
    pub lane: &'static str,
    pub item: Value,
    pub comments: Vec<Value>,
    pub files: Vec<Value>,
    pub left_out: Vec<(String, String)>,
}

impl Card {
    pub fn key(&self) -> String {
        format!("{}-{}", crate::wire::prefix(self.kind), self.number)
    }
}

fn cut(text: &str, max: usize, tail: &str) -> String {
    if text.chars().count() <= max {
        return text.to_owned();
    }
    let room = max.saturating_sub(tail.chars().count());
    let head: String = text.chars().take(room).collect();
    format!("{head}{tail}")
}

fn stamp_of(value: &Value) -> Option<String> {
    value.as_str().and_then(utc)
}

fn type_of(att: &Value) -> Option<String> {
    let name = att["filename"].as_str().unwrap_or("");
    content_type(name).map(str::to_owned).or_else(|| {
        let mime = att["mimeType"]
            .as_str()?
            .split(';')
            .next()?
            .trim()
            .to_lowercase();
        let token = |t: &str| {
            !t.is_empty()
                && t.len() <= 127
                && t.bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"!#$&^_.+-".contains(&b))
        };
        let (top, sub) = mime.split_once('/')?;
        (token(top) && token(sub)).then_some(mime)
    })
}

pub fn fits(kind: &str, head: &[u8]) -> bool {
    let at = |o: usize, t: &str| head.len() >= o + t.len() && &head[o..o + t.len()] == t.as_bytes();
    let boxed = ["ftyp", "moov", "mdat", "wide", "free"]
        .iter()
        .any(|b| at(4, b));
    match kind {
        "image/png" => head.starts_with(b"\x89PNG\r\n\x1a\n"),
        "image/jpeg" => head.starts_with(&[0xff, 0xd8, 0xff]),
        "image/webp" => at(0, "RIFF") && at(8, "WEBP"),
        "image/gif" => at(0, "GIF87a") || at(0, "GIF89a"),
        "image/avif" => at(4, "ftyp") && (at(8, "avif") || at(8, "avis")),
        "video/mp4" | "video/quicktime" | "audio/mp4" => boxed,
        "video/webm" => head.starts_with(&[0x1a, 0x45, 0xdf, 0xa3]),
        "audio/mpeg" => {
            at(0, "ID3") || (head.len() > 1 && head[0] == 0xff && head[1] & 0xe0 == 0xe0)
        }
        "audio/wav" => at(0, "RIFF") && at(8, "WAVE"),
        "audio/ogg" | "audio/opus" => at(0, "OggS"),
        "audio/flac" => at(0, "fLaC"),
        "application/pdf" => at(0, "%PDF-"),
        "text/html" => !head.contains(&0),
        _ => false,
    }
}

pub fn kind_for(declared: Option<String>, head: &[u8]) -> String {
    match declared {
        Some(kind) if !previews(&kind) || fits(&kind, head) => kind,
        _ => sniff(head).unwrap_or("application/octet-stream").to_owned(),
    }
}

fn sniff(head: &[u8]) -> Option<&'static str> {
    [
        "image/png",
        "image/jpeg",
        "image/gif",
        "image/webp",
        "application/pdf",
    ]
    .into_iter()
    .find(|k| fits(k, head))
}

fn head_of(path: &Path) -> Vec<u8> {
    let mut buf = vec![0u8; 4096];
    match std::fs::File::open(path).and_then(|mut f| f.read(&mut buf)) {
        Ok(n) => {
            buf.truncate(n);
            buf
        }
        Err(_) => Vec::new(),
    }
}

pub fn convert(issue: &Value, rules: &Rules) -> Result<Card, String> {
    let key = issue["key"]
        .as_str()
        .ok_or("an issue without a key")?
        .to_owned();
    let number: i64 = key
        .rsplit_once('-')
        .and_then(|(_, n)| n.parse().ok())
        .ok_or_else(|| format!("{key}: not a Jira key"))?;
    let project = key
        .rsplit_once('-')
        .map(|(p, _)| p)
        .unwrap_or("")
        .to_owned();
    let f = &issue["fields"];
    let kind = kind_of(f["issuetype"]["name"].as_str().unwrap_or(""));
    let status = f["status"]["name"].as_str().unwrap_or("").to_owned();
    let category = f["status"]["statusCategory"]["key"]
        .as_str()
        .unwrap_or("new");
    let lane = lane_of(&status, category, &rules.lanes);
    let components: Vec<String> = f["components"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|c| c["name"].as_str().map(str::to_owned))
        .collect();
    let prefix = rules
        .prefixes
        .iter()
        .find(|(c, _)| components.iter().any(|n| n.eq_ignore_ascii_case(c)))
        .map(|(_, p)| p.as_str())
        .unwrap_or("");
    let summary = f["summary"].as_str().unwrap_or("").trim();
    let summary = if summary.is_empty() {
        key.as_str()
    } else {
        summary
    };
    let title: String = format!("{prefix}{summary}")
        .chars()
        .take(TITLE_CHARS)
        .collect();
    let title = title.trim().to_owned();
    let dir = issue_dir(&rules.cache, &project, &key);
    let mut md = Markdown::new(&rules.people);
    let description = with_notes(md.doc(&f["description"]), &dir);
    let mut comment_records = Vec::new();
    let mut comment_files: HashMap<String, String> = HashMap::new();
    let mut restricted = Vec::new();
    for c in issue["comments"].as_array().into_iter().flatten() {
        let id = match &c["id"] {
            Value::String(s) => s.clone(),
            Value::Number(n) => n.to_string(),
            _ => continue,
        };
        let mut cm = Markdown::new(&rules.people);
        let body = cm.doc(&c["body"]);
        if body.trim().is_empty() {
            continue;
        }
        if !c["visibility"].is_null() {
            let (_, name) = rules.people.who(&c["author"]);
            restricted.push((
                format!("a comment by {name}"),
                format!("shown to some people only in Jira; still in Jira, and in the cache at {project}/{key}/issue.json"),
            ));
            continue;
        }
        let uid = format!("jira-c{id}");
        for name in cm.files {
            comment_files.entry(name).or_insert_with(|| uid.clone());
        }
        let (email, name) = rules.people.who(&c["author"]);
        let created =
            stamp_of(&c["created"]).ok_or_else(|| format!("{key}: a comment without a date"))?;
        let tail = format!(
            "\n\n… cut here; the whole comment is in Jira, and in the cache at {project}/{key}/issue.json"
        );
        comment_records.push(json!({
            "type": "comment", "item": "", "uid": uid,
            "author": {"email": email, "name": name, "agent": false},
            "body": cut(&body, BODY_CHARS, &tail),
            "created_at": created,
        }));
    }
    let mut files = Vec::new();
    let mut left_out = Vec::new();
    let mut atts: Vec<&Value> = f["attachment"].as_array().into_iter().flatten().collect();
    atts.sort_by(|a, b| a["created"].as_str().cmp(&b["created"].as_str()));
    for att in atts {
        let stored = file_name(att);
        let path = dir.join("attachments").join(&stored);
        let kept =
            format!("still in Jira, and in the cache at {project}/{key}/attachments/{stored}");
        let shown_name = att["filename"].as_str().unwrap_or(&stored).to_owned();
        let size = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
        let why = if size == 0 {
            Some("not in the cache")
        } else if size > ATTACHMENT_LIMIT as u64 {
            Some("over 20 MB")
        } else if files.len() >= FILES_PER_CARD {
            Some("past 30 files on one card")
        } else {
            None
        };
        if let Some(why) = why {
            left_out.push((shown_name, format!("{why}; {kept}")));
            continue;
        }
        let kind = kind_for(type_of(att), &head_of(&path));
        let name: String = shown_name
            .chars()
            .map(|c| {
                if c == '/' || c == '\\' || c.is_control() {
                    '_'
                } else {
                    c
                }
            })
            .take(200)
            .collect();
        let name = if name.trim().is_empty() {
            stored.clone()
        } else {
            name
        };
        let id = att["id"]
            .as_str()
            .map(str::to_owned)
            .unwrap_or_else(|| att["id"].to_string());
        let comment = comment_files.get(&shown_name).cloned();
        files.push(json!({
            "type": "attachment", "item": "", "uid": format!("jira-a{id}"),
            "comment": comment, "role": "file", "mark": null, "name": name.trim(),
            "content_type": kind,
            "file": format!("{project}/{key}/attachments/{stored}"),
            "created_at": stamp_of(&att["created"]),
        }));
    }
    let link = format!("{}/browse/{key}", rules.site);
    let mut head = format!("Jira: {key} ({link})");
    match components.len() {
        0 => {}
        1 => head.push_str(&format!(", component {}", components[0])),
        _ => head.push_str(&format!(", components {}", components.join(", "))),
    }
    let mut extra = String::new();
    if !left_out.is_empty() {
        extra.push_str("\n\nFiles kept outside P99:\n");
        for (name, why) in &left_out {
            extra.push_str(&format!("- {name} ({why})\n"));
        }
    }
    if !restricted.is_empty() {
        extra.push_str("\n\nComments kept outside P99:\n");
        for (name, why) in &restricted {
            extra.push_str(&format!("- {name} ({why})\n"));
        }
        left_out.extend(restricted);
    }
    let room = BODY_CHARS.saturating_sub(head.chars().count() + extra.chars().count() + 4);
    let tail = format!(
        "\n\n… cut here; the whole text is in Jira, and in the cache at {project}/{key}/issue.json"
    );
    let description = cut(&description, room, &tail);
    let body = if description.is_empty() {
        format!("{head}{}", extra.trim_end())
    } else {
        format!("{head}\n\n{description}{}", extra.trim_end())
    };
    let body = cut(&body, BODY_CHARS, "…");
    let reporter_user = if f["reporter"].is_null() {
        &f["creator"]
    } else {
        &f["reporter"]
    };
    let (rep_email, rep_name) = rules.people.who(reporter_user);
    let assignee = if f["assignee"].is_null() {
        Value::Null
    } else {
        json!(rules.people.who(&f["assignee"]).0)
    };
    let created = stamp_of(&f["created"]).ok_or_else(|| format!("{key}: no created date"))?;
    let updated = stamp_of(&f["updated"]).unwrap_or_else(|| created.clone());
    let done = lane == "done";
    let resolution = resolution_of(&status, f["resolution"]["name"].as_str().unwrap_or(""));
    let closed = if done {
        stamp_of(&f["resolutiondate"]).unwrap_or_else(|| updated.clone())
    } else {
        String::new()
    };
    let item = json!({
        "type": "item", "key": "", "kind": kind, "title": title, "body": body,
        "status": match lane { "new" => "inbox", "done" => "done", _ => "doing" },
        "lane": lane,
        "resolution": if done { json!(resolution) } else { Value::Null },
        "duplicate_of": null,
        "reporter": {"email": rep_email, "name": rep_name, "agent": false},
        "assignee": assignee,
        "page": null, "context": {}, "marks": [],
        "created_at": created, "updated_at": updated,
        "closed_at": if done { json!(closed) } else { Value::Null },
    });
    Ok(Card {
        jira: key,
        number,
        kind,
        status,
        lane,
        item,
        comments: comment_records,
        files,
        left_out,
    })
}

pub fn with_notes(description: String, dir: &Path) -> String {
    let notes = std::fs::read_to_string(dir.join("notes.md")).unwrap_or_default();
    let notes = notes.trim();
    match (description.is_empty(), notes.is_empty()) {
        (_, true) => description,
        (true, false) => notes.to_owned(),
        (false, false) => format!("{description}\n\n{notes}"),
    }
}

fn twins(cards: &[Card]) -> Result<(), String> {
    let mut seen: HashMap<i64, &str> = HashMap::new();
    for card in cards {
        if let Some(first) = seen.insert(card.number, &card.jira) {
            return Err(format!(
                "{first} and {} share the number {}; import one Jira project at a time",
                card.jira, card.number
            ));
        }
    }
    Ok(())
}

fn item_record(card: &Card) -> Value {
    let mut item = card.item.clone();
    item["key"] = json!(card.key());
    item
}

fn probe(
    client: &Client,
    scope: &Scope,
    cards: &[Card],
    which: &[usize],
) -> Result<HashSet<i64>, String> {
    let mut taken = HashSet::new();
    for chunk in which.chunks(PROBE_RECORDS) {
        let records: Vec<Value> = chunk
            .iter()
            .map(|i| {
                let mut r = item_record(&cards[*i]);
                r["body"] = json!("");
                r
            })
            .collect();
        let report = client
            .import(&scope.param(), true, &records)
            .map_err(|why| crate::import::hint(scope, why))?;
        for tally in report.counts.into_values() {
            for c in tally.conflicts {
                if let Some(n) = crate::wire::item_number(&c.reference) {
                    taken.insert(n);
                }
            }
        }
    }
    Ok(taken)
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Move {
    pub index: usize,
    pub jira: String,
    pub from: String,
    pub to: String,
}

pub fn renumber(
    cards: &mut [Card],
    taken: &HashSet<i64>,
    offset: Option<i64>,
) -> Result<Vec<Move>, String> {
    let ours: HashSet<i64> = cards.iter().map(|c| c.number).collect();
    let mut moves = Vec::new();
    for (index, card) in cards.iter_mut().enumerate() {
        if !taken.contains(&card.number) {
            continue;
        }
        let from = card.key();
        if let Some(offset) = offset {
            let to = card.number + offset;
            if offset <= 0 || ours.contains(&to) {
                return Err(format!(
                    "--offset {offset}: {} would become number {to}, which this import already uses; pick a larger offset",
                    card.jira
                ));
            }
            card.number = to;
        }
        moves.push(Move {
            index,
            jira: card.jira.clone(),
            from,
            to: card.key(),
        });
    }
    Ok(moves)
}

fn plan_of(cards: &[Card], moves: &[Move], offset: Option<i64>, issues: usize) -> Value {
    let mut lanes: BTreeMap<String, (String, usize)> = BTreeMap::new();
    for card in cards {
        let entry = lanes
            .entry(card.status.clone())
            .or_insert_with(|| (card.lane.to_owned(), 0));
        entry.1 += 1;
    }
    let left: Vec<Value> = cards
        .iter()
        .flat_map(|c| {
            c.left_out
                .iter()
                .map(|(name, why)| json!({"jira": c.jira, "file": name, "why": why}))
        })
        .collect();
    json!({
        "issues": issues,
        "cards": cards.len(),
        "comments": cards.iter().map(|c| c.comments.len()).sum::<usize>(),
        "files": cards.iter().map(|c| c.files.len()).sum::<usize>(),
        "lanes": lanes.iter().map(|(s, (l, n))| json!({"status": s, "lane": l, "cards": n})).collect::<Vec<_>>(),
        "offset": offset,
        "collisions": moves.iter().map(|m| json!({"jira": m.jira, "from": m.from, "to": m.to})).collect::<Vec<_>>(),
        "left_out": left,
    })
}

fn print_plan(plan: &Value) {
    let n = |f: &str| plan[f].as_u64().unwrap_or(0);
    out!(
        "jira: {} cards from {} issues, {} comments, {} files",
        n("cards"),
        n("issues"),
        n("comments"),
        n("files")
    );
    out!("lanes:");
    for l in plan["lanes"].as_array().into_iter().flatten() {
        out!(
            "  {:<24} -> {:<12} {:>6}",
            l["status"].as_str().unwrap_or(""),
            l["lane"].as_str().unwrap_or(""),
            l["cards"].as_u64().unwrap_or(0)
        );
    }
    let collisions = plan["collisions"].as_array().cloned().unwrap_or_default();
    if !collisions.is_empty() {
        match plan["offset"].as_i64() {
            Some(o) => out!(
                "numbers already held in the space, moved by --offset {o}: {}",
                collisions.len()
            ),
            None => out!(
                "numbers already held in the space (pass --offset <n>): {}",
                collisions.len()
            ),
        }
        for c in collisions.iter().take(SHOWN) {
            out!(
                "  {} {} -> {}",
                c["jira"].as_str().unwrap_or(""),
                c["from"].as_str().unwrap_or(""),
                c["to"].as_str().unwrap_or("")
            );
        }
        if collisions.len() > SHOWN {
            out!(
                "  … {} more (--json lists them all)",
                collisions.len() - SHOWN
            );
        }
    }
    let left = plan["left_out"].as_array().cloned().unwrap_or_default();
    if !left.is_empty() {
        out!(
            "files kept in the cache only, named in their card: {}",
            left.len()
        );
        for l in left.iter().take(SHOWN) {
            out!(
                "  {} {} ({})",
                l["jira"].as_str().unwrap_or(""),
                l["file"].as_str().unwrap_or(""),
                l["why"].as_str().unwrap_or("")
            );
        }
        if left.len() > SHOWN {
            out!("  … {} more (--json lists them all)", left.len() - SHOWN);
        }
    }
}

fn write_bundle(cache: &Path, cards: &[Card]) -> Result<(), String> {
    let mut lines = Vec::new();
    for card in cards {
        let key = card.key();
        lines.push(item_record(card).to_string());
        for c in &card.comments {
            let mut c = c.clone();
            c["item"] = json!(key);
            lines.push(c.to_string());
        }
        for a in &card.files {
            let mut a = a.clone();
            a["item"] = json!(key);
            lines.push(a.to_string());
        }
    }
    let path = cache.join("bundle.jsonl");
    std::fs::write(&path, lines.join("\n") + "\n").map_err(|e| format!("{}: {e}", path.display()))
}

fn read_keys(path: &Path) -> HashMap<String, i64> {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|t| serde_json::from_str::<HashMap<String, String>>(&t).ok())
        .map(|m| {
            m.into_iter()
                .filter_map(|(j, k)| crate::wire::item_number(&k).map(|n| (j, n)))
                .collect()
        })
        .unwrap_or_default()
}

fn write_keys(path: &Path, cards: &[Card]) -> Result<(), String> {
    let mut map: BTreeMap<String, String> = std::fs::read_to_string(path)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default();
    for card in cards {
        map.insert(card.jira.clone(), card.key());
    }
    let text = serde_json::to_string_pretty(&map).map_err(|e| e.to_string())?;
    std::fs::write(path, text).map_err(|e| format!("{}: {e}", path.display()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn people() -> People {
        People::parse(
            &[
                "5b10ac8d82e05b22cc7d4ef5=ada@example.com".to_owned(),
                "grace@example.com=grace@example.com".to_owned(),
            ],
            UNKNOWN,
        )
        .unwrap()
    }

    fn md(doc: Value) -> String {
        let p = people();
        Markdown::new(&p).doc(&doc)
    }

    fn text(t: &str) -> Value {
        json!({"type": "text", "text": t})
    }

    fn para(kids: Vec<Value>) -> Value {
        json!({"type": "paragraph", "content": kids})
    }

    fn doc(kids: Vec<Value>) -> Value {
        json!({"type": "doc", "version": 1, "content": kids})
    }

    #[test]
    fn adf_turns_into_markdown_block_by_block() {
        let d = doc(vec![
            json!({"type": "heading", "attrs": {"level": 2}, "content": [text("Checkout")]}),
            para(vec![
                text("The "),
                json!({"type": "text", "text": "café", "marks": [{"type": "strong"}]}),
                text(" total is "),
                json!({"type": "text", "text": "12,50 €", "marks": [{"type": "code"}]}),
                json!({"type": "hardBreak"}),
                json!({"type": "text", "text": "see the page", "marks": [{"type": "link", "attrs": {"href": "https://example.com/cart"}}]}),
            ]),
            json!({"type": "bulletList", "content": [
                {"type": "listItem", "content": [para(vec![text("one")]),
                    {"type": "bulletList", "content": [{"type": "listItem", "content": [para(vec![text("inner")])]}]}]},
                {"type": "listItem", "content": [para(vec![text("two")])]},
            ]}),
            json!({"type": "orderedList", "attrs": {"order": 3}, "content": [
                {"type": "listItem", "content": [para(vec![text("third")])]},
                {"type": "listItem", "content": [para(vec![text("fourth")])]},
            ]}),
            json!({"type": "codeBlock", "attrs": {"language": "ruby"}, "content": [text("puts 1\n")]}),
            json!({"type": "blockquote", "content": [para(vec![text("quoted")])]}),
            json!({"type": "rule"}),
            json!({"type": "table", "content": [
                {"type": "tableRow", "content": [
                    {"type": "tableHeader", "content": [para(vec![text("Item")])]},
                    {"type": "tableHeader", "content": [para(vec![text("Price")])]}]},
                {"type": "tableRow", "content": [
                    {"type": "tableCell", "content": [para(vec![text("crème | brûlée")])]},
                    {"type": "tableCell", "content": [para(vec![text("13 €")])]}]},
            ]}),
        ]);
        assert_eq!(
            md(d),
            "## Checkout\n\n\
             The **café** total is `12,50 €`\n[see the page](https://example.com/cart)\n\n\
             - one\n  - inner\n- two\n\n\
             3. third\n4. fourth\n\n\
             ```ruby\nputs 1\n```\n\n\
             > quoted\n\n\
             ---\n\n\
             | Item | Price |\n| --- | --- |\n| crème \\| brûlée | 13 € |"
        );
    }

    #[test]
    fn adf_names_files_mentions_and_cards_and_keeps_the_rest_as_text() {
        let p = people();
        let mut m = Markdown::new(&p);
        let out = m.doc(&doc(vec![
            para(vec![
                json!({"type": "mention", "attrs": {"id": "5b10ac8d82e05b22cc7d4ef5", "text": "@Ada Lovelace"}}),
                text(" and "),
                json!({"type": "mention", "attrs": {"id": "557058:someone", "text": "@Charles Babbage"}}),
                text(" "),
                json!({"type": "status", "attrs": {"text": "BLOCKED"}}),
                text(" "),
                json!({"type": "date", "attrs": {"timestamp": "1740787200000"}}),
                text(" "),
                json!({"type": "inlineCard", "attrs": {"url": "https://example.com/a"}}),
                json!({"type": "emoji", "attrs": {"shortName": ":tada:", "text": "🎉"}}),
            ]),
            json!({"type": "mediaSingle", "content": [{"type": "media", "attrs": {"id": "abc", "type": "file", "alt": "receipt.png"}}]}),
            json!({"type": "panel", "attrs": {"panelType": "info"}, "content": [para(vec![text("note")])]}),
            json!({"type": "expand", "attrs": {"title": "Logs"}, "content": [para(vec![text("trace")])]}),
            json!({"type": "taskList", "content": [
                {"type": "taskItem", "attrs": {"state": "DONE"}, "content": [text("shipped")]},
                {"type": "taskItem", "attrs": {"state": "TODO"}, "content": [text("announce")]},
            ]}),
            json!({"type": "someFutureNode", "content": [para(vec![text("still read")])]}),
        ]));
        assert_eq!(
            out,
            "@Ada Lovelace and @John Doe [BLOCKED] 2025-03-01 https://example.com/a🎉\n\n\
             [file: receipt.png]\n\n\
             > note\n\n\
             **Logs**\n\ntrace\n\n\
             - [x] shipped\n- [ ] announce\n\n\
             still read"
        );
        assert_eq!(m.files, ["receipt.png"]);
        assert_eq!(md(Value::Null), "");
        assert_eq!(md(json!("  old plain text  ")), "old plain text");
    }

    #[test]
    fn jira_statuses_land_in_lanes_by_category_unless_named() {
        let none = lane_map(&[]).unwrap();
        assert_eq!(lane_of("To Do", "new", &none), "new");
        assert_eq!(
            lane_of("In Progress", "indeterminate", &none),
            "in-progress"
        );
        assert_eq!(lane_of("Staging", "indeterminate", &none), "in-progress");
        assert_eq!(lane_of("Done", "done", &none), "done");
        assert_eq!(lane_of("Odd", "undefined", &none), "new");
        let named = lane_map(&[
            "Staging=validating".to_owned(),
            "release=Releasing".to_owned(),
            "Selected for Development=planned".to_owned(),
        ])
        .unwrap();
        assert_eq!(lane_of("staging", "indeterminate", &named), "validating");
        assert_eq!(lane_of("Release", "indeterminate", &named), "releasing");
        assert_eq!(
            lane_of("Selected for Development", "new", &named),
            "planned"
        );
        assert_eq!(
            lane_of("In Progress", "indeterminate", &named),
            "in-progress"
        );
        assert_eq!(
            lane_map(&["Staging=testing".to_owned()]).unwrap_err(),
            "--lane Staging=testing: the lane must be one of new, planned, in-progress, validating, releasing, done"
        );
        assert!(
            lane_map(&["Staging".to_owned()])
                .unwrap_err()
                .starts_with("--lane takes status=lane")
        );
        assert_eq!(resolution_of("Done", "Done"), "fixed");
        assert_eq!(resolution_of("Won't do", ""), "abandoned");
        assert_eq!(resolution_of("Done", "Won't Fix"), "abandoned");
        assert_eq!(resolution_of("Closed", "Duplicate"), "duplicate");
        assert_eq!(resolution_of("ICEBOX", ""), "abandoned");
        assert_eq!(kind_of("Bug"), "bug");
        assert_eq!(kind_of("Story"), "feature");
        assert_eq!(kind_of("New Feature"), "feature");
        assert_eq!(kind_of("Improvement"), "improvement");
        assert_eq!(kind_of("Sub-task"), "task");
        assert_eq!(kind_of("Epic"), "task");
    }

    #[test]
    fn named_people_keep_their_name_and_everyone_else_is_unknown() {
        let p = people();
        assert_eq!(
            p.who(&json!({"accountId": "5b10ac8d82e05b22cc7d4ef5", "displayName": "Ada Lovelace"})),
            ("ada@example.com".to_owned(), "Ada Lovelace".to_owned())
        );
        assert_eq!(
            p.who(&json!({"accountId": "x", "emailAddress": "Grace@Example.com", "displayName": "Grace Hopper"})),
            ("grace@example.com".to_owned(), "Grace Hopper".to_owned())
        );
        assert_eq!(
            p.who(&json!({"accountId": "557058:someone", "displayName": "Charles Babbage"})),
            (UNKNOWN.to_owned(), "John Doe".to_owned())
        );
        assert_eq!(
            p.who(&Value::Null),
            (UNKNOWN.to_owned(), "John Doe".to_owned())
        );
        assert!(People::parse(&["x=not-an-email".to_owned()], UNKNOWN).is_err());
        assert!(People::parse(&[], "nobody").is_err());
    }

    fn card(jira: &str, number: i64) -> Card {
        Card {
            jira: jira.to_owned(),
            number,
            kind: "bug",
            status: "To Do".to_owned(),
            lane: "new",
            item: json!({}),
            comments: Vec::new(),
            files: Vec::new(),
            left_out: Vec::new(),
        }
    }

    #[test]
    fn only_the_numbers_already_held_move_by_the_offset() {
        let mut cards = vec![
            card("SHOP-7", 7),
            card("SHOP-80", 80),
            card("SHOP-900", 900),
        ];
        let taken: HashSet<i64> = [80, 12].into_iter().collect();
        let moves = renumber(&mut cards, &taken, Some(4000)).unwrap();
        assert_eq!(
            moves,
            [Move {
                index: 1,
                jira: "SHOP-80".into(),
                from: "BUG-80".into(),
                to: "BUG-4080".into()
            }]
        );
        assert_eq!(
            cards.iter().map(Card::key).collect::<Vec<_>>(),
            ["BUG-7", "BUG-4080", "BUG-900"]
        );

        let mut cards = vec![card("SHOP-80", 80)];
        let listed = renumber(&mut cards, &taken, None).unwrap();
        assert_eq!(listed[0].to, "BUG-80");
        assert_eq!(cards[0].number, 80);

        let mut cards = vec![card("SHOP-80", 80), card("SHOP-180", 180)];
        assert!(
            renumber(&mut cards, &taken, Some(100))
                .unwrap_err()
                .contains("already uses")
        );
        let mut cards = vec![card("SHOP-80", 80)];
        assert!(renumber(&mut cards, &taken, Some(0)).is_err());
        assert!(
            twins(&[card("SHOP-5", 5), card("BLOG-5", 5)])
                .unwrap_err()
                .contains("share the number 5")
        );
    }

    #[test]
    fn jira_times_become_utc() {
        assert_eq!(
            utc("2025-03-01T10:00:00.000+0200").unwrap(),
            "2025-03-01T08:00:00.000Z"
        );
        assert_eq!(
            utc("2025-03-01T01:30:00.5-0100").unwrap(),
            "2025-03-01T02:30:00.500Z"
        );
        assert_eq!(
            utc("2024-03-01T00:30:00.000+0100").unwrap(),
            "2024-02-29T23:30:00.000Z"
        );
        assert_eq!(
            utc("2025-01-01T00:00:00Z").unwrap(),
            "2025-01-01T00:00:00.000Z"
        );
        assert_eq!(
            utc("2025-01-01T00:00:00+05:30").unwrap(),
            "2024-12-31T18:30:00.000Z"
        );
        assert!(utc("yesterday").is_none());
    }

    #[test]
    fn any_file_type_goes_in_and_only_a_picture_clip_pdf_or_page_must_prove_it() {
        assert!(fits("image/png", b"\x89PNG\r\n\x1a\nrest"));
        assert!(!fits("image/png", b"\xff\xd8\xffjpeg"));
        assert_eq!(sniff(b"\xff\xd8\xffjpeg"), Some("image/jpeg"));
        assert_eq!(sniff(b"MZ\x90"), None);
        assert_eq!(
            kind_for(Some("image/png".to_owned()), b"\x89PNG\r\n\x1a\nrest"),
            "image/png"
        );
        assert_eq!(
            kind_for(Some("image/png".to_owned()), b"\xff\xd8\xffjpeg"),
            "image/jpeg"
        );
        assert_eq!(
            kind_for(Some("application/pdf".to_owned()), b"MZ"),
            "application/octet-stream"
        );
        assert_eq!(
            kind_for(Some("text/html".to_owned()), b"<p>\0</p>"),
            "application/octet-stream"
        );
        for kind in [
            "image/svg+xml",
            "font/woff2",
            "application/zip",
            "application/gzip",
            "text/javascript",
            "application/sql",
        ] {
            assert_eq!(kind_for(Some(kind.to_owned()), b"<svg><script>"), kind);
        }
        assert_eq!(kind_for(None, b"PK\x03\x04"), "application/octet-stream");
        assert_eq!(kind_for(None, b"\x89PNG\r\n\x1a\n"), "image/png");
        assert_eq!(
            type_of(&json!({"filename": "a.ttf", "mimeType": "font/ttf"})).as_deref(),
            Some("font/ttf")
        );
        assert_eq!(
            type_of(&json!({"filename": "a.md", "mimeType": "application/x-x"})).as_deref(),
            Some("text/markdown")
        );
        assert_eq!(
            type_of(&json!({"filename": "a", "mimeType": "bad type"})),
            None
        );
        assert_eq!(
            file_name(&json!({"id": "10001", "filename": "../a/b.png"})),
            "10001_.._a_b.png"
        );
    }

    #[test]
    fn an_issue_becomes_a_card_with_its_link_comments_and_files() {
        let root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("target")
            .join("tmp")
            .join(format!("p99-jira-unit-{}", std::process::id()));
        let files = root.join("SHOP").join("SHOP-12").join("attachments");
        std::fs::create_dir_all(&files).unwrap();
        std::fs::write(files.join("10_receipt.png"), b"\x89PNG\r\n\x1a\nx").unwrap();
        std::fs::write(files.join("11_tool.exe"), b"MZ\x90\x00").unwrap();
        std::fs::write(files.join("12_logo.svg"), b"<svg><script>1</script></svg>").unwrap();
        std::fs::write(files.join("13_photo.png"), b"MZ\x90\x00").unwrap();
        let issue = json!({
            "key": "SHOP-12",
            "fields": {
                "summary": "The café menu shows the wrong price",
                "issuetype": {"name": "Bug"},
                "status": {"name": "Staging", "statusCategory": {"key": "indeterminate"}},
                "components": [{"name": "API"}],
                "description": doc(vec![para(vec![text("Price is 13 €.")])]),
                "reporter": {"accountId": "5b10ac8d82e05b22cc7d4ef5", "displayName": "Ada Lovelace"},
                "assignee": {"accountId": "557058:other", "displayName": "Charles Babbage"},
                "created": "2025-03-01T10:00:00.000+0000",
                "updated": "2025-03-02T10:00:00.000+0000",
                "resolution": null,
                "attachment": [
                    {"id": "10", "filename": "receipt.png", "mimeType": "image/png", "created": "2025-03-01T11:00:00.000+0000", "size": 9},
                    {"id": "11", "filename": "tool.exe", "mimeType": "application/x-msdownload", "created": "2025-03-01T11:00:00.000+0000", "size": 4},
                    {"id": "12", "filename": "logo.svg", "mimeType": "image/svg+xml", "created": "2025-03-01T11:00:00.000+0000", "size": 29},
                    {"id": "13", "filename": "photo.png", "mimeType": "image/png", "created": "2025-03-01T11:00:00.000+0000", "size": 4},
                    {"id": "14", "filename": "dump.sql", "mimeType": "application/sql", "created": "2025-03-01T11:00:00.000+0000", "size": 9},
                ],
            },
            "comments": [
                {"id": "100", "author": {"accountId": "557058:other"}, "created": "2025-03-01T12:00:00.000+0100",
                 "body": doc(vec![json!({"type": "mediaSingle", "content": [{"type": "media", "attrs": {"alt": "receipt.png"}}]})])},
                {"id": "101", "author": {"emailAddress": "grace@example.com", "displayName": "Grace Hopper"}, "created": "2025-03-01T13:00:00.000+0000",
                 "body": doc(vec![para(vec![text("For the developers only.")])]), "visibility": {"type": "role", "value": "Developers"}},
            ],
        });
        let rules = Rules {
            site: "https://example.atlassian.net".to_owned(),
            people: people(),
            prefixes: vec![("api".to_owned(), "[shop-api] ".to_owned())],
            lanes: lane_map(&["Staging=validating".to_owned()]).unwrap(),
            cache: root.clone(),
        };
        let c = convert(&issue, &rules).unwrap();
        assert_eq!(c.key(), "BUG-12");
        assert_eq!(c.lane, "validating");
        assert_eq!(
            c.item["title"],
            "[shop-api] The café menu shows the wrong price"
        );
        let body = c.item["body"].as_str().unwrap();
        assert!(body.starts_with(
            "Jira: SHOP-12 (https://example.atlassian.net/browse/SHOP-12), component API\n\nPrice is 13 €."
        ), "{body}");
        assert!(
            body.contains("Files kept outside P99:\n- dump.sql (not in the cache; still in Jira, and in the cache at "),
            "{body}"
        );
        assert!(body.contains("14_dump.sql)"), "{body}");
        assert!(
            body.contains("Comments kept outside P99:\n- a comment by Grace Hopper (shown to some people only in Jira; "),
            "{body}"
        );
        assert!(!body.contains("For the developers only."), "{body}");
        assert_eq!(c.left_out.len(), 2);
        assert!(
            !body.contains("tool.exe") && !body.contains("logo.svg"),
            "{body}"
        );
        assert_eq!(c.item["status"], "doing");
        assert_eq!(c.item["reporter"]["email"], "ada@example.com");
        assert_eq!(c.item["assignee"], UNKNOWN);
        assert_eq!(c.comments.len(), 1);
        assert_eq!(c.comments[0]["author"]["name"], "John Doe");
        assert_eq!(c.comments[0]["created_at"], "2025-03-01T11:00:00.000Z");
        assert_eq!(c.files.len(), 4);
        let kinds: Vec<&str> = c
            .files
            .iter()
            .map(|f| f["content_type"].as_str().unwrap())
            .collect();
        assert_eq!(
            kinds,
            [
                "image/png",
                "application/x-msdownload",
                "image/svg+xml",
                "application/octet-stream"
            ]
        );
        assert_eq!(c.files[0]["comment"], "jira-c100");
        assert_eq!(
            c.files[0]["file"],
            "SHOP/SHOP-12/attachments/10_receipt.png"
        );
        assert_eq!(c.files[0]["content_type"], "image/png");
        std::fs::write(
            root.join("SHOP").join("SHOP-12").join("notes.md"),
            "The screenshot shows the cart total at 13 €.\n",
        )
        .unwrap();
        let noted = convert(&issue, &rules).unwrap();
        assert!(noted.item["body"].as_str().unwrap().contains(
            "component API\n\nPrice is 13 €.\n\nThe screenshot shows the cart total at 13 €.\n\nFiles kept outside P99:"
        ), "{}", noted.item["body"]);
        let mut bare = issue.clone();
        bare["fields"]["description"] = Value::Null;
        let alone = convert(&bare, &rules).unwrap();
        assert!(alone.item["body"].as_str().unwrap().contains(
            "component API\n\nThe screenshot shows the cart total at 13 €.\n\nFiles kept outside P99:"
        ), "{}", alone.item["body"]);
        std::fs::remove_dir_all(&root).unwrap();
    }
}
