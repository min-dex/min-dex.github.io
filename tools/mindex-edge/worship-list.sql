-- Optional derived index. No document, history, recovery data or new authority.
CREATE TABLE IF NOT EXISTS worship_list (
 id TEXT PRIMARY KEY, revision INTEGER NOT NULL, summary TEXT NOT NULL
) WITHOUT ROWID;
