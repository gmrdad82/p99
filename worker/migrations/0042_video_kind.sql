PRAGMA defer_foreign_keys = true;

DROP TABLE IF EXISTS video_items;
CREATE TABLE video_items AS SELECT * FROM items;
DROP TABLE IF EXISTS video_seq;
CREATE TABLE video_seq AS SELECT COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'items'), 0) AS seq;

DROP TABLE items;

CREATE TABLE items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_uid TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('bug', 'feature', 'improvement', 'question', 'task', 'video')),
  label_id INTEGER NOT NULL REFERENCES labels (id),
  open INTEGER NOT NULL CHECK (open IN (0, 1)),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  host TEXT,
  page_url TEXT NOT NULL,
  page_path TEXT NOT NULL,
  page_title TEXT NOT NULL,
  reporter_email TEXT NOT NULL,
  reporter_name TEXT NOT NULL,
  reporter_json TEXT NOT NULL,
  reporter_agent INTEGER NOT NULL DEFAULT 0 CHECK (reporter_agent IN (0, 1)),
  assignee TEXT,
  duplicate_of INTEGER REFERENCES items (id),
  context_json TEXT NOT NULL,
  marks_json TEXT NOT NULL,
  search_text TEXT NOT NULL,
  comment_count INTEGER NOT NULL DEFAULT 0,
  public_comment_count INTEGER NOT NULL DEFAULT 0,
  attachment_count INTEGER NOT NULL DEFAULT 0,
  public_attachment_count INTEGER NOT NULL DEFAULT 0,
  activity_at TEXT NOT NULL,
  public_activity_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  closed_at TEXT,
  resolution TEXT CHECK (resolution IN ('fixed', 'abandoned', 'duplicate')),
  reporter_via TEXT,
  project_id INTEGER REFERENCES projects (id),
  mark TEXT CHECK (mark IN ('check', 'cross')),
  due TEXT,
  due_set TEXT,
  CHECK (open = (resolution IS NULL))
);

INSERT INTO items SELECT * FROM video_items ORDER BY id;

INSERT INTO items (id, client_uid, kind, label_id, open, title, body, host, page_url, page_path, page_title,
  reporter_email, reporter_name, reporter_json, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at)
SELECT s.seq, 'video-seq', 'task', COALESCE((SELECT min(id) FROM labels), 0), 1, '', '', NULL, '', '', '', '', '', '{}', '{}', '[]', '', '', '', '', ''
FROM video_seq s WHERE s.seq > (SELECT COALESCE(max(id), 0) FROM video_items);
DELETE FROM items WHERE client_uid = 'video-seq' AND id > (SELECT COALESCE(max(id), 0) FROM video_items);

DROP TABLE video_items;
DROP TABLE video_seq;

CREATE INDEX items_open ON items (open, id);
CREATE INDEX items_label ON items (label_id, host);
CREATE INDEX items_kind ON items (kind, id);
CREATE INDEX items_reporter ON items (reporter_email, id);
CREATE INDEX items_reporter_open_path ON items (reporter_email, open, page_path);
CREATE INDEX items_path ON items (page_path, open, id);
CREATE INDEX items_host ON items (host, open, id);
CREATE INDEX items_host_reporter ON items (host, reporter_email, id);
CREATE INDEX items_duplicate ON items (duplicate_of, reporter_email);
CREATE INDEX items_project_id ON items (project_id, open, id);
CREATE INDEX items_closed ON items (open, closed_at);
CREATE INDEX items_done ON items (open, project_id, mark, substr(closed_at, 1, 4));
CREATE INDEX items_updated ON items (updated_at);
CREATE INDEX items_project_activity ON items (project_id, activity_at);
CREATE INDEX items_due_for ON items (lower(COALESCE(assignee, reporter_email)), due) WHERE due IS NOT NULL AND open = 1;
CREATE INDEX items_due ON items (open, due) WHERE due IS NOT NULL;

CREATE TRIGGER done_counts_insert AFTER INSERT ON items
WHEN NEW.open = 0 AND NEW.closed_at IS NOT NULL
BEGIN
  INSERT INTO done_counts (project_id, host, mark, year, n)
  VALUES (COALESCE(NEW.project_id, 0), COALESCE(NEW.host, ''), COALESCE(NEW.mark, ''), substr(NEW.closed_at, 1, 4), 1)
  ON CONFLICT (project_id, host, mark, year) DO UPDATE SET n = n + 1;
END;

CREATE TRIGGER done_counts_delete AFTER DELETE ON items
WHEN OLD.open = 0 AND OLD.closed_at IS NOT NULL
BEGIN
  UPDATE done_counts SET n = n - 1
  WHERE project_id = COALESCE(OLD.project_id, 0) AND host = COALESCE(OLD.host, '') AND mark = COALESCE(OLD.mark, '') AND year = substr(OLD.closed_at, 1, 4);
END;

CREATE TRIGGER done_counts_update AFTER UPDATE OF open, closed_at, mark, project_id, host ON items
WHEN OLD.open IS NOT NEW.open OR substr(OLD.closed_at, 1, 4) IS NOT substr(NEW.closed_at, 1, 4) OR OLD.mark IS NOT NEW.mark
  OR OLD.project_id IS NOT NEW.project_id OR OLD.host IS NOT NEW.host
BEGIN
  UPDATE done_counts SET n = n - 1
  WHERE OLD.open = 0 AND OLD.closed_at IS NOT NULL
    AND project_id = COALESCE(OLD.project_id, 0) AND host = COALESCE(OLD.host, '') AND mark = COALESCE(OLD.mark, '') AND year = substr(OLD.closed_at, 1, 4);
  INSERT INTO done_counts (project_id, host, mark, year, n)
  SELECT COALESCE(NEW.project_id, 0), COALESCE(NEW.host, ''), COALESCE(NEW.mark, ''), substr(NEW.closed_at, 1, 4), 1
  WHERE NEW.open = 0 AND NEW.closed_at IS NOT NULL
  ON CONFLICT (project_id, host, mark, year) DO UPDATE SET n = n + 1;
END;

CREATE TRIGGER changes_items_insert AFTER INSERT ON items BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;

CREATE TRIGGER changes_items_update AFTER UPDATE ON items BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;

CREATE TRIGGER changes_items_delete AFTER DELETE ON items BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;

CREATE TRIGGER gone_items_log AFTER DELETE ON items BEGIN
  INSERT INTO gone_items (item_id) VALUES (OLD.id);
END;

CREATE TRIGGER follows_item_insert AFTER INSERT ON items BEGIN
  INSERT OR IGNORE INTO follows (email, item_id, host, project_id, open, unread, replied)
  SELECT NEW.reporter_email, i.id, i.host, i.project_id, i.open,
    i.activity_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = NEW.reporter_email AND r.item_id = i.id), ''),
    EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = i.id AND lower(cm.author_email) <> lower(NEW.reporter_email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = NEW.reporter_email AND r.item_id = i.id), ''))
  FROM items i WHERE i.id = NEW.id;
  INSERT OR IGNORE INTO follows (email, item_id, host, project_id, open, unread, replied)
  SELECT NEW.reporter_email, i.id, i.host, i.project_id, i.open,
    i.activity_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = NEW.reporter_email AND r.item_id = i.id), ''),
    EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = i.id AND lower(cm.author_email) <> lower(NEW.reporter_email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = NEW.reporter_email AND r.item_id = i.id), ''))
  FROM items i WHERE i.id = NEW.duplicate_of;
  INSERT OR IGNORE INTO follows (email, item_id, host, project_id, open, unread, replied)
  SELECT d.reporter_email, i.id, i.host, i.project_id, i.open,
    i.activity_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = d.reporter_email AND r.item_id = i.id), ''),
    EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = i.id AND lower(cm.author_email) <> lower(d.reporter_email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = d.reporter_email AND r.item_id = i.id), ''))
  FROM items i JOIN items d ON d.duplicate_of = i.id WHERE i.id = NEW.id;
END;

CREATE TRIGGER follows_item_owner AFTER UPDATE OF reporter_email, duplicate_of ON items
WHEN OLD.reporter_email IS NOT NEW.reporter_email OR OLD.duplicate_of IS NOT NEW.duplicate_of
BEGIN
  DELETE FROM follows WHERE email = OLD.reporter_email AND item_id IN (OLD.id, OLD.duplicate_of) AND NOT EXISTS (SELECT 1 FROM items x WHERE x.id = follows.item_id AND x.reporter_email = follows.email) AND NOT EXISTS (SELECT 1 FROM items x WHERE x.duplicate_of = follows.item_id AND x.reporter_email = follows.email);
  INSERT OR IGNORE INTO follows (email, item_id, host, project_id, open, unread, replied)
  SELECT NEW.reporter_email, i.id, i.host, i.project_id, i.open,
    i.activity_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = NEW.reporter_email AND r.item_id = i.id), ''),
    EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = i.id AND lower(cm.author_email) <> lower(NEW.reporter_email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = NEW.reporter_email AND r.item_id = i.id), ''))
  FROM items i WHERE i.id = NEW.id;
  INSERT OR IGNORE INTO follows (email, item_id, host, project_id, open, unread, replied)
  SELECT NEW.reporter_email, i.id, i.host, i.project_id, i.open,
    i.activity_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = NEW.reporter_email AND r.item_id = i.id), ''),
    EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = i.id AND lower(cm.author_email) <> lower(NEW.reporter_email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = NEW.reporter_email AND r.item_id = i.id), ''))
  FROM items i WHERE i.id = NEW.duplicate_of;
END;

CREATE TRIGGER follows_item_change AFTER UPDATE OF activity_at, open, host, project_id ON items
WHEN OLD.activity_at IS NOT NEW.activity_at OR OLD.open IS NOT NEW.open OR OLD.host IS NOT NEW.host OR OLD.project_id IS NOT NEW.project_id
BEGIN
  UPDATE follows SET host = (SELECT host FROM items WHERE id = follows.item_id), project_id = (SELECT project_id FROM items WHERE id = follows.item_id), open = (SELECT open FROM items WHERE id = follows.item_id),
    unread = (SELECT activity_at FROM items WHERE id = follows.item_id) > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''),
    replied = EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = follows.item_id AND lower(cm.author_email) <> lower(follows.email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''))
  WHERE item_id = NEW.id;
END;

CREATE TRIGGER follows_item_delete AFTER DELETE ON items BEGIN
  DELETE FROM follows WHERE item_id = OLD.id;
  DELETE FROM follows WHERE email = OLD.reporter_email AND item_id = OLD.duplicate_of AND NOT EXISTS (SELECT 1 FROM items x WHERE x.id = follows.item_id AND x.reporter_email = follows.email) AND NOT EXISTS (SELECT 1 FROM items x WHERE x.duplicate_of = follows.item_id AND x.reporter_email = follows.email);
END;

CREATE TRIGGER mentions_gone AFTER DELETE ON items BEGIN DELETE FROM mentions WHERE item_id = OLD.id; END;
