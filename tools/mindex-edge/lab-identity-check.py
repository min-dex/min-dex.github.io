"""Mindex-only identity preview, isolated mailbox and namespaced D1 fixtures."""
import hashlib,json,os,pathlib,secrets,shutil,signal,subprocess,sys,time,uuid
from contextlib import contextmanager
if not __debug__:raise RuntimeError("Enable runtime assertions")
os.umask(0o077)
cfg=json.loads(pathlib.Path(sys.argv[1]).read_text())
assert cfg['account_id']=='b69a97186296f577c292b0cfce481aea' and cfg['name']=='mindex-contract-lab-141'
assert len(cfg['d1_databases'])==1 and cfg['d1_databases'][0]['database_name']=='mindex-parity-clean-141'
assert cfg['d1_databases'][0]['database_id']=='72041370-ce5b-448e-89c6-5cf03c1131b8'
scope=uuid.uuid4().hex
viewer=secrets.token_hex(32)
otp=secrets.token_hex(32)
service,element=str(uuid.uuid4()),str(uuid.uuid4())
ext=pathlib.Path(sys.argv[2]).resolve()
file=pathlib.Path(sys.argv[3]).resolve()
assert file.name=='lab.mp4' and file.stat().st_size<10485760
assert subprocess.check_output(['git','-C',ext,'rev-parse','HEAD'],text=True).strip()=='df977447cbdbbd80608baeb35d829df5af2d3948'
assert not subprocess.check_output(['git','-C',ext,'status','--porcelain','--','.'])
cfg['vars']=dict(VIEWER_HASH=hashlib.sha256(viewer.encode()).hexdigest(),OTP_HASH=hashlib.sha256(otp.encode()).hexdigest(),TEST_SCOPE=scope,TEST_END=str(int(time.time()+900)*1000),SERVICE=service,ELEMENT=element)
cfg={k:cfg[k] for k in ['name','account_id','compatibility_date','compatibility_flags','d1_databases','vars']}
cfg.update(workers_dev=False,preview_urls=False)
cfg['main']='lab-identity.mjs'
cfg['r2_buckets']=[dict(binding='VIDEO',bucket_name='mindex-contract-lab-141',preview_bucket_name='mindex-contract-lab-141')]
cfg['d1_databases'].append(dict(binding='ACCESS',database_name='mindex-contract-lab-141',database_id='28ef374a-6cd0-4d5c-b4a0-85caac7531f1'))
import re
def sql(query,access=False):
 query=re.sub(r"^--.*$","",query,flags=re.M).strip()
 query=re.sub(r'\b(external_grants|external_owner|api_\w+|heads|sessions)\b','lab_'+scope+r'_\1',query)
 name=cfg['d1_databases'][int(access)]['database_name']
 subprocess.run(['./cf-mindex','d1','execute',name,'--remote','--config',str(config),'--command',query],stdout=subprocess.DEVNULL,check=True,timeout=90)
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
 for name in ['lab-identity.mjs','lab-video.mjs']:shutil.copy(name,lab/name)
 (lab/'ext').mkdir()
 for name in ['external.mjs','worker.mjs','projection.mjs','gateway.mjs','access.mjs']:shutil.copy(ext/name,lab/'ext'/name)
 (lab/'.dev.vars').write_text('LAB_KEY='+secrets.token_hex(32)+'\n')
 subprocess.run(['openssl','req','-newkey','rsa:2048','-nodes','-x509','-days','1','-subj','/CN=127.0.0.1','-keyout',lab/'key','-out',lab/'cert'],stderr=subprocess.DEVNULL,check=True)
 try:
  sql((ext/'access.sql').read_text()+"\nCREATE TABLE sessions(id INTEGER PRIMARY KEY,otp TEXT,access TEXT,refresh TEXT,access_end INTEGER,expires INTEGER)",True)
  sql("CREATE TABLE heads(kind TEXT,id TEXT,revision INTEGER);\n"+(ext/'catalog.sql').read_text()+"""
INSERT INTO api_songs VALUES('s1','Example',1,'example');
INSERT INTO heads VALUES('praise','SONG-CONT-0001-0001',1),('praise','SONG-CONT-0001-0002',1);
INSERT INTO api_versions VALUES('v1','s1','SONG-CONT-0001-0001',1,1,'{"versionId":"v1"}','example',1),('v2','s1','SONG-CONT-0001-0002',1,1,'{"versionId":"v2"}','example',0);""")
  worker=launch('./cf-mindex','dev','--config',config,'--remote','--ip','127.0.0.1','--port','18691','--inspector-port','18692','--no-show-interactive-dev-session','--no-live-reload',stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  for i in range(16):
   time.sleep(2)
   assert worker.poll() is None,'preview stopped'
   gateway=launch('node','lab-server.mjs',tmp,'--identity',stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
   origin=gateway.stdout.readline().strip()
   if origin.startswith('https://127.0.0.1:'):break
  else:raise RuntimeError('preview unavailable')
  print('Gateway and Worker ready')
  subprocess.run([sys.executable,'-Bu','lab-identity-play.py',origin,str(file)],input=json.dumps([otp,service,element,viewer]),text=True,check=True,timeout=320)
 finally:
  for child in reversed(children):
   if child.poll() is None:
    os.killpg(child.pid,signal.SIGTERM)
    child.wait(timeout=8)
  sql('DROP VIEW IF EXISTS api_current; DROP TABLE IF EXISTS api_related; DROP TABLE IF EXISTS api_versions; DROP TABLE IF EXISTS api_songs; DROP TABLE IF EXISTS heads;')
  sql('DROP TABLE IF EXISTS sessions; DROP TABLE IF EXISTS external_grants;',True)
  print('Removed test tables')
