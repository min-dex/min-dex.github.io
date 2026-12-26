-- Separate private D1 binding ACCESS. One tenant per deployment.
CREATE TABLE IF NOT EXISTS external_grants (
  id TEXT PRIMARY KEY,
  tenant TEXT NOT NULL,
  subject TEXT NOT NULL,
  client TEXT NOT NULL,
  origin TEXT NOT NULL,
  lyrics INTEGER NOT NULL CHECK(lyrics IN (0,1)),
  digest TEXT NOT NULL UNIQUE,
  expires INTEGER NOT NULL,
  revoked INTEGER
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS external_owner ON external_grants(tenant, subject, client);
