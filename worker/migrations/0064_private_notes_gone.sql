UPDATE events SET internal = 0, detail_json = json_remove(detail_json, '$.internal')
WHERE internal = 1 AND kind IN ('comment', 'attachment') AND item_id IN (SELECT item_id FROM comments WHERE internal = 1);

UPDATE items SET public_comment_count = comment_count, public_attachment_count = attachment_count,
  public_activity_at = max(public_activity_at,
    COALESCE((SELECT max(c.created_at) FROM comments c WHERE c.item_id = items.id AND c.to_agent IS NULL), ''),
    COALESCE((SELECT max(a.created_at) FROM attachments a WHERE a.item_id = items.id AND a.stored_at IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM comments c WHERE c.id = a.comment_id AND c.to_agent IS NOT NULL)), ''))
WHERE id IN (SELECT item_id FROM comments WHERE internal = 1 UNION SELECT item_id FROM attachments WHERE internal = 1);

UPDATE comments SET internal = 0 WHERE internal = 1;
UPDATE attachments SET internal = 0 WHERE internal = 1;
