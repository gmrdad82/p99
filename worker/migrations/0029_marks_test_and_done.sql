INSERT INTO events (item_id, actor_email, actor_agent, kind, detail_json, internal, at)
SELECT i.id, NULL, 0, 'mark', json_object('from', i.mark, 'to', NULL, 'auto', json('true'), 'migration', '0029'), 1,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM items i
WHERE i.mark IS NOT NULL AND i.open = 1 AND i.label_id NOT IN (SELECT id FROM labels WHERE closes = 1)
  AND (SELECT count(*) FROM board_columns o JOIN board_columns bc ON bc.board_id = o.board_id JOIN boards b ON b.id = bc.board_id
       WHERE b.cards = 1 AND bc.label_id = i.label_id AND o.position < bc.position) <> 3
ORDER BY i.id;

UPDATE items SET mark = NULL
WHERE mark IS NOT NULL AND open = 1 AND label_id NOT IN (SELECT id FROM labels WHERE closes = 1)
  AND (SELECT count(*) FROM board_columns o JOIN board_columns bc ON bc.board_id = o.board_id JOIN boards b ON b.id = bc.board_id
       WHERE b.cards = 1 AND bc.label_id = items.label_id AND o.position < bc.position) <> 3;
