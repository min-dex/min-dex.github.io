-- Apply after operations.sql. Keep existing annual settings as the first snapshot.
CREATE TABLE IF NOT EXISTS ops_history (
 revision INTEGER PRIMARY KEY AUTOINCREMENT,
 year INTEGER NOT NULL, rules TEXT NOT NULL, saved INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE INDEX IF NOT EXISTS ops_by_year ON ops_history(year,revision);
INSERT INTO ops_history(year,rules) SELECT year,rules FROM ops_policy p
 WHERE NOT EXISTS(SELECT 1 FROM ops_history h WHERE h.year=p.year);
CREATE TRIGGER IF NOT EXISTS ops_version_insert AFTER INSERT ON ops_policy
BEGIN
 INSERT INTO ops_history(year,rules) VALUES(NEW.year,NEW.rules);
END;
CREATE TRIGGER IF NOT EXISTS ops_version_update AFTER UPDATE ON ops_policy
BEGIN
 INSERT INTO ops_history(year,rules) VALUES(NEW.year,NEW.rules);
END;
CREATE TRIGGER IF NOT EXISTS ops_version_delete AFTER DELETE ON ops_policy
BEGIN
 INSERT INTO ops_history(year,rules) VALUES(OLD.year,'{}');
END;
