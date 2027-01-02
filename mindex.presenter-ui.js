function serviceOutlineSlideTarget(serviceOutlineItem, options = {}) {
  const serviceId = serviceOutlineItem?.dataset?.serviceOutlineService || state.selectedServiceId;
  const rawItemIndex = Number(serviceOutlineItem?.dataset?.serviceOutlineItemIndex);
  const rawItemId = String(serviceOutlineItem?.dataset?.serviceOutlineItemId || "").trim();
  const slideValue = String(serviceOutlineItem?.dataset?.serviceOutlineSlide || "").trim();
  const slides = options.slides || presenterSlidesForService(serviceId);
  const resolved = options.resolved || resolveServiceOutlineItem(serviceId, rawItemIndex, rawItemId);
  const currentItem = resolved?.item || null;
  const itemIndex = resolved?.index ?? rawItemIndex;
  let slideIndex = -1;
  if (currentItem) {
    const datasetSlideIndex = slideValue ? Number(slideValue) : -1;
    // The outline already owns the exact first slide. Rebuilding the complete
    // item-to-slide index on every click made long services feel unresponsive.
    if (Number.isFinite(datasetSlideIndex)
      && presenterSlideBelongsToItem(slides[datasetSlideIndex], currentItem)) {
      slideIndex = datasetSlideIndex;
    } else {
      const slideIndexByItemId = buildPresenterSlideItemIndexMap(slides);
      slideIndex = firstPresenterSlideIndexForServiceItem(currentItem, slides, slideIndexByItemId);
    }
  } else if (slideValue) {
    slideIndex = Number(slideValue);
  }
  if (!Number.isFinite(slideIndex) || slideIndex < 0 || !serviceId) return null;
  if (slideIndex >= slides.length) slideIndex = Math.max(slides.length - 1, 0);
  return { itemIndex, serviceId, slideIndex };
}

function presenterOrderDisplayLabel(value = "") {
  const label = String(value || "");
  // Hide sequence numbers only in output headings, never in stored labels/content.
  return label.replace(/^([가-힣A-Za-z][가-힣A-Za-z ]*?)\s*(?:\d+|[①-⑳㉑-㉟㊱-㊿])(?:\s*[·–~-]\s*(?:\d+|[①-⑳㉑-㉟㊱-㊿]))*\s*$/u,
    (_, name) => name.trim());
}

function focusPresenterPreparationTarget(serviceId, target = {}) {
  if (!serviceId || !target) return;
  requestAnimationFrame(() => {
    const roots = [refs.songList, refs.rightSidebar, refs.detailPane];
    const root = roots.find((candidate) => candidate?.querySelector?.(`[data-presenter-preparation-field][data-service-id="${cssEscape(serviceId)}"]`));
    if (!root) return;
    const inputRoot = root.querySelector(".svc-presenter-input-rail .svc-presenter-preparation-input");
    const selector = target.apply
      ? `[data-presenter-preparation-apply][data-service-id="${cssEscape(serviceId)}"]`
      : `[data-presenter-preparation-field][data-service-id="${cssEscape(serviceId)}"][data-presenter-preparation-field-label="${cssEscape(target.label || "")}"]`;
    const field = inputRoot?.querySelector(selector) || root.querySelector(selector);
    field?.focus?.();
    if (!target.apply && typeof field?.select === "function") field.select();
  });
}

function presenterPreparationDraftForService(serviceId, options = {}) {
  if (options.draft != null) return options.draft?.kind === "fields" ? options.draft : String(options.draft || "").trim();
  const service = state.services.find((candidate) => candidate.id === serviceId);
  const selector = `[data-presenter-preparation-field][data-service-id="${cssEscape(serviceId)}"]`;
  const input = refs.songList?.querySelector(selector)
    || refs.rightSidebar?.querySelector(selector)
    || refs.detailPane?.querySelector(selector)
    || null;
  const draft = input && service
    ? presenterPreparationDraftFromRoot(input.closest(".svc-presenter-preparation-input"), service)
    : state.presenterPreparationDrafts[serviceId];
  return draft?.kind === "fields" ? draft : String(draft || "").trim();
}

// Keep the mounted left editor during same-service list/remote refreshes.
function setPresenterSidebarContent(html, service) {
  const current = refs.songList.querySelector('.service-sidebar--presenter');
  const template = document.createElement('template');
  template.innerHTML = html.trim();
  const next = template.content.firstElementChild;
  let patched = true;
  if (service?.id && current?.dataset.serviceId === service.id) {
    refreshIcons(next);
    patched = patchPresenterControlTree(current, next);
  } else refs.songList.replaceChildren(template.content);
  refs.songList.querySelectorAll('[data-presenter-preparation-field]').forEach(syncPresenterPreparationControls);
  return patched;
}

function patchPresenterControlTree(current, next) {
  if (current.matches?.("[data-presenter-footer]") && next.matches?.("[data-presenter-footer]")) return true;
  // An active order editor owns its DOM, including an unfinished IME composition.
  // Input events already retain its draft; remote/preview refreshes must not rewrite it.
  if (current.matches?.('.svc-presenter-input-rail')
    && current.dataset.serviceId === next.dataset?.serviceId
    && current.contains(document.activeElement)
    && !document.activeElement.closest("[data-service-section-action], [data-add-section-item]")) {
    return false;
  }
  if (current.isEqualNode(next)) return true;
  if (current.nodeType !== next.nodeType || current.nodeName !== next.nodeName) {
    current.replaceWith(next.cloneNode(true));
    return true;
  }
  if (current.nodeType !== Node.ELEMENT_NODE) {
    current.textContent = next.textContent;
    return true;
  }
  // A positional patch must not transfer dirty textarea values to a different item.
  if ((current.matches(".service-outline-element") && current.dataset.inlineElementId !== next.dataset.inlineElementId)
    || (current.matches(".svc-board-subgroup-control-item") && current.dataset.serviceItemId !== next.dataset.serviceItemId)) {
    current.replaceWith(next.cloneNode(true));
    return true;
  }
  // Preview geometry belongs to the mounted frame, not the slide markup.
  const preserveCitationDraft = current.matches?.("[data-presenter-citation-reference-input]")
    && next.matches?.("[data-presenter-citation-reference-input]")
    && current.dataset.serviceId === next.dataset.serviceId
    && current.dataset.presenterCitationElementId === next.dataset.presenterCitationElementId;
  const scale = current.style?.getPropertyValue("--presenter-preview-scale");
  if (scale) next.style.setProperty("--presenter-preview-scale", scale);
  if (current.tagName === "DETAILS" && current.open) next.open = true;
  for (const attr of [...current.attributes]) {
    if (!next.hasAttribute(attr.name)) current.removeAttribute(attr.name);
  }
  for (const attr of [...next.attributes]) {
    if (current.getAttribute(attr.name) !== attr.value) current.setAttribute(attr.name, attr.value);
  }
  const editingTransientInput = current === document.activeElement && current.matches?.("[data-live-scripture-input], [data-offering-video-search] input[name=query]");
  if (current instanceof HTMLInputElement && !editingTransientInput && !preserveCitationDraft && !current._videoSeekOwner && current.value !== next.value) current.value = next.value;
  const previousChildren = [...current.childNodes];
  const nextChildren = [...next.childNodes];
  let patched = true;
  nextChildren.forEach((child, index) => {
    if (previousChildren[index]) {
      if (!patchPresenterControlTree(previousChildren[index], child)) patched = false;
    }
    else current.appendChild(child.cloneNode(true));
  });
  previousChildren.slice(nextChildren.length).forEach((child) => child.remove());
  if (current.matches('select[data-service-item-field="praise_input_mode"]') && current.value !== next.value) {
    // Updating option attributes alone does not reset a user's selection.
    current.value = next.value;
  }
  return patched;
}

let pendingPresenterNavigationControls = null;

function cancelPresenterNavigationControls() {
  const pending = pendingPresenterNavigationControls;
  if (!pending) return;
  window.cancelAnimationFrame(pending.frame);
  window.clearTimeout(pending.timer);
  window.clearTimeout(pending.fallback);
  pendingPresenterNavigationControls = null;
}

function presenterNavigationWaitsForMedia(previousIndex, index, slide) {
  return Math.abs(index - previousIndex) > 1 && presenterSlideHasMediaFrame(slide);
}

function presenterSlideHasMediaFrame(slide) {
  return presenterSlideLayout(slide) === PRESENTER_SLIDE_LAYOUTS.MEDIA
    && [PRESENTER_ELEMENT_TYPES.IMAGE, PRESENTER_ELEMENT_TYPES.VIDEO].includes(presenterSlideElementType(slide));
}

function scheduleLivePresenterNavigationControls(serviceId, options, waitForMediaFrame) {
  const output = state.presenter.outputWindow;
  if (!output || output.closed || state.module !== "presenter" || state.selectedServiceId !== serviceId) return false;
  schedulePresenterNavigationControls(serviceId, options, waitForMediaFrame);
  return true;
}

function releasePresenterNavigationForMediaFrame(messageId) {
  const pending = pendingPresenterNavigationControls;
  if (messageId && pending?.mediaMessageId === messageId) pending.refresh();
}

function reportPresenterNavigationMediaFrame(layer, video, token, report) {
  if (!report) return;
  const afterPaint = () => window.requestAnimationFrame(() => window.setTimeout(() => {
    if (token === presenterOutputRenderState.token && layer.classList.contains("is-active")) report();
  }, 0));
  if (video?.autoplay && typeof video.requestVideoFrameCallback === "function") {
    video.requestVideoFrameCallback(afterPaint);
  } else if (!video || video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
    afterPaint();
  } else {
    video.addEventListener("loadeddata", afterPaint, { once: true });
  }
}

function schedulePresenterNavigationControls(serviceId, options, waitForMediaFrame = false) {
  cancelPresenterNavigationControls();
  const { outputSessionId, outputGeneration, slides, index } = state.presenter;
  const pending = {};
  const refresh = () => {
    if (pendingPresenterNavigationControls !== pending) return;
    cancelPresenterNavigationControls();
    const current = state.presenter;
    if (current.outputSessionId !== outputSessionId || current.outputGeneration !== outputGeneration
      || current.slides !== slides || current.index !== index || current.safetyBlank || current.liveScripture?.active
      || state.module !== "presenter"
      || state.selectedServiceId !== serviceId || !presenterControllerIsLive(serviceId)) return;
    updatePresenterNavigationControls(serviceId, true, options);
  };
  pendingPresenterNavigationControls = pending;
  if (waitForMediaFrame && presenterTransportLatest?.payload?.messageId) {
    // Mounting a distant board section can delay the output's first media paint.
    pending.mediaMessageId = presenterTransportLatest.payload.messageId;
    pending.refresh = refresh;
    pending.fallback = window.setTimeout(refresh, 250);
    return;
  }
  // The first controller RAF can run before the output has had a rendering
  // opportunity. Leave one frame for the output before updating the board.
  // A covered controller may not receive animation frames promptly.
  pending.frame = window.requestAnimationFrame(() => {
    pending.frame = window.requestAnimationFrame(() => {
      pending.timer = window.setTimeout(refresh, 0);
    });
  });
  pending.fallback = window.setTimeout(refresh, 50);
}

function bindPresenterViewportLifecycleEvents() {
  const refreshPreviewLayout = () => {
    if (state.module !== "presenter") return;
    schedulePresenterPreviewLayoutUpdate(refs.detailPane);
  };

  window.addEventListener("resize", refreshPreviewLayout);
  window.visualViewport?.addEventListener?.("resize", refreshPreviewLayout);

  if (typeof MutationObserver !== "undefined") {
    const presenterViewportObserver = new MutationObserver(refreshPreviewLayout);
    presenterViewportObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style"],
    });
  }

  window.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") {
      persistListScrollState();
      return;
    }
    refreshPreviewLayout();
    scheduleServiceMusicResume("visibility");
  });
  window.addEventListener("pagehide", persistListScrollState);
}

function bindPresenterInputGuardEvents() {
  window.addEventListener("keydown", (event) => {
    if (event.target.closest?.('dialog[open], [aria-modal="true"]')) return;
    scheduleServiceMusicResume("keydown");
    const presenterJumpInput = event.target.closest?.("[data-presenter-jump-input]");
    if (presenterJumpInput && event.key === "Escape") {
      event.preventDefault();
      event.target.blur?.();
      clearPresenterJumpDraft(presenterJumpInput.dataset.serviceId || state.presenter.serviceId);
      event.stopImmediatePropagation?.();
      event.stopPropagation();
      return;
    }
    if (shouldBlockPresenterMusicControlNavigationKeydown(event)) {
      event.preventDefault();
      event.target.blur?.();
      event.stopImmediatePropagation?.();
      event.stopPropagation();
    }
  }, { capture: true });

  window.addEventListener("pointerup", (event) => {
    if (event.target.closest?.('dialog[open], [aria-modal="true"]')) return;
    scheduleServiceMusicResume("pointerup");
  }, { capture: true });
}

function presenterLyricsSlidesForServiceItem({
  item, section, index, song, version, displayText, label, forms, formWarnings,
}) {
  let contentIndex = 0;
  return forms.flatMap((form, sequenceIndex) => {
    if (form._presenterTitle) return [presenterSequenceTitleSlide(item, section, song, version, displayText, index, sequenceIndex)];
    const formIndex = contentIndex++;
    if (form._presenterBlank) {
      return [{
        id: `${item.id || index}:blank:${form._presenterToken || formIndex}:${formIndex}`,
        ...section,
        elementType: PRESENTER_ELEMENT_TYPES.BLANK,
        layout: PRESENTER_SLIDE_LAYOUTS.BLANK,
        type: "blank",
        label,
        title: form.label || "빈 화면",
        formLabel: form.label || "", songInstrumental: form._presenterToken === "instrumental",
        marker: "",
        formKey: `blank:${form._presenterToken || formIndex}:${formIndex}`,
        segment: "",
        text: "",
        warnings: formWarnings,
        sort: index + sequenceIndex / 100,
      }];
    }

    // Authored blank lines delimit slides; a paragraph is never padded to two lines.
    const chunks = splitFreeShowParagraphs(form.lyrics);
    const formId = form._localId || form.id || formIndex;
    const formKey = `${formId}:${formIndex}`;
    const songStepLabel = presenterResolvedFormMarker(form) || "L";
    const lastVerseNumber = canonicalServiceFormToken(songStepLabel) === "VL"
      && (normalizePresenterFormPresetLabel(displayLabel(form)).number
        || normalizePresenterFormPresetLabel(presenterFormDisplayLabel(form)).number);
    return chunks.map((chunk, chunkIndex) => ({
      id: `${item.id || index}:form:${formId}:seq:${formIndex}:chunk:${chunkIndex}`,
      ...section,
      elementType: PRESENTER_ELEMENT_TYPES.PRAISE,
      layout: PRESENTER_SLIDE_LAYOUTS.LOWER_BAR_TEXT,
      type: "lyrics",
      label,
      title: presenterPraiseTitle(song, displayText),
      subtitle: versionDisplayName(song, version),
      marker: chunkIndex === 0 ? presenterFormMarker(form) : "",
      songStepLabel,
      ...(lastVerseNumber ? { lastVerseNumber } : {}),
      formKey,
      segment: "",
      text: chunk,
      warnings: formWarnings,
      sort: index + sequenceIndex / 100 + chunkIndex / 10000,
    }));
  });
}

function renderPresenterScreenManagement(serviceId, slides = []) {
  const live = isPresenterOutputWindowOpen();
  const own = live && state.presenter.serviceId === serviceId;
  const mode = own && state.presenter.safetyBlank ? state.presenter.safetyBlankMode || 'black' : '';
  const toggle = (value, label, icon) => `<button type="button" class="icon-btn svc-presenter-window-button" data-presenter-action="${value === 'black' ? 'blackout' : 'transparent'}" data-service-id="${escapeAttr(serviceId)}" aria-pressed="${mode === value}" aria-label="${label}${mode === value ? ' 해제' : ''}" ${own && slides.length ? '' : 'disabled'}><i data-lucide="${icon}"></i><span>${label}</span></button>`;
  return `<section class="svc-screen-management" aria-label="송출 화면 관리">
    <h3>송출 화면 관리</h3>
    <div class="svc-screen-management-grid">
      <button type="button" class="icon-btn svc-presenter-launch" data-presenter-action="${live ? 'stop' : 'open'}" data-service-id="${escapeAttr(serviceId)}" aria-label="${live ? '송출 종료' : '송출 시작'}"><i data-lucide="${live ? 'screen-share-off' : 'screen-share'}"></i><span>${live ? '송출 종료' : '송출 시작'}</span></button>
      <button type="button" class="icon-btn svc-presenter-fullscreen svc-presenter-window-button" data-presenter-action="fullscreen" data-service-id="${escapeAttr(serviceId)}" aria-label="송출 화면 전체 화면" ${live ? '' : 'disabled'}><i data-lucide="maximize"></i><span>전체 화면</span></button>
      ${renderPresenterAlwaysOnTopControl({ buttonStyle: true })}
      ${toggle('black', '암전', 'eye-off')}
      ${toggle('transparent', '투명', 'layers')}
    </div>
    <div class="svc-presenter-export" role="group" aria-label="송출 화면 내보내기">
      ${["pptx","pdf"].map(format=>`<button type="button" class="icon-btn" data-presenter-action="export-${format}" title="${format==="pptx"?"송출 화면과 MP4·M4V 동영상 포함":"동영상은 정지 화면으로 저장"}" data-service-id="${escapeAttr(serviceId)}" ${slides.some(presenterSlideIsNavigable) ? "" : "disabled"}><i data-lucide="download"></i>${format.toUpperCase()} 내보내기</button>`).join("")}
    </div>
    ${globalThis.MindexPresenterRefresh?.controls(serviceId, slides) || ''}
    ${window.MindexOfflineWorship?.controls(serviceId) || ''}
  </section>`;
}

function renderPresenterScreenControl() {
  if (state.presenter.screens.length) {
    const auto = uiText("presenter.option.auto");
    const selected = state.presenter.screens.find(screen => screen.key === state.presenter.selectedScreenId);
    return `
      <label class="svc-presenter-screen-select" title="${escapeAttr(selected?.label || auto)}">
        <i data-lucide="monitor" aria-hidden="true"></i>
        <span class="svc-presenter-screen-caption" aria-hidden="true">
          <span data-presenter-screen-name>${escapeHtml(selected?.name || selected?.label || auto)}</span>
          <small data-presenter-screen-resolution>${escapeHtml(selected?.resolution || "")}</small>
        </span>
        <select data-presenter-screen-select aria-label="송출 화면 선택">
          <option value="" data-name="${escapeAttr(auto)}">${escapeHtml(auto)}</option>
          ${state.presenter.screens.map((screen) => `
            <option value="${escapeAttr(screen.key)}" data-name="${escapeAttr(screen.name || screen.label)}" data-resolution="${escapeAttr(screen.resolution || "")}" ${state.presenter.selectedScreenId === screen.key ? "selected" : ""}>
              ${escapeHtml(screen.label)}
            </option>
          `).join("")}
        </select>
      </label>`;
  }
  return `
    <button class="icon-btn" type="button" data-presenter-action="detect-screens" aria-label="${escapeAttr(uiText("presenter.action.detectDisplays"))}" title="${escapeAttr(uiText("presenter.action.detectDisplays"))}">
      <i data-lucide="monitor"></i>
      <span class="svc-presenter-screen-label">화면 감지</span>
    </button>`;
}

function updatePresenterScreenCaption(select) {
  const label = select.closest(".svc-presenter-screen-select");
  const option = select.selectedOptions[0];
  if (!label || !option) return;
  label.title = option.text.trim();
  label.querySelector("[data-presenter-screen-name]").textContent = option.dataset.name;
  label.querySelector("[data-presenter-screen-resolution]").textContent = option.dataset.resolution || "";
}

function renderPresenterAlwaysOnTopControl({ buttonStyle = false } = {}) {
  const supported = Boolean(window.mindexElectron?.setPresenterAlwaysOnTop);
  return `
    <label class="svc-presenter-pin-toggle${buttonStyle ? " svc-presenter-pin-button svc-presenter-window-button" : ""}${supported ? "" : " is-unavailable"}" title="${supported ? "출력 창을 항상 위에 표시" : "웹 버전에서는 항상 위 표시를 지원하지 않습니다"}">
      <input type="checkbox" data-presenter-always-on-top aria-label="항상 위" ${supported && state.presenter.alwaysOnTop ? "checked" : ""} ${supported ? "" : "disabled"} />
      ${buttonStyle ? `<i data-lucide="pin" aria-hidden="true"></i>` : `<span class="svc-presenter-pin-track" aria-hidden="true"></span>`}
      <span>항상 위</span>
    </label>`;
}

function setPresenterAlwaysOnTopPreference(enabled) {
  const updater = window.mindexElectron?.setPresenterAlwaysOnTop;
  if (!updater) {
    state.presenter.alwaysOnTop = false;
    safeStorageRemove("local", PRESENTER_ALWAYS_ON_TOP_STORAGE_KEY);
    showToast("웹 버전에서는 항상 위 표시를 지원하지 않습니다.", "info");
    renderPresenterControlState(presenterViewServiceId());
    return;
  }
  state.presenter.alwaysOnTop = Boolean(enabled);
  safeStorageSet("local", PRESENTER_ALWAYS_ON_TOP_STORAGE_KEY, state.presenter.alwaysOnTop ? "true" : "false");
  updater({ enabled: state.presenter.alwaysOnTop }).catch((error) => {
    console.warn("Could not update presenter always-on-top state.", error);
  });
  renderPresenterControlState(presenterViewServiceId());
}

function renderPresenterHelpControl() {
  const rows = [
    ["클릭", "슬라이드 선택"],
    ["더블클릭", "선택한 슬라이드 송출"],
    ["→ / ↓ / Space", "다음 슬라이드"],
    ["← / ↑", "이전 슬라이드"],
    ["번호 + Enter", "해당 슬라이드로 이동"],
    ["0 + Enter", "암전"],
    ["Home / End", "첫 / 마지막 슬라이드"],
    ["Esc 2번", "송출 종료 (빠르게 연속)"],
  ];
  const inputRows = [
    ["인용 구절", "성경 주소 입력 후 Enter로 해당 절 이동. 범위는 첫 절로 이동"],
    ["예배 입력", "반영 버튼 또는 Cmd/Ctrl+Enter"],
  ];
  return `
    <details class="svc-presenter-help" data-presenter-help ${window.MindexDisclosure?.attrs(["presenter-help"])||""}>
      <summary class="icon-btn" aria-label="${escapeAttr(uiText("presenter.action.help"))}" title="${escapeAttr(uiText("presenter.action.help"))}">
        <i data-lucide="circle-help"></i>
      </summary>
      <div class="svc-presenter-help-panel" role="dialog" aria-label="${escapeAttr(uiText("presenter.help.title"))}">
        <div class="svc-presenter-help-head">
          <strong>${escapeHtml(uiText("presenter.help.title"))}</strong>
          <small>송출 중인 예배의 조작 기준입니다. 글을 입력할 때는 슬라이드 이동 단축키가 작동하지 않습니다.</small>
        </div>
        <dl>
          ${rows.map(([key, value]) => `
            <div>
              <dt>${escapeHtml(key)}</dt>
              <dd>${escapeHtml(value)}</dd>
            </div>`).join("")}
        </dl>
        <div class="svc-presenter-help-head">
          <strong>입력</strong>
          <small>준비 중에는 구절만 선택합니다. 송출 중에는 선택한 구절로 바로 전환합니다.</small>
        </div>
        <dl>
          ${inputRows.map(([key, value]) => `
            <div>
              <dt>${escapeHtml(key)}</dt>
              <dd>${escapeHtml(value)}</dd>
            </div>`).join("")}
        </dl>
      </div>
    </details>`;
}

function presenterControlPreviewIndex(serviceId, slides, index) {
  const live = presenterControllerIsLive(serviceId);
  const selection = state.presenterBoardSelection;
  const selected = selection.serviceId === serviceId ? selection.indexes?.at(-1) : null;
  return clampPresenterIndex(live ? index : selected ?? index, slides.length);
}

function renderWorshipDefaultOrderFillControl(service) {
  if (!state.loadedWorshipServiceIds.has(service.id) || worshipServiceIsPast(service) || getServiceItems(service.id).length !== 2) return '';
  const sections = state.worshipSections.filter(row => row.service_id === service.id);
  const sectionIds = new Set(sections.map(row => row.id));
  const aggregate = { service: { service_type_id: service.type_id, source_ref: serviceRawSourceRef(service) }, sections,
    elements: state.worshipElements.filter(row => sectionIds.has(row.section_id)) };
  if (!worshipDefaultOrderSeedEligible(aggregate)) return '';
  return `<button class="btn secondary" type="button" data-service-default-order-fill="${escapeAttr(service.id)}" ${state.saving || state.dirty.service || worshipDefaultOrderFills.has(service.id) ? 'disabled' : ''}>기본 순서 채우기</button>`;
}

function syncPresenterPreparedPreview() {
  const serviceId = state.selectedServiceId;
  if (presenterControllerIsLive(serviceId)) return;
  const host = document.querySelector('[data-presenter-right-sidebar] .svc-presenter-top');
  const service = state.services.find(row => row.id === serviceId);
  if (!host || !service || host.closest('[data-service-id]')?.dataset.serviceId !== serviceId) return;
  const active = state.presenter.serviceId === serviceId;
  host.outerHTML = renderPresenterControlsTop(service, presenterSlidesForService(serviceId), active, active ? state.presenter.index : 0);
  refreshIcons(document.querySelector('[data-presenter-right-sidebar]'));
  schedulePresenterPreviewLayoutUpdate(document.querySelector('[data-presenter-right-sidebar]'));
}

function renderPresenterRightSidebar(service, slides, active, index) {
  if (!service?.id) return "";
  return `
    <div class="svc-presenter-side-panel" data-presenter-right-sidebar data-service-id="${escapeAttr(service.id)}">
      ${renderPresenterControlsTop(service, slides, active, index)}
      <div data-presenter-footer><small data-mindex-version></small></div>
    </div>`;
}

const presenterInlineInputViews = new Map();
const presenterInlineInputSaves = new Set();
function presenterInlineInputKey(serviceId, itemId) { return `${serviceId}:${itemId}`; }
function presenterInlineInputFields(service, groups) {
  const items = groups.flatMap(group => group.items.filter(({item}) => !isServiceConnectedPraiseSecondaryItem(item)).map(({item}) => item));
  const result = new Map(items.map(item => [item.id, []]));
  const definitions = presenterPreparationStructuredFields(service);
  const draft = presenterPreparationDisplayTextForService(service, definitions);
  const values = presenterPreparationFieldValues(service, draft, definitions);
  // Upgrade only the display/input boundary of an older in-memory text draft.
  const fields = draft?.kind === 'fields' ? values : definitions.map(definition => {
    const value = values.find(field => compactSearchValue(field.label) === compactSearchValue(definition.targetLabel))?.value || '';
    const paired = definitions.some(field => field.targetLabel === definition.targetLabel && field.role !== definition.role);
    const parts = paired ? value.split(/\s+\/\s+/) : [value];
    const personOnly = paired && parts.length === 1 && presenterPreparationContentLooksAssignee(value);
    return { ...definition, value: !paired ? value : definition.role === 'assignee'
      ? (personOnly ? value : parts.slice(1).join(' / ')) : (personOnly ? '' : parts[0]) };
  });
  for (const field of fields) {
    const item = items.find(item => item.id === field.itemId)
      || items.find(item => compactSearchValue(item.label) === compactSearchValue(field.targetLabel))
      || (compactSearchValue(field.targetLabel) === '인용구절' ? items.find(item => /설교/.test(item.label)) : null);
    if (item) result.get(item.id).push(field);
  }
  return result;
}
function renderPresenterInlineEditor(service, item, fields = []) {
  if (!fields.length) return { button: '', panel: '' };
  const key = presenterInlineInputKey(service.id, item.id);
  const open = presenterInlineInputViews.get(key) === true;
  const id = `inline-order-${service.id}-${item.id}`;
  const saving = presenterInlineInputSaves.has(key);
  const saveLabel = saving ? '저장 중' : '저장';
  return {
    button: `<button type="button" class="icon-btn service-outline-edit" data-presenter-inline-toggle="${escapeAttr(item.id)}" data-service-id="${escapeAttr(service.id)}" aria-expanded="${open}" aria-controls="${escapeAttr(id)}" aria-label="${escapeAttr(item.label || '예배 순서')} 편집" title="편집"><i data-lucide="pencil" aria-hidden="true"></i></button>`,
    panel: `<div id="${escapeAttr(id)}" class="svc-outline-editor" data-inline-item-id="${escapeAttr(item.id)}" data-service-id="${escapeAttr(service.id)}" ${open ? '' : 'hidden'}>
      ${fields.map(field => renderPresenterPreparationField(service, field)).join('')}
      <div class="svc-presenter-preparation-actions svc-outline-editor-actions"><button type="button" class="icon-btn svc-editor-action svc-editor-action--icon"
        data-presenter-inline-apply aria-label="${saveLabel}" title="${saveLabel}" aria-busy="${saving}" ${saving ? 'disabled' : ''}>
        <i data-lucide="save" aria-hidden="true"></i>
      </button></div>
    </div>`,
  };
}
function handlePresenterInlineEditorClick(event) {
  const toggle = event.target.closest('[data-presenter-inline-toggle]');
  const save = event.target.closest('[data-presenter-inline-apply]');
  if (!toggle && !save) return false;
  event.preventDefault();event.stopPropagation();
  if (save) { void commitPresenterInlineInput(save.closest('.svc-outline-editor')); return true; }
  const panel = document.getElementById(toggle.getAttribute('aria-controls'));
  if (!panel) return true;
  const expanded = toggle.getAttribute('aria-expanded') !== 'true';
  presenterInlineInputViews.set(presenterInlineInputKey(toggle.dataset.serviceId, toggle.dataset.presenterInlineToggle), expanded);
  toggle.setAttribute('aria-expanded', String(expanded));panel.hidden = !expanded;
  if (expanded) panel.querySelector('[data-presenter-preparation-field]:enabled')?.focus();
  return true;
}
function setPresenterInlineSaveBusy(panel, busy) {
  const button = panel.querySelector('[data-presenter-inline-apply]');
  const label = busy ? '저장 중' : '저장';
  button.disabled = busy;
  button.setAttribute('aria-busy', String(busy));
  button.setAttribute('aria-label', label);
  button.title = label;
}
async function commitPresenterInlineInput(panel) {
  if (!panel) return false;
  const serviceId = panel.dataset.serviceId, itemId = panel.dataset.inlineItemId;
  const key = presenterInlineInputKey(serviceId, itemId);
  if (presenterInlineInputSaves.has(key) || state.presenterPreparationApplyingServiceIds.has(serviceId)) return false;
  const service = state.services.find(row => row.id === serviceId);
  if (!service) return false;
  const fields = presenterPreparationRenderedFields(panel, service);
  const draft = {kind:'fields', fields};
  const snapshot = JSON.stringify(fields);
  presenterInlineInputSaves.add(key);
  setPresenterInlineSaveBusy(panel, true);
  try {
    const changed = presenterPreparationStructuredEntries(service, draft).length > 0;
    if (changed && !await applyPresenterPreparationInput(serviceId, {draft, notify:false})) return false;
    // A clean, unchanged editor can close immediately. Dirty/uncertain saves
    // still go through the normal journal and atomic retry path.
    const saved = !changed && !state.dirty.service && !state.saving
      ? true : await saveService(serviceId, {silent:true, renderAfterSave:false, reviewConflict:true});
    if (!saved) return false;
    const mounted = [...(refs.songList?.querySelectorAll('.svc-outline-editor') || [])].find(row => row.dataset.serviceId === serviceId && row.dataset.inlineItemId === itemId);
    if (mounted && JSON.stringify(presenterPreparationRenderedFields(mounted, service)) === snapshot) {
      presenterInlineInputViews.set(key, false);mounted.hidden = true;
      const toggle = mounted.parentElement.querySelector('[data-presenter-inline-toggle]');
      toggle.setAttribute('aria-expanded','false');
      if (mounted.contains(document.activeElement)) toggle.focus({preventScroll:true});
    }
    return true;
  } finally {
    presenterInlineInputSaves.delete(key);
    for (const row of refs.songList?.querySelectorAll('.svc-outline-editor') || []) {
      if (row.dataset.serviceId === serviceId && row.dataset.inlineItemId === itemId) setPresenterInlineSaveBusy(row, false);
    }
  }
}

// View-only state: switching layouts never saves or rebuilds the worship document.
let presenterFocusView = false;
function renderPresenterFocusView() {
  return `<div class="svc-presenter-view-switch" role="group" aria-label="예배 보기">
    <button type="button" class="btn secondary" data-presenter-focus-toggle="basic" aria-pressed="${!presenterFocusView}">슬라이드 보기</button>
    <button type="button" class="btn secondary" data-presenter-focus-toggle="focus" aria-pressed="${presenterFocusView}">발표자 보기</button>
  </div>`;
}

function patchPresenterBoardNavigation(root, serviceId, active, index) {
  const activeIndex = presenterBoardActiveIndex(state.presenter.slides, active, index);
  const thumb = activeIndex >= 0 ? findPresenterBoardThumbByIndex(root, serviceId, activeIndex) : null;
  const marks = new Set(thumb ? [thumb, thumb.closest(".svc-slide-thumb-wrap"),
    thumb.closest(".svc-board-subgroup"), thumb.closest(".svc-board-section")].filter(Boolean) : []);
  for (const node of root.querySelectorAll(".svc-slide-thumb:is(.active,[aria-current]), .svc-slide-thumb-wrap.active, .svc-board-subgroup.active, .svc-board-section.active")) {
    if (marks.has(node)) continue;
    node.classList.remove("active");
    if (node.matches(".svc-slide-thumb")) node.removeAttribute("aria-current");
  }
  for (const node of marks) if (!node.classList.contains("active")) node.classList.add("active");
  if (thumb && thumb.getAttribute("aria-current") !== "step") thumb.setAttribute("aria-current", "step");
  // Live navigation clears the offline board selection. Don't rewrite the
  // unselected thumbnails or rescale their frames; the resize observer owns that.
  for (const node of root.querySelectorAll(".svc-slide-thumb:is(.selected,[aria-pressed=true]), .svc-slide-thumb-wrap.selected")) {
    node.classList.remove("selected");
    if (node.matches(".svc-slide-thumb")) node.setAttribute("aria-pressed", "false");
  }
}

function syncPresenterFocusView() {
  const root = document.getElementById('servicePresenterControls');
  if (!root) { presenterTools.close(); return; }
  const layoutChanged = root.dataset.focusView !== String(presenterFocusView);
  root.dataset.focusView = String(presenterFocusView);
  if (layoutChanged) {
    mountDeferredPresenterBoardSections(root, root.dataset.serviceId, presenterSlidesForService(root.dataset.serviceId));
  }
  root.querySelectorAll('[data-presenter-focus-toggle]').forEach(button => {
    button.setAttribute('aria-pressed', String((button.dataset.presenterFocusToggle === 'focus') === presenterFocusView));
  });
  let panel = root.querySelector('[data-presenter-focus-panel]');
  if (!presenterFocusView) { presenterTools.close(); if (panel) panel.hidden = true; return; }
  if (!panel) {
    panel = document.createElement('section');
    panel.className = 'svc-focus-panel';
    panel.dataset.presenterFocusPanel = '';
    panel.setAttribute('aria-label', '발표자 보기');
    root.querySelector('.svc-presenter-workspace').before(panel);
  }
  panel.hidden = false;
  const serviceId = root.dataset.serviceId;
  const slides = presenterSlidesForService(serviceId);
  const active = state.presenter.serviceId === serviceId;
  const outputOpen = active && isPresenterOutputWindowOpen();
  const selected = state.presenterBoardSelection.serviceId === serviceId
    ? state.presenterBoardSelection.indexes?.at(-1) : null;
  const index = clampPresenterIndex(outputOpen ? state.presenter.index : selected ?? (active ? state.presenter.index : 0), slides.length);
  const current = outputOpen
    ? presenterLiveStatusPreviewSlide(slides, index, {active, outputOpen}) : slides[index];
  const nextIndex = presenterNextNavigableIndex(slides, index);
  const next = nextIndex !== index ? slides[nextIndex] : null;
  const label = outputOpen ? (state.presenter.safetyBlank ? (state.presenter.safetyBlankMode === 'transparent' ? '투명' : '암전') : '현재 송출')
    : isPresenterOutputWindowOpen() ? '선택 화면 · 다른 예배 송출 중' : '선택 화면 · 송출 대기';
  const frame = (slide, title) => `<div class="svc-focus-preview"><strong>${escapeHtml(title)}</strong><div class="svc-slide-thumb-frame">${slide ? renderPresenterSlideMiniPreview(slide, serviceId) : '<span>다음 슬라이드 없음</span>'}</div></div>`;
  const toolsKey = current && !(outputOpen && state.presenter.safetyBlank)
    ? presenterTools.key(serviceId, index, current, outputOpen && state.presenter.liveScripture?.active) : '';
  const markup = `<div class="svc-focus-screens">${frame(current, label)}${frame(next, '다음 화면')}</div><div class="svc-focus-control-row">${renderPresenterScreenManagement(serviceId, slides)}${toolsKey ? presenterTools.toolbar : ''}</div>
    <div class="svc-focus-transport"><div class="svc-focus-navigation" role="group" aria-label="슬라이드 이동"><span class="svc-focus-count">${slides.length ? index + 1 : 0} <span>/ ${slides.length}</span></span>
      <button type="button" class="btn secondary" data-presenter-action="prev" data-service-id="${escapeAttr(serviceId)}" ${slides.length ? '' : 'disabled'}><i data-lucide="chevron-left"></i><span>이전</span></button>
      <button type="button" class="btn secondary" data-presenter-action="next" data-service-id="${escapeAttr(serviceId)}" ${slides.length ? '' : 'disabled'}><i data-lucide="chevron-right"></i><span>다음</span></button></div>
      <div class="svc-focus-audio" role="group" aria-label="음원 조작"><span data-focus-music-status role="status"></span>
      <button type="button" class="btn secondary" data-focus-music="toggle"><i data-lucide="play"></i><span data-focus-music-label>재생 · P</span></button>
      <button type="button" class="btn secondary" data-focus-music="stop" aria-label="음악 정지"><i data-lucide="square"></i><span>정지</span></button>
      <button type="button" class="btn secondary" data-song-timing-resume><i data-lucide="rotate-ccw"></i><span>자동 넘김 복귀 · R</span></button></div>
    </div><div class="svc-focus-filmstrip-heading">전체 슬라이드</div>`;
  if (panel._markup !== markup) { panel.innerHTML = markup; panel._markup = markup; refreshIcons(panel); }
  presenterTools.mount(panel, toolsKey, outputOpen ? state.presenter.outputSessionId : "");
  syncPresenterFocusMusic();
  schedulePresenterPreviewLayoutUpdate(panel);
}

function presenterAudioSyncStatus(serviceId) {
  const music = state.serviceMusic;
  const presenter = state.presenter;
  if (music.ownerServiceId !== serviceId || music.mode !== "presenter-audio") return "";
  const slide = presenter.slides[presenter.index];
  const timeline = presenterSyncTimelineForSlide(slide);
  if (music.pending) return "동기화 음원 준비 중";
  if (music.fadeStop) return "동기화 음원 정지 중";
  if (!music.playing) return music.audio?.currentTime > 0 ? "동기화 음원 일시정지" : music.sourceKey ? "동기화 음원 정지" : "";
  if (music.autoSyncSuspended) return "자동 넘김 해제";
  if (presenter.serviceId !== serviceId || presenter.safetyBlank || presenter.liveScripture?.active || window.MindexPresenterRefresh?.frozen(serviceId)
    || !timeline || (slide.syncTimeline?.localTiming && music.timingGroupId !== timeline.groupId)
    || normalizePresenterMediaSource(music.sourceKey) !== timeline.audioSrc) return "음원 재생 중 · 자동 넘김 대기";
  return "음원 재생 중 · 자동 넘김";
}

function syncPresenterFocusMusic() {
  for (const status of document.querySelectorAll("[data-audio-sync-status]")) {
    const text = presenterAudioSyncStatus(status.dataset.audioSyncStatus);
    if (status.textContent !== text) status.textContent = text;
    status.hidden = !text;
  }
  const panel = document.querySelector('[data-presenter-focus-panel]:not([hidden])');
  if (!panel) return;
  const music = state.serviceMusic;
  const own = music.ownerServiceId === state.selectedServiceId;
  const slide = state.presenter.slides[state.presenter.index];
  const sync = own && music.mode === 'presenter-audio' && Boolean(music.timingGroupId);
  const canResume = sync && presenterControllerIsLive(state.selectedServiceId)
    && !state.presenter.safetyBlank && !state.presenter.liveScripture?.active
    && slide?.songTimingEligible && slide.syncTimeline?.groupId === music.timingGroupId;
  const label = !music.sourceKey ? '연결된 음원 없음' : `${music.pending ? '음원 준비 중' : music.playing ? '음원 재생 중' : '음원 정지 / 일시정지'}${sync ? music.autoSyncSuspended ? ' · 자동 넘김 해제' : ' · 자동 넘김' : ''}${music.sourceKey && !own ? ' · 다른 예배 음원' : ''}`;
  const status = panel.querySelector('[data-focus-music-status]');
  const text = presenterAudioSyncStatus(state.selectedServiceId) || label;
  if (status.textContent !== text) status.textContent = text;
  panel.querySelectorAll('[data-focus-music]').forEach(button => { button.disabled = !own || !music.sourceKey; });
  const toggle = panel.querySelector('[data-focus-music="toggle"]');
  if (toggle) {
    const text = `${music.pending ? '준비 취소' : music.playing ? '일시정지' : '재생'} · P`;
    const label = toggle.querySelector('[data-focus-music-label]');
    if (label.textContent !== text) label.textContent = text;
    const icon = music.pending ? 'loader-circle' : music.playing ? 'pause' : 'play';
    const currentIcon = toggle.querySelector('[data-lucide]');
    if (currentIcon?.getAttribute('data-lucide') !== icon) {
      const replacement = document.createElement('i');
      replacement.dataset.lucide = icon;
      currentIcon?.replaceWith(replacement);
      refreshIcons(toggle);
    }
    toggle.setAttribute('aria-label', music.pending ? '음악 준비 취소' : music.playing ? '음악 일시정지' : '음악 재생');
    toggle.setAttribute('aria-pressed', String(Boolean(own && music.playing)));
  }
  const resume = panel.querySelector('[data-song-timing-resume]');
  resume.hidden = !(canResume && music.playing && !music.pending && music.autoSyncSuspended);
}

document.addEventListener('click', event => {
  const toggle = event.target.closest('[data-presenter-focus-toggle]');
  if (toggle) {
    const nextView = toggle.dataset.presenterFocusToggle === 'focus';
    if (nextView === presenterFocusView) return;
    presenterFocusView = nextView;
    syncPresenterFocusView();
    schedulePresenterPreviewLayoutUpdate(document);
  }
  const music = event.target.closest('[data-focus-music]');
  if (music && !music.disabled) {
    const binding = {serviceMusicSource: state.serviceMusic.sourceKey,
      serviceMusicServiceId: state.serviceMusic.ownerServiceId,
      serviceMusicLabel: state.serviceMusic.sourceLabel,
      serviceMusicRepeatAllowed: String(state.serviceMusic.repeatAllowed !== false)};
    void runServiceMusicAction(music.dataset.focusMusic, binding);
  }
});

function renderPresenterSidebarRemoteCode(serviceId) {
  const code = window.MindexRemote?.codeFor?.(serviceId) || "";
  return `<button type="button" class="service-sidebar-remote-code" data-presenter-remote data-remote-service-id="${escapeAttr(serviceId)}" aria-label="원격 조작 예배 코드${code ? ` ${escapeAttr(code)}` : ""}" ${code ? "" : "hidden"}><i data-lucide="smartphone" aria-hidden="true"></i><span data-remote-button-label>${escapeHtml(code)}</span></button>`;
}

function serviceOutlineMissingState(item = {}, slides = [], service = null) {
  const existing = slides.find((slide) => slide?.missingContent && presenterSlideBelongsToItem(slide, item));
  if (existing) return existing;
  const song = presenterSongForServiceItem(item, serviceItemDisplayText(item), item.label || "", service);
  const content = resolvePresenterServiceItemContentState(item, parseServiceItemMemo(item.memo), song, service);
  return content.required ? { ...content, missingContent: true } : null;
}


function serviceItemsAreHydrating(serviceId = "") {
  const id = String(serviceId || "").trim();
  if (!id || state.loadedWorshipServiceIds.has(id)) return false;
  return state.loading || serviceItemLoadPromises.has(id) || isServiceDataModule();
}

// Each visible input owns one value; labels and separators are never storage.
function presenterPreparationStructuredFields(service) {
  const items = servicePrepEditorItems(service.id);
  return presenterPreparationFieldsForService(service, items).flatMap(definition => {
    const number = Number(compactSearchValue(definition.label).match(/^공동기도(\d+)$/)?.[1]);
    const group = number && items.find(item => isMonthlyCorporatePrayerGroupItem(item) && monthlyCorporatePrayerOrdinalsForItem(item).includes(number));
    const item = group || findPresenterPreparationProjectedItem(service, definition.label, items);
    const context = item && presenterServiceInputItem(item, service);
    if (!context) return [{ ...definition, value: '', role: 'content', targetLabel: definition.label }];
    const { mode, model, memo } = context;
    const prayerIndex = group ? monthlyCorporatePrayerOrdinalsForItem(group).indexOf(number) : undefined;
    const prayer = group ? monthlyCorporatePrayerEntries(item, memo)[prayerIndex] : null;
    const songMode = isSongServiceLabel(item.label) || isSpecialSongServiceItem(item);
    const scripture = mode === 'scripture' || isScriptureBodyServiceItem(item);
    const spec = prayer ? { needsTitle: true, needsAssignee: true }
      : songMode ? { needsTitle: true, needsAssignee: isSpecialSongServiceItem(item) }
      : scripture ? { needsTitle: true, needsAssignee: false } : presenterServiceTextInputSpec(item, model, memo);
    const current = presenterServiceRequiredTextInputState(item, model, memo, service);
    const title = isAnnouncementTextInputItem(item) ? serviceAnnouncementRegions(item, memo).news
      : prayer ? prayer.title : songMode ? serviceItemLinkedSong(item)?.title || item.raw_title || ''
      : scripture ? (memo.scriptureInputCleared ? '' : formatServiceScriptureReferenceList(serviceItemScriptureReferences(item, memo, service))) : current.titleText;
    const assignee = prayer ? prayer.assignee : current.assignee;
    const base = { targetLabel: definition.label, itemId: item.id, prayerIndex, multiline: isAnnouncementTextInputItem(item) };
    const paired = spec.needsTitle && spec.needsAssignee;
    const fields = [];
    if (spec.needsTitle) fields.push({ ...base, role: 'content', label: paired ? `${definition.label} 제목` : definition.label,
      example: paired ? '제목' : definition.example, value: String(title || '') });
    if (spec.needsAssignee) fields.push({ ...base, role: 'assignee', label: paired ? `${definition.label}${compactSearchValue(item.label) === '설교' ? '자' : ' 담당자'}` : definition.label,
      example: paired ? '담당자' : definition.example, value: String(assignee || '') });
    return fields;
  });
}
function presenterPreparationStructuredDraft(service, fields = presenterPreparationStructuredFields(service)) {
  return { kind: 'fields', fields };
}
function presenterPreparationStructuredEntries(service, draft) {
  const groups = new Map();
  const definitions = presenterPreparationStructuredFields(service);
  for (const field of draft.fields) {
    const definition = definitions.find(row => row.label === field.label);
    if (!definition) continue;
    const key = `${definition.itemId || definition.targetLabel}:${definition.prayerIndex ?? ''}`;
    if (!groups.has(key)) groups.set(key, { line: groups.size + 1, label: definition.targetLabel, rawLabel: definition.targetLabel,
      key: compactSearchValue(definition.targetLabel), rawKey: compactSearchValue(definition.targetLabel),
      itemId: definition.itemId, structured: true, content: '', assignee: '' });
    const entry = groups.get(key);
    entry.changed ||= String(field.value || '') !== definition.value;
    entry[definition.role + 'Changed'] ||= String(field.value || '') !== definition.value;
    entry[definition.role] = String(field.value || '').trim();
    entry[definition.role === 'content' ? 'hasContent' : 'hasAssignee'] = true;
  }
  return [...groups.values()].filter(entry => entry.changed).map(entry => ({ ...entry,
    content: normalizePresenterPreparationEntryContent(entry.label, entry.content) }));
}

function renderPresenterPreparationField(service, field) {
  const attributes = `class="svc-presenter-preparation-field-value" data-presenter-preparation-field data-service-id="${escapeAttr(service.id)}" data-presenter-preparation-field-label="${escapeAttr(field.label)}" ${field.role ? `data-preparation-role="${field.role}"` : ''} placeholder="${escapeAttr(field.example)}" aria-label="${escapeAttr(`${field.label} 값`)}"`;
  const control = /[\r\n]/.test(field.value) || field.multiline
    ? `<textarea ${attributes} rows="3">${escapeHtml(field.value)}</textarea>`
    : `<input ${attributes} type="text" value="${escapeAttr(field.value)}" />`;
  return `<label class="svc-presenter-preparation-field-row"><span class="svc-presenter-preparation-field-label">${escapeHtml(field.label)}</span>${control}</label>`;
}

let presenterCitationFeedback = null;

function focusPresenterCitationNext(input, serviceId) {
  if (document.activeElement !== input || input.value || state.selectedServiceId !== serviceId) return;
  refs.rightSidebar?.querySelector(`[data-presenter-action="next"][data-service-id="${CSS.escape(serviceId)}"]:enabled`)
    ?.focus({ preventScroll: true });
}

function presenterCitationFeedbackField(feedback) {
  const { serviceId, elementId } = feedback;
  return document.querySelector(`[data-presenter-citation-reference-input][data-service-id="${CSS.escape(serviceId)}"][data-presenter-citation-element-id="${CSS.escape(elementId)}"]`);
}

function beginPresenterCitationFeedback(input, serviceId) {
  if (!(input instanceof HTMLInputElement)) return null;
  if (presenterCitationFeedback) clearTimeout(presenterCitationFeedback.timer);
  const feedback = { serviceId, elementId: input.dataset.presenterCitationElementId, text: "" };
  presenterCitationFeedback = feedback;
  finishPresenterCitationFeedback(feedback, "추가 중…");
  return feedback;
}

function finishPresenterCitationFeedback(feedback, text) {
  if (!feedback || presenterCitationFeedback !== feedback) return;
  feedback.text = text;
  const status = presenterCitationFeedbackField(feedback)?.parentElement.querySelector("[data-citation-status]");
  if (status && status.textContent !== text) status.textContent = text;
}

function expectPresenterCitationOutput(feedback, slide) {
  if (!feedback || presenterCitationFeedback !== feedback || !slide?.id) return;
  feedback.slideId = slide.id;
  feedback.issuedAt = nextPresenterTransportIssuedAt();
  feedback.timer = setTimeout(() => {
    feedback.timer = null;
    if (feedback.saved) finishPresenterCitationFeedback(feedback, "저장됨 · 송출 미확인");
  }, 5000);
}

function cancelPresenterCitationOutput(feedback) {
  if (!feedback) return;
  clearTimeout(feedback.timer);
  feedback.slideId = null;
}

function acknowledgePresenterCitationOutput(message) {
  const feedback = presenterCitationFeedback;
  if (!feedback?.slideId || feedback.serviceId !== message.serviceId
    || feedback.slideId !== message.slideId || !(message.transportIssuedAt >= feedback.issuedAt)) return;
  cancelPresenterCitationOutput(feedback);
  feedback.displayed = true;
  finishPresenterCitationFeedback(feedback, "송출됨");
}

function completePresenterCitationSave(feedback, saved, autoOutput, submittedInput, rawValue) {
  if (!saved) {
    if (!submittedInput.value.trim()) submittedInput.value = rawValue;
    if (feedback) {
      const mounted = presenterCitationFeedbackField(feedback);
      if (mounted && !mounted.value.trim()) mounted.value = rawValue;
      cancelPresenterCitationOutput(feedback);
      finishPresenterCitationFeedback(feedback, "저장 실패 · Enter로 재시도");
    }
    return;
  }
  if (!feedback || presenterCitationFeedback !== feedback) return;
  feedback.saved = true;
  if (!autoOutput) finishPresenterCitationFeedback(feedback, "추가됨");
  else if (!feedback.displayed) {
    finishPresenterCitationFeedback(feedback, feedback.timer ? "송출 확인 중…" : "저장됨 · 송출 미확인");
  }
}

function renderPresenterCitationComposer(subgroup, serviceId) {
  const slide = subgroup.slides.find(({ slide }) => slide?.liveScriptureControl)?.slide;
  if (!slide?.elementId) return "";
  const feedback = presenterCitationFeedback;
  const status = feedback?.serviceId === serviceId && feedback.elementId === slide.elementId ? feedback.text : "";
  return `
    <div class="svc-citation-composer" role="group" aria-label="실시간 말씀 입력">
      <div class="svc-citation-composer-heading">
        <span><i data-lucide="radio" aria-hidden="true"></i>실시간 말씀</span>
        <label class="svc-slide-citation-auto-output">
          <input type="checkbox" data-presenter-citation-auto-output ${presenterCitationAutoOutput ? "checked" : ""} />
          <span>즉시 송출</span>
        </label>
      </div>
      <div class="svc-citation-composer-entry">
        <input class="svc-slide-citation-reference-input" type="text"
          data-presenter-citation-reference-input data-service-id="${escapeAttr(serviceId)}"
          data-presenter-citation-element-id="${escapeAttr(slide.elementId)}"
          data-presenter-citation-slot-key="${escapeAttr(slide.slotKey || "")}"
          placeholder="예: 롬 5:7–8; 요 15:9" aria-label="실시간 인용 구절" autocomplete="off" />
        <small data-citation-status role="status">${escapeHtml(status)}</small>
      </div>
    </div>`;
}

function renderPresenterToolbarScripture(service, slides) {
  const controls = slides.filter((slide, index) => slide.liveScriptureControl && slide.elementId
    && slides.findIndex(candidate => candidate.liveScriptureControl && candidate.elementId === slide.elementId) === index);
  return controls.length ? `<div class="svc-toolbar-scripture">${controls.map(slide => renderPresenterCitationComposer({slides:[{slide}]}, service.id)).join("")}</div>` : "";
}

// Patch a same-service toolbar in place so IME/caret and unsent text keep their DOM owner.
function setPresenterDetailContent(markup, serviceId) {
  const current = refs.detailPane.querySelector('.service-viewer.presenter-viewer');
  const input = current?.querySelector('[data-presenter-citation-reference-input]');
  if (input?.dataset.serviceId === serviceId) {
    const template = document.createElement('template');
    template.innerHTML = markup.trim();
    refreshIcons(template.content);
    patchPresenterControlTree(current, template.content.firstElementChild);
  } else refs.detailPane.innerHTML = markup;
}

function presenterSongPositionSlides(slides, title, versionId) {
  const steps = new Map();
  for (const slide of slides) {
    if (!slide.formKey || steps.has(slide.formKey) || !["lyrics", "blank"].includes(slide.type)) continue;
    const label = canonicalServiceFormToken(slide.songStepLabel || slide.formLabel || slide.marker);
    if (label) steps.set(slide.formKey, { index: steps.size, label });
  }
  const labels = [...steps.values()].map(step => step.label);
  return slides.map(slide => ((slide.type === "lyrics" && slide.elementType === PRESENTER_ELEMENT_TYPES.PRAISE) || slide.songInstrumental) && !slide.autoTrailingBlank
    ? { ...slide, songPosition: { title, versionId, labels, index: steps.get(slide.formKey)?.index ?? -1 } }
    : slide);
}

function renderPresenterSongPosition(slide, options = {}) {
  const position = slide.songPosition;
  const footer = praiseSlideFooter(slide, options);
  const unionService = options.serviceId === "99df9e1b-1716-41fb-9ea0-f5ca4c99ee45";
  const unionInstrumental = unionService && slide.songInstrumental && !slide.autoTrailingBlank;
  if (!footer && (!position || (slide.type !== "lyrics" && !unionInstrumental))) return "";
  const [left, right] = footer ? PRAISE_FOOTERS[footer] : ["ON", "FIRE"];
  if (unionService || footer) return (position?.title ? `<div class="presenter-lyric-song-name">${escapeHtml(position.title)}</div>` : "")
    + `<div class="presenter-lyric-service-name" aria-label="${left} ${right}"><span>${left}</span><svg viewBox="0 0 48 100" aria-hidden="true" focusable="false"><path d="M24 0 C25 16 25 25 26 27 C30 28 40 28 48 29 C40 30 30 30 26 31 C25 35 25 80 24 100 C23 80 23 35 22 31 C18 30 8 30 0 29 C8 28 18 28 22 27 C23 25 23 16 24 0Z"/></svg><span>${right}</span></div>`;
  const heading = position.title ? `<div class="presenter-lyric-song-name">♬ ${escapeHtml(position.title)}</div>` : "";
  if (slide.syncTimeline?.localTiming) return heading;
  if (position.index < 0 || position.labels.every(label => canonicalServiceFormToken(label) === "L")) return heading;
  const current = canonicalServiceFormToken(position.labels[position.index]);
  if (!current || current === "L") return heading;
  const display = current === "T" ? "Title" : current === "VL"
    ? (slide.lastVerseNumber ? `Verse ${slide.lastVerseNumber}` : "Verse")
    : songFormPresetDisplayLabel(current);
  return heading + `<div class="presenter-lyric-song-steps" aria-label="현재 송폼"><span aria-current="step">${escapeHtml(display)}</span></div>`;
}

// Keep mounted output and controller invalidation in sync, including edits
// that leave the primary text and slide ID unchanged.
const presenterSundayParts = { "sunday-first": "1부", "sunday-second": "2부", "sunday-main": "3부" };

function presenterSundayServices(service) {
  if (!service?.date || !presenterSundayParts[worshipAppServiceTypeId(service.type_id)]) return [];
  return state.services.filter(peer => peer.date === service.date && presenterSundayParts[worshipAppServiceTypeId(peer.type_id)]);
}

function renderPresenterSharedLink(item, service) {
  if (!service?.date || !item) return "";
  const key = sundaySharedContentKey(item, service);
  if (!key) return "";
  const type = worshipAppServiceTypeId(service.type_id);
  if (!sundayEditSyncEligible(item, service)) return "";
  const incoming = key === "main-praise:3" && type === "sunday-main";
  const types = incoming ? ["sunday-first", "sunday-second"] : sundaySharedContentTypesForItem(item, service);
  const links = [];
  for (const peer of presenterSundayServices(service)) {
    const other = worshipAppServiceTypeId(peer.type_id);
    if (peer.id === service.id || type === other || !types.includes(other)) continue;
    if (!worshipServiceParticipatesInSharedSundayContent(peer, item)) continue;
    const outgoing = key === "main-praise:3" && other === "sunday-main";
    let label = incoming ? "찬양 3" : outgoing ? "찬송" : item.label;
    if (state.loadedWorshipServiceIds.has(peer.id)) {
      const matches = (state.serviceItems[peer.id] || []).filter(row => sundaySharedContentKey(row, peer) === key);
      if (matches.length !== 1 || !sundayEditSyncEligible(matches[0], peer)) continue;
      label = matches[0].label;
    }
    links.push((incoming ? "←" : outgoing ? "→" : "↔") + " " + presenterSundayParts[other] + " " + label);
  }
  if (!links.length) return "";
  const hint = "변경 저장 시 연동 대상 · ↔ 양방향 · → 보내기 · ← 받기";
  return `<span class="svc-board-shared-link" title="${hint}">연동 ${escapeHtml(links.join(" · "))}</span>`;
}

function presenterFrameContent(slide = {}) {
  return [
    [slide.title, slide.subtitle, slide.text, slide.bodyText, slide.marker, slide.label],
    [slide.sectionKey || slide.section_key, slide.presenterRole, slide.sectionLabel, slide.sectionTitle, slide.sectionHeading],
    [slide.assignee, slide.orderTitle, slide.contentTitle, slide.titlePresentation, slide.sermonSubtitle],
    [slide.scriptureContext, slide.translationLabel, slide.scriptureReadingFinal, slide.referenceBook, slide.referenceRange,
      slide.scriptureVerse, slide.scriptureVerseEnd, slide.citationBodyText],
    slide.readyServiceName, slide.captionTheme, slide.formLabel, slide.scriptureReadingAssignee,
    slide.songTitleContent, slide.songTitle, slide.fullscreenSongName, slide.songDetail, slide.omitFullscreenOrderTitle,
    slide.fullscreenSongTitle, slide.fullscreenSongTitleStyle, slide.fullscreenSongTitleHideDetail,
    slide.songInstrumental, slide.syncTimeline?.localTiming ? true : false,
    slide.announcementRegions, slide.announcementItems, slide.announcementNewsItems,
    slide.textHighlights || slide.text_highlights || slide.highlights,
    slide.sourceType, slide.componentType, slide.asset?.name, slide.scoreBackground,
    slide.suppressBackgroundImage, slide.noBackgroundImage,
  ];
}

function normalizePresenterTransitionLogo(value) {
  if (!value || typeof value !== "object") return null;
  const url = normalizePresenterMediaSource(value.url);
  if (!url || !presenterMediaSourceIsImage(url)) return null;
  const bounded = (key, fallback, min, max) => typeof value[key] === "number" && Number.isFinite(value[key])
    ? Math.min(max, Math.max(min, value[key])) : fallback;
  return { url, originX: bounded("originX", 50, 0, 100), originY: bounded("originY", 50, 0, 100),
    width: bounded("width", 255, 32, 960), height: bounded("height", 450, 32, 960) };
}

function renderPresenterTransitionLogo(slide, options = {}) {
  if (!options.noChromakey || slide?.id === "presenter:safety-blank" || slide?.formBackgroundImage
    || presenterSlideLayout(slide) !== PRESENTER_SLIDE_LAYOUTS.BLANK) return "";
  const logo = normalizePresenterTransitionLogo(options.transitionLogo);
  if (!logo) return "";
  const style = `--transition-logo-width:${logo.width};--transition-logo-height:${logo.height};`
    + `--transition-logo-x:${logo.originX}%;--transition-logo-y:${logo.originY}%;`
    + `--transition-logo-left:${-logo.width / 2};--transition-logo-top:${-logo.height / 2};`;
  return `<img class="presenter-transition-logo" src="${escapeAttr(logo.url)}" alt="" aria-hidden="true" style="${style}" />`;
}

// Reusable service artwork settings. Selection belongs to the authored service,
// never to an event ID, church preset or a runtime title match.
function normalizePresenterServiceDesign(value) {
  if (!value || typeof value !== "object") return null;
  const color = (input, fallback) => /^#[0-9a-f]{6}$/i.test(String(input || "")) ? input : fallback;
  const sectionKeys = Array.isArray(value.sectionKeys) ? value.sectionKeys.filter(key => typeof key === "string" && /^[a-z0-9_-]+$/.test(key)).slice(0, 24) : [];
  const songTitleStyle = value.songTitleStyle === "note-title" ? "note-title" : "";
  if (!sectionKeys.length && !songTitleStyle) return null;
  const logo = normalizePresenterMediaSource(value.logo);
  return { sectionKeys, background: color(value.background, "#ffffff"), foreground: color(value.foreground, "#24211e"),
    accent: color(value.accent, "#ad371d"), logo: logo && presenterMediaSourceIsImage(logo) ? logo : "",
    showReadingEnd: value.showReadingEnd !== false, songTitleStyle };
}

function presenterServiceDesignForSlide(slide, options = {}) {
  const design = normalizePresenterServiceDesign(options.presentationDesign);
  const key = String(slide?.sectionKey || slide?.section_key || "");
  const layout = presenterSlideLayout(slide);
  if (!options.noChromakey || !design || !design.sectionKeys.includes(key)
    || [PRESENTER_SLIDE_LAYOUTS.BLANK, PRESENTER_SLIDE_LAYOUTS.MEDIA].includes(layout)
    || presenterSlideIsScoreLike(slide) || slide?.formBackgroundImage
    || ["image", "video", "file", "audio"].includes(presenterSlideElementType(slide))) return null;
  return design;
}

// Calendar-year defaults are resolved for the actual output mode, never saved on an item.
const FULLSCREEN_DESIGN_TEMPLATES = {
  2027: { className: "presenter-slide--fullscreen-2027" },
};

function fullscreenDesignTemplate(slide, options) {
  if (!options.noChromakey || options.emergencyMode || !slide || slide.formBackgroundImage
      || presenterSlideIsScoreLike(slide) || String(slide.id || "").startsWith("presenter:safety-")
      || (slide.type !== "ready" && [PRESENTER_SLIDE_LAYOUTS.BLANK, PRESENTER_SLIDE_LAYOUTS.MEDIA].includes(presenterSlideLayout(slide)))
      || presenterServiceDesignForSlide(slide, options)) return null;
  const year = /^(\d{4})-\d{2}-\d{2}/.exec(options.serviceDate || "")?.[1];
  return FULLSCREEN_DESIGN_TEMPLATES[year] || null;
}

function presenterFrameOptions(payload, frameState) {
  return {
    noChromakey: frameState.noChromakey, emergencyMode: frameState.emergencyMode,
    serviceId: payload.serviceId, serviceDate: payload.serviceDate, annualStyles: payload.annualStyles,
    transitionLogo: payload.transitionLogo, presentationDesign: payload.presentationDesign,
    backgroundImages: payload.backgroundImages, backgroundImage: payload.backgroundImage,
  };
}

function presenterControlBoardKey(service, slides = [], active = false, chromakey = true, live = presenterControllerIsLive(service?.id)) {
  const theme = presenterOutputTheme(service?.type_id);
  const source = serviceRawSourceRef(service);
  const slideKey = slides.map((slide, index) => [
    index,
    slide?.id || "",
    slide?.type || "",
    presenterSlideElementType(slide),
    presenterSlideLayout(slide),
    slide?.formKey || "",
    slide?.lastVerseNumber || "",
    slide?.imageSrc || "",
    slide?.videoSrc || "",
    slide?.audioSrc || "",
    slide && presenterFrameContent(slide), slide?.songPosition, slide?.praiseFooter,
    slide?.outputContext || slide?.output_context || "",
    slide?.formBackgroundImage || "",
    slide?.backgroundVideo || "",
    slide?.transitionBlankTone || "",
    slide?.praiseTransitionBlank || "",
  ]);
  const scriptureDraftKey = [...deferredServiceScriptureReferenceDrafts.entries()]
    .filter(([key]) => key.startsWith(`${service?.id || ""}:`))
    .map(([key, value]) => `${key}=${value}`)
    .join("|");
  // Escape control characters before round-tripping this key through HTML attributes.
  return JSON.stringify([
    service?.id || "",
    theme,
    presenterSundayServices(service).map(peer => [peer.id, peer.type_id, isAllGenerationsWorshipService(peer),
      state.loadedWorshipServiceIds.has(peer.id), peer.revision]),
    service?.date, source.transitionLogo, source.presentationDesign,
    presenterBackgroundSourcesForService(service,{includeChromakeyCleanSlides:true}),
    chromakey ? "chroma" : "clean",
    "normal",
    active ? "active" : "preview",
    live ? "live" : "offline",
    globalThis.MindexSongTiming?.revision || 0,
    slides.length,
    slideKey,
    scriptureDraftKey,
  ]);
}


// A temporary view only: authored slides and service output settings stay intact.
function presenterEmergencySlideView(slide, enabled = false) {
  if (!enabled || !slide || String(slide.id || "").startsWith("presenter:safety-")) return slide;
  const type = presenterSlideElementType(slide);
  if (presenterSlideIsScoreLike(slide) || [PRESENTER_ELEMENT_TYPES.IMAGE, PRESENTER_ELEMENT_TYPES.VIDEO,
    PRESENTER_ELEMENT_TYPES.FILE, PRESENTER_ELEMENT_TYPES.AUDIO].includes(type)) return slide;
  const context = slide.scriptureContext === "reading" || slide.scriptureContext === "sermon" ? "sermon-chromakey"
    : slide.scriptureContext === "citation" ? "citation-chromakey" : slide.scriptureContext;
  return normalizeChromakeyPresenterSlideLayout({ ...slide, outputContext: "chromakey",
    scriptureContext: context, scriptureReadingFinal: false, suppressBackgroundImage: true,
    noBackgroundImage: true, formBackgroundImage: "" });
}


function presenterOutputFrameClassNames(frameState = {}) {
  return [
    frameState.noChromakey ? "no-chromakey" : "",
    frameState.emergencyMode ? "is-emergency-mode" : "",
    frameState.mediaOutput ? "is-media-output" : "",
    frameState.showBackground ? "has-background" : "",
    frameState.formBackground ? "has-form-background" : "",
    frameState.blankOutput ? "is-blank" : "",
    frameState.blackoutOutput ? "is-blackout" : "",
  ].filter(Boolean).join(" ");
}

// Only the union service's red cross moves between its white title and blank.
function preparePresenterServiceBlankCrossMorph(root, previous, next) {
  root._cancelServiceCrossMorph?.();
  if (root.classList.contains("svc-slide-mini-canvas") || matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
  const blank = ".presenter-slide--union-service-blank .presenter-transition-logo";
  const heading = ".presenter-slide--on-fire.presenter-slide--service-design .presenter-service-design-mark";
  const from = previous.querySelector(blank) || (next.querySelector(blank) && previous.querySelector(heading));
  const to = next.querySelector(blank) || (previous.querySelector(blank) && next.querySelector(heading));
  if (!from || !to) return null;
  const bounds = root.getBoundingClientRect();
  if (!bounds.width) return null;
  const scale = root.clientWidth / bounds.width;
  const position = node => {
    const box = node.getBoundingClientRect();
    return { left: `${(box.left - bounds.left) * scale}px`, top: `${(box.top - bounds.top) * scale}px`, width: `${box.width * scale}px`, height: `${box.height * scale}px` };
  };
  const first = position(from), last = position(to), targetVisibility = to.style.visibility;
  const image = from.cloneNode(false);
  image.className = "presenter-service-cross-morph";
  image.style.cssText = "position:absolute;z-index:12;pointer-events:none;object-fit:fill;max-width:none;transform:none;filter:none;animation:none";
  Object.assign(image.style, first);root.append(image);to.style.visibility = "hidden";
  let animation;
  const cleanup = () => {
    to.style.visibility = targetVisibility;image.remove();
    if (root._cancelServiceCrossMorph === cancel) delete root._cancelServiceCrossMorph;
  };
  const cancel = () => { animation?.cancel();cleanup(); };
  root._cancelServiceCrossMorph = cancel;
  return () => {
    animation = image.animate([first, last], { duration: 850, easing: "ease-in-out", fill: "both" });
    animation.finished.then(cleanup, cleanup);
  };
}

const PRESENTER_UNION_STARLIGHT_VIDEO = PRAISE_BACKGROUND_ROOT + "quiet-starlight-loop-v10.mp4";

function presenterUnionStarlightView(slide, options = {}) {
  if (!slide || options.serviceId !== "99df9e1b-1716-41fb-9ea0-f5ca4c99ee45" || !options.noChromakey
    || options.emergencyMode || String(slide.id || "").startsWith("presenter:safety-")
    || slide.formBackgroundImage || slide.backgroundVideo || slide.imageSrc || slide.videoSrc || slide.pptx?.url
    || presenterSlideIsScoreLike(slide) || presenterPayloadBackgroundImages(options).length
    || presenterServiceDesignForSlide(slide, options) || slide.scriptureContext === "reading") return slide;
  const layout = presenterSlideLayout(slide);
  if (layout === PRESENTER_SLIDE_LAYOUTS.BLANK) {
    if (presenterUnionBlankKind(slide, options) !== "praise") return slide;
  } else if (![PRESENTER_SLIDE_LAYOUTS.CENTER_TEXT, PRESENTER_SLIDE_LAYOUTS.LOWER_BAR_TEXT].includes(layout)) return slide;
  return { ...slide, backgroundVideo: PRESENTER_UNION_STARLIGHT_VIDEO, unionStarlightFallback: true };
}

function presenterUnionBlankKind(slide, options = {}) {
  if (options.serviceId !== "99df9e1b-1716-41fb-9ea0-f5ca4c99ee45" || !options.noChromakey || options.emergencyMode
    || String(slide?.id || "").startsWith("presenter:safety-") || slide?.formBackgroundImage
    || presenterSlideLayout(slide) !== PRESENTER_SLIDE_LAYOUTS.BLANK
    || (!slide?.unionStarlightFallback && presenterSlideBackgroundVideoSource(slide, true))) return "";
  if (slide.transitionBlankTone === "light") return "service";
  if (slide.transitionBlankTone === "dark") return "praise";
  return slide.praiseTransitionBlank || slide.songInstrumental || isPresenterMainPraiseSlide(slide)
    || presenterSlideElementType(slide) === PRESENTER_ELEMENT_TYPES.PRAISE ? "praise" : "service";
}

function presenterOutputTransitionTiming(root, frameState = {}, videoEndFade = false, nextLayer = null) {
  const calm = Boolean(frameState.calmDissolve);
  // Only the calm dissolve needs the incoming background. Reading computed
  // styles here otherwise flushes layout before the layer swap and title fit.
  const surface = calm && (nextLayer?.querySelector(".presenter-slide") || nextLayer);
  const opaque = surface && (surface.matches(".presenter-slide--image, .presenter-slide--video")
    || !["transparent", "rgba(0, 0, 0, 0)"].includes(getComputedStyle(surface).backgroundColor));
  root.classList.toggle("has-calm-dissolve", Boolean(calm && opaque));
  const previous = calm && root.querySelector(":scope > .presenter-output-layer.is-active .presenter-slide");
  const pair = previous && surface && ((previous.matches(".presenter-slide--service-design") && surface.matches(".presenter-slide--service-design"))
    || (previous.matches(".presenter-slide--image") && surface.matches(".presenter-slide--image")));
  root.classList.toggle("has-calm-white-pair", Boolean(calm && !frameState.emergencyMode && pair));

  root.style.setProperty("--presenter-dissolve-duration", calm ? "800ms" : "150ms");
  root.style.setProperty("--presenter-video-end-dissolve-duration", calm ? "1000ms" : "500ms");
  root.style.setProperty("--presenter-dissolve-easing", calm ? "ease-in-out" : "ease");
  return { calm, transitionClearDelay: videoEndFade ? (calm ? 1060 : 520) : (calm ? 860 : 260), transitionEntryDelay: calm ? 800 : 220 };
}

// Root-owned BGV playback is independent of the changing content layers.
// Keep paused controller metadata requests out of the output media range cache.
function presenterBackgroundVideoPreviewSource(source) {
  try {
    const url = new URL(source);
    if (url.protocol === "https:" && (url.hostname === "mindex-gateway.mindex-b69.workers.dev" || url.hostname.endsWith(".supabase.co")) && url.pathname.startsWith("/storage/v1/object/public/")) {
      url.searchParams.set("mindexPreview", "1");
      return url.href;
    }
  } catch {}
  return source;
}

// This checkpoint belongs to a single output tab and never crosses the controller channel.
const PRESENTER_BACKGROUND_CHECKPOINT = "mindex.presenter.background-checkpoint";

function presenterBackgroundResumeKey(payload, slide) {
  const element = presenterSlideElementGroupKey(slide);
  return payload?.outputSessionId && payload?.serviceId && element
    ? JSON.stringify([payload.outputSessionId, payload.serviceId, element]) : "";
}

function readPresenterBackgroundCheckpoint(sessionId) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(PRESENTER_BACKGROUND_CHECKPOINT) || "null");
    return saved?.key && saved.source && Number.isFinite(saved.time) && saved.time >= 0
      && Date.now() - saved.savedAt < 5 * 60 * 1000 && (sessionId === undefined || saved.sessionId === sessionId)
      ? saved : null;
  } catch { return null; }
}

function savePresenterBackgroundCheckpoint(root, sessionId) {
  try {
    const video = root?._presenterBackgroundVideo;
    const key = root?._presenterBackgroundResumeKey;
    sessionStorage.removeItem(PRESENTER_BACKGROUND_CHECKPOINT);
    if (!sessionId || !key || video?.readyState < 2 || !video?.videoWidth || video.style.opacity !== "1" || video.seeking) return;
    const checkpoint = { sessionId, key, source: video.getAttribute("src"), time: video.currentTime, savedAt: Date.now() };
    try {
      const canvas = document.createElement("canvas");
      canvas.width = Math.min(video.videoWidth, 960);
      canvas.height = Math.max(1, Math.round(canvas.width * video.videoHeight / video.videoWidth));
      canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
      checkpoint.poster = canvas.toDataURL("image/jpeg", 0.82);
    } catch { /* The playhead can still be recovered for a non-CORS source. */ }
    sessionStorage.setItem(PRESENTER_BACKGROUND_CHECKPOINT, JSON.stringify(checkpoint));
  } catch { /* Playback also works when tab storage is unavailable. */ }
}

function presenterBackgroundAllowsFrameCapture(source) {
  try {
    const url = new URL(source, document.baseURI);
    return url.protocol === "https:" && (url.hostname === "mindex-gateway.mindex-b69.workers.dev" || url.hostname.endsWith(".supabase.co"))
      && url.pathname.startsWith("/storage/v1/object/public/");
  } catch { return false; }
}

function applyPresenterBackgroundVideo(root, source = "", options = {}) {
  const selector = ":scope > video.presenter-output-background-video";
  root._presenterBackgroundResumeKey = source ? options.resumeKey : "";
  const videos = () => [...root.querySelectorAll(selector)];
  const dispose = video => { video.pause(); video.removeAttribute("src"); video.load(); video.remove(); };
  const current = root._presenterBackgroundVideo;
  if (current?.getAttribute("src") === source && source) return;
  root.querySelector(":scope > .presenter-background-reload-poster")?.remove();
  const checkpoint = options.resumeKey ? readPresenterBackgroundCheckpoint() : null;
  if (checkpoint) { try { sessionStorage.removeItem(PRESENTER_BACKGROUND_CHECKPOINT); } catch {} }
  const resume = checkpoint?.key === options.resumeKey && checkpoint?.source === source ? checkpoint : null;
  // Cancel readiness listeners and delayed cleanup from superseded element changes.
  const generation = (root._presenterBackgroundGeneration || 0) + 1;
  root._presenterBackgroundGeneration = generation;
  root._cancelPresenterBackgroundTransition?.();
  delete root._cancelPresenterBackgroundTransition;
  const immediate = options.immediate || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const duration = immediate ? 0 : 800;
  let timer;
  const finish = keep => {
    if (root._presenterBackgroundGeneration !== generation) return;
    videos().filter(video => video !== keep).forEach(dispose);
    delete root._cancelPresenterBackgroundTransition;
  };
  if (!source) {
    delete root._presenterBackgroundVideo;
    delete root.dataset.backgroundVideoError;
    videos().forEach(video => { video.style.transition = `opacity ${duration}ms ease-in-out`; video.style.opacity = "0"; });
    if (!duration) finish(null);
    else {
      timer = window.setTimeout(() => finish(null), duration);
      root._cancelPresenterBackgroundTransition = () => window.clearTimeout(timer);
    }
    return;
  }
  // Keep the decoded outgoing footage until the incoming element can paint.
  const video = document.createElement("video");
  video.className = "presenter-output-background-video";
  video.muted = true; video.defaultMuted = true; video.loop = true; video.autoplay = !resume; video.playsInline = true; video.preload = "auto";
  video.style.opacity = "0";
  if (presenterBackgroundAllowsFrameCapture(source)) video.crossOrigin = "anonymous";
  video.setAttribute("aria-hidden", "true"); video.setAttribute("src", source);
  let poster;
  if (resume?.poster?.startsWith("data:image/jpeg;base64,")) {
    poster = document.createElement("img");
    poster.className = "presenter-output-background-video presenter-background-reload-poster";
    poster.alt = "";
    poster.src = resume.poster;
    root.prepend(poster);
  }
  let restoring = Boolean(resume);
  let play;
  // Wait for the first decoded frame before seeking a restored WebKit video.
  video.addEventListener("loadeddata", () => {
    if (!restoring || root._presenterBackgroundGeneration !== generation) return;
    const target = Number.isFinite(video.duration) && video.duration > 0 ? resume.time % video.duration : resume.time;
    if (Math.abs(video.currentTime - target) > 0.02) video.currentTime = target;
    else { restoring = false; play?.(); }
  });
  video.addEventListener("seeked", () => {
    if (!restoring || video.seeking || root._presenterBackgroundGeneration !== generation) return;
    restoring = false;
    play?.();
  });
  root._presenterBackgroundVideo = video;
  let revealed = false;
  let retried = false;
  let attempt = 0;
  const reveal = () => {
    if (revealed || restoring || video.seeking || video.readyState < 2 || root._presenterBackgroundGeneration !== generation) return;
    revealed = true;
    window.clearTimeout(timer);
    delete root.dataset.backgroundVideoError;
    // Fading the incoming opaque frame over the still-visible old video avoids a black dip.
    void video.offsetWidth;
    video.style.transition = `opacity ${duration}ms ease-in-out`;
    video.style.opacity = "1";
    timer = window.setTimeout(() => { poster?.remove(); finish(video); }, duration);
  };
  video.addEventListener("loadeddata", reveal);
  video.addEventListener("playing", reveal);
  video.addEventListener("canplay", reveal);
  const failed = (retryable = false) => {
    if (root._presenterBackgroundGeneration !== generation) return;
    window.clearTimeout(timer);
    if (retryable && !revealed && !retried) {
      retried = true;
      if (video.error && video.crossOrigin) video.removeAttribute("crossorigin");
      video.load();
      start();
      return;
    }
    root.dataset.backgroundVideoError = "true";
    root._presenterBackgroundGeneration = generation + 1;
    videos().forEach(dispose);
    delete root._presenterBackgroundVideo;
    delete root._cancelPresenterBackgroundTransition;
  };
  // Browsers may report a failed first network request as SRC_NOT_SUPPORTED.
  video.addEventListener("error", () => failed(Boolean(video.error?.code)));
  root._cancelPresenterBackgroundTransition = () => {
    window.clearTimeout(timer);
    video.removeEventListener("loadeddata", reveal); video.removeEventListener("playing", reveal); video.removeEventListener("canplay", reveal);
    if (!revealed) dispose(video);
  };
  // New footage is above existing background videos but below the content layers.
  const previous = videos().filter(node => node !== video).at(-1) || poster;
  if (previous) previous.after(video); else root.prepend(video);
  const start = () => {
    const loadingAttempt = ++attempt;
    // Cold media requests can exceed eight seconds; keep decoded outgoing footage
    // during the bounded wait and one retry instead of abandoning a healthy load.
    timer = window.setTimeout(() => failed(true), 30000);
    play = () => video.play()?.then(reveal).catch(error => {
      if (loadingAttempt !== attempt || revealed) return;
      failed(["AbortError", "NetworkError", "NotSupportedError"].includes(error?.name));
    });
    if (!restoring) play();
  };
  start();
}

function patchPresenterSidebarOutline(service, slides, reuse = false) {
  return withServiceItemsScope(() => patchPresenterSidebarOutlineUnscoped(service, slides, reuse));
}

function patchPresenterSidebarOutlineUnscoped(service, slides, reuse) {
  const current = refs.songList?.querySelector(".service-sidebar-section--current");
  if (!current || !service) return;
  if (reuse && current.dataset.serviceId === service.id && current._presenterOutlineSlides === slides
    && !current.contains(document.activeElement)) {
    patchPresenterOutlineSelection(current, service, slides);
    return;
  }
  current._presenterOutlineSlides = null;
  const markup = renderServiceCurrentSidebar(service, slides).trim();
  if (current._presenterOutlineMarkup === markup) {
    current._presenterOutlineSlides = slides;
    return;
  }
  const scrollTop = refs.songList.scrollTop;
  const focusedIndex = current.contains(document.activeElement)
    ? document.activeElement.closest("[data-service-outline-item-index]")?.dataset.serviceOutlineItemIndex
    : null;
  const template = document.createElement("template");
  template.innerHTML = markup;
  const next = template.content.firstElementChild;
  refreshIcons(next);
  // A focused inline editor defers its patch. Do not acknowledge markup that
  // has not reached the DOM; the same refresh must still apply after blur.
  if (!patchPresenterControlTree(current, next)) return;
  current._presenterOutlineMarkup = markup;
  current._presenterOutlineSlides = slides;
  if (focusedIndex != null && !current.contains(document.activeElement)) {
    current.querySelector(`[data-service-outline-item-index="${CSS.escape(focusedIndex)}"]`)?.focus({ preventScroll: true });
  }
  refs.songList.scrollTop = scrollTop;
}

function patchPresenterOutlineSelection(outline, service, slides) {
  const selectedIndex = Number(state.selectedServiceItemIndex);
  const editorIndexes = outline.dataset.outlineEditorIndexes?.split(" ") || [];
  const index = editorIndexes.includes(String(selectedIndex)) ? selectedIndex
    : serviceSidebarSelectedItemIndex(service.id, normalizeServiceItems(getServiceItems(service.id)), slides);
  const target = `.service-outline-group[data-outline-item-indexes~="${index}"], .service-outline-row--child[data-service-outline-item-index="${index}"]`;
  for (const node of outline.querySelectorAll(`.service-outline-group.selected, .service-outline-row--child.selected, ${target}`)) {
    const selected = node.matches(target);
    if (node.classList.contains("selected") === selected) continue;
    node.classList.toggle("selected", selected);
    // The cached full markup has the previous selection. The next content
    // refresh must compare against the DOM, including if selection moves back.
    outline._presenterOutlineMarkup = null;
  }
}

function renderServiceOutlineGroup(service, group, groupIndex, selectedIndex, slides = [], slideIndexByItemId = null, inlineFields = new Map(), groupCount = 0) {
  if (!group?.items?.length) return "";
  const firstEntry = group.items[0];
  const childEntries = group.items.filter(({ item }) =>
    (!isServiceSidebarSectionMarkerItem(item, group) || (inlineFields.get(item.id)?.length || 0) > 0)
    && !isServiceConnectedPraiseSecondaryItem(item));
  const firstSlideEntry = group.items.find(({ item }) => firstPresenterSlideIndexForServiceItem(item, slides, slideIndexByItemId) >= 0) || firstEntry;
  const firstSlideIndex = firstPresenterSlideIndexForServiceItem(firstSlideEntry.item, slides, slideIndexByItemId);
  const selected = group.items.some(({ index }) => index === selectedIndex);
  const activeSlide = presenterControllerIsLive(service.id)
    && group.items.some(({ item }) => presenterSlideBelongsToItem(state.presenter.slides[state.presenter.index], item));
  const title = serviceSidebarSectionTitle(group, firstEntry.item);
  const interactionHint = presenterSlideInteractionHint(service.id, title);
  return `<div class="service-outline-group${selected ? " selected" : ""}${activeSlide ? " active" : ""}" data-outline-item-indexes="${escapeAttr(group.items.map(({ index }) => index).join(" "))}">
    <div class="service-outline-section-heading">
      <button class="service-outline-row service-outline-row--section${activeSlide ? " active" : ""}" type="button"
        data-service-outline-slide="${escapeAttr(firstSlideIndex >= 0 ? firstSlideIndex : "")}" data-service-outline-item-index="${escapeAttr(firstSlideEntry.index)}"
        data-service-outline-item-id="${escapeAttr(firstSlideEntry.item?.id || "")}" data-service-outline-service="${escapeAttr(service.id)}"
        aria-label="${escapeAttr(interactionHint)}" title="${escapeAttr(interactionHint)}">
        <span class="service-outline-main"><strong>${escapeHtml(title)}</strong>${firstSlideIndex >= 0
          ? `<span class="service-outline-start">${escapeHtml(serviceOutlineStartLabel(firstSlideIndex))}</span>` : ""}</span>
      </button>
      <span class="service-outline-section-order" aria-label="${escapeAttr(`${title} 순서 변경`)}">
        <button type="button" class="icon-btn service-outline-section-move" data-add-section-item="${escapeAttr(firstEntry.item.id)}"
          data-service-id="${escapeAttr(service.id)}" aria-label="${escapeAttr(title)} 항목 추가" title="항목 추가"><i data-lucide="plus"></i></button>
        ${renderServiceOutlineSectionMoveButton(service.id, group.key, "up", groupIndex === 0, title)}
        ${renderServiceOutlineSectionMoveButton(service.id, group.key, "down", groupIndex >= groupCount - 1, title)}
      </span>
    </div>
    ${childEntries.length ? `<div class="service-outline-children">${childEntries.map(({ item, index }) => renderServiceOutlineChildRow(service, item, index, selectedIndex, slides, slideIndexByItemId, inlineFields.get(item.id) || [])).join("")}</div>` : ""}
  </div>`;
}

function renderServiceOutlineSectionMoveButton(serviceId, groupKey, direction, disabled, title) {
  const up = direction === "up";
  const label = `${title} 섹션 ${up ? "위로" : "아래로"} 이동`;
  return `<button class="icon-btn service-outline-section-move" type="button"
    data-service-section-action="${direction}" data-service-section-key="${escapeAttr(groupKey)}"
    data-service-id="${escapeAttr(serviceId)}" aria-label="${escapeAttr(label)}"
    title="${escapeAttr(label)}" ${disabled ? "disabled" : ""}><i data-lucide="chevron-${direction}"></i></button>`;
}

function openServiceElementPicker(button) {
  const { serviceId, addSectionItem: anchorId } = button.dataset;
  const resolve = () => {
    if (state.selectedServiceId !== serviceId) return null;
    const service = state.services.find(s => s.id === serviceId);
    if (!service) return null;
    const items = getServiceItems(serviceId);
    const index = items.findIndex(item => item.id === anchorId);
    if (index < 0) return null;
    const anchor = items[index];
    const section = items.filter(item => anchor._worshipSectionId
      ? item._worshipSectionId === anchor._worshipSectionId : item === anchor);
    return { index, anchor, section };
  };
  const current = resolve();
  if (!current) return;
  const { anchor, section } = current;
  const response = anchor._worshipSectionKey === "response_song";
  const hasSong = section.some(item => serviceItemSlotKey(item) === "response.song");
  const hasPrayer = section.some(item => serviceItemSlotKey(item) === "response.prayer");
  const presets = [];
  if (response && !hasSong) presets.push(["response.song", "결단찬양", "praise"]);
  if (response && !hasPrayer) presets.push(["response.prayer", "결단기도", "title_person"]);
  const dialog = document.createElement("dialog");
  dialog.className = "svc-element-picker";
  dialog.setAttribute("aria-labelledby", "svc-add-title");
  const initial = anchor._worshipSectionKey === "praise" ? "praise" : "title_person";
  dialog.innerHTML = `<form>
    <strong id="svc-add-title">${escapeHtml(anchor._worshipSectionTitle || anchor.label)} · 항목 추가</strong>
    <small>이번 예배에만 추가됩니다.</small>
    <label>유형<select name="kind">${presets.map(([key,label]) => `<option value="${key}">${label}</option>`).join("")}
      ${renderServiceElementTypeOptions(initial)}</select></label>
    <label>이름<input name="caption" maxlength="60" autocomplete="off"></label>
    <footer><button class="btn secondary" type="button">취소</button><button type="submit" class="btn primary">추가</button></footer>
  </form>`;
  const form = dialog.querySelector("form");
  const { kind, caption } = form.elements;
  const preset = () => presets.find(([key]) => key === kind.value);
  const sync = () => {
    caption.disabled = Boolean(preset());
    caption.parentElement.hidden = caption.disabled;
    caption.placeholder = SERVICE_ELEMENT_LABELS[kind.value] || "";
    caption.setCustomValidity("");
  };
  if (presets.length) kind.selectedIndex = 0;
  kind.onchange = sync;
  caption.oninput = () => caption.setCustomValidity("");
  sync();
  form.querySelector("button").onclick = () => dialog.close();
  dialog.onclose = () => dialog.remove();
  form.onsubmit = event => {
    event.preventDefault();
    const latest = resolve();
    const [slot, label, type] = preset() || ["", caption.value.trim() || caption.placeholder, kind.value];
    if (!latest || latest.anchor._worshipSectionId !== anchor._worshipSectionId ||
        (slot && latest.section.some(item => serviceItemSlotKey(item) === slot))) {
      dialog.close();
      showToast("예배 순서가 바뀌었습니다. 다시 선택해 주세요.", "error");
      return;
    }
    if (!slot && response && ["결단찬양", "결단기도"].includes(compactSearchValue(label))) {
      caption.setCustomValidity("결단찬양과 결단기도는 유형에서 선택하거나 기존 항목을 편집해 주세요.");
      caption.reportValidity();
      return;
    }
    dialog.close();
    runPresenterSectionItemAction("add", latest.index, {inline:true, serviceId, element:{type,label,slot}});
  };
  document.body.append(dialog);
  dialog.showModal();
}

function handleServiceOutlineSectionAction(event) {
  const add = event.target.closest("[data-add-section-item]");
  if (add) {
    openServiceElementPicker(add);
    return true;
  }
  const action = event.target.closest("[data-service-section-action]");
  if (!action) return false;
  if (action.disabled || action.dataset.serviceId !== state.selectedServiceId) return true;
  moveServiceOutlineSection(action.dataset.serviceId,
    action.dataset.serviceSectionKey || "", action.dataset.serviceSectionAction, action);
  return true;
}

function replacePresenterOrderedItems(serviceId, items, adding = false) {
  const index = state.selectedServiceItemIndex;
  const id = state.serviceItems[serviceId]?.[index]?.id;
  const next = normalizeServiceItemsInCurrentOrder(items);
  state.serviceItems[serviceId] = next;
  if (adding || state.selectedServiceId !== serviceId || !id) return;
  const moved = next.findIndex(item => item.id === id);
  state.selectedServiceItemIndex = moved >= 0 ? moved : next.length ? Math.min(index, next.length - 1) : null;
}

function moveServiceOutlineSection(serviceId, groupKey, direction, button = null) {
  if (!serviceId || !groupKey || !["up", "down"].includes(direction)) return;
  const service = state.services.find((candidate) => candidate.id === serviceId);
  if (!service) return;
  // Projection can normalize unrelated fields. Move the original rows by ID.
  const current = normalizeServiceItemsInCurrentOrder(state.serviceItems[serviceId]);
  const outline = groupServiceSidebarOutlineItems(getServiceOutlineItems(service, projectWorshipServiceItemsFromTemplate(service, current)));
  const groupIndex = outline.findIndex((group) => group.key === groupKey);
  const adjacentIndex = direction === "up" ? groupIndex - 1 : groupIndex + 1;
  const selected = outline[groupIndex], adjacent = outline[adjacentIndex];
  if (!selected || !adjacent) return;
  const byId = new Map(current.map((item, index) => [item.id, index]));
  if (byId.size !== current.length) return;
  const indexes = group => group.sectionId
    ? current.flatMap((item, index) => item._worshipSectionId === group.sectionId ? [index] : [])
    : group.items.map(({ item }) => byId.get(item.id));
  const selectedIndexes = indexes(selected), adjacentIndexes = indexes(adjacent);
  const matches = (group, positions) => positions.length && group.items.every(({ item }) =>
    item.id && byId.has(item.id) && positions.includes(byId.get(item.id)));
  if (!matches(selected, selectedIndexes) || !matches(adjacent, adjacentIndexes)) return;
  if (button) {
    const heading = button.closest(".service-outline-group");
    const anchor = heading?.querySelector("[data-service-outline-item-id]")?.dataset.serviceOutlineItemId;
    if (!selected.items.some(({item}) => item.id === anchor)) return;
    const name = group => serviceSidebarSectionTitle(group, group.items[0].item);
    if (!window.confirm(`“${name(selected)}” 섹션을 “${name(adjacent)}” ${direction === "up" ? "앞으로" : "뒤로"} 옮길까요?`)) return;
  }
  const selectedSet = new Set(selectedIndexes), adjacentSet = new Set(adjacentIndexes);
  const first = Math.min(...selectedIndexes, ...adjacentIndexes), last = Math.max(...selectedIndexes, ...adjacentIndexes);
  const selectedItems = current.filter((_, index) => selectedSet.has(index));
  const adjacentItems = current.filter((_, index) => adjacentSet.has(index));
  const untouchedBetween = current.slice(first, last + 1)
    .filter((_, offset) => !selectedSet.has(first + offset) && !adjacentSet.has(first + offset));
  const reorderedBlock = direction === "up"
    ? [...selectedItems, ...untouchedBetween, ...adjacentItems]
    : [...adjacentItems, ...untouchedBetween, ...selectedItems];
  const beforeMove = serviceEditSnapshot(current, serviceMoveFields);
  const next = [...current.slice(0, first), ...reorderedBlock, ...current.slice(last + 1)];
  const sectionOrder = new Map();
  next.forEach((item) => {
    const key = String(item._worshipSectionId || item._worshipSectionKey || `item:${item.id || ""}`);
    if (!sectionOrder.has(key)) sectionOrder.set(key, sectionOrder.size + 1);
    item._worshipSectionOrder = sectionOrder.get(key);
    item._worshipSectionTemplateModified = true;
  });
  replacePresenterOrderedItems(serviceId, next);
  state.dirty.service = true;
  rememberServiceMove(serviceId, beforeMove);
  markServiceStructureDirty(serviceId);
  refreshPresenterForService(serviceId, { keepOnAir: Boolean(beforeMove) });
  renderCurrentServiceModuleDetail();
  renderServiceList();
  updateSaveState();
}

// Inline controller item controls share the section editor action owner.
function presenterSectionItemActionContext(service, itemIndex, renderOnly = false) {
  if (!service || !Number.isInteger(itemIndex)) return null;
  const rawItems = getServiceItems(service.id);
  const entry = renderOnly && serviceItemsScopeCache.get(service.id);
  const items = entry && entry.service === service && entry.projected === rawItems
    ? (entry.boardItems ||= servicePrepEditorItems(service.id)) : servicePrepEditorItems(service.id);
  const target = items.find((item) => Number(item._origIndex) === itemIndex) || null;
  if (!target) return null;
  const groupKey = presenterSectionEditorGroupKey(target);
  const sectionItems = items.filter((item) => presenterSectionEditorMatches(item, groupKey, target));
  if (!sectionItems.length) return null;
  return {
    service,
    rawItems,
    items,
    groupKey,
    sectionItems,
    sectionTitle: presenterSectionEditorTitle(sectionItems),
  };
}

function renderPresenterBoardStructureActions(serviceId, context) {
  const actionContext = presenterSectionItemActionContext(context.service, context.index, true);
  const indexes = (actionContext?.sectionItems || [])
    .map((item) => Number(item._origIndex))
    .filter(Number.isInteger);
  const position = indexes.indexOf(context.index);
  if (position < 0) return "";
  const moveUp = position > 0
    ? `<button class="icon-btn svc-editor-action svc-editor-action--icon" type="button" data-presenter-inline-item-action="up"
        data-service-id="${escapeAttr(serviceId)}" data-service-item-index="${escapeAttr(String(context.index))}"
        aria-label="엘리멘트 위로 이동" title="위로 이동"><i data-lucide="arrow-up"></i></button>`
    : "";
  const moveDown = position < indexes.length - 1
    ? `<button class="icon-btn svc-editor-action svc-editor-action--icon" type="button" data-presenter-inline-item-action="down"
        data-service-id="${escapeAttr(serviceId)}" data-service-item-index="${escapeAttr(String(context.index))}"
        aria-label="엘리멘트 아래로 이동" title="아래로 이동"><i data-lucide="arrow-down"></i></button>`
    : "";
  return `
    <div class="svc-board-inline-structure-actions" role="group" aria-label="엘리멘트 관리">
      ${moveUp}
      ${moveDown}
      <button class="icon-btn danger svc-editor-action svc-editor-action--icon" type="button" data-presenter-inline-item-action="delete"
        data-service-id="${escapeAttr(serviceId)}" data-service-item-index="${escapeAttr(String(context.index))}"
        aria-label="엘리멘트 삭제" title="엘리멘트 삭제"><i data-lucide="trash-2"></i></button>
    </div>`;
}

function handlePresenterInlineItemAction(event) {
  const presenterInlineItemAction = event.target.closest("[data-presenter-inline-item-action]");
  if (presenterInlineItemAction) {
    const {serviceId,serviceItemIndex} = presenterInlineItemAction.dataset;
    const id = presenterInlineItemAction.closest("[data-service-item-id]")?.dataset.serviceItemId;
    if (id && state.serviceItems[serviceId]?.[serviceItemIndex]?.id !== id) return true;
    runPresenterSectionItemAction(
      presenterInlineItemAction.dataset.presenterInlineItemAction,
      Number(presenterInlineItemAction.dataset.serviceItemIndex),
      {
        serviceId: presenterInlineItemAction.dataset.serviceId || state.selectedServiceId,
        inline: true,
      },
    );
    return true;
  }

  return false;
}

// Export from a private stage. Do not call the live compositor: it owns the
// output document, decoded background nodes, playback timers and transport.
let presenterExportBusy = false;
async function presenterExportWriter(format) {
  const pdf = format === "pdf";
  const key = pdf ? "PDFLib" : "PptxGenJS";
  if (!window[key]) await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "./vendor/presenter-export/" + (pdf ? "pdf-lib.js" : "pptxgenjs.js");
    script.onload = resolve;
    script.onerror = () => reject(new Error("내보내기 도구를 불러오지 못했습니다."));
    document.head.append(script);
  });
  if (pdf) {
    const file = await window.PDFLib.PDFDocument.create();
    return {
      async add(image) {
        const jpg = await file.embedJpg(image);
        file.addPage([960,540]).drawImage(jpg,{x:0,y:0,width:960,height:540});
      },
      async finish() { return new Blob([await file.save()],{type:"application/pdf"}); }
    };
  }
  const file = new window.PptxGenJS();
  file.layout = "LAYOUT_WIDE";
  return {
    add(data,video) {
      const page = file.addSlide();
      page.addImage({data,x:0,y:0,w:"100%",h:"100%"});
      if (video) page.addMedia(video);
    },
    finish() { return file.write({outputType:"blob"}); }
  };
}

async function presenterExportMovie(source, canvas) {
  const response = await fetch(source,{signal:AbortSignal.timeout(120000)});
  if (!response.ok) throw new Error("동영상을 내려받지 못했습니다.");
  const blob = await response.blob();
  if (!blob.size || blob.type.startsWith("text/")) throw new Error("동영상 파일을 확인해 주세요.");
  const data = await new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  // Match the output player's object-fit:contain, including portrait video.
  const scale = Math.min(13.333333 / canvas.width, 7.5 / canvas.height);
  const w = canvas.width * scale, h = canvas.height * scale;
  return {type:"video",extn:"mp4",data,cover:canvas.toDataURL("image/png"),
    x:(13.333333-w)/2,y:(7.5-h)/2,w,h};
}

async function presenterExportStill(video, movie) {
  const source = video.currentSrc || video.src;
  video.muted = true;
  video.autoplay = false;
  video.preload = "auto";
  video.pause();
  if (video.readyState < 2) await new Promise((resolve,reject) => {
    const fail = () => { clearTimeout(timer); reject(new Error("영상 첫 화면을 읽을 수 없습니다.")); };
    const timer = setTimeout(fail,30000);
    video.onloadeddata = () => { clearTimeout(timer); resolve(); };
    video.onerror = fail;
    video.load();
  });
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext("2d").drawImage(video,0,0);
  const image = new Image();
  image.className = video.className;
  image.style.cssText = video.style.cssText;
  image.src = canvas.toDataURL("image/jpeg",.96);
  video.replaceWith(image);
  await image.decode();
  if (movie && video.classList.contains("presenter-video")) {
    if (/\.(mp4|m4v)(?:[?#]|$)/i.test(source) || source.startsWith("blob:")) {
      movie.media = await presenterExportMovie(source,canvas);
    } else movie.stillOnly = true;
  }
}

async function presenterExportFrame(stage, payload, slide, capture, movie) {
  const frame = presenterOutputFrameStateForSlide(slide,payload);
  const root = document.createElement("main");
  root.className = "presenter-output-root";
  root.style.cssText = "position:relative;top:0;left:0;transform:none;--presenter-stage-width:1920px;--presenter-stage-height:1080px;--presenter-stage-unit:1px";
  for (const [name,active] of Object.entries({
    "no-chromakey":frame.noChromakey, "is-media-output":frame.mediaOutput,
    "has-background":frame.showBackground, "has-form-background":frame.formBackground,
    "is-blank":frame.blankOutput, "is-blackout":frame.blackoutOutput
  })) root.classList.toggle(name,Boolean(active));
  root.dataset.serviceType = frame.serviceType;
  root.dataset.outputTheme = frame.outputTheme;
  const backgrounds = frame.showBackground ? await Promise.all(frame.backgroundImages.map(async src => {
    const image = new Image();
    if (/^https?:/i.test(src)) image.crossOrigin = "anonymous";
    image.src = src;
    await image.decode();
    return image;
  })) : [];
  if (backgrounds.length) root.style.setProperty("--presenter-bg-image",presenterBackgroundCssValue(frame.backgroundImages));
  const ink = presenterBackgroundInkSource(frame);
  if (ink) await preloadPresenterOutputImage(ink);
  root.dataset.outputInk = presenterBackgroundInk(ink);
  const layer = document.createElement("div");
  layer.className = "presenter-output-layer is-active";
  if (frame.backgroundVideo) {
    const video = document.createElement("video");
    video.className = "presenter-output-background-video";
    video.crossOrigin = "anonymous";
    video.src = frame.backgroundVideo;
    root.append(video);
  }
  root.append(layer);
  stage.replaceChildren(root);
  let session;
  try {
    if (slide.pptx?.url) {
      const host = document.createElement("div");
      host.className = "presenter-pptx-stage";
      host.dataset.slideLayout = "media";
      host.style.cssText = "position:absolute;inset:0;background:#000;pointer-events:none";
      layer.append(host);
      session = await createPresenterPptxSession(host,await loadPresenterPptx(slide.pptx.url),slide.pptx.page);
    } else {
      const template = document.createElement("template");
      template.innerHTML = renderPresenterSlideFrame(slide,{...payload,noChromakey:frame.noChromakey,emergencyMode:false});
      for (const media of template.content.querySelectorAll("video,audio")) {
        media.removeAttribute("autoplay");
        media.muted = true;
        media.crossOrigin = "anonymous";
      }
      layer.append(template.content);
    }
    await Promise.all([...root.querySelectorAll("video")].map(video=>presenterExportStill(video,movie)));
    await Promise.all([...root.querySelectorAll("img")].map(image=>image.decode()));
    root.getBoundingClientRect();
    await document.fonts.ready;
    fitPresenterChromakeyScriptureText(layer,frame);
    fitPresenterSongTitleText(layer);
    fitPresenterSermonTitleText(layer);
    // WebKit can report the SVG ready before its nested CSS images paint.
    // Capture the foreground once, then draw the decoded backgrounds in CSS order.
    const composite = backgrounds.length && frame.noChromakey && !frame.blackoutOutput;
    const fill = getComputedStyle(root).backgroundColor;
    if (composite) root.style.background = "transparent";
    const foreground = await capture(root,{width:1920,height:1080,scale:1,timeout:30000});
    if (!composite) return foreground.toDataURL("image/jpeg",.96);
    const canvas = document.createElement("canvas");
    canvas.width = foreground.width;
    canvas.height = foreground.height;
    const ctx = canvas.getContext("2d",{willReadFrequently:true});
    ctx.fillStyle = fill;
    ctx.fillRect(0,0,canvas.width,canvas.height);
    for (const image of backgrounds.reverse()) {
      const scale = Math.max(canvas.width / image.naturalWidth,
        frame.formBackground ? canvas.height / image.naturalHeight : 0);
      const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
      const bitmap = await createImageBitmap(image);
      try { ctx.drawImage(bitmap,(canvas.width-width)/2,(canvas.height-height)/2,width,height); }
      finally { bitmap.close(); }
    }
    ctx.drawImage(foreground,0,0);
    return canvas.toDataURL("image/jpeg",.96);
  } finally {
    session?.destroy();
    stage.replaceChildren();
  }
}

async function exportPresenterScreens(serviceId,format) {
  if (presenterExportBusy) return showToast("이미 송출 화면을 내보내고 있습니다.");
  presenterExportBusy = true;
  const stage = document.createElement("div");
  stage.inert = true;
  stage.style.cssText = "position:fixed;top:0;left:-4000px;width:1920px;height:1080px;pointer-events:none;overflow:hidden";
  const progress = document.createElement("div");
  progress.className = "svc-export-progress";
  progress.innerHTML = '<span role="status"></span><button type="button" class="icon-btn">취소</button>';
  const status = progress.firstElementChild;
  let cancelled = false, page = 0;
  progress.lastElementChild.onclick = () => { cancelled = true; status.textContent = "취소 중…"; };
  try {
    const payload = presenterStatePayload(serviceId);
    const slides = structuredClone(payload.slides.filter(presenterSlideIsNavigable));
    if (!slides.length) throw new Error("내보낼 송출 화면이 없습니다.");
    document.body.append(stage,progress);
    status.textContent = "송출 화면 준비 중…";
    const [{domToCanvas},writer] = await Promise.all([
      import("./vendor/presenter-export/modern-screenshot.mjs"),presenterExportWriter(format)
    ]);
    let stillOnly = false;
    for (const slide of slides) {
      if (cancelled) return;
      status.textContent = format.toUpperCase()+" 내보내는 중 · "+(++page)+" / "+slides.length;
      const movie = format === "pptx" ? {} : null;
      const image = await presenterExportFrame(stage,payload,slide,domToCanvas,movie);
      if (movie?.stillOnly) stillOnly = true;
      if (cancelled) return;
      await writer.add(image,movie?.media);
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    status.textContent = "파일 만드는 중…";
    const blob = await writer.finish();
    if (cancelled) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = (payload.serviceTitle||"예배").replace(/[\\/:*?"<>|]/g,"-")+"."+format;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),60000);
    if (stillOnly) showToast("MP4·M4V 외의 영상은 첫 화면으로 담았습니다.");
  } catch (error) {
    if (!cancelled) showToast((page ? page+"번째 화면 · " : "")+(error.message||"내보내기에 실패했습니다."),"error");
  } finally {
    progress.remove();
    stage.remove();
    presenterExportBusy = false;
  }
}

// Shared fullscreen title and annual styling for preview and output.
function presenterFullscreenSongTitleView(slide, options = {}) {
  if (!options.noChromakey || !slide || slide.autoTrailingBlank
      || presenterSlideLayout(slide) === PRESENTER_SLIDE_LAYOUTS.BLANK
      || (slide.fullscreenSongTitle && presenterSlideLayout(slide) === PRESENTER_SLIDE_LAYOUTS.CENTER_TEXT)) return slide;

  const hasOrderContent = Boolean(slide.type === "title-assignee" && slide.orderTitle && slide.contentTitle);
  const isSectionSong = Boolean(hasOrderContent && !slide.assignee
    && (slide.songTitle || PRESENTER_SONG_NOTE_PATTERN.test(slide.contentTitle)));
  if (hasOrderContent && !isSectionSong) return slide;
  const isStandaloneSong = Boolean(slide.songTitle
    || (slide.type === "song-title" && presenterSlideElementType(slide) === PRESENTER_ELEMENT_TYPES.PRAISE));
  if (!isSectionSong && !isStandaloneSong) return slide;

  const content = presenterSongTitleContent(slide);
  const title = isSectionSong
    ? formatPresenterSongTitleText(content.title)
    : String(content.title || "").replace(PRESENTER_SONG_NOTE_PATTERN, "").trim();
  const hideDetail = normalizePresenterServiceDesign(options.presentationDesign)?.songTitleStyle === "note-title";

  return {
    ...slide,
    elementType: PRESENTER_ELEMENT_TYPES.TITLE_CONTENT,
    layout: PRESENTER_SLIDE_LAYOUTS.CENTER_TEXT,
    type: "title-content",
    title,
    text: title,
    songTitleContent: content,
    bodyText: "",
    assignee: "",
    fullscreenSongTitle: true,
    fullscreenSongTitleStyle: isSectionSong ? "standard" : "note-title",
    fullscreenSongTitleHideDetail: hideDetail && content.detailKind !== "hymn",
  };
}

function annualPresenterStyles(date) {
  const plan = state.annualPlans?.[String(date || "").slice(0,4)];
  return plan?.features?.styles === false ? {} : plan?.styles || {};
}

// Output payloads may come from another window. Never interpolate arbitrary CSS.
function annualPresenterStyle(style) {
  const rules = [];
  const number = (field,low,high,unit) => {
    if (Number.isFinite(style?.[field]) && style[field]>=low && style[field]<=high)
      rules.push([field,style[field]+unit]);
  };
  number("size",1,10,"cqw");
  number("x",-20,20,"cqw");
  number("y",-20,20,"cqh");
  number("padding",0,20,"cqw");
  for(const field of ["headerWeight","bodyWeight"])if([400,500,600,700,800].includes(style?.[field]))rules.push([field,style[field]]);
  if (["sans-serif","serif","system-ui","Paperlogy"].includes(style?.font)) rules.push(["font",style.font]);
  if (["left","center","right"].includes(style?.align)) rules.push(["align",style.align]);
  if (typeof style?.color==="string" && /^#[a-f0-9]{6}$/i.test(style.color)) rules.push(["color",style.color]);
  return rules;
}

function findPresenterJumpInput(serviceId = state.presenter.serviceId) {
  const scopes = [refs.rightSidebar, refs.detailPane, document].filter(Boolean);
  for (const scope of scopes) {
    const input = [...scope.querySelectorAll("[data-presenter-jump-input]")]
      .find((candidate) => candidate.dataset.serviceId === serviceId);
    if (input) return input;
  }
  return null;
}

function setPresenterJumpDraft(value, serviceId = state.presenter.serviceId) {
  if (!serviceId) return;
  const draft = String(value || "").replace(/\D/g, "").slice(0, PRESENTER_JUMP_MAX_DIGITS);
  state.presenter.jumpDraft = draft;
  const input = findPresenterJumpInput(serviceId);
  if (input) input.value = draft;
}

function clearPresenterJumpDraft(serviceId = state.presenter.serviceId) {
  state.presenter.jumpDraft = "";
  const input = findPresenterJumpInput(serviceId);
  if (input) {
    const count = state.presenter.serviceId === serviceId
      ? state.presenter.slides.length
      : buildServicePresenterSlides(serviceId).length;
    input.value = state.presenter.serviceId === serviceId && state.presenter.safetyBlank
      ? "0"
      : count ? String(clampPresenterIndex(state.presenter.index, count) + 1) : "";
  }
}

function commitPresenterJumpDraft(serviceId = state.presenter.serviceId, options = {}) {
  if (!serviceId || !state.presenter.jumpDraft) return;
  const requested = Number(state.presenter.jumpDraft);
  if (!Number.isFinite(requested)) return;
  state.presenter.jumpDraft = "";
  const index = requested - 1;
  runPresenterAction("jump", serviceId, {
    index, scroll: index !== -1, forceScroll: true, focusActiveSlide: options.focusActiveSlide === true,
  });
  if (!isValidPresenterIndex(index, state.presenter.slides.length)) {
    clearPresenterJumpDraft(serviceId);
  }
}
