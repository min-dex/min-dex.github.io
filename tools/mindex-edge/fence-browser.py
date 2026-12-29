from playwright.sync_api import sync_playwright
from pathlib import Path
import sys
origin,sid=sys.argv[1:]
assert origin.startswith('http://127.0.0.1:')
with sync_playwright() as pw:
 for i,engine in enumerate([pw.chromium,pw.webkit]):
  with engine.launch() as browser:
   page=browser.new_page()
   page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
   page.add_init_script("localStorage.setItem('mindex.server.identity:'+location.origin,'a'.repeat(64))")
   def edge_page(route):
    response=route.fetch()
    source=response.text()
    assert 'window.MINDEX_BACKEND = "local-d1"' in source
    route.fulfill(response=response,body=source.replace('window.MINDEX_BACKEND = "local-d1"','window.MINDEX_BACKEND = "d1"'))
   page.route(origin+'/',edge_page)
   page.goto(origin,wait_until='domcontentloaded')
   page.wait_for_function("typeof state!=='undefined' && !!state.client",timeout=12000)
   assert page.evaluate("window.MINDEX_BACKEND==='d1' && Object.hasOwn(state.client,'channel')")
   page.evaluate("""async ([sid,n])=>{
    const {deviceFetch}=await import('/mindex.device-fetch.mjs');
    const {createWorshipAtomicClient}=await import('/mindex.worship-atomic-client.mjs');
    const send=deviceFetch(location.origin);
    const c=state.client;
    const client=createWorshipAtomicClient({rpc:(name,args)=>c.rpc(name,args),journal:sessionStorage});
    const {createDraftHandoff}=await import('/mindex.draft-handoff.mjs');
    const {createServerState}=await import('/mindex.server-state.mjs');
    const rpc=async(name,args)=>{const r=await c.rpc(name,args);if(r.error)throw Error(name+' '+r.error.code+' '+r.error.message);return r};
    const device=createServerState({rpc,token:'a'.repeat(64),scope:'device'});
    await device.load();
    if(!device.getItem('mindex.atomic.pending.v2:demo'))throw Error('draft missing');
    if(await device.load({incremental:true}))throw Error('unexpected changes');
    const page=await rpc('mindex_state_read_page_v1',{p_token:'a'.repeat(64),p_scope:'device',p_after:null});
    if(page.error||!page.data.rows.some(row=>row.key==='mindex.atomic.pending.v2:demo'))throw Error('page missing');
    const {readTemplate,writeTemplate}=await import('/mindex.bulletin-template-store.mjs');
    const prior=await readTemplate(c,'youth-tov');
    if((prior?.revision||0)!==n-3)throw Error('shared revision');
    await writeTemplate(c,'youth-tov',{title:'shared-'+n},n-3);
    if((await readTemplate(c,'youth-tov')).title!=='shared-'+n)throw Error('shared readback');
    const personal=await rpc('mindex_state_read_v1',{p_scope:'device',p_token:'a'.repeat(64)});
    if(personal.data.some(row=>row.key==='mindex.bulletin.template.v1:youth-tov'))throw Error('shared data in private state');
    const paired=createDraftHandoff({rpc,token:'c'.repeat(64),project:'fixture',author:crypto.randomUUID()});
    await paired.select(['service:'+sid]);
    if(n===3){
     paired.publish('service',sid,{note:'shared by choice'});
     await paired.flush();
    }
    await paired.refresh();
    if(paired.list('service',sid)[0]?.draft.note!=='shared by choice')throw Error('paired draft missing');
    const unrelated=createDraftHandoff({rpc,token:'d'.repeat(64),project:'fixture',author:'other'});
    await unrelated.select(['service:'+sid]);
    if(unrelated.list('service',sid).length)throw Error('unpaired disclosure');
    await device.load({incremental:true});
    if(device.keys().some(k=>k.startsWith('mindex.handoff.')))throw Error('mixed namespaces');
    const run=async q=>{const r=await q;if(r.error)throw Error(JSON.stringify(r.error));return r.data};
    const links=()=>c.from('mindex_reference_links');
    const create=()=>run(links().insert({title:'new',url:'https://',sort_order:1,is_active:true}).select('*').single());
    const a=await create(),b=await create();
    await run(links().upsert([{...a,title:'link'+n},{...b,title:'drop'}],{onConflict:'id'}).select('*').order('sort_order'));
    await run(links().delete().eq('id',b.id));
    const stale=await links().upsert([{...a,title:'must not commit'},b],{onConflict:'id'}).select('*');
    if(stale.error?.code!=='EDIT_CONFLICT'||(await run(links().select('*').eq('id',a.id).single())).title!=='link'+n)throw Error('stale link batch');
    if((await run(links().select('*'))).length!==n-2)throw Error('links');
    const source=()=>c.from('mindex_worship_import_sources');
    const old=await run(source().select('*').eq('id',sid).single());
    const patch=()=>run(source().update({raw_payload:{service:{leader:'leader'+n}}}).eq('id',sid).eq('updated_at',old.updated_at).select('id').maybeSingle());
    if(!(await patch())||await patch())throw Error('archive conflict');
    const types=()=>c.from('mindex_worship_service_types');
    const type=await run(types().select('*').eq('id','fixture').single());
    const change=()=>run(types().update({config:{test:n}}).eq('id','fixture').eq('config',JSON.stringify(type.config)).select('config').maybeSingle());
    if((await change())?.config.test!==n||await change())throw Error('settings conflict');
    const original=await client.read(sid);
    if(Number(original.revision)!==n)throw Error('baseline');
    const {sections,elements}=original;
    if(n===3){
     const section=crypto.randomUUID();
     sections.push({id:section,service_id:sid,title:'검증',sort_order:9});
     elements.push({id:crypto.randomUUID(),section_id:section,element_type:'plain_text',title:'추가 순서'});
    }else if(!elements.some(e=>e.title==='추가 순서'))throw Error('added element missing');
    const document={sourceText:'app',slides:Array.from({length:300},(_,i)=>({id:'slide-'+i,elementId:elements[0].id,sectionId:sections[0].id,i}))};
    await client.commit({serviceId:sid,rows:{sections,elements},metadata:{title:'app-'+n},document});
    const result=await client.read(sid);
    if(Number(result.revision)!==n+1||result.service.title!=='app-'+n||result.service.source_ref.mindexServiceDocument.slides.length!==300)throw Error('app readback');
    if(await send('https://example.invalid/rest/v1/rpc/save_worship_service_v1',{method:'POST'}).then(()=>true,e=>e.message!=='UNTRUSTED_DEVICE_ENDPOINT'))throw Error('origin guard');
   }""",[sid,3+i])
   page.context.set_offline(True)
   try:
    page.evaluate("""async ([id,revision])=>{
     window.keepDraft={content:{note:'offline-'+revision},layout:{spacing:revision}};
     let failed=false;
     try{await saveBulletinDraft(id,keepDraft,revision)}catch{failed=true}
     if(!failed||keepDraft.content.note!=='offline-'+revision)throw Error('offline draft');
    }""",[sid,i])
   finally:
    page.context.set_offline(False)
   page.evaluate("""async ([id,revision])=>{
    const saved=await saveBulletinDraft(id,keepDraft,revision);
    if(saved.revision!==revision+1||saved.content.note!==keepDraft.content.note)throw Error('retry save');
    const r=await state.client.from('mindex_bulletins').select('service_id,content,revision').eq('service_id',id).maybeSingle();
    if(r.error||r.data?.revision!==saved.revision||r.data.content.note!==keepDraft.content.note)throw Error('retry readback');
   }""",[sid,i])
   print(engine.name,'PASS offline bulletin draft and reconnect retry')
   print(engine.name,'PASS device delta, paging, paired and unrelated drafts, 300 slides')

   import faulthandler
   faulthandler.dump_traceback_later(24,exit=True)
   page.close()
   page=browser.new_page(service_workers='block')
   web='https://min-dex.github.io'
   edge='https://mindex-gateway.mindex-b69.workers.dev'
   blocked=[]
   from http.client import HTTPConnection
   def local(route,path):
    request=route.request
    conn=HTTPConnection('127.0.0.1',int(origin.rsplit(':',1)[-1]),timeout=12)
    try:
     headers={k:v for k,v in request.headers.items() if k not in ('host','connection','content-length')}
     conn.request(request.method,path,request.post_data_buffer,headers)
     resp=conn.getresponse()
     route.fulfill(status=resp.status,headers={k:v for k,v in resp.getheaders() if k.lower() not in ('connection','keep-alive','transfer-encoding')},body=resp.read())
    finally:conn.close()
   def stage(route):
    url=route.request.url
    if url==web+'/':
     return route.fulfill(path=Path('../../index.html'),content_type='text/html')
    if url.startswith(web+'/'):
     return local(route,url[len(web):])
    if url.startswith(edge+'/rest/v1/'):
     return local(route,'/edge'+url[len(edge):])
    blocked.append(url.split('/')[2])
    route.abort()
   page.route('**/*',stage)
   page.route_web_socket('**/*',lambda ws:None)
   page.goto(web+'/',wait_until='domcontentloaded')
   page.wait_for_function("typeof state!=='undefined' && !!state.client",timeout=15000)
   page.evaluate('''async id=>{
    if(window.MINDEX_BACKEND!=='d1')throw Error('backend');
    const result=await state.client.rpc('get_worship_service_v1',{sid:id});
    if(result.data?.service?.id!==id)throw Error('gateway '+result.error?.message);
   }''',sid)
   page.goto('about:blank',timeout=6000)
   faulthandler.cancel_dump_traceback_later()
   page.context.set_offline(True)
   page.wait_for_url("about:blank",timeout=6000)
   assert not any(x.endswith('.supabase.co') for x in blocked)
   print(engine.name,'PASS unmodified Pages entry and pinned gateway via isolated routes')
