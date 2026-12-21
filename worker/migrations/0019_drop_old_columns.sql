DROP INDEX IF EXISTS items_project;
ALTER TABLE items DROP COLUMN project;
ALTER TABLE codes DROP COLUMN hosts_json;
