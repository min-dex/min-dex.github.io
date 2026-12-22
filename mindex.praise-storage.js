// Praise persistence and single-ID lifecycle controller.
// Loaded before app bootstrap; no I/O until called by the editor.

async function discardPraiseEditorChanges() {
  const song = getSelectedSong(), client = state.client, project = state.config.url;
  const repository = state.singleSongRepository;
  const versionId = getSelectedVersionId();
  const before = JSON.stringify({song, forms:state.forms});
  try {
    if (!song || !client || state.saving) return false;
    let fresh, nativeRecord;
    if (song._singleSongRecord) {
      if (!repository) throw new Error("SINGLE_SONG_REPOSITORY_REQUIRED");
      // A read cannot settle a request whose commit response was lost.
      if (praisePendingSaves.has(song) || repository.pendingRecord(song.id)) {
        showToast("이전 저장 결과를 먼저 확인해야 합니다. 다시 저장한 뒤 이동해 주세요.", "error");
        return false;
      }
      const rows = await repository.read([song.id]);
      if (rows.length !== 1 || rows[0].id !== song.id) throw new Error("PRAISE_SNAPSHOT_MISMATCH");
      nativeRecord = rows[0];
      fresh = globalThis.MindexSingleSong.createCatalog(rows).appSong(song.id);
    } else {
      const result = await client.rpc("get_praise_snapshot_v1", {sid:song.id});
      if (result.error) throw result.error;
      fresh = praiseSnapshotSong(result.data);
    }
    if (fresh.id !== song.id) throw new Error("PRAISE_SNAPSHOT_MISMATCH");
    if (project !== state.config.url || client !== state.client || getSelectedSong() !== song || versionId !== getSelectedVersionId()
        || state.module !== "praise" || state.saving
        || (nativeRecord && (repository !== state.singleSongRepository || praisePendingSaves.has(song) || repository.pendingRecord(song.id)))
        || before !== JSON.stringify({song, forms:state.forms})) {
      showToast("확인 중 입력이 바뀌어 이동하지 않았습니다. 입력은 유지됩니다.", "error");
      return false;
    }
    if (nativeRecord) {
      const catalog = state.singleSongCatalog;
      if (catalog.get(song.id).revision > nativeRecord.revision) throw new Error("SONG_READ_STALE");
      state.singleSongCatalog = catalog.withRecords([nativeRecord]);
    }
    state.songs = state.songs.map(item => item === song ? fresh : item);
    praisePendingSaves.delete(song);
    state.selectedVersionId = fresh.versions.some(item => item.id === versionId) ? versionId : getDefaultVersionId(fresh);
    state.forms = normalizeForms((getSelectedVersion()?.forms || []).map(form => withLocalId({...form, song_id:state.selectedVersionId})));
    state.dirty.song = state.dirty.forms = false;
    clearSearchCaches();
    captureCleanFingerprint("praise");
    updateSaveState();
    return true;
  } catch {
    showToast("최신 내용을 확인하지 못해 이동하지 않았습니다. 입력은 유지됩니다. 다시 시도해 주세요.", "error");
    return false;
  }
}

async function saveSongMeta(liveSong, receipt = {}) {
  if (liveSong?._singleSongRecord) {
    if (!state.singleSongRepository) throw new Error("SINGLE_SONG_REPOSITORY_REQUIRED");
    const record = state.singleSongCatalog.get(liveSong.id);
    if (record.searchOnly || liveSong._searchOnly) throw Error('곡 원본을 불러온 뒤 저장해 주세요.');
    const version = liveSong.versions?.[0];
    if (liveSong.versions?.length !== 1 || version?.id !== liveSong.id) throw new Error("SINGLE_SONG_IDENTITY_CHANGED");
    const repository = state.singleSongRepository;
    const pending = praisePendingSaves.get(liveSong);
    if (pending && pending.singleRepository !== repository) throw new Error("SINGLE_SONG_REPOSITORY_CHANGED");
    const before = pending?.before || structuredClone(liveSong), formsBefore = pending?.formsBefore || JSON.stringify(state.forms);
    const next = pending?.next || globalThis.MindexSingleSong.fromLegacySong(before, before.versions[0], liveSong.id);
    if (!pending) {
      // Commit corrected display text and its existing cues in the same CAS write.
      if (globalThis.MindexSongTiming && next.content.audio_set) {
        next.content.audio_set = MindexSongTiming.rebaseAudioSet(next.content);
      }
      next.legacy = record.legacy; next.provenance = record.provenance;
      if (record.previousIds) next.previousIds = structuredClone(record.previousIds);
      next.relations = record.relations; next.revision = before._singleSongRevision ?? record.revision;
      praisePendingSaves.set(liveSong, {singleRepository:repository,before,formsBefore,next});
    }
    let saved;
    try { saved = await repository.save(next); }
    catch (error) {
      if (/SINGLE_SONG_CONFLICT|SINGLE_SONG_REQUEST_REUSED|INVALID_SINGLE_SONG/.test(error.message)) praisePendingSaves.delete(liveSong);
      throw error;
    }
    praisePendingSaves.delete(liveSong);
    if (repository !== state.singleSongRepository) return false;
    state.singleSongCatalog = state.singleSongCatalog.withRecords([saved]);
    const savedSong = state.singleSongCatalog.appSong(saved.id);
    const unchanged = JSON.stringify(liveSong) === JSON.stringify(before) && JSON.stringify(state.forms) === formsBefore;
    const { mergeEditorDraft } = await import(`./mindex.draft-merge.mjs?v=${encodeURIComponent(window.MINDEX_RELEASE || "draft-merge")}`);
    Object.assign(liveSong, mergeEditorDraft(before, liveSong, savedSong).value);
    state.cleanFingerprints.praise = JSON.stringify(dirtyComparableValue({song:savedSong,versionId:saved.id,forms:savedSong.versions[0].forms||[]}));
    if (!unchanged) { state.dirty.song = true; state.dirty.forms = true; }
    clearSearchCaches();
    receipt.song = savedSong;
    return unchanged;
  }
  const client = state.client, project = state.config.url;
  const pending = praisePendingSaves.get(liveSong);
  if (pending && (pending.client !== client || pending.project !== project)) throw new Error("연결이 변경되었습니다. 이전 저장 결과 확인 전에는 덮어쓸 수 없습니다.");
  if (!pending) {
    // Assign IDs before taking the immutable request snapshot, so late edits keep
    // referring to the same versions/units even when these are newly created.
    if (state.songVersionTablesSupported && state.dirty.forms) {
      for (const version of liveSong.versions || []) {
        const oldId = version.id;
        if (!isUuid(version.id)) version.id = createUuid();
        if (state.selectedVersionId === oldId) {
          state.selectedVersionId = version.id;
          for (const form of state.forms) form.song_id = version.id;
        }
        for (const form of version.forms || []) {
          const oldFormId = form.id;
          if (!isUuid(form.id)) form.id = createUuid();
          if (state.selectedVersionId === version.id) {
            const visible = state.forms.find(item => item.id === oldFormId);
            if (visible) visible.id = form.id;
          }
        }
      }
    }
  }
  const before = pending?.before || structuredClone(liveSong);
  const formsBefore = pending?.formsBefore || JSON.stringify(state.forms);
  const selectedVersionId = pending?.selectedVersionId || state.selectedVersionId;
  const song = pending?.draft || structuredClone(liveSong);
  const { mergeEditorDraft } = await import(`./mindex.draft-merge.mjs?v=${encodeURIComponent(window.MINDEX_RELEASE || "draft-merge")}`);
  let req = pending?.req;
  if (!req) {
    if (cleanList(song.scripture).length) await validateScriptureReferences(song.scripture);
    const baseline = JSON.parse(state.cleanFingerprints.praise || 'null')?.song;
    if (!baseline || baseline.id !== song.id) throw new Error("저장 기준을 확인하지 못했습니다. 입력을 보존한 채 최신본을 다시 확인해 주세요.");
    const result = await client.rpc('get_praise_snapshot_v1', {sid:song.id});
    if (result.error) throw new Error("안전한 찬양 저장 연결을 확인하지 못했습니다. 입력은 유지됩니다.", {cause:result.error});
    const fresh = praiseSnapshotSong(result.data);
    if (praiseSaveComparable(baseline) !== praiseSaveComparable(fresh)) throw new Error("다른 곳에서 이 곡이 변경되었습니다. 내 입력은 유지하고 최신본 덮어쓰기는 막았습니다.");
    const metadata = normalizeSongMetadata(song.metadata);
    const hasPromotedColumns = hasPromotedSongMetadataColumns(song);
    const hasScriptureRefsColumn = hasSongColumn(song, "scripture_refs");
    const aggregatePraiseTypes = aggregateSongPraiseTypes(song);
    const useVersionTables = state.songVersionTablesSupported === true;
    const useRelationTable = state.songRelationsSupported === true;
    for (const version of song.versions || []) {
      if (globalThis.MindexSongTiming && version.audio_set) version.audio_set = MindexSongTiming.rebaseAudioSet(version);
    }
    const plan = useVersionTables && state.dirty.forms ? await saveSongVersions(song, {detached:true, planOnly:true}) : {};
    const payload = {
      title: cleanSongTitleForSave(song),
      subtitle: nullIfBlank(song.subtitle),
      original_title: nullIfBlank(song.original_title),
      hymn_no: nullIfBlank(song.hymn_no),
      ...(hasSongColumn(song, "praise_types") ? { praise_types: aggregatePraiseTypes } : {}),
      memo: serializeSongMemo(song, {
        omitPromotedMetadata: hasPromotedColumns,
        omitScripture: hasScriptureRefsColumn,
        omitVersions: useVersionTables,
        omitRelatedSongs: useRelationTable,
      }),
    };

    if (hasPromotedColumns) {
      Object.assign(payload, promotedSongMetadataPayload(song, metadata));
    }

    if (hasScriptureRefsColumn) {
      payload.scripture_refs = normalizeSongScriptureRefs(song.scripture);
    }


    // Editing lyrics must not erase import provenance or media source metadata.
    for (const row of plan.units || []) {
      const original = result.data.units.find(unit => unit.id === row.id);
      if (original) for (const key of ['source_unit_id','trigger','slide_numbers','review_note']) {
        if (Object.prototype.hasOwnProperty.call(original,key)) row[key]=original[key];
      }
    }
    req = {protocolVersion:1,requestId:createUuid(),songId:song.id,expected:result.data,songPatch:payload,...plan,
      ...(useRelationTable ? {relatedIds:cleanList(song.related_song_ids).filter(id=>id!==song.id)} : {})};
    if (client !== state.client || project !== state.config.url) throw new Error("연결이 변경되어 저장하지 않았습니다. 입력은 유지됩니다.");
    praisePendingSaves.set(liveSong,{client,project,req,before,formsBefore,selectedVersionId,draft:song});
  }
  // Keep exactly the same request after an unknown outcome (e.g. lost response).
  // No fallback to non-transactional table writes if the RPC is unavailable.
  const result = await client.rpc('save_praise_v1', {req});
  if (result.error) {
    if (result.error.code === 'P0001' || result.error.code === '23505' || result.error.code === '23503') praisePendingSaves.delete(liveSong);
    throw new Error(result.error.message?.includes('PRAISE_CONFLICT')
      ? "다른 곳에서 이 곡이 변경되어 저장을 중단했습니다. 내 입력은 유지됩니다."
      : "저장을 확인하지 못했습니다. 입력은 유지됩니다. 연결 후 다시 저장하면 결과를 확인합니다.", {cause:result.error});
  }
  const saved = praiseSnapshotSong(result.data?.snapshot);
  praisePendingSaves.delete(liveSong);
  if (client !== state.client || project !== state.config.url) return false;
  const unchanged = JSON.stringify(liveSong) === JSON.stringify(before) && JSON.stringify(state.forms) === formsBefore;
  const merged = mergeEditorDraft(before, liveSong, saved).value;
  merged.memo = saved.memo;
  Object.assign(liveSong, merged);
  if (getSelectedSong() === liveSong) {
    const savedVersion = saved.versions?.find(version => version.id === selectedVersionId);
    if (savedVersion) state.cleanFingerprints.praise = JSON.stringify(dirtyComparableValue({song:saved,versionId:selectedVersionId||"",forms:savedVersion.forms||[]}));
  }
  if (!unchanged && getSelectedSong() === liveSong) {state.dirty.song=true;state.dirty.forms=true;}
  clearSearchCaches();
  receipt.song = saved;
  return unchanged;
}


// Native lifecycle is enabled only after verified server-phase activation.
function singleSongRevisions(ids) {
  return Object.fromEntries([...new Set(ids)].sort().map(id=>[id,state.singleSongCatalog.get(id).revision]));
}
function singleSongGroup(id) {
  return [id,...(state.singleSongCatalog.get(id).relations?.same_song || [])];
}
async function mutateSingleSong(operation, input, scope) {
  const repository = state.singleSongRepository;
  if (!repository?.mutate) throw new Error("SINGLE_SONG_LIFECYCLE_REQUIRED");
  const result = await repository.mutate(operation,input,scope);
  if (repository !== state.singleSongRepository) throw new Error("SINGLE_SONG_REPOSITORY_CHANGED");
  state.singleSongCatalog = state.singleSongCatalog.withRecords(result.records,result.deleted);
  // Relationship writes never replace an editor's lyrics or a late title edit.
  state.songs = state.songs.filter(song=>!result.deleted.includes(song.id));
  for (const record of result.records) {
    const fresh = state.singleSongCatalog.appSong(record.id), live = state.songs.find(song=>song.id===record.id);
    if (live) Object.assign(live,{same_song_ids:fresh.same_song_ids,related_song_ids:fresh.related_song_ids,_singleSongRevision:fresh._singleSongRevision});
    else state.songs.push(fresh);
  }
  state.songs.sort(sortSongs);clearSearchCaches();return result;
}
// Display-only translation: keep original errors and pending requests intact.
function praiseMutationErrorMessage(error) {
  const message = String(error?.message || (typeof error === "string" ? error : ""));
  const code = String(error?.code || error?.name || "");
  const signature = `${code} ${message}`;
  if (/SINGLE_SONG_IN_USE|SONG_IN_USE/.test(signature)) return "예배에서 사용 중인 곡이라 삭제하지 않았습니다. 연결된 예배를 확인해 주세요.";
  if (/401|PGRST301|JWT|not authenticated|로그인/i.test(signature)) return "로그인 상태를 확인하지 못했습니다. 현재 입력을 보관하고 다시 로그인한 뒤 시도해 주세요.";
  if (/42501|403|permission denied|row.level security|forbidden/i.test(signature)) return "이 작업을 저장할 권한이 없습니다. 현재 입력을 보관하고 관리자에게 권한을 확인해 주세요.";
  if (/CONFLICT|REVISION_MISSING|STALE/.test(signature)) return "다른 변경과 충돌해 작업을 완료하지 못했습니다. 현재 입력을 보관하고 최신 곡 정보와 비교한 뒤 다시 시도해 주세요.";
  if (/REFERENCE_MISSING|NOT_FOUND/.test(signature)) return "연결할 곡을 찾지 못했습니다. 현재 입력을 보관하고 찬양 목록에서 곡을 다시 확인해 주세요.";
  if (/REFERENCE_AMBIGUOUS|REFERENCE_MISMATCH/.test(signature)) return "곡과 판본의 연결이 맞지 않습니다. 현재 입력을 보관하고 연결할 판본을 다시 선택해 주세요.";
  if (/OUTCOME_UNKNOWN|ACK_INVALID|timeout|timed out|57014/i.test(signature)) return "서버의 처리 결과를 확인하지 못했습니다. 현재 입력을 보관하고 연결을 확인한 뒤 같은 작업을 다시 시도해 주세요.";
  // Reuse only the shared resolver's known-safe network branch, never its raw fallback.
  if (/Failed to fetch|Failed to send a request|NetworkError|Load failed|Network request failed/i.test(message)) return serviceSaveErrorMessage(error);
  if (/REPOSITORY_CHANGED|BACKEND_REQUIRED|LIFECYCLE_REQUIRED|TRANSPORT_REQUIRED/.test(signature)) return "찬양 저장 연결을 확인하지 못했습니다. 현재 입력을 보관하고 앱 연결 상태를 확인한 뒤 다시 시도해 주세요.";
  return "찬양 작업을 완료하지 못했습니다. 현재 입력을 보관하고 다시 시도해 주세요. 반복되면 관리자에게 알려 주세요.";
}

async function editSingleSongRelation(song, kind, targetId, remove = false) {
  if (!song?._singleSongRecord || state.saving) return;
  if (state.dirty.song || state.dirty.forms) {showToast("편집 중인 곡을 먼저 저장해 주세요.","info");return;}
  if (!["same_song","related"].includes(kind) || targetId===song.id) return;
  let members, affected;
  if (kind==="same_song") {
    if (remove && !singleSongGroup(song.id).includes(targetId)) return;
    affected=[...new Set([...singleSongGroup(song.id),...singleSongGroup(targetId)])];
    members=remove ? singleSongGroup(song.id).filter(id=>id!==targetId) : affected;
  } else {
    members=[...new Set(state.singleSongCatalog.get(song.id).relations?.related || [])].filter(id=>id!==targetId);
    if (!remove) members.push(targetId);
    affected=[song.id];
  }
  state.saving=true;updateSaveState();
  try {
    await mutateSingleSong(kind,{id:song.id,members,expectedRevisions:singleSongRevisions(affected)});
    if (!state.dirty.song && !state.dirty.forms) captureCleanFingerprint("praise");
    renderDetail();showToast("곡 관계를 저장했습니다.");
  } catch(error) {showToast(praiseMutationErrorMessage(error),"error");}
  finally {state.saving=false;updateSaveState();}
}
async function deleteSingleSong(song) {
  if (state.saving || state.dirty.song || state.dirty.forms) {showToast("편집 중인 곡을 먼저 저장해 주세요.","info");return;}
  if (!canDeletePraiseSong(song)) {showToast("내용이 비어 있는 곡만 삭제할 수 있어요.","error");return;}
  if (!confirm(`“${song.title}”을 삭제할까요?`)) return;
  const before=JSON.stringify({song,forms:state.forms});state.saving=true;updateSaveState();
  try {
    await mutateSingleSong("delete",{id:song.id,expectedRevisions:singleSongRevisions(singleSongGroup(song.id))});
    if (state.selectedSongId===song.id && before!==JSON.stringify({song,forms:state.forms})) {
      state.songs.push(song);state.dirty.song=true;
      showToast("빈 곡은 삭제됐지만 대기 중 입력은 화면에 유지했습니다. 새 곡으로 복사해 주세요.","info");return;
    }
    if (state.selectedSongId===song.id) {state.selectedSongId=null;state.selectedVersionId=null;state.forms=[];captureCleanFingerprint("praise");}
    persistUiState();render();showToast("빈 곡을 삭제했습니다.");
  } catch(error) {showToast(praiseMutationErrorMessage(error),"error");}
  finally {state.saving=false;updateSaveState();}
}
async function addSingleSongArrangement(song) {
  if (state.saving || state.dirty.song || state.dirty.forms) {showToast("편집 중인 곡을 먼저 저장해 주세요.","info");return;}
  const pending=state.singleSongRepository.pendingMutation?.(`arrangement:${song.id}`);
  const name=pending?.content?.name ?? prompt("새 판본 이름 (가사는 복사하고 음원은 별도로 등록)","새 판본");if (name===null) return;
  const source=state.singleSongCatalog.get(song.id);
  if(source.searchOnly)throw Error('곡 원본을 불러온 뒤 판본을 추가해 주세요.');
  const metadata=structuredClone(source.metadata);
  for (const key of ["id","versions","related_song_ids","same_song_ids","_singleSongRecord","_singleSongRevision"]) delete metadata[key];
  // Match existing add-version behavior: new units, identical lyrics, no inherited audio/timing.
  const content=pending?.content || {name:name.trim()||"새 판본",raw_section_name:name.trim()||"새 판본",is_primary:true,
    praise_types:source.content.praise_types || source.metadata.praise_types,
    forms:(source.content.forms||[]).map(form=>({...structuredClone(form),id:createUuid()}))};
  state.saving=true;updateSaveState();
  try {
    const result=await mutateSingleSong("create",{baseId:song.id,metadata:pending?.metadata || metadata,content,
      expectedRevisions:pending?.expectedRevisions || singleSongRevisions(singleSongGroup(song.id))},`arrangement:${song.id}`);
    if (getSelectedSong()===song && !state.dirty.song && !state.dirty.forms) {
      state.selectedSongId=result.id;state.selectedVersionId=result.id;
      state.forms=normalizeForms(state.singleSongCatalog.get(result.id).content.forms);captureCleanFingerprint("praise");
    }
    persistUiState();render();showToast("새 판본을 만들었습니다.");
  } catch(error) {showToast(praiseMutationErrorMessage(error),"error");}
  finally {state.saving=false;updateSaveState();}
}
function renderSingleSongRelations(song) {
  if (!song?._singleSongRecord) return "";
  return `<details><summary>곡 관계 편집</summary><div data-single-relations>
    <select aria-label="연결할 곡" data-relation-source="${escapeAttr(song.id)}"></select>
    <button type="button" data-single-relation="same_song">같은 곡으로 묶기</button>
    <button type="button" data-single-relation="same_song" data-remove="true">같은 곡에서 분리</button>
    <button type="button" data-single-relation="related">관련 곡 연결</button>
    <button type="button" data-single-relation="related" data-remove="true">관련 곡 해제</button>
    <p>같은 곡: ${escapeHtml((song.same_song_ids||[]).map(id=>state.songs.find(row=>row.id===id)?.title||id).join(" · ")||"없음")}</p>
  </div></details>`;
}

// Release bootstrap checks server phase before enabling native storage.
let singleSongActivationPending = null;
const singleSongCatalogReadReceipts = new WeakMap();
function singleSongPersistentCacheOptions() {
  if (state.config?.authRequired !== true) return {persistent:true,cacheScope:'public'};
  const account = String(state.auth?.user?.id || '').trim();
  return account ? {persistent:true,cacheScope:`account:${account}`} : {persistent:false,cacheScope:''};
}
async function ensureSingleSongActivation() {
  if (globalThis.MINDEX_SINGLE_SONG_BOOTSTRAP_READY !== true || !state.client) return false;
  const client = state.client;
  if (state.singleSongRepository) {
    if (state.singleSongClient !== client) throw new Error("연결이 변경되었습니다. 입력을 보존한 뒤 앱을 다시 열어 주세요.");
    return true;
  }
  if (singleSongActivationPending) {
    if (singleSongActivationPending.client !== client) throw new Error("PRAISE_STORAGE_CLIENT_CHANGED");
    return singleSongActivationPending.promise;
  }
  const promise = (async () => {
    const prepared = await globalThis.MindexSingleSong.loadActivation(client,{...singleSongPersistentCacheOptions(),searchOnly:true,catalogOnly:true});
    if (state.client !== client) throw new Error("PRAISE_STORAGE_CLIENT_CHANGED");
    if (prepared.phase === 'legacy') return false;
    if (state.saving || Object.values(state.dirty || {}).some(Boolean)) throw new Error("미저장 입력을 보존한 뒤 다시 열어 주세요.");
    const catalog = prepared.catalog ?? globalThis.MindexSingleSong.createCatalog(prepared.records);
    state.singleSongStorage = 'native';
    state.singleSongCatalog = catalog;
    state.singleSongRepository = prepared.repository;
    singleSongCatalogReadReceipts.set(catalog, {client, repository:prepared.repository, status:prepared.status});
    state.singleSongClient = client;
    state.songs = catalog.ids().map(id => catalog.appSong(id));
    state.selectedSongId = state.selectedVersionId = null;
    state.forms = [];
    clearSearchCaches();
    return true;
  })();
  singleSongActivationPending = {client,promise};
  try { return await promise; }
  finally { if (singleSongActivationPending?.promise === promise) singleSongActivationPending = null; }
}

function installSingleSongSession(records, repository, {worshipStorage = "native"} = {}) {
  if (!["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
    throw new Error("SINGLE_SONG_LOCAL_VERIFICATION_ONLY");
  }
  if (!repository || typeof repository.read !== "function" || typeof repository.save !== "function") {
    throw new Error("SINGLE_SONG_REPOSITORY_REQUIRED");
  }
  const catalog = globalThis.MindexSingleSong.createCatalog(records);
  if (!["native", "legacy"].includes(worshipStorage)) throw new Error("INVALID_SINGLE_SONG_STORAGE");
  state.singleSongStorage = worshipStorage;
  state.singleSongCatalog = catalog;
  state.singleSongRepository = repository;
  state.songs = catalog.ids().map(id => catalog.appSong(id));
  clearSearchCaches();
}

async function reuseVerifiedSingleSongCatalog(context) {
  const catalog = context.singleSongCatalog, client = context.client;
  const receipt = catalog && singleSongCatalogReadReceipts.get(catalog);
  if (!receipt?.status || receipt.client !== client || receipt.repository !== context.singleSongRepository
    || context.saving || Object.values(context.dirty || {}).some(Boolean)) return false;
  const response = await client.rpc('get_praise_storage_status_v1');
  if (response.error) throw new Error('찬양 목록의 최신 상태를 확인하지 못했습니다. 다시 시도해 주세요.');
  const status = response.data;
  return context.client === client && context.singleSongCatalog === catalog
    && context.singleSongRepository === receipt.repository && !context.saving
    && !Object.values(context.dirty || {}).some(Boolean) && status?.phase === 'native'
    && status.protocol === 1 && (!status.idFormat || status.idFormat === '4-4-4-4')
    && status.epoch === receipt.status.epoch
    && status.manifest === receipt.status.manifest && status.recordCount === receipt.status.recordCount;
}

async function refreshNativeSongList(context) {
  const {client, singleSongCatalog:catalog, singleSongRepository:repository, songs} = context;
  if (context.singleSongClient !== client || !client?.rpc) {
    // Local/offline repositories do not participate in server activation.
    await loadSongsForIds(catalog.ids());
    return true;
  }
  const current = () => context.client === client && context.singleSongRepository === repository
    && context.singleSongCatalog === catalog && context.songs === songs && !context.saving
    && !context.dirty?.song && !context.dirty?.forms;
  if (!current()) return false;
  const verified = await reuseVerifiedSingleSongCatalog(context);
  if (!current()) return false;
  if (verified) return true;
  // The manifest changed or a targeted read replaced the visible catalog.
  // Reconcile against the last complete snapshot, including additions/deletions.
  const prepared = await globalThis.MindexSingleSong.loadActivation(client,{...singleSongPersistentCacheOptions(),searchOnly:true});
  if (!current()) return false;
  if (prepared.phase !== 'native') throw Error('PRAISE_STORAGE_CHANGED');
  const next = globalThis.MindexSingleSong.createCatalog(catalog.keepDetail ? prepared.records.map(catalog.keepDetail) : prepared.records);
  const ids = next.ids();
  if (context.selectedSongId && !ids.includes(context.selectedSongId)
    && songs.some(song => song.id === context.selectedSongId)) {
    throw Error('열어 둔 찬양이 서버 목록에서 사라져 현재 입력을 유지했습니다.');
  }
  const projected = ids.map(id => next.appSong(id));
  context.singleSongCatalog = next;
  context.songs = projected;
  singleSongCatalogReadReceipts.set(next,{client, repository, status:prepared.status});
  return true;
}

// Only join in-flight reads from the same repository. A later visit always
// starts a new read, including after failure or a project switch.
async function loadLinkedNativeSongs(ids) {
  const repository = state.singleSongRepository;
  const jobs = new Set(), missing = [];
  for (const id of ids) {
    const job = linkedSongLoadPromises.get(id);
    if (job?.repository === repository) jobs.add(job);
    else missing.push(id);
  }
  if (missing.length) {
    const job = readSingleSongs(missing).then(loaded => {
      if (state.singleSongRepository !== repository) throw new Error("SINGLE_SONG_REPOSITORY_CHANGED");
      const map = new Map(state.songs.map(s => [s.id,s]));
      loaded.forEach(song => map.set(song.id,song));
      state.songs = [...map.values()];
      clearSearchCaches();
    }).finally(() => {
      for (const id of missing) if (linkedSongLoadPromises.get(id) === job) linkedSongLoadPromises.delete(id);
    });
    job.repository = repository;
    for (const id of missing) linkedSongLoadPromises.set(id,job);
    jobs.add(job);
  }
  const failed = (await Promise.allSettled(jobs)).find(result => result.status === "rejected");
  if (failed) throw failed.reason;
}

async function readSingleSongs(ids) {
  const repository = state.singleSongRepository;
  const uniqueIds = [...new Set(ids)];
  const rows = [];
  // Bound each read: the full native catalogue exceeds the hosted SQL timeout.
  for (let at = 0; at < uniqueIds.length; at += 100) {
    rows.push(...await repository.read(uniqueIds.slice(at, at + 100)));
  }
  const catalog = globalThis.MindexSingleSong.createCatalog([...new Map(rows.map(row => [row.id, row])).values()]);
  for (const id of ids) catalog.get(id);
  if (repository !== state.singleSongRepository) throw new Error("SINGLE_SONG_REPOSITORY_CHANGED");
  const visible = state.singleSongCatalog;
  if (visible.matchesRecord && rows.every(visible.matchesRecord)) return ids.map(id => visible.appSong(id));
  const next = visible.withRecords(rows);
  const receipt = singleSongCatalogReadReceipts.get(visible);
  if (receipt && rows.every(visible.sameRevision)) {
    singleSongCatalogReadReceipts.set(next,receipt);
  }
  state.singleSongCatalog = next;
  return ids.map(id => state.singleSongCatalog.appSong(id));
}


// Display projection only: never put a group object into state.songs or persistence.
// A draft can change links or titles without replacing the catalog array.
// Keep one topology and one sort plan per live array, never a saved row clone.
const praiseDisplayIndexes = new WeakMap();
function praiseDisplayIndex() {
  const songs = state.songs, prior = praiseDisplayIndexes.get(songs);
  if (prior && prior.keys.length === songs.length && prior.keys.every((key, i) => {
    const song = songs[i], links = song.same_song_ids;
    return key.song === song && key.id === song.id && key.native === song._singleSongRecord
      && key.title === song.title && key.number === song.hymn_no
      && key.visible === isSelectablePraiseSong(song)
      && key.links.length === (links?.length || 0) && key.links.every((id, j) => links[j] === id);
  })) return prior;

  const keys = songs.map(song => ({song, id:song.id, native:song._singleSongRecord,
    title:song.title, number:song.hymn_no, visible:isSelectablePraiseSong(song),
    links:[...(song.same_song_ids || [])]}));
  const groups = globalThis.MindexSingleSong.groupSongs(keys.filter(key => key.visible).map(key => key.song));
  const byId = new Map();
  for (const group of groups) for (const member of group.members) byId.set(member.id, group);
  const index = {keys, groups, byId};
  praiseDisplayIndexes.set(songs, index);
  return index;
}
function praiseDisplayGroups() {
  return praiseDisplayIndex().groups;
}
function praiseDisplayGroup(song) {
  return praiseDisplayIndex().byId.get(song?.id)
    || {id:song?.id, representative:song, members:song ? [song] : []};
}
function praiseDisplayRow(song, group) {
  if (!group || group.members.length < 2) return song;
  return {...song, _praiseGroupIds:group.members.map(row=>row.id),
    hymn_no:group.representative.hymn_no, _praiseGroupTitle:group.representative.title,
    _praiseGroupRepresentative:group.representative, _praiseGroupCount:group.members.length};
}
function groupPraiseSongs(matches, preferRepresentative = false, index = praiseDisplayIndex()) {
  const seen = new Set(), matching = preferRepresentative && new Map(matches.map(song=>[song.id,song]));
  const rows = [];
  for (const song of matches) {
    const group = index.byId.get(song.id);
    if (!group || group.members.length < 2) { rows.push(song); continue; }
    if (seen.has(group.id)) continue;
    seen.add(group.id);
    rows.push(praiseDisplayRow(preferRepresentative && matching.get(group.id) || song, group));
  }
  return rows;
}
function sortedPraiseRows(filtered) {
  const index = praiseDisplayIndex(), plan = index.plan;
  if (plan && plan.filter === state.praiseFilter && plan.input.length === filtered.length
      && filtered.every((song, i) => plan.input[i] === song)) {
    return plan.order.map(song => praiseDisplayRow(song, index.byId.get(song.id)));
  }
  const rows = groupPraiseSongs([...filtered].sort(sortSongsForCurrentList), true, index).sort(sortSongsForCurrentList);
  const originals = new Map(filtered.map(song => [song.id, song]));
  index.plan = {filter:state.praiseFilter, input:filtered, order:rows.map(row => originals.get(row.id))};
  return rows;
}
function praiseGroupIsSelected(song) {
  return song.id === state.selectedSongId || song._praiseGroupIds?.includes(state.selectedSongId);
}
function praiseGroupTitle(song) {
  const representative = praiseDisplayGroup(song).representative || song;
  return (representative.hymn_no ? stripHymnNumber(representative.title) : representative.title) || "제목 없는 찬양";
}
function praiseVariantLabel(song, peers) {
  const name = versionDisplayName(song, song.versions?.[0] || {});
  const repeated = peers.filter(row=>versionDisplayName(row,row.versions?.[0]||{})===name).length > 1;
  if (!repeated) return name;
  const detail = song.title;
  return `${name} · ${detail}${peers.filter(row => row.title === detail).length > 1 ? ` · ${peers.findIndex(row=>row.id===song.id)+1}` : ""}`;
}
function renderSingleSongVersionPicker(song, peers = song?._singleSongRecord ? praiseDisplayGroup(song).members : [], comparing = false) {
  if (peers.length < 2) return "";
  return `<div class="single-song-version-controls">
    <label class="field compact single-song-version-picker"><span>판본</span><select data-single-version-select aria-label="곡 판본">${peers.map(row => `<option value="${escapeAttr(row.id)}"${row.id === song.id ? " selected" : ""}>${escapeHtml(praiseVariantLabel(row, peers))}</option>`).join("")}</select></label>
    <button class="btn secondary" type="button" data-compare-praise-versions aria-pressed="${comparing}">판본 비교</button>
  </div>`;
}
async function selectSingleSongVersion(field) {
  const song = getSelectedSong(), id = field.value;
  if (!song?._singleSongRecord || !praiseDisplayGroup(song).members.some(row=>row.id===id)) { field.value = song?.id || ""; return; }
  try { await selectSong(id); }
  finally { if (field.isConnected) field.value = getSelectedSong()?.id || ""; }
}

function renderNativeVersionHeading(song, version) {
  const title = String(song.title || "").trim();
  return title && (song.hymn_no ? stripHymnNumber(title) : title) !== praiseGroupTitle(song)
    ? `<span class="version-title-text">${escapeHtml(title)}</span>` : "";
}
function renderNativeVersionMetadata(song) {
  if (!song?._singleSongRecord) return "";
  const version = song.versions[0];
  return `<div class="metadata-popover-grid">
    <label class="field compact"><span>판본 구분명</span><input data-version-name-field="${escapeAttr(version.id)}" value="${escapeAttr(versionEditableName(song,version))}" aria-label="판본 구분명" /><small>예: 원곡, 영어, 편곡 · 판본을 고를 때 표시</small></label>
    <div class="field compact"><span>곡목 대표 제목</span><span data-native-group-title>${escapeHtml(praiseGroupTitle(song))}</span></div>
    <div class="field compact"><span>제목 슬라이드 미리보기</span><span data-native-output-title>${escapeHtml(presenterSongTitleDisplayTitle(song,version))}</span><small data-native-title-detail>${escapeHtml(presenterSongTitleContent({songTitleContent:{title:presenterSongTitleDisplayTitle(song,version),detail:presenterSongTitleDetail(song,version)}}).detail)}</small></div>
  </div>`;
}
function updateNativeVersionTitlePreview(song) {
  if (!song?._singleSongRecord) return;
  const dialog = document.querySelector('.metadata-popover');
  const heading = dialog?.querySelector('[data-native-group-title]');
  const output = dialog?.querySelector('[data-native-output-title]');
  const detail = dialog?.querySelector('[data-native-title-detail]');
  if (detail) detail.textContent = presenterSongTitleContent({songTitleContent:{
    title:presenterSongTitleDisplayTitle(song,song.versions[0]), detail:presenterSongTitleDetail(song,song.versions[0])
  }}).detail;
  if (heading) heading.textContent = praiseGroupTitle(song);
  if (output) output.textContent = presenterSongTitleDisplayTitle(song,song.versions[0]);
}
function renderServicePraiseGroupChoice(song,index) {
  const item = getServiceItems(state.selectedServiceId)[index] || {}, service = selectedServiceForEditor();
  const peers = praiseDisplayGroup(song).members.filter(row =>
    (!serviceItemRequiresNewHymnalScoreSong(item) || serviceSongHasScore(row))
    && serviceSelectableSongVersions(row,item,service).length);
  if (peers.length < 2) return peers.length ? renderServiceSongPickerResult(peers[0],index) : "";
  return `<details class="svc-song-group-choice"><summary>${escapeHtml(praiseGroupTitle(song))} · ${peers.length}개 판본</summary>
    ${peers.map(row => `<button class="svc-song-picker-result" type="button" data-service-song-select="${escapeAttr(row.id)}" data-service-song-index="${index}" role="option"><strong>${escapeHtml(praiseVariantLabel(row,peers))}</strong>${row.title !== song._praiseGroupTitle ? `<span>${escapeHtml(row.title)}</span>` : ""}</button>`).join("")}</details>`;
}

function getGlobalPraiseResults(tokens) {
  if (!tokens.length) return [];
  // Keep the best eight distinct rows. A later variant can displace its
  // own group. Insert after ties to preserve catalog order.
  const top = [], options = {includeLyrics:true, crossFields:true};
  let index;
  for (const song of state.songs) {
    if (!isSelectablePraiseSong(song)) continue;
    const match = getSongSearchMatch(song, tokens, options);
    if (!match) continue;
    const group = match.exactEdition ? null : (index ||= praiseDisplayIndex()).byId.get(song.id);
    const id = group?.id ?? song.id;
    let at = top.length;
    while (at > 0) {
      const prev = top[at-1];
      if (match.score < prev.match.score || (match.score === prev.match.score
          && sortSongsForCurrentList(song, prev.song) >= 0)) break;
      at--;
    }
    if (at === 8) continue;
    if (group?.members.length > 1) {
      const existing = top.findIndex(row => row.id === id);
      if (existing >= 0 && existing < at) continue;
      if (existing >= 0) top.splice(existing, 1);
    }
    top.splice(at, 0, {id, song, match, group});
    if (top.length > 8) top.pop();
  }
  return top.map(({song, match, group}) => ({
    song:match.exactEdition ? songForHymnNumberResult(song) : praiseDisplayRow(song, group), match,
  }));
}

function praiseGroupSearchMatches(tokens, options, index = praiseDisplayIndex()) {
  const matches = new Map();
  for (const group of index.groups) {
    let best;
    for (const song of group.members) {
      const match = getSongSearchMatch(song, tokens, options);
      if (match && (!best || match.score > best.score)) best = match;
    }
    if (best) for (const song of group.members) matches.set(song.id,best);
  }
  return matches;
}

function updateVersionOutputTitleField(field) {
  const song = getSelectedSong();
  const version = song?.versions?.find(item => item.id === field.dataset.versionOutputTitleField);
  if (!version) return;
  version.output_title = field.value.trim();
  updateNativeVersionTitlePreview(song);
  clearSearchCaches();
  state.dirty.song = true;
  updateSaveState();
}

function writeFormsToSelectedVersion() {
  state.forms = normalizeForms(state.forms);
  const version = getSelectedVersion();
  if (!version) return;
  // Keep persisted native fields by form ID. The editor supplies temporary
  // song_id and _localId values that must never replace the stored originals.
  const originalForms = new Map((version._singleSongRecord ? version.forms || [] : [])
    .map(form => [form.id, form]));
  version.forms = state.forms.map((form, index) => {
    const original = originalForms.get(form.id);
    const row = {
      ...original,
      id: form.id || createLocalId(),
      part_type: form.part_type,
      part_number: form.part_number,
      part_variant: form.part_variant || "",
      label: displayLabel(form),
      lyrics: form.lyrics || "",
      sort_order: index + 1,
    };
    for (const field of ["review_status", "import_source"]) {
      if (form[field] || (original && Object.hasOwn(original, field))) row[field] = form[field] || null;
    }
    return row;
  });
}

function populateSingleSongRelations(event) {
  const details = event.target;
  if (!details.open) return;
  const select = details.querySelector?.(':scope > [data-single-relations] > select[data-relation-source]');
  if (!select || select.options.length) return;
  select.innerHTML = state.songs.filter(row => row.id !== select.dataset.relationSource)
    .map(row => `<option value="${escapeAttr(row.id)}">${escapeHtml(row.title)} · ${escapeHtml(row.versions?.[0]?.name || "기본")} (${escapeHtml(row.id)})</option>`).join("");
}

// A sidebar may resolve dozens of unlinked titles. Index only for this synchronous
// pass, never across edits. Keep title and alias paths separate and ties in catalog order.
let outlinePraiseLookup = null;
function withOutlinePraiseLookup(renderRows, index = {}) {
  const previous = outlinePraiseLookup;
  outlinePraiseLookup = index;
  try { return renderRows(); }
  finally { outlinePraiseLookup = previous; }
}

function matchingPraiseCandidates(lookups, titleOnly) {
  const options = {titleOnly};
  if (!outlinePraiseLookup) return state.songs.filter(song =>
    isSelectablePraiseSong(song) && servicePraiseSongMatchesLookupName(song, lookups, options));
  const cache = outlinePraiseLookup;
  const songs = cache.songs ||= state.songs.filter(isSelectablePraiseSong);
  const kind = titleOnly ? "title" : "all";
  let index = cache[kind];
  if (!index) {
    index = cache[kind] = new Map();
    songs.forEach((song, i) => {
      for (const name of servicePraiseLookupNames(song, options)) {
        for (const key of ["n:" + name.lookup, "c:" + name.compact]) {
          if (!index.has(key)) index.set(key, []);
          index.get(key).push(i);
        }
      }
    });
  }
  const positions = new Set();
  for (const query of lookups) {
    for (const key of ["n:" + query.lookup, "c:" + query.compact]) {
      for (const i of index.get(key) || []) positions.add(i);
    }
  }
  return Array.from(positions).sort((a,b) => a-b).map(i => songs[i]);
}

// Form editing actions stay with the selected praise version.
function addForm(type) {
  const song = getSelectedSong();
  if (!song) return;

  state.forms.push(
    withLocalId({
      id: null,
      song_id: getSelectedVersionId(),
      part_type: type,
      part_number: null,
      lyrics: "",
      sort_order: state.forms.length + 1,
    }),
  );
  state.forms = normalizeForms(state.forms);
  state.dirty.forms = true;
  renderDetail();
  updateSaveState();
  requestAnimationFrame(() => {
    const field = refs.detailPane.querySelector(`[data-form-field="lyrics"][data-index="${state.forms.length - 1}"]`);
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: "nearest" });
  });
}

async function runVersionFormAction(action, index, versionId) {
  if (state.saving) return;
  if (versionId && versionId !== getSelectedVersionId()) {
    const song = getSelectedSong();
    const version = song?.versions?.find(candidate => candidate.id === versionId);
    const form = version && getFormsForVersion(version)[index];
    if (!form) return;
    if (action === "copy") { copyText(form.lyrics || ""); return; }
    await selectVersion(versionId);
    if (getSelectedSong()?.id !== song.id || getSelectedVersionId() !== versionId || state.forms[index]?.id !== form.id) return;
  }
  await runFormAction(action, index);
}

async function runFormAction(action, index) {
  const form = state.forms[index];
  if (!form) return;
  const shouldAutoSave = action === "mark-reviewed";

  if (action === "up" && index > 0) {
    [state.forms[index - 1], state.forms[index]] = [state.forms[index], state.forms[index - 1]];
  }

  if (action === "down" && index < state.forms.length - 1) {
    [state.forms[index + 1], state.forms[index]] = [state.forms[index], state.forms[index + 1]];
  }

  if (action === "copy") {
    copyText(form.lyrics || "");
    return;
  }

  if (action === "mark-reviewed") {
    form.review_status = "reviewed";
    delete form.import_source;
  }

  if (action === "delete") {
    // Compact only a consecutive base run in the editor, never imported gaps on load.
    const peers = state.forms.filter(row => row.part_type === form.part_type);
    const numbers = [...new Set(peers.map(row => row.part_number))].sort((a,b) => a-b);
    const removed = form.part_number;
    state.forms.splice(index, 1);
    if (removed && numbers.every((n,i) => n === i+1)
      && !peers.some(row => row !== form && row.part_number === removed)) {
      for (const row of peers) {
        if (row.part_number <= removed) continue;
        row.part_number -= 1;
        row.label = formatFormPartLabel(row.part_type, row.part_number, row.part_variant);
      }
    }
  }

  state.forms = normalizeForms(state.forms);
  state.dirty.forms = true;
  renderDetail();
  updateSaveState();
  if (shouldAutoSave) await saveAll();
}

// Search rows can drive the list and worship lookup, never the editable song.
const searchDetailReads = new WeakMap();
function requestPraiseDetail(song) {
  refs.detailPane.innerHTML = renderLoadingDetail();
  if (searchDetailReads.has(song)) return searchDetailReads.get(song);
  const repository=state.singleSongRepository, client=state.client;
  const current=()=>state.client===client && state.singleSongRepository===repository
    && state.module==='praise' && getSelectedSong()===song && !state.dirty.song && !state.dirty.forms;
  const read=(async()=>{
    const [row]=await repository.read([song.id]);
    if(!current())return;
    const catalog=state.singleSongCatalog;
    if(!row || row.searchOnly || row.id!==song.id || row.revision<song._singleSongRevision
      || row.revision<catalog.get(song.id).revision) throw Error('SONG_READ_STALE');
    const next=catalog.withRecords([row]);
    const full=next.appSong(row.id);
    const receipt=singleSongCatalogReadReceipts.get(catalog);
    if(receipt && row.revision===song._singleSongRevision) singleSongCatalogReadReceipts.set(next,receipt);
    state.singleSongCatalog=next;
    state.songs=state.songs.map(item=>item===song?full:item);
    clearSearchCaches();
    state.selectedVersionId=full.id;
    await loadForms(full.id);
  })().catch(()=>{
    if(current())refs.detailPane.innerHTML='<button class="btn secondary" type="button" onclick="renderDetail()">곡을 불러오지 못했습니다. 다시 시도</button>';
  }).finally(()=>searchDetailReads.delete(song));
  searchDetailReads.set(song,read);
  return read;
}
