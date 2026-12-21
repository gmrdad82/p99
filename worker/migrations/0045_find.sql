CREATE VIRTUAL TABLE items_find USING fts5(search_text, content = 'items', content_rowid = 'id', tokenize = 'trigram');

INSERT INTO items_find (items_find) VALUES ('rebuild');

CREATE TRIGGER items_find_insert AFTER INSERT ON items BEGIN
  INSERT INTO items_find (rowid, search_text) VALUES (NEW.id, NEW.search_text);
END;

CREATE TRIGGER items_find_delete AFTER DELETE ON items BEGIN
  INSERT INTO items_find (items_find, rowid, search_text) VALUES ('delete', OLD.id, OLD.search_text);
END;

CREATE TRIGGER items_find_update AFTER UPDATE OF search_text ON items
WHEN OLD.search_text IS NOT NEW.search_text
BEGIN
  INSERT INTO items_find (items_find, rowid, search_text) VALUES ('delete', OLD.id, OLD.search_text);
  INSERT INTO items_find (rowid, search_text) VALUES (NEW.id, NEW.search_text);
END;

CREATE INDEX items_assignee ON items (assignee);
