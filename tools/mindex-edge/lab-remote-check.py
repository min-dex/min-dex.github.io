"""Isolated Mindex Remote preview. Only synthetic data, one run-scoped D1 row."""
import hashlib,json,os,pathlib,secrets,shutil,signal,subprocess,sys,time,uuid
from contextlib import contextmanager
from playwright.sync_api import sync_playwright
os.umask(0o077)
cfg=json.loads(pathlib.Path(sys.argv[1]).read_text())
assert cfg['account_id']=='b69a97186296f577c292b0cfce481aea' and cfg['name']=='mindex-contract-lab-141'
assert len(cfg['d1_databases'])==1 and cfg['d1_databases'][0]['database_name']=='mindex-parity-clean-141'
assert cfg['d1_databases'][0]['database_id']=='72041370-ce5b-448e-89c6-5cf03c1131b8'
scope=uuid.uuid4().hex
pin=str(1000+secrets.randbelow(9000))
cfg['vars']=dict(TEST_PIN_HASH=hashlib.sha256(pin.encode()).hexdigest(),TEST_SCOPE=scope,TEST_END=str(int(time.time()+900)*1000))
assert cfg['services']==[{'binding':'RELAY','service':'mindex-ws-contract-141'}]
cfg.pop('r2_buckets',None)
def sql(query):
 subprocess.run(['./cf-mindex','d1','execute','mindex-parity-clean-141','--remote','--config',str(config),'--command',query],stdout=subprocess.DEVNULL,check=True,timeout=90)
def launch(*cmd,**opts):
 task=subprocess.Popen(cmd,start_new_session=True,**opts)
 children.append(task)
 return task
children=[]
@contextmanager
def private_session():
 path=pathlib.Path('/private/tmp/mindex-lab-'+secrets.token_hex(3))
 path.mkdir(mode=0o700)
 try:yield path
 finally:shutil.rmtree(path)
with private_session() as tmp:
 lab=pathlib.Path(tmp)
 config=lab/'lab.jsonc'
 config.write_text(json.dumps(cfg))
 for name in ['lab.mjs','lab-remote.mjs','remote-state.mjs','lab-video.mjs','bridge.mjs','direct.mjs','operations.mjs','api.mjs']:shutil.copy(name,lab/name)
 (lab/'.dev.vars').write_text('LAB_KEY='+secrets.token_hex(32)+'\n')
 subprocess.run(['openssl','req','-newkey','rsa:2048','-nodes','-x509','-days','1','-subj','/CN=127.0.0.1','-keyout',lab/'key','-out',lab/'cert'],stderr=subprocess.DEVNULL,check=True)
 sql(pathlib.Path('lab.sql').read_text().splitlines()[-1])
 try:
  worker=launch('./cf-mindex','dev','--config',config,'--remote','--ip','127.0.0.1','--port','18691','--inspector-port','18692','--no-show-interactive-dev-session','--no-live-reload',stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  for i in range(16):
   time.sleep(2)
   assert worker.poll() is None,'preview stopped'
   gateway=launch('node','lab-server.mjs',tmp,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
   origin=gateway.stdout.readline().strip()
   if origin.startswith('https://127.0.0.1:'):break
  else:raise RuntimeError('preview unavailable')
  print('Gateway and Worker ready')
  with sync_playwright() as pw:
   for engine in (pw.chromium,pw.webkit):
    browser=engine.launch()
    page=browser.new_page(ignore_https_errors=True)
    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
    page.goto(origin)
    for _ in range(150):
     if page.evaluate("typeof state!=='undefined'&&state.client?.supabaseUrl===location.origin"):break
     page.wait_for_timeout(100)
    else:raise RuntimeError('client missing')
    print(engine.name,page.evaluate(pathlib.Path('lab-remote-browser.js').read_text(),pin))
    browser.close()
    if engine.name=='chromium':sql("DELETE FROM lab_remote WHERE scope='"+scope+"'")
 finally:
  for child in reversed(children):
   if child.poll() is None:
    os.killpg(child.pid,signal.SIGTERM)
    child.wait(timeout=8)
  sql("DELETE FROM lab_remote WHERE scope='"+scope+"'")
  print('Removed synthetic run row')
