-- Who asked, only ever as a code that cannot be turned back into a person or an address.
ALTER TABLE cases ADD COLUMN visitor TEXT;
ALTER TABLE cases ADD COLUMN network TEXT;
-- What was visited, so that one site is not visited over and over.
ALTER TABLE cases ADD COLUMN target TEXT;
CREATE INDEX cases_by_visitor ON cases (visitor, created_at);
CREATE INDEX cases_by_network ON cases (network, created_at);
CREATE INDEX cases_by_target ON cases (target, created_at);
