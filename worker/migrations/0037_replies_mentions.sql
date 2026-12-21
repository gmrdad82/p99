ALTER TABLE comments ADD COLUMN parent_id INTEGER;

CREATE INDEX comments_parent ON comments (parent_id) WHERE parent_id IS NOT NULL;

CREATE TABLE mentions (
  email TEXT NOT NULL,
  item_id INTEGER NOT NULL,
  comment_id INTEGER NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (email, item_id)
) WITHOUT ROWID;

CREATE INDEX mentions_item ON mentions (item_id);

CREATE TRIGGER mentions_read AFTER INSERT ON reads BEGIN DELETE FROM mentions WHERE email = lower(NEW.actor_email) AND item_id = NEW.item_id; END;

CREATE TRIGGER mentions_reread AFTER UPDATE OF read_at ON reads BEGIN DELETE FROM mentions WHERE email = lower(NEW.actor_email) AND item_id = NEW.item_id; END;

CREATE TRIGGER mentions_answered AFTER INSERT ON comments BEGIN DELETE FROM mentions WHERE email = lower(NEW.author_email) AND item_id = NEW.item_id; END;

CREATE TRIGGER mentions_gone AFTER DELETE ON items BEGIN DELETE FROM mentions WHERE item_id = OLD.id; END;
