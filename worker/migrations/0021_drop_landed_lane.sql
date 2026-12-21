DROP TABLE IF EXISTS landed_lane;
CREATE TABLE landed_lane AS
SELECT bc.board_id AS board_id, l.id AS label_id
FROM board_columns bc
JOIN boards b ON b.id = bc.board_id AND b.cards = 1
JOIN labels l ON l.id = bc.label_id
WHERE l.role = 'review'
  AND (SELECT count(*) FROM board_columns c WHERE c.board_id = b.id) = 7
  AND NOT EXISTS (SELECT 1 FROM items i WHERE i.label_id = l.id)
  AND NOT EXISTS (SELECT 1 FROM board_columns o WHERE o.label_id = l.id AND o.board_id <> b.id)
  AND NOT EXISTS (SELECT 1 FROM board_positions p WHERE p.label_id = l.id AND p.board_id <> b.id);

DELETE FROM board_positions WHERE label_id IN (SELECT label_id FROM landed_lane);
DELETE FROM board_columns WHERE label_id IN (SELECT label_id FROM landed_lane);
DELETE FROM labels WHERE id IN (SELECT label_id FROM landed_lane);

DROP TABLE landed_lane;
