CREATE TABLE model_calls (
  run_id TEXT REFERENCES runs (id) ON DELETE SET NULL,
  purpose TEXT NOT NULL,
  model TEXT NOT NULL,
  outcome TEXT NOT NULL,
  input_tokens INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL,
  cache_read_tokens INTEGER NOT NULL,
  cache_write_tokens INTEGER NOT NULL,
  cost_usd REAL NOT NULL,
  ms INTEGER NOT NULL,
  at INTEGER NOT NULL
) STRICT;
CREATE INDEX model_calls_by_run ON model_calls (run_id);
CREATE INDEX model_calls_by_time ON model_calls (at);
