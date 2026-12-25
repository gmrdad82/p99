use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use rusqlite::{Connection, OptionalExtension, Transaction, params};
use serde_json::{Value, json};

use crate::one_board::OneBoard;
use crate::wire::item_number;

const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS spaces (
    slug TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    read_at TEXT NOT NULL,
    cursor TEXT,
    head TEXT NOT NULL,
    people INTEGER NOT NULL,
    projects INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS cards (
    space TEXT NOT NULL,
    n INTEGER NOT NULL,
    place INTEGER,
    listed INTEGER,
    key TEXT NOT NULL,
    title TEXT NOT NULL,
    changed_at TEXT,
    card TEXT,
    issue TEXT,
    PRIMARY KEY (space, n)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS people (
    space TEXT NOT NULL,
    place INTEGER NOT NULL,
    username TEXT NOT NULL,
    person TEXT NOT NULL,
    PRIMARY KEY (space, place)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS projects (
    space TEXT NOT NULL,
    place INTEGER NOT NULL,
    project TEXT NOT NULL,
    PRIMARY KEY (space, place)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS threads (
    space TEXT NOT NULL,
    n INTEGER NOT NULL,
    changed_at TEXT NOT NULL,
    thread TEXT NOT NULL,
    PRIMARY KEY (space, n)
) WITHOUT ROWID;
CREATE VIRTUAL TABLE IF NOT EXISTS search USING fts5(
    space UNINDEXED,
    n UNINDEXED,
    key,
    title,
    tokenize = 'unicode61 remove_diacritics 2'
);
CREATE TABLE IF NOT EXISTS outbox (
    n INTEGER PRIMARY KEY,
    space TEXT NOT NULL,
    entry TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS outbox_newer (
    n INTEGER PRIMARY KEY,
    space TEXT NOT NULL,
    entry TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS counters (
    name TEXT PRIMARY KEY,
    value INTEGER NOT NULL
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS renamed (
    temp TEXT PRIMARY KEY,
    space TEXT NOT NULL,
    key TEXT NOT NULL
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS waiting (
    space TEXT PRIMARY KEY,
    answer TEXT NOT NULL
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS files (
    space TEXT NOT NULL,
    id INTEGER NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    size INTEGER NOT NULL,
    used INTEGER NOT NULL,
    PRIMARY KEY (space, id)
) WITHOUT ROWID;
";

#[derive(Debug, Clone, PartialEq)]
pub struct Kept {
    pub slug: String,
    pub name: String,
    pub read_at: String,
    pub board: Value,
    pub issues: Vec<Value>,
}

#[derive(Debug, Clone, Default)]
pub struct Laid {
    pub read_at: String,
    pub board: OneBoard,
    pub people: Vec<Value>,
    pub waits: Value,
}

pub struct Store {
    db: Connection,
}

pub type CardRow = (Option<Value>, Option<Value>);

pub type FileRow = (String, String);

fn sql(e: rusqlite::Error) -> String {
    format!("the local copy: {e}")
}

fn text(value: &Value) -> Result<String, String> {
    serde_json::to_string(value).map_err(|e| e.to_string())
}

fn parsed(raw: &str) -> Result<Value, String> {
    serde_json::from_str(raw).map_err(|e| format!("the local copy: {e}"))
}

fn number_of(value: &Value) -> Option<i64> {
    value["key"]
        .as_str()
        .and_then(item_number)
        .or_else(|| value["id"].as_i64())
}

fn private(file: &Path) {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(file, std::fs::Permissions::from_mode(0o600));
    }
    #[cfg(not(unix))]
    let _ = file;
}

pub fn file_in(dir: &Path) -> PathBuf {
    dir.join("p99.db")
}

impl Store {
    pub fn open(dir: &Path) -> Result<Store, String> {
        let file = file_in(dir);
        let db = Connection::open(&file).map_err(|e| format!("{}: {e}", file.display()))?;
        private(&file);
        db.busy_timeout(std::time::Duration::from_secs(10))
            .map_err(sql)?;
        db.pragma_update(None, "journal_mode", "WAL").map_err(sql)?;
        db.pragma_update(None, "synchronous", "NORMAL")
            .map_err(sql)?;
        db.execute_batch(SCHEMA).map_err(sql)?;
        Ok(Store { db })
    }

    pub fn has(&self, slug: &str) -> Result<bool, String> {
        self.db
            .query_row("SELECT 1 FROM spaces WHERE slug = ?1", [slug], |_| Ok(()))
            .optional()
            .map(|found| found.is_some())
            .map_err(sql)
    }

    pub fn kept(&self, slug: &str) -> Result<Option<Kept>, String> {
        let row = self
            .db
            .query_row(
                "SELECT name, read_at, head, people, projects FROM spaces WHERE slug = ?1",
                [slug],
                |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                        row.get::<_, bool>(3)?,
                        row.get::<_, bool>(4)?,
                    ))
                },
            )
            .optional()
            .map_err(sql)?;
        let Some((name, read_at, head, people, projects)) = row else {
            return Ok(None);
        };
        let mut board = parsed(&head)?;
        let column = |query: &str| -> Result<Vec<Value>, String> {
            let mut statement = self.db.prepare_cached(query).map_err(sql)?;
            let rows = statement
                .query_map([slug], |row| row.get::<_, String>(0))
                .map_err(sql)?;
            rows.map(|raw| raw.map_err(sql).and_then(|raw| parsed(&raw)))
                .collect()
        };
        if board.is_object() {
            board["cards"] = Value::Array(column(
                "SELECT card FROM cards WHERE space = ?1 AND card IS NOT NULL ORDER BY place",
            )?);
            if people {
                board["people"] = Value::Array(column(
                    "SELECT person FROM people WHERE space = ?1 ORDER BY place",
                )?);
            }
            if projects {
                board["projects"] = Value::Array(column(
                    "SELECT project FROM projects WHERE space = ?1 ORDER BY place",
                )?);
            }
        }
        let issues = column(
            "SELECT issue FROM cards WHERE space = ?1 AND issue IS NOT NULL ORDER BY listed",
        )?;
        Ok(Some(Kept {
            slug: slug.to_owned(),
            name,
            read_at,
            board,
            issues,
        }))
    }

    pub fn version(&self) -> Result<i64, String> {
        self.db
            .query_row("PRAGMA data_version", [], |row| row.get(0))
            .map_err(sql)
    }

    pub fn read_at(&self, slug: &str) -> Result<Option<String>, String> {
        self.db
            .query_row(
                "SELECT read_at FROM spaces WHERE slug = ?1",
                [slug],
                |row| row.get(0),
            )
            .optional()
            .map_err(sql)
    }

    pub fn icon(&self, slug: &str) -> Result<Option<String>, String> {
        self.db
            .query_row(
                "SELECT json_extract(head, '$.icon') FROM spaces WHERE slug = ?1",
                [slug],
                |row| row.get(0),
            )
            .optional()
            .map(Option::flatten)
            .map_err(sql)
    }

    pub fn shown(&self, slug: &str) -> Result<Option<Laid>, String> {
        let row = self
            .db
            .query_row(
                "SELECT read_at, head, people, projects FROM spaces WHERE slug = ?1",
                [slug],
                |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, bool>(2)?,
                        row.get::<_, bool>(3)?,
                    ))
                },
            )
            .optional()
            .map_err(sql)?;
        let Some((read_at, head, people, projects)) = row else {
            return Ok(None);
        };
        let mut head = parsed(&head)?;
        let waits = head["waits"].take();
        let mut board: OneBoard = serde_json::from_value(head).unwrap_or_default();
        board.cards = self.each(
            slug,
            "SELECT card FROM cards WHERE space = ?1 AND card IS NOT NULL ORDER BY place",
        )?;
        for card in &mut board.cards {
            card.turn = board.turns.get(&card.key).cloned();
        }
        crate::one_board::in_lane_order(&mut board.cards);
        if projects {
            board.projects = self.each(
                slug,
                "SELECT project FROM projects WHERE space = ?1 ORDER BY place",
            )?;
        }
        let people = if people {
            self.each(
                slug,
                "SELECT person FROM people WHERE space = ?1 ORDER BY place",
            )?
        } else {
            Vec::new()
        };
        Ok(Some(Laid {
            read_at,
            board,
            people,
            waits,
        }))
    }

    fn each<T: serde::de::DeserializeOwned>(
        &self,
        slug: &str,
        query: &str,
    ) -> Result<Vec<T>, String> {
        let mut statement = self.db.prepare_cached(query).map_err(sql)?;
        let mut rows = statement.query([slug]).map_err(sql)?;
        let mut all = Vec::new();
        while let Some(row) = rows.next().map_err(sql)? {
            let raw = row.get_ref(0).map_err(sql)?;
            let raw = raw.as_str().map_err(|e| format!("the local copy: {e}"))?;
            if let Ok(one) = serde_json::from_str(raw) {
                all.push(one);
            }
        }
        Ok(all)
    }

    pub fn put(&mut self, kept: &Kept) -> Result<(), String> {
        let tx = self.db.transaction().map_err(sql)?;
        write(&tx, kept)?;
        tx.commit().map_err(sql)
    }

    pub fn card(&self, slug: &str, n: i64) -> Result<Option<CardRow>, String> {
        let row = self
            .db
            .query_row(
                "SELECT card, issue FROM cards WHERE space = ?1 AND n = ?2",
                params![slug, n],
                |row| {
                    Ok((
                        row.get::<_, Option<String>>(0)?,
                        row.get::<_, Option<String>>(1)?,
                    ))
                },
            )
            .optional()
            .map_err(sql)?;
        let Some((card, issue)) = row else {
            return Ok(None);
        };
        let card = card.as_deref().map(parsed).transpose()?;
        let issue = issue.as_deref().map(parsed).transpose()?;
        Ok(Some((card, issue)))
    }

    pub fn set_card(
        &mut self,
        slug: &str,
        n: i64,
        card: Option<&Value>,
        issue: Option<&Value>,
    ) -> Result<(), String> {
        let tx = self.db.transaction().map_err(sql)?;
        if let Some(card) = card {
            tx.execute(
                "UPDATE cards SET card = ?3, changed_at = ?4 WHERE space = ?1 AND n = ?2",
                params![slug, n, text(card)?, card["changed_at"].as_str()],
            )
            .map_err(sql)?;
        }
        if let Some(issue) = issue {
            tx.execute(
                "UPDATE cards SET issue = ?3 WHERE space = ?1 AND n = ?2",
                params![slug, n, text(issue)?],
            )
            .map_err(sql)?;
        }
        tx.commit().map_err(sql)
    }

    pub fn put_card(
        &mut self,
        slug: &str,
        n: i64,
        card: &Value,
        issue: &Value,
    ) -> Result<(), String> {
        let tx = self.db.transaction().map_err(sql)?;
        let place: Option<i64> = tx
            .query_row(
                "SELECT place FROM cards WHERE space = ?1 AND n = ?2",
                params![slug, n],
                |row| row.get(0),
            )
            .optional()
            .map_err(sql)?
            .flatten();
        let place = match place {
            Some(place) => place,
            None => tx
                .query_row(
                    "SELECT COALESCE(MIN(place), 0) - 1 FROM cards WHERE space = ?1",
                    [slug],
                    |row| row.get(0),
                )
                .map_err(sql)?,
        };
        let listed: i64 = tx
            .query_row(
                "SELECT COALESCE((SELECT listed FROM cards WHERE space = ?1 AND n = ?2), COALESCE(MAX(listed), 0) + 1) FROM cards WHERE space = ?1",
                params![slug, n],
                |row| row.get(0),
            )
            .map_err(sql)?;
        let key = crate::wire::today_key(card["key"].as_str().unwrap_or_default().to_owned());
        let title = card["title"].as_str().unwrap_or_default();
        tx.execute(
            "INSERT INTO cards (space, n, place, listed, key, title, changed_at, card, issue)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
             ON CONFLICT (space, n) DO UPDATE SET key = excluded.key, title = excluded.title,
                 changed_at = excluded.changed_at, card = excluded.card, issue = excluded.issue",
            params![
                slug,
                n,
                place,
                listed,
                key,
                title,
                card["changed_at"].as_str(),
                text(card)?,
                text(issue)?
            ],
        )
        .map_err(sql)?;
        tx.execute(
            "DELETE FROM search WHERE space = ?1 AND n = ?2",
            params![slug, n],
        )
        .map_err(sql)?;
        tx.execute(
            "INSERT INTO search (space, n, key, title) VALUES (?1, ?2, ?3, ?4)",
            params![slug, n, key, title],
        )
        .map_err(sql)?;
        tx.commit().map_err(sql)
    }

    pub fn drop_card(&mut self, slug: &str, n: i64) -> Result<(), String> {
        let tx = self.db.transaction().map_err(sql)?;
        for table in ["cards", "search"] {
            tx.execute(
                &format!("DELETE FROM {table} WHERE space = ?1 AND n = ?2"),
                params![slug, n],
            )
            .map_err(sql)?;
        }
        tx.commit().map_err(sql)
    }

    pub fn outbox(&self) -> Result<(u64, Vec<String>), String> {
        let last: i64 = self
            .db
            .query_row(
                "SELECT value FROM counters WHERE name = 'outbox'",
                [],
                |row| row.get(0),
            )
            .optional()
            .map_err(sql)?
            .unwrap_or(0);
        let mut statement = self
            .db
            .prepare_cached(
                "SELECT entry FROM (SELECT n, entry FROM outbox UNION ALL SELECT n, entry FROM outbox_newer) ORDER BY n",
            )
            .map_err(sql)?;
        let rows = statement
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(sql)?;
        let entries = rows.map(|raw| raw.map_err(sql)).collect::<Result<_, _>>()?;
        Ok((last.max(0) as u64, entries))
    }

    pub fn set_outbox(
        &mut self,
        last: u64,
        entries: &[(u64, String, String, bool)],
    ) -> Result<(), String> {
        let tx = self.db.transaction().map_err(sql)?;
        tx.execute("DELETE FROM outbox", []).map_err(sql)?;
        tx.execute("DELETE FROM outbox_newer", []).map_err(sql)?;
        {
            let mut insert = tx
                .prepare_cached("INSERT INTO outbox (n, space, entry) VALUES (?1, ?2, ?3)")
                .map_err(sql)?;
            let mut newer = tx
                .prepare_cached("INSERT INTO outbox_newer (n, space, entry) VALUES (?1, ?2, ?3)")
                .map_err(sql)?;
            for (n, space, entry, only_newer) in entries {
                let into = if *only_newer { &mut newer } else { &mut insert };
                into.execute(params![*n as i64, space, entry])
                    .map_err(sql)?;
            }
        }
        tx.execute(
            "INSERT INTO counters (name, value) VALUES ('outbox', ?1)
             ON CONFLICT (name) DO UPDATE SET value = excluded.value",
            [last as i64],
        )
        .map_err(sql)?;
        tx.commit().map_err(sql)
    }

    pub fn mark_stale(&self, slug: &str) -> Result<(), String> {
        self.db
            .execute(
                "INSERT OR IGNORE INTO counters (name, value) VALUES (?1, 1)",
                [stale_name(slug)],
            )
            .map(drop)
            .map_err(sql)
    }

    pub fn stale(&self, slug: &str) -> Result<bool, String> {
        self.db
            .query_row(
                "SELECT EXISTS (SELECT 1 FROM counters WHERE name = ?1)",
                [stale_name(slug)],
                |row| row.get(0),
            )
            .map_err(sql)
    }

    pub fn rename(&self, slug: &str, temp: &str, key: &str) -> Result<(), String> {
        self.db
            .execute(
                "INSERT INTO renamed (temp, space, key) VALUES (?1, ?2, ?3)
                 ON CONFLICT (temp) DO UPDATE SET space = excluded.space, key = excluded.key",
                params![temp, slug, key],
            )
            .map(|_| ())
            .map_err(sql)
    }

    pub fn renamed(&self, slug: &str, temp: &str) -> Result<Option<String>, String> {
        self.db
            .query_row(
                "SELECT key FROM renamed WHERE temp = ?1 AND space = ?2",
                [temp, slug],
                |row| row.get(0),
            )
            .optional()
            .map_err(sql)
    }

    pub fn slugs(&self) -> Result<Vec<String>, String> {
        let mut statement = self
            .db
            .prepare_cached(
                "SELECT slug FROM spaces UNION SELECT space FROM outbox
                 UNION SELECT space FROM outbox_newer
                 UNION SELECT space FROM files UNION SELECT space FROM renamed",
            )
            .map_err(sql)?;
        let rows = statement
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(sql)?;
        rows.map(|slug| slug.map_err(sql)).collect()
    }

    pub fn forget(&mut self, slug: &str) -> Result<(), String> {
        let tx = self.db.transaction().map_err(sql)?;
        tx.execute("DELETE FROM spaces WHERE slug = ?1", [slug])
            .map_err(sql)?;
        for table in [
            "cards", "people", "projects", "threads", "search", "renamed", "files", "waiting",
        ] {
            tx.execute(&format!("DELETE FROM {table} WHERE space = ?1"), [slug])
                .map_err(sql)?;
        }
        tx.commit().map_err(sql)
    }

    pub fn set_waiting(&self, slug: &str, answer: &Value) -> Result<(), String> {
        self.db
            .execute(
                "INSERT INTO waiting (space, answer) VALUES (?1, ?2)
                 ON CONFLICT (space) DO UPDATE SET answer = excluded.answer",
                params![slug, text(answer)?],
            )
            .map(|_| ())
            .map_err(sql)
    }

    pub fn waiting(&self, slug: &str) -> Result<Option<Value>, String> {
        let row: Option<String> = self
            .db
            .query_row(
                "SELECT answer FROM waiting WHERE space = ?1",
                [slug],
                |row| row.get(0),
            )
            .optional()
            .map_err(sql)?;
        row.map(|raw| parsed(&raw)).transpose()
    }

    pub fn head(&self, slug: &str) -> Result<Option<Value>, String> {
        Ok(self.read_head(slug)?.map(|(_, head)| head))
    }

    pub fn read_head(&self, slug: &str) -> Result<Option<(String, Value)>, String> {
        let row: Option<(String, String)> = self
            .db
            .query_row(
                "SELECT read_at, head FROM spaces WHERE slug = ?1",
                [slug],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()
            .map_err(sql)?;
        row.map(|(read_at, head)| Ok((read_at, parsed(&head)?)))
            .transpose()
    }

    pub fn set_people(&mut self, slug: &str, people: &[Value]) -> Result<(), String> {
        let tx = self.db.transaction().map_err(sql)?;
        tx.execute("DELETE FROM people WHERE space = ?1", [slug])
            .map_err(sql)?;
        put_people(&tx, slug, people)?;
        tx.execute("UPDATE spaces SET people = 1 WHERE slug = ?1", [slug])
            .map_err(sql)?;
        tx.commit().map_err(sql)
    }

    pub fn search(&self, slug: &str, words: &str) -> Result<Vec<i64>, String> {
        let wanted: Vec<String> = words
            .split_whitespace()
            .map(|word| {
                let phrase = |word: &str| format!("\"{}\"*", word.replace('"', "\"\""));
                match crate::wire::current_key(word) {
                    Some(now) => format!("({} OR {})", phrase(word), phrase(&now)),
                    None => phrase(word),
                }
            })
            .collect();
        if wanted.is_empty() {
            return Ok(Vec::new());
        }
        let mut statement = self
            .db
            .prepare_cached("SELECT n FROM search WHERE search MATCH ?2 AND space = ?1")
            .map_err(sql)?;
        let rows = statement
            .query_map(params![slug, wanted.join(" ")], |row| row.get::<_, i64>(0))
            .map_err(sql)?;
        rows.map(|n| n.map_err(sql)).collect()
    }

    pub fn thread(&self, slug: &str, n: i64) -> Result<Option<(String, Value)>, String> {
        let row = self
            .db
            .query_row(
                "SELECT changed_at, thread FROM threads WHERE space = ?1 AND n = ?2",
                params![slug, n],
                |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)),
            )
            .optional()
            .map_err(sql)?;
        row.map(|(at, raw)| parsed(&raw).map(|thread| (at, thread)))
            .transpose()
    }

    pub fn thread_stamps(&self, slug: &str) -> Result<BTreeMap<i64, String>, String> {
        let mut statement = self
            .db
            .prepare_cached("SELECT n, changed_at FROM threads WHERE space = ?1")
            .map_err(sql)?;
        let rows = statement
            .query_map([slug], |row| {
                Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?))
            })
            .map_err(sql)?;
        rows.map(|row| row.map_err(sql)).collect()
    }

    pub fn file(&self, slug: &str, id: i64) -> Result<Option<FileRow>, String> {
        let row = self
            .db
            .query_row(
                "SELECT name, type FROM files WHERE space = ?1 AND id = ?2",
                params![slug, id],
                |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)),
            )
            .optional()
            .map_err(sql)?;
        if row.is_some() {
            self.db
                .execute(
                    "UPDATE files SET used = (SELECT COALESCE(MAX(used), 0) + 1 FROM files)
                     WHERE space = ?1 AND id = ?2",
                    params![slug, id],
                )
                .map_err(sql)?;
        }
        Ok(row)
    }

    pub fn keep_file(
        &mut self,
        slug: &str,
        id: i64,
        name: &str,
        kind: &str,
        size: u64,
        cap: u64,
    ) -> Result<Vec<(String, i64)>, String> {
        let tx = self.db.transaction().map_err(sql)?;
        tx.execute(
            "INSERT INTO files (space, id, name, type, size, used)
             VALUES (?1, ?2, ?3, ?4, ?5, (SELECT COALESCE(MAX(used), 0) + 1 FROM files))
             ON CONFLICT (space, id) DO UPDATE SET name = excluded.name, type = excluded.type,
                 size = excluded.size, used = excluded.used",
            params![slug, id, name, kind, size as i64],
        )
        .map_err(sql)?;
        let mut gone = Vec::new();
        {
            let mut oldest = tx
                .prepare_cached("SELECT space, id, size FROM files ORDER BY used")
                .map_err(sql)?;
            let rows = oldest
                .query_map([], |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, i64>(1)?,
                        row.get::<_, i64>(2)?,
                    ))
                })
                .map_err(sql)?
                .collect::<Result<Vec<_>, _>>()
                .map_err(sql)?;
            let mut held: u64 = rows.iter().map(|(_, _, size)| *size as u64).sum();
            for (space, n, size) in rows {
                if held <= cap || (space == slug && n == id) {
                    break;
                }
                held -= size as u64;
                gone.push((space, n));
            }
        }
        for (space, n) in &gone {
            tx.execute(
                "DELETE FROM files WHERE space = ?1 AND id = ?2",
                params![space, n],
            )
            .map_err(sql)?;
        }
        tx.commit().map_err(sql)?;
        Ok(gone)
    }

    pub fn drop_file(&self, slug: &str, id: i64) -> Result<(), String> {
        self.db
            .execute(
                "DELETE FROM files WHERE space = ?1 AND id = ?2",
                params![slug, id],
            )
            .map(|_| ())
            .map_err(sql)
    }

    pub fn keep_thread(
        &self,
        slug: &str,
        n: i64,
        changed_at: &str,
        thread: &Value,
    ) -> Result<(), String> {
        self.db
            .execute(
                "INSERT INTO threads (space, n, changed_at, thread) VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT (space, n) DO UPDATE SET changed_at = excluded.changed_at, thread = excluded.thread",
                params![slug, n, changed_at, text(thread)?],
            )
            .map(|_| ())
            .map_err(sql)
    }
}

fn put_people(tx: &Transaction<'_>, slug: &str, people: &[Value]) -> Result<(), String> {
    let mut insert = tx
        .prepare_cached(
            "INSERT INTO people (space, place, username, person) VALUES (?1, ?2, ?3, ?4)",
        )
        .map_err(sql)?;
    for (place, person) in people.iter().enumerate() {
        insert
            .execute(params![
                slug,
                place as i64,
                person["username"].as_str().unwrap_or_default(),
                text(person)?
            ])
            .map_err(sql)?;
    }
    Ok(())
}

fn stale_name(slug: &str) -> String {
    format!("stale:{slug}")
}

fn write(tx: &Transaction<'_>, kept: &Kept) -> Result<(), String> {
    let slug = kept.slug.as_str();
    tx.execute("DELETE FROM counters WHERE name = ?1", [stale_name(slug)])
        .map_err(sql)?;
    let mut head = kept.board.clone();
    let (cards, people, projects) = match head.as_object_mut() {
        Some(map) => (
            map.remove("cards"),
            map.remove("people"),
            map.remove("projects"),
        ),
        None => (None, None, None),
    };
    let cards = match cards {
        Some(Value::Array(cards)) => cards,
        _ => Vec::new(),
    };
    for table in ["cards", "search", "projects"] {
        tx.execute(&format!("DELETE FROM {table} WHERE space = ?1"), [slug])
            .map_err(sql)?;
    }
    let mut rows: BTreeMap<i64, (Option<usize>, Option<usize>, &Value)> = BTreeMap::new();
    for (place, card) in cards.iter().enumerate() {
        if let Some(n) = number_of(card) {
            rows.insert(n, (Some(place), None, card));
        }
    }
    for (listed, issue) in kept.issues.iter().enumerate() {
        if let Some(n) = number_of(issue) {
            rows.entry(n)
                .and_modify(|row| row.1 = Some(listed))
                .or_insert((None, Some(listed), issue));
        }
    }
    {
        let mut insert = tx
            .prepare_cached(
                "INSERT INTO cards (space, n, place, listed, key, title, changed_at, card, issue)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            )
            .map_err(sql)?;
        let mut index = tx
            .prepare_cached("INSERT INTO search (space, n, key, title) VALUES (?1, ?2, ?3, ?4)")
            .map_err(sql)?;
        for (n, (place, listed, seen)) in &rows {
            let card = place.map(|at| &cards[at]);
            let issue = listed.map(|at| &kept.issues[at]);
            let key = crate::wire::today_key(seen["key"].as_str().unwrap_or_default().to_owned());
            let title = seen["title"].as_str().unwrap_or_default();
            insert
                .execute(params![
                    slug,
                    n,
                    place.map(|at| at as i64),
                    listed.map(|at| at as i64),
                    key,
                    title,
                    card.and_then(|c| c["changed_at"].as_str()),
                    card.map(text).transpose()?,
                    issue.map(text).transpose()?,
                ])
                .map_err(sql)?;
            index.execute(params![slug, n, key, title]).map_err(sql)?;
        }
    }
    let had_people = match &people {
        Some(Value::Array(people)) => {
            tx.execute("DELETE FROM people WHERE space = ?1", [slug])
                .map_err(sql)?;
            put_people(tx, slug, people)?;
            true
        }
        _ => tx
            .query_row("SELECT people FROM spaces WHERE slug = ?1", [slug], |row| {
                row.get::<_, bool>(0)
            })
            .optional()
            .map_err(sql)?
            .unwrap_or(false),
    };
    let had_projects = match &projects {
        Some(Value::Array(projects)) => {
            let mut insert = tx
                .prepare_cached("INSERT INTO projects (space, place, project) VALUES (?1, ?2, ?3)")
                .map_err(sql)?;
            for (place, project) in projects.iter().enumerate() {
                insert
                    .execute(params![slug, place as i64, text(project)?])
                    .map_err(sql)?;
            }
            true
        }
        _ => false,
    };
    tx.execute(
        "INSERT INTO spaces (slug, name, read_at, cursor, head, people, projects)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT (slug) DO UPDATE SET name = excluded.name, read_at = excluded.read_at,
             cursor = excluded.cursor, head = excluded.head, people = excluded.people,
             projects = excluded.projects",
        params![
            slug,
            kept.name,
            kept.read_at,
            head["cursor"].as_str(),
            text(&head)?,
            had_people,
            had_projects
        ],
    )
    .map_err(sql)?;
    Ok(())
}

pub fn summary_from(card: &Value, issue: Option<&Value>) -> Value {
    let mut summary = issue.cloned().unwrap_or_else(|| json!({}));
    if !summary.is_object() {
        summary = json!({});
    }
    if let Some(n) = number_of(card) {
        summary["id"] = json!(n);
    }
    for field in [
        "key", "kind", "status", "label", "project", "title", "mark", "sending",
    ] {
        if let Some(value) = card.get(field) {
            summary[field] = value.clone();
        }
    }
    summary["assignee"] = match card["assignee"].as_str() {
        Some(who) => json!({"username": who}),
        None => Value::Null,
    };
    if card["created_at"].is_string() {
        summary["created_at"] = card["created_at"].clone();
    }
    if card["changed_at"].is_string() {
        summary["updated_at"] = card["changed_at"].clone();
    }
    summary
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join("store-tests")
            .join(format!("{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn kept(cards: Value, issues: Vec<Value>) -> Kept {
        Kept {
            slug: "main".into(),
            name: "Acme Co".into(),
            read_at: "2026-12-01T00:00:00Z".into(),
            board: json!({
                "board": {"lanes": [{"word": "new", "label": "New"}]},
                "cards": cards,
                "projects": ["Shop", "Blog"],
                "people": [{"username": "ada.lovelace", "name": "Ada Lovelace"}],
                "cursor": "2026-12-01T00:00:00.000Z|9",
            }),
            issues,
        }
    }

    #[test]
    fn a_write_marks_its_space_stale_until_the_copy_is_kept_again() {
        let dir = scratch("stale");
        let mut store = Store::open(&dir).unwrap();
        store.put(&kept(json!([]), Vec::new())).unwrap();
        assert!(!store.stale("main").unwrap());
        store.mark_stale("main").unwrap();
        assert!(store.stale("main").unwrap());
        assert!(!store.stale("other").unwrap());
        store.put(&kept(json!([]), Vec::new())).unwrap();
        assert!(!store.stale("main").unwrap());
    }

    #[test]
    fn a_copy_comes_back_as_it_was_kept_in_order_and_search_finds_its_words() {
        let dir = scratch("round");
        let mut store = Store::open(&dir).unwrap();
        let first = kept(
            json!([
                {"key": "BUG-9", "title": "Café total stays at zero", "changed_at": "2026-12-01T00:00:00Z"},
                {"key": "BUG-2", "title": "Footer link", "changed_at": "2026-11-01T00:00:00Z"},
            ]),
            vec![
                json!({"id": 2, "key": "BUG-2", "title": "Footer link"}),
                json!({"id": 9, "key": "BUG-9", "title": "Café total stays at zero"}),
                json!({"id": 4, "key": "BUG-4", "title": "Only listed"}),
            ],
        );
        store.put(&first).unwrap();
        assert_eq!(store.kept("main").unwrap().unwrap(), first);
        assert_eq!(store.search("main", "cafe tot").unwrap(), [9]);
        assert_eq!(store.search("main", "link").unwrap(), [2]);
        assert!(store.search("other", "link").unwrap().is_empty());
        assert!(store.kept("other").unwrap().is_none());
        let mut second = kept(json!([{"key": "BUG-2", "title": "Footer"}]), Vec::new());
        second.board.as_object_mut().unwrap().remove("people");
        store.put(&second).unwrap();
        let back = store.kept("main").unwrap().unwrap();
        assert_eq!(
            back.board["cards"],
            json!([{"key": "BUG-2", "title": "Footer"}])
        );
        assert_eq!(back.board["people"][0]["username"], "ada.lovelace");
        assert!(store.search("main", "cafe").unwrap().is_empty());
    }

    #[test]
    fn card_keys_a_card_kept_under_an_old_key_lists_and_searches_by_its_new_key() {
        let dir = scratch("old-keys");
        let mut store = Store::open(&dir).unwrap();
        store
            .put(&kept(
                json!([{"key": "FEAT-12", "kind": "feature", "status": "done", "title": "Dark mode"}]),
                vec![json!({"id": 12, "key": "FEAT-12", "kind": "feature", "title": "Dark mode"})],
            ))
            .unwrap();
        for word in ["FTR-12", "FEAT-12", "ftr-1", "feat-12", "dark"] {
            assert_eq!(store.search("main", word).unwrap(), [12], "{word}");
        }
        assert!(store.search("main", "TSK-12").unwrap().is_empty());
        let back = store.kept("main").unwrap().unwrap();
        let card = &back.board["cards"][0];
        let summary: crate::wire::Summary =
            serde_json::from_value(summary_from(card, Some(&back.issues[0]))).unwrap();
        assert_eq!(summary.key, "FTR-12");
    }

    #[test]
    fn a_summary_takes_the_boards_fields_over_what_the_list_gave() {
        let card = json!({"key": "BUG-9", "kind": "bug", "status": "planned", "label": "Planned", "title": "New title",
            "host": "shop.example.com", "assignee": "grace.hopper", "changed_at": "2026-12-02T00:00:00Z"});
        let issue =
            json!({"id": 9, "key": "BUG-9", "title": "Old", "reporter": {"name": "Grace Hopper"}});
        let summary = summary_from(&card, Some(&issue));
        assert_eq!(summary["title"], "New title");
        assert_eq!(summary["reporter"]["name"], "Grace Hopper");
        assert_eq!(summary["assignee"], json!({"username": "grace.hopper"}));
        assert_eq!(summary["updated_at"], "2026-12-02T00:00:00Z");
        assert!(serde_json::from_value::<crate::wire::Summary>(summary).is_ok());
    }
}
