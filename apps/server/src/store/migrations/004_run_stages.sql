CREATE TABLE run_stages (
  run_id TEXT NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  at INTEGER NOT NULL
) STRICT;
CREATE INDEX run_stages_by_run ON run_stages (run_id);
