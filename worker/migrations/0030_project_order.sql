CREATE TABLE project_order (
  email TEXT NOT NULL,
  project_id INTEGER NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  place INTEGER NOT NULL,
  PRIMARY KEY (email, project_id)
);
