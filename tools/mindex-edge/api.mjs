import {Buffer,isUtf8} from 'node:buffer';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';

const kinds = new Set(['archive','worship','praise','bulletin','template','schedule','calendar','media','settings']);
const digest = raw => createHash('sha256').update(raw).digest('hex');
function requireInput(test) { if (!test) throw Error('INVALID_INPUT'); }
function key(v) {
  requireInput(typeof v==='string' && /^[a-zA-Z0-9:_-]{1,120}$/.test(v));
  return v;
}
function number(v,min=1,max=Number.MAX_SAFE_INTEGER-1) {
  requireInput(Number.isSafeInteger(v) && v>=min && v<=max);
  return v;
}
function ref(kind,id) {
  requireInput(kinds.has(kind));
  return [kind,key(id)];
}
export function unpack(row) {
  return decodeRow(row,4194304);
}
function decodeRow(row,maxOutputLength) {
  if (!row) return null;
  const {packed,sha256,...meta}=row;
  const raw=gunzipSync(Buffer.from(packed,'hex'),{maxOutputLength,chunkSize:65536});
  if(!isUtf8(raw) || digest(raw)!==sha256) throw Error('INVALID_SNAPSHOT');
  const value=JSON.parse(raw.toString('utf8'));
  return Array.isArray(value)?value:{...meta,...value};
}
const snapshot = 'revision, saved_at, sha256, hex(payload) AS packed';
// Cache only metadata. A hit must match the same D1 clock installation and
// committed tick. A cold read binds its result and clock in a single D1 batch.
const polls=new Map();
let catalogSnapshot;
async function compactIndex(db){
  const prior=catalogSnapshot;
  const row=await db.prepare('SELECT tag,CASE WHEN tag<>? THEN entries END AS entries FROM praise_poll WHERE slot=1').bind(prior?.tag??'').first();
  if(!row)return null;
  if(row.tag===prior?.tag)return prior;
  if(row.entries==null)return null;
  const map=JSON.parse(row.entries);
  const all=Object.keys(map).sort().map(id=>({id:key(id),revision:number(map[id])}));
  const status={protocol:1,phase:all.length?'native':'legacy',recordCount:all.length,
    epoch:'local',manifest:digest(JSON.stringify(all)),catalogIndex:1};
  return catalogSnapshot={tag:row.tag,all,status};
}
async function poll(db,enabled,name,queries,project){
  if(!enabled)return project(await db.batch(queries));
  const clock=db.prepare('SELECT epoch,tick FROM bulletin_clock WHERE slot=1').bind();
  const prior=polls.get(name);
  if(prior){
    const {results:[row]}=await clock.all();
    if(!row)throw Error('MISSING_BULLETIN_CLOCK');
    if(row.epoch===prior.epoch && row.tick===prior.tick)return prior.value;
  }
  const [stamp,...data]=await db.batch([clock,...queries]);
  const row=stamp.results[0];
  if(!row)throw Error('MISSING_BULLETIN_CLOCK');
  const value=project(data);
  if(polls.size>=64)polls.delete(polls.keys().next().value);
  polls.set(name,{epoch:row.epoch,tick:row.tick,value});
  return value;
}
// The immutable service JSON may have no revision or an old imported one.
function serviceRevision(revision,service){
  return revision===1&&service?.save_revision===0?0:revision;
}
function worshipSummary(service){
  const ref=service.source_ref;
  if(ref==null)return {...service,has_service_document:null,has_service_document_history:null};
  const {mindexServiceDocument,mindexServiceDocumentHistory,...source_ref}=ref;
  return {...service,source_ref,has_service_document:Object.hasOwn(ref,'mindexServiceDocument'),
    has_service_document_history:Object.hasOwn(ref,'mindexServiceDocumentHistory')};
}
// Only the current head can publish a summary. A replay or a losing CAS must
// never replace the winner, even if it proposed the same revision number.
function indexService(db,id,revision,service,sha=null){
  requireInput(service?.id===id);
  return db.prepare("INSERT INTO worship_list(id,revision,summary) SELECT h.id,h.revision,? FROM heads h "+
    (sha===null?'':'JOIN revisions r USING(kind,id,revision) ')+
    "WHERE h.kind='worship' AND h.id=? AND h.revision=? "+
    (sha===null?'':'AND r.sha256=? ')+
    "ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,summary=excluded.summary WHERE worship_list.revision<>excluded.revision")
    .bind(JSON.stringify(worshipSummary(service)),id,revision,...(sha===null?[]:[sha]));
}
// Maintenance only. Bounded batches, no HTTP entry point.
export async function backfillWorshipList(db){
  const source=api({APP:db});
  let after=null,count=0;
  for(;;){
    const keys=await source.list('worship',after,16);
    if(!keys.length)return count;
    const services=await source.readMany('worship',keys,true);
    await db.batch(keys.map(({id,revision},i)=>indexService(db,id,revision,services[i])));
    count+=keys.length;
    after=keys.at(-1);
  }
}
export function api({OPERATIONS_INDEX,EDIT_GUARDS,scheduleClock,APP,BIBLE,HISTORY,BULLETIN_CLOCK,PRAISE_POLL,WORSHIP_LIST,ROLLBACK_CAPTURE,worshipReplay=false}) {
  const indexing=WORSHIP_LIST==='1'||WORSHIP_LIST==='build';
  function ownerLink(owner,scope,entry,device,id){
    requireInput(id===digest(JSON.stringify([device,entry]))&&/^[a-f0-9]{64}$/.test(device));
    return APP.prepare("INSERT INTO reverse_owners(id,device,owner_hash,scope,entry_key) SELECT ?,?,?,?,? WHERE (SELECT sealed FROM reverse_window WHERE id=1)=0 ON CONFLICT(id) DO UPDATE SET device=excluded.device WHERE device=excluded.device AND owner_hash=excluded.owner_hash AND scope=excluded.scope AND entry_key=excluded.entry_key RETURNING id")
      .bind(id,device,owner,scope,entry);
  }
  return {
    policyEnabled:OPERATIONS_INDEX==='1',
    editGuards:EDIT_GUARDS==='required',
    async operationsPolicy(){
      if(OPERATIONS_INDEX!=='1')return {};
      const {results}=await APP.prepare('SELECT year,rules FROM ops_policy ORDER BY year').all();
      return Object.fromEntries(results.map(r=>[r.year,JSON.parse(r.rules)]));
    },
    async operationsSummary(){
      if(OPERATIONS_INDEX!=='1')return null;
      return JSON.parse(await APP.prepare('SELECT public_json FROM ops_summary WHERE slot=1').first('public_json')||'null');
    },
    // Own bulletin is not part of its source history. Read the row and dependency
    // revisions in one transaction so a concurrent write cannot mask a change.
    async bulletinEditor(id,includeRow=true) {
      const fast=BULLETIN_CLOCK==='1';
      const stamp=fast?APP.prepare("SELECT epoch,CASE WHEN owner=? THEN prior ELSE tick END AS version FROM bulletin_clock WHERE slot=1").bind(key(id)):
        APP.prepare("SELECT kind,id,revision FROM heads WHERE kind IN ('worship','praise','calendar','schedule','bulletin') AND NOT(kind='bulletin' AND id=?) ORDER BY kind,id").bind(key(id));
      const [refs,row]=includeRow ? await APP.batch([stamp,APP.prepare('SELECT '+snapshot+
        " FROM revisions WHERE kind='bulletin' AND id=? ORDER BY revision DESC LIMIT 1").bind(id)]) : [await stamp.all()];
      if(fast && refs.results.length!==1)throw Error("MISSING_BULLETIN_CLOCK");
      return {dependencies:digest(JSON.stringify(refs.results)),row:unpack(row?.results[0])?.body??null};
    },
    async receipt(scope,id){
      return unpack(await APP.prepare('SELECT request_hash,sha256,hex(payload) AS packed FROM operation_receipts WHERE scope=? AND request_id=?').bind(scope,key(id)).first());
    },
    // One D1 snapshot for the replay receipt and the two or three device heads.
    // A subsequent atomic batch still checks every expected revision.
    async prepareStateStatus(scope,requestId,ids){
      requireInput(ids.length>=2&&ids.length<=3);
      const [prior,heads]=await APP.batch([
        APP.prepare('SELECT request_hash,sha256,hex(payload) AS packed FROM operation_receipts WHERE scope=? AND request_id=?')
          .bind(key(scope),key(requestId)),
        APP.prepare("SELECT id FROM heads WHERE kind='settings' AND id IN ("+ids.map(()=>'?').join(',')+')')
          .bind(...ids.map(id=>key(id)))
      ]);
      return {receipt:unpack(prior.results[0]),present:new Set(heads.results.map(row=>row.id))};
    },
    async canRetirePraise(id){
      // No imported record can be retired before historical references are indexed.
      if(await APP.prepare("SELECT 1 FROM import_catalog WHERE source='mindex_single_song.issued_ids' AND id=?").bind(key(id)).first())return false;
      let cursor=['',0];
      for(;;){
        const rows=await APP.prepare("SELECT id,revision,sha256,hex(payload) packed FROM revisions WHERE kind='worship' AND (id,revision)>(?,?) ORDER BY id,revision LIMIT 16").bind(...cursor).all();
        if(rows.results.some(row=>JSON.stringify(unpack(row)).includes(id)))return false;
        if(rows.results.length<16)return true;
        const last=rows.results.at(-1);
        cursor=[last.id,last.revision];
      }
    },
    async nextPraise(prefix){
      requireInput(/^SONG-(CONT|CHLD)(-\d{4})?$|^SONG-HYMN-[NT]\d{3}$/.test(prefix));
      const {last}=await APP.prepare("SELECT MAX(CAST(substr(id,?,4) AS INTEGER)) AS last FROM (SELECT id FROM revisions WHERE kind='praise' UNION ALL SELECT id FROM import_catalog WHERE source='mindex_single_song.issued_ids') WHERE substr(id,1,?)=?")
       .bind(prefix.length+2,prefix.length+1,prefix+'-').first();
      return Number(last||0)+1;
    },
    async atomic(scope,id,requestHash,changes,result,guards=[],linked=null){
      // SQLite rolls the entire batch back if any expected revision is stale.
      // Immutable revisions retain deletion checkpoints, but only heads are listed.
      const pack=value=>{
        const raw=Buffer.from(JSON.stringify(value)),data=gzipSync(raw,{level:1});
        requireInput(raw.length<=4194304&&data.length<=950000);
        return [digest(raw),data.toString('hex')];
      };
      const batch=[APP.prepare('INSERT INTO operation_receipts VALUES(?,?,?,?,unhex(?))')
        .bind(scope,key(id),requestHash,...pack({body:result}))];
      if(ROLLBACK_CAPTURE==='1'&&linked){
        const deletion=scope==='delete:'+linked.serviceId;
        requireInput((deletion||scope==='calendar'||scope==='songs'&&changes.length&&changes.every(c=>c.kind==='praise'))&&linked.requestId===id&&digest(Buffer.from(JSON.stringify(linked)))===requestHash);
        const group=changes.map(c=>[c.kind,c.id,c.expected+1,c.requestId??id]);
        batch.push(APP.prepare("INSERT INTO reverse_groups VALUES(?,?,?,unhex(?))")
          .bind(scope,id,...pack({linked,group})));
        for(const [kind,doc,revision,request] of group){
          batch.push(APP.prepare("INSERT INTO reverse_members VALUES(?,?,?,?,?,?)")
            .bind(kind,doc,revision,request,scope,id));
        }
      }
      for(const [kind,stamp] of guards){
        requireInput(['worship','praise'].includes(kind));
        batch.push(APP.prepare("SELECT CASE WHEN json_group_array(json_array(id,revision))=? THEN 1 ELSE json('stale') END FROM (SELECT id,revision FROM heads WHERE kind=? ORDER BY id)")
          .bind(JSON.stringify(stamp),kind));
      }
      for(const {kind,id:doc,body,expected,label='',sortKey='',requestId=id} of changes){
        const args=ref(kind,doc),n=number(expected,0);
        batch.push(APP.prepare("INSERT INTO revisions(kind,id,revision,request_id,sha256,payload) VALUES(?,?,CASE WHEN coalesce((SELECT revision FROM heads WHERE kind=? AND id=?),0)=? THEN ? ELSE NULL END,?,?,unhex(?))")
          .bind(...args,...args,n,n+1,key(requestId),...pack({label,sortKey,body})));
        batch.push(body===null
          ?APP.prepare('DELETE FROM heads WHERE kind=? AND id=?').bind(...args)
          :APP.prepare('INSERT INTO heads VALUES(?,?,?,?,?,unixepoch()) ON CONFLICT(kind,id) DO UPDATE SET revision=excluded.revision,label=excluded.label,sort_key=excluded.sort_key,updated_at=excluded.updated_at').bind(...args,n+1,label,sortKey));
        if(indexing&&kind==='worship')batch.push(body===null?
          APP.prepare('DELETE FROM worship_list WHERE id=?').bind(doc):
          indexService(APP,doc,n+1,body.service));
      }
      await APP.batch(batch);
      return true;
    },
    async worshipIds(limit){
      return (await APP.prepare("SELECT id FROM heads WHERE kind='worship' ORDER BY id LIMIT ?").bind(limit).all()).results;
    },
    async worshipList(id,ids,includeRevision=false){
      if(WORSHIP_LIST!=='1')return null;
      const {results}=await APP.prepare("SELECT h.id,h.revision,w.summary FROM heads h LEFT JOIN worship_list w USING(id,revision) "+
        "WHERE h.kind='worship'"+(id?' AND h.id=?':ids?' AND h.id IN (SELECT value FROM json_each(?))':'')+
        " ORDER BY h.sort_key,h.id").bind(...(id?[id]:ids?[JSON.stringify(ids)]:[])).all();
      const missing=results.filter(r=>r.summary==null);
      for(let i=0;i<missing.length;i+=16){
        const page=missing.slice(i,i+16);
        const services=await this.readMany('worship',page,true);
        page.forEach((row,j)=>row.service=worshipSummary(services[j]));
      }
      return results.map(row=>{
        const service=row.service??JSON.parse(row.summary);
        if(includeRevision)service.save_revision=serviceRevision(row.revision,service);
        return service;
      });
    },
    async worshipHead(id){
      // Keep legacy source revision zero distinct from D1's first snapshot.
      const q=APP.prepare("SELECT h.revision,CASE WHEN h.revision=1 THEN hex(r.payload) END packed,r.sha256 FROM heads h JOIN revisions r USING(kind,id,revision) WHERE h.kind='worship' AND h.id=?").bind(key(id));
      return poll(APP,BULLETIN_CLOCK==='1','worship:'+id,[q],([{results:[row]}])=>{
        if(!row)return null;
        return {id,save_revision:serviceRevision(row.revision,row.revision===1?unpack(row)?.body?.service:null)};
      });
    },
    async praiseStatus(){
      if(PRAISE_POLL==='1'){
        const cached=await compactIndex(APP);
        if(cached)return cached.status;
      }
      const q=APP.prepare("SELECT id,revision FROM heads WHERE kind='praise' ORDER BY id").bind();
      return poll(APP,BULLETIN_CLOCK==='1','status',[q],([{results}])=>({
        protocol:1,phase:results.length?'native':'legacy',recordCount:results.length,
        epoch:'local',manifest:digest(JSON.stringify(results)),catalogIndex:1
      }));
    },
    async pollRevisions(sid,ids){
      requireInput(Array.isArray(ids)&&ids.length<=200);
      ids.forEach(key);
      const queries=[];
      if(sid!==null)queries.push(APP.prepare("SELECT revision FROM heads WHERE kind='worship' AND id=?").bind(key(sid)));
      // Each branch is one primary-key read. IN builds a temporary index
      // that D1 meters as another read per key. Keep all parts in one snapshot.
      for(let i=0;i<ids.length;i+=5){
        const part=ids.slice(i,i+5);
        const lookup="SELECT id,revision FROM heads WHERE kind='praise' AND id=?";
        queries.push(APP.prepare(part.map(()=>lookup).join(' UNION ALL ')).bind(...part));
      }
      if(!queries.length)return {service:null,songs:[]};
      return poll(APP,BULLETIN_CLOCK==='1',JSON.stringify([sid,ids]),queries,data=>{
        const service=sid===null?null:data.shift().results[0]?.revision??null;
        const map=new Map(data.flatMap(r=>r.results.map(x=>[x.id,x.revision])));
        return {service,songs:ids.map(id=>map.get(id)??null)};
      });
    },
    async praiseIndex(){
      if(PRAISE_POLL==='1'){
        const cached=await compactIndex(APP);
        if(cached)return cached.all;
      }
      return (await APP.prepare("SELECT id,revision FROM heads WHERE kind='praise' ORDER BY id").all()).results;
    },
    async list(kind,after=null,limit=100) {
      requireInput(kinds.has(kind));
      const params=[kind];
      if(after) {
        requireInput(typeof after.sort_key==='string');
        params.push(after.sort_key,key(after.id));
      }
      const cursor=after?' AND (sort_key,id) > (?,?)':'';
      return (await APP.prepare('SELECT id,revision,label,sort_key,updated_at FROM heads WHERE kind=?'+cursor+
        ' ORDER BY sort_key,id LIMIT ?').bind(...params,number(limit,1,200)).all()).results;
    },
    async latestPraise(ids) {
      // Keep the same latest-revision semantics even for records without a head.
      requireInput(Array.isArray(ids));
      const keys=[...new Set(ids.map(key))].sort();
      const out=[];
      const lookup=APP.prepare('SELECT '+snapshot+
        " FROM revisions WHERE kind='praise' AND id=? ORDER BY revision DESC LIMIT 1");
      // Limit the size of each response and the number of simultaneous D1 calls.
      for(let i=0;i<keys.length;i+=48){
        const page=keys.slice(i,i+48);
        const batches=[];
        for(let j=0;j<page.length;j+=12){
          batches.push(APP.batch(page.slice(j,j+12).map(id=>lookup.bind(id))));
        }
        const results=(await Promise.all(batches)).flat();
        requireInput(results.length===page.length);
        for(const {results:rows} of results){
          const body=unpack(rows[0])?.body;
          if(body)out.push(body);
        }
      }
      return out;
    },
    async readMany(kind,items,serviceOnly=false,includeRevision=false) {
      requireInput(Array.isArray(items)&&items.length>0&&items.length<=64);
      for(const item of items){ref(kind,item.id);number(item.revision)}
      const readBatch=async batch=>{
        // Drive point lookups from the short request list, never the entire revision kind.
        const rows=await APP.prepare('SELECT j.key AS position,r.id,r.revision,r.sha256,hex(r.payload) packed FROM json_each(?) j '+
          "CROSS JOIN revisions r ON r.kind=? AND r.id=json_extract(j.value,'$.id') AND r.revision=json_extract(j.value,'$.revision')")
          .bind(JSON.stringify(batch.map(({id,revision})=>({id,revision}))),kind).all();
        requireInput(rows.results.length===batch.length);
        return rows.results.sort((a,b)=>a.position-b.position).map(({position,...row})=>{
          const {body}=unpack(row);
          if(includeRevision&&serviceOnly&&kind==='worship')body.service.save_revision=serviceRevision(row.revision,body.service);
          return serviceOnly?body.service:body;
        });
      };
      // Explicit immutable revisions allow independent reads. Bound fan-out to two
      // and join only after both halves pass length and integrity checks.
      // Smaller responses showed little benefit from an extra D1 call.
      if(kind!=='praise'||items.length<24)return readBatch(items);
      const mid=Math.ceil(items.length/2);
      const [left,right]=await Promise.all([readBatch(items.slice(0,mid)),readBatch(items.slice(mid))]);
      return left.concat(right);
    },
    async worshipBase(id,revision) {
      // Read the exact requested version, even on a retry after newer edits.
      // A missing head must never resurrect an archived or removed service.
      const args=ref('worship',id);
      number(revision);
      const row=await APP.prepare(
        'SELECT r.revision,r.saved_at,r.sha256,hex(r.payload) AS packed FROM heads h '+
        'LEFT JOIN revisions r ON r.kind=h.kind AND r.id=h.id AND r.revision=? '+
        'WHERE h.kind=? AND h.id=? AND h.revision>=?'
      ).bind(revision,...args,revision).first();
      if(!row)return null;
      if(row.revision!==null)return unpack(row);
      return unpack(await HISTORY.prepare('SELECT '+snapshot+
        ' FROM archives WHERE kind=? AND id=? AND revision=?').bind(...args,revision).first());
    },
    async read(kind,id,revision=null) {
      const args=ref(kind,id);
      if(revision===null) return unpack(await APP.prepare('SELECT '+snapshot+
        ' FROM revisions WHERE kind=? AND id=? ORDER BY revision DESC LIMIT 1').bind(...args).first());
      if(revision===0 && kind==='worship')return unpack(await HISTORY.prepare('SELECT '+snapshot+
        ' FROM archive_zero WHERE kind=? AND id=?').bind(...args).first());
      args.push(number(revision));
      const where=' WHERE kind=? AND id=? AND revision=?';
      return unpack(await APP.prepare('SELECT '+snapshot+' FROM revisions'+where).bind(...args).first()
        ?? await HISTORY.prepare('SELECT '+snapshot+' FROM archives'+where).bind(...args).first());
    },
    async drafts(device,kind,id) {
      return (await APP.prepare('SELECT request_id, expected, prepared_at FROM recovery WHERE device=? AND kind=? AND id=? ORDER BY prepared_at DESC,request_id DESC LIMIT 100')
        .bind(key(device),...ref(kind,id)).all()).results;
    },
    async recover(device,kind,id,requestId) {
      return unpack(await APP.prepare('SELECT expected,sha256,hex(payload) AS packed FROM recovery WHERE device=? AND kind=? AND id=? AND request_id=?')
        .bind(key(device),...ref(kind,id),key(requestId)).first());
    },
    async save({kind,id,expected,requestId,device,label,sortKey='',body,bulletinPatch=false,intent}) {
      const doc=ref(kind,id);
      key(device); key(requestId); number(expected,0);
      requireInput(typeof label==='string' && label.length<=256 && typeof sortKey==='string' && sortKey.length<=128);
      requireInput(body && typeof body==='object' && !Array.isArray(body));
      const raw=Buffer.from(JSON.stringify({label,sortKey,body}));
      if(raw.length>4194304) throw Error('TOO_LARGE');
      const sha=digest(raw);
      const compressed=gzipSync(raw,{level:1});
      if(compressed.length>950000) throw Error('TOO_LARGE');
      const revision=expected+1;
      const draft=[device,...doc,requestId];
      const same='device=? AND kind=? AND id=? AND request_id=? AND expected=? AND sha256=?';
      const args=[...draft,expected,sha];
      // Separate durable prepare. A failed commit leaves a recoverable draft.
      // A full bulletin PATCH needs only the parent and current revision.
      // Check both in the durable prepare transaction, then CAS again at commit.
      if(bulletinPatch)requireInput(kind==='bulletin'&&expected>0&&body.service_id===id);
      const values=bulletinPatch
        ? "SELECT ?,?,?,?,?,?,unhex(?) WHERE EXISTS(SELECT 1 FROM heads WHERE kind='worship' AND id=?) AND EXISTS(SELECT 1 FROM heads WHERE kind='bulletin' AND id=? AND revision=?)"
        : 'VALUES(?,?,?,?,?,?,unhex(?))';
      const prepareDraft=[
        APP.prepare('INSERT INTO recovery(device,kind,id,request_id,expected,sha256,payload) '+values+' ON CONFLICT DO NOTHING')
          .bind(...args,compressed.toString('hex'),...(bulletinPatch?[id,id,expected]:[])),
        APP.prepare('SELECT 1 FROM recovery WHERE '+same).bind(...args)
      ];
      // Scheduled drafts are derived, with no device input to recover. Keep
      // prepare and cleanup inside the guarded transaction for this path only.
      const prepared=scheduleClock?null:(await APP.batch(prepareDraft))[1];
      if(prepared && !prepared.results.length){
        if(bulletinPatch){
          const prior=await APP.prepare('SELECT revision,sha256 FROM revisions WHERE kind=? AND id=? AND request_id=?').bind(...doc,requestId).first();
          if(prior)return prior.revision===revision&&prior.sha256===sha?{revision,replayed:true}:{error:'REQUEST_ID_REUSED'};
          if(await this.revision(kind,id)!==expected)return {error:'REVISION_CONFLICT'};
          if(!await this.revision('worship',id))return {error:'INVALID_BULLETIN'};
        }
        return {error:'REQUEST_ID_REUSED'};
      }
      const receipt='kind=? AND id=? AND request_id=? AND revision=? AND sha256=?';
      const proof=[...doc,requestId,revision,sha];
      const journal=[];
      if((worshipReplay || ROLLBACK_CAPTURE==='1') && kind==='worship'){
        requireInput(intent?.serviceId===id && intent.requestId===requestId &&
          intent.protocolVersion===1 && intent.document && typeof intent.document==='object' && !Array.isArray(intent.document) &&
          typeof intent.document.sourceText==='string' &&
          (!Object.hasOwn(intent.document,'serviceId') || intent.document.serviceId===id) &&
          (!Object.hasOwn(intent.document,'serviceDate') || intent.document.serviceDate===body.service.service_date) &&
          ['sourceRecords','slides','exceptions'].every(k=>!Object.hasOwn(intent.document,k) ||
            (Array.isArray(intent.document[k]) && intent.document[k].every(row=>row && typeof row==='object' && !Array.isArray(row)))) &&
          (expected===0 ? intent.expectedRevision==null : intent.expectedRevision===String(expected)));
        const input=Buffer.from(JSON.stringify(intent));
        if(input.length>4194304) throw Error('TOO_LARGE');
        const payload=gzipSync(input,{level:1});
        if(payload.length>950000) throw Error('TOO_LARGE');
        // Receipt condition excludes rejected edits. Roll back the whole commit on journal failure.
        journal.push(APP.prepare('INSERT INTO worship_replay(id,revision,request_id,sha256,payload) '+
          'SELECT id,revision,request_id,?,unhex(?) FROM revisions WHERE '+receipt+
          ' ON CONFLICT(id,revision) DO NOTHING').bind(digest(input),payload.toString('hex'),...proof));
      }
      // Only the private scheduler can supply this binding. The initial
      // calendar/type reads, prior announcements and manual creations must
      // still describe the same database at the atomic revision insert.
      const guard=scheduleClock
        ? " AND EXISTS(SELECT 1 FROM bulletin_clock CROSS JOIN reverse_direct_count CROSS JOIN reverse_window WHERE slot=1 AND epoch=? AND tick=? AND n=? AND sealed=0)" +
          (scheduleClock.policyRevision!==undefined?" AND (SELECT coalesce(max(revision),0) FROM ops_history)=?":"")
        : "";
      if(scheduleClock)requireInput(kind==="worship" && expected===0 && ROLLBACK_CAPTURE==="1");
      const guardArgs=scheduleClock?[scheduleClock.epoch,scheduleClock.tick,scheduleClock.n,...(scheduleClock.policyRevision!==undefined?[scheduleClock.policyRevision]:[])]:[];
      const committed=await APP.batch([
        ...(scheduleClock?[prepareDraft[0]]:[]),
        APP.prepare('INSERT INTO revisions(kind,id,revision,request_id,sha256,payload) SELECT kind,id,expected+1,request_id,sha256,payload FROM recovery WHERE '+same+
          " AND expected=coalesce((SELECT revision FROM heads WHERE kind=? AND id=?),0) AND (kind!='bulletin' OR EXISTS(SELECT 1 FROM heads parent WHERE parent.kind='worship' AND parent.id=recovery.id))"+guard+" ON CONFLICT DO NOTHING").bind(...args,...doc,...guardArgs),
        ...journal,
        APP.prepare('INSERT INTO heads(kind,id,revision,label,sort_key,updated_at) SELECT kind,id,revision,?,?,saved_at FROM revisions WHERE '+receipt+
          ' AND revision=(SELECT max(newer.revision) FROM revisions newer WHERE newer.kind=revisions.kind AND newer.id=revisions.id)'+
          ' ON CONFLICT(kind,id) DO UPDATE SET revision=excluded.revision,label=excluded.label,sort_key=excluded.sort_key,updated_at=excluded.updated_at WHERE heads.revision<excluded.revision')
          .bind(label,sortKey,...proof),
        ...(indexing&&kind==='worship'?[indexService(APP,id,revision,body.service,sha)]:[]),
        APP.prepare('SELECT revision,sha256 FROM revisions WHERE kind=? AND id=? AND request_id=?').bind(...doc,requestId),
        // An exact worship receipt also proves an older retry already committed.
        // Never clear a conflicting draft or move the current head on replay.
        scheduleClock?APP.prepare('DELETE FROM recovery WHERE '+same).bind(...args):
        APP.prepare('DELETE FROM recovery WHERE '+same+' AND EXISTS(SELECT 1 FROM revisions WHERE '+receipt+
          (kind==='worship'?'':' AND revision=(SELECT max(newer.revision) FROM revisions newer WHERE newer.kind=revisions.kind AND newer.id=revisions.id)')+
          ')').bind(...args,...proof),
      ]);
      const insert=committed[scheduleClock?1:0],row=committed.at(-2).results[0];
      if(!row) return {error:'REVISION_CONFLICT'};
      if(row.sha256!==sha || row.revision!==revision) return {error:'REQUEST_ID_REUSED'};
      return {revision,replayed:insert.meta.changes===0};
    },
    async revision(kind,id){
      return (await APP.prepare('SELECT revision FROM heads WHERE kind=? AND id=?').bind(...ref(kind,id)).first())?.revision??null;
    },
    async deviceHeads(label,after=''){
      key(label);
      if(after)key(after);
      return (await APP.prepare("SELECT id,revision FROM heads WHERE kind='settings' AND label=? AND id>? ORDER BY id LIMIT 32")
       .bind(label,after).all()).results;
    },
    async importedState(owner,scope,after='',entry=null) {
      requireInput((scope==='shared' && owner==='shared') ||
        (/^(device|session:[a-f0-9-]{36})$/.test(scope) && /^[0-9a-f]{64}$/.test(owner)));
      const condition=entry===null?'entry_key>? ORDER BY entry_key LIMIT 32':'entry_key=?';
      const result=await APP.prepare('SELECT entry_key,revision,sha256,hex(payload) packed FROM imported_state WHERE owner_hash=? AND scope=? AND '+condition)
        .bind(owner,scope,entry??after).all();
      return result.results.map(row=>{
        const r=decodeRow(row,8388608);
        requireInput(r.owner_hash===owner && r.scope===scope && r.key===row.entry_key && Number(r.revision)===row.revision);
        return {key:r.key,value:r.value,revision:String(r.revision),requestId:r.request_id};
      });
    },
    async seedDeviceStates(owner,device,missing){
      // Only after the receipt miss. Keep imported rows on the verified decode path.
      const probes=missing.map(({body})=>APP.prepare("SELECT 1 FROM imported_state WHERE owner_hash=? AND scope='device' AND entry_key=?")
        .bind(owner,body.key));
      const links=ROLLBACK_CAPTURE==='1'?missing.map(({id,body})=>ownerLink(owner,'device',body.key,device,id)):[];
      const rows=await APP.batch([...probes,...links]);
      for(const [i,{id,body}] of missing.entries()){
        if(links.length)requireInput(rows[missing.length+i].results[0]?.id===id);
        if(rows[i].results.length)await this.seedState(owner,'device',body.key,device,id);
      }
    },
    async seedState(owner,scope,entry,device,id){
      const [body]=await this.importedState(owner,scope,'',entry);
      if(ROLLBACK_CAPTURE==='1'){
        const link=await ownerLink(owner,scope,entry,device,id).first();
        requireInput(link?.id===id);
      }
      if(!body)return false;
      const revision=number(Number(body.revision)),raw=Buffer.from(JSON.stringify({label:device,sortKey:'',body}));
      const sha=digest(raw);
      await APP.batch([
        APP.prepare("INSERT INTO revisions(kind,id,revision,request_id,sha256,payload) VALUES('settings',?,?,?,?,unhex(?)) ON CONFLICT DO NOTHING")
          .bind(key(id),revision,'import-'+sha,sha,gzipSync(raw).toString('hex')),
        APP.prepare("INSERT INTO heads(kind,id,revision,label,sort_key,updated_at) SELECT kind,id,revision,?,'',saved_at FROM revisions WHERE kind='settings' AND id=? AND revision=? AND sha256=? ON CONFLICT DO NOTHING")
          .bind(key(device),id,revision,sha)
      ]);
      return true;
    },
    async catalog(source,ids=null){
      requireInput(['mindex_reference_links','mindex_scriptures','mindex_songs'].includes(source));
      if(ids!==null)requireInput(Array.isArray(ids)&&ids.length<=1000&&ids.every(v=>typeof v==='string'&&v.length<=120));
      if(ids?.length===0)return [];
      const base='SELECT sha256,hex(payload) packed FROM import_catalog WHERE source=?';
      const query=ids===null ? APP.prepare(base+' ORDER BY id').bind(source)
        : APP.prepare(base+' AND id IN (SELECT value FROM json_each(?)) ORDER BY id').bind(source,JSON.stringify(ids));
      const {results}=await query.all();
      return results.map(unpack);
    },
    async candidates(ids){
      requireInput(ids.length>0&&ids.length<=500);
      const data=await APP.prepare("SELECT sha256,hex(payload) packed FROM import_catalog WHERE source='archive_items' AND id IN (SELECT value FROM json_each(?))")
        .bind(JSON.stringify(ids.map(key))).all();
      return data.results.flatMap(unpack);
    },
    async searchBible(translation,pattern,offset,limit){
      key(translation);number(offset,0);number(limit,1,1000);
      requireInput(pattern.length<=512&&pattern.startsWith('%')&&pattern.endsWith('%'));
      const query=" FROM scripture_search s,json_each(s.lines) j WHERE s.translation=? AND lower(json_extract(j.value,'$[1]')) LIKE lower(?) ESCAPE char(92)";
      const found=await BIBLE.prepare("SELECT code,chapter,json_extract(j.value,'$[0]') verse,count(*) OVER() total"+query+" ORDER BY code,chapter,verse LIMIT ? OFFSET ?")
        .bind(translation,pattern,limit,offset).all();
      const total=found.results[0]?.total??(offset?(await BIBLE.prepare('SELECT count(*) n'+query).bind(translation,pattern).first()).n:0);
      return {total,items:found.results};
    },
    async bookRows(){
      const records=(await BIBLE.prepare("SELECT body FROM scripture_meta WHERE kind='book' ORDER BY CAST(id AS INTEGER)").all()).results;
      return records.map(r=>JSON.parse(r.body));
    },
    async translationRows(){
      const records=(await BIBLE.prepare("SELECT body FROM scripture_meta WHERE kind='translation' ORDER BY id").all()).results;
      return records.map(r=>JSON.parse(r.body));
    },
    async chapters(translation,pairs){
      requireInput(pairs.length>0&&pairs.length<=64);
      const rows=await BIBLE.prepare("SELECT j.key AS position,c.book,c.chapter,c.sha256,hex(c.payload) packed FROM json_each(?) j CROSS JOIN scripture_chapters c ON c.translation=? AND c.book=json_extract(j.value,'$[0]') AND c.chapter=json_extract(j.value,'$[1]')")
        .bind(JSON.stringify(pairs.map(([b,c])=>[number(b),number(c)])),key(translation)).all();
      return rows.results.sort((a,b)=>a.position-b.position).map(({position,...row})=>[row.book,row.chapter,unpack(row)]);
    },
    async chapter(translation,book,chapter){
      return unpack(await BIBLE.prepare('SELECT sha256,hex(payload) packed FROM scripture_chapters WHERE translation=? AND book=? AND chapter=?')
        .bind(key(translation),number(book),number(chapter)).first());
    },
    async translations(){
      return (await BIBLE.prepare('SELECT code AS id, label AS name FROM translations ORDER BY code').all()).results;
    },
    async scripture(translation,book,chapter,from=1,to=Number.MAX_SAFE_INTEGER-1) {
      number(from);number(to,from);
      const rows=await this.chapter(translation,book,chapter);
      if(rows)return rows.filter(r=>r.is_active && r.verse>=from && r.verse<=to).map(r=>({verse:r.verse,body:r.text}));
      return (await BIBLE.prepare('SELECT verse,body FROM verses WHERE translation=? AND book=? AND chapter=? AND verse BETWEEN ? AND ? ORDER BY verse LIMIT 999')
        .bind(key(translation),number(book),number(chapter),number(from),number(to,from)).all()).results;
    }
  };
}
