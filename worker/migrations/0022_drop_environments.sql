CREATE TABLE builds_by_host AS
SELECT h.host AS host, b.branch AS branch, b.sha AS sha, b.version AS version, b.dirty AS dirty, b.announced_at AS announced_at
FROM builds b JOIN hosts h ON h.env = b.env;

CREATE TABLE build_items_by_host AS
SELECT DISTINCT h.host AS host, b.branch AS branch, b.item_id AS item_id, b.rel AS rel, b.sha AS sha, b.subject AS subject
FROM build_items b JOIN hosts h ON h.env = b.env;

CREATE TABLE landings_by_host AS
SELECT l.item_id AS item_id, h.host AS host, l.sha AS sha, l.at AS at
FROM landings l
JOIN items i ON i.id = l.item_id
JOIN hosts h ON h.env = l.env AND h.project_id IS i.project_id;

DROP INDEX IF EXISTS build_items_item;
DROP TABLE builds;
DROP TABLE build_items;
DROP TABLE landings;

CREATE TABLE builds (
  host TEXT NOT NULL,
  branch TEXT NOT NULL,
  sha TEXT NOT NULL,
  version TEXT NOT NULL,
  dirty INTEGER NOT NULL CHECK (dirty IN (0, 1)),
  announced_at TEXT NOT NULL,
  PRIMARY KEY (host, branch)
);

CREATE TABLE build_items (
  host TEXT NOT NULL,
  branch TEXT NOT NULL,
  item_id INTEGER NOT NULL,
  rel TEXT NOT NULL CHECK (rel IN ('fixes', 'refs')),
  sha TEXT NOT NULL,
  subject TEXT NOT NULL,
  PRIMARY KEY (host, branch, item_id, rel, sha)
);

CREATE INDEX build_items_item ON build_items (item_id);

CREATE TABLE landings (
  item_id INTEGER NOT NULL,
  host TEXT NOT NULL,
  sha TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (item_id, host)
);

INSERT INTO builds SELECT host, branch, sha, version, dirty, announced_at FROM builds_by_host WHERE 1 ON CONFLICT DO NOTHING;
INSERT INTO build_items SELECT host, branch, item_id, rel, sha, subject FROM build_items_by_host WHERE 1 ON CONFLICT DO NOTHING;
INSERT INTO landings SELECT item_id, host, sha, at FROM landings_by_host WHERE 1 ON CONFLICT DO NOTHING;

DROP TABLE builds_by_host;
DROP TABLE build_items_by_host;
DROP TABLE landings_by_host;

DROP INDEX IF EXISTS hosts_env;
ALTER TABLE hosts DROP COLUMN env;
DROP TABLE envs;
ALTER TABLE items DROP COLUMN origin_env;
ALTER TABLE comments DROP COLUMN origin_env;
ALTER TABLE attachments DROP COLUMN origin_env;
