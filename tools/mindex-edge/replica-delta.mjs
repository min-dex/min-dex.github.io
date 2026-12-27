// Compare decoded snapshots without leaking record keys or contents in the report.
import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {isDeepStrictEqual} from 'node:util';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

function index(rows) {
  const map=new Map();
  for(const {kind,id,revision,doc,sha256} of rows){
    assert(typeof kind==='string' && kind && typeof id==='string' && id,'Missing record identity');
    assert(Number.isSafeInteger(revision) && revision>=0,'Invalid revision');
    const key=JSON.stringify([kind,id]);
    assert(!map.has(key),'Duplicate snapshot key');
    assert(typeof doc==='string' && /^(?:[a-fA-F0-9]{2})+$/.test(doc),'Invalid hex payload');
    const raw=gunzipSync(Buffer.from(doc,'hex'),{maxOutputLength:4194304});
    assert(createHash('sha256').update(raw).digest('hex')===sha256,'Invalid snapshot checksum');
    let value;
    try{value=JSON.parse(raw)}catch{throw Error('Invalid snapshot JSON')}
    map.set(key,{kind,revision,value});
  }
  assert(map.size,'Empty snapshot');
  return map;
}

export function compareSnapshots(source,replica){
  const a=index(source), b=index(replica), counts=Object.create(null);
  let differences=0;
  for(const key of new Set([...a.keys(),...b.keys()])){
    const x=a.get(key),y=b.get(key);
    const group=counts[(x||y).kind]??={};
    const status=!x?'replicaOnly':!y?'missing':x.revision>y.revision?'behind':
      x.revision<y.revision?'ahead':isDeepStrictEqual(x.value,y.value)?'equal':'drift';
    group[status]=(group[status]||0)+1;
    if(status!=='equal') differences++;
  }
  return {differences,counts};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const read=file=>JSON.parse(readFileSync(file,'utf8'));
  const result=compareSnapshots(read(process.argv[2]),read(process.argv[3]));
  console.log(JSON.stringify(result));
  if(result.differences)process.exitCode=1;
}
