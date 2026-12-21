CREATE TABLE set_up (
  email TEXT PRIMARY KEY,
  at TEXT NOT NULL
);

INSERT INTO set_up (email, at) SELECT lower(email), min(created_at) FROM codes WHERE revoked_at IS NULL GROUP BY lower(email);
