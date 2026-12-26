CREATE TRIGGER mentions_closed AFTER UPDATE OF open ON items WHEN OLD.open = 1 AND NEW.open = 0
BEGIN
  DELETE FROM mentions WHERE item_id = NEW.id AND reason = 'ask';
END;
