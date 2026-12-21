CREATE TABLE email_on (
  email TEXT PRIMARY KEY,
  at TEXT NOT NULL
);

INSERT OR IGNORE INTO email_on (email, at)
SELECT DISTINCT lower(c.email), strftime('%Y-%m-%dT%H:%M:%fZ', 'now') FROM codes c
WHERE c.role = 'owner' AND c.revoked_at IS NULL
  AND lower(c.email) NOT IN (SELECT email FROM email_off)
  AND c.created_at <= (SELECT min(at) FROM email_off);

CREATE TABLE digest_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  item_id INTEGER NOT NULL,
  detail_json TEXT NOT NULL,
  at TEXT NOT NULL
);

CREATE INDEX digest_events_email ON digest_events (email, id);

CREATE TABLE digest_state (
  email TEXT PRIMARY KEY,
  due_at TEXT,
  last_at TEXT,
  day TEXT,
  sent INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX digest_state_due ON digest_state (due_at);
