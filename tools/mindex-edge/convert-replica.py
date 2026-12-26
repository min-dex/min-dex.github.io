"""Offline conversion only. Inputs and outputs belong outside the checkout."""
import argparse
from collections import defaultdict
from datetime import datetime
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3

HERE = Path(__file__).resolve().parent


def require(condition, message):
    if not condition:
        raise ValueError(message)


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode()


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def pack(value):
    raw = encode(value)
    compressed = gzip.compress(raw, 4, mtime=0)
    require(len(raw) <= 4194304 and len(compressed) <= 950000, 'Snapshot size limit')
    return digest(raw), compressed


def epoch(value):
    if not value:
        return 0
    return int(datetime.fromisoformat(re.sub(r'[.][0-9]+', '', value).replace('Z', '+00:00')).timestamp())


class Replica:
    def __init__(self, root, dest):
        self.root = root
        self.dest = dest

    def source(self, name):
        if '.' not in name:
            name = 'public.' + name
        return self.root / (name + '.jsonl')

    def rows(self, name):
        with self.source(name).open(encoding='utf8') as stream:
            yield from map(json.loads, stream)

    def insert(self, table, *values):
        params = ','.join('?' for _ in values)
        self.db.execute(f'INSERT INTO {table} VALUES({params})', values)

    def build(self, group):
        self.db = sqlite3.connect(':memory:')
        self.db.execute('PRAGMA foreign_keys=ON')
        self.db.executescript((HERE / (group + '.sql')).read_text())
        getattr(self, group)()
        require(not self.db.execute('PRAGMA foreign_key_check').fetchall(), 'Foreign key failure')
        self.db.commit()
        path = self.dest / (group + '.sqlite')
        path.touch(mode=0o600, exist_ok=False)
        out = sqlite3.connect(path)
        try:
            self.db.backup(out)
        finally:
            out.close()
            self.db.close()

    def bible(self):
        codes = re.search("const books='([^']+)'", (HERE / 'bridge.mjs').read_text())[1].split()
        for r in self.rows('mindex_bible_translations'):
            self.insert('translations', r['id'], r['name'], 1)
            self.insert('scripture_meta', 'translation', r['id'], encode(r).decode())
        for r in self.rows('mindex_scripture_books'):
            book = codes.index(r['code']) + 1
            self.insert('books', book, r['korean_name'], r['short_name'] or r['code'])
            self.insert('scripture_meta', 'book', str(book), encode(r).decode())
        groups = defaultdict(list)
        for r in self.rows('mindex_bible_verses'):
            groups[r['translation_id'], codes.index(r['book_code']) + 1, r['chapter']].append(r)
        for key, verses in groups.items():
            require(len({v['verse'] for v in verses}) == len(verses), 'Duplicate verse')
            lines = [[v['verse'], v['text']] for v in verses if v['is_active']]
            self.insert('scripture_search', key[0], codes[key[1]-1], key[2], encode(lines).decode())
            self.insert('scripture_chapters', *key, *pack(sorted(verses, key=lambda v: v['verse'])))

    def index_sources(self, table, fields):
        for src, column in fields.items():
            for r in self.rows(src):
                self.insert(table, src, r[column], *pack(r))

    def history(self):
        for r in self.rows('mindex_atomic.revision_history'):
            body = r['aggregate']
            revision = r['revision']
            require(int(body['revision']) == revision, 'History revision mismatch')
            doc = dict(label=body['service'].get('title') or '',
                       sortKey=body['service'].get('service_date') or '', body=body)
            self.insert('archives' if revision else 'archive_zero', 'worship', r['service_id'],
                        revision, *pack(doc), epoch(r['captured_at']))
        for name in ('mindex_atomic.checkpoints', 'mindex_atomic.receipts', 'mindex_state_private.owner_usage'):
            raw = self.source(name).read_bytes()
            data = gzip.compress(raw, 4, mtime=0)
            for offset in range(0, len(data), 42000):
                self.insert('legacy_changes', name, offset // 42000, digest(raw), data[offset:offset+42000])
        self.index_sources('import_journal', {
            'mindex_atomic.receipts': 'request_id', 'mindex_atomic.calendar_link_receipts': 'request_id',
            'mindex_atomic.tombstones': 'service_id', 'mindex_atomic.checkpoints': 'service_id',
            'mindex_single_song.receipts': 'request_id'})

    def doc(self, kind, key, revision, body, label='', sort='', timestamp=None):
        require(re.fullmatch('[a-zA-Z0-9:_-]{1,120}', key) and len(label) <= 256 and len(sort) <= 128,
                'Document key or label out of bounds')
        checksum, data = pack(dict(label=label, sortKey=sort, body=body))
        self.insert('revisions', kind, key, revision, 'import-'+checksum, checksum, data, epoch(timestamp))
        self.insert('heads', kind, key, revision, label, sort, epoch(timestamp))

    def app(self):
        for r in self.rows('mindex_state_private.entries'):
            self.insert('imported_state', r['owner_hash'], r['scope'], r['key'], r['revision'], *pack(r))
        with (self.root / 'media.jsonl').open() as stream:
            for path, size, checksum, mime in map(json.loads, stream):
                require(size >= 0 and re.fullmatch('[a-f0-9]{64}', checksum), 'Invalid media manifest')
                self.insert('media_objects', path, size, checksum, mime)
        self.index_sources('import_catalog', {
            'mindex_reference_links': 'id', 'mindex_scriptures': 'id',
            'mindex_single_song.counters': 'prefix', 'mindex_single_song.issued_ids': 'id',
            'mindex_single_song.state_id_alias_cache': 'alias', 'mindex_single_song.search61': 'id'})
        for row in self.rows('mindex_songs'):
            self.insert('import_catalog', 'mindex_songs', row['id'],
                        *pack({k: row.get(k) for k in ('id', 'title', 'hymn_no')}))
        for row in self.rows('mindex_worship_import_sources'):
            self.doc('archive', row['id'], 1, row, timestamp=row.get('updated_at'))
        groups = defaultdict(list)
        for row in self.rows('mindex_worship_import_candidates'):
            groups[row['import_source_id']].append(row)
        for source_id, rows in groups.items():
            self.insert('import_catalog', 'archive_items', source_id, *pack(rows))
        songs = set()
        for r in self.rows('mindex_single_song.records'):
            if r['catalog_deleted']:
                continue
            body = r['payload']
            require(body['id'] == r['id'] and body['revision'] == r['revision'], 'Song identity mismatch')
            self.doc('praise', r['id'], r['revision'], body, body['metadata']['title'] or '')
            songs.add(r['id'])
        for source, kind, column in [
                ('mindex_worship_service_types', 'template', 'id'),
                ('mindex_worship_templates', 'template', 'id'),
                ('mindex_worship_template_items', 'template', 'id'),
                ('mindex_bulletins', 'bulletin', 'service_id'),
                ('mindex_bulletin_templates', 'template', 'template_key'),
                ('mindex_bulletin_monthly_schedules', 'schedule', 'month'),
                ('mindex_sunday_calendar', 'calendar', 'id')]:
            for r in self.rows(source):
                self.doc(kind, r[column], r.get('revision', 1), r, source, r.get('date', ''), r.get('updated_at'))
        self.worship(songs)
        require(not self.db.execute("SELECT id FROM heads WHERE kind='bulletin' EXCEPT SELECT id FROM heads WHERE kind='worship'").fetchone(),
                'Bulletin without service')

    def worship(self, songs):
        def children(source, parent):
            result = defaultdict(list)
            for r in self.rows(source):
                result[r[parent]].append(r)
            for group in result.values():
                group.sort(key=lambda r: (r.get('sort_order', 0), r['id']))
            return result
        sections = children('mindex_worship_sections', 'service_id')
        elements = children('mindex_worship_elements', 'section_id')
        slides = children('mindex_worship_slides', 'element_id')
        for r in self.rows('mindex_worship_services'):
            ss = sections.pop(r['id'], [])
            ee = [e for s in ss for e in elements.pop(s['id'], [])]
            vv = [v for e in ee for v in slides.pop(e['id'], [])]
            require(all(not e['praise_record_id'] or e['praise_record_id'] in songs for e in ee), 'Unresolved praise')
            revision = max(1, r['save_revision'])
            doc = dict(service=r, sections=ss, elements=ee, slides=vv, revision=str(revision))
            self.doc('worship', r['id'], revision, doc, r['title'] or '', r['service_date'], r['updated_at'])
        require(not sections and not elements and not slides, 'Unresolved service children')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('dest', type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    for directory in (args.source, args.dest):
        require(HERE.parents[1] not in (directory.resolve(), *directory.resolve().parents), 'Choose a private directory outside the checkout')
    args.dest.mkdir(mode=0o700, exist_ok=False)
    replica = Replica(args.source, args.dest)
    for group in ('app', 'bible', 'history'):
        replica.build(group)
