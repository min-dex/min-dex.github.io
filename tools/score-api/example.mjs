// Synthetic local demo. Start mock.mjs first.
import { randomUUID } from 'node:crypto';
const api = 'http://127.0.0.1:8789/v1';
async function request(path, options) {
  const r = await fetch(api+path,options);
  if (!r.ok) throw Error(r.status+' '+(await r.json()).code);
  return r;
}
const read = async path => (await request(path)).json();
const {items} = await read('/records?q='+encodeURIComponent('아침'));
console.table(items.map(({recordId,title,versionName})=>({recordId,title,versionName})));
const selected = items.find(item=>item.recordId==='demo-piano');
const path = '/records/'+encodeURIComponent(selected.recordId);
const detail = await read(path);
const [original] = (await read(path+'/scores')).items;
const musicXml = await (await request('/scores/'+encodeURIComponent(original.scoreId)+'/content')).text();
const options = {
  method:'POST',
  headers:{'Content-Type':'application/json','Idempotency-Key':randomUUID()},
  body:JSON.stringify({name:'연습용 사본',musicXml,expectedRecordRevision:detail.revision,parentScoreId:null}),
};
const score = await (await request(path+'/scores',options)).json();
console.log('연결 완료',score);
