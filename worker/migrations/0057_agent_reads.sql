ALTER TABLE reads ADD COLUMN agent INTEGER NOT NULL DEFAULT 0;

DROP TRIGGER IF EXISTS mentions_read;
DROP TRIGGER IF EXISTS mentions_reread;
DROP TRIGGER IF EXISTS mentions_answered;

CREATE TRIGGER mentions_read AFTER INSERT ON reads WHEN NEW.agent = 0 BEGIN DELETE FROM mentions WHERE email = lower(NEW.actor_email) AND item_id = NEW.item_id AND reason <> 'ask'; END;

CREATE TRIGGER mentions_reread AFTER UPDATE OF read_at ON reads WHEN NEW.agent = 0 BEGIN DELETE FROM mentions WHERE email = lower(NEW.actor_email) AND item_id = NEW.item_id AND reason <> 'ask'; END;

CREATE TRIGGER mentions_answered AFTER INSERT ON comments WHEN NEW.author_agent = 0 BEGIN DELETE FROM mentions WHERE email = lower(NEW.author_email) AND item_id = NEW.item_id; END;
