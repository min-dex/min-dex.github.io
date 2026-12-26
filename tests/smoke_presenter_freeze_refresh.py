"""Offline freeze/navigation and read-only staged refresh; no real output/media."""
import os
import io, wave
from pathlib import Path
os.environ['MINDEX_SMOKE_OFFLINE']='1'
from smoke_app import launch_chromium,start_local_app_server,sync_playwright
wave_data=io.BytesIO()
with wave.open(wave_data,'wb') as wav:
 wav.setnchannels(1);wav.setsampwidth(2);wav.setframerate(8000);wav.writeframes(b'\0\0'*(8000*8))
server,url=start_local_app_server()
try:
 with sync_playwright() as pw:
  for engine in ('chromium','webkit'):
   browser=launch_chromium(pw) if engine=='chromium' else pw.webkit.launch()
   page=browser.new_page();page.route('**/*supabase*/**',lambda r:r.abort())
   page.goto(url+'?mindexSmokeRaw=1');page.wait_for_function("!!globalThis.MindexPresenterRefresh && !document.body.classList.contains('ui-booting')")
   page.route('**/freeze-audio-fixture.wav',lambda r:r.fulfill(body=wave_data.getvalue(),content_type='audio/wav'))
   page.route('**/freeze-video-fixture.webm',lambda r:r.fulfill(body=(Path(__file__).parent/'fixtures/praise-background.webm').read_bytes(),content_type='video/webm'))
   print(engine,page.evaluate('''async()=>{
    const check=(v,m)=>{if(!v)throw Error(m)};
    const sid=crypto.randomUUID(),eid=crypto.randomUUID();
    const service={id:sid,type_id:'fixture',date:'2000-01-01',title:'Fixture',_worshipSourceRef:{}};
    state.services=[service];state.selectedServiceId=sid;state.songs=[];state.module='presenter';
    state.serviceTypes=[{id:'fixture',name:'시험'}];state.dirty.service=false;state.dirty.song=false;state.dirty.forms=false;
    state.dirtyServiceElementIds.clear();state.dirtyServiceStructureIds.clear();
    const item=normalizeServiceItem({id:eid,service_id:sid,label:'설교',raw_title:'이전 제목',assignee:'담당자',
      _worshipSectionKey:'sermon',_worshipSectionTitle:'설교',_worshipSlotKey:'test.0',_worshipElementTemplateModified:true,
      memo:serializeServiceItemMemo({elementType:'title_person',inputMode:'text'})},0);
    const rows=buildWorshipPersistenceRows(service,[item],{}, {},{elementTypedStateColumns:{inputMode:true,contentState:true}});
    let remote={revision:'2',service:{id:sid,service_type_id:'fixture',service_date:'2000-01-01',title:'Fixture',source_ref:{}},...structuredClone(rows)};
    state.worshipSections=structuredClone(rows.sections);state.worshipElements=structuredClone(rows.elements);
    state.serviceItems={[sid]:groupWorshipElements(rows.sections,rows.elements)[sid]};state.loadedWorshipServiceIds=new Set([sid]);
    preparePresenterService(sid);state.presenter.outputWindow={closed:false,postMessage(){}};state.presenter.outputSessionId='freeze-fixture';
    state.presenter.outputGeneration=5;state.presenter.channel=null;
    const originalSlides=JSON.stringify(state.presenter.slides),originalItems=JSON.stringify(state.serviceItems[sid]);
    let reads=0,adopts=0,failure=false,delay=null;
    const atomic={pending:()=>null,read:async(id,options)=>{reads++;check(id===sid&&options.adopt===false,'read must be service scoped and unadopted');if(delay)await delay;if(failure)throw Error('offline fixture');return structuredClone(remote)},adoptRemote:()=>{adopts++}};
    worshipAtomicClient=async()=>atomic;MindexPresenterFreshness.freshSongs=async()=>[];
    state.client={fixture:true};state.config.url='https://fixture.invalid';
    const originalRender=renderPresenterControlState;renderPresenterControlState=()=>{};
    const audio=new Audio('/freeze-audio-fixture.wav');audio.muted=true;audio.loop=true;await audio.play();audio.currentTime=.375;
    const audioStart=audio.currentTime;
    state.serviceMusic.audio=audio;state.serviceMusic.playing=true;state.serviceMusic.autoSyncSuspended=true;
    state.serviceMusic.ownerServiceId=sid;state.serviceMusic.sourceKey='fixture.wav';state.serviceMusic.mode='presenter-audio';
    const transport=publishPresenterPayload;const sent=[];publishPresenterPayload=(payload,options)=>{sent.push(structuredClone(payload));transport(payload,options)};
    // Live navigation must remain held, including output-side local actions.
    runPresenterAction('freeze',sid);check(MindexPresenterRefresh.frozen(sid),'manual freeze missing');
    const frozen=MindexPresenterRefresh.payload(presenterStatePayload());
    check(frozen.outputFrozen,'transport freeze flag missing');
    runPresenterAction('last',sid);check(JSON.stringify(state.presenter.slides)===originalSlides&&state.presenter.index===frozen.index,'navigation moved held output');
    check(applyPresenterActionToPayload(frozen,'next').index===frozen.index,'output-side navigation bypassed freeze');
    runPresenterAction('blackout',sid);check(state.presenter.safetyBlank,'freeze blocked safety');
    runPresenterAction('blackout',sid);check(!state.presenter.safetyBlank,'freeze blocked safety restore');
    const dom=document.createElement('main');dom.className='presenter-output-root';dom.innerHTML='<div class="presenter-output-layer is-active"><video muted></video></div>';
    const video=dom.querySelector('video');video.muted=true;video.loop=true;video.playsInline=true;video.src='/freeze-video-fixture.webm';document.body.append(dom);await video.play();
    let loadStarts=0;video.addEventListener('loadstart',()=>loadStarts++);
    MindexPresenterRefresh.output(dom,{...frozen,outputFrozen:false});
    check(MindexPresenterRefresh.output(dom,frozen)&&dom.querySelector('video')===video,'freeze replaced running video node');
    const loadingStage=document.createElement('main');
    loadingStage.innerHTML='<div class="presenter-output-layer is-active"><video class="presenter-video"></video></div>';
    let catchUpCalls=0;
    const originalCatchUp=presenterVideoTimelineCatchUp;
    presenterVideoTimelineCatchUp=()=>{catchUpCalls++;return null;};
    const loadingVideo={elementType:'video',layout:'media'};
    const loadingNode=loadingStage.querySelector('video');
    MindexPresenterRefresh.output(loadingStage,{...frozen,outputFrozen:false});
    bindPresenterVideoTimelineCatchUp(loadingStage,frozen,loadingVideo);
    loadingNode.dispatchEvent(new Event('loadedmetadata'));
    check(catchUpCalls===1,'video metadata fixture did not exercise the timeline');
    bindPresenterVideoTimelineCatchUp(loadingStage,frozen,loadingVideo);
    MindexPresenterRefresh.output(loadingStage,frozen);
    loadingNode.dispatchEvent(new Event('loadedmetadata'));
    presenterVideoTimelineCatchUp=originalCatchUp;
    check(catchUpCalls===1,'late video metadata moved the frozen timeline');
    const stage=document.createElement('main');stage.id='presenterOutputRoot';stage.className='presenter-output-root';document.body.append(stage);
    const output={...frozen,outputFrozen:false,chromakey:false,backgroundImages:[],backgroundImage:'',slides:[{id:'held',type:'title-content',elementType:'title_content',layout:'center_text',title:'현재 송출',bodyText:'보존'}],index:0};
    renderPresenterOutput(output);await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
    const active=stage.querySelector('.presenter-output-layer.is-active');check(active,'fixture output not painted');
    const content=active.firstElementChild;
    presenterTools.receive({outputSessionId:output.outputSessionId,key:presenterTools.key(sid,0,output.slides[0],false),
      model:{zoom:1.25,x:0,y:0,lines:[],spot:null}},output.outputSessionId);
    check(stage.style.scale==='1.25','presenter tool fixture did not set zoom');
    renderPresenterOutput({...output,outputFrozen:true,slides:[{...output.slides[0],title:'다음 화면'}]});
    check(stage.querySelector('.is-active')===active && stage.textContent.includes('현재 송출') && !stage.textContent.includes('다음 화면'),'frozen output repainted');
    const inserted={id:'added-citation',type:'scripture',elementType:'scripture_text',layout:'lower_bar_text',
      title:'마태복음 5:45',text:'추가한 말씀',citationQuickInsert:true};
    const updated={...output,index:1,slides:[inserted,output.slides[0]]};
    renderPresenterOutput(updated);
    check(stage.querySelector('.is-active')===active && active.firstElementChild===content && stage.style.scale==='1.25',
      'releasing freeze after citation insertion rebuilt the unchanged mounted slide');
    let shown;
    renderPresenterOutput({...updated,index:0},{onCitationDisplayed:receipt=>{shown=receipt}});
    await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
    check(document.getElementById('presenterOutputRoot')===stage && shown?.slideId==='added-citation'
      && stage.querySelector('.is-active').textContent.includes('추가한 말씀'),'citation did not update the existing output');
    const frameText=async(selector)=>{
      for(let i=0;i<30;i++){
        await new Promise(requestAnimationFrame);
        const node=stage.querySelector('.is-active '+selector);
        if(node) return node.textContent;
      }
      return null;
    };
    const reading={...inserted,id:'reading',outputContext:'clean',scriptureContext:'reading',
      citationQuickInsert:false,translationLabel:'개역개정'};
    const readingOutput={...output,slides:[reading]};
    renderPresenterOutput(readingOutput);
    check(await frameText('.presenter-scripture-reading-version')==='개역개정','initial reading translation missing');
    renderPresenterOutput({...readingOutput,slides:[{...reading,translationLabel:'새번역'}]});
    check(await frameText('.presenter-scripture-reading-version')==='새번역','same-slide refresh kept a stale translation label');
    const sermon={id:'sermon-heading',type:'title',elementType:'title_assignee',layout:'lower_bar_text',
      outputContext:'clean',sectionKey:'sermon',title:'설교',contentTitle:'예배',sermonSubtitle:'이전 부제',assignee:'담당자'};
    const sermonOutput={...output,slides:[sermon]};
    renderPresenterOutput(sermonOutput);
    check(await frameText('.presenter-sermon-subtitle')==='이전 부제','initial sermon subtitle missing');
    renderPresenterOutput({...sermonOutput,slides:[{...sermon,sermonSubtitle:'새 부제'}]});
    check(await frameText('.presenter-sermon-subtitle')==='새 부제','same-slide refresh kept a stale sermon subtitle');
    const centered=normalizeCleanPresenterSlideLayout({...sermon,sermonSubtitle:'믿음의 1법칙'});
    renderPresenterOutput({...output,slides:[centered]});
    check(await frameText('.presenter-title-content .presenter-sermon-subtitle')==='믿음의 1법칙','centered sermon subtitle missing');
    renderPresenterOutput({...output,chromakey:true,slides:[{...sermon,outputContext:'chromakey',sermonSubtitle:'부제 탭'}]});
    check(await frameText('.presenter-sermon-subtitle-tab')==='부제 탭','chromakey sermon subtitle missing');
    stage.remove();clearPresenterOutputAutoAdvanceTimer();
    // A successful refresh preserves a manually engaged freeze.
    remote.service.title='갱신한 예배명';
    check(await MindexPresenterRefresh.refresh(sid),'manual refresh failed');
    check(state.services[0].title==='갱신한 예배명','fresh aggregate was not adopted');
    check(state.serviceMusic.audio===audio&&audio.currentTime>=audioStart&&!audio.paused,'refresh reset audio');
    check(dom.querySelector('video')===video&&!video.paused&&loadStarts===0,'refresh recreated/reloaded the running video');
    check(reads===1&&adopts===1&&MindexPresenterRefresh.frozen(sid),'manual freeze not retained');
    runPresenterAction('freeze',sid);check(!MindexPresenterRefresh.frozen(sid),'manual unfreeze missing');
    // Failed reads leave every authored/local row intact and auto-unfreeze.
    const before=JSON.stringify({items:state.serviceItems[sid],sections:state.worshipSections,elements:state.worshipElements});failure=true;
    check(!await MindexPresenterRefresh.refresh(sid),'failed read accepted');
    check(!MindexPresenterRefresh.frozen(sid)&&before===JSON.stringify({items:state.serviceItems[sid],sections:state.worshipSections,elements:state.worshipElements}),'failed refresh mutated data or held output');failure=false;
    // A user edit arriving during a read wins and must never be adopted over.
    let release;delay=new Promise(resolve=>release=resolve);
    const pending=MindexPresenterRefresh.refresh(sid);await new Promise(resolve=>setTimeout(resolve,0));
    check(MindexPresenterRefresh.frozen(sid),'automatic hold missing');
    state.serviceItems[sid][0].raw_title='未保存の入力';state.dirty.service=true;release();
    check(!await pending&&state.serviceItems[sid][0].raw_title==='未保存の入力'&&!MindexPresenterRefresh.frozen(sid),'late draft overwritten');
    check(!JSON.stringify(sent.at(-1).slides).includes('未保存の入力'),'failed refresh published an unsaved draft');
    const calls=reads;check(!await MindexPresenterRefresh.refresh(sid)&&reads===calls,'dirty refresh issued reads');
    state.dirty.service=false;delay=null;
    // A slow response after the deadline cannot adopt data or undo blackout.
    let late;delay=new Promise(resolve=>late=resolve);failure=true;
    const nativeTimeout=window.setTimeout;
    window.setTimeout=(fn,ms,...args)=>nativeTimeout(fn,ms===15000?20:ms,...args);
    const countBefore=adopts,slow=MindexPresenterRefresh.refresh(sid);
    await new Promise(resolve=>nativeTimeout(resolve,0));runPresenterAction('blackout',sid);
    check(!await slow,'timeout refresh accepted');
    check(sent.at(-1).safetyBlank===true&&!MindexPresenterRefresh.frozen(sid),'timeout changed safety or left an automatic hold');
    window.setTimeout=nativeTimeout;failure=false;late();await new Promise(resolve=>nativeTimeout(resolve,10));
    check(adopts===countBefore,'late timed-out response adopted');runPresenterAction('blackout',sid);delay=null;
    // Duplicate refresh clicks share one operation; the latest complete snapshot is applied.
    let done;delay=new Promise(resolve=>done=resolve);const first=MindexPresenterRefresh.refresh(sid);
    check(!await MindexPresenterRefresh.refresh(sid),'duplicate refresh started');done();check(await first,'final refresh failed');
    check(!MindexPresenterRefresh.frozen(sid),'automatic hold not released');
    check(JSON.stringify(state.serviceItems[sid])===originalItems,'unchanged server content drifted');
    // Refreshing a standby service cannot replace another live service's verified song snapshot.
    state.presenter.serviceId='other-live';state.presenter.outputSessionId='other-session';delay=null;
    MindexPresenterFreshness.adoptRefresh('other-live','5',[{id:'sentinel',title:'현재 송출 판본'}]);
    check(await MindexPresenterRefresh.refresh(sid),'standby refresh failed');
    check(MindexPresenterFreshness.song('sentinel','other-live')?.title==='현재 송출 판본','standby refresh changed the live song snapshot');
    renderPresenterControlState=originalRender;state.presenter.outputWindow=null;audio.pause();video.pause();dom.remove();
    return 'PASS manual/automatic hold, safety restore, output-side navigation, media node, read failure, late drafts, duplicate clicks and original rows';
   }'''))
   browser.close()
finally:server.shutdown()
