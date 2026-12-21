CREATE TABLE reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  comment_id INTEGER,
  by_email TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('spam', 'abuse', 'other')),
  note TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'dismissed', 'removed')),
  closed_by TEXT,
  closed_at TEXT
);

CREATE INDEX reports_state ON reports (state, id);
CREATE INDEX reports_item ON reports (item_id, comment_id);

CREATE TRIGGER reports_gone AFTER DELETE ON items BEGIN DELETE FROM reports WHERE item_id = OLD.id; END;

CREATE TABLE blocks (
  email TEXT NOT NULL,
  blocked TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (email, blocked)
);

CREATE INDEX blocks_blocked ON blocks (blocked, email);

ALTER TABLE usage ADD COLUMN reports INTEGER NOT NULL DEFAULT 0;
