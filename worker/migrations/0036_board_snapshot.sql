CREATE TABLE gone_items (seq INTEGER PRIMARY KEY, item_id INTEGER NOT NULL);

CREATE TRIGGER gone_items_log AFTER DELETE ON items BEGIN
  INSERT INTO gone_items (item_id) VALUES (OLD.id);
END;

CREATE TRIGGER items_touched_by_event AFTER INSERT ON events
WHEN NEW.actor_email IS NOT NULL AND NEW.kind <> 'mail'
BEGIN
  UPDATE items SET updated_at = NEW.at WHERE id = NEW.item_id AND updated_at < NEW.at;
END;

CREATE TRIGGER items_touched_by_order AFTER UPDATE OF key ON board_positions
WHEN OLD.key IS NOT NEW.key
BEGIN
  UPDATE items SET updated_at = (SELECT max(updated_at) FROM items) WHERE id = NEW.item_id;
END;

CREATE TABLE follows (
  email TEXT NOT NULL,
  item_id INTEGER NOT NULL,
  host TEXT,
  project_id INTEGER,
  open INTEGER NOT NULL DEFAULT 0,
  unread INTEGER NOT NULL DEFAULT 0,
  replied INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (email, item_id)
);

CREATE INDEX follows_item ON follows (item_id);

CREATE TABLE follow_counts (
  email TEXT NOT NULL,
  host TEXT NOT NULL,
  project_id INTEGER NOT NULL,
  open_n INTEGER NOT NULL DEFAULT 0,
  unread_n INTEGER NOT NULL DEFAULT 0,
  replied_n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (email, host, project_id)
);

CREATE TRIGGER follow_counts_insert AFTER INSERT ON follows BEGIN
  INSERT INTO follow_counts (email, host, project_id, open_n, unread_n, replied_n)
  VALUES (NEW.email, COALESCE(NEW.host, ''), COALESCE(NEW.project_id, 0), NEW.open, NEW.unread, NEW.replied)
  ON CONFLICT (email, host, project_id) DO UPDATE SET open_n = open_n + excluded.open_n, unread_n = unread_n + excluded.unread_n, replied_n = replied_n + excluded.replied_n;
END;

CREATE TRIGGER follow_counts_delete AFTER DELETE ON follows BEGIN
  UPDATE follow_counts SET open_n = open_n - OLD.open, unread_n = unread_n - OLD.unread, replied_n = replied_n - OLD.replied
  WHERE email = OLD.email AND host = COALESCE(OLD.host, '') AND project_id = COALESCE(OLD.project_id, 0);
END;

CREATE TRIGGER follow_counts_update AFTER UPDATE ON follows
WHEN OLD.open IS NOT NEW.open OR OLD.unread IS NOT NEW.unread OR OLD.replied IS NOT NEW.replied OR OLD.host IS NOT NEW.host OR OLD.project_id IS NOT NEW.project_id
BEGIN
  UPDATE follow_counts SET open_n = open_n - OLD.open, unread_n = unread_n - OLD.unread, replied_n = replied_n - OLD.replied
  WHERE email = OLD.email AND host = COALESCE(OLD.host, '') AND project_id = COALESCE(OLD.project_id, 0);
  INSERT INTO follow_counts (email, host, project_id, open_n, unread_n, replied_n)
  VALUES (NEW.email, COALESCE(NEW.host, ''), COALESCE(NEW.project_id, 0), NEW.open, NEW.unread, NEW.replied)
  ON CONFLICT (email, host, project_id) DO UPDATE SET open_n = open_n + excluded.open_n, unread_n = unread_n + excluded.unread_n, replied_n = replied_n + excluded.replied_n;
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

CREATE TRIGGER follows_read_insert AFTER INSERT ON reads BEGIN
  UPDATE follows SET host = (SELECT host FROM items WHERE id = follows.item_id), project_id = (SELECT project_id FROM items WHERE id = follows.item_id), open = (SELECT open FROM items WHERE id = follows.item_id),
    unread = (SELECT activity_at FROM items WHERE id = follows.item_id) > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''),
    replied = EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = follows.item_id AND lower(cm.author_email) <> lower(follows.email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''))
  WHERE email = NEW.actor_email AND item_id = NEW.item_id;
END;

CREATE TRIGGER follows_read_update AFTER UPDATE ON reads BEGIN
  UPDATE follows SET host = (SELECT host FROM items WHERE id = follows.item_id), project_id = (SELECT project_id FROM items WHERE id = follows.item_id), open = (SELECT open FROM items WHERE id = follows.item_id),
    unread = (SELECT activity_at FROM items WHERE id = follows.item_id) > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''),
    replied = EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = follows.item_id AND lower(cm.author_email) <> lower(follows.email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''))
  WHERE email = OLD.actor_email AND item_id = OLD.item_id;
  UPDATE follows SET host = (SELECT host FROM items WHERE id = follows.item_id), project_id = (SELECT project_id FROM items WHERE id = follows.item_id), open = (SELECT open FROM items WHERE id = follows.item_id),
    unread = (SELECT activity_at FROM items WHERE id = follows.item_id) > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''),
    replied = EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = follows.item_id AND lower(cm.author_email) <> lower(follows.email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''))
  WHERE email = NEW.actor_email AND item_id = NEW.item_id;
END;

CREATE TRIGGER follows_read_delete AFTER DELETE ON reads BEGIN
  UPDATE follows SET host = (SELECT host FROM items WHERE id = follows.item_id), project_id = (SELECT project_id FROM items WHERE id = follows.item_id), open = (SELECT open FROM items WHERE id = follows.item_id),
    unread = (SELECT activity_at FROM items WHERE id = follows.item_id) > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''),
    replied = EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = follows.item_id AND lower(cm.author_email) <> lower(follows.email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''))
  WHERE email = OLD.actor_email AND item_id = OLD.item_id;
END;

CREATE TRIGGER follows_comment_insert AFTER INSERT ON comments BEGIN
  UPDATE follows SET host = (SELECT host FROM items WHERE id = follows.item_id), project_id = (SELECT project_id FROM items WHERE id = follows.item_id), open = (SELECT open FROM items WHERE id = follows.item_id),
    unread = (SELECT activity_at FROM items WHERE id = follows.item_id) > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''),
    replied = EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = follows.item_id AND lower(cm.author_email) <> lower(follows.email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''))
  WHERE item_id = NEW.item_id;
END;

CREATE TRIGGER follows_comment_update AFTER UPDATE OF item_id, author_email, created_at ON comments BEGIN
  UPDATE follows SET host = (SELECT host FROM items WHERE id = follows.item_id), project_id = (SELECT project_id FROM items WHERE id = follows.item_id), open = (SELECT open FROM items WHERE id = follows.item_id),
    unread = (SELECT activity_at FROM items WHERE id = follows.item_id) > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''),
    replied = EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = follows.item_id AND lower(cm.author_email) <> lower(follows.email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''))
  WHERE item_id IN (OLD.item_id, NEW.item_id);
END;

CREATE TRIGGER follows_comment_delete AFTER DELETE ON comments BEGIN
  UPDATE follows SET host = (SELECT host FROM items WHERE id = follows.item_id), project_id = (SELECT project_id FROM items WHERE id = follows.item_id), open = (SELECT open FROM items WHERE id = follows.item_id),
    unread = (SELECT activity_at FROM items WHERE id = follows.item_id) > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''),
    replied = EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = follows.item_id AND lower(cm.author_email) <> lower(follows.email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''))
  WHERE item_id = OLD.item_id;
END;

INSERT OR IGNORE INTO follows (email, item_id, host, project_id, open, unread, replied)
SELECT f.email, i.id, i.host, i.project_id, i.open,
  i.activity_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = f.email AND r.item_id = i.id), ''),
    EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = i.id AND lower(cm.author_email) <> lower(f.email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = f.email AND r.item_id = i.id), ''))
FROM (SELECT reporter_email AS email, id AS item_id FROM items
  UNION SELECT reporter_email, duplicate_of FROM items WHERE duplicate_of IS NOT NULL) f
JOIN items i ON i.id = f.item_id;
