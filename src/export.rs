use std::borrow::Cow;
use std::collections::BTreeMap;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::Instant;

use serde_json::{Map, Value, json};

use crate::cli::Global;
use crate::cloudflare::Cloudflare;
use crate::config::{Account, Config};

#[derive(Debug, clap::Args)]
pub struct ExportArgs {
    #[arg(
        long,
        value_name = "DIR",
        help = "the folder the dump goes into (d1.sql, r2/ and manifest.json); one holding an earlier dump is brought up to date, fetching only the files that changed"
    )]
    pub to: PathBuf,
    #[arg(
        long,
        help = "every space in the config, each with the token its own entry names (P99_TOKEN isn't read): <space>-d1.sql, <space>-files.tar and <space>-manifest.json in the folder"
    )]
    pub all: bool,
}

const PAGE_ROWS: usize = 500;
pub const LEFT_OUT: &str = "backups/";
const PART: &str = ".p99-part";

const Q_SCHEMA: &str = "SELECT type, name, sql FROM sqlite_master WHERE substr(name, 1, 4) <> '_cf_' AND (substr(name, 1, 7) <> 'sqlite_' OR name = 'sqlite_sequence') ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 WHEN 'view' THEN 2 ELSE 3 END, name";

pub struct Files {
    pub objects: BTreeMap<String, Value>,
    pub bytes: u64,
    fetched: usize,
    unchanged: usize,
    removed: usize,
    unsafe_keys: Vec<String>,
}

pub fn run(args: &ExportArgs, global: &Global) -> Result<(), String> {
    if args.all && global.account.is_some() {
        return Err("--all takes every space; leave --space out".into());
    }
    let config = Config::load()?;
    if args.all {
        return every(&config, &args.to, global.json);
    }
    let (name, account) = config.account(global.account.as_deref())?;
    let token = crate::config::token(account)?;
    let done = dump(name, account, &token, &args.to, LEFT_OUT)?;
    if global.json {
        crate::wire::print_json(&done.report(&args.to))?;
    } else {
        println!(
            "{name}: d1.sql holds {} tables and {} rows; r2/ holds {} files, {} bytes ({} fetched, {} unchanged, {} removed); written to {} in {:.1} s",
            done.tables,
            done.rows,
            done.files.objects.len(),
            done.files.bytes,
            done.files.fetched,
            done.files.unchanged,
            done.files.removed,
            args.to.display(),
            done.seconds,
        );
    }
    done.complete()
}

fn every(config: &Config, dir: &Path, as_json: bool) -> Result<(), String> {
    if config.accounts.is_empty() {
        return Err("no space yet; run p99 setup".into());
    }
    fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    let mut reports = Vec::new();
    let mut failed = Vec::new();
    let spaces: Vec<(&String, &Account)> = config.accounts.iter().collect();
    let heard = crate::cli::each_space(&spaces, |(name, account)| {
        flat(
            name,
            account,
            || crate::config::secret(&account.token),
            dir,
            LEFT_OUT,
        )
    });
    for ((name, _), done) in heard {
        match done {
            Ok(done) => {
                if !as_json {
                    println!(
                        "{name}: {name}-d1.sql holds {} tables and {} rows; {name}-files.tar holds {} files, {} bytes; written to {} in {:.1} s",
                        done.tables,
                        done.rows,
                        done.files.objects.len(),
                        done.files.bytes,
                        dir.display(),
                        done.seconds,
                    );
                }
                reports.push(done.report(dir));
            }
            Err(why) => {
                eprintln!("p99: {name} is incomplete, so none of its files are left: {why}");
                reports.push(json!({ "space": name, "error": why }));
                failed.push(name.as_str());
            }
        }
    }
    if as_json {
        crate::wire::print_json(&json!({ "to": dir.display().to_string(), "spaces": reports }))?;
    }
    if failed.is_empty() {
        Ok(())
    } else {
        Err(format!("not exported: {}", failed.join(", ")))
    }
}

pub fn flat(
    name: &str,
    account: &Account,
    token: impl FnOnce() -> Result<String, String>,
    dir: &Path,
    left_out: &str,
) -> Result<Done, String> {
    if local(dir, name).is_none_or(|path| path.parent() != Some(dir)) {
        return Err("the space's name can't be part of a file name".into());
    }
    let [sql, tar, manifest] =
        ["d1.sql", "files.tar", "manifest.json"].map(|file| dir.join(format!("{name}-{file}")));
    let stage = dir.join(format!(".{name}.p99-export"));
    let result = (|| {
        clear(&stage)?;
        let done = dump(name, account, &token()?, &stage, left_out)?;
        done.complete()?;
        pack(&stage.join("r2"), &done.files.objects, &tar)?;
        for (from, to) in [("d1.sql", &sql), ("manifest.json", &manifest)] {
            fs::rename(stage.join(from), to).map_err(|e| format!("{}: {e}", to.display()))?;
        }
        Ok(done)
    })();
    let cleared = clear(&stage);
    if result.is_err() {
        for file in [&sql, &tar, &manifest] {
            let _ = fs::remove_file(file);
        }
    }
    result.and_then(|done| cleared.map(|()| done))
}

pub fn clear(dir: &Path) -> Result<(), String> {
    match fs::remove_dir_all(dir) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => {
            Err(format!("{}: {e}", dir.display()))
        }
        _ => Ok(()),
    }
}

pub struct Done {
    space: String,
    pub tables: usize,
    pub rows: u64,
    pub files: Files,
    seconds: f64,
}

impl Done {
    fn report(&self, to: &Path) -> Value {
        json!({
            "space": self.space,
            "to": to.display().to_string(),
            "tables": self.tables,
            "rows": self.rows,
            "files": self.files.objects.len(),
            "bytes": self.files.bytes,
            "fetched": self.files.fetched,
            "unchanged": self.files.unchanged,
            "removed": self.files.removed,
            "left_out": self.files.unsafe_keys,
            "seconds": (self.seconds * 10.0).round() / 10.0,
        })
    }

    fn complete(&self) -> Result<(), String> {
        if self.files.unsafe_keys.is_empty() {
            Ok(())
        } else {
            Err(format!(
                "these R2 keys can't be file names and were left out: {}",
                self.files.unsafe_keys.join(", ")
            ))
        }
    }
}

fn dump(
    name: &str,
    account: &Account,
    token: &str,
    dir: &Path,
    left_out: &str,
) -> Result<Done, String> {
    let started = Instant::now();
    let cf = Cloudflare::new(token);
    let before = earlier(dir);
    let (sql, tables) = database(&cf, &account.account_id, &account.database_id)?;
    write(&dir.join("d1.sql"), sql.as_bytes())?;
    let files = bucket(
        &cf,
        &account.account_id,
        &account.bucket,
        dir,
        &before,
        left_out,
    )?;
    let manifest = json!({
        "space": name,
        "exported_at": crate::card::iso(now()),
        "database": account.database,
        "bucket": account.bucket,
        "tables": tables,
        "objects": files.objects,
    });
    let text = serde_json::to_string_pretty(&manifest).map_err(|e| e.to_string())?;
    write(&dir.join("manifest.json"), format!("{text}\n").as_bytes())?;
    Ok(Done {
        space: name.to_owned(),
        tables: tables.len(),
        rows: tables.values().sum(),
        files,
        seconds: started.elapsed().as_secs_f64(),
    })
}

pub const BLOCK: usize = 512;

fn header(name: &[u8], size: u64, kind: u8) -> Result<[u8; BLOCK], String> {
    if size >= 1 << 33 {
        return Err("a file of 8 GiB or more doesn't fit the tar".into());
    }
    let mut block = [0u8; BLOCK];
    let mut put = |at: usize, bytes: &[u8]| block[at..at + bytes.len()].copy_from_slice(bytes);
    put(0, &name[..name.len().min(100)]);
    put(100, b"0000600\0");
    put(108, b"0000000\0");
    put(116, b"0000000\0");
    put(124, format!("{size:011o}\0").as_bytes());
    put(136, b"00000000000\0");
    put(148, b"        ");
    put(156, &[kind]);
    put(257, b"ustar  \0");
    let sum: u32 = block.iter().map(|&b| u32::from(b)).sum();
    block[148..156].copy_from_slice(format!("{sum:06o}\0 ").as_bytes());
    Ok(block)
}

fn entry(out: &mut impl Write, name: &[u8], bytes: &[u8], kind: u8) -> Result<(), String> {
    let head = header(name, bytes.len() as u64, kind)?;
    let pad = [0u8; BLOCK];
    out.write_all(&head)
        .and_then(|()| out.write_all(bytes))
        .and_then(|()| out.write_all(&pad[..(BLOCK - bytes.len() % BLOCK) % BLOCK]))
        .map_err(|e| e.to_string())
}

fn pack(root: &Path, objects: &BTreeMap<String, Value>, to: &Path) -> Result<(), String> {
    let shown = |e: std::io::Error| format!("{}: {e}", to.display());
    place(to, |out| {
        for key in objects.keys() {
            let path = local(root, key).ok_or_else(|| format!("{key}: not a file name"))?;
            let bytes = fs::read(&path).map_err(|e| format!("{}: {e}", path.display()))?;
            let name = format!("./{}", filed(key));
            if name.len() > 100 {
                let long = format!("{name}\0");
                entry(out, b"././@LongLink", long.as_bytes(), b'L')?;
            }
            entry(out, name.as_bytes(), &bytes, b'0')?;
        }
        out.write_all(&[0u8; 2 * BLOCK]).map_err(shown)
    })
}

use crate::client::now;

fn database(
    cf: &Cloudflare,
    account: &str,
    database: &str,
) -> Result<(String, BTreeMap<String, u64>), String> {
    let schema = cf.query(account, database, Q_SCHEMA, &[])?;
    let field = |row: &Value, key: &str| row[key].as_str().unwrap_or_default().to_owned();
    let indexes = rebuilt(&schema);
    let mut tables: Vec<String> = schema
        .iter()
        .filter(|r| r["type"] == "table")
        .map(|r| field(r, "name"))
        .filter(|name| !derived(&indexes, name))
        .collect();
    tables.sort_by_key(|t| t == "sqlite_sequence");
    let ddl = |later: bool| {
        schema
            .iter()
            .filter(move |r| !field(r, "name").starts_with("sqlite_"))
            .filter(|r| !shadow(&indexes, r["name"].as_str().unwrap_or_default()))
            .filter(move |r| (r["type"] != "table") == later)
            .filter_map(|r| r["sql"].as_str())
    };
    let mut out = String::from("PRAGMA foreign_keys=OFF;\nBEGIN TRANSACTION;\n");
    for sql in ddl(false) {
        out.push_str(&format!("{sql};\n"));
    }
    let mut counts = BTreeMap::new();
    for table in &tables {
        let keys = if without_rowid(&schema, table) {
            let info = format!("PRAGMA table_info({})", ident(table));
            Some(primary_key(&cf.query(account, database, &info, &[])?))
        } else {
            None
        };
        let sql = page_sql(table, keys.as_deref());
        let count = pages(
            keys.is_some(),
            |at| Ok(cf.query(account, database, &sql, &[at])?),
            |row| {
                out.push_str(&insert(table, row));
            },
        )?;
        counts.insert(table.clone(), count);
    }
    for sql in ddl(true) {
        out.push_str(&format!("{sql};\n"));
    }
    for index in &indexes {
        out.push_str(&rebuild(index));
    }
    out.push_str("COMMIT;\n");
    Ok((out, counts))
}

const FTS5_SHADOWS: [&str; 5] = ["data", "idx", "docsize", "config", "content"];

fn rebuilt(schema: &[Value]) -> Vec<String> {
    schema
        .iter()
        .filter(|r| r["type"] == "table")
        .filter_map(|r| {
            let sql = r["sql"].as_str()?.to_ascii_lowercase();
            let fts5 = sql.starts_with("create virtual table") && sql.contains("using fts5");
            let external = sql
                .split([',', '('])
                .filter_map(|arg| arg.split_once('='))
                .any(|(k, v)| {
                    k.trim() == "content" && !v.trim().trim_matches(['\'', '"', ')']).is_empty()
                });
            (fts5 && external).then(|| r["name"].as_str().map(str::to_owned))?
        })
        .collect()
}

fn shadow(indexes: &[String], name: &str) -> bool {
    indexes.iter().any(|index| {
        name.strip_prefix(index.as_str())
            .and_then(|rest| rest.strip_prefix('_'))
            .is_some_and(|rest| FTS5_SHADOWS.contains(&rest))
    })
}

fn derived(indexes: &[String], name: &str) -> bool {
    indexes.iter().any(|index| index == name) || shadow(indexes, name)
}

fn rebuild(index: &str) -> String {
    format!(
        "INSERT INTO {} ({}) VALUES ('rebuild');\n",
        ident(index),
        ident(index)
    )
}

fn without_rowid(schema: &[Value], table: &str) -> bool {
    schema.iter().any(|r| {
        r["type"] == "table"
            && r["name"] == table
            && r["sql"].as_str().is_some_and(|sql| {
                let options = sql.rsplit(')').next().unwrap_or_default();
                let words: Vec<String> = options
                    .split(|c: char| !c.is_ascii_alphanumeric())
                    .filter(|w| !w.is_empty())
                    .map(str::to_ascii_uppercase)
                    .collect();
                words.windows(2).any(|w| w == ["WITHOUT", "ROWID"])
            })
    })
}

fn primary_key(info: &[Value]) -> Vec<String> {
    let mut keys: Vec<(i64, String)> = info
        .iter()
        .filter_map(|c| {
            Some((
                c["pk"].as_i64().filter(|&pk| pk > 0)?,
                c["name"].as_str()?.to_owned(),
            ))
        })
        .collect();
    keys.sort();
    keys.into_iter().map(|(_, name)| name).collect()
}

fn page_sql(table: &str, keys: Option<&[String]>) -> String {
    match keys {
        Some(keys) => format!(
            "SELECT * FROM {} ORDER BY {} LIMIT {PAGE_ROWS} OFFSET ?1",
            ident(table),
            keys.iter().map(|k| ident(k)).collect::<Vec<_>>().join(", ")
        ),
        None => format!(
            "SELECT rowid AS p99_rowid, * FROM {} WHERE rowid > ?1 ORDER BY rowid LIMIT {PAGE_ROWS}",
            ident(table)
        ),
    }
}

fn pages(
    by_offset: bool,
    mut fetch: impl FnMut(Value) -> Result<Vec<Value>, String>,
    mut each: impl FnMut(&Value),
) -> Result<u64, String> {
    let mut at = if by_offset { 0 } else { i64::MIN };
    let mut count = 0u64;
    loop {
        let rows = fetch(json!(at))?;
        rows.iter().for_each(&mut each);
        count += rows.len() as u64;
        let next = if by_offset {
            i64::try_from(count).ok()
        } else {
            rows.last().and_then(|r| r["p99_rowid"].as_i64())
        };
        match next {
            Some(next) if rows.len() == PAGE_ROWS && next > at => at = next,
            _ => return Ok(count),
        }
    }
}

pub fn ident(name: &str) -> String {
    format!("\"{}\"", name.replace('"', "\"\""))
}

fn insert(table: &str, row: &Value) -> String {
    let empty = Map::new();
    let columns: Vec<(&String, &Value)> = row
        .as_object()
        .unwrap_or(&empty)
        .iter()
        .filter(|(k, _)| *k != "p99_rowid")
        .collect();
    let names: Vec<String> = columns.iter().map(|(k, _)| ident(k)).collect();
    let values: Vec<String> = columns.iter().map(|(_, v)| literal(v)).collect();
    format!(
        "INSERT INTO {} ({}) VALUES ({});\n",
        ident(table),
        names.join(", "),
        values.join(", ")
    )
}

fn literal(value: &Value) -> String {
    match value {
        Value::Null => "NULL".into(),
        Value::Bool(b) => u8::from(*b).to_string(),
        Value::Number(n) => n.to_string(),
        Value::String(s) => quote(s),
        Value::Array(items) => {
            let bytes: Option<Vec<u8>> = items
                .iter()
                .map(|i| i.as_u64().and_then(|n| u8::try_from(n).ok()))
                .collect();
            match bytes {
                Some(bytes) => format!(
                    "X'{}'",
                    bytes.iter().map(|b| format!("{b:02X}")).collect::<String>()
                ),
                None => quote(&value.to_string()),
            }
        }
        Value::Object(_) => quote(&value.to_string()),
    }
}

fn quote(text: &str) -> String {
    format!("'{}'", text.replace('\'', "''"))
}

fn earlier(dir: &Path) -> Map<String, Value> {
    fs::read(dir.join("manifest.json"))
        .ok()
        .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
        .and_then(|manifest| manifest["objects"].as_object().cloned())
        .unwrap_or_default()
}

const FETCHERS: usize = 4;
const STILL: &str = "/frame";
const STILL_FILE: &str = ".frame";

fn bucket(
    cf: &Cloudflare,
    account: &str,
    bucket: &str,
    dir: &Path,
    before: &Map<String, Value>,
    left_out: &str,
) -> Result<Files, String> {
    let root = dir.join("r2");
    let mut files = Files {
        objects: BTreeMap::new(),
        bytes: 0,
        fetched: 0,
        unchanged: 0,
        removed: 0,
        unsafe_keys: Vec::new(),
    };
    let mut listed = Vec::new();
    for object in cf.objects(account, bucket)? {
        let key = object["key"].as_str().unwrap_or_default().to_owned();
        if !left_out.is_empty() && key.starts_with(left_out) {
            continue;
        }
        let Some(path) = local(&root, &key) else {
            files.unsafe_keys.push(key);
            continue;
        };
        let size = object["size"].as_u64().unwrap_or_default();
        let etag = object["etag"].as_str().unwrap_or_default().to_owned();
        let kept = before
            .get(&key)
            .is_some_and(|b| b["etag"] == etag.as_str() && b["size"] == size)
            && fs::metadata(&path).is_ok_and(|m| m.is_file() && m.len() == size);
        listed.push((key, path, size, etag, kept));
    }
    let next = std::sync::atomic::AtomicUsize::new(0);
    let fetched: Vec<Result<Option<usize>, String>> = std::thread::scope(|scope| {
        let workers: Vec<_> = (0..FETCHERS)
            .map(|_| {
                scope.spawn(|| {
                    let mut got = Vec::new();
                    loop {
                        let at = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                        let Some((key, path, size, _, kept)) = listed.get(at) else {
                            break;
                        };
                        if *kept {
                            got.push(Ok(Some(at)));
                            continue;
                        }
                        let mut tries = 0;
                        let answer = loop {
                            match cf.object(account, bucket, key) {
                                Err(error) if error.status == 429 && tries < 40 => {
                                    tries += 1;
                                    std::thread::sleep(std::time::Duration::from_secs(10));
                                }
                                other => break other,
                            }
                        };
                        let bytes = match answer {
                            Ok(bytes) => bytes,
                            Err(error) if error.missing() => {
                                got.push(Ok(None));
                                continue;
                            }
                            Err(error) => {
                                got.push(Err(error.message));
                                break;
                            }
                        };
                        if bytes.len() as u64 != *size {
                            got.push(Err(format!(
                                "R2 {key}: {} bytes came of the {size} listed",
                                bytes.len()
                            )));
                            break;
                        }
                        got.push(write(path, &bytes).map(|()| Some(at)));
                    }
                    got
                })
            })
            .collect();
        workers
            .into_iter()
            .flat_map(|w| w.join().unwrap_or_default())
            .collect()
    });
    let mut present = vec![false; listed.len()];
    for result in fetched {
        if let Some(at) = result? {
            present[at] = true;
        }
    }
    for (at, (key, _, size, etag, kept)) in listed.into_iter().enumerate() {
        if !present[at] {
            continue;
        }
        if kept {
            files.unchanged += 1;
        } else {
            files.fetched += 1;
        }
        files.bytes += size;
        files
            .objects
            .insert(key, json!({ "etag": etag, "size": size }));
    }
    for key in before.keys() {
        if files.objects.contains_key(key) {
            continue;
        }
        let Some(path) = local(&root, key) else {
            continue;
        };
        if fs::remove_file(&path).is_ok() {
            files.removed += 1;
            let mut parent = path.parent();
            while let Some(folder) = parent.filter(|p| *p != root.as_path()) {
                if fs::remove_dir(folder).is_err() {
                    break;
                }
                parent = folder.parent();
            }
        }
    }
    Ok(files)
}

pub fn filed(key: &str) -> Cow<'_, str> {
    match key.strip_suffix(STILL) {
        Some(of) if of.contains('/') => Cow::Owned(format!("{of}{STILL_FILE}")),
        _ => Cow::Borrowed(key),
    }
}

pub fn local(root: &Path, key: &str) -> Option<PathBuf> {
    let mut path = root.to_path_buf();
    for part in filed(key).split('/') {
        let bad = part.is_empty()
            || part == "."
            || part == ".."
            || part.ends_with(PART)
            || part.contains(['\\', '\0', ':']);
        if bad {
            return None;
        }
        path.push(part);
    }
    Some(path)
}

fn write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    place(path, |file| {
        file.write_all(bytes)
            .map_err(|e| format!("{}: {e}", path.display()))
    })
}

pub fn place(
    path: &Path,
    fill: impl FnOnce(&mut fs::File) -> Result<(), String>,
) -> Result<(), String> {
    let shown = |e: std::io::Error| format!("{}: {e}", path.display());
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(shown)?;
    }
    let mut part = path.as_os_str().to_owned();
    part.push(PART);
    let part = PathBuf::from(part);
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let mut file = options.open(&part).map_err(shown)?;
    fill(&mut file)?;
    drop(file);
    fs::rename(&part, path).map_err(shown)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn literals_load_back_as_the_same_values() {
        assert_eq!(literal(&Value::Null), "NULL");
        assert_eq!(literal(&json!(true)), "1");
        assert_eq!(literal(&json!(-7)), "-7");
        assert_eq!(literal(&json!(1.5)), "1.5");
        assert_eq!(literal(&json!("O'Brien")), "'O''Brien'");
        assert_eq!(literal(&json!([0, 15, 255])), "X'000FFF'");
        assert_eq!(literal(&json!([1, 256])), "'[1,256]'");
        assert_eq!(literal(&json!({"a": "b"})), "'{\"a\":\"b\"}'");
    }

    #[test]
    fn an_insert_names_its_columns_and_drops_the_paging_rowid() {
        let row = json!({"p99_rowid": 3, "id": 3, "title": "It's \"broken\""});
        let sql = insert("items", &row);
        assert!(sql.starts_with("INSERT INTO \"items\" ("), "{sql}");
        assert!(!sql.contains("p99_rowid"), "{sql}");
        assert!(sql.contains("\"id\""), "{sql}");
        assert!(sql.contains("'It''s \"broken\"'"), "{sql}");
        assert_eq!(ident("we\"ird"), "\"we\"\"ird\"");
    }

    #[test]
    fn the_search_index_is_left_out_of_the_dump_and_rebuilt_at_its_end() {
        let schema = vec![
            json!({"type": "table", "name": "items", "sql": "CREATE TABLE items (id INTEGER PRIMARY KEY, search_text TEXT)"}),
            json!({"type": "table", "name": "items_find", "sql": "CREATE VIRTUAL TABLE items_find USING fts5(search_text, content = 'items', content_rowid = 'id', tokenize = 'trigram')"}),
            json!({"type": "table", "name": "items_find_config", "sql": "CREATE TABLE 'items_find_config'(k PRIMARY KEY, v) WITHOUT ROWID"}),
            json!({"type": "table", "name": "items_find_data", "sql": "CREATE TABLE 'items_find_data'(id INTEGER PRIMARY KEY, block BLOB)"}),
            json!({"type": "table", "name": "items_find_docsize", "sql": "CREATE TABLE 'items_find_docsize'(id INTEGER PRIMARY KEY, sz BLOB)"}),
            json!({"type": "table", "name": "items_find_idx", "sql": "CREATE TABLE 'items_find_idx'(segid, term, pgno, PRIMARY KEY(segid, term)) WITHOUT ROWID"}),
            json!({"type": "table", "name": "items_finder", "sql": "CREATE TABLE items_finder (id INTEGER PRIMARY KEY)"}),
            json!({"type": "table", "name": "notes_find", "sql": "CREATE VIRTUAL TABLE notes_find USING fts5(body)"}),
            json!({"type": "trigger", "name": "items_find_insert", "sql": "CREATE TRIGGER items_find_insert AFTER INSERT ON items BEGIN INSERT INTO items_find (rowid, search_text) VALUES (NEW.id, NEW.search_text); END"}),
        ];
        let indexes = rebuilt(&schema);
        assert_eq!(indexes, ["items_find"]);
        for name in [
            "items_find",
            "items_find_config",
            "items_find_data",
            "items_find_docsize",
            "items_find_idx",
        ] {
            assert!(derived(&indexes, name), "{name}");
        }
        for name in ["items", "items_finder", "items_find_insert", "notes_find"] {
            assert!(!derived(&indexes, name), "{name}");
        }
        assert!(!shadow(&indexes, "items_find"));
        assert_eq!(
            rebuild("items_find"),
            "INSERT INTO \"items_find\" (\"items_find\") VALUES ('rebuild');\n"
        );

        let db = rusqlite::Connection::open_in_memory().unwrap();
        let dump = format!(
            "BEGIN TRANSACTION;\n{};\n{};\nINSERT INTO \"items\" (\"id\", \"search_text\") VALUES (1, 'login fails on staging');\n{};\n{}COMMIT;\n",
            schema[0]["sql"].as_str().unwrap(),
            schema[1]["sql"].as_str().unwrap(),
            schema[8]["sql"].as_str().unwrap(),
            rebuild("items_find"),
        );
        db.execute_batch(&dump).unwrap();
        let hit: i64 = db
            .query_row(
                "SELECT rowid FROM items_find WHERE items_find MATCH 'staging'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(hit, 1);
        db.execute_batch("INSERT INTO items_find (items_find) VALUES ('integrity-check')")
            .unwrap();
    }

    #[test]
    fn a_table_without_rowid_pages_by_its_primary_key_and_every_page_is_read() {
        let schema = vec![
            json!({"type": "table", "name": "items", "sql": "CREATE TABLE items (id INTEGER PRIMARY KEY)"}),
            json!({"type": "table", "name": "mentions", "sql": "CREATE TABLE mentions (\n  email TEXT,\n  item_id INTEGER,\n  PRIMARY KEY (email, item_id)\n) without  rowid, strict"}),
            json!({"type": "index", "name": "mentions_item", "sql": "CREATE INDEX mentions_item ON mentions (item_id)"}),
        ];
        assert!(without_rowid(&schema, "mentions"));
        assert!(!without_rowid(&schema, "items"));
        let info = vec![
            json!({"name": "item_id", "pk": 2}),
            json!({"name": "at", "pk": 0}),
            json!({"name": "email", "pk": 1}),
        ];
        let keys = primary_key(&info);
        assert_eq!(keys, ["email", "item_id"]);
        let by_key = page_sql("mentions", Some(&keys));
        assert_eq!(
            by_key,
            format!(
                "SELECT * FROM \"mentions\" ORDER BY \"email\", \"item_id\" LIMIT {PAGE_ROWS} OFFSET ?1"
            )
        );
        let by_rowid = page_sql("items", None);
        assert_eq!(
            by_rowid,
            format!(
                "SELECT rowid AS p99_rowid, * FROM \"items\" WHERE rowid > ?1 ORDER BY rowid LIMIT {PAGE_ROWS}"
            )
        );

        let total = 2 * PAGE_ROWS + 7;
        let table: Vec<Value> = (0..total)
            .map(|n| json!({"email": format!("a{n:05}@example.com"), "item_id": n}))
            .collect();
        let mut seen = Vec::new();
        let mut asked = 0;
        let count = pages(
            true,
            |at| {
                asked += 1;
                let from = at.as_u64().unwrap() as usize;
                Ok(table.iter().skip(from).take(PAGE_ROWS).cloned().collect())
            },
            |row| seen.push(row["item_id"].as_u64().unwrap()),
        )
        .unwrap();
        assert_eq!(count, total as u64);
        assert_eq!(asked, 3);
        assert_eq!(seen, (0..total as u64).collect::<Vec<_>>());
        let line = insert("mentions", &table[0]);
        assert!(
            line.contains("\"email\"") && line.contains("\"item_id\""),
            "{line}"
        );

        let rows: Vec<Value> = (1..=total as i64)
            .map(|n| json!({"p99_rowid": n * 3, "id": n}))
            .collect();
        let mut seen = 0;
        let count = pages(
            false,
            |at| {
                let after = at.as_i64().unwrap();
                Ok(rows
                    .iter()
                    .filter(|r| r["p99_rowid"].as_i64().unwrap() > after)
                    .take(PAGE_ROWS)
                    .cloned()
                    .collect())
            },
            |_| seen += 1,
        )
        .unwrap();
        assert_eq!((count, seen), (total as u64, total));
    }

    #[test]
    fn only_plain_keys_become_paths_under_the_folder() {
        let root = Path::new("dump/r2");
        assert_eq!(
            local(root, "avatars/1/ab12"),
            Some(PathBuf::from("dump/r2/avatars/1/ab12"))
        );
        assert_eq!(
            local(root, "issues/7/clip/frame"),
            Some(PathBuf::from("dump/r2/issues/7/clip.frame"))
        );
        assert_eq!(filed("issues/7/clip"), "issues/7/clip");
        assert_eq!(filed("issues/frame"), "issues/frame");
        for key in [
            "",
            "/abs",
            "a//b",
            "a/../b",
            "..",
            "./a",
            "a\\b",
            "c:x",
            "a/b.p99-part",
        ] {
            assert_eq!(local(root, key), None, "{key:?}");
        }
    }
}
