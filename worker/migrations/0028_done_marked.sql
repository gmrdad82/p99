INSERT INTO events (item_id, actor_email, actor_agent, kind, detail_json, internal, at)
SELECT i.id, NULL, 0, 'mark',
  json_object('from', NULL, 'to', CASE WHEN i.resolution IN ('abandoned', 'duplicate') THEN 'cross' ELSE 'check' END, 'auto', json('true'), 'migration', '0028'), 1,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM items i
WHERE i.mark IS NULL AND (i.open = 0 OR i.label_id IN (SELECT id FROM labels WHERE closes = 1))
ORDER BY i.id;

UPDATE items SET mark = CASE WHEN resolution IN ('abandoned', 'duplicate') THEN 'cross' ELSE 'check' END
WHERE mark IS NULL AND (open = 0 OR label_id IN (SELECT id FROM labels WHERE closes = 1));
