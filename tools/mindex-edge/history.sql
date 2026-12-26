CREATE TABLE IF NOT EXISTS archives (
 kind TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0),
 sha256 TEXT NOT NULL CHECK(length(sha256)=64), payload BLOB NOT NULL,
 saved_at INTEGER NOT NULL, PRIMARY KEY(kind,id,revision)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS archive_time ON archives(saved_at);
CREATE TABLE IF NOT EXISTS archive_zero(kind TEXT,id TEXT,revision INTEGER CHECK(revision=0),sha256 TEXT,payload BLOB,saved_at INTEGER,PRIMARY KEY(kind,id,revision)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS legacy_changes(source TEXT,part INTEGER,sha256 TEXT,payload BLOB,PRIMARY KEY(source,part)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS import_journal(source TEXT,id TEXT,sha256 TEXT NOT NULL,payload BLOB NOT NULL,PRIMARY KEY(source,id)) WITHOUT ROWID;
