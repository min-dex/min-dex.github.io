// Synthetic, time-limited lab only. No production PIN or directory is imported.
import {apply,bad,valid} from './remote-state.mjs';
import {createHash} from 'node:crypto';
export async function remote(req,env,name){
 const db=env.APP,scope=env.TEST_SCOPE,pin=env.TEST_PIN_HASH;
 if(!scope||!valid(pin)||Date.now()>=Number(env.TEST_END||0)||req.method!=='POST')return new Response(null,{status:403});
 const p=await req.json();
 for(let n=0;n<6;n++){
  const row=await db.prepare('SELECT revision,data FROM lab_remote WHERE scope=?').bind(scope).first();
  const state=row?JSON.parse(row.data):{sessions:[],outputs:[],reserved:[],failures:0};
  const result=apply(state,name,p,Date.now(),value=>createHash('sha256').update(value).digest('hex')===pin);
  const data=JSON.stringify(state);
  if(data===row?.data)return Response.json(result);
  const saved=row?await db.prepare('UPDATE lab_remote SET data=?,revision=revision+1 WHERE scope=? AND revision=?').bind(data,scope,row.revision).run():
   await db.prepare('INSERT INTO lab_remote VALUES(?,1,?) ON CONFLICT DO NOTHING').bind(scope,data).run();
  if(saved.meta.changes)return Response.json(result);
 }
 return Response.json(bad('busy'));
}
