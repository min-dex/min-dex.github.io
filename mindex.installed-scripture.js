// Native packs are independent editions. A local pack never replaces a DB edition by name.
const installedScripturePacks = new Map();
let installedScriptureCatalogPromise;

function installedScripturePack(translationId = state.selectedBibleTranslationId) {
  return installedScripturePacks.get(translationId);
}

function loadInstalledScripturePacks() {
  if (!window.mindexElectron?.scripturePackCatalog) return Promise.resolve([]);
  if (!installedScriptureCatalogPromise) {
    installedScriptureCatalogPromise = window.mindexElectron.scripturePackCatalog().then((catalog) => {
      for (const { translation, books } of catalog || []) {
        const edition = normalizeServerBibleTranslation(translation);
        installedScripturePacks.set(edition.id, { edition, books: books.map(normalizeServerScriptureBook) });
      }
      const editions = [...installedScripturePacks.values()].map(pack => pack.edition);
      if (!editions.length) return editions;
      state.bibleTranslations = [...state.bibleTranslations.filter(edition => !installedScripturePacks.has(edition.id)), ...editions].sort(sortBibleTranslations);
      return editions;
    }).catch(() => []);
  }
  return installedScriptureCatalogPromise.then(editions => {
    if (editions.length && (!state.client || navigator.onLine === false)
      && !installedScripturePacks.has(state.selectedBibleTranslationId)) state.selectedBibleTranslationId = editions[0].id;
    return editions;
  });
}

async function initializeInstalledScriptureStorage(legacyProject) {
  try {
    await window.MINDEX_SERVER_STORAGE.initialize(state.client, state.config.url, {
      legacyProject, prepare: prepareLegacyServerValue,
    });
  } catch (error) {
    const installed = await loadInstalledScripturePacks();
    if (!installed.length) throw error;
    state.client = null;
    state.connectionError = "서버 연결이 끊겼습니다. 설치된 성경은 읽을 수 있습니다.";
  }
}

function hasInstalledScriptureBridge() {
  return typeof window.mindexElectron?.scripturePackCatalog === "function";
}

async function restoreInstalledScriptureReader() {
  if (state.module !== "scripture" || !hasInstalledScriptureBridge()) return;
  await loadInstalledScripturePacks();
  if (state.client && navigator.onLine !== false && !state.bibleTranslations.some(edition => !edition.metadata?.local_pack)) {
    void loadBibleTranslations({ silent: true });
  }
}

function loadInstalledScriptureOnEntry(moduleName) {
  if (moduleName === "scripture" && hasInstalledScriptureBridge() && !state.bibleTranslations.length) {
    void loadBibleTranslations({ silent: true });
  }
}

function fetchInstalledScriptureReference(reference, requestedTranslation) {
  const translation = requestedTranslation ? installedScripturePack(requestedTranslation.id || "") : installedScripturePack();
  if (!translation) return null;
  if (!reference?.book?.code) return Promise.resolve([]);
  return window.mindexElectron.scripturePackChapter(translation.edition.id, reference.book.code, reference.chapter).then(rows => {
    cacheServiceScriptureVerses(reference, rows, translation.edition);
    return getCachedServiceScriptureVerses(reference, translation.edition);
  });
}

function useOfflineInstalledScripture(installed) {
  if (!installed.length || (state.client && navigator.onLine !== false)) return false;
  if (state.module === "scripture") render();
  if (state.selectedBookCode) void loadBibleBookVerses({ silent: true });
  return true;
}

globalThis.MindexInstalledScripture = {
  get: installedScripturePack, load: loadInstalledScripturePacks,
  useOffline: useOfflineInstalledScripture, initializeStorage: initializeInstalledScriptureStorage,
  restoreReader: restoreInstalledScriptureReader, loadOnEntry: loadInstalledScriptureOnEntry,
  fetchReference: fetchInstalledScriptureReference,
  search: (id, query, page) => window.mindexElectron.scripturePackSearch(id, query, page, BIBLE_TEXT_SEARCH_PAGE_SIZE),
};
