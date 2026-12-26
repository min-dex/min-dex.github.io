// Synthetic local demo. Start mock.mjs first.
import { randomUUID } from 'node:crypto';
const api = 'http://127.0.0.1:8789/v1';
async function request(path, options) {
  const r = await fetch(api+path,options);
  if (!r.ok) throw Error(r.status+' '+(await r.json()).code);
  return r;
}
const read = async path => (await request(path)).json();
const {items} = await read('/praise/songs?q='+encodeURIComponent('아침'));
console.table(items.map(({songId,title})=>({songId,title})));
const song = items.find(item=>item.songId==='s_41');
const variants = await read('/praise/songs/'+encodeURIComponent(song.songId)+'/versions');
const selected = variants.items.find(item=>item.versionName==='Default');
const path = '/praise/versions/'+encodeURIComponent(selected.versionId);
const detail = await read(path);
const [original] = (await read(path+'/scores')).items;
const musicXml = await (await request('/scores/'+encodeURIComponent(original.scoreId)+'/content')).text();
const options = {
  method:'POST',
  headers:{'Content-Type':'application/json','Idempotency-Key':randomUUID()},
  body:JSON.stringify({name:'연습용 사본',musicXml,expectedVersionRevision:detail.revision,parentScoreId:null}),
};
const score = await (await request(path+'/scores',options)).json();
console.log('연결 완료',score);
