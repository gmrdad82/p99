ALTER TABLE comments ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;
ALTER TABLE comments ADD COLUMN to_agent TEXT;

CREATE TABLE turns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  comment_id INTEGER NOT NULL,
  revision INTEGER NOT NULL,
  email TEXT NOT NULL,
  kind TEXT NOT NULL,
  from_agent TEXT,
  to_agent TEXT NOT NULL,
  state TEXT NOT NULL,
  opened_at TEXT NOT NULL,
  sent_at TEXT,
  taken_at TEXT,
  session TEXT,
  ended_at TEXT,
  answered_by INTEGER
);

CREATE UNIQUE INDEX turns_open ON turns (email, item_id, to_agent) WHERE state IN ('waiting', 'sent', 'taken');
CREATE INDEX turns_item ON turns (item_id, id);

CREATE TABLE talks (
  item_id INTEGER NOT NULL,
  email TEXT NOT NULL,
  agent TEXT NOT NULL,
  other TEXT,
  state TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  comment_id INTEGER,
  revision INTEGER,
  at TEXT NOT NULL,
  PRIMARY KEY (item_id, email)
);

CREATE TRIGGER changes_turns_insert AFTER INSERT ON turns BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_turns_update AFTER UPDATE ON turns BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_talks_insert AFTER INSERT ON talks BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_talks_update AFTER UPDATE ON talks BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;

CREATE TRIGGER comments_edited AFTER UPDATE OF body ON comments WHEN NEW.body IS NOT OLD.body
BEGIN
  UPDATE comments SET revision = OLD.revision + 1 WHERE id = NEW.id;
  UPDATE turns SET state = 'dropped', ended_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  WHERE item_id = NEW.item_id AND comment_id = NEW.id AND kind = 'agreed' AND state IN ('waiting', 'sent', 'taken');
  UPDATE turns SET revision = OLD.revision + 1, state = 'waiting', opened_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
    sent_at = NULL, taken_at = NULL, session = NULL, ended_at = NULL, answered_by = NULL
  WHERE id = (SELECT max(id) FROM turns WHERE item_id = NEW.item_id AND comment_id = NEW.id AND kind = 'comment')
    AND NEW.id = (SELECT max(c.id) FROM comments c WHERE c.item_id = NEW.item_id AND c.to_agent IS NOT NULL AND lower(c.author_email) = lower(NEW.author_email))
    AND EXISTS (SELECT 1 FROM talks k WHERE k.item_id = NEW.item_id AND k.email = turns.email AND k.state IN ('talking', 'agreed'));
  DELETE FROM mentions WHERE item_id = NEW.item_id AND reason = 'ask'
    AND email IN (SELECT t.email FROM talks t WHERE t.item_id = NEW.item_id AND t.state = 'agreed' AND t.comment_id = NEW.id);
  UPDATE talks SET state = 'talking', comment_id = NULL, revision = NULL
  WHERE item_id = NEW.item_id AND state = 'agreed' AND comment_id = NEW.id;
END;

CREATE TRIGGER talks_person AFTER INSERT ON comments WHEN NEW.author_agent = 0
BEGIN
  UPDATE talks SET n = 0, state = CASE WHEN state IN ('stopped', 'agreed') THEN 'talking' ELSE state END, comment_id = NULL, revision = NULL
  WHERE item_id = NEW.item_id AND email = lower(NEW.author_email) AND state <> 'ended';
END;

CREATE TRIGGER talks_closed AFTER UPDATE OF open ON items WHEN OLD.open = 1 AND NEW.open = 0
BEGIN
  UPDATE turns SET state = 'dropped', ended_at = NEW.updated_at WHERE item_id = NEW.id AND state IN ('waiting', 'sent', 'taken');
  UPDATE talks SET state = 'ended' WHERE item_id = NEW.id AND state <> 'ended';
END;

DROP TRIGGER IF EXISTS follows_item_insert;
DROP TRIGGER IF EXISTS follows_item_owner;
DROP TRIGGER IF EXISTS follows_item_change;
DROP TRIGGER IF EXISTS follows_read_insert;
DROP TRIGGER IF EXISTS follows_read_update;
DROP TRIGGER IF EXISTS follows_read_delete;
DROP TRIGGER IF EXISTS follows_comment_insert;
DROP TRIGGER IF EXISTS follows_comment_update;
DROP TRIGGER IF EXISTS follows_comment_delete;

CREATE TRIGGER follows_item_insert AFTER INSERT ON items BEGIN
  INSERT OR IGNORE INTO follows (email, item_id, project_id, open, unread, replied)
  SELECT NEW.reporter_email, i.id, i.project_id, i.open,
    i.activity_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = NEW.reporter_email AND r.item_id = i.id), ''),
    EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = i.id AND cm.to_agent IS NULL AND lower(cm.author_email) <> lower(NEW.reporter_email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = NEW.reporter_email AND r.item_id = i.id), ''))
  FROM items i WHERE i.id = NEW.id;
  INSERT OR IGNORE INTO follows (email, item_id, project_id, open, unread, replied)
  SELECT NEW.reporter_email, i.id, i.project_id, i.open,
    i.activity_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = NEW.reporter_email AND r.item_id = i.id), ''),
    EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = i.id AND cm.to_agent IS NULL AND lower(cm.author_email) <> lower(NEW.reporter_email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = NEW.reporter_email AND r.item_id = i.id), ''))
  FROM items i WHERE i.id = NEW.duplicate_of;
  INSERT OR IGNORE INTO follows (email, item_id, project_id, open, unread, replied)
  SELECT d.reporter_email, i.id, i.project_id, i.open,
    i.activity_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = d.reporter_email AND r.item_id = i.id), ''),
    EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = i.id AND cm.to_agent IS NULL AND lower(cm.author_email) <> lower(d.reporter_email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = d.reporter_email AND r.item_id = i.id), ''))
  FROM items i JOIN items d ON d.duplicate_of = i.id WHERE i.id = NEW.id;
END;

CREATE TRIGGER follows_item_owner AFTER UPDATE OF reporter_email, duplicate_of ON items
WHEN OLD.reporter_email IS NOT NEW.reporter_email OR OLD.duplicate_of IS NOT NEW.duplicate_of
BEGIN
  DELETE FROM follows WHERE email = OLD.reporter_email AND item_id IN (OLD.id, OLD.duplicate_of) AND NOT EXISTS (SELECT 1 FROM items x WHERE x.id = follows.item_id AND x.reporter_email = follows.email) AND NOT EXISTS (SELECT 1 FROM items x WHERE x.duplicate_of = follows.item_id AND x.reporter_email = follows.email);
  INSERT OR IGNORE INTO follows (email, item_id, project_id, open, unread, replied)
  SELECT NEW.reporter_email, i.id, i.project_id, i.open,
    i.activity_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = NEW.reporter_email AND r.item_id = i.id), ''),
    EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = i.id AND cm.to_agent IS NULL AND lower(cm.author_email) <> lower(NEW.reporter_email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = NEW.reporter_email AND r.item_id = i.id), ''))
  FROM items i WHERE i.id = NEW.id;
  INSERT OR IGNORE INTO follows (email, item_id, project_id, open, unread, replied)
  SELECT NEW.reporter_email, i.id, i.project_id, i.open,
    i.activity_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = NEW.reporter_email AND r.item_id = i.id), ''),
    EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = i.id AND cm.to_agent IS NULL AND lower(cm.author_email) <> lower(NEW.reporter_email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = NEW.reporter_email AND r.item_id = i.id), ''))
  FROM items i WHERE i.id = NEW.duplicate_of;
END;

CREATE TRIGGER follows_item_change AFTER UPDATE OF activity_at, open, project_id ON items
WHEN OLD.activity_at IS NOT NEW.activity_at OR OLD.open IS NOT NEW.open OR OLD.project_id IS NOT NEW.project_id
BEGIN
  UPDATE follows SET project_id = (SELECT project_id FROM items WHERE id = follows.item_id), open = (SELECT open FROM items WHERE id = follows.item_id),
    unread = (SELECT activity_at FROM items WHERE id = follows.item_id) > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''),
    replied = EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = follows.item_id AND cm.to_agent IS NULL AND lower(cm.author_email) <> lower(follows.email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''))
  WHERE item_id = NEW.id;
END;

CREATE TRIGGER follows_read_insert AFTER INSERT ON reads BEGIN
  UPDATE follows SET project_id = (SELECT project_id FROM items WHERE id = follows.item_id), open = (SELECT open FROM items WHERE id = follows.item_id),
    unread = (SELECT activity_at FROM items WHERE id = follows.item_id) > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''),
    replied = EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = follows.item_id AND cm.to_agent IS NULL AND lower(cm.author_email) <> lower(follows.email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''))
  WHERE email = NEW.actor_email AND item_id = NEW.item_id;
END;

CREATE TRIGGER follows_read_update AFTER UPDATE ON reads BEGIN
  UPDATE follows SET project_id = (SELECT project_id FROM items WHERE id = follows.item_id), open = (SELECT open FROM items WHERE id = follows.item_id),
    unread = (SELECT activity_at FROM items WHERE id = follows.item_id) > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''),
    replied = EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = follows.item_id AND cm.to_agent IS NULL AND lower(cm.author_email) <> lower(follows.email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''))
  WHERE email = OLD.actor_email AND item_id = OLD.item_id;
  UPDATE follows SET project_id = (SELECT project_id FROM items WHERE id = follows.item_id), open = (SELECT open FROM items WHERE id = follows.item_id),
    unread = (SELECT activity_at FROM items WHERE id = follows.item_id) > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''),
    replied = EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = follows.item_id AND cm.to_agent IS NULL AND lower(cm.author_email) <> lower(follows.email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''))
  WHERE email = NEW.actor_email AND item_id = NEW.item_id;
END;

CREATE TRIGGER follows_read_delete AFTER DELETE ON reads BEGIN
  UPDATE follows SET project_id = (SELECT project_id FROM items WHERE id = follows.item_id), open = (SELECT open FROM items WHERE id = follows.item_id),
    unread = (SELECT activity_at FROM items WHERE id = follows.item_id) > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''),
    replied = EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = follows.item_id AND cm.to_agent IS NULL AND lower(cm.author_email) <> lower(follows.email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''))
  WHERE email = OLD.actor_email AND item_id = OLD.item_id;
END;

CREATE TRIGGER follows_comment_insert AFTER INSERT ON comments BEGIN
  UPDATE follows SET project_id = (SELECT project_id FROM items WHERE id = follows.item_id), open = (SELECT open FROM items WHERE id = follows.item_id),
    unread = (SELECT activity_at FROM items WHERE id = follows.item_id) > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''),
    replied = EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = follows.item_id AND cm.to_agent IS NULL AND lower(cm.author_email) <> lower(follows.email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''))
  WHERE item_id = NEW.item_id;
END;

CREATE TRIGGER follows_comment_update AFTER UPDATE OF item_id, author_email, created_at ON comments BEGIN
  UPDATE follows SET project_id = (SELECT project_id FROM items WHERE id = follows.item_id), open = (SELECT open FROM items WHERE id = follows.item_id),
    unread = (SELECT activity_at FROM items WHERE id = follows.item_id) > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''),
    replied = EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = follows.item_id AND cm.to_agent IS NULL AND lower(cm.author_email) <> lower(follows.email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''))
  WHERE item_id IN (OLD.item_id, NEW.item_id);
END;

CREATE TRIGGER follows_comment_delete AFTER DELETE ON comments BEGIN
  UPDATE follows SET project_id = (SELECT project_id FROM items WHERE id = follows.item_id), open = (SELECT open FROM items WHERE id = follows.item_id),
    unread = (SELECT activity_at FROM items WHERE id = follows.item_id) > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''),
    replied = EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = follows.item_id AND cm.to_agent IS NULL AND lower(cm.author_email) <> lower(follows.email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''))
  WHERE item_id = OLD.item_id;
END;
