ALTER TABLE items ADD COLUMN mark TEXT CHECK (mark IN ('check', 'cross'));

DROP TABLE IF EXISTS lane_move;
CREATE TABLE lane_move AS
SELECT x.lane, x.label_id, l.name
FROM (SELECT bc.label_id, row_number() OVER (ORDER BY bc.position) - 1 AS lane
  FROM board_columns bc JOIN boards b ON b.id = bc.board_id WHERE b.cards = 1) x
JOIN labels l ON l.id = x.label_id
WHERE (SELECT count(*) FROM board_columns bc JOIN boards b ON b.id = bc.board_id WHERE b.cards = 1) = 6
  AND x.lane IN (2, 3, 4)
  AND EXISTS (SELECT 1 FROM board_columns bc JOIN boards b ON b.id = bc.board_id JOIN labels n ON n.id = bc.label_id
    WHERE b.cards = 1 AND n.name = 'Needs you');

DROP TABLE IF EXISTS card_move;
CREATE TABLE card_move AS
SELECT i.id AS item_id, f.lane AS from_lane, f.name AS from_name,
  CASE WHEN f.lane = 3 AND (EXISTS (SELECT 1 FROM landings g WHERE g.item_id = i.id)
    OR EXISTS (SELECT 1 FROM events e WHERE e.item_id = i.id AND e.kind = 'landed')) THEN 3 ELSE 2 END AS to_lane
FROM items i JOIN lane_move f ON f.label_id = i.label_id
WHERE f.lane IN (3, 4);

INSERT INTO events (item_id, actor_email, actor_agent, kind, detail_json, internal, at)
SELECT m.item_id, NULL, 0, 'label',
  json_object('from', m.from_name, 'to', (SELECT name FROM lane_move WHERE lane = 2), 'migrated', 1, 'migration', '0024'), 1,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM card_move m WHERE m.to_lane = 2
ORDER BY m.item_id;

INSERT INTO events (item_id, actor_email, actor_agent, kind, detail_json, internal, at)
SELECT m.item_id, NULL, 0, 'mark', json_object('from', NULL, 'to', 'cross', 'migration', '0024'), 1,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM card_move m WHERE m.from_lane = 4
ORDER BY m.item_id;

UPDATE items SET
  label_id = (SELECT label_id FROM lane_move WHERE lane = 2),
  mark = CASE WHEN (SELECT from_lane FROM card_move WHERE item_id = items.id) = 4 THEN 'cross' ELSE mark END
WHERE id IN (SELECT item_id FROM card_move WHERE to_lane = 2);

DELETE FROM board_positions WHERE item_id IN (SELECT item_id FROM card_move WHERE to_lane = 2);

UPDATE labels SET name = 'Validating', color = '#986ee2'
WHERE id = (SELECT label_id FROM lane_move WHERE lane = 3)
  AND NOT EXISTS (SELECT 1 FROM labels o WHERE o.name = 'Validating' AND o.id <> labels.id);

UPDATE labels SET name = 'Releasing', color = '#39a5a0'
WHERE id = (SELECT label_id FROM lane_move WHERE lane = 4)
  AND NOT EXISTS (SELECT 1 FROM labels o WHERE o.name = 'Releasing' AND o.id <> labels.id);

DROP TABLE card_move;
DROP TABLE lane_move;

CREATE TABLE email_off (
  email TEXT PRIMARY KEY,
  at TEXT NOT NULL
);

INSERT OR IGNORE INTO email_off (email, at)
SELECT DISTINCT lower(email), strftime('%Y-%m-%dT%H:%M:%fZ', 'now') FROM codes WHERE role = 'owner' AND revoked_at IS NULL;
