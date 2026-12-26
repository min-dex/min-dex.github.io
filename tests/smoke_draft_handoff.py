"""Independent browser profiles: private handoff updates never replace editing state."""
import json,os
os.environ["MINDEX_SMOKE_OFFLINE"]="1"
from urllib.parse import urlsplit
from smoke_app import start_local_app_server,sync_playwright,launch_chromium
server,url=start_local_app_server();origin=urlsplit(url).netloc
try:
 with sync_playwright() as p:
  for engine in ('chromium','webkit'):
   browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
   db={}
   def route(route):
    req=route.request
    if '/handoff-fixture/' in req.url:
     a=json.loads(req.post_data)
     if 'p_scope' not in a:route.fulfill(json={'data':None});return
     owner='shared' if a['p_scope']=='shared' else a['p_token'];scope=(owner,a['p_scope'])
     if req.url.endswith('mindex_handoff_read_v1'):
      known=a['p_revisions']
      data=[v for k,v in db.items() if k[:2]==scope and (v['key'] in known or v['key'][-64:] in a['p_targets']) and known.get(v['key'])!=v['revision']]
     elif req.url.endswith(('mindex_state_read_v1','mindex_state_read_delta_v1')):data=[v for k,v in db.items() if k[:2]==scope and a.get('p_revisions',{}).get(v['key'])!=v['revision']]
     else:
      key=scope+(a['p_key'],);old=db.get(key)
      if old and old['requestId']==a['p_request_id']:data=old
      elif (old['revision'] if old else '0')!=a['p_revision']:route.fulfill(json={'error':'STATE_REVISION_CONFLICT'});return
      else:data={'key':a['p_key'],'value':a['p_value'],'revision':str(int(a['p_revision'])+1),'requestId':a['p_request_id']};db[key]=data
     route.fulfill(json={'data':data});return
    if urlsplit(req.url).netloc==origin:route.continue_()
    else:route.abort()
   try:
    pages=[]
    for profile_index in range(2):
     context=browser.new_context();context.route('**/*',route)
     context.add_init_script("Element.prototype.requestFullscreen=()=>Promise.reject(Error('fixture'));localStorage.setItem('mindex.handoff.identity:fixture','"+('a' if profile_index==0 else 'b')*64+"');")
     page=context.new_page();page.goto(url+'?mindexSmokeRaw=1',wait_until='domcontentloaded')
     page.wait_for_function('!!window.MINDEX_DRAFT_HANDOFF&&!document.body.classList.contains("ui-booting")')
     page.evaluate('''async()=>{
      state.config.url='fixture';state.client={rpc:async(name,args)=>{const r=await fetch('/handoff-fixture/'+name,{method:'POST',body:JSON.stringify(args)});const out=await r.json();if(out.error)throw Error(out.error);return out;}};
      state.module='scripture';state.selectedScriptureId='fixture';state.scriptures=[{id:'fixture',title:'Test document',body:'Original'}];
      cacheRefs();state.cleanFingerprints.scripture=dirtyModuleFingerprint('scripture');
      await MINDEX_SERVER_STORAGE.initialize(state.client,'fixture');
     }''')
     assert page.locator('#draftHandoffButton').count()==0;pages.append(page)
    a,b=pages
    a.evaluate("()=>{state.scriptures[0].body='Draft from A';state.dirty.scripture=true;MINDEX_EDITOR_DRAFTS.capture();}")
    a.evaluate('()=>MINDEX_DRAFT_HANDOFF.open()')
    a.evaluate('()=>MINDEX_DRAFT_HANDOFF.flush()')
    assert a.get_by_role('button',name='이 초안 이어쓰기',exact=True).count()==0
    for theme in ('light','dark'):
     a.evaluate('(t)=>document.body.dataset.theme=t',theme)
     for width in (390,800,1440):
      a.set_viewport_size({'width':width,'height':900})
      assert a.locator('.draft-handoff-dialog').evaluate("""e=>{const s=getComputedStyle(e),r=e.getBoundingClientRect();return s.borderRadius==='5px'&&s.borderTopWidth==='1px'&&s.color===getComputedStyle(document.body).color&&r.left>=0&&r.right<=innerWidth&&e.scrollWidth<=e.clientWidth+1;}""")
    a.set_viewport_size({'width':1440,'height':900})
    a.get_by_role('button',name='닫기',exact=True).click()
    a.locator('.draft-handoff-dialog').wait_for(state='detached')
    b.evaluate('()=>MINDEX_DRAFT_HANDOFF.refresh()')
    b.evaluate('()=>MINDEX_DRAFT_HANDOFF.open()')
    assert b.get_by_role('button',name='이 초안 이어쓰기',exact=True).count()==0
    b.get_by_text('다른 기기 연결',exact=True).click()
    b.get_by_label('다른 기기 연결 코드').fill(json.dumps({'mindexDraft':1,'project':'wrong','token':'a'*64}))
    b.get_by_role('button',name='이 기기 연결',exact=True).click()
    b.wait_for_function("document.querySelector('[data-handoff-status]').textContent.includes('같은 프로젝트')")
    b.get_by_label('다른 기기 연결 코드').fill(json.dumps({'mindexDraft':1,'project':'fixture','token':'a'*64}))
    b.get_by_role('button',name='이 기기 연결',exact=True).click()
    b.wait_for_function("document.querySelector('[data-handoff-status]').textContent.includes('기기를 연결')")
    b.get_by_role('button',name='닫기',exact=True).click()
    b.locator('.draft-handoff-dialog').wait_for(state='detached')
    assert b.evaluate('state.scriptures[0].body')=='Original'
    # Remote draft is offered explicitly; current edit must remain intact.
    b.evaluate("()=>{state.scriptures[0].body='B still typing';state.dirty.scripture=true;}")
    b.evaluate('()=>MINDEX_DRAFT_HANDOFF.open()');b.get_by_role('button',name='이 초안 이어쓰기',exact=True).click()
    assert b.evaluate('state.scriptures[0].body')=='B still typing'
    b.get_by_role('button',name='닫기',exact=True).click()
    b.locator('.draft-handoff-dialog').wait_for(state='detached')
    b.evaluate("()=>{state.scriptures[0].body='Original';state.dirty.scripture=false;}")
    confirm=[True]
    b.on('dialog',lambda d:d.accept() if confirm[0] else d.dismiss());b.evaluate('()=>MINDEX_DRAFT_HANDOFF.open()');b.get_by_role('button',name='이 초안 이어쓰기',exact=True).click()
    b.wait_for_function("state.scriptures[0].body==='Draft from A'")
    assert b.evaluate('state.dirty.scripture')
    assert a.evaluate('state.scriptures[0].body')=='Draft from A'
    b.locator('.draft-handoff-dialog').wait_for(state='detached')
    b.evaluate('()=>MINDEX_DRAFT_HANDOFF.open()')
    assert b.get_by_role('button',name='이 초안 이어쓰기',exact=True).count()==0
    # Restoring only changes an editor; no committed document API is available.
    assert all(k[2].startswith(('mindex.handoff.','mindex.editor.')) for k in db), sorted(k[2] for k in db)
    b.locator('.draft-handoff-dialog button',has_text='닫기').click()
    b.locator('.draft-handoff-dialog').wait_for(state='detached')
    b.evaluate("""async()=>{
      const id='w-recover',svc={id,title:'테스트 예배',date:'2026-12-20',type_id:'wed',_worshipSourceRef:{live:true}};
      state.module='presenter'; state.selectedServiceId=id;state.services=[svc];state.serviceTypes=[{id:'wed',title:'현재'}];
      state.serviceItems[id]=[{id:'i',service_id:id,label:'광고',raw_title:'내 현재 입력'}];
      getServiceItems=id=>state.serviceItems[id];window.render=()=>{};updateSaveState=()=>{};
      const draft={schema:1,module:'service',id,savedAt:new Date().toISOString(),base:'old',fields:[],
        value:{service:{...svc,_worshipSourceRef:{}},items:[{id:'i',service_id:id,label:'광고',raw_title:'지난 입력'}],serviceTypes:[]}};
      window.fixtureDraft=draft;
      const same={...draft,value:dirtyModuleValue('service'),sourceText:serviceSourceTextareaForService(id)?.value};
      await MINDEX_SERVER_STORAGE.setItem('local','mindex.editor.draft.v2:service:'+id+':same',JSON.stringify(same));
      const host=document.createElement('div');host.innerHTML=renderPresenterSidebarServiceSummary(svc);document.body.append(host);
    }""")
    b.set_viewport_size({'width':390,'height':844})
    assert not b.locator('[data-service-recovery]').is_visible()
    b.locator('.service-more summary').click()
    b.locator('[data-service-recovery]').click()
    assert '다른 복구본이 없습니다' in b.locator('.service-more [role=status]').inner_text()
    b.evaluate("()=>MINDEX_SERVER_STORAGE.setItem('local','mindex.editor.draft.v2:service:w-recover:fixture',JSON.stringify(window.fixtureDraft))")
    b.locator('[data-service-recovery]').evaluate('el=>el.click()')
    assert not b.locator('dialog.service-recovery').count()
    b.locator('[data-service-recovery]').click()
    popup=b.locator('dialog.service-recovery')
    assert popup.is_visible()
    assert popup.locator("option").count()==1
    assert '지난 입력' in popup.locator('textarea').last.input_value()
    assert popup.evaluate('el=>el.scrollWidth<=el.clientWidth+1')
    b.evaluate("state.serviceItems['w-recover'][0].raw_title='추가 입력'")
    popup.get_by_text('편집창에 덮어쓰기',exact=True).click()
    assert '바뀌었' in popup.locator('[role=status]').inner_text()
    popup.get_by_text('닫기',exact=True).click()
    popup.wait_for(state='detached')
    b.locator('[data-service-recovery]').click()
    assert popup.locator('option').count()==2
    if '지난 입력' not in popup.locator('textarea').last.input_value():
     popup.locator('select').select_option(index=1)
    assert '지난 입력' in popup.locator('textarea').last.input_value()
    confirm[0]=False
    popup.get_by_text('편집창에 덮어쓰기',exact=True).click()
    assert '취소' in popup.locator('[role=status]').inner_text()
    assert b.evaluate("state.serviceItems['w-recover'][0].raw_title==='추가 입력'")
    confirm[0]=True
    popup.get_by_text('편집창에 덮어쓰기',exact=True).click()
    popup.wait_for(state='detached',timeout=5000)
    assert b.evaluate("state.serviceItems['w-recover'][0].raw_title==='지난 입력'&&state.services[0]._worshipSourceRef.live&&state.serviceTypes.length===1&&state.dirty.service")
    assert b.evaluate("""MINDEX_SERVER_STORAGE.keys('local').some(k=>k.startsWith('mindex.editor.recovery.v1:service:w-recover:')&&JSON.parse(MINDEX_SERVER_STORAGE.getItem('local',k)).current.items[0].raw_title==='추가 입력')""")
    assert all(k[2]=='mindex.pageTabs.v1' or k[2].startswith(('mindex.handoff.','mindex.editor.')) for k in db)
    print('PASS',engine,'separate profiles, explicit recovery, dirty-edit preservation and no committed-row writes',flush=True)
   finally:browser.close()
finally:server.shutdown();server.server_close()
