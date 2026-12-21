ALTER TABLE mentions ADD COLUMN dismissed_at TEXT;

CREATE TABLE pins (
  email TEXT NOT NULL,
  item_id INTEGER NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (email, item_id)
);

CREATE INDEX pins_item ON pins (item_id);

CREATE TRIGGER pins_gone AFTER DELETE ON items BEGIN DELETE FROM pins WHERE item_id = OLD.id; END;

INSERT INTO changes (what, n) VALUES ('pins', 1) ON CONFLICT (what) DO NOTHING;
CREATE TRIGGER changes_pins_insert AFTER INSERT ON pins BEGIN UPDATE changes SET n = n + 1 WHERE what = 'pins'; END;
CREATE TRIGGER changes_pins_update AFTER UPDATE ON pins BEGIN UPDATE changes SET n = n + 1 WHERE what = 'pins'; END;
CREATE TRIGGER changes_pins_delete AFTER DELETE ON pins BEGIN UPDATE changes SET n = n + 1 WHERE what = 'pins'; END;
