mod keep;
mod tar;

use std::collections::BTreeMap;
use std::fs::{self, File, OpenOptions};
use std::io::IsTerminal;
use std::path::{Path, PathBuf};

use p99::filelock::{Held, try_hold};
use p99::paths::{Kind, base, expand};
use serde_json::{Value, json};

use crate::cli::Global;
use crate::client::now;
use crate::config::{Account, Config, Secret};
use crate::export::{clear, flat, ident, local, place};
use crate::profiles::STORE;
use crate::wire::{out, print_json};
use keep::{Kept, Night, Place, day, last_with, part_of, spaces_of, stamp};

const PAUSES: [u64; 3] = [60, 300, 900];
const LATE: i64 = 36 * 3600;
const NEWEST: &str = "newest";

#[derive(Debug, clap::Args)]
pub struct BackupArgs {
    #[arg(
        long,
        conflicts_with_all = ["verify", "restore", "dry_run", "folder", "to"],
        help = "how the last night went, the whole nights there are and what is wrong now; copies nothing"
    )]
    pub status: bool,
    #[arg(
        long,
        conflicts_with_all = ["restore", "dry_run", "folder"],
        help = "open the newest whole night and check every table and file against its own list; the private key comes on standard input"
    )]
    pub verify: bool,
    #[arg(
        long,
        value_name = "NIGHT",
        requires = "into",
        conflicts_with_all = ["dry_run", "folder"],
        help = "bring a night back, by its stamp or newest, into the empty folder --into names; the private key comes on standard input. It changes no space: p99 restore does that"
    )]
    pub restore: Option<String>,
    #[arg(
        long,
        value_name = "DIR",
        requires = "restore",
        help = "the empty folder a night comes back into"
    )]
    pub into: Option<PathBuf>,
    #[arg(
        long,
        conflicts_with = "folder",
        help = "say what a night would hold and where it would go; asks Cloudflare nothing and writes nothing"
    )]
    pub dry_run: bool,
    #[arg(
        long,
        value_name = "DIR",
        conflicts_with = "folder",
        help = "a trial: use this folder instead of the one set, with no mount to check, no old night removed and nothing remembered for --status"
    )]
    pub to: Option<PathBuf>,
    #[arg(
        long,
        value_name = "DIR",
        help = "set the folder the nights are kept in, with --mount and --recipient, and copy nothing now"
    )]
    pub folder: Option<PathBuf>,
    #[arg(
        long,
        value_name = "DIR",
        requires = "folder",
        help = "with --folder: the mount point it is under; nothing is written while that is not mounted"
    )]
    pub mount: Option<PathBuf>,
    #[arg(
        long,
        value_name = "FILE",
        help = "with --folder or --to: the file with the age public key (age1…) the nights are encrypted to"
    )]
    pub recipient: Option<PathBuf>,
}

pub fn run(args: &BackupArgs, global: &Global) -> Result<(), String> {
    let done = asked(args, global);
    let value = match done {
        Ok(value) => value,
        Err(why) if global.json => json!({ "ok": false, "warnings": [why] }),
        Err(why) => return Err(why),
    };
    if global.json {
        print_json(&value)?;
    } else {
        told(&value);
    }
    if value["ok"] == true {
        return Ok(());
    }
    Err(match value["warnings"].as_array().map_or(0, Vec::len) {
        1 => "there is a warning".to_owned(),
        n => format!("there are {n} warnings"),
    })
}

fn asked(args: &BackupArgs, global: &Global) -> Result<Value, String> {
    if global.account.is_some() {
        return Err("a night holds every space; leave --space out".into());
    }
    if args.recipient.is_some() && args.folder.is_none() && args.to.is_none() {
        return Err("--recipient goes with --folder or --to".into());
    }
    if let Some(folder) = &args.folder {
        return set(folder, args);
    }
    let set = Place::load()?;
    let place = match (&args.to, set) {
        (Some(to), set) => Place {
            folder: whole_path(to)?,
            mount: None,
            recipient: match &args.recipient {
                Some(file) => Some(whole_path(file)?),
                None => set.and_then(|p| p.recipient),
            },
            trial: true,
        },
        (None, Some(set)) => set,
        (None, None) => {
            return Err("no backup folder is set yet: p99 backup --folder <folder> --mount <mount point> --recipient <file with the age1… key>".into());
        }
    };
    if args.status {
        return Ok(status(&place));
    }
    if args.verify {
        let key = key()?;
        let _held = alone()?;
        return verify(&place, &key);
    }
    if let (Some(night), Some(into)) = (&args.restore, &args.into) {
        let key = key()?;
        let _held = alone()?;
        return restore(&place, night, &whole_path(into)?, &key);
    }
    let config = Config::load()?;
    if args.dry_run {
        return Ok(would(&place, &config));
    }
    let _held = alone()?;
    night(&place, &config)
}

fn whole_path(path: &Path) -> Result<PathBuf, String> {
    let path = path.to_str().map_or(path.to_path_buf(), expand);
    std::path::absolute(&path).map_err(|e| format!("{}: {e}", path.display()))
}

fn set(folder: &Path, args: &BackupArgs) -> Result<Value, String> {
    let mut place = Place {
        folder: whole_path(folder)?,
        ..Place::load()?.unwrap_or_default()
    };
    if let Some(file) = &args.recipient {
        place.recipient = Some(whole_path(file)?);
    }
    place.mount = args.mount.as_deref().map(whole_path).transpose()?;
    place.recipient()?;
    if let Some(mount) = &place.mount
        && (!place.folder.starts_with(mount) || place.folder == *mount)
    {
        return Err(format!(
            "{} is not under {}",
            place.folder.display(),
            mount.display()
        ));
    }
    place.save()?;
    Ok(json!({
        "ok": true, "set": keep::settings_file(), "folder": place.folder,
        "mount": place.mount, "recipient": place.recipient, "warnings": [],
    }))
}

fn state_dir() -> PathBuf {
    base(Kind::State).join("p99")
}

fn state_file() -> PathBuf {
    state_dir().join("backup.json")
}

fn made(dir: &Path) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))
}

fn lock() -> Result<Option<Held>, String> {
    let path = state_dir().join("backup.lock");
    made(&state_dir())?;
    let file = OpenOptions::new()
        .create(true)
        .truncate(false)
        .write(true)
        .open(&path)
        .map_err(|e| format!("{}: {e}", path.display()))?;
    try_hold(file, &path)
}

fn alone() -> Result<Held, String> {
    lock()?.ok_or_else(|| "another p99 backup is running; try again when it is done".to_owned())
}

struct Stage(PathBuf);

impl Stage {
    fn new() -> Result<Stage, String> {
        let dir = base(Kind::Cache).join("p99").join("backup");
        clear(&dir)?;
        made(&dir)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&dir, fs::Permissions::from_mode(0o700))
                .map_err(|e| format!("{}: {e}", dir.display()))?;
        }
        Ok(Stage(dir))
    }
}

impl Drop for Stage {
    fn drop(&mut self) {
        let _ = clear(&self.0);
    }
}

fn key() -> Result<String, String> {
    let ask = "the private key comes on standard input: <a command that prints it> | p99 backup …";
    let input = std::io::stdin();
    if input.is_terminal() {
        return Err(ask.into());
    }
    std::io::read_to_string(input)
        .map_err(|_| "the key could not be read from standard input".to_owned())?
        .lines()
        .map(str::trim)
        .find(|l| l.starts_with("AGE-SECRET-KEY-"))
        .map(str::to_owned)
        .ok_or_else(|| ask.to_owned())
}

fn mine(config: &Config) -> (Vec<(&String, &Account)>, Vec<&String>) {
    let (mine, joined): (Vec<_>, Vec<_>) = config
        .accounts
        .iter()
        .partition(|(_, space)| !space.account_id.is_empty());
    (mine, joined.into_iter().map(|(name, _)| name).collect())
}

fn unready(place: &Place) -> Vec<String> {
    [
        place.ready().err(),
        place.recipient().err(),
        keep::sealer().err(),
    ]
    .into_iter()
    .flatten()
    .collect()
}

fn would(place: &Place, config: &Config) -> Value {
    let (spaces, joined) = mine(config);
    let mut warnings = unready(place);
    if spaces.is_empty() {
        warnings.push(NO_SPACE.into());
    }
    let names: Vec<Value> = spaces
        .iter()
        .map(|(name, _)| (name.as_str(), ""))
        .chain([(STORE, "when one of these accounts holds it")])
        .map(|(name, said)| json!({ "space": name, "state": "would be kept", "said": said }))
        .collect();
    json!({
        "ok": warnings.is_empty(), "dry_run": true, "folder": place.folder,
        "spaces": names, "joined": joined, "warnings": warnings,
    })
}

const NO_SPACE: &str = "no space of yours is set up here, so there is nothing to keep";

fn one(
    place: &Place,
    program: &Path,
    stage: &Path,
    config: &Config,
    name: &str,
    at: &str,
) -> Result<Option<(Value, Vec<Kept>)>, String> {
    let store;
    let (account, token, left_out) = if name == STORE {
        let Some(found) = crate::profiles::store(config)? else {
            return Ok(None);
        };
        store = Account {
            account_id: found.account,
            database: STORE.into(),
            database_id: found.database,
            bucket: STORE.into(),
            ..Account::default()
        };
        (&store, Secret::Text(found.token), "")
    } else {
        let account = config
            .accounts
            .get(name)
            .ok_or_else(|| "it is no longer in the config".to_owned())?;
        (account, account.token.clone(), crate::export::LEFT_OUT)
    };
    let dir = stage.join("night");
    clear(&dir)?;
    made(&dir)?;
    let done = flat(
        name,
        account,
        || crate::config::secret(&token),
        &dir,
        left_out,
    )?;
    let plain = |kind: &str, ext: &str| dir.join(format!("{name}-{kind}.{ext}"));
    agrees(
        &plain("d1", "sql"),
        &plain("files", "tar"),
        &plain("manifest", "json"),
    )?;
    let recipient = place.recipient()?;
    let mut kept = Vec::new();
    for (kind, ext) in keep::KINDS {
        let from = plain(kind, ext);
        let sealed = dir.join(format!("{kind}.age"));
        keep::seal(program, recipient, &from, &sealed)?;
        fs::remove_file(&from).map_err(|e| format!("{}: {e}", from.display()))?;
        kept.push(place.put(&sealed, &format!("{name}-{kind}-{at}.{ext}.age"))?);
        fs::remove_file(&sealed).map_err(|e| format!("{}: {e}", sealed.display()))?;
    }
    clear(&dir)?;
    let row = json!({
        "space": name, "state": "kept", "said": "", "tables": done.tables, "rows": done.rows,
        "files": done.files.objects.len(), "bytes": done.files.bytes,
    });
    Ok(Some((row, kept)))
}

fn remember(place: &Place, value: &Value) -> Result<(), String> {
    if place.trial {
        return Ok(());
    }
    made(&state_dir())?;
    let text = crate::wire::pretty(value)?;
    p99::paths::write_private(&state_file(), text.as_bytes())
}

fn remembered() -> Value {
    fs::read(state_file())
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or(Value::Null)
}

fn night(place: &Place, config: &Config) -> Result<Value, String> {
    let started = now();
    let at = stamp(started);
    let last_good = remembered()["last_good"].clone();
    let (spaces, joined) = mine(config);
    let mut said = json!({
        "ok": false, "at": crate::card::iso(started), "ended": null, "stamp": at,
        "folder": place.folder, "trial": place.trial, "spaces": [], "joined": joined,
        "last_good": last_good, "warnings": [],
    });
    let mut warnings = unready(place);
    if spaces.is_empty() {
        warnings.push(NO_SPACE.into());
    }
    if spaces.iter().any(|(name, _)| *name == STORE) {
        warnings.push(format!(
            "a space here is called {STORE}, the profile store's own name, so nothing was kept; give the space another name"
        ));
    }
    if warnings.is_empty() {
        remember(place, &said)?;
        let names: Vec<&str> = spaces
            .iter()
            .map(|(name, _)| name.as_str())
            .chain([STORE])
            .collect();
        said["spaces"] = json!(keep_all(place, config, &names, &at, &mut warnings)?);
        if !place.trial {
            match place.prune(started) {
                Ok(aged) => warnings.extend(aged),
                Err(why) => warnings.push(format!("the old nights were not looked at: {why}")),
            }
        }
    }
    let ended = crate::card::iso(now());
    if warnings.is_empty() {
        said["last_good"] = json!(ended);
    }
    said["ok"] = json!(warnings.is_empty());
    said["ended"] = json!(ended);
    said["warnings"] = json!(warnings);
    remember(place, &said)?;
    Ok(said)
}

fn keep_all(
    place: &Place,
    config: &Config,
    names: &[&str],
    at: &str,
    warnings: &mut Vec<String>,
) -> Result<Vec<Value>, String> {
    let stage = Stage::new()?;
    let program = keep::sealer()?;
    let before = place.nights().unwrap_or_default();
    let mut rows: BTreeMap<usize, Value> = BTreeMap::new();
    let mut kept: BTreeMap<usize, Vec<Kept>> = BTreeMap::new();
    let mut left: Vec<usize> = (0..names.len()).collect();
    let mut pauses = PAUSES.into_iter();
    loop {
        left.retain(|&i| {
            let name = names[i];
            match one(place, &program, &stage.0, config, name, at) {
                Ok(Some((row, files))) => {
                    rows.insert(i, row);
                    kept.insert(i, files);
                    false
                }
                Ok(None) => {
                    rows.remove(&i);
                    false
                }
                Err(why) => {
                    eprintln!("p99: {name} is not kept: {why}");
                    rows.insert(
                        i,
                        json!({ "space": name, "state": "failed", "said": crate::cli::calm(why) }),
                    );
                    true
                }
            }
        });
        if left.is_empty() {
            break;
        }
        let Some(pause) = pauses.next() else {
            break;
        };
        eprintln!(
            "p99: {} not kept yet, trying again in {} min",
            left.len(),
            pause / 60
        );
        p99::pace::pause(std::time::Duration::from_secs(pause));
    }
    for i in &left {
        warnings.push(format!(
            "{} is not kept tonight: {}",
            names[*i],
            rows[i]["said"].as_str().unwrap_or_default()
        ));
    }
    if left.is_empty() {
        let lines = kept.keys().map(|&i| names[i].to_owned()).collect();
        let files = kept.into_values().flatten().collect();
        if let Err(why) = place.write_night(&stage.0, at, lines, files) {
            warnings.push(format!("the list of this night's files is not kept: {why}"));
        } else if let Some(last) = before.last() {
            for space in spaces_of(last) {
                let there = rows.values().any(|row| row["space"] == space);
                if !there {
                    warnings.push(format!(
                        "{space} is in the night of {} and no longer here; its last night stays",
                        day(&last.stamp)
                    ));
                }
            }
        }
    }
    Ok(rows.into_values().collect())
}

fn status(place: &Place) -> Value {
    let mut said = remembered();
    if !said.is_object() {
        said = json!({ "ok": false, "at": null, "ended": null, "stamp": null, "spaces": [], "last_good": null, "warnings": [] });
    }
    let mut warnings: Vec<String> = said["warnings"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|w| w.as_str().map(str::to_owned))
        .collect();
    let running = matches!(lock(), Ok(None));
    match said["at"].as_str().and_then(p99::card::rfc3339) {
        None => warnings.push("no night has been kept from here yet".into()),
        Some(at) => {
            if said["ended"].is_null() && !running {
                warnings.push("the last night was cut short".into());
            }
            if now() - at > LATE {
                warnings.push(format!(
                    "no night has started since {}",
                    crate::card::iso(at)
                ));
            }
        }
    }
    let nights = match place.ready().and_then(|()| place.nights()) {
        Ok(nights) => nights,
        Err(why) => {
            warnings.push(why);
            Vec::new()
        }
    };
    let newest = nights.last().map(|n| n.stamp.as_str());
    let older: BTreeMap<&str, &str> = last_with(&nights)
        .into_iter()
        .filter(|(_, at)| Some(*at) != newest)
        .collect();
    said["older"] = json!(older);
    said["nights"] = json!(nights.iter().map(|n| &n.stamp).collect::<Vec<_>>());
    said["folder"] = json!(place.folder);
    said["running"] = json!(running);
    said["ok"] = json!(warnings.is_empty());
    said["warnings"] = json!(warnings);
    said
}

fn agrees(sql: &Path, tar: &Path, manifest: &Path) -> Result<(), String> {
    let text =
        |path: &Path| fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()));
    let list: Value =
        serde_json::from_str(&text(manifest)?).map_err(|e| format!("its list: {e}"))?;
    let tables = list["tables"]
        .as_object()
        .ok_or("its list counts no tables")?;
    let objects = list["objects"]
        .as_object()
        .ok_or("its list names no files")?;
    let db = rusqlite::Connection::open_in_memory().map_err(|e| e.to_string())?;
    let dump = text(sql)?;
    db.execute_batch("PRAGMA foreign_keys=OFF")
        .and_then(|()| db.execute_batch(&dump))
        .map_err(|e| format!("its tables do not load: {e}"))?;
    for (table, want) in tables {
        if table.starts_with("sqlite_") || table.starts_with("_cf_") {
            continue;
        }
        let got: Option<i64> = db
            .query_row(&format!("SELECT count(*) FROM {}", ident(table)), [], |r| {
                r.get(0)
            })
            .ok();
        if got.is_none() || got != want.as_i64() {
            return Err(format!(
                "the table {table} holds {} rows and its list says {want}",
                got.map_or("no".to_owned(), |n| n.to_string())
            ));
        }
    }
    let mut left: BTreeMap<&str, Option<u64>> = objects
        .iter()
        .map(|(key, o)| (key.as_str(), o["size"].as_u64()))
        .collect();
    let file = File::open(tar).map_err(|e| format!("{}: {e}", tar.display()))?;
    tar::read(std::io::BufReader::new(file), |name, size, _| {
        match left.remove(name) {
            Some(want) if want == Some(size) => Ok(()),
            Some(_) => Err(format!(
                "the file {name} has another size than its list says"
            )),
            None => Err(format!("the file {name} is not in its list")),
        }
    })?;
    match left.keys().next() {
        None => Ok(()),
        Some(name) => Err(format!(
            "{} of its files are missing, {name} first",
            left.len()
        )),
    }
}

fn opened(
    place: &Place,
    night: &Night,
    key: &str,
    mut each: impl FnMut(&str, &Path) -> Result<(), String>,
) -> Result<(Vec<Value>, Vec<String>), String> {
    let stage = Stage::new()?;
    let program = keep::sealer()?;
    let mut spaces: BTreeMap<&str, Vec<&Kept>> = BTreeMap::new();
    let mut warnings = Vec::new();
    for file in &night.files {
        match part_of(&file.name, &night.stamp) {
            Some((space, _)) => spaces.entry(space).or_default().push(file),
            None => warnings.push(format!("{} is nothing P99 can read", file.name)),
        }
    }
    let mut rows = Vec::new();
    for (space, files) in spaces {
        let dir = stage.0.join("night");
        clear(&dir)?;
        made(&dir)?;
        let done = (|| {
            for file in files {
                let (_, kind) = part_of(&file.name, &night.stamp).unwrap_or_default();
                let sealed = dir.join("sealed");
                let (bytes, sum) = keep::fetch(&place.folder.join(&file.name), &sealed)?;
                if bytes != file.bytes || sum != file.sum {
                    return Err(format!("{} is not the file that was written", file.name));
                }
                keep::unseal(&program, key, &sealed, &dir.join(kind))
                    .map_err(|why| format!("{}: {why}", file.name))?;
                fs::remove_file(&sealed).map_err(|e| e.to_string())?;
            }
            agrees(&dir.join("d1"), &dir.join("files"), &dir.join("manifest"))
        })();
        let brought = each(space, &dir);
        let why = done.err().or(brought.err());
        rows.push(json!({
            "space": space,
            "state": if why.is_some() { "failed" } else { "whole" },
            "said": why.clone().unwrap_or_default(),
        }));
        warnings.extend(why.map(|why| format!("{space}: {why}")));
    }
    Ok((rows, warnings))
}

fn find(place: &Place, wanted: &str) -> Result<Night, String> {
    place.ready()?;
    let mut nights = place.nights()?;
    let there: Vec<String> = nights.iter().map(|n| n.stamp.clone()).collect();
    let at = match wanted {
        NEWEST => nights.len().checked_sub(1),
        stamp => there.iter().position(|s| s == stamp),
    };
    match at {
        Some(at) => Ok(nights.swap_remove(at)),
        None if there.is_empty() => Err(format!(
            "there is no whole night in {}",
            place.folder.display()
        )),
        None => Err(format!(
            "there is no whole night {wanted}; there are: {}",
            there.join(", ")
        )),
    }
}

fn verify(place: &Place, key: &str) -> Result<Value, String> {
    let night = find(place, NEWEST)?;
    let (spaces, warnings) = opened(place, &night, key, |_, _| Ok(()))?;
    Ok(json!({
        "ok": warnings.is_empty(), "verified": night.stamp, "folder": place.folder,
        "spaces": spaces, "warnings": warnings,
    }))
}

fn restore(place: &Place, wanted: &str, into: &Path, key: &str) -> Result<Value, String> {
    let empty = match fs::read_dir(into) {
        Ok(mut all) => all.next().is_none(),
        Err(e) => e.kind() == std::io::ErrorKind::NotFound,
    };
    if !empty {
        return Err(format!("{} is not an empty folder", into.display()));
    }
    let night = find(place, wanted)?;
    made(into)?;
    let (spaces, warnings) = opened(place, &night, key, |space, dir| {
        for (kind, name) in [
            ("d1", format!("{space}-d1.sql")),
            ("manifest", format!("{space}-manifest.json")),
        ] {
            let Ok(mut from) = File::open(dir.join(kind)) else {
                continue;
            };
            self::place(&into.join(&name), |out| {
                std::io::copy(&mut from, out)
                    .map(drop)
                    .map_err(|e| format!("{name}: {e}"))
            })?;
        }
        let root = into.join(format!("{space}-files"));
        made(&root)?;
        let Ok(from) = File::open(dir.join("files")) else {
            return Ok(());
        };
        tar::read(std::io::BufReader::new(from), |name, _, body| {
            let to = local(&root, name).ok_or_else(|| format!("{name}: not a file name"))?;
            self::place(&to, |out| {
                std::io::copy(body, out)
                    .map(drop)
                    .map_err(|e| format!("{name}: {e}"))
            })
        })
    })?;
    Ok(json!({
        "ok": warnings.is_empty(), "restored": night.stamp, "into": into,
        "spaces": spaces, "warnings": warnings,
    }))
}

fn told(value: &Value) {
    let text = |value: &Value| value.as_str().unwrap_or("").to_owned();
    if value["set"].is_string() {
        out!(
            "the nights go into {}, encrypted to {}{}",
            text(&value["folder"]),
            text(&value["recipient"]),
            match value["mount"].as_str() {
                Some(mount) => format!(", only while {mount} is mounted"),
                None => String::new(),
            }
        );
        return;
    }
    for row in value["spaces"].as_array().into_iter().flatten() {
        out!(
            "{}: {}{}{}",
            text(&row["space"]),
            text(&row["state"]),
            match (row["tables"].as_u64(), row["rows"].as_u64()) {
                (Some(tables), Some(rows)) => format!(
                    ", {tables} tables, {rows} rows, {} files, {} bytes",
                    row["files"], row["bytes"]
                ),
                _ => String::new(),
            },
            match row["said"].as_str() {
                None | Some("") => String::new(),
                Some(said) => format!(": {said}"),
            }
        );
    }
    for name in value["joined"].as_array().into_iter().flatten() {
        out!("{}: joined, not yours to keep", text(name));
    }
    if let Some(at) = value["restored"].as_str() {
        out!("the night {at} is in {}", text(&value["into"]));
    } else if let Some(at) = value["verified"].as_str() {
        out!("looked at the night {at} in {}", text(&value["folder"]));
    } else if value["dry_run"] == true {
        out!("into {}", text(&value["folder"]));
    } else {
        out!(
            "the night {} in {}; last one without a warning {}",
            value["stamp"].as_str().unwrap_or("none"),
            text(&value["folder"]),
            value["last_good"].as_str().unwrap_or("none")
        );
    }
    if let Some(nights) = value["nights"].as_array() {
        out!(
            "whole nights: {}",
            match nights.len() {
                0 => "none".to_owned(),
                n => format!("{n}, from {} to {}", text(&nights[0]), text(&nights[n - 1])),
            }
        );
    }
    for (space, at) in value["older"].as_object().into_iter().flatten() {
        out!("{space}: last kept in the night {}", text(at));
    }
    for warning in value["warnings"].as_array().into_iter().flatten() {
        out!("warning: {}", text(warning));
    }
}
