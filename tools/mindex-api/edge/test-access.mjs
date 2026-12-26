import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {issue,renew,revoke} from './access.mjs';

export async function testAccess(mf,rpc){
  const ACCESS=await mf.getD1Database('ACCESS','external');
  const statements=readFileSync(new URL('access.sql',import.meta.url),'utf8').replace(/^--.*$/gm,'').split(';').filter(s=>s.trim());
  await ACCESS.batch(statements.map(sql=>ACCESS.prepare(sql)));
  const env={ACCESS,TENANT_ID:'demo'},owner={client:'score',subject:'tester'};
  const web='https://score.example', api='https://api.example';
  async function check(status,token,path='songs',headers={},method='GET',host=api){
    const r=await rpc('external',host+'/v1/praise/'+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...headers}});
    assert.equal(r.status,status,path);
    assert.match(r.headers.get('cache-control'),/no-store/);
    if(status===401)assert.match(r.headers.get('www-authenticate'),/^Bearer/);
    if(headers.Origin===web)assert.equal(r.headers.get('access-control-allow-origin'),web);
    else assert.equal(r.headers.get('access-control-allow-origin'),null);
    if(status===204)return;
    const body=await r.json();
    assert.ok(!JSON.stringify(body).includes('PRIVATE'));
    return body;
  }
  await check(401,null,'songs',{subject:'tester',scopes:'catalog.read'});
  await check(401,'anonymous');
  const a=await issue(env,owner);
  assert.equal((await check(200,a.token,'songs?q=새')).items[0].songId,'s1');
  await check(200,a.token,'songs/s1');
  await check(200,a.token,'songs/s1/versions');
  await check(200,a.token,'versions');
  await check(200,a.token,'legacy-records/SONG-CONT-0001-0001');
  await check(403,a.token,'versions/v1',{'X-Scopes':'lyrics.read'});
  await check(405,a.token,'songs',{},'POST');
  await check(404,a.token,'songs',{},'GET','https://other.example');
  await check(400,null,'songs?access_token=fake');
  await check(401,a.token,'songs',{Origin:web});
  await check(403,a.token,'songs',{Origin:'https://other.example'});
  await check(204,null,'songs',{Origin:web,'Access-Control-Request-Method':'GET'},'OPTIONS');
  const b=await issue(env,{...owner,client:'web',lyrics:true,origin:web});
  await check(401,b.token);
  await check(200,b.token,'versions/v1',{Origin:web});
  await check(403,b.token,'versions/v2',{Origin:web});
  const foreign=await issue({...env,TENANT_ID:'other'},owner);
  await check(401,foreign.token);
  const args={...owner,id:a.id,expires:a.expires};
  assert.equal(await renew(env,{...args,subject:'other'}),null);
  const renewed=await renew(env,args);
  assert.equal(await renew(env,args),null);
  await check(401,a.token);
  await check(200,renewed.token);
  assert.equal(await revoke(env,owner),1);
  await check(401,renewed.token);
  assert.equal(await renew(env,{...args,expires:renewed.expires}),null);
  await check(200,b.token,'songs',{Origin:web});
  await ACCESS.prepare('UPDATE external_grants SET expires=0 WHERE id=?').bind(b.id).run();
  await check(401,b.token,'songs',{Origin:web});
}
