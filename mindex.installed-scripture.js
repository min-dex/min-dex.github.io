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

globalThis.MindexInstalledScripture = { get: installedScripturePack, load: loadInstalledScripturePacks };
