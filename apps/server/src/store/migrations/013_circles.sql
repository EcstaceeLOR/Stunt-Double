-- People who look out for each other. The one who has been in it the longest looks after it.
CREATE TABLE circles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;

CREATE TABLE circle_members (
  id TEXT PRIMARY KEY,
  circle_id TEXT NOT NULL REFERENCES circles (id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  -- Whether a scam that their Double finds is shown to the others. Only they can switch it on.
  alerts INTEGER NOT NULL DEFAULT 0,
  UNIQUE (circle_id, account_id)
) STRICT;

-- A link that lets people in, only ever as a code that can't be turned back into the link.
CREATE TABLE circle_invites (
  circle_id TEXT PRIMARY KEY REFERENCES circles (id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL
) STRICT;

-- What somebody chose to show. It goes with the visit, and when they leave.
CREATE TABLE circle_visits (
  id TEXT PRIMARY KEY,
  circle_id TEXT NOT NULL REFERENCES circles (id) ON DELETE CASCADE,
  case_id TEXT NOT NULL REFERENCES cases (id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES circle_members (id) ON DELETE CASCADE,
  asks INTEGER NOT NULL,
  with_message INTEGER NOT NULL,
  at INTEGER NOT NULL,
  UNIQUE (circle_id, case_id)
) STRICT;

CREATE TABLE circle_answers (
  id TEXT PRIMARY KEY,
  visit_id TEXT NOT NULL REFERENCES circle_visits (id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES circle_members (id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  at INTEGER NOT NULL
) STRICT;

-- Browsers that want to hear about their circles, and what they still have to be told.
CREATE TABLE circle_bells (
  endpoint TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE
) STRICT;
CREATE TABLE circle_news (
  account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  visit_id TEXT NOT NULL REFERENCES circle_visits (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  at INTEGER NOT NULL
) STRICT;
