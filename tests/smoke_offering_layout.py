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
      if(mode==='video'&&innerWidth!==320){
        const memo=parseServiceItemMemo(item.memo);
        memo.asset={kind:'video',name:'fixture.mp4',url:'/fixture-offering.mp4'};
        memo.introSlide={title:'문들아 머리 들어라'};
        item.memo=serializeServiceItemMemo(memo);
      }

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
       const header=editor.closest('.svc-board-subgroup').querySelector('header');
       if(editor.querySelector('.service-offering-toolbar,.service-offering-tools,.service-offering-modes'))throw Error('separate offering layout remains');
       const modes=header.querySelector('.service-offering-modes');
       if(!modes || !header.contains(actions) || !(modes.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING))throw Error('choices must precede the common action group');
       if(box(modes).y+box(modes).h>box(editor).y+1 || header.scrollWidth>header.clientWidth+1)throw Error('choice row overflow or choices below inputs');
       if([...modes.querySelectorAll(':scope > button')].map(b=>b.textContent.trim()).join('/')!=='봉헌찬송/봉헌특송')throw Error('offering roles must be independent of source');
       const types=editor.querySelectorAll('select[data-offering-video-mode]');
       if(types.length!==1 || !Array.from(types[0].options).some(option=>option.text==='DB: 영상'))throw Error('missing shared video source select');
       if(types[0].value==='offering_video' && !editor.querySelector('[data-offering-video-search]'))throw Error('missing video search');
       if(types[0].value==='offering_video' && (editor.querySelectorAll('input[name=query]').length!==1 || editor.querySelector('[data-service-item-field="offering_video_title"],[data-service-item-field="asset_name"]')))throw Error('video editor must have only one title and search field');
       if(types[0].value==='offering_video'){
         const search=editor.querySelector('[data-offering-video-search]');
         const media=editor.querySelector('.svc-offering-video-manager');
         if(!media || box(media).y<box(search.elements.query).y+box(search.elements.query).h-1)throw Error('video controls must start below the song field');
         if(innerWidth!==320 && (search.elements.query.value!=='문들아 머리 들어라' || (!media.querySelector('[data-service-item-field="asset_url"][type=hidden]') || !media.querySelector('[data-input-video-controls].svc-music-player--inline'))))throw Error('connected title or video source was lost');

       }

       if(document.querySelectorAll('[data-service-item-commit]').length!==1)throw Error('duplicate save');
       if(editor.scrollWidth>editor.clientWidth+1)throw Error('editor overflow');
       for(const button of document.querySelectorAll('.service-offering-modes > button, .svc-board-subgroup-commit, .svc-reference-media-upload, .svc-board-subgroup-audio-upload, .svc-progression-media > summary')) {
         if(Math.abs(box(button).h-30)>1)throw Error('inconsistent action height');
       }
       const assignee=editor.querySelector('.svc-presenter-input-field--assignee input');
       if(assignee && assignee.placeholder.includes('예:'))throw Error('redundant assignee example');
       return {saveCount:document.querySelectorAll('[data-service-item-commit]').length};
     }'''))
     field=page.locator('#capture input:not([type=hidden]):not([type=file]):visible').first
     if not field.count():
      page.locator('#capture details:has(input:not([type=hidden]):not([type=file])) > summary').first.click()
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
   page.set_viewport_size({'width':1100,'height':900})
   page.evaluate('''()=>{
     const capture=document.querySelector('#capture'), service=state.services[0];
     const title='문들아 머리 들어라';
     state.songs=[...state.songs,{id:'qa-timed-song',title,_singleSongRecord:true,_relationalVersionsLoaded:true,
       versions:[{id:'qa-timed-version',name:'기본',_worshipVersionPersisted:true,forms:[],
         audio_set:{audioUrl:location.origin+'/fixture-offering.wav',duration:40,audioFingerprint:'fixture'}}]}];
     const compare=(video,label="봉헌찬송",section="offering",mode="children_audio")=>{
       const item=normalizeServiceItem({id:video?'qa-video':'qa-audio',service_id:service.id,label,
         raw_title:title,song_id:video?null:'qa-timed-song',_worshipSectionKey:section,_worshipSlotKey:section!=='offering'?section+'.praise':video?'offering.media':'offering.praise',
         _worshipElementTemplateModified:true,memo:serializeServiceItemMemo(video
           ? {elementType:'video',inputMode:'asset',asset:{kind:'video',name:title+'.mp4',url:'/fixture-offering.mp4'},introSlide:{title}}
           : {elementType:'praise',inputMode:mode,outputMode:servicePraiseInputModeOutputMode(mode)})});
       const context={item,index:0,service};
       presenterBoardSubgroupInputContexts=()=>[context];
       presenterBoardSubgroupItemContext=()=>context;
       presenterBoardSubgroupDisplay=()=>({label:item.label,title});
       const slides=video||mode!=='children_audio'?[]:[{slide:{id:'qa-timing',type:'lyrics',songTimingKey:'qa-timing',songTimingEligible:true,
         songTimingElementId:item.id,songTimingAudio:{url:location.origin+'/fixture-offering.wav',name:title+'.wav'}},slideIndex:0}];
       return renderPresenterBoardSubgroup({slides,name:item.label},-1,service.id,{showHead:true});
     };
     for(const [label,section] of [['찬양 1','praise'],['특송','special_song'],['봉헌찬송','offering']]){
       for(const mode of ['lyrics_db','score_db','children_audio']){
         capture.innerHTML=compare(false,label,section,mode);
         const head=capture.querySelector('header'), link=head.querySelector('[data-service-db-song]');
         if(!link || !head.querySelector('[data-service-item-commit]') || capture.querySelectorAll('[data-service-item-actions]').length!==1)
           throw Error('misplaced song actions '+label+mode);
         if(capture.querySelector('.svc-praise-input-mode-control select').value!==mode)throw Error('wrong source '+label+mode);
         for(const width of [320,1000]){
           capture.style.width=width+'px';
           const song=head.querySelector('strong').getBoundingClientRect(),db=link.getBoundingClientRect();
           if(head.scrollWidth>head.clientWidth+1 || db.left-song.right>12 || db.left<song.right-1 || db.top>=song.bottom || db.bottom<=song.top)
             throw Error('detached song controls '+label+mode+width);
         }
       }
     }
     capture.innerHTML=compare(false)+compare(true);
     // Keep the comparison focused on the input panels.
     capture.querySelectorAll('.svc-board-grid').forEach(grid=>grid.hidden=true);
     if(window.lucide)lucide.createIcons();
     const [audio,video]=capture.querySelectorAll('.svc-board-subgroup');
     for(const [panel,mode] of [[audio,'DB: 음원'],[video,'DB: 영상']]){
       const select=panel.querySelector('.svc-praise-input-mode-control select');
       if(panel.querySelector('.svc-edit-title.is-invalid') || select.selectedOptions[0].textContent!==mode || panel.querySelector('.svc-edit-title')?.value!==title
         || !panel.querySelector('.svc-music-player--inline .svc-music-transport .svc-music-toggle')
         || !panel.querySelector('.svc-board-subgroup-audio-actions'))throw Error('shared media controls missing for '+mode);
     }
     const bounds=(panel,selector)=>panel.querySelector(selector).getBoundingClientRect();
     for(const selector of ['.svc-praise-input-mode-control','.svc-edit-title']){
       const a=bounds(audio,selector), v=bounds(video,selector);
       if(Math.abs(a.left-v.left)>1 || Math.abs(a.height-v.height)>1
         || (selector.includes('mode-control') && Math.abs(a.width-v.width)>1))
         throw Error('unequal song input '+selector);
     }
   }''')
   page.locator('#capture').screenshot(path=str(out/f'{engine}-audio-video.png'))
   page.evaluate('''()=>{
     const capture=document.querySelector('#capture');
     const root=document.createElement('section');
     root.id='servicePresenterControls';
     root.className=presenterControlsClassName(false,false);
     root.append(...capture.children);
     capture.append(root);
     state.presenter.serviceId=state.selectedServiceId;
     state.presenter.outputWindow={closed:false};
   }''')
   for width in (1000,320):
    page.locator('#capture').evaluate('(node,w)=>node.style.width=w+"px"',width)
    page.evaluate('''()=>{
      const link=document.querySelector('#servicePresenterControls [data-service-db-song]');
      const heading=link.previousElementSibling;
      if(link.dataset.serviceDbSong!=='qa-timed-song' || !heading.matches('.svc-board-subgroup-head')
         || !link.nextElementSibling.matches('.service-offering-modes'))throw Error('DB shortcut separated from song');
      const title=heading.querySelector('strong'), original=title.textContent;
      for(const value of [original,original.repeat(20)]){
        title.textContent=value;
        const song=title.getBoundingClientRect(),db=link.getBoundingClientRect();
        if(db.left<song.right-1 || db.left-song.right>12 || db.top>=song.bottom || db.bottom<=song.top)
          throw Error('Song and DB shortcut disconnected '+JSON.stringify({song,db}));
      }
      title.textContent=original;
    }''')
    for live in (False,True):
     page.evaluate('''live=>{
       state.presenter.outputWindow.closed=!live;
       document.querySelector('#servicePresenterControls').className=presenterControlsClassName(true,false);
     }''',live)
     for panel in page.locator('#servicePresenterControls .svc-board-subgroup-control-item').all():
      title=panel.locator('.svc-edit-title')
      assert title.is_visible() and panel.locator('.svc-music-toggle').is_visible()
      assert panel.locator('.svc-music-label').count()==0
      assert panel.locator('.song-timing-seek input').is_visible()
      assert panel.locator('.svc-volume-control input').is_visible()
      assert panel.locator('.svc-board-subgroup-audio-actions').is_visible()
      assert panel.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
      if width==1000:
       assert panel.evaluate('''e=>{
         const title=e.querySelector('.svc-edit-title').getBoundingClientRect();
         const player=e.querySelector('.svc-music-player--inline');
         const actions=e.querySelector('.svc-board-subgroup-audio-actions').getBoundingClientRect();
         const bar=player.getBoundingClientRect();
         return bar.top>=title.bottom && actions.top<bar.bottom && actions.bottom>bar.top
           && getComputedStyle(player).borderTopWidth==='0px' && e.offsetHeight<=80;
       }''')
      if not live:
       title.fill('편집 중')
      else:
       for status in ('modified','saving','error','saved'):
        panel.evaluate('(e,s)=>setServiceInputFeedback(e,s)',status)
        assert panel.locator('..').locator('..').locator('[data-service-item-commit]').is_visible()
        assert title.input_value()=='편집 중'
   page.evaluate('''()=>{
     state.presenter.outputWindow=null;
     state.presenter.serviceId='';
   }''')
   print('PASS shared DB audio and offering video editor',engine,flush=True)
   for theme in ['light','dark']:
    for width in [320,1100]:
     page.set_viewport_size({'width':width,'height':900})
     page.evaluate('''({width,theme})=>{
       applyTheme(theme);
       const capture=document.querySelector('#capture'),service=state.services[0];
       capture.style.width=width+'px';
       for(const label of ['축도','주기도문']){
         const item={id:'qa-dismissal',service_id:service.id,label,
           _worshipSectionKey:'sending',raw_title:'',memo:serializeServiceItemMemo({elementType:'title_person'})};
         const context={item,index:0,service};
         presenterBoardSubgroupInputContexts=()=>[context];
         presenterBoardSubgroupItemContext=()=>context;
         presenterBoardSubgroupDisplay=()=>({label,title:''});
         capture.innerHTML=renderPresenterBoardSubgroup({slides:[],name:label},-1,service.id,{showHead:true});
         const header=capture.querySelector('header'), buttons=header.querySelectorAll('[data-service-benediction-toggle]');
         if(buttons.length!==2 || header.querySelector('[aria-pressed="true"]').textContent!==label
           || !header.querySelector('[data-service-item-commit]') || header.scrollWidth>header.clientWidth+1)throw Error('dismissal choices or actions misplaced');
       }
     }''',{'width':width,'theme':theme})
   print('PASS dismissal choices and common actions in light/dark and narrow/wide layout',engine,flush=True)
   browser.close()

finally:server.shutdown()
