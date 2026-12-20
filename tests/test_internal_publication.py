"""Synthetic publisher checks; never contacts GitHub or creates real releases."""
import hashlib, importlib.util, json, os, pathlib, plistlib, runpy, subprocess, sys, tempfile, unittest
from unittest.mock import patch
script_dir = pathlib.Path(__file__).resolve().parents[1] / 'scripts'
sys.path.insert(0, str(script_dir))
try:
 import desktop_candidate as candidate
 spec=importlib.util.spec_from_file_location('publish_internal',script_dir/'publish-internal.py')
 m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
finally:
 sys.path.pop(0)
class MacInstallerFixture(unittest.TestCase):
 def test_busy_eject_retries_using_attach_receipt_until_disk_is_gone(self):
  script=pathlib.Path(__file__).with_name('install_test_fixture.py')
  with tempfile.TemporaryDirectory(prefix='mindex-install-qa-') as folder:
   root=pathlib.Path(folder).resolve()
   (root/'fixture-only').write_text('kr.mindex.app.test')
   state=root/'state.json'
   state.write_text(json.dumps({'root':str(root)}))
   artifact=root/'Mindex-TEST.dmg'
   device='/dev/disk77'
   entities=[{'dev-entry':device},{'dev-entry':device+'s2','mount-point':str(root/'mounted')}]
   outstanding=[{'image-path':str(artifact),'system-entities':entities}]
   replies=iter([outstanding,[]])
   detach_results=iter(['Resource busy','No such file or directory'])
   detach_args=[]
   def check_output(args):
    if args[1]=='attach':
     return plistlib.dumps({'system-entities':entities})
    self.assertEqual(args,['hdiutil','info','-plist'])
    return plistlib.dumps({'images':next(replies)})
   def run(args,**kwargs):
    if args[0]=='ditto':
     binary=pathlib.Path(args[-1])/'Contents/MacOS/Mindex'
     binary.parent.mkdir(parents=True)
     binary.touch()
     return subprocess.CompletedProcess(args,0)
    detach_args.append(args)
    return subprocess.CompletedProcess(args,1,'',next(detach_results))
   with patch.object(sys,'argv',[str(script),str(artifact),str(state),'internal']),patch.object(sys,'platform','darwin'),patch('subprocess.check_output',side_effect=check_output),patch('subprocess.run',side_effect=run),patch('time.sleep'):
    runpy.run_path(str(script))
   self.assertEqual(detach_args,[['hdiutil','detach',device]]*2)
   self.assertTrue(pathlib.Path(json.loads(state.read_text())['exe']).is_file())

class Publication(unittest.TestCase):
 def run_case(self, gate='success', current='a'*40, missing=False, reused='', tamper=None, policy_version='1.0.0'):
  calls=[];sha='a'*40
  with tempfile.TemporaryDirectory() as d:
   root=pathlib.Path(d);(root/'release-artifacts').mkdir()
   (root/'package.json').write_text('{"version":"1.0.0"}')
   (root/'internal-release.json').write_text(json.dumps({'version':policy_version,'delivery':'church-internal','publish':True}))
   for target in ['mac-arm64.dmg','win-x64.exe']:
    if not missing:(root/'release-artifacts'/('Mindex-1.0.0-'+target)).write_bytes(b'x'*1000001)
   folder = root/'release-artifacts'
   if not missing:
    if tamper in ('delta','changed delta'):
     patch_file=folder/'Mindex-1.0.0-win-x64.exe.from-0.9.0.delta'
     patch_file.write_bytes(b'proof')
    for target in candidate.TARGETS:
     receipt = candidate.installer_receipt(folder,'1.0.0',target,sha,reused or '3')
     if tamper == 'wrong run' and target == 'win-x64':
      receipt['runId'] = '2'
     if tamper == 'wrong SHA' and target == 'mac-arm64':
      receipt['sourceCommit'] = 'b'*40
     candidate.receipt_path(folder,target).write_text(json.dumps(receipt))
    if tamper == 'same size':
     (folder/'Mindex-1.0.0-win-x64.exe').write_bytes(b'y'*1000001)
    if tamper in ('no Mac proof','no Windows proof'):
     candidate.receipt_path(folder,'mac-arm64' if tamper=='no Mac proof' else 'win-x64').unlink()
    if tamper == 'extra Intel':
     (folder/'Mindex-1.0.0-mac-x64.dmg').write_bytes(b'unexpected')
   if tamper=='changed delta':patch_file.write_bytes(b'other')
   def gh(*args):
    calls.append(args)
    if args[0]=='api':
     if 'actions/runs' in args[1]:return json.dumps({'workflow_runs':[{'id':1,'name':'Cloud web checks','head_branch':'main','head_sha':sha,'conclusion':gate}]})
     if 'releases/tags' in args[1]:raise RuntimeError('Draft tag lookup returns 404')
     if args[1].endswith('/releases/42'):return json.dumps({'draft':True,'target_commitish':sha,'assets':[{'name':p.name,'size':p.stat().st_size,'digest':'sha256:'+hashlib.sha256(p.read_bytes()).hexdigest()} for p in (root/'release-artifacts').glob('*')]})
     return json.dumps({'object':{'sha':current}})
    if args[:2]==('release','view'):return json.dumps({'databaseId':42,'isDraft':True,'assets':[{'name':p.name,'size':p.stat().st_size} for p in (root/'release-artifacts').glob('*')]})
    return ''
   old=pathlib.Path.cwd()
   try:
    os.chdir(root)
    with patch.dict(os.environ,{'GITHUB_SHA':sha,'GITHUB_REPOSITORY':'min-dex/min-dex.github.io','GITHUB_REF':'refs/heads/main',
                               'GITHUB_RUN_ID':'3','MINDEX_VERIFIED_NATIVE_RUN':reused}),patch.object(m,'gh',gh),patch.object(m,'ui_build',return_value={'sourceCommit':sha}),patch.object(m.subprocess,'run',return_value=type('R',(),{'returncode':1})()):
     try:m.main();error=None
     except Exception as e:error=e
   finally:os.chdir(old)
  return calls,error
 def test_delta_is_bound_to_verified_installer_receipt(self):
  calls,error=self.run_case(tamper='delta')
  self.assertIsNone(error)
  upload=next(args for args in calls if args[:2]==('release','upload'))
  self.assertTrue(any(name.endswith('.exe.from-0.9.0.delta') for name in upload))
  calls,error=self.run_case(tamper='changed delta')
  self.assertIsInstance(error,ValueError)
  self.assertFalse(any(args[:2]==('release','create') for args in calls))

 def test_verified_release_keeps_draft_until_all_assets_verified(self):
  calls,error=self.run_case();self.assertIsNone(error)
  steps=[x[1] for x in calls if x[0]=='release'];self.assertEqual(steps,['create','upload','view','edit'])
  self.assertIn('--draft',next(x for x in calls if x[:2]==('release','create')))
 def test_failed_or_changed_source_and_missing_assets_never_publish(self):
  for values in [{'gate':'failure'},{'current':'b'*40},{'missing':True}]:
   calls,error=self.run_case(**values);self.assertIsNotNone(error)
   self.assertFalse(any(x[:2]==('release','create') for x in calls))
 def test_reused_candidate_must_match_tested_hashes_and_receipts(self):
  calls,error=self.run_case(reused='9');self.assertIsNone(error)
  self.assertTrue(any(x[:2]==('release','edit') for x in calls))
  for tamper in ('same size','wrong run','wrong SHA','no Mac proof','no Windows proof','extra Intel'):
   with self.subTest(tamper=tamper):
    calls,error=self.run_case(reused='9',tamper=tamper)
    self.assertIsNotNone(error)
    self.assertFalse(any(x[:2]==('release','create') for x in calls))
 def test_mismatched_release_policy_fails_before_contacting_github(self):
  calls,error=self.run_case(policy_version='0.9.0')
  self.assertRegex(str(error), "package.json='1.0.0', internal-release.json='0.9.0'")
  self.assertEqual(calls,[])
 def test_existing_release_can_only_be_preserved_for_maintenance(self):
  repo='min-dex/min-dex.github.io'
  source='a'*40
  candidate='b'*40
  release={'tagName':'church-v1.2.10','targetCommitish':source,'isDraft':False,'isPrerelease':False}
  comparison={'status':'ahead','merge_base_commit':{'sha':source}}
  for path,allowed in [('tests/verify_published_upgrade.py',True),('scripts/desktop_candidate.py',True),
                       ('.github/workflows/desktop-release.yml',True),('electron/main.cjs',False),
                       ('package.json',False),('app.js',False)]:
   replies=[json.dumps(release),json.dumps(comparison)]
   with self.subTest(path=path),patch.object(m,'gh',side_effect=replies) as gh,patch.object(m.subprocess,'run') as git,patch.object(m.subprocess,'check_output',return_value=path+chr(0)):
    if allowed:
     m.preserve_existing_release(repo,'church-v1.2.10',candidate)
    else:
     with self.assertRaisesRegex(RuntimeError,'require a new version'):
      m.preserve_existing_release(repo,'church-v1.2.10',candidate)
    gh.assert_called_with('api',f'repos/{repo}/compare/{source}...{candidate}?per_page=1')
    git.assert_called_once_with(['git','fetch','--no-tags','origin',source],check=True)
  divergent={'status':'diverged','merge_base_commit':{'sha':candidate}}
  with patch.object(m,'gh',side_effect=[json.dumps(release),json.dumps(divergent)]),patch.object(m.subprocess,'run') as git:
   with self.assertRaisesRegex(RuntimeError,'outside the candidate history'):
    m.preserve_existing_release(repo,'church-v1.2.10',candidate)
   git.assert_not_called()

class PublishedUpgradeIdentity(unittest.TestCase):
 def test_download_timeout_retries_but_invalid_installers_still_fail(self):
  import io, verify_published_upgrade as upgrade
  payload=b'verified fixture'
  record={'bytes':len(payload),'sha256':hashlib.sha256(payload).hexdigest()}
  class Interrupted(io.BytesIO):
   def read(self, amount):
    if self.tell(): raise TimeoutError('network interruption')
    return super().read(4)
  with tempfile.TemporaryDirectory() as folder:
   installer=pathlib.Path(folder)/'fixture.exe'
   fetch=lambda: upgrade.download_installer('https://example.invalid/fixture.exe',installer,record)
   with patch.object(upgrade.urllib.request,'urlopen',side_effect=[Interrupted(payload),io.BytesIO(payload)]) as open_url,patch.object(upgrade.time,'sleep'):
    upgrade.retry_download(fetch)
    self.assertEqual(open_url.call_count,2)
    self.assertEqual(installer.read_bytes(),payload)
   with patch.object(upgrade.urllib.request,'urlopen',return_value=io.BytesIO(b'x'*len(payload))) as open_url:
    with self.assertRaisesRegex(RuntimeError,'integrity mismatch'):upgrade.retry_download(fetch)
    self.assertEqual(open_url.call_count,1)
 def test_source_target_size_and_hash_are_required_before_install(self):
  from verify_published_upgrade import SOURCES, asset_record
  row={'file':'Mindex-1.0.0-win-x64.exe','id':1,'bytes':100,'sha256':'a'*64}
  receipt={'version':'1.0.0','channel':'internal','sourceCommit':SOURCES['1.0.0'],'assets':[row]}
  self.assertEqual(asset_record(receipt,'1.0.0','win-x64'),row)
  for change in [{'sourceCommit':'b'*40},{'channel':'release'},{'assets':[row,row]},{'assets':[{**row,'sha256':'bad'}]},{'assets':[{**row,'bytes':-1}]}]:
   with self.assertRaises(ValueError):asset_record({**receipt,**change},'1.0.0','win-x64')
  with self.assertRaises(ValueError):asset_record(receipt,'1.0.0','mac-arm64')
 def test_required_published_upgrade_fixture_records_are_complete(self):
  import verify_published_upgrade as upgrade
  fixtures=json.loads(upgrade.PUBLISHED_FIXTURES.read_text())
  self.assertEqual(fixtures.keys(),upgrade.PUBLISHED_SOURCES.keys())
  self.assertEqual(candidate.TARGETS, ('mac-arm64','win-x64'))
  for version,receipt in fixtures.items():
   targets = list(candidate.TARGETS)
   if tuple(map(int,version.split('.'))) < (1,3,1):
    targets.append('mac-x64')
   self.assertEqual(len(receipt['assets']),len(targets),version)
   self.assertEqual(len({asset['id'] for asset in receipt['assets']}),len(targets),version)
   for target in targets:
    self.assertGreater(upgrade.asset_record(receipt,version,target)['bytes'],1000000)

 def test_rejected_token_retries_the_same_public_asset_without_credentials(self):
  import io, verify_published_upgrade as upgrade
  request=upgrade.api_request('/assets/1?download=1','fixture','application/octet-stream')
  rejected=upgrade.urllib.error.HTTPError(request.full_url,401,'Unauthorized',{},io.BytesIO())
  with patch.object(upgrade.urllib.request,'urlopen',side_effect=[rejected,io.BytesIO(b'fixture')]) as read:
   self.assertEqual(upgrade.open_release(request,60).read(),b'fixture')
  public=read.call_args.args[0]
  self.assertFalse(public.has_header('Authorization'))
  self.assertEqual(public.full_url,request.full_url+'&public=1')
  self.assertEqual(public.get_header('Accept'),'application/octet-stream')

 def test_all_baselines_verified_with_bounded_cache(self):
  import verify_published_upgrade as upgrade
  versions=list(upgrade.PUBLISHED_SOURCES)
  self.assertEqual(upgrade.CACHED_VERSIONS,set(versions[-4:]))
  with tempfile.TemporaryDirectory() as folder:
   root=pathlib.Path(folder);cache=root/'cache'
   def download(dest,record,version,token):
    dest.write_text(version)
   with patch.dict(os.environ,{'MINDEX_PUBLISHED_CACHE':str(cache)}),patch.object(upgrade,'download_published_installer',side_effect=download) as fetch:
    for run in range(2):
     for v in versions:
      row={'file':v+'.exe','bytes':len(v),'sha256':hashlib.sha256(v.encode()).hexdigest()}
      dest=root/(str(run)+'-'+v)
      upgrade.obtain_published_installer(dest,row,v,'',cache=v in upgrade.CACHED_VERSIONS)
      self.assertEqual(dest.read_text(),v)
     self.assertEqual(len(list(cache.iterdir())),4)
    self.assertEqual(fetch.call_count,2*len(versions)-4)
    with patch.object(upgrade,'download_published_installer',side_effect=RuntimeError('failed')):
     with self.assertRaisesRegex(RuntimeError,'failed'):
      upgrade.obtain_published_installer(root/'failed',row,versions[0],'',cache=False)

 def test_upgrade_matrix_exact_partition_and_proofs(self):
  import verify_published_upgrade as upgrade
  sha='a'*40
  with tempfile.TemporaryDirectory() as folder:
   root=pathlib.Path(folder)
   for target,count in candidate.UPGRADE_SHARDS.items():
    parts=upgrade.partition(target)
    self.assertEqual(len(parts),count+1)
    self.assertEqual(parts['latest'],[list(upgrade.PUBLISHED_SOURCES)[-1]])
    self.assertCountEqual([v for values in parts.values() for v in values],upgrade.PUBLISHED_SOURCES.keys())
    sizes=[len(v) for k,v in parts.items() if k!='latest']
    self.assertLessEqual(max(sizes)-min(sizes),1)
    for part,versions in parts.items():
     directory=root/f"published-upgrade-{target.split('-')[0]}-{part}"
     directory.mkdir()
     receipt=dict(target=target,part=part,sha=sha,version='2.0.0',run='7',sha256='b'*64,completed=versions)
     path=directory/'coverage.json'
     path.write_text(json.dumps(receipt))
     for v in versions:
      proof=directory/(v+'-proof.json')
      proof.write_text('{"fixture":true}')
   check=lambda:upgrade.validate_receipts(root,sha,'7','2.0.0')
   check()
   for change in [{'completed':[]},{'completed':versions+versions},{'sha256':'c'*64},
                  {'sha':'d'*40},{'target':'other'},{'run':'8'},{'version':'1.0.0'}]:
    path.write_text(json.dumps({**receipt,**change}))
    with self.assertRaises(ValueError):check()
   path.write_text(json.dumps(receipt))
   proof.unlink()
   with self.assertRaises(ValueError):check()
   path.unlink()
   with self.assertRaises(FileNotFoundError):check()

 def test_published_installer_cache_is_reused_only_after_integrity_checks(self):
  import verify_published_upgrade as upgrade
  payload=b'published fixture';row={'file':'Mindex-1.0.0-win-x64.exe','id':1,'bytes':len(payload),'sha256':hashlib.sha256(payload).hexdigest()}
  downloads=[]
  def download(installer,record,version,token):
   downloads.append(version);installer.write_bytes(payload)
  with tempfile.TemporaryDirectory() as folder:
   root=pathlib.Path(folder);cache=root/'cache';cached=cache/(row['sha256']+'-'+row['file'])
   with patch.dict(os.environ,{'MINDEX_PUBLISHED_CACHE':str(cache)}),patch.object(upgrade,'download_published_installer',download):
    upgrade.obtain_published_installer(root/'first.exe',row,'1.0.0','')
    self.assertEqual(cached.read_bytes(),payload)
    upgrade.obtain_published_installer(root/'second.exe',row,'1.0.0','')
    self.assertEqual((root/'second.exe').read_bytes(),payload);self.assertEqual(downloads,['1.0.0'])
    cached.write_bytes(b'damaged fixture!!')
    upgrade.obtain_published_installer(root/'third.exe',row,'1.0.0','')
    self.assertEqual(downloads,['1.0.0','1.0.0']);self.assertEqual(cached.read_bytes(),payload)
   with patch.dict(os.environ,{'MINDEX_PUBLISHED_CACHE':''}),patch.object(upgrade,'download_published_installer',download):
    upgrade.obtain_published_installer(root/'fourth.exe',row,'1.0.0','')
    self.assertEqual(len(downloads),3)

 def test_readonly_installer_cache_links_and_copy_fallback(self):
  import verify_published_upgrade as upgrade
  data=b'verified installer'
  row={'file':'Mindex-1.0.0-win-x64.exe','bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()}
  with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ,{'MINDEX_PUBLISHED_CACHE':folder}):
   root=pathlib.Path(folder)
   cached=root/(row['sha256']+'-'+row['file'])
   first,second,third=(root/name for name in ('first','second','third'))
   with patch.object(upgrade,'download_published_installer',side_effect=lambda dest,*_:dest.write_bytes(data)) as download:
    with patch.object(upgrade.shutil,'copyfile',side_effect=AssertionError('unnecessary copy')):
     upgrade.obtain_published_installer(first,row,'1.0.0','')
     self.assertTrue(first.samefile(cached))
     first.unlink()
     with patch.object(upgrade,'file_matches',wraps=upgrade.file_matches) as verify:
      upgrade.obtain_published_installer(second,row,'1.0.0','')
      verify.assert_called_once_with(second,row)
     self.assertTrue(second.samefile(cached))
     second.unlink()
    with patch.object(upgrade.os,'link',side_effect=OSError('cross-device')):
     upgrade.obtain_published_installer(third,row,'1.0.0','')
     self.assertEqual(third.read_bytes(),data)
     self.assertFalse(third.samefile(cached))
     third.unlink()
     with patch.object(upgrade.shutil,'copyfile',side_effect=lambda src,dst:dst.write_bytes(b'x'*len(data))):
      with self.assertRaisesRegex(RuntimeError,'integrity mismatch'):
       upgrade.obtain_published_installer(third,row,'1.0.0','')
     third.unlink()
     cached.unlink()
     upgrade.obtain_published_installer(third,row,'1.0.0','')
     self.assertEqual(cached.read_bytes(),data)
     self.assertFalse(third.samefile(cached))
    self.assertEqual(download.call_count,2)
    self.assertFalse(list(root.glob('*.partial')))

 def test_failed_old_install_acceptance_stops_before_candidate_install(self):
  import io, types, verify_published_upgrade as upgrade
  with tempfile.TemporaryDirectory() as folder:
   root=pathlib.Path(folder);candidate=root/'Mindex-1.0.0-win-x64.exe';candidate.write_bytes(b'candidate')
   payload=b'published fixture';row={'file':'Mindex-1.0.0-win-x64.exe','id':1,'bytes':len(payload),'sha256':hashlib.sha256(payload).hexdigest()}
   receipt={'version':'1.0.0','channel':'internal','sourceCommit':upgrade.SOURCES['1.0.0'],'assets':[row]}
   calls=[]
   def run(args,**kwargs):
    self.assertNotIn('MINDEX_QA_GITHUB_TOKEN',os.environ)
    calls.append(args)
    if args[1]=='tests/install_test_fixture.py':pathlib.Path(args[3]).write_text(json.dumps({'exe':'synthetic.exe'}))
    else:raise RuntimeError('synthetic seed failure')
   def read(url,**kwargs):
    self.assertNotIn('Authorization',url.headers)
    self.assertEqual(url.unredirected_hdrs.get('Authorization'),'Bearer fixture')
    self.assertIn('/assets/1?download=1&mindexVerify=',url.full_url)
    self.assertEqual(url.get_header('Accept'),'application/octet-stream')
    return io.BytesIO(payload)
   manifest=root/'manifest.json'
   manifest.write_text(json.dumps({'1.0.0':receipt}))
   with patch.dict(os.environ,{'GITHUB_ACTIONS':'true','RUNNER_TEMP':folder,'MINDEX_QA_GITHUB_TOKEN':'fixture'}),patch.object(upgrade,'PUBLISHED_FIXTURES',manifest),patch.object(upgrade,'PUBLISHED_SOURCES',{'1.0.0':upgrade.SOURCES['1.0.0']}),patch.object(upgrade.sys,'platform','win32'),patch.object(upgrade.tempfile,'gettempdir',return_value=folder),patch.object(upgrade.sys,'argv',['verify',str(candidate),'win-x64','b'*40,'1.0.0']),patch.object(upgrade.urllib.request,'urlopen',read),patch.object(upgrade.shutil,'disk_usage',return_value=types.SimpleNamespace(free=100*1024**3)),patch.object(upgrade.subprocess,'run',run):
    with self.assertRaisesRegex(RuntimeError,'synthetic seed failure'):upgrade.main()
   self.assertEqual(len(calls),2)
   self.assertFalse(any(str(candidate) in args for args in calls))

class CiCleanup(unittest.TestCase):
 def test_windows_upgrade_requires_the_runner_temporary_root(self):
  import verify_published_upgrade as upgrade
  with tempfile.TemporaryDirectory() as runner, tempfile.TemporaryDirectory() as other:
   with patch.object(upgrade.sys,'platform','win32'),patch.dict(os.environ,{'RUNNER_TEMP':runner}),patch.object(upgrade.tempfile,'gettempdir',return_value=runner):
    self.assertEqual(upgrade.upgrade_temp_root(),pathlib.Path(runner).resolve())
   with patch.object(upgrade.sys,'platform','win32'),patch.dict(os.environ,{'RUNNER_TEMP':runner}),patch.object(upgrade.tempfile,'gettempdir',return_value=other):
    with self.assertRaisesRegex(RuntimeError,'TEMP/TMP'):upgrade.upgrade_temp_root()

 def test_cleanup_retries_only_windows_sharing_locks(self):
  import cleanup_desktop_ci as clean
  locked=PermissionError('still closing');locked.winerror=32
  with patch.object(clean.shutil,'rmtree',side_effect=[locked,None]) as remove, patch.object(clean.time,'sleep') as sleep:
   clean.remove_completed_tree('validated-fixture');self.assertEqual(remove.call_count,2);sleep.assert_called_once_with(1)
  with patch.object(clean.shutil,'rmtree',side_effect=PermissionError('denied')), patch.object(clean.time,'sleep') as sleep:
   with self.assertRaises(PermissionError):clean.remove_completed_tree('validated-fixture')
   sleep.assert_not_called()
  with patch.object(clean.shutil,'rmtree',side_effect=locked) as remove, patch.object(clean.time,'sleep'):
   with self.assertRaises(PermissionError):clean.remove_completed_tree('validated-fixture')
   self.assertEqual(remove.call_count,21)

 def test_internal_cleanup_retains_installers_and_signed_receipts(self):
  import cleanup_desktop_ci as clean
  import uuid
  token=uuid.uuid4().hex
  with tempfile.TemporaryDirectory() as project, tempfile.TemporaryDirectory() as runner, tempfile.TemporaryDirectory(prefix='mindex-install-qa-') as install:
   root=pathlib.Path(project);temp=pathlib.Path(runner)
   profile=pathlib.Path(tempfile.gettempdir())/('mindex-isolated-upgrade-'+token)
   profile.mkdir()
   try:
    (profile/'fixture-only.json').write_text(json.dumps({'token':token,'appId':'kr.mindex.app.test'}))
    (pathlib.Path(install)/'fixture-only').write_text('kr.mindex.app.test')
    (temp/'internal-install.json').write_text(json.dumps({'root':install}))
    (temp/'internal-proof.json').write_text(json.dumps({'token':token,'profile':str(profile/'data')}))
    output=root/'dist/internal';output.mkdir(parents=True)
    for name in ('win-unpacked','mac-arm64','mac'):(output/name).mkdir()
    for name in ('Mindex-1.0.2.exe','Mindex-1.0.2.dmg','encoder-mac-arm64.json'):(output/name).write_text('keep')
    with patch.dict(os.environ,{'GITHUB_ACTIONS':'true'}):clean.cleanup(root,temp,'internal')
    self.assertFalse((output/'win-unpacked').exists());self.assertFalse((output/'mac').exists());self.assertFalse((output/'mac-arm64').exists())
    for name in ('Mindex-1.0.2.exe','Mindex-1.0.2.dmg','encoder-mac-arm64.json'):self.assertEqual((output/name).read_text(),'keep')
    self.assertTrue((temp/'internal-proof.json').exists())
   finally:
    if profile.exists():
     import shutil;shutil.rmtree(profile)

 def test_only_owned_completed_fixtures_removed_and_receipts_kept(self):
  import cleanup_desktop_ci as clean
  with tempfile.TemporaryDirectory() as project, tempfile.TemporaryDirectory() as runner, tempfile.TemporaryDirectory(prefix='mindex-install-qa-') as install:
   root=pathlib.Path(project);temp=pathlib.Path(runner);token='a'*32
   profile=pathlib.Path(tempfile.gettempdir())/('mindex-isolated-upgrade-'+token)
   self.assertFalse(profile.exists());profile.mkdir()
   try:
    (profile/'fixture-only.json').write_text(json.dumps({'token':token,'appId':'kr.mindex.app.test'}))
    (pathlib.Path(install)/'fixture-only').write_text('kr.mindex.app.test')
    (temp/'install-fixture.json').write_text(json.dumps({'root':install}))
    (temp/'upgrade-proof.json').write_text(json.dumps({'token':token,'profile':str(profile/'설정'),'label':'한글 예배 검증'},ensure_ascii=False),encoding='utf-8')
    (root/'dist/test').mkdir(parents=True);(root/'dist/internal').mkdir();(root/'dist/internal/keep.dmg').write_text('keep')
    with patch.dict(os.environ,{'GITHUB_ACTIONS':'false'}):
     with self.assertRaises(RuntimeError):clean.cleanup(root,temp,'test')
    with patch.dict(os.environ,{'GITHUB_ACTIONS':'true'}):
     (pathlib.Path(install)/'fixture-only').write_text('wrong')
     with self.assertRaises(AssertionError):clean.cleanup(root,temp,'test')
     self.assertTrue(profile.exists());self.assertTrue((root/'dist/test').exists())
     (pathlib.Path(install)/'fixture-only').write_text('kr.mindex.app.test')
     read=pathlib.Path.read_text
     # Emulate the Windows legacy default; the helper must explicitly use UTF-8.
     with patch.object(pathlib.Path,'read_text',lambda file,encoding=None,errors=None:read(file,encoding=encoding or 'cp1252',errors=errors)):
      clean.cleanup(root,temp,'test')
    self.assertFalse(profile.exists());self.assertFalse((root/'dist/test').exists())
    self.assertTrue((temp/'upgrade-proof.json').exists());self.assertTrue((root/'dist/internal/keep.dmg').exists())
   finally:
    if profile.exists():
     import shutil;shutil.rmtree(profile)

if __name__=='__main__':unittest.main()
