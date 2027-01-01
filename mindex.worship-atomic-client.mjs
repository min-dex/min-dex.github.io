import { createWorshipStore } from './mindex.worship-store.mjs?v=burst-cleanup-20261224';

const clone = value => JSON.parse(JSON.stringify(value));
const ignored = new Set(['id', 'service_id', 'section_id', 'created_at', 'updated_at']);
const jsonFields = new Set(['asset', 'config', 'source_ref', 'content_state']);
const protectedSourceKeys = ['mindexServiceDocument', 'mindexServiceDocumentHistory'];
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function index(rows) {
  const result = new Map();
  for (const row of rows) {
    if (!row.id || result.has(row.id)) throw new Error('DUPLICATE_OR_MISSING_ROW_ID');
    result.set(row.id, row);
  }
  return result;
}

function changedEntries(next, previous) {
  return Object.fromEntries(Object.entries(next).filter(([name, value]) =>
    !Object.hasOwn(previous, name) || !sameJson(value, previous[name])));
}

function change(row, previous = {}) {
  const patch = {}, removeKeys = {};
  for (const [key, value] of Object.entries(row)) {
    // JSONB returns object keys in its own order. Do not rewrite unchanged
    // nested settings (and fire DB triggers) when another field is edited.
    if (ignored.has(key) || sameJson(value, previous[key])) continue;
    patch[key] = value;
    if (jsonFields.has(key)) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('INVALID_JSON_PATCH');
      const removed = Object.keys(previous[key] || {}).filter(name => !Object.hasOwn(value, name));
      if (removed.length) removeKeys[key] = removed;
      // The RPC merges one JSONB level after explicit removals. Nested values
      // must remain complete, including arrays and explicit nulls.
      if (previous[key]) patch[key] = changedEntries(value, previous[key]);
    }
  }
  return {id: row.id, patch, ...(Object.keys(removeKeys).length ? {removeKeys} : {})};
}

// insert_children creates the row before patch_row runs. Only omit fields
// whose initial values are fixed by that insert and the worship schema.
// Existing rows must compare against their actual values, including clears.
const initialSection = {template_id:null,template_modified:false,source_kind:'mindex',config:{}};
const initialElement = {...initialSection,title:'',person:'',body:'',scripture_reference:'',
  song_id:null,song_version_id:null,scripture_id:null,praise_record_id:null,review_status:'draft'};

// rows are complete, already validated editor rows. A partial save supplies only
// its target rows; missing rows never become deletes without explicit IDs.
export function prepareWorshipRowsCommit({baseline, rows, metadata = {}, document,
  deleteElementIds = [], deleteSectionIds = []}) {
  if (!baseline?.service?.id) throw new Error('BASELINE_REQUIRED');
  const serviceId = baseline.service.id;
  const sections = index(baseline.sections), elements = index(baseline.elements);
  const nextSections = index(rows.sections), nextElements = index(rows.elements);
  for (const [ids, existing, next] of [[deleteSectionIds, sections, nextSections], [deleteElementIds, elements, nextElements]]) {
    if (!Array.isArray(ids) || new Set(ids).size !== ids.length
      || ids.some(id => !existing.has(id) || next.has(id))) throw new Error('INVALID_STRUCTURE_INTENT');
  }
  for (const row of nextSections.values()) {
    if (row.service_id !== serviceId) throw new Error('ROW_OWNERSHIP');
  }
  for (const row of nextElements.values()) {
    if ((!sections.has(row.section_id) && !nextSections.has(row.section_id))
      || deleteSectionIds.includes(row.section_id)) throw new Error('ROW_OWNERSHIP');
  }
  const metadataPatch = changedEntries(metadata, baseline.service);
  if (metadataPatch.source_ref && typeof metadataPatch.source_ref === 'object' && !Array.isArray(metadataPatch.source_ref)) {
    const ref = changedEntries(metadataPatch.source_ref, baseline.service.source_ref || {});
    for (const key of protectedSourceKeys) delete ref[key];
    if (Object.keys(ref).length) metadataPatch.source_ref = ref;
    else delete metadataPatch.source_ref;
  }
  const sectionWrites = rows.sections.map(row => change(row, sections.get(row.id) ?? initialSection));
  const elementWrites = rows.elements.map(row => ({...change(row, elements.get(row.id) ?? initialElement), sectionId:row.section_id}));
  return {
    serviceId, expectedRevision:baseline.revision, metadataPatch:clone(metadataPatch), document:clone(document),
    ...((baseline.elements || []).some(row => row.praise_record_id) || rows.elements.some(row => row.praise_record_id) ? {singleSongProtocol:1} : {}),
    sectionPatches:sectionWrites.filter(row => sections.has(row.id) && Object.keys(row.patch).length),
    newSections:sectionWrites.filter(row => !sections.has(row.id)),
    elementPatches:elementWrites.filter(row => elements.has(row.id) && Object.keys(row.patch).length)
      .map(({sectionId, ...row}) => row),
    newElements:elementWrites.filter(row => !elements.has(row.id)),
    elementMoves:rows.elements.filter(row => elements.has(row.id) && elements.get(row.id).section_id !== row.section_id)
      .map(row => ({id:row.id, sectionId:row.section_id})),
    deleteElementIds:[...deleteElementIds], deleteSectionIds:[...deleteSectionIds],
  };
}

export function prepareWorshipRowsCreate({service, rows, document}) {
  const sid = service.id;
  const sections = index(rows.sections), elements = index(rows.elements);
  if (!sid || [...sections.values()].some(row => row.service_id !== sid)
    || [...elements.values()].some(row => !sections.has(row.section_id))) throw new Error('ROW_OWNERSHIP');
  const metadataPatch = change(service).patch;
  delete metadataPatch.service_type_id;
  delete metadataPatch.service_date;
  if (metadataPatch.source_ref) {
    metadataPatch.source_ref = {...metadataPatch.source_ref};
    for (const key of protectedSourceKeys) delete metadataPatch.source_ref[key];
  }
  return clone({...(rows.elements.some(row => row.praise_record_id) ? {singleSongProtocol:1} : {}),serviceId:sid,serviceTypeId:service.service_type_id,serviceDate:service.service_date,
    metadataPatch,document,
    sections:rows.sections.map(row => change(row)),
    elements:rows.elements.map(row => ({...change(row),sectionId:row.section_id})),
  });
}

// JSONB object key order is not meaningful; array order and every value are.
const sameJson = (a, b) => {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length
    && keys.every(key => Object.hasOwn(b, key) && sameJson(a[key], b[key]));
};
function unchangedCommit(payload, baseline) {
  if (!baseline) return false;
  if (['newSections', 'newElements', 'elementMoves', 'deleteElementIds', 'deleteSectionIds']
    .some(key => payload[key].length)) return false;
  for (const [patches, rows] of [[payload.sectionPatches, baseline.sections], [payload.elementPatches, baseline.elements]]) {
    for (const patch of patches) {
      const row = rows.find(row => row.id === patch.id);
      if (!row || Object.values(patch.removeKeys || {}).some(keys => keys.length)
        || Object.entries(patch.patch).some(([key, value]) => !sameJson(value, row[key]))) return false;
    }
  }
  for (const [key, value] of Object.entries(payload.metadataPatch)) {
    if (key === 'source_ref') {
      if (Object.entries(value).some(([name, entry]) => !sameJson(entry, baseline.service.source_ref?.[name]))) return false;
    } else if (!sameJson(value, baseline.service[key])) return false;
  }
  // Only the generated document timestamp is non-content. Never ignore lyrics,
  // ordered signatures, metadata, version links or arbitrary nested timestamps.
  const document = value => {
    if (!value || typeof value !== 'object') return value;
    const {updatedAt, ...content} = value;
    return content;
  };
  return sameJson(document(payload.document), document(baseline.service.source_ref?.mindexServiceDocument));
}

export function createWorshipAtomicClient({rpc, journal, namespace = '', makeId = () => crypto.randomUUID(), usesSingleSongStorage = () => false}) {
  const prepareProtocol = payload => usesSingleSongStorage() ? {...payload,singleSongProtocol:1} : payload;
  const store = createWorshipStore({rpc, journal, namespace, makeId, methods:{
    save:'save_worship_service_v1', create:'create_worship_service_v1', delete:'delete_worship_service_v1',
  }});
  const reloadRequired = new Set();
  const creations = new Map();
  let conditionalReadSupported = true;
  const reject = async (id, error) => {
    // Only an actual SQLSTATE proves that PostgREST rolled back the transaction.
    if (/^(P0001|22\w{3}|23\w{3}|42501|55P03|57014|40\w{3})$/.test(error?.code || '')) {
      const failed = store.pending(id);
      if (failed) await store.resolvePending(id, failed.request.requestId);
      if (/REVISION_CONFLICT/.test(error.message || '')) reloadRequired.add(id);
    }
    throw error;
  };
  return {
    creationId(identity) {
      const key = `mindex.atomic.creation.v1:${namespace}:${JSON.stringify(identity)}`;
      if (creations.has(key)) return creations.get(key);
      const task = Promise.resolve().then(async () => {
        let id = journal.getItem(key);
        if (!id) { id = makeId(); await journal.setItem(key, id); }
        return id;
      }).finally(() => creations.delete(key));
      creations.set(key, task);
      return task;
    },
    async finishCreation(identity, id) {
      const key = `mindex.atomic.creation.v1:${namespace}:${JSON.stringify(identity)}`;
      if (journal.getItem(key) === id) await journal.removeItem(key);
    },
    baseline:id => store.baseline(id)?.aggregate || null,
    baselineRevision:id => store.baselineRevision(id),
    pending:id => store.pending(id),
    adoptRemote(id, aggregate) {
      if (store.pending(id) || reloadRequired.has(id)) throw new Error('PENDING_REQUEST_REQUIRES_RESOLUTION');
      if (aggregate?.service?.id !== id || !Array.isArray(aggregate.sections) || !Array.isArray(aggregate.elements)
        || typeof aggregate.revision !== 'string' || !/^(0|[1-9][0-9]*)$/.test(aggregate.revision)) throw new Error('INVALID_REMOTE_SNAPSHOT');
      const previous = store.baseline(id);
      if (previous && BigInt(previous.revision) > BigInt(aggregate.revision)) throw new Error('STALE_REMOTE_SNAPSHOT');
      store.acceptRead(id, aggregate);
    },
    async reopenReviewed(review, {beforeAdopt} = {}) {
      const id = review.serviceId;
      if (store.pending(id)) throw new Error('PENDING_REQUEST_REQUIRES_RESOLUTION');
      const result = await rpc('get_worship_service_v1', {sid:id});
      if (result.error) throw result.error;
      if (store.pending(id)) throw new Error('PENDING_REQUEST_REQUIRES_RESOLUTION');
      const latest = result.data;
      if (!latest || latest.service?.id !== id) throw new Error('SERVICE_NOT_FOUND');
      if (typeof latest.revision !== 'string' || !/^(0|[1-9][0-9]*)$/.test(latest.revision)
        || !Array.isArray(latest.sections) || !Array.isArray(latest.elements)) throw new Error('INVALID_CONFLICT_SNAPSHOT');
      if (!review.latest || !equal(latest, review.latest)) throw new Error('REVIEW_OUTDATED');
      const current = store.baseline(id);
      if (current && BigInt(current.revision) > BigInt(latest.revision)) throw new Error('REVIEW_OUTDATED');
      // The synchronous guard archives the draft before changing the baseline.
      // Do not allow an async callback to leave a race between the guard and adoption.
      if (typeof beforeAdopt !== 'function' || beforeAdopt(clone(latest)) !== true) {
        throw new Error('DRAFT_NOT_PRESERVED');
      }
      store.acceptRead(id, latest);
      reloadRequired.delete(id);
      return clone(latest);
    },
    async inspectConflict(id, draft) {
      // Freeze before the network wait. Inspection must not adopt a new baseline
      // or resolve an uncertain write on the user's behalf.
      const snapshot = clone({serviceId:id, draft, baseline:store.baseline(id)?.aggregate || null,
        pending:store.pending(id)});
      const result = await rpc('get_worship_service_v1', {sid:id});
      if (result.error) throw result.error;
      const latest = result.data;
      if (latest !== null && (!latest || latest.service?.id !== id
        || typeof latest.revision !== 'string' || !/^(0|[1-9][0-9]*)$/.test(latest.revision))) {
        throw new Error('INVALID_CONFLICT_SNAPSHOT');
      }
      return {...snapshot, latest:clone(latest)};
    },
    async read(id, {adopt = true} = {}) {
      const result = await rpc('get_worship_service_v1', {sid:id});
      if (result.error) throw result.error;
      if (!(typeof adopt === 'function' ? adopt() : adopt)) return clone(result.data);
      store.acceptRead(id, result.data);
      reloadRequired.delete(id);
      return store.baseline(id).aggregate;
    },
    async readIfChanged(id, knownRevision = null, {direct = false} = {}) {
      const valid = aggregate => aggregate?.service?.id === id && Array.isArray(aggregate.sections)
        && Array.isArray(aggregate.elements) && typeof aggregate.revision === 'string' && /^(0|[1-9][0-9]*)$/.test(aggregate.revision);
      const name = 'get_worship_service_if_changed_v1';
      let result;
      // After a commit notification D1 can fetch the aggregate in one lookup.
      // Keep the same detached validation, revision comparison and missing result.
      if (!direct && conditionalReadSupported) {
        result = await rpc(name, {sid:id, known_revision:knownRevision});
        if (result.error?.code === 'PGRST202' && String(result.error.message).includes(name)) conditionalReadSupported = false;
        else {
          if (result.error) throw result.error;
          const {status, aggregate} = result.data || {};
          if (status === 'missing' || (status === 'unchanged' && knownRevision !== null)) return {status};
          if (status === 'changed' && valid(aggregate) && aggregate.revision !== knownRevision) return {status, aggregate:clone(aggregate)};
          throw new Error('INVALID_CONDITIONAL_WORSHIP_READ');
        }
      }
      result = await rpc('get_worship_service_v1', {sid:id});
      if (result.error) throw result.error;
      const aggregate = result.data;
      if (aggregate === null) return {status:'missing'};
      if (!valid(aggregate)) throw new Error('INVALID_CONDITIONAL_WORSHIP_READ');
      return aggregate.revision === knownRevision ? {status:'unchanged'} : {status:'changed', aggregate:clone(aggregate)};
    },
    async create(input) {
      const payload = prepareProtocol(prepareWorshipRowsCreate(input));
      const id = payload.serviceId;
      const pending = store.pending(id);
      if (pending && pending.operation !== 'create') throw new Error('PENDING_REQUEST_REQUIRES_RESOLUTION');
      try {
        const receipt = pending ? await store.retry(id) : await store.save('create', payload);
        const previous = pending && {...pending.request};
        if (previous) { delete previous.requestId; delete previous.protocolVersion; }
        const comparable = value => {
          const copy = clone(value);
          if (copy.document) delete copy.document.updatedAt;
          return copy;
        };
        if (receipt.deleted || receipt.aggregate?.revision !== receipt.committedRevision
          || (previous && !equal(comparable(previous), comparable(payload)))) {
          reloadRequired.add(id);
          throw new Error('ATOMIC_RETRY_COMMITTED_RELOAD_REQUIRED');
        }
        return receipt.aggregate;
      } catch (error) { await reject(id, error); }
    },
    async remove(id) {
      const cleanup = store.cleanup(id);
      if (cleanup) await cleanup;
      const pending = store.pending(id);
      if (pending && pending.operation !== 'delete') throw new Error('PENDING_REQUEST_REQUIRES_RESOLUTION');
      if (reloadRequired.has(id)) throw new Error('ATOMIC_RELOAD_REQUIRED');
      const baseline = store.baseline(id);
      if (!pending && baseline?.deleted) return true;
      if (!pending && !baseline) throw new Error('BASELINE_REQUIRED');
      try {
        const receipt = pending ? await store.retry(id) : await store.save('delete', prepareProtocol({
          serviceId:id,expectedRevision:baseline.revision,confirmDelete:true,
          ...((baseline.elements || []).some(row => row.praise_record_id) ? {singleSongProtocol:1} : {}),
        }));
        if (receipt.deleted !== true || receipt.aggregate !== null) throw new Error('INVALID_RECEIPT');
        return true;
      } catch (error) { await reject(id, error); }
    },
    async commit(input, snapshot, reconnectAttempt = false) {
      const id = input.serviceId;
      const cleanup = store.cleanup(id);
      if (cleanup) {
        try { await cleanup; }
        catch (error) {
          if (snapshot) await snapshot.save();
          throw error;
        }
      }
      if (snapshot && (reloadRequired.has(id) || store.pending(id))) {
        await snapshot.save();
        snapshot.assertCurrent?.();
      }
      if (reloadRequired.has(id)) throw new Error('ATOMIC_RELOAD_REQUIRED');
      const pending = store.pending(id);
      if (pending) {
        // An uncertain earlier request is resolved first. Its receipt must never
        // acknowledge the newer draft submitted by this click.
        const baseline = store.baseline(id)?.aggregate;
        let identical = false;
        if (baseline && pending.operation === 'save' && input.rows) {
          const {requestId, protocolVersion, ...original} = pending.request;
          const next = prepareProtocol(prepareWorshipRowsCommit({...input, baseline}));
          // The regenerated document timestamp is the only non-content field.
          if (next.document && original.document) {
            delete next.document.updatedAt;
            delete original.document.updatedAt;
          }
          identical = protocolVersion === 1 && sameJson(original, next);
        }
        if (reconnectAttempt && !identical) throw new Error('PENDING_REQUEST_REQUIRES_RESOLUTION');
        let receipt;
        try { receipt = await store.retry(id); } catch (error) { await reject(id, error); }
        if (identical && !receipt.deleted && receipt.aggregate?.revision === receipt.committedRevision) {
          return receipt.aggregate;
        }
        reloadRequired.add(id);
        throw new Error('ATOMIC_RETRY_COMMITTED_RELOAD_REQUIRED');
      }
      const baseline = store.baseline(id)?.aggregate;
      let payload;
      try { payload = prepareProtocol(prepareWorshipRowsCommit({...input, baseline})); }
      catch (error) {
        if (snapshot) await snapshot.save();
        throw error;
      }
      // Pending retry and known-conflict guards above always run first. An
      // unchanged editor does not write or refresh remote state; a later edit
      // still uses the committed revision and normal server conflict checking.
      if (unchangedCommit(payload, baseline)) {
        if (snapshot) await snapshot.save();
        snapshot?.assertCurrent?.();
        return clone(baseline);
      }
      try {
        const receipt = await store.save('save', payload, snapshot, Boolean(cleanup));
        if (receipt.deleted || receipt.aggregate?.revision !== receipt.committedRevision) {
          reloadRequired.add(id);
          throw new Error('ATOMIC_RELOAD_REQUIRED');
        }
        return receipt.aggregate;
      } catch (error) {
        // PostgreSQL errors roll back the RPC transaction. Transport errors do
        // not prove rollback and retain the durable request for exact retry.
        await reject(id, error);
      }
    },
  };
}
