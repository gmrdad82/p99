pub mod installed;
mod minisign;
mod unpack;

#[cfg(test)]
pub(crate) mod field;
#[cfg(test)]
mod tests;

use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

pub use minisign::blake2b512;

pub const FEED: &str = "https://releases.pitomd.com";
pub const LIST: &str = "release.json";
pub const APP: &str = "p99-app";
pub const RELEASE_KEY: &str = "RWSxPRbScw0dBOGxPzCka49XrifN189SC2XPvXt+g2/pX05ooc+2kIqg";
pub const EVERY: Duration = Duration::from_secs(6 * 60 * 60);
pub const PACKAGED: [&str; 4] = ["/usr/", "/nix/", "/snap/", "/app/"];
const LIST_BYTES: u64 = 1024 * 1024;
const SIGNATURE_BYTES: u64 = 4 * 1024;
const LIST_WAIT: Duration = Duration::from_secs(10);
const DOWNLOAD_WAIT: Duration = Duration::from_secs(600);
const READY: &str = "ready.json";
const LAUNCHED: &str = "launched";
const RELAUNCH_AFTER: u64 = 10 * 60;
const BUNDLE: &str = "P99.app";
pub const BEFORE_LANES: &str = "5.0.8";

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Checked {
    pub current: String,
    pub latest: String,
    pub notes: String,
    pub available: bool,
    #[serde(default)]
    pub issued: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "outcome", rename_all = "kebab-case")]
pub enum Outcome {
    Available { version: String },
    Staged { version: String },
    Failed { why: String },
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Source {
    pub feed: String,
    pub key: String,
    pub platform: String,
    pub running: String,
    pub exe: Option<PathBuf>,
    pub root: Option<PathBuf>,
    pub staging: PathBuf,
}

pub fn lane_of(platform: &str) -> &str {
    match platform {
        "linux-x86_64" => "linux",
        "macos-arm64" => "macos",
        "windows-x86_64" => "windows",
        other => other,
    }
}

pub fn platform() -> &'static str {
    match (std::env::consts::OS, std::env::consts::ARCH) {
        ("linux", "x86_64") => "linux-x86_64",
        ("macos", "aarch64") => "macos-arm64",
        ("windows", "x86_64") => "windows-x86_64",
        _ => "",
    }
}

pub fn root_of(platform: &str, exe: &Path, home: Option<&Path>) -> Option<PathBuf> {
    let real = fs::canonicalize(exe).unwrap_or_else(|_| exe.to_path_buf());
    match platform {
        "macos-arm64" => real
            .ancestors()
            .find(|dir| dir.extension().is_some_and(|ext| ext == "app"))
            .map(Path::to_path_buf)
            .or_else(|| {
                let mut places = vec![PathBuf::from("/Applications").join(BUNDLE)];
                places.extend(home.map(|home| home.join("Applications").join(BUNDLE)));
                places.into_iter().find(|bundle| bundle.is_dir())
            }),
        "windows-x86_64" => exe.parent().map(Path::to_path_buf),
        _ => {
            let dir = exe.parent()?;
            if dir.file_name()? == "bin" {
                return dir.parent().map(Path::to_path_buf);
            }
            let version = dir.file_name()?.to_str()?;
            let root = dir.parent()?.parent()?.parent()?;
            (version_parts(version).is_some() && dir.parent()? == root.join(unpack::VERSIONS))
                .then(|| root.to_path_buf())
        }
    }
}

pub fn launcher(source: &Source, program: &str) -> Option<PathBuf> {
    let root = source.root.as_deref()?;
    let dir = source.exe.as_deref()?.parent()?;
    let path = root.join("bin").join(program);
    (dir.parent()? == root.join(unpack::VERSIONS) && path.is_file()).then_some(path)
}

fn prune_versions(root: &Path, keep: &[&str]) {
    let Ok(entries) = fs::read_dir(root.join(unpack::VERSIONS)) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if version_parts(&name).is_some() && !keep.contains(&name.as_str()) && entry.path().is_dir()
        {
            remove(&entry.path());
        }
    }
}

fn source(debug: bool, env: impl Fn(&str) -> Option<String>) -> Source {
    let test = |name: &str| env(name).filter(|value| debug && !value.is_empty());
    let exe = test("P99_UPDATE_TEST_EXE")
        .map(PathBuf::from)
        .or_else(|| std::env::current_exe().ok());
    let platform = platform().to_owned();
    let home = crate::paths::home();
    let root = exe
        .as_deref()
        .and_then(|exe| root_of(&platform, exe, home.as_deref()));
    Source {
        feed: test("P99_UPDATE_TEST_FEED")
            .unwrap_or_else(|| FEED.to_owned())
            .trim_end_matches('/')
            .to_owned(),
        key: test("P99_UPDATE_TEST_KEY").unwrap_or_else(|| RELEASE_KEY.to_owned()),
        platform,
        running: crate::VERSION.to_owned(),
        exe,
        root,
        staging: crate::local::data_dir().join("update"),
    }
}

pub fn shipped() -> Source {
    source(cfg!(debug_assertions), |name| std::env::var(name).ok())
}

pub fn packaged(path: &Path) -> bool {
    let shown = path.to_string_lossy();
    PACKAGED.iter().any(|prefix| shown.starts_with(prefix))
}

pub fn packaged_line(path: &Path) -> String {
    format!(
        "{} is under a package manager's folder; update p99 with that package manager",
        path.display()
    )
}

impl Source {
    fn refuse_packaged(&self) -> Result<(), String> {
        match [self.exe.as_deref(), self.root.as_deref()]
            .into_iter()
            .flatten()
            .find(|path| packaged(path))
        {
            Some(path) => Err(packaged_line(path)),
            None => Ok(()),
        }
    }

    fn list(&self) -> String {
        format!("{}/{APP}/{}/{LIST}", self.feed, self.platform)
    }
}

#[derive(Clone, Debug, Deserialize)]
struct List {
    version: String,
    #[serde(default)]
    app: Option<String>,
    #[serde(default)]
    issued: Option<u64>,
    #[serde(default)]
    notes: Option<String>,
    #[serde(default)]
    platforms: BTreeMap<String, Entry>,
    #[serde(default)]
    releases: Vec<Older>,
    #[serde(default)]
    lane: Option<String>,
    #[serde(default)]
    release: Option<String>,
}

#[derive(Clone, Debug, Deserialize)]
struct Older {
    version: String,
    #[serde(default)]
    platforms: BTreeMap<String, Entry>,
}

#[derive(Clone, Debug, Deserialize)]
struct Entry {
    url: String,
    sha256: String,
    size: u64,
    #[serde(default)]
    app: Option<Artifact>,
    #[serde(default)]
    bundle: Option<Artifact>,
}

#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
struct Artifact {
    url: String,
    sha256: String,
    size: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
enum Kind {
    Tree,
    Bundle,
    Installer,
}

fn kind_of(platform: &str) -> Kind {
    match platform {
        "macos-arm64" => Kind::Bundle,
        "windows-x86_64" => Kind::Installer,
        _ => Kind::Tree,
    }
}

impl Entry {
    fn artifact(&self, platform: &str) -> Result<Artifact, String> {
        let found = match kind_of(platform) {
            Kind::Tree => Some(Artifact {
                url: self.url.clone(),
                sha256: self.sha256.clone(),
                size: self.size,
            }),
            Kind::Bundle => self.app.clone(),
            Kind::Installer => self.bundle.clone(),
        };
        let what = match kind_of(platform) {
            Kind::Tree => "archive",
            Kind::Bundle => "app archive",
            Kind::Installer => "installer",
        };
        let found =
            found.ok_or_else(|| format!("the release list names no {what} for {platform}"))?;
        let hex = found.sha256.len() == 64 && found.sha256.bytes().all(|b| b.is_ascii_hexdigit());
        if !hex || found.size == 0 || found.size > unpack::MAX_BYTES {
            return Err(format!(
                "the release list's {what} for {platform} isn't sane"
            ));
        }
        Ok(found)
    }
}

pub fn version_parts(version: &str) -> Option<(Vec<u64>, Option<String>)> {
    let bare = version.trim().trim_start_matches('v');
    let bare = bare.split('+').next()?;
    let (numbers, pre) = match bare.split_once('-') {
        Some((numbers, pre)) => (numbers, Some(pre.to_owned())),
        None => (bare, None),
    };
    let numbers: Vec<u64> = numbers
        .split('.')
        .map(|part| part.parse().ok())
        .collect::<Option<_>>()?;
    matches!(numbers.len(), 2 | 3).then_some((numbers, pre))
}

fn before_lanes(numbers: &[u64]) -> bool {
    numbers.len() == 3 && numbers[0] >= 2
}

fn lane_numbers(mut numbers: Vec<u64>) -> Vec<u64> {
    numbers.resize(3, 0);
    numbers
}

pub fn is_lane(version: &str) -> bool {
    version_parts(version).is_some_and(|(numbers, _)| !before_lanes(&numbers))
}

fn pre_order(a: &str, b: &str) -> std::cmp::Ordering {
    let mut left = a.split('.');
    let mut right = b.split('.');
    loop {
        match (left.next(), right.next()) {
            (None, None) => return std::cmp::Ordering::Equal,
            (None, Some(_)) => return std::cmp::Ordering::Less,
            (Some(_), None) => return std::cmp::Ordering::Greater,
            (Some(x), Some(y)) => {
                let order = match (x.parse::<u64>(), y.parse::<u64>()) {
                    (Ok(x), Ok(y)) => x.cmp(&y),
                    (Ok(_), Err(_)) => std::cmp::Ordering::Less,
                    (Err(_), Ok(_)) => std::cmp::Ordering::Greater,
                    (Err(_), Err(_)) => x.cmp(y),
                };
                if order.is_ne() {
                    return order;
                }
            }
        }
    }
}

pub fn is_newer(version: &str, than: &str) -> bool {
    let (Some((a, a_pre)), Some((b, b_pre))) = (version_parts(version), version_parts(than)) else {
        return false;
    };
    if before_lanes(&a) != before_lanes(&b) {
        return before_lanes(&b);
    }
    match lane_numbers(a).cmp(&lane_numbers(b)) {
        std::cmp::Ordering::Greater => true,
        std::cmp::Ordering::Less => false,
        std::cmp::Ordering::Equal => match (a_pre, b_pre) {
            (None, Some(_)) => true,
            (Some(a), Some(b)) => pre_order(&a, &b).is_gt(),
            _ => false,
        },
    }
}

fn loopback(url: &str) -> bool {
    let rest = url.strip_prefix("http://").unwrap_or_default();
    let host = rest.split(['/', '?']).next().unwrap_or_default();
    let host = host.rsplit_once(':').map_or(host, |(host, _)| host);
    matches!(host, "127.0.0.1" | "localhost" | "[::1]")
}

fn allowed(url: &str) -> Result<(), String> {
    if url.starts_with("https://") || loopback(url) {
        Ok(())
    } else {
        Err(format!("refused {url}: only https is fetched"))
    }
}

fn reach(url: &str, wait: Duration) -> Result<Option<ureq::http::Response<ureq::Body>>, String> {
    allowed(url)?;
    let response = crate::client::http(wait)
        .get(url)
        .header("User-Agent", format!("p99/{}", crate::VERSION))
        .call()
        .map_err(|_| format!("couldn't reach {url}"))?;
    match response.status().as_u16() {
        200 => Ok(Some(response)),
        404 => Ok(None),
        status => Err(format!("{url} answered {status}")),
    }
}

fn read_capped(url: &str, cap: u64) -> Result<Option<Vec<u8>>, String> {
    let Some(mut response) = reach(url, LIST_WAIT)? else {
        return Ok(None);
    };
    response
        .body_mut()
        .with_config()
        .limit(cap)
        .read_to_vec()
        .map(Some)
        .map_err(|_| format!("couldn't reach {url}"))
}

struct Found {
    version: String,
    issued: Option<u64>,
    notes: String,
    entry: Entry,
}

fn day(issued: u64) -> String {
    crate::card::day_name((issued / 86_400) as i64)
}

fn listed(source: &Source) -> Result<Found, String> {
    if source.platform.is_empty() {
        return Err("no P99 release is built for this computer".to_owned());
    }
    let url = source.list();
    let not_published = || format!("no P99 release is published for {}", source.platform);
    let raw = read_capped(&url, LIST_BYTES)?.ok_or_else(not_published)?;
    let signature = read_capped(&format!("{url}.minisig"), SIGNATURE_BYTES)?
        .ok_or_else(|| minisign::BAD.to_owned())?;
    minisign::verify(&raw, &signature, &source.key)?;
    let list: List =
        serde_json::from_slice(&raw).map_err(|_| "the release list didn't parse".to_owned())?;
    if list.app.as_deref() != Some(APP) {
        return Err(format!(
            "the release list isn't {APP}'s, so it was served at the wrong url"
        ));
    }
    let lane = lane_of(&source.platform);
    let candidates: Vec<(&String, &BTreeMap<String, Entry>)> = match &list.release {
        Some(release) => {
            if list.lane.as_deref() != Some(lane) {
                return Err(format!(
                    "the release list isn't the {lane} lane's, so it was served at the wrong url"
                ));
            }
            if !is_lane(release) {
                return Err("the release list didn't parse".to_owned());
            }
            vec![(release, &list.platforms)]
        }
        None => std::iter::once((&list.version, &list.platforms))
            .chain(
                list.releases
                    .iter()
                    .map(|old| (&old.version, &old.platforms)),
            )
            .collect(),
    };
    let mut best: Option<(String, Entry)> = None;
    for (version, platforms) in candidates {
        if version_parts(version).is_none() {
            return Err("the release list didn't parse".to_owned());
        }
        let Some(entry) = platforms.get(&source.platform) else {
            continue;
        };
        if best.as_ref().is_none_or(|(had, _)| is_newer(version, had)) {
            best = Some((version.clone(), entry.clone()));
        }
    }
    let (version, entry) = best.ok_or_else(not_published)?;
    let top = list.release.as_ref().unwrap_or(&list.version);
    let notes = list
        .notes
        .clone()
        .filter(|notes| notes.starts_with("https://") && &version == top)
        .unwrap_or_else(|| notes_url(&source.feed, lane, &version));
    Ok(Found {
        version,
        issued: list.issued,
        notes,
        entry,
    })
}

pub fn notes_url(feed: &str, lane: &str, version: &str) -> String {
    format!("{feed}/{APP}/{lane}/{version}/NOTES.md")
}

pub fn check(source: &Source) -> Result<Checked, String> {
    let found = listed(source)?;
    Ok(Checked {
        current: source.running.clone(),
        available: is_newer(&found.version, &source.running),
        latest: found.version,
        notes: found.notes,
        issued: found.issued.map(day),
    })
}

#[derive(Clone, Debug, Serialize, Deserialize)]
struct Ready {
    version: String,
    platform: String,
    kind: Kind,
    path: String,
}

fn ready_in(dir: &Path) -> Option<Ready> {
    serde_json::from_slice(&fs::read(dir.join(READY)).ok()?).ok()
}

fn staged_dirs(source: &Source) -> Vec<(PathBuf, Ready)> {
    let Ok(entries) = fs::read_dir(&source.staging) else {
        return Vec::new();
    };
    entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|dir| dir.is_dir() && dir.extension().is_none_or(|ext| ext != "part"))
        .filter_map(|dir| ready_in(&dir).map(|ready| (dir, ready)))
        .filter(|(_, ready)| ready.platform == source.platform)
        .collect()
}

fn newest_staged(source: &Source) -> Option<(PathBuf, Ready)> {
    staged_dirs(source)
        .into_iter()
        .filter(|(_, ready)| is_newer(&ready.version, &source.running))
        .reduce(|best, next| {
            if is_newer(&next.1.version, &best.1.version) {
                next
            } else {
                best
            }
        })
}

pub fn staged(source: &Source) -> Option<String> {
    newest_staged(source).map(|(_, ready)| ready.version)
}

fn lock(source: &Source) -> Result<crate::filelock::Held, String> {
    crate::local::private_dir(&source.staging)?;
    let path = source.staging.join("lock");
    let file = File::options()
        .create(true)
        .truncate(false)
        .write(true)
        .open(&path)
        .map_err(|e| format!("{}: {e}", path.display()))?;
    crate::filelock::hold(file, &path)
}

fn file_name(url: &str) -> Result<String, String> {
    let name = url
        .split(['?', '#'])
        .next()
        .and_then(|path| path.rsplit('/').next())
        .unwrap_or_default();
    if name.is_empty()
        || name.starts_with('.')
        || !name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"._+-".contains(&b))
    {
        return Err(format!("the release list names {url}, not a plain file"));
    }
    Ok(name.to_owned())
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn download(artifact: &Artifact, to: &Path) -> Result<(), String> {
    let mut response = reach(&artifact.url, DOWNLOAD_WAIT)?
        .ok_or_else(|| format!("{} isn't there", artifact.url))?;
    let mut out = File::create(to).map_err(|e| format!("{}: {e}", to.display()))?;
    let mut reader = response
        .body_mut()
        .with_config()
        .limit(artifact.size + 1)
        .reader();
    let mut sum = Sha256::new();
    let mut got: u64 = 0;
    let mut buffer = vec![0u8; 64 * 1024];
    loop {
        let n = reader
            .read(&mut buffer)
            .map_err(|_| "the download didn't arrive whole".to_owned())?;
        if n == 0 {
            break;
        }
        got += n as u64;
        if got > artifact.size {
            return Err("the download is larger than the published size".to_owned());
        }
        sum.update(&buffer[..n]);
        out.write_all(&buffer[..n])
            .map_err(|e| format!("{}: {e}", to.display()))?;
    }
    out.sync_all()
        .map_err(|e| format!("{}: {e}", to.display()))?;
    if got != artifact.size {
        return Err("the download didn't arrive whole".to_owned());
    }
    if !hex(&sum.finalize()).eq_ignore_ascii_case(&artifact.sha256) {
        return Err("the checksum doesn't match the published one".to_owned());
    }
    Ok(())
}

fn remove(path: &Path) {
    if path.is_dir() {
        let _ = fs::remove_dir_all(path);
    } else {
        let _ = fs::remove_file(path);
    }
}

fn unpacked(kind: Kind, archive: &Path, part: &Path) -> Result<String, String> {
    match kind {
        Kind::Tree => {
            let tree = part.join("tree");
            let files = unpack::untar(archive, &tree)?;
            for program in unpack::PROGRAMS {
                let wanted = Path::new("bin").join(program);
                if !files.contains(&wanted) {
                    return Err(format!("the archive holds no {program}"));
                }
            }
            remove(archive);
            Ok("tree".to_owned())
        }
        Kind::Bundle => {
            let tops = unpack::unzip(archive, part)?;
            remove(archive);
            match tops.as_slice() {
                [top]
                    if top.extension().is_some_and(|ext| ext == "app")
                        && part.join(top).is_dir() =>
                {
                    Ok(top.to_string_lossy().into_owned())
                }
                _ => Err("the app archive doesn't hold one .app bundle".to_owned()),
            }
        }
        Kind::Installer => {
            let name = archive
                .file_name()
                .map(|name| name.to_string_lossy().into_owned())
                .unwrap_or_default();
            if !name.to_ascii_lowercase().ends_with(".exe") {
                return Err(format!("the installer {name} isn't an .exe"));
            }
            unpack::set_mode(archive, 0o755).map_err(|e| format!("{}: {e}", archive.display()))?;
            Ok(name)
        }
    }
}

pub fn download_and_stage(source: &Source) -> Result<Option<String>, String> {
    source.refuse_packaged()?;
    if source.root.is_none() {
        return Err("can't tell where P99 is installed, so nothing was staged".to_owned());
    }
    let found = listed(source)?;
    if !is_newer(&found.version, &source.running) {
        return Ok(None);
    }
    let _held = lock(source)?;
    if staged(source).as_deref() == Some(found.version.as_str()) {
        return Ok(Some(found.version));
    }
    let kind = kind_of(&source.platform);
    let artifact = found.entry.artifact(&source.platform)?;
    let name = file_name(&artifact.url)?;
    let part = source.staging.join(format!("{}.part", found.version));
    remove(&part);
    crate::local::private_dir(&part)?;
    let staged = (|| {
        let archive = part.join(&name);
        download(&artifact, &archive)?;
        let path = unpacked(kind, &archive, &part)?;
        let ready = Ready {
            version: found.version.clone(),
            platform: source.platform.clone(),
            kind,
            path,
        };
        let text = serde_json::to_vec_pretty(&ready).map_err(|e| e.to_string())?;
        crate::paths::write_private(&part.join(READY), &text)?;
        let done = source.staging.join(&found.version);
        remove(&done);
        fs::rename(&part, &done).map_err(|e| format!("{}: {e}", done.display()))
    })();
    if let Err(why) = staged {
        remove(&part);
        return Err(why);
    }
    for (dir, ready) in staged_dirs(source) {
        if ready.version != found.version {
            remove(&dir);
        }
    }
    Ok(Some(found.version))
}

fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |since| since.as_secs())
}

fn files_under(dir: &Path, rel: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = fs::read_dir(dir.join(rel)) else {
        return;
    };
    for entry in entries.flatten() {
        let next = rel.join(entry.file_name());
        if entry.file_type().is_ok_and(|kind| kind.is_dir()) {
            files_under(dir, &next, out);
        } else {
            out.push(next);
        }
    }
}

fn beside(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(suffix);
    PathBuf::from(name)
}

fn put_tree(tree: &Path, root: &Path) -> Result<(), String> {
    let mut files = Vec::new();
    files_under(tree, Path::new(""), &mut files);
    files.sort_by_key(|rel| rel.starts_with("bin"));
    for rel in files {
        let from = tree.join(&rel);
        let to = root.join(&rel);
        if let Some(parent) = to.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("{}: {e}", parent.display()))?;
        }
        let next = beside(&to, ".p99-new");
        remove(&next);
        if fs::rename(&from, &next).is_err() {
            fs::copy(&from, &next).map_err(|e| format!("{}: {e}", next.display()))?;
        }
        fs::rename(&next, &to).map_err(|e| {
            remove(&next);
            format!("{} isn't writable by this user: {e}", to.display())
        })?;
    }
    Ok(())
}

fn copy_tree(from: &Path, to: &Path) -> Result<(), String> {
    let kind = fs::symlink_metadata(from).map_err(|e| format!("{}: {e}", from.display()))?;
    if kind.file_type().is_symlink() {
        #[cfg(unix)]
        {
            let target = fs::read_link(from).map_err(|e| format!("{}: {e}", from.display()))?;
            return std::os::unix::fs::symlink(target, to)
                .map_err(|e| format!("{}: {e}", to.display()));
        }
    }
    if kind.is_dir() {
        fs::create_dir_all(to).map_err(|e| format!("{}: {e}", to.display()))?;
        for entry in fs::read_dir(from).map_err(|e| format!("{}: {e}", from.display()))? {
            let entry = entry.map_err(|e| e.to_string())?;
            copy_tree(&entry.path(), &to.join(entry.file_name()))?;
        }
        return Ok(());
    }
    fs::copy(from, to)
        .map(|_| ())
        .map_err(|e| format!("{}: {e}", to.display()))
}

fn swap_bundle(staged: &Path, bundle: &Path) -> Result<(), String> {
    let next = beside(bundle, ".p99-new");
    let old = beside(bundle, ".p99-old");
    remove(&next);
    remove(&old);
    if fs::rename(staged, &next).is_err() {
        copy_tree(staged, &next).inspect_err(|_| remove(&next))?;
    }
    let had = bundle.exists();
    if had {
        fs::rename(bundle, &old).map_err(|e| {
            remove(&next);
            format!("{} isn't writable by this user: {e}", bundle.display())
        })?;
    }
    if let Err(e) = fs::rename(&next, bundle) {
        if had {
            let _ = fs::rename(&old, bundle);
        }
        remove(&next);
        return Err(format!(
            "{} isn't writable by this user: {e}",
            bundle.display()
        ));
    }
    remove(&old);
    unquarantine(bundle);
    Ok(())
}

#[cfg(target_os = "macos")]
fn unquarantine(bundle: &Path) {
    let _ = std::process::Command::new("/usr/bin/xattr")
        .args(["-dr", "com.apple.quarantine"])
        .arg(bundle)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status();
}

#[cfg(not(target_os = "macos"))]
fn unquarantine(_bundle: &Path) {}

pub fn refresh_skill(p99: &Path) -> bool {
    if !p99.is_file() {
        return false;
    }
    let mut run = std::process::Command::new(p99);
    run.args(["skill", "install"])
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null());
    quiet(&mut run);
    run.status().is_ok_and(|status| status.success())
}

fn quiet(_command: &mut std::process::Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        _command.creation_flags(0x0800_0000 | 0x0000_0008);
    }
}

fn launch(installer: &Path, open: bool) -> Result<(), String> {
    let mut run = std::process::Command::new(installer);
    run.arg("/S")
        .args(open.then_some("/OPEN"))
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null());
    quiet(&mut run);
    run.spawn()
        .map(|_| ())
        .map_err(|e| format!("the P99 installer didn't start: {e}"))
}

fn drop_stale(source: &Source) {
    for (dir, ready) in staged_dirs(source) {
        if !is_newer(&ready.version, &source.running) {
            remove(&dir);
        }
    }
}

pub fn apply_staged_at_start(source: &Source) -> Result<Option<String>, String> {
    if !source.staging.is_dir() {
        return Ok(None);
    }
    let _held = lock(source)?;
    drop_stale(source);
    let Some((dir, ready)) = newest_staged(source) else {
        return Ok(None);
    };
    source.refuse_packaged()?;
    let root = source
        .root
        .as_deref()
        .ok_or("can't tell where P99 is installed, so the staged update waits")?;
    let staged = dir.join(&ready.path);
    match ready.kind {
        Kind::Tree => {
            put_tree(&staged, root)?;
            remove(&dir);
            let here = source
                .exe
                .as_deref()
                .and_then(Path::parent)
                .and_then(Path::file_name)
                .map(|name| name.to_string_lossy().into_owned())
                .unwrap_or_default();
            prune_versions(root, &[&ready.version, &source.running, &here]);
            refresh_skill(&root.join("bin").join("p99"));
        }
        Kind::Bundle => {
            swap_bundle(&staged, root)?;
            remove(&dir);
            refresh_skill(&root.join("Contents").join("MacOS").join("p99"));
        }
        Kind::Installer => {
            let marker = dir.join(LAUNCHED);
            let recent = fs::read_to_string(&marker)
                .ok()
                .and_then(|text| text.trim().parse::<u64>().ok())
                .is_some_and(|at| now().saturating_sub(at) < RELAUNCH_AFTER);
            if recent {
                return Ok(None);
            }
            crate::paths::write_private(&marker, now().to_string().as_bytes())?;
            let open = source
                .exe
                .as_deref()
                .and_then(Path::file_stem)
                .is_some_and(|name| name == APP);
            launch(&staged, open)?;
        }
    }
    Ok(Some(ready.version))
}

pub fn auto_pass(source: &Source, auto: bool) -> Option<Outcome> {
    let checked = match check(source) {
        Ok(checked) => checked,
        Err(why) => return Some(Outcome::Failed { why }),
    };
    if !checked.available {
        return None;
    }
    if !auto {
        return Some(Outcome::Available {
            version: checked.latest,
        });
    }
    Some(match download_and_stage(source) {
        Ok(Some(version)) => Outcome::Staged { version },
        Ok(None) => return None,
        Err(why) => Outcome::Failed { why },
    })
}
