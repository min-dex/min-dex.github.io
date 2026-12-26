(() => {
  "use strict";
  if (isPresenterOutputRoute()) return;
  const trigger = document.getElementById("monitorPanelBtn");
  if (!trigger) return;
  const REPORT_MS = 60000, STALE_MS = 180000;
  const TOKEN_KEY = "mindex.monitor.deviceReporter";
  const tabs=new Map();
  let tabChannel=null;
  try { tabChannel=new BroadcastChannel("mindex.monitor.presence.v1"); } catch {}
  const tabId = crypto.randomUUID();
  const withDeviceLock = task => navigator.locks?.request ? navigator.locks.request("mindex-monitor-device-report", task) : task();
  let resumeReady = false;
  const requests = new Map();
  const renderKeys = new WeakMap();
  let remoteRows = [];
  let remoteVerified = false, lastReportAt = 0, reportedOutput = null;
  let reporter = null, uploading = false, reading = false;
  let viewSerial = 0, shareSerial = 0, retryAt = 0, failures = 0;
  let enabled = true, name = "";
  try { name = window.MINDEX_SERVER_STORAGE?.getItem("local","mindex.monitor.name") || ""; } catch {}
  const ua = navigator.userAgent;
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac/.test(ua) ? "macOS" : "Other";
  const safariBrowser = /Safari\//.test(ua) && !/(?:Chrome|Chromium|CriOS|Edg|Whale)\//.test(ua);
  const browser = window.mindexElectron?.isDesktop === true ? "Mindex App" : safariBrowser ? "Safari" : "Chrome";
  const defaultName = `${os} · ${browser}`;
  const normalizeLegacyDefaultName = value => {
    const text = String(value || "").trim();
    if (text === `${os} 앱 · Mindex`) return `${os} · Mindex App`;
    const legacyWeb = text.match(new RegExp(`^${os} 웹 · (?:Chrome|Safari|Whale|Edge|Firefox|Browser)$`));
    return legacyWeb ? `${os} · ${browser}` : text;
  };
  name = normalizeLegacyDefaultName(name);
  const panel = document.createElement("dialog");
  panel.className = "monitor-panel"; panel.setAttribute("aria-labelledby", "monitorTitle");
  panel.innerHTML = `<header><h2 id="monitorTitle">접속 현황</h2><button class="icon-btn" type="button" data-close title="닫기" aria-label="닫기"><i data-lucide="x"></i></button></header>

    <div class="monitor-scroll"><div class="monitor-status-grid">
    <section class="monitor-section" aria-labelledby="monitorRemoteTitle"><div class="monitor-section-heading"><h3 id="monitorRemoteTitle">현재 접속</h3><span data-count></span><button class="icon-btn" type="button" data-refresh title="새로고침" aria-label="새로고침"><i data-lucide="refresh-cw"></i></button></div>
    <p class="monitor-message" role="status"></p><div data-devices></div></section>
    <section class="monitor-section" aria-label="송출 현황" data-output-section hidden>
    <div class="monitor-section-heading"><h3>송출 현황</h3><button class="btn secondary" type="button" data-show-codes aria-expanded="false" aria-controls="monitorCodeEntry">코드 보기</button></div>
    <div id="monitorCodeEntry" data-code-entry hidden><label>관리자 PIN <input data-pin type="password" inputmode="numeric" maxlength="4" autocomplete="off"></label> <button class="btn secondary" type="button" data-check-pin>확인</button></div>
    <p data-code-status role="status"></p><div data-outputs></div></section></div>
    <section class="monitor-section"><h3>이 접속</h3><div class="monitor-toolbar"><label for="monitorName">접속명</label><input id="monitorName" maxlength="60" autocomplete="off" placeholder="예: 본당 송출 PC" aria-describedby="monitorNameStatus"><button class="btn secondary" type="button" data-name-retry hidden>다시 저장</button></div><p id="monitorNameStatus" data-name-status role="status"></p><p class="monitor-share-status" role="status"></p><p>같은 브라우저 프로필의 창·탭은 하나로 표시합니다. 다른 브라우저·프로필은 별도로 표시하며, 브라우저 데이터 삭제 시 이름이 초기화됩니다.</p></section></div>`;
  document.body.append(panel);
  const $ = (selector) => panel.querySelector(selector);
  $("#monitorName").value = name || defaultName;
  function message(text) { $(".monitor-message").textContent = text; }
  panel.addEventListener('keydown', event => event.stopPropagation());
  let nameDirty = false, nameSaveSerial = 0, nameSaving = false, nameRequested = null;
  function updateReadControls() {
    const busy = reading || outputBusy;
    $('[data-refresh]').disabled = busy;
    $('[data-refresh]').setAttribute('aria-busy', String(busy));
    $('[data-refresh]').setAttribute('aria-label', busy ? '접속 현황 확인 중' : '접속 현황 새로고침');
    $('[data-refresh]').title = busy ? '접속 현황 확인 중' : '접속 현황 새로고침';
    $('[data-devices]').setAttribute('aria-busy', String(reading));
    $('[data-outputs]').setAttribute('aria-busy', String(outputBusy));
  }
  function shareMessage(text) { $(".monitor-share-status").textContent = text; }
  function timestamp(value) {
    const time = Date.parse(value);
    return Number.isFinite(time) && time <= Date.now() + 5000 ? time : 0;
  }
  function isStale(row) { const time = timestamp(row.last_seen); return !time || Date.now() - time > STALE_MS; }
  function localOutput() {
    const p = state.presenter;
    return Boolean(p.outputConnectedAt && Date.now() >= p.outputConnectedAt && Date.now() - p.outputConnectedAt <= PRESENTER_OUTPUT_HEARTBEAT_TTL_MS);
  }
  function recordTab(remove = false) {
    const value=remove?null:{at:Date.now(),output:localOutput()};
    if(value)tabs.set(tabId,value);else tabs.delete(tabId);
    try{tabChannel?.postMessage({id:tabId,value})}catch{}
  }
  if(tabChannel){
    tabChannel.onmessage=({data})=>{
      if(data?.hello){recordTab();return}
      if(typeof data?.id!=="string"||data.id===tabId)return;
      if(data.value&&Number.isFinite(data.value.at))tabs.set(data.id,data.value);else tabs.delete(data.id);
      if(snapshot().output!==reportedOutput)void upload();
    };
    tabChannel.postMessage({hello:true});
  }
  function snapshot() {
    let output = enabled && localOutput();
    for(const [id,tab] of tabs){
      if(tab.at>Date.now()+5000||Date.now()-tab.at>=STALE_MS){tabs.delete(id);continue}
      if(tab.output===true)output=true;
    }
    return { name: name.trim().slice(0,60) || defaultName, os, browser, output };
  }
  function renderDevice(root, data, lastSeen, id = "local") {
    const local = id === "local";
    const row = document.createElement("section"); row.className = "monitor-device";
    row.dataset.health = "fresh";
    const heading = document.createElement("strong");
    heading.textContent = String(data.name || `${data.os || ""} ${data.browser || ""}`.trim() || "이름 없는 접속").slice(0, 80); row.append(heading);
    const status = document.createElement("span"); status.className = "monitor-health";
    status.textContent = data.output === true ? "송출 중" : "송출 안 함"; row.append(status);
    const identity = document.createElement("p"); identity.className = "monitor-environment";
    const browserLabel = String(data.browser || "").trim().replace(/^(?:앱|웹)\s*·\s*/, "");
    identity.textContent = `${local ? "이 접속 · " : ""}${data.os || ""} · ${browserLabel === "Mindex" ? "Mindex App" : browserLabel || "Browser"}`;
    row.append(identity);
    const seen = document.createElement("p"); seen.className = "monitor-environment";
    const at = timestamp(lastSeen);
    seen.textContent = at ? `최근 응답 · ${new Date(at).toLocaleString("ko-KR",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false})}` : "최근 응답 · 확인되지 않음";
    row.append(seen); root.append(row);
  }
  function renderRows(root, rows) {
    const key = JSON.stringify(rows.map(row=>[row.id,row.status.name,row.status.os,row.status.browser,row.status.output,row.last_seen]));
    if (renderKeys.get(root) === key) return;
    renderKeys.set(root, key); root.replaceChildren();
    for (const row of rows) renderDevice(root, row.status, row.last_seen, row.id);
  }
  function renderRemote() {
    const rows = remoteVerified ? remoteRows.filter(row => !isStale(row)) : [];
    $("[data-count]").textContent = remoteVerified ? `${rows.length}개 접속` : "";
    renderRows($("[data-devices]"), rows);
    if (!rows.length) $("[data-devices]").textContent = !remoteVerified ? "접속 상태를 확인하지 못했습니다." : "현재 접속이 없습니다.";
  }
  async function rpc(name, args) {
    if (!state.client?.rpc) throw Error("원격 조회에 필요한 DB 클라이언트가 준비되지 않았습니다. 잠시 후 다시 시도해 주세요.");
    if (!navigator.onLine) throw Error("네트워크 연결이 끊겼습니다.");
    const controller = new AbortController();
    requests.set(controller, name === "mindex_monitor_presence" ? "viewer" : "reporter");
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const { data, error } = await state.client.rpc(name, args).abortSignal(controller.signal);
      if (controller.signal.aborted) throw Error("서버 응답 시간이 초과되었습니다.");
      if (error) throw Error(error.code === "PGRST202" || error.code === "42883" ? "원격 조회 서버 설정이 필요합니다." : "서버 요청에 실패했습니다.");
      return data;
    } catch (error) {
      if (controller.signal.aborted) throw Error("서버 응답 시간이 초과되었습니다.");
      throw Error(["원격 조회 서버 설정이 필요합니다.", "서버 요청에 실패했습니다."].includes(error?.message) ? error.message : "서버에 연결하지 못했습니다.");
    } finally { clearTimeout(timeout); requests.delete(controller); }
  }
  function readToken() {
    try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return reporter || ''; }
  }
  function rememberToken(token) {
    reporter = token;
    try { if (token) localStorage.setItem(TOKEN_KEY,token); else localStorage.removeItem(TOKEN_KEY); } catch {}
  }
  async function resume() {
    recordTab(); resumeReady=true; void upload();
  }
  async function upload() {
    if (window.MINDEX_BACKEND === "local-d1") return;
    if (!resumeReady || !enabled || uploading || Date.now() < retryAt || !state.client) return;
    const serial = shareSerial; uploading = true;
    try {
      await withDeviceLock(async () => {
      let sent;
      for (let attempt = 0; attempt < 2; attempt++) {
        let token = readToken();
        if (!/^[a-f0-9]{64}$/.test(token)) {
          token = await rpc("mindex_monitor_register", {});
          if (!token || !/^[a-f0-9]{64}$/.test(token)) throw Error("접속 등록 서버 설정 또는 접속 상한을 확인해 주세요.");
          rememberToken(token);
        }
        if (serial !== shareSerial || !enabled) return;
        sent = snapshot();
        if (await rpc("mindex_monitor_ping", {p_token:token,p_status:sent})) break;
        rememberToken(null);
        if (attempt === 1) throw Error("접속 등록이 만료되었습니다.");
      }
      if (serial !== shareSerial || !enabled) return;
      failures = 0; retryAt = 0; lastReportAt = Date.now(); reportedOutput = sent.output;
      shareMessage(`최근 전송 · ${new Date(lastReportAt).toLocaleTimeString()}`);
      if (panel.open) void refresh();
      });
    } catch (e) {
      if (serial !== shareSerial || !enabled) return;
      retryAt = Date.now() + Math.min(300000, REPORT_MS * 2 ** Math.min(++failures - 1, 3));
      shareMessage(`${e.message} 자동 재시도 예정 · 최근 전송 ${lastReportAt ? new Date(lastReportAt).toLocaleTimeString() : "없음"}`);
    } finally { uploading = false; }
  }
  let codeToken='', outputRequest=0, outputBusy=false, outputKey='';
  function logout(token){
    if(token)void rpc('mindex_remote_admin',{p_action:'logout',p_token:token}).catch(()=>{});
  }
  function hideCodes(){
    logout(codeToken);codeToken='';outputRequest++;outputBusy=false;outputKey='';
    $('[data-outputs]').replaceChildren();$('[data-pin]').value='';
    $('[data-code-entry]').hidden=true;$('[data-code-status]').textContent='';
    $('[data-show-codes]').textContent='코드 보기';
    $('[data-show-codes]').setAttribute('aria-expanded','false');updateReadControls();
  }
  async function refreshOutputs(){
    if(!panel.open||document.hidden||outputBusy)return;
    const serial=++outputRequest, token=codeToken;outputBusy=true;updateReadControls();
    try{
      const result=token?await rpc('mindex_remote_admin',{p_action:'list',p_token:token}):await rpc('mindex_remote_outputs',{});
      if(serial!==outputRequest)return;
      if(token&&result?.error==='expired'){hideCodes();void refreshOutputs();return;}
      if(!result?.ok||!Array.isArray(result.outputs))throw Error();
      const {outputDirectorySummary}=await import('./mindex.remote-admin.mjs?v=12');
      if(serial!==outputRequest)return;
      const items=result.outputs.filter(item=>String(item?.position||'')!=='송출 대기');
      const key=JSON.stringify([!!token,items]);if(key===outputKey)return;
      outputKey=key;
      $('[data-output-section]').hidden=!items.length;
      const rows=items.map(item=>{
        const row=document.createElement('div');row.className='monitor-device';
        const title=document.createElement('strong');title.textContent=outputDirectorySummary(item).title;
        const detail=document.createElement('p');detail.className='monitor-environment';
        const summary=outputDirectorySummary(item,!!token);
        detail.textContent=[summary.detail,summary.code?'송출 코드 '+summary.code:''].filter(Boolean).join(' · ');
        row.append(title,detail);return row;
      });
      $('[data-outputs]').replaceChildren(...rows);
    }catch{if(serial===outputRequest){outputKey='';$('[data-output-section]').hidden=false;$('[data-outputs]').textContent='송출 정보를 불러오지 못했습니다.';}}
    finally{if(serial===outputRequest){outputBusy=false;updateReadControls();}}
  }
  $('[data-show-codes]').onclick=()=>{
    if(codeToken){hideCodes();void refreshOutputs();return;}
    const entry=$('[data-code-entry]');entry.hidden=!entry.hidden;
    $('[data-show-codes]').setAttribute('aria-expanded',String(!entry.hidden));
    if(!entry.hidden)$('[data-pin]').focus();
  };
  $('[data-pin]').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('[data-check-pin]').click();}};
  $('[data-check-pin]').onclick=async()=>{
    const pin=$('[data-pin]'),button=$('[data-check-pin]'),serial=viewSerial;
    if(button.disabled||!/^\d{4}$/.test(pin.value)){if(!button.disabled)$('[data-code-status]').textContent='숫자 4자리를 입력해 주세요.';return;}
    button.disabled=true;button.setAttribute("aria-busy","true");$("[data-show-codes]").disabled=true;
    try{
      const request=rpc('mindex_remote_admin_login',{p_pin:pin.value});pin.value='';
      const result=await request;
      if(serial!==viewSerial||!panel.open){logout(result?.token);return;}
      if(!result?.ok||!result.token)throw Error(result?.error==='locked'?'잠시 후 다시 시도해 주세요.':'PIN을 확인해 주세요.');
      codeToken=result.token;outputRequest++;outputBusy=false;$('[data-code-entry]').hidden=true;$('[data-show-codes]').setAttribute('aria-expanded','false');
      $('[data-code-status]').textContent='';$('[data-show-codes]').textContent='코드 숨기기';void refreshOutputs();
    }catch(e){if(serial===viewSerial)$('[data-code-status]').textContent=e.message;}
    finally{button.disabled=false;button.setAttribute("aria-busy","false");$("[data-show-codes]").disabled=false;}
  };
  function clearView() {
    viewSerial++;hideCodes();
    for (const [controller, scope] of requests) if (scope === "viewer") controller.abort();
    $("[data-devices]").replaceChildren(); $("[data-count]").textContent = "";$('[data-output-section]').hidden=true;
    remoteRows = []; remoteVerified = false; renderKeys.delete($("[data-devices]")); message("");
  }
  async function refresh() {
    if (!panel.open || document.hidden) return;
    if (reading) return;
    renderRemote();
    const serial = viewSerial; reading = true; updateReadControls();
    try {
      const rows = await rpc("mindex_monitor_presence", {});
      if (serial !== viewSerial || !panel.open) return;
      if (!Array.isArray(rows)) throw Error("접속 상태를 확인하지 못했습니다.");
      remoteRows = rows.filter((row) => row && typeof row.id === "string" && row.status && typeof row.status === "object" && !Array.isArray(row.status)).slice(0, 100);
      remoteVerified = true; renderRemote();

      message("");
    } catch (e) { if (serial === viewSerial) { remoteVerified = false; renderRemote(); message(e.message); } }
    finally { reading = false; updateReadControls(); }
  }
  trigger.onclick = () => { if (!panel.open) panel.showModal(); void refreshOutputs(); void refresh(); window.lucide?.createIcons({ root: panel }); };
  $("[data-close]").onclick = () => panel.close(); panel.addEventListener("close", () => { clearView(); if(trigger.isConnected)trigger.focus(); });
  $("[data-refresh]").onclick = () => { void refreshOutputs(); void refresh(); if (enabled && Date.now() - lastReportAt >= REPORT_MS) { retryAt = 0; void upload(); } };
  const nameField = $("#monitorName"), nameStatus = $('[data-name-status]'), nameRetry = $('[data-name-retry]');
  nameField.oninput = () => { nameDirty = true; nameStatus.textContent = '수정 중 · 입력을 마치면 저장합니다.'; };
  async function saveName() {
    const next=nameField.value.trim().slice(0,60);
    if ((nameSaving && next === nameRequested) || (!nameSaving && !nameDirty && next === name)) return;
    const serial=++nameSaveSerial;nameRequested=next;
    nameSaving=true;nameRetry.disabled=true;nameField.setAttribute('aria-busy','true');
    nameStatus.textContent='접속명 저장 중…';
    try{
      if(!window.MINDEX_SERVER_STORAGE?.ready)throw Error("서버 연결을 확인해 주세요.");
      await window.MINDEX_SERVER_STORAGE.setItem("local","mindex.monitor.name",next);
      if(serial!==nameSaveSerial)return;
      name=next;retryAt=0;void upload();
      nameDirty=nameField.value.trim()!==next;
      nameRetry.hidden=true;nameStatus.textContent=nameDirty?'추가 입력은 아직 저장하지 않았습니다.':'접속명을 저장했습니다.';
    }catch{
      if(serial!==nameSaveSerial)return;
      nameDirty=true;nameRetry.hidden=false;nameStatus.textContent='접속명을 저장하지 못했습니다. 입력은 유지됩니다.';
    }finally{
      if(serial===nameSaveSerial){nameSaving=false;nameRetry.disabled=false;nameField.setAttribute('aria-busy','false');}
    }
  }
  nameField.onchange = () => void saveName();
  nameField.onkeydown = event => {
    if(event.key==='Enter'&&!event.isComposing){event.preventDefault();if(!nameSaving)void saveName();}
  };
  nameRetry.onclick = () => { if(!nameSaving)void saveName(); };
  function hydrateServerName(){
    name=window.MINDEX_SERVER_STORAGE.getItem("local","mindex.monitor.name","");
    if(!nameDirty&&!nameSaving&&document.activeElement!==$("#monitorName"))$("#monitorName").value=name||`${os} ${browser}`;
  }
  window.addEventListener("mindex-server-storage-ready",hydrateServerName);
  window.addEventListener("mindex-server-device-updated",hydrateServerName);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { clearView(); }
    else { if (enabled) { retryAt = 0; void upload(); } void refreshOutputs(); void refresh(); }
  });
  window.addEventListener("offline", () => { remoteVerified = false; if (panel.open) renderRemote(); if (enabled) shareMessage("네트워크 연결 끊김 · 전송 대기"); });
  window.addEventListener("online", () => { if (enabled) { retryAt = 0; void upload(); } void refreshOutputs(); void refresh(); });
  window.addEventListener("pagehide", () => { recordTab(true); shareSerial++; enabled = false; clearView(); });
  window.addEventListener("pageshow", (e) => {
    if (!e.persisted) return;
    enabled = true; recordTab(); retryAt = 0; lastReportAt = 0; void upload();
  });
  shareMessage("접속 등록 중…");
  void resume();
  // Output changes are sampled locally; unchanged presence uploads once per minute.
  let lastTabOutput=localOutput(), lastTabWrite=Date.now();
  setInterval(() => {
    if(enabled && (localOutput()!==lastTabOutput || Date.now()-lastTabWrite>30000)) { recordTab(); lastTabOutput=localOutput(); lastTabWrite=Date.now(); }
    if (enabled && (!lastReportAt || snapshot().output !== reportedOutput)) void upload();
    if (panel.open) {
        renderRemote();void refreshOutputs();
    }
  }, 2000);
  // Telemetry never awaits, rebuilds, or publishes the presenter state.
  setInterval(() => { if (enabled) { void upload(); } if (panel.open) void refresh(); }, REPORT_MS);
})();
