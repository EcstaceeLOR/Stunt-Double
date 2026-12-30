-- Evidence files at Box, and the only key to each. Without its row here, a file can’t be opened.
-- `proof_folders` is no longer used. It stays so that the version before this one still starts.
CREATE TABLE proofs (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL UNIQUE REFERENCES cases (id) ON DELETE CASCADE,
  key BLOB NOT NULL,
  pdf TEXT NOT NULL,
  film TEXT,
  created_at INTEGER NOT NULL
) STRICT;
