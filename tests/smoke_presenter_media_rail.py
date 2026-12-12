"""Item transports sit above their slides without replacing players or editor nodes."""
import os
os.environ['MINDEX_SMOKE_OFFLINE']='1'
from urllib.parse import urlsplit
from smoke_app import sync_playwright,launch_chromium,start_local_app_server
server,url=start_local_app_server()
try:
 with sync_playwright() as p:
  for engine in ('chromium','webkit'):
   b=launch_chromium(p) if engine=='chromium' else p.webkit.launch();page=b.new_page(viewport={'width':1200,'height':1000})
   page.route('**/*',lambda r:r.continue_() if urlsplit(r.request.url).netloc==urlsplit(url).netloc else r.abort());page.goto(url)
   page.wait_for_function("typeof arrangePresenterBoardMediaControls==='function'&&!document.body.classList.contains('ui-booting')")
   print(engine,page.evaluate(r'''async()=>{
    const check=(v,m)=>{if(!v)throw Error(m)};
    const dawn={id:'rail-dawn',type_id:'holy_week_dawn',date:'2026-11-02'},friday={id:'rail-friday',type_id:'friday',date:'2026-11-06'},currentFriday={id:'rail-friday-current',type_id:'friday',date:'2026-11-27'};
    const closing={id:'closing',service_id:dawn.id,label:'기도회',raw_title:'통성기도',_worshipSlotKey:'prayer.meeting.free',_worshipSectionKey:'prayer_meeting',memo:serializeServiceItemMemo({elementType:'title'})};
    const before=JSON.stringify(closing);state.services=[dawn,friday];state.serviceItems={[dawn.id]:[closing]};
    const projected=adaptServiceItemsForPresenterView(dawn,[closing]);check(projected[0].label==='자율기도'&&projected[0]._worshipSectionTitle==='자율기도','projection');
    check(presenterFixedTitleText(projected[0])==='자율기도','fixed slide title');check(JSON.stringify(closing)===before,'source rewritten');
    const prayerSlides=presenterSlidesForService(dawn.id).filter(s=>s.elementId===closing.id&&!s.autoTrailingBlank);check(prayerSlides.some(s=>s.text==='자율기도'&&s.sectionKey==='free_prayer'),'actual generated prayer slide');
    check(!serviceItemIsFreePrayer({...closing,_worshipSlotKey:'prayer.opening',label:'기도'},dawn),'opening prayer renamed');
    check(!serviceItemIsFreePrayer({...closing,label:'기도',memo:serializeServiceItemMemo({elementType:'title_person'})},dawn),'assigned prayer renamed or made static');
    check(!serviceItemIsFreePrayer({...closing,_worshipSlotKey:'response.prayer'},friday),'Friday response renamed');
    check(!presenterSlotMusicConfig({service:dawn,item:{label:'기도',_worshipSlotKey:'response.prayer',memo:serializeServiceItemMemo({elementType:'title_person'})}}),'assigned prayer gained music');
    const slot=renderServiceSlotMusic({service:dawn,item:closing});check(slot.includes('2027 기도회 음원')&&!slot.includes('새벽기도회 자율기도 음원'),'dawn audio label');
    check(renderServiceSlotMusic({service:friday,item:{_worshipSlotKey:'prayer.meeting.free'}}).includes('2026 기도회 음원'),'historic Friday audio label');
    check(renderServiceSlotMusic({service:currentFriday,item:{_worshipSlotKey:'prayer.meeting.free'}}).includes('2027 기도회 음원'),'current Friday audio label');
    const host=document.createElement('div');host.id='rail-proof';host.style.cssText='position:fixed;inset:0;overflow:auto;background:var(--bg);z-index:99999;padding:15px';document.body.append(host);
    const asset={url:'https://example.invalid/video.mp4',name:'영상'},key={original:{format:'key',sha256:'a'.repeat(64)},keynoteHtml:{pages:20}};
    const controls=[slot,renderPresenterInputAudioControls('https://example.invalid/a.mp3','연결 음원',dawn.id,'audio'),renderPresenterInputVideoControls(asset,[dawn.id,'video']),renderPresenterKeynoteHtmlControls(key,dawn.id,'key')];
    host.innerHTML=controls.map((html,i)=>`<section class="svc-board-subgroup"><h3>${['자율기도','음원','영상','Keynote'][i]}</h3><div class="editor"><input style="box-sizing:border-box;width:100%;min-width:0" value="draft-${i}">${html}</div><div class="svc-board-grid"><div style="aspect-ratio:16/9;background:#111;color:white">슬라이드 ${i+1}</div></div></section>`).join('');
    const videoEditor=host.children[2].querySelector('.editor');
    const videoInput=videoEditor.querySelector('input');
    videoEditor.classList.add('svc-reference-media-input');
    const title=document.createElement('label');title.className='svc-presenter-input-field svc-reference-media-title';
    videoInput.before(title);title.append(videoInput);
    const emptyToolbar=document.createElement('div');emptyToolbar.className='svc-reference-media-toolbar';videoEditor.prepend(emptyToolbar);
    const originalMarkup=host.innerHTML;
    const players=[...host.querySelectorAll('.svc-music-player--inline,.svc-input-media-controls,.svc-deck-playback')],inputs=[...host.querySelectorAll('.editor > input,.editor > .svc-reference-media-title > input')],audio=state.serviceMusic.audio;
    const identity=JSON.stringify({source:state.serviceMusic.sourceKey,owner:state.serviceMusic.ownerServiceId,playing:state.serviceMusic.playing});
    for(const theme of ['light','dark'])for(const width of [1000,600,254]){
     document.body.dataset.theme=theme;host.style.width=width+'px';arrangePresenterBoardMediaControls(host);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
     check(host.querySelectorAll('.svc-board-media-rail').length===1,'only decks get a rail');
     check(players.every((x,i)=>x.isConnected&&Boolean(x.closest('.svc-board-media-rail'))===(i>=3)),'transport not moved');
     check(!videoEditor.closest('.svc-board-media-rail')&&videoInput.isConnected,'video name separated from transport');
     check(getComputedStyle(emptyToolbar).display==='none','empty toolbar reserved space');
     check(videoInput.getBoundingClientRect().bottom<=players[2].getBoundingClientRect().top+1,'transport not below name');
     check(players[2].getBoundingClientRect().top-videoInput.getBoundingClientRect().bottom<=15,'excessive gap below media name');
     for(const group of host.querySelectorAll('.svc-board-subgroup')){
      check(group.scrollWidth<=group.clientWidth+1,'overflow '+width+' '+group.querySelector('h3').textContent+' '+group.scrollWidth+'/'+group.clientWidth+' '+[...group.querySelectorAll('*')].filter(x=>x.getBoundingClientRect().right>group.getBoundingClientRect().right+1).map(x=>x.className).join(',')+' dimensions '+[...group.querySelectorAll('.editor,.editor>input,.svc-board-media-layout,.svc-board-media-rail,.svc-music-player,.svc-music-transport,.svc-volume-control,.song-timing-seek,.svc-board-grid')].map(x=>[x.className,x.clientWidth,x.scrollWidth,getComputedStyle(x).minWidth]).join(';'));
      const grid=group.querySelector('.svc-board-grid').getBoundingClientRect(),side=group.querySelector('.svc-board-media-rail');
      if(!side){const audio=group.querySelector('.svc-music-player--inline,[data-input-audio-controls],[data-input-video-controls]');check(audio.getBoundingClientRect().bottom<=grid.top+1,'audio not above slides');continue;}
      const rail=side.getBoundingClientRect();
      check(rail.bottom<=grid.top+1,'deck transport not above slides '+width);
      const layout=side.parentElement.getBoundingClientRect();
      check(Math.abs(layout.left-grid.left)<=1 && Math.abs(layout.right-grid.right)<=1,'deck grid does not use full width '+width);
     }
    }
    const range=players[0].querySelector('input[type=range]');range.focus();const focused=document.activeElement;arrangePresenterBoardMediaControls(host);check(document.activeElement===focused,'focus lost');
    const next=document.createElement('div');next.innerHTML=originalMarkup;arrangePresenterBoardMediaControls(next);
    [...host.querySelectorAll('.svc-board-subgroup')].forEach((current,i)=>patchPresenterControlTree(current,next.children[i]));
    check(document.activeElement===focused&&players.every(x=>x.isConnected),'patch replaced transport/focus');
    check(inputs.every((input,i)=>input.isConnected&&input.value==='draft-'+i),'editor replaced '+inputs.map((input,i)=>[i,input.isConnected,input.value]).join(';'));
    check(state.serviceMusic.audio===audio&&JSON.stringify({source:state.serviceMusic.sourceKey,owner:state.serviceMusic.ownerServiceId,playing:state.serviceMusic.playing})===identity,'player changed');
    check(players[0].querySelector('[data-service-music-action=stop]').textContent.includes('정지'),'unlabeled square');
    host.id='servicePresenterControls';host.dataset.focusView='true';check([...host.querySelectorAll('.svc-board-media-rail')].every(x=>getComputedStyle(x).display==='none'),'focus view exposed controls');delete host.dataset.focusView;host.id='rail-proof';
    refreshIcons(host);host.style.width='1000px';document.body.dataset.theme='dark';return 'PASS all four transports, full-width layout, focus/player/draft identity, shared prayer naming, no output/playback';
   }'''),flush=True)
   if os.environ.get('MINDEX_MEDIA_PROOF_DIR'):page.screenshot(path=os.path.join(os.environ['MINDEX_MEDIA_PROOF_DIR'],engine+'-media-rail.png'))
   b.close()
finally:server.shutdown()
