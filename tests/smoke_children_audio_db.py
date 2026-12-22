"""Children DB ownership, failed-save retry, fresh storage and live-output gating. Offline only."""
import os,io,wave,json,re,threading
from functools import partial
from urllib.parse import urlsplit
os.environ['MINDEX_SMOKE_OFFLINE']='1'
from smoke_app import APP_DIR,MindexSmokeHandler,MindexSmokeServer,sync_playwright,launch_chromium
buf=io.BytesIO()
with wave.open(buf,'wb') as w:
 w.setnchannels(1);w.setsampwidth(2);w.setframerate(8000);w.writeframes(b'\0\0'*8000*20)
fixture=r'''async()=>{
 const sid='children-db-service',service={id:sid,type_id:'fixture',date:'2026-10-18',title:'Fixture'};
 const song={id:'children-db-song',title:'어린이 DB',_relationalVersionsLoaded:true,memo:JSON.stringify({unknown:'preserve',childrenAudioSets:{other:{keep:true}}}),praise_types:['children'],versions:[{id:'children-db-version',name:'기본',_worshipVersionPersisted:true,lyric_signature:'fixture-signature',audio_set:null,is_primary:true,praise_types:['children'],forms:[{id:'v',part_type:'Verse',part_number:1,lyrics:'첫 가사',sort_order:1},{id:'c',part_type:'Chorus',lyrics:'마지막 가사',sort_order:2}]}]};
 const item={id:'children-db-item',service_id:sid,label:'찬양 1',raw_title:song.title,song_id:song.id,version_id:song.versions[0].id,sort_order:10,_worshipSectionKey:'praise',_worshipSectionTitle:'찬양',_worshipElementTemplateModified:true,memo:serializeServiceItemMemo({elementType:'praise',inputMode:'children_audio',outputMode:'lyrics'})};
 state.services=[service];state.serviceTypes=[{id:'fixture',name:'검증'}];state.songs=[song];state.serviceItems={[sid]:[item]};state.selectedServiceId=sid;state.module='presenter';state.loadedWorshipServiceIds=new Set([sid]);state.templateElementSuppressions.clear();state.presenter.serviceId=sid;state.presenter.sourceSignature='';state.presenter.slides=[];state.loading=false;
 renderPresenterControlState=()=>{};publishPresenterState=()=>{};
 window.originalItems=JSON.stringify(state.serviceItems);window.db={id:song.versions[0].id,lyric_signature:'fixture-signature',audio_set:null};window.uploads=0;window.failSave=false;
 state.client={storage:{from(){return {upload:async()=>{uploads++;return {error:null}},getPublicUrl:()=>({data:{publicUrl:location.origin+'/clock.wav'}})}}},from(table){if(table!=='mindex_song_versions')throw Error('wrong owner '+table);let patch=null,filters=[];const q={update(p){if(Object.keys(p).join()!=='audio_set')throw Error('wrong fields');patch=p;return q},eq(k,v){filters.push([k,v]);return q},is(k,v){filters.push([k,v]);return q},async select(){if(failSave)return {error:{message:'injected save failure'}};if(!filters.every(([k,v])=>(k==='audio_set'&&v!==null?JSON.stringify(db[k]):db[k])===v))return {data:[]};Object.assign(db,patch);return {data:[structuredClone(db)]}}};return q;}};

 return {sid,song:structuredClone(song),item:structuredClone(item)};
}'''
class AudioFixtureHandler(MindexSmokeHandler):
 def do_GET(self):
  if urlsplit(self.path).path!='/clock.wav':return super().do_GET()
  # Native media decoding must consume a real HTTP byte stream. Playwright's
  # fulfilled responses can stall Linux WebKit after a backward seek.
  data=buf.getvalue();span=re.fullmatch(r'bytes=(\d+)-(\d*)',self.headers.get('Range',''))
  start=int(span[1]) if span else 0
  end=min(int(span[2]) if span and span[2] else len(data)-1,len(data)-1)
  self.send_response(206 if span else 200)
  self.send_header('Content-Type','audio/wav');self.send_header('Accept-Ranges','bytes')
  if span:self.send_header('Content-Range',f'bytes {start}-{end}/{len(data)}')
  self.send_header('Content-Length',str(end-start+1));self.end_headers()
  try:self.wfile.write(data[start:end+1])
  except (BrokenPipeError,ConnectionResetError):pass
server=MindexSmokeServer(('127.0.0.1',0),partial(AudioFixtureHandler,directory=str(APP_DIR)))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_address[1]}/index.html'
try:
 with sync_playwright() as p:
  for engine in ('chromium','webkit'):
   print(engine,'starting DB audio checks',flush=True)
   b=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
   def load():
    ctx=b.new_context();page=ctx.new_page();page.set_default_timeout(15000)
    # Block every external request, but leave local HTTP media unintercepted.
    page.route(re.compile(r'^https?://(?!'+re.escape(urlsplit(url).netloc)+r'/)'),lambda r:r.abort());page.goto(url+'?mindexSmokeRaw=1');page.wait_for_function("typeof presenterSlidesForService==='function' && !!globalThis.MindexSongTiming && !document.body.classList.contains('ui-booting')")
    page.evaluate(fixture);return ctx,page
   ctx,page=load()
   assert page.evaluate("renderServicePraiseInputModeControl(state.serviceItems[state.selectedServiceId][0],0).includes('DB: 음원')")
   page.evaluate(r'''()=>{
     const service=state.services[0], before=state.songs, manifest=state.hymnScoreManifest;
     const version=(id,fields={})=>({id,name:'기본',forms:[],...fields});
     const song=(id,v)=>({id,title:'동명 찬양',versions:[v]});
     const plain=song('plain',version('plain-v'));
     const lyrics=song('with-lyrics',version('lyrics-v',{forms:[{part_type:'Verse',lyrics:'가사'}]}));
     const audio=song('with-audio',version('audio-v',{audio_set:{audioUrl:'https://example.test/song.mp3',duration:40,audioFingerprint:'fixture'}}));
     const score=song('with-score',version('score-v'));
     state.songs=[plain,lyrics,audio,score];
     state.hymnScoreManifest={'score-v':{slides:[{src:'/score.png'}]}};
     try {
       for (const [mode,expected] of [['children_audio',audio],['score_db',score],['lyrics_db',lyrics]]) {
         const item={label:'찬양 1',raw_title:'동명 찬양',memo:serializeServiceItemMemo({elementType:'praise',inputMode:mode,outputMode: mode==='score_db'?'score':'lyrics'})};
         if(resolveExistingPraiseSongForServiceInput(item.raw_title,item,service)?.id!==expected.id)throw Error(`typed title ${mode}`);
         if(serviceSongPickerResults(item.raw_title,item,service)[0]?.id!==expected.id)throw Error(`picker order ${mode}`);
         applyServiceSongSelectionWithService(item,service);
         if(item.song_id!==expected.id||item.version_id!==expected.versions[0].id)throw Error(`linked record ${mode}`);
         item.song_id=plain.id;item.version_id=plain.versions[0].id;
         // A saved explicit record stays selected in this path.
         item.version_id=null;applyServiceSongSelectionWithService(item,service);
         if(item.song_id!==plain.id)throw Error(`saved explicit record ${mode} changed`);
       }
       const item={label:'찬양 1',raw_title:'동명 찬양',memo:serializeServiceItemMemo({elementType:'praise',inputMode:'children_audio'})};
       state.songs=[plain,lyrics,score];applyServiceSongSelectionWithService(item,service);
       if(item.song_id)throw Error('no compatible audio must leave the title unlinked');
     } finally {state.songs=before;state.hymnScoreManifest=manifest;clearSearchCaches();}
   }''')
   page.evaluate(r'''()=>{
    const sid=state.selectedServiceId,item=state.serviceItems[sid][0],song=state.songs[0],version=song.versions[0];
    const before=structuredClone({memo:item.memo,metadata:version.metadata,audio_set:version.audio_set});
    const profileFor=(forms,slides)=>({enabled:true,audioUrl:location.origin+'/clock.wav',audioName:'기본 음원',audioFingerprint:'fixture',duration:100,
      starts:MindexSongTiming.pagesFor(slides).map((_,index)=>1+index*2),forms:structuredClone(forms),
      sourceSignature:MindexSongTiming.sourceSignature(version),lyricsFingerprint:MindexSongTiming.fingerprint(slides)});
    version.metadata={presenter_form:{forms:['V1','C1','V1','C1','C1'],hint:'V1-C1-V1-C1-C1',strength:'song-default'}};
    const declared=presenterServiceItemFormPreset(version,item,song);
    if(declared.forms.includes('T')||declared.forms.join('-')!=='V1-C1-V1-C1-C1')throw Error('metadata form rewritten for title');
    version.audio_set=null;
    let slides=presenterSlidesForService(sid), pages=MindexSongTiming.pagesFor(slides);
    version.audio_set=profileFor(presenterFormPlanForServiceItem(version,item,song).forms.filter(form=>!form._presenterTitle),slides);
    slides=presenterSlidesForService(sid);
    if(slides.filter(s=>s.type==='song-title').length!==1||MindexSongTiming.pagesFor(slides).length!==pages.length)throw Error('metadata audio form lost independent title');
    if(!MindexSongTiming.pagesFor(slides).every((slide,index)=>slide.syncTimeline?.start===1+index*2))throw Error('metadata form lost matching cues');
    const metadataPageCount=MindexSongTiming.pagesFor(slides).length;
    item.memo=serializeServiceItemMemo({...parseServiceItemMemo(item.memo),formPreset:{forms:['C1','V1'],hint:'C1-V1',strength:'manual'}});
    slides=presenterSlidesForService(sid);pages=MindexSongTiming.pagesFor(slides);
    if(pages.length===metadataPageCount||pages.some(slide=>slide.syncTimeline))throw Error('manual form did not replace stale audio page plan');
    version.audio_set=null;slides=presenterSlidesForService(sid);pages=MindexSongTiming.pagesFor(slides);
    version.audio_set=profileFor(presenterFormPlanForServiceItem(version,item,song).forms.filter(form=>!form._presenterTitle),slides);
    slides=presenterSlidesForService(sid);
    if(slides.filter(s=>s.type==='song-title').length!==1||MindexSongTiming.pagesFor(slides).length!==pages.length)throw Error('manual audio form lost independent title');
    if(!MindexSongTiming.pagesFor(slides).every((slide,index)=>slide.syncTimeline?.start===1+index*2))throw Error('manual form lost matching cues');
    if(serviceItemFormPreset(item).forms.join('-')!=='C1-V1')throw Error('manual form rewritten for title');
    item.memo=before.memo;version.metadata=before.metadata;version.audio_set=before.audio_set;
   }''')
   page.evaluate(r'''()=>{
    const sid=state.selectedServiceId,item=getServiceItems(sid).find(i=>i.id==='children-db-item'),entries=presenterSlidesForService(sid).map(slide=>({slide}));
    const html=renderPresenterBoardItemAudioControls(sid,{item,index:0,timingEntries:entries});
    if(!html.includes('data-song-timing-open')||html.includes('data-service-item-audio-file'))throw Error('children preparation must use DB set editor');
    const before=presenterControlBoardKey(state.services[0],entries.map(e=>e.slide),true);isPresenterOutputWindowOpen=()=>true;
    const after=presenterControlBoardKey(state.services[0],entries.map(e=>e.slide),true);if(before===after)throw Error('live buttons would not refresh');isPresenterOutputWindowOpen=()=>false;
   }''')
   page.evaluate("MindexSongTiming.open('children-db-service','children-db-item')")
   d=page.locator('[data-song-timing-dialog]');assert d.locator('[data-timing-save]').inner_text()=='곡 버전에 저장'
   import math,struct
   pulse=io.BytesIO()
   with wave.open(pulse,'wb') as w:
    w.setnchannels(1);w.setsampwidth(2);w.setframerate(8000)
    w.writeframes(b''.join(struct.pack('<h',int(20000*math.exp(-((i-1600)%4000)/40))) if i>=1600 else b'\0\0' for i in range(160000)))
   d.locator('[data-timing-file]').set_input_files({'name':'pulse.wav','mimeType':'audio/wav','buffer':pulse.getvalue()})
   # Equal-length files need an identity/busy check, not the previous duration.
   page.wait_for_function("""name => {
    const dialog=document.querySelector('[data-song-timing-dialog]');
    return dialog.querySelector('[data-timing-filename]').textContent===name
      && !dialog.querySelector('[data-timing-file]').disabled && dialog.querySelector('audio').duration>19;
   }""", arg="pulse.wav")
   d.locator('[data-beat-analyze]').click()
   page.wait_for_function("document.querySelector('[data-beat-status]').textContent.includes('박자 후보')")
   assert abs(float(d.locator('[data-beat-bpm]').input_value())-120)<1
   assert not d.locator('[data-beat-enabled]').is_checked()
   d.locator('[data-timing-file]').set_input_files({'name':'fixture.wav','mimeType':'audio/wav','buffer':buf.getvalue()})
   # Equal-length files need an identity/busy check, not the previous duration.
   page.wait_for_function("""name => {
    const dialog=document.querySelector('[data-song-timing-dialog]');
    return dialog.querySelector('[data-timing-filename]').textContent===name
      && !dialog.querySelector('[data-timing-file]').disabled && dialog.querySelector('audio').duration>19;
   }""", arg="fixture.wav")
   assert d.locator('[data-beat-bpm]').input_value()==''
   d.locator('[data-beat-analyze]').click()
   page.wait_for_function("document.querySelector('[data-beat-status]').textContent.includes('확신할 수 없어요')")
   assert not d.locator('[data-beat-enabled]').is_checked()
   d.locator('[data-beat-bpm]').fill('120');d.locator('[data-beat-anchor]').fill('0.1');d.locator('[data-beat-enabled]').check()
   page.evaluate("document.querySelector('[data-song-timing-dialog] audio').currentTime=2.23")
   d.locator('[data-timing-stamp="0"]').click()
   assert d.locator('[data-timing-start="0"]').input_value()=='2.1'
   d.locator('[data-timing-nudge="0"][data-delta="0.2"]').click()
   assert d.locator('[data-timing-start="0"]').input_value()=='2.3'
   if os.environ.get('MINDEX_CHILDREN_UI_CAPTURE'):
    assert d.evaluate('(el)=>el.scrollWidth<=el.clientWidth+1')
    d.screenshot(path='/private/tmp/mindex-beat-editor-'+engine+'.png')
    page.set_viewport_size({'width':640,'height':800});page.evaluate("applyTheme('dark')")
    assert d.evaluate('(el)=>el.scrollWidth<=el.clientWidth+1')
    d.screenshot(path='/private/tmp/mindex-beat-editor-narrow-'+engine+'.png')
    page.set_viewport_size({'width':1280,'height':720});page.evaluate("applyTheme('light')")
   for i,t in enumerate([2,8]):d.locator(f'[data-timing-start="{i}"]').fill(str(t))
   page.evaluate('failSave=true');d.locator('[data-timing-save]').click();page.wait_for_function("!document.querySelector('[data-timing-save]').disabled")
   assert 'injected' in d.locator('[data-timing-status]').inner_text()
   assert page.evaluate('uploads')==1
   page.evaluate('failSave=false');d.locator('[data-timing-save]').click();page.wait_for_function("document.querySelector('[data-timing-status]').textContent.includes('이 버전의 음원·전환 시각을 저장했습니다.')")
   print(engine,'DB save/retry passed',flush=True)
   saved=page.evaluate('db');assert page.evaluate('uploads')==1
   assert saved['audio_set']['starts']==[2,8]
   assert not any(form.get('_presenterTitle') for form in saved['audio_set']['forms'])
   assert page.evaluate('JSON.stringify(state.serviceItems)===originalItems')
   assert page.evaluate("JSON.parse(state.songs[0].memo).unknown==='preserve'")
   page.evaluate(r'''async()=>{
    const T=MindexSongTiming,song=state.songs[0],v=song.versions[0],before=db.audio_set;
    db.audio_set={...before,concurrent:'keep'};
    let rejected=false;try{await T.saveToVersion(song,v,{...v.audio_set},T.pagesFor(presenterSlidesForService(state.selectedServiceId)))}catch(e){rejected=true;}
    if(!rejected || !db.audio_set.concurrent)throw Error('concurrent edit overwritten');db.audio_set=before;
   }''')
   print(engine,'opening independent storage context',flush=True)
   ctx.close();ctx,page=load()
   page.evaluate("db=>{window.db=db;state.songs[0].versions[0].audio_set=db.audio_set}",saved)
   page.evaluate(r'''async()=>{
    const T=MindexSongTiming,sid=state.selectedServiceId,item=state.serviceItems[sid][0];
    const pages=T.pagesFor(presenterSlidesForService(sid));
    if(JSON.stringify(pages.map(s=>s.syncTimeline?.start))!=='[2,8]')throw Error('fresh DB restore');
    if(!T.audioFor(pages,item.id)?.url.endsWith('/clock.wav'))throw Error('manager audio');
    let entries=pages.map(slide=>({slide}));
    if(T.controls(sid,entries).includes('data-song-timing-play'))throw Error('offline autoplay button');
    await T.play(sid,item.id);if(state.serviceMusic.playing)throw Error('offline playback');
    isPresenterOutputWindowOpen=()=>true;
    if(!T.controls(sid,entries).includes('data-song-timing-play'))throw Error('live autoplay hidden');
    state.presenter.serviceId='other';await T.play(sid,item.id);if(state.serviceMusic.playing)throw Error('wrong service playback');state.presenter.serviceId=sid;
    const m=item.memo;item.memo=serializeServiceItemMemo({...parseServiceItemMemo(m),inputMode:'lyrics_db'});
    if(presenterSlidesForService(sid).some(s=>s.syncTimeline))throw Error('ordinary lyrics activated audio');item.memo=m;
    refs.detailPane.innerHTML=T.controls(sid,entries);
   }''')
   page.evaluate(r'''()=>{
    const sid=state.selectedServiceId;
    state.presenter.slides=presenterSlidesForService(sid);
    state.presenter.index=state.presenter.slides.findIndex(s=>s.type==='song-title' && s.syncTimeline?.intro);
    if(state.presenter.index<0)throw Error('missing title');
    const original=MindexSongTiming.play;let calls=0;MindexSongTiming.play=()=>{calls++};
    const titleIndex=state.presenter.index;
    const key=(extra={})=>handlePresenterShortcut(new KeyboardEvent('keydown',{key:'p',code:'KeyP',...extra}));
    key({ctrlKey:true});key({isComposing:true});key({repeat:true});
    state.presenter.index++;key();state.presenter.index=titleIndex;
    isPresenterOutputWindowOpen=()=>false;key();isPresenterOutputWindowOpen=()=>true;
    if(calls)throw Error('unsafe P started playback');
    key();if(calls!==1)throw Error('title P failed');
    const input=document.createElement('input');refs.detailPane.append(input);input.focus();
    input.dispatchEvent(new KeyboardEvent('keydown',{key:'p',code:'KeyP',bubbles:true}));
    if(calls!==1)throw Error('typing P started playback');input.remove();
    if(playPresenterChildrenTitle({serviceId:sid,index:titleIndex,groupId:'stale'}))throw Error('stale output shortcut accepted');
    state.presenter.outputSessionId='children-audio-output';
    state.presenter.outputClientId='children-audio-client';
    MindexPresenterLifetime.claim(state.presenter.outputSessionId);
    handlePresenterControllerMessage({type:'presenter-control',action:'children-play',outputSessionId:state.presenter.outputSessionId,clientId:state.presenter.outputClientId,serviceId:sid,index:titleIndex,groupId:state.presenter.slides[titleIndex].syncTimeline.groupId});
    if(calls!==2)throw Error('output title P not routed to controller');
    state.serviceMusic.pending=true;key();state.serviceMusic.pending=false;
    if(calls!==2)throw Error('pending audio restarted');
    MindexSongTiming.play=original;
    const button=document.createElement('button');button.className='svc-slide-thumb';button.dataset.presenterIndex=titleIndex;button.dataset.serviceId=sid;button.id='title-key-test';refs.detailPane.append(button);button.focus();
   }''')
   if os.environ.get('MINDEX_CHILDREN_UI_CAPTURE'):
    page.evaluate(r'''()=>{
     const sid=state.selectedServiceId,item=getServiceItems(sid).find(i=>i.id==='children-db-item');
     window.keyTestMarkup=refs.detailPane.innerHTML;
     const slides=presenterSlidesForService(sid).map((slide,index)=>({slide,index}));
     refs.detailPane.innerHTML=renderPresenterBoardSubgroupInputControls(sid,{id:item.id,slides});
    }''')
    page.add_style_tag(content='#bootLoadingOverlay,.boot-loading-overlay { display:none !important; }')
    page.locator('.svc-board-subgroup-controls').screenshot(path='/private/tmp/mindex-children-input-'+engine+'.png')
    page.evaluate("refs.detailPane.innerHTML=keyTestMarkup;document.getElementById('title-key-test').focus()")
   page.evaluate("""()=>{
    warmPresenterServiceAssets(state.selectedServiceId);
    const src=state.presenter.slides[state.presenter.index].syncTimeline.audioSrc;
    window.preparedTitleAudio=presenterPreparedAudio.get(src);
    if(!preparedTitleAudio || !preparedTitleAudio.paused || state.serviceMusic.playing)throw Error('title audio not prepared silently');
    window.preparedLoads=0;
    const load=preparedTitleAudio.load.bind(preparedTitleAudio);
    preparedTitleAudio.load=()=>{preparedLoads++;return load()};
   }""")
   page.wait_for_function("preparedTitleAudio.readyState>=2")
   page.evaluate("""()=>{window.realPresenterAction=runPresenterAction;window.pPlaybackJumps=0;runPresenterAction=(action,...args)=>{if(action==='jump')pPlaybackJumps++;return realPresenterAction(action,...args)}}""")
   page.keyboard.press('p')
   page.wait_for_function('state.serviceMusic.playing && state.serviceMusic.audio.currentTime>0')
   assert page.evaluate("state.serviceMusic.audio===preparedTitleAudio && preparedLoads===0 && pPlaybackJumps===0")
   page.evaluate("runPresenterAction=realPresenterAction;void 0")
   page.evaluate("""()=>{const sid=state.selectedServiceId,item=getServiceItems(sid).find(i=>i.id==='children-db-item'),h=document.createElement('aside');h.id='live-audio-header';h.style.cssText='position:fixed;top:0;left:0;width:540px;max-width:100vw;z-index:9999;background:var(--ui-surface-panel);padding:10px;box-sizing:border-box';h.innerHTML=renderPresenterBoardItemAudioControls(sid,{item,index:0,timingEntries:state.presenter.slides.map(slide=>({slide}))},{manager:true});document.body.append(h);window.audioHeaderBefore=JSON.stringify({songs:state.songs,items:state.serviceItems});window.liveAudio=state.serviceMusic.audio;window.loadCount=0;window.realLoad=liveAudio.load;liveAudio.load=function(){loadCount++;return realLoad.call(this)};MindexSongTiming.updateTransport(liveAudio)}""")
   header=page.locator('#live-audio-header');bar=header.locator('[data-song-timing-seek]')
   assert header.locator('audio').count()==0
   assert not bar.is_disabled(), 'auto-sync source with empty ownerServiceId must still own its service header'
   first=float(bar.input_value())
   page.wait_for_function("Number(document.querySelector('#live-audio-header [data-song-timing-seek]').value)>"+str(first+.15))
   assert '남은' in header.locator('[data-song-timing-clock]').inner_text()
   page.wait_for_function('liveAudio.currentTime>=0.75')
   header.locator('[data-input-audio-controls] .svc-music-toggle').click();page.wait_for_function('!state.serviceMusic.playing && liveAudio.paused')
   paused=page.evaluate("""() => {
     const clock=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'currentTime');
     window.resumeSeeks=[];
     Object.defineProperty(liveAudio,'currentTime',{configurable:true,
       get(){return clock.get.call(this)},set(value){resumeSeeks.push(value);clock.set.call(this,value)}});
     return liveAudio.currentTime;
   }""")
   header.locator('[data-input-audio-controls] .svc-music-toggle').click();page.wait_for_function('state.serviceMusic.playing && !liveAudio.paused')
   assert page.evaluate("state.serviceMusic.mode==='presenter-audio' && state.serviceMusic.audio===liveAudio && loadCount===0")
   # WebKit can report a slightly earlier native clock sample immediately after play().
   # Catch a restart as well as any application seek to a different playback position.
   assert abs(page.evaluate('liveAudio.currentTime')-paused)<0.12
   page.wait_for_function('paused=>liveAudio.currentTime>paused+0.1',arg=paused)
   assert page.evaluate('resumeSeeks.length===0 && loadCount===0')
   page.evaluate("()=>{delete liveAudio.currentTime}")
   bar.evaluate("e=>{e.value=2.2;e.dispatchEvent(new Event('input',{bubbles:true}))}")
   page.wait_for_function('liveAudio.currentTime>=2.2 && liveAudio.currentTime<4')
   page.evaluate("()=>{const h=document.createElement('aside');h.id='other-audio-header';h.innerHTML=renderPresenterInputAudioControls(state.serviceMusic.sourceKey,'다른 예배','other-service','children-db-item',true)+renderPresenterInputAudioControls(state.serviceMusic.sourceKey,'다른 순서',state.selectedServiceId,'other-element',true);document.body.append(h);MindexSongTiming.updateTransport(liveAudio)}")
   assert page.locator('#other-audio-header [data-song-timing-seek]').evaluate_all('es=>es.every(e=>e.disabled)')
   assert page.evaluate('JSON.stringify({songs:state.songs,items:state.serviceItems})===audioHeaderBefore')
   header.screenshot(path=f'/tmp/mindex-inline-audio-{engine}.png')
   page.locator('#other-audio-header').evaluate('e=>e.remove()');header.evaluate('e=>e.remove()')
   page.evaluate('liveAudio.load=realLoad;void 0')

   page.evaluate(r'''()=>{
    const sid=state.selectedServiceId,audio=state.serviceMusic.audio;audio.currentTime=.25;
    runPresenterAction('next',sid,{scroll:false});
    const intro=state.presenter.slides.find(s=>s.syncTimeline?.intro);
    intro.hiddenInPresentation=true;
    if(MindexSongTiming.resumeAutoSync(sid))throw Error('hidden title restored');
    intro.hiddenInPresentation=false;const serial=state.serviceMusic.playSerial;
    if(!MindexSongTiming.resumeAutoSync(sid) || !state.presenter.slides[state.presenter.index]?.syncTimeline?.intro)throw Error('intro resume failed');
    if(audio.currentTime<.25 || state.serviceMusic.playSerial!==serial)throw Error('intro resume reset audio');
   }''')
   page.evaluate(r"""async()=>{
    const sid=state.selectedServiceId,audio=state.serviceMusic.audio;
    const before=JSON.stringify({services:state.services,songs:state.songs,items:state.serviceItems});
    const index=state.presenter.index,serial=state.serviceMusic.playSerial,time=audio.currentTime;
    runPresenterAction('jump',sid,{index:-1,scroll:false});
    if(!state.presenter.safetyBlank||audio.paused)throw Error('blackout paused audio');
    runPresenterAction('jump',sid,{index,scroll:false});
    const build=buildLiveScriptureSlide;
    state.presenterScriptureDrafts||={};state.presenterScriptureDrafts[sid]='Fixture scripture';
    try{
      buildLiveScriptureSlide=async()=>({id:'temporary-scripture',type:'scripture',title:'Fixture scripture',text:'Fixture body'});
      await runLiveScriptureAction('show',sid);
      if(!state.presenter.liveScripture.active||state.presenter.index!==index||audio.paused)throw Error('live scripture changed song position/audio');
      await runLiveScriptureAction('clear',sid);
      if(state.presenter.liveScripture.active||state.presenter.index!==index||audio.paused)throw Error('scripture return changed song position/audio');
    }finally{buildLiveScriptureSlide=build;}
    if(audio.currentTime<time||state.serviceMusic.playSerial!==serial)throw Error('temporary output restarted audio');
    if(JSON.stringify({services:state.services,songs:state.songs,items:state.serviceItems})!==before)throw Error('temporary output changed authored service');
    if(!MindexSongTiming.resumeAutoSync(sid))throw Error('temporary output could not return to audio clock');
   }""")
   page.evaluate('state.serviceMusic.audio.currentTime=7.2');page.wait_for_function('state.presenter.slides[state.presenter.index]?.syncTimeline?.page===2')
   page.evaluate("runPresenterAction('prev',state.selectedServiceId,{scroll:false});window.manualIndex=state.presenter.index;window.manualTime=state.serviceMusic.audio.currentTime")
   page.wait_for_function('state.serviceMusic.audio.currentTime>manualTime+.3')
   page.evaluate("if(state.serviceMusic.audio.paused || state.presenter.index!==manualIndex || !state.serviceMusic.autoSyncSuspended)throw Error('manual navigation interrupted music or snapped back')")
   page.evaluate("state.serviceMusic.audio.currentTime=8.5")
   page.wait_for_function('state.serviceMusic.audio.currentTime>8.7')
   page.evaluate(r'''()=>{
    const T=MindexSongTiming,sid=state.selectedServiceId;
    window.resumeTime=state.serviceMusic.audio.currentTime;window.resumeSerial=state.serviceMusic.playSerial;
    state.presenter.safetyBlank=true;if(T.resumeAutoSync(sid))throw Error('blank resumed');state.presenter.safetyBlank=false;
    const source=state.serviceMusic.sourceKey;state.serviceMusic.sourceKey='wrong';if(T.resumeAutoSync(sid))throw Error('wrong source resumed');state.serviceMusic.sourceKey=source;
    if(T.resumeAutoSync('wrong-service'))throw Error('wrong service resumed');
    const group=state.serviceMusic.timingGroupId;state.serviceMusic.timingGroupId='other-occurrence';
    if(T.resumeAutoSync(sid))throw Error('same audio from another occurrence resumed');state.serviceMusic.timingGroupId=group;
    if(T.resumeAutoSync(sid,{serviceId:sid,index:state.presenter.index,groupId:'stale'}))throw Error('stale R accepted');
    // A stale timer must obey the same owner checks as explicit R, even when
    // both occurrences reuse identical audio bytes and suspension is off.
    const index=state.presenter.index,owner=state.serviceMusic.ownerServiceId;
    state.serviceMusic.autoSyncSuspended=false;
    for(const invalid of ['group','owner','pending']){
      state.serviceMusic.timingGroupId=invalid==='group'?'other-occurrence':group;
      state.serviceMusic.ownerServiceId=invalid==='owner'?'other-service':owner;
      state.serviceMusic.pending=invalid==='pending';
      if(syncServiceMusicSyncedLyricsWithCurrentTime() || state.presenter.index!==index)throw Error('stale '+invalid+' drove output');
    }
    state.serviceMusic.timingGroupId=group;state.serviceMusic.ownerServiceId=owner;
    state.serviceMusic.pending=false;state.serviceMusic.autoSyncSuspended=true;

    const input=document.createElement('input');refs.detailPane.append(input);input.focus();
    input.dispatchEvent(new KeyboardEvent('keydown',{key:'r',code:'KeyR',bubbles:true}));
    if(!state.serviceMusic.autoSyncSuspended)throw Error('typing R resumed');input.remove();
    isPresenterOutputWindowOpen=()=>false;if(T.resumeAutoSync(sid))throw Error('offline R accepted');isPresenterOutputWindowOpen=()=>true;
    document.getElementById('title-key-test').focus();
   }''')
   page.keyboard.press('r')
   page.wait_for_function('!state.serviceMusic.autoSyncSuspended && state.presenter.slides[state.presenter.index]?.syncTimeline?.page===2')
   page.evaluate("if(state.serviceMusic.audio.currentTime<resumeTime || state.serviceMusic.playSerial!==resumeSerial)throw Error('R restarted or sought audio');runPresenterAction('prev',state.selectedServiceId,{scroll:false});window.manualIndex=state.presenter.index")
   page.evaluate("MindexSongTiming.updateTransport(state.serviceMusic.audio)")
   page.locator('.global-playback-trigger').click()
   page.locator('[data-song-timing-resume]').click()
   page.locator('[popovertargetaction=hide][popovertarget=globalPlaybackPanel]').click()
   page.wait_for_function('!state.serviceMusic.autoSyncSuspended && state.presenter.slides[state.presenter.index]?.syncTimeline?.page===2')
   page.evaluate("runPresenterAction('prev',state.selectedServiceId,{scroll:false});window.manualIndex=state.presenter.index")
   page.evaluate("if(state.presenter.index!==manualIndex)throw Error('seek re-enabled auto sync');stopServiceMusicPlayback({render:false});const resume=document.createElement('button');resume.id='resume-test';resume.textContent='resume';resume.onclick=()=>runServiceMusicAction('toggle');refs.detailPane.prepend(resume)")
   page.locator('#resume-test').click()
   try:page.wait_for_function('state.serviceMusic.playing && !state.serviceMusic.audio.paused')
   except Exception:
    print(engine,'resume diagnostic',page.evaluate("JSON.stringify({playing:state.serviceMusic.playing,pending:state.serviceMusic.pending,paused:state.serviceMusic.audio.paused,time:state.serviceMusic.audio.currentTime,seeking:state.serviceMusic.audio.seeking,ready:state.serviceMusic.audio.readyState,network:state.serviceMusic.audio.networkState,ended:state.serviceMusic.audio.ended,mode:state.serviceMusic.mode,source:state.serviceMusic.sourceKey,owner:state.serviceMusic.ownerServiceId,slotOwned:serviceMusicSourceIsSlotOwned(),slide:state.presenter.index,manualIndex,toast:document.querySelector('#toast')?.textContent})"),flush=True)
    raise
   page.evaluate("if(!state.serviceMusic.autoSyncSuspended || state.presenter.index!==manualIndex)throw Error('resume re-enabled auto sync')")
   page.evaluate("window.mediaTrace=[];['play','playing','pause','waiting','seeking','seeked','error','abort','ended'].forEach(type=>state.serviceMusic.audio.addEventListener(type,()=>mediaTrace.push({type,time:state.serviceMusic.audio.currentTime,paused:state.serviceMusic.audio.paused})))")
   page.evaluate('isPresenterOutputWindowOpen=()=>false;startPresenterOutputWindowMonitor(state.selectedServiceId)')
   page.wait_for_function('!state.serviceMusic.playing')
   page.evaluate("isPresenterOutputWindowOpen=()=>true")
   page.locator('[data-song-timing-play]').click()
   try:page.wait_for_function('state.serviceMusic.playing')
   except Exception:
    print(engine,page.evaluate('JSON.stringify({trace:mediaTrace,playing:state.serviceMusic.playing,pending:state.serviceMusic.pending,ready:state.serviceMusic.audio.readyState,network:state.serviceMusic.audio.networkState,source:state.serviceMusic.sourceKey,service:state.presenter.serviceId,toast:document.querySelector("#toast")?.textContent})'),flush=True)
    raise
   page.evaluate("if(state.serviceMusic.autoSyncSuspended)throw Error('explicit restart did not re-enable sync')")
   page.evaluate(r'''async()=>{
    const music=state.serviceMusic, previous=state.presenter.index;
    const render=renderPresenterControlState, update=updateServiceMusicTransportControls;
    let boards=0,controls=0;
    renderPresenterControlState=()=>{boards++};
    updateServiceMusicTransportControls=()=>{controls++;update()};
    try {
     if(music.mode!=='presenter-audio')throw Error('expected timed audio');
     music.audio.pause();
     music.audio.dispatchEvent(new Event('ended'));
     if(boards||!controls||state.presenter.index!==previous||music.playing||music.pending||music.sourceKey)
      throw Error('completion must only reset transport and hold last lyric');
    } finally {renderPresenterControlState=render;updateServiceMusicTransportControls=update}
    await MindexSongTiming.play(state.selectedServiceId,'children-db-item');
    if(!music.playing)throw Error('restart after completion failed');
    const p=state.presenter, service=state.services.find(s=>s.id===p.serviceId);
    const type=service.type_id, start=p.index, deck=p.slides, oldSerial=music.playSerial, outgoing=music.audio;
    try {
     service.type_id='children';
     const current=deck[start], sync=current.syncTimeline;
     p.slides=[current,{...current,id:'other',syncTimeline:{...sync,groupId:'other'}}];
     p.index=0;
     suspendServiceMusicAutoSync();
     const check=()=>syncServiceMusicWithPresenterContext(p.serviceId,{render:false});
     check();
     if(music.audio.paused||!music.autoSyncSuspended)throw Error('same song interrupted');
     p.index=1;p.safetyBlank=true;check();p.safetyBlank=false;
     if(music.audio.paused)throw Error('temporary blank interrupted audio');
     music.mode='manual';check();music.mode='presenter-audio';
     if(music.audio.paused)throw Error('manual BGM interrupted');
     check();
     if(!outgoing.paused||music.audio||music.sourceKey||music.pending||music.playing||music.timingGroupId)
      throw Error('same file in another song occurrence kept playing');
     confirmServiceMusicPlayback({paused:false,ended:false},oldSerial);
     if(music.playing)throw Error('late play revived previous group');
    } finally {service.type_id=type;p.slides=deck;p.index=start;p.safetyBlank=false}
    await MindexSongTiming.play(state.selectedServiceId,'children-db-item');
    if(!music.playing)throw Error('restart after manual exit failed');
    stopPresenterOutput(state.selectedServiceId);if(state.serviceMusic.playing)throw Error('output stop left sync audio playing');
    const serial=state.serviceMusic.playSerial;state.serviceMusic.pending=true;
    state.serviceMusic.audio.dispatchEvent(new Event('ended'));
    confirmServiceMusicPlayback({paused:false,ended:false},serial);
    if(state.serviceMusic.pending || state.serviceMusic.playing)throw Error('late play completion revived ended audio');
    const song=state.songs[0],sid=state.selectedServiceId,item=getServiceItems(sid)[0];
    const originalSong=JSON.stringify(song),originalItem=JSON.stringify(item);
    const version=song.versions[0];
    const alternate={...structuredClone(version),id:'alternate-audio-version',name:'다른 음원 판본',is_primary:false,
      forms:version.forms.map((form,index)=>({...form,id:'alternate-form-'+index,lyrics:'다른 가사 '+index})),audio_set:null};
    song.versions.push(alternate);item.version_id=alternate.id;
    const alternateSlides=presenterSlidesForService(sid);
    alternate.audio_set={...structuredClone(version.audio_set),forms:structuredClone(alternate.forms),
      sourceSignature:MindexSongTiming.sourceSignature(alternate),lyricsFingerprint:MindexSongTiming.fingerprint(alternateSlides),
      starts:[4,12],audioFingerprint:'alternate-audio-hash'};
    const selected=presenterSlidesForService(sid).filter(s=>s.syncTimeline&&!s.syncTimeline.intro);
    if(selected.length!==2||selected[0].syncTimeline.start!==4||!selected[0].text.includes('다른 가사'))throw Error('wrong version lyrics/timing selected');
    item.version_id=version.id;
    const restored=presenterSlidesForService(sid).filter(s=>s.syncTimeline&&!s.syncTimeline.intro);
    if(restored.length!==2||restored[0].syncTimeline.start!==version.audio_set.starts[0]||restored[0].text.includes('다른 가사'))throw Error('version switch retained other profile');
    song.versions.pop();
    if(JSON.stringify(song)!==originalSong||JSON.stringify(item)!==originalItem)throw Error('version switching mutated authored content');
    song.versions[0].forms[0].lyrics='changed';
    if(presenterSlidesForService(state.selectedServiceId).some(s=>s.syncTimeline))throw Error('stale DB lyrics');
   }''')
   print(engine,'PASS children DB save/retry/fresh-context playback, owner isolation, live gating and stale lyrics')
   ctx.close();b.close()
finally:server.shutdown();server.server_close()
