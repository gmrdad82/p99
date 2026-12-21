CREATE INDEX items_closed ON items (open, closed_at);
CREATE INDEX items_done ON items (open, project_id, mark, substr(closed_at, 1, 4));
CREATE INDEX items_updated ON items (updated_at);
