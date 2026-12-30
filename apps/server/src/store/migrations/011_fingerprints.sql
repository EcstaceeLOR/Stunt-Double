-- How each confirmed scam works, as numbers that can't be turned back into its words. A
-- fingerprint goes when its case does.
CREATE TABLE fingerprints (
  case_id TEXT PRIMARY KEY REFERENCES cases (id) ON DELETE CASCADE,
  -- What it is called in the search index outside, which must not learn which case it is from.
  id TEXT NOT NULL UNIQUE,
  -- Our own traps are only ever compared with each other.
  practice INTEGER NOT NULL,
  site TEXT NOT NULL,
  print TEXT NOT NULL,
  indexed INTEGER NOT NULL DEFAULT 0
) STRICT;

-- Fingerprints that are gone here and still have to go from the search index.
CREATE TABLE fingerprints_gone (
  id TEXT PRIMARY KEY,
  practice INTEGER NOT NULL
) STRICT;

CREATE TRIGGER fingerprint_gone AFTER DELETE ON fingerprints WHEN old.indexed = 1
BEGIN
  INSERT INTO fingerprints_gone (id, practice) VALUES (old.id, old.practice);
END;
