"""Mac native-path benchmark only. Never expose Wrangler or local file paths to JS."""
import hashlib, pathlib, re, statistics, subprocess, sys, tempfile, time, uuid
from playwright.sync_api import sync_playwright

compress=sys.argv[2:]==['--compress']
if len(sys.argv)>2 and not compress:raise ValueError('unknown mode')
fixture=pathlib.Path(sys.argv[1]).resolve(strict=True)
digest='308478e06761d7281ad09c742f99c1aa25aeee1b6df6c703983a7a4c83565d79'
if fixture.name!='lab.mp4' or hashlib.sha256(fixture.read_bytes()).hexdigest()!=digest:
 raise ValueError('Only the synthetic 38618184 byte lab fixture is allowed')
def run(*args):
 proc=subprocess.run(['./cf-mindex','r2','object',*args,'--remote'],capture_output=True,timeout=210)
 if proc.returncode:
  output=proc.stdout+proc.stderr
  print('CLI failure',proc.returncode,re.findall(rb'(?:code: |HTTP )([0-9]+)',output)[:3])
  raise RuntimeError('R2 command failed')

server=subprocess.Popen(['node','preview.mjs'],stdout=subprocess.PIPE,text=True)
try:
 origin=server.stdout.readline().strip()
 assert re.fullmatch('http://127[.]0[.]0[.]1:[0-9]+',origin)
 with sync_playwright() as pw,tempfile.TemporaryDirectory() as tmp:
  browser=pw.chromium.launch()
  page=browser.new_page()
  page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
  page.goto(origin)
  page.wait_for_function('typeof presenterReferenceMediaUploadPath==="function" && state.client && window.MINDEX_BACKEND==="local-d1"')
  page.evaluate("""()=>{const i=document.createElement('input');i.type='file';i.id='labFile';document.body.appendChild(i)}""")
  page.locator('#labFile').set_input_files(str(fixture))
  used=set()
  def upload(source,key):
   if source['frame']!=page.main_frame or source['frame'].url.split('#')[0].split('?')[0] not in (origin+'/',origin+'/index.html') or not re.fullmatch('services/'+sid+'/'+sid+r'/[0-9]{13}-lab[.]mp4',key) or sid in used:
    raise ValueError('invalid fixture request')
   used.add(sid)
   src=fixture
   if compress:
    src=pathlib.Path(tmp)/(sid+'.mp4')
    subprocess.run(['node','-e',"""
      const fs=require('node:fs'),s=fs.statSync(process.argv[1]);
      require('../../electron/upload-video').uploadCopy('/Applications/Mindex.app/Contents/Resources/broadcast-engine/ffmpeg',
       process.argv[1],s.size,Math.floor(s.mtimeMs)).then(data=>{
        if(!data)throw Error('compression unexpectedly skipped');
        fs.writeFileSync(process.argv[2],data,{flag:'wx'});
       });
    """,str(fixture),str(src)],check=True)
   prep=time.monotonic()-start
   print('prepared',n,src.stat().st_size,round(prep,3))
   run('put','mindex-contract-lab-141/'+key,'--file',str(src),'--content-type','video/mp4')
   return key
  page.expose_binding('uploadLabVideo',upload)
  samples=[]
  for n in range(5):
   sid=str(uuid.uuid4())
   start=time.monotonic()
   try:
    key=page.evaluate("""async id=>{
     const f=document.querySelector('#labFile').files[0];
     if(f.size!==38618184 || f.type!=='video/mp4')throw Error('fixture mismatch');
     return uploadLabVideo(presenterReferenceMediaUploadPath(id,{id},f))
    }""",sid)
   except Exception as e:
    print('failed',n,round(time.monotonic()-start,2),str(e).splitlines()[0][:90])
    continue
   elapsed=round(time.monotonic()-start,2)
   print('uploaded',n,elapsed)
   obj='mindex-contract-lab-141/'+key
   try:
    out=pathlib.Path(tmp)/str(n)
    run('get',obj,'--file',str(out))
    expected='96738dd3033e31f8f09c9ec1dd10193ee1c7ad00761b870676d87ca5c286d2a6' if compress else digest
    if hashlib.sha256(out.read_bytes()).hexdigest()!=expected:raise ValueError('readback mismatch')
    samples.append(elapsed)
    print('SHA match',n)
   finally:run('delete',obj)
  browser.close()
  if samples:print('count median p95',len(samples),statistics.median(samples),max(samples))
  assert len(samples)==5
finally:
 server.terminate()
 server.wait(timeout=10)
