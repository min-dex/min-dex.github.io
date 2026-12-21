// Aggregate revision and durable retry transport used by the atomic RPC client.
const clone = value => JSON.parse(JSON.stringify(value));
const revision = value => {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]*)$/.test(value)) throw new Error('INVALID_REVISION');
  return BigInt(value);
};

// Journal is project/device-scoped and hydrated before reads. Writes may be async.
export function createWorshipStore({ rpc, journal, methods, namespace = '', makeId = () => crypto.randomUUID() }) {
  const baselines = new Map();
  const running = new Set();
  const preparing = new Set();
  const cleaning = new Map();
  // A changed full editor may invalidate a prepared journal before the first
  // canonical RPC. If cleanup fails, a retry may only finish that cleanup.
  const cancelled = new Map();
  async function discardUnsent(id, requestId) {
    if (getPending(id)?.request.requestId !== requestId) throw new Error('REQUEST_ID_MISMATCH');
    cancelled.set(id,requestId);
    await persist(() => journal.removeItem(key(id)), 'cleanup');
    cancelled.delete(id);
  }
  // Keep only the last local sample per stage. No IDs, records or network telemetry.
  const timed = async (stage, action) => {
    const start = globalThis.performance?.now();
    try { return await action(); }
    finally {
      try {
        const name = 'mindex.save.' + stage;
        performance.clearMeasures(name);
        performance.measure(name, {start});
      } catch { /* Metrics must never affect an atomic save. */ }
    }
  };
  const persist = async (action, phase = 'prepare') => {
    try { await timed(phase, action); }
    catch (cause) { const error = new Error('JOURNAL_NOT_CONFIRMED', {cause}); error.journalPhase = phase; throw error; }
  };
  const legacyKey = id => `mindex.atomic.pending.v1:${id}`;
  const key = id => namespace ? `mindex.atomic.pending.v2:${JSON.stringify([namespace,id])}` : legacyKey(id);
  const getPending = id => {
    const raw = journal.getItem(key(id));
    if (!raw) {
      // An unscoped request cannot safely be assigned to the current project.
      if (namespace && journal.getItem(legacyKey(id))) throw new Error('PENDING_PROJECT_UNKNOWN');
      return null;
    }
    const entry = JSON.parse(raw);
    if (entry.request?.serviceId !== id || !Object.hasOwn(methods, entry.operation) || !entry.request.requestId) {
      throw new Error('INVALID_PENDING_REQUEST');
    }
    return entry;
  };
  const remember = (id, receipt) => {
    const next = receipt.aggregate;
    const rev = next ? revision(next.revision) : revision(receipt.currentRevision);
    if (rev < revision(receipt.committedRevision) || (next && receipt.deleted === true)) throw new Error('INVALID_RECEIPT');
    if (next && next.service?.id !== id) throw new Error('RECEIPT_SERVICE_MISMATCH');
    if (!next && receipt.deleted !== true) throw new Error('INVALID_RECEIPT');
    const previous = baselines.get(id);
    if (!previous || rev >= revision(previous.revision)) {
      baselines.set(id, { revision:rev.toString(), aggregate:clone(next), deleted:receipt.deleted === true });
    }
  };
  function cleanConfirmed(id, requestId) {
    const task = persist(() => journal.removeConfirmed(key(id), requestId), 'cleanup');
    const slot = {requestId, task};
    cleaning.set(id, slot);
    task.then(() => {
      if (cleaning.get(id) === slot) cleaning.delete(id);
    }, () => { slot.task = null; });
    return task;
  }
  function cleanup(id) {
    const slot = cleaning.get(id);
    if (!slot || slot.task) return slot?.task;
    // A failed cleanup can also be retried by the bridge. Never replay
    // a confirmed worship mutation or retire a different tab's journal.
    if (getPending(id)?.request.requestId === slot.requestId) return cleanConfirmed(id, slot.requestId);
    cleaning.delete(id);
  }
  const retry = async (id, freshSnapshot = false) => {
    if (cleaning.has(id)) throw new Error('SAVE_IN_PROGRESS');
    if (running.has(id) || preparing.has(id)) throw new Error('SAVE_IN_PROGRESS');
    const entry = getPending(id);
    if (!entry) throw new Error('NO_PENDING_REQUEST');
    running.add(id);
    try {
      if (cancelled.get(id) === entry.request.requestId) {
        await discardUnsent(id, entry.request.requestId);
        throw new Error('예배 입력이 변경되었습니다. 다시 저장해 주세요.');
      }
      // A new clone prevents an RPC adapter mutating the durable retry payload.
      const send = () => rpc(methods[entry.operation], { req:clone(entry.request) });
      const ownsRequest = () => getPending(id)?.request.requestId === entry.request.requestId;
      let result = await timed('rpc', send);
      // SQLSTATE 57014 alone also covers manual cancellations. Retry only a
      // proven statement timeout, inside the existing save lock and journal.
      if (entry.operation === 'save' && result.error?.code === '57014'
          && /canceling statement due to statement timeout/i.test(result.error.message || '')) {
        await new Promise(resolve => setTimeout(resolve, 250 + Math.floor(Math.random() * 250)));
        if (!ownsRequest()) throw new Error('REQUEST_ID_MISMATCH');
        result = await timed('retry', send);
      }
      if (result.error && !ownsRequest()) throw new Error('REQUEST_ID_MISMATCH');
      if (result.error) throw result.error;
      const receipt = result.data;
      if (!receipt || typeof receipt.replayed !== 'boolean') throw new Error('INVALID_RECEIPT');
      revision(receipt.committedRevision);
      remember(id, receipt);
      // Do not clear another tab's newer request, even when this response arrives late.
      const current = getPending(id);
      if (current?.request.requestId === entry.request.requestId) {
        if (freshSnapshot && journal.removeConfirmed && entry.operation === 'save'
            && !receipt.deleted && receipt.aggregate?.revision === receipt.committedRevision) {
          // Only the tracked bridge protects an outstanding cleanup on unload.
          cleanConfirmed(id, entry.request.requestId);
        } else await persist(() => journal.removeItem(key(id)), 'cleanup');
      }
      return clone(receipt);
    } finally { running.delete(id); }
  };
  return {
    cleanup,
    pending(id) {
      const entry = getPending(id);
      const slot = cleaning.get(id);
      return entry && slot?.task && slot.requestId === entry.request.requestId ? null : clone(entry);
    },
    baseline:id => baselines.has(id) ? clone(baselines.get(id)) : null,
    baselineRevision:id => baselines.get(id)?.revision ?? null,
    acceptRead(id, aggregate) {
      if (!aggregate) throw new Error('SERVICE_NOT_FOUND');
      remember(id, {aggregate, committedRevision:aggregate.revision, deleted:false});
    },
    async save(operation, payload, snapshot, joinedCleanup = false) {
      if (!Object.hasOwn(methods, operation) || typeof methods[operation] !== 'string') throw new Error('INVALID_OPERATION');
      const id = payload.serviceId;
      if (!id || getPending(id) || preparing.has(id)) throw new Error('PENDING_REQUEST_REQUIRES_RESOLUTION');
      const request = clone({...payload, protocolVersion:1, requestId:makeId()});
      if (operation !== 'create') {
        revision(request.expectedRevision);
        const base = baselines.get(id);
        if (!base || base.deleted || base.revision !== request.expectedRevision) throw new Error('BASELINE_REQUIRED');
      }
      // Journal failure must stop the save before contacting the server.
      // Give the mutation first use of the connection. The bridge registers
      // history immediately and bounds its wait even if the RPC hangs.
      let releaseHistory;
      const afterSave = snapshot && journal.removeConfirmed
        ? new Promise(resolve => { releaseHistory = resolve; }) : null;
      preparing.add(id);
      try {
        await persist(async () => {
          const value = JSON.stringify({operation,request});
          if (snapshot && journal.prepareJournal) return journal.prepareJournal(key(id), value, snapshot, afterSave, joinedCleanup);
          if (snapshot) await snapshot.save();
          return journal.setItem(key(id), value);
        });
        if (snapshot?.assertCurrent) {
          try { snapshot.assertCurrent(); }
          catch (error) {
            await discardUnsent(id, request.requestId);
            throw error;
          }
        }
      }
      catch (error) { releaseHistory?.(); throw error; }
      finally { preparing.delete(id); }
      return retry(id, Boolean(snapshot)).finally(releaseHistory);
    },
    retry:id => retry(id),
    async resolvePending(id, requestId) {
      // UI must first resolve conflict/uncertain outcome and preserve the draft.
      if (running.has(id) || preparing.has(id)) throw new Error('SAVE_IN_PROGRESS');
      const entry = getPending(id);
      if (!entry || entry.request.requestId !== requestId) throw new Error('REQUEST_ID_MISMATCH');
      await persist(() => journal.removeItem(key(id)));
    },
  };
}
