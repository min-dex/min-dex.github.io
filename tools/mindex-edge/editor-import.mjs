// Private coordinator only. Use the verified replica binding, never a public route.
import {open} from 'node:fs/promises';
import {applyEditorPage} from './sync-source.mjs';
export function decodeExport(text){
 const raw=text.replace(/^\uFEFF/,'').trim();
 let lines;
 if(raw.startsWith('[')){
  let data;
  try{data=JSON.parse(raw)}catch{throw Error('invalid editor JSON')}
  if(!Array.isArray(data))throw Error('invalid editor result');
  lines=data.map(row=>row?.mindex_change_v1);
 }else{
  const [header,...rows]=raw.split(/\r?\n/);
  if(!/^("mindex_change_v1"|mindex_change_v1)$/.test(header))throw Error('unexpected CSV header');
  lines=rows.map(line=>line.replace(/^"([^"]*)"$/,'$1'));
 }
 if(!lines.length||lines.length>32||lines.some(line=>typeof line!=='string'||!line||line.length>16777216||
     Buffer.from(line,'base64').toString('base64')!==line))throw Error('invalid editor records');
 return lines;
}
export async function importExport(APP,input,output){
 const file=await open(input,'r');
 let lines;
 try{
  const stat=await file.stat();
  if(!stat.isFile()||stat.size>64*1024*1024)throw Error('split export into smaller pages');
  lines=decodeExport(await file.readFile('utf8'));
 }finally{await file.close()}
 if(await APP.prepare("SELECT 1 FROM sqlite_master WHERE name='reverse_window'").first())throw Error('cutover already started');
 const ack=await applyEditorPage(APP,lines);
 const out=await open(output,'wx',0o600);
 try{await out.writeFile(ack);await out.sync()}finally{await out.close()}
 return lines.length;
}
