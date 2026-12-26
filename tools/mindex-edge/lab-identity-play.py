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
  page.goto(origin+'/?auth=required')
  for _ in range(120):
   if page.evaluate('typeof state!=="undefined"&&!!state.client'):break
   page.wait_for_timeout(100)
  pages.append(page)
 a,b=pages
 a.evaluate("""()=>{const i=document.createElement('input');i.type='file';i.id='labFile';document.body.appendChild(i)}""")
 a.locator('#labFile').set_input_files(file)
 import json
 otp,service,element,viewer=json.load(sys.stdin)
 b.evaluate("""async ([otp,service,element])=>{
   const email='viewer@example.invalid',c=state.client;
   await requestAdminSignIn(email);
   const {data,error}=await c.auth.verifyOtp({email,token:otp,type:'email'});
   if(error||data.user?.email!==email)throw Error('viewer login');
   const headers={apikey:'mindex-local-adapter',authorization:'Bearer '+data.session.access_token,'content-type':'application/json'};
   const grant=await fetch('/lab/grant',{method:'POST',headers,body:JSON.stringify({action:'detail',subject:'admin'})});
   if(grant.status!==403)throw Error('viewer scope');
   const del=await fetch('/storage/v1/object/mindex-worship-media',{method:'DELETE',headers,body:JSON.stringify({prefixes:['services/'+service+'/'+element+'/1-lab.mp4']})});
   if(del.status!==403)throw Error('viewer media');
   await new Promise(done=>setTimeout(done,5100));
   if((await fetch('/auth/v1/user',{headers})).status!==401)throw Error('expired session');
   await c.auth.stopAutoRefresh();
 }""",[viewer,service,element])
 print('PASS viewer login, role enforcement and expiry')
 data=a.evaluate(Path('lab-identity-browser.js').read_text(),[otp,service,element])
 print('PASS SDK session, OTP replay, refresh, six external endpoints, version policy, revoke, foreign upload rejection, R2 upload')
 try:
    digest=b.evaluate("""async url=>{
     const r=await fetch(url);
     return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await r.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('')
    }""",data['url'])
    assert digest==hashlib.sha256(Path(file).read_bytes()).hexdigest()
    print('SHA match')
    for rng,expected in [('bytes=20000-21023',206),('bytes=-1024',206),('bytes=99999999-',416)]:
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
 finally:
    assert a.evaluate("async path=>!(await state.client.storage.from('mindex-worship-media').remove([path])).error",data['path'])
    assert b.evaluate("async url=>(await fetch(url)).status",data['url'])==404
 assert a.evaluate("()=>checkLogout()")
 print('PASS both engines playback/seek, R2 cleanup and logout')
