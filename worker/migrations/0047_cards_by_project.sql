UPDATE items SET project_id = (SELECT h.project_id FROM hosts h WHERE h.host = items.host)
WHERE id IN (SELECT i.id FROM items i JOIN hosts h ON h.host = i.host WHERE i.project_id IS NULL AND h.project_id IS NOT NULL ORDER BY i.id LIMIT 500);
UPDATE items SET project_id = (SELECT h.project_id FROM hosts h WHERE h.host = items.host)
WHERE id IN (SELECT i.id FROM items i JOIN hosts h ON h.host = i.host WHERE i.project_id IS NULL AND h.project_id IS NOT NULL ORDER BY i.id LIMIT 500);
UPDATE items SET project_id = (SELECT h.project_id FROM hosts h WHERE h.host = items.host)
WHERE id IN (SELECT i.id FROM items i JOIN hosts h ON h.host = i.host WHERE i.project_id IS NULL AND h.project_id IS NOT NULL ORDER BY i.id LIMIT 500);
UPDATE items SET project_id = (SELECT h.project_id FROM hosts h WHERE h.host = items.host)
WHERE id IN (SELECT i.id FROM items i JOIN hosts h ON h.host = i.host WHERE i.project_id IS NULL AND h.project_id IS NOT NULL ORDER BY i.id LIMIT 500);

CREATE TABLE project_hooks (
  project_id INTEGER NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  service TEXT NOT NULL CHECK (service IN ('slack', 'discord')),
  url_sealed TEXT NOT NULL,
  hint TEXT NOT NULL,
  events_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT,
  updated_at TEXT NOT NULL,
  last_status TEXT,
  last_at TEXT,
  PRIMARY KEY (project_id, service)
);

INSERT INTO project_hooks (project_id, service, url_sealed, hint, events_json, created_at, created_by, updated_at, last_status, last_at)
SELECT h.project_id, k.service, k.url_sealed, k.hint, k.events_json, k.created_at, k.created_by, k.updated_at, k.last_status, k.last_at
FROM hooks k JOIN hosts h ON h.host = k.host
WHERE h.project_id IS NOT NULL
ORDER BY k.updated_at DESC, k.host
ON CONFLICT DO NOTHING;

CREATE TABLE project_github (
  project_id INTEGER PRIMARY KEY REFERENCES projects (id) ON DELETE CASCADE,
  repo TEXT NOT NULL,
  seed TEXT NOT NULL,
  hook_id INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX project_github_repo ON project_github (lower(repo));

INSERT INTO project_github (project_id, repo, seed, hook_id, created_at, updated_at)
SELECT h.project_id, g.repo, g.host, g.hook_id, g.created_at, g.updated_at
FROM github g JOIN hosts h ON h.host = g.host
WHERE h.project_id IS NOT NULL
ORDER BY g.updated_at DESC, g.host
ON CONFLICT DO NOTHING;

CREATE TABLE github_seen (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL
);
CREATE INDEX github_seen_at ON github_seen (at);

INSERT INTO github_seen (id, at) SELECT id, at FROM github_deliveries WHERE true ON CONFLICT DO NOTHING;
