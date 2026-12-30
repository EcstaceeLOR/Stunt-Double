-- What the person who asked reads, so that the verdict is written in it.
ALTER TABLE cases ADD COLUMN language TEXT NOT NULL DEFAULT 'en';
