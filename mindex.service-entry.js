// Detached startup reads and entered-service refresh. Never persist or touch transport.
(() => {
  let initialReads = null;
  async function readServiceRows(ids, { read, canAdopt, adoptService }) {
    const results = new Array(ids.length);
    let nextIndex = 0, failed = false, failure;
    // Free slots refill immediately. On failure, settle started reads before
    // releasing the caller's loading lock, and never publish a partial batch.
    const worker = async () => {
      while (!failed && nextIndex < ids.length) {
        const index = nextIndex++, id = ids[index];
        try {
          results[index] = await read(id, { adopt: () => canAdopt(id) });
        } catch (error) {
          if (!failed) { failed = true; failure = error; }
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, ids.length) }, worker));
    if (failed) throw failure;

    const sections = [], elements = [];
    for (const [index, id] of ids.entries()) {
      const aggregate = results[index];
      sections.push(...aggregate.sections);
      elements.push(...aggregate.elements);
      // The draft may have started after this service's read settled.
      if (canAdopt(id)) adoptService(id, aggregate.service);
    }
    return { sections, elements };
  }
  function readWorshipEntryLists() {
    return Promise.all([
      fetchCachedSupabasePaged("mindex_worship_service_types", WORSHIP_SERVICE_TYPE_SELECT,
        query => query.order("sort_order", { ascending: true })).catch(error => {
          console.warn("Could not load worship service types; using defaults.", error);
          return [];
        }),
      fetchWorshipServiceListRows(),
    ]);
  }
  function homePreview() {
    if (!initialReads || initialReads.client !== state.client || state.module !== "home"
      || state.services?.length || state.serviceTypes?.length || state.serviceError) return null;
    return initialReads.preview;
  }
  function homeCards(now) {
    const preview = homePreview();
    const rows = preview?.rows || state.services;
    const name = service => serviceNavigationDetails(service, preview?.names).name;
    const week = recentServiceWeeks(now)[0];
    const servicesReady = (preview || state.serviceTypes.length > 0) && !state.serviceError;
    const upcoming = serviceUpcomingDisplayServices(rows, rows);
    const services = upcoming.filter(service => !service._expected && !serviceIsNoGathering(service));
    const thisWeek = services.filter(service => service.date >= toLocalDateStr(week.start) && service.date <= toLocalDateStr(week.end));
    const next = getHomeNextService(now, upcoming);
    const bulletins = services.filter(serviceSupportsBulletin);
    const departments = [...new Set(bulletins.map(service => name(service)))];
    return [
      {id:"service", label:"예배", icon:"church", value:servicesReady ? `${thisWeek.length}회` : "—", unit:"이번 주",
        detail:state.serviceError ? "예배 목록을 불러오지 못했습니다." : next ? `${formatServiceDate(next, {compact:true})} · ${name(next)}` : servicesReady ? "다가오는 예배가 없습니다." : "예배 목록 불러오는 중…"},
      {id:"bulletin", label:"주보", icon:"newspaper", value:servicesReady ? `${departments.length}개 부서` : "—", unit:"",
        detail:state.serviceError ? "주보 목록을 불러오지 못했습니다." : departments.join(" · ") || (servicesReady ? "연결된 주보가 없습니다." : "주보 목록 불러오는 중…")},
    ];
  }
  function showHomePreview(receipt, [types, services]) {
    if (receipt !== initialReads || receipt.client !== state.client || state.module !== "home"
      || state.services?.length || state.serviceTypes?.length || state.serviceError
      || !window.document?.querySelector?.(".home-start .home-overview")) return;
    const names = new Map((types.length ? types : defaultWorshipServiceTypes())
      .map(type => [worshipAppServiceTypeId(type.id),type.display_name || type.id]));
    names.previewTypes = new Map(types.map(normalizeWorshipServiceType).map(type => [type.id, type]));
    receipt.preview = {names, rows:services.map(normalizeWorshipService)};
    if (!isGlobalSearchActive()) renderSongList();
    // Keep focus, recent work, and the whole editor state untouched.
    for (const card of homeCards(new Date())) {
      const heading = document.getElementById(`home-${card.id}-heading`);
      const section = heading?.closest(".home-module");
      const value = section?.querySelector(".home-module-value")?.firstChild;
      if (value?.nodeType === 3) value.nodeValue = card.value;
      const detail = section?.querySelector(".home-module-detail");
      if (detail) detail.textContent = card.detail;
    }
  }
  function pickHomePreview(button) {
    const preview = homePreview();
    if (!preview || isGlobalSearchActive()) return;
    const id = button.dataset.serviceId;
    if (!preview.rows.some(row => row.id === id)) return;
    initialReads.pick = {id,token:++entryToken,edit:editRevision};
    for (const item of refs.songList.querySelectorAll("[data-service-id]")) {
      item.classList.toggle("active", item === button);
      item.setAttribute("aria-busy",String(item === button));
    }
    void worshipAtomicClient().catch(() => {});
  }
  function prepareInitialReads() {
    const receipt = {client:state.client};
    // Settle immediately: a list failure must not reject unhandled while the
    // catalog is loading. No worship rows or UI state are adopted here.
    receipt.promise = readWorshipEntryLists().then(value => ({value}), error => ({error}));
    initialReads = receipt;
    receipt.promise.then(({value}) => {
      if (value) showHomePreview(receipt, value);
    }).catch(error => console.warn("Home summary preview unavailable",error));
    return {
      finish() {
        const pick = receipt.pick;
        if (!pick || pick.token !== entryToken || pick.edit !== editRevision ||
            receipt.client !== state.client || state.module !== "home" || state.serviceError ||
            isGlobalSearchActive() || !state.services.some(row => row.id === pick.id)) return;
        receipt.pick = null;
        selectService(pick.id);
      },
      discard() {
        if (initialReads !== receipt) return;
        const visible = homePreview();
        initialReads = null;
        if (visible && !isGlobalSearchActive()) renderSongList();
      }
    };
  }
  // The catalog may still be loading after the detached list has arrived.
  // Until consumption, an empty state.services is not an empty server list.
  function hasInitialLists() {
    return initialReads !== null && initialReads.client === state.client;
  }
  async function readInitialLists() {
    const receipt = initialReads, client = state.client;
    initialReads = null;
    const result = receipt?.client === client ? await receipt.promise
      : await readWorshipEntryLists().then(value => ({value}), error => ({error}));
    if (state.client !== client) throw Error("연결이 변경되었습니다. 입력을 보존한 뒤 다시 열어 주세요.");
    if (result.error) throw result.error;
    return result.value;
  }
  function readHomeOverviewTotals(client) {
    const read = async (query) => {
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), 15000);
      try { return await query().abortSignal(abort.signal); }
      finally { clearTimeout(timer); }
    };
    const songs = async () => {
      await ensureSingleSongActivation();
      if (state.client !== client) throw Error("HOME_OVERVIEW_CLIENT_CHANGED");
      if (state.singleSongCatalog) return {count:state.singleSongCatalog.displayCount()};
      return read(() => client.from("mindex_songs").select("id", { count:"exact", head:true }));
    };
    if (window.MINDEX_BACKEND === "d1" && client.rpc) {
      const summary = read(() => client.rpc("get_home_overview_v1", {})).catch(() => null);
      return {
        songs: summary.then(r => Number.isInteger(r?.data?.songs) ? {count:r.data.songs} : songs()),
        editions: summary.then(r => Array.isArray(r?.data?.editions) ? {data:r.data.editions} :
          read(() => client.from("mindex_bible_translations")
            .select("id,name,language,canonical_source:metadata->canonical_source").eq("is_active", true))),
      };
    }
    return {
      songs: songs(),
      editions: read(() => client.from("mindex_bible_translations")
        .select("id,name,language,canonical_source:metadata->canonical_source").eq("is_active", true)),
    };
  }
  function initialElementIds(services = []) {
    const pinned = new Set([state.selectedServiceId, state.presenter.serviceId].filter(Boolean));
    const loadHomeWeek = ["home", "service"].includes(state.module) && state.selectedServiceTypeId === SERVICE_WEEK_PANEL_ID;
    const from = loadHomeWeek ? localDateStringWithOffset(new Date(), 0) : "";
    const to = loadHomeWeek ? localDateStringWithOffset(new Date(), WORSHIP_INITIAL_ELEMENT_HOME_DAYS) : "";
    return services
      .filter((service) => {
        if (!service?.id) return false;
        if (pinned.has(service.id)) return !shouldDeferPastWorshipServiceLoad(service.id);
        if (!loadHomeWeek) return false;
        const date = String(service.date || service.service_date || "").trim();
        return date && (!from || date >= from) && (!to || date <= to);
      })
      .map((service) => service.id);
  }
  let dashboardReads = null;
  function dashboardLoadState() {
    if (!canUseClientData()) return "";
    const missing = initialElementIds(state.services).filter(id => !state.loadedWorshipServiceIds.has(id)
      && !serviceViewHasProtectedSurface(id));
    if (!missing.length) return "";
    const failed = missing.find(id => serviceViewLoadErrors.has(id));
    if (failed) return renderServiceViewLoadState(state.services.find(service => service.id === failed));
    if (!serviceDataLoadPromise && !dashboardReads) {
      const receipt = {client:state.client};
      dashboardReads = receipt;
      let next = 0, failedRead = false;
      const worker = async () => {
        while (!failedRead && receipt.client === state.client && next < missing.length) {
          const id = missing[next++];
          try { await loadServiceItems(id); }
          catch { failedRead = true; }
        }
      };
      receipt.promise = Promise.all(Array.from({length:Math.min(3,missing.length)},worker)).finally(() => {
        if (dashboardReads !== receipt) return;
        dashboardReads = null;
        if (receipt.client === state.client && ["home","service"].includes(state.module)
          && state.selectedServiceTypeId === SERVICE_WEEK_PANEL_ID && !state.selectedServiceId
          && !isGlobalSearchActive()) renderCurrentServiceModuleDetail();
      });
    }
    return renderLoadingDetail();
  }
  let busy = false;
  const deletedNotices = new Set();
  let entryToken = 0;
  const invalidate = () => { entryToken += 1; };
  let editRevision = 0;
  document.addEventListener("input", () => { editRevision += 1; }, true);
  document.addEventListener("change", () => { editRevision += 1; }, true);
  function blockedReason() {
    if (isPresenterOutputWindowOpen() || state.presenter.outputPendingAt) return "송출 중에는 DB 갱신을 보류합니다. 현재 화면은 유지됩니다.";
    if (document.querySelector('[data-input-status="error"]')) return "저장에 실패한 입력이 있어요. 해당 입력을 다시 저장한 뒤 새로고침해 주세요.";
    if (pendingSundayEditSync.size) return "연결된 예배에 반영하지 못한 변경이 남아 있어요. 해당 예배를 저장해 동기화를 완료해 주세요.";
    const pendingText = [...document.querySelectorAll('[data-service-item-field]')].some(field =>
      isDeferredServiceTextInput(field) && field.dataset.initialValue !== undefined
      && field.value !== field.dataset.initialValue);
    if (pendingText) return "미저장 입력이 있어요. 현재 입력을 유지합니다.";
    const pendingFeedback = [...document.querySelectorAll('[data-input-status="modified"]')].some(node => {
      const editor = node.closest('.svc-board-subgroup-control-item');
      if (!editor) return true;
      const fields = [...editor.querySelectorAll('[data-service-item-field]')];
      // Only dismiss feedback when every field has a known, unchanged text baseline.
      return !fields.length || fields.some(field => !isDeferredServiceTextInput(field)
        || field.dataset.initialValue === undefined || field.value !== field.dataset.initialValue);
    });
    if (hasDirtyChanges({ reconcile: true })
      || state.dirtyServiceElementIds.size || state.dirtyServiceStructureIds.size || state.dirtyServiceTypeIds.size
      || Object.values(state.presenterPreparationDrafts).some(value => String(value || "").trim())
      || [...worshipSetlistLeaderDrafts.values()].some(draft => draft.saving || cleanServiceAssignee(draft.value) !== draft.original)
      || pendingFeedback) {
      return "미저장 입력이 있어요. 현재 입력을 유지합니다.";
    }
    if (state.saving || state.loading || activeServiceSavePromise || songLoadPromise || serviceDataLoadPromise
      || calendarLoadPromise || linkedSongLoadPromises.size || serviceItemLoadPromises.size
      || presenterServiceHydrationPromises.size || worshipPresenterSlideLoadPromises.size
      || state.presenterPreparationApplyingServiceIds.size
      || document.querySelector('[data-input-status="saving"]')) {
      return "저장 또는 불러오기가 진행 중이에요. 현재 화면은 유지됩니다.";
    }
    return "";
  }

  async function fetchSnapshot(serviceId) {
      const ids = [serviceId];
      const fullServices = await fetchSupabaseBatches(ids, batch => fetchSupabasePaged("mindex_worship_services", "*", q => q.in("id", batch).order("id")));
      const sections = await fetchSupabaseBatches(ids, batch => fetchSupabasePaged("mindex_worship_sections", WORSHIP_SECTION_LIST_SELECT, q => q.in("service_id", batch).order("sort_order").order("id")));
      const elementSelect = await worshipElementListSelect();
      const elements = await fetchSupabaseBatches(sections.map(row => row.id), batch => fetchSupabasePaged("mindex_worship_elements", elementSelect, q => q.in("section_id", batch).order("sort_order").order("id")));
      const slides = await fetchSupabaseBatches(ids, batch => fetchSupabasePaged("mindex_worship_presenter_slides", "*", q => q.in("service_id", batch).order("section_order").order("element_order").order("slide_order")));
      return { ids, fullServices, sections, elements, slides };
  }
  function applySnapshot(snapshot) {
    const full = new Map(snapshot.fullServices.map(row => [row.id, normalizeWorshipService(row)]));
    state.services = state.services.map(row => full.get(row.id) || row);
      const ids = new Set(snapshot.ids);
      const sectionIds = new Set([...state.worshipSections.filter(row => ids.has(row.service_id)), ...snapshot.sections].map(row => row.id));
      state.worshipSections = [...state.worshipSections.filter(row => !ids.has(row.service_id)), ...snapshot.sections];
      state.worshipElements = [...state.worshipElements.filter(row => !sectionIds.has(row.section_id)), ...snapshot.elements];
      const grouped = groupWorshipElements(snapshot.sections, snapshot.elements);
      const hidden = new Set(snapshot.elements.filter(row => row.config?.hiddenInPresentation || row.config?.hidden_in_presentation || row.config?.hidden).map(row => row.id));
      const slides = groupWorshipPresenterSlides(snapshot.slides, hidden);
      for (const id of ids) {
        const service = state.services.find(row => row.id === id);
        state.serviceItems[id] = service ? projectWorshipServiceItemsFromTemplate(service, grouped[id] || []) : [];
        state.loadedWorshipServiceIds.add(id);
        state.worshipPresenterSlides[id] = slides[id] || [];
        state.loadedWorshipPresenterServiceIds.add(id);
        presenterSlideBuildCache.delete(id);
      }

    captureCleanFingerprint("service");
  }
  async function check(serviceId, token = entryToken, { background = false, committed = false } = {}) {
    const focusedInput = () => background && departmentRefreshBlocked();
    if (token !== entryToken || !serviceId || busy || !state.client || !["service", "presenter"].includes(state.module)
      || state.selectedServiceId !== serviceId || blockedReason() || focusedInput()) return false;
    const context = () => JSON.stringify([state.module, state.selectedServiceId, presenterViewServiceId()]);
    const before = context(), revision = editRevision, model = dirtyModuleFingerprint("service"), client = state.client;
    busy = true;
    try {
      let snapshot;
      const safe = () => state.client === client && token === entryToken && before === context() && revision === editRevision
        && model === dirtyModuleFingerprint("service") && !blockedReason() && !focusedInput();
      if (!safe()) return false;
      if (background) {
        const atomic = await worshipAtomicClient();
        if (!safe() || atomic.pending(serviceId)) return false;
        const loaded = state.loadedWorshipServiceIds.has(serviceId)
          && !state.services.find(service=>service.id===serviceId)?._worshipSourceRefPartial;
        const previousRevision = loaded ? atomic.baselineRevision(serviceId) : null;
        const {status, aggregate} = await atomic.readIfChanged(serviceId, previousRevision, {
          direct: committed && globalThis.MINDEX_BACKEND === 'd1',
        });
        if (!safe()) return false;
        if (status === "missing") {
          const key = `${state.config.url}:${serviceId}`;
          if (!deletedNotices.has(key)) showToast("다른 곳에서 삭제된 예배예요. 현재 화면은 유지됩니다. 예배 목록에서 다시 확인해 주세요.", "error");
          deletedNotices.add(key);
          return true;
        }
        if (status === "unchanged") return true;
        // Adopt this exact snapshot only after every interaction guard is rechecked.
        atomic.adoptRemote(serviceId, aggregate);
        snapshot = { ids: [serviceId], fullServices: [aggregate.service], sections: aggregate.sections,
          elements: aggregate.elements, slides: [] };
      } else {
        snapshot = await fetchSnapshot(serviceId);
        if (!safe()) return false;
      }
      if (!snapshot.fullServices.length) return false;
      const viewport = captureDetailViewportSnapshot();
      const selectedId = Number.isInteger(state.selectedServiceItemIndex)
        ? getServiceItems(serviceId)[state.selectedServiceItemIndex]?.id : null;
      applySnapshot(snapshot);
      if (selectedId) {
        const nextIndex = getServiceItems(serviceId).findIndex(item => item.id === selectedId);
        state.selectedServiceItemIndex = nextIndex >= 0 ? nextIndex : null;
      }
      render();
      restoreDetailViewportSnapshot(viewport);
      return true;
    } catch (error) {
      console.error("[Service entry]", error);
      if (!background && token === entryToken && before === context()) showToast("최신 예배를 확인하지 못했어요. 현재 내용은 유지됩니다.", "error");
      return false;
    } finally { busy = false; }
  }
  async function enter(serviceId, { background = false } = {}) {
    const token = ++entryToken, revision = editRevision;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (token !== entryToken || revision !== editRevision || state.selectedServiceId !== serviceId
        || !["service", "presenter"].includes(state.module)) return false;
      const reason = blockedReason();
      if (reason && !reason.startsWith("저장 또는 불러오기")) return false;
      if (!busy && !reason) return check(serviceId, token, { background });
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return false;
  }
  window.MINDEX_SERVICE_ENTRY = { check, enter, invalidate, homeCards, homePreview, pickHomePreview, prepareInitialReads, hasInitialLists, readInitialLists, initialElementIds, dashboardLoadState, readHomeOverviewTotals, readServiceRows };
})();

// Controller home, annual settings and worship background selection.
function renderHomeList() {
  renderServiceList();
}

function renderModuleSidebarContext() {
  refs.songCount.textContent = "";
  refs.songList.innerHTML = `
    <div class="service-sidebar">
      <nav class="service-sidebar-section" aria-label="운영">
        <div class="service-sidebar-head"><span>운영</span></div>
        <div class="service-sidebar-stack service-sidebar-stack--navigation">
        ${OPERATIONS_MODULES.map(([moduleName, label]) => `
          <button class="service-type-row${state.module === moduleName ? " active" : ""}" type="button" data-home-module="${moduleName}" aria-current="${state.module === moduleName ? "page" : "false"}">
            <span>${label}</span>
          </button>
        `).join("")}
        </div>
      </nav>
    </div>`;
  finishListRender();
}

function renderHomeDetail() {
  if (isGlobalSearchActive()) {
    renderHomeSearchDetail();
    return;
  }
  if (state.selectedServiceTypeId === SERVICE_LIST_PANEL_ID) {
    renderServiceListDetail();
    return;
  }
  if (state.selectedServiceTypeId === SERVICE_SETLIST_ARCHIVE_PANEL_ID) {
    renderServiceSetlistArchiveDetail();
    return;
  }
  if (state.selectedServiceTypeId === SERVICE_WEEK_PANEL_ID) {
    renderServiceDashboard();
    return;
  }
  renderHomeStart();
}

function homeBibleEditionNames(rows) {
  return [...rows].sort(sortBibleTranslations).map(row => {
    const name = String(row.name || row.label || row.id || "");
    if (/^(King James Version(?: \(CrossWire 1769\))?|KJV)$/i.test(name)) return "KJV";
    if (/^(American Standard Version|ASV)$/i.test(name)) return "ASV";
    return name;
  }).filter(Boolean);
}

async function loadHomeOverviewStats({ force = false } = {}) {
  if (!canUseClientData() || typeof state.client?.from !== "function") return;
  const client = state.client;
  if (homeOverviewStats?.client !== client) homeOverviewStats = { client, songs:null, editions:null, names:[], errors:{}, readAt:0, promise:null };
  const stats = homeOverviewStats;
  if (stats.promise) return stats.promise;
  if (!force && stats.readAt && Date.now() - stats.readAt < 60000) return;
  const refresh = () => {
    if (state.client === client && state.module === "home" && refs.detailPane.querySelector(".home-overview") && !isGlobalSearchActive()) renderHomeStart();
  };
  const current = () => state.client === client && homeOverviewStats === stats;
  const { songs, editions } = window.MINDEX_SERVICE_ENTRY.readHomeOverviewTotals(client);
  stats.promise = Promise.allSettled([
    songs.then(result => {
      if (!current()) return;
      stats.errors.songs = Boolean(result.error) || !Number.isInteger(result.count) || result.count < 0;
      if (!stats.errors.songs) stats.songs = result.count;
    }).catch(() => { if (current()) stats.errors.songs = true; }).finally(refresh),
    editions.then(result => {
      if (!current()) return;
      stats.errors.editions = Boolean(result.error) || !Array.isArray(result.data);
      if (!stats.errors.editions) {
        const rows = result.data.filter(row => row.canonical_source);
        stats.editions = rows.length;
        stats.names = homeBibleEditionNames(rows);
      }
    }).catch(() => { if (current()) stats.errors.editions = true; }).finally(refresh),
  ]).finally(() => {
    stats.readAt = Date.now();
    stats.promise = null;
  });
  return stats.promise;
}

function openOperationsAdmin() {
  if (!state.client?.rpc || document.querySelector(".ops-settings")) return;
  const client=state.client, dialog=document.createElement("dialog");
  dialog.className="ops-settings";
  dialog.setAttribute("aria-labelledby","ops-heading");
  const features={autoCreate:"예배 자동 생성",special:"추가 예배 규칙",styles:"송출 스타일",layouts:"주보 지면"};
  const areas={special:"예배 규칙",styles:"송출 디자인",bulletins:"주보 양식",closing:"폐회 이미지",waitingVideos:"대기 영상",manuals:"매뉴얼",calendar:"교회력"};
  dialog.innerHTML=`
    <header><h2 id="ops-heading">운영 설정</h2><button class="btn secondary" data-close>닫기</button></header>
    <div class="ops-access">
      <label>적용 연도<input type="number" min="2000" max="2199" value="${new Date(Date.now()+32400000).getUTCFullYear()}" data-year></label>
      <label>운영 관리 키<input type="password" autocomplete="off" data-key></label>
      <button class="btn primary" data-load>조회</button>
    </div>
    <p role="status">관리 키는 이 창을 닫으면 지워져요.</p>
    <fieldset hidden>
      <legend>기능 사용</legend>
      <div class="ops-flags">${Object.entries(features).map(([key,title])=>`<label><input type="checkbox" data-flag="${key}"> ${title}</label>`).join("")}</div>
      <div class="ops-tools"><select aria-label="설정 영역" data-area>${Object.entries(areas).map(([k,v])=>`<option value="${k}">${v}</option>`).join("")}</select>
      <button class="btn secondary" data-example>예시 보기</button><button class="btn secondary" data-compare>변경 비교</button></div>
      <div data-builder></div><p data-tip></p><pre hidden data-sample></pre>
      <textarea aria-label="설정 JSON" spellcheck="false"></textarea>
      <div class="ops-tools"><button class="btn primary" data-save>변경 저장</button>
        <select aria-label="버전 이력" data-history></select>
        <button class="btn secondary" data-view>이력 비교</button>
        <button class="btn secondary" disabled data-restore>이 버전 복원</button>
      </div>
      <pre hidden data-diff></pre>
    </fieldset>`;
  const el=s=>dialog.querySelector(s), year=el("[data-year]"), key=el("[data-key]"), area=el("[data-area]");
  const box=el("textarea"), history=el("[data-history]"), sample=el("[data-sample]"), diff=el("[data-diff]");
  const status=msg=>el("[role=status]").textContent=msg;
  const pretty=v=>JSON.stringify(v,null,2);
  let active=null, draft={}, current=area.value, busy=false, dirty=false, compared=null;
  const invalidate=()=>{compared=null;el("[data-restore]").disabled=true;diff.hidden=true};
  const edited=()=>{dirty=true;invalidate()};
  function sync() {
    const value=JSON.parse(box.value);
    if(current==="calendar"){
      if(!value||Array.isArray(value)||typeof value!=="object"||Object.keys(value).some(k=>!["advent","events","exclude","themeWeeks"].includes(k)))throw Error("교회력 항목을 확인해 주세요.");
      for(const k of ["advent","events","exclude","themeWeeks"])delete draft[k];
      Object.assign(draft,value);
    }else draft[current]=value;
  }
  function buildControls(){
    const container=el("[data-builder]");
    container.replaceChildren();
    const fields={};
    function add(name,label,choices,initial=""){
      const wrap=document.createElement("label"),field=document.createElement(Array.isArray(choices)?"select":"input");
      wrap.textContent=label;field.dataset.input=name;
      if(Array.isArray(choices))for(const item of choices)field.add(Array.isArray(item)?new Option(item[1],item[0]):new Option(item,item));
      else field.type=choices;
      if(initial!=="")field.value=initial;
      if(choices==="date"){field.min=active.year+"-01-01";field.max=active.year+"-12-31"}
      if(choices==="number")field.step="any";
      wrap.append(field);container.append(wrap);fields[name]=field;
      return field;
    }
    if(current==="manuals"){
      window.MindexManualContent.editor(container,box,draft.manuals||{},edited);
      return;
    }
    if(current==="special"){
      add("date","예배일","date");
      add("effect","적용 방식",[["all","온세대"],["regular","일반 3부"],["monthly","월삭"],["3355","삼삼오오"],["culture","문화예배"],["district-union","구역연합"],["skip","금요 제외"],["young-adult","청년부 제외"],["children","어린이부 제외"],["youth","청소년부 제외"]]);
    }else if(current==="waitingVideos"){
      const mode=add("mode","적용 기준",[["default","기본"],["spring","봄"],["summer","여름"],["autumn","가을"],["winter","겨울"],["S1","대림"],["S2","성탄"],["S3","주현"],["S4","종려·고난"],["S5","부활"],["S6","성령강림"],["SH","맥추"],["ST","추수감사"],["date","특정일"]]);
      const date=add("date","예배일","date",active.year+"-01-01");
      const url=add("url","MP4 HTTPS 주소","url");
      function update(){
        date.disabled=mode.value!=="date";
        url.value=JSON.parse(box.value || "{}")[date.disabled?mode.value:date.value] || "";
      }
      mode.onchange=date.onchange=update;
      date.disabled=true;url.value=draft.waitingVideos?.default || "";
    }else if(current==="closing"){
      add("url","폐회 이미지 HTTPS 주소","url",draft.closing?.url || "");
    }else if(current==="styles"){
      add("kind","화면",[["lyrics","가사"],["ready","풀스크린 · 환영 대기 화면"],["scripture","말씀"],["title","제목"],["song-title","곡 제목"],["title-assignee","담당자"],["component","본문"]]);
      add("font","글꼴",[["","유지"],"sans-serif","serif","system-ui","Paperlogy"]);
      add("color","색상 (#RRGGBB)","text");
      const weights=[["","유지"],"400","500","600","700","800"];
      const readingFields=[add("headerWeight","장절·번역본 굵기",weights),add("bodyWeight","성경 본문 굵기",weights)];
      fields.kind.onchange=()=>readingFields.forEach(f=>f.parentElement.hidden=fields.kind.value!=="scripture");
      fields.kind.onchange();
      for(const [k,label] of Object.entries({size:"크기 %",padding:"여백 %",x:"가로 이동 %",y:"세로 이동 %"}))add(k,label,"number");
    }else if(current==="bulletins"){
      const department=add("dept","부서",[["young-adult","청년부"],["children","어린이부"],["youth","청소년부"]]);
      add("name","양식 이름","text");
      add("from","시작일","date",active.year+"-01-01");
      add("until","종료일","date",active.year+"-12-31");
      const design=add("design","디자인",[]),frame=add("frame","요소",[]);
      design.onchange=()=>frame.replaceChildren(...window.MindexBulletin.layoutFrames(design.value).map(id=>new Option(id,id)));
      department.onchange=()=>{
        const choices={"young-adult":["simple","editorial"],children:["children-forest","children"],youth:["youth-tov","simple"]};
        design.replaceChildren(...[...choices[department.value],"swiss-"+department.value].map(id=>new Option(id,id)));design.onchange();
      };
      department.onchange();
      for(const [k,label] of Object.entries({x:"가로 mm",y:"세로 mm",w:"너비 mm",h:"높이 mm"}))add(k,label,"number");
    }else{
      add("date","날짜","date");add("label","일정 이름","text");
      add("theme","주간 배경 (주일)",[["","일정만 추가"],["default","일반 배경"],["S1","대림"],["S2","성탄"],["S3","주현"],["S4","종려·고난"],["S5","부활"],["S6","성령강림"],["SH","맥추"],["ST","추수"],["reset","자동 선택"]]);
    }
    const apply=document.createElement("button");
    apply.className="btn secondary";apply.textContent="편집본에 반영";apply.dataset.apply="";
    container.append(apply);
    apply.onclick=()=>run(()=>{
      checkYear();
      const value=JSON.parse(box.value);
      const input=Object.fromEntries(Object.entries(fields).map(([k,f])=>[k,f.value.trim()]));
      const {date,effect,kind,dept,from,until,name,design,frame}=input;
      for(const f of Object.values(fields))if(f.type==="date"&&(!f.value||!f.checkValidity()))throw Error("해당 연도의 날짜를 선택해 주세요.");
      const numeric=keys=>Object.fromEntries(keys.filter(k=>input[k]!=="").map(k=>[k,Number(input[k])]));
      if(current==="special"){
        const sunday=["all","regular","young-adult","children","youth"].includes(effect);
        if(parseLocalDate(date).getDay()!==(sunday?0:5))throw Error(sunday?"주일을 선택해 주세요.":"금요일을 선택해 주세요.");
        value.push({date,...(["all","regular"].includes(effect)?{all:effect==="all"}:sunday?{skip:[effect]}:{friday:effect})});
      }else if(current==="waitingVideos"){
        const key=input.mode==="date"?date:input.mode;
        if(input.url)value[key]=input.url;
        else delete value[key];
      }else if(current==="closing"){
        if(input.url)value.url=input.url;
        else delete value.url;
      }else if(current==="styles"){
        value[kind]={...value[kind],...numeric(["size","x","y","padding"])};
        if(kind==="scripture")Object.assign(value[kind],numeric(["headerWeight","bodyWeight"]));
        for(const k of ["font","color"])if(input[k])value[kind][k]=input[k];
      }else if(current==="bulletins"){
        if(!name||from>until)throw Error("양식 이름과 적용 기간을 확인해 주세요.");
        const layouts=((value[dept]??={}).layouts??=[]);
        let layout=layouts.find(l=>l.name===name&&l.from===from&&l.until===until);
        if(!layout){layout={name,from,until,design,frames:[]};layouts.push(layout);layouts.sort((a,b)=>a.from.localeCompare(b.from))}
        if(layout.design!==design)throw Error("기존 양식의 디자인을 선택해 주세요.");
        let patch=layout.frames.find(f=>f.id===frame);
        if(!patch){patch={id:frame};layout.frames.push(patch)}
        Object.assign(patch,numeric(["x","y","w","h"]));
      }else{
        if(input.theme){
          if(parseLocalDate(date).getDay()!==0)throw Error("테마를 시작할 주일을 선택해 주세요.");
          if(input.theme==="reset")delete value.themeWeeks?.[date];
          else (value.themeWeeks??={})[date]=input.theme;
        }else if(!input.label)throw Error("일정 이름을 입력해 주세요.");
        if(input.label)(value.events??=[]).push({date,label:input.label});
      }
      box.value=pretty(value);edited();status("편집본에 반영했어요. 변경 비교 후 저장해 주세요.");
    });
  }
  function display(){
    box.hidden=current==="manuals";
    buildControls();
    const y=active.year;
    const examples={
      special:[{weekday:0,week:3,contains:"연합",all:true,skip:["children"]},{weekday:5,week:3,friday:"3355"}],
      styles:{lyrics:{font:"sans-serif",size:4,color:"#ffffff",x:0,y:-2,padding:3,align:"center"}},
      bulletins:{"young-adult":{profile:{brand:"청년부"},layouts:[{name:"상반기",from:y+"-01-01",until:y+"-06-30",design:"simple",frames:[{id:"news",x:12,y:35,w:110,h:85,size:11}]}]}},
      manuals:{versions:[{category:"주요 버전",title:"1.5.0 Epiphany",items:["예배 자동 생성과 연도별 운영 설정을 서버에서 관리하고, 예배 편집과 송출 안정성을 개선했습니다."]}]},
      waitingVideos:{spring:"https://example.org/spring.mp4"},
      closing:{url:"https://example.org/"+y+".png"},
      calendar:{events:[{date:y+"-05-01",label:"기념일"}],exclude:[]}
    };
    const tips={special:"요일은 일요일 0부터 토요일 6까지예요. 조건이 겹치면 뒤의 유형을 쓰고 제외 목록은 합쳐요.",
      styles:"풀스크린 대기 화면 ready · 가사 lyrics · 성경 scripture · 제목 title. 크기와 가로 이동은 화면 너비 %, 세로 이동은 높이 %예요.",
      bulletins:"부서별 기간과 디자인, 요소 위치를 mm로 입력해요. 저장된 주보와 초안은 유지돼요.",
      manuals:"편집할 문서와 제목을 고르세요. 일반 본문은 한 줄에 한 항목씩, 표와 순서는 JSON으로 편집합니다. 복원은 해당 연도의 전체 설정에 적용됩니다.",
      waitingVideos:"크로마키 전용 · 개별 영상 → 특정일 → 절기 주간 → 계절(3·6·9·12월 시작) → 기본 순입니다. 주소를 비우고 반영하면 해당 지정이 해제됩니다.",
      closing:"예배 연도별 16:9 PNG·JPG·WebP 주소를 입력하세요. 비우면 기존 기본 이미지를 사용해요.",
      calendar:"events에 일정을 추가하고 exclude에 자동 절기를 숨길 날짜를 입력해요."};
    el("[data-tip]").textContent=tips[current];
    sample.textContent=pretty(examples[current]);
    sample.hidden=true;
    box.value=pretty(current==="calendar"?Object.fromEntries(["advent","events","exclude","themeWeeks"].filter(k=>k in draft).map(k=>[k,draft[k]])):draft[current]??(current==="special"?[]:{}));
    invalidate();
  }
  function compare(before,after,label){
    const changes=[];
    function walk(a,b,path){
      if(JSON.stringify(a)===JSON.stringify(b))return;
      if(a&&b&&typeof a==="object"&&typeof b==="object"){
        for(const k of new Set([...Object.keys(a),...Object.keys(b)]))walk(a[k],b[k],path?path+"."+k:k);
      }else changes.push(path+"\n− "+(pretty(a)??"없음")+"\n+ "+(pretty(b)??"없음"));
    }
    walk(before,after,"");
    diff.textContent=label+"\n"+(changes.join("\n\n")||"변경 없음");diff.hidden=false;
  }
  async function request(action,extra={}){
    const {data,error}=await client.rpc("save_operations_policy_v1",{action,year:Number(year.value),key:key.value,...extra});
    if(error)throw Error(error.message||"설정 요청에 실패했어요.");
    if(state.client!==client||!dialog.open||data.year!==Number(year.value))throw Error("연결을 확인해 주세요.");
    return data;
  }
  function adopt(data,saved){
    active=data;draft=structuredClone(data.rules);dirty=false;
    el("fieldset").hidden=false;
    dialog.querySelectorAll("[data-flag]").forEach(input=>input.checked=draft.features?.[input.dataset.flag]!==false);
    history.replaceChildren(...data.history.map(row=>new Option("v"+row.revision+" · "+new Date(row.saved*1000).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"}),row.revision)));
    if(data.history.length)history.add(new Option("설정 전 기본값",0));
    if(history.options.length>1)history.selectedIndex=1;
    display();
    status(data.year+"년 · v"+data.revision+(saved?" 저장 완료. 서버에서 다시 확인했어요. 송출 종료 후 앱을 다시 열어 반영해 주세요.":" 설정을 불러왔어요."));
  }
  async function run(fn){
    if(busy)return;
    busy=true;el("fieldset").disabled=true;year.disabled=key.disabled=el("[data-load]").disabled=true;
    try{await fn()}catch(e){status(e instanceof SyntaxError?"JSON 형식을 확인해 주세요.":e.message)}
    finally{busy=false;el("fieldset").disabled=false;year.disabled=key.disabled=el("[data-load]").disabled=false}
  }
  box.oninput=edited;
  dialog.querySelectorAll("[data-flag]").forEach(input=>input.onchange=()=>{
    (draft.features??={})[input.dataset.flag]=input.checked;edited();
  });
  area.onchange=()=>{try{sync();current=area.value;display()}catch{area.value=current;status("현재 영역의 JSON 형식을 확인해 주세요.")}};
  year.oninput=invalidate;history.onchange=invalidate;
  el("[data-example]").onclick=()=>sample.hidden=!sample.hidden;
  el("[data-load]").onclick=()=>run(async()=>{
    if(dirty&&!confirm("저장하지 않은 변경을 버리고 다시 조회할까요?"))return;
    adopt(await request("read"),false);
  });
  function checkYear(){
    if(!active||active.year!==Number(year.value))throw Error("변경한 연도를 먼저 조회해 주세요.");
  }
  el("[data-compare]").onclick=()=>run(()=>{checkYear();sync();compare(active.rules,draft,"현재 설정 → 편집한 설정")});
  el("[data-view]").onclick=()=>run(async()=>{
    checkYear();invalidate();
    if(!history.value)throw Error("저장된 이력이 없어요.");
    const version=Number(history.value);
    const old=version?(await request("read",{revision:version})).rules:{};
    compare(active.rules,old,"현재 설정 → v"+version);
    compared=version;el("[data-restore]").disabled=version===active.revision;
  });
  function save(restore){
    return run(async()=>{
      checkYear();
      if(restore&&compared===null)return;
      if(!restore){
        sync();
        for(const b of Object.values(draft.bulletins||{}))for(const layout of b.layouts||[]){
          const ids=window.MindexBulletin.layoutFrames(layout.design);
          for(const f of layout.frames)if(!ids.includes(f.id))throw Error("지면 요소를 확인해 주세요. "+ids.join(", "));
        }
        compare(active.rules,draft,"현재 설정 → 편집한 설정");
      }
      if(!confirm(active.year+"년 "+(restore?"전체 설정을 비교한 버전으로 복원할까요? 미저장 변경은 사라져요.":"설정을 저장할까요?")))return;
      const result=await request(restore&&compared?"restore":"save",{expected:active.revision,...(restore&&compared?{revision:compared}:{rules:restore?{}:draft})});
      const verified=await request("read");
      if(result.revision!==verified.revision||pretty(result.rules)!==pretty(verified.rules))throw Error("저장 이후 새 변경이 있어요. 다시 조회해 주세요.");
      (state.annualPlans??={})[verified.year]={...state.annualPlans[verified.year],waitingVideos:verified.rules.waitingVideos||{}};
      window.MindexManualContent?.adopt(client,verified.year,verified.rules.manuals||{});
      adopt(verified,true);
    });
  }
  el("[data-save]").onclick=()=>save(false);el("[data-restore]").onclick=()=>save(true);
  function close(){if(!busy&&(!dirty||confirm("저장하지 않은 변경을 버릴까요?")))dialog.close()}
  dialog.oncancel=e=>{e.preventDefault();close()};el("[data-close]").onclick=close;
  dialog.onclose=()=>{key.value="";dialog.remove()};
  document.body.append(dialog);dialog.showModal();key.focus();
}

function renderHomeStart() {
  const now = new Date();
  const stats = homeOverviewStats?.client === state.client ? homeOverviewStats : null;
  const songCount = stats?.songs ?? (songCatalogLoaded ? groupPraiseSongs(state.songs.filter(isSelectablePraiseSong)).length : null);
  const editionCount = stats?.editions ?? (state.bibleTranslations.length ? state.bibleTranslations.length : null);
  const worshipCards = window.MINDEX_SERVICE_ENTRY.homeCards(now);
  const calendarName = state.calendarLoaded && !state.calendarError ? String(state.calendarData.find(row => row.date === toLocalDateStr(now))?.liturgical || "").trim() : "";
  const modules = [
    ...worshipCards,
    {id:"praise", label:"찬양", icon:"music", value:songCount != null ? `${formatCount(songCount)}곡` : "—", unit:"",
      detail:stats?.errors.songs ? "곡 수를 불러오지 못했습니다." : songCount != null ? "" : "곡 수 조회 중…", retry:stats?.errors.songs},
    {id:"scripture", label:"말씀", icon:"book-open", value:editionCount != null ? `${editionCount}개 역본` : "—", unit:"",
      detail:stats?.errors.editions ? "역본 수를 불러오지 못했습니다." : editionCount != null ? "" : "역본 수 조회 중…", retry:stats?.errors.editions},
  ];
  refs.detailPane.innerHTML = `
    <main class="home-start" aria-label="홈">
      <header class="home-start-header"><div><h1>MINDEX</h1><p>Ministry Index</p></div>
        <div class="home-header-context"><time datetime="${toLocalDateStr(now)}">${now.getFullYear()}년 ${now.getMonth()+1}월 ${now.getDate()}일 ${serviceWeekdayLabel(now)}</time>
          ${calendarName ? `<button class="home-calendar-context" type="button" data-home-module="calendar"><i data-lucide="calendar-days"></i><span>${escapeHtml(calendarName)}</span></button>` : ""}
        </div>
      </header>
      <div class="home-overview">
        ${modules.map(module => `<section class="home-module" aria-labelledby="home-${module.id}-heading">
          <h2 id="home-${module.id}-heading"><button type="button" data-home-module="${module.id}"><span><i data-lucide="${module.icon}"></i>${module.label}</span><i data-lucide="arrow-right"></i></button></h2>
          <div class="home-module-value">${escapeHtml(module.value)}${module.unit ? `<span>${escapeHtml(module.unit)}</span>` : ""}</div>
          ${module.detail ? `<p class="home-module-detail">${escapeHtml(module.detail)}</p>` : ""}${module.retry ? '<button class="btn secondary" type="button" data-home-overview-retry>다시 조회</button>' : ""}
        </section>`).join("")}
        <section class="home-module home-module--operations" aria-labelledby="home-operations-heading">
          <h2 id="home-operations-heading"><button type="button" data-home-module="operations"><span><i data-lucide="notebook-tabs"></i>운영</span><i data-lucide="arrow-right"></i></button></h2>
          <div class="home-operations-content"><nav aria-label="운영 메뉴">${OPERATIONS_MODULES.map(([id,label]) => `<button class="btn secondary" type="button" data-home-module="${id}">${escapeHtml(label)}</button>`).join("")}${["d1","local-d1"].includes(window.MINDEX_BACKEND)?'<button class="btn secondary" type="button" data-ops-settings>운영 설정</button>':""}</nav>
          </div>
        </section>
      </div>
      ${window.MindexOfflineWorship?.browseButton() || ""}
      ${renderHomeRecentWork()}
    </main>`;
  refreshIcons();
  void loadHomeOverviewStats();
}

function retryGlobalPraiseSearch() {
  globalPraiseSearchError = "";
  renderSearchResultsForCurrentModule();
}

function renderHomeSearchDetail() {
  const waiting = !songCatalogLoaded && !songCatalogSummaryLoaded && Boolean(globalPraiseSearchLoad);
  const results = getGlobalSearchResults();
  const total = results.praise.length + results.scripture.length + results.service.length;
  refs.detailPane.innerHTML = `
    <div class="home-search-screen">
      <header class="home-search-head">
        <span>검색</span>
        <strong>${escapeHtml(state.search.trim())}</strong>
        <small>${waiting && !total ? "검색 중…" : formatCount(total)+"개 결과"}</small>
      </header>
      ${total || waiting || globalPraiseSearchError ? `
        <div class="home-search-results">
          ${renderGlobalSearchSections(results)}
        </div>
      ` : `
        <div class="empty-detail">
          <div class="empty-detail-inner">
            <h2>검색 결과 없음</h2>
            <p>다른 검색어로 찾아보세요.</p>
          </div>
        </div>
      `}
    </div>
  `;
  refs.detailPane.querySelector("[data-global-praise-retry]")?.addEventListener("click",retryGlobalPraiseSearch);
  refreshIcons();
}

function selectWorshipBackgroundTarget(fileName) {
  const manager = refs.detailPane.querySelector(".background-manager");
  const select = manager?.querySelector("[data-background-target]");
  if (!select || !fileName) return;
  select.value = fileName;
  if (select.value !== fileName) return;
  // Never carry an unregistered upload over to a different target.
  if (state.selectedWorshipBackgroundFile !== fileName) manager.querySelector("input[data-background-file]").value = "";
  state.selectedWorshipBackgroundFile = fileName;
  for (const button of manager.querySelectorAll(".background-toolbar button[data-background-file]")) {
    button.dataset.backgroundFile = fileName;
    if (button.dataset.backgroundAction === "download") {
      button.disabled = !state.worshipBackgroundRegistry[fileName] && !WORSHIP_BACKGROUND_STATIC_FILES.has(fileName);
    }
  }
  manager.querySelector(".background-path-row").innerHTML =
    `<span>${escapeHtml(worshipBackgroundPath(fileName))}</span>${renderWorshipBackgroundStatus(fileName)}`;
  for (const tile of manager.querySelectorAll("[data-background-select]")) {
    tile.closest(".background-tile").classList.toggle("active", tile.dataset.backgroundSelect === fileName);
  }
}

function renderWorshipBackgroundsDetail() {
  const targets = worshipBackgroundTargets();
  const fallbackFileName = currentWorshipBackgroundFileName();
  const selectedFileName = targets.some((target) => target.fileName === selectedWorshipBackgroundFileName())
    ? selectedWorshipBackgroundFileName()
    : fallbackFileName;
  refs.detailPane.innerHTML = `
    <div class="background-manager">
      <header class="background-manager-head">
        <div>
          <span>예배</span>
          <h2>배경</h2>
        </div>
        <button class="reference-new-btn secondary" type="button" data-background-action="manifest" ${registeredWorshipBackgroundCount() ? "" : "disabled"}>
          <i data-lucide="file-json"></i>
          <span>Manifest</span>
        </button>
      </header>
      <div class="background-toolbar">
        <label class="background-field">
          <span>대상</span>
          <select data-background-target>
            ${targets.map((target) => `
              <option value="${escapeAttr(target.fileName)}">
                ${escapeHtml(target.fileName)}${target.fileName === fallbackFileName ? " · 현재" : ""}
              </option>
            `).join("")}
          </select>
        </label>
        <label class="background-field background-file-field">
          <span>이미지</span>
          <span class="background-file-control">
            <span class="background-file-button" aria-hidden="true"><i data-lucide="image-up"></i>파일 선택</span>
            <input type="file" accept="image/png,image/*" data-background-file aria-label="등록할 배경 이미지 선택" />
          </span>
        </label>
        <button class="reference-new-btn" type="button" data-background-action="register" data-background-file>
          <i data-lucide="upload"></i>
          <span>등록</span>
        </button>
        <button class="reference-new-btn secondary" type="button" data-background-action="download" data-background-file disabled>
          <i data-lucide="download"></i>
          <span>다운로드</span>
        </button>
      </div>
      <div class="background-path-row"></div>
      <section class="background-grid" aria-label="예배 배경">
        ${targets.map((target) => renderWorshipBackgroundTile(target)).join("")}
      </section>
    </div>
  `;
  selectWorshipBackgroundTarget(selectedFileName);
  refs.detailPane.querySelector(".background-grid").addEventListener("error", ({target}) => {
    if (!target.matches("img[data-original-background]")) return;
    const original = target.dataset.originalBackground;
    delete target.dataset.originalBackground;
    target.src = original;
  }, true);
  refreshIcons();
}

function renderWorshipBackgroundTile(target) {
  const entry = state.worshipBackgroundRegistry[target.fileName];
  const isStatic = WORSHIP_BACKGROUND_STATIC_FILES.has(target.fileName);
  const source = entry?.dataUrl || (isStatic ? presenterPreviewBackgroundSource(target.path) : "");
  const fallback = !entry?.dataUrl && isStatic && source !== target.path
    ? ` data-original-background="${escapeAttr(target.path)}"` : "";
  const canDownload = Boolean(entry) || isStatic;
  return `
    <article class="background-tile">
      <button class="background-preview-button" type="button" data-background-select="${escapeAttr(target.fileName)}" aria-label="${escapeAttr(target.fileName)}">
        ${source
          ? `<img src="${escapeAttr(source)}" alt="" loading="lazy" decoding="async"${fallback} />`
          : `<span>${escapeHtml(target.fileName.replace(/\.(?:jpe?g|png)$/i, ""))}</span>`}
      </button>
      <div class="background-tile-main">
        <strong>${escapeHtml(target.fileName)}</strong>
        <small title="${escapeAttr(entry?.originalName || worshipBackgroundPath(target.fileName))}">${entry?.originalName ? escapeHtml(entry.originalName) : escapeHtml(worshipBackgroundPath(target.fileName))}</small>
        ${entry?.size ? `<em>${escapeHtml(formatFileSize(entry.size))}</em>` : ""}
      </div>
      <div class="background-tile-actions">
        ${renderWorshipBackgroundStatus(target.fileName)}
        <button class="icon-btn quiet" type="button" data-background-action="download" data-background-file="${escapeAttr(target.fileName)}" aria-label="${escapeAttr(target.fileName)} 다운로드" ${canDownload ? "" : "disabled"}>
          <i data-lucide="download"></i>
        </button>
        <button class="icon-btn quiet danger" type="button" data-background-action="clear" data-background-file="${escapeAttr(target.fileName)}" aria-label="${escapeAttr(target.fileName)} 비우기" ${entry ? "" : "disabled"}>
          <i data-lucide="trash-2"></i>
        </button>
      </div>
    </article>
  `;
}

function renderWorshipBackgroundStatus(fileName) {
  if (state.worshipBackgroundRegistry[fileName]) return `<span class="background-status registered">등록됨</span>`;
  if (WORSHIP_BACKGROUND_STATIC_FILES.has(fileName)) return `<span class="background-status static">기본</span>`;
  return `<span class="background-status missing">없음</span>`;
}

function renderHomeVerseText(text) {
  return splitHomeVerseLines(text)
    .map((line) => escapeHtml(line))
    .join("<br />");
}

function renderConnectionEmptyDetail(message = DB_CONNECTION_EMPTY_MESSAGE) {
  const verse = DB_CONNECTION_EMPTY_VERSE;
  const meta = cleanList([verse.reference, message]).join(" · ");
  return `
      <div class="empty-detail">
        <div class="empty-detail-inner">
          <p class="empty-verse">${renderHomeVerseText(verse.text)}</p>
          ${meta ? `<span>${escapeHtml(meta)}</span>` : ""}
          ${window.MindexOfflineWorship?.browseButton() || ""}
        </div>
      </div>
    `;
}

function renderAuthRequiredDetail() {
  const email = state.auth.email || state.auth.user?.email || "";
  return `
      <div class="empty-detail">
        <form class="empty-detail-inner auth-panel" data-auth-form>
          <p class="empty-verse">로그인이 필요합니다</p>
          <span>관리자 계정으로 로그인해야 Mindex 데이터를 열 수 있습니다.</span>
          ${window.MindexOfflineWorship?.browseButton() || ""}
          <label class="auth-field">
            <span>Email</span>
            <input type="email" data-auth-email value="${escapeAttr(email)}" autocomplete="email" placeholder="name@example.com" />
          </label>
          <button class="btn primary" type="submit" data-auth-action="sign-in" ${state.auth.loading ? "disabled" : ""}>
            <i data-lucide="${state.auth.loading ? "loader-2" : "mail"}"></i>
            <span>${state.auth.loading ? "보내는 중..." : "로그인 링크 보내기"}</span>
          </button>
          ${state.auth.message ? `<span class="auth-message">${escapeHtml(state.auth.message)}</span>` : ""}
          ${state.auth.error ? `<span class="auth-message error">${escapeHtml(state.auth.error)}</span>` : ""}
        </form>
      </div>
    `;
}

function renderLoadingRow(message = LOADING_MESSAGE) {
  return `<div class="mindex-loading-row" role="status"><span class="mindex-loading-spinner" aria-hidden="true"></span><span>${escapeHtml(message)}</span></div>`;
}

function renderLoadingDetail() {
  return `<section class="detail-loading-skeleton" aria-busy="true" aria-label="${escapeAttr(LOADING_MESSAGE)}">${renderLoadingRow()}</section>`;
}

function renderLoadingList() {
  return `<div class="sidebar-loading-skeleton" aria-busy="true" aria-label="${escapeAttr(LOADING_MESSAGE)}">${renderLoadingRow()}</div>`;
}

function renderConnectionList(message = DB_CONNECTION_EMPTY_MESSAGE) {
  return renderListEmptyState(CONNECTION_LIST_TITLE, message);
}

function isConnectionUnavailableMessage(message) {
  const text = String(message || "").trim().toLowerCase();
  if (!text) return false;
  return (
    text === DB_CONNECTION_EMPTY_MESSAGE.toLowerCase() ||
    text === "no connection." ||
    text.includes("failed to fetch") ||
    text.includes("networkerror") ||
    text.includes("load failed") ||
    text.includes("supabase connection failed") ||
    text.includes("supabase library did not load") ||
    text.includes("invalid api key") ||
    text.includes("jwt") ||
    text.includes("connection")
  );
}

function renderUnavailableDetail(slot, title, message) {
  const connectionMessage = state.connectionError || (isConnectionUnavailableMessage(message) ? message : "");
  if (connectionMessage) return renderConnectionEmptyDetail(connectionMessage);
  return renderModuleEmptyDetail(slot, title, message, (state.uiVerses[slot] || [])[0] || null);
}

function renderModuleEmptyDetail(slot, title, fallback, verse = moduleUiVerse(slot)) {
  const verseHtml = verse?.text
    ? `
          <p class="empty-verse">${renderHomeVerseText(verse.text)}</p>
          ${verse.reference ? `<span>${escapeHtml(verse.reference)}</span>` : ""}
      `
    : `
          <h2>${escapeHtml(title)}</h2>
          <p>${escapeHtml(fallback)}</p>
      `;
  return `
      <div class="empty-detail">
        <div class="empty-detail-inner">
          ${verseHtml}
        </div>
      </div>
    `;
}
