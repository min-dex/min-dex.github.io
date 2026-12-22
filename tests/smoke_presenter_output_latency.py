from smoke_app import launch_chromium, start_local_app_server, sync_playwright


def run(browser, url):
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    page.route("**/*supabase*/**", lambda route: route.abort())
    page.goto(url + "?output=presenter", wait_until="domcontentloaded")
    # The output page can drop ui-booting before the later refresh module installs the measurement hook.
    page.wait_for_function("typeof window.MindexPresenterRefresh?.measureCommit === 'function' && typeof state !== \"undefined\" && typeof compactSearchValue === \"function\" && !document.body.classList.contains('ui-booting') && (typeof preparePresenterNavigation === 'function')")
    print(page.evaluate('''async () => {
      const assert=(v,m)=>{if(!v)throw Error(m)};
      let nativeFrames=0;window.mindexElectron={presenterFrameReady:async()=>{nativeFrames++;return {ok:true}}};
      const service={id:'latency-test',type_id:'sunday-afternoon',date:'2026-09-06'};
      state.services=[service];
      state.serviceItems[service.id]=[{id:'song',label:'찬양 1',raw_title:'곡',memo:''}];
      state.presenter.serviceId=service.id;
      state.presenter.slides=[{id:'first',type:'title-assignee',text:'First'}];
      state.presenter.sourceSignature=presenterSlideBuildSourceSignature(service.id);
      let prepares=0;
      const originalPrepare=preparePresenterService;
      preparePresenterService=()=>{prepares++};
      try {
        for(let i=0;i<40;i++) {
          state.serviceItems[service.id]=state.serviceItems[service.id].map(item=>({...item}));
          assert(preparePresenterNavigation(service.id),'unchanged projection not reused');
        }
        assert(prepares===0,'navigation repeats preparation');
        state.serviceItems[service.id][0].raw_title='Changed';
        assert(!preparePresenterNavigation(service.id),'edited data skipped');
        assert(prepares===1,'edit not prepared');
        preparePresenterNavigation('another-service');
        assert(prepares===2,'service switch not prepared');
      } finally {preparePresenterService=originalPrepare;}

      const keySlides=[{id:'key',type:'lyrics',title:'Title',text:'Line 1\\r\\nLine 2',bodyText:'Body'}];
      const key=presenterControlBoardKey(service,keySlides,true,true);
      const template=document.createElement('template');
      template.innerHTML=`<div data-board-key="${escapeAttr(key)}"></div>`;
      assert(template.content.firstElementChild.dataset.boardKey===key,'board key corrupted by HTML parsing');
      const sidebar=document.createElement('div');sidebar.className='svc-presenter-side-panel';
      sidebar.style.width='320px';document.body.append(sidebar);
      const originalOpen=isPresenterOutputWindowOpen;
      isPresenterOutputWindowOpen=()=>true;
      try {
        sidebar.innerHTML=renderPresenterControlsTop(service,keySlides,true,0);
        for(let i=0;i<5;i++)patchPresenterControlsTop(sidebar,service,keySlides,true,0);
        const frame=sidebar.querySelector('.svc-presenter-live-preview');
        const rect=frame.getBoundingClientRect();
        assert(rect.height>0 && Math.abs(rect.width/rect.height-16/9)<0.02,'preview aspect ratio collapsed');
      } finally {isPresenterOutputWindowOpen=originalOpen;sidebar.remove();}
      const source=new URL('assets/favicon-dawn.png',location.href).href;
      await preloadPresenterOutputImage(source);
      assert(presenterOutputImageIsReady(source),'image fixture not ready');
      const payload={serviceId:service.id,chromakey:true,index:0,slides:[
        {id:'picture',type:'image',elementType:'image',layout:'media',imageSrc:source},
        {id:'text',type:'title-assignee',elementType:'title_assignee',layout:'lower-bar-text',text:'Latest'}
      ]};
      const originalFrame=nextAnimationFrame;
      let frameWaits=0;
      nextAnimationFrame=()=>{frameWaits++;return originalFrame()};
      try {
        renderPresenterOutput(payload);
        for(let i=0;i<12;i++)await Promise.resolve();
        const root=document.getElementById('presenterOutputRoot');
        assert(root.querySelector('.is-active img'),'ready image not committed');
        const warmedImage=presenterOutputImagePreloadCache.get(source).image;
        assert(root.querySelector('.is-active img')===warmedImage,'decoded image replaced by a new request');
        const otherLayer=document.createElement('div');
        populatePresenterOutputLayer(otherLayer,`<img class="presenter-image" src="${source}">`);
        assert(root.querySelector('.is-active img')===warmedImage && otherLayer.firstElementChild!==warmedImage,
          'preload reuse removed the visible image from its active frame');
        assert(frameWaits===0,'ready image waits for extra frames');
        assert(!root.hasAttribute('aria-busy'),'ready image remains busy');
        // A pending image commit must not overwrite a newer text navigation.
        renderPresenterOutput(payload);
        renderPresenterOutput({...payload,index:1});
        for(let i=0;i<12;i++)await Promise.resolve();
        assert(root.querySelector('.is-active').textContent.includes('Latest'),'stale image overwrote text');
        const samples=performance.getEntriesByName('mindex.output.commit');
        assert(samples.length===1 && samples[0].duration>=0,`expected a bounded output commit measurement, got ${JSON.stringify(samples.map(s=>[s.startTime,s.duration]))}`);
        // Simulate an end clock one tick behind the sampled start.
        MindexPresenterRefresh.measureCommit(performance.now()+100);
        const latest=performance.getEntriesByName('mindex.output.commit');
        assert(latest.length===1 && latest[0].duration===0,'negative output duration on clock skew');
        MindexPresenterRefresh.measureCommit(performance.now()-5);
        const timed=performance.getEntriesByName('mindex.output.commit');
        assert(timed.length===1 && timed[0].duration>=4,'elapsed time lost after skew');
        assert(!root.querySelector('.is-entering,.is-exiting'),'transition was reintroduced');
      } finally {nextAnimationFrame=originalFrame;}
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      assert(nativeFrames===1,'native first-frame acknowledgement missing or duplicated');
      nativePresenterFrameReady=false;
      const pending=document.createElement('video');pending.className='presenter-output-background-video';
      let decoded=0;Object.defineProperty(pending,'readyState',{get:()=>decoded});
      document.getElementById('presenterOutputRoot').append(pending);
      notifyNativePresenterFrameReady();
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      assert(nativeFrames===1,'native output exposed undecoded initial video');
      decoded=2;
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert(nativeFrames===2,'native decoded video did not release initial window');pending.remove();
      const videoSource=new URL('tests/fixtures/video-end-cfr.webm',location.href).href;
      const clip={layout:'media',elementType:'video',type:'video',videoSrc:new URL('repeat.webm',location.href).href};
      warmPresenterOutputNextVideo({index:0,slides:[clip,{...clip},{...clip,videoSrc:videoSource}]});
      assert(presenterOutputVideoWarmupCache.has(videoSource),'repeated current video masked next distinct source');
      const warmed=warmPresenterOutputVideoMetadata(videoSource,{firstFrame:true});
      if(warmed.readyState<HTMLMediaElement.HAVE_CURRENT_DATA){
        await new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>reject(Error('warm video did not decode')),5000);
          warmed.addEventListener('loadeddata',()=>{clearTimeout(timer);resolve();},{once:true});
        });
      }
      const retryDeck={index:0,slides:[clip,{...clip,videoSrc:videoSource}]};
      const load=warmed.load;
      let retries=0;
      warmed.load=()=>{retries++};
      try {
        warmPresenterOutputNextVideo(retryDeck,{reconnect:true});
        assert(!retries,'reconnect reloaded a healthy video');
        Object.defineProperty(warmed,'error',{configurable:true,value:{code:2}});
        warmPresenterOutputNextVideo({...retryDeck,index:1},{reconnect:true});
        assert(!retries,'reconnect restarted the current video');
        warmPresenterOutputNextVideo(retryDeck,{reconnect:true});
        assert(retries===1,'reconnect missed failed upcoming video');
      } finally {delete warmed.error;warmed.load=load;}
      const layer=document.createElement('div');
      document.body.append(layer);
      const mutations=new MutationObserver(()=>{});
      mutations.observe(layer,{childList:true});
      populatePresenterOutputLayer(layer,`<video class="presenter-video" src="${videoSource}" muted playsinline></video>`);
      const inserted=mutations.takeRecords().flatMap(record=>[...record.addedNodes]);
      assert(inserted.length===1 && inserted[0]===warmed && layer.firstElementChild===warmed,
        'a cold placeholder was attached before adopting the warm video');
      assert(warmed.readyState>=HTMLMediaElement.HAVE_CURRENT_DATA && warmed.muted && warmed.playsInline,
        'adoption lost the decoded frame or video attributes');
      assert(!presenterOutputVideoWarmupCache.has(videoSource),'adopted video remained in the warmup cache');
      mutations.disconnect();layer.remove();
      return {result:'PASS projection reuse, edit/service invalidation, ready image, stale commit protection and warm video adoption',frameWaits};
    }'''))
    page.close()


def main():
    server, url = start_local_app_server()
    try:
        with sync_playwright() as p:
            for engine in ("chrome", "webkit"):
                browser = launch_chromium(p) if engine == "chrome" else p.webkit.launch()
                try:
                    run(browser, url)
                finally:
                    browser.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
