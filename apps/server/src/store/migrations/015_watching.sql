-- Mailboxes that a made-up person left with a scammer, and until when somebody looks into them.
CREATE TABLE watches (
  case_id TEXT PRIMARY KEY REFERENCES cases (id) ON DELETE CASCADE,
  address TEXT NOT NULL UNIQUE,
  until INTEGER NOT NULL,
  ended_at INTEGER
) STRICT;

-- What came into them. The emails themselves are deleted as soon as they are in here.
CREATE TABLE follow_ups (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases (id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  sender TEXT NOT NULL,
  subject TEXT NOT NULL,
  text TEXT NOT NULL,
  links TEXT NOT NULL,
  files TEXT NOT NULL
) STRICT;
CREATE INDEX follow_ups_by_case ON follow_ups (case_id, at);
