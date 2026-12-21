ALTER TABLE mentions ADD COLUMN ask TEXT;

DROP TRIGGER IF EXISTS mentions_read;
DROP TRIGGER IF EXISTS mentions_reread;

CREATE TRIGGER mentions_read AFTER INSERT ON reads BEGIN DELETE FROM mentions WHERE email = lower(NEW.actor_email) AND item_id = NEW.item_id AND reason <> 'ask'; END;

CREATE TRIGGER mentions_reread AFTER UPDATE OF read_at ON reads BEGIN DELETE FROM mentions WHERE email = lower(NEW.actor_email) AND item_id = NEW.item_id AND reason <> 'ask'; END;
