// The original remains worship-owned; this module only owns exported playback.
let presenterKeynoteHtmlModule;
const presenterKeynoteHtmlLoads = new Map();
const presenterKeynoteHtmlPreviews = new Map();
const presenterKeynoteHtmlReconnects = new Set();
const presenterKeynoteHtmlManifests = new Map();
// A pending manifest can still be needed by another open tab. Retire only
// settled entries outside the current editor, live service and loaded players.
function trimKeynoteManifests(keep) {
  if (presenterKeynoteHtmlManifests.size <= 12) return;
  const protectedKeys = new Set([keep, ...presenterKeynoteHtmlLoads.keys()]);
  for (const slides of [state.presenter.slides, presenterSlideBuildCache.get(state.selectedServiceId)?.slides]) {
    for (const slide of slides || []) {
      const descriptor = slide.asset?.keynoteHtml;
      if (descriptor) protectedKeys.add(descriptor.url + '|' + descriptor.sha256);
    }
  }
  for (const [key, entry] of presenterKeynoteHtmlManifests) {
    if (protectedKeys.has(key) || (!entry.value && !entry.error)) continue;
    presenterKeynoteHtmlManifests.delete(key);
    if (presenterKeynoteHtmlManifests.size <= 12) break;
  }
}
function rememberKeynoteReconnect(id) {
  presenterKeynoteHtmlReconnects.add(id);
  if (presenterKeynoteHtmlReconnects.size > 128) presenterKeynoteHtmlReconnects.delete(presenterKeynoteHtmlReconnects.values().next().value);
}
function keynoteHtmlRuntime() { return presenterKeynoteHtmlModule ||= import(`./mindex.keynote-html-engine.mjs?v=${encodeURIComponent(window.MINDEX_RELEASE || 'local')}`); }
function presenterKeynoteHtmlSlide(slide) { return slide?.asset?.keynoteHtml && slide.asset.original?.format === 'key' ? slide : null; }
function presenterKeynoteHtmlKey(payload, slide) { return JSON.stringify([payload.serviceId, slide.elementId, slide.asset.original.sha256, slide.asset.keynoteHtml.sha256]); }
function loadPresenterKeynoteHtmlManifest(descriptor, original) {
  const key = descriptor.url + '|' + descriptor.sha256;
  if (!presenterKeynoteHtmlManifests.has(key)) {
    const entry = { value: null, error: null, watchers: new Map() };
    entry.promise = (async () => {
      const module = await keynoteHtmlRuntime();
      if (!module.normalizeKeynoteHtml(descriptor, original)) throw Error('Keynote 재생 자료 주소나 원본 정보를 확인해 주세요.');
      const bytes = await fetchPresenterPptxBytes(descriptor.url, 2 * 1024 * 1024);
      if (await presenterPptxDigest(bytes) !== descriptor.sha256) throw Error('Keynote 재생 정보가 손상됐습니다.');
      const manifest = module.validateKeynoteHtmlManifest(JSON.parse(new TextDecoder().decode(bytes)), descriptor);
      module.assertKnownKeynoteHtmlRuntime(manifest);entry.value = manifest;return manifest;
    })().catch(error => { entry.error = error;throw error; }).finally(() => {
      entry.watchers.clear();
      trimKeynoteManifests(key);
    });
    presenterKeynoteHtmlManifests.set(key, entry);
  }
  return presenterKeynoteHtmlManifests.get(key).promise;
}
function presenterKeynoteHtmlCardIndex(owner, page) {
  const slide = presenterKeynoteHtmlSlide(owner.slides?.[owner.index]);
  if (!slide?.keynote || !Number.isInteger(page)) return -1;
  const key = presenterKeynoteHtmlKey(owner, slide);
  return owner.slides.findIndex(candidate => candidate.keynote?.page === page && presenterKeynoteHtmlSlide(candidate) && presenterKeynoteHtmlKey(owner, candidate) === key);
}
function refreshPresenterKeynoteHtmlCards(serviceId) {
  const previousSlides = presenterSlideBuildCache.get(serviceId)?.slides || [];
  const selection = state.presenterBoardSelection;
  presenterSlideBuildCache.delete(serviceId);
  const slides = buildServicePresenterSlides(serviceId);
  if (selection?.serviceId === serviceId && selection.indexes?.length) {
    const relocate = index => reconcilePresenterIndexForSlides(previousSlides, index, slides);
    state.presenterBoardSelection = { ...selection, indexes: [...new Set(selection.indexes.map(relocate))], anchorIndex: relocate(selection.anchorIndex) };
  }
  refreshPresenterForService(serviceId, { publish: false, renderControls: false });
  const owner = state.presenter;
  if (owner.serviceId === serviceId) {
    const index = presenterKeynoteHtmlCardIndex(owner, owner.pptxProgress?.checkpoint?.slide);
    if (index >= 0) owner.index = index;
    publishPresenterState();
  }
  if (state.module === 'presenter' && state.selectedServiceId === serviceId) renderPresenterControlState(serviceId);
}
function presenterKeynoteHtmlDeckAsset(asset, serviceId) {
  if (asset?.original?.format !== 'key' || !asset.keynoteHtml) return asset;
  const descriptor = asset.keynoteHtml, key = descriptor.url + '|' + descriptor.sha256;
  const promise = loadPresenterKeynoteHtmlManifest(descriptor, asset.original), entry = presenterKeynoteHtmlManifests.get(key);
  const watcher = state.config.url + '|' + serviceId;
  if (!entry.value && !entry.error && entry.watchers.get(watcher) !== state.client) {
    entry.watchers.set(watcher, state.client);const client = state.client, project = state.config.url;
    void promise.then(() => {
      if (state.client !== client || state.config.url !== project) return;
      refreshPresenterKeynoteHtmlCards(serviceId);
    }).catch(error => {
      if (state.client !== client || state.config.url !== project || state.selectedServiceId !== serviceId) return;
      showToast(error.message, 'error');
      if (state.module === 'presenter') renderPresenterControlState(serviceId);
    });
  }
  if (!entry.value) return asset;
  return { ...asset, kind: 'imported_deck', slides: entry.value.slides.map((slide, page) => ({ url: new URL(slide.thumbnail, descriptor.url).href, name: `${page + 1}번 슬라이드`, order: page + 1 })) };
}
async function loadPresenterKeynoteHtml(descriptor, original) {
  const key = descriptor.url + '|' + descriptor.sha256;
  if (!presenterKeynoteHtmlLoads.has(key)) {
    const promise = (async () => {
      const module = await keynoteHtmlRuntime();
      const manifest = await loadPresenterKeynoteHtmlManifest(descriptor, original);
      const source = new URL('assets/player/main.js', descriptor.url);
      const file = manifest.files['assets/player/main.js'];
      const player = await fetchPresenterPptxBytes(source.href, file.size);
      if (player.byteLength !== file.size || await presenterPptxDigest(player) !== file.sha256
        || file.sha256 !== '17c0c938caa49d5c70bd83bd5b84f57381faa51602932ca733aa965055026d91') throw Error('Keynote 재생 엔진을 확인해 주세요.');
      return { manifest, player: module.patchKeynoteHtmlPlayer(new TextDecoder().decode(player)), module };
    })().catch(error => { if (presenterKeynoteHtmlLoads.get(key) === promise) presenterKeynoteHtmlLoads.delete(key);throw error; });
    presenterKeynoteHtmlLoads.set(key, promise);
    // Retain only tiny metadata/player strings for two idle decks, never media.
    while (presenterKeynoteHtmlLoads.size > 2) presenterKeynoteHtmlLoads.delete(presenterKeynoteHtmlLoads.keys().next().value);
  }
  return presenterKeynoteHtmlLoads.get(key);
}
function advancePresenterKeynoteHtml(owner, delta) {
  const slide = presenterKeynoteHtmlSlide(owner.slides?.[owner.index]);
  if (!slide) return false;
  const key = presenterKeynoteHtmlKey(owner, slide), current = owner.pptxProgress?.key === key ? owner.pptxProgress : {};
  if (current.command || current.error) return true;
  if ((delta > 0 && current.checkpoint?.atEnd) || (delta < 0 && current.checkpoint?.scene === 0 && current.checkpoint.phase === 'initial')) { owner.pptxProgress = null;return false; }
  owner.pptxProgress = { ...current, key, command: { id: crypto.randomUUID(), action: delta > 0 ? 'next' : 'previous' } };
  return true;
}
function requestPresenterKeynoteHtmlMedia(owner, action) {
  const slide = presenterKeynoteHtmlSlide(owner.slides?.[owner.index]);
  if (!slide || !['play','pause','status'].includes(action) || (action === 'play' && (owner.safetyBlank || owner.liveScripture?.active))) return false;
  const key = presenterKeynoteHtmlKey(owner, slide), current = owner.pptxProgress?.key === key ? owner.pptxProgress : {};
  if (current.command && !['status', 'pause'].includes(action)) return true;
  owner.pptxProgress = { ...current, key, error: '', command: { id: crypto.randomUUID(), action } };return true;
}
function adoptPresenterKeynoteHtmlMetadata(metadata) {
  const owner = state.presenter, slide = presenterKeynoteHtmlSlide(owner.slides?.[owner.index]);
  if (!slide || !metadata || metadata.key !== presenterKeynoteHtmlKey(owner, slide)) return;
  const current = owner.pptxProgress?.key === metadata.key ? owner.pptxProgress : { key: metadata.key };
  if (current.run === metadata.run && Number(current.receivedVersion) >= metadata.version) return;
  const ack = metadata.id && metadata.id === current.command?.id;
  owner.pptxProgress = { ...current, run: metadata.run, receivedVersion: metadata.version,
    ...(metadata.checkpoint ? { checkpoint: metadata.checkpoint } : {}),
    ...(ack ? { command: null } : {}), error: metadata.error || '' };
  if (ack && metadata.recoveredUnknown) showToast('새로고침 전에 대기하던 효과는 다시 실행하지 않았습니다. 현재 화면을 확인해 주세요.', 'info');
  const cardIndex = presenterKeynoteHtmlCardIndex(owner, metadata.checkpoint?.slide);
  const cardChanged = cardIndex >= 0 && cardIndex !== owner.index;
  if (cardChanged) owner.index = cardIndex;
  let previewChanged = false;
  if (metadata.thumbnail) {
    try {
      const base = new URL('.', slide.asset.keynoteHtml.url), image = new URL(metadata.thumbnail);
      if (image.origin === base.origin && image.pathname.startsWith(base.pathname) && /\.(jpeg|jpg|png)$/.test(image.pathname)) {
        const previewKey = `${slide.elementId}|${slide.asset.keynoteHtml.sha256}`, page = (metadata.checkpoint?.slide || 0) + 1;
        const before = presenterKeynoteHtmlPreviews.get(previewKey);previewChanged = before?.url !== image.href || before?.page !== page;
        if (previewChanged) {
          presenterKeynoteHtmlPreviews.delete(previewKey);
          presenterKeynoteHtmlPreviews.set(previewKey, { url: image.href, page });
          if (presenterKeynoteHtmlPreviews.size > 64) presenterKeynoteHtmlPreviews.delete(presenterKeynoteHtmlPreviews.keys().next().value);
        }
      }
    } catch {}
  }
  publishPresenterState();if (previewChanged || cardChanged || Boolean(current.error) !== Boolean(metadata.error)) renderPresenterControlState(owner.serviceId);
  for (const label of document.querySelectorAll('[data-keynote-page]')) if (label.dataset.keynoteItemId === slide.elementId) label.textContent = presenterKeynoteHtmlPageLabel(slide.asset, owner.serviceId, slide.elementId);
  if (ack && !metadata.recoveredUnknown && (metadata.accepted === false || metadata.checkpoint?.terminalTransition)) {
    if (metadata.checkpoint?.atEnd && current.command?.action === 'next') runPresenterAction('next', owner.serviceId);
    else if (metadata.checkpoint?.scene === 0 && metadata.checkpoint.phase === 'initial' && current.command?.action === 'previous') runPresenterAction('prev', owner.serviceId);
  }
}
function clearHeldPresenterKeynoteFrame(root) {
  if (!root) return;
  root._keynoteHeldHost?.remove();
  root._keynoteHeldHost = null;
}

function warmNextPresenterKeynoteDeck(root, payload) {
  const upcoming = !payload.safetyBlank && !payload.liveScripture?.active && !navigator.connection?.saveData
    ? presenterKeynoteHtmlSlide(payload.slides?.[payload.index + 1]) : null;
  const key = upcoming ? presenterKeynoteHtmlKey(payload, upcoming) : null;
  if (root._keynoteWarmKey === key) return;
  root._keynoteWarmKey = key;
  clearTimeout(root._keynoteWarmTimer);
  if (!upcoming) return;
  // Let the current frame paint before warming the next deck's small metadata and player.
  root._keynoteWarmTimer = setTimeout(() => {
    if (root._keynoteHtml?.key !== key && root._keynoteWarmKey === key) {
      void loadPresenterKeynoteHtml(upcoming.asset.keynoteHtml, upcoming.asset.original).catch(() => {});
    }
  }, 50);
}

function releasePresenterKeynoteHtmlOutput(root, keepFrame = false) {
  const session = root?._keynoteHtml;
  if (!keepFrame) clearHeldPresenterKeynoteFrame(root);
  if (!session) return;
  if (keepFrame && session.swapped) {
    session.send({ id: crypto.randomUUID(), action: 'pause' });
    clearHeldPresenterKeynoteFrame(root);
    root._keynoteHeldHost = session.host;
    session.host.style.pointerEvents = 'none';
    session.host.style.opacity = '1';
    session.host.style.background = 'black';
    session.frame.style.visibility = '';
  } else {
    session.host.remove();
  }
  root._keynoteHtml = null;root._keynoteHtmlMetadata = null;
  session.disposed = true;clearTimeout(session.timeout);clearInterval(session.watchdog);
  cancelAnimationFrame(session.revealFrame);
  removeEventListener('message', session.onMessage);root.style.visibility = '';
}

function syncPresenterKeynoteOutputFrame(root, session) {
  const { safetyBlank, safetyBlankMode, liveScripture } = session.payload;
  const overlay = Boolean(liveScripture?.active && !safetyBlank);
  const visible = session.presented && !overlay && !safetyBlank;
  session.host.hidden = overlay;
  session.host.style.opacity = visible || safetyBlank ? '1' : '0';
  session.host.style.pointerEvents = visible && session.mediaGestureRequired ? 'auto' : 'none';
  session.frame.style.visibility = safetyBlank ? 'hidden' : '';
  session.host.style.background = safetyBlank && safetyBlankMode === 'transparent'
    ? getComputedStyle(root).getPropertyValue('--presenter-chromakey').trim() || '#00ff00' : 'black';
  root.style.visibility = visible || safetyBlank ? 'hidden' : '';
  if (root._keynoteHeldHost) root._keynoteHeldHost.hidden = overlay || Boolean(safetyBlank);
  if (visible && !session.swapped) {
    session.swapped = true;
    clearHeldPresenterKeynoteFrame(root);
    const { active, next } = presenterOutputLayers(root);
    active?._pptxSession?.destroy();next?._pptxSession?.destroy();
    root.replaceChildren();
  }
  if (visible && session.autoStart) {
    session.autoStart = false;
    if (!session.inFlight && !session.payload.pptxProgress?.command) {
      session.send({ id: crypto.randomUUID(), action: 'play' });
    }
  }
  if (visible || safetyBlank) notifyNativePresenterFrameReady();
}

function renderPresenterKeynoteHtmlOutput(root, payload) {
  const slide = presenterKeynoteHtmlSlide(payload?.slides?.[payload.index]);
  if (!slide) {
    if (payload) warmNextPresenterKeynoteDeck(root, payload);
    releasePresenterKeynoteHtmlOutput(root, true);
    if (root._keynoteHeldHost) root._keynoteHeldHost.hidden = Boolean(payload.safetyBlank || payload.liveScripture?.active);
    return false;
  }
  const key = presenterKeynoteHtmlKey(payload, slide);
  if (root._keynoteHtml?.key !== key) {
    releasePresenterKeynoteHtmlOutput(root, true);
    releasePresenterPptxOutput(root);delete root.dataset.pptxError;
    ++presenterOutputRenderState.token;
    root.removeAttribute('aria-busy');
    root.querySelectorAll('video,audio').forEach(node => node.pause());
    const host = document.createElement('div');host.style.cssText = 'position:fixed;inset:0;background:black;opacity:0;z-index:1;pointer-events:none';
    const frame = document.createElement('iframe');frame.setAttribute('sandbox', 'allow-scripts');frame.setAttribute('allow','autoplay *');
    frame.title = 'Keynote 슬라이드';frame.style.cssText = 'width:100%;height:100%;border:0';host.append(frame);document.body.append(host);
    const session = { key, host, frame, token: crypto.randomUUID(), disposed: false, ready: false, initialized: false,
      version: 0, sent: new Set(), obsolete: new Set(), payload, cardId: slide.id, hadProgress: Boolean(payload.pptxProgress?.key === key), selecting: false, initialCommand: payload.pptxProgress?.key === key ? payload.pptxProgress.command?.id || '' : '', initialUnknown: payload.pptxProgress?.command?.action !== 'status', checkpoint: null, lastCheckpoint: '', inFlight: null };
    root._keynoteHtml = session;
    if (session.initialCommand && !session.initialUnknown) rememberKeynoteReconnect(session.initialCommand);
    const active = () => root._keynoteHtml === session && !session.disposed;
    const metadata = value => {
      if (!active()) return;
      if (!value.checkpoint) delete value.checkpoint;
      if (value.checkpoint && session.module) { value.checkpoint = session.module.keynoteCheckpoint(value.checkpoint, session.manifest.scenes);if (!value.checkpoint) return; }
      if (value.checkpoint && session.manifest) value.thumbnail = new URL(session.manifest.slides[value.checkpoint.slide]?.thumbnail || session.manifest.slides[0].thumbnail, slide.asset.keynoteHtml.url).href;
      const first = !root._keynoteHtmlMetadata;
      root._keynoteHtmlMetadata = { ...root._keynoteHtmlMetadata, key, run: session.token, version: ++session.version, ...value };
      if (first || value.id || value.error !== undefined) root._onKeynoteAcknowledgement?.();
      if (session.initialized && value.checkpoint && !value.error && !session.presented && !session.revealFrame) {
        session.revealFrame = requestAnimationFrame(() => {
          session.revealFrame = null;
          if (!active() || root._keynoteHtmlMetadata?.error) return;
          session.presented = true;
          syncPresenterKeynoteOutputFrame(root, session);
        });
      }
    };
    const send = request => {
      if (!active()) return;
      session.sent.add(request.id);session.inFlight = request.id;session.sentAt = Date.now();
      frame.contentWindow.postMessage({ type: 'mindex-keynote-html-command', token: session.token, request }, '*');
    };
    session.send = send;
    session.selectPage = page => {
      const target = session.manifest?.slides[page];
      if (!Number.isInteger(page) || !target) return;
      if (session.inFlight) session.obsolete.add(session.inFlight);
      session.mediaBlocked = false;session.mediaGestureRequired = false;session.host.style.pointerEvents = 'none';delete root.dataset.pptxError;
      session.selecting = true;session.selectionId = crypto.randomUUID();session.uncertain = false;
      send({ id: session.selectionId, action: 'select', page, scene: target.sceneStart });
    };
    session.onMessage = event => {
      const message = event.data;
      if (!active() || event.source !== frame.contentWindow || event.origin !== 'null' || message?.type !== 'mindex-keynote-html' || message.token !== session.token) return;
      if (message.kind === 'ready') {
        if (session.ready) return;session.ready = true;clearTimeout(session.timeout);
        const progress = session.payload.pptxProgress?.key === key ? session.payload.pptxProgress : {};
        // Only a command already present when the frame was created has an unknown outcome.
        if (progress.checkpoint) {
          session.restoreId = crypto.randomUUID();send({ id: session.restoreId, action: 'restore', checkpoint: progress.checkpoint });
        } else if (session.payload.slides[session.payload.index]?.keynote?.page > 0) {
          session.autoStart = !session.initialCommand && !progress.run;
          session.selectPage(session.payload.slides[session.payload.index].keynote.page);
        } else {
          session.initialized = true;session.checkpoint = message.checkpoint || session.checkpoint;
          session.autoStart = !session.initialCommand && !progress.run;
          metadata({ checkpoint: message.checkpoint, ...(session.initialCommand ? { id: session.initialCommand, recoveredUnknown: session.initialUnknown, accepted: !session.initialUnknown } : {}) });
        }
      } else if (message.kind === 'ack') {
        if (!session.sent.has(message.id) || session.obsolete.has(message.id)) return;
        if (session.inFlight === message.id) session.inFlight = null;
        session.checkpoint = message.checkpoint || session.checkpoint;
        if (!session.mediaBlocked) delete root.dataset.pptxError;
        if (message.id === session.selectionId) {
          session.selecting = false;
          const first = !session.initialized;session.initialized = true;
          metadata({ id: message.id, checkpoint: message.checkpoint, ...(first && session.initialCommand ? { id: session.initialCommand, recoveredUnknown: session.initialUnknown, accepted: !session.initialUnknown } : {}) });
        } else if (message.id === session.restoreId) {
          session.initialized = true;
          metadata({ checkpoint: message.checkpoint, ...(session.initialCommand ? { id: session.initialCommand, recoveredUnknown: session.initialUnknown, accepted: !session.initialUnknown } : {}) });
        } else metadata({ id: message.id, checkpoint: message.checkpoint, accepted: message.accepted, recoveredUnknown: false, error: session.mediaBlocked ? root.dataset.pptxError : '' });
      } else if (message.kind === 'checkpoint' && session.initialized && !session.selecting && message.checkpoint) {
        session.checkpoint = message.checkpoint || session.checkpoint;
        // Heartbeats carry stable positions only; never publish mid-effect guesses.
        const signature = JSON.stringify(message.checkpoint);
        if (signature !== session.lastCheckpoint) { session.lastCheckpoint = signature;metadata({ checkpoint: message.checkpoint }); }
      } else if (message.kind === 'activated') {
        session.mediaBlocked = false;session.mediaGestureRequired = false;session.host.style.pointerEvents = 'none';session.frame.blur();document.body.tabIndex = -1;document.body.focus({ preventScroll: true });delete root.dataset.pptxError;metadata({ checkpoint: message.checkpoint, error: '' });
      } else if (message.kind === 'error' || message.kind === 'media-blocked') {
        if (message.phase === 'media-preparation') clearTimeout(session.timeout);
        if (message.id && session.obsolete.has(message.id)) return;
        if (message.id === session.inFlight) { session.inFlight = null;session.uncertain = true;if (message.id === session.selectionId) session.selecting = false; }
        if (message.kind === 'media-blocked') {
          session.mediaBlocked = true;session.mediaGestureRequired = message.requiresGesture === true;
          syncPresenterKeynoteOutputFrame(root, session);
        }
        root.dataset.pptxError = message.message || 'Keynote 재생 연결을 확인해 주세요.';
        metadata({ id: message.id, checkpoint: session.checkpoint, error: root.dataset.pptxError });
      }
    };
    addEventListener('message', session.onMessage);
    const preparationTimeout = () => {
      if (!active() || session.ready) return;
      root.dataset.pptxError = 'Keynote 재생 연결이 지연됩니다. 자료 연결을 확인해 주세요.';
      metadata({ error: root.dataset.pptxError });
    };
    session.timeout = setTimeout(preparationTimeout, 30000);
    session.watchdog = setInterval(() => {
      if (active() && session.inFlight && Date.now() - session.sentAt > 35000) {
        metadata({ error: '효과 응답을 확인하지 못했습니다. 재연결로 현재 위치를 확인해 주세요.', checkpoint: session.checkpoint });
        session.inFlight = null;session.uncertain = true;
        session.selecting = false;
      }
    }, 1000);
    void loadPresenterKeynoteHtml(slide.asset.keynoteHtml, slide.asset.original).then(({ player, module, manifest }) => {
      if (!active()) return;
      session.module = module;session.manifest = manifest;
      const mediaFiles = Object.entries(manifest.files).filter(([, entry]) => entry.parts).map(([path, entry]) => ({ path, ...entry }));
      if (mediaFiles.length) { clearTimeout(session.timeout);session.timeout = setTimeout(preparationTimeout, 320000); }
      frame.srcdoc = module.keynoteFrameDocument({ baseUrl: slide.asset.keynoteHtml.url, player, token: session.token, bridge: module.keynoteHtmlFrameBridge, mediaFiles });
    }).catch(error => { if (active()) { root.dataset.pptxError = error.message;metadata({ error: error.message }); } });
  }
  const session = root._keynoteHtml;session.payload = payload;
  syncPresenterKeynoteOutputFrame(root, session);
  if (payload.liveScripture?.active && !payload.safetyBlank) return false;
  const progress = payload.pptxProgress?.key === key ? payload.pptxProgress : null;
  const changedCard = slide.keynote && session.cardId !== slide.id;
  const restartCard = slide.keynote && !progress && session.hadProgress && !session.selecting;
  session.cardId = slide.id;session.hadProgress = Boolean(progress);
  if (session.ready && (restartCard || (changedCard && session.checkpoint?.slide !== slide.keynote.page))) session.selectPage(slide.keynote.page);
  if (progress?.command?.action === 'status' && !session.initialized) {
    const id = progress.command.id;
    if (!session.ready && root.dataset.pptxError && !presenterKeynoteHtmlReconnects.has(id)) {
      rememberKeynoteReconnect(id);releasePresenterKeynoteHtmlOutput(root, true);return renderPresenterKeynoteHtmlOutput(root, payload);
    }
    if (session.ready && progress.checkpoint && !session.sent.has(id)) {
      if (session.inFlight) session.obsolete.add(session.inFlight);
      session.initialCommand = id;session.initialUnknown = false;session.restoreId = id;session.uncertain = false;
      session.send({ id, action: 'restore', checkpoint: progress.checkpoint });
    } else if (session.ready && !progress.checkpoint && !session.sent.has(id) && !session.selecting) {
      session.initialCommand = id;session.initialUnknown = false;session.selectPage(slide.keynote?.page || 0);
    }
  }
  if (session.initialized && !session.selecting && progress?.command && !session.sent.has(progress.command.id) && progress.command.id !== session.initialCommand) {
    if (progress.command.action === 'status' && session.inFlight) { session.obsolete.add(session.inFlight);session.inFlight = null; }
    if (!session.inFlight && (!session.uncertain || progress.command.action === 'status')) { session.uncertain = false;session.send(progress.command); }
  }
  return true;
}

function presenterKeynoteHtmlPageLabel(asset, serviceId, itemId) {
  const descriptor = asset.keynoteHtml, entry = presenterKeynoteHtmlManifests.get(descriptor.url + '|' + descriptor.sha256);
  if (!entry?.value) return entry?.error ? '슬라이드 목록을 열지 못했어요' : '슬라이드 불러오는 중…';
  const owner = state.presenter, active = presenterKeynoteHtmlSlide(owner.slides?.[owner.index]);
  const live = typeof presenterControllerIsLive === 'function' && presenterControllerIsLive(serviceId);
  const checkpoint = active?.elementId === itemId && owner.serviceId === serviceId && owner.pptxProgress?.key === presenterKeynoteHtmlKey(owner, active) ? owner.pptxProgress.checkpoint : null;
  if (live && active?.elementId === itemId && owner.pptxProgress?.key === presenterKeynoteHtmlKey(owner, active)
      && owner.pptxProgress.error) return 'Keynote 재생 확인 필요';
  return live && checkpoint ? `송출 ${checkpoint.slide + 1}/${descriptor.pages}` : `${descriptor.pages}장`;
}
function renderPresenterKeynoteHtmlControls(asset, serviceId, itemId, fileActions = '') {
  if (asset.original?.format !== 'key') return '';
  const identity = `data-service-id="${escapeAttr(serviceId)}" data-keynote-item-id="${escapeAttr(itemId)}" data-keynote-source-hash="${escapeAttr(asset.original.sha256)}"`;
  const descriptor = asset.keynoteHtml;
  const manifestFailed = descriptor && presenterKeynoteHtmlManifests.get(descriptor.url + '|' + descriptor.sha256)?.error;
  const owner = state.presenter, active = presenterKeynoteHtmlSlide(owner.slides?.[owner.index]);
  const onAir = descriptor && owner.serviceId === serviceId && active?.elementId === itemId
    && active.asset.original.sha256 === asset.original.sha256
    && active.asset.keynoteHtml.sha256 === descriptor.sha256 && presenterControllerIsLive(serviceId);
  const playbackFailed = onAir && owner.pptxProgress?.key === presenterKeynoteHtmlKey(owner, active) && owner.pptxProgress.error;
  const status = descriptor ? presenterKeynoteHtmlPageLabel(asset, serviceId, itemId) : '슬라이드 준비 필요';
  const needsReconnect = manifestFailed || playbackFailed;
  const prepare = `<button class="btn secondary" type="button" data-keynote-auto-connect ${identity}>슬라이드 준비</button>`;
  const retry = needsReconnect
    ? `<button class="btn secondary" type="button" data-keynote-html-action="status" ${identity}>다시 시도</button>`
    : (!descriptor ? prepare : '');
  const folder = !descriptor || needsReconnect
    ? `<button class="btn secondary" type="button" data-keynote-html-action="folder">폴더로 연결</button>
      <input type="file" webkitdirectory multiple hidden data-keynote-html-files ${identity} aria-label="Keynote 재생 폴더 연결">` : '';
  const playback = onAir && !playbackFailed
    ? `<button class="btn secondary" type="button" data-keynote-html-action="play" ${identity}>음원·영상 재생</button>
      <button class="btn secondary" type="button" data-keynote-html-action="pause" ${identity}>일시정지</button>` : '';
  const menu = `${needsReconnect ? prepare : ''}${folder}${fileActions}`;
  return `<div class="svc-deck-controls">
    <div class="svc-deck-playback"><span class="svc-deck-status" data-keynote-page data-keynote-item-id="${escapeAttr(itemId)}">${status}</span>${playback}${retry}</div>
    ${menu ? `<details class="svc-deck-more"><summary>자료 관리</summary><div class="svc-deck-menu">${menu}</div></details>` : ''}
  </div>`;
}
async function validatePresenterKeynoteFolder(files, sourceSha256) {
  const verified = typeof verifiedPresenterKeynoteFolder === 'function' && verifiedPresenterKeynoteFolder(files, sourceSha256);
  if (verified) return verified;
  const module = await keynoteHtmlRuntime(), byName = new Map();let total = 0;
  for (const file of files) {
    const parts = file.webkitRelativePath.split('/');parts.shift();const name = parts.join('/');
    if (!name || byName.has(name) || file.size > module.keynoteHtmlResourceLimit(name)) throw Error('폴더를 확인해 주세요. 영상은 300MB, 그 외 재생 파일은 50MB 이하여야 합니다.');
    byName.set(name, file);total += file.size;
  }
  if (files.length > 5001 || total > 500 * 1024 * 1024 || !byName.has('manifest.json')) throw Error('Mindex에서 준비한 Keynote 재생 폴더를 선택해 주세요.');
  const manifestFile = byName.get('manifest.json');
  if (manifestFile.size > 2 * 1024 * 1024) throw Error('Keynote 재생 정보가 너무 큽니다.');
  const manifestBytes = new Uint8Array(await manifestFile.arrayBuffer()), manifest = JSON.parse(new TextDecoder().decode(manifestBytes));
  if (manifest?.format !== 'apple-keynote-html-v1' || !Number.isSafeInteger(manifest.pages)
      || manifest.pages < 1 || manifest.pages > 300 || !/\.(jpeg|jpg|png)$/.test(manifest.slides?.[0]?.thumbnail || '')) {
    throw Error('Keynote 재생 폴더의 형식이나 슬라이드 수를 확인해 주세요.');
  }
  if (manifest.sourceSha256 !== sourceSha256) throw Error('이 재생 자료가 연결된 Keynote 원본과 일치하지 않습니다.');
  module.validateKeynoteHtmlManifest(manifest, manifest);module.assertKnownKeynoteHtmlRuntime(manifest);
  if (byName.size !== Object.keys(manifest.files).length + 1) throw Error('재생 폴더의 파일 구성이 변경됐습니다. 다시 준비해 주세요.');
  for (const [name, expected] of Object.entries(manifest.files)) {
    const file = byName.get(name);
    if (!file || file.size !== expected.size || await presenterPptxDigest(await file.arrayBuffer()) !== expected.sha256) throw Error('재생 폴더의 파일이 누락되거나 변경됐습니다.');
  }
  return { module, byName, manifestBytes, manifest };
}

async function uploadPresenterKeynotePlayback(prepared, original, serviceId, bucket, uploaded, unchanged) {
  const { module } = prepared;
  const { byName, manifestBytes, manifest } = await module.keynoteStoragePlan(
    prepared.manifest, prepared.byName, prepared.manifestBytes, presenterPptxDigest,
  );
  const prefix = `services/${String(serviceId).replace(/[^a-zA-Z0-9_-]/g,'')}/keynote/${crypto.randomUUID()}/`;
  const url = bucket.getPublicUrl(prefix + 'manifest.json')?.data?.publicUrl;
  const descriptor = module.normalizeKeynoteHtml({ format: manifest.format, sourceSha256: manifest.sourceSha256,
    pages: manifest.pages, url, poster: new URL(manifest.slides[0].thumbnail, url).href,
    sha256: await presenterPptxDigest(manifestBytes) }, original);
  if (!descriptor) throw Error('이 재생 자료가 연결된 Keynote 원본과 일치하지 않습니다.');
  const mime = name => ({ js:'application/javascript', css:'text/css', html:'text/html', json:'application/json', pdf:'application/pdf', jpeg:'image/jpeg', jpg:'image/jpeg', png:'image/png', svg:'image/svg+xml', mp4:'video/mp4', mov:'video/quicktime', mp3:'audio/mpeg', m4a:'audio/mp4', wav:'audio/wav', woff:'font/woff', woff2:'font/woff2' }[name.split('.').pop().toLowerCase()] || 'application/octet-stream');
  const upload = async (name, file) => {
    const path = prefix + name;
    const { error } = await bucket.upload(path, file, { contentType: mime(name), cacheControl: PRESENTER_MEDIA_CACHE_CONTROL, upsert: false });
    if (error) throw error;
    uploaded.push(path);
  };
  const entries = [...byName.entries()].filter(([name]) => name !== 'manifest.json');
  let cursor = 0, failure = null;
  const worker = async () => {
    while (!failure && cursor < entries.length) {
      const [name, file] = entries[cursor++];
      try { await upload(name, file); } catch (error) { failure = error; }
    }
  };
  if (!unchanged()) throw Error('자료를 준비하는 동안 예배나 입력이 변경됐습니다.');
  await Promise.all([worker(), worker(), worker()]);
  if (failure) throw failure;
  if (!unchanged()) throw Error('업로드 중 예배나 입력이 변경됐습니다. 기존 입력을 유지했습니다.');
  // Readers must never discover a manifest before every resource has uploaded.
  await upload('manifest.json', byName.get('manifest.json'));
  return descriptor;
}

async function importPresenterKeynoteHtml(input, options = {}) {
  const serviceId = input.dataset.serviceId, itemId = input.dataset.keynoteItemId;
  const files = Array.isArray(input.files) ? input.files : [...(input.files || [])];
  if (!files.length || presenterPptxImports.has(serviceId)) return false;
  if (options.requireClean && state.dirty.service) { showToast('입력 중인 내용을 먼저 저장한 뒤 Keynote를 연결해 주세요.', 'info');return false; }
  const client = state.client, project = state.config.url;
  const item = getServiceItems(serviceId).find(row => row.id === itemId);
  const signature = JSON.stringify(getServiceItems(serviceId));
  const unchanged = () => state.client === client && state.config.url === project && state.selectedServiceId === serviceId && JSON.stringify(getServiceItems(serviceId)) === signature;
  const original = normalizeServiceAsset(parseServiceItemMemo(item?.memo).asset).original;
  if (!item || original?.format !== 'key' || !client?.storage) { showToast('Keynote 원본이 연결된 항목을 먼저 확인해 주세요.', 'error');return false; }
  presenterPptxImports.add(serviceId);input.disabled = true;
  const uploaded = [];let saveAttempted = false;
  const bucket = client.storage.from(PRESENTER_MEDIA_STORAGE_BUCKET);
  try {
    const prepared = await validatePresenterKeynoteFolder(files, original.sha256), { module } = prepared;
    if (!unchanged()) throw Error('자료를 준비하는 동안 예배나 입력이 변경됐습니다.');
    if (!window.confirm(`${original.name}\n\n슬라이드 ${prepared.manifest.pages}장과 재생 자료를 공개 자료 저장소에 연결할까요?`)) return false;
    showToast('Keynote 슬라이드를 연결하고 있습니다.', 'info');
    const descriptor = await uploadPresenterKeynotePlayback(prepared, original, serviceId, bucket, uploaded, unchanged);
    if (!unchanged()) throw Error('업로드 중 예배나 입력이 변경됐습니다. 기존 입력을 유지했습니다.');
    // Projection may replace equivalent item objects while files upload. Commit
    // the current editor row, never the detached object captured before upload.
    const currentItems = getServiceItems(serviceId), currentItem = currentItems.find(row => row.id === itemId);
    if (!currentItem) throw Error('자료를 연결할 항목을 확인해 주세요.');
    currentItem.memo = module.attachKeynoteHtmlToMemo(currentItem.memo, descriptor);currentItem._worshipElementTemplateModified = true;
    state.dirty.service = true;markServiceElementDirty(serviceId, currentItem);
    const index = currentItems.findIndex(row => row.id === itemId);
    if (index < 0) throw Error('자료를 연결할 항목을 확인해 주세요.');
    saveAttempted = true;
    if (!await saveServiceItemMutation(serviceId, index, { silent:true, renderAfterSave:false, throwOnError:true })) throw Error('저장 상태를 확인한 후 다시 저장해 주세요.');
    showToast(`Keynote 준비 완료 · ${descriptor.pages}장`);return true;
  } catch (error) {
    if (!saveAttempted && uploaded.length) { try { await bucket.remove(uploaded); } catch {} }
    showToast(error.message || 'Keynote 재생 자료 연결에 실패했습니다.', 'error');return false;
  } finally {
    presenterPptxImports.delete(serviceId);input.disabled = false;input.value = '';
    renderCurrentServiceModuleDetail();renderServiceList();updateSaveState();
  }
}

function presenterKeynoteHtmlPreviewSource(slide) {
  if (!presenterKeynoteHtmlSlide(slide)) return '';
  if (slide.keynote) return slide.imageSrc || '';
  return presenterKeynoteHtmlPreviews.get(`${slide.elementId}|${slide.asset.keynoteHtml.sha256}`)?.url || slide.asset.keynoteHtml.poster || '';
}

function presenterKeynoteHtmlPreviewSlide(slide) {
  const preview = presenterKeynoteHtmlPreviewSource(slide);
  return preview ? { ...slide, type: 'image', elementType: PRESENTER_ELEMENT_TYPES.IMAGE, layout: PRESENTER_SLIDE_LAYOUTS.MEDIA, imageSrc: preview, text: '', asset: { ...slide.asset, url: preview } } : slide;
}

function handlePresenterKeynoteHtmlAction(event) {
  const button = event.target.closest('[data-keynote-html-action]');
  if (!button || button.disabled) return false;
  event.preventDefault();
  if (button.dataset.keynoteHtmlAction === 'folder') {
    button.parentElement.querySelector('[data-keynote-html-files]')?.click();
    return true;
  }
  if (button.dataset.keynoteHtmlAction === 'status' && state.selectedServiceId === button.dataset.serviceId) {
    const item = getServiceItems(button.dataset.serviceId).find(row => row.id === button.dataset.keynoteItemId);
    const asset = normalizeServiceAsset(parseServiceItemMemo(item?.memo).asset);
    const key = asset.keynoteHtml?.url + '|' + asset.keynoteHtml?.sha256;
    if (asset.original?.sha256 === button.dataset.keynoteSourceHash && presenterKeynoteHtmlManifests.get(key)?.error) {
      presenterKeynoteHtmlManifests.delete(key);presenterSlideBuildCache.delete(button.dataset.serviceId);
      refreshPresenterForService(button.dataset.serviceId);return true;
    }
  }
  const owner = state.presenter, slide = presenterKeynoteHtmlSlide(owner.slides?.[owner.index]);
  if (!slide || owner.serviceId !== button.dataset.serviceId || slide.elementId !== button.dataset.keynoteItemId || slide.asset.original.sha256 !== button.dataset.keynoteSourceHash) {
    showToast('이 자료를 송출 대상으로 선택한 뒤 조작해 주세요.', 'info');return false;
  }
  if (!requestPresenterKeynoteHtmlMedia(owner, button.dataset.keynoteHtmlAction)) return false;
  publishPresenterState();renderPresenterControlState(owner.serviceId);return true;
}
