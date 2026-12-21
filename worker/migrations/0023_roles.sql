ALTER TABLE codes ADD COLUMN role TEXT NOT NULL DEFAULT 'editor' CHECK (role IN ('owner', 'editor', 'viewer'));

UPDATE codes SET role = CASE WHEN manager = 1 THEN 'owner' ELSE 'editor' END;
