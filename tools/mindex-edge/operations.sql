-- Install before enabling OPERATIONS_INDEX. Only ops_policy is operator-authored.
CREATE TABLE IF NOT EXISTS ops_policy(
 year INTEGER PRIMARY KEY CHECK(year BETWEEN 1000 AND 9999),
 rules TEXT NOT NULL CHECK(json_valid(rules) AND json_type(rules)='object')
);
CREATE TABLE IF NOT EXISTS ops_projection(
 kind TEXT, id TEXT, revision INTEGER NOT NULL, data TEXT NOT NULL,
 PRIMARY KEY(kind,id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS ops_summary(
 slot INTEGER PRIMARY KEY CHECK(slot=1), public_json TEXT NOT NULL,
 report_json TEXT NOT NULL, generated INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ops_media_check(
 path TEXT PRIMARY KEY, sha256 TEXT NOT NULL, status TEXT NOT NULL, checked INTEGER NOT NULL
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS ops_clock(slot INTEGER PRIMARY KEY, tick INTEGER NOT NULL);
INSERT OR IGNORE INTO ops_clock VALUES(1,0);
CREATE TRIGGER IF NOT EXISTS ops_heads_INSERT AFTER INSERT ON heads
WHEN NEW.kind IN ('praise','worship','bulletin','template','media')
BEGIN
 UPDATE ops_clock SET tick=tick+1 WHERE slot=1;
 DELETE FROM ops_summary;
 DELETE FROM ops_projection WHERE kind=NEW.kind AND id=NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS ops_heads_UPDATE AFTER UPDATE ON heads
WHEN NEW.kind IN ('praise','worship','bulletin','template','media')
BEGIN
 UPDATE ops_clock SET tick=tick+1 WHERE slot=1;
 DELETE FROM ops_summary;
 DELETE FROM ops_projection WHERE kind=NEW.kind AND id=NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS ops_heads_DELETE AFTER DELETE ON heads
WHEN OLD.kind IN ('praise','worship','bulletin','template','media')
BEGIN
 UPDATE ops_clock SET tick=tick+1 WHERE slot=1;
 DELETE FROM ops_summary;
 DELETE FROM ops_projection WHERE kind=OLD.kind AND id=OLD.id;
END;
CREATE TRIGGER IF NOT EXISTS ops_media_objects_INSERT AFTER INSERT ON media_objects
BEGIN
 UPDATE ops_clock SET tick=tick+1 WHERE slot=1;
 DELETE FROM ops_summary;
END;
CREATE TRIGGER IF NOT EXISTS ops_media_objects_UPDATE AFTER UPDATE ON media_objects
BEGIN
 UPDATE ops_clock SET tick=tick+1 WHERE slot=1;
 DELETE FROM ops_summary;
END;
CREATE TRIGGER IF NOT EXISTS ops_media_objects_DELETE AFTER DELETE ON media_objects
BEGIN
 UPDATE ops_clock SET tick=tick+1 WHERE slot=1;
 DELETE FROM ops_summary;
END;
CREATE TRIGGER IF NOT EXISTS ops_reverse_retired_INSERT AFTER INSERT ON reverse_retired
BEGIN
 UPDATE ops_clock SET tick=tick+1 WHERE slot=1;
 DELETE FROM ops_summary;
END;
CREATE TRIGGER IF NOT EXISTS ops_reverse_retired_UPDATE AFTER UPDATE ON reverse_retired
BEGIN
 UPDATE ops_clock SET tick=tick+1 WHERE slot=1;
 DELETE FROM ops_summary;
END;
CREATE TRIGGER IF NOT EXISTS ops_reverse_retired_DELETE AFTER DELETE ON reverse_retired
BEGIN
 UPDATE ops_clock SET tick=tick+1 WHERE slot=1;
 DELETE FROM ops_summary;
END;
