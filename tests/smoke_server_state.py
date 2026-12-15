"""Headless server-state persistence/recovery; fixture HTTP only, no live writes."""
import json
import os
from pathlib import Path
os.environ["MINDEX_SMOKE_OFFLINE"] = "1"
from urllib.parse import urlsplit
from smoke_app import launch_chromium, start_local_app_server, sync_playwright

INIT = """async (legacyProject) => {
 const client={rpc:async(name,args)=>{
  if(name==='mindex_state_write_v1' && args.p_key==='mindex.worship.edit-sync.v1' && window.syncFixtureDelay)
   await new Promise(resolve=>setTimeout(resolve,window.syncFixtureDelay));
  const response=await fetch('/state-fixture/'+name,{method:'POST',body:JSON.stringify(args)});
  const result=await response.json();if(result.error)return {error:Error(result.error)};return result;
 }};
 await window.MINDEX_SERVER_STORAGE.initialize(client,'fixture',{legacyProject});
 return window.MINDEX_SERVER_STORAGE.ready;
}"""

def main():
    server,url=start_local_app_server()
    origin=urlsplit(url).netloc
    try:
        with sync_playwright() as p:
            for engine in ('chromium','webkit'):
                browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
                db={};control={'offline':False,'hold':False,'timeoutKey':None};held=[];requests=[];deltas=[]
                def route_request(route):
                    request=route.request
                    if '/state-fixture/' in request.url:
                        if control['hold'] and request.url.endswith('mindex_state_write_v1'):
                            held.append(route);return
                        args=json.loads(request.post_data)
                        if request.url.endswith('mindex_state_write_v1'):requests.append(args)
                        owner='shared' if args['p_scope']=='shared' else args['p_token']
                        scope=(owner,args['p_scope'])
                        if request.url.endswith('mindex_state_read_v1'):
                            data=[value for key,value in db.items() if key[:2]==scope]
                        elif request.url.endswith('mindex_handoff_read_v1'):
                            route.fulfill(json={'error':{'code':'PGRST202'}});return
                        elif request.url.endswith('mindex_state_read_delta_v1'):
                            known=args['p_revisions']
                            data=[value for key,value in db.items() if key[:2]==scope and known.get(value['key'])!=value['revision']]
                            deltas.append(data)
                        elif args['p_key']==control['timeoutKey']:
                            control['timeoutKey']=None
                            route.fulfill(json={'error':'canceling statement due to statement timeout'});return
                        elif control['offline']:
                            route.fulfill(json={'error':'offline'});return
                        else:
                            key=scope+(args['p_key'],);old=db.get(key)
                            if old and old['requestId']==args['p_request_id']: data=old
                            elif str(old['revision'] if old else '0')!=args['p_revision']:
                                route.fulfill(json={'error':'STATE_REVISION_CONFLICT'});return
                            else:
                                data={'key':args['p_key'],'value':args['p_value'],'revision':str(int(args['p_revision'])+1),'requestId':args['p_request_id']}
                                db[key]=data
                        route.fulfill(json={'data':data});return
                    if urlsplit(request.url).path == '/app.runtime.js':
                        route.fulfill(path=str(Path(__file__).resolve().parents[1]/'app.js'), content_type='text/javascript');return
                    if urlsplit(request.url).netloc==origin:route.continue_()
                    else:route.abort()
                try:
                    context=browser.new_context(reduced_motion="reduce")
                    context.add_init_script("window.open=()=>null;Element.prototype.requestFullscreen=()=>Promise.reject(Error('blocked fixture'));")
                    context.route('**/*',route_request)
                    page=context.new_page()
                    page.goto(url+'?mindexSmokeRaw=1',wait_until='domcontentloaded')
                    page.wait_for_function('!!window.MINDEX_SERVER_STORAGE && typeof persistServerValue === "function" && !document.body.classList.contains("ui-booting")')
                    page.locator(".mindex-boot").wait_for(state="hidden")
                    page.evaluate("document.fonts.ready")
                    assert page.evaluate("""() => {
                      localStorage.setItem('mindex.worshipRecoverySnapshot.latest.v1.legacy-fixture','legacy recovery');
                      localStorage.setItem('unrelated.app','keep');
                      return true;
                    }""")
                    assert page.evaluate(INIT, 'fixture')
                    assert page.evaluate("""() => {
                      const key='mindex.worshipRecoverySnapshot.latest.v1.legacy-fixture';
                      return localStorage.getItem(key)===null &&
                        safeStorageGet('local',key)==='legacy recovery' &&
                        localStorage.getItem('unrelated.app')==='keep';
                    }""")
                    peer=context.new_page()
                    peer.goto(url+'?mindexSmokeRaw=1',wait_until='domcontentloaded')
                    peer.wait_for_function('!!window.MINDEX_SERVER_STORAGE')
                    assert peer.evaluate(INIT, None)
                    peer.evaluate("MINDEX_SERVER_STORAGE.setItem('local','mindex.delta.fixture','retained draft')")
                    page.wait_for_function("MINDEX_SERVER_STORAGE.getItem('local','mindex.delta.fixture')==='retained draft'")
                    peer.evaluate("MINDEX_SERVER_STORAGE.setItem('local','mindex.delta.fixture',null)")
                    page.wait_for_function("MINDEX_SERVER_STORAGE.getItem('local','mindex.delta.fixture')===null")
                    observed=[row['value'] for delta in deltas for row in delta if row['key']=='mindex.delta.fixture']
                    assert observed==['retained draft',None], observed
                    assert all(row['key']!='mindex.worshipRecoverySnapshot.latest.v1.legacy-fixture'
                               for delta in deltas for row in delta)
                    print(engine, 'device delta across tabs preserves unchanged recovery and propagates deletion')
                    peer.close()
                    key='mindex.worship.edit-sync.v1'
                    timings=page.evaluate("""async()=>{
                      window.syncFixtureDelay=250;
                      const dirtyCheck=hasDirtyChanges;
                      hasDirtyChanges=()=>false;
                      async function navWait(postCommit) {
                        const start=performance.now();
                        activeServiceSavePromise=(async()=>{try{await postCommit();}finally{activeServiceSavePromise=null}})();
                        if(!await confirmSaveBeforeLeaving())throw Error('navigation did not resume');
                        return Math.round(performance.now()-start);
                      }
                      try {
                        const source={id:'fixture-no-link'};
                        const after=await navWait(()=>syncSharedSundayContentAfterSave(source,[]));
                        const before=await navWait(()=>persistPendingSundayEditSync());
                        return {before,after};
                      } finally {hasDirtyChanges=dirtyCheck;window.syncFixtureDelay=0;}
                    }""")
                    sync_writes=[r for r in requests if r['p_key']==key]
                    assert len(sync_writes)==1 and sync_writes[0]['p_value'] is None, sync_writes
                    assert timings['before']-timings['after']>=180, timings
                    print(engine, 'linked worship empty queue, tab guard ms', timings)
                    page.evaluate("""async()=>{
                      const key='mindex.worship.edit-sync.v1',store=MINDEX_SERVER_STORAGE;
                      const write=store.setItem('local',key,'[]');
                      if(store.canSkipEmptyWrite('local',key))throw Error('pending write skipped');
                      await write;
                      if(store.canSkipEmptyWrite('local',key))throw Error('existing record skipped');
                      await syncSharedSundayContentAfterSave({id:'fixture-no-link'},[]);
                    }""")
                    assert [r['p_value'] for r in requests if r['p_key']==key]==[None,'[]',None]
                    control['offline']=True
                    assert page.evaluate("""async()=>{
                      try { await MINDEX_SERVER_STORAGE.setItem('local','mindex.worship.edit-sync.v1','[]'); }
                      catch(error){return error.message;}
                    }""")=='offline'
                    assert page.evaluate("!MINDEX_SERVER_STORAGE.canSkipEmptyWrite('local','mindex.worship.edit-sync.v1')")
                    control['offline']=False
                    page.evaluate("syncSharedSundayContentAfterSave({id:'fixture-no-link'},[])")
                    sync_writes=[r for r in requests if r['p_key']==key]
                    assert [r['p_value'] for r in sync_writes[-3:]]==['[]','[]',None]
                    assert sync_writes[-3]['p_request_id']==sync_writes[-2]['p_request_id']
                    control['hold']=True
                    page.evaluate("()=>{window.quietSave=MINDEX_SERVER_STORAGE.setItem('session','mindex.quiet.fixture','pending')}")
                    page.wait_for_function('MINDEX_SERVER_STORAGE.pending')
                    page.wait_for_timeout(100)
                    assert page.locator('#serverStorageStatus').is_visible() is False
                    page.screenshot(path='/tmp/mindex-quiet-pending-'+engine+'.png')
                    control['hold']=False
                    for held_route in held: route_request(held_route)
                    held.clear()
                    page.evaluate('()=>window.quietSave')
                    # A temporary timeout recovers without user action or a new request ID.
                    control['timeoutKey']='mindex.editor.draft.test-timeout'
                    error=page.evaluate("async()=>{try{await MINDEX_SERVER_STORAGE.setItem('local','mindex.editor.draft.test-timeout','preserved');return ''}catch(e){return e.message}}")
                    assert 'timeout' in error
                    assert '편집 초안' in page.locator('#serverStorageStatus').inner_text()
                    page.wait_for_function("MINDEX_SERVER_STORAGE.getItem('local','mindex.editor.draft.test-timeout')==='preserved'",timeout=10000)
                    attempts=[r for r in requests if r['p_key']=='mindex.editor.draft.test-timeout']
                    assert len(attempts)==2 and attempts[0]['p_request_id']==attempts[1]['p_request_id']
                    assert page.locator('#serverStorageStatus').is_visible() is False
                    page.wait_for_function('!!window.MINDEX_EDITOR_DRAFTS')
                    draft_result=page.evaluate("""async()=>{
                      cacheRefs();state.module='scripture';state.selectedScriptureId='fixture';
                      state.scriptures=[{id:'fixture',title:'Original',body:'Original text'}];
                      state.cleanFingerprints.scripture=dirtyModuleFingerprint('scripture');
                      state.scriptures[0].body='Unsaved draft';state.dirty.scripture=true;
                      window.MINDEX_EDITOR_DRAFTS.capture();await new Promise(queueMicrotask);
                      await window.MINDEX_SERVER_STORAGE.flush();
                      const key=MINDEX_SERVER_STORAGE.keys('local').find(k=>k.startsWith('mindex.editor.draft.v2:scripture:fixture:'));
                      const saved=JSON.parse(window.MINDEX_SERVER_STORAGE.getItem('local',key));
                      return {body:saved.value.body,local:localStorage.getItem('mindex.editor.draft.v1:scripture:fixture')};
                    }""")
                    assert draft_result=={'body':'Unsaved draft','local':None}
                    assert page.locator('#restoreServerEditorDraft').is_hidden()
                    # A legacy recovery record is never rewritten by new-session typing.
                    page.evaluate("""async()=>{
                      const key=MINDEX_SERVER_STORAGE.keys('local').find(k=>k.startsWith('mindex.editor.draft.v2:scripture:fixture:'));
                      const draft=JSON.parse(MINDEX_SERVER_STORAGE.getItem('local',key));draft.value.body='Legacy draft';
                      await MINDEX_SERVER_STORAGE.setItem('local','mindex.editor.draft.v1:scripture:fixture',JSON.stringify(draft));
                    }""")
                    page.evaluate("async()=>{await persistServerValue('local','mindex.worshipRecoverySnapshot.latest.v1.fixture','recovery')}")
                    assert page.evaluate("localStorage.getItem('mindex.worshipRecoverySnapshot.latest.v1.fixture')") is None
                    control['offline']=True
                    error=page.evaluate("async()=>{try{await persistServerValue('local','mindex.worshipRecoverySnapshot.latest.v1.fixture','newer');return ''}catch(e){return e.message}}")
                    assert error=='offline'
                    assert page.evaluate("safeStorageGet('local','mindex.worshipRecoverySnapshot.latest.v1.fixture')")=='recovery'
                    assert page.locator('#serverStorageStatus').is_visible()
                    assert page.get_by_role('button',name='다시 보관',exact=True).count()==1
                    page.evaluate("window.retryButton=document.querySelector('#serverStorageStatus button');retryButton.focus()")
                    page.evaluate("async()=>{try{await persistServerValue('local','mindex.worshipRecoverySnapshot.latest.v1.fixture','newer')}catch{}}")
                    assert page.evaluate("document.activeElement===retryButton&&document.querySelector('#serverStorageStatus button')===retryButton")
                    page.screenshot(path='/tmp/mindex-quiet-failure-'+engine+'.png')
                    control['offline']=False
                    assert page.evaluate('()=>window.MINDEX_SERVER_STORAGE.retry()')
                    assert page.locator('#serverStorageStatus').is_visible() is False
                    assert page.evaluate("safeStorageGet('local','mindex.worshipRecoverySnapshot.latest.v1.fixture')")=='newer'
                    # Automatic recovery pointers preserve both sides before settling.
                    conflict_key=next(key for key in db if key[2]=='mindex.worshipRecoverySnapshot.latest.v1.fixture')
                    db[conflict_key]={**db[conflict_key],'value':'other recovery','revision':str(int(db[conflict_key]['revision'])+1),'requestId':'other-recovery'}
                    page.evaluate("async()=>{await persistServerValue('local','mindex.worshipRecoverySnapshot.latest.v1.fixture','this recovery')}")
                    assert db[conflict_key]['value']=='this recovery'
                    archives=[value['value'] for key,value in db.items() if key[2].startswith('mindex.state.recovery.v1:auto:')]
                    assert 'other recovery' in archives
                    assert 'this recovery' in archives
                    assert page.locator('#serverStorageStatus').is_visible() is False
                    # User editor data still requires an explicit reviewed choice.
                    page.evaluate("async()=>{await persistServerValue('local','mindex.editor.draft.conflict-fixture','initial')}")
                    conflict_key=next(key for key in db if key[2]=='mindex.editor.draft.conflict-fixture')
                    db[conflict_key]={**db[conflict_key],'value':'other window','revision':str(int(db[conflict_key]['revision'])+1),'requestId':'other-window'}
                    error=page.evaluate("async()=>{try{await persistServerValue('local','mindex.editor.draft.conflict-fixture','this window');return ''}catch(e){return e.message}}")
                    assert error=='STATE_REVISION_CONFLICT'
                    page.get_by_role('button',name='충돌 확인',exact=True).click()
                    page.get_by_role('dialog').wait_for()
                    assert page.get_by_label('이 창의 보관 요청',exact=True).input_value()=='this window'
                    assert page.get_by_label('서버 보관본',exact=True).input_value()=='other window'
                    page.screenshot(path='/tmp/mindex-state-conflict-'+engine+'.png')
                    control['offline']=True
                    page.get_by_role('button',name='이 창의 보관 요청 사용',exact=True).click()
                    page.wait_for_function("document.querySelector('.server-conflict-review [role=alert]').textContent.length>0")
                    assert db[conflict_key]['value']=='other window'
                    page.wait_for_function("document.querySelector('.server-conflict-review').getAttribute('aria-busy')==='false'")
                    control['offline']=False;control['hold']=True
                    page.get_by_role('button',name='이 창의 보관 요청 사용',exact=True).click()
                    page.wait_for_function("document.querySelector('.server-conflict-review').getAttribute('aria-busy')==='true'")
                    assert page.locator('.server-conflict-actions button:enabled').count()==0
                    page.keyboard.press('Escape')
                    assert page.locator('.server-conflict-review').is_visible()
                    control['hold']=False
                    for pending_route in held[:]:route_request(pending_route)
                    held.clear()
                    page.get_by_role('dialog').wait_for(state='detached')
                    assert db[conflict_key]['value']=='this window'
                    archives=[json.loads(value['value']) for key,value in db.items() if key[2].startswith('mindex.state.recovery.v1:') and not key[2].startswith('mindex.state.recovery.v1:auto:')]
                    assert any(a.get('local')=='this window' and a.get('current')=='other window' for a in archives)
                    await_value=page.evaluate("async()=>{await persistServerValue('local','mindex.worshipRecoverySnapshot.latest.v1.fixture','newer');return true}")
                    assert await_value
                    page.reload(wait_until='domcontentloaded')
                    page.wait_for_function('!!window.MINDEX_SERVER_STORAGE && !document.body.classList.contains("ui-booting")')
                    assert page.evaluate(INIT)
                    assert page.evaluate("safeStorageGet('local','mindex.worshipRecoverySnapshot.latest.v1.fixture')")=='newer'
                    # Restore is an explicit editor action; the committed row is not saved.
                    page.wait_for_function('!!window.MINDEX_EDITOR_DRAFTS')
                    page.evaluate("""()=>{
                      cacheRefs();state.module='scripture';state.selectedScriptureId='fixture';
                      state.scriptures=[{id:'fixture',title:'Original',body:'Original text'}];
                      clearDirtyState();state.cleanFingerprints.scripture=dirtyModuleFingerprint('scripture');
                      render();MINDEX_EDITOR_DRAFTS.capture();
                    }""")
                    assert page.locator('#restoreServerEditorDraft,.editor-draft-review').count()==0
                    preserved=page.evaluate("""async()=>{
                      const storage=MINDEX_SERVER_STORAGE,old=storage.getItem('local','mindex.editor.draft.v1:scripture:fixture');
                      state.scriptures[0].body='New edit before recovery';state.dirty.scripture=true;
                      MINDEX_EDITOR_DRAFTS.capture();await new Promise(queueMicrotask);await storage.flush();
                      return {legacy:old===storage.getItem('local','mindex.editor.draft.v1:scripture:fixture'),old:storage.keys('local').some(k=>k.startsWith('mindex.editor.draft.v2:')&&JSON.parse(storage.getItem('local',k)||'null')?.value?.body==='Unsaved draft')};
                    }""")
                    assert preserved=={'legacy':True,'old':True}

                    # Recovery UI stays absent even with older, different drafts and fresh input.
                    assert page.locator('#restoreServerEditorDraft,.editor-draft-review').count()==0
                    assert page.evaluate("state.scriptures[0].body==='New edit before recovery' && state.dirty.scripture")
                    page.evaluate("()=>{window.dispatchEvent(new Event('mindex-server-state-settled'));window.dispatchEvent(new Event('mindex-server-storage-ready'))}")
                    assert page.locator('#restoreServerEditorDraft,.editor-draft-review').count()==0
                    # Focus is one rounded container ring, not clipped inner edges.
                    page.locator('#searchInput').focus()
                    focus=page.locator('#searchInput').evaluate("e=>({inner:getComputedStyle(e).outlineStyle,ring:getComputedStyle(e.closest('.search-wrap')).outlineStyle})")
                    assert focus['inner']=='none' and focus['ring']=='solid',focus
                    page.screenshot(path='/tmp/mindex-recovery-search-'+engine+'.png')
                    # Another profile can see shared preferences, never the private recovery namespace.
                    other=browser.new_context();other.route('**/*',route_request)
                    other.add_init_script("window.open=()=>null;Element.prototype.requestFullscreen=()=>Promise.reject(Error('blocked fixture'));")
                    second=other.new_page();second.goto(url+'?mindexSmokeRaw=1',wait_until='domcontentloaded')
                    second.wait_for_function('!!window.MINDEX_SERVER_STORAGE && typeof safeStorageGet === "function" && !document.body.classList.contains("ui-booting")');assert second.evaluate(INIT)
                    assert second.evaluate("safeStorageGet('local','mindex.worshipRecoverySnapshot.latest.v1.fixture')")==''
                    # Controller slide size level is a per-profile value even against the same project/server.
                    page.evaluate("async()=>{setPresenterThumbLevel('2');await MINDEX_SERVER_STORAGE.flush()}")
                    assert second.evaluate("readPresenterThumbLevel()")=='1'
                    second.evaluate("async()=>{setPresenterThumbLevel('0');await MINDEX_SERVER_STORAGE.flush()}")
                    assert page.evaluate("readPresenterThumbLevel()")=='2'
                    assert page.evaluate("state.scriptures[0].body==='New edit before recovery' && state.dirty.scripture")
                    second.reload(wait_until='domcontentloaded')
                    second.wait_for_function('!!window.MINDEX_SERVER_STORAGE && typeof readPresenterThumbLevel === "function" && !document.body.classList.contains("ui-booting")')
                    assert second.evaluate(INIT)
                    assert second.evaluate("readPresenterThumbLevel()")=='0'
                    assert not any(r['p_scope']=='shared' and r['p_key']=='mindex.ui.presenterThumbScale' for r in requests)
                    print('PASS',engine,'hidden recovery UI, archived drafts preserved, offline retry, reload and private/shared profile boundary')
                    other.close();context.close()
                finally:browser.close()
    finally:server.shutdown()

if __name__=='__main__':main()
