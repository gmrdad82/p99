CREATE TABLE seen (
  email TEXT NOT NULL,
  item_id INTEGER NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (email, item_id)
);

CREATE INDEX seen_item ON seen (item_id);

CREATE TRIGGER seen_gone AFTER DELETE ON items BEGIN DELETE FROM seen WHERE item_id = OLD.id; END;
CREATE TRIGGER seen_moved AFTER UPDATE OF label_id ON items WHEN NEW.label_id IS NOT OLD.label_id BEGIN DELETE FROM seen WHERE item_id = NEW.id; END;
CREATE TRIGGER seen_due AFTER UPDATE OF due ON items WHEN NEW.due IS NOT OLD.due BEGIN DELETE FROM seen WHERE item_id = NEW.id; END;
CREATE TRIGGER seen_said AFTER INSERT ON mentions BEGIN DELETE FROM seen WHERE email = NEW.email AND item_id = NEW.item_id; END;
CREATE TRIGGER seen_said_again AFTER UPDATE OF comment_id, reason, ask, at ON mentions BEGIN DELETE FROM seen WHERE email = NEW.email AND item_id = NEW.item_id; END;

INSERT INTO changes (what, n) VALUES ('seen', 1) ON CONFLICT (what) DO NOTHING;
CREATE TRIGGER changes_seen_insert AFTER INSERT ON seen BEGIN UPDATE changes SET n = n + 1 WHERE what = 'seen'; END;
CREATE TRIGGER changes_seen_delete AFTER DELETE ON seen BEGIN UPDATE changes SET n = n + 1 WHERE what = 'seen'; END;
