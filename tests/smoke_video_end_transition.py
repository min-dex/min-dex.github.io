"""Offline native video ending and visual-only transitions; no output session or DB."""
import os
os.environ['MINDEX_SMOKE_OFFLINE']='1'
from urllib.parse import urlsplit
from smoke_app import start_local_app_server,sync_playwright,launch_chromium
server,url=start_local_app_server()
try:
 with sync_playwright() as p:
  for engine in ('chromium','webkit'):
   browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
   page=browser.new_page(viewport={'width':960,'height':540})
   page.route('**/*',lambda r:r.continue_() if urlsplit(r.request.url).netloc==urlsplit(url).netloc else r.abort())
   page.on('pageerror',lambda e:print('PAGEERROR',e,flush=True))
   page.goto(url);page.wait_for_function('typeof renderPresenterOutput==="function" && !document.body.classList.contains("ui-booting")')
   page.evaluate('''()=>{
    document.querySelector('#presenterOutputRoot')?.remove();
    window.testRoot=document.createElement('main');testRoot.id='presenterOutputRoot';testRoot.className='presenter-output-root no-chromakey';document.body.append(testRoot);
    // Ten CFR frames have an exact 1s end. The short MediaRecorder background
    // fixture has a fractional duration beyond its last timestamp on GStreamer.
    window.makeVideo=(role='',playback={})=>({id:'video-'+role,elementType:'video',type:'video',layout:'media',presenterRole:role,videoSrc:'/tests/fixtures/video-end-cfr.webm',playback:{muted:true,...playback}});
    window.makePayload=(role='',playback={})=>({serviceId:'offline-video',serviceType:'youth',chromakey:false,index:0,slides:[makeVideo(role,playback),{id:'after',elementType:'title_person',type:'title-assignee',layout:'lower_bar_text',title:'다음 순서',text:'다음 순서'}]});
    for(const slide of [makeVideo('waiting_loop'),makeVideo('ready'),makeVideo('',{loop:true}),makeVideo('',{autoAdvanceOnEnd:false}),{...makeVideo(),live:true}])if(presenterSlideShouldAutoAdvanceOnEnd(slide))throw Error('excluded video advances');
    if(!presenterSlideShouldAutoAdvanceOnEnd(makeVideo())||!presenterSlideShouldAutoAdvanceOnEnd(makeVideo('intro')))throw Error('ordinary/intro missing');
   }''')
   # Select while the first range is still pending. Hold the response so the
   # test does not depend on localhost latency or decoder speed.
   held=[]
   page.route('**/video-end-cfr.webm?pending',lambda route:held.append(route))
   page.evaluate('''()=>{
    window.pendingSource='/tests/fixtures/video-end-cfr.webm?pending';
    window.pendingVideo=warmPresenterOutputVideoMetadata(pendingSource,{firstFrame:true});
   }''')
   for _ in range(100):
    if held:break
    page.wait_for_timeout(20)
   assert held, 'no preload request'
   page.evaluate('''()=>{
    const video=pendingVideo;
    if(video.readyState!==0||video.networkState!==video.NETWORK_LOADING||!video.paused||!video.muted)throw Error('not silently loading');
    const payload=makePayload('',{autoplay:false,muted:false,controls:true});
    payload.slides[0].videoSrc=pendingSource;
    renderPresenterOutput(payload);
    if(testRoot.querySelector('.is-active video')!==video||presenterOutputVideoWarmupCache.has(pendingSource))throw Error('pending decoder discarded');
    clearPresenterOutputVideoWarmup();
    if(!video.paused||video.muted||!video.controls||!video.getAttribute('src'))throw Error('pending playback config');
   }''')
   page.unroute('**/video-end-cfr.webm?pending')
   for route in held:route.continue_()
   page.wait_for_function('pendingVideo.readyState>=2')
   assert page.evaluate('pendingVideo.paused && pendingVideo.currentTime===0')
   print('PASS',engine,'pending preload survives selection and cleanup without autoplay',flush=True)
   page.evaluate('''async()=>{
    const deck={...makePayload('',{autoplay:false}),serviceType:'children'};
    let hits=0;
    const options={onAutoAdvance:()=>hits++};
    renderPresenterOutput(deck,options);
    const video=testRoot.querySelector('.is-active video');
    window.manualClip=video;
    await video.play();
    renderPresenterOutput(deck,options);
    if(video.paused)throw Error('same frame stopped video');
    const destination={type:'image',elementType:'image',layout:'media',id:'slow',imageSrc:'/apple-touch-icon.png?manual'};
    const next={...deck,index:1,slides:[deck.slides[0],destination]};
    renderPresenterOutput(next,options);
    if(!video.paused||!video.isConnected||!testRoot.dataset.presenterPendingImageSource)
     throw Error('manual exit must hold picture and silence outgoing video');
    video.dispatchEvent(new Event('ended'));
    if(hits)throw Error('stale ended skipped the destination');
    const position=video.currentTime;
    renderPresenterOutput(deck,options);
    if(video.paused||video.currentTime<position||testRoot.querySelector('.is-active video')!==video)
     throw Error('rapid return lost playing video');
    video.pause();
    renderPresenterOutput(next,options);
    renderPresenterOutput(deck,options);
    if(!video.paused)throw Error('manual pause overridden by rapid return');
    renderPresenterOutput(next,options);
   }''')
   page.wait_for_function("!testRoot.dataset.presenterPendingImageSource && !!testRoot.querySelector('.is-active img')")
   assert page.evaluate("manualClip.paused && !manualClip.isConnected && !manualClip.hasAttribute('src')")
   # Return to a running clip before the image resolves, then immediately
   # leave for a normal text frame. Never query calm-only styles on this path.
   page.evaluate('''async()=>{
    const deck={...makePayload('',{autoplay:false}),serviceType:'children'};
    renderPresenterOutput(deck);
    const clip=testRoot.querySelector('.is-active video');
    await clip.play();
    const slow={type:'image',elementType:'image',layout:'media',id:'slow2',imageSrc:'/apple-touch-icon.png?return'};
    renderPresenterOutput({...deck,index:1,slides:[deck.slides[0],slow]});
    renderPresenterOutput(deck);
    if(clip.paused||!clip.isConnected)throw Error('return did not resume the clip');
    const key=presenterOutputFrameKey,timing=presenterOutputTransitionTiming,style=window.getComputedStyle;
    let keys=0,reads=0;
    presenterOutputFrameKey=(...args)=>{keys++;return key(...args)};
    presenterOutputTransitionTiming=(...args)=>{
     window.getComputedStyle=(...values)=>{reads++;return style(...values)};
     try{return timing(...args)}finally{window.getComputedStyle=style}
    };
    try{renderPresenterOutput({...deck,index:1})}
    finally{presenterOutputFrameKey=key;presenterOutputTransitionTiming=timing}
    if(keys!==1||reads!==0)throw Error('extra frame key or forced style read '+keys+'/'+reads);
    await new Promise(requestAnimationFrame);
    const shown=testRoot.querySelector('.is-active');
    if(!clip.paused||clip.isConnected||clip.hasAttribute('src')||!shown.textContent.includes('다음 순서')
      ||getComputedStyle(shown).opacity!=='1')throw Error('incorrect text handoff after resume');
   }''')
   for role in ('','intro'):
    page.evaluate('''role=>{window.hit=0;window.payload=makePayload(role);renderPresenterOutput(payload,{onAutoAdvance:()=>{hit++;renderPresenterOutput({...payload,index:1});}});}''',role)
    page.wait_for_function('testRoot.querySelector(".is-active video")?.readyState>=1')
    page.evaluate('''async()=>{const v=testRoot.querySelector('.is-active video');v.volume=.37;window.oldVideo=v;await v.play();}''')
    try: page.wait_for_function('hit===1 && testRoot.classList.contains("is-video-end-transition")',timeout=5000)
    except Exception:
     print(page.evaluate('({hit,classes:testRoot.className,marker:testRoot._presenterVideoEndFade,video:oldVideo && {time:oldVideo.currentTime,duration:oldVideo.duration,ended:oldVideo.ended,loop:oldVideo.loop},html:testRoot.innerHTML.slice(0,300)})'),flush=True);raise
    assert page.evaluate("getComputedStyle(testRoot.querySelector('.is-active')).transitionDuration")=='0.5s'
    assert page.evaluate("""()=>{
     const incoming=getComputedStyle(testRoot.querySelector('.is-active'));
     const outgoing=getComputedStyle(testRoot.querySelector('.is-exiting'));
     return incoming.opacity==='1' && outgoing.transitionDuration==='0.5s' && oldVideo.paused;
    }""")
    # Linux WebKit exposes the media backend's float32 volume rounding.
    volume=page.evaluate('oldVideo.volume')
    assert abs(volume-.37)<1e-6, volume
    page.wait_for_function('!testRoot.classList.contains("is-transitioning")')
    assert page.evaluate('hit')==1
   page.evaluate('''()=>{const payload=makePayload();renderPresenterOutput(payload);renderPresenterOutput({...payload,index:1});if(testRoot.classList.contains('is-video-end-transition'))throw Error('manual fade');}''')
   page.evaluate("""() => {
    const payload=makePayload();
    renderPresenterOutput(payload,{onAutoAdvance:()=>renderPresenterOutput({...payload,serviceId:'another-service',index:1})});
    testRoot.querySelector('.is-active video').dispatchEvent(new Event('ended'));
    if(testRoot.classList.contains('is-video-end-transition'))throw Error('cross-service fade');
   }""")
   # A chromakey destination must cut without partially blending the video into green.
   page.evaluate("""() => {
    const payload=makePayload();payload.chromakey=true;
    payload.slides[1].outputContext='chromakey';
    renderPresenterOutput(payload,{onAutoAdvance:()=>renderPresenterOutput({...payload,index:1})});
    testRoot.querySelector('.is-active video').dispatchEvent(new Event('ended'));
    if(testRoot.classList.contains('is-transitioning') || testRoot.classList.contains('is-video-end-transition'))throw Error('video blends into chromakey');
    const layer=testRoot.querySelector('.is-active');
    if(getComputedStyle(layer).opacity!=='1' || getComputedStyle(layer).transitionDuration!=='0s')throw Error('partial key frame');
    if(testRoot.classList.contains('no-chromakey'))throw Error('missing chromakey destination');
   }""")
   page.evaluate("""()=>{
    const next=makePayload().slides[1];
    const timed={...next,id:'timed',text:'마지막 가사',syncTimeline:{localTiming:true,groupId:'one'}};
    const deck={serviceId:'children-test',serviceType:'children',chromakey:false,index:0,slides:[timed,next]};
    renderPresenterOutput(deck);
    const sameSong={...deck,slides:[timed,{...timed,id:'second',text:'다른 가사'}]};
    for(const index of [1,0,1,0]){
     renderPresenterOutput({...sameSong,index});
     const cue=testRoot.querySelector('.is-active');
     if(getComputedStyle(cue).opacity!=='1'||!cue.textContent.includes(sameSong.slides[index].text))
      throw Error('rapid cue hidden or stale');
    }
    renderPresenterOutput({...deck,index:1});
    const active=testRoot.querySelector('.is-active');
    if(active.classList.contains('is-entering') || getComputedStyle(active).opacity!=='1'
      || !active.textContent.includes('다음 순서'))throw Error('timed group exit hidden');
   }""")
   page.emulate_media(reduced_motion='reduce')
   page.evaluate('''()=>{const payload=makePayload();renderPresenterOutput(payload,{onAutoAdvance:()=>renderPresenterOutput({...payload,index:1})});testRoot.querySelector('.is-active video').dispatchEvent(new Event('ended'));}''')
   assert page.evaluate("getComputedStyle(testRoot.querySelector('.is-active')).transitionDuration")=='0s'
   print('PASS',engine,'native ordinary/intro end, one advance, 500ms visual fade, unchanged volume, exclusions/manual/reduced-motion',flush=True)
   browser.close()
finally:server.shutdown()
