// PGLITE_ROOT points to an isolated install of @electric-sql/pglite.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";

const require = createRequire(resolve(process.env.PGLITE_ROOT || ".", "package.json"));
const {PGlite} = await import(pathToFileURL(require.resolve("@electric-sql/pglite")));
const db = new PGlite();
const search = async term => (await db.query("select * from public.search_offering_videos_v1($1)", [term])).rows;
const hisshow = "https://tdulobbnppmpiqqxbvqy.supabase.co/storage/v1/object/public/mindex-worship-media/services/222e03ec-096e-4530-af33-d952eb23f9b7/35e6f2a3-ec9a-456d-9a28-d648e3f91a03/1792893957703-.mp4";

try {
  await db.exec(`
    create role anon; create role authenticated; create role unrelated;
    create table mindex_worship_services (id int primary key, service_date date, hidden boolean default false);
    create table mindex_worship_sections (id int primary key, service_id int, section_key text, hidden boolean default false);
    create table mindex_worship_elements (id int primary key, section_id int,
      element_type text default 'video', title text default '', asset jsonb default '{}', config jsonb default '{}',
      source_ref jsonb default '{"slotKey":"offering.media"}', content_state jsonb default '{}', hidden boolean default false);
    grant select on all tables in schema public to anon, authenticated;
    alter table mindex_worship_services enable row level security;
    alter table mindex_worship_sections enable row level security;
    alter table mindex_worship_elements enable row level security;
    create policy service_visibility on mindex_worship_services for select using (not hidden);
    create policy section_visibility on mindex_worship_sections for select using (not hidden);
    create policy element_visibility on mindex_worship_elements for select using (not hidden);
    insert into mindex_worship_services values
      (1,'2026-11-29',false),(2,'2026-12-06',false),(3,'2026-12-13',true);
    insert into mindex_worship_sections values
      (1,1,'offering',false),(2,2,'offering',false),(3,3,'offering',false),
      (4,2,'offering',true),(5,2,'praise',false);
    insert into mindex_worship_elements (id, section_id, asset, config) values
      (1,1,'{"name":"감사.mp4","url":"/same.mp4"}','{"introSlide":{"title":"감사 노래"}}'),
      (2,2,'{"name":"감사.mp4","url":"/same.mp4"}','{"introSlide":{"title":"감사 노래"}}'),
      (3,3,'{"name":"감사 비공개 예배.mp4","url":"/hidden-service.mp4"}','{}'),
      (4,4,'{"name":"감사 비공개 순서.mp4","url":"/hidden-section.mp4"}','{}'),
      (5,5,'{"name":"감사 일반 영상.mp4","url":"/other-section.mp4"}','{}'),
      (6,2,'{"name":"감사 숨김.mp4","url":"/hidden-config.mp4"}','{"hiddenInPresentation":true}'),
      (7,2,'{"name":"감사 삭제.mp4","url":"/suppressed.mp4"}','{}'),
      (8,2,'{"name":"감사 권한 없음.mp4","url":"/hidden-element.mp4"}','{}'),
      (9,2,'{"name":"감사 미디어 아님","url":"javascript:error.mp4"}','{}'),
      (10,2,'{"name":"감사 일반순서.mp4","url":"/other-slot.mp4"}','{}'),
      (11,2,'{}','{"asset":{"title":"Ｆａｉｔｈ! Legacy.mp4","href":"./legacy.mp4"}}'),
      (12,2,'{"name":"감사 이미지.mp4","url":"/image.mp4"}','{}'),
      (14,2,'{"name":"감사 참고 화면.mp4","url":"/reference.mp4"}','{}');
    update mindex_worship_elements set content_state='{"state":"suppressed"}' where id=7;
    update mindex_worship_elements set hidden=true where id=8;
    update mindex_worship_elements set source_ref='{"label":"기타 자료"}' where id=10;
    update mindex_worship_elements set source_ref='{"label":"어린이부 봉헌영상"}' where id=11;
    update mindex_worship_elements set element_type='image' where id=12;
    update mindex_worship_elements set source_ref='{"slotKey":"offering.media","label":"참고 화면"}' where id=14;
    insert into mindex_worship_elements (id, section_id, asset)
    select 100+n, 2, jsonb_build_object('name','합창 '||n||'.mp4','url','/choir-'||n||'.mp4')
    from generate_series(1, 1200) n;
  `);
  await db.query("insert into mindex_worship_elements (id,section_id,asset) values (13,2,jsonb_build_object('url',$1::text,'name','-.mp4'))", [hisshow]);
  await db.exec(await readFile(new URL("../migrations/2026-12-11-offering-video-search.sql", import.meta.url), "utf8"));
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    assert.deepEqual(await search("감사 - 노래"), [{title:"감사 노래",asset_name:"감사.mp4",asset_url:"/same.mp4",service_date:new Date("2026-12-06")}]);
    assert.deepEqual((await search("감사")).map(row => row.asset_url), ["/same.mp4"]);
    assert.deepEqual((await search("faith legacy")).map(row => row.asset_url), ["./legacy.mp4"]);
    assert.deepEqual((await search("  히즈쇼  ")).map(row => row.title), ["문들아 머리 들어라"]);
    assert.deepEqual((await search("HISSHOW")).map(row => row.asset_url), [hisshow]);
    assert.deepEqual(await search("%_'"), []);
    assert.deepEqual(await search("없는 곡"), []);
    assert.deepEqual((await search("합창")).map(row => row.asset_url),
      Array.from({length:12}, (_, i) => `/choir-${i + 1}.mp4`));
    await db.exec("reset role");
  }
  await db.exec("set role unrelated");
  await assert.rejects(search("감사"), {code:"42501"});
  await db.exec("reset role");
  console.log("PASS offering video SQL normalization, legacy sources, deduplication, result limits and caller RLS");
} finally {
  await db.close();
}
