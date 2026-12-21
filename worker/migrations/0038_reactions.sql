CREATE TABLE reactions (
  comment_id INTEGER NOT NULL,
  email TEXT NOT NULL,
  emoji TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (comment_id, email, emoji)
);

CREATE TRIGGER reactions_gone AFTER DELETE ON comments BEGIN DELETE FROM reactions WHERE comment_id = OLD.id; END;

ALTER TABLE mentions ADD COLUMN reason TEXT NOT NULL DEFAULT 'mention';
