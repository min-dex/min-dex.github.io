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
   print(engine.name,'PASS 300 slides')
