// Connect the desktop shell to the renderer update and broadcast controls.
function bindElectronDesktopEvents() {
  const desktop = window.mindexElectron;
  if (!desktop?.isDesktop) return;
  let prompted = "";
  let promptPending = false;
  const showFailure = result => {
    if (result?.ok) return;
    const messages = {
      "presenter-active": "송출을 종료한 뒤 업데이트를 설치해 주세요.",
      "updates-unavailable": "이 앱에서는 업데이트를 확인할 수 없습니다.",
      "update-not-ready": "업데이트 다운로드가 아직 끝나지 않았습니다.",
      "partial-unavailable": "변경 파일을 확인하지 못했습니다. 업데이트 버튼을 다시 누르면 전체 설치본을 받을 수 있습니다.",
      "insufficient-space": "설치 파일을 받을 공간이 부족합니다. 디스크 공간을 확보한 뒤 다시 시도해 주세요.",
      "installer-open-failed": "설치 화면을 열지 못했습니다. 업데이트 버튼으로 다시 시도해 주세요.",
    };
    showToast(messages[result?.reason] || "업데이트를 진행하지 못했습니다. 다시 확인해 주세요.", "error");
  };
  // The download percentage stays on the toolbar button for the whole download.
  const renderProgress = update => {
    const button = document.getElementById("desktopUpdateBtn");
    if (!button) return;
    const downloading = update?.status === "downloading";
    const percent = Math.max(0, Math.min(100, Math.round(Number(update?.percent) || 0)));
    const label = button.querySelector?.(".desktop-update-progress");
    if (label) { label.textContent = downloading ? `${percent}%` : ""; label.hidden = !downloading; }
    button.classList?.toggle("is-downloading", downloading);
    const text = downloading ? `업데이트 다운로드 중 ${percent}%` : "업데이트 확인";
    button.setAttribute?.("aria-label", text);
    button.setAttribute?.("title", text);
  };
  const handleState = async update => {
    renderProgress(update);
    if (!update || promptPending) return;
    if (update.status === "error") { showToast(update.message, "error"); return; }
    if (!["available", "downloaded"].includes(update.status)) return;
    if (update.presenterOpen || isPresenterOutputWindowOpen()) return;
    const key = `${update.status}:${update.version}`;
    if (prompted === key) return;
    prompted = key;
    promptPending = true;
    try {
      const installing = update.status === "downloaded";
      const message = update.partial
        ? `Mindex ${update.version} 변경 파일만 받을까요? 다음에 앱을 열 때 적용됩니다.`
        : update.manualInstall
        ? installing
          ? "설치 파일 검증이 끝났습니다. 설치 화면을 열까요?"
          : `Mindex 새 버전 ${update.version || ""} 설치 파일을 내려받을까요?`
        : installing
        ? "업데이트 준비가 끝났습니다. 지금 재시작해서 설치할까요?"
        : `Mindex 새 버전 ${update.version || ""}을 내려받을까요?`;
      if (!window.confirm(message)) return;
      if (installing || update.manualInstall) {
        if (isPresenterOutputWindowOpen()) { showFailure({ reason: "presenter-active" }); return; }
        if (hasDirtyChanges({ reconcile: true }) || currentSaveButtonState().dirty) {
          showToast("편집 내용을 먼저 저장한 뒤 업데이트를 다시 확인해 주세요.", "error");
          return;
        }
      }
      if (update.manualInstall && !installing && !update.partial) showToast("설치 파일 다운로드를 시작했습니다.");
      const result = await (installing ? desktop.installUpdate() : desktop.downloadUpdate());
      showFailure(result);
      if (result?.staged) showToast("업데이트 준비 완료 · 다음 실행 시 적용됩니다.");
      if (result?.installerOpened) showToast('설치 화면을 열었습니다. Mindex를 종료한 뒤 설치를 마쳐 주세요.');
    } catch { showFailure(); }
    finally {
      promptPending = false;
      // A cached download may finish before the download command resolves.
      const result = await desktop.getUpdateState().catch(() => null);
      if (result?.ok) void handleState(result.state);
    }
  };
  desktop.onUpdateState?.(update => { void handleState(update); });
  const checkUpdate = async () => {
    prompted = "";
    try {
      const result = await desktop.checkForUpdates();
      if (!result?.ok) { showFailure(result); return; }
      const update = result.state;
      if (update.presenterOpen) showToast("송출 종료 후 업데이트를 진행할 수 있습니다.");
      else if (update.status === "staged") showToast("다음 실행 시 변경 파일이 적용됩니다.");
      else if (update.status === "current") showToast(update.webSync === "different"
        ? "설치 앱은 최신입니다. 웹과 다른 변경 사항이 있어 다음 업데이트에 반영됩니다."
        : update.webSync === "matched" ? "웹과 설치 앱 모두 최신입니다." : "설치 앱은 최신입니다. 웹 버전은 확인하지 못했습니다.");
      else if (update.status === "downloading") showToast(`업데이트 다운로드 중 · ${Math.round(update.percent)}%`);
      else void handleState(update);
    } catch { showFailure(); }
  };
  desktop.onCheckUpdateRequested?.(checkUpdate);
  const update = document.getElementById("desktopUpdateBtn");
  const broadcast = document.getElementById("desktopBroadcastBtn");
  if (update && typeof desktop.checkForUpdates === "function") {
    update.hidden = false;
    update.disabled = false;
    update.setAttribute?.("aria-label", "업데이트 확인");
    update.setAttribute?.("title", "업데이트 확인");
    update.addEventListener("click", checkUpdate);
  }
  if (broadcast && typeof desktop.openBroadcast === "function") {
    broadcast.hidden = false;
    broadcast.disabled = false;
    broadcast.setAttribute?.("aria-label", "유튜브 송출");
    broadcast.setAttribute?.("title", "유튜브 송출");
    broadcast.addEventListener("click", async () => {
      try {
        if ((await desktop.openBroadcast())?.ok) return;
      } catch {}
      showToast("방송 창을 열지 못했습니다.", "error");
    });
  }
  desktop.getUpdateState?.().then(result => { if (result?.ok) void handleState(result.state); }).catch(() => {});
}
