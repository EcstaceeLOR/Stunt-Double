-- Folders with evidence that we keep at Box for a visit. They have no tie to the visit, because the
-- folder still has to be deleted there after the visit is gone here.
CREATE TABLE proof_folders (
  folder TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  url TEXT,
  created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX proof_folders_case ON proof_folders (case_id);
