ALTER TABLE items ADD COLUMN due TEXT;

CREATE INDEX items_due_for ON items (lower(COALESCE(assignee, reporter_email)), due) WHERE due IS NOT NULL AND open = 1;

CREATE INDEX items_due ON items (open, due) WHERE due IS NOT NULL;
