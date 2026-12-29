const { app, BrowserWindow, ipcMain, screen, Menu, session, dialog } = require("electron");
const path = require("node:path");
const testIsolation = require("./test-isolation").configureTestIsolation({ app, session }, require("../package.json"));
globalThis.__mindexTestIsolation = testIsolation;
const { createUpdateController } = require("./updater");
const { importKeynoteDeck } = require("./keynote-importer");
const { URL, pathToFileURL } = require('node:url');
const { mediaPackRedirect, readMediaManifest } = require("./shared-media-pack");
const { createOfflineWorship } = require("./offline-worship");
const offlineWorship = createOfflineWorship(path.join(app.getPath("userData"), "offline-worship"), app.getAppPath());
const { createScripturePackReader } = require("./scripture-packs");
const scripturePacks = createScripturePackReader([
  path.join(app.getPath("userData"), "mindex-packs", "scripture"),
  path.join(process.resourcesPath, "scripture-packs"),
]);
const keynoteBridge = require('./keynote-bridge').createKeynoteBridge({isController:event=>isControllerRequest(event)
  && event.senderFrame.url.split(/[?#]/)[0]===pathToFileURL(indexPath()).href});

const closeBgm = require('./bgm/channel.cjs')({
  ipcMain, shell:require('electron').shell,
  allowed:event=>!testIsolation && isControllerRequest(event)
    && event.senderFrame.url.split(/[?#]/)[0]===pathToFileURL(indexPath()).href,
});
let mainWindow = null;
let presenterWindow = null;
let updateController = null;
function updateIdle() {
  return !(presenterWindow && !presenterWindow.isDestroyed()) && !require('./youtube-window').isActive();
}
function whenUpdateIdle(work) {
  const run = () => {
    if (!updatesEnabled()) return;
    if (updateIdle()) work();
    else setTimeout(run, 15000).unref?.();
  };
  run();
}
let uiPack, installerCleanupStarted = false;
ipcMain.handle('mindex:ui-content', event => {
  if (!uiPack?.contents || ![mainWindow,presenterWindow].some(w=>w && !w.isDestroyed() &&
    w.webContents===event.sender && w.webContents.mainFrame===event.senderFrame) ||
    event.senderFrame.url.split(/[?#]/)[0]!==pathToFileURL(indexPath()).href) return null;
  return {contents:uiPack.contents,version:uiPack.build.buildVersion};
});
ipcMain.on('mindex:ui-ready', event => {
  if (isControllerRequest(event) && event.senderFrame.url.split(/[?#]/)[0]===pathToFileURL(indexPath()).href) {
    if (!installerCleanupStarted && app.isPackaged && !testIsolation && updatesEnabled()) {
      installerCleanupStarted = true;
      whenUpdateIdle(() => require('./internal-installer').pruneInstallers(app.getPath('temp'), app.getVersion(),
        process.platform, process.arch, updateIdle).catch(() => {}));
    }
    try { uiPack?.confirm(); } catch { console.warn('UI commit deferred'); }
  }
});
let mainWindowEnsureTimer = null;
const closeGuard = require("./output-close-guard")({
  app, dialog,
  getWindow: () => mainWindow,
  isActive: () => Boolean(presenterWindow && !presenterWindow.isDestroyed()) || require("./youtube-window").isActive(),
});

function updatesEnabled() {
  const pkg = require("../package.json");
  let build;
  try { build = require("../mindex-build.json"); } catch { return false; }
  return ["release", "internal"].includes(build.channel) && !testIsolation && app.isPackaged && pkg.mindexTestBuild !== true && pkg.mindexLocalMediaPackBuild !== true
    && process.env.MINDEX_DISABLE_UPDATES !== "1";
}

function appRoot() {
  return app.getAppPath();
}

function indexPath() {
  return path.join(appRoot(), "index.html");
}

function isMainWindowReloadShortcut(input = {}) {
  if (input.type !== "keyDown") return false;
  const key = String(input.key || "").toLowerCase();
  if (process.platform === "darwin") return input.meta && key === "r";
  return key === "f5" || (input.control && key === "r");
}

function bindMainWindowReloadShortcut(window) {
  window.webContents.on("before-input-event", (event, input) => {
    if (!isMainWindowReloadShortcut(input)) return;
    event.preventDefault();
    if (input.shift) window.webContents.reloadIgnoringCache();
    else window.webContents.reload();
  });
}

function createMainWindow() {
  if (testIsolation && !testIsolation.networkBlocked) throw new Error("Test isolation is not ready");
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.focus();
    return mainWindow;
  }
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1120,
    minHeight: 720,
    title: "Mindex",
    backgroundColor: "#11130f",
    show: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const controller = mainWindow;
  controller.webContents.on('did-start-navigation', (_event,_url,inPlace,main)=>{if(main&&!inPlace)closeBgm()});
  controller.webContents.on('render-process-gone',closeBgm);
  controller.once('closed',closeBgm);
  let lastRecovery = -Infinity;
  controller.webContents.on('render-process-gone', (_, details) => {
    if (controller !== mainWindow || controller.isDestroyed() || details.reason === 'clean-exit') return;
    // Keep the session storage and the independent output alive. Bound crash loops.
    const now = Date.now();
    if (now - lastRecovery < 30000) return;
    lastRecovery = now;
    controller.webContents.reload();
  });
  closeGuard.bind(mainWindow);
  bindMainWindowReloadShortcut(mainWindow);
  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.webContents.once("did-finish-load", () => {
    if (!mainWindow?.isVisible()) mainWindow.show();

  });
  mainWindow.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL) => {
    console.error("Mindex main window failed to load", { errorCode, errorDescription, validatedURL });
    if (!mainWindow?.isVisible()) mainWindow.show();
  });
  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) mainWindow.show();
  }, 1500);
  mainWindow.on("closed", () => {
    mainWindow = null;
    if (presenterWindow && !presenterWindow.isDestroyed()) presenterWindow.close();
  });

  mainWindow.loadFile(indexPath());
  return mainWindow;
}

function ensureMainWindowVisible() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (!mainWindow.isVisible()) mainWindow.show();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
}

function displayForPresenter(targetRect = null) {
  const displays = screen.getAllDisplays();
  if (targetRect) {
    const targetX = Number(targetRect.left) || 0;
    const targetY = Number(targetRect.top) || 0;
    const matched = displays.find((display) => {
      const bounds = display.bounds;
      return targetX >= bounds.x
        && targetX < bounds.x + bounds.width
        && targetY >= bounds.y
        && targetY < bounds.y + bounds.height;
    });
    if (matched) return matched;
  }
  return displays.find((display) => !display.internal) || displays.find((display) => display.id !== screen.getPrimaryDisplay().id) || screen.getPrimaryDisplay();
}

function presenterDisplayPayload() {
  const primaryId = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((display, index) => {
    const bounds = display.bounds || {};
    const workArea = display.workArea || bounds;
    return {
      id: String(display.id),
      label: display.id === primaryId ? "기본 화면" : "출력 화면",
      isPrimary: display.id === primaryId,
      isCurrent: false,
      left: workArea.x ?? bounds.x ?? 0,
      top: workArea.y ?? bounds.y ?? 0,
      width: workArea.width ?? bounds.width ?? 1920,
      height: workArea.height ?? bounds.height ?? 1080,
      index,
    };
  });
}

function applyPresenterAlwaysOnTop(enabled) {
  if (!presenterWindow || presenterWindow.isDestroyed()) return false;
  presenterWindow.setAlwaysOnTop(Boolean(enabled), "screen-saver");
  return true;
}

function createPresenterWindow({ url, targetRect, alwaysOnTop = false } = {}) {
  const targetDisplay = displayForPresenter(targetRect);
  const { x, y, width, height } = targetDisplay.bounds;

  if (presenterWindow && !presenterWindow.isDestroyed()) {
    applyPresenterAlwaysOnTop(alwaysOnTop);
    if (targetRect) {
      presenterWindow.setBounds({
        x: Math.round(targetRect.left ?? x),
        y: Math.round(targetRect.top ?? y),
        width: Math.round(targetRect.width ?? width),
        height: Math.round(targetRect.height ?? height),
      });
    }
    presenterWindow.focus();
    return;
  }

  presenterWindow = new BrowserWindow({
    x,
    y,
    width,
    height,
    frame: false,
    show: false,
    alwaysOnTop: Boolean(alwaysOnTop),
    backgroundColor: "#000000",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });

  const output = presenterWindow;
  // Electron's ready-to-show precedes the first worship payload/media decode.
  // Keep the window hidden until that frame has actually been committed.
  output._mindexFirstFrame = false;
  const startupTimeout = setTimeout(() => {
    if (presenterWindow !== output || output.isDestroyed() || output._mindexFirstFrame) return;
    output.close();
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('mindex:presenter-start-failed');
  }, 30000);
  const session = new URL(url || '', 'file:///').searchParams.get('outputSession');
  const active = () => output === presenterWindow && !output.isDestroyed();
  let leavingFullscreen = false, returnedDisplay = null;
  const afterExit = () => {
    leavingFullscreen = false;
    if (returnedDisplay) added(null, returnedDisplay);
  };
  const removed = (_, display) => {
    if (!active() || display.id !== targetDisplay.id || targetDisplay.internal) return;
    output._mindexMissing = true;
    returnedDisplay = null;
    if (process.platform === 'darwin' && output.isFullScreen() && !leavingFullscreen) {
      leavingFullscreen = true;
      output.once('leave-full-screen', afterExit);
    }
    output.setFullScreen(false);
    output.hide();
  };
  const added = (_, display) => {
    if (!active() || !output._mindexMissing || display.id !== targetDisplay.id) return;
    if (leavingFullscreen && output.isFullScreen()) { returnedDisplay = display; return; }
    returnedDisplay = null;
    output._mindexMissing = false;
    output.setBounds(display.bounds);
    if (output._mindexFirstFrame) {
      output.setFullScreen(true);
      output.showInactive();
    }
  };
  screen.on('display-removed', removed);
  screen.on('display-added', added);
  output.webContents.once('render-process-gone', () => { if (active()) output.destroy(); });
  output.once("closed", () => {
    clearTimeout(startupTimeout);
    output.removeListener('leave-full-screen', afterExit);
    screen.removeListener('display-removed', removed);
    screen.removeListener('display-added', added);
    if (output !== presenterWindow) return;
    if (session && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('mindex:presenter-lost', session);
    presenterWindow = null;
    updateController?.publish();
  });

  if (url) {
    presenterWindow.loadURL(url);
  } else {
    presenterWindow.loadFile(indexPath(), { query: { output: "presenter", fullscreen: "1" } });
  }
}

function configureAutoUpdater() {
  if (updateController || !updatesEnabled()) return updateController;
  try {
    const build = require('../mindex-build.json');
    if (build.channel === 'internal') {
      const { createInstallerDownloader, reusableInstaller, verifyInstaller, markInstaller, discardInstaller } = require('./internal-installer');
      const presenterOpen = () => !updateIdle();
      const temp = app.getPath('temp');
      updateController = require('./internal-updater').createInternalUpdateController({
        version: uiPack?.build.productVersion || app.getVersion(), platform: process.platform, arch: process.arch, rendererTree: uiPack?.build.rendererTree || build.rendererTree, uiPack,
        enabled: updatesEnabled,
        presenterOpen,
        baseVersion: app.getVersion(),
        notify: state => { if(mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('mindex:update-state',state); },
        reuseInstaller: asset => reusableInstaller(temp, asset, () => updatesEnabled() && !presenterOpen()),
        downloadInstaller: require('./installer-delta').withDelta(
          createInstallerDownloader(session.fromPartition('mindex-installer'), temp),
          process.resourcesPath, temp, () => updatesEnabled() && !presenterOpen()),
        verifyInstaller, markInstaller, discardInstaller,
        openInstaller: file => require('electron').shell.openPath(file),
      });
      return updateController;
    }
    const { autoUpdater } = require("electron-updater");
    updateController = createUpdateController({
      updater: autoUpdater,
      enabled: updatesEnabled,
      presenterOpen: () => Boolean(presenterWindow && !presenterWindow.isDestroyed()) || require('./youtube-window').isActive(),
      notify: (state) => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("mindex:update-state", state);
      },
    });
  } catch {
    console.warn("Mindex updater unavailable");
  }
  return updateController;
}

function bindApplicationMenu() {
  const menu = Menu.getApplicationMenu() || Menu.buildFromTemplate([
    ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
    { role: "fileMenu" }, { role: "editMenu" }, { role: "viewMenu" }, { role: "windowMenu" },
  ]);
  Menu.setApplicationMenu(menu);
}

function isControllerRequest(event) {
  return Boolean(mainWindow && !mainWindow.isDestroyed()
    && event.sender === mainWindow.webContents
    && event.senderFrame === mainWindow.webContents.mainFrame);
}

ipcMain.handle('mindex:prepare-video-upload', (event, source, size, mtime) => {
  if (!isControllerRequest(event) || event.senderFrame.url.split(/[?#]/)[0] !== pathToFileURL(indexPath()).href) return null;
  const ffmpeg = path.join(process.resourcesPath, 'broadcast-engine', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
  return require('./upload-video').uploadCopy(ffmpeg, source, size, mtime);
});

function scripturePackRequest(event, action, ...args) {
  if (!isControllerRequest(event) || event.senderFrame.url.split(/[?#]/)[0] !== pathToFileURL(indexPath()).href) return null;
  return scripturePacks[action](...args);
}

ipcMain.handle("mindex:scripture-pack-catalog", event => scripturePackRequest(event, "catalog"));
ipcMain.handle("mindex:scripture-pack-chapter", (event, ...args) => scripturePackRequest(event, "chapter", ...args));
ipcMain.handle("mindex:scripture-pack-search", (event, ...args) => scripturePackRequest(event, "search", ...args));
for (const action of ["list", "open", "prepare"]) {
  ipcMain.handle(`mindex:offline-worship-${action}`, (event, data) => {
    if (!isControllerRequest(event) || event.senderFrame.url.split(/[?#]/)[0] !== pathToFileURL(indexPath()).href
      || (testIsolation && action === "prepare")) return null;
    return offlineWorship[action](data);
  });
}


function updateRequest(event, action) {
  if (!isControllerRequest(event)) return { ok: false, reason: "untrusted-window" };
  const controller = configureAutoUpdater();
  if (!controller) return { ok: false, reason: "updates-unavailable" };
  return action === "state" ? { ok: true, state: controller.snapshot() } : controller[action]();
}

ipcMain.handle("mindex:open-presenter", (event, payload = {}) => {
  if (!isControllerRequest(event)) return { ok: false, reason: "untrusted-window" };
  if (testIsolation) return { ok: false, reason: "isolated-test" };
  createPresenterWindow(payload);
  return { ok: true };
});

ipcMain.handle('mindex:presenter-frame-ready', event => {
  const output = presenterWindow;
  if (!output || output.isDestroyed() || event.sender !== output.webContents
    || event.senderFrame !== output.webContents.mainFrame) return {ok:false,reason:'untrusted-window'};
  if (!output._mindexFirstFrame) {
    output._mindexFirstFrame = true;
    if (output._mindexMissing) return {ok:true};
    output.setFullScreen(true);
    output.show();
    output.focus();
  }
  return {ok:true};
});

ipcMain.handle("mindex:close-presenter", event => {
  if (!isControllerRequest(event)) return { ok: false, reason: "untrusted-window" };
  if (presenterWindow && !presenterWindow.isDestroyed()) presenterWindow.close();
  // Keep the live-window guard until Electron confirms the window is closed.
  return { ok: true };
});

ipcMain.handle("mindex:fullscreen-presenter", event => {
  if (!isControllerRequest(event)) return { ok: false, reason: "untrusted-window" };
  if (!presenterWindow || presenterWindow.isDestroyed() || presenterWindow._mindexMissing) return { ok: false, reason: "presenter-window-unavailable" };
  presenterWindow.setFullScreen(true);
  presenterWindow.focus();
  return { ok: true };
});

ipcMain.handle("mindex:get-presenter-displays", () => ({
  ok: true,
  displays: presenterDisplayPayload(),
}));

ipcMain.handle("mindex:set-presenter-always-on-top", (event, payload = {}) => {
  if (!isControllerRequest(event)) return { ok: false, reason: "untrusted-window" };
  return { ok: applyPresenterAlwaysOnTop(Boolean(payload.enabled)) };
});

ipcMain.handle("mindex:get-build-info", event => {
  if (!isControllerRequest(event)) return { ok: false, reason: "untrusted-window" };
  let build = null;
  try { build = JSON.parse(require("node:fs").readFileSync(path.join(appRoot(), "mindex-build.json"), "utf8")); } catch {}
  return { ok: true, installedVersion: app.getVersion(), testBuild: require("../package.json").mindexTestBuild === true, build: uiPack?.build || build };
});

ipcMain.handle("mindex:get-update-state", event => updateRequest(event, "state"));
ipcMain.handle("mindex:check-for-updates", event => updateRequest(event, "check"));
ipcMain.handle("mindex:open-broadcast", event => {
  if (!isControllerRequest(event)) return { ok: false, reason: "untrusted-window" };
  require("./youtube-window")(mainWindow);
  return { ok: true };
});
ipcMain.handle("mindex:download-update", event => updateRequest(event, "download"));
ipcMain.handle("mindex:install-update", event => updateRequest(event, "install"));

ipcMain.handle("mindex:import-keynote-deck", async (event, payload = {}) => {
  if (!isControllerRequest(event)) return { ok: false, reason: "untrusted-window" };
  const outputDir = payload.outputDir || path.join(app.getPath("userData"), "imported-decks");
  return importKeynoteDeck({
    ...payload,
    outputDir,
    repoRoot: payload.repoRoot || appRoot(),
  });
});

ipcMain.handle('mindex:keynote-bridge-request',async(event,payload)=>{
  if(process.platform!=='darwin')return {ok:false,reason:'unsupported-platform'};
  try{return await keynoteBridge(event,payload);}
  catch{return {ok:false,reason:'helper-unavailable'};}
});

app.whenReady().then(() => {
  const refreshDisplays = () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('mindex:displays-changed');
  };
  screen.on('display-added', refreshDisplays);
  screen.on('display-removed', refreshDisplays);
  if (updatesEnabled() && require('../mindex-build.json').channel==='internal'
      && require('./ui-pack').supportsUiPack(process.platform, process.arch)) {
    if (!app.requestSingleInstanceLock()) { app.quit(); return; }
    app.on('second-instance', () => ensureMainWindowVisible());
    try {
      uiPack=require('./ui-pack').createUiPack(path.join(app.getPath('userData'),'verified-ui-v1'),
        require('../mindex-build.json'),require('electron').safeStorage);
    } catch { console.warn('Using bundled UI'); }
  }
  const installedMedia = path.join(app.getPath("userData"), "mindex-packs", "media");
  const bundledMedia = path.join(process.resourcesPath, "shared-media-pack");
  const redirectPackMedia = mediaPackRedirect(appRoot(), [installedMedia, bundledMedia]);
  const redirectMedia = url => offlineWorship.redirect(url) || redirectPackMedia(url);
  const target = session.defaultSession;
  if (!testIsolation) require('./edge-transport').install({
    ipcMain,session:target,windows:()=>[mainWindow,presenterWindow],index:()=>pathToFileURL(indexPath()).href
  });
  if (testIsolation) {
    testIsolation.redirectLocalMedia = redirectMedia;
  } else {
    target.webRequest.onBeforeRequest({ urls: ["file:///*"] }, ({ url }, done) => {
      const redirectURL = redirectMedia(url);
      done(redirectURL ? { redirectURL } : {});
    });
  }
  createMainWindow();
  bindApplicationMenu();
  if (app.isPackaged && !testIsolation) {
    try {
      const seed = readMediaManifest(bundledMedia);
      let installed;
      try { installed = readMediaManifest(installedMedia); } catch {}
      if (!installed || seed.version > installed.version) {
        const { Worker } = require("node:worker_threads");
        const worker = new Worker(path.join(__dirname, "shared-media-update.js"), {
          workerData: { source: bundledMedia, destination: installedMedia },
        });
        worker.on("error", () => console.warn("Could not save the bundled media pack; using the installer copy."));
        worker.unref();
      }
    } catch {
      // The release may use a previously installed pack without a bundled seed.
    }
  }
  let attempts = 0;
  mainWindowEnsureTimer = setInterval(() => {
    attempts += 1;
    ensureMainWindowVisible();
    if (attempts >= 10 || mainWindow?.isVisible()) {
      clearInterval(mainWindowEnsureTimer);
      mainWindowEnsureTimer = null;
    }
  }, 500);
  setTimeout(() => whenUpdateIdle(() => configureAutoUpdater()?.check()), 2500);

  app.on("activate", () => {
    ensureMainWindowVisible();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
