"""Synthetic data only. Two separate browser engines, no shared local state."""
from playwright.sync_api import sync_playwright
from statistics import median
import sys,re
origin=sys.argv[1]
assert re.fullmatch(r'https://127\.0\.0\.1:\d+',origin)
samples={'poll':[],'socket':[]}
with sync_playwright() as pw:
 browsers=[pw.chromium.launch(),pw.webkit.launch()]
 pages=[]
 errors=[]
 for mode in ("socket","poll","poll","socket"):
  pages=[]
  for b in browsers:
   p=b.new_page(ignore_https_errors=True)
   pages.append(p)
   p.on('pageerror',lambda e:errors.append(str(e)[:100]))
   p.on('response',lambda r:print('HTTP',r.status,r.url.split('?')[0].split('/')[-1][:48]) if r.status>=400 else None)
   p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
   p.goto(origin+'/?transport='+mode)
   for _ in range(150):
    if p.evaluate('!!window.MINDEX_CONTENT_LIVE && typeof state!=="undefined" && !!state.client && !!departmentTabSync?.remote?.ready'):break
    p.wait_for_timeout(100)
   assert p.evaluate('state.client?.supabaseUrl===location.origin && !!departmentTabSync?.remote?.ready && !!window.MindexLabChannel'),errors
   p.evaluate("""()=>{
    const live=window.MINDEX_CONTENT_LIVE,receive=live.receive;
    window.notices=[];
    live.receive=m=>{window.notices.push({...m,stamp:Date.now()});return receive(m)};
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
  def receive(page,n):
   for _ in range(500):
    if page.evaluate("id=>notices.filter(m=>m.kind==='bulletin'&&m.recordId===id).length",sid)>=n:break
    page.wait_for_timeout(12)
   else:raise Exception('missing notice')
   return page.evaluate('id=>loadBulletinDraft(id)',sid)
  for i in range(6):
   src,dst=(a,b) if i%2==0 else (b,a)
   t=src.evaluate('Date.now()')
   save(src,i)
   row=receive(dst,i//2+1)
   assert row['revision']==i+1 and row['content']['fields']['outline']=='test'+str(i)
   notice,done=dst.evaluate("id=>[notices.filter(m=>m.recordId===id).at(-1).stamp,Date.now()]",sid)
   samples[mode].append((notice-t,done-t))
   print(mode,notice-t,done-t)
  if mode=='socket':
   b.evaluate('departmentTabSync.remote.disconnectForTest()')
   save(a,6)
   assert receive(b,4)['revision']==7
   print('resumed')
  for p in pages:p.close()
 assert not errors,errors
 for b in browsers:b.close()

for mode,rows in samples.items():
 for name,values in zip(('notice','reload'),zip(*rows)):
  print(mode,name,'n',len(values),'median',median(values),'max',max(values),'over 1s',sum(v>1000 for v in values))
