import {WorkerEntrypoint} from 'cloudflare:workers';
import {normalize,checked,detail} from './projection.mjs';

const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const fail=(status,code)=>json({code},status);
const missing=()=>fail(404,'NOT_FOUND');
const identity=v=>({songId:v.song_id,versionId:v.version_id});
const visible='EXISTS (SELECT 1 FROM api_current v WHERE v.song_id=s.song_id)';
async function songs(db,rows) {
  if (!rows.length) return [];
  const links=await db.prepare(`SELECT r.song_id,r.related_id FROM api_related r
    JOIN api_songs s ON s.song_id=r.related_id WHERE ${visible}
    AND r.song_id IN (SELECT value FROM json_each(?)) ORDER BY r.related_id`)
    .bind(JSON.stringify(rows.map(r=>r.song_id))).all();
  return rows.map(r=>({songId:r.song_id,title:r.title,revision:String(r.revision),
    relatedSongIds:links.results.filter(x=>x.song_id===r.song_id).map(x=>x.related_id)}));
}
async function search(db,kind,p) {
  const q=normalize(p.get('q')||''), limit=p.get('limit')??'20';
  if (!/^[1-9]\d?$|^100$/.test(limit)||[...(p.get('q')||'')].length>128) return fail(400,'INVALID_QUERY');
  const cursor=id=>btoa(JSON.stringify([kind,encodeURIComponent(q),id])).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  let after='';
  if (p.has('cursor')) {
    try {
      const raw=p.get('cursor');
      if (raw.length>4096) throw Error();
      after=JSON.parse(atob(raw.replaceAll('-','+').replaceAll('_','/')))[2];
      if (typeof after!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(after)||cursor(after)!==raw) throw Error();
    } catch { return fail(400,'INVALID_CURSOR'); }
  }
  const isSong=kind==='songs';
  const stmt=isSong ? db.prepare(`SELECT s.* FROM api_songs s WHERE s.song_id>? AND ${visible}
    AND (instr(s.search_text,?)>0 OR EXISTS (SELECT 1 FROM api_current x
      WHERE x.song_id=s.song_id AND instr(x.search_text,?)>0)) ORDER BY s.song_id LIMIT ?`)
    .bind(after,q,q,Number(limit)+1)
    : db.prepare('SELECT summary FROM api_current WHERE version_id>? AND instr(search_text,?)>0 ORDER BY version_id LIMIT ?')
      .bind(after,q,Number(limit)+1);
  const result=await stmt.all(),rows=result.results.slice(0,Number(limit));
  const items=isSong?await songs(db,rows):rows.map(v=>JSON.parse(v.summary));
  const nextCursor=result.results.length>rows.length?cursor(items.at(-1).versionId||items.at(-1).songId):null;
  return json({items,nextCursor});
}

// Caller is a trusted authentication Worker. Never take identity or scopes from HTTP headers.
export default class MindexCatalog extends WorkerEntrypoint {
  fetch() { return missing(); }
  async read(path,principal) {
    if (!principal?.subject) return fail(401,'UNAUTHENTICATED');
    const {TENANT_ID,APP:db,STORE}=this.env;
    if (!TENANT_ID || principal.tenantId!==TENANT_ID) return missing();
    const scopes=new Set(Array.isArray(principal.scopes)?principal.scopes:[]);
    if (!scopes.has('catalog.read')) return fail(403,'FORBIDDEN');
    if (typeof path!=='string'||!path.startsWith('/v1/praise/')||path.length>8192) return missing();
    try {
      const {pathname,searchParams}=new URL(path,'https://internal.invalid');
      const route=pathname.match(/^\/v1\/praise\/(songs|versions|legacy-records)(?:\/([A-Za-z0-9_-]{1,120})(\/versions)?)?$/);
      if (!route) return missing();
      const [,kind,id,variants]=route;
      if (!id) return kind==='legacy-records'?missing():await search(db,kind,searchParams);
      if (kind==='songs') {
        if (variants) {
          const rows=await db.prepare('SELECT summary FROM api_current WHERE song_id=? ORDER BY version_id').bind(id).all();
          return rows.results.length?json({items:rows.results.map(v=>JSON.parse(v.summary))}):missing();
        }
        const row=await db.prepare(`SELECT s.* FROM api_songs s WHERE s.song_id=? AND ${visible}`).bind(id).first();
        return row?json((await songs(db,[row]))[0]):missing();
      }
      if (variants) return missing();
      if (kind==='legacy-records') {
        const row=await db.prepare('SELECT song_id,version_id FROM api_current WHERE source_id=?').bind(id).first();
        return row?json(identity(row)):missing();
      }
      if (!scopes.has('lyrics.read')) return fail(403,'FORBIDDEN');
      const row=await db.prepare(`SELECT v.*, h.revision AS live_revision FROM api_versions v
        LEFT JOIN heads h ON h.kind='praise' AND h.id=v.source_id WHERE v.version_id=?`).bind(id).first();
      if (!row) return missing();
      if (row.revision!==row.live_revision) return fail(503,'CATALOG_REFRESH_REQUIRED');
      if (!row.lyrics_allowed) return fail(403,'FORBIDDEN');
      const source=checked(await STORE.read('praise',row.source_id),row.source_id);
      if (String(source.revision)!==String(row.revision)) return fail(503,'CATALOG_REFRESH_REQUIRED');
      return json(detail(source,identity(row)));
    } catch { return fail(503,'CATALOG_UNAVAILABLE'); }
  }
}
