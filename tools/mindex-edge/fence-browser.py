from playwright.sync_api import sync_playwright
import sys
origin,sid=sys.argv[1:]
assert origin.startswith('http://127.0.0.1:')
with sync_playwright() as pw:
 for i,engine in enumerate([pw.chromium,pw.webkit]):
  with engine.launch() as browser:
   page=browser.new_page()
   page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
   page.add_init_script("localStorage.setItem('mindex.server.identity:'+location.origin,'a'.repeat(64))")
   page.goto(origin,wait_until='domcontentloaded')
   page.wait_for_function("typeof state!=='undefined' && !!state.client",timeout=12000)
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
   print(engine.name,'PASS device delta, paging, paired and unrelated drafts, 300 slides')
