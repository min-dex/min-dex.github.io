// Session-only presenter marks. Coordinates are fractions of the unzoomed slide.
const presenterTools = (() => {
  const modes = {highlight:'형광펜', underline:'밑줄', spot:'스포트라이트', pan:'이동'};
  const icons = {highlight:'highlighter', underline:'underline', spot:'flashlight', pan:'hand', minus:'zoom-out', plus:'zoom-in', undo:'undo-2', reset:'rotate-ccw'};
  const button = (id, label) => `<button type="button" class="icon-btn svc-presenter-window-button" aria-label="${label}" data-slide-tool="${id}"${modes[id] ? ' aria-pressed="false"' : ''}><i data-lucide="${icons[id]}" aria-hidden="true"></i><span>${label}</span></button>`;
  const toolbar = `<section class="svc-screen-management" aria-label="발표 도구"><h3>발표 도구</h3><div class="svc-focus-tools">${Object.entries(modes).map(([id,label]) => button(id,label)).join('')}${button('minus','축소')}<output aria-label="화면 배율" title="현재 화면에서 Ctrl 또는 ⌘ + 휠로 확대·축소">100%</output>${button('plus','확대')}${button('undo','한 획 취소')}${button('reset','초기화')}</div></section>`;
  const key = (service, index, slide, live) => JSON.stringify([service,!!live,slide.id || index,slide.elementId,slide.type,slide.title,slide.text]);
  const empty = () => ({zoom:1,x:0,y:0,lines:[],spot:null});
  const clamp = (n,a,b) => Math.min(b,Math.max(a,n));
  let view=empty(), scope='', session='', mode='', frame=null, gesture=null, tick=0, watcher=null;
  let output=null, outputKey='';
  function paint(host, content, model) {
    if (!host || !content) return;
    const {zoom,x,y,lines,spot}=model;
    content.style.scale=zoom===1 ? '' : String(zoom);
    content.style.translate=x||y ? `${x*100}% ${y*100}%` : '';
    let svg=host.querySelector(':scope > .presenter-tool-overlay');
    if (!lines.length && !spot) { svg?.remove(); return; }
    const ns='http://www.w3.org/2000/svg';
    if (!svg) {
      svg=document.createElementNS(ns,'svg'); svg.classList.add('presenter-tool-overlay');
      svg.setAttribute('viewBox','0 0 1600 900'); svg.setAttribute('preserveAspectRatio','none');
      svg.setAttribute('aria-hidden','true'); host.append(svg);
    }
    const fragment=document.createDocumentFragment();
    const coord=(n,offset,size)=>((n-.5)*zoom+.5+offset)*size;
    for (const [tool,ax,ay,bx,by] of lines) {
      const line=document.createElementNS(ns,'line');
      const attrs={x1:coord(ax,x,1600),y1:coord(ay,y,900),x2:coord(bx,x,1600),y2:coord(by,y,900),
        stroke:tool==='highlight'?'#ffdf38':'#ff7160','stroke-width':(tool==='highlight'?34:6)*zoom,
        'stroke-opacity':tool==='highlight'?.48:1,'stroke-linecap':'round'};
      for (const [k,v] of Object.entries(attrs)) line.setAttribute(k,v);
      fragment.append(line);
    }
    if (spot) {
      const mask=document.createElementNS(ns,'path'), cx=spot[0]*1600, cy=spot[1]*900;
      mask.setAttribute('d',`M0 0h1600v900H0z M${cx-120} ${cy}a120 120 0 1 0 240 0a120 120 0 1 0 -240 0z`);
      mask.setAttribute('fill-rule','evenodd'); mask.setAttribute('fill','rgba(0,0,0,.68)');fragment.append(mask);
    }
    svg.replaceChildren(fragment);
  }
  function send(model) {
    if (!scope || !session || session!==state.presenter.outputSessionId) return;
    const message={type:'presenter-tools',key:scope,outputSessionId:session,model};
    try {
      if (state.presenter.channel) state.presenter.channel.postMessage(message);
      else state.presenter.outputWindow?.postMessage(message,location.origin);
    } catch {}
  }
  function draw() { paint(frame,frame?.querySelector('.svc-slide-mini-output'),view); }
  function schedule() {
    if (!tick) tick=requestAnimationFrame(()=>{tick=0;draw();send(view);});
  }
  function controls() {
    if (!frame) return;
    if (mode) frame.dataset.inkMode=mode; else delete frame.dataset.inkMode;
    const bar=frame.closest('.svc-focus-panel').querySelector('.svc-focus-tools');
    for (const b of bar.querySelectorAll('button')) {
      const id=b.dataset.slideTool;
      if (modes[id]) b.setAttribute('aria-pressed',String(mode===id));
      b.disabled=(id==='undo'&&!view.lines.length)||(['minus','pan'].includes(id)&&view.zoom===1)||(id==='plus'&&view.zoom===3);
    }
    bar.querySelector('output').textContent=Math.round(view.zoom*100)+'%';
  }
  function close() {
    if (!frame) return;
    cancelAnimationFrame(tick);tick=0;watcher?.disconnect();
    send(empty()); paint(frame,frame.querySelector('.svc-slide-mini-output'),empty());
    frame.removeEventListener('wheel', wheelZoom);
    delete frame.dataset.inkMode;frame=null;scope='';session='';gesture=null;mode='';view=empty();
  }
  function setZoom(requested, anchor) {
    const [slideX, slideY] = slidePoint(anchor);
    view.zoom = clamp(requested, 1, 3);
    const limit = (view.zoom - 1) / 2;
    view.x = clamp(anchor[0] - .5 - (slideX - .5) * view.zoom, -limit, limit);
    view.y = clamp(anchor[1] - .5 - (slideY - .5) * view.zoom, -limit, limit);
    if (!mode || mode === 'pan') mode = view.zoom > 1 ? 'pan' : '';
  }
  function wheelZoom(event) {
    if (event.currentTarget !== frame || (!event.ctrlKey && !event.metaKey) || !event.deltaY || !event.cancelable) return;
    event.preventDefault();
    if (gesture) return;
    const anchor = point(event);
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? frame.clientHeight : 1;
    // Normalize wheel notches and fine trackpad deltas to the same zoom curve.
    setZoom(view.zoom * Math.pow(1.25, -event.deltaY * unit / 100), anchor);
    if (mode === 'spot') view.spot = anchor;
    controls();
    schedule();
  }
  function action(id) {
    if (modes[id]) {mode=mode===id?'':id;view.spot=null;}
    else if (id==='reset') {mode='';view=empty();}
    else if (id==='undo') view.lines.pop();
    else {
      setZoom(view.zoom + (id === 'plus' ? .5 : -.5), [.5, .5]);
      if (mode !== 'spot') mode = view.zoom > 1 ? 'pan' : '';
    }
    gesture=null;controls();schedule();
  }
  function point(e) {
    const r=frame.getBoundingClientRect();
    return [clamp((e.clientX-r.left)/r.width,0,1),clamp((e.clientY-r.top)/r.height,0,1)];
  }
  function slidePoint([x,y]) {return [(x-.5-view.x)/view.zoom+.5,(y-.5-view.y)/view.zoom+.5];}
  function move(e) {
    if (!mode || !e.isPrimary) return;
    const p=point(e);
    if (mode==='spot') view.spot=p;
    else if (gesture?.id!==e.pointerId) return;
    else if (mode==='pan') {
      const lim=(view.zoom-1)/2;
      view.x=clamp(gesture.x+p[0]-gesture.start[0],-lim,lim);
      view.y=clamp(gesture.y+p[1]-gesture.start[1],-lim,lim);
    } else {
      const line=view.lines.at(-1), end=slidePoint(p);
      line[3]=end[0];line[4]=mode==='underline'?line[2]:end[1];
    }
    schedule();
  }
  function bind(node) {
    node.addEventListener('wheel', wheelZoom, {passive:false});
    node.onpointerdown=e=>{
      if (!mode || !e.isPrimary || e.button!==0) return;
      e.preventDefault();node.setPointerCapture(e.pointerId);
      const start=point(e);gesture={id:e.pointerId,start,x:view.x,y:view.y};
      if (mode==='highlight'||mode==='underline') {
        if (view.lines.length===96) view.lines.shift();
        const p=slidePoint(start);view.lines.push([mode,...p,...p]);controls();
      }
      move(e);
    };
    node.onpointermove=move;
    node.onpointerup=e=>{if (gesture?.id===e.pointerId) {move(e);gesture=null;}};
    node.onlostpointercapture=node.onpointercancel=()=>{gesture=null;};
    node.onpointerleave=()=>{if (view.spot) {view.spot=null;schedule();}};
  }
  function mount(panel,nextKey,nextSession) {
    if (!nextKey) {close();return;}
    if (nextKey!==scope || nextSession!==session) close();
    const node=panel.querySelector('.svc-focus-preview .svc-slide-thumb-frame');
    const changed=frame!==node;
    if (changed) {
      watcher?.disconnect();frame=node;gesture=null;bind(node);
      watcher=new MutationObserver(()=>{if (!node.isConnected) close();});
      watcher.observe(document.getElementById('detailPane'),{childList:true,subtree:true});
    }
    scope=nextKey;session=nextSession;
    panel.querySelector('.svc-focus-tools').onclick=e=>{const b=e.target.closest('[data-slide-tool]');if(b&&!b.disabled) action(b.dataset.slideTool);};
    controls();draw();
  }
  function outputFrame(root,nextKey) {
    if (output && outputKey!==nextKey) paint(output.parentNode,output,empty());
    output=root;outputKey=nextKey;
  }
  function receive(msg,id) {
    if (!output || !id || msg.outputSessionId!==id || !outputKey || msg.key!==outputKey) return;
    const m=msg.model;
    const pair=p=>Array.isArray(p)&&p.length===2&&p.every(v=>Number.isFinite(v)&&v>=0&&v<=1);
    if (!m || !Number.isFinite(m.zoom)||m.zoom<1||m.zoom>3||![m.x,m.y].every(n=>Number.isFinite(n)&&Math.abs(n)<=(m.zoom-1)/2)
      || (m.spot!==null&&!pair(m.spot)) || !Array.isArray(m.lines)||m.lines.length>96
      || !m.lines.every(l=>Array.isArray(l)&&l.length===5&&['highlight','underline'].includes(l[0])&&l.slice(1).every(n=>Number.isFinite(n)&&Math.abs(n)<=2))) return;
    paint(output.parentNode,output,m);
  }
  return {toolbar,key,mount,close,outputFrame,receive};
})();

// Manual media selection belongs with the media controls.
const DAWN_BGM = Object.freeze({ source: "./assets/presenter/dawn-bgm-5efc56784907.mp3", label: "새벽기도 배경음악" });

function serviceBgmPlayerOptions(options = {}) {
  const typeId = options.bgmService?.type_id || options.bgmService?.service_type_id;
  const dawn = (WORSHIP_SERVICE_TYPE_ALIASES[typeId] || typeId) === "holy-week-dawn";
  const currentSource = state.serviceMusic.sourceKey;
  const customMusic = currentSource && !serviceMusicSourceIsSlotOwned(currentSource) && currentSource !== DAWN_BGM.source;
  // A preset is only a binding: rendering must never load, replace or start audio.
  if (!options.source && dawn && !customMusic) return { ...options, ...DAWN_BGM, serviceId: options.bgmService.id, repeatAllowed: true };
  return options;
}

function loadServiceMusicFile(file) {
  if (!file) return;
  const audio = getServiceMusicAudio();
  if (state.serviceMusic.objectUrl) URL.revokeObjectURL(state.serviceMusic.objectUrl);
  state.serviceMusic.objectUrl = URL.createObjectURL(file);
  state.serviceMusic.fileName = file.name || "음악";
  setServiceMusicSource(audio, state.serviceMusic.objectUrl, "manual", { loop: false }, state.serviceMusic.fileName);
  audio.volume = state.serviceMusic.volumeLevel / 5;
  renderPresenterControlState();
}

// Only the desktop controller can launch the system browser. Keep the same
// file picker on the web and on older desktop bridges.
globalThis.MindexBgm = (() => {
  let panel, status = "offline", slot = 0, prepared = -1, pending = -1, timer;
  const labels = {
    offline:"기본 브라우저에서 Premium 로그인을 확인해 주세요.",
    waiting:"브라우저 연결 중…", ready:"주소를 입력하고 준비를 눌러 주세요.",
    queued:"재생 준비 완료", playing:"재생 중", paused:"일시 정지", ended:"재생 종료",
    buffering:"불러오는 중…", hidden:"브라우저의 플레이어 탭을 다시 열어 주세요.",
    blocked:"브라우저에서 영상의 재생 버튼을 눌러 주세요.",
    error:"연결 또는 외부 재생을 확인해 주세요.",
  };
  const urls = ["",""];
  const find = selector => panel.querySelector(selector);
  const send = (action,value) => window.mindexElectron.bgm(action,value).catch(()=>false);
  const pause = () => {
    if (panel && !["offline","waiting"].includes(status)) void send("pause");
  };
  function update(value) {
    status = value;
    if (value !== "waiting") clearTimeout(timer);
    if (value === "offline") prepared = pending = -1;
    if (value === "queued" && pending >= 0) { prepared = pending; pending = -1; }
    if (value === "playing" && (state.serviceMusic.pending || serviceMusicHasActivePlayback())) pause();
    const offline = value === "offline";
    panel.dataset.status = value;
    find('[data-link]').textContent = offline ? "YouTube 열기 ↗" : "연결 종료";
    find('output').textContent = (prepared < 0 ? "" : prepared ? "예배 후 · " : "예배 전 · ") + labels[value];
    const disabled = offline || value === "hidden" || value === "waiting";
    for (const control of panel.querySelectorAll("form button, [data-action], input[type=range]")) {
      control.disabled = disabled || (!!control.dataset.action && prepared < 0);
    }
  }
  function build() {
    panel=document.createElement("div");
    panel.className="svc-bgm-panel";
    panel.popover="auto";
    panel.setAttribute("role","dialog");
    panel.setAttribute("aria-label","예배 전후 BGM");
    panel.innerHTML=`
      <div><strong>현장 BGM</strong><button type="button" data-file>음원 파일</button><button type="button" data-link>YouTube 열기 ↗</button></div>
      <div><button type="button" data-slot="0" aria-pressed="true">예배 전</button><button type="button" data-slot="1" aria-pressed="false">예배 후</button></div>
      <form><input type="url" required placeholder="영상·재생목록 주소" aria-label="YouTube 주소"><button type="submit">준비</button></form>
      <div><button data-action="previous" title="이전" aria-label="이전">⏮︎</button><button data-action="play" title="재생" aria-label="재생">▶︎</button><button data-action="pause" title="일시 정지" aria-label="일시 정지">Ⅱ</button><button data-action="stop" title="정지" aria-label="정지">■</button><button data-action="next" title="다음" aria-label="다음">⏭︎</button></div>
      <label>볼륨<input type="range" min="0" max="100" value="40"><span>40</span></label>
      <output aria-live="polite"></output>
      <small>플레이어 탭이 보이는 상태로 두세요. 광고 여부는 재생 전에 확인하세요.</small>`;
    panel.addEventListener("keydown",event=>event.stopPropagation());
    document.body.append(panel);
    const input=find('input[type=url]');
    input.oninput=()=>{urls[slot]=input.value};
    for(const b of panel.querySelectorAll("[data-slot]"))b.onclick=()=>{
      slot=Number(b.dataset.slot);
      input.value=urls[slot];
      for(const x of panel.querySelectorAll("[data-slot]"))x.setAttribute("aria-pressed",String(x===b));
    };
    find("[data-file]").onclick=()=>{
      if(panel.popover)panel.hidePopover();
      document.querySelector("[data-service-music-file]")?.click();
    };
    find("[data-link]").onclick=async()=>{
      if(status!=="offline"){await send("close");update("offline");return}
      update("waiting");
      timer=setTimeout(()=>{void send("close");update("offline");find("output").textContent="연결 시간이 초과됐어요. 다시 열어 주세요."},20000);
      if(!await send("open"))update("offline");
    };
    find("form").onsubmit=async e=>{
      e.preventDefault();
      pending=slot;
      if(!await send("cue",input.value)){
        pending=-1;
        find("output").textContent="연결 상태와 YouTube 주소를 확인해 주세요.";
      }
    };
    for(const b of panel.querySelectorAll("[data-action]"))b.onclick=()=>{
      const action=b.dataset.action;
      if(["play","next","previous"].includes(action)&&(state.serviceMusic.pending||serviceMusicHasActivePlayback())){
        find("output").textContent="재생 중인 음원을 먼저 멈춰 주세요.";return;
      }
      void send(action);
    };
    find("input[type=range]").oninput=e=>{
      find("label span").textContent=e.target.value;
      void send("volume",Number(e.target.value));
    };
    window.mindexElectron.onBgmState(value=>{
      update(value);
      if(value==="ready")void send("volume",Number(find("input[type=range]").value));
    });
    update("offline");
  }
  let version;
  async function versionLabel() {
    try {
      const info = await window.mindexElectron?.getBuildInfo?.();
      const build = info ? info.build : await fetch("./mindex-build.json").then(r=>r.ok ? r.json() : null);
      const current = info || (build?.buildVersion && build.buildVersion === window.MINDEX_RELEASE);
      const number = current && (build?.productVersion || info?.installedVersion);
      if (number) return "Mindex " + number + (build?.channel === "test" ? " · 테스트" : "");
    } catch {}
    return "Mindex " + (window.MINDEX_RELEASE || "");
  }
  function mount(root) {
    const footer = root.querySelector("[data-presenter-footer]");
    if (!footer) return;
    if (window.mindexElectron?.bgm && window.mindexElectron.onBgmState) {
      if (!panel) build();
      if (!footer.contains(panel)) {
        panel.removeAttribute("popover");
        panel.setAttribute("role","group");
        panel.removeAttribute("style");
        footer.prepend(panel);
      }
    }
    if (footer.dataset.mounted) return;
    footer.dataset.mounted = "true";
    version ??= versionLabel();
    version.then(label=>{footer.querySelector("[data-mindex-version]").textContent=label});
    const broadcast = document.getElementById("desktopBroadcastBtn");
    if (broadcast && !broadcast.disabled) {
      const settings = document.createElement("button");
      settings.type="button";
      settings.className="svc-broadcast-settings";
      settings.textContent="YouTube 방송 설정 ↗";
      settings.onclick=()=>broadcast.click();
      const note = document.createElement("small");
      note.textContent="방송 소리는 선택한 오디오 입력을 따라요.";
      footer.lastElementChild.before(settings,note);
    }
  }
  function open() {
    if(!window.mindexElectron?.bgm || !window.mindexElectron.onBgmState)return false;
    if(panel?.isConnected && !panel.popover && panel.getClientRects().length){
      panel.scrollIntoView({block:"nearest"});
      find(status==="offline" ? "[data-link]" : "input[type=url]").focus({preventScroll:true});
      return true;
    }
    if(!HTMLElement.prototype.showPopover)return false;
    if(panel && !panel.popover){
      document.body.append(panel);
      panel.popover="auto";
      panel.setAttribute("role","dialog");
    }
    if(!panel)build();
    const box=document.querySelector('[data-service-music-action="choose"]')?.getBoundingClientRect();
    panel.showPopover();
    panel.style.left=Math.max(8,Math.min(box?.left||8,innerWidth-panel.offsetWidth-8))+"px";
    panel.style.top=Math.max(8,Math.min((box?.bottom||0)+6,innerHeight-panel.offsetHeight-8))+"px";
    return true;
  }
  return {open,pause,mount};
})();
