-- Browsers that asked to be told when a visit is over. The row goes as soon as they were told.
CREATE TABLE notices (
  case_id TEXT NOT NULL REFERENCES cases (id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  sent_at INTEGER,
  PRIMARY KEY (case_id, endpoint)
) STRICT;
