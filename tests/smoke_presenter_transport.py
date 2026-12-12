from smoke_app import launch_chromium, start_local_app_server, sync_playwright


def run(browser, url):
    context = browser.new_context()
    context.route('**/*supabase*/**', lambda route: route.abort())
    # This transport fixture uses a shared test store for its two snapshot keys.
    def serve_test_store(route):
        response = route.fetch()
        route.fulfill(response=response, body=response.text() + """
        ;(() => {
          const store=MINDEX_SERVER_STORAGE, get=store.getItem, queue=store.queue;
          const shared=key=>['mindex.presenter.state','mindex.presenter.state.navigation'].includes(key);
          store.getItem=(scope,key,fallback)=>shared(key)?localStorage.getItem(key)??fallback:get(scope,key,fallback);
          store.queue=(scope,key,value)=>{
            if(!shared(key))return queue(scope,key,value);
            localStorage.setItem(key,value);return true;
          };
        })();""")
    context.route('**/mindex.server-storage.js*', serve_test_store)
    controller = context.new_page()
    controller.goto(url, wait_until='domcontentloaded')
    controller.wait_for_function("typeof state !== 'undefined' && !document.body.classList.contains('ui-booting')")
    controller.evaluate("""() => {
      state.presenter.outputSessionId='transport-test-output';
      MindexPresenterLifetime.claim(state.presenter.outputSessionId);
    }""")
    output = context.new_page()
    output.goto(url + '?output=presenter&outputSession=transport-test-output', wait_until='domcontentloaded')
    output.wait_for_selector('#presenterOutputRoot', state='attached')
    # Let the output's ready/heartbeat handshake settle before replacing the
    # renderer and publishing this test's isolated fixture.
    output.wait_for_timeout(120)
    output.evaluate('''() => {
      window.renders=[];
      const original=renderPresenterOutput;
      renderPresenterOutput=(payload,options)=>{window.renders.push(payload.index);return original(payload,options)};
    }''')
    controller.evaluate('''() => {
      state.presenter.channel?.close();
      window.transportChannel=new BroadcastChannel(PRESENTER_CHANNEL);
      window.sent=[];
      state.presenter.channel={postMessage(message){sent.push(message);transportChannel.postMessage(message)}};
      state.presenter.outputTransportVersion=1;
      window.fixture={outputSessionId:state.presenter.outputSessionId,serviceId:'transport-test',serviceType:'sunday-afternoon',chromakey:true,
        slides:Array.from({length:120},(_,i)=>({id:'test:'+i,type:'title-assignee',title:'Slide '+i,
          text:'Slide '+i+' '+'Test '.repeat(100),elementType:'title_assignee',layout:'lower-bar-text'})),
        index:0,safetyBlank:false,liveScripture:null,updatedAt:Date.now()};
      publishPresenterPayload(fixture);
    }''')
    output.wait_for_function('window.renders.includes(0)')
    output.wait_for_timeout(100)
    assert output.evaluate('window.renders.length') == 1, output.evaluate('window.renders')
    controller.evaluate('''() => {
      window.baseSnapshot=localStorage.getItem(PRESENTER_STORAGE_KEY);
      for(let i=1;i<=40;i++)publishPresenterPayload({...fixture,index:i,updatedAt:Date.now()});
    }''')
    output.wait_for_function('window.renders.at(-1) === 40')
    output.wait_for_timeout(100)
    result = controller.evaluate('''() => {
      const assert=(v,m)=>{if(!v)throw Error(m)};
      assert(localStorage.getItem(PRESENTER_STORAGE_KEY)===baseSnapshot,'full snapshot rewritten');
      assert(sent.slice(1).every(m=>m.type==='presenter-navigation'&&!('slides' in m.payload)),'full slides resent');
      assert(readPresenterStoredPayload().index===40,'restore lost current index');
      const fullBytes=JSON.stringify(sent[0]).length;
      const moveBytes=JSON.stringify(sent.at(-1)).length;
      assert(moveBytes<fullBytes/10,'navigation payload not reduced');
      return {fullBytes,moveBytes};
    }''')
    renders = output.evaluate('window.renders')
    assert renders == sorted(set(renders)) and renders[-1] == 40, renders
    controller.evaluate('''() => {
      for (const outputFrozen of [true,false]) {
        publishPresenterPayload({...fixture,index:40,outputFrozen,updatedAt:Date.now()});
        const last=sent.at(-1);
        if(last.type!=='presenter-navigation'||last.payload.outputFrozen!==outputFrozen
          ||localStorage.getItem(PRESENTER_STORAGE_KEY)!==baseSnapshot
          ||readPresenterStoredPayload().outputFrozen!==outputFrozen)throw Error('freeze wrote a new deck snapshot');
      }
    }''')
    # A retired controller can leave a packet in the event queue while a new
    # controller has already advanced. Its per-sender sequence is independent,
    # so the global issue clock must prevent the old frame from rolling back.
    controller.evaluate('''() => {
      const stale=JSON.parse(baseSnapshot);
      stale.messageId='retired-controller:999';
      stale.snapshotId=stale.messageId;
      stale.index=2;
      transportChannel.postMessage({type:'presenter-state',payload:stale});
    }''')
    output.wait_for_timeout(80)
    assert output.evaluate('window.renders.at(-1)') == 40, output.evaluate('window.renders')
    # Reopening the output must restore the latest move, not the initial snapshot.
    output.reload(wait_until='domcontentloaded')
    output.wait_for_function("document.getElementById('presenterOutputRoot')?.textContent.includes('Slide 40')")
    controller.evaluate('''() => {
      fixture.slides[40].title='Edited title';
      fixture.slides[40].text='Edited title';
      publishPresenterPayload({...fixture,index:40,updatedAt:Date.now()});
      if(sent.at(-1).type!=='presenter-state')throw Error('in-place edit not sent');
    }''')
    output.wait_for_function("document.getElementById('presenterOutputRoot').textContent.includes('Edited title')")
    controller.evaluate('''() => {
      publishPresenterPayload({...fixture,index:4,updatedAt:Date.now()},{force:true});
      if(sent.at(-1).type!=='presenter-state')throw Error('forced resync failed');
      state.presenter.outputTransportVersion=0;
      publishPresenterPayload({...fixture,index:5,updatedAt:Date.now()});
      if(sent.at(-1).type!=='presenter-state')throw Error('legacy output compatibility');
      const valid=readPresenterStoredPayload();
      localStorage.setItem(PRESENTER_NAVIGATION_STORAGE_KEY,'{broken');
      if(readPresenterStoredPayload().index!==valid.index)throw Error('corrupt navigation erased snapshot');
    }''')
    # Do not restart an already-loading video while preparing its first frame.
    controller.evaluate('''async () => {
      let loads=0;
      const video=new EventTarget();
      Object.assign(video,{autoplay:false,readyState:0,networkState:HTMLMediaElement.NETWORK_LOADING,load(){loads++}});
      const ready=preparePresenterOutputVideoForPaint(video);
      video.dispatchEvent(new Event('loadeddata'));
      await ready;
      if(loads)throw Error('loading video restarted');
    }''')
    print('PASS dual-channel deduplication, compact moves, reload, edits, legacy output, video:', result)
    context.close()


def main():
    server, url = start_local_app_server()
    try:
        with sync_playwright() as p:
            browser = launch_chromium(p)
            run(browser, url)
            browser.close()
            browser = p.webkit.launch()
            run(browser, url)
            browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__':
    main()
