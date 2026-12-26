"""Synthetic data only. Two separate browser engines, no shared local state."""
from playwright.sync_api import sync_playwright
import sys,re,json,statistics,math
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
  p.add_init_script("""(()=>{
    window.__edtrace=[];const old=window.fetch;
    window.fetch=async(...args)=>{
      const url=String(args[0]?.url||args[0]).split('?')[0],start=Date.now();
      const response=await old(...args);
      if(url.includes('/rest/')||url.endsWith('/events'))__edtrace.push([url.split('/').pop(),start,Date.now(),response.headers.get('server-timing')]);
      return response;
    };
  })()""")
  p.goto(origin)
  for _ in range(150):
   if p.evaluate('!!window.MINDEX_CONTENT_LIVE && typeof state!=="undefined" && !!state.client && !!departmentTabSync?.remote?.ready'):break
   p.wait_for_timeout(100)
  assert p.evaluate('state.client?.supabaseUrl===location.origin && !!departmentTabSync?.remote?.ready && !!window.MindexLabChannel'),errors
  p.locator(".app-shell").wait_for(state="visible",timeout=40000)
  p.evaluate("""()=>{
   const live=window.MINDEX_CONTENT_LIVE,receive=live.receive;
   window.notices=[];
   live.receive=m=>{window.notices.push({...m,at:Date.now()});return receive(m)};
  }""")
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
 save(a,0)
 a.wait_for_timeout(1200)
 b.evaluate("""async id=>{
  const {data}=await state.client.rpc('get_worship_service_v1',{sid:id});
  const service=normalizeWorshipService(data.service);
  if(!state.services.some(s=>s.id===id))state.services.push(service);
  await runServiceBulletinAction('open',id);
 }""",sid)
 field=b.locator('[data-bulletin-field="outline"]').first
 b.wait_for_timeout(2200)
 b.bring_to_front()
 field.wait_for(state='attached',timeout=35000)
 for _ in range(150):
  if field.input_value()=='test0':break
  b.wait_for_timeout(100)
 else:raise AssertionError([field.input_value()[:15],errors,b.evaluate('__edtrace.slice(-4)')])
 assert field.is_visible()
 field.scroll_into_view_if_needed()
 print('visible',field.bounding_box())
 times=[]
 propagation=[]
 for i in range(1,25):
  b.evaluate("""i=>{
   __edtrace.length=0;
   window.painted=new Promise((resolve,reject)=>{
    const limit=setTimeout(()=>reject(Error('refresh timeout')),14000);
    function tick(){
     const el=document.querySelector('[data-bulletin-field="outline"]');
     if(!el||el.value!=='test'+i)return requestAnimationFrame(tick);
     requestAnimationFrame(()=>{clearTimeout(limit);resolve(Date.now())})
    }
    requestAnimationFrame(tick)
   })
  }""",i)
  t=a.evaluate('(__edtrace.length=0,Date.now())')
  save(a,i)
  end=b.evaluate('painted')
  seen,requests=b.evaluate("id=>[notices.filter(m=>m.recordId===id).at(-1).at,__edtrace]",sid)
  def relative(rows):
   return [[name,start-t,finish-t,timing] for name,start,finish,timing in rows]
  print(json.dumps([i,seen-t,relative(requests),end-t,relative(a.evaluate('__edtrace'))]))
  times.append(end-t)
  propagation.append(end-seen)
 for label,samples in [('save',times),('notification',propagation)]:
  print(label,'median p95 max >1s',statistics.median(samples),sorted(samples)[math.ceil(len(samples)*.95)-1],max(samples),sum(t>1000 for t in samples))
 if sys.argv[2:] == ['--race']:
  b.evaluate("""()=>{
   const original=window.fetch;
   window.fetch=async(...args)=>{
    const res=await original(...args);
    if(!window.waiting && String(args[0]?.url||args[0]).includes('get_bulletin_editor_v1')){
     window.waiting=true;
     await new Promise(resolve=>window.releaseRead=resolve);
    }
    return res;
   };
  }""")
  save(a,25)
  for _ in range(120):
   if b.evaluate('window.waiting===true'):break
   b.wait_for_timeout(100)
  else:raise AssertionError('editor did not start refresh')
  field.fill('local uncommitted')
  field.evaluate('el=>el.blur()')
  b.evaluate('releaseRead()')
  b.wait_for_timeout(500)
  assert field.input_value()=='local uncommitted'
  b.evaluate('window.releaseRead=null')
  save(a,26)
 else:
  field.fill('local uncommitted')
  save(a,25)
 b.wait_for_timeout(3200)
 assert field.input_value()=='local uncommitted'
 assert not errors,errors
 print('PASS dirty')
 for browser in browsers:browser.close()
