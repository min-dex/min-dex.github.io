// Local contract fixture only. No Mindex client, remote requests, disk writes or XML execution.
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

import { catalog, resolveLegacy } from './catalog.mjs';

const xml = '<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><rest/><duration>4</duration><type>whole</type></note></measure></part></score-partwise>';
const mime = 'application/vnd.recordare.musicxml+xml';
const summary = ({songId,versionId,title,versionName,revision,types,hymnal}) =>
  ({songId,versionId,title,versionName,revision,types,hymnal});
const matches = s => s.normalize('NFC').toLowerCase().replace(/\s/gu,'');
const maxBytes = 1048576;

export function mockServer(storage='flat') {
  let {songs,versions}=catalog(storage);
  const first='v_72';
  const scores = new Map(), receipts = new Map();
  function add(record, name, musicXml, parentScoreId) {
    const scoreId = 'score-'+(scores.size+1);
    const meta = {scoreId,versionId:record.versionId,versionRevision:record.revision,
      name,mediaType:mime,parentScoreId};
    scores.set(scoreId,{meta,musicXml});
    return meta;
  }
  add(versions[0], '피아노 연습용', xml, null);
  const server = createServer(async (req,res) => {
    const send = (status,data,type='application/json') => {
      res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      res.end(typeof data === 'string' ? data : JSON.stringify(data));
    };
    const error = (status,code) => send(status,{code});
    try {
      if (req.headers.origin) return error(403,'MOCK_NATIVE_ONLY');
      const {pathname,searchParams:p} = new URL(req.url,'http://127.0.0.1');
      const get = req.method === 'GET';
      const one = value => value ? send(200,value) : error(404,'NOT_FOUND');
      const songPath='/v1/praise/songs', versionPath='/v1/praise/versions';
      if (get && (pathname===songPath || pathname===versionPath)) {
        const q=matches(p.get('q')||''), limit=p.get('limit')??'20';
        if (!/^[1-9]\d?$|^100$/.test(limit) || [...(p.get('q')||'')].length>128) return error(400,'INVALID_QUERY');
        const results=versions.filter(v=>[v.title,v.versionName,v.versionId,v.songId]
          .some(value=>matches(value).includes(q)));
        const found=pathname===songPath ? songs.filter(s=>matches(s.title).includes(q)||
          results.some(v=>v.songId===s.songId)) : results.map(summary);
        const cursor=v=>Buffer.from(JSON.stringify([pathname,q,v.versionId||v.songId])).toString('base64url');
        let start=0;
        if (p.has('cursor')) {
          start=found.findIndex(v=>cursor(v)===p.get('cursor'))+1;
          if (!start) return error(400,'INVALID_CURSOR');
        }
        const items=found.slice(start,start+Number(limit));
        return send(200,{items,nextCursor:start+items.length<found.length?cursor(items.at(-1)):null});
      }
      const song=pathname.match(/^\/v1\/praise\/songs\/([^/]+)(\/versions)?$/);
      if (get && song) {
        const work=songs.find(s=>s.songId===song[1]);
        if (!work) return error(404,'NOT_FOUND');
        return song[2]?send(200,{items:versions.filter(v=>v.songId===work.songId).map(summary)}):one(work);
      }
      const legacy=pathname.match(/^\/v1\/praise\/legacy-records\/([^/]+)$/);
      if (get && legacy) return one(resolveLegacy(legacy[1]));
      if (get && pathname==='/v1/auth/me') return one({
        subject:'demo-user',tenantId:'demo-church',scopes:['catalog.read','lyrics.read','scores.read',
          'scores.write','audio.read','worship.read','calendar.read','scripture.read','media.read']});
      if (get && pathname==='/v1/calendar/events') return send(200,{items:[
        {eventId:'e_1',date:'2027-01-03',title:'연습 예배',serviceId:'w_1'}]});
      if (get && pathname==='/v1/worship/services/w_1/setlist') return one({
        serviceId:'w_1',revision:'8',items:[
          {itemId:'i_1',title:'아침의 작은 빛',songId:'s_41',versionId:first,form:['C','V1','C']},
          {itemId:'i_2',title:'현장 연주',songId:null,versionId:null,form:null},
        ]});
      if (get && pathname==='/v1/audio/a_1') return one({
        audioId:'a_1',versionId:first,durationMs:12000,mediaId:'m_1'});
      if (get && pathname==='/v1/media/m_1') return one({
        mediaId:'m_1',name:'연습용 무음 예시',mediaType:'audio/mp4'});
      if (get && pathname==='/v1/scripture/translations') return send(200,{items:[
        {translationId:'tr_1',name:'합성 테스트 번역본'}]});
      const audio=pathname.match(/^\/v1\/praise\/versions\/([^/]+)\/audio$/);
      if (get && audio && versions.some(v=>v.versionId===audio[1]))
        return send(200,{items:audio[1]===first?[{audioId:'a_1',versionId:first,durationMs:12000,mediaId:'m_1'}]:[]});
      const file = pathname.match(/^\/v1\/scores\/([^/]+)\/content$/);
      if (get && file) {
        const score = scores.get(file[1]);
        return score ? send(200,score.musicXml,mime) : error(404,'NOT_FOUND');
      }
      const route = pathname.match(/^\/v1\/praise\/versions\/([^/]+)(\/scores)?$/);
      if (!route) return error(404,'NOT_FOUND');
      const record = versions.find(v=>v.versionId===route[1]);
      if (!record) return route[1]==='demo-retired'
        ? send(410,{code:'RETIRED',replacementId:first}) : error(404,'NOT_FOUND');
      if (get && !route[2]) return send(200,record);
      const list = () => [...scores.values()].map(s=>s.meta).filter(s=>s.versionId===record.versionId);
      if (get) return send(200,{items:list()});
      if (req.method!=='POST'||!route[2]) return error(405,'METHOD_NOT_ALLOWED');
      const key = req.headers['idempotency-key'];
      if (!/^[A-Za-z0-9_-]{8,100}$/.test(key||'')) return error(400,'INVALID_REQUEST_ID');
      if (req.headers['content-type']?.split(';')[0]!=='application/json') return error(415,'JSON_REQUIRED');
      let size=0;
      const chunks=[];
      for await (const chunk of req) {
        size+=chunk.length;
        if (size>maxBytes) return error(413,'TOO_LARGE');
        chunks.push(chunk);
      }
      const raw=Buffer.concat(chunks).toString('utf8');
      const prev=receipts.get(key);
      if (prev) return prev.raw===raw && prev.path===pathname
        ? send(201,prev.meta) : error(409,'REQUEST_ID_REUSED');
      const body=JSON.parse(raw);
      const {name,musicXml,expectedVersionRevision,parentScoreId=null}=body||{};
      if (typeof name!=='string'||!name.trim()||[...name].length>120 ||
          typeof musicXml!=='string'||!musicXml.trim() ||
          !Object.hasOwn(body,'parentScoreId') ||
          (parentScoreId!==null && (typeof parentScoreId!=='string'||!parentScoreId)) ||
          typeof expectedVersionRevision!=='string'||!expectedVersionRevision ||
          Object.keys(body).length!==4) return error(400,'INVALID_BODY');
      if (expectedVersionRevision!==record.revision) return send(409,{code:'VERSION_CHANGED',currentRevision:record.revision});
      if (parentScoreId!==null) {
        const all=list();
        if (!all.some(s=>s.scoreId===parentScoreId)) return error(404,'NOT_FOUND');
        if (all.some(s=>s.parentScoreId===parentScoreId)) return error(409,'SCORE_CHANGED');
      }
      // Synthetic bytes only. A production adapter must validate MusicXML before publishing.
      const meta=add(record,name,musicXml,parentScoreId);
      receipts.set(key,{path:pathname,raw,meta});
      return send(201,meta);
    } catch (err) {
      return err instanceof SyntaxError ? error(400,'INVALID_JSON') : error(500,'MOCK_ERROR');
    }
  });
  // Test hook only. The client sees no storage selector.
  server.switchStorage = next => { ({songs,versions}=catalog(next)); };
  return server;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  mockServer().listen(8789,'127.0.0.1',()=>console.log('Mindex API mock http://127.0.0.1:8789/v1'));
