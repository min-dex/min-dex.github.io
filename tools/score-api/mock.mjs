// Local contract fixture only. No Mindex client, remote requests, disk writes or XML execution.
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const first = 'demo-piano', second = 'demo-choir';
const versions = [
  [first, '아침의 작은 빛', 'Default', '7', [second], ['demo-other']],
  [second, '아침의 작은 빛', '합창 편곡', '3', [first], []],
  ['demo-other', '아침의 작은 빛', '동명 이곡', '1', [], []],
  ['demo-empty', '새벽 연습곡', '버전 1', '1', [], []],
].map(([recordId,title,versionName,revision,sameSongIds,relatedIds]) => ({
  recordId,title,versionName,revision,sameSongIds,relatedIds,
  types:['ccm'],hymnal:null,artist:null,composer:null,lyricist:null,
  key:null,bpm:null,suggestedKeys:recordId === first ? ['D'] : [],
  sections:recordId === 'demo-empty' ? [] : [
    {ref:'a',label:'V1',lyrics:'창가에 작은 빛이\n\n우리의 하루를 열고'},
    {ref:'b',label:'C',lyrics:'한 걸음 함께 걸어요'},
  ],
  form:recordId === first ? ['V1','C','C'] : null,
}));
const xml = '<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><rest/><duration>4</duration><type>whole</type></note></measure></part></score-partwise>';
const mime = 'application/vnd.recordare.musicxml+xml';
const summary = ({recordId,title,versionName,revision,types,hymnal}) =>
  ({recordId,title,versionName,revision,types,hymnal});
const matches = s => s.normalize('NFC').toLowerCase().replace(/\s/gu,'');
const maxBytes = 1048576;

export function mockServer() {
  const scores = new Map(), receipts = new Map();
  function add(record, name, musicXml, parentScoreId) {
    const scoreId = 'score-'+(scores.size+1);
    const meta = {scoreId,recordId:record.recordId,recordRevision:record.revision,
      name,mediaType:mime,parentScoreId};
    scores.set(scoreId,{meta,musicXml});
    return meta;
  }
  add(versions[0], '피아노 연습용', xml, null);
  return createServer(async (req,res) => {
    const send = (status,data,type='application/json') => {
      res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      res.end(typeof data === 'string' ? data : JSON.stringify(data));
    };
    const error = (status,code) => send(status,{code});
    try {
      if (req.headers.origin) return error(403,'MOCK_NATIVE_ONLY');
      const {pathname,searchParams:p} = new URL(req.url,'http://127.0.0.1');
      const get = req.method === 'GET';
      if (get && pathname === '/v1/records') {
        const q = matches(p.get('q') || ''), limit = p.get('limit') ?? '20';
        if (!/^[1-9]\d?$|^100$/.test(limit) || (p.get('q')||'').length>128) return error(400,'INVALID_QUERY');
        const found = versions.filter(v=>matches([v.title,v.versionName,v.recordId].join(' ')).includes(q));
        let start = 0;
        if (p.has('cursor')) {
          start = found.findIndex(v=>Buffer.from(JSON.stringify([q,v.recordId])).toString('base64url')===p.get('cursor'))+1;
          if (!start) return error(400,'INVALID_CURSOR');
        }
        const items = found.slice(start,start+Number(limit)).map(summary);
        const nextCursor = start+items.length<found.length
          ? Buffer.from(JSON.stringify([q,items.at(-1).recordId])).toString('base64url') : null;
        return send(200,{items,nextCursor});
      }
      const file = pathname.match(/^\/v1\/scores\/([^/]+)\/content$/);
      if (get && file) {
        const score = scores.get(file[1]);
        return score ? send(200,score.musicXml,mime) : error(404,'NOT_FOUND');
      }
      const route = pathname.match(/^\/v1\/records\/([^/]+)(\/scores)?$/);
      if (!route) return error(404,'NOT_FOUND');
      const record = versions.find(v=>v.recordId===route[1]);
      if (!record) return route[1]==='demo-retired'
        ? send(410,{code:'RETIRED',replacementId:first}) : error(404,'NOT_FOUND');
      if (get && !route[2]) return send(200,record);
      const list = () => [...scores.values()].map(s=>s.meta).filter(s=>s.recordId===record.recordId);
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
      const {name,musicXml,expectedRecordRevision,parentScoreId=null}=body||{};
      if (typeof name!=='string'||!name.trim()||name.length>120 ||
          typeof musicXml!=='string'||!musicXml.trim() ||
          !Object.hasOwn(body,'parentScoreId') ||
          (parentScoreId!==null && (typeof parentScoreId!=='string'||!parentScoreId)) ||
          typeof expectedRecordRevision!=='string'||!expectedRecordRevision ||
          Object.keys(body).length!==4) return error(400,'INVALID_BODY');
      if (expectedRecordRevision!==record.revision) return send(409,{code:'RECORD_CHANGED',currentRevision:record.revision});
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
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  mockServer().listen(8789,'127.0.0.1',()=>console.log('Mindex score mock http://127.0.0.1:8789/v1'));
