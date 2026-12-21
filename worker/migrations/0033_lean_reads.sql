CREATE TABLE done_counts (
  project_id INTEGER NOT NULL,
  host TEXT NOT NULL,
  mark TEXT NOT NULL,
  year TEXT NOT NULL,
  n INTEGER NOT NULL,
  UNIQUE (project_id, host, mark, year)
);

INSERT INTO done_counts (project_id, host, mark, year, n)
SELECT COALESCE(project_id, 0), COALESCE(host, ''), COALESCE(mark, ''), substr(closed_at, 1, 4), count(*)
FROM items WHERE open = 0 AND closed_at IS NOT NULL
GROUP BY 1, 2, 3, 4;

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

CREATE TABLE changes (what TEXT PRIMARY KEY, n INTEGER NOT NULL);
INSERT INTO changes (what, n) VALUES ('cards', 1), ('reads', 1);
CREATE TRIGGER changes_items_insert AFTER INSERT ON items BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_items_update AFTER UPDATE ON items BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_items_delete AFTER DELETE ON items BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_comments_insert AFTER INSERT ON comments BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_comments_update AFTER UPDATE ON comments BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_comments_delete AFTER DELETE ON comments BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_attachments_insert AFTER INSERT ON attachments BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_attachments_update AFTER UPDATE ON attachments BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_attachments_delete AFTER DELETE ON attachments BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_events_insert AFTER INSERT ON events BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_events_update AFTER UPDATE ON events BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_events_delete AFTER DELETE ON events BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_board_positions_insert AFTER INSERT ON board_positions BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_board_positions_update AFTER UPDATE ON board_positions BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_board_positions_delete AFTER DELETE ON board_positions BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_labels_insert AFTER INSERT ON labels BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_labels_update AFTER UPDATE ON labels BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_labels_delete AFTER DELETE ON labels BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_boards_insert AFTER INSERT ON boards BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_boards_update AFTER UPDATE ON boards BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_boards_delete AFTER DELETE ON boards BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_board_columns_insert AFTER INSERT ON board_columns BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_board_columns_update AFTER UPDATE ON board_columns BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_board_columns_delete AFTER DELETE ON board_columns BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_people_insert AFTER INSERT ON people BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_people_update AFTER UPDATE ON people BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_people_delete AFTER DELETE ON people BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_projects_insert AFTER INSERT ON projects BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_projects_update AFTER UPDATE ON projects BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_projects_delete AFTER DELETE ON projects BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_project_order_insert AFTER INSERT ON project_order BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_project_order_update AFTER UPDATE ON project_order BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_project_order_delete AFTER DELETE ON project_order BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_hosts_insert AFTER INSERT ON hosts BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_hosts_update AFTER UPDATE ON hosts BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_hosts_delete AFTER DELETE ON hosts BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_landings_insert AFTER INSERT ON landings BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_landings_update AFTER UPDATE ON landings BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_landings_delete AFTER DELETE ON landings BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_build_items_insert AFTER INSERT ON build_items BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_build_items_update AFTER UPDATE ON build_items BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_build_items_delete AFTER DELETE ON build_items BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_builds_insert AFTER INSERT ON builds BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_builds_update AFTER UPDATE ON builds BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_builds_delete AFTER DELETE ON builds BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_github_links_insert AFTER INSERT ON github_links BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_github_links_update AFTER UPDATE ON github_links BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_github_links_delete AFTER DELETE ON github_links BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
CREATE TRIGGER changes_reads_insert AFTER INSERT ON reads BEGIN UPDATE changes SET n = n + 1 WHERE what = 'reads'; END;
CREATE TRIGGER changes_reads_update AFTER UPDATE ON reads BEGIN UPDATE changes SET n = n + 1 WHERE what = 'reads'; END;
CREATE TRIGGER changes_reads_delete AFTER DELETE ON reads BEGIN UPDATE changes SET n = n + 1 WHERE what = 'reads'; END;
