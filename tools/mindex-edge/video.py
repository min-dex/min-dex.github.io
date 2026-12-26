from playwright.sync_api import sync_playwright
from pathlib import Path
import sys,re,time,hashlib
origin,file=sys.argv[1:3]
assert re.fullmatch('https://127[.]0[.]0[.]1:[0-9]+',origin)
with sync_playwright() as pw:
 pages=[]
 for engine in (pw.chromium,pw.webkit):
  page=engine.launch().new_page(ignore_https_errors=True)
  page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
  page.on('response',lambda r:print(r.request.method,r.status,r.headers.get('content-range')) if '.mp4' in r.url else None)
  page.goto(origin)
  for _ in range(120):
   if page.evaluate('typeof state!=="undefined"&&!!state.client'):break
   page.wait_for_timeout(100)
  pages.append(page)
 a,b=pages
 a.evaluate("""()=>{const i=document.createElement('input');i.type='file';i.id='labFile';document.body.appendChild(i)}""")
 a.locator('#labFile').set_input_files(file)
 verified=False
 for attempt in range(int(sys.argv[3]) if len(sys.argv)>3 else 1):
  try:
   t=time.monotonic()
   data=a.evaluate("""async ()=>{
   const f=document.querySelector('#labFile').files[0],id=crypto.randomUUID();
   const path=presenterReferenceMediaUploadPath(id,{id},f);
   const bucket=state.client.storage.from('mindex-worship-media');
   const {error}=await bucket.upload(path,f,{contentType:f.type,upsert:false});
   if(error)throw Error(error.message);
   return {path,url:bucket.getPublicUrl(path).data.publicUrl}
   }""")
   print('uploaded',Path(file).stat().st_size,round(time.monotonic()-t,2))
   try:
    if verified:continue
    digest=b.evaluate("""async url=>{
     const r=await fetch(url);
     return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await r.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('')
    }""",data['url'])
    assert digest==hashlib.sha256(Path(file).read_bytes()).hexdigest()
    print('SHA match')
    for rng,expected in [('bytes=20000000-20001023',206),('bytes=-1024',206),('bytes=99999999-',416)]:
     assert b.evaluate("async ([url,range])=>(await fetch(url,{headers:{Range:range}})).status",[data['url'],rng])==expected
    for page in (b,a):
     print(page.evaluate("""async url=>{
      const v=document.createElement('video');v.muted=true;v.playsInline=true;v.controls=true;
      v.style.cssText='position:fixed;inset:0;width:640px;z-index:99999';document.body.appendChild(v);v.src=url;
      const wait=()=>new Promise((ok,bad)=>{const to=setTimeout(()=>bad(Error('frame timeout')),12000);v.requestVideoFrameCallback((_,m)=>{clearTimeout(to);ok(m.mediaTime)})});
      await v.play();const first=await wait();v.currentTime=28;
      await new Promise(ok=>v.addEventListener('seeked',ok,{once:true}));const after=await wait(),next=await wait();
      v.pause();if(first>=2||after<27.8||next<=after)throw Error('playback mismatch');
      return [v.videoWidth,v.videoHeight,v.duration,first,after,next]
     }""",data['url']))
    verified=True
   finally:
    assert a.evaluate("async path=>!(await state.client.storage.from('mindex-worship-media').remove([path])).error",data['path'])
  except Exception as exc:
   print("failed",attempt,round(time.monotonic()-t,2),type(exc).__name__)
   if len(sys.argv)==3: raise
 assert verified,'no validated upload'
