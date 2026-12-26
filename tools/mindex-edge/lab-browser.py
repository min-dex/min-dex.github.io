"""Synthetic data only. Two separate browser engines, no shared local state."""
from playwright.sync_api import sync_playwright
from time import monotonic
import sys,re
origin=sys.argv[1]
assert re.fullmatch(r'https://127\.0\.0\.1:\d+',origin)
with sync_playwright() as pw:
 browsers=[pw.chromium.launch(),pw.webkit.launch()]
 pages=[]
 errors=[]
 for b in browsers:
  p=b.new_page(ignore_https_errors=True)
  pages.append(p)
  p.on('pageerror',lambda e:errors.append(str(e)[:100]))
  p.on('response',lambda r:print('HTTP',r.status,r.url.split('?')[0].split('/')[-1][:48]) if r.status>=400 else None)
  p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
  p.goto(origin)
  for _ in range(150):
   if p.evaluate('!!window.MINDEX_CONTENT_LIVE && typeof state!=="undefined" && !!state.client && !!departmentTabSync?.remote?.ready'):break
   p.wait_for_timeout(100)
  assert p.evaluate('state.client?.supabaseUrl===location.origin && !!departmentTabSync?.remote?.ready && !!window.MindexLabChannel'),errors
  p.evaluate("""()=>{
   const live=window.MINDEX_CONTENT_LIVE,receive=live.receive;
   window.notices=[];
   live.receive=m=>{window.notices.push(m);return receive(m)};
  }""")
  p.locator('.app-shell').wait_for(state='visible',timeout=35000)
 a,b=pages
 a.wait_for_timeout(1100)
 print('boot',errors)
 sid=a.evaluate("""async ()=>{
  const id=crypto.randomUUID();
  const {data,error}=await state.client.rpc('create_worship_service_v1',{req:{requestId:crypto.randomUUID(),protocolVersion:1,serviceId:id,serviceTypeId:'young-adult',serviceDate:'2026-12-20',metadataPatch:{title:'Lab'},document:{sourceText:''},sections:[],elements:[]}});
  if(error)throw Error(error.message.slice(0,80));
  return id
 }""")
 def save(page,n):
  page.evaluate("([id,n])=>saveBulletinDraft(id,{content:{fields:{outline:'test'+n}},layout:{}},n)",[sid,n])
 def receive(page,n):
  for _ in range(100):
   if page.evaluate("id=>notices.filter(m=>m.kind==='bulletin'&&m.recordId===id).length",sid)>=n:break
   page.wait_for_timeout(100)
  else:raise Exception('missing notice')
  return page.evaluate('id=>loadBulletinDraft(id)',sid)
 for i in range(4):
  src,dst=(a,b) if i%2==0 else (b,a)
  t=monotonic()
  save(src,i)
  row=receive(dst,i//2+1)
  assert row['revision']==i+1 and row['content']['fields']['outline']=='test'+str(i)
  print('sync + read ms',round((monotonic()-t)*1000))
 b.context.set_offline(True)
 save(a,4)
 b.wait_for_timeout(800)
 b.context.set_offline(False)
 assert receive(b,3)['revision']==5
 print('reconnect PASS')
 assert b.evaluate("""async id=>{try{await saveBulletinDraft(id,{layout:{},content:{}},3);return false}catch(e){return (await loadBulletinDraft(id)).revision===5}}""",sid)
 print('stale write PASS')
 image=a.evaluate("""async ()=>{
  const canvas=document.createElement('canvas');canvas.width=30;canvas.height=12;
  canvas.getContext('2d').fillRect(0,0,20,10);
  const blob=await new Promise(ok=>canvas.toBlob(ok));
  const url=await uploadServerBackground(new File([blob],'test.png',{type:'image/png'}),'test.png');
  return {url,bytes:Array.from(new Uint8Array(await blob.arrayBuffer()))}
 }""")
 assert image['url'].startswith(origin+'/storage/v1/object/public/')
 assert b.evaluate("""async ({url,bytes})=>{
  const r=await fetch(url),blob=await r.blob();
  const img=await createImageBitmap(blob);
  return img.width===30&&img.height===12&&JSON.stringify(Array.from(new Uint8Array(await blob.arrayBuffer())))===JSON.stringify(bytes)
 }""",image)
 print('PNG upload, other browser public URL bytes and decode PASS')
 path=image['url'].split('mindex-worship-media/')[1]
 result=b.evaluate("""async path=>{
  const box=state.client.storage.from('mindex-worship-media');
  const blob=await (await fetch(box.getPublicUrl(path).data.publicUrl)).blob();
  const dup=await box.upload(path,blob,{upsert:false});
  const update=await box.upload(path,blob,{upsert:true});
  const wrong=await state.client.storage.from('other').upload(path,blob);
  const bad=await fetch('/storage/v1/object/mindex-worship-media/'+path,{method:'POST'});
  const anonymous=await fetch('/rest/v1/mindex_bulletins?service_id=eq.none');
  const del=await box.remove([path]);
  const after=await fetch(box.getPublicUrl(path).data.publicUrl);
  return [!!dup.error,!update.error,!!wrong.error,bad.status,anonymous.status,!del.error,after.status]
 }""",path)
 print('media/rights',result)
 assert result==[True,True,True,401,401,True,404]
 for ext in ('wav','webm'):
  media=a.evaluate("""async ([ext,id])=>{
   let bytes;
   if(ext==='wav'){
    bytes=new Uint8Array(1644);
    const dv=new DataView(bytes.buffer);
    for(const [i,s] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])bytes.set(new TextEncoder().encode(s),i);
    for(const [i,n] of [[4,1636],[16,16],[24,8000],[28,16000],[40,1600]])dv.setUint32(i,n,true);
    for(const [i,n] of [[20,1],[22,1],[32,2],[34,16]])dv.setUint16(i,n,true);
   }else{
    const c=document.createElement('canvas');c.width=96;c.height=54;
    const stream=c.captureStream(15),rec=new MediaRecorder(stream,{mimeType:'video/webm'});
    const data=new Promise(ok=>rec.ondataavailable=e=>ok(e.data));rec.start();
    for(let i=0;i<8;i++){c.getContext('2d').fillRect(i,0,3,10);await new Promise(ok=>setTimeout(ok,75))}
    rec.stop();bytes=new Uint8Array(await (await data).arrayBuffer());
    stream.getTracks().forEach(t=>t.stop());
   }
   const f=new File([bytes],'lab.'+ext,{type:ext==='wav'?'audio/wav':'video/webm'});
   const key=presenterReferenceMediaUploadPath(id,{id:crypto.randomUUID()},f);
   const box=state.client.storage.from('mindex-worship-media');
   const {error}=await box.upload(key,f,{upsert:false,contentType:f.type});
   if(error)throw Error(error.message);
   return {key,url:box.getPublicUrl(key).data.publicUrl,bytes:Array.from(bytes)}
  }""",[ext,sid])
  assert b.evaluate("""async ({key,url,bytes})=>{
   const r=await fetch(url);
   const exact=JSON.stringify(Array.from(new Uint8Array(await r.arrayBuffer())))===JSON.stringify(bytes);
   const {error}=await state.client.storage.from('mindex-worship-media').remove([key]);
   return exact&&!error
  }""",media)
  print(ext,len(media['bytes']),'cross-engine transfer PASS')
 token='a'*64
 assert a.evaluate("""async ([token,id])=>{
  const {error}=await state.client.rpc('mindex_state_write_v1',{p_token:token,p_scope:'device',p_key:'mindex.lab.'+id,p_revision:'0',p_value:'test',p_request_id:crypto.randomUUID()});
  return !error;
 }""",[token,sid])
 assert b.evaluate("""async ([token,id])=>{
  const read=async t=>(await state.client.rpc('mindex_state_read_v1',{p_token:t,p_scope:'device'})).data.some(r=>r.key==='mindex.lab.'+id);
  return await read(token)&&!await read('b'.repeat(64))
 }""",[token,sid])
 print('device isolation PASS')
 assert not errors,errors
 b.evaluate("""async id=>{
  const {data}=await state.client.rpc('get_worship_service_v1',{sid:id});
  const service=normalizeWorshipService(data.service);
  if(!state.services.some(s=>s.id===id))state.services.push(service);
  await runServiceBulletinAction('open',id);
 }""",sid)
 field=b.locator('[data-bulletin-field="outline"]').first
 b.wait_for_timeout(2200)
 b.bring_to_front()
 field.wait_for(state='visible',timeout=12000)
 for _ in range(80):
  if field.input_value()=='test4':break
  b.wait_for_timeout(100)
 if field.input_value()!='test4': print(b.locator('[data-bulletin-owner]').inner_text()[:400],errors)
 assert field.input_value()=='test4',field.input_value()[:40]
 t=monotonic()
 save(a,5)
 for _ in range(120):
  if field.input_value()=='test5':break
  b.wait_for_timeout(100)
 if field.input_value()!='test5':print(b.evaluate('''[document.hidden,state.module,departmentRefreshBlocked(),notices.length,document.querySelector("[data-bulletin-owner]").bulletinController.remoteIdentity(),document.querySelector(".bulletin-status")?.innerText]'''))
 assert field.input_value()=='test5',field.input_value()[:40]
 print('visible editor auto refresh ms',round((monotonic()-t)*1000))
 field.fill('keep local edit')
 save(a,6)
 b.wait_for_timeout(3000)
 assert field.input_value()=='keep local edit'
 print('unsaved input preserved PASS')
 assert not errors,errors
 for browser in browsers:browser.close()
