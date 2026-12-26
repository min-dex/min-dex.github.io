"""Browser wire contract only. Intercept all requests. No real URL or key."""
import hashlib,json,sys,uuid
from pathlib import Path
from playwright.sync_api import sync_playwright
file=Path(sys.argv[1])
digest='308478e06761d7281ad09c742f99c1aa25aeee1b6df6c703983a7a4c83565d79'
assert hashlib.sha256(file.read_bytes()).hexdigest()==digest
origin='https://preview.invalid'
path=f'services/{uuid.uuid4()}/{uuid.uuid4()}/1234567890123-lab.mp4'
target='https://b69a97186296f577c292b0cfce481aea.r2.cloudflarestorage.com/mindex-contract-lab-141/'+path+'?X-Amz-Signature=fixture'
with sync_playwright() as pw:
 for engine in [pw.chromium,pw.webkit]:
  b=engine.launch()
  page=b.new_page(service_workers='block')
  sent=[]
  def route(r):
   req=r.request
   if req.url==origin+'/':
    return r.fulfill(content_type='text/html',body='<input type=file>')
   if req.url==origin+'/upload.mjs':
    return r.fulfill(content_type='text/javascript',body=Path('r2-upload.mjs').read_text())
   if req.url==origin+'/lab/r2-ticket' and req.method=='POST':
    sent.append(req.post_data_json)
    return r.fulfill(json={'url':target})
   if req.url==target:
    headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'PUT','Access-Control-Allow-Headers':'content-type,if-none-match'}
    if req.method=='OPTIONS':return r.fulfill(status=204,headers=headers)
    sent.append((req.method,req.headers.get('if-none-match'),req.headers.get('content-type'),req.headers.get('cookie'),req.headers.get('authorization')))
    return r.fulfill(status=200,headers=headers,body='')
   return r.abort()
  page.route('**/*',route)
  page.goto(origin)
  page.locator('input').set_input_files(file)
  result=page.evaluate("async path=>(await import('/upload.mjs')).putVideo(path,document.querySelector('input').files[0])",path)
  assert result['path']==path and sent==[dict(path=path,size=file.stat().st_size,type='video/mp4'),('PUT','*','video/mp4',None,None)],sent
  print(engine.name,'PASS metadata-only ticket and cross-origin file PUT (intercepted)')
  b.close()
