import fs from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
const load = file => fs.readFile(new URL('../../tests/'+file, import.meta.url), 'utf8');
export async function seedWorship({db,scalar,sid,section,element,slide,song,version}){
  const metadata = {title: 'original', source_ref: {extension: {keep: true}}};
  await db.exec(`create role anon; create role authenticated;
    create table public.mindex_worship_service_types(id text primary key);
    create table public.mindex_worship_templates(id uuid primary key);
    create table public.mindex_songs(id uuid primary key);
    create table public.mindex_song_versions(id uuid primary key, source_song_id uuid references public.mindex_songs(id), canonical_song_id uuid);
    create table public.mindex_scriptures(id uuid primary key);
    create function public.mindex_touch_updated_at() returns trigger language plpgsql as $$
      begin new.updated_at=now(); return new; end $$;`);
  const schema = await load('../scripts/worship-schema.sql');
  await db.exec(schema.slice(schema.indexOf('create table if not exists public.mindex_worship_services ('),
    schema.indexOf('-- ── Import review pipeline')));
  await db.exec(await load('./fixtures/worship-atomic-update-prototype.sql'));
  await db.exec(await load('./fixtures/worship-atomic-security.sql'));

  await db.exec("insert into public.mindex_worship_service_types values ('fixture')");
  await db.query('insert into public.mindex_songs values ($1)', [song]);
  await db.query('insert into public.mindex_song_versions values ($1,$2,null)', [version, song]);
  await scalar('select mindex_atomic_lab.create_service($1)', [{protocolVersion: 1, serviceId: sid,
    requestId: randomUUID(), serviceTypeId: 'fixture', serviceDate: '2026-09-19', metadataPatch: metadata,
    sections: [{id: section, patch: {title: 'section'}}], elements: [{id: element, sectionId: section,
      patch: {element_type: 'praise', song_id: song, song_version_id: version, body: 'saved lyric',
        config: {exception: 'preserved'}, asset: {url: 'https://example.invalid/image.png'}}}],
    document: {sourceText: 'saved source', custom: {keep: true}},
  }]);
  await db.query('insert into public.mindex_worship_slides(id,element_id,slide_type,body) values($1,$2,$3,$4)',
    [slide, element, 'plain_text', 'saved slide']);
  return scalar('select mindex_atomic_lab.read_service($1)',[sid]);

}
