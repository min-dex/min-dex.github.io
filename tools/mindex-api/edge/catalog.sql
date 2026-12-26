-- Additive staging schema. One church per APP database.
CREATE TABLE IF NOT EXISTS api_songs (
  song_id TEXT PRIMARY KEY, title TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0),
  search_text TEXT NOT NULL
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS api_versions (
  version_id TEXT PRIMARY KEY,
  song_id TEXT NOT NULL REFERENCES api_songs(song_id),
  source_id TEXT NOT NULL UNIQUE,
  revision INTEGER NOT NULL CHECK(revision>0),
  policy_revision INTEGER NOT NULL CHECK(policy_revision>0),
  summary TEXT NOT NULL,
  search_text TEXT NOT NULL,
  lyrics_allowed INTEGER NOT NULL DEFAULT 0 CHECK(lyrics_allowed IN (0,1))
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS api_song_versions ON api_versions(song_id,version_id);
CREATE TABLE IF NOT EXISTS api_related (
  song_id TEXT NOT NULL REFERENCES api_songs(song_id),
  related_id TEXT NOT NULL REFERENCES api_songs(song_id),
  PRIMARY KEY(song_id,related_id), CHECK(song_id<>related_id)
) WITHOUT ROWID;
CREATE VIEW IF NOT EXISTS api_current AS
 SELECT v.* FROM api_versions v JOIN heads h
 ON h.kind='praise' AND h.id=v.source_id AND h.revision=v.revision;
