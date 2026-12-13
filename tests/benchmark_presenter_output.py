"""Optional offline 300-slide benchmark with a real browser output window.

Run: python3 tests/benchmark_presenter_output.py [chromium|webkit] [--mixed]
Pass --cold-jumps to also measure distant media with untouched URLs.
The receiver samples after two animation frames with a visible active layer.
Only the local fixture server is reachable. Database calls use a fake adapter.
The receiver records the first delivered signal, DOM activation and frame sample.
"""
import argparse
import json
import os
import statistics
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

os.environ["MINDEX_SMOKE_OFFLINE"] = "1"

from smoke_app import (launch_chromium, prepare_server_state_fixture,
                       start_local_app_server, sync_playwright)


FIXTURE = r'''(({mixed, coldJumps}) => {
 const items=Array.from({length:30},(_,i)=>normalizeServiceItem({
   id:'fixture-item-'+i,service_id:'fixture-300',label:'찬양 '+(i+1),raw_title:'합성곡 '+(i+1),
   _worshipSectionKey:i<15?'praise':'response',_worshipSectionTitle:i<15?'찬양':'결단',
   memo:serializeServiceItemMemo({elementType:'praise',inputMode:'manual_praise'})
 },i));
 const svc={id:'fixture-300',type_id:'sunday-second',title:'송출 계측',date:'2026-12-06'};
 const slides=Array.from({length:300},(_,i)=>({id:'frame-'+i,elementId:items[Math.floor(i/10)].id,
   serviceItemIndex:Math.floor(i/10),type:'lyrics',layout:'lower_bar_text',outputContext:'clean',
   title:'합성곡 '+(Math.floor(i/10)+1),text:'BENCH_FRAME_'+String(i).padStart(3,'0')}));
 if (mixed) {
   const starts=[20,30,40,50,...(coldJumps?[80,110,140,170,200,230,260,290]:[])];
   for (const start of starts) {
     Object.assign(slides[start+1],{type:'scripture',elementType:'scripture_text',layout:'scripture',title:'성경봉독',reference:'요한복음 3:16',scriptureContext:'reading'});
     Object.assign(slides[start+2],{type:'title-assignee',elementType:'title_assignee',layout:'lower_bar_text',title:'설교',assignee:'검증 담당자'});
     Object.assign(slides[start+3],{type:'image',elementType:'image',layout:'media',sourceType:'score',title:'악보',
       imageSrc:'/assets/hymn-scores/388/slide-01.webp?bench='+String(start+3)});
     Object.assign(slides[start+4],{type:'video',elementType:'video',layout:'media',title:'봉헌찬양',
       videoSrc:'/assets/presenter/chromakey-ready-loop-fast.mp4?bench='+String(start+4),
       playback:{muted:true,autoplay:true,autoAdvanceOnEnd:false}});
     Object.assign(slides[start+5],{type:'blank',elementType:'blank',layout:'blank',title:'빈 화면'});
   }
 }
 state.services=[svc];state.serviceTypes=[{id:svc.type_id,name:'합성 예배'}];state.serviceError='';state.connectionError='';state.loading=false;state.serviceItems={[svc.id]:items};state.selectedServiceId=svc.id;
 state.module='presenter';document.body.dataset.module='presenter';songCatalogLoaded=true;
 state.loadedWorshipServiceIds.add(svc.id);
 window.dbCalls=[];
 state.client={from:(name)=>{dbCalls.push('table:'+name);return {select:()=>({eq:()=>({single:async()=>({data:{id:svc.id,save_revision:1},error:null})})})}},
 rpc:async(name,args)=>{dbCalls.push('rpc:'+name+':'+(args?.p_action||''));
 if(name==='mindex_remote_output')return {data:{ok:true,id:'local-registry',token:'fixture-only',code:'0000',links:[]},error:null};
 throw Error('unexpected DB call '+name);
 }};
 state.config.authRequired=false;
 hydratePresenterServiceData=async()=>{};
 hydratePresenterOutputInBackground=()=>{};
 buildServicePresenterSlides=()=>slides;
 presenterSlideBuildSourceSignature=()=> 'fixture-300';
 preparePresenterService(svc.id);
 renderServiceList();renderPresenterDetail();renderPresenterControlState(svc.id);
 if(state.presenter.slides.length!==300||!document.querySelector('.svc-slide-board'))throw Error('300-slide board did not render');
 window.fixtureOpen=document.createElement('button');fixtureOpen.id='bench-open';fixtureOpen.textContent='시작';
 fixtureOpen.style.cssText='position:fixed;top:2px;left:300px;z-index:9999';
 document.body.append(fixtureOpen);fixtureOpen.onclick=()=>runPresenterAction('open',svc.id);
})'''
OBSERVE_FRAME = r'''() => {
 let last='';
 const now=()=>performance.timeOrigin+performance.now();
 window.benchDecoded={};
 const markDecoded=source=>{
   const index=source && new URL(source,location.href).searchParams.get('bench');
   if(index) benchDecoded[index] ??= now();
 };
 const decode=HTMLImageElement.prototype.decode;
 HTMLImageElement.prototype.decode=function(){
   const result=decode.call(this);
   const source=this.src;
   result.then(()=>markDecoded(source),()=>{});
   return result;
 };
 document.addEventListener('loadeddata',event=>markDecoded(event.target.currentSrc),true);
 const videoStarts=new WeakMap();
 const play=HTMLMediaElement.prototype.play;
 HTMLMediaElement.prototype.play=function(...args){
   if(this.matches('video.presenter-video') && typeof this.requestVideoFrameCallback==='function'
      && !videoStarts.has(this)){
     const first={requested:now()};
     first.presented=new Promise(resolve=>{
       this.requestVideoFrameCallback((_,frame)=>{
         resolve({at:performance.timeOrigin+frame.expectedDisplayTime, mediaTime:frame.mediaTime});
       });
     });
     videoStarts.set(this,first);
   }
   return play.apply(this,args);
 };
 const sampleFrames=sample=>{
   requestAnimationFrame(()=>{
     sample.firstFrame=now();
     requestAnimationFrame(()=>{ sample.frame=now(); });
   });
 };
 const read=()=>{
   const frame=document.querySelector('#presenterOutputRoot .presenter-output-layer.is-active');
   const key=JSON.parse(frame?.dataset.presenterFrameKey || '[]');
   const index=key[0]==='fixture-300'?String(key[1]).match(/^frame-(\d+)$/)?.[1]:undefined;
   const mark=index===undefined?'':'BENCH_FRAME_'+index.padStart(3,'0');
   if(!mark||mark===last||!frame.getBoundingClientRect().width)return;
   last=mark;
   const sample=window.benchFrames[mark]={active:now()};
   const video=frame.querySelector('video.presenter-video');
   if(!video){
     const image=frame.querySelector('img.presenter-image');
     sample.imageReadyAtActivation=Boolean(image?.complete && image.naturalWidth);
     sampleFrames(sample);
     return;
   }
   const decoded=()=>{sample.decoded=now();};
   if(video.readyState>=HTMLMediaElement.HAVE_CURRENT_DATA)decoded();
   else video.addEventListener('loadeddata',decoded,{once:true});
   const first=videoStarts.get(video);
   if(first){
     sample.playRequested=first.requested;
     first.presented.then(frame=>{
       sample.videoFrame=frame.at;
       sample.videoMediaTime=frame.mediaTime;
       sampleFrames(sample);
     });
   } else if(typeof video.requestVideoFrameCallback==='function'){
     video.requestVideoFrameCallback((_,frame)=>{
       sample.videoFrame=performance.timeOrigin+frame.expectedDisplayTime;
       sample.videoMediaTime=frame.mediaTime;
       sampleFrames(sample);
     });
   } else if(sample.decoded){sampleFrames(sample);}
   else video.addEventListener('loadeddata',()=>sampleFrames(sample),{once:true});
 };
 window.benchFrames={};new MutationObserver(read).observe(document.getElementById('presenterOutputRoot'),{subtree:true,childList:true,attributes:true,characterData:true});read();
}'''

MEASURE_RECEIPT = """() => {
 if (new URLSearchParams(location.search).get('output') !== 'presenter') return;
 window.benchReceived = {};
 const isNavigation = message => ['presenter-navigation', 'presenter-state'].includes(message?.type);
 const remember = (payload, carrier) => {
   if (payload?.serviceId && payload.serviceId !== 'fixture-300') return;
   const index = payload?.index;
   if (typeof index !== 'number') return;
   benchReceived[index] ??= { at: performance.timeOrigin + performance.now(), carrier };
 };
 window.addEventListener('message', event => {
   if (event.origin === location.origin && event.source === window.opener &&
       isNavigation(event.data)) {
     remember(event.data.payload, 'window');
   }
 }, true);
 window.addEventListener('storage', event => {
   if (event.key === 'mindex.presenter.state.navigation') {
     try { remember(JSON.parse(event.newValue), 'storage'); } catch {}
   }
 }, true);
 const channelHandler = Object.getOwnPropertyDescriptor(BroadcastChannel.prototype, 'onmessage');
 Object.defineProperty(BroadcastChannel.prototype, 'onmessage', {
   ...channelHandler,
   set(handler) {
     return channelHandler.set.call(this, typeof handler !== 'function' ? handler : function (event) {
       if (isNavigation(event.data)) remember(event.data.payload, 'channel');
       return handler.call(this, event);
     });
   },
 });
}"""

WORKSPACE = r"""() => {
  const medianMs = {};
  const time = (key, fn, count=9, batch=1) => {
    const samples = [];
    for (let i=0; i<=count; i++) {
      const start = performance.now();
      for (let k=0; k<batch; k++) fn();
      if (i) samples.push((performance.now()-start)/batch);
    }
    medianMs[key] = +samples.sort((a,b)=>a-b)[count>>1].toFixed(3);
  };
  state.songs = Array.from({length:1400}, (_,i)=>({
    id:'s'+i, title:'찬양 '+(i*613%1400), versions:[], _singleSongRecord:true, same_song_ids:[]
  }));
  clearSearchCaches();
  time('board',renderPresenterDetail,7);
  const options = document.querySelectorAll('#servicePraiseOptions option').length;
  state.pageTabs = Array.from({length:8},()=>newPageTab({module:'home'}));
  state.pageTabIndex = 2;
  renderPageTabs();
  const tab = refs.pageTabs.firstElementChild;
  time('tabs',renderPageTabs,9,50);
  const retained = tab === refs.pageTabs.firstElementChild;
  time('status',renderConnectionStatus,9,100);
  Object.assign(state,{module:'praise',search:'',praiseFilter:'all',selectedSongId:'s7'});
  let views = 0;
  const view = songListView;
  songListView = (...args)=>{ views++; return view(...args); };
  try { renderSongList(); } finally { songListView = view; }
  time('list',renderSongList);
  time('sort',getFilteredSongs);
  time('relations',()=>renderSingleSongRelations(state.songs[2]),9,4);
  return {medianMs, options, retained, views};
}"""


def p95(samples):
    return sorted(samples)[int((len(samples) - 1) * .95 + .5)]


def measure(browser, engine, url, overrides, mixed=False, cold_jumps=False, auto_scroll=True, jump_via="number", workspace=False):
    context = browser.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
    origin = urlsplit(url).netloc
    requests = []
    media_requests = []
    jumps = [83, 114, 143, 174, 203, 234, 263, 294] if cold_jumps else []
    held_media = {str(index) for index in jumps}

    def route(request_route):
        request = request_route.request
        address = urlsplit(request.url)
        if address.netloc == origin and address.path in overrides:
            request_route.fulfill(path=overrides[address.path], content_type="application/javascript")
        elif address.netloc == origin and request.method in ("GET", "HEAD") and not (
            held_media.intersection(parse_qs(address.query).get("bench", ()))
        ):
            request_route.continue_()
        else:
            request_route.abort()

    def observe_request(request):
        address = urlsplit(request.url)
        requests.append(address)
        media_index = parse_qs(address.query).get("bench", ())
        if mixed and media_index and not held_media.intersection(media_index):
            media_requests.append(request)

    context.on("request", observe_request)
    context.route("**/*", route)
    context.add_init_script(f"({MEASURE_RECEIPT})()")
    try:
        controller = context.new_page()
        controller.goto(url)
        controller.wait_for_function("!!window.MindexPresenterLifetime && !document.body.classList.contains('ui-booting')")
        prepare_server_state_fixture(controller)
        controller.evaluate(FIXTURE, {"mixed": mixed, "coldJumps": cold_jumps})
        if workspace:
            return {"engine": engine, **controller.evaluate(WORKSPACE)}
        with controller.expect_popup() as popup:
            controller.click("#bench-open")
        output = popup.value
        output.wait_for_selector("#presenterOutputRoot .presenter-output-layer.is-active", state="attached")
        output.evaluate(OBSERVE_FRAME)
        controller.evaluate("runPresenterAction('jump','fixture-300',{index:20})")
        output.wait_for_function("window.benchFrames.BENCH_FRAME_020?.frame")
        controller.wait_for_function("dbCalls.includes('rpc:mindex_remote_output:tick')")
        controller.evaluate("""([autoScroll, jumpVia]) => {
            dbCalls.length = 0;
            window.benchSent = {};
            window.benchControl = {};
            window.benchCurrentControl = null;
            const timePart = (name, run) => (...args) => {
                const started = performance.now();
                try { return run(...args); }
                finally {
                    if (benchCurrentControl) benchCurrentControl[name] =
                        (benchCurrentControl[name] || 0) + performance.now() - started;
                }
            };
            patchPresenterControlsTop = timePart('previewPatch', patchPresenterControlsTop);
            scrollPresenterBoardToIndex = timePart('boardScroll', autoScroll ? scrollPresenterBoardToIndex : () => {});
            updateSaveState = timePart('saveState', updateSaveState);
            refreshIcons = timePart('icons', refreshIcons);
            const updateControls = updatePresenterNavigationControls;
            updatePresenterNavigationControls = (...args) => {
                const started = performance.timeOrigin + performance.now();
                const index = state.presenter.index;
                const parts = {};
                benchCurrentControl = parts;
                try { return updateControls(...args); }
                finally {
                    benchCurrentControl = null;
                    benchControl[index] = {started, ended: performance.timeOrigin + performance.now(), parts};
                }
            };
            const output = state.presenter.outputWindow;
            if (jumpVia === 'remote') {
                window.benchRemote = MindexRemote.adapter('fixture-300', state.presenter.outputSessionId, output);
                window.benchCatalogKey = benchRemote.read().catalogKey;
            }
            const postMessage = output.postMessage.bind(output);
            output.postMessage = (message, target) => {
                if (['presenter-navigation', 'presenter-state'].includes(message?.type)) {
                    benchSent[message.payload.index] = performance.timeOrigin + performance.now();
                }
                return postMessage(message, target);
            };
        }""", [auto_scroll, jump_via])
        first_request = len(requests)
        phases = {name: [] for name in ("inputToSend", "sendToReceive", "receiveToActive",
                                        "activeToFirstFrame", "firstToSecondFrame", "inputToFirstFrame", "total")}
        carriers = {}
        transitions = {}
        media_samples = []
        media_frames = []
        media_issued = {}
        frames_and_indices = []
        for index in [*range(21, 61), *jumps]:
            held_media.discard(str(index))
            issued = controller.evaluate("""async ([index, jump, via]) => {
                const at = performance.timeOrigin + performance.now();
                if (jump && via === 'remote') {
                    await benchRemote.execute('jump', {key: benchCatalogKey, index});
                } else if (jump && via === 'outline') {
                    const item = document.createElement('button');
                    Object.assign(item.dataset, {
                        serviceOutlineSlide: String(index), serviceOutlineService: 'fixture-300',
                        serviceOutlineItemId: state.presenter.slides[index].elementId,
                    });
                    refs.songList.append(item);
                    try { item.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); }
                    finally { item.remove(); }
                } else if (jump) {
                    state.presenter.jumpDraft = String(index + 1);
                    commitPresenterJumpDraft('fixture-300');
                }
                else runPresenterAction('next','fixture-300');
                return at;
            }""", [index, index in jumps, jump_via])
            mark = f"BENCH_FRAME_{index:03d}"
            output.wait_for_function("(mark) => window.benchFrames[mark]?.frame", arg=mark, timeout=4000)
            rendered, receipt = output.evaluate("([mark, index]) => [benchFrames[mark], benchReceived[index]]", [mark, index])
            sent = controller.evaluate("(index) => benchSent[index]", index)
            assert sent is not None and receipt is not None, (index, sent, receipt)
            received = receipt["at"]
            carriers[receipt["carrier"]] = carriers.get(receipt["carrier"], 0) + 1
            phases["inputToSend"].append(sent - issued)
            phases["sendToReceive"].append(max(0, received - sent))
            phases["receiveToActive"].append(rendered["active"] - received)
            phases["activeToFirstFrame"].append(rendered["firstFrame"] - rendered["active"])
            phases["firstToSecondFrame"].append(rendered["frame"] - rendered["firstFrame"])
            phases["inputToFirstFrame"].append(rendered["firstFrame"] - issued)
            phases["total"].append(rendered["frame"] - issued)
            frames_and_indices.append((rendered["firstFrame"], index))
            if mixed:
                name = {1: "scripture", 2: "sermon", 3: "score", 4: "offeringVideo", 5: "blank"}.get(index % 10, "lyrics")
                transitions.setdefault(name, []).append(rendered["frame"] - issued)
                if name == "offeringVideo":
                    assert "decoded" in rendered
                    media_samples.append({
                        "index": index, "activeToDecodedMs": round(rendered["decoded"] - rendered["active"], 1),
                        "inputToVideoFrameMs": round(rendered["videoFrame"] - issued, 1) if "videoFrame" in rendered else None,
                        "activeToVideoFrameMs": round(rendered["videoFrame"] - rendered["active"], 1) if "videoFrame" in rendered else None,
                        "playToVideoFrameMs": round(rendered["videoFrame"] - rendered["playRequested"], 1)
                        if "videoFrame" in rendered and "playRequested" in rendered else None,
                        "videoMediaTime": rendered.get("videoMediaTime"),
                    })
                if name in ("score", "offeringVideo"):
                    media_issued[index] = issued
                    decoded = output.evaluate("(index) => benchDecoded[index]", index)
                    decoded = rendered.get("decoded") if decoded is None else decoded
                    shown = rendered.get("videoFrame", rendered["firstFrame"])
                    if index in jumps:
                        assert decoded is not None and decoded >= issued, ("unverified cold jump", index, decoded, issued)
                    else:
                        assert decoded is not None or rendered.get("imageReadyAtActivation"), (name, index, rendered)
                    media_frames.append({
                        "index": index, "type": name, "action": "coldJump" if index in jumps else "next",
                        "inputToSendMs": round(sent - issued, 1),
                        "sendToReceiveMs": round(max(0, received - sent), 1),
                        "inputToActiveMs": round(rendered["active"] - issued, 1),
                        "activeToFrameMs": round(shown - rendered["active"], 1),
                        "inputToDecodedMs": round(decoded - issued, 1) if decoded is not None else None,
                        "decodedToFrameMs": round(shown - decoded, 1) if decoded is not None else None,
                        "inputToFrameMs": round(shown - issued, 1),
                    })
        last_index = jumps[-1] if jumps else 60
        controller.wait_for_function("""([index, autoScroll]) => {
            if (!benchControl[index] || pendingPresenterNavigationControls) return false;
            if (!autoScroll) return true;
            const thumb = document.querySelector(`.svc-slide-thumb.active[data-presenter-index="${index}"]`);
            const box = thumb?.getBoundingClientRect();
            const viewport = refs.detailPane.getBoundingClientRect();
            return box && box.bottom > viewport.top && box.top < viewport.bottom;
        }""", arg=[last_index, auto_scroll and (not cold_jumps or jump_via == "number")])
        scroll_top = controller.evaluate("refs.detailPane.scrollTop")
        if auto_scroll:
            assert scroll_top > 0, "automatic scrolling did not run"
        calls = controller.evaluate("dbCalls.splice(0)")
        measured = requests[first_request:]

        controller.wait_for_function("dbCalls.length >= 2", timeout=6000)
        idle_calls = controller.evaluate("dbCalls")
        updates = controller.evaluate("benchControl")
        for sample in media_frames:
            update = updates.get(str(sample["index"]))
            if update:
                issued = media_issued[sample["index"]]
                sample["controllerStartMs"] = round(update["started"] - issued, 1)
                sample["controllerEndMs"] = round(update["ended"] - issued, 1)
                sample["scrollMs"] = round(update["parts"].get("boardScroll", 0), 1)
        control_samples = [updates[str(index)] for _, index in frames_and_indices if str(index) in updates]
        if control_samples:
            phases["controllerUpdate"] = [sample["ended"] - sample["started"] for sample in control_samples]
            for part in ("previewPatch", "boardScroll", "saveState", "icons"):
                phases[part] = [sample["parts"].get(part, 0) for sample in control_samples]
        tick = "rpc:mindex_remote_output:tick"
        assert all(call == tick for call in idle_calls), idle_calls
        media_http = {index: [] for index in media_issued}
        for request in media_requests:
            index = int(parse_qs(urlsplit(request.url).query)["bench"][0])
            if index not in media_issued or request.frame.page != output:
                continue
            timing = request.timing
            if timing["startTime"] < 0:
                continue
            media_http[index].append({
                "startRelativeToNavMs": round(timing["startTime"] - media_issued[index], 1),
                "ttfbMs": round(timing["responseStart"], 1) if timing["responseStart"] >= 0 else None,
                "completeMs": round(timing["responseEnd"], 1) if timing["responseEnd"] >= 0 else None,
            })
        return {
            "engine": engine, "slides": 300, "steps": len(phases["total"]), "mixed": mixed,
            "autoScroll": auto_scroll,
            "jumpVia": jump_via,
            "phasesMs": {name: {"median": round(statistics.median(samples), 1), "p95": round(p95(samples), 1)}
                         for name, samples in phases.items()},
            "firstObservedCarrier": carriers,
            "controllerUpdatesBeforeFirstFrame": sum(
                str(index) in updates and updates[str(index)]["started"] < frame
                for frame, index in frames_and_indices
            ),
            "contentCalls": [call for call in calls if call != tick],
            "registryTicks": calls.count(tick), "idleRegistryTicks": idle_calls.count(tick),
            "externalRequests": len([url for url in measured if url.netloc != origin]),
            "localHttpRequests": len([url for url in measured if url.netloc == origin]),
            "autoScrollTop": scroll_top,
            "transitionMs": {name: {"median": round(statistics.median(samples), 1), "max": round(max(samples), 1)}
                             for name, samples in transitions.items()},
            "offeringVideo": media_samples,
            "mediaFrames": media_frames,
            "outputMediaHttp": media_http,
        }
    finally:
        context.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("engine", nargs="?", choices=("chromium", "webkit"))
    parser.add_argument("--presenter-ui", type=Path, help="serve a local comparison copy of mindex.presenter-ui.js")
    parser.add_argument("--presenter", type=Path, help="serve a local comparison copy of mindex.presenter.js")
    parser.add_argument("--before-jump", type=Path, help="serve original presenter-controller.js and presenter-board.js from this directory")
    parser.add_argument("--mixed", action="store_true", help="include scripture, sermon, score, video and blank transitions")
    parser.add_argument("--cold-jumps", action="store_true", help="include distant jumps to unvisited scores and videos")
    parser.add_argument("--jump-via", choices=("number", "remote", "outline"), default="number")
    parser.add_argument("--before-paths", type=Path, help="serve controller and remote scripts from this directory")
    parser.add_argument("--no-scroll", action="store_true", help="suppress controller board scrolling for comparison")
    parser.add_argument("--workspace", action="store_true", help="measure synchronous UI work with 1400 songs instead of output latency")
    args = parser.parse_args()
    overrides = {name: path for name, path in {"/mindex.presenter-ui.js": args.presenter_ui,
                                              "/mindex.presenter.js": args.presenter}.items() if path is not None}
    if args.before_jump:
        for name in ("mindex.presenter-controller.js", "mindex.presenter-board.js"):
            overrides["/" + name] = args.before_jump / name
    if args.before_paths:
        for name in ("mindex.presenter-controller.js", "mindex.remote.js"):
            overrides["/" + name] = args.before_paths / name
    server, url = start_local_app_server()
    try:
        with sync_playwright() as playwright:
            engines = {"chromium": lambda: launch_chromium(playwright), "webkit": playwright.webkit.launch}
            for name, launch in engines.items():
                if args.engine and args.engine != name:
                    continue
                with launch() as browser:
                    print(json.dumps(measure(browser, name, url, overrides,
                                             args.mixed or args.cold_jumps, args.cold_jumps, not args.no_scroll,
                                             args.jump_via, args.workspace)), flush=True)
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
