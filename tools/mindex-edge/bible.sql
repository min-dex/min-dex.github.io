CREATE TABLE IF NOT EXISTS translations (
 code TEXT PRIMARY KEY, label TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS books (
 id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, abbreviation TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS verses (
 translation TEXT NOT NULL REFERENCES translations(code), book INTEGER NOT NULL REFERENCES books(id),
 chapter INTEGER NOT NULL CHECK(chapter>0), verse INTEGER NOT NULL CHECK(verse>0),
 body TEXT NOT NULL, PRIMARY KEY(translation, book, chapter, verse)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS scripture_chapters(translation TEXT REFERENCES translations(code),book INTEGER REFERENCES books(id),chapter INTEGER,sha256 TEXT NOT NULL,payload BLOB NOT NULL,PRIMARY KEY(translation,book,chapter)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS scripture_meta(kind TEXT,id TEXT,body TEXT NOT NULL,PRIMARY KEY(kind,id)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS scripture_search(
 translation TEXT NOT NULL, code TEXT NOT NULL, chapter INTEGER NOT NULL,
 lines TEXT NOT NULL, PRIMARY KEY(translation,code,chapter)
) WITHOUT ROWID;
