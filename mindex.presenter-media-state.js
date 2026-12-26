// Controller/output transport owns snapshot compaction, acknowledgement replay
// and cross-controller ordering. Rendering remains in mindex.presenter.js.
const PRESENTER_NAVIGATION_STORAGE_KEY = "mindex.presenter.state.navigation";
let presenterTransportSequence = 0;
const presenterTransportSession = `${Date.now()}:${Math.random()}`;
let presenterTransportSnapshot = null;
let presenterTransportLatest = null;
let presenterTransportIssuedAt = Date.now();

function nextPresenterTransportIssuedAt() {
  presenterTransportIssuedAt = Math.max(Date.now(), presenterTransportIssuedAt + 1);
  return presenterTransportIssuedAt;
}

function reconcilePresenterTransportReceipt(message = {}) {
  const latest = presenterTransportLatest;
  if (!latest || typeof message.receivedMessageId !== "string") return;
  if (state.presenter.outputStopAt || latest.payload.serviceId !== state.presenter.serviceId) return;
  if (message.receivedMessageId === latest.payload.messageId) return;
  if (Date.now() - latest.sentAt < 750 || Date.now() - latest.retriedAt < 1000) return;
  latest.retriedAt = Date.now();
  safeStorageSet("local", PRESENTER_STORAGE_KEY, JSON.stringify(latest.payload));
  try { state.presenter.outputWindow?.postMessage({type:"presenter-state",payload:latest.payload},window.location.origin); } catch {}
  try {
    state.presenter.channel?.postMessage({ type: "presenter-state", payload: latest.payload });
  } catch {
    // The storage event remains available when the channel has closed.
  }
}

function mergePresenterNavigation(snapshot, navigation) {
  if (!snapshot || navigation?.snapshotId !== snapshot.snapshotId) return snapshot;
  if (Number(navigation.updatedAt) < Number(snapshot.updatedAt)) return snapshot;
  return { ...snapshot, ...navigation, slides: snapshot.slides };
}

function readPresenterStoredPayload() {
  const snapshot = JSON.parse(safeStorageGet("local", PRESENTER_STORAGE_KEY, "null") || "null");
  try {
    const navigation = JSON.parse(safeStorageGet("local", PRESENTER_NAVIGATION_STORAGE_KEY, "null") || "null");
    return mergePresenterNavigation(snapshot, navigation);
  } catch {
    return snapshot;
  }
}

function publishPresenterPayload(payload, options = {}) {
  if (globalThis.MindexPresenterLifetime && !MindexPresenterLifetime.owns(payload.outputSessionId)) return;
  const { index, slideAnchor, pptxProgress, safetyBlank, safetyBlankMode, liveScripture, livePraise, outputFrozen, updatedAt,
    snapshotId: previousSnapshotId, messageId: previousMessageId, transportIssuedAt: previousTransportIssuedAt,
    ...content } = payload;
  const contentKey = JSON.stringify(content);
  const messageId = `${presenterTransportSession}:${++presenterTransportSequence}`;
  const transportIssuedAt = nextPresenterTransportIssuedAt();
  window.MindexRemote?.notify();
  const compact = !options.force && state.presenter.outputTransportVersion === 1
    && presenterTransportSnapshot?.contentKey === contentKey;
  if (compact) {
    const navigation = { snapshotId: presenterTransportSnapshot.id, messageId, transportIssuedAt,
      index, slideAnchor, pptxProgress, safetyBlank, safetyBlankMode, liveScripture, livePraise, outputFrozen, updatedAt };
    presenterTransportLatest = { payload: { ...payload, ...navigation }, sentAt: Date.now(), retriedAt: 0 };
    safeStorageSet("local", PRESENTER_NAVIGATION_STORAGE_KEY, JSON.stringify(navigation));
    try { state.presenter.outputWindow?.postMessage({type:"presenter-navigation",payload:navigation},window.location.origin); } catch {}
    try {
      state.presenter.channel?.postMessage({ type: "presenter-navigation", payload: navigation });
    } catch {
      // Keep controller navigation usable while storage delivers the move.
    }
    return;
  }
  const snapshot = { ...payload, snapshotId: messageId, messageId, transportIssuedAt };
  presenterTransportLatest = { payload: snapshot, sentAt: Date.now(), retriedAt: 0 };
  const stored = safeStorageSet("local", PRESENTER_STORAGE_KEY, JSON.stringify(snapshot));
  try { state.presenter.outputWindow?.postMessage({type:"presenter-state",payload:snapshot},window.location.origin); } catch {}
  presenterTransportSnapshot = stored ? { id: messageId, contentKey } : null;
  try {
    state.presenter.channel?.postMessage({ type: "presenter-state", payload: snapshot });
  } catch {
    // Storage delivery and heartbeat reconciliation can recover this send.
  }
}

function applyPresenterOutputStillBackground(root, frameState) {
  const sources = frameState.showBackground ? presenterPayloadBackgroundImages(frameState) : [];
  // CSS lists the foreground first, while DOM layers paint from back to front.
  const decoded = sources.map((source) => presenterOutputImagePreloadCache.get(normalizePresenterMediaSource(source)))
    .filter((record) => record?.ready && record.image?.naturalWidth > 0)
    .map((record) => record.image);
  const images = [...new Set(decoded)].reverse();
  let background = root.querySelector(":scope > .presenter-output-background");
  if (images.length) {
    if (!background) {
      background = document.createElement("div");
      background.className = "presenter-output-background";
      background.setAttribute("aria-hidden", "true");
      root.prepend(background);
    }
    // Keep decoded nodes attached across frames. This also compares order and
    // identity when another source finishes decoding or replaces a cache entry.
    for (const [index, image] of images.entries()) {
      const current = background.childNodes[index];
      if (current !== image) background.insertBefore(image, current ?? null);
    }
    while (background.childNodes.length > images.length) background.lastChild.remove();
  } else {
    background?.remove();
  }
  root.classList.toggle("has-decoded-background", images.length > 0);
  const css = presenterBackgroundCssValue(sources);
  for (const { style } of [document.body, root]) {
    if (style.getPropertyValue("--presenter-bg-image") === css) continue;
    if (css) style.setProperty("--presenter-bg-image", css);
    else style.removeProperty("--presenter-bg-image");
  }
}

// Output video lifecycle subscription; controller/remote transport remains external.
function bindPresenterOutputMediaState(isActive, notify) {
  let timer = null;
  const events = ['play', 'pause', 'ended', 'waiting', 'canplay', 'error', 'emptied', 'seeked', 'loadedmetadata', 'durationchange', 'volumechange'];
  const onState = event => {
    if (!isActive() || !event.target?.matches?.('#presenterOutputRoot video.presenter-video') || timer !== null) return;
    timer = window.setTimeout(() => { timer = null; notify(); }, 40);
  };
  events.forEach(type => document.addEventListener(type, onState, true));
  return () => {
    window.clearTimeout(timer);
    events.forEach(type => document.removeEventListener(type, onState, true));
  };
}

// Controller clocks use media observations; unknown/live duration is never a countdown.
function presenterMediaClock(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "–:––";
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

function presenterVideoSourceFeedback(video) {
  return {unverified:"송출 창을 다시 열어 주세요.",mismatch:"새 영상 반영 대기"}[video?.sourceProblem] || "";
}

function presenterMediaClockText(position, duration, loop = false) {
  const known = Number.isFinite(duration) && duration > 0;
  const current = Number.isFinite(position) ? Math.max(0, known ? Math.min(position, duration) : position) : 0;
  return `${presenterMediaClock(current)} / ${presenterMediaClock(known ? duration : NaN)} · ${loop ? "이번 반복 남은" : "남은"} ${presenterMediaClock(known ? Math.max(0, duration - current) : NaN)}`;
}

function presenterVideoSeekIdentity() {
  const p = state.presenter, h = p.videoHealth;
  return JSON.stringify([p.outputSessionId, h?.clientId, h?.messageId, h?.frameKey, h?.revision]);
}

function presenterVideoCanSeek(health, position) {
  return Number.isFinite(position) && position >= 0 && Number.isFinite(health?.durationSeconds)
    && health.durationSeconds > 0 && position <= health.durationSeconds
    && Array.isArray(health.seekable) && health.seekable.some(([start, end]) => Number.isFinite(start) && Number.isFinite(end) && position >= start && position <= end);
}

function renderPresenterVideoTransport(video, enabled, fallback = "") {
  if (!video) return "";
  return `<label class="song-timing-seek presenter-video-seek"><span class="song-timing-seek-label">영상 위치</span><input type="range" min="0" max="${Number.isFinite(video.durationSeconds) && video.durationSeconds > 0 ? video.durationSeconds : 0}" step="0.1" value="0" disabled data-presenter-video-seek data-video-owner="${escapeAttr(presenterVideoSeekIdentity())}" data-video-enabled="${Boolean(enabled)}" aria-label="송출 영상 재생 위치" onpointerdown="beginPresenterVideoSeek(this)" oninput="previewPresenterVideoSeek(this)" onchange="void commitPresenterVideoSeek(this)" onpointercancel="cancelPresenterVideoSeek(this)" onpointerup="finishPresenterVideoSeekGesture(this)" onblur="finishPresenterVideoSeekGesture(this)"><span data-presenter-video-clock>${escapeHtml(fallback)}</span></label>`;
}

function validPresenterVideoCommand(action, value) {
  if (action === "volume") return Number.isFinite(value) && value >= 0 && value <= 1;
  return ["play", "pause", "restart", "seek"].includes(action);
}

function syncPresenterVideoVolume(row, video, enabled) {
  const input = row.querySelector("[data-input-video-volume]");
  if (!input) return;
  const known = Number.isFinite(video?.volume);
  const disabled = !enabled || !known || video.muted;
  if (input.disabled !== disabled) input.disabled = disabled;
  if (input._volumeOwner && !input.disabled) return;
  const value = known && !video.muted ? Math.round(video.volume * 100) : 0;
  const label = video?.muted ? "무음" : known ? value + "%" : "–";
  if (input.value !== String(value)) input.value = String(value);
  if (input.nextElementSibling.textContent !== label) input.nextElementSibling.textContent = label;
  if (input.getAttribute("aria-valuetext") !== label) input.setAttribute("aria-valuetext", label);
  const owner = presenterVideoSeekIdentity();
  if (input.dataset.owner !== owner) input.dataset.owner = owner;
}

async function commitPresenterVideoVolume(input) {
  const row = input.closest("[data-input-video-controls]");
  const video = presenterInputVideoState(row);
  const owner = input._volumeOwner;
  delete input._volumeOwner;
  try {
    if (row.isConnected && !input.disabled && video?.ready && !video.muted && owner === presenterVideoSeekIdentity())
      await requestPresenterVideoCommand(row.dataset.serviceId, "volume", input.valueAsNumber / 100);
  } catch (error) { showToast(error.message, "error"); }
  finally { syncPresenterVideoTransport(); }
}

function presenterMediaFilename(label, title) {
  const normalize = value => String(value || "").normalize("NFC").trim().toLowerCase();
  return normalize(title) && normalize(label).replace(/\.(mp3|m4a|wav|aac|ogg|flac|mp4|mov|webm|m4v)$/, "") === normalize(title) ? "" : label;
}

function syncPresenterVideoTransport(video = presenterManagedVideoState()) {
  for (const input of document.querySelectorAll("[data-presenter-video-seek]")) {
    const row = input.closest("[data-input-video-controls]");
    const current = row ? presenterInputVideoState(row, video) : video;
    const enabled = row ? Boolean(current?.ready && !presenterVideoRequests.size && state.selectedServiceId === row.dataset.serviceId) : input.dataset.videoEnabled === "true";
    const known = !current?.sourceProblem && Number.isFinite(current?.durationSeconds) && current.durationSeconds > 0;
    const disabled = !current?.ready || !enabled || !known || !current.seekable?.length;
    if (input.disabled !== disabled) input.disabled = disabled;
    if (!input._videoSeekOwner) {
      const max = known ? current.durationSeconds : 0;
      if (input.max !== String(max)) input.max = max;
      input.value = Math.max(0, Math.min(Number(current?.positionSeconds) || 0, Number(input.max)));
      const owner = presenterVideoSeekIdentity();
      if (input.dataset.videoOwner !== owner) input.dataset.videoOwner = owner;
      const feedback = presenterVideoSourceFeedback(current);
      const clock = input.parentElement.querySelector("[data-presenter-video-clock]");
      const time = row && !current ? "송출 대기" : feedback ? (row ? feedback : "–:––") : presenterMediaClockText(current?.positionSeconds, current?.durationSeconds, current?.loop);
      if (clock.textContent !== time) clock.textContent = time;
    }
    if (row) {
      syncPresenterVideoVolume(row, current, enabled);
      const restart = row.querySelector("[data-input-video-restart]");
      if (restart) {
        const unavailable = !enabled || !presenterVideoCanSeek(current, 0);
        if (restart.disabled !== unavailable) restart.disabled = unavailable;
      }
    }
    if (row) syncPresenterInputMediaButton(row.querySelector('button'), current?.status === 'playing', !enabled, '영상');
  }
}

function beginPresenterVideoSeek(input) {
  if (!input.disabled) input._videoSeekOwner ||= input.dataset.videoOwner;
}

function previewPresenterVideoSeek(input) {
  beginPresenterVideoSeek(input);
  input.parentElement.querySelector("[data-presenter-video-clock]").textContent = presenterMediaClockText(Number(input.value), Number(input.max), presenterManagedVideoState()?.loop);
}

function finishPresenterVideoSeekGesture(input) {
  window.setTimeout(() => { if (!input._videoSeekPending) cancelPresenterVideoSeek(input); }, 0);
}

function cancelPresenterVideoSeek(input) {
  delete input._videoSeekOwner;
  syncPresenterVideoTransport();
}

async function commitPresenterVideoSeek(input) {
  const owner = input._videoSeekOwner || input.dataset.videoOwner;
  const serviceId = state.presenter.serviceId, position = Number(input.value);
  input._videoSeekPending = true;
  try {
    if (!input.isConnected || input.disabled || (input.closest("[data-input-video-controls]") && !presenterInputVideoState(input.closest("[data-input-video-controls]"))?.ready) || owner !== presenterVideoSeekIdentity()) throw Error("송출 영상이 바뀌었습니다. 현재 화면을 확인해 주세요.");
    await requestPresenterVideoCommand(serviceId, "seek", position);
  } catch (error) { showToast(error.message, "error"); }
  finally { delete input._videoSeekPending; delete input._videoSeekOwner; renderGlobalPlaybackControls(); }
}

function bindGlobalPlaybackControls() {
  const root = document.getElementById("globalPlaybackControls");
  if (!root) return;
  root.addEventListener("click", handleGlobalPlaybackAction);
  bindDetailInteractionRoot(root);
  root.addEventListener("beforetoggle", (event) => {
    if (event.target.id === "globalPlaybackPanel" && event.newState === "open") positionGlobalPlaybackPanel();
  }, true);
  window.addEventListener("resize", () => {
    if (document.getElementById("globalPlaybackPanel")?.matches(":popover-open")) positionGlobalPlaybackPanel();
  });
  root.addEventListener("toggle", (event) => {
    if (event.target.id !== "globalPlaybackPanel" || event.newState !== "closed") return;
    if (document.activeElement === document.body || event.target.contains(document.activeElement)) {
      visibleGlobalPlaybackTrigger()?.focus({ preventScroll: true });
    }
  }, true);
  root.addEventListener("keydown", (event) => {
    const panel = document.getElementById("globalPlaybackPanel");
    if (event.key !== "Escape" || !panel?.matches(":popover-open")) return;
    event.preventDefault();
    event.stopPropagation();
    panel.hidePopover();
    visibleGlobalPlaybackTrigger()?.focus({ preventScroll: true });
  });
}

function handleGlobalPlaybackAction(event) {
  // Safari does not focus buttons on pointer clicks. Give the native popover
  // a stable return target without overriding outside-click focus.
  event.target.closest('.global-playback-trigger')?.focus({ preventScroll: true });
  const button = event.target.closest("[data-global-playback-action]");
  if (!button) return;
  const action = button.dataset.globalPlaybackAction;
  if (action.startsWith("video-")) { void runPresenterManagedVideoAction(action.slice(6)); return; }
  if (!["toggle", "stop"].includes(action)) return;
  const music = state.serviceMusic;
  const binding = serviceMusicSourceIsSlotOwned() || music.sourceKey === DAWN_BGM.source ? {
    serviceMusicSource: music.sourceKey,
    serviceMusicServiceId: music.ownerServiceId,
    serviceMusicLabel: music.sourceLabel,
    serviceMusicRepeatAllowed: String(music.repeatAllowed !== false),
  } : null;
  void runServiceMusicAction(action, binding);
}

function visibleGlobalPlaybackTrigger() {
  return [...document.querySelectorAll(".global-playback-trigger, [data-presenter-music-manager]")].find(button => button.getClientRects().length);
}

function positionGlobalPlaybackPanel() {
  const panel = document.getElementById("globalPlaybackPanel");
  const trigger = visibleGlobalPlaybackTrigger();
  if (!panel || !trigger) return;
  const rect = trigger.getBoundingClientRect();
  const top = Math.min(rect.bottom + 8, window.innerHeight - 40);
  panel.style.left = `clamp(8px, ${rect.left}px, calc(100vw - min(320px, calc(100vw - 16px)) - 8px))`;
  panel.style.top = `${top}px`;
  panel.style.maxHeight = `${Math.max(24, window.innerHeight - top - 8)}px`;
}

function renderGlobalPlaybackControls() {
  syncServiceMusicVolumeControls();
  const root = document.getElementById("globalPlaybackControls");
  if (!root) return;
  const music = state.serviceMusic;
  const hasMusic = Boolean(music.sourceKey && music.audio);
  const musicState = music.fadeStop ? "음악 서서히 정지 중" : music.pending ? "음악 준비 중" : music.playing ? "음악 재생 중"
    : music.audio?.currentTime ? "음악 일시정지" : "음악 정지";
  const toggleLabel = music.pending ? "음악 준비 취소" : music.playing ? "음악 일시정지" : "음악 재생";
  const icon = music.pending ? "loader-circle" : music.playing ? "pause" : "play";
  const video = presenterManagedVideoState();
  const available = hasMusic || !!video || state.module === "presenter";
  const html = `<button class="icon-btn global-playback-trigger" type="button" popovertarget="globalPlaybackPanel" title="미디어 관리" aria-label="미디어 관리" data-active="${Boolean(music.playing || music.pending || video?.status === "playing")}"><i data-lucide="video"></i><span class="global-playback-indicator" aria-hidden="true"></span></button>
    <section id="globalPlaybackPanel" class="global-playback-panel" popover aria-label="미디어 관리">
      <header class="global-playback-panel-head"><strong>미디어 관리</strong><button class="icon-btn" type="button" popovertarget="globalPlaybackPanel" popovertargetaction="hide" aria-label="미디어 관리 닫기"><i data-lucide="x"></i></button></header>
      <section class="global-media-section" aria-label="음원"><h3>음원</h3>
      <p class="global-playback-empty" ${hasMusic ? "hidden" : ""}>선택된 음악이 없습니다.</p>
      <div class="global-playback-group" role="group" aria-label="현재 음악" ${hasMusic ? "" : "hidden"}>
        <span class="global-playback-label"><span class="global-playback-name">${escapeHtml(music.sourceLabel || music.fileName || "음악")}</span><span class="global-playback-state" role="status">${musicState}</span></span>
      </div>
      ${globalThis.MindexSongTiming?.transport() || ""}
      <div class="global-playback-volume" ${hasMusic ? "" : "hidden"}>${renderServiceMusicVolumeControl()}</div>
      <div class="global-playback-actions" role="group" aria-label="음악 재생 제어" ${hasMusic ? "" : "hidden"}>
        <button type="button" class="btn secondary" data-global-playback-action="toggle" title="${toggleLabel}" aria-label="${toggleLabel}" aria-pressed="${Boolean(music.playing)}"><i data-lucide="${icon}"></i><span>${music.pending ? "준비 취소" : music.playing ? "일시정지" : "재생"}</span></button>
        <button type="button" class="btn secondary global-playback-stop" data-global-playback-action="stop" aria-label="음악 정지" ${music.pending || music.playing || music.audio?.currentTime ? "" : "disabled"}><i data-lucide="square"></i><span>정지</span></button>
        <label class="global-playback-fade-stop"><input type="checkbox" data-service-music-fade-stop${music.fadeStopEnabled ? " checked" : ""}>페이드아웃 정지</label>
      </div>
      </section>
      ${renderPresenterVideoManagement(video)}
    </section>`;
  if (!available) root.querySelector(':popover-open')?.hidePopover();
  root.hidden = !available;
  if (root._playbackMarkup === html) { syncPresenterVideoTransport(video); return; }
  root._playbackMarkup = html;
  const template = document.createElement("template");
  template.innerHTML = html;
  refreshIcons(template.content);
  if (root.childNodes.length) {
    const next = root.cloneNode(false);
    next.append(template.content);
    patchPresenterControlTree(root, next);
  } else root.append(template.content);
  if (root.querySelector(":popover-open")) positionGlobalPlaybackPanel();
  syncPresenterVideoTransport(video);
}

function presenterManagedVideoState() {
  const serviceId = state.presenter.serviceId;
  if (!serviceId || !presenterControllerIsLive(serviceId) || !isPresenterOutputWindowOpen()) return null;
  const video = presenterRemoteVideoState(serviceId);
  return video ? { ...video, volume: state.presenter.videoHealth.volume, muted: state.presenter.videoHealth.muted, positionSeconds: state.presenter.videoHealth.positionSeconds, durationSeconds: state.presenter.videoHealth.durationSeconds, seekable: state.presenter.videoHealth.seekable, loop: state.presenter.videoHealth.loop } : null;
}

function renderPresenterVideoManagement(video) {
  const busy = presenterVideoRequests.size > 0;
  const enabled = video?.ready && !busy && state.selectedServiceId === state.presenter.serviceId;
  const labels = { playing: "재생 중", paused: "일시정지", ended: "재생 완료", blocked: "PC에서 재생 허용 필요", loading: "영상 준비 중", error: "영상 재생 실패" };
  const status = busy ? "처리 중…" : video ? presenterVideoSourceFeedback(video) || labels[video.status] || "상태 확인 중" : "송출 중인 영상이 없습니다.";
  const title = state.presenter.slides[state.presenter.index]?.title || "현재 영상";
  return `<section class="global-media-section" aria-label="영상"><h3>영상</h3>
    ${video ? `<div class="global-playback-group"><span class="global-playback-name">${escapeHtml(title)}</span></div>` : ""}
    <p class="global-playback-state" role="status">${escapeHtml(status)}</p>
    ${renderPresenterVideoTransport(video, enabled)}
    <div class="global-playback-actions" role="group" aria-label="영상 재생 제어" ${video ? "" : "hidden"}>
      ${[["play","play","재생"],["pause","pause","일시정지"],["restart","rotate-ccw","처음부터"]].map(([action,icon,label]) => `<button type="button" class="btn secondary" data-global-playback-action="video-${action}" aria-label="영상 ${label}" ${!enabled || (action === "pause" ? video?.status !== "playing" : action === "play" && video?.status === "playing") ? "disabled" : ""}><i data-lucide="${icon}"></i><span>${label}</span></button>`).join("")}
    </div></section>`;
}



// Input controls share the live transport, never a second preview player.
function presenterInputVideoState(row, video = presenterManagedVideoState()) {
  const slide = state.presenter.slides[state.presenter.index];
  if (!row || !video || row.dataset.serviceId !== state.presenter.serviceId
    || row.dataset.elementId !== String(slide?.songTimingElementId || slide?.progressionParentId || slide?.elementId || "")
    || normalizePresenterMediaSource(row.dataset.source) !== normalizePresenterMediaSource(slide?.videoSrc || slide?.text)) return null;
  return video;
}

function renderPresenterInlineMediaPlayer(binding, label, buttons, seek = "") {
  return `<span class="svc-music-player svc-music-player--inline" ${binding}>
    ${label ? `<span class="svc-music-label" title="${escapeAttr(label)}">${escapeHtml(label)}</span>` : ""}<span class="svc-music-transport">${buttons}</span>${seek}</span>`;
}

function renderPresenterInputVideoControls(asset, scope = [], {inline = false, title = ""} = {}) {
  if (!asset?.url) return "";
  const label = asset.name || "연결된 영상";
  const binding = `data-input-video-controls data-service-id="${escapeAttr(scope[0] || "")}" data-element-id="${escapeAttr(String(scope[1] || ""))}" data-source="${escapeAttr(asset.url)}" aria-label="${escapeAttr(`${label} 송출 제어`)}"`;
  const button = `<button type="button" class="icon-btn${inline ? " svc-music-toggle" : ""}" onclick="void runPresenterInputVideoAction(this)" aria-label="영상 재생" disabled><i data-lucide="play"></i></button>`;
  const seek = renderPresenterVideoTransport({durationSeconds:null}, false, "송출 대기");
  if (!inline) return `<div class="svc-input-media-controls" ${binding}>${button}${seek}</div>`;
  const restart = `<button type="button" class="icon-btn" disabled data-input-video-restart
    onclick="void runPresenterInputVideoAction(this)" title="처음부터 재생" aria-label="영상 처음부터 재생"><i data-lucide="rotate-ccw"></i></button>`;
  const volume = `<span class="svc-volume-control" title="송출 영상 볼륨">
    <i data-lucide="volume-2" aria-hidden="true"></i>
    <input type="range" class="svc-music-volume" data-input-video-volume disabled min="0" max="100" step="5" value="0"
      aria-label="송출 영상 볼륨" aria-valuetext="송출 대기"
      onpointerdown="this._volumeOwner=this.dataset.owner"
      oninput="this._volumeOwner ||= this.dataset.owner; this.nextElementSibling.textContent=this.value+'%'"
      onchange="void commitPresenterVideoVolume(this)"
      onpointercancel="delete this._volumeOwner; syncPresenterVideoTransport()"
      onpointerup="setTimeout(()=>{delete this._volumeOwner; syncPresenterVideoTransport()},0)" />
    <output aria-hidden="true">–</output></span>`;
  return renderPresenterInlineMediaPlayer(binding, presenterMediaFilename(label, title), button + restart + volume, seek);
}

async function runPresenterInputVideoAction(button) {
  const row = button.closest('[data-input-video-controls]'), video = presenterInputVideoState(row);
  if (!row?.isConnected || !video?.ready || state.selectedServiceId !== row.dataset.serviceId) return;
  const action = button.hasAttribute('data-input-video-restart') ? 'restart' : video.status === 'playing' ? 'pause' : 'play';
  await runPresenterManagedVideoAction(action);
}

function syncPresenterInputMediaButton(button, playing, disabled, label, pending = false) {
  if (!button) return;
  if (button.disabled !== disabled) button.disabled = disabled;
  const stateKey = pending ? 'pending' : playing ? 'playing' : 'idle';
  if (button.dataset.transportState === stateKey) return;
  button.dataset.transportState = stateKey;
  button.setAttribute('aria-pressed', String(playing));
  button.setAttribute('aria-label', `${label} ${pending ? '준비 취소' : playing ? '일시정지' : '재생'}`);
  const icon = playing ? 'pause' : 'play';
  if (button.dataset.mediaIcon !== icon) { button.dataset.mediaIcon = icon; button.innerHTML = `<i data-lucide="${icon}"></i>`; refreshIcons(button); }
}

function renderPresenterInputAudioControls(source, label, serviceId, elementId, timed = false, songTitle = "") {
  return renderServiceMusicPlayer({ source, label, serviceId, elementId, timed, songTitle, repeatAllowed:false });
}

function syncPresenterInputAudioControls() {
  const music = state.serviceMusic;
  for (const row of document.querySelectorAll('[data-input-audio-controls]')) {
    const active = globalThis.MindexSongTiming?.ownsTransport(row.dataset.source, row.dataset.serviceId, row.dataset.elementId);
    const stop = row.querySelector('[data-input-audio-stop]');
    if (stop) stop.disabled = !(active && (music.pending || music.playing || music.audio?.currentTime));
    syncPresenterInputMediaButton(row.querySelector('.svc-music-toggle'), Boolean(active && music.playing), !active && Boolean(music.playing || music.pending), '음원', active && music.pending);
  }
}

async function runPresenterInputAudioAction(button) {
  const row = button.closest('[data-input-audio-controls]');
  if (!row?.isConnected) return;
  const {source,serviceId,elementId,label,timed} = row.dataset;
  const binding = {serviceMusicSource:source,serviceMusicServiceId:serviceId,serviceMusicLabel:label,serviceMusicRepeatAllowed:'false'};
  const active = globalThis.MindexSongTiming?.ownsTransport(source,serviceId,elementId);
  if (button.hasAttribute('data-input-audio-stop')) return active && requestServiceMusicUserStop();
  if (active) return runServiceMusicAction('toggle', state.serviceMusic.mode === 'presenter-audio' ? null : binding);
  if (timed === 'true') {
    const sameSource = presenterSlidesForService(serviceId).some(s => (s.songTimingElementId || s.progressionParentId || s.elementId) === elementId && s.syncTimeline?.localTiming && s.syncTimeline.audioSrc === source);
    if (sameSource) return globalThis.MindexSongTiming?.play(serviceId,elementId);
    showToast('음원과 자동 넘김 순서를 다시 확인해 주세요.','info'); return;
  }
  return runServiceMusicAction('toggle',binding);
}

// Natural media completion owns automatic advance and its visual transition marker.
function bindPresenterOutputAutoAdvanceOnEnd(root, payload, slide, options = {}) {
  if (!presenterSlideShouldAutoAdvanceOnEnd(slide)) return;
  const video = root?.querySelector(".presenter-output-layer.is-active video.presenter-video");
  const onAutoAdvance = typeof options.onAutoAdvance === "function" ? options.onAutoAdvance : null;
  if (!video || !onAutoAdvance) return;
  const serviceId = payload?.serviceId || "";
  const slideId = slide?.id || "";
  const slideIndex = clampPresenterIndex(payload?.index, Array.isArray(payload?.slides) ? payload.slides.length : 0);
  video.onended = () => {
    if (root.querySelector(".presenter-output-layer.is-active video.presenter-video") !== video) return;
    root._presenterVideoEndFade = { serviceId, frameKey: video.closest('.presenter-output-layer')?.dataset.presenterFrameKey,
      nextIndex: (payload.slides || []).findIndex((candidate, index) => index > slideIndex && !presenterSlideIsHidden(candidate)) };
    onAutoAdvance({ serviceId, slideId, slideIndex });
  };
}

function presenterSlideShouldAutoAdvanceOnEnd(slide) {
  if (!slide || presenterSlideElementType(slide) !== PRESENTER_ELEMENT_TYPES.VIDEO) return false;
  if (presenterSlideLayout(slide) !== PRESENTER_SLIDE_LAYOUTS.MEDIA) return false;
  if (slide.live) return false;
  const presenterRole = normalizeServicePresenterRole(slide.presenterRole);
  if (["ready", "waiting_loop"].includes(presenterRole)) return false;
  const playback = presenterPlaybackConfig(slide.playback, presenterRole === "intro" ? "intro-video" : "video");
  return playback.autoAdvanceOnEnd !== false && playback.loop !== true;
}

// Shared audio volume UI and guarded changes follow the current output state.
function renderServiceMusicVolumeControl() {
  const music = state.serviceMusic;
  const percent = Math.round(music.volumeLevel * 20);
  const enabled = isPresenterOutputWindowOpen();
  return `<span class="svc-volume-control" title="${enabled ? "음악 볼륨" : "송출 중에만 볼륨을 조절할 수 있습니다"}">
    <i data-lucide="volume-2" aria-hidden="true"></i>
    <input class="svc-music-volume" type="range" min="0" max="5" step="0.25" value="${music.volumeLevel}" data-service-music-volume aria-label="${escapeAttr(uiText("presenter.music.volume"))}" aria-valuetext="${percent}%" ${enabled ? "" : "disabled"}>
    <output data-service-music-volume-value aria-hidden="true">${percent}%</output>
  </span>`;
}

function syncServiceMusicVolumeControls() {
  const enabled = isPresenterOutputWindowOpen();
  const level = state.serviceMusic.volumeLevel;
  const value = String(level), percent = Math.round(level * 20) + "%";
  const title = enabled ? "음악 볼륨" : "송출 중에만 볼륨을 조절할 수 있습니다";
  // Replacing identical volume text on each slide invalidates styles across large boards.
  document.querySelectorAll("[data-service-music-volume]").forEach(input => {
    if (input.disabled !== !enabled) input.disabled = !enabled;
    if (input.value !== value) input.value = value;
    if (input.getAttribute("aria-valuetext") !== percent) input.setAttribute("aria-valuetext", percent);
    const control = input.closest(".svc-volume-control");
    if (control && control.title !== title) control.title = title;
  });
  document.querySelectorAll("[data-service-music-volume-value]").forEach(output => {
    if (output.textContent !== percent) output.textContent = percent;
  });
}

function setServiceMusicVolume(value, binding = null) {
  if (!isPresenterOutputWindowOpen()) {
    updateServiceMusicTransportControls();
    return;
  }
  if (binding?.serviceMusicSource && binding.serviceMusicServiceId !== state.serviceMusic.ownerServiceId) return;
  const level = Math.round(Math.min(Math.max(Number(value) || 0, 0), 5) * 4) / 4;
  state.serviceMusic.volumeLevel = level;
  const audio = getServiceMusicAudio();
  const fade = state.serviceMusic.fadeStop;
  audio.volume = (level / 5) * (fade ? Math.max(0, 1 - (Date.now() - fade.started) / 1200) : 1);
  updateServiceMusicTransportControls();
}

function serviceItemIsFreePrayer(item = {}, service = null) {
  if (serviceMemoElementType(parseServiceItemMemo(item.memo)) === "title_person") return false;
  const slot = item._worshipSlotKey || item.slotKey || "";
  const section = item._worshipSectionKey || item.sectionKey || item.section_key || "";
  return slot === "prayer.meeting.free" || section === "free_prayer"
    || compactSearchValue(item.label || "") === "자율기도"
    || (worshipAppServiceTypeId(service?.type_id || "") === "holy-week-dawn" && slot === "response.prayer");
}

function presenterSlotMusicConfig(context) {
  if (!context?.item || !serviceItemIsFreePrayer(context.item, context.service)) return "";
  if (hasServiceAsset(parseServiceItemMemo(context.item.memo).audioAsset)) return "";
  return SERVICE_SLOT_MUSIC[worshipFreePrayerAudioKey(context.service || "")];
}

function renderServiceSlotMusic(context) {
  const config = presenterSlotMusicConfig(context);
  if (!config) return "";
  return renderServiceMusicPlayer({ ...config, serviceId: context.service?.id || "" });
}

// Audio and video stay with their inputs above the grid; decks use the side rail.
// Move existing nodes once: listeners, focus, media ownership and clocks survive.
function arrangePresenterBoardMediaControls(host = document) {
  const groups = new Set(host.querySelectorAll('.svc-board-subgroup'));
  const owner = host.closest?.('.svc-board-subgroup');
  if (owner) groups.add(owner);
  for (const group of groups) {
    const grid = group.querySelector(':scope > .svc-board-grid, :scope > .svc-board-media-layout > .svc-board-grid');
    if (!grid) continue;
    let layout = group.querySelector(':scope > .svc-board-media-layout');
    let rail = layout?.querySelector(':scope > .svc-board-media-rail');
    const controls = [...group.querySelectorAll('.svc-deck-playback')]
      .filter(node => node.closest('.svc-board-subgroup') === group && !rail?.contains(node));
    if (!controls.length) continue;
    if (!layout) {
      layout = document.createElement('div');
      layout.className = 'svc-board-media-layout';
      rail = document.createElement('div');
      rail.className = 'svc-board-media-rail';
      rail.setAttribute('role', 'group');
      rail.setAttribute('aria-label', '미디어 재생 제어');
      grid.before(layout);
      layout.append(rail, grid);
    }
    for (const control of controls) {
      const label = control.parentElement?.matches('.svc-audio-manager')
        ? control.parentElement.querySelector(':scope > strong') : null;
      if (label) rail.append(label);
      const editor = control.matches('[data-input-video-controls]') ? control.closest('.svc-reference-media-input') : null;
      if (editor) {
        const origin = editor.parentElement;
        rail.append(editor);
        editor.append(control);
        if (!origin.children.length && !origin.textContent.trim()) {
          origin.hidden = true;
          const wrapper = origin.parentElement;
          if (wrapper?.matches('.svc-board-subgroup-controls') && [...wrapper.children].every(node => node.hidden)) wrapper.hidden = true;
        }
      } else rail.append(control);
    }
  }
}

function presenterFreePrayerDisplayItem(original, service) {
  if (!serviceItemIsFreePrayer(original, service)) return original;
  return {
    ...original, label: "자율기도", _worshipSectionKey: "free_prayer", _worshipSectionTitle: "자율기도",
    ...(["", "기도", "기도회", "통성기도", "자율기도"].includes(compactSearchValue(original.raw_title || "")) ? { raw_title: "" } : {}),
  };
}

async function uploadServiceItemAudioAsset(input) {
  const file = input?.files?.[0];
  const serviceId = input?.dataset?.serviceId || state.selectedServiceId;
  const index = Number(input?.dataset?.serviceItemIndex);
  const elementId = input?.dataset?.audioItemId;
  const items = getServiceItems(serviceId);
  const item = elementId ? items.find(row => row.id === elementId) : items[index];
  if (!file || !item || !serviceItemSupportsHeaderAudio(item)) {
    showToast("찬양/특송 항목에만 음원을 붙일 수 있습니다.", "error");
    if (input) input.value = "";
    return false;
  }
  if (presenterReferenceMediaKindForFile(file) !== "audio") {
    showToast("음원 파일만 선택해 주세요.", "error");
    input.value = "";
    return false;
  }
  if (Number(file.size) > presenterMediaMaxBytesForKind("audio")) {
    showToast(`음원 파일은 ${presenterMediaMaxSizeLabel("audio")} 이하로 올려 주세요.`, "error");
    input.value = "";
    return false;
  }
  if (!state.client?.storage) {
    showToast("미디어 저장소에 연결되지 않았습니다. 연결 상태를 확인해 주세요.", "error");
    input.value = "";
    return false;
  }

  input.disabled = true;
  const originalMemo = item.memo;
  const storage = state.client.storage.from(PRESENTER_MEDIA_STORAGE_BUCKET);
  let uploadedPath = "";
  let saveAttempted = false;
  try {
    const path = presenterReferenceMediaUploadPath(serviceId, item, file);
    const { error } = await storage
      .upload(path, file, { cacheControl: PRESENTER_MEDIA_CACHE_CONTROL, contentType: file.type || undefined, upsert: false });
    if (error) throw error;
    uploadedPath = path;
    const { data } = storage.getPublicUrl(path);
    const url = String(data?.publicUrl || "").trim();
    if (!url) throw new Error("업로드한 음원의 공개 주소를 만들지 못했습니다.");

    const targetItem = getServiceItems(serviceId).find(candidate => candidate.id === item.id);
    if (!targetItem) throw new Error("찬양 항목을 다시 찾지 못했습니다.");
    if (targetItem.memo !== originalMemo || !serviceItemSupportsHeaderAudio(targetItem)) {
      throw new Error("업로드 중 항목이 변경됐습니다. 내용을 확인한 뒤 음원을 다시 선택해 주세요.");
    }
    const memo = parseServiceItemMemo(targetItem.memo);
    memo.audioAsset = { kind: "audio", name: file.name, url };
    targetItem.memo = serializeServiceItemMemo(memo);
    targetItem._worshipElementTemplateModified = true;
    state.dirty.service = true;
    markServiceElementDirty(serviceId, targetItem);
    const targetIndex = getServiceItems(serviceId).findIndex((candidate) => candidate.id === targetItem.id);
    if (targetIndex < 0) throw new Error("저장할 예배 항목을 다시 찾지 못했습니다.");
    saveAttempted = true;
    const saved = await saveServiceItemMutation(serviceId, targetIndex, { silent: true, renderAfterSave: false, throwOnError: true });
    if (!saved) throw new Error("음원 연결을 저장하지 못했습니다. 입력을 유지했으니 다시 저장해 주세요.");
    renderCurrentServiceModuleDetail();
    renderServiceList();
    showToast("음원을 등록했습니다. 입력창 아래에서 관리할 수 있어요.");
    return true;
  } catch (error) {
    if (uploadedPath && !saveAttempted) {
      try {
        await storage.remove([uploadedPath]);
      } catch (cleanupError) {
        console.warn("Failed to clean up uploaded service audio after save failure.", cleanupError);
      }
    }
    showToast(error?.message || "음원 파일을 올리지 못했습니다.", "error");
    return false;
  } finally {
    input.disabled = false;
    input.value = "";
  }
}

async function clearServiceItemAudioAsset(serviceId = state.selectedServiceId, index = -1) {
  const items = getServiceItems(serviceId);
  const item = items[index];
  if (!item || !serviceItemSupportsHeaderAudio(item)) return;
  const memo = parseServiceItemMemo(item.memo);
  const audioName = normalizeServiceAudioAsset(memo.audioAsset).name || "연결된 음원";
  if (!window.confirm(`"${audioName}" 음원 연결을 해제할까요?`)) return;
  memo.audioAsset = { kind: "", name: "", url: "" };
  item.memo = serializeServiceItemMemo(memo);
  item._worshipElementTemplateModified = true;
  state.dirty.service = true;
  markServiceElementDirty(serviceId, item);
  refreshPresenterForService(serviceId);
  const saved = await saveServiceItemMutation(serviceId, index, { silent: true, renderAfterSave: false });
  if (!saved) return showToast("음원 연결 해제를 저장하지 못했습니다.", "error");
  renderCurrentServiceModuleDetail();
  renderServiceList();
  showToast("음원 연결을 해제했습니다.");
}

function renderPresenterBoardItemAudioControls(serviceId, context = {}, options = {}) {
  if (!context || !serviceItemSupportsHeaderAudio(context.item)) return "";
  const memo = parseServiceItemMemo(context.item.memo);
  const childrenAudio = servicePraiseInputMode(context.item, memo) === "children_audio";
  const audioAsset = normalizeServiceAudioAsset(childrenAudio ? null : memo.audioAsset);
  const entries = (context.timingEntries || []).filter(({ slide }) =>
    (slide.songTimingElementId || slide.progressionParentId || slide.elementId) === context.item.id);
  // A freshly changed input mode can be rendered once with slides from the
  // previous projection. Never let a former DB-audio profile leak back into a
  // lyrics row while that projection is being refreshed.
  const timingAudio = childrenAudio ? globalThis.MindexSongTiming?.audioFor(entries, context.item.id) : null;
  const source = String(audioAsset.url || timingAudio?.url || "").trim();
  if (Boolean(source) !== Boolean(options.manager)) return "";
  const label = (audioAsset.url ? audioAsset.name : timingAudio?.name) || "연결된 음원";
  return `
    <div class="svc-board-subgroup-audio${source ? " has-audio svc-audio-manager" : ""}${childrenAudio ? " svc-children-audio" : ""}" aria-label="${escapeAttr(`${context.item.label || "찬양"} 음원 관리`)}">
      ${source ? `
        ${renderPresenterInputAudioControls(source, label, serviceId, context.item.id, entries.some(({slide}) => slide.syncTimeline?.localTiming), childrenAudio ? context.item.raw_title : "")}` : ""}
      ${childrenAudio && source ? globalThis.MindexSongTiming?.statusMarkup(context, entries) || "" : ""}
      <div class="svc-board-subgroup-audio-actions">
        ${!source && childrenAudio ? `<button class="btn secondary svc-editor-action" type="button" data-song-timing-open data-service-id="${escapeAttr(serviceId)}" data-element-id="${escapeAttr(context.item.id)}" aria-label="등록된 음원이 없습니다. 버전 음원·타이밍 열기">음원 추가</button>` : ""}
        ${source ? globalThis.MindexSongTiming?.controls(serviceId, entries, { audioSource: source }) || "" : ""}
        ${audioAsset.url ? `<button class="icon-btn" type="button" data-service-item-audio-clear
            data-service-id="${escapeAttr(serviceId)}" data-service-item-index="${context.index}"
          aria-label="음원 연결 해제" title="음원 연결 해제"><i data-lucide="x"></i></button>` : ""}
        ${childrenAudio ? "" : `<label class="svc-board-subgroup-audio-upload svc-editor-action" title="${source ? "음원 교체" : "음원 추가"}">
          <input type="file" accept="${SERVICE_ITEM_AUDIO_ACCEPT}" data-service-item-audio-file data-audio-item-id="${escapeAttr(context.item.id)}"
            data-service-id="${escapeAttr(serviceId)}" data-service-item-index="${context.index}" />
          <span>${source ? "교체" : "음원"}</span>
        </label>`}
      </div>
    </div>`;
}

// Detached elements buffer only the open service and never own playback until selected.
const presenterPreparedAudio = new Map();
function prepareServiceAudio(sources) {
  const connection = navigator.connection;
  const wanted = new Set((connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType || "") ? [] :
    [...new Set(sources.map(normalizePresenterMediaSource).filter(s =>
      s && !presenterMediaSourceIsYoutube(s) && s !== state.serviceMusic.sourceKey))]).slice(0, 8));
  for (const [source, audio] of presenterPreparedAudio) {
    if (wanted.has(source) && !audio.error) continue;
    presenterPreparedAudio.delete(source);
    audio.removeAttribute("src");
    audio.load();
  }
  for (const source of wanted) {
    if (presenterPreparedAudio.has(source)) continue;
    const audio = globalThis.MindexPreciseAudio?.attach(new Audio()) || new Audio();
    audio.preload = "auto";
    presenterPreparedAudio.set(source, audio);
    audio.src = source;
  }
}

function warmSelectedServiceAudio(serviceId, service, slides) {
  if (service && serviceId === state.selectedServiceId) {
    const sources = [];
    for (const slide of slides) {
      if (presenterSlideIsHidden(slide)) continue;
      sources.push(presenterSlideAudioSource(slide), slide.songTimingEligible && slide.songTimingAudio?.url);
    }
    for (const item of getServiceOutputItems(serviceId)) {
      const memo = parseServiceItemMemo(item.memo);
      if (servicePraiseInputMode(item, memo) === "children_audio") {
        const song = presenterSongForServiceItem(item, serviceItemDisplayText(item), item.label, service);
        const version = getPresenterServiceItemVersion(song, item, service);
        sources.push(version?.audio_set?.audioUrl);
      } else sources.push(memo.audioAsset?.url);
      sources.push(presenterSlotMusicConfig({ service, item })?.source);
    }
    prepareServiceAudio(sources.filter(Boolean));
  }
}

function takePreparedServiceAudio(source) {
  const normalizedSource = normalizePresenterMediaSource(source);
  const prepared = presenterPreparedAudio.get(normalizedSource);
  const previous = state.serviceMusic.audio;
  if (!prepared || prepared.error || state.serviceMusic.pending || (previous && !previous.paused)) return null;
  presenterPreparedAudio.delete(normalizedSource);
  previous?.removeAttribute?.("src");
  previous?.load?.();
  return prepared;
}

// Controller warnings follow the selected input media mode.
const PRESENTER_VERSION_AUDIO_WARNINGS = new Set([
  "버전 음원·타이밍이 없거나 변경됐습니다. 버전 음원·타이밍에서 자료를 확인하세요.",
  "버전 음원의 자동 넘김 시각을 확인하세요.",
  "버전 음원이 현재 가사·송폼과 다릅니다. 음원 설정을 확인하세요.",
]);

function presenterWarningsForCurrentInputs(entries = [], inputContexts = []) {
  const acceptsVersionAudio = inputContexts.some(({ item }) => servicePraiseInputMode(item) === "children_audio");
  return presenterWarningsForEntries(entries)
    .filter(warning => acceptsVersionAudio || !PRESENTER_VERSION_AUDIO_WARNINGS.has(warning));
}

function renderPresenterVideoHealthControl(serviceId) {
  const health = state.presenter.videoHealth;
  if (!health || health.serviceId !== serviceId || serviceId !== state.presenter.serviceId
    || health.index !== state.presenter.index || state.presenter.safetyBlank || state.presenter.liveScripture?.active
    || Date.now() - health.receivedAt > 5000) return "";
  const labels = { loading: "영상 불러오는 중", error: "영상 재생 실패", paused: "영상 일시정지 · 송출 창 확인", blocked: "자동 재생 차단" };
  const label = labels[health.status];
  if (!label) return "";
  const retry = ["error", "paused", "blocked"].includes(health.status);
  return `<span role="status">${label}</span>${retry ? `<button type="button" class="icon-btn" data-presenter-action="retry-video" data-service-id="${escapeAttr(serviceId)}" aria-label="영상 재생 재시도" title="영상 재생 재시도"><i data-lucide="rotate-cw"></i></button>` : ""}`;
}

function syncPresenterVideoHealthControl() {
  window.MindexRemote?.notify();
  renderGlobalPlaybackControls();
  document.querySelectorAll("[data-presenter-video-health]").forEach((host) => {
    const html = renderPresenterVideoHealthControl(host.dataset.serviceId);
    if (host.dataset.healthMarkup === html) return;
    host.dataset.healthMarkup = html;
    host.innerHTML = html;
    refreshIcons(host);
  });
}

function presenterOutputWarmupUiState(serviceId, options = {}) {
  const warmup = state.presenter.outputWarmup;
  if (!options.active || !options.outputOpen || !warmup) return null;
  if (warmup.serviceId && serviceId && warmup.serviceId !== serviceId) return null;
  if (Date.now() - (Number(warmup.updatedAt) || 0) > PRESENTER_OUTPUT_HEARTBEAT_TTL_MS * 2) return null;
  const total = Math.max(0, Number(warmup.total) || 0);
  if (!total) return null;
  const ready = Math.max(0, Math.min(total, Number(warmup.ready) || 0));
  const complete = Boolean(warmup.complete) || ready >= total;
  return {
    label: complete ? "이미지 준비 완료" : `이미지 준비 ${ready}/${total}`,
    tone: complete ? "ready" : "warming",
    aria: complete ? "출력 이미지 준비 완료" : `출력 이미지 준비 중 ${ready} / ${total}`,
  };
}

function serviceMusicSourceIsSlotOwned(source = state.serviceMusic.sourceKey) {
  return Boolean(source) && Object.values(SERVICE_SLOT_MUSIC).some(config => config.source === source);
}

function syncServiceMusicWithPresenterContext(serviceId = state.presenter.serviceId, options = {}) {
  const p = state.presenter;
  const music = state.serviceMusic;
  // Temporary overlays and manual BGM do not transfer playback ownership.
  if (music.mode === "presenter-audio" && music.timingGroupId && music.autoSyncSuspended
    && p.serviceId === serviceId && (!music.ownerServiceId || music.ownerServiceId === serviceId)
    && !p.safetyBlank && !p.liveScripture?.active && !p.livePraise?.active
    && state.services.some(service => service.id === serviceId && service.type_id === "children")) {
    const target = p.slides[p.index];
    if (target && target.syncTimeline?.groupId !== music.timingGroupId
      && p.slides.some(slide => slide.syncTimeline?.localTiming
        && slide.syncTimeline.groupId === music.timingGroupId
        && presenterSlideAudioSource(slide) === music.sourceKey)) {
      stopServiceMusicPlayback({ clearSource: true, mode: "manual", render: false });
      // Retire this decoder. Its queued timeupdate/emptied events must not
      // refresh the new transport or revive a replaced occurrence.
      music.audio = null;
      music.timingGroupId = "";
      if (options.render !== false) updateServiceMusicTransportControls();
      return;
    }
  }
  if (serviceMusicHasActivePlayback()) {
    state.serviceMusic.playing = true;
    return;
  }
  const context = currentPresenterAudioContext(serviceId);
  if (context.source && state.serviceMusic.mode === "presenter-audio" && state.serviceMusic.sourceKey === context.source) return;
  if (state.serviceMusic.mode !== "presenter-audio") return;
  stopServiceMusicPlayback({ clearSource: true, mode: "manual", render: options.render });
}

function warmPresenterOutputNextVideo(payload = {}, { reconnect = false } = {}) {
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (connection?.saveData || /(^|-)2g$/.test(String(connection?.effectiveType || ""))) return;
  const slides = Array.isArray(payload?.slides) ? payload.slides : [];
  if (!slides.length) return;
  const activeIndex = clampPresenterIndex(payload?.index, slides.length);
  const end = Math.min(slides.length, activeIndex + PRESENTER_OUTPUT_VIDEO_WARMUP_LOOKAHEAD + 1);
  const current = presenterOutputVideoSource(slides[activeIndex]);
  for (let i = activeIndex + 1; i < end; i++) {
    const source = presenterOutputVideoSource(slides[i]);
    if (!source || source === current) continue;
    if (reconnect) {
      // Only retry the failed lookahead. The active player belongs to the operator.
      const video = presenterOutputVideoWarmupCache.get(source)?.video;
      if (video?.error && !video.isConnected) video.load();
    } else warmPresenterOutputVideoMetadata(source, { firstFrame: true });
    break;
  }
}

function presenterOutputVideoSource(slide = null) {
  if (!slide || presenterSlideIsHidden(slide)) return "";
  if (presenterSlideLayout(slide) !== PRESENTER_SLIDE_LAYOUTS.MEDIA
    || presenterSlideElementType(slide) !== PRESENTER_ELEMENT_TYPES.VIDEO) return "";
  return normalizePresenterMediaSource(slide.videoSrc || slide.text);
}

function warmPresenterOutputVideoMetadata(source = "", options = {}) {
  const normalized = normalizePresenterMediaSource(source);
  if (!normalized) return null;
  const cached = presenterOutputVideoWarmupCache.get(normalized);
  if (cached) {
    cached.lastUsed = Date.now();
    if (options.firstFrame) cached.video.preload = "auto";
    return cached.video;
  }
  const video = document.createElement("video");
  video.preload = options.firstFrame ? "auto" : "metadata";
  video.muted = true;
  video.playsInline = true;
  video.setAttribute("playsinline", "");
  video.setAttribute("webkit-playsinline", "");
  video.src = normalized;
  const record = { video, lastUsed: Date.now() };
  presenterOutputVideoWarmupCache.set(normalized, record);
  while (presenterOutputVideoWarmupCache.size > PRESENTER_OUTPUT_VIDEO_WARMUP_LIMIT) {
    const oldest = [...presenterOutputVideoWarmupCache.entries()]
      .sort((left, right) => left[1].lastUsed - right[1].lastUsed)[0];
    if (!oldest) break;
    oldest[1].video.removeAttribute("src");
    oldest[1].video.load?.();
    presenterOutputVideoWarmupCache.delete(oldest[0]);
  }
  try { video.load(); } catch { /* Metadata warmup is optional. */ }
  return video;
}

function clearPresenterOutputVideoWarmup() {
  presenterOutputVideoWarmupCache.forEach(({ video }) => {
    video.removeAttribute("src");
    try { video.load?.(); } catch { /* Best-effort media release. */ }
  });
  presenterOutputVideoWarmupCache.clear();
}

// Only the controller holds the interruption checkpoint. Normal Stop clears it.
function interruptPresenterOutput() {
  const p = state.presenter, music = state.serviceMusic;
  if (p.outputStopAt || !p.serviceId) return;
  const slide = p.slides[p.index], health = p.videoHealth;
  const audio = music.mode === "presenter-audio" && music.sourceKey && music.audio
    && (!music.ownerServiceId || music.ownerServiceId === p.serviceId) && music.sourceKey === presenterSlideAudioSource(slide) ? music.audio : null;
  const playing = audio && !audio.paused && !audio.ended;
  if (playing) stopServiceMusicPlayback({ render: false });
  const video = health && health.clientId === p.outputClientId && health.serviceId === p.serviceId
    && health.index === p.index && ["playing", "paused", "loading"].includes(health.status)
    && health.source === presenterMediaSourceIdentity(presenterOutputVideoSource(slide))
    ? { source: health.source, position: health.positionSeconds, playing: health.status === "playing" || (health.status === "loading" && health.paused === false),
      muted: health.muted, volume: health.volume } : null;
  p.interruption = { serviceId: p.serviceId, slideId: slide?.id, video,
    audio: playing ? audio : null, serial: music.playSerial };
  stopPresenterOutputWindowMonitor();
  p.outputGeneration++;
  p.outputWindow = null;
  p.outputStopAt = Date.now();
  p.outputConnectedAt = p.outputPendingAt = 0;
  p.outputClientId = p.outputAttemptServiceId = "";
  p.videoHealth = p.outputWarmup = null;
  refreshPresenterOutputConnectionState();
}

function armPresenterRecovery(serviceId) {
  const p = state.presenter, saved = p.interruption;
  if (!saved) return;
  if (!saved.slideId || saved.serviceId !== serviceId || saved.slideId !== p.slides[p.index]?.id) {
    p.interruption = null;
    return;
  }
  saved.session = p.outputSessionId;
}

function resumeInterruptedPresenterAudio() {
  const p = state.presenter, saved = p.interruption, music = state.serviceMusic;
  if (!saved?.audio || saved.session !== p.outputSessionId) return;
  const audio = saved.audio;
  saved.audio = null;
  if (saved.serviceId === p.serviceId && saved.slideId === p.slides[p.index]?.id
    && music.playSerial === saved.serial && music.audio === audio && audio.paused
    && music.sourceKey === presenterSlideAudioSource(p.slides[p.index])) void runServiceMusicAction("toggle");
}

function presenterVideoResumeFor(id, slide) {
  const p = state.presenter, saved = p.interruption;
  if (!saved?.video || saved.session !== p.outputSessionId || id !== saved.serviceId) return;
  if (slide?.id !== saved.slideId || presenterMediaSourceIdentity(presenterOutputVideoSource(slide)) !== saved.video.source) {
    saved.video = null;
    return;
  }
  return { ...saved.video, slideId: saved.slideId };
}

function matchingPresenterVideoResume(payload, slide) {
  const resume = payload?.videoResume;
  return resume && resume.slideId === slide?.id && Number.isFinite(resume.position) && resume.position >= 0
    && resume.source === presenterMediaSourceIdentity(presenterOutputVideoSource(slide)) ? resume : null;
}

function restoreInterruptedPresenterVideo(video, resume) {
  const seek = () => {
    if (!video.isConnected || !video.closest(".presenter-output-layer.is-active")) return;
    if (Number.isFinite(resume.volume)) video.volume = Math.min(1, Math.max(0, resume.volume));
    video.muted = Boolean(resume.muted);
    if (resume.position < video.duration) video.currentTime = resume.position;
    if (resume.playing) void requestPresenterVideoPlayback(video);
  };
  if (video.readyState >= HTMLMediaElement.HAVE_METADATA) seek();
  else video.addEventListener("loadedmetadata", seek, { once: true });
}
