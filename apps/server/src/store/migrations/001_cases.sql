CREATE TABLE cases (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  url TEXT NOT NULL,
  message TEXT,
  failure_reason TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;
CREATE INDEX cases_by_status ON cases (status, created_at);

CREATE TABLE case_history (
  case_id TEXT NOT NULL REFERENCES cases (id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL,
  at INTEGER NOT NULL
) STRICT;
CREATE INDEX case_history_by_case ON case_history (case_id);

CREATE TABLE runs (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases (id) ON DELETE CASCADE,
  attempt INTEGER NOT NULL,
  double_name TEXT,
  template_version TEXT,
  stop_reason TEXT,
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  UNIQUE (case_id, attempt)
) STRICT;

CREATE TABLE steps (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
  step_index INTEGER NOT NULL,
  at INTEGER NOT NULL,
  note TEXT NOT NULL,
  action TEXT NOT NULL,
  page_url TEXT NOT NULL,
  page_title TEXT NOT NULL,
  requested TEXT NOT NULL,
  handed_over TEXT NOT NULL,
  blocked_by TEXT,
  UNIQUE (run_id, step_index)
) STRICT;

CREATE TABLE evidence (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
  step_id TEXT REFERENCES steps (id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  media_type TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  at INTEGER NOT NULL
) STRICT;
CREATE INDEX evidence_by_run ON evidence (run_id, at);
CREATE INDEX evidence_by_hash ON evidence (sha256);

CREATE TABLE signals (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases (id) ON DELETE CASCADE,
  step_id TEXT REFERENCES steps (id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  state TEXT NOT NULL,
  summary TEXT NOT NULL,
  source TEXT NOT NULL
) STRICT;
CREATE INDEX signals_by_case ON signals (case_id);

CREATE TABLE verdicts (
  case_id TEXT PRIMARY KEY REFERENCES cases (id) ON DELETE CASCADE,
  outcome TEXT NOT NULL,
  headline TEXT NOT NULL,
  claims TEXT NOT NULL,
  turning_point TEXT REFERENCES steps (id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
) STRICT;
