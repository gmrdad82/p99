DROP TABLE IF EXISTS landed_move;
CREATE TABLE landed_move AS
SELECT f.label_id AS from_id, t.label_id AS to_id, fl.name AS from_name, tl.name AS to_name
FROM (SELECT bc.label_id AS label_id, row_number() OVER (ORDER BY bc.position) - 1 AS lane FROM board_columns bc JOIN boards b ON b.id = bc.board_id WHERE b.cards = 1) f
JOIN (SELECT bc.label_id AS label_id, row_number() OVER (ORDER BY bc.position) - 1 AS lane FROM board_columns bc JOIN boards b ON b.id = bc.board_id WHERE b.cards = 1) t ON t.lane = 6
JOIN labels fl ON fl.id = f.label_id
JOIN labels tl ON tl.id = t.label_id
WHERE f.lane = 5
  AND (SELECT count(*) FROM board_columns bc JOIN boards b ON b.id = bc.board_id WHERE b.cards = 1) = 7;

UPDATE labels SET role = 'review' WHERE role IS NULL AND id IN (SELECT from_id FROM landed_move);

INSERT INTO events (item_id, actor_email, actor_agent, kind, detail_json, internal, at)
SELECT i.id, NULL, 0, 'label', json_object('from', m.from_name, 'to', m.to_name, 'migration', '0020'), 1,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM items i JOIN landed_move m ON m.from_id = i.label_id
ORDER BY i.id;

UPDATE items SET
  closed_at = CASE WHEN open = 1 THEN updated_at ELSE closed_at END,
  resolution = CASE WHEN open = 1 THEN 'fixed' ELSE resolution END,
  open = 0,
  label_id = (SELECT m.to_id FROM landed_move m WHERE m.from_id = items.label_id)
WHERE label_id IN (SELECT from_id FROM landed_move);

DELETE FROM board_positions WHERE label_id IN (SELECT from_id FROM landed_move);

DROP TABLE landed_move;
