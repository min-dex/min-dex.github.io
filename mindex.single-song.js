/* Single-record Praise boundary. No implicit activation, network or storage writes. */
(function(root) {
  'use strict';
  const copy = value => structuredClone(value);
  const code = value => {
    const text = String(value || '');
    if (/^(?:knh|kth|ccm|kid)-\d{3,}(?:-\d{3})?$/.test(text)) return true;
    const m = /^SONG-(HYMN-([NT])(\d{3})|(?:CONT|CHLD)-(\d{4}))-(\d{4})$/.exec(text);
    return !!m && Number(m[5]) > 0 && (m[2]
      ? Number(m[3]) > 0 && Number(m[3]) <= (m[2] === 'N' ? 645 : 558)
      : Number(m[4]) > 0);
  };
  const fail = message => { throw new Error(message); };
  // Classification belongs only to content. Old children tags are read as CCM;
  // audio availability is derived, never persisted as another classification.
  function praiseTypes(content = {}, metadata = {}) {
    const values = Array.isArray(content.praise_types) ? content.praise_types
      : Array.isArray(metadata.praise_types) ? metadata.praise_types : [];
    const types = new Set(values.map(value => value === 'children' ? 'ccm' : value));
    const result = ['hymn', 'ccm'].filter(value => types.has(value));
    return result.length ? result : [content.hymn_no || metadata.hymn_no ? 'hymn' : 'ccm'];
  }
  function hasAudio(version) {
    const audio = version?.audio_set;
    return !!audio && /^https?:\/\//.test(audio.audioUrl || '')
      && Number.isFinite(audio.duration) && audio.duration > 0 && !!audio.audioFingerprint;
  }
  function recordForWrite(record) {
    if (record.searchOnly) fail('FULL_SONG_REQUIRED');
    const next = copy(record);
    next.content.praise_types = praiseTypes(next.content, next.metadata);
    delete next.metadata.praise_types;
    return next;
  }
  function fromLegacySong(song, version, id) {
    if (!code(id) || !song?.id || !version?.id) fail('INVALID_SINGLE_SONG_MAPPING');
    if (song._searchOnly) fail('FULL_SONG_REQUIRED');
    const metadata = copy(song), content = copy(version);
    delete metadata.id; delete metadata.versions;
    content.praise_types = praiseTypes(content, metadata);
    delete metadata.praise_types;
    for (const key of ['_titleIndex','_singleSongRecord','_singleSongRevision','same_song_ids','related_song_ids']) delete metadata[key];
    for (const key of ['_singleSongRecord','_legacyTimingKey','_legacyVersionId']) delete content[key];
    for (const key of ['id', 'canonical_song_id', 'source_song_id']) delete content[key];
    return { id, metadata, content, legacy: { songId: song.id, versionId: version.id,
      canonicalId: version.canonical_song_id || null,
      timingKey: JSON.stringify([String(song.id), String(version.id)]) } };
  }
  // Read-only display groups. Identity, saves and worship references remain record-owned.
  function isSelectableSong(song, lookup) {
    const id = song?.metadata?.retiredInto;
    if (!song?._singleSongRecord || typeof id !== 'string' || id === song.id) return true;
    const target = lookup(id);
    return !(target?._singleSongRecord && !target.metadata?.retiredInto && (song.same_song_ids || []).includes(id));
  }
  function groupSongs(songs) {
    const byId = new Map(songs.map(song => [song.id, song])), edges = new Map();
    for (const song of songs) {
      if (!edges.has(song.id)) edges.set(song.id, new Set());
      if (!song._singleSongRecord) continue;
      for (const id of song.same_song_ids || []) {
        if (!byId.get(id)?._singleSongRecord || id === song.id) continue;
        if (!edges.has(id)) edges.set(id, new Set());
        edges.get(song.id).add(id); edges.get(id).add(song.id);
      }
    }
    const seen = new Set(), groups = [];
    for (const song of songs) {
      if (seen.has(song.id)) continue;
      const queue = [song.id], members = [];
      while (queue.length) {
        const id = queue.shift(); if (seen.has(id)) continue;
        seen.add(id); members.push(byId.get(id));
        for (const peer of edges.get(id) || []) if (!seen.has(peer)) queue.push(peer);
      }
      members.sort((a,b) => Number(/^SONG-HYMN-N/.test(b.id)) - Number(/^SONG-HYMN-N/.test(a.id)) || a.id.localeCompare(b.id));
      groups.push({id: members[0].id, representative: members[0], members});
    }
    return groups;
  }
  // Only network-decoded search rows are JSON trees. Avoid one structuredClone
  // per song on startup; edited records and disk snapshots use the normal path.
  const networkSearchRows = new WeakSet();
  function detachSearchRow(value, depth = 0) {
    if (value === null || typeof value !== 'object') return value;
    if (depth >= 12) return copy(value);
    if (Array.isArray(value)) return value.map(item => detachSearchRow(item,depth+1));
    const result = {...value};
    for (const key of Object.keys(result)) {
      if (result[key] !== null && typeof result[key] === 'object') result[key] = detachSearchRow(result[key],depth+1);
    }
    return result;
  }
  function createCatalog(records) {
    return indexPrivateRows(Array.from(records, row=>copy(row)));
  }
  // Only this closure can share private rows. Public getters still detach all data.
  function indexPrivateRows(records) {
    const byId = new Map(), versions = new Map(), songs = new Map(), aliases = new Map();
    function add(map, id, record) {
      if (!id) return;
      if (!map.has(id)) map.set(id, new Set());
      map.get(id).add(record.id);
    }
    for (const input of records) {
      if (!code(input.id) || byId.has(input.id) || !input.content || !input.metadata) fail('INVALID_SINGLE_SONG_RECORD');
      const r = input; byId.set(r.id, r);
      add(versions, r.legacy?.versionId, r);
      add(songs, r.legacy?.songId, r); add(songs, r.legacy?.canonicalId, r);
    }
    for (const record of byId.values()) {
      if (record.previousIds !== undefined && !Array.isArray(record.previousIds)) fail('INVALID_SONG_ID_ALIASES');
      for (const alias of record.previousIds || []) {
        if (!code(alias) || byId.has(alias) || aliases.has(alias)) fail('INVALID_SONG_ID_ALIASES');
        aliases.set(alias, record.id);
      }
    }
    const canonical = id => aliases.get(id) || id;
    function unique(ids) {
      if (!ids?.size) fail('SONG_REFERENCE_MISSING');
      if (ids.size !== 1) fail('SONG_REFERENCE_AMBIGUOUS');
      return [...ids][0];
    }
    function resolve(songId, versionId = null) {
      if (!songId && !versionId) return null;
      songId = canonical(songId); versionId = canonical(versionId);
      if (code(songId)) {
        if (!byId.has(songId)) fail('SONG_REFERENCE_MISSING');
        if (versionId && versionId !== songId && unique(versions.get(versionId)) !== songId) fail('SONG_REFERENCE_MISMATCH');
        return songId;
      }
      if (versionId) {
        const id = byId.has(versionId) ? versionId : unique(versions.get(versionId));
        if (songId && !songs.get(songId)?.has(id)) fail('SONG_REFERENCE_MISMATCH');
        return id;
      }
      return unique(songs.get(songId));
    }
    function get(id) {
      id = canonical(id);
      if (!byId.has(id)) fail('SONG_REFERENCE_MISSING');
      const row = byId.get(id);
      return networkSearchRows.has(row) ? detachSearchRow(row) : copy(row);
    }
    function appSong(id) {
      // get() already detached the entire graph, including both relation lists.
      const r = get(id);
      const types = praiseTypes(r.content, r.metadata);
      id = r.id;
      return { ...r.metadata, ...(r.searchOnly ? {_searchOnly:true,...(r.titleIndex ? {_titleIndex:r.titleIndex} : {})} : {}), praise_types: types, id, _singleSongRecord: true, _singleSongRevision: r.revision,
        same_song_ids: r.relations?.same_song || [],
        related_song_ids: r.relations?.related || r.metadata.related_song_ids || [],
        versions: [{ ...r.content, praise_types: types.slice(), id, _singleSongRecord: true, _legacyTimingKey: r.legacy?.timingKey || null, _legacyVersionId: r.legacy?.versionId || null }] };
    }
    function singleItem(input) {
      const item = copy(input);
      if (item.praise_record_id && (item.song_id || item.version_id || item.song_version_id)) fail('SONG_REFERENCE_MISMATCH');
      const id = resolve(item.praise_record_id || item.song_id, item.version_id || item.song_version_id);
      item.song_id = id;
      delete item.version_id; delete item.song_version_id; delete item.praise_record_id;
      return item;
    }
    // Existing atomic backend compatibility ONLY: never send a short code to a UUID FK.
    function legacyElement(input) {
      const item = copy(input);
      if (!item.song_id) return item;
      const r = get(resolve(item.song_id, item.version_id || item.song_version_id));
      if (!r.legacy?.songId || !r.legacy?.versionId) fail('SINGLE_SONG_BACKEND_REQUIRED');
      item.song_id = r.legacy.songId; item.song_version_id = r.legacy.versionId;
      delete item.version_id;
      return item;
    }
    function nativeElement(input) {
      const item = copy(input), id = resolve(item.song_id, item.version_id || item.song_version_id);
      item.praise_record_id = id; item.song_id = null; item.song_version_id = null;
      delete item.version_id; return item;
    }
    function sourceFields(input) {
      const fields = copy(input);
      if (!fields.songId && !fields.versionId) return fields;
      fields.songId = resolve(fields.songId, fields.versionId);
      delete fields.versionId;
      return fields;
    }
    function withRecords(rows, deleted = []) {
      const next = new Map(byId);
      for (const id of deleted) next.delete(id);
      for (const row of rows) {
        const old = next.get(row.id);
        if (!Number.isSafeInteger(row.revision) || row.revision < 0) fail('SONG_REVISION_MISSING');
        if (old && (row.revision < old.revision ||
            (row.revision === old.revision && row.searchOnly && !old.searchOnly))) continue;
        for (const alias of row.previousIds || []) next.delete(alias);
        next.set(row.id, copy(row));
      }
      return indexPrivateRows(next.values());
    }
    // Compare canonical IDs only. A renamed ID must still rebuild the alias index.
    const keepDetail = row => {
      const full = byId.get(row.id);
      return row.searchOnly && full && !full.searchOnly && full.revision === row.revision ? copy(full) : row;
    };
    const matchesRecord = row => {
      const current = byId.get(row.id);
      return Number.isSafeInteger(row.revision) && current?.revision === row.revision
        && JSON.stringify(current) === JSON.stringify(row);
    };
    return Object.freeze({ get, resolve, appSong, singleItem, legacyElement, nativeElement, sourceFields, matchesRecord, keepDetail, withRecords,
      sameRevision: row => Number.isSafeInteger(row.revision) && byId.get(row.id)?.revision === row.revision,
      displayCount: () => {
        const rows = [...byId.values()].map(r => ({id:r.id, _singleSongRecord:true,
          metadata:r.metadata.metadata || {}, same_song_ids:r.relations?.same_song || []}));
        const lookup = new Map(rows.map(row => [row.id,row]));
        return groupSongs(rows.filter(row => isSelectableSong(row,id=>lookup.get(id)))).length;
      },
      ids: () => [...byId.keys()] });
  }
  // Transport must supply a single-record CAS transaction; no direct-table fallback.
  function createRepository(transport) {
    if (typeof transport?.read !== 'function' || typeof transport?.commit !== 'function') fail('SINGLE_SONG_TRANSPORT_REQUIRED');
    const pending = new Map(), mutations = new Map();
    async function read(ids) {
      const rows = await transport.read([...new Set(ids)]);
      const catalog = createCatalog(rows);
      for (const id of ids) catalog.get(id);
      if (rows.some(r => !Number.isSafeInteger(r.revision) || r.revision < 0)) fail('SONG_REVISION_MISSING');
      return copy(rows);
    }
    async function save(record) {
      record = recordForWrite(record);
      createCatalog([record]);
      if (!Number.isSafeInteger(record.revision) || record.revision < 0) fail('SONG_REVISION_MISSING');
      const frozen = copy(record), signature = JSON.stringify(frozen);
      let job = pending.get(record.id);
      if (job && job.signature !== signature) fail('SONG_SAVE_OUTCOME_UNKNOWN');
      if (!job) {
        job = {signature, request: {requestId: root.crypto.randomUUID(), expectedRevision: record.revision, record:frozen}, promise:null};
        pending.set(record.id, job);
      }
      if (job.promise) return job.promise;
      job.promise = (async () => {
        const saved = await transport.commit(copy(job.request));
        if (saved?.id !== record.id || saved?.revision !== record.revision + 1) fail('SONG_COMMIT_ACK_INVALID');
        createCatalog([saved]); pending.delete(record.id); return copy(saved);
      })();
      try { return await job.promise; }
      catch (error) {
        job.promise = null;
        if (/SINGLE_SONG_CONFLICT|SINGLE_SONG_REQUEST_REUSED|INVALID_SINGLE_SONG/.test(error.message)) pending.delete(record.id);
        throw error;
      }
    }
    async function mutate(operation, input, scope = input.id || 'create') {
      if (typeof transport.mutate !== 'function') fail('SINGLE_SONG_LIFECYCLE_REQUIRED');
      const frozen = copy(input);
      if (operation === 'create') {
        frozen.content ||= {}; frozen.metadata ||= {};
        frozen.content.praise_types = praiseTypes(frozen.content, frozen.metadata);
        delete frozen.metadata.praise_types;
        if (['kid', 'chi'].includes(frozen.prefix)) frozen.prefix = 'ccm';
      }
      const signature = JSON.stringify({operation,input:frozen});
      let job = mutations.get(scope);
      if (job && job.signature !== signature) fail('SONG_MUTATION_OUTCOME_UNKNOWN');
      if (!job) {
        job = {signature,request:{...frozen,operation,protocolVersion:1,requestId:root.crypto.randomUUID()},promise:null};
        mutations.set(scope,job);
      }
      if (job.promise) return job.promise;
      job.promise = (async()=>{
        const result = await transport.mutate(copy(job.request));
        if (!Array.isArray(result?.records) || !Array.isArray(result?.deleted)
          || result.records.some(r=>!Number.isSafeInteger(r.revision)||r.revision<1)
          || result.deleted.some(id=>!code(id))) fail('SONG_MUTATION_ACK_INVALID');
        createCatalog(result.records);
        if (operation==='create' && !result.records.some(r=>r.id===result.id)) fail('SONG_MUTATION_ACK_INVALID');
        if (operation==='delete' && !result.deleted.includes(input.id)) fail('SONG_MUTATION_ACK_INVALID');
        mutations.delete(scope);return copy(result);
      })();
      try { return await job.promise; }
      catch(error) {
        job.promise=null;
        if (/SINGLE_SONG_(?:CONFLICT|GRAPH_CONFLICT|REQUEST_REUSED|MISSING|NOT_EMPTY|IN_USE|CREATED_THEN_REMOVED|SUFFIX_EXHAUSTED)|INVALID_SINGLE_SONG/.test(error.message)) mutations.delete(scope);
        throw error;
      }
    }
    return Object.freeze({read,save,mutate,pendingMutation:scope => mutations.has(scope) ? copy(mutations.get(scope).request) : null,pendingRecord:id => pending.has(id) ? copy(pending.get(id).request.record) : null});
  }
  function createRpcRepository(client) {
    async function rpc(name, args) {
      const response = await client.rpc(name, args);
      if (response.error) {
        if (/praise_classification_single_owner/.test(response.error.message || '')) throw new Error('찬양 분류 방식이 바뀌었습니다. 입력을 보존한 뒤 앱을 새로 열어 주세요.');
        throw new Error(response.error.message || 'SINGLE_SONG_RPC_FAILED');
      }
      return response.data;
    }
    return createRepository({
      read: ids => rpc('get_single_praise_records_v1', {ids}),
      commit: req => rpc('save_single_praise_record_v1', {req}),
      mutate: req => rpc('mutate_single_praise_v1', {req}),
    });
  }
  // A cached snapshot is usable only after a fresh server manifest confirms it.
  const fullReads = new WeakMap(), fullSnapshots = new WeakMap();
  const searchReads = new WeakMap(), searchSnapshots = new WeakMap();
  const searchScope = scope => 'praise-search-v1:'+scope;
  // Only the public bootstrap may consume this detached, single-use result.
  const startingCatalogs = new WeakMap();
  function primeCatalog(client) {
    if (!client?.rpc || startingCatalogs.has(client)) return;
    const entry = {completed:null};
    entry.request = loadActivation(client,{persistent:true,cacheScope:'public',searchOnly:true,catalogOnly:true})
      .finally(() => { entry.completed = Date.now(); });
    entry.request.catch(() => {}); // Storage may fail before the consumer starts.
    startingCatalogs.set(client,entry);
  }
  // Share validation only within one activation. Never expose the private rows.
  const validatedCatalogs = new WeakMap();
  async function loadActivation(client, {persistent = false, cacheScope = '', searchOnly = false, catalogOnly = false} = {}) {
    if (persistent && cacheScope === 'public' && searchOnly && catalogOnly) {
      const early = startingCatalogs.get(client);
      startingCatalogs.delete(client);
      if (early && (early.completed === null || Date.now()-early.completed < 1000)) return early.request;
    }
    const activationReads = searchOnly ? searchReads : fullReads;
    const activationSnapshots = searchOnly ? searchSnapshots : fullSnapshots;
    if (!activationReads.has(client)) {
      const pending = readActivation(client, activationSnapshots.get(client), persistent === true, cacheScope, searchOnly).then(prepared => {
        if (prepared.phase === 'native') activationSnapshots.set(client, {
          // Prepared rows are private to this loader. Only detached copies leave it.
          status: copy(prepared.status), records: prepared.records,
        });
        else activationSnapshots.delete(client);
        if (persistent === true) {
          if (prepared.phase === 'native' && !prepared.fromReadCache) void root.MindexCatalogCache?.write(client,prepared,{defer:catalogOnly && searchOnly,scope:prepared.records.some(row=>row.searchOnly) ? searchScope(cacheScope) : cacheScope});
          else if (prepared.phase !== 'native') void root.MindexCatalogCache?.remove(client,{scope:cacheScope});
        }
        return prepared;
      }).catch(error => {
        activationSnapshots.delete(client);
        if (persistent === true) void root.MindexCatalogCache?.remove(client,{scope:cacheScope});
        throw error;
      });
      activationReads.set(client, pending);
    }
    const pending = activationReads.get(client);
    try {
      const prepared = await pending;
      // Bootstrap needs a lookup, never the mutable transport rows. Keep the
      // verified snapshot private; get/appSong detach each editable result.
      if (catalogOnly && prepared.phase === 'native') {
        return {phase:prepared.phase, status:copy(prepared.status),
          catalog:validatedCatalogs.get(prepared) ?? indexPrivateRows(prepared.records), repository:createRpcRepository(client)};
      }
      // Concurrent consumers must never share mutable records or a repository.
      return {...prepared, records: copy(prepared.records),
        ...(prepared.status ? {status: copy(prepared.status), repository: createRpcRepository(client)} : {})};
    } finally { if (activationReads.get(client) === pending) activationReads.delete(client); }
  }
  class CatalogUnavailable extends Error {
    constructor() { super('찬양 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'); }
  }
  async function catalogRequest(client, name, args) {
    try { return await client.rpc(name,args); }
    catch (error) {
      if (error?.name === 'AbortError' || error instanceof TypeError) throw new CatalogUnavailable();
      throw error;
    }
  }
  // Read-only bootstrap. A missing rollout RPC is the only legacy fallback.
  async function readActivation(client, cached, persistent, cacheScope = '', searchOnly = false) {
    let statusResponse, bootIndex;
    // Overlap discovery with the status RPC. A slow/unsupported database
    // listing must never hold up normal reads or count as an empty cache.
    let cold = false;
    const probe = !cached && persistent && searchOnly && cacheScope === 'public' &&
      typeof root.MindexCatalogCache?.isCold === 'function'
      ? Promise.resolve().then(() => root.MindexCatalogCache.isCold())
          .then(empty => { cold = empty === true; return cold; }, () => false)
      : null;
    if (probe && root.MINDEX_LOCAL_CATALOG_BOOT === true
        && ['127.0.0.1','localhost','[::1]'].includes(root.location?.hostname)
        && await probe) {
      const boot = await catalogRequest(client,'get_praise_catalog_boot_v1',{});
      if (!boot.error) {
        statusResponse = {data:boot.data?.status};
        bootIndex = boot.data?.index;
      } else if (boot.error.code !== 'PGRST202') throw new CatalogUnavailable();
    }
    statusResponse ||= await client.rpc('get_praise_storage_status_v1');
    if (statusResponse.error) {
      if (statusResponse.error.code === 'PGRST202' && /get_praise_storage_status_v1/.test(statusResponse.error.message || '')) return {phase:'legacy',records:[]};
      fail('PRAISE_STORAGE_STATUS_UNAVAILABLE');
    }
    const status = statusResponse.data;
    if (status?.protocol !== 1 || !['legacy','maintenance','native'].includes(status.phase)) fail('PRAISE_STORAGE_PROTOCOL_UNSUPPORTED');
    if (status.idFormat && status.idFormat !== '4-4-4-4') fail('PRAISE_STORAGE_ID_FORMAT_UNSUPPORTED');
    if (status.phase === 'legacy') return {phase:'legacy',records:[]};
    if (status.phase === 'maintenance') fail('찬양 저장소 전환 중입니다. 잠시 후 다시 열어 주세요.');
    if (!Number.isSafeInteger(status.recordCount) || status.recordCount < 1 || typeof status.epoch !== 'string' || typeof status.manifest !== 'string') fail('INVALID_CATALOG_MANIFEST');
    if (cached && cached.status.epoch === status.epoch && cached.status.manifest === status.manifest
      && cached.status.recordCount === status.recordCount) {
      return {phase:'native', records:cached.records, status,fromReadCache:true};
    }
    const lightweight = searchOnly && status.catalogIndex === 1 && status.recordCount > 400;
    let previous = cached?.status.epoch === status.epoch ? cached : null;
    if (!previous && !bootIndex && !cold && persistent && root.MindexCatalogCache) {
      let snapshot, diskScope = cacheScope;
      try {
        if (lightweight) snapshot = await root.MindexCatalogCache.read(client,status,{allowPrevious:true,scope:searchScope(cacheScope)});
        if (snapshot) diskScope = searchScope(cacheScope);
        snapshot ||= await root.MindexCatalogCache.read(client,status,{allowPrevious:status.catalogIndex === 1,scope:cacheScope});
      }
      catch { /* Disk failure falls back to a server read. */ }
      if (snapshot) {
        try {
          const saved = snapshot.status;
          if (saved?.protocol !== 1 || saved.phase !== 'native' || saved.idFormat !== status.idFormat
            || saved.epoch !== status.epoch || !Array.isArray(snapshot.records)
            || snapshot.records.length !== saved.recordCount
            || snapshot.records.some((r,i) => !code(r.id) || (i && r.id <= snapshot.records[i-1].id))) fail('INVALID_CATALOG_MANIFEST');
          indexPrivateRows(snapshot.records);
          if (saved.manifest === status.manifest && saved.recordCount === status.recordCount) {
            return {phase:'native',records:snapshot.records,status,fromReadCache:true};
          }
          previous = snapshot;
        } catch { void root.MindexCatalogCache.remove(client,{scope:diskScope}); }
      }
    }
    let records, catalog;
    if (status.catalogIndex === 1) {
      try {
        if (!bootIndex && lightweight && cacheScope === 'public' && root.location?.origin === 'https://min-dex.github.io') {
          bootIndex = await verifiedPublicIndex(client,status);
        }
        const indexed = await readIndexedCatalog(client, status, previous, lightweight, bootIndex);
        catalog = indexPrivateRows(indexed);
        records = indexed;
      } catch (error) {
        // A busy/unavailable server must not be retried via the much larger range API.
        if (error instanceof CatalogUnavailable) throw error;
      }
    }
    if (!records) {
      records = status.recordCount <= 400 ? await readCatalogRange(client, status, null, null)
        : await readParallelCatalog(client, status);
      catalog = indexPrivateRows(records);
    }
    if (records.length !== status.recordCount || records.some((r,i) => i && r.id <= records[i-1].id)) fail('INVALID_CATALOG_PAGE');
    const final = await client.rpc('get_praise_storage_status_v1');
    if (final.error || final.data?.phase !== 'native' || final.data.epoch !== status.epoch || final.data.manifest !== status.manifest || final.data.recordCount !== records.length) fail('PRAISE_STORAGE_CHANGED');
    const prepared = {phase:'native',records,status,repository:createRpcRepository(client)};
    validatedCatalogs.set(prepared,catalog);
    return prepared;
  }
  // Compact search parts carry stable slide identity and searchable lyrics.
  // Never promote the projection itself to editable content.
  function expandBriefRow(row) {
    if (!Array.isArray(row) || ![9,10].includes(row.length)) fail('INVALID_SEARCH_CATALOG');
    const [id,revision,m,legacy,relations,previousIds,v,audio,parts] = row;
    if (!Array.isArray(m) || m.length !== 8 || !Array.isArray(v) || v.length !== 8
        || !Array.isArray(parts) || !Array.isArray(previousIds)) fail('INVALID_SEARCH_CATALOG');
    const metadata = {title:m[0],subtitle:m[1],original_title:m[2],hymn_no:m[3],
      scripture:m[4],praise_types:m[5],metadata:m[6],related_song_ids:m[7]};
    const content = {name:v[0],curated_version_name:v[1],version_label:v[2],raw_section_name:v[3],
      output_title:v[4],hymn_no:v[5],praise_types:v[6],metadata:v[7]};
    const forms = parts.map((part,sort_order) => {
      if (!Array.isArray(part) || part.length !== 7) fail('INVALID_SEARCH_CATALOG');
      const [id,part_type,part_number,part_variant,label,lyrics,review_status] = part;
      return {id,part_type,part_number,part_variant,label,lyrics,review_status,sort_order};
    });
    if (audio != null && (typeof audio !== 'object' || Array.isArray(audio))) fail('INVALID_SEARCH_CATALOG');
    content.forms = forms;
    if (audio) { content.audio_set = audio; content._briefAudio = true; }
    const record = {id,revision,searchOnly:true,metadata,legacy,relations,previousIds,content};
    if (row[9]) record.titleIndex = row[9];
    return record;
  }
  // The six columns preserve the original JSON fields and part order.
  // The caller still checks every ID, revision and the final manifest.
  function expandSearchColumns(data, count) {
    // Unusual legacy rows (e.g. a missing lyric) keep their exact shape.
    if (Array.isArray(data?.rows)) return data.rows;
    if (!Array.isArray(data) || data.length !== 6 ||
        !data.every(column => Array.isArray(column) && column.length === count)) fail('INVALID_SEARCH_CATALOG');
    const [rows,metadata,contents,parts,ids,lyrics] = data;
    const object = value => value && typeof value === 'object' && !Array.isArray(value);
    return rows.map((row,i) => {
      if (!object(row) || !object(metadata[i]) || !object(contents[i]) ||
          !Array.isArray(parts[i]) || !Array.isArray(ids[i]) || !Array.isArray(lyrics[i]) ||
          parts[i].length !== ids[i].length || parts[i].length !== lyrics[i].length) fail('INVALID_SEARCH_CATALOG');
      const forms = parts[i].map((part,j) => {
        if (!object(part) || typeof ids[i][j] !== 'string' || typeof lyrics[i][j] !== 'string') fail('INVALID_SEARCH_CATALOG');
        return {...part,id:ids[i][j],lyrics:lyrics[i][j]};
      });
      return {...row,metadata:metadata[i],content:{...contents[i],forms}};
    });
  }
  // Only this verified, immutable list of public ID/revision pairs is mirrored.
  // A different upstream manifest discards the anonymous prefetch.
  async function verifiedPublicIndex(client,status) {
    if (client.supabaseUrl !== 'https://tdulobbnppmpiqqxbvqy.supabase.co' ||
        status.epoch !== '3' || status.manifest !== '12f09b83affc0a1d08748a82e364630e' ||
        status.recordCount !== 1906 || !root.crypto?.subtle) return;
    const digest = 'c309bb6ffae7208f1f13c7cd6c85f7f86ea2c56c8d495938f919d28170996bb6';
    const early = root.mindexPublicIndexBytes;
    if (!early) return;
    let timer;
    try {
      const bytes = await Promise.race([early,new Promise(resolve=>{
        timer = root.setTimeout(()=>resolve(null),250);
      })]);
      if (!bytes) return;
      const hash = await root.crypto.subtle.digest('SHA-256',bytes);
      if (Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('') !== digest) return;
      return {epoch:status.epoch,manifest:status.manifest,entries:JSON.parse(new TextDecoder().decode(bytes))};
    } catch { return; }
    finally { root.clearTimeout(timer); }
  }
  async function readIndexedCatalog(client, status, previous, lightweight, bootIndex) {
    const result = bootIndex ? {data:bootIndex} : await catalogRequest(client,'get_praise_catalog_index_v1', {
      expected_epoch:status.epoch, expected_manifest:status.manifest,
    });
    if (result.error && [0,401,403,429,500,502,503,504].includes(result.status)
        && result.error.code !== 'PGRST202') throw new CatalogUnavailable();
    const index = result.data;
    if (result.error || index?.epoch !== status.epoch || index.manifest !== status.manifest
      || !Array.isArray(index.entries) || index.entries.length !== status.recordCount) fail('INVALID_CATALOG_INDEX');
    const revisions = new Map();
    let last = null;
    for (const entry of index.entries) {
      if (!Array.isArray(entry) || entry.length !== 2) fail('INVALID_CATALOG_INDEX');
      const [id, revision] = entry;
      if (typeof id !== 'string' || !code(id) || (last !== null && id <= last)
        || !Number.isSafeInteger(revision) || revision < 0) fail('INVALID_CATALOG_INDEX');
      revisions.set(id, revision);
      last = id;
    }
    const rows = new Map();
    for (const row of previous?.records || []) {
      if (revisions.get(row.id) === row.revision && revisions.has(row.id)) rows.set(row.id,row);
    }
    let columns = lightweight && index.searchColumns === 1;
    let brief = lightweight && index.brief === 1;
    const missing = [...revisions.keys()].filter(id => !rows.has(id));
    // Only the first lightweight read can use extra lanes. Return their
    // unfinished IDs to the queue before retrying at a reduced limit.
    const lanes = lightweight && !previous ? 5 : 3, deferred = [];
    let batchSize = 200, limited = false, stopped = false;
    const retry = [];
    async function readBatch(ids, extra = false, repeated = false) {
      if (stopped) return;
      const args = {ids,expected_epoch:status.epoch};
      let response;
      if (lightweight) {
        const started = Date.now();
        if (brief) {
          response = await catalogRequest(client,'get_praise_catalog_brief_v1',root.MINDEX_BACKEND==='d1'?{...args,title_index:1}:args);
          if (response.error?.code === 'PGRST202') {
            brief = false;
            response = null;
          } else if (!response.error && Array.isArray(response.data)) {
            response = {...response,data:response.data.map(expandBriefRow)};
          }
        }
        if (!response && columns) {
          response = await catalogRequest(client,'get_praise_catalog_columns_v1',args);
          if (response.error?.code === 'PGRST202') {
            columns = false;
            response = null;
          } else if (!response.error) {
            response = {...response,data:expandSearchColumns(response.data,ids.length)};
          }
        }
        response ||= await catalogRequest(client,'get_praise_catalog_search_v1', args);
        // Keep at most three workers refilling the queue on a slow connection.
        if (Date.now() - started >= 250) limited = true;
        if (response.error?.code === 'PGRST202') {
          lightweight = false;
          response = null;
        } else if (!response.error && (!Array.isArray(response.data) || response.data.some(row =>
          row?.searchOnly !== true || !Array.isArray(row.content?.forms)))) fail('INVALID_SEARCH_CATALOG');
      }
      if (stopped) return;
      if (extra && !response) { deferred.push(...ids); return; }
      response ||= await catalogRequest(client,'get_praise_catalog_records_v1', args);
      if (response.error?.code === '57014' && ids.length > 25) {
        // A cancellation is a signal for the other workers as well.
        batchSize = Math.min(batchSize, ids.length > 50 ? 50 : 25);
        if (extra) { deferred.push(...ids); return; }
        for (let offset = 0; offset < ids.length;) {
          const size = batchSize;
          await readBatch(ids.slice(offset,offset+size), false, repeated);
          offset += size;
        }
        return;
      }
      if (response.error) {
        if ([0,401,403,429].includes(response.status) || response.error.code === '57014') throw new CatalogUnavailable();
        if ([500,502,503,504].includes(response.status)) {
          if (repeated) throw new CatalogUnavailable();
          limited = true;
          if (retry.length >= 2) throw new CatalogUnavailable();
          retry.push(ids);
          return;
        }
      }
      const fetched = response.data;
      if (response.error || !Array.isArray(fetched) || fetched.length !== ids.length
        || fetched.some((row,i) => row?.id !== ids[i] || row.revision !== revisions.get(ids[i]))) fail('PRAISE_STORAGE_CHANGED');
      for (const row of fetched) {
        if (row.searchOnly === true) networkSearchRows.add(row);
        rows.set(row.id,row);
      }
    }
    let next = 0;
    async function worker(_, lane) {
      try {
        while (!stopped && next < missing.length) {
          const extra = lane >= 3;
          if (extra && (!lightweight || limited || batchSize < 200)) return;
          const start = next;
          // Divide the cold or slow tail across remaining requests without adding a round trip.
          const left = missing.length - start;
          const size = (limited || lanes > 3) && lightweight && batchSize === 200 && left <= 600
            ? Math.ceil(left / Math.ceil(left / batchSize)) : batchSize;
          next = Math.min(start + size, missing.length);
          await readBatch(missing.slice(start,next), extra);
        }
      } catch (error) { stopped = true; throw error; }
    }
    async function drain(limit) {
      const count = Math.min(limit,Math.ceil((missing.length-next)/batchSize));
      // Let one cold request establish CORS permission before ramping up.
      const lead = count > 3 ? new Promise(resolve => setTimeout(resolve,25)) : null;
      const workers = Array.from({length:Math.min(3,count)},(_,lane) =>
        lead && lane ? lead.then(() => worker(null,lane)) : worker(null,lane));
      if (lead) {
        const pause = lead.then(() => new Promise(resolve => setTimeout(resolve,35)));
        for (let lane=3;lane<count;lane++) workers.push(pause.then(() => worker(null,lane)));
      }
      const results = await Promise.allSettled(workers);
      const blocked = results.find(result => result.reason instanceof CatalogUnavailable);
      if (blocked) throw blocked.reason;
      for (const result of results) if (result.status === 'rejected') throw result.reason;
    }
    await drain(lanes);
    if (deferred.length) {
      missing.push(...deferred);
      await drain(3);
    }
    if (retry.length) {
      // One delayed, sequential retry of failed IDs only. Do not amplify an outage.
      if (!rows.size) throw new CatalogUnavailable();
      await new Promise(resolve => setTimeout(resolve, 200));
      for (const ids of retry) {
        for (let offset = 0; offset < ids.length;) {
          const size = batchSize;
          await readBatch(ids.slice(offset,offset+size), false, true);
          offset += size;
        }
      }
    }
    return [...revisions.keys()].map(id => rows.get(id));
  }
  async function readParallelCatalog(client, status) {
    const bounds = [null, 'SONG-HYMN-N', 'SONG-HYMN-T', null];
    // Drain every worker on failure before allowing a retry/new activation.
    const results = await Promise.allSettled(bounds.slice(0,3).map((from,i) =>
      readCatalogRange(client, status, from, bounds[i+1])));
    for (const result of results) if (result.status === 'rejected') throw result.reason;
    return results.flatMap(result => result.value);
  }
  // Half-open lexical ranges cover every supported ID, including legacy IDs.
  // Boundaries are not valid IDs. Validate full pages before discarding overlap.
  async function readCatalogRange(client, status, from, to) {
    const records = []; let after = from, pageSize = 200;
    while (records.length < status.recordCount) {
      const response = await client.rpc('get_single_praise_catalog_page_v1', {after_id:after,page_size:pageSize,expected_epoch:status.epoch,expected_manifest:status.manifest});
      if (response.error?.code === '57014' && pageSize > 25) { pageSize = pageSize === 200 ? 100 : 25; continue; }
      if (response.error) fail('PRAISE_STORAGE_CHANGED');
      const page = response.data;
      if (page?.epoch !== status.epoch || page.manifest !== status.manifest || !Array.isArray(page.records) || page.records.length > pageSize) fail('INVALID_CATALOG_PAGE');
      let last = after;
      for (const r of page.records) {
        if (!code(r.id) || (last !== null && r.id <= last)) fail('INVALID_CATALOG_PAGE');
        last = r.id;
      }
      if ((page.after ?? null) !== (page.records.length ? last : null)) fail('INVALID_CATALOG_PAGE');
      for (const r of page.records) if (!to || r.id < to) records.push(r);
      if (records.length > status.recordCount) fail('INVALID_CATALOG_PAGE');
      if (page.records.length < pageSize || (to && last >= to)) break;
      after = last;
    }
    return records;
  }
  function parseMemo(value) {
    if (value && typeof value === 'object') return copy(value);
    if (!value) return {};
    try { return JSON.parse(value); } catch { return null; }
  }
  // Only named reference fields are rewritten. Lyrics, URLs, timing arrays and prose stay byte-identical.
  function rewriteStructured(value, catalog) {
    const pending = [];
    function visit(input, path) {
      if (Array.isArray(input)) return input.map((v, i) => visit(v, `${path}/${i}`));
      if (!input || typeof input !== 'object') return input;
      const out = copy(input);
      for (const [sk, vk] of [['song_id','song_version_id'], ['songId','versionId']]) {
        const alias = sk === 'song_id' ? 'version_id' : 'songVersionId';
        if (!out[sk] && !out[vk] && !out[alias]) continue;
        try {
          if (out[vk] && out[alias] && catalog.resolve(null, out[vk]) !== catalog.resolve(null, out[alias])) fail('SONG_REFERENCE_MISMATCH');
          out[sk] = catalog.resolve(out[sk], out[vk] || out[alias]);
          delete out[vk]; delete out[alias];
        } catch (e) { pending.push({path, reason:e.message}); }
      }
      for (const [k, v] of Object.entries(out)) if (v && typeof v === 'object') out[k] = visit(v, `${path}/${k}`);
      return out;
    }
    return {value:visit(value, ''), pending};
  }
  // A source block is an independent selection; never borrow another block's version.
  function rewriteSource(text, catalog) {
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = text.split(eol), pending = [], out = [];
    let block = [];
    function flush() {
      if (!block.length) return;
      const song = block.map((s,i)=>({i,m:s.match(/^-\s*곡 ID:\s*(\S+)\s*$/i)})).filter(x=>x.m);
      const version = block.map((s,i)=>({i,m:s.match(/^-\s*버전 ID:\s*(\S+)\s*$/i)})).filter(x=>x.m);
      if (song.length || version.length) {
        try {
          if (song.length>1 || version.length>1) fail('DUPLICATE_SOURCE_REFERENCE');
          const id=catalog.resolve(song[0]?.m[1],version[0]?.m[1]);
          const at=song[0]?.i ?? version[0].i;
          block=block.flatMap((s,i)=>i===at ? [`- 곡 ID: ${id}`] : version.some(x=>x.i===i) ? [] : [s]);
        } catch(e) {pending.push({line:out.length+1,reason:e.message});}
      }
      out.push(...block);block=[];
    }
    for (const line of lines) { if (/^\[/.test(line)) flush(); block.push(line); }
    flush(); return {text:out.join(eol),pending};
  }
  const api = Object.freeze({isId:code,praiseTypes,hasAudio,recordForWrite,isSelectableSong,groupSongs,fromLegacySong,createCatalog,createRepository,createRpcRepository,primeCatalog,loadActivation,rewriteStructured,rewriteSource,parseMemo});
  root.MindexSingleSong=api;
  if (typeof module!=='undefined' && module.exports) module.exports=api;
})(typeof globalThis!=='undefined' ? globalThis : this);
