BEGIN;

ALTER TABLE students
ADD COLUMN last_active_at TIMESTAMPTZ;

UPDATE students
SET last_active_at = created_at;

ALTER TABLE students
ALTER COLUMN last_active_at SET NOT NULL,
ALTER COLUMN last_active_at SET DEFAULT CURRENT_TIMESTAMP;

COMMIT;