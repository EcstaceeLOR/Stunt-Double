-- Forwarded emails that a Double was sent for. Who sent one isn't in here, and neither is the email.
CREATE TABLE mails (
  -- What the mail service calls it.
  id TEXT PRIMARY KEY,
  -- Nothing once the visit is deleted, so that the email is not taken for a new one.
  case_id TEXT REFERENCES cases (id) ON DELETE SET NULL,
  -- Our answer. Whoever answers that one means this visit.
  answer_id TEXT
) STRICT;
CREATE INDEX mails_by_case ON mails (case_id);
