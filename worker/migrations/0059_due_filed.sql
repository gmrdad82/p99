CREATE INDEX items_due_filed ON items (lower(reporter_email), due) WHERE due IS NOT NULL AND open = 1 AND assignee IS NOT NULL;
