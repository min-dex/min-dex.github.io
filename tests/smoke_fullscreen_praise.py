"""Offline fullscreen praise title, video settings and background lifecycle."""
import os
os.environ["MINDEX_SMOKE_OFFLINE"]="1"
from smoke_app import launch_chromium, start_local_app_server, sync_playwright
from pathlib import Path


def check_background_startup(browser, url):
    page = browser.new_page()
    page.route('**/*supabase*/**', lambda route: route.abort())
    page.goto(url+'?output=presenter')
    page.wait_for_function("typeof applyPresenterBackgroundVideo === 'function'")
    # Module availability precedes output init, which replaces document.body.
    # Start the media fixture only after its real host has been initialized.
    page.wait_for_selector("#presenterOutputRoot", state="attached")
    page.clock.install()
    held = []
    page.route('**/praise-background.webm?startup=*', lambda route: held.append(route))
    page.evaluate("""() => {
      window.startupRoot=document.createElement('main');document.body.append(startupRoot);
      window.startupSource=kind=>'tests/fixtures/praise-background.webm?startup='+kind;
      applyPresenterBackgroundVideo(startupRoot,startupSource('slow'));
      window.firstStartup=startupRoot._presenterBackgroundVideo;
    }""")
    page.wait_for_timeout(50)
    page.clock.fast_forward(9000)
    assert page.evaluate('firstStartup.isConnected && startupRoot._presenterBackgroundVideo===firstStartup'), 'healthy cold load abandoned before decode'
    held.pop().fulfill(path=str(Path(__file__).parent/'fixtures/praise-background.webm'))
    page.wait_for_function('firstStartup.readyState>=2 && !firstStartup.paused')
    page.wait_for_function("getComputedStyle(firstStartup).opacity==='1'", timeout=3000)

    page.evaluate("applyPresenterBackgroundVideo(startupRoot,startupSource('retry'));window.retryStartup=startupRoot._presenterBackgroundVideo")
    page.wait_for_timeout(50)
    held.pop().abort('connectionreset')
    page.wait_for_function('startupRoot._presenterBackgroundVideo===retryStartup && retryStartup.isConnected')
    page.wait_for_timeout(150)
    assert held, 'transient network error did not retry'
    assert page.evaluate('firstStartup.isConnected && !firstStartup.paused'), 'retry discarded decoded outgoing footage'
    held.pop().fulfill(path=str(Path(__file__).parent/'fixtures/praise-background.webm'))
    page.wait_for_function('retryStartup.readyState>=2 && !retryStartup.paused')
    page.wait_for_function('!firstStartup.isConnected && retryStartup.isConnected', timeout=3000)

    page.evaluate("applyPresenterBackgroundVideo(startupRoot,startupSource('timeout'));window.timedStartup=startupRoot._presenterBackgroundVideo")
    page.wait_for_timeout(50)
    page.clock.fast_forward(31000)
    assert page.evaluate('timedStartup.isConnected && retryStartup.isConnected'), 'first readiness timeout removed outgoing footage'
    page.clock.fast_forward(31000)
    assert page.evaluate("!startupRoot.querySelector('video') && startupRoot.dataset.backgroundVideoError==='true'"), 'bounded readiness failure did not fall back'
    page.evaluate("timedStartup.dispatchEvent(new Event('loadeddata'));timedStartup.dispatchEvent(new Event('playing'))")
    assert page.evaluate("!startupRoot.querySelector('video')"), 'late failed generation revived footage'
    for route in held:
        try:
            route.abort()
        except Exception:
            pass  # The media retry may already have cancelled this request.
    page.unroute_all(behavior='ignoreErrors')
    page.close()


def main():
    server, url = start_local_app_server()
    try:
        with sync_playwright() as p:
            for engine in ('chromium', 'webkit'):
                browser = launch_chromium(p) if engine == 'chromium' else p.webkit.launch()
                page = browser.new_page(viewport={'width': 1920, 'height': 1080})
                page.route('**/*supabase*/**', lambda r: r.abort())
                page.goto(url+'?output=presenter', wait_until='domcontentloaded')
                page.wait_for_function("typeof WORSHIP_BACKGROUND_BASE === 'string' && typeof renderPresenterPresentationControls === 'function'")
                result = page.evaluate('''async () => {
                  const check=(v,m)=>{if(!v)throw Error(m)};
                  const sections=[{id:'reading-section',service_id:'order-fixture',sort_order:20,section_key:'scripture_reading',title:'성경봉독'},{id:'praise-section',service_id:'order-fixture',sort_order:10,section_key:'praise',title:'찬양'}];
                  const elements=[{id:'reading',section_id:'reading-section',sort_order:1,element_type:'scripture_body',title:'',source_ref:{label:'성경봉독'},config:{inputMode:'scripture',elementType:'scripture_body'}},{id:'second-song',section_id:'praise-section',sort_order:20,element_type:'title_person',title:'둘째 곡',source_ref:{label:'찬양 2'},config:{inputMode:'text',elementType:'title_person'}},{id:'first-song',section_id:'praise-section',sort_order:10,element_type:'title_person',title:'첫째 곡',source_ref:{label:'찬양 1'},config:{inputMode:'text',elementType:'title_person'}}];
                  const before=JSON.stringify([sections,elements]);
                  const grouped=groupWorshipElements(sections,elements)['order-fixture'];
                  check(grouped.map(e=>e.id).join(',')==='first-song,second-song,reading','unordered RPC rows changed service order');
                  check(normalizeServiceItemsInCurrentOrder(grouped).map(e=>e.id).join(',')==='first-song,second-song,reading','hydration compaction changed persisted order');
                  check(JSON.stringify([sections,elements])===before,'grouping mutated server rows');
                  const publicVideo='https://fixture.supabase.co/storage/v1/object/public/media/loop.mp4?keep=value';
                  const previewVideo=presenterBackgroundVideoPreviewSource(publicVideo);
                  check(previewVideo===publicVideo+'&mindexPreview=1','preview did not isolate its stable public-media cache key');
                  check(presenterBackgroundVideoPreviewSource(previewVideo)===previewVideo,'preview key changed on repeated render');
                  for(const source of ['tests/fixtures/praise-background.webm','https://example.com/video.mp4?token=keep','https://fixture.supabase.co/storage/v1/object/sign/media/loop.mp4?token=keep'])check(presenterBackgroundVideoPreviewSource(source)===source,'preview changed external or signed media');
                  check(presenterSlideBackgroundVideoSource({backgroundVideo:publicVideo},true)===publicVideo,'output canonical source changed');
                  const presentation={backgroundVideo:'tests/fixtures/praise-background.webm'};
                  const memo=serializeServiceItemMemo({elementType:'title_person',presentation,note:'보존'});
                  check(parseServiceItemMemo(memo).presentation.backgroundVideo===presentation.backgroundVideo,'memo lost video');
                  check(parseServiceItemMemo(memo).note==='보존','memo lost text');
                  const config=serviceElementConfigForSave({custom:'keep'},parseServiceItemMemo(memo),{item:{label:'설교',raw_title:'소망',assignee:'이름 목사'}});
                  check(config.presentation.backgroundVideo===presentation.backgroundVideo&&config.custom==='keep','atomic config lost video or unrelated setting');
                  check(!normalizeServicePresentation({backgroundVideo:'javascript:bad.mp4'}),'unsafe source');
                  check(!normalizeServicePresentation({backgroundVideo:'https://example.com/image.png'}),'not video');
                  const lines=serializePortableServiceSourceItem({label:'설교',value:'소망',elementType:'title_person',inputMode:'text',asset:{},audio:{},presentation});
                  const records=parseServiceSourceText('[[설교]]\\n'+lines.join('\\n'));
                  check(records[0].presentation.backgroundVideo===presentation.backgroundVideo,'source roundtrip');
                  const payload={chromakey:false,serviceType:'special'};
                  const song={id:'song',type:'song-title',elementType:PRESENTER_ELEMENT_TYPES.PRAISE,layout:PRESENTER_SLIDE_LAYOUTS.LOWER_BAR_TEXT,songTitle:'제목',songTitleContent:{orderTitle:'찬양 1',title:'제목',detail:'부제',detailKind:'subtitle'}};
                  const songHtml=renderPresenterSlideFrame(song,{noChromakey:true,presentationDesign:{sectionKeys:[],songTitleStyle:"note-title"}});
                  const holder=document.createElement('div');holder.innerHTML=songHtml;
                  check(holder.querySelector('.presenter-fullscreen-song-heading').textContent==='♬','note missing');
                  check(holder.querySelector('.presenter-title-content-title').textContent==='제목','main title duplicated note');
                  check(!holder.textContent.includes('부제')&&!holder.textContent.includes('찬양 1'),'extra title text');
                  const standard=document.createElement('div');standard.innerHTML=renderPresenterSlideFrame(song,{noChromakey:true});
                  check(standard.querySelector('.presenter-fullscreen-song-heading').textContent==='♬','ordinary service note heading missing');
                  check(standard.querySelector('.presenter-title-content-title').textContent==='제목','ordinary service title repeats note');
                  check(standard.querySelector('.presenter-fullscreen-song-detail').textContent==='(부제)','ordinary service subtitle hidden');
                  check(standard.querySelector('.presenter-slide--song-note-title'),'shared note title layout missing');
                  const otherDesign=document.createElement('div');otherDesign.innerHTML=renderPresenterSlideFrame(song,{noChromakey:true,presentationDesign:{sectionKeys:['sermon'],accent:'#112233'}});
                  check(otherDesign.textContent.includes('부제')&&otherDesign.querySelector('.presenter-slide--song-note-title'),'another service design lost subtitle or shared layout');
                  for(const [ink,wanted] of [['white','rgb(255, 255, 255)'],['brown','rgb(51, 34, 17)']]) {
                    const root=document.createElement('div');root.className='presenter-output-root no-chromakey has-background';root.dataset.outputInk=ink;
                    document.body.append(root);
                    for(const html of [standard.innerHTML,otherDesign.innerHTML]) {
                      root.innerHTML=html;
                      check(getComputedStyle(root.querySelector('.presenter-fullscreen-song-heading')).color===wanted,'ordinary note does not follow '+ink);
                    }
                    root.innerHTML=songHtml;
                    check(getComputedStyle(root.querySelector('.presenter-fullscreen-song-heading')).color==='rgb(203, 165, 106)','authored note accent lost');
                    root.remove();
                  }
                  const keyed=renderPresenterSlideFrame(song,{noChromakey:false,presentationDesign:{songTitleStyle:'note-title'}});
                  check(!keyed.includes('presenter-slide--song-note-title'),'fullscreen choice leaked into keyed output');
                  const videoSlide={...song,backgroundVideo:presentation.backgroundVideo};
                  const mini=document.createElement('div');mini.className='presenter-output-root no-chromakey';mini.style.cssText='position:fixed;width:1920px;height:1080px;--presenter-stage-unit:1px';
                  mini.innerHTML=renderPresenterSlideFrame({...videoSlide,songTitle:'',songTitleContent:null,type:'lyrics',elementType:'praise',songPosition:{title:'곡명',labels:[],index:-1}},{noChromakey:true,previewStage:true,serviceId:'99df9e1b-1716-41fb-9ea0-f5ca4c99ee45'});document.body.append(mini);
                  const name=mini.querySelector('.presenter-lyric-song-name'),footer=mini.querySelector('.presenter-lyric-service-name');
                  check(getComputedStyle(name).position==='absolute'&&getComputedStyle(footer).position==='absolute','video preview displaced metadata');
                  check(name.getBoundingClientRect().bottom<footer.getBoundingClientRect().top,'preview metadata overlap');mini.remove();
                  const vf=presenterOutputFrameStateForSlide(videoSlide,payload);
                  check(vf.backgroundVideo===presentation.backgroundVideo,'video missing');
                  check(!presenterOutputFrameStateForSlide({...videoSlide,outputContext:'chromakey'},payload).backgroundVideo,'video leaked into key');
                  check(!presenterOutputFrameStateForSlide({...videoSlide,formBackgroundImage:'photo.png'},payload).backgroundVideo,'video covers photo');
                  check(presenterOutputFrameStateForSlide({...videoSlide,type:'blank',layout:PRESENTER_SLIDE_LAYOUTS.BLANK},payload).backgroundVideo===presentation.backgroundVideo,'authored blank lost element video');
                  check(presenterOutputFrameKey(payload,videoSlide,vf)!==presenterOutputFrameKey(payload,song,presenterOutputFrameStateForSlide(song,payload)),'cache ignores video');
                  const root=document.createElement('div');root.className='presenter-output-root';const still=document.createElement('div');still.className='presenter-output-background';root.append(still);document.body.append(root);
                  applyPresenterBackgroundVideo(root,vf.backgroundVideo);const video=root.querySelector('video');
                  check(video.muted&&video.loop&&video.playsInline,'background audio/loop contract');
                  check(Number(getComputedStyle(video).zIndex)>Number(getComputedStyle(still).zIndex),'existing still covers moving background');
                  await video.play();await new Promise(resolve=>setTimeout(resolve,180));
                  check(!video.paused&&video.currentTime>0,'background did not play');
                  applyPresenterBackgroundVideo(root,vf.backgroundVideo);check(video===root.querySelector('video'),'lyric change restarts video');
                  const instrumental=presenterLyricsSlidesForServiceItem({item:{id:'song'},section:{backgroundVideo:presentation.backgroundVideo},index:0,forms:[presenterBlankFormPresetItem('Int',normalizePresenterFormPresetLabel('Int'))],formWarnings:[]})[0];
                  check(instrumental.songInstrumental&&instrumental.type==='blank'&&!instrumental.text,'instrumental identity/lyrics');
                  const labeled=presenterSongPositionSlides([instrumental],'곡명','v')[0];
                  const ih=renderPresenterSlideFrame(labeled,{noChromakey:true,serviceId:'99df9e1b-1716-41fb-9ea0-f5ca4c99ee45'});
                  check(ih.includes('presenter-lyric-song-name')&&ih.includes('presenter-lyric-service-name'),'instrumental labels absent');
                  check(!renderPresenterSongPosition({...labeled,autoTrailingBlank:true},{serviceId:'99df9e1b-1716-41fb-9ea0-f5ca4c99ee45'}),'trailing blank labels leaked');
                  check(!renderPresenterSongPosition(labeled,{serviceId:'other'}),'other service instrumental changed');
                  const portable=normalizeServiceDocumentSlides([instrumental])[0];
                  check(serviceDocumentSlideToPresenterSlide(portable,0).songInstrumental,'document projection lost instrumental');
                  const manual=buildPresenterCustomSlides({id:'manual',label:'찬양',memo:serializeServiceItemMemo({slides:['[간주]']})},{backgroundVideo:presentation.backgroundVideo},0).find(s=>s.songInstrumental);
                  check(manual&&presenterSlideBackgroundVideoSource(manual,true)===presentation.backgroundVideo,'manual instrumental missing');
                  const inf=presenterOutputFrameStateForSlide(instrumental,payload);
                  check(inf.backgroundVideo===vf.backgroundVideo&&!inf.blankOutput,'instrumental lost video or kept transition overlay');
                  const time=video.currentTime;applyPresenterOutputFrameState(root,inf);check(!root.classList.contains("is-blank"),"instrumental transition overlay");
                  check(root.querySelector('video')===video&&video.currentTime>=time,'instrumental restarted video');
                  await new Promise(resolve=>setTimeout(resolve,100));check(video.currentTime>time,'instrumental froze video');
                  const trailing=presenterElementTrailingBlankSlide({...instrumental,elementId:'song'},0,{type_id:'special'});
                  check(trailing.elementId==='song'&&trailing.backgroundVideo===presentation.backgroundVideo,'trailing blank lost element ownership');
                  const trailingFrame=presenterOutputFrameStateForSlide(trailing,payload);
                  check(trailingFrame.backgroundVideo===presentation.backgroundVideo,'trailing blank dropped element video');
                  applyPresenterOutputFrameState(root,trailingFrame);
                  check(root._presenterBackgroundVideo===video&&video.currentTime>=time,'trailing blank restarted footage');
                  check(!presenterOutputFrameStateForSlide({...trailing,transitionBlankTone:'light'},payload).backgroundVideo,'explicit light blank overridden');
                  const restored=serviceDocumentSlideToPresenterSlide(normalizeServiceDocumentSlides([trailing])[0],0);
                  check(restored.elementId==='song'&&restored.backgroundVideo===presentation.backgroundVideo,'saved blank lost element video');
                  const second=presentation.backgroundVideo+'?element=second';
                  applyPresenterBackgroundVideo(root,second);
                  const incoming=root._presenterBackgroundVideo;
                  check(incoming!==video&&video.isConnected&&!video.paused,'outgoing video removed before replacement ready');
                  const trace=[];
                  const record=event=>trace.push({event,time:performance.now(),ready:incoming.readyState,opacity:incoming.style.opacity,generation:root._presenterBackgroundGeneration});
                  for(const event of ['loadeddata','playing','canplay','error'])incoming.addEventListener(event,()=>record(event));
                  await incoming.play();
                  record('play-resolved');
                  await new Promise(resolve=>setTimeout(resolve,950));
                  check(incoming.isConnected&&!video.isConnected&&root.querySelectorAll('video').length===1,'crossfade did not retire old footage '+JSON.stringify({trace,old:video.isConnected,next:incoming.isConnected,ready:incoming.readyState,opacity:incoming.style.opacity,error:root.dataset.backgroundVideoError}));
                  check(getComputedStyle(incoming).transitionDuration==='0.8s','background dissolve duration changed');
                  applyPresenterBackgroundVideo(root,presentation.backgroundVideo+'?element=third');
                  applyPresenterBackgroundVideo(root,presentation.backgroundVideo+'?element=fourth');
                  const latest=root._presenterBackgroundVideo;
                  await latest.play();await new Promise(resolve=>setTimeout(resolve,950));
                  check(root.querySelectorAll('video').length===1&&latest.isConnected,'rapid element jumps retained stale players');
                  applyPresenterOutputFrameState(root,{noChromakey:false});
                  check(!root.querySelector('video'),'keyed output retained background during fade');
                  applyPresenterBackgroundVideo(root,presentation.backgroundVideo);
                  applyPresenterOutputFrameState(root,{noChromakey:true,emergencyMode:true});
                  check(!root.querySelector('video'),'emergency did not clear pending background immediately');
                  check(!presenterOutputFrameStateForSlide({...instrumental,outputContext:'chromakey'},payload).backgroundVideo,'instrumental key leak');
                  applyPresenterBackgroundVideo(root,presentation.backgroundVideo+'?element=failed');
                  const failedVideo=root._presenterBackgroundVideo;failedVideo.dispatchEvent(new Event('error'));failedVideo.dispatchEvent(new Event('loadeddata'));
                  check(root.dataset.backgroundVideoError==='true'&&!root.querySelector('video'),'failed next element retained stale background');
                  applyPresenterBackgroundVideo(root,'',{immediate:true});check(!root.querySelector('video'),'video not removed');
                  const item={id:'fixture',label:'찬양',memo:serializeServiceItemMemo({elementType:'praise'})};
                  const controls=renderPresenterPresentationControls(item,0,'fixture');
                  check(!controls.includes('카메라 자막')&&controls.includes('data-praise-background-file'),'editable controls');
                  const panel=document.createElement('div');panel.innerHTML=controls;
                  const picker=panel.querySelector('[data-shared-background]');
                  check(picker && PRAISE_BACKGROUNDS.length===3 && PRAISE_BACKGROUNDS.every(bg=>bg.url.includes('/shared/backgrounds/v1/')&&controls.includes(bg.url)),'shared catalog');
                  const styledItem={...item};
                  applyServiceItemMetadataField(styledItem,{dataset:{serviceItemField:'background_video'},value:PRAISE_BACKGROUNDS[1].url});
                  applyServiceItemMetadataField(styledItem,{dataset:{serviceItemField:'praise_footer'},value:'youth'});
                  const styleMemo=parseServiceItemMemo(styledItem.memo);
                  const styledConfig=serviceElementConfigForSave({},styleMemo,{item:styledItem});
                  check(styledConfig.presentation.praiseFooter==='youth'&&styledConfig.presentation.backgroundVideo===PRAISE_BACKGROUNDS[1].url,'preserve both style and background');
                  const lyric={...videoSlide,type:'lyrics',songTitle:'',songTitleContent:null,songPosition:{title:'곡명',labels:['V','C'],index:0},praiseFooter:'youth'};
                  mini.innerHTML=renderPresenterSlideFrame(lyric,{noChromakey:true});document.body.append(mini);
                  const annual={...lyric,praiseFooter:'',text:'테스트'};
                  const full={noChromakey:true,serviceDate:'2027-01-01',transitionLogo:{url:'assets/mindex-cross.svg'}};
                  const sample=document.createElement('div');document.body.append(sample);
                  for(const type of ['lyrics','title-assignee']){
                    sample.innerHTML=renderPresenterSlideFrame({...annual,type},full);
                    check(getComputedStyle(sample.querySelector('.presenter-slide')).fontFamily.includes('Paperlogy'),'fullscreen typography '+type);
                    check(!sample.querySelector('.presenter-lyric-service-name, .presenter-annual-lyric-logo'),'transition logo on content');
                    check(!sample.textContent.includes('청소년부'),'department inferred');
                  }
                  for(const change of [{noChromakey:false},{emergencyMode:true},{serviceDate:'2026-12-31'},{serviceDate:'2028-01-01'},{serviceDate:''}]){
                    const frame=renderPresenterSlideFrame(annual,{...full,...change});
                    check(!frame.includes('fullscreen-2027')&&!frame.includes('annual-lyric-logo'),'template leaked');
                  }
                  check(renderPresenterSlideFrame(annual,{...full,transitionLogo:null}).includes('presenter-lyric-song-steps'),'missing logo hid song form');
                  check(renderPresenterSlideFrame(lyric,full).includes('TOV 청소년부'),'manual override lost');
                  for(const serviceDate of ['2026-12-23','2027-12-23']){
                    for(const transitionLogo of [null,full.transitionLogo]){
                      sample.innerHTML=renderPresenterSlideFrame(annual,{...full,serviceDate,transitionLogo});
                      check(sample.querySelector('.presenter-lyric-song-steps [aria-current]') && !sample.innerHTML.includes('mindex-cross.svg'),'transition logo replaced song form');
                      check(renderPresenterSlideFrame(annual,{...full,serviceDate,transitionLogo})===renderPresenterSlideFrame(annual,{...full,serviceDate,transitionLogo:null}),'transition logo changed lyrics');
                      const top=getComputedStyle(sample.querySelector('.presenter-lyric-song-name'));
                      const bottom=getComputedStyle(sample.querySelector('.presenter-lyric-song-steps, .presenter-lyric-service-name'));
                      for(const prop of ['fontSize','fontWeight','opacity','lineHeight','left','right'])check(top[prop]===bottom[prop],serviceDate+' '+prop);
                      check(top.top===bottom.bottom&&top.fontSize==='36px'&&top.fontWeight==='500'&&top.opacity==='0.9','fullscreen metadata '+serviceDate+' '+top.fontSize+' '+top.top+' '+bottom.bottom);
                    }
                  }
                  sample.remove();
                  const badge=mini.querySelector('.presenter-lyric-service-name');
                  check(badge?.getAttribute('aria-label')==='TOV 청소년부'&&badge.querySelector('svg')&&getComputedStyle(badge).position==='absolute','department mark');
                  check(getComputedStyle(mini.querySelector('.presenter-slide')).fontFamily.includes('Paperlogy'),'department typeface');
                  check(!mini.textContent.includes('ON FIRE')&&!mini.querySelector('.presenter-lyric-song-steps'),'foreign footer');
                  mini.remove();
                  for(const opts of [{noChromakey:false},{noChromakey:true,emergencyMode:true}])check(!renderPresenterSlideFrame(lyric,opts).includes('TOV 청소년부'),'unsafe overlay');
                  applyServiceItemMetadataField(styledItem,{dataset:{serviceItemField:'praise_footer'},value:''});
                  check(parseServiceItemMemo(styledItem.memo).presentation.backgroundVideo===PRAISE_BACKGROUNDS[1].url&&!parseServiceItemMemo(styledItem.memo).presentation.praiseFooter,'reset damaged video');
                  const fixtureId='11111111-1111-4111-8111-111111111111';
                  const target={id:'22222222-2222-4222-8222-222222222222',service_id:fixtureId,label:'찬양',raw_title:'곡',song_id:'linked-song',song_version_id:'linked-version',memo:serializeServiceItemMemo({elementType:'praise',inputMode:'lyrics_db',slides:['보존할 가사']})};
                  state.services=[{id:fixtureId,type_id:'special',date:'2026-11-03'}];state.serviceItems[fixtureId]=[target];state.selectedServiceId=fixtureId;
                  const originals={saveServiceItemPatch,renderCurrentServiceModuleDetail,schedulePresenterRefreshForService,showToast,updateSaveState};
                  let saved,notice;
                  try {
                    state.client={storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:'https://example.com/loop.webm'}})})}};
                    saveServiceItemPatch=async(id,index)=>{saved=structuredClone(getServiceItems(id)[index]);return true};
                    renderCurrentServiceModuleDetail=()=>{};schedulePresenterRefreshForService=()=>{};showToast=message=>{notice=message};updateSaveState=()=>{};
                    const savedCommit=saveCommittedServiceItem;
                    try {
                      const editor=document.createElement('div');
                      editor.innerHTML=renderPresenterPresentationControls(target,0,fixtureId);
                      const select=editor.querySelector('[data-shared-background]');
                      let committed=false;
                      saveCommittedServiceItem=(i,id)=>{committed=id===fixtureId&&Number(i)===0;};
                      select.value=PRAISE_BACKGROUNDS[2].url;
                      handleDetailChange({target:select});
                      check(committed&&parseServiceItemMemo(getServiceItems(fixtureId)[0].memo).presentation?.backgroundVideo===select.value,'shared selection not committed');
                      const style=editor.querySelector('[data-service-item-field="praise_footer"]');
                      style.value='youth';
                      handleDetailChange({target:style});
                      select.value='clear';
                      handleDetailChange({target:select});
                      const cleared=parseServiceItemMemo(getServiceItems(fixtureId)[0].memo).presentation;
                      check(cleared?.praiseFooter==='youth'&&!cleared.backgroundVideo,'clearing video reset department');
                    } finally {saveCommittedServiceItem=savedCommit;}
                    const input={files:[new File(['fixture'],'loop.webm',{type:'video/webm'})],dataset:{serviceId:fixtureId,serviceItemId:target.id},value:'fixture'};
                    await uploadPresenterPraiseBackground(input);
                    check(saved?.song_id==='linked-song'&&saved.version_id==='linked-version','upload changed song link '+JSON.stringify({saved,notice}));
                    const savedMemo=parseServiceItemMemo(saved.memo);
                    check(savedMemo.presentation.praiseFooter==='youth','upload reset department');
                    check(savedMemo.slides[0]==='보존할 가사'&&savedMemo.presentation.backgroundVideo==='https://example.com/loop.webm','upload changed lyrics or failed to attach background');
                  } finally {saveServiceItemPatch=originals.saveServiceItemPatch;renderCurrentServiceModuleDetail=originals.renderCurrentServiceModuleDetail;schedulePresenterRefreshForService=originals.schedulePresenterRefreshForService;showToast=originals.showToast;updateSaveState=originals.updateSaveState;}
                  return 'PASS fullscreen title, video config/source roundtrip, playback/isolation/reuse and upload preservation';
                }''')
                print(engine, result)
                check_background_startup(browser, url)
                print(engine, 'PASS delayed cold decode, transient network retry, retained outgoing frame and bounded stale-safe failure')
                browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__': main()
