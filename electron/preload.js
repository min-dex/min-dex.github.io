const { contextBridge, ipcRenderer, webUtils } = require("electron");

// Match the native allowlist before an independently updated UI uses Pages.
const syncOrigin='';
contextBridge.exposeInMainWorld("mindexElectron", {
  isDesktop: true,
  syncOrigin,
  edgeRequest: input => ipcRenderer.invoke('mindex:edge-request',input),
  bgm: (action,value) => ipcRenderer.invoke('mindex:bgm',action,value),
  onBgmState: callback => { ipcRenderer.on('mindex:bgm-state',(_,status)=>callback(status)); },
  getUiContent: () => ipcRenderer.invoke('mindex:ui-content'),
  uiReady: () => ipcRenderer.send('mindex:ui-ready'),
  platform: process.platform,
  listOfflineWorship: () => ipcRenderer.invoke("mindex:offline-worship-list"),
  openOfflineWorship: id => ipcRenderer.invoke("mindex:offline-worship-open", id),
  prepareOfflineWorship: snapshot => ipcRenderer.invoke("mindex:offline-worship-prepare", snapshot),
  getBuildInfo: () => ipcRenderer.invoke("mindex:get-build-info"),
  scripturePackCatalog: () => ipcRenderer.invoke("mindex:scripture-pack-catalog"),
  scripturePackChapter: (id, book, chapter) => ipcRenderer.invoke("mindex:scripture-pack-chapter", id, book, chapter),
  scripturePackSearch: (id, query, page, size) => ipcRenderer.invoke("mindex:scripture-pack-search", id, query, page, size),
  openPresenterOutput: (payload) => ipcRenderer.invoke("mindex:open-presenter", payload),
  presenterFrameReady: () => ipcRenderer.invoke('mindex:presenter-frame-ready'),
  onDisplaysChanged: callback => {
    const handler = () => callback();
    ipcRenderer.on('mindex:displays-changed', handler);
    return () => ipcRenderer.removeListener('mindex:displays-changed', handler);
  },
  onPresenterLost: callback => {
    const handler = (_, session) => callback(session);
    ipcRenderer.on('mindex:presenter-lost', handler);
    return () => ipcRenderer.removeListener('mindex:presenter-lost', handler);
  },
  onPresenterStartFailed: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('mindex:presenter-start-failed', handler);
    return () => ipcRenderer.removeListener('mindex:presenter-start-failed', handler);
  },
  closePresenterOutput: () => ipcRenderer.invoke("mindex:close-presenter"),
  fullscreenPresenterOutput: () => ipcRenderer.invoke("mindex:fullscreen-presenter"),
  getPresenterDisplays: () => ipcRenderer.invoke("mindex:get-presenter-displays"),
  setPresenterAlwaysOnTop: (payload) => ipcRenderer.invoke("mindex:set-presenter-always-on-top", payload),
  checkForUpdates: () => ipcRenderer.invoke("mindex:check-for-updates"),
  openBroadcast: () => ipcRenderer.invoke("mindex:open-broadcast"),
  downloadUpdate: () => ipcRenderer.invoke("mindex:download-update"),
  installUpdate: () => ipcRenderer.invoke("mindex:install-update"),
  importKeynoteDeck: (payload) => ipcRenderer.invoke("mindex:import-keynote-deck", payload),
  keynoteBridgeRequest: (payload) => ipcRenderer.invoke('mindex:keynote-bridge-request',payload),
  prepareVideoUpload: file => {
    const source = webUtils.getPathForFile(file);
    return source ? ipcRenderer.invoke('mindex:prepare-video-upload', source, file.size, file.lastModified) : null;
  },
  filePathForFile: (file) => webUtils.getPathForFile(file),
  getUpdateState: () => ipcRenderer.invoke("mindex:get-update-state"),
  onUpdateState: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on("mindex:update-state", handler);
    return () => ipcRenderer.removeListener("mindex:update-state", handler);
  },
  onCheckUpdateRequested: (callback) => {
    const handler = () => callback();
    ipcRenderer.on("mindex:check-update-requested", handler);
    return () => ipcRenderer.removeListener("mindex:check-update-requested", handler);
  },
});
