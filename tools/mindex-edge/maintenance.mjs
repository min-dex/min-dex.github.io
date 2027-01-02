import '../../mindex.single-song.js';
import {getSearchCandidate} from './operations.mjs';
import {verifyObject} from './rollback-media.mjs';
import {createHash} from 'node:crypto';
import {api} from './api.mjs';

// No lyrics, notes, draft bodies or media URLs in the public summary.
const pathKey=path=>createHash('sha256').update(path).digest('hex');
function mediaReferences(body){
  const found=new Set();
  function visit(value){
    if(value&&typeof value==='object'){
      for(const child of Object.values(value))visit(child);
    }else if(typeof value==='string'&&value.length<=4096&&!value.startsWith('data:')){
      let text=value;
      try{text=decodeURIComponent(value)}catch{}
      const key=text.split('mindex-worship-media/').at(-1).split(/[?#]/)[0].replace(/^\/+/, '');
      if(key&&key.length<=1000&&(key.includes('/')||/\.[a-z0-9]{2,8}$/i.test(key)))found.add(pathKey(key));
    }
  }
  visit(body);
  return [...found];
}
export function project(kind,body){
  const media=mediaReferences(body);
  if(kind==='praise')return {media,title:getSearchCandidate(body.metadata.title).compact,
    retiredInto:body.metadata.metadata?.retiredInto,peers:body.relations?.same_song||[]};
  if(kind==='worship')return {media,time:body.service.updated_at,
    songs:[...new Set(body.elements.map(e=>e.praise_record_id||e.song_id).filter(Boolean))]};
  return {media,time:body.updated_at};
}

export function summarize(rows,paths){
  const used=new Set(),usage=new Map(),songs=[],recent=[],titles=new Map();
  for(const {kind,id,data} of rows){
    const item=JSON.parse(data);
    for(const path of item.media)used.add(path);
    if(kind==='praise'){
      songs.push({id,_singleSongRecord:true,metadata:{retiredInto:item.retiredInto},same_song_ids:item.peers});
      titles.set(id,item.title);
    }
    if(kind==='worship'||kind==='bulletin'){
      if(Number.isFinite(Date.parse(item.time)))recent.push({[kind==='worship'?'id':'service_id']:id,updated_at:item.time});
      for(const song of item.songs||[])usage.set(song,(usage.get(song)||0)+1);
    }
  }
  const {groupSongs,isSelectableSong}=globalThis.MindexSingleSong;
  const byId=new Map(songs.map(s=>[s.id,s]));
  const groups=groupSongs(songs.filter(s=>isSelectableSong(s,id=>byId.get(id))));
  const duplicates=new Map();
  for(const group of groups)for(const member of group.members){
    const title=titles.get(member.id);
    if(!title)continue;
    if(!duplicates.has(title))duplicates.set(title,new Set());
    duplicates.get(title).add(group.id);
  }
  recent.sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at));
  const limited=['id','service_id'].flatMap(key=>recent.filter(r=>r[key]).slice(0,12));
  return {summary:{songs:groups.length,recent:limited.sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at))},
    report:{duplicateCandidates:[...duplicates.values()].filter(s=>s.size>1).map(s=>[...s]),
      servicesPerSong:Object.fromEntries(usage),unreferencedInCurrentDocuments:paths.filter(p=>!used.has(pathKey(p)))}};
}

const pending=`SELECT h.kind,h.id,h.revision FROM heads h LEFT JOIN ops_projection p
 ON h.kind=p.kind AND h.id=p.id AND h.revision=p.revision
 WHERE h.kind IN ('worship','praise','bulletin','template','media') AND p.id IS NULL`;

// Process at most 32 changed heads and one R2 object per invocation. No delete authority.
export async function maintain(env){
  const db=env.APP,source=api(env);
  const tick=await db.prepare('SELECT tick FROM ops_clock WHERE slot=1').first('tick');
  const files=await db.prepare(`SELECT m.path,m.bytes,m.mime,m.sha256,c.checked FROM media_objects m
    LEFT JOIN ops_media_check c ON m.path=c.path AND m.sha256=c.sha256
    WHERE NOT EXISTS(SELECT 1 FROM reverse_retired r WHERE r.path=m.path)
    ORDER BY c.checked,m.path`).all();
  const paths=files.results.map(r=>r.path);
  const file=files.results[0];
  if(file&&(!file.checked||file.checked<Date.now()/1000-86400)){
    let status='verified';
    try{await verifyObject(env.VIDEO,file)}catch{status='review'}
    await db.prepare('INSERT OR REPLACE INTO ops_media_check VALUES(?,?,?,unixepoch())').bind(file.path,file.sha256,status).run();
  }
  const batch=(await db.prepare(pending+' LIMIT 32').all()).results;
  if(!batch.length&&await db.prepare('SELECT 1 FROM ops_summary').first())return {processed:0};
  const writes=[];
  for(const kind of new Set(batch.map(r=>r.kind))){
    const keys=batch.filter(r=>r.kind===kind);
    const values=await source.readMany(kind,keys);
    values.forEach((body,i)=>writes.push(db.prepare(`INSERT OR REPLACE INTO ops_projection
      SELECT kind,id,revision,? FROM heads WHERE kind=? AND id=? AND revision=? AND (SELECT tick FROM ops_clock WHERE slot=1)=?`)
      .bind(JSON.stringify(project(kind,body)),kind,keys[i].id,keys[i].revision,tick)));
  }
  if(writes.length)await db.batch(writes);
  if(await db.prepare(pending+' LIMIT 1').first())return {processed:writes.length,building:true};
  const rows=(await db.prepare('SELECT * FROM ops_projection ORDER BY kind,id').all()).results;
  const {summary,report}=summarize(rows,paths);
  // A concurrent head write invalidates the projection. Only publish a complete snapshot.
  const saved=await db.prepare(`INSERT OR IGNORE INTO ops_summary SELECT 1,?,?,unixepoch()
    WHERE NOT EXISTS(${pending}) AND (SELECT count(*) FROM ops_projection)=? AND (SELECT tick FROM ops_clock WHERE slot=1)=?`)
    .bind(JSON.stringify(summary),JSON.stringify(report),rows.length,tick).run();
  return {processed:writes.length,published:!!saved.meta.changes};
}
