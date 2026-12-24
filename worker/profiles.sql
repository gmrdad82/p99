CREATE TABLE IF NOT EXISTS spaces (
  slug TEXT PRIMARY KEY,
  key_hash TEXT NOT NULL,
  rank INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS profiles (
  email TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  avatar TEXT,
  source_rank INTEGER,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS profiles_skeleton ON profiles (
  replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(
    username, '.', ''), '_', ''), '-', ''), '0', 'o'), '1', 'l'), 'i', 'l'), '3', 'e'), '4', 'a'), '5', 's'), '7', 't'), '8', 'b'), 'rn', 'm'), 'vv', 'w')
);
CREATE TABLE IF NOT EXISTS seats (
  space TEXT NOT NULL,
  email TEXT NOT NULL,
  PRIMARY KEY (space, email)
);
CREATE INDEX IF NOT EXISTS seats_email ON seats (email);
DROP TABLE IF EXISTS asks;
CREATE TABLE IF NOT EXISTS member_checks (
  slug TEXT PRIMARY KEY,
  url TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS hops (
  hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  host TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS hops_expires ON hops (expires_at);
CREATE INDEX IF NOT EXISTS hops_email ON hops (email);
CREATE TABLE IF NOT EXISTS door_spaces (
  handle TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS door_codes (
  email TEXT PRIMARY KEY,
  hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  tries INTEGER NOT NULL,
  sent_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS door_codes_expires ON door_codes (expires_at);
CREATE TABLE IF NOT EXISTS door_sessions (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS door_sessions_expires ON door_sessions (expires_at);
CREATE INDEX IF NOT EXISTS door_sessions_email ON door_sessions (email);
DROP TABLE IF EXISTS door_tries;
CREATE TABLE IF NOT EXISTS door_limits (
  key TEXT PRIMARY KEY,
  slot INTEGER NOT NULL,
  n INTEGER NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS door_limits_at ON door_limits (at);
CREATE TABLE IF NOT EXISTS forgotten (
  hash TEXT PRIMARY KEY,
  at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS prefs (
  email TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS backup_runs (
  date TEXT PRIMARY KEY,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  table_index INTEGER NOT NULL DEFAULT 0,
  after_rowid INTEGER NOT NULL DEFAULT 0,
  page INTEGER NOT NULL DEFAULT 0,
  rows_json TEXT NOT NULL DEFAULT '{}',
  pages INTEGER NOT NULL DEFAULT 0,
  marks_json TEXT,
  held_json TEXT
);
CREATE TABLE IF NOT EXISTS set_up (
  email TEXT PRIMARY KEY,
  at TEXT NOT NULL
);
INSERT OR IGNORE INTO set_up (email, at) SELECT email, updated_at FROM profiles WHERE NOT EXISTS (SELECT 1 FROM settings WHERE key = 'set_up_since');
INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('set_up_since', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
CREATE TABLE IF NOT EXISTS links (
  handle TEXT PRIMARY KEY,
  host TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('held', 'live')),
  version TEXT,
  held_until TEXT,
  linked_at TEXT,
  seen_at TEXT
);
CREATE INDEX IF NOT EXISTS links_held ON links (held_until) WHERE state = 'held';
CREATE INDEX IF NOT EXISTS links_seen ON links (coalesce(seen_at, linked_at)) WHERE state = 'live';
CREATE TABLE IF NOT EXISTS link_seats (
  handle TEXT NOT NULL,
  email TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending', 'accepted', 'declined')),
  at TEXT NOT NULL,
  PRIMARY KEY (handle, email)
);
CREATE INDEX IF NOT EXISTS link_seats_email ON link_seats (email);
CREATE TABLE IF NOT EXISTS link_gone (
  handle TEXT PRIMARY KEY,
  host TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS link_gone_host ON link_gone (host);
CREATE TABLE IF NOT EXISTS door_devices (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  platform TEXT NOT NULL,
  environment TEXT NOT NULL,
  at TEXT NOT NULL,
  slot INTEGER NOT NULL DEFAULT 0,
  n INTEGER NOT NULL DEFAULT 0,
  session TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS door_devices_email ON door_devices (email);
CREATE INDEX IF NOT EXISTS door_devices_session ON door_devices (session);
CREATE TABLE IF NOT EXISTS door_device_proofs (
  token_hash TEXT NOT NULL,
  session TEXT NOT NULL,
  email TEXT NOT NULL,
  platform TEXT NOT NULL,
  environment TEXT NOT NULL,
  challenge TEXT NOT NULL,
  replaces TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  PRIMARY KEY (token_hash, session)
);
CREATE INDEX IF NOT EXISTS door_device_proofs_expires ON door_device_proofs (expires_at);
CREATE INDEX IF NOT EXISTS door_device_proofs_session ON door_device_proofs (session);
CREATE INDEX IF NOT EXISTS door_device_proofs_email ON door_device_proofs (email);
CREATE TABLE IF NOT EXISTS connections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tag TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  client TEXT NOT NULL,
  client_id TEXT NOT NULL,
  return_to TEXT NOT NULL,
  resource TEXT NOT NULL,
  challenge TEXT NOT NULL,
  grant_hash TEXT NOT NULL,
  grant_until TEXT NOT NULL,
  started_at TEXT,
  until TEXT NOT NULL,
  turn INTEGER NOT NULL DEFAULT 0,
  before_turn INTEGER,
  turned_at TEXT,
  access_hash TEXT,
  access_until TEXT,
  refresh_hash TEXT,
  refresh_until TEXT,
  last_used_at TEXT,
  ended_at TEXT,
  ended_by TEXT
);
CREATE INDEX IF NOT EXISTS connections_email ON connections (email);
CREATE TABLE IF NOT EXISTS connection_spaces (
  handle TEXT NOT NULL,
  ref TEXT NOT NULL,
  connection_id INTEGER NOT NULL REFERENCES connections (id),
  link TEXT NOT NULL,
  added_at TEXT NOT NULL,
  ended_at TEXT,
  ended_by TEXT,
  told_at TEXT,
  PRIMARY KEY (handle, ref)
);
CREATE INDEX IF NOT EXISTS connection_spaces_connection ON connection_spaces (connection_id);
CREATE UNIQUE INDEX IF NOT EXISTS connection_spaces_live ON connection_spaces (connection_id, handle) WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS connection_spaces_untold ON connection_spaces (ended_at) WHERE ended_at IS NOT NULL AND told_at IS NULL;
CREATE TABLE IF NOT EXISTS door_signins (
  token_hash TEXT PRIMARY KEY,
  device TEXT NOT NULL,
  known TEXT NOT NULL DEFAULT '',
  seen_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS door_known (
  key TEXT PRIMARY KEY,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS door_known_at ON door_known (at);
CREATE TABLE IF NOT EXISTS door_record (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  kind TEXT NOT NULL,
  who TEXT,
  what TEXT
);
CREATE INDEX IF NOT EXISTS door_record_at ON door_record (at);
CREATE INDEX IF NOT EXISTS door_record_who ON door_record (who);
CREATE TABLE IF NOT EXISTS door_mailed (
  email TEXT NOT NULL,
  lane TEXT NOT NULL,
  hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  own INTEGER NOT NULL DEFAULT 0,
  others INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (email, lane)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS door_mailed_expires ON door_mailed (expires_at);
