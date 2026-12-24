ALTER TABLE items ADD COLUMN people TEXT;

DROP TRIGGER changes_items_update;

UPDATE items SET people = (
  SELECT json_group_array(json(p.v)) FROM (
    SELECT json_array(max(t.id), t.at, t.email, t.agent, t.via) AS v FROM (
      SELECT e.id, e.at, lower(e.actor_email) AS email, e.actor_agent AS agent, e.actor_via AS via FROM events e
      WHERE e.item_id = items.id AND e.actor_email IS NOT NULL AND e.kind <> 'mail'
      UNION ALL
      SELECT cm.id - 1000000000000, cm.created_at, lower(cm.author_email), cm.author_agent, cm.author_via FROM comments cm
      WHERE cm.item_id = items.id
    ) t GROUP BY t.email, t.agent, t.via ORDER BY max(t.id) DESC LIMIT 100
  ) p
);

CREATE TRIGGER changes_items_update AFTER UPDATE ON items BEGIN UPDATE changes SET n = n + 1 WHERE what = 'cards'; END;
UPDATE changes SET n = n + 1 WHERE what = 'cards';

CREATE TRIGGER items_people_by_event AFTER INSERT ON events
WHEN NEW.actor_email IS NOT NULL AND NEW.kind <> 'mail'
BEGIN
  UPDATE items SET people = (
    SELECT json_group_array(json(p.v)) FROM (
      SELECT json_array(NEW.id, NEW.at, lower(NEW.actor_email), NEW.actor_agent, NEW.actor_via) AS v
      UNION ALL
      SELECT j.value FROM json_each(COALESCE(items.people, '[]')) j
      WHERE NOT (j.value ->> 2 = lower(NEW.actor_email) AND j.value ->> 3 = NEW.actor_agent AND j.value ->> 4 IS NEW.actor_via)
      LIMIT 100
    ) p)
  WHERE id = NEW.item_id AND COALESCE(people ->> '$[0][0]', 0) < NEW.id;
END;
