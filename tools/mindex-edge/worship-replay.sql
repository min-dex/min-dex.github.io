CREATE TABLE IF NOT EXISTS worship_replay (
 id TEXT NOT NULL, revision INTEGER NOT NULL, request_id TEXT NOT NULL,
 sha256 TEXT NOT NULL, payload BLOB NOT NULL,
 PRIMARY KEY(id,revision), UNIQUE(id,request_id)
) WITHOUT ROWID;
