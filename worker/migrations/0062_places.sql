INSERT INTO board_positions (board_id, item_id, label_id, key)
SELECT b.id, i.id, i.label_id, 'T' || printf('%07d', (9999 - min(9999, (SELECT max(id) FROM items))) * 1000
    + row_number() OVER (PARTITION BY i.label_id ORDER BY bp.key IS NOT NULL, bp.key, i.id DESC))
  FROM items i JOIN boards b ON b.cards = 1
  LEFT JOIN board_positions bp ON bp.board_id = b.id AND bp.item_id = i.id AND bp.label_id = i.label_id
  WHERE i.open = 1
ON CONFLICT (board_id, item_id) DO UPDATE SET label_id = excluded.label_id, key = excluded.key;
