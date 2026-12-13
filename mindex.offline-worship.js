(() => {
  const desktop = window.mindexElectron;
  if (!desktop?.prepareOfflineWorship || isPresenterOutputRoute()) return;
  const decks = new Map();
  let preparing = "", chooser;

  function browseButton() {
    return '<button class="btn secondary" type="button" data-offline-worship-browse>내려받은 예배</button>';
  }

  function controls(id) {
    if (decks.has(id)) return "";
    return `<button class="btn secondary" type="button" data-offline-worship-prepare="${escapeAttr(id)}" ${preparing ? 'disabled' : ''}>${preparing === id ? "내려받는 중…" : "오프라인 준비"}</button>`;
  }

  function preparingState() {
    for (const button of document.querySelectorAll("[data-offline-worship-prepare]")) {
      button.disabled = Boolean(preparing);
      button.textContent = preparing === button.dataset.offlineWorshipPrepare ? "내려받는 중…" : "오프라인 준비";
    }
  }

  async function prepare(id) {
    if (preparing) return;
    if (hasDirtyChanges() || state.saving || serviceHasPendingTextEdits(id) || isPresenterOutputWindowOpen() || state.presenter.outputPendingAt) {
      showToast("편집 내용을 저장하고 송출을 종료한 뒤 내려받아 주세요.", "info");
      return;
    }
    const service = state.services.find(row => row.id === id);
    if (!service || !canUseClientData()) { showToast("인터넷에 연결한 뒤 내려받아 주세요.", "info"); return; }
    const client = state.client;
    preparing = id;
    preparingState();
    try {
      if (!await MindexPresenterRefresh.refresh(id)) return;
      await MindexPresenterFreshness.verify(id, null, false, false);
      await document.fonts.ready;
      const checkState = () => {
        if (client !== state.client || state.selectedServiceId !== id || hasDirtyChanges() || state.saving ||
            serviceHasPendingTextEdits(id) || isPresenterOutputWindowOpen() || state.presenter.outputPendingAt) {
          throw Error("예배나 편집 상태가 바뀌었어요. 다시 내려받아 주세요.");
        }
      };
      checkState();
      let payload = presenterStatePayload(id);
      const pending = payload.slides.filter(slide => slide.asset?.keynoteHtml && !slide.keynote);
      if (pending.length) {
        await Promise.all(pending.map(({asset}) => loadPresenterKeynoteHtmlManifest(asset.keynoteHtml, asset.original)));
        checkState();
        refreshPresenterKeynoteHtmlCards(id);
        payload = presenterStatePayload(id);
      }
      if (payload.slides.length < 2 || payload.slides.some(slide => slide.missingContent || slide.loadingContent || slide.scripturePending || slide.citationPending)) {
        throw Error("입력하거나 변환할 자료가 남아 있어요. 예배를 확인해 주세요.");
      }
      if (payload.slides.some(slide => slide.pptx?.url)) {
        throw Error("PowerPoint 원본 애니메이션은 오프라인으로 준비할 수 없어요. 이미지나 영상으로 준비해 주세요.");
      }
      const saved = await desktop.prepareOfflineWorship({id, title:serviceNavigationName(service), date:service.date, payload});
      if (!saved) throw Error("예배를 내려받지 못했어요.");
      showToast("오프라인 예배 준비를 마쳤어요.", "info");
    } catch (error) {
      const message = String(error.message || "").replace(/^Error invoking remote method '[^']+': Error: /, "");
      showToast(/^[가-힣]/.test(message) ? message : "예배를 내려받지 못했어요. 연결과 저장 공간을 확인해 주세요.", "error");
    } finally {
      preparing = "";
      preparingState();
    }
  }

  async function browse() {
    if (chooser?.open) return;
    const list = await desktop.listOfflineWorship();
    if (chooser?.open) return;
    chooser = document.createElement("dialog");
    chooser.className = "offline-worship-dialog";
    chooser.innerHTML = `<h2>내려받은 예배</h2><div class="offline-worship-list">${list?.length
      ? list.map(item => `<button class="btn secondary" type="button" data-offline-worship-open="${escapeAttr(item.id)}">${escapeHtml(item.date)} · ${escapeHtml(item.title)}</button>`).join("")
      : "<p>내려받은 예배가 없어요.</p>"}</div><form method="dialog"><button class="btn secondary">닫기</button></form>`;
    const dialog = chooser;
    dialog.addEventListener("close", () => dialog.remove(), {once:true});
    document.body.append(chooser);
    chooser.showModal();
  }

  async function open(id) {
    if (preparing || state.saving || hasDirtyChanges() || isPresenterOutputWindowOpen() || state.presenter.outputPendingAt) {
      showToast("편집 내용을 저장하고 송출을 종료한 뒤 열어 주세요.", "info");
      return;
    }
    const entry = await desktop.openOfflineWorship(id);
    if (!entry) { showToast("파일이 없어 예배를 열 수 없어요. 온라인에서 다시 내려받아 주세요.", "error"); return; }
    if (preparing || state.saving || hasDirtyChanges() || isPresenterOutputWindowOpen() || state.presenter.outputPendingAt) return;
    const key = `offline-${entry.id}`;
    const service = {id:key,date:entry.date,title:entry.title,alias:entry.title,type_id:entry.payload.serviceType,
      _worshipSourceRef:{presenter_output_context:entry.payload.chromakey ? "chromakey" : "clean"}};
    decks.set(key,{service,payload:entry.payload,preparedAt:entry.preparedAt});
    chooser?.close();
    await openNewPageTab({module:"presenter",selectedServiceId:key,presenterServiceId:key});
  }

  function activate(id) {
    const deck = decks.get(id);
    if (!deck) return false;
    const p = state.presenter;
    if (p.serviceId !== id) {
      if (!state.serviceMusic.playing) stopServiceMusicPlayback({clearSource:true,mode:"manual",render:false});
      Object.assign(p,{index:0,jumpDraft:"",safetyBlank:false,liveScripture:{reference:"",draft:"",active:false,slide:null},livePraise:emptyLivePraiseState()});
    }
    Object.assign(p,{serviceId:id,viewServiceId:id,slides:deck.payload.slides,sourceItems:null,sourceSignature:""});
    return true;
  }

  function render() {
    const deck = state.module === "presenter" && decks.get(state.selectedServiceId);
    if (!deck) return false;
    const {service,payload,preparedAt} = deck;
    if (!isPresenterOutputWindowOpen()) activate(service.id);
    const active = state.presenter.serviceId === service.id;
    const index = active ? state.presenter.index : 0;
    refs.detailPane.innerHTML = `<div class="offline-worship-heading"><h2>${escapeHtml(service.title)}</h2>
      <span>오프라인 송출 · ${escapeHtml(new Intl.DateTimeFormat("ko-KR",{dateStyle:"short",timeStyle:"short"}).format(preparedAt))} 기준</span></div>
      ${renderServicePresenterControls(service,payload.slides,active,index)}`;
    setRightSidebarContent(renderPresenterRightSidebar(service,payload.slides,active,index));
    const root = document.getElementById("servicePresenterControls");
    mountDeferredPresenterBoardSections(root,service.id,payload.slides);
    schedulePresenterPreviewLayoutUpdate(root);
    refreshIcons();
    return true;
  }

  document.addEventListener("click",event => {
    const button = event.target.closest("[data-offline-worship-prepare],[data-offline-worship-browse],[data-offline-worship-open]");
    if (!button) return;
    event.preventDefault();
    const {offlineWorshipPrepare,offlineWorshipOpen}=button.dataset;
    const work = offlineWorshipPrepare ? prepare(offlineWorshipPrepare) : offlineWorshipOpen ? open(offlineWorshipOpen) : browse();
    void work.catch(()=>showToast("내려받은 예배를 불러오지 못했어요.", "error"));
  });

  function outputPayload(payload) {
    const saved = decks.get(payload.serviceId)?.payload;
    if (!saved) return payload;
    const {serviceType,serviceTitle,serviceDate,transitionLogo,presentationDesign,chromakey,outputTheme,backgroundImage,backgroundImages} = saved;
    return {...payload,serviceType,serviceTitle,serviceDate,transitionLogo,presentationDesign,chromakey,outputTheme,backgroundImage,backgroundImages};
  }

  window.MindexOfflineWorship = {
    browseButton,controls,activate,render,has:id=>decks.has(id),
    service:id=>decks.get(id)?.service,outputPayload,slides:id=>decks.get(id)?.payload.slides,
  };
  const initial = refs.detailPane?.querySelector(".home-start,.empty-detail-inner") || refs.detailPane;
  if (initial && !refs.detailPane.querySelector("[data-offline-worship-browse]")) initial.insertAdjacentHTML("beforeend",browseButton());

})();
