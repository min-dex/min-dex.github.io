// Saved worship invalidations only. Never send documents or write on receipt.
(() => {
  if (isPresenterOutputRoute()) return;
  const key = 'mindex.worship.committed.v1';
  const pending = new Map(), seen = new Set();
  let channel, busy = false, probing = false;
  const schedule = createLiveRefreshScheduler(pending, flush);
  // Only retry an explicit local save. A remote invalidation never creates a write.
  let retrySave, retryTimer, edits = 0;
  document.addEventListener('input', event => {
    if (event.target.closest?.('[data-service-item-field],[data-service-source-text]')) edits++;
  }, true);
  function scheduleSave(delay = 200) {
    clearTimeout(retryTimer);
    if (retrySave && navigator.onLine !== false) retryTimer = setTimeout(resumeSave, delay);
  }
  async function resumeSave() {
    if (!retrySave || navigator.onLine === false) return;
    if (state.saving) return scheduleSave();
    const task = retrySave;
    // The device journal can take longer to reconnect than the online event.
    try { await window.MINDEX_SERVER_STORAGE?.retry?.({automatic:true}); }
    catch { /* The normal save path still requires confirmed preparation. */ }
    if (task !== retrySave || navigator.onLine === false) return;
    retrySave = null;
    if (!task.current()) {
      showToast('편집 내용이나 예배가 변경되어 자동 저장을 멈췄습니다. 입력을 확인하고 다시 저장해 주세요.', 'info');
      return;
    }
    const {id, item, options} = task;
    const next = {...options, silent:true, throwOnError:false, renderAfterSave:false, reconnectAttempt:true};
    try {
      if (item) await saveServiceItemPatch(id, -1, {...next, _itemId:item});
      else await saveService(id, next);
    } catch (error) { showToast(serviceSaveErrorMessage(error), 'error'); }
  }
  function watchSave(options) {
    retrySave = null;
    clearTimeout(retryTimer);
    const {feedbackServiceId:id, feedbackItemId:item} = options;
    if (!id || id !== state.selectedServiceId || options.bulletinNews || options.reconnectAttempt) return;
    const client = state.client, project = state.config.url, revision = edits;
    const service = state.services.find(row => row.id === id);
    const active = () => state.client === client && state.config.url === project && state.selectedServiceId === id
      && !state.dirtyServiceTypeIds.size && service && state.services.includes(service) && edits === revision && !serviceHasPendingTextEdits(id);
    return error => {
      const cause = error?.message === 'JOURNAL_NOT_CONFIRMED' ? error.cause : error;
      if (!/Failed to fetch|Failed to send a request|NetworkError|Load failed|Network request failed|fetch failed|offline/i.test(cause?.message || '')
          || !active()) return false;
      const signature = () => JSON.stringify([serviceSaveMetadataSignature(service),state.serviceItems[id]]);
      const draft = signature();
      retrySave = {id,item,options,current:() => active() && signature() === draft};
      scheduleSave(1200);
      return true;
    };
  }
  window.addEventListener('online', () => scheduleSave());
  function receive(message) {
    if (!message || message.project !== state.config.url || typeof message.id !== 'string'
      || typeof message.serviceId !== 'string' || !message.serviceId || seen.has(message.id)) return;
    seen.add(message.id);
    if (seen.size > 256) seen.delete(seen.values().next().value);
    pending.set(message.serviceId, message);
    // Coalesce in the next task without delaying an open D1 editor.
    schedule(globalThis.MINDEX_BACKEND === 'd1' && message.serviceId === state.selectedServiceId ? 0 : undefined);
  }
  async function notifyCommit(message, client, retry) {
    let result;
    try {
      result = await departmentTabSync?.remote?.send({ type: 'broadcast', event: 'worship-committed', payload: message });
    } catch { result = 'error'; }
    if (!retry || result === 'ok') return;
    // Retry only this invalidation. The same id is ignored by peers that already saw it.
    setTimeout(() => {
      if (state.client !== client || state.config.url !== message.project || navigator.onLine === false) return;
      connectDepartmentRealtime();
      void notifyCommit(message, client, false);
    }, result === 'timed out' ? 0 : 750);
  }
  function publish(serviceId) {
    if (!serviceId || !state.config.url) return;
    const message = { id: createUuid(), project: state.config.url, serviceId };
    seen.add(message.id);
    if (seen.size > 256) seen.delete(seen.values().next().value);
    try { channel?.postMessage(message); } catch {}
    connectDepartmentRealtime();
    void notifyCommit(message, state.client, globalThis.MINDEX_BACKEND === 'd1');
  }
  async function flush() {
    if (busy || !pending.size) return;
    if (departmentRefreshBlocked()) { schedule(2000); return; }
    busy = true;
    let retry = 2000;
    try {
      for (const [id, message] of [...pending]) {
        if (message.project !== state.config.url) { if (pending.get(id) === message) pending.delete(id); continue; }
        let done = false;
        if (id === state.selectedServiceId && ['service', 'presenter'].includes(state.module)) {
          done = await window.MINDEX_SERVICE_ENTRY.check(id, undefined, { background: true, committed: true });
        } else if (!sundayEditSyncHasLocalDraft(id)) {
          state.loadedWorshipServiceIds.delete(id);
          state.loadedWorshipPresenterServiceIds.delete(id);
          presenterSlideBuildCache.delete(id);
          done = true;
        }
        if (done && pending.get(id) === message) pending.delete(id);
      }
    } catch { retry = 15000; }
    finally { busy = false; schedule(retry); }
  }
  async function reconcile() {
    await globalThis.MindexPresenterFreshness?.checkLiveRevision();
    if (probing || departmentRefreshBlocked() || !['service', 'presenter'].includes(state.module)) return;
    const id = state.selectedServiceId, client = state.client, project = state.config.url;
    if (!id || state.services.find(row => row.id === id)?._isExpected) return;
    probing = true;
    try {
      const atomic = await worshipAtomicClient();
      if (atomic.pending(id)) return;
      // Revision only: no full documents downloaded on the periodic safety check.
      const { data, error } = await client.from('mindex_worship_services').select('id,save_revision').eq('id', id);
      if (error || client !== state.client || project !== state.config.url || id !== state.selectedServiceId) return;
      if (!data?.length || String(data[0].save_revision) !== atomic.baseline(id)?.revision) {
        receive({ id: createUuid(), project, serviceId: id });
      }
    } catch { /* Retry on wake/reconnect or the next low-frequency check. */ }
    finally { probing = false; }
  }
  try { channel = new BroadcastChannel(key); channel.onmessage = event => receive(event.data); } catch {}
  window.addEventListener('storage', event => {
    if (event.key === key && event.newValue) { try { receive(JSON.parse(event.newValue)); } catch {} }
  });
  function wake() {

    schedule(); void reconcile();
  }
  window.addEventListener('focus', wake);
  window.addEventListener('online', wake);
  document.addEventListener('visibilitychange', wake);
  setInterval(() => { void reconcile(); }, 60000);
  window.MINDEX_WORSHIP_LIVE = { publish, receive, reconcile, watchSave };
})();
