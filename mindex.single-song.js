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
    const next = copy(record);
    next.content.praise_types = praiseTypes(next.content, next.metadata);
    delete next.metadata.praise_types;
    return next;
  }
  function fromLegacySong(song, version, id) {
    if (!code(id) || !song?.id || !version?.id) fail('INVALID_SINGLE_SONG_MAPPING');
    const metadata = copy(song), content = copy(version);
    delete metadata.id; delete metadata.versions;
    content.praise_types = praiseTypes(content, metadata);
    delete metadata.praise_types;
    for (const key of ['_singleSongRecord','_singleSongRevision','same_song_ids','related_song_ids']) delete metadata[key];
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
  function createCatalog(records) {
    const byId = new Map(), versions = new Map(), songs = new Map(), aliases = new Map();
    function add(map, id, record) {
      if (!id) return;
      if (!map.has(id)) map.set(id, new Set());
      map.get(id).add(record.id);
    }
    for (const input of records) {
      if (!code(input.id) || byId.has(input.id) || !input.content || !input.metadata) fail('INVALID_SINGLE_SONG_RECORD');
      const r = copy(input); byId.set(r.id, r);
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
      return copy(byId.get(id));
    }
    function appSong(id) {
      const r = get(id);
      id = r.id;
      return { ...r.metadata, praise_types: praiseTypes(r.content, r.metadata), id, _singleSongRecord: true, _singleSongRevision: r.revision,
        same_song_ids: copy(r.relations?.same_song || []),
        related_song_ids: copy(r.relations?.related || r.metadata.related_song_ids || []),
        versions: [{ ...r.content, praise_types: praiseTypes(r.content, r.metadata), id, _singleSongRecord: true, _legacyTimingKey: r.legacy?.timingKey || null, _legacyVersionId: r.legacy?.versionId || null }] };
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
    // Compare canonical IDs only. A renamed ID must still rebuild the alias index.
    const matchesRecord = row => {
      const current = byId.get(row.id);
      return Number.isSafeInteger(row.revision) && current?.revision === row.revision
        && JSON.stringify(current) === JSON.stringify(row);
    };
    return Object.freeze({ get, resolve, appSong, singleItem, legacyElement, nativeElement, sourceFields, matchesRecord,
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
  const activationSnapshots = new WeakMap(), activationReads = new WeakMap();
  async function loadActivation(client, {persistent = false, cacheScope = ''} = {}) {
    if (!activationReads.has(client)) {
      const pending = readActivation(client, activationSnapshots.get(client), persistent === true, cacheScope).then(prepared => {
        if (prepared.phase === 'native') activationSnapshots.set(client, {
          // Prepared rows are private to this loader. Only detached copies leave it.
          status: copy(prepared.status), records: prepared.records,
        });
        else activationSnapshots.delete(client);
        if (persistent === true) {
          if (prepared.phase === 'native' && !prepared.fromReadCache) void root.MindexCatalogCache?.write(client,prepared,{scope:cacheScope});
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
      // Concurrent consumers must never share mutable records or a repository.
      return {...prepared, records: copy(prepared.records),
        ...(prepared.status ? {status: copy(prepared.status), repository: createRpcRepository(client)} : {})};
    } finally { if (activationReads.get(client) === pending) activationReads.delete(client); }
  }
  // Read-only bootstrap. A missing rollout RPC is the only legacy fallback.
  async function readActivation(client, cached, persistent, cacheScope = '') {
    const statusResponse = await client.rpc('get_praise_storage_status_v1');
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
    let previous = cached?.status.epoch === status.epoch ? cached : null;
    if (!previous && persistent && root.MindexCatalogCache) {
      let snapshot;
      try { snapshot = await root.MindexCatalogCache.read(client, status, {allowPrevious:status.catalogIndex === 1,scope:cacheScope}); }
      catch { /* Disk failure falls back to a server read. */ }
      if (snapshot) {
        try {
          const saved = snapshot.status;
          if (saved?.protocol !== 1 || saved.phase !== 'native' || saved.idFormat !== status.idFormat
            || saved.epoch !== status.epoch || !Array.isArray(snapshot.records)
            || snapshot.records.length !== saved.recordCount
            || snapshot.records.some((r,i) => !code(r.id) || (i && r.id <= snapshot.records[i-1].id))) fail('INVALID_CATALOG_MANIFEST');
          createCatalog(snapshot.records);
          if (saved.manifest === status.manifest && saved.recordCount === status.recordCount) {
            return {phase:'native',records:snapshot.records,status,fromReadCache:true};
          }
          previous = snapshot;
        } catch { void root.MindexCatalogCache.remove(client,{scope:cacheScope}); }
      }
    }
    let records;
    if (status.catalogIndex === 1) {
      try {
        const indexed = await readIndexedCatalog(client, status, previous);
        createCatalog(indexed);
        records = indexed;
      } catch { /* Incomplete indexed reads never enter the visible catalog. */ }
    }
    if (!records) {
      records = status.recordCount <= 400 ? await readCatalogRange(client, status, null, null)
        : await readParallelCatalog(client, status);
      createCatalog(records);
    }
    if (records.length !== status.recordCount || records.some((r,i) => i && r.id <= records[i-1].id)) fail('INVALID_CATALOG_PAGE');
    const final = await client.rpc('get_praise_storage_status_v1');
    if (final.error || final.data?.phase !== 'native' || final.data.epoch !== status.epoch || final.data.manifest !== status.manifest || final.data.recordCount !== records.length) fail('PRAISE_STORAGE_CHANGED');
    return {phase:'native',records,status,repository:createRpcRepository(client)};
  }
  async function readIndexedCatalog(client, status, previous) {
    const result = await client.rpc('get_praise_catalog_index_v1', {
      expected_epoch:status.epoch, expected_manifest:status.manifest,
    });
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
    const missing = [...revisions.keys()].filter(id => !rows.has(id));
    let batchSize = 100;
    async function readBatch(ids) {
      const response = await client.rpc('get_praise_catalog_records_v1', {ids,expected_epoch:status.epoch});
      if (response.error?.code === '57014' && ids.length > 25) {
        // A cancellation is a signal for the other workers as well.
        batchSize = Math.min(batchSize, ids.length > 50 ? 50 : 25);
        for (let offset = 0; offset < ids.length;) {
          const size = batchSize;
          await readBatch(ids.slice(offset,offset+size));
          offset += size;
        }
        return;
      }
      const fetched = response.data;
      if (response.error || !Array.isArray(fetched) || fetched.length !== ids.length
        || fetched.some((row,i) => row?.id !== ids[i] || row.revision !== revisions.get(ids[i]))) fail('PRAISE_STORAGE_CHANGED');
      for (const row of fetched) rows.set(row.id,row);
    }
    let next = 0, stopped = false;
    async function worker() {
      try {
        while (!stopped && next < missing.length) {
          const start = next;
          next += batchSize;
          await readBatch(missing.slice(start,next));
        }
      } catch (error) { stopped = true; throw error; }
    }
    const results = await Promise.allSettled(Array.from({length:Math.min(3,Math.ceil(missing.length/batchSize))},worker));
    for (const result of results) if (result.status === 'rejected') throw result.reason;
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
  const api = Object.freeze({isId:code,praiseTypes,hasAudio,recordForWrite,isSelectableSong,groupSongs,fromLegacySong,createCatalog,createRepository,createRpcRepository,loadActivation,rewriteStructured,rewriteSource,parseMemo});
  root.MindexSingleSong=api;
  if (typeof module!=='undefined' && module.exports) module.exports=api;
})(typeof globalThis!=='undefined' ? globalThis : this);
