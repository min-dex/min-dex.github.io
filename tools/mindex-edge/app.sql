-- Immutable compressed snapshots. The last revision is the head.
CREATE TABLE IF NOT EXISTS revisions (
 kind TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0),
 request_id TEXT NOT NULL, sha256 TEXT NOT NULL CHECK(length(sha256)=64),
 payload BLOB NOT NULL, saved_at INTEGER NOT NULL DEFAULT(unixepoch()),
 PRIMARY KEY(kind,id,revision), UNIQUE(kind,id,request_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS heads (
 kind TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL,
 label TEXT NOT NULL, sort_key TEXT NOT NULL, updated_at INTEGER NOT NULL,
 PRIMARY KEY(kind,id), FOREIGN KEY(kind,id,revision) REFERENCES revisions(kind,id,revision)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS list_by_date ON heads(kind,sort_key,id);
CREATE TABLE IF NOT EXISTS recovery (
 device TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL,
 request_id TEXT NOT NULL, expected INTEGER NOT NULL, sha256 TEXT NOT NULL, payload BLOB NOT NULL,
 prepared_at INTEGER NOT NULL DEFAULT(unixepoch()),
 PRIMARY KEY(device,kind,id,request_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS recovery_by_time ON recovery(device,kind,id,prepared_at);
CREATE TABLE IF NOT EXISTS imported_state(owner_hash TEXT,scope TEXT,entry_key TEXT,revision INTEGER,sha256 TEXT,payload BLOB,PRIMARY KEY(owner_hash,scope,entry_key)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS media_objects(path TEXT PRIMARY KEY,bytes INTEGER,sha256 TEXT,mime TEXT) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS import_catalog(source TEXT,id TEXT,sha256 TEXT NOT NULL,payload BLOB NOT NULL,PRIMARY KEY(source,id)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS operation_receipts (
 scope TEXT NOT NULL, request_id TEXT NOT NULL, request_hash TEXT NOT NULL,
 sha256 TEXT NOT NULL, payload BLOB NOT NULL,
 PRIMARY KEY(scope,request_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS device_entries ON heads(label,id,revision) WHERE kind='settings';
