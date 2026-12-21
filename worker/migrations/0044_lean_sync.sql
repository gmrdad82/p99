INSERT INTO changes (what, n) VALUES ('mentions', 1) ON CONFLICT (what) DO NOTHING;
CREATE TRIGGER changes_mentions_insert AFTER INSERT ON mentions BEGIN UPDATE changes SET n = n + 1 WHERE what = 'mentions'; END;
CREATE TRIGGER changes_mentions_update AFTER UPDATE ON mentions BEGIN UPDATE changes SET n = n + 1 WHERE what = 'mentions'; END;
CREATE TRIGGER changes_mentions_delete AFTER DELETE ON mentions BEGIN UPDATE changes SET n = n + 1 WHERE what = 'mentions'; END;

CREATE TABLE open_counts (
  project_id INTEGER NOT NULL,
  host TEXT NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (project_id, host)
);

INSERT INTO open_counts (project_id, host, n)
SELECT COALESCE(project_id, 0), COALESCE(host, ''), count(*) FROM items WHERE open = 1 GROUP BY 1, 2;

CREATE TRIGGER open_counts_insert AFTER INSERT ON items
WHEN NEW.open = 1
BEGIN
  INSERT INTO open_counts (project_id, host, n) VALUES (COALESCE(NEW.project_id, 0), COALESCE(NEW.host, ''), 1)
  ON CONFLICT (project_id, host) DO UPDATE SET n = n + 1;
END;

CREATE TRIGGER open_counts_delete AFTER DELETE ON items
WHEN OLD.open = 1
BEGIN
  UPDATE open_counts SET n = n - 1 WHERE project_id = COALESCE(OLD.project_id, 0) AND host = COALESCE(OLD.host, '');
END;

CREATE TRIGGER open_counts_update AFTER UPDATE OF open, project_id, host ON items
WHEN OLD.open IS NOT NEW.open OR OLD.project_id IS NOT NEW.project_id OR OLD.host IS NOT NEW.host
BEGIN
  UPDATE open_counts SET n = n - 1
  WHERE OLD.open = 1 AND project_id = COALESCE(OLD.project_id, 0) AND host = COALESCE(OLD.host, '');
  INSERT INTO open_counts (project_id, host, n)
  SELECT COALESCE(NEW.project_id, 0), COALESCE(NEW.host, ''), 1 WHERE NEW.open = 1
  ON CONFLICT (project_id, host) DO UPDATE SET n = n + 1;
END;
