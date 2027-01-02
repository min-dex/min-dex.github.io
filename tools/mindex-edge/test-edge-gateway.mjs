import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {beginRollbackWindow} from './rollback.mjs';
import desktop from '../../electron/edge-transport.js';
import {deviceFetch} from '../../mindex.device-fetch.mjs';
const modules=['edge-gateway','api','bridge','operations','policy-admin','device-access','direct','document-check','media-retention','rollback-media'].map(m=>({path:m+'.mjs',type:'ESModule'}));
const options=CUTOVER=>convertV4MiniflareOptions({workers:[{name:'isolated',modules,compatibilityDate:'2026-03-01',
 compatibilityFlags:['nodejs_compat'],bindings:{CUTOVER,ROLLBACK_CAPTURE:'1'},d1Databases:['APP'],r2Buckets:['STAGING','VIDEO']}]});
const mf=new Miniflare(options('active'));
try{
 const db=await mf.getD1Database('APP','isolated');
 await db.batch((await readFile('app.sql','utf8')).split(';').filter(x=>x.trim()).map(x=>db.prepare(x)));
 await (await import('./test-worship-list.mjs')).checkList(db);
 await beginRollbackWindow(db);
 const url=desktop.endpoint+'/storage/v1/object/mindex-worship-media/services/example/example.mp4';
 const origin='https://min-dex.github.io';
 const send=(url,init)=>mf.dispatchFetch(url,init);
 const frame={url:'file:///index.html'},contents={mainFrame:frame},windows=[{webContents:contents,isDestroyed:()=>false}];
 assert(desktop.trusted(frame,contents,windows,frame.url));
 assert(!desktop.trusted({...frame},contents,windows,frame.url));
 await assert.rejects(desktop.request({url:'https://example.invalid/rest/v1/table',method:'GET'},send),/DENIED/);
 globalThis.location=new URL(frame.url);
 globalThis.window={mindexElectron:{edgeRequest:args=>desktop.request(args,send)}};
 globalThis.MINDEX_BACKEND='d1';
 globalThis.localStorage={getItem:()=>null};
 const hint=desktop.endpoint+'/rest/v1/mindex_connect';
 const ready=await desktop.request({url:hint,method:'HEAD',headers:{}},send);
 assert.equal(ready.status,204);
 assert.equal(ready.body,null);
 assert.equal((await send(hint,{method:'HEAD',headers:{origin:'https://example.invalid'}})).status,403);
 const web=await send(hint,{method:'HEAD',headers:{origin}});
 assert.equal(web.headers.get('access-control-allow-origin'),origin);
 assert.equal(web.headers.get('cache-control'),'no-store');
 const fetcher=deviceFetch('fixture');
 const data=Buffer.alloc(2*1024*1024,70);
 const upload=()=>{
  const form=new FormData();form.append('cacheControl','3600');form.append('',new Blob([data],{type:'video/mp4'}),'example.mp4');
  return fetcher(url,{method:'POST',body:form});
 };
 assert.equal((await send(url,{method:'POST',headers:{origin:'null'}})).status,403);
 const cors=await send(url,{method:'OPTIONS',headers:{origin}});
 assert.equal(cors.headers.get('access-control-allow-origin'),origin);
 assert.equal((await upload()).status,200);
 assert.equal((await upload()).status,200);
 const pub=url.replace('/object/','/object/public/');
 const part=await send(pub,{headers:{range:'bytes=2-100'}});
 assert.equal(part.status,206);assert.deepEqual(Buffer.from(await part.arrayBuffer()),data.subarray(2,101));
 assert.equal((await send(pub,{headers:{range:'bytes=3-1'}})).status,416);
 const row=await db.prepare('SELECT * FROM reverse_media').first();
 assert.equal(row.ready,1);
 assert.equal(row.sha256,createHash('sha256').update(data).digest('hex'));
 data[0]=12;
 assert.ok(!(await upload()).ok);
 assert.deepEqual(Buffer.from(await (await send(pub)).arrayBuffer()),Buffer.alloc(data.length,70));
 assert.equal((await (await mf.getR2Bucket('STAGING','isolated')).list()).objects.length,0);
 const large=Buffer.alloc(51*1024*1024,83);
 large.write('ftyp',4);
 const video=url.replace('example.mp4','large.mp4');
 const remote=video.replace('/object/','/object/public/');
 const form=new FormData();
 form.append('',new Blob([large],{type:'video/mp4'}),'large.mp4');
 const request=()=>fetcher(video,{method:'POST',body:form});
 let retries=0;
 window.mindexElectron.edgeRequest=args=>{
  if(new URL(args.url).searchParams.get('videoStep')==='2'&&retries++===0)throw Error('temporary failure');
  return desktop.request(args,send);
 };
 await assert.rejects(fetcher(video,{method:'POST',body:new Blob([large],{type:'audio/mp4'})}),/MEDIA_SIZE/);
 const invalid=await send(video+'?videoStep=start&videoBytes=524288001',{method:'POST',headers:{origin:'https://min-dex.github.io','x-mindex-write':'1'}});
 assert.equal(invalid.status,413);
 const result=await request();
 assert.equal(result.status,200,await result.text());
 assert.equal(retries,2);
 const receipt=await db.prepare('SELECT * FROM reverse_media WHERE path=?').bind('services/example/large.mp4').first();
 assert.equal(receipt.sha256,createHash('sha256').update(large).digest('hex'));
 assert.equal(receipt.ready,1);
 assert.equal((await send(remote,{method:'HEAD'})).headers.get('content-length'),String(large.length));
 const range=await send(remote,{headers:{range:'bytes=8388607-8388609'}});
 assert.equal(range.status,206);
 assert.deepEqual(Buffer.from(await range.arrayBuffer()),large.subarray(8388607,8388610));
 assert.equal((await request()).status,409);
 assert.equal((await (await mf.getR2Bucket('STAGING','isolated')).list()).objects.length,0);
 await mf.setOptions(options('media-only'));
 assert.equal((await send(pub,{method:'HEAD'})).status,200);
 assert.equal((await send(pub,{headers:{range:'bytes=2-100'}})).status,206);
 assert.equal((await send(desktop.endpoint+'/rest/v1/mindex_worship_services',{headers:{origin}})).status,409);
 assert.equal((await upload()).status,409);
 console.log('PASS desktop origin, CORS, R2 upload retry, conflict, byte ranges and recovery journal');
}finally{await mf.dispose()}

const {default:bridge}=await import('./bridge.mjs');
const service={id:'example',service_date:'2027-01-08',source_ref:{
 label:'test',mindexServiceDocument:{value:1},mindexServiceDocumentHistory:null}};
const API={list:async()=>[{id:service.id,revision:1}],read:async()=>({body:{service}}),
 worshipHead:async id=>({id,save_revision:0})};
const query=async suffix=>(await bridge.fetch(new Request(desktop.endpoint+'/rest/v1/mindex_worship_services'+suffix),{API})).json();
assert.deepEqual(await query('_list?service_date=gte.2027-01-08&service_date=lte.2027-01-08'),
 [{...service,source_ref:{label:'test'},has_service_document:true,has_service_document_history:true}]);
assert.deepEqual(await query('_list?service_date=gte.2027-01-09'),[]);
assert.deepEqual(await query('?id=eq.example'),[service]);

const {default:access}=await import('./device-access.mjs');
const slidesAPI={read:async(kind,id)=>id==='example'?{body:{service,
 sections:[{id:'a',service_id:id}],elements:[{section_id:'a',id:'e'}],
 slides:[{element_id:'e',id:'two',sort_order:2},{element_id:'e',id:'one',sort_order:1,body:'test'},{element_id:'missing',id:'skip'}]}}:null};
const slidesRead=(filter,method='GET')=>access.fetch(new Request(desktop.endpoint+'/rest/v1/mindex_worship_presenter_slides?select=*&service_id='+filter+'&order=section_order.asc,element_order.asc,slide_order.asc',{method,headers:{origin:'https://min-dex.github.io'}}),{API:slidesAPI,APP_ORIGIN:'https://min-dex.github.io'});
assert.deepEqual(await (await slidesRead('eq.absent')).json(),[]);
const result=await (await slidesRead('eq.example')).json();
assert.deepEqual(result.map(s=>s.slide_id),['one','two']);
assert.equal(result[0].slide_body,'test');
assert.deepEqual(await (await slidesRead('in.(example)')).json(),result);
assert.equal((await slidesRead('eq.example','POST')).status,404);
console.log('PASS presenter read-only view');
await import('./test-writer-routing.mjs');
