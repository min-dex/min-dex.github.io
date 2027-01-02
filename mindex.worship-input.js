// Worship preparation input parsing and song-resolution helpers.
// Loaded before app.js so these browser globals stay available to app orchestration.

function handleServiceManagementDetailClick(event) {
  const fillDefaults = event.target.closest('[data-service-default-order-fill]');
  if (fillDefaults) {
    void fillWorshipDefaultOrderDraft(fillDefaults.dataset.serviceDefaultOrderFill);
    return true;
  }
  const cancelNewServiceBtn = event.target.closest("[data-cancel-new-service]");
  if (cancelNewServiceBtn) {
    state.newServiceForm = null;
    renderCurrentServiceModuleDetail();
    return true;
  }
  const createServiceBtn = event.target.closest("[data-create-service]");
  if (createServiceBtn) {
    createService();
    return true;
  }
  const newServiceBtn = event.target.closest("[data-new-service]");
  if (newServiceBtn) {
    startNewServiceForm(newServiceBtn.dataset.newService || state.selectedServiceTypeId);
    return true;
  }
  const servicePrepEditorOpenBtn = event.target.closest("[data-service-prep-editor-open]");
  if (servicePrepEditorOpenBtn) {
    openServicePrepEditor(servicePrepEditorOpenBtn.dataset.servicePrepEditorOpen || state.selectedServiceId);
    return true;
  }
  const servicePrepEditorCloseBtn = event.target.closest("[data-service-prep-editor-close]");
  if (servicePrepEditorCloseBtn) {
    closeServicePrepEditor();
    return true;
  }
  const serviceTemplatesBtn = event.target.closest("[data-service-templates]");
  if (serviceTemplatesBtn) {
    if (!confirmDiscardServiceChanges()) return true;
    state.selectedServiceTypeId = SERVICE_TEMPLATES_PANEL_ID;
    state.selectedServiceId = null;
    state.newServiceForm = null;
    renderServiceList();
    renderCurrentServiceModuleDetail();
    syncBrowserHistory();
    return true;
  }
  const serviceSetlistArchiveBtn = event.target.closest("[data-service-setlist-archive]");
  if (serviceSetlistArchiveBtn) {
    if (!confirmDiscardServiceChanges()) return true;
    state.selectedServiceTypeId = SERVICE_SETLIST_ARCHIVE_PANEL_ID;
    state.selectedServiceId = null;
    state.selectedServiceItemIndex = null;
    state.newServiceForm = null;
    renderServiceList();
    renderCurrentServiceModuleDetail();
    syncBrowserHistory();
    void loadWorshipSetlistArchive({ force: true });
    return true;
  }
  const setlistServiceLink = event.target.closest("[data-setlist-open-service]");
  if (setlistServiceLink) {
    const id = setlistServiceLink.dataset.setlistOpenService;
    if (state.services.some((service) => service.id === id)) selectService(id);
    return true;
  }
  const setlistJump = event.target.closest("[data-setlist-jump]");
  if (setlistJump) {
    const heading = document.getElementById(setlistJump.dataset.setlistJump);
    heading?.scrollIntoView({ block: "start", behavior: "instant" });
    heading?.focus({ preventScroll: true });
    return true;
  }
  const serviceSetlistViewBtn = event.target.closest("[data-service-setlist-view]");
  if (serviceSetlistViewBtn) {
    const view = serviceSetlistViewBtn.dataset.serviceSetlistView;
    if (["date", "service"].includes(view) && state.worshipSetlistArchiveView !== view) {
      state.worshipSetlistArchiveView = view;
      renderServiceSetlistArchiveDetail();
      refs.detailPane.querySelector(`[data-service-setlist-view="${view}"]`)?.focus();
    }
    return true;
  }
  const serviceSetlistRefreshBtn = event.target.closest("[data-service-setlist-refresh]");
  if (serviceSetlistRefreshBtn) {
    void loadWorshipSetlistArchive({ force: true });
    return true;
  }
  const deleteServiceBtn = event.target.closest("[data-delete-service]");
  if (deleteServiceBtn) {
    deleteService(deleteServiceBtn.dataset.deleteService);
    return true;
  }
  const serviceDefaultAction = event.target.closest("[data-service-default-action]");
  if (serviceDefaultAction) {
    runServiceDefaultItemAction(
      serviceDefaultAction.dataset.serviceDefaultAction,
      Number(serviceDefaultAction.dataset.serviceDefaultIndex),
    );
    return true;
  }
  const special = event.target.closest("[data-special-song-label]");
  if (special) {
    const {serviceId, serviceItemId, specialSongLabel} = special.dataset;
    void setServiceOfferingSpecial(serviceId, serviceItemId, null, { specialLabel: specialSongLabel });
    return true;
  }
  const offeringToggle = event.target.closest("[data-service-offering-toggle]");
  if (offeringToggle) {
    const directVideo = offeringToggle.dataset.serviceOfferingToggle === "video";
    const videoTitle = offeringToggle.closest("[data-offering-video-search]")?.elements.query.value.trim();
    void setServiceOfferingSpecial(offeringToggle.dataset.serviceId,
      offeringToggle.dataset.serviceItemId, offeringToggle.dataset.serviceOfferingToggle,
      { draft: directVideo, preserveVideo: !directVideo, videoTitle });
    return true;
  }
  const benedictionToggle = event.target.closest("[data-service-benediction-toggle]");
  if (benedictionToggle) {
    void setServiceBenedictionReplacement(
      benedictionToggle.dataset.serviceId,
      benedictionToggle.dataset.serviceItemId,
      benedictionToggle.dataset.serviceBenedictionToggle === "lords_prayer",
    );
    return true;
  }
  return false;
}

const worshipDefaultOrderFills = new Set();
async function fillWorshipDefaultOrderDraft(serviceId) {
  if (worshipDefaultOrderFills.has(serviceId)) return false;
  const service = state.services.find(row => row.id === serviceId), client = state.client;
  reconcileDirtyState();
  const unchanged = () => state.client === client && state.selectedServiceId === serviceId
    && state.services.includes(service) && !state.dirty.service && !state.saving
    && !serviceHasPendingTextEdits(serviceId) && !isPresenterOutputWindowOpen();
  if (!service || worshipServiceIsPast(service) || !unchanged()) {
    showToast('편집 중인 내용을 먼저 저장하고 송출을 종료한 뒤 다시 시도해 주세요.', 'info');return false;
  }
  const signature = JSON.stringify(getServiceItems(serviceId)), metadata = serviceSaveMetadataSignature(service);
  worshipDefaultOrderFills.add(serviceId);
  try {
    const atomic = await worshipAtomicClient();
    if (atomic.pending(serviceId)) throw Error('이전 저장 결과를 먼저 확인해 주세요.');
    const baseline = atomic.baseline(serviceId), fresh = await atomic.read(serviceId, { adopt: false });
    reconcileDirtyState();
    if (!unchanged() || signature !== JSON.stringify(getServiceItems(serviceId)) || metadata !== serviceSaveMetadataSignature(service)) throw Error('확인 중 입력이 변경되어 보충하지 않았습니다.');
    if (!baseline || JSON.stringify(baseline) !== JSON.stringify(fresh)) throw Error('다른 곳에서 예배가 변경됐습니다. 다시 열어 확인해 주세요.');
    if (!worshipDefaultOrderSeedEligible(fresh)) throw Error('이미 순서가 있거나 변경된 예배라 보충하지 않았습니다.');
    const scaffold = buildWorshipServiceScaffold(serviceId, service.type_id, { service });
    const rows = completeWorshipDefaultOrderSeed(fresh, scaffold);
    state.serviceItems[serviceId] = groupWorshipElements(rows.sections, rows.elements)[serviceId] || [];
    state.dirty.service = true;markServiceStructureDirty(serviceId);
    refreshPresenterForService(serviceId, { publish: false });
    renderCurrentServiceModuleDetail();renderServiceList();updateSaveState();
    showToast('기본 순서를 채웠습니다. 기존 담당자와 광고를 확인한 뒤 상단 저장을 눌러 주세요.', 'info');
    return true;
  } catch (error) {
    showToast(error.message || '기본 순서를 확인하지 못했습니다. 입력은 유지했습니다.', 'error');return false;
  } finally { worshipDefaultOrderFills.delete(serviceId); }
}

function handleDetailServiceWorkspaceClick(event) {
  const unlink = event.target.closest("[data-service-medley-unlink]");
  if (unlink) {
    unlinkServiceMedley(unlink.dataset.serviceId || state.selectedServiceId, unlink.dataset.serviceMedleyUnlink);
    return true;
  }
  const serviceItemCommit = event.target.closest("[data-service-item-commit]");
  if (serviceItemCommit) {
    void commitServiceItemInputs(serviceItemCommit.dataset.serviceId || state.selectedServiceId, Number(serviceItemCommit.dataset.serviceItemIndex));
    return true;
  }
  const serviceItemAction = event.target.closest("[data-service-item-action]");
  if (serviceItemAction) {
    runServiceItemAction(serviceItemAction.dataset.serviceItemAction, Number(serviceItemAction.dataset.serviceItemIndex), serviceItemAction.dataset.serviceItemLabel || "", serviceItemAction.dataset.serviceItemTitle || "");
    return true;
  }
  const serviceMusicAction = event.target.closest("[data-service-music-action]");
  if (serviceMusicAction) {
    runServiceMusicAction(serviceMusicAction.dataset.serviceMusicAction, serviceMusicAction.closest("[data-service-music-source]")?.dataset);
    return true;
  }
  const liveScriptureAction = event.target.closest("[data-live-scripture-action]");
  if (liveScriptureAction) {
    void runLiveScriptureAction(liveScriptureAction.dataset.liveScriptureAction, liveScriptureAction.dataset.serviceId);
    return true;
  }
  return false;
}

function handleServiceItemDetailClick(event) {
  const serviceSongCreate = event.target.closest("[data-service-song-create]");
  if (serviceSongCreate) {
    createPraiseSongFromServiceItem(Number(serviceSongCreate.dataset.serviceSongCreate));
    return true;
  }
  const serviceSongSelect = event.target.closest("[data-service-song-select]");
  if (serviceSongSelect) {
    withOutlinePraiseLookup(() => withServiceItemsScope(() => {
      const index = Number(serviceSongSelect.dataset.serviceSongIndex);
      reuseSongPreview(serviceSongSelect, index);
      selectServiceSongForItem(index, serviceSongSelect.dataset.serviceSongSelect);
    }), servicePickerCache().pickerLookup ||= {});
    return true;
  }

  const serviceSongRetry = event.target.closest("[data-service-song-retry]");
  if (serviceSongRetry) {
    const songId = serviceSongRetry.dataset.serviceSongRetry;
    if (!linkedSongLoadPromises.has(songId) && canUseClientData()) {
      serviceSongRetry.disabled = true;
      loadSongsForIdsInBackground([songId], {
        render: "detail",
        serviceId: state.selectedServiceId,
      });
    }
    return true;
  }
  const serviceBulletinAction = event.target.closest("[data-service-bulletin-action]");
  if (serviceBulletinAction) {
    void runServiceBulletinAction(
      serviceBulletinAction.dataset.serviceBulletinAction,
      serviceBulletinAction.dataset.serviceId || state.selectedServiceId,
    );
    return true;
  }
  return false;
}

function handleServiceNavigationDetailClick(event) {
  if (event.target.closest("[data-service-list]")) {
    openServiceListPanel(event.target.closest("[data-service-list]").dataset.serviceList);
    return true;
  }
  const serviceTypeCard = event.target.closest("[data-select-service-type]");
  if (serviceTypeCard) {
    if (!confirmDiscardServiceChanges()) return true;
    state.selectedServiceTypeId = worshipAppServiceTypeId(serviceTypeCard.dataset.selectServiceType);
    state.selectedServiceId = null;
    state.selectedServiceItemIndex = null;
    renderServiceList();
    renderCurrentServiceModuleDetail();
    syncBrowserHistory();
    return true;
  }
  const serviceDateCard = event.target.closest(".service-date-card[data-service-id], .service-week-card[data-service-id]");
  if (serviceDateCard) {
    if (state.module === "home") {
      void openHomeNextService("service", serviceDateCard.dataset.serviceId);
      return true;
    }
    selectService(serviceDateCard.dataset.serviceId);
    renderServiceList();
    return true;
  }
  return false;
}

function updateServiceMetaField(field) {
  const service = state.services.find((candidate) => candidate.id === state.selectedServiceId);
  if (!service) return;
  const key = field.dataset.serviceMetaField;
  if (key === "alias") {
    service.alias = String(field.value || "").trim();
  } else if (key === "leader") {
    if (!serviceUsesPraiseLeader(service.type_id)) {
      service.leader = "";
      service.praiseLeader = "";
      return;
    }
    service.leader = field.value;
    service.praiseLeader = field.value;
  }
  state.dirty.service = true;
  markServiceStructureDirty(service.id);
  refreshPresenterForService(service.id);
  updateSaveState();
}

function updateNewServiceFormField(field) {
  if (!state.newServiceForm) return;
  const key = field.dataset.newServiceField;
  if (["date", "alias", "leader"].includes(key)) {
    if (key === "leader" && !serviceUsesPraiseLeader(state.newServiceForm.type_id)) {
      state.newServiceForm[key] = "";
      return;
    }
    state.newServiceForm[key] = field.value;
    if (key === "leader") state.newServiceForm.leaderEdited = true;
  }
}

async function hydrateServiceManualPraiseBeforeSwitch(field, options, item, serviceId) {
  const signature = serviceItemPersistenceSignature(item);
  const songId = item.song_id;
  const itemId = item.id;
  const requestedMode = field.value;
  const oldMode = servicePraiseInputMode(item);
  field.value = oldMode;
  try {
    await loadSongsForIds([songId]);
    await loadRelationalSongVersionData([songId]);
    const currentIndex = getServiceItems(serviceId).findIndex(candidate => candidate.id === itemId);
    const current = getServiceItems(serviceId)[currentIndex];
    // Loading must never overwrite edits or a different item after navigation.
    if (!current || serviceItemPersistenceSignature(current) !== signature) return;
    if (songNeedsRelationalHydration(songId)) throw new Error("가사를 불러오지 못했습니다.");
    updateServiceItemField({ value: requestedMode, dataset: {
      serviceId, serviceItemIndex: String(currentIndex), serviceItemField: "praise_input_mode",
    } }, { ...options, manualPraiseHydrated: true });
  } catch (error) {
    showToast("기존 가사를 불러오지 못했어요. 다시 시도해 주세요.", "error");
  }
}

function serviceManualPraiseSeedSlides(item, service) {
  const song = serviceItemLinkedSong(item);
  const version = song ? getPresenterServiceItemVersion(song, item, service) : null;
  if (!version) return [];
  const plan = presenterFormPlanForServiceItem(version, item, song);
  const forms = globalThis.MindexSongTiming?.formsFor(item, song, version, plan.forms) || plan.forms;
  return parseServiceManualPraiseLyricsInput(forms.map(form => normalizeLyricsForCopy(form.lyrics)).filter(Boolean).join("\n\n"));
}

function worshipSaveTargetDirty(serviceId, { includeFlag = true } = {}) {
  if (state.dirtyServiceTypeIds.size) return true;
  if (!serviceId) return false;
  if (state.dirtyServiceElementIds.get(serviceId)?.size || state.dirtyServiceStructureIds.has(serviceId)
    || serviceHasPendingTextEdits(serviceId)) return true;
  return includeFlag && serviceId === state.selectedServiceId && state.dirty.service
    && (!state.cleanFingerprints.service || dirtyModuleFingerprint("service") !== state.cleanFingerprints.service);
}

function updateServiceItemField(field, options = {}) {
  const manualFields = ["manual_scripture_translation_label", "manual_scripture_text"];
  if (manualFields.includes(field.dataset.serviceItemField) && field.closest?.(".svc-presenter-scripture-manual")?.hidden) return;
  if (field.dataset.serviceItemField === "scripture_reference_translation_id") {
    const panel = field.closest?.(".svc-presenter-scripture-part")?.querySelector(".svc-presenter-scripture-manual");
    // Enter-only text drafts must be captured before hiding or changing modes.
    if (panel && !panel.hidden) {
      for (const input of panel.querySelectorAll("[data-service-item-field]")) {
        clearDeferredServiceTextPreview(input);
        updateServiceItemField(input, { ...options, deferPresenterRefresh: true, livePreview: true });
      }
    }
  }
  const serviceId = field.dataset.serviceId || state.selectedServiceId;
  const items = getServiceItems(serviceId);
  const index = Number(field.dataset.serviceItemIndex);
  const item = items[index];
  if (!item) return;

  const key = field.dataset.serviceItemField;
  if (key === "label" && field.dataset.ordinalDisplayValue !== undefined) {
    if (field.value === field.dataset.ordinalDisplayValue) return;
    field.dataset.ordinalDisplayValue = field.value;
  }
  const service = state.services.find((candidate) => candidate.id === serviceId) || selectedServiceForEditor();
  if (key === "praise_input_mode" && servicePraiseUsesDirectLyrics(field.value)
    && !parseServiceItemMemo(item.memo).slides.length && item.song_id
    && songNeedsRelationalHydration(item.song_id) && !options.manualPraiseHydrated) {
    return hydrateServiceManualPraiseBeforeSwitch(field, options, item, serviceId);
  }
  let nativeVariant = null;
  if (key === "praise_record_id") {
    nativeVariant = serviceNativeSongVariants(item, service).find(song => song.id === field.value && !song.unavailable);
    if (!nativeVariant || nativeVariant.id === item.song_id) { field.value = item.song_id || ""; return; }
  }
  const persistenceBefore = serviceItemPersistenceSignature(item);
  let connectedPraiseApplied = false;
  item._worshipElementTemplateModified = true;
  markServiceItemSharedContentDirty(item, service);
  item._worshipTemplatePlaceholder = false;
  const strictSongInput = key === "raw_title" && serviceItemRequiresSongSelection(item, service);
  if (["announcement_welcome","announcement_news","announcement_footer"].includes(key) && isAnnouncementTextInputItem(item)) {
    applyServiceAnnouncementRegion(item, key.slice("announcement_".length), field.value);
  }
  if (key === "label" || key === "assignee" || key === "raw_title") {
    item[key] = key === "raw_title" ? normalizeServiceItemRawTitleForItem(item, field.value) : field.value;
    if (key === "raw_title") {
      if (strictSongInput && !options.preserveSongSelection) {
        item.song_id = null;
        item.version_id = null;
        item.song_version_id = null;
      }
      const parsed = clearGeneratedServiceScriptureSlides(item);
      if(isAnnouncementTextInputItem(item))delete parsed.announcementRegions;
      if (isScriptureBodyServiceItem(item)) {
        const references = serviceItemSupportsScriptureReferenceList(item)
          ? normalizeServiceScriptureReferenceList(field.value)
          : [];
        if (String(field.value || "").trim()) parsed.scriptureInputCleared = false;
        parsed.scriptureReferences = references;
        parsed.scriptureReference = references[0] || normalizeServiceItemReferenceSpacing(item.raw_title || "");
        parsed.scriptureReferencePayloads = normalizeServiceScriptureReferencePayloads(parsed.scriptureReferencePayloads, references);
        if (!references.length && isOptionalCitationScriptureServiceItem(item) && !item.raw_title.trim()) {
          parsed.scriptureReferencePayloads = [];
          delete parsed.manualScripture;
        }
        parsed.slides = [];
        if (references.length) item.raw_title = formatServiceScriptureReferenceList(references);
      } else if (isLiturgicalBodyServiceItem(item)) {
        const bodyText = String(item.raw_title || "").trim();
        parsed.slides = bodyText ? [bodyText] : [];
        if (liturgicalBodyTitle(item) === "예배의 부름") parsed.elementType = "body";
      }
      if (serviceItemUsesFlexibleOfferingSlot(item) && !serviceItemUsesScoreInputMode(item, parsed)) parsed.outputMode = "";
      item.memo = serializeServiceItemMemo(parsed);
      const hasConnectedPraiseInput = strictSongInput && !options.preserveSongSelection && presenterPreparationSongContentHasConnection(item.raw_title);
      connectedPraiseApplied = hasConnectedPraiseInput
        && applyInlineConnectedPraiseInput(service, items, item, item.raw_title);
      if (options.resolveSongSelection !== false && (!hasConnectedPraiseInput || connectedPraiseApplied)) {
        applyServiceSongSelectionWithService(item, service);
      }
      scheduleServiceScriptureBodyResolve(serviceId, index);
    }
  }
  if (key === "praise_record_id") {
    // A variant switch changes this member's reference only. User forms, lyrics,
    // medley membership and audio timing remain explicit editor data.
    if (!state.songs.some(song => song.id === nativeVariant.id)) {
      state.songs = [...state.songs, nativeVariant];
      clearSearchCaches();
    }
    item.song_id = nativeVariant.id;
    item.version_id = null;
    item.song_version_id = null;
  }
  if (key === "version_id") {
    const song = serviceItemLinkedSong(item);
    const versions = serviceSelectableSongVersions(song, item, service);
    item.version_id = versions.some((version) => version.id === field.value) ? field.value : null;
    item.song_version_id = item.version_id;
  }
  if (key === "scripture_translation_id") {
    const parsed = parseServiceItemMemo(item.memo);
    const translationId = String(field.value || "").trim();
    if (state.bibleTranslations.some((translation) => translation.id === translationId)) parsed.scriptureTranslationId = translationId;
    else delete parsed.scriptureTranslationId;
    item.memo = serializeServiceItemMemo(parsed);
    scheduleServiceScriptureBodyResolve(serviceId, index);
  }
  if (key === "scripture_reference_translation_id" || key === "manual_scripture_translation_label" || key === "manual_scripture_text") {
    const referenceIndex = Number(field.dataset.scriptureReferenceIndex);
    const parsed = parseServiceItemMemo(item.memo);
    const references = normalizeServiceScriptureReferenceList(parsed.scriptureReferences || parsed.scripture_references);
    const legacyManual = references.length === 1 ? normalizeServiceManualScripture(parsed.manualScripture) : null;
    updateServiceScriptureReferencePayload(parsed, Number.isFinite(referenceIndex) ? referenceIndex : 0, (payload) => {
      // Adopt the old single-reference shape only after an explicit editor change.
      if (legacyManual) {
        payload.manualScripture = legacyManual;
        payload.manualTranslationLabel = legacyManual.translationLabel;
        delete parsed.manualScripture;
      }
      if (key === "scripture_reference_translation_id") {
        const translationId = String(field.value || "").trim();
        if (translationId === "__manual__") {
          if (!payload.manualInput && !payload.manualScripture && !payload.manualTranslationLabel && payload.manualInputDraft) {
            payload.manualScripture = payload.manualInputDraft.scripture;
            payload.manualTranslationLabel = payload.manualInputDraft.translationLabel;
          }
          payload.manualInput = true;
        } else {
          if (payload.manualScripture || payload.manualTranslationLabel) {
            payload.manualInputDraft = {
              scripture: payload.manualScripture || null,
              translationLabel: payload.manualTranslationLabel || payload.manualScripture?.translationLabel || "",
            };
          }
          delete payload.manualInput;
          delete payload.manualScripture;
          delete payload.manualTranslationLabel;
          if (serviceBibleTranslationById(translationId)) payload.scriptureTranslationId = translationId;
          else delete payload.scriptureTranslationId;
        }
      }
      const manual = normalizeServiceManualScripture(payload.manualScripture) || { reference: payload.reference, verses: [] };
      if (key === "manual_scripture_translation_label") {
        const label = String(field.value || "").trim();
        if (label) payload.manualTranslationLabel = label;
        else delete payload.manualTranslationLabel;
        payload.manualScripture = normalizeServiceManualScripture({
          ...manual,
          reference: payload.reference,
          translationLabel: label,
        });
      }
      if (key === "manual_scripture_text") {
        payload.manualScripture = parseServiceManualScriptureInput(
          field.value,
          payload.reference,
          normalizeServiceManualScripture(payload.manualScripture)?.translationLabel || payload.manualTranslationLabel || "",
        );
      }
      return payload;
    });
    item.memo = serializeServiceItemMemo(parsed);
    if (key === "scripture_reference_translation_id") {
      const panel = field.closest?.(".svc-presenter-scripture-part")?.querySelector(".svc-presenter-scripture-manual");
      if (panel) {
        panel.hidden = field.value !== "__manual__";
        const payload = normalizeServiceScriptureReferencePayloads(parsed.scriptureReferencePayloads, references)
          .find(candidate => normalizeServiceScriptureReferenceKey(candidate.reference) === normalizeServiceScriptureReferenceKey(references[referenceIndex]));
        const values = {
          manual_scripture_translation_label: payload?.manualScripture?.translationLabel || payload?.manualTranslationLabel || "",
          manual_scripture_text: formatServiceManualScriptureInput(payload?.manualScripture),
        };
        for (const input of panel.querySelectorAll("[data-service-item-field]")) {
          input.value = values[input.dataset.serviceItemField] || "";
          input.dataset.initialValue = input.value;
          input.dataset.presenterPreviewValue = input.value;
        }
      }
    }
    scheduleServiceScriptureBodyResolve(serviceId, index);
  }
  if (key === "praise_input_mode") {
    const parsed = parseServiceItemMemo(item.memo);
    const service = state.services.find((candidate) => candidate.id === serviceId) || selectedServiceForEditor();
    const selectedMode = normalizeServiceInputMode(field.value);
    const inputMode = SERVICE_PRAISE_INPUT_MODES.some(([mode]) => mode === selectedMode)
      ? selectedMode : servicePraiseInputMode(item, parsed, service);
    if (servicePraiseUsesDirectLyrics(inputMode) && !parsed.slides.length) {
      // Capture the selected version and effective form sequence before unlinking.
      parsed.slides = serviceManualPraiseSeedSlides(item, service);
    }
    parsed.inputMode = inputMode;
    parsed.outputMode = servicePraiseInputModeOutputMode(inputMode);
    if (servicePraiseUsesDirectLyrics(inputMode)) {
      if (inputMode === "audio_praise") {
        item.raw_title ||= serviceItemLinkedSong(item)?.title || "";
        item.song_id = null;
      }
      item.version_id = null;
      item.song_version_id = null;
    } else {
      parsed.slides = [];
      item.memo = serializeServiceItemMemo(parsed);
      if (!item.song_id) {
        applyServiceSongSelectionWithService(item, service);
      } else {
        // Switching presentation mode is not a new song selection. Keep a
        // compatible chosen version, including IDs awaiting catalog hydration.
        const song = serviceItemLinkedSong(item);
        const versionId = item.version_id || item.song_version_id;
        if (versionId && song && !songNeedsRelationalHydration(item.song_id)
          && !serviceSelectableSongVersions(song, item, service).some((version) => version.id === versionId)) {
          const version = defaultServiceSongVersion(song, item, service);
          item.version_id = version?.id || null;
          item.song_version_id = item.version_id;
        }
      }
    }
    item.memo = serializeServiceItemMemo(parsed);
  }
  if (key === "corporate_prayer_topic" || key === "corporate_prayer_assignee") {
    const parsed = parseServiceItemMemo(item.memo);
    const topicIndex = Number(field.dataset.corporatePrayerTopicIndex);
    if (isMonthlyCorporatePrayerGroupItem(item, parsed) && Number.isInteger(topicIndex) && topicIndex >= 0 && topicIndex < 2) {
      const prayers = monthlyCorporatePrayerEntries(item, parsed);
      prayers[topicIndex][key === "corporate_prayer_topic" ? "title" : "assignee"] = String(field.value || "").trim();
      parsed.corporatePrayers = prayers;
      parsed.slides = [];
      parsed.templateKey = "monthly_corporate_prayer_group";
      item.memo = serializeServiceItemMemo(parsed);
    }
  }
  if (key === "background_video" || key === "praise_footer" || key === "memo_note" || key === "sermon_subtitle" || key === "offering_video_title" || key === "slide_overrides" || key === "manual_praise_lyrics" || key === "form_hint" || key === "element_type" || key === "component_type" || key === "input_mode" || key === "asset_name" || key === "asset_url" || key === "presenter_role" || key === "auto_advance_at") {
    applyServiceItemMetadataField(item, field, service);
  }
  if (key === "label") {
    item.raw_title = normalizeServiceItemRawTitle(item.label, item.raw_title);
    if (serviceItemRequiresSongSelection(item, service)) {
      item.song_id = null;
      item.version_id = null;
      item.song_version_id = null;
    } else {
      applyServiceSongSelection(item);
    }
    scheduleServiceScriptureBodyResolve(serviceId, index);
  }
  if (key !== "praise_record_id") applyServicePreparationDefaults(item, serviceId);
  if (persistenceBefore === serviceItemPersistenceSignature(item)) {
    return;
  }
  if (service && !options.preserveServiceSourceDraft) delete service._worshipSourceTextDraft;
  // Content edits save one element. Renumbering every praise slot here changes
  // sibling labels/slot keys without persisting them, corrupting later patches.
  // Structural add/remove/medley operations normalize their own slot collection.
  state.serviceItems[serviceId] = normalizeServiceItemsInCurrentOrder(items);
  state.dirty.service = true;
  markServiceElementDirty(serviceId, item);
  if (connectedPraiseApplied) markServiceStructureDirty(serviceId);
  if (key === "praise_input_mode") {
    const board = document.getElementById("servicePresenterControls");
    // The input type can change without changing any slide.
    if (board?.dataset.serviceId === serviceId) delete board.dataset.boardKey;
  }
  const presenterRefreshOptions = {
    publish: !options.livePreview,
    renderControls: !options.livePreview,
  };
  if (options.deferPresenterRefresh) {
    schedulePresenterRefreshForService(serviceId, presenterRefreshOptions);
  } else {
    refreshPresenterForService(serviceId, presenterRefreshOptions);
  }
  updateSaveState();
}

async function saveBulletinAnnouncement(client, id, itemId, before, value) {
  const service = state.services.find(row => row.id === id);
  if (!client || client !== state.client || !service || !serviceSupportsBulletin(service)
    || state.saving || state.presenterPreparationDrafts[id] || sundayEditSyncHasLocalDraft(id)) throw new Error("예배 편집 또는 송출을 마친 뒤 다시 저장해 주세요.");
  const options = { feedbackServiceId:id, feedbackItemId:itemId, throwOnError:true, silent:true,
    bulletinNews:{client,before,value} };
  const result = await runServiceSave(options, async () => {
    const saved = await saveWorshipServiceElementPatch(service,itemId,options);
    if (!saved || saved.news !== value) throw new Error("저장된 광고를 확인하지 못했습니다. 예배에서 확인해 주세요.");
    return saved;
  });
  return result.news;
}

function applyServiceAnnouncementRegion(item, key, value) {
  const parsed = parseServiceItemMemo(item.memo);
  const regions = serviceAnnouncementRegions(item, parsed);
  const previous = regions[key];
  if (previous === value) return;
  const previousBody = parsed.slides.join("\n\n");
  const previousRegions = Object.values(regions).filter(text => text.trim()).join("\n\n");
  regions[key] = value;
  parsed.announcementRegions = regions;
  const body = Object.values(regions).filter(text => text.trim()).join("\n\n");
  if (previousBody === previousRegions || !parsed.slides.length) {
    // Keep unchanged screens on either side of the edit, including their internal blank lines.
    const screens = parsed.slides.slice();
    let remaining = body;
    const before = [], after = [];
    while (screens.length && remaining.startsWith(screens[0] + "\n\n")) {
      before.push(screens.shift());
      remaining = remaining.slice(before.at(-1).length + 2);
    }
    while (screens.length && remaining.endsWith("\n\n" + screens.at(-1))) {
      after.unshift(screens.pop());
      remaining = remaining.slice(0, -after[0].length - 2);
    }
    const changed = screens.length > 1 ? remaining.split("\n\n") : [remaining];
    parsed.slides = [...before, ...changed.filter(Boolean), ...after];
  } else {
    // A legacy body may contain independent copy in addition to the displayed regions.
    // Update a unique literal match without rewriting the other authored screens.
    const matching = previous ? parsed.slides.filter(text => text.includes(previous)) : [];
    if (matching.length === 1 && matching[0].indexOf(previous) === matching[0].lastIndexOf(previous)) {
      parsed.slides = parsed.slides.map(text => text === matching[0] ? text.replace(previous, () => value) : text).filter(Boolean);
    }
  }
  if (item.raw_title && (item.raw_title === previousBody || item.raw_title === previousRegions)) item.raw_title = body;
  item.memo = serializeServiceItemMemo(parsed);
}

function applyServiceManualPraiseSlides(item, slides) {
  const parsed = parseServiceItemMemo(item.memo);
  parsed.slides = slides;
  parsed.inputMode = parsed.inputMode === "audio_praise" ? "audio_praise" : "manual_praise";
  parsed.outputMode = "lyrics";
  parsed.elementType = "praise";
  item.version_id = null;
  item.song_version_id = null;
  item.memo = serializeServiceItemMemo(parsed);
}

function applyServiceItemMetadataField(item, field, service) {
  const key = field.dataset.serviceItemField;
  const parsed = parseServiceItemMemo(item.memo);
  // Portable source restores metadata without the interactive praise-mode conversion.
  if (key === "input_mode") parsed.inputMode = field.tagName === "SELECT" ? serviceInputModeValue(field.value) : normalizeServiceInputMode(field.value);
  if (key === "memo_note") parsed.note = field.value;
  if (key === "sermon_subtitle") parsed.sermonSubtitle = String(field.value || "").replace(/\s*\n\s*/g, " ").trim();
  if (key === "offering_video_title" && isOfferingVideoItem(item, parsed)) {
    parsed.introSlide = normalizeServiceIntroSlide({ ...parsed.introSlide, title: String(field.value || "").trim() });
  }
  if (key === "background_video" || key === "praise_footer") {
    const presentation = { ...(parsed.presentation || {}) };
    if (key === "praise_footer") presentation.praiseFooter = field.value;
    else presentation.backgroundVideo = field.value;
    parsed.presentation = normalizeServicePresentation(presentation);
  }
  if (key === "slide_overrides") parsed.slides = parseServiceSlideOverrideInput(field.value);
  if (key === "manual_praise_lyrics") {
    applyServiceManualPraiseSlides(item, parseServiceManualPraiseLyricsInput(field.value));
    return;
  }
  if (key === "form_hint") {
    const formHint = normalizeServiceFormHint(field.value);
    parsed.formHint = formHint;
    parsed.formPreset = formHint
      ? normalizeServiceFormPreset({ forms: normalizeServiceFormPresetForms(formHint), hint: formHint, strength: "manual", titleSequence: true })
      : null;
    parsed.formPresetDisabled = !formHint;
  }
  if (key === "element_type" || key === "component_type") {
    parsed.elementType = field.tagName === "SELECT" ? serviceElementTypeValue(field.value) : normalizeServiceElementType(field.value);
    parsed.componentType = parsed.elementType;
    const assetKind = serviceAssetKindForElementType(parsed.elementType);
    if (assetKind) parsed.asset = { ...normalizeServiceAsset(parsed.asset), kind: assetKind };
  }
  if (key === "asset_name" || key === "asset_url") {
    const asset = normalizeServiceAsset(parsed.asset);
    asset[key === "asset_name" ? "name" : "url"] = field.value;
    if (key === "asset_url" && isPresenterReferenceMediaItem(item, parsed)) {
      const detectedKind = presenterReferenceMediaKindForSource(asset.url);
      if (detectedKind) {
        parsed.elementType = detectedKind;
        parsed.componentType = detectedKind;
        asset.kind = detectedKind;
      }
    }
    const elementType = serviceMemoElementType(parsed);
    const assetKind = serviceAssetKindForElementType(elementType);
    if (!asset.kind && assetKind) asset.kind = assetKind;
    parsed.asset = asset;
  }
  if (key === "presenter_role") parsed.presenterRole = normalizeServicePresenterRole(field.value);
  if (key === "auto_advance_at") {
    const playback = { ...(parsed.playback || {}) };
    const autoAdvanceAt = String(field.value || "").trim();
    if (autoAdvanceAt) playback.autoAdvanceAt = autoAdvanceAt;
    else delete playback.autoAdvanceAt;
    parsed.playback = normalizeServicePlaybackConfig(playback, serviceMemoElementType(parsed));
  }
  item.memo = serializeServiceItemMemo(parsed);
}

function syncPresenterPreparationControls(field) {
  const root = field?.closest?.(".svc-presenter-input-rail");
  if (!root) return;
  const service = state.services.find(row => row.id === field.dataset.serviceId);
  const hasValues = service ? presenterPreparationDraftHasValues(service, presenterPreparationDraftFromRoot(root, service))
    : [...root.querySelectorAll("[data-presenter-preparation-field]")].some(input => String(input.value || "").trim());
  const applying = Boolean(field.dataset?.serviceId && state.presenterPreparationApplyingServiceIds?.has(field.dataset.serviceId));
  const apply = root.querySelector("[data-presenter-preparation-apply]");
  if (apply) {
    apply.disabled = applying || !hasValues;
    apply.title = applying ? "반영 중" : hasValues ? "입력 반영" : "반영할 입력이 없습니다";
  }
}

// Label-only form for the bulk input, built from the same per-service example lines.
function presenterPreparationFormFromExamples(examples = "") {
  return String(examples).split(/\r\n?|\n/)
    .map((line) => {
      const colon = line.search(/[:：]/);
      return colon > 0 ? `${line.slice(0, colon + 1).trim()} ` : "";
    })
    .filter(Boolean)
    .join("\n");
}

function presenterPreparationPlaceholderSongLabel(item) {
  const label = String(item?.label || "").replace(/\s+/g, "").trim();
  if (!label) return "";
  const numberedPraise = label.match(/^찬양(\d+)$/);
  if (numberedPraise) return `찬양 ${Number(numberedPraise[1])}`;
  const numberedPrayerPraise = label.match(/^기도찬양(\d+)$/);
  if (numberedPrayerPraise) return `기도찬양 ${Number(numberedPrayerPraise[1])}`;
  const numberedCommonPrayer = label.match(/^공동기도(\d+)$/);
  if (numberedCommonPrayer) return `공동기도 ${Number(numberedCommonPrayer[1])}`;
  return normalizePresenterPreparationInputLabel(item.label || "");
}

function presenterPreparationPlaceholderTextLabel(item) {
  const key = compactSearchValue(item?.label || "");
  if (key === "기도" || key === "대표기도") return "대표기도";
  if (key === "성경봉독") return "성경봉독";
  if (key === "설교본문" || key === "본문" || key === "성경본문") return "설교 본문";
  if (key === "설교" || key === "설교제목") return "설교";
  if (key === "봉헌기도") return "봉헌기도";
  if (key === "축도") return "축도";
  if (key === "인용구절") return "인용 구절";
  return normalizePresenterPreparationInputLabel(item?.label || "");
}

function parsePresenterPreparationInput(value = "", options = {}) {
  const entries = [];
  const errors = [];
  const skipped = [];
  const seenKeys = new Set();
  let nextImplicitPraiseNumber = 1;
  let pending = null;
  let shorthandAllowed = true;
  // With skipEmptyLabels, a "label:" line the user left blank in the form is ignored instead of an error.
  const missingContent = (entry) => {
    if (options.skipEmptyLabels && /[:：]\s*$/.test(entry.text || "")) skipped.push(entry.rawLabel);
    else errors.push(`${entry.line}번째 줄 ${entry.rawLabel}의 내용을 입력해 주세요.`);
  };
  String(value || "").split(/\r\n?|\n/).forEach((line, index) => {
    const text = normalizePresenterPreparationLineText(line);
    if (!text) return;
    if (isPresenterPreparationContextLine(text)) return;
    const known = parseKnownPresenterPreparationLine(text);
    let sourceLine = index + 1;
    let parsedLine;
    // In form mode another blank "label:" line is never the previous label's content.
    const blankLabelLine = options.skipEmptyLabels && /^[^:：]+[:：]\s*$/.test(text);
    if (pending && !known && !blankLabelLine) {
      parsedLine = { ...pending, content: text };
      sourceLine = pending.line;
      pending = null;
    } else {
      if (pending) missingContent(pending);
      pending = null;
      const recognized = known || parsePresenterPreparationLine(text);
      // A blank "label:" the parser does not know must not fall through to the song shorthand.
      if (!recognized && blankLabelLine) {
        skipped.push(text.replace(/[:：]\s*$/, "").trim());
        return;
      }
      parsedLine = recognized
        || (shorthandAllowed ? inferPresenterPreparationShorthandLine(text, nextImplicitPraiseNumber) : null);
    }
    if (!parsedLine) {
      errors.push(`${index + 1}번째 줄의 항목을 확인해 주세요: ${text}`);
      return;
    }
    if (!parsedLine.content) {
      pending = { ...parsedLine, line: sourceLine, text };
      return;
    }
    const lineEntries = expandPresenterPreparationParsedLine(parsedLine, nextImplicitPraiseNumber);
    for (const entry of lineEntries) {
      const label = String(entry.label || "").trim();
      const rawLabel = String(entry.rawLabel || label).trim();
      let content = cleanPresenterPreparationContent(entry.content);
      content = normalizePresenterPreparationEntryContent(label, content);
      const key = compactSearchValue(label);
      const rawKey = compactSearchValue(rawLabel);
      if (!label || !content) {
        errors.push(`${index + 1}번째 줄에 항목과 내용을 모두 입력해 주세요.`);
        return;
      }
      const duplicateKey = presenterPreparationDuplicateKey(key, rawKey);
      if (seenKeys.has(duplicateKey)) {
        errors.push(`${label} 항목이 두 번 입력되었습니다.`);
        return;
      }
      seenKeys.add(duplicateKey);
      const praiseMatch = key.match(/^찬양(\d+)$/);
      if (praiseMatch) nextImplicitPraiseNumber = Math.max(nextImplicitPraiseNumber, Number(praiseMatch[1]) + 1);
      shorthandAllowed = Boolean(praiseMatch);
      entries.push({ label, key, rawLabel, rawKey, content, line: sourceLine });
    }
  });
  if (pending) missingContent(pending);
  return { entries, errors, skipped };
}

function isPresenterPreparationContextLine(text = "") {
  const value = String(text || "").trim();
  if (!value) return true;
  if (/^\[[^\]]{1,120}\]$/.test(value)) return true;
  if (/^(?:(?:\d{4}년\s*)?\d{1,2}월\s*\d{1,2}일|\d{4}[-./]\d{1,2}[-./]\d{1,2}|\d{1,2}\/\d{1,2})\s*.*(?:예배|기도회|집회)(?:\s*\[[^\]]+\])?$/u.test(value)) return true;
  return /(?:예배|기도회|찬양예배|집회)입니다[!.。]?$/u.test(value);
}

// Only an edited structured content field can intentionally clear scripture.
// Untouched defaults and legacy bulk-input blanks are not deletion requests.
function presenterPreparationClearsScripture(entry, content) {
  return Boolean(entry.structured && entry.hasContent && entry.contentChanged && !String(content || "").trim());
}

function planPresenterPreparationEntries(entries, service) {
  const planned = [];
  const errors = [];
  const targets = new Set();
  for (const entry of entries) {
    if (entry.key === "인용구절" && !entry.structured) {
      const references = normalizeServiceScriptureReferenceList(entry.content);
      if (!references.length || references.some((reference) => !parseBibleReference(reference))) {
        errors.push(`${entry.line}번째 줄 인용 구절의 성경 주소를 확인해 주세요.`);
      }
      planned.push({ entry });
      continue;
    }
    const targetLabel = presenterPreparationTargetLabel(entry.rawLabel || entry.label, service, entry.content);
    const contentParts = entry.structured ? [entry.content] : entry.content.split(/\s+\/\s+/);
    const content = String(contentParts.shift() || "").trim();
    const assignee = entry.structured ? entry.assignee : contentParts.join(" / ").trim();
    const prayerNumber = Number(entry.key.match(/^공동기도(\d+)$/)?.[1]);
    const prayerGroups = prayerNumber ? servicePrepEditorItems(service.id).filter((item) => {
      if (!isMonthlyCorporatePrayerGroupItem(item)) return false;
      const start = Number(String(item.label).match(/\d+/)?.[0]);
      return prayerNumber === start || prayerNumber === start + 1;
    }) : [];
    if (prayerGroups.length > 1) {
      errors.push(`${entry.line}번째 줄 공동기도의 대상이 여러 개입니다.`);
      continue;
    }
    const projected = prayerGroups[0] || (entry.structured && servicePrepEditorItems(service.id).find(item => item.id === entry.itemId)) || findPresenterPreparationProjectedItem(service, targetLabel);
    const corporatePrayerIndex = prayerGroups.length
      ? prayerNumber - Number(String(projected.label).match(/\d+/)?.[0]) : undefined;
    if (!projected) {
      errors.push(`${entry.line}번째 줄 ${entry.label} 항목을 이 예배에서 찾지 못했습니다.`);
      continue;
    }
    // Sermon title and preacher may intentionally address different fields of one item.
    const field = (entry.rawKey || entry.key) === "설교" && !assignee
      && presenterPreparationContentLooksAssignee(content) ? "assignee" : "content";
    const targetKey = `${projected.id || targetLabel}:${corporatePrayerIndex ?? field}`;
    if (targets.has(targetKey)) {
      errors.push(`${entry.line}번째 줄 ${entry.label} 항목이 같은 예배 순서에 중복 지정되었습니다.`);
    }
    targets.add(targetKey);
    const memo = parseServiceItemMemo(projected.memo);
    const mode = isSongServiceLabel(projected.label) || isSpecialSongServiceItem(projected)
      ? servicePraiseInputMode(projected, memo, service)
      : serviceMemoInputMode(memo, projected);
    if (mode === "scripture" || isScriptureBodyServiceItem(projected)) {
      const references = normalizeServiceScriptureReferenceList(content);
      if ((!references.length && !presenterPreparationClearsScripture(entry, content)) || references.some((reference) => !parseBibleReference(reference))) {
        errors.push(`${entry.line}번째 줄 ${entry.label}의 성경 주소를 확인해 주세요.`);
      }
    }
    planned.push({ entry, projected, content, assignee, mode, corporatePrayerIndex });
  }
  return { planned, errors };
}

function cleanPresenterPreparationContent(value = "") {
  let text = String(value || "")
    .replace(/^\s*[:：·ㆍ•.-]\s*/, "")
    .trim();
  const quotePairs = [
    ['"', '"'],
    ["'", "'"],
    ["“", "”"],
    ["‘", "’"],
    ["「", "」"],
    ["『", "』"],
  ];
  for (const [open, close] of quotePairs) {
    if (text.startsWith(open) && text.endsWith(close)) {
      text = text.slice(open.length, text.length - close.length).trim();
      break;
    }
  }
  return text;
}

function normalizePresenterPreparationEntryContent(label = "", content = "") {
  const text = String(content || "").trim();
  if (!text) return "";
  const labelKey = compactSearchValue(label);
  const isSongSlot = /^찬양\d+$/.test(labelKey)
    || ["찬송가", "찬송", "봉헌찬송", "파송찬송", "폐회찬송", "송영"].includes(labelKey);
  if (!isSongSlot) return text;
  const hymnOnly = text.match(/^(?:새\s*)?(?:찬송가|찬)?\s*(\d{1,4})\s*장?\s*$/);
  if (!hymnOnly) return text;
  return `찬 ${Number(hymnOnly[1])}장`;
}

function normalizePresenterPreparationLineText(line = "") {
  return String(line || "")
    .replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parsePresenterPreparationLine(text = "") {
  const known = parseKnownPresenterPreparationLine(text);
  if (known) return known;
  const match = String(text || "").match(/^([^:：]+?)\s*[:：]\s*(.+)$/);
  if (!match) return null;
  if (/\d\s*$/.test(match[1]) && /^\d/.test(match[2])) return null;
  return {
    rawLabel: match[1],
    label: normalizePresenterPreparationInputLabel(match[1]),
    content: String(match[2] || "").trim(),
  };
}

function inferPresenterPreparationShorthandLine(text = "", praiseNumber = 1) {
  const content = String(text || "").trim();
  if (!content) return null;
  if (presenterPreparationContentLooksAssignee(content)
    || /^(?:담당|인도|설교자|날짜|일시|장소)\s*[:： ]/u.test(content)
    || /\d+\s*:\s*\d+/.test(content)) return null;
  return {
    rawLabel: `찬양 ${Math.max(1, Number(praiseNumber) || 1)}`,
    label: `찬양 ${Math.max(1, Number(praiseNumber) || 1)}`,
    content,
  };
}

function expandPresenterPreparationParsedLine(parsedLine = {}, praiseNumber = 1) {
  const label = String(parsedLine.label || "").trim();
  const rawLabel = String(parsedLine.rawLabel || label).trim();
  const content = String(parsedLine.content || "").trim();
  if (compactSearchValue(label) !== "찬송가") return [{ rawLabel, label, content }];
  const hymnNumbers = presenterPreparationHymnNumbers(content);
  if (!hymnNumbers.length) return [{ rawLabel, label: `찬양 ${Math.max(1, Number(praiseNumber) || 1)}`, content }];
  return hymnNumbers.map((hymnNo, offset) => ({
    rawLabel: "찬송가",
    label: `찬양 ${Math.max(1, Number(praiseNumber) || 1) + offset}`,
    content: `찬 ${hymnNo}장`,
  }));
}

function presenterPreparationHymnNumbers(value = "") {
  const raw = String(value || "").trim();
  if (!raw) return [];
  const normalized = raw
    .replace(/[，、]/g, ",")
    .replace(/\s*(?:찬송가|찬|장)\s*/g, " ")
    .trim();
  const parts = normalized.split(/[,\s/]+/).filter(Boolean);
  return parts.length && parts.every((part) => /^\d{1,3}$/.test(part)) ? parts : [];
}

function presenterPreparationDuplicateKey(key = "", rawKey = "") {
  if (["말씀", "설교"].includes(rawKey)) return rawKey;
  return key;
}

function parseKnownPresenterPreparationLine(text = "") {
  const raw = String(text || "").trim();
  if (!raw) return null;
  const separator = "[:：·ㆍ•.-]";
  const patterns = [
    new RegExp(`^(찬양)\\s*(\\d+)(?=\\s|${separator}|$)\\s*(?:${separator}\\s*)?(.*)$`),
    new RegExp(`^(기도\\s*찬양)\\s*(\\d+)(?=\\s|${separator}|$)\\s*(?:${separator}\\s*)?(.*)$`),
    new RegExp(`^(공동기도)\\s*(\\d+)(?=\\s|${separator}|$)\\s*(?:${separator}\\s*)?(.*)$`),
    new RegExp(`^(기도\\s*찬양|찬송가|찬송|(?:대표\\s*)?기도|성경\\s*봉독\\s*본문|성경\\s*봉독|성경\\s*본문|설교\\s*본문|설교\\s*제목|인용\\s*구절|봉헌\\s*특송|특송|칸타타|입례\\s*찬양|봉헌\\s*찬양|봉헌\\s*찬송|봉헌\\s*기도|결단\\s*찬양|결단\\s*기도|파송\\s*찬양|파송\\s*찬송|폐회\\s*찬송|축도|송영|말씀|본문|설교)(?=\\s|${separator}|$)\\s*(?:${separator}\\s*)?(.*)$`),
  ];
  for (const pattern of patterns) {
    const match = raw.match(pattern);
    if (!match) continue;
    if (match.length === 4) {
      return {
        rawLabel: `${match[1]} ${match[2]}`,
        label: normalizePresenterPreparationInputLabel(`${match[1]} ${match[2]}`),
        content: String(match[3] || "").trim(),
      };
    }
    return {
      rawLabel: match[1],
      label: normalizePresenterPreparationInputLabel(match[1]),
      content: String(match[2] || "").trim(),
    };
  }
  return null;
}

function normalizePresenterPreparationInputLabel(label = "") {
  const raw = String(label || "").replace(/\s+/g, " ").trim();
  const key = compactSearchValue(raw);
  const aliases = {
    기도: "대표기도",
    대표기도: "대표기도",
    기도찬양: "기도찬양",
    성경: "성경봉독",
    성경본문: "성경봉독",
    성경봉독본문: "성경봉독",
    본문: "설교 본문",
    설교본문: "설교 본문",
    말씀본문: "설교 본문",
    말씀: "설교 본문",
    설교: "설교",
    설교제목: "설교",
    인용구절: "인용 구절",
    봉헌: "봉헌찬송",
    봉헌찬양: "봉헌찬양",
    봉헌찬송: "봉헌찬송",
    봉헌기도: "봉헌기도",
    봉헌특송: "봉헌특송",
    결단: "결단찬양",
    결단찬양: "결단찬양",
    결단기도: "결단기도",
    입례찬양: "입례찬양",
    파송찬양: "파송찬양",
    파송찬송: "파송찬송",
    폐회찬송: "폐회찬송",
  };
  if (Object.hasOwn(aliases, key)) return aliases[key];
  const numbered = key.match(/^(찬양|기도찬양|공동기도)(\d+)$/);
  if (numbered) {
    const displayBase = {
      찬양: "찬양",
      기도찬양: "기도찬양",
      공동기도: "공동기도",
    }[numbered[1]] || numbered[1];
    return `${displayBase} ${Number(numbered[2])}`;
  }
  return raw;
}

function presenterPreparationContentLooksScriptureReference(value = "") {
  return Boolean(parseBibleReference(normalizeServiceItemReferenceSpacing(String(value || "").trim())));
}

function presenterPreparationContentLooksAssignee(value = "") {
  return /(목사|전도사|강도사|장로|권사|집사|간사|선교사|일동)\s*$/.test(String(value || "").trim());
}

function isPresenterPreparationSermonTitleItem(item = {}) {
  if (serviceItemSlotKey(item) === "sermon.title") return true;
  return String(item?._worshipSectionKey || "").trim() === "sermon"
    && ["설교", "설교제목"].includes(compactSearchValue(item?.label || ""));
}

function presenterPreparationTargetLabel(key = "", service = null, content = "") {
  const compactKey = compactSearchValue(key);
  if (compactKey === "말씀" && !presenterPreparationContentLooksScriptureReference(content)) {
    return "설교";
  }
  return {
    대표기도: "대표기도",
    기도찬양: "기도찬양",
    기도: "대표기도",
    성경: "성경봉독",
    성경봉독: "성경봉독",
    성경본문: "성경봉독",
    성경봉독본문: "성경봉독",
    본문: "성경봉독",
    설교: "설교",
    설교제목: "설교",
    설교본문: "성경봉독",
    말씀본문: "성경봉독",
    말씀: "성경봉독",
    인용구절: "인용 구절",
    봉헌: "봉헌찬송",
    결단: "결단찬양",
  }[compactKey] || String(key || "").trim();
}

function findPresenterPreparationProjectedItem(service, label, items = servicePrepEditorItems(service.id)) {
  const labelKey = compactSearchValue(label);
  const exact = items.filter((item) => compactSearchValue(item.label || "") === labelKey);
  if (exact.length === 1) return exact[0];
  const aliases = items.filter((item) => compactSearchValue(normalizePresenterPreparationInputLabel(item.label || "")) === labelKey);
  if (aliases.length === 1) return aliases[0];
  if (labelKey === "기도" || labelKey === "대표기도") {
    return items.find((item) =>
      String(item._worshipSectionKey || "") === "prayer"
      && ["기도", "대표기도"].includes(compactSearchValue(item.label || "")));
  }
  if (labelKey === "기도찬양") {
    return items.find((item) =>
      String(item._worshipSectionKey || "") === "prayer_meeting_praise"
      && compactSearchValue(item.label || "").replace(/\d+$/, "") === "기도찬양");
  }
  if (labelKey === "봉헌찬송") {
    return items.find((item) =>
      serviceItemSlotKey(item) === "offering.praise"
      || (
        String(item._worshipSectionKey || "") === "offering"
        && ["봉헌찬송", "봉헌찬양"].includes(compactSearchValue(item.label || ""))
      ));
  }
  if (["설교", "설교제목"].includes(labelKey)) {
    return items.find((item) =>
      serviceItemSlotKey(item) === "sermon.title"
      || (
        String(item._worshipSectionKey || "") === "sermon"
        && ["설교", "설교제목"].includes(compactSearchValue(item.label || ""))
      ));
  }
  const dynamicPraise = createDynamicMainPraiseProjectedItem(service, label, items);
  if (dynamicPraise) return dynamicPraise;
  const numbered = labelKey.match(/^(.*?)(\d+)$/);
  if (numbered) {
    const baseKey = numbered[1];
    const ordinal = Number(numbered[2]);
    const matches = items.filter((item) => {
      const itemKey = compactSearchValue(item.label || "");
      return itemKey === baseKey || itemKey.replace(/\d+$/, "") === baseKey;
    });
    if (ordinal > 0 && matches[ordinal - 1]) return matches[ordinal - 1];
  }
  return null;
}

function materializePresenterPreparationItem(service, items, projectedItem) {
  const existingIndex = items.findIndex((item) => item.id === projectedItem.id);
  if (existingIndex >= 0) return existingIndex;
  const { _serviceItemIndex, _origIndex, ...projected } = projectedItem;
  items.push(normalizeServiceItem({
    ...projected,
    id: createLocalId(),
    service_id: service.id,
    sort_order: items.length + 1,
    _worshipTemplateProjected: false,
    _worshipTemplatePlaceholder: false,
    _worshipElementTemplateModified: true,
    _worshipSharedContentDirty: true,
  }, items.length));
  return items.length - 1;
}

function isMainPraiseSlotItem(item = {}) {
  const slotKey = typeof serviceItemSlotKey === "function" ? String(serviceItemSlotKey(item) || "").trim() : "";
  const memo = parseServiceItemMemo(item.memo);
  const numberedLabel = typeof isMainPraiseLabel === "function"
    ? isMainPraiseLabel(item.label)
    : /^찬양\s*\d*$/u.test(String(item.label || "").trim());
  const mainPraise = typeof isMainPraiseServiceItem === "function" && isMainPraiseServiceItem(item);
  return Boolean(
    mainPraise && (
      /^praise\.song\.\d+$/.test(slotKey)
      || numberedLabel
      || memo.connectedPraise?.groupId
    ),
  );
}

function connectedPraiseItemTitle(item = {}, connected = {}, ordinal = 0) {
  const song = typeof serviceItemLinkedSong === "function" ? serviceItemLinkedSong(item) : null;
  const fallback = String(connected.title || "").split(/\s+[+＋]\s+/u)[ordinal] || connected.title;
  return String(song?.title || item.raw_title || fallback || item.label || "").trim();
}

function normalizeMainPraiseSlots(service, items = []) {
  const slotKeyForItem = (item) => typeof serviceItemSlotKey === "function"
    ? serviceItemSlotKey(item)
    : item?._worshipSlotKey;
  const entranceIndex = items.findIndex((item) => slotKeyForItem(item) === "praise.entrance");
  if (entranceIndex >= 0) {
    const misplacedSlots = items.filter((item, index) => index > entranceIndex && isMainPraiseSlotItem(item));
    if (misplacedSlots.length) {
      for (let index = items.length - 1; index > entranceIndex; index -= 1) {
        if (isMainPraiseSlotItem(items[index])) items.splice(index, 1);
      }
      const nextEntranceIndex = items.findIndex((item) => slotKeyForItem(item) === "praise.entrance");
      items.splice(nextEntranceIndex, 0, ...misplacedSlots);
    }
  }
  const slots = items.filter(isMainPraiseSlotItem);
  const canonicalSlot = slots.find((item) => String(item._worshipSectionKey || "").trim() === "praise") || slots[0];
  slots.forEach((item, index) => {
    const ordinal = index + 1;
    item.label = `찬양 ${ordinal}`;
    item._worshipSectionId = canonicalSlot?._worshipSectionId || item._worshipSectionId || "";
    item._worshipSectionKey = canonicalSlot?._worshipSectionKey || "praise";
    item._worshipSectionTitle = canonicalSlot?._worshipSectionTitle || "찬양";
    item._worshipSectionOrder = Number(canonicalSlot?._worshipSectionOrder) || Number(item._worshipSectionOrder) || 0;
    item._worshipElementOrder = ordinal * 10;
    if (!String(item._worshipSlotKey || "").startsWith("custom.")) item._worshipSlotKey = `praise.song.${ordinal}`;
    item._worshipElementTemplateModified = true;
    item._worshipTemplatePlaceholder = false;
  });
  // Hierarchy projection sorts again by element order. Moving the array alone
  // leaves a same-section entrance at its old order, ahead of the 10/20/... slots.
  const entrance = items.find((item) => slotKeyForItem(item) === "praise.entrance");
  if (slots.length && entrance && String(entrance._worshipSectionKey || "").trim() === "praise") {
    entrance._worshipElementOrder = (slots.length + 1) * 10;
    entrance._worshipElementTemplateModified = true;
  }
  const groups = new Map();
  slots.forEach((item) => {
    const connected = parseServiceItemMemo(item.memo).connectedPraise;
    const groupId = String(connected?.groupId || "").trim();
    if (!groupId) return;
    if (!groups.has(groupId)) groups.set(groupId, []);
    groups.get(groupId).push({ item, connected });
  });
  groups.forEach((members, groupId) => {
    if (members.length === 1) {
      const parsed = parseServiceItemMemo(members[0].item.memo);
      delete parsed.connectedPraise;
      members[0].item.memo = serializeServiceItemMemo(parsed);
      return;
    }
    const itemIds = members.map(({ item }) => item.id);
    const orderTitle = serviceItemConnectedPraiseOrderTitle(members[0].item, { itemIds });
    const title = members.map(({ item, connected }, index) => connectedPraiseItemTitle(item, connected, index)).filter(Boolean).join(" + ");
    members.forEach(({ item }, index) => {
      const parsed = parseServiceItemMemo(item.memo);
      parsed.connectedPraise = { groupId, role: index === 0 ? "primary" : "secondary", primaryItemId: itemIds[0], itemIds, title, orderTitle };
      item.memo = serializeServiceItemMemo(parsed);
    });
  });
  return items;
}

// Inserts a real row right after the selected song. The common slot
// normalization above assigns its final label and sequence position.
function materializeSecondaryConnectedPraiseItem(service, items, primaryItem, ordinal) {
  const { _serviceItemIndex, _origIndex, id, raw_title, song_id, version_id, song_version_id,
    assignee, memo, sort_order, ...shared } = primaryItem;
  const primaryIndex = items.findIndex((item) => item.id === primaryItem.id);
  const insertIndex = primaryIndex < 0 ? items.length : primaryIndex + ordinal;
  items.splice(insertIndex, 0, normalizeServiceItem({
    ...shared,
    id: createLocalId(),
    service_id: service.id,
    label: primaryItem.label,
    raw_title: "",
    song_id: null,
    version_id: null,
    song_version_id: null,
    assignee: "",
    memo: "",
    sort_order: insertIndex + 1,
    _worshipElementOrder: (Number(primaryItem._worshipElementOrder) || 0) + ordinal * 0.01,
    _worshipTemplateProjected: false,
    _worshipTemplatePlaceholder: false,
    _worshipElementTemplateModified: true,
    _worshipSharedContentDirty: true,
  }, insertIndex));
  return insertIndex;
}

// The compact per-row editor and bulk preparation input create the same data
// shape. Expand only when every segment resolves, preventing partial medleys.
function applyInlineConnectedPraiseInput(service, items, item, rawValue) {
  if (!service || !item || !isMainPraiseSlotItem(item) || !presenterPreparationSongContentHasConnection(rawValue)) return false;
  const segments = String(rawValue || "").split(/\s+[+＋]\s+/u).map((part) => part.trim()).filter(Boolean);
  if (segments.length < 2) return false;
  const songs = segments.map((segment) => resolvePresenterPreparationSong(segment, item, service));
  if (songs.some((song) => !song)) return false;
  const previousGroupId = String(parseServiceItemMemo(item.memo).connectedPraise?.groupId || "").trim();
  if (previousGroupId) {
    for (let index = items.length - 1; index >= 0; index -= 1) {
      if (items[index] === item) continue;
      if (String(parseServiceItemMemo(items[index].memo).connectedPraise?.groupId || "").trim() === previousGroupId) items.splice(index, 1);
    }
  }
  const groupId = createLocalId();
  const groupIndexes = [items.findIndex((candidate) => candidate === item)];
  for (let ordinal = 1; ordinal < songs.length; ordinal += 1) groupIndexes.push(materializeSecondaryConnectedPraiseItem(service, items, item, ordinal));
  const itemIds = groupIndexes.map((index) => items[index]?.id).filter(Boolean);
  const title = songs.map((song) => song.title).filter(Boolean).join(" + ");
  groupIndexes.forEach((index, ordinal) => {
    const groupItem = items[index];
    const song = songs[ordinal];
    const memo = parseServiceItemMemo(groupItem.memo);
    groupItem.song_id = song.id;
    groupItem.raw_title = "";
    groupItem.version_id = defaultServiceSongVersion(song, groupItem, service)?.id || null;
    groupItem.song_version_id = groupItem.version_id;
    groupItem._worshipElementTemplateModified = true;
    groupItem._worshipTemplatePlaceholder = false;
    markServiceItemSharedContentDirty(groupItem, service);
    groupItem.memo = serializeServiceItemMemo({ ...memo, connectedPraise: {
      groupId, role: ordinal === 0 ? "primary" : "secondary", primaryItemId: itemIds[0], itemIds, title,
    } });
  });
  normalizeMainPraiseSlots(service, items);
  return true;
}

function applyPresenterPreparationTextUpdateToWorshipElementCache(service = null, update = {}) {
  const serviceId = String(service?.id || "").trim();
  if (!serviceId || !Array.isArray(state.worshipElements) || !Array.isArray(state.worshipSections)) return;
  const sectionById = Object.fromEntries(
    state.worshipSections
      .filter((section) => section.service_id === serviceId)
      .map((section) => [section.id, section]),
  );
  const updateId = String(update.id || "").trim();
  const updateSlotKey = normalizeWorshipSlotKey(update.slotKey);
  const updateSectionKey = String(update.sectionKey || "").trim();
  const updateLabelKey = compactSearchValue(update.label || "");
  const candidates = state.worshipElements
    .map((element) => ({ element, section: sectionById[element.section_id] }))
    .filter(({ section }) => Boolean(section));
  const slotForElement = (element) => {
    const sourceRef = element.source_ref && typeof element.source_ref === "object" ? element.source_ref : {};
    const config = element.config && typeof element.config === "object" ? element.config : {};
    return normalizeWorshipSlotKey(element.slot_key || sourceRef.slotKey || sourceRef.slot_key || config.slotKey || config.slot_key);
  };
  const matchesUpdateSlot = ({ element, section }) => {
    const elementSlotKey = slotForElement(element);
    return Boolean(
      updateSlotKey
      && elementSlotKey === updateSlotKey
      && (!updateSectionKey || String(section.section_key || "").trim() === updateSectionKey),
    );
  };
  const matchesUpdateLabel = ({ element, section }) => {
    const sourceRef = element.source_ref && typeof element.source_ref === "object" ? element.source_ref : {};
    const labelKey = compactSearchValue(sourceRef.label || section.title || element.title || "");
    return Boolean(
      updateSectionKey
      && updateLabelKey
      && String(section.section_key || "").trim() === updateSectionKey
      && labelKey === updateLabelKey,
    );
  };
  const exactCandidates = candidates.filter(({ element }) => updateId && element.id === updateId);
  const matchedElements = uniqueList(
    (exactCandidates.length ? exactCandidates : candidates
      .filter((candidate) => {
        // Repeated labels can be separate roles. An explicit distinct slot
        // must never be overwritten by the legacy label/section fallback.
        if (updateSlotKey && slotForElement(candidate.element)) return matchesUpdateSlot(candidate);
        return matchesUpdateLabel(candidate)
          || (updateSectionKey && String(candidate.section.section_key || "").trim() === updateSectionKey);
      }))
      .map(({ element }) => element),
  );
  const rawTitle = String(update.raw_title || "").trim();
  const assignee = cleanServiceAssignee(update.assignee);
  matchedElements.forEach((element) => {
    element.person = assignee;
    if (rawTitle) element.title = rawTitle;
    element.source_ref = element.source_ref && typeof element.source_ref === "object" ? element.source_ref : {};
    if (update.label) element.source_ref.label = String(update.label || "").trim();
    if (updateSlotKey) element.source_ref.slotKey = updateSlotKey;
    element.template_modified = true;
  });
}

function presenterPreparationSongLabels(song = {}) {
  const title = String(song.title || "").trim();
  const subtitle = String(song.subtitle || "").trim();
  const hymnNo = String(song.hymn_no || "").trim();
  return [
    title,
    songServiceOptionLabel(song),
    [title, subtitle].filter(Boolean).join(" "),
    [hymnNo, title].filter(Boolean).join(" "),
    String(song.original_title || "").trim(),
  ].filter(Boolean);
}

function addPresenterPreparationSongIndexEntry(map, key, song) {
  const value = String(key || "").trim();
  if (!value || !song) return;
  const existing = map.get(value);
  if (existing) existing.push(song);
  else map.set(value, [song]);
}

function presenterPreparationSongExactIndex() {
  if (
    state.searchCache.presenterPreparationSongs
    && state.searchCache.presenterPreparationSongSource === state.songs
  ) {
    return state.searchCache.presenterPreparationSongs;
  }

  const index = {
    labels: new Map(),
    strippedTitles: new Map(),
    hymnNos: new Map(),
  };
  (state.songs || []).forEach((song) => {
    presenterPreparationSongLabels(song).forEach((label) => {
      addPresenterPreparationSongIndexEntry(index.labels, compactSearchValue(label), song);
    });
    addPresenterPreparationSongIndexEntry(
      index.strippedTitles,
      compactSearchValue(stripHymnNumber(song.title || "")),
      song,
    );
    addPresenterPreparationSongIndexEntry(index.hymnNos, String(song.hymn_no || "").trim(), song);
  });
  state.searchCache.presenterPreparationSongs = index;
  state.searchCache.presenterPreparationSongSource = state.songs;
  return index;
}

function presenterPreparationNumberOnlyHymnReference(value = "") {
  const text = String(value || "").normalize("NFKC").trim();
  const match = text.match(/^(?:(새|통일|통)\s*)?(?:찬송가|찬송|찬)?\s*(\d+)\s*장?$/u);
  return match ? { hymnNo: match[2].replace(/^0+(?=\d)/, ""), legacy: /^통/.test(match[1] || "") } : null;
}

// Number-search cards describe the matched edition, not its linked new-hymnal number.
function songForHymnNumberResult(song) {
  const edition = /^SONG-HYMN-([NT])(\d{3})-/.exec(song.id);
  return edition ? { ...song, hymn_no: (edition[1] === "T" ? "통" : "새") + Number(edition[2]) } : song;
}

function songMatchesHymnReference(song, reference) {
  const edition = String(song.id || "").match(/^SONG-HYMN-([NT])(\d{3})-/);
  if (edition) return (edition[1] === "T") === reference.legacy
    && Number(edition[2]) === Number(reference.hymnNo);
  const values = [song.hymn_no, ...(song.versions || []).map(v => v.hymn_no)].filter(Boolean);
  if (!values.some(value => presenterPreparationNumberOnlyHymnReference(value)?.hymnNo === reference.hymnNo)) return false;
  const legacy = [song.hymn_no, ...(song.versions || []).flatMap(v => [v.name, v.hymn_no, v.version_label])]
    .some(value => /^통(?:일)?(?:\s|찬송|\d|$)/u.test(String(value || "").trim()));
  return legacy === reference.legacy;
}

function resolvePresenterPreparationNumberOnlyHymn(reference, rank = () => 0) {
  const candidates = (state.songs || []).filter(song => songMatchesHymnReference(song, reference));
  return presenterPreparationHymnNumberCandidates(candidates).filter(song => Number.isFinite(rank(song)))
    .sort((a,b) => rank(a) - rank(b))[0] || null;
}

function parsePresenterPreparationHymnHint(value = "") {
  const raw = String(value || "").replace(/\s+/g, " ").trim();
  if (!raw) return { title: "", hymnNo: "" };
  const paren = raw.match(/^(.+?)\s*[(（]\s*(?:새\s*)?(?:찬송가|찬송|찬)?\s*(\d+)\s*장?\s*[)）]\s*$/);
  if (paren) return { title: String(paren[1] || "").trim(), hymnNo: String(paren[2] || "").trim() };
  // Keyword-only forms ("찬송 535장") must be checked before the bare title+number
  // patterns below, which would otherwise swallow the keyword itself as a fake title.
  const prefixedOnly = raw.match(/^(?:새\s*)?(?:찬송가|찬송|찬)\s*(\d+)\s*장?\s*$/);
  if (prefixedOnly) return { title: "", hymnNo: String(prefixedOnly[1] || "").trim() };
  const only = raw.match(/^(?:새\s*)?(?:찬송가|찬송|찬)?\s*(\d+)\s*장\s*$/);
  if (only && /(?:찬|장)/.test(raw)) return { title: "", hymnNo: String(only[1] || "").trim() };
  const leading = raw.match(/^(?:새\s*)?(?:찬송가|찬송|찬)\s*(\d+)\s*장?\s+(.+)$/);
  if (leading) return { title: String(leading[2] || "").trim(), hymnNo: String(leading[1] || "").trim() };
  const bareLeading = raw.match(/^(\d{1,4})\s*장\s+(.+)$/);
  if (bareLeading) return { title: String(bareLeading[2] || "").trim(), hymnNo: String(bareLeading[1] || "").trim() };
  const bareNumberLeading = raw.match(/^(\d{1,4})\s+(.+)$/);
  if (bareNumberLeading) return { title: String(bareNumberLeading[2] || "").trim(), hymnNo: String(bareNumberLeading[1] || "").trim() };
  const trailing = raw.match(/^(.+?)\s+(?:새\s*)?(?:찬송가|찬송|찬)\s*(\d+)\s*장?\s*$/);
  if (trailing) return { title: String(trailing[1] || "").trim(), hymnNo: String(trailing[2] || "").trim() };
  const bareTrailing = raw.match(/^(.+?)\s+(\d{1,4})\s*장\s*$/);
  if (bareTrailing) return { title: String(bareTrailing[1] || "").trim(), hymnNo: String(bareTrailing[2] || "").trim() };
  return { title: raw, hymnNo: "" };
}

function resolvePresenterPreparationHymnSong(value = "", rank = () => 0) {
  const hint = parsePresenterPreparationHymnHint(value);
  if (!hint.hymnNo) return null;
  const hymnMatches = presenterPreparationHymnNumberCandidates(
    presenterPreparationSongExactIndex().hymnNos.get(hint.hymnNo) || [],
  ).filter(song => Number.isFinite(rank(song))).sort((a,b) => rank(a) - rank(b));
  if (!hymnMatches.length) return null;
  // A hymn number is an unambiguous user choice even when old imports left
  // duplicate catalog rows. Prefer the current hymnal record rather than
  // rejecting "찬 36장" and aborting the whole worship-input apply.
  if (!hint.title) return hymnMatches[0] || null;
  const titleKey = compactSearchValue(hint.title);
  const titled = hymnMatches.filter((song) => [
    song.title,
    stripHymnNumber(song.title || ""),
    songServiceOptionLabel(song),
    song.subtitle,
  ].some((label) => compactSearchValue(label) === titleKey));
  return titled[0] || hymnMatches[0] || null;
}

function presenterPreparationHymnNumberCandidates(matches = []) {
  const unique = [...new Map((matches || []).filter(Boolean)
    .map((song) => [String(song.id || song.title || ""), song])).values()];
  const legacyScore = (song) => {
    const values = [song?.hymn_no, song?.title, song?.subtitle, song?.original_title]
      .concat((song?.versions || []).flatMap((version) => [
        version?.name, version?.curated_version_name, version?.version_label,
        version?.raw_section_name, version?.hymn_no,
      ]))
      .map((value) => String(value || "").trim())
      .filter(Boolean);
    return values.some((value) => /^통(?:일)?(?:\s|\d|$)/.test(value) || value.includes("통일 찬송가")) ? 1 : 0;
  };
  const hymnScore = (song) => {
    const types = [song?.praise_types]
      .concat((song?.versions || []).map((version) => version?.praise_types))
      .flatMap((value) => Array.isArray(value) ? value : [value])
      .map((value) => String(value || "").toLowerCase());
    return types.includes("hymn") ? 0 : 1;
  };
  return unique.sort((left, right) =>
    legacyScore(left) - legacyScore(right)
    || hymnScore(left) - hymnScore(right)
    || String(left.title || "").localeCompare(String(right.title || ""), "ko")
    || String(left.id || "").localeCompare(String(right.id || ""), "en"));
}

function serviceSongMediaRank(item = {}, service = selectedServiceForEditor()) {
  const mode = servicePraiseInputMode(item, parseServiceItemMemo(item.memo), service);
  const score = serviceItemRequiresNewHymnalScoreSong(item);
  return song => {
    if (mode === "children_audio") return song?.versions?.some(versionHasAudio) ? 0 : Infinity;
    if (score) return serviceSongHasScore(song) ? 0 : Infinity;
    return mode === "lyrics_db" && !song?.versions?.some(versionHasLyrics) ? 1 : 0;
  };
}

function resolvePresenterPreparationSong(value, item, service) {
  const rank = serviceSongMediaRank(item, service);
  const songInput = presenterPreparationSongContent(value);
  const query = compactSearchValue(songInput);
  if (!query) return null;
  if (presenterPreparationSongContentHasConnection(songInput)) return null;
  const explicitEdition = songInput.match(/^(새|통일|통)\s*(?:찬송가|찬송|찬)?\s*(\d+)\s*장?(?:\s+.+)?$/u);
  if (explicitEdition) return resolvePresenterPreparationNumberOnlyHymn({
    hymnNo: String(Number(explicitEdition[2])), legacy: /^통/.test(explicitEdition[1]),
  }, rank);
  const numberReference = presenterPreparationNumberOnlyHymnReference(songInput);
  if (numberReference) return resolvePresenterPreparationNumberOnlyHymn(numberReference, rank);
  if (parsePresenterPreparationHymnHint(songInput).hymnNo) {
    const hymnSong = resolvePresenterPreparationHymnSong(songInput, rank);
    if (hymnSong || resolvePresenterPreparationHymnSong(songInput)) return hymnSong;
  }
  const songIndex = presenterPreparationSongExactIndex();
  const exact = uniqueSongsById([...(songIndex.labels.get(query) || []), ...(songIndex.strippedTitles.get(query) || [])]);
  const available = exact.filter(song => isSelectablePraiseSong(song) && Number.isFinite(rank(song)))
    .sort((a,b) => rank(a) - rank(b));
  if (available.length === 1 || (available.length > 1 && rank(available[0]) < rank(available[1]))) return available[0];
  if (exact.length && !available.length) return null;
  const praiseSong = findServicePraiseSong(songInput, rank);
  if (praiseSong) return praiseSong;
  if (exact.length) return null;
  const firstLine = resolvePraiseFirstLine(songInput, item, service);
  if (firstLine.candidates.length) return firstLine.song;
  return findConfidentServicePraiseSong(songInput, item, service, firstLine);
}

function resolveExistingPraiseSongForServiceInput(value, item = {}, service = selectedServiceForEditor()) {
  return resolvePresenterPreparationSong(value, item, service);
}

async function resolveExistingPraiseSongForServiceInputAfterCatalogLoad(value, item = {}, service = selectedServiceForEditor()) {
  // Do not trust a partial/stale catalogue before the creation boundary.
  await Promise.all([
    state.client && !songCatalogLoaded ? loadSongs() : null,
    serviceItemRequiresNewHymnalScoreSong(item) && !state.hymnScoreManifestLoaded ? loadHymnScoreManifest({silent:true}) : null,
  ]);
  return resolveExistingPraiseSongForServiceInput(value, item, service);
}

function presenterPreparationSongContent(value = "") {
  const text = cleanPresenterPreparationContent(value);
  // Keys such as G or D are notes for the instrumental team, not part of a song title.
  return stripServiceSongInputPrefix(stripServicePraiseTrailingMusicKey(text));
}

function presenterPreparationSongContentHasConnection(value = "") {
  return /\s[+＋]\s/u.test(String(value || "").normalize("NFKC"));
}

function findConfidentServicePraiseSong(value, item = {}, service = selectedServiceForEditor(), checkedFirstLine = null) {
  const songInput = presenterPreparationSongContent(value);
  const tokens = getSearchTokens(songInput);
  if (!tokens.length) return null;

  const rank = serviceSongMediaRank(item, service);
  const query = compactSearchValue(songInput);
  const ranked = state.songs
    .filter(isSelectablePraiseSong)
    .map((song) => ({ song, match: getSongSearchMatch(song, tokens) }))
    .filter(({song,match}) => match && Number.isFinite(rank(song)))
    .sort((a, b) => b.match.score - a.match.score || rank(a.song) - rank(b.song) || sortSongsForCurrentList(a.song, b.song));
  if (!ranked.length) return null;

  const exact = ranked.filter((entry) => presenterPreparationSongLabels(entry.song)
    .some((label) => compactSearchValue(label) === query));
  if (exact.length) return exact.sort((a,b) => rank(a.song) - rank(b.song))[0].song;

  const firstLine = checkedFirstLine || resolvePraiseFirstLine(songInput, item, service);
  if (firstLine.candidates.length) return firstLine.song;
  // Only a media restriction can hide a first line from the scoped lookup.
  if ((serviceItemRequiresNewHymnalScoreSong(item) || servicePraiseInputMode(item, parseServiceItemMemo(item.memo), service) === "children_audio")
      && praiseFirstLineMatches(songInput).length) return null;

  const [best, second] = ranked;
  const gap = best.match.score - (second?.match.score || 0);
  if (best.match.phraseMatched && (gap >= 20 || ranked.length === 1)) return best.song;
  return null;
}

async function createBlankPraiseSongForServiceInput(value, service = selectedServiceForEditor(), item = {}) {
  const existing = await resolveExistingPraiseSongForServiceInputAfterCatalogLoad(value, item, service);
  if (existing) return existing;
  if (presenterPreparationNumberOnlyHymnReference(presenterPreparationSongContent(value))) {
    throw new Error("해당 번호의 찬송가를 찾지 못했습니다. 새찬송가·통일찬송가 번호와 목록을 확인해 주세요. 입력은 유지됩니다.");
  }
  const mode = servicePraiseInputMode(item, parseServiceItemMemo(item.memo), service);
  if (mode === "children_audio" || serviceItemRequiresNewHymnalScoreSong(item)) {
    throw new Error(`등록된 ${mode === "children_audio" ? "음원" : "악보"}이 있는 곡을 선택해 주세요. 입력은 유지됩니다.`);
  }
  if (!state.client) return null;
  if (!songCatalogLoaded) throw new Error("찬양 목록을 불러온 뒤 다시 선택해 주세요. 입력은 유지됩니다.");
  if (praiseFirstLineMatches(presenterPreparationSongContent(value)).length) {
    throw new Error("첫 소절과 일치하는 곡이 있습니다. 검색 목록에서 곡과 판본을 선택해 주세요. 입력은 유지됩니다.");
  }

  const title = stripHymnNo(presenterPreparationSongContent(value)).title.trim();
  if (presenterPreparationSongContentHasConnection(title)) return null;
  if (!title) return null;

  const praiseType = "ccm";
  return await createEmptyPraiseAtomic({title,praiseTypes:[praiseType],reuseExisting:true},`input:${service?.id || ""}:${title}`);
}

function finalizePresenterPreparationApply({
  service, serviceId, items, entries, skipped, scriptureItemIds, textFieldUpdates,
  createdSongTitles, versionWarnings, draftSnapshot, appliedDraft, notify = true,
}) {
  const persistedElementIds = new Set(state.worshipElements.map(element => element.id));
  const uniqueItems = textFieldUpdates.length ? items.filter((item) => {
    const itemId = String(item.id || "");
    const itemSlotKey = serviceItemSlotKey(item);
    const itemSectionKey = String(item._worshipSectionKey || "").trim();
    const itemLabelKey = compactSearchValue(item.label || "");
    return !textFieldUpdates.some((update) => {
      if (String(update.id || "") === itemId) return false;
      // Do not discard a second stored row to hide an invalid legacy collision.
      // Preserve both identities so the existing save validator can reject it.
      if (persistedElementIds.has(itemId) && persistedElementIds.has(update.id)) return false;
      const updateSectionKey = String(update.sectionKey || "").trim();
      const updateLabelKey = compactSearchValue(update.label || "");
      if (update.slotKey && itemSlotKey) return update.slotKey === itemSlotKey;
      return Boolean(updateSectionKey && updateLabelKey
        && updateSectionKey === itemSectionKey && updateLabelKey === itemLabelKey);
    });
  }) : items;
  normalizeMainPraiseSlots(service, uniqueItems);
  const projectedItems = projectWorshipServiceItemsFromTemplate(
    service,
    normalizeServiceItemsInCurrentOrder(uniqueItems),
  );
  textFieldUpdates.forEach((update) => {
    const labelKey = compactSearchValue(update.label || "");
    const sectionKey = String(update.sectionKey || "").trim();
    const indexes = [
      projectedItems.findIndex((item) => item.id === update.id),
      projectedItems.findIndex((item) => update.slotKey && serviceItemSlotKey(item) === update.slotKey
        && (!sectionKey || String(item._worshipSectionKey || "").trim() === sectionKey)),
      projectedItems.findIndex((item) => labelKey && sectionKey
        && compactSearchValue(item.label || "") === labelKey
        && String(item._worshipSectionKey || "").trim() === sectionKey),
      projectedItems.findIndex((item) => update.slotKey && serviceItemSlotKey(item) === update.slotKey),
      projectedItems.findIndex((item) => labelKey && compactSearchValue(item.label || "") === labelKey),
    ];
    const index = indexes.find((candidate) => candidate >= 0) ?? -1;
    if (index < 0) return;
    projectedItems[index] = {
      ...projectedItems[index], assignee: update.assignee, raw_title: update.raw_title,
      memo: update.memo, _worshipElementTemplateModified: true,
    };
    markServiceItemSharedContentDirty(projectedItems[index], service);
    projectedItems[index]._worshipTemplatePlaceholder = false;
    applyPresenterPreparationTextUpdateToWorshipElementCache(service, update);
  });
  entries.forEach((entry) => {
    if (entry.structured) return;
    const entryKey = compactSearchValue(entry.rawLabel || entry.label || "");
    if (entryKey !== "기도" && entryKey !== "대표기도") return;
    const contentParts = String(entry.content || "").split(/\s+\/\s+/);
    const content = String(contentParts.shift() || "").trim();
    const assignee = contentParts.join(" / ").trim() || content;
    if (!assignee) return;
    projectedItems.forEach((item) => {
      const sectionKey = String(item._worshipSectionKey || "").trim();
      const labelKey = compactSearchValue(item.label || "");
      if (sectionKey !== "prayer" || !["기도", "대표기도"].includes(labelKey)) return;
      item.assignee = assignee;
      item._worshipElementTemplateModified = true;
      item._worshipTemplatePlaceholder = false;
      markServiceItemSharedContentDirty(item, service);
    });
  });
  state.serviceItems[serviceId] = normalizeServiceItemsInCurrentOrder(
    normalizeMainPraiseSlots(service, projectedItems),
  );
  state.dirty.service = true;
  if (appliedDraft?.kind === 'fields' && state.presenterPreparationDrafts[serviceId]?.kind === 'fields') {
    const submitted = new Map(appliedDraft.fields.map(field => [field.label, field.value]));
    const latest = new Map(state.presenterPreparationDrafts[serviceId].fields.map(field => [field.label, field.value]));
    const definitions = presenterPreparationStructuredFields(service);
    const fields = definitions.map(field => ({...field, value: latest.has(field.label)
      && (!submitted.has(field.label) || latest.get(field.label) !== submitted.get(field.label)) ? latest.get(field.label) : field.value}));
    if (fields.some((field,index) => field.value !== definitions[index].value)) state.presenterPreparationDrafts[serviceId] = {kind:'fields',fields};
    else delete state.presenterPreparationDrafts[serviceId];
  } else if (JSON.stringify(state.presenterPreparationDrafts[serviceId]) === draftSnapshot) delete state.presenterPreparationDrafts[serviceId];
  refreshPresenterForService(serviceId);
  updateSaveState();
  [...scriptureItemIds]
    .map((itemId) => state.serviceItems[serviceId].findIndex((item) => item.id === itemId))
    .filter((index) => index >= 0)
    .forEach((index) => scheduleServiceScriptureBodyResolve(serviceId, index));
  renderCurrentServiceModuleDetail();
  renderServiceList();
  updateSaveState();
  const createdNote = createdSongTitles.length ? `빈 곡 ${createdSongTitles.length}개를 찬양 DB에 만들었습니다.` : "";
  const versionNote = versionWarnings.length
    ? `${versionWarnings.join(", ")}에 여러 버전이 있어 첫 번째 버전을 우선 선택했습니다. 필요하면 버전을 골라 주세요.` : "";
  const skippedNote = skipped.length ? `비어 있는 ${skipped.length}개 항목은 건너뛰었습니다.` : "";
  if (notify) showToast(toastLines(
    `예배 입력 ${entries.length}개 항목을 반영했습니다.`, skippedNote, createdNote,
    versionNote, "상단 저장을 눌러 확정해 주세요.",
  ), "info");
}

// Only remove grouping metadata. Content, identities and ordering stay untouched.
function unlinkServiceMedley(serviceId, itemId) {
  if (state.saving) {
    showToast("저장이 끝난 뒤 메들리를 해제해 주세요.", "info");
    return false;
  }
  const service = state.services.find(candidate => candidate.id === serviceId);
  const pendingSource = service && typeof service._worshipSourceTextDraft === "string"
    && service._worshipSourceTextDraft !== buildServiceSourceText(service);
  if (!service || pendingSource || serviceSourceTextHasPendingChanges(serviceSourceTextareaForService(serviceId))) {
    if (service) showToast("편집 중인 원문을 먼저 반영해 주세요.", "info");
    return false;
  }
  let items = getServiceItems(serviceId);
  const groupId = serviceItemConnectedPraise(items.find(item => item.id === itemId) || {})?.groupId;
  if (!groupId) return false;
  // Retain deferred text before rebuilding the editor; never save it implicitly.
  for (const field of refs.detailPane?.querySelectorAll("input[data-service-item-field], textarea[data-service-item-field]") || []) {
    if ((field.dataset.serviceId || state.selectedServiceId) !== serviceId || !isDeferredServiceTextInput(field)
      || field.dataset.initialValue === undefined || field.value === field.dataset.initialValue) continue;
    clearDeferredServiceTextPreview(field);
    updateServiceItemField(field, { deferPresenterRefresh: true });
    field.dataset.initialValue = field.value;
    field.dataset.presenterPreviewValue = field.value;
  }
  items = getServiceItems(serviceId);
  for (const item of items) {
    if (serviceItemConnectedPraise(item)?.groupId !== groupId) continue;
    const memo = parseServiceItemMemo(item.memo);
    delete memo.connectedPraise;
    delete memo.connected_praise;
    item.memo = serializeServiceItemMemo(memo);
    delete item.connectedPraise;
    delete item.connected_praise;
    item._worshipElementTemplateModified = true;
    markServiceElementDirty(serviceId, item);
  }
  markServiceStructureDirty(serviceId);
  state.dirty.service = true;
  delete service._worshipSourceTextDraft;
  renderCurrentServiceModuleDetail();
  updateSaveState();
  showToast("메들리를 해제했습니다. 곡과 순서는 유지됩니다. 저장해 주세요.");
  return true;
}

// Read-only form reference. Opening it never commits or re-renders the editor.
let serviceFormHelpSerial = 0;
function renderServiceFormHelpInput(input, options = {}) {
  // Stable board markup keeps unchanged sections eligible for reuse.
  const key = options.formHelpKey ? "board-" + encodeURIComponent(options.formHelpKey) : ++serviceFormHelpSerial;
  const id = `service-form-help-${key}`;
  const examples = ['Verse 1', 'verse1', 'v1', 'Verse 1 A', 'Verse 1 B@', 'v - c - c b - tags'];
  return `<span class="svc-form-hint-slot${options.compact ? ' compact' : ''}">${input}
    <button type="button" class="svc-form-help-button" data-form-help="${id}" aria-label="송폼 입력 도움말" aria-controls="${id}" aria-expanded="false" title="송폼 입력 도움말">ⓘ</button>
    <section id="${id}" class="svc-form-help-panel" popover aria-label="송폼 입력 도움말">
      <header><strong>송폼 입력</strong><button type="button" class="icon-btn" data-form-help-close aria-label="송폼 도움말 닫기">×</button></header>
      <p>순서는 <b>-</b>로 구분해요. 풀네임·소문자는 정식 약어로 정리돼요.</p>
      <p>같은 한 글자 기호가 이어지면 붙여 보여요. <code>CCC</code>는 편집할 때 <code>C-C-C</code>로 입력해요.</p>
      <dl><dt>T · Title</dt><dd>제목 슬라이드</dd><dt>V · Verse / VL</dt><dd>절 / 마지막 절</dd><dt>PC · Pre-Chorus</dt><dd>프리코러스</dd><dt>C · Chorus</dt><dd>후렴</dd><dt>B · Bridge</dt><dd>브리지</dd><dt>Int · Interlude</dt><dd>간주</dd><dt>Coda</dt><dd>마무리</dd><dt>Tag / Tags</dt><dd>후렴 마지막 줄 1회 / 2회</dd><dt>L · Lyrics</dt><dd>가사 블록</dd></dl>
      <p>구간은 A(상반)와 B(하반)만 쓸 수 있어요. @는 변주 표시예요.</p>
      <ul>${examples.map(raw => `<li><code>${escapeHtml(raw)}</code> → <code>${escapeHtml(normalizeServiceFormHint(raw))}</code></li>`).join('')}</ul>
      <p><code>C B → CB</code>는 후렴 B 구간, <code>C-B</code>는 후렴 다음 브리지예요. 공백만으로 순서를 나누지 않아요.</p>
      <p>모호하거나 모르는 표기는 임의로 바꾸지 않아요. 예: <code>V1 A@B</code></p>
    </section></span>`;
}

// Keep pointer activation from blurring (and normalizing) the unfinished input.
globalThis.document?.addEventListener?.('pointerdown', event => {
  if (event.target.closest('[data-form-help], [data-form-help-close]')) event.preventDefault();
});
globalThis.document?.addEventListener?.('click', event => {
  const button = event.target.closest('[data-form-help]');
  const close = event.target.closest('[data-form-help-close]');
  if (!button && !close) return;
  const panel = button ? document.getElementById(button.dataset.formHelp) : close.closest('[popover]');
  if (!panel) return;
  event.preventDefault();
  if (panel.matches(':popover-open')) { panel.hidePopover(); if (close && document.activeElement === close) panel._formInput?.focus({ preventScroll: true }); return; }
  const input = button.parentElement.querySelector('input');
  panel.ontoggle = () => button.setAttribute('aria-expanded', String(panel.matches(':popover-open')));
  panel.showPopover();
  const rect = button.getBoundingClientRect();
  panel.style.left = `${Math.max(8, Math.min(rect.right - panel.offsetWidth, innerWidth - panel.offsetWidth - 8))}px`;
  panel.style.top = `${Math.max(8, Math.min(rect.bottom + 8, innerHeight - panel.offsetHeight - 8))}px`;
  // Keyboard users retain button focus; Escape returns to the unchanged input.
  panel._formInput = input;
});
globalThis.document?.addEventListener?.('keydown', event => {
  if (event.key !== 'Escape') return;
  const panel = document.querySelector('.svc-form-help-panel:popover-open');
  if (!panel) return;
  event.preventDefault(); event.stopImmediatePropagation(); panel.hidePopover(); panel._formInput?.focus({ preventScroll: true });
}, true);

function serviceFormInputWarnings(item, value = null) {
  const problem = value === null ? item && serviceItemFormGroupProblem(item) : songFormGroupProblem(value);
  if (problem) return [problem];
  if (!item || item._isDefault) return [];
  const draft = { ...item };
  if (value !== null) applyServiceItemMetadataField(draft, { dataset: { serviceItemField: "form_hint" }, value }, null);
  const service = state.services.find(candidate => candidate.id === item.service_id) || selectedServiceForEditor();
  if (!service) return [];
  const slides = buildPresenterSlidesForServiceItem(draft, service, 0, { allowHydration: false });
  return uniqueList(slides.flatMap(slide => slide.loadingContent ? [] : slide.warnings || []));
}

function syncServiceFormInputError(field) {
  if (field?.dataset.serviceItemField !== "form_hint") return;
  const serviceId = field.dataset.serviceId || state.selectedServiceId;
  const item = getServiceItems(serviceId)[Number(field.dataset.serviceItemIndex)];
  const warnings = serviceFormInputWarnings(item, field.value);
  field.classList.toggle("is-invalid", warnings.length > 0);
  field.setAttribute("aria-invalid", String(warnings.length > 0));
  field.title = warnings.join(" · ");
  const group = field.closest(".svc-board-subgroup");
  const target = group?.querySelector("[data-live-form-warnings]");
  if (!target) return;
  const liveWarnings = [...group.querySelectorAll('.svc-form-hint')].flatMap(input => {
    if (input === field) return warnings;
    const id = input.dataset.serviceId || state.selectedServiceId;
    return serviceFormInputWarnings(getServiceItems(id)[Number(input.dataset.serviceItemIndex)], input.value);
  });
  const markup = renderPresenterWarnings(uniqueList([...JSON.parse(target.dataset.staticWarnings || "[]"), ...liveWarnings]));
  if (target.innerHTML !== markup) target.innerHTML = markup;
}

function serviceScriptureDraftProblem(item, value) {
  if (!item || !serviceItemUsesScriptureReferenceInput(item) || parseServiceItemMemo(item.memo).manualScripture || !String(value || "").trim()) return "";
  return scriptureReferenceProblem(inspectScriptureReferences(value, serviceItemBibleTranslation(item, parseServiceItemMemo(item.memo))));
}

function syncServiceScriptureInputError(field) {
  if (!isDeferredServiceScriptureReferenceInput(field)) return;
  const id = field.dataset.serviceId || state.selectedServiceId;
  const item = getServiceItems(id)[Number(field.dataset.serviceItemIndex)];
  const problem = serviceScriptureDraftProblem(item, field.value);
  field.classList.toggle("is-invalid", Boolean(problem));
  field.setAttribute("aria-invalid", String(Boolean(problem)));
  field.title = problem;
  field.closest(".svc-edit-title-wrap")?.classList.toggle("is-invalid", Boolean(problem));
}

function syncServiceVersionFormErrors(field) {
  if (!["version_id", "praise_record_id"].includes(field.dataset.serviceItemField)) return;
  const id = field.dataset.serviceId || state.selectedServiceId;
  for (const input of document.querySelectorAll('.svc-form-hint')) {
    if ((input.dataset.serviceId || state.selectedServiceId) === id && input.dataset.serviceItemIndex === field.dataset.serviceItemIndex) syncServiceFormInputError(input);
  }
}

function canChooseSpecialSongLabel(item) {
  return ["special_song", "cantata"].includes(item?._worshipSectionKey)
    && ["특송", "칸타타"].includes(item.label);
}

function renderSpecialSongChoices(item, service) {
  return `<div class="service-offering-modes" role="group" aria-label="특별찬양 종류">${["특송", "칸타타"].map(label =>
    `<button class="btn ghost" type="button" aria-pressed="${label === item.label}" data-special-song-label="${label}"
      data-service-id="${escapeAttr(service.id)}" data-service-item-id="${escapeAttr(item.id)}">${label}</button>`).join("")}</div>`;
}

const SERVICE_OFFERING_MODE_LABELS = { hymn: "봉헌찬송", special: "봉헌특송", video: "봉헌찬양" };

function serviceOfferingMode(item, memo) {
  const label = compactSearchValue(item?.label);
  if (["봉헌영상", "어린이부봉헌영상"].includes(label)
    || isOfferingVideoItem(item, memo || parseServiceItemMemo(item?.memo))) return "video";
  return offeringPraiseKind(item);
}

function offeringPraiseKind(item) {
  return compactSearchValue(item?.label) === "봉헌특송" ? "special" : "hymn";
}

function serviceItemCanToggleOfferingSpecial(item = {}) {
  return templateProjectionSectionKey(item) === "offering"
    && (["봉헌찬양", "봉헌찬송", "봉헌특송"].includes(compactSearchValue(item.label)) || serviceOfferingMode(item) === "video");
}

function isChildrenOfferingVideo(url) {
  return url === CHILDREN_OFFERING_VIDEO_URL ||
    url === CHILDREN_OFFERING_VIDEO_URL.replace("mindex-gateway.mindex-b69.workers.dev", "tdulobbnppmpiqqxbvqy.supabase.co");
}
const CHILDREN_OFFERING_VIDEO_URL = "https://mindex-gateway.mindex-b69.workers.dev/storage/v1/object/public/mindex-worship-media/services/222e03ec-096e-4530-af33-d952eb23f9b7/35e6f2a3-ec9a-456d-9a28-d648e3f91a03/1792893957703-.mp4";
const CHILDREN_OFFERING_VIDEO_NAME = "문들아 머리 들어라.mp4";
const CHILDREN_OFFERING_VIDEO_TITLE = "문들아 머리 들어라";

function isOfferingVideoItem(item, memo) {
  const label = compactSearchValue(item?.label);
  return item?._worshipSectionKey === "offering" && serviceMemoElementType(memo) === "video"
    && !["참고화면", "자료화면"].includes(label)
    && (["offering.media", "offering.video"].includes(item._worshipSlotKey)
      || ["봉헌찬양", "봉헌찬송", "봉헌특송", "봉헌영상", "어린이부봉헌영상"].includes(label));
}

function offeringVideoIntro(item, memo) {
  if (!isOfferingVideoItem(item, memo) || memo.introSlide?.title) return memo.introSlide;
  const asset = normalizeServiceAsset(memo.asset || item.asset);
  const rawTitle = String(item.raw_title || "").trim();
  const title = isChildrenOfferingVideo(asset.url) ? CHILDREN_OFFERING_VIDEO_TITLE
    : (presenterTitleAssigneeTitleIsGeneric(rawTitle, item.label) || rawTitle === asset.url ? "" : rawTitle);
  return title ? { ...memo.introSlide, title } : memo.introSlide;
}

function applyOfferingVideoBulletinTitles(rows, items) {
  const byId = new Map(items.map(item => [item.id, item]));
  for (const row of rows) {
    const item = byId.get(row.id);
    if (!item) continue;
    const memo = parseServiceItemMemo(item.memo);
    if (!isOfferingVideoItem(item, memo)) continue;
    const intro = offeringVideoIntro(item, memo);
    if (intro?.title) row.config = { ...row.config, introSlide: intro };
  }
}

function renderOfferingVideoInput(item, index, model, linked) {
  const serviceId = escapeAttr(model.service?.id || item.service_id), itemId = escapeAttr(item.id);
  const title = linked ? offeringVideoIntro(item, model.parsed)?.title || "" : "";
  const hasVideo = linked && Boolean(normalizeServiceAsset(model.parsed.asset || item.asset).url);
  return `<form class="svc-edit-title-wrap svc-edit-title-wrap--song svc-offering-video-search" data-offering-video-search data-service-id="${serviceId}" data-item-id="${itemId}"
      data-current-title="${escapeAttr(title)}" data-can-rename="${linked}">
      ${renderServicePraiseInputModeControl(item, index, model, "offering_video")}
      <input class="svc-edit-title" type="search" name="query" value="${escapeAttr(title)}" aria-label="곡명" placeholder="영상 DB에서 검색" autocomplete="off" spellcheck="false" />
      ${linked ? `<button class="btn subtle" type="button" data-offering-video-rename hidden>${hasVideo ? "현재 영상 제목으로 사용" : "곡명 적용"}</button>` : ""}
      <p role="status" hidden></p>
      <div class="svc-song-picker" role="listbox" aria-label="봉헌 영상 검색 결과" hidden></div>
      ${linked ? "" : `<button class="btn subtle" type="button" data-service-offering-toggle="video"
        data-service-id="${serviceId}" data-service-item-id="${itemId}">직접 영상 연결</button>`}
    </form>`;
}

function renderOfferingVideoManager(item, index, memo, serviceId) {
  const asset = normalizeServiceAsset(memo.asset);
  return `<div class="svc-board-subgroup-audio has-audio svc-audio-manager svc-offering-video-manager" aria-label="봉헌 영상 관리">
    ${renderPresenterInputVideoControls(asset, [serviceId, item.id], { inline: true, title: offeringVideoIntro(item, memo)?.title })}
    <div class="svc-board-subgroup-audio-actions">${renderPresenterAssetUpload(item, index, memo, serviceId)}</div>
    ${renderPresenterServiceAssetUrlInput(asset, index, serviceId, "영상 공개 링크", "공개 링크", "영상 URL")}
  </div>`;
}

const offeringVideoDrafts = new WeakMap();
const offeringVideoSearches = new WeakMap();
let offeringVideoLookup;

function handleOfferingVideoInputMode(field) {
  if (!field.matches("select[data-offering-video-mode]")) return false;
  const {serviceId, offeringVideoMode: itemId} = field.dataset;
  const service = state.services.find(candidate => candidate.id === serviceId);
  if (!service) return false;
  const items = getServiceItems(serviceId);
  const index = items.findIndex(item => item.id === itemId);
  const item = items[index];
  if (!item || !serviceItemCanToggleOfferingSpecial(item)) return false;
  const memo = parseServiceItemMemo(item.memo);
  const video = isOfferingVideoItem(item, memo);
  const pending = offeringVideoDrafts.get(service);
  const selected = field.value;
  if (state.saving || serviceSourceTextHasPendingChanges(serviceSourceTextareaForService(serviceId))) {
    field.value = video || pending?.has(itemId) ? "offering_video" : servicePraiseInputMode(item, memo, service);
    return true;
  }
  if (selected === "offering_video") {
    if (!video) {
      const drafts = pending || new Set();
      drafts.add(itemId);
      offeringVideoDrafts.set(service, drafts);
      renderCurrentServiceModuleDetail();
    }
    return true;
  }
  if (pending?.delete(itemId) && !video && selected === servicePraiseInputMode(item, memo, service)) {
    renderCurrentServiceModuleDetail();
    return true;
  }
  if (!video) return false;
  const before = serviceEditSnapshot([item], serviceVideoPickFields);
  if (replaceServiceOfferingSpecial(item, offeringPraiseKind(item))) {
    updateServiceItemField(field, { deferPresenterRefresh: true });
    const updated = getServiceItems(serviceId).find(row => row.id === itemId);
    if (updated) saveUndoableServiceItemPick(service, updated, index, before, serviceVideoPickFields);
    renderCurrentServiceModuleDetail();
  }
  return true;
}

async function readOfferingVideoResults(client, search) {
  const { data, error } = await client.rpc("search_offering_videos_v1", { p_query: search });
  if (error || !Array.isArray(data)) throw error || new Error("INVALID_VIDEO_RESULTS");
  return data.flatMap(row => {
    const title = String(row.title || "").trim();
    const url = normalizePresenterMediaSource(row.asset_url);
    const kind = presenterReferenceMediaKindForSource(url);
    if (!title || !url || (kind && kind !== "video")) return [];
    return [{ title, asset: { kind: "video", name: String(row.asset_name || title), url },
      date: String(row.service_date || "") }];
  }).sort((a,b) => Number(compactSearchValue(b.title) === search) - Number(compactSearchValue(a.title) === search));
}

function loadOfferingVideoResults({ client, project, session, search }) {
  const existing = offeringVideoLookup;
  if (existing?.client === client && existing.project === project && existing.session === session
    && existing.search === search && Date.now() < existing.expires) return existing.promise;
  const entry = { client, project, session, search, expires: Infinity };
  entry.promise = readOfferingVideoResults(client, search).then(results => {
    entry.expires = Date.now() + 60_000;
    return results;
  }).catch(error => {
    if (offeringVideoLookup === entry) offeringVideoLookup = null;
    throw error;
  });
  offeringVideoLookup = entry;
  return entry.promise;
}

function handleOfferingVideoSearchInput(event) {
  const field = event.target;
  const picker = field.closest("[data-offering-video-search]");
  if (!picker || field !== picker.elements.query) return false;
  if (!event.isComposing) scheduleOfferingVideoSearch(picker, 140);
  return true;
}

function handleOfferingVideoSearch(event) {
  const picker = event.target.closest("[data-offering-video-search]");
  if (!picker) return false;
  event.preventDefault();
  event.stopPropagation();
  const request = offeringVideoSearches.get(picker);
  if (request?.results.length && request.search === offeringVideoSearchTerm(picker)) {
    selectExactOfferingVideo(picker, request);
  } else {
    scheduleOfferingVideoSearch(picker, 0, { selectExact:true });
  }
  return true;
}

function selectExactOfferingVideo(picker, request) {
  if (!request || request.search !== offeringVideoSearchTerm(picker)) return;
  if (picker.dataset.canRename === "true" && compactSearchValue(picker.dataset.currentTitle) === request.search) return;
  const exact = request.results.flatMap((video,index) => compactSearchValue(video.title) === request.search ? [index] : []);
  if (exact.length === 1) picker.querySelector(`[data-offering-video-choice="${exact[0]}"]`)?.click();
}

function offeringVideoSearchTerm(picker) {
  return compactSearchValue(picker.elements.query.value).slice(0, 256);
}

function scheduleOfferingVideoSearch(picker, delay, {selectExact = false} = {}) {
  const status = picker.querySelector("[role=status]");
  const list = picker.querySelector("[role=listbox]");
  const search = offeringVideoSearchTerm(picker);
  const rename = picker.querySelector('[data-offering-video-rename]');
  if (rename) rename.hidden = !search || picker.elements.query.value.trim() === picker.dataset.currentTitle;
  clearTimeout(offeringVideoSearches.get(picker)?.timer);
  const request = { search, client: state.client, project: state.config.url, session: state.auth.session, results: [] };
  offeringVideoSearches.set(picker, request);
  list.replaceChildren();
  list.hidden = true;
  status.hidden = !search;
  status.textContent = search ? "봉헌찬양 영상을 검색하고 있어요." : "";
  if (!search) return;
  const current = () => picker.isConnected && offeringVideoSearches.get(picker) === request
    && request.client === state.client && request.project === state.config.url && request.session === state.auth.session
    && picker.dataset.serviceId === state.selectedServiceId
    && request.search === offeringVideoSearchTerm(picker);
  request.timer = window.setTimeout(async () => {
    if (!current()) return;
    try {
      const results = await loadOfferingVideoResults(request);
      if (!current()) return;
      request.results = results;
      list.innerHTML = request.results.map((video, index) => `<button type="button" class="svc-song-picker-result" role="option" data-offering-video-choice="${index}">
        <strong>${escapeHtml(video.title)}</strong> <span>${escapeHtml(video.date)}</span>
      </button>`).join("");
      list.hidden = !request.results.length;
      status.hidden = !list.hidden;
      status.textContent = list.hidden ? "일치하는 봉헌찬양 영상이 없어요." : "";
      if (selectExact && picker.contains(document.activeElement)) selectExactOfferingVideo(picker, request);
    } catch {
      if (current()) status.textContent = "봉헌찬양 영상을 불러오지 못했어요. 다시 검색해 주세요.";
    }
  }, delay);
}

function handleOfferingVideoChoice(event) {
  const button = event.target.closest("[data-offering-video-choice],[data-offering-video-rename]");
  if (!button) return false;
  const picker = button.closest("[data-offering-video-search]");
  const { serviceId, itemId } = picker.dataset;
  const items = getServiceItems(serviceId);
  const index = items.findIndex(entry => entry.id === itemId);
  const item = items[index];
  const service = state.services.find(entry => entry.id === serviceId);
  const result = offeringVideoSearches.get(picker);
  const rename = button.hasAttribute("data-offering-video-rename");
  const title = picker.elements.query.value.trim();
  const existing = item && parseServiceItemMemo(item.memo);
  const asset = existing && normalizeServiceAsset(existing.asset || item.asset);
  const match = rename ? (title && isOfferingVideoItem(item, existing) && { title, asset })
    : result?.results[Number(button.dataset.offeringVideoChoice)];
  if (!match || !item || !service || state.saving || !serviceItemCanToggleOfferingSpecial(item)
    || result.client !== state.client || result.project !== state.config.url || result.session !== state.auth.session
    || state.selectedServiceId !== serviceId
    || result.search !== offeringVideoSearchTerm(picker)) return true;
  if (serviceSourceTextHasPendingChanges(serviceSourceTextareaForService(serviceId))) {
    showToast("편집 중인 예배 원문을 먼저 반영한 뒤 선택해 주세요.", "info");
    return true;
  }
  const previousMemo = item.memo;
  const before = serviceEditSnapshot([item], serviceVideoPickFields);
  const modeChanged = !rename && replaceServiceOfferingSpecial(item, "video");
  const memo = parseServiceItemMemo(item.memo);
  memo.asset = { ...match.asset };
  memo.introSlide = normalizeServiceIntroSlide({ ...memo.introSlide, title: match.title });
  memo.inputMode = "asset";
  const next = serializeServiceItemMemo(memo);
  if (!modeChanged && next === previousMemo) return true;
  item.memo = next;
  if (!rename) item.raw_title = memo.asset.name;
  item._worshipTemplatePlaceholder = false;
  state.dirty.service = true;
  markServiceElementDirty(serviceId, item);
  offeringVideoDrafts.get(service)?.delete(itemId);
  refreshPresenterForService(serviceId, { publish: false, renderControls: false });
  renderCurrentServiceModuleDetail();
  updateSaveState();
  if (rename && !asset.url) rememberServiceEdit(service, before, [item], serviceVideoPickFields);
  else saveUndoableServiceItemPick(service, item, index, before, serviceVideoPickFields);
  return true;
}

function childrenOfferingVideoDisplay(sectionKey, elementType, slotKey, label, asset) {
  if (sectionKey !== "offering" || elementType !== "video") return { label, asset };
  const labelKey = compactSearchValue(label);
  const defaultVideo = isChildrenOfferingVideo(asset.url);
  if (["봉헌영상", "어린이부봉헌영상"].includes(labelKey)
    || (labelKey === "영상" && (["offering.video", "offering.media"].includes(slotKey) || defaultVideo))) {
    label = "봉헌찬양";
  }
  if (defaultVideo && asset.name === "봉헌찬양 · 문들아 머리 들어라-송출용.mp4") {
    asset = { ...asset, name: CHILDREN_OFFERING_VIDEO_NAME };
  }
  return { label, asset };
}

// Creation-only default: never applied by existing-service template projection.
function applyChildrenOfferingCreationDefault(service, scaffold) {
  if (worshipAppServiceTypeId(service?.type_id) !== "children") return;
  const section = scaffold.sections.find(row => row.section_key === "offering");
  const element = scaffold.elements.find(row => row.section_id === section?.id && row.source_ref?.label === "봉헌찬양");
  if (!element) return;
  const asset = {
    kind: "video",
    name: CHILDREN_OFFERING_VIDEO_NAME,
    url: CHILDREN_OFFERING_VIDEO_URL,
  };
  Object.assign(element, {
    element_type: "video", title: "문들아 머리 들어라", song_id: null, song_version_id: null,
    input_mode: "asset", asset, template_modified: true,
    source_ref: { ...element.source_ref, label: "봉헌찬양", slotKey: "offering.video", placeholder: false },
    config: { ...element.config, elementType: "video", inputMode: "asset", asset },
  });
}

// Derived search aliases only. Never persist these as titles or subtitles.
function praiseFirstLineAliases(song, versions = song?.versions || []) {
  return [...new Set(praiseFirstLineFields(versions).map(field => field.text))];
}

// Forms can change in place. Cache only the parsed line, never media eligibility.
const praiseLineFields = new WeakMap();
function praiseFirstLineField(form) {
  const cached = praiseLineFields.get(form);
  if (cached && cached.type === form.part_type && cached.lyrics === form.lyrics) return cached.field;
  const type = normalizeFormPartType(form.part_type);
  if (!["Verse", "Chorus", "Lyrics"].includes(type)) return null;
  const line = splitFreeShowLines(normalizeLyricsForCopy(form.lyrics))
    .map(text => text.replace(/<[^>]*>/g, "").trim())
    .map(text => presenterLyricLineWithoutInlineVerseNumber(text,
      String(Number((text.match(/^\s*(\d{1,2})(?:\s*[.)])?\s+(?=\S)/) || [])[1]) || "")))
    .find(text => compactSearchValue(text) && !/^\[?(?:(?:verse|chorus|v|c)\s*\d*|\d{1,2}\s*절?|후렴)\]?[.)]?$/i.test(text));
  const field = line && searchField("incipit", line, 95, "첫 소절");
  praiseLineFields.set(form, {type:form.part_type, lyrics:form.lyrics, field});
  return field;
}

function praiseFirstLineFields(versions) {
  const fields = [];
  for (const version of versions) {
    for (const form of version.forms || []) {
      const field = praiseFirstLineField(form);
      if (field) fields.push(field);
    }
  }
  return fields;
}

function praiseFirstLineMatches(value, item = null, service = null) {
  const tokens = getSearchTokens(value), key = compactSearchValue(value);
  if (!key || !tokens.length) return [];
  const restricted = item && (serviceItemRequiresNewHymnalScoreSong(item) || servicePraiseInputMode(item, parseServiceItemMemo(item.memo), service) === "children_audio");
  const rank = restricted ? serviceSongMediaRank(item, service) : () => 0;
  return (state.songs || []).filter(song => isSelectablePraiseSong(song) && Number.isFinite(rank(song))).flatMap(song => {
    const versions = restricted ? serviceSelectableSongVersions(song, item, service) : song.versions || [];
    const fields = praiseFirstLineFields(versions);
    const exact = fields.some(field => field.candidate.compact === key);
    return exact || fields.some(field => tokens.every(token => matchSearchField(field, token))) ? [{song, exact}] : [];
  });
}

function resolvePraiseFirstLine(value, item = null, service = null) {
  const matches = praiseFirstLineMatches(value, item, service);
  const exact = matches.filter(match => match.exact);
  const candidates = exact.length ? exact : matches;
  // A partial line is a suggestion, never permission to choose/create a song.
  if (!exact.length) return {song:null, candidates};
  const groups = groupPraiseSongs(exact.map(match => match.song), true);
  const song = groups.length === 1 ? state.songs.find(song => song.id === groups[0].id) : null;
  // Legacy multi-version records require an explicit version choice; an alias
  // from a later version must never silently select the first version.
  return {song: song && !song._singleSongRecord && (song.versions || []).length > 1 ? null : song, candidates};
}


// The picker saves immediately. A following row-save click joins that receipt.
const recentSongSelectionSave = new WeakMap();
async function consumeSongSelectionSave(serviceId, itemIndex) {
  const service = state.services.find(row => row.id === serviceId);
  const selected = recentSongSelectionSave.get(service);
  const item = getServiceItems(serviceId)[itemIndex];
  if (!selected || selected.itemId !== item?.id || selected.songId !== item.song_id) return false;
  recentSongSelectionSave.delete(service);
  return Boolean(await selected.done) && !state.dirtyServiceElementIds.get(serviceId)?.has(item.id)
    && !state.dirtyServiceStructureIds.has(serviceId);
}

// Only explicit picks and moves own undo entries. Never snapshot lyrics, media or the service.
const serviceEditHistory = new Map();
const serviceMoveFields = ["sort_order", "label", "_worshipSectionId", "_worshipSectionKey",
  "_worshipSectionTitle", "_worshipSectionOrder", "_worshipSectionTemplateModified", "_worshipElementOrder", "_worshipSlotKey",
  "_worshipElementTemplateModified", "_worshipTemplatePlaceholder"];
const servicePickFields = ["song_id", "version_id", "song_version_id", "raw_title"];
const serviceVideoPickFields = [...servicePickFields, "label", "memo", "_worshipSlotKey",
  "_worshipElementTemplateModified", "_worshipTemplatePlaceholder"];

function serviceEditField(item, key) {
  // Editor normalization stores the version under version_id only.
  return key === "song_version_id" ? item.song_version_id || item.version_id || null : item[key];
}

function serviceEditSnapshot(items, fields) {
  return items.map(item => Object.fromEntries(["id", ...fields].map(key => [key, serviceEditField(item, key)])));
}

function rememberServiceEdit(service, before, after, fields) {
  if (!service || !before || before.length !== after.length) return null;
  const previous = new Map(before.map(row => [row.id, row]));
  const changes = [];
  for (const item of after) {
    const old = previous.get(item.id);
    if (!old || !item.id) return null;
    for (const field of fields) {
      const value = serviceEditField(item, field);
      if (old[field] !== value) changes.push({id:item.id, field, before:old[field], after:value});
    }
  }
  const moved = fields === serviceMoveFields && before.some((row, i) => row.id !== after[i].id);
  if (!changes.length && !moved) return null;
  const entry = { changes, beforeOrder:moved && before.map(row => row.id), afterOrder:moved && after.map(row => row.id) };
  const history = serviceEditHistory.get(service.id) || [];
  history.push(entry);
  if (history.length > 30) history.shift();
  serviceEditHistory.set(service.id, history);
  return entry;
}

function reverseServiceEdit(entry, items) {
  const rows = new Map(items.map(item => [item.id, item]));
  if (entry.afterOrder && (entry.afterOrder.length !== items.length ||
      entry.afterOrder.some((id, i) => items[i].id !== id))) return null;
  if (entry.changes.some(change => !rows.has(change.id) || serviceEditField(rows.get(change.id), change.field) !== change.after)) return null;
  for (const change of entry.changes) {
    rows.set(change.id, {...rows.get(change.id), [change.field]:change.before});
  }
  return (entry.beforeOrder || items.map(item => item.id)).map(id => rows.get(id));
}

function handleServiceEditUndo(event) {
  if (event.defaultPrevented || event.repeat || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey)
      || event.key?.toLowerCase() !== "z" || event.isComposing || event.keyCode === 229) return false;
  if ([event.target, document.activeElement].some(node => node?.isContentEditable ||
      node?.closest?.('input, textarea, select, [role="textbox"]'))) return false;
  if (!["service","presenter"].includes(state.module)) return false;
  const board = refs.detailPane?.querySelector("#servicePresenterControls");
  if (board?.dataset.serviceId !== state.selectedServiceId && !refs.detailPane?.querySelector("[data-service-item-field]")) return false;
  const service = selectedServiceForEditor();
  const history = service && serviceEditHistory.get(service.id);
  const entry = history?.at(-1);
  if (!entry || service.id !== state.selectedServiceId) return false;
  event.preventDefault();
  if (entry.pending || activeServiceSavePromise) {
    showToast("저장이 끝난 뒤 다시 실행 취소해 주세요.", "info");
    return true;
  }
  const draftFields = document.querySelectorAll("input[data-service-item-field], textarea[data-service-item-field]");
  if ([...draftFields].some(field => (field.dataset.serviceId || state.selectedServiceId) === service.id && field.dataset.initialValue !== undefined && field.value !== field.dataset.initialValue)) {
    showToast("입력 중인 내용을 먼저 확정해 주세요.", "info");
    return true;
  }
  const items = reverseServiceEdit(entry, state.serviceItems[service.id] || []);
  history.pop();
  if (!items) {
    history.length = 0;
    showToast("편집 내용이 달라져 실행 취소할 수 없습니다.", "info");
    return true;
  }
  const selected = state.serviceItems[service.id][state.selectedServiceItemIndex]?.id;
  state.serviceItems[service.id] = items;
  if (selected) state.selectedServiceItemIndex = items.findIndex(row => row.id === selected);
  if (entry.beforeOrder) markServiceStructureDirty(service.id);
  for (const {id} of entry.changes) markServiceElementDirty(service.id, {id});
  state.dirty.service = true;
  refreshPresenterForService(service.id, {publish:false, renderControls:false});
  renderCurrentServiceModuleDetail();
  if (entry.beforeOrder) renderServiceList();
  updateSaveState();
  showToast("변경을 되돌렸습니다. 저장하면 반영됩니다.", "info");
  return true;
}

function saveUndoableServiceItemPick(service, item, index, before, fields, options) {
  const entry = rememberServiceEdit(service, before, [item], fields);
  const done = saveCommittedServiceItem(index, service.id, options);
  if (entry) {
    entry.pending = true;
    Promise.resolve(done).then(() => { entry.pending = false; }, () => { entry.pending = false; });
  }
  return done;
}

function renderGroupedServiceTitle(item, origIndex, subModel, chip) {
  return `<div class="svc-edit-title-wrap${subModel.strictSong ? " svc-edit-title-wrap--song" : ""}${subModel.titleInvalid ? " is-invalid" : ""}">
            <span class="svc-subsection-chip">${escapeHtml(chip)}</span>
            ${renderServicePraiseInputModeControl(item, origIndex, subModel)}
            ${subModel.showTitle ? `
              <input
                class="svc-edit-title${subModel.titleInvalid ? " is-invalid" : ""}"
                type="text"
                data-service-item-field="raw_title"
                data-service-item-index="${origIndex}"
                value="${escapeAttr(subModel.titleValueOverride !== undefined ? subModel.titleValueOverride : subModel.titleValue || item.raw_title || "")}"
                placeholder="${escapeAttr(subModel.titlePlaceholder)}"
                onkeydown="handleDetailKeydown(event)"
                ${subModel.song ? `autocomplete="off" spellcheck="false"` : ""}
                ${subModel.scripture ? `list="serviceScriptureOptions"` : ""}
                ${subModel.strictSong ? `data-service-song-required="true"` : ""}
                ${subModel.titleInvalid ? `aria-invalid="true"` : ""}
                aria-label="항목 내용"
              />`
              : `<span class="svc-edit-empty" aria-hidden="true"></span>`}
            ${renderServiceSongPicker(item, origIndex, subModel)}
            ${renderServiceEditorFormControls(item, origIndex, subModel, { compact: true, placeholder: "송폼" })}
            ${renderServiceItemLinkControl(item, origIndex)}
          </div>`;
}

// Match the live editor, including in-place edits. The document and its
// history are receipt bookkeeping, not template inputs.
const songPreviewProjections = new WeakMap();
let pickedProjection = null;

function pickedProjectionSignature(service, items) {
  const ref = { ...service._worshipSourceRef };
  delete ref[MINDEX_SERVICE_DOCUMENT_SOURCE_REF_KEY];
  delete ref[MINDEX_SERVICE_DOCUMENT_HISTORY_SOURCE_REF_KEY];
  return JSON.stringify([{ ...service, _worshipSourceRef:ref }, items, state.serviceTypes,
    [...state.templateElementSuppressions.values()].filter(row => row.service_id === service.id)]);
}

function pickerProjectionStamp(service, projected) {
  return { service, projected, client:state.client, songs:state.songs, fields:state.searchCache.songFields,
    signature:pickedProjectionSignature(service, projected) };
}

function pickerProjectionCurrent(pick, service) {
  return pick && pick.service === service && service === selectedServiceForEditor()
    && pick.client === state.client && pick.projected === state.serviceItems[service.id]
    && pick.songs === state.songs && pick.fields === state.searchCache.songFields
    && !state.dirtyServiceStructureIds.has(service.id)
    && pick.signature === pickedProjectionSignature(service, pick.projected);
}

function reuseSongPreview(button, index) {
  const picker = button.closest(".svc-song-picker");
  const pick = songPreviewProjections.get(picker);
  if (!pick) return;
  songPreviewProjections.delete(picker);
  if (pick.index === index && pickerProjectionCurrent(pick, pick.service)) {
    serviceItemsScopeCache.set(pick.service.id, pick);
  }
}

function rememberPickedProjection(service, itemId) {
  const entry = serviceItemsScopeCache.get(service.id);
  if (!entry || entry.service !== service || entry.projected !== state.serviceItems[service.id]) return;
  const pick = { ...pickerProjectionStamp(service, entry.projected), itemId };
  pickedProjection = pick;
  setTimeout(() => { if (pickedProjection === pick) pickedProjection = null; }, 0);
}

function takePickedProjectionStamp(service, itemId) {
  const pick = pickedProjection;
  return readPickedProjection(service, itemId) ? pick : null;
}

function readPickedProjection(service, itemId = null) {
  const pick = pickedProjection;
  if (!pick || pick.service !== service || (itemId && pick.itemId !== itemId)) return null;
  if (itemId) pickedProjection = null;
  if (!pickerProjectionCurrent(pick, service)) {
    pickedProjection = null;
    return null;
  }
  return pick.projected;
}

// A grouped DB song pick changes only its title, version and form controls.
// Leave the surrounding editor, including other unfinished inputs, intact.
function refreshPickedPraiseTitle(service, index, picked) {
  if (!service || state.servicePrepEditorOpenId !== service.id || state.dirtyServiceStructureIds.has(service.id)) return false;
  const input = refs.detailPane.querySelector(`.svc-prep-editor .svc-edit-item--praise-sub [data-service-item-field="raw_title"][data-service-item-index="${index}"]`);
  const wrap = input?.closest(".svc-edit-title-wrap");
  if (!wrap) return false;
  const item = getServiceItems(service.id)[index];
  if (!item || item.id !== picked.id || item.song_id !== picked.song_id) return false;
  const model = serviceItemEditorModel(item, { service });
  if (!model.strictSong || servicePraiseUsesDirectLyrics(model.praiseInputMode) || serviceItemConnectedPraise(item, model.parsed)?.groupId) return false;
  const group = wrap.closest(".svc-group--praise");
  const first = group?.querySelector(":scope > .svc-edit-item") === wrap.closest(".svc-edit-item");
  const label = first && group.querySelector(":scope > .svc-group-head .svc-group-label-wrap");
  if (!group || (first && !label)) return false;
  const template = document.createElement("template");
  template.innerHTML = renderGroupedServiceTitle(item, index, model, wrap.querySelector(".svc-subsection-chip").textContent);
  const next = template.content.firstElementChild;
  if (label) {
    const title = label.querySelector(".svc-group-label");
    const badge = renderServiceTemplateBadge(service.type_id, item);
    if (!title) return false;
    label.innerHTML = title.outerHTML + badge + renderServiceEditorFormControls(item, index, model, { compact:true, placeholder:"송폼/범위" });
    refreshIcons(label);
  }
  wrap.replaceWith(next);
  refreshIcons(next);
  return true;
}

function saveUndoableServiceSongPick(service, item, index, before) {
  const mode = servicePraiseInputMode(item, parseServiceItemMemo(item.memo), service);
  const pickedSongId = servicePraiseUsesDirectLyrics(mode) ? null : item.song_id;
  const done = saveUndoableServiceItemPick(service, item, index, before, servicePickFields, { pickedSongId });
  recentSongSelectionSave.set(service, { itemId:item.id, songId:item.song_id, done });
}

function rememberServiceMove(serviceId, before) {
  if (before) rememberServiceEdit(state.services.find(row => row.id === serviceId), before, state.serviceItems[serviceId], serviceMoveFields);
}


// Draft-only DB search lifecycle; no worship saves or output publication.
const serviceSongComposingFields = new WeakSet();
const serviceSongPreviewRequests = new WeakMap();

function handleServiceSongComposition(event) {
  const field = event.target.closest?.('[data-service-item-field="raw_title"]');
  if (!field || !isServiceSongTitleInputField(field)) return;
  if (event.type === "compositionstart") serviceSongComposingFields.add(field);
  else serviceSongComposingFields.delete(field);
  scheduleServiceSongPickerPreview(field);
}

// Search the input draft without committing it to the service or live output.
function scheduleServiceSongPickerPreview(field, { composing = false } = {}) {
  const key = deferredServiceTextPreviewKey(field);
  clearDeferredServiceTextPreview(field);
  const serviceId = field.dataset.serviceId || state.selectedServiceId;
  const index = Number(field.dataset.serviceItemIndex);
  const itemId = getServiceItems(serviceId)[index]?.id;
  const query = field.value;
  const request = Symbol();
  serviceSongPreviewRequests.set(field, request);
  const isCurrent = () => field.isConnected && state.selectedServiceId === serviceId
    && serviceSongPreviewRequests.get(field) === request && field.value === query;
  const picker = () => field.closest(".svc-edit-title-wrap")?.querySelector(".svc-song-picker");
  // Remove a previous registration action immediately, including during IME composition.
  if (picker()) picker().outerHTML = '<div class="svc-song-picker" hidden></div>';
  if (composing || serviceSongComposingFields.has(field)) return;
  const renderPreview = (message = "") => {
    if (!isCurrent() || serviceSongComposingFields.has(field)) return;
    const projected = getServiceItems(serviceId);
    const item = projected[index];
    if (!item || item.id !== itemId) return;
    const picker = field.closest(".svc-edit-title-wrap")?.querySelector(".svc-song-picker");
    if (!picker) return;
    const service = state.services.find((candidate) => candidate.id === serviceId);
    const draft = { ...item, raw_title: field.value, song_id: null, version_id: null, song_version_id: null };
    const model = { ...serviceItemEditorModel(draft, { service }), linkedSong: null, songVersions: [] };
    picker.outerHTML = message
      ? `<div class="svc-song-picker"><span class="svc-song-picker-hint">${escapeHtml(message)}</span></div>`
      : renderServiceSongPicker(draft, index, model);
    const results = field.closest(".svc-edit-title-wrap")?.querySelector(".svc-song-picker");
    if (service && results?.querySelector("[data-service-song-select]")) {
      songPreviewProjections.set(results, { ...pickerProjectionStamp(service, projected), index });
    }
  };
  deferredServiceTextPreviewTimers.set(key, window.setTimeout(async () => {
    deferredServiceTextPreviewTimers.delete(key);
    if (!isCurrent() || serviceSongComposingFields.has(field)) return;
    if (String(query).trim() && !songCatalogLoaded && canUseClientData()) {
      renderPreview("찬양 목록 불러오는 중");
      try {
        await loadSongs({ searchOnly: true });
      } catch (error) {
        renderPreview("찬양 목록을 불러오지 못했습니다. 다시 입력해 주세요.");
        return;
      }
    }
    renderPreview();
  }, songCatalogLoaded ? 40 : 150));
}

function servicePickerCache() {
  const cache = state.searchCache;
  if (cache.pickerSource !== state.songs || cache.pickerCount !== state.songs.length) {
    cache.songPicker.clear();
    cache.pickerSource = state.songs;
    cache.pickerCount = state.songs.length;
    cache.pickerLookup = null;
  }
  return cache;
}

function servicePickerArtistHint(song) {
  const links = window.MindexSetlistLinks;
  if (!links) return "";
  const lookup = servicePickerCache().pickerLookup ||= {};
  const peers = lookup.titlePeers ||= links.buildTitlePeers(state.songs);
  return links.artistHint(song, peers.get(links.titleKey(song.title)));
}

function serviceSongRegistrationState(query, item, service) {
  const text = String(query || "").trim();
  if (!text || /[ㄱ-ㅎㅏ-ㅣ]/u.test(text)) return "typing";
  if (!songCatalogLoaded || songLoadPromise
    || (serviceItemRequiresNewHymnalScoreSong(item) && !state.hymnScoreManifestLoaded)) return "loading";
  if (presenterPreparationNumberOnlyHymnReference(presenterPreparationSongContent(text))) return "hymn";
  return serviceSongPickerResults(text, item, service, 1, { unrestricted: true }).length ? "existing" : "ready";
}

// Creation defaults live on the service type, separate from archived leaders.
let setlistDefaultLeaderType = "";
const setlistDefaultLeaderDrafts = new WeakMap();

function renderSetlistDefaultLeader() {
  const types = state.serviceTypes.filter(type => type._worshipId && serviceUsesPraiseLeader(type.id));
  if (!types.length) return "";
  const type = types.find(row => row.id === setlistDefaultLeaderType) || types[0];
  const draft = setlistDefaultLeaderDrafts.get(state.client)?.get(type.id);
  return `<div class="svc-setlist-default" data-setlist-default>
    <select data-setlist-default-type aria-label="기본값 적용 예배 종류">
      ${types.map(row => `<option value="${escapeAttr(row.id)}"${row === type ? " selected" : ""}>${escapeHtml(row.name)}</option>`).join("")}
    </select>
    <label><span>인도자 기본값 <small>생성 시 적용</small></span>
      <input type="text" maxlength="100" data-setlist-default-leader="${escapeAttr(type.id)}"
        data-original="${escapeAttr(draft?.original ?? defaultServicePraiseLeader(type.id))}"
        value="${escapeAttr(draft?.value ?? defaultServicePraiseLeader(type.id))}"
        title="Enter를 누르거나 입력칸을 나가면 저장" placeholder="미지정"${state.client ? "" : " disabled"}${draft?.saving ? " readonly" : ""}>
    </label>
    <span class="svc-setlist-default-status" data-setlist-default-status role="status">${escapeHtml(draft?.saving ? "저장 중" : draft?.error || "")}</span>
  </div>`;
}

function handleSetlistDefaultLeaderControl(event) {
  const input = event.target.closest("[data-setlist-default-leader]");
  if (!input) {
    if (event.type !== "change" || !event.target.matches("[data-setlist-default-type]")) return false;
    setlistDefaultLeaderType = event.target.value;
    refreshSetlistDefaultLeader({ typeChanged: true });
    refs.detailPane.querySelector("[data-setlist-default-type]")?.focus();
    return true;
  }
  if (!state.client) return true;
  let drafts = setlistDefaultLeaderDrafts.get(state.client);
  if (!drafts) setlistDefaultLeaderDrafts.set(state.client, drafts = new Map());
  const id = input.dataset.setlistDefaultLeader;
  const draft = drafts.get(id) || { original: input.dataset.original };
  if (draft.saving) return true;
  if (event.type === "keydown") {
    if (event.key === "Escape") {
      event.preventDefault();
      drafts.delete(id);
      input.value = input.dataset.original = draft.original;
      input.closest("[data-setlist-default]").querySelector("[data-setlist-default-status]").textContent = "";
    }
    if (event.key !== "Enter") return true;
    event.preventDefault();
    draft.reviewRequired = false;
  }
  draft.value = input.value;
  drafts.set(id, draft);
  if (event.type !== "input" && !draft.reviewRequired) void saveSetlistDefaultLeader(input, id, draft, drafts);
  return true;
}

function refreshSetlistDefaultLeader({ typeChanged = false } = {}) {
  const section = refs.detailPane?.querySelector("[data-setlist-default]");
  if (section && (typeChanged || !section.querySelector("[data-setlist-default-leader]:focus"))) section.outerHTML = renderSetlistDefaultLeader();
}

async function saveSetlistDefaultLeader(input, id, draft, drafts) {
  const client = state.client, dbId = serviceTypeById(id)?._worshipId;
  if (!dbId) return;
  const value = cleanServiceAssignee(draft.value);
  const status = () => refs.detailPane?.querySelector(
    `[data-setlist-default-leader="${CSS.escape(id)}"]`)?.closest("[data-setlist-default]");
  const show = (text, saving) => {
    if (state.client !== client) return;
    const section = status();
    if (!section) return;
    section.querySelector("[data-setlist-default-status]").textContent = text;
    section.querySelector("[data-setlist-default-leader]").readOnly = saving;
  };
  if (value === draft.original) {
    drafts.delete(id);
    input.value = input.dataset.original = value;
    show("", false);
    return;
  }
  draft.saving = true;
  show("저장 중", true);
  try {
    const table = () => client.from("mindex_worship_service_types");
    const current = await table().select("config,updated_at").eq("id", dbId).single();
    if (current.error) throw current.error;
    const { config, updated_at } = current.data;
    const savedValue = cleanServiceAssignee(config.defaultPraiseLeader);
    if (state.client !== client) return;
    if (savedValue !== draft.original && savedValue !== value) {
      draft.original = savedValue;
      draft.reviewRequired = true;
      throw new Error(`현재 서버 값은 ‘${savedValue || "미지정"}’이에요. 입력한 값으로 바꾸려면 Enter를 눌러 주세요.`);
    }
    let saved = config;
    if (savedValue !== value) {
      const result = await table().update({ config: { ...config, defaultPraiseLeader: value } })
        .eq("id", dbId).eq("updated_at", updated_at).select("config").maybeSingle();
      if (result.error) throw result.error;
      if (result.data?.config?.defaultPraiseLeader !== value) throw new Error("기본값이 변경됐어요. 다시 시도해 주세요.");
      saved = result.data.config;
    }
    if (state.client !== client) return;
    const type = serviceTypeById(id);
    if (type?._worshipId === dbId) type._worshipConfig = saved;
    drafts.delete(id);
    const currentInput = status()?.querySelector("[data-setlist-default-leader]");
    if (currentInput) currentInput.value = currentInput.dataset.original = value;
    show("저장됨", false);
    window.MINDEX_CONTENT_LIVE?.publish("service-settings", "all");
  } catch (error) {
    draft.error = error.message || "저장하지 못했어요. 다시 시도해 주세요.";
    show(draft.error, false);
  } finally {
    draft.saving = false;
  }
}

function renderServiceOfferingSpecialToggle(item, service) {
  if (!serviceItemCanToggleOfferingSpecial(item)) return "";
  const selected = offeringPraiseKind(item);
  return `<div class="service-offering-modes" role="group" aria-label="봉헌찬양 설정">${Object.entries(SERVICE_OFFERING_MODE_LABELS)
    .filter(([mode]) => mode !== "video")
    .map(([mode, label]) => `<button class="btn ghost" type="button" aria-pressed="${selected === mode}"
      data-service-offering-toggle="${mode}" data-service-id="${escapeAttr(service.id)}"
      data-service-item-id="${escapeAttr(item.id)}">${mode === "hymn" && item.label === "봉헌찬양" ? item.label : label}</button>`).join("")}</div>`;
}
