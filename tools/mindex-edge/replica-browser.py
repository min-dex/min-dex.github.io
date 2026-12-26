from playwright.sync_api import sync_playwright
import sqlite3,sys,re
from pathlib import Path
origin,replica=sys.argv[1:]
db=sqlite3.connect(Path(replica).resolve().as_uri()+'?mode=ro',uri=True)
count=lambda kind:db.execute("select count(*) from heads where kind=?",(kind,)).fetchone()[0]
calendar=db.execute("select id from heads where kind='calendar' order by sort_key desc limit 1").fetchone()[0]
sid=db.execute("select id from heads where kind='bulletin' limit 1").fetchone()[0]
media=db.execute("select path,sha256 from media_objects where bytes between 20000 and 200000 limit 1").fetchone()

assert re.fullmatch('https://127[.]0[.]0[.]1:[0-9]+',origin)
with sync_playwright() as pw:
 for engine in (pw.chromium,pw.webkit):
  b=engine.launch()
  page=b.new_page(ignore_https_errors=True)
  page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
  auth_requests=[]
  page.on('request',lambda request:auth_requests.append(True) if '/auth/v1/' in request.url else None)
  page.on('pageerror',lambda _:print('pageerror'))
  page.goto(origin)
  for _ in range(200):
   if page.evaluate('typeof state!=="undefined" && !!state.client && !!window.MindexSingleSong'):break
   page.wait_for_timeout(100)
  assert page.evaluate('state.client.supabaseUrl===location.origin && window.MINDEX_BACKEND==="local-d1"')
  print(engine.name)
  assert page.evaluate("""async () => {
    const urls=PRAISE_BACKGROUNDS.map(bg=>presenterSlideBackgroundVideoSource({backgroundVideo:bg.url},true));
    if(new Set(urls).size!==3 || !urls.every(url=>url.startsWith('/storage/v1/object/public/mindex-worship-media/shared/backgrounds/v1/')))return false;
    for(const url of urls){
      const r=await fetch(url,{headers:{Range:'bytes=0-15'}});
      if(r.status!==206 || r.headers.get('content-type')!=='video/mp4' || !r.headers.get('content-range')?.startsWith('bytes 0-15/'))return false;
      const bytes=await r.arrayBuffer();
      if(bytes.byteLength!==16 || new TextDecoder().decode(bytes.slice(4,8))!=='ftyp')return false;
    }
    return (await fetch(urls[0],{headers:{Range:'bytes=999999999-'}})).status===416;
  }"""), 'shared background ranges'
  print('PASS shared backgrounds 3/3, 206 and 416')
  results=page.evaluate("""async ([sid,[key,digest],calendar])=>{
 const c=state.client,results={};
 if(c.supabaseUrl!==location.origin)throw Error('origin');
 const run=async (k,f)=>{try{results[k]=await f()}catch{results[k]='failed'}};
 await Promise.all([
 ...['mindex_reference_links','mindex_scriptures','mindex_worship_service_types','mindex_worship_services_list','mindex_bible_translations','mindex_sunday_calendar','mindex_worship_templates','mindex_worship_template_items'].map(t=>run(t,async()=>(await c.from(t).select('*')).data.length)),
 run('bulletins',async()=>(await c.from('mindex_bulletins').select('service_id').order('service_id').range(0,999)).data.length),
 run('books',async()=>{const {data}=await c.from('mindex_scripture_books').select('*').eq('is_active',true).order('sort_order');return data.length>0&&data.every((r,i)=>!i||data[i-1].sort_order<=r.sort_order)}),
 run('video',async()=>{const r=await c.rpc('search_offering_videos_v1',{p_query:'문들아'});return r.data.length}),
 run('department',async()=>(await c.rpc('get_department_assignee_context_v1',{calendar_id:calendar,field_name:'children_prayer'})).data.calendar.id===calendar),
 run('worship',async()=>(await c.rpc('get_worship_service_v1',{sid})).data.service.id===sid),
 run('source',async()=>(await c.rpc('get_bulletin_source_delta_v1',{service_id:sid,known:{}})).data.changed.aggregate.service.id===sid),
 run('draft',async()=>!!(await loadBulletinDraft(sid))?.revision),
 run('media',async()=>{const r=await fetch(c.storage.from('mindex-worship-media').getPublicUrl(key).data.publicUrl);return r.ok&&Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await r.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('')===digest}),
 run('praise',async()=>(await MindexSingleSong.loadActivation(c)).records.length),
 run('bible',async()=>{const t=(await c.from('mindex_bible_translations').select('id')).data[0];return (await c.from('mindex_bible_verses').select('verse').eq('book_code','GEN').eq('translation_id',t.id).eq('chapter',1)).data.length})
 ]);return results}""",[sid,media,calendar])
  print(results)
  page.locator('.app-shell').wait_for(state='visible',timeout=60000)
  for _ in range(600):
   boot=page.evaluate('[state.services.length,state.songs?.length]')
   if boot==[count('worship'),count('praise')]:break
   page.wait_for_timeout(100)
  print('boot',boot)
  assert boot==[count('worship'),count('praise')]
  assert results['bulletins']==count('bulletin') and results['praise']==count('praise')
  assert results['mindex_worship_services_list']==count('worship') and results['mindex_sunday_calendar']==count('calendar')
  assert results['bible']==31 and all(results[k] is True for k in ['books','media','source','draft','worship','department'])
  assert 'failed' not in results.values() and results['video']>0
  assert page.evaluate('''!state.config.authRequired && !state.auth.session && canUseClientData() &&
    !document.querySelector('[data-auth-form]')''')
  assert not auth_requests, 'default startup must not contact email auth'
  print('PASS session-free startup and reads')
  b.close()
