ALTER TABLE reactions ADD COLUMN giver_agent INTEGER NOT NULL DEFAULT 0 CHECK (giver_agent IN (0, 1));
ALTER TABLE reactions ADD COLUMN giver_via TEXT;
