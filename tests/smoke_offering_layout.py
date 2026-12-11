import os,sys
from pathlib import Path
from urllib.parse import urlsplit
os.environ['MINDEX_SMOKE_OFFLINE']='1'
sys.path.insert(0,str(Path.cwd()/'tests'))
from smoke_app import start_local_app_server,sync_playwright,launch_chromium
out=Path('/tmp/mindex-offering-layout');out.mkdir(parents=True,exist_ok=True)
server,url=start_local_app_server()
try:
 with sync_playwright() as p:
  for engine in ['chromium','webkit']:
   browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch(headless=True)
   context=browser.new_context(viewport={'width':1000,'height':640},device_scale_factor=2)
   context.add_init_script('Element.prototype.requestFullscreen=async()=>{};Element.prototype.webkitRequestFullscreen=()=>{};window.open=()=>null')
   context.route('**/*',lambda r:r.continue_() if urlsplit(r.request.url).netloc==urlsplit(url).netloc else r.abort())
   page=context.new_page();page.goto(url+'?output=presenter',wait_until='domcontentloaded')
   page.wait_for_function("typeof replaceServiceOfferingSpecial==='function'")
   page.evaluate('''()=>{
    const service={id:'qa-capture',type_id:'sunday-main',date:'2026-09-20',alias:'온세대 찬양예배'};
    const item=normalizeServiceItem({id:'qa-offering',service_id:service.id,label:'봉헌찬송',raw_title:'535 주 예수 대문 밖에',song_id:'qa-song',version_id:'qa-version',_worshipSectionKey:'offering',_worshipSlotKey:'offering.praise',_worshipElementTemplateModified:true,memo:serializeServiceItemMemo({elementType:'praise',inputMode:'score_db',outputMode:'score'})});
    state.services=[service];state.selectedServiceId=service.id;state.serviceItems={[service.id]:[item]};
    state.songs=[{id:'qa-song',title:'주 예수 대문 밖에',hymn_no:'535',praise_type:'hymn',praise_types:['hymn'],_relationalVersionsLoaded:true,versions:[{id:'qa-version',name:'새찬송가',_worshipVersionPersisted:true,forms:[]}]}];
    state.client=null;
    document.body.innerHTML='<main id="capture" style="padding:24px;max-width:1000px"></main>';
    applyTheme('dark');document.body.style.cssText='display:block;margin:0;background:var(--bg);';document.getElementById('capture').style.width='1000px';
   }''')
   for width in [320, 700, 1100]:
    page.set_viewport_size({'width':width,'height':900})
    page.evaluate('(width)=>{document.getElementById("capture").style.cssText=`padding:15px;width:${width}px;box-sizing:border-box`}',width)
    bounds=[]
    for mode in ['special','video','hymn']:
     print(page.evaluate('''mode=>{
      const service=state.services[0];
      // Rendering materializes template defaults; retain the offering's identity, not its old array position.
      const index=state.serviceItems[service.id].findIndex(item=>item.id==='qa-offering');
      const item=state.serviceItems[service.id][index];
      if(!item)throw Error('Offering identity lost');
      if(!replaceServiceOfferingSpecial(item,mode))throw Error('transition failed');
      const context={item,index,service};
      presenterBoardSubgroupInputContexts=()=>[context];presenterBoardSubgroupItemContext=()=>context;
      presenterBoardSubgroupDisplay=()=>({label:item.label,title:item.raw_title});
      document.getElementById('capture').innerHTML=renderPresenterBoardSubgroup({slides:[],name:item.label},-1,service.id,{showHead:true});
      document.body.classList.remove('ui-booting');
      if(window.lucide)lucide.createIcons();
      return {mode,label:item.label,input:serviceMemoInputMode(parseServiceItemMemo(item.memo),item)};
     }''',mode),flush=True)
     page.locator('#capture').screenshot(path=str(out/f'{engine}-{width}-{mode}.png'))
     bounds.append(page.evaluate('''()=>{
       const editor=document.querySelector('.service-offering-editor');
       const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}};
       const save=document.querySelector('[data-service-item-commit]');
       const actions=save.closest('[data-service-item-actions]');
       if(document.querySelectorAll('[data-service-item-actions]').length!==1)throw Error('actions split across rows');
       if(editor.querySelector('.service-offering-toolbar,.service-offering-tools'))throw Error('separate offering layout remains');
       const modes=editor.querySelector('.service-offering-modes');
       if([...modes.querySelectorAll(':scope > button,:scope > details > summary')].map(b=>b.textContent.trim()).join('/')!=='봉헌찬송/봉헌특송/DB: 영상')throw Error('offering choices must distinguish video source');
       const source=modes.querySelector('.svc-offering-video-picker');
       const summary=source.querySelector('summary'), search=source.nextElementSibling;
       const closed=box(summary);
       if(getComputedStyle(search).display!=='none')throw Error('closed video search visible');
       source.open=true;
       if(getComputedStyle(search).display==='none'||box(summary).x!==closed.x||box(summary).y!==closed.y)throw Error('opening video search moved the source buttons');
       if(editor.scrollWidth>editor.clientWidth+1)throw Error('video picker overflow');
       source.open=false;
       if(editor.querySelector('[data-service-item-field="offering_video_title"]')&&editor.querySelector('[data-service-item-field="asset_name"]'))throw Error('video title fields duplicated');
       if(document.querySelectorAll('[data-service-item-commit]').length!==1)throw Error('duplicate save');
       if(editor.scrollWidth>editor.clientWidth+1)throw Error('editor overflow');
       for(const button of document.querySelectorAll('.svc-board-subgroup-commit, .svc-reference-media-upload, .svc-board-subgroup-audio-upload, .svc-progression-media > summary')) {
         if(Math.abs(box(button).h-30)>1)throw Error('inconsistent action height');
       }
       const assignee=editor.querySelector('.svc-presenter-input-field--assignee input');
       if(assignee && assignee.placeholder.includes('예:'))throw Error('redundant assignee example');
       return {saveCount:document.querySelectorAll('[data-service-item-commit]').length};
     }'''))
     field=page.locator('#capture input:not([type=hidden]):not([type=file]):visible').first
     if not field.count():
      page.locator('#capture details:has(input:not([type=hidden]):not([type=file])) > summary, #capture .svc-offering-video-picker > summary').first.click()
     assert field.count(), 'No editable field after opening details'
     if field.count():
      field.fill('미저장 입력 검증')
      field.evaluate("e=>{e.focus();e.setSelectionRange(2,4);window.preservedField=e}")
      page.set_viewport_size({'width':width+1,'height':900})
      assert page.evaluate("()=>document.activeElement===preservedField&&preservedField.value==='미저장 입력 검증'&&preservedField.selectionStart===2&&preservedField.selectionEnd===4")
      page.set_viewport_size({'width':width,'height':900})
     choice=page.locator('[data-service-offering-toggle]').first
     choice.focus()
     assert choice.evaluate("e=>document.activeElement===e")
    assert bounds[0]==bounds[1]==bounds[2], (width,bounds)
    print('PASS shared actions, preserved choices and responsive input layout',width,flush=True)
   browser.close()

finally:server.shutdown()
