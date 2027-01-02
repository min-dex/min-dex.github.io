// Pure worship-domain rules shared by service loading, editing, and presenter preparation.
const WORSHIP_LITURGICAL_DEFAULTS = {
  children: { opening: '꿈꾸는 어린이부 여러분,\n예배를 통해 하나님의 말씀에 청종하고,\n우리를 구원하신 하나님의 말씀으로\n사회를 새롭게 만들어가기를 소망하며\n하나님을 예배합니다.' },
};

function worshipOpeningBodyText(typeId = '') {
  return WORSHIP_LITURGICAL_DEFAULTS[WORSHIP_SERVICE_TYPE_ALIASES[typeId] || typeId]?.opening || '';
}

function worshipAnnouncementDefaultAssignee(service = {}) {
  const rawType = service.type_id || service.service_type_id;
  const type = WORSHIP_SERVICE_TYPE_ALIASES[rawType] || rawType;
  if (type === "children") return "인도자";
  if (type === "youth") return "허호범 선생님";
  const date = String(service.date || service.service_date || "");
  if (type !== "young-adult" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return "";
  const plan = typeof worshipPlanFor === "function" ? worshipPlanFor(type, service) : null;
  const person = plan?.slots?.find(slot => slot.section === "announcements" && slot.label === "광고")?.person;
  if (person?.trim()) return person.trim();
  return date < "2026-12-06" ? "박지훈 서기" : "인도자";
}

function worshipOpeningText(item, memo, displayText, canonical) {
  const explicit = Array.isArray(memo.slides) ? memo.slides.join('\n\n').trim() : '';
  if (explicit) return explicit;
  if (memo.elementType === 'body' && item._worshipElementTemplateModified && Array.isArray(memo.slides)) return '';
  const text = String(item.raw_title || displayText || '').trim();
  return !text || ['예배의부름', '인도자', '다같이', '다함께'].includes(text.replace(/\s+/g, '')) ? canonical : text;
}

function normalizeLegacyWorshipRoleItem(item = {}) {
  const key = String(item._worshipSectionKey || '').trim();
  const label = String(item.label || '').replace(/\s+/g, '');
  if (key === 'call') return { ...item, _worshipSectionKey: 'opening' };
  if (!['decision', 'response_prayer'].includes(key)) return item;
  const prayer = ['기도', '대표기도', '결단기도', '결단의기도'].includes(label);
  return { ...item, _worshipSectionKey: 'response_song',
    ...(['기도', '결단기도'].includes(String(item._worshipSectionTitle || '').replace(/\s+/g, '')) ? { _worshipSectionTitle: '결단' } : {}),
    ...(prayer ? { label: '결단기도', _worshipSlotKey: 'response.prayer' } : {}),
  };
}

function normalizeLegacyWorshipRoleItems(items = []) {
  const normalized = items.map(normalizeLegacyWorshipRoleItem);
  return normalized.some((item, index) => item !== items[index]) ? normalized : items;
}

// Only the old calendar-created seed qualifies; arbitrary edited/deleted orders do not.
function worshipDefaultOrderSeedEligible(aggregate = {}) {
  const { service = {}, sections = [], elements = [] } = aggregate;
  if ((WORSHIP_SERVICE_TYPE_ALIASES[service.service_type_id] || service.service_type_id) !== 'children'
    || service.source_ref?.created_from !== 'mindex_template' || sections.length !== 2 || elements.length !== 2) return false;
  return ['offering', 'announcements'].every(key => {
    const section = sections.find(row => row.section_key === key);
    const members = elements.filter(row => row.section_id === section?.id);
    const element = members[0];
    return section && members.length === 1 && element.source_ref?.label === (key === 'offering' ? '봉헌기도' : '광고')
      && ![element.config, element.content_state].some(value => value?.templateSuppressed || value?.hiddenInPresentation);
  });
}

function completeWorshipDefaultOrderSeed(aggregate, scaffold) {
  if (!worshipDefaultOrderSeedEligible(aggregate)) throw Error('기본 순서 보충 대상인지 다시 확인해 주세요.');
  const sectionIds = new Map();
  const sections = scaffold.sections.map(section => {
    const previous = aggregate.sections.find(row => row.section_key === section.section_key);
    sectionIds.set(section.id, previous?.id || section.id);
    return previous ? { ...previous, sort_order: section.sort_order } : { ...section };
  });
  const elements = scaffold.elements.map(element => {
    const section = scaffold.sections.find(row => row.id === element.section_id);
    const previousSection = aggregate.sections.find(row => row.section_key === section.section_key);
    const previous = aggregate.elements.find(row => row.section_id === previousSection?.id && row.source_ref?.label === element.source_ref?.label);
    return previous ? { ...previous, sort_order: element.sort_order } : { ...element, section_id: sectionIds.get(element.section_id) };
  });
  return { sections, elements };
}
// Keep these functions global for the current classic-script runtime; callers in app.js keep
// their existing names while the model is extracted incrementally.
const WORSHIP_SERVICE_TYPE_ALIASES = {
  sun_1st: "sunday-first",
  sun_2nd: "sunday-second",
  sun_3rd: "sunday-main",
  sun_4th: "sunday-afternoon",
  sunday_4th: "sunday-afternoon",
  "sunday-fourth": "sunday-afternoon",
  sunday_fourth: "sunday-afternoon",
  sunday_afternoon: "sunday-afternoon",
  "주일예배": "sunday-main",
  "주일예배 [1부]": "sunday-first",
  "주일예배 (1부)": "sunday-first",
  "주일예배 [2부]": "sunday-second",
  "주일예배 (2부)": "sunday-second",
  "주일예배 [3부]": "sunday-main",
  "주일예배 (3부)": "sunday-main",
  "주일오후예배": "sunday-afternoon",
  "주일예배 [4부]": "sunday-afternoon",
  "주일예배 (4부)": "sunday-afternoon",
  wed: "wednesday",
  "수요예배": "wednesday",
  fri: "friday",
  "금요기도회": "friday",
  "월삭예배": "monthly",
  young_adult: "young-adult",
  "어린이부 예배": "children",
  nursery: "nursery",
  kindergarten: "nursery",
  preschool: "nursery",
  "유치부": "nursery",
  "유치부 예배": "nursery",
  "청소년부 예배": "youth",
  "청년부 예배": "young-adult",
  holy_week_dawn: "holy-week-dawn",
  "특별새벽기도회": "holy-week-dawn",
  "특별예배": "special",
};

const WORSHIP_SLOT_KEYS = new Set([
  "ready.waiting",
  "prayer.silent",
  "faith.creed",
  "confession.prayer",
  "confession.assurance",
  "praise.welcome",
  "praise.main",
  "praise.entrance",
  "prayer.representative",
  "word.reading",
  "word.body",
  "hymn.main",
  "special.song",
  "sermon.title",
  "sermon.scripture",
  "sermon.citation",
  "sermon.media",
  "sermon.live_scripture",
  "response.song",
  "response.prayer",
  "prayer.corporate.song",
  "prayer.meeting.free",
  "offering.praise",
  "offering.special",
  "offering.media",
  "offering.prayer",
  "announcements.main",
  "announcements.department",
  "announcements.media",
  "announcements.new_family",
  "new_family.welcome",
  "sending.doxology",
  "sending.benediction",
  "sending.lords_prayer",
  "closing.visual",
  "closing.hymn",
  "community.confession",
  "fellowship.person",
]);

function normalizeWorshipSlotKey(value = "") {
  const text = String(value || "").trim();
  if (!text) return "";
  if (/^custom\.[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(text)) return text;
  if (/^praise\.song\.[1-9]\d*$/.test(text)) return text;
  if (text === "sermon.citation") return text;
  if (/^prayer\.corporate\.[1-9]\d*$/.test(text)) return text;
  if (/^prayer\.meeting\.song\.[1-9]\d*$/.test(text)) return text;
  return WORSHIP_SLOT_KEYS.has(text) ? text : "";
}

function explicitWorshipSlotKey(...sources) {
  for (const source of sources) {
    if (!source || typeof source !== "object") continue;
    const slotKey = normalizeWorshipSlotKey(source.slotKey || source.slot_key);
    if (slotKey) return slotKey;
  }
  // Runtime metadata is a fallback; it cannot outrank an explicit value in
  // another source or reinterpret an invalid explicit value on its own row.
  for (const source of sources) {
    if (!source || typeof source !== "object" || source.slotKey || source.slot_key) continue;
    const slotKey = normalizeWorshipSlotKey(source._worshipSlotKey);
    if (slotKey) return slotKey;
  }
  return "";
}

// Media payload normalization shared by editing, persistence, and presentation.
const SERVICE_ASSET_KIND_ALIASES = {
  ppt: "file",
  pptx: "file",
  powerpoint: "file",
  key: "file",
  keynote: "file",
  importeddeck: "imported_deck",
  imported_deck: "imported_deck",
  keynote_deck: "imported_deck",
  ppt_deck: "imported_deck",
  syncedlyrics: "synced_lyrics",
  synced_lyrics: "synced_lyrics",
  timed_lyrics: "synced_lyrics",
  lyric_sync: "synced_lyrics",
  score: "score",
  music_score: "score",
  sheet_music: "score",
  "악보": "score",
  audio: "audio",
  youtube: "youtube",
  "오디오": "audio",
  "유튜브": "youtube",
};

const SERVICE_ASSET_KINDS = new Set(["", "file", "video", "pdf", "image", "score", "audio", "youtube", "synced_lyrics", "imported_deck"]);

// Translate only the former Mindex public bucket. Never rewrite a memo or its fingerprints as text.
function resolveWorshipMediaUrl(source) {
  if (typeof source !== "string") return source;
  if (source.startsWith("https://tdulobbnppmpiqqxbvqy.supabase.co/storage/v1/object/public/mindex-worship-media/")) {
    const url = new URL(source);
    url.hostname = "mindex-gateway.mindex-b69.workers.dev";
    return url.pathname.startsWith("/storage/v1/object/public/mindex-worship-media/") ? url.href : "";
  }
  return source;
}

function normalizeServiceAsset(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { kind: "", name: "", url: "" };
  const rawKind = String(value.kind || value.type || "").trim().toLowerCase();
  const kind = SERVICE_ASSET_KIND_ALIASES[rawKind] || rawKind;
  const manifest = value.manifest && typeof value.manifest === "object" && !Array.isArray(value.manifest) ? value.manifest : {};
  const slides = normalizeServiceAssetSlides(
    value.slides
    || value.images
    || value.urls
    || value.pages
    || value.files
    || value.items
    || manifest.slides
    || manifest.stages,
  );
  const audio = normalizeServiceAssetAudioPayload(value.audio || value.sound || value.music);
  const timing = normalizeServiceSyncTiming(value.timing || value.sync || value.timeline);
  const normalized = {
    kind: SERVICE_ASSET_KINDS.has(kind) ? kind : "",
    name: String(value.name || value.title || "").trim(),
    url: String(value.url || value.path || value.href || "").trim(),
    ...(slides.length ? { slides } : {}),
  };
  if (normalized.url && value.annualClosingUrl === normalized.url) normalized.annualClosingUrl = normalized.url;
  if (value.pptx?.url) normalized.pptx = { url: String(value.pptx.url).trim() };
  const original = value.original;
  if (original && ['key', 'pptx'].includes(original.format) && typeof original.url === 'string'
    && Number.isSafeInteger(original.size) && original.size > 0 && original.size <= 500 * 1024 * 1024
    && /^[a-f0-9]{64}$/.test(original.sha256 || '')) {
    normalized.original = { format: original.format, url: original.url.trim(), name: String(original.name || '').trim(),
      size: original.size, sha256: original.sha256 };
  }
  const keynote = value.keynoteHtml;
  if (normalized.original?.format === 'key' && ['apple-keynote-html-v1', 'apple-keynote-html-parts-v1'].includes(keynote?.format)
    && keynote.sourceSha256 === normalized.original.sha256 && /^[a-f0-9]{64}$/.test(keynote.sha256 || '')
    && Number.isSafeInteger(keynote.pages) && keynote.pages > 0 && keynote.pages <= 300
    && typeof keynote.url === 'string' && /^https?:\/\//.test(keynote.url)) {
    normalized.keynoteHtml = { format: keynote.format, url: keynote.url.trim(), sha256: keynote.sha256,
      sourceSha256: keynote.sourceSha256, pages: keynote.pages,
      ...(typeof keynote.poster === 'string' && keynote.poster.startsWith(keynote.url.slice(0, keynote.url.lastIndexOf('/') + 1)) && /\.(jpeg|jpg|png)$/.test(keynote.poster) ? { poster: keynote.poster } : {}) };
  }
  if (audio.url) normalized.audio = audio;
  if (timing.pages.length || timing.cross !== null || timing.duration) normalized.timing = timing;
  if (String(value.manifestUrl || value.manifest_url || manifest.url || "").trim()) {
    normalized.manifestUrl = String(value.manifestUrl || value.manifest_url || manifest.url || "").trim();
  }
  if (String(value.fingerprint || value.sourceFingerprint || value.source_fingerprint || manifest.fingerprint || "").trim()) {
    normalized.fingerprint = String(value.fingerprint || value.sourceFingerprint || value.source_fingerprint || manifest.fingerprint || "").trim();
  }
  for (const resource of [normalized, normalized.audio, normalized.original, normalized.pptx, normalized.keynoteHtml, ...slides]) {
    if (resource?.url) resource.url = resolveWorshipMediaUrl(resource.url);
  }
  if (normalized.keynoteHtml?.poster) normalized.keynoteHtml.poster = resolveWorshipMediaUrl(normalized.keynoteHtml.poster);
  if (normalized.manifestUrl) normalized.manifestUrl = resolveWorshipMediaUrl(normalized.manifestUrl);
  if (normalized.annualClosingUrl) normalized.annualClosingUrl = normalized.url;
  return normalized;
}

function normalizeServiceAssetAudioPayload(value) {
  if (!value) return { name: "", url: "" };
  if (typeof value === "string") return { name: "", url: String(value || "").trim() };
  if (!value || typeof value !== "object" || Array.isArray(value)) return { name: "", url: "" };
  return {
    name: String(value.name || value.title || value.label || "").trim(),
    url: String(value.url || value.path || value.href || value.src || "").trim(),
  };
}

function normalizeServiceSyncTiming(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { pages: [], cross: null, duration: null };
  const pages = (Array.isArray(value.pages) ? value.pages : [])
    .map((page, index) => {
      if (!page || typeof page !== "object") return null;
      const start = Number(page.start ?? page.time ?? page.at);
      if (!Number.isFinite(start) || start < 0) return null;
      return {
        page: Number(page.page || page.index || index + 1) || index + 1,
        start,
        lines: Array.isArray(page.lines) ? page.lines.map((line) => String(line || "").trim()).filter(Boolean) : [],
      };
    })
    .filter(Boolean)
    .sort((a, b) => (Number(a.page) || 0) - (Number(b.page) || 0));
  const cross = Number(value.cross);
  const duration = Number(value.duration);
  return {
    pages,
    cross: Number.isFinite(cross) && cross >= 0 ? cross : null,
    duration: Number.isFinite(duration) && duration > 0 ? duration : null,
  };
}

function normalizeServiceAudioAsset(value) {
  const asset = normalizeServiceAsset(value);
  if (!hasServiceAsset(asset)) return { kind: "", name: "", url: "" };
  return { ...asset, kind: "audio" };
}

function normalizeServiceAssetSlides(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((slide, index) => {
      if (typeof slide === "string") {
        const url = String(slide || "").trim();
        return url ? { url, name: "" } : null;
      }
      if (!slide || typeof slide !== "object") return null;
      const url = String(slide.url || slide.path || slide.href || slide.src || "").trim();
      if (!url) return null;
      return {
        url,
        name: String(slide.name || slide.title || slide.label || "").trim(),
        ...(slide.pptx ? { pptx: {
          page: Math.max(0, Math.floor(Number(slide.pptx.page) || 0)),
          clicks: Math.max(0, Math.floor(Number(slide.pptx.clicks) || 0)),
          ...(slide.pptx.mediaCount ? { mediaCount: Math.max(0, Math.floor(Number(slide.pptx.mediaCount) || 0)) } : {}),
          hidden: Boolean(slide.pptx.hidden),
        } } : {}),
        formLabel: String(slide.formLabel || slide.form_label || slide.scoreFormLabel || slide.score_form_label || slide.form || "").trim(),
        formKey: String(slide.formKey || slide.form_key || slide.scoreFormKey || slide.score_form_key || "").trim(),
        order: Number(slide.order || slide.sort || slide.index || index + 1) || index + 1,
      };
    })
    .filter(Boolean)
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
}

function hasServiceAsset(asset) {
  return Boolean(asset && (asset.kind || asset.name || asset.url || asset.slides?.length));
}

// A kind alone (e.g. a freshly added 자료 화면) marks the asset type, not content.
function hasServiceAssetContent(asset) {
  return Boolean(asset && (asset.name || asset.url || asset.slides?.length));
}

// Form preset normalization; applying defaults and editing state stay with the caller.
const LEGACY_PUBLIC_SPECIAL_HYMN_FORM_PRESET_FORMS = ["1절", "2절", "간주", "마지막 절"];
const PREVIOUS_PUBLIC_SPECIAL_HYMN_FORM_PRESET_FORMS = ["1절", "후렴", "2절", "후렴", "간주", "마지막 절", "후렴"];
const PRE_TITLE_PUBLIC_SPECIAL_HYMN_FORM_PRESET_FORMS = ["V1", "C", "V2", "C", "Int", "VL", "C", "Coda"];
const PUBLIC_SPECIAL_HYMN_FORM_PRESET_FORMS = ["T", ...PRE_TITLE_PUBLIC_SPECIAL_HYMN_FORM_PRESET_FORMS];
const PUBLIC_SPECIAL_HYMN_FORM_PRESET_HINT = PUBLIC_SPECIAL_HYMN_FORM_PRESET_FORMS.join("-");

function normalizeServiceFormPreset(value, fallbackHint = "", fallbackStrength = "") {
  const source = parseObjectPayload(value);
  const sourceHint = source
    ? firstNonBlankString(source.hint, source.formHint, source.form_hint, source.label, fallbackHint)
    : fallbackHint;
  const forms = Array.isArray(value)
    ? normalizeServiceFormPresetForms(value)
    : typeof value === "string"
      ? normalizeServiceFormPresetForms(value)
      : source
        ? normalizeServiceFormPresetForms(source.forms || source.form || source.sequence || source.labels || source.items || sourceHint)
        : normalizeServiceFormPresetForms(fallbackHint);
  const hint = firstNonBlankString(
    source?.hint,
    source?.formHint,
    source?.form_hint,
    source?.label,
    fallbackHint,
    forms.join("-"),
  );
  const strength = firstNonBlankString(source?.strength, source?.defaultStrength, source?.default_strength, fallbackStrength);
  const preset = {};
  if (forms.length) preset.forms = forms;
  if (hint) preset.hint = normalizeServiceFormHint(hint);
  if (strength) preset.strength = strength;
  if (source?.omitUnlisted || source?.omit_unlisted) preset.omitUnlisted = true;
  if (source?.titleSequence || forms.includes("T")) preset.titleSequence = true;
  return Object.keys(preset).length ? preset : null;
}

function canonicalServiceFormToken(value = "") {
  // A trailing @ is an input alias, never a second sequence separator.
  const raw = String(value || "").normalize("NFKC").trim().replace(/\bpre\s*[-–—]\s*chorus\b/gi, "PC").replace(/\bp\s*[-–—]\s*c\b/gi, "PC").replace(
    /^(v|verse|c|chorus|pc|prechorus|pre-chorus|p-c|p\.c\.|b|bridge|coda|ending)\s*(\d*)\s*([a-z])\s*@$/i,
    "$1$2@$3",
  );
  const atVariant = raw.match(/^(v|verse|c|chorus|pc|prechorus|pre-chorus|p-c|p\.c\.|b|bridge|coda|ending)\s*(\d*)\s*@\s*([a-z])?$/i);
  if (atVariant) {
    const type = atVariant[1].toLowerCase();
    const prefix = /^(v|verse)$/.test(type) ? "V"
      : /^(c|chorus)$/.test(type) ? "C"
        : /^(b|bridge)$/.test(type) ? "B"
          : /^(coda|ending)$/.test(type) ? "Coda" : "PC";
    return `${prefix}${atVariant[2]}@${String(atVariant[3] || "").toUpperCase()}`;
  }
  const part = raw.match(/^(v|verse|c|chorus|pc|prechorus|pre-chorus|p-c|p\.c\.|b|bridge)\s*(\d*)\s*([a-z])?$/i);
  if (part) {
    const type = part[1].toLowerCase();
    const prefix = /^(v|verse)$/.test(type) ? "V"
      : /^(c|chorus)$/.test(type) ? "C"
        : /^(b|bridge)$/.test(type) ? "B" : "PC";
    return prefix + part[2] + String(part[3] || "").toUpperCase();
  }
  const instrumental = raw.match(/^(int|간주|interlude|instrumental)\s*([a-z]?)$/i);
  if (instrumental) return "Int" + instrumental[2].toUpperCase();
  if (/^(?:t|title)$/i.test(raw)) return "T";
  if (/^(?:l|lyrics)$/i.test(raw)) return "L";
  if (/^(vl|lv)$/i.test(raw)) return "VL";
  if (/^tags$/i.test(raw)) return "Tags";
  const ending = raw.match(/^(coda|ending)\s*(\d*)\s*([a-z]?)$/i);
  if (ending) return "Coda" + ending[2] + ending[3].toUpperCase();
  const tag = raw.match(/^tag\s*([a-z]?)$/i);
  if (tag) return "Tag" + tag[1].toUpperCase();
  const hymnVerse = raw.match(/^(\d+)\s*절$/u);
  if (hymnVerse) return "V" + hymnVerse[1];
  if (raw === "후렴") return "C";
  if (/^마지막\s*절$/u.test(raw)) return "VL";
  // Unknown user-authored labels are not discarded or guessed.
  return raw;
}

function normalizeServiceFormPresetForms(value) {
  const forms = Array.isArray(value)
    ? cleanList(value).map(canonicalServiceFormToken).filter(Boolean)
    : String(value || "").normalize("NFKC")
    .replace(/\bpre\s*[-–—]\s*chorus\b/gi, "PC")
    .replace(/\bp\s*[-–—]\s*c\b/gi, "PC")
    .split(/\s*(?:,|[-–—+>→])\s*/)
    .map(canonicalServiceFormToken)
    .filter(Boolean);
  return forms;
}

// Display only. BB can also mean Bridge part B in authored input.
function songFormDisplayText(hint = "") {
  const tokens = String(hint || "").split("-");
  return tokens.map((token, i) =>
    !i || (token === tokens[i - 1] && /^\p{L}$/u.test(token)) ? token : "-" + token
  ).join("");
}

function normalizeServiceFormHint(value = "") {
  return normalizeServiceFormPresetForms(value).join("-");
}

// Validate the canonical token, keeping invalid drafts intact for correction.
function serviceFormTokenHasInvalidGroup(raw) {
  if (raw === "VL" || raw === "Tags") return false;
  return /^(?:V|C|PC|B|Coda|Lyrics|L|후렴|Int|Tag)\s*\d*\s*@?\s*[C-Z]@?$/i.test(raw);
}

function songFormGroupProblem(value) {
  const token = normalizeServiceFormPresetForms(value?.forms || value?.hint || value)
    .find(serviceFormTokenHasInvalidGroup);
  return token ? `${token}의 송폼 구간은 A(상반) 또는 B(하반)만 입력할 수 있어요.` : "";
}

function serviceItemFormGroupProblem(item) {
  const memo = parseServiceItemMemo(item.memo);
  return songFormGroupProblem(memo.formHint) || songFormGroupProblem(memo.formPreset);
}

function praiseFormGroupProblem(song) {
  for (const source of [song, ...(song.versions || [])]) {
    const problem = songFormGroupProblem(source.metadata?.presenter_form);
    if (problem) return problem;
    for (const form of source.forms || []) {
      const invalid = songFormGroupProblem(form.label);
      if (invalid) return invalid;
    }
  }
  return "";
}

function serviceFormTokenHasInvalidNumber(raw = "") {
  const match = raw.match(/^(?:V|C|PC|B|Coda|Lyrics|L|후렴)(\d+)(?:@?[A-Z])?@?$/i);
  return Boolean(match && Number(match[1]) === 0);
}

function normalizeSongFormPresetLabel(value = "") {
  const raw = canonicalServiceFormToken(value);
  const compact = compactSearchValue(raw);
  if (serviceFormTokenHasInvalidNumber(raw) || serviceFormTokenHasInvalidGroup(raw)) return { key: `invalid:${compact}`, type: "invalid", invalid: true };
  if (raw === "T") return { key: "title", type: "title", number: 0 };
  if (raw === "L") return { key: "lyrics", type: "lyrics", number: 0 };
  if (/^(vl|마지막절|lastverse|last)$/i.test(compact)) return { key: "last-verse", type: "verse", number: 0, lastVerse: true };
  const atVariant = raw.match(/^(v|verse|c|chorus|후렴|pc|prechorus|pre-chorus|p-c|p\.c\.|b|bridge|coda|ending)\s*(\d*)\s*@\s*([a-z])?$/i);
  if (atVariant) {
    const token = atVariant[1].toLowerCase();
    const type = /^(v|verse)$/.test(token) ? "verse"
      : /^(c|chorus|후렴)$/.test(token) ? "chorus"
        : /^(b|bridge)$/.test(token) ? "bridge"
          : /^(coda|ending)$/.test(token) ? "coda" : "pre-chorus";
    const number = Number(atVariant[2]) || 0;
    const group = String(atVariant[3] || "").toLowerCase();
    const baseKey = number ? `${type}:${number}` : type;
    return { key: `${baseKey}:@${group ? `:${group}` : ""}`, type, number, variant: true, ...(group ? { group } : {}) };
  }
  const verse = raw.match(/^(?:v|verse)\s*(\d*)\s*([a-z])?$/i) || raw.match(/^(\d+)\s*절$/u);
  if (verse) {
    const number = Number(verse[1]) || 0;
    const group = String(verse[2] || "").toLowerCase();
    const baseKey = number ? `verse:${number}` : "verse";
    return { key: group ? `${baseKey}:${group}` : baseKey, type: "verse", number, ...(group ? { group } : {}) };
  }
  const chorus = raw.match(/^(?:c|chorus|후렴)\s*(\d*)\s*([a-z])?$/i);
  if (chorus) {
    const number = Number(chorus[1]) || 0;
    const group = String(chorus[2] || "").toLowerCase();
    const baseKey = number ? `chorus:${number}` : "chorus";
    return { key: group ? `${baseKey}:${group}` : baseKey, type: "chorus", number, ...(group ? { group } : {}) };
  }
  const bridge = raw.match(/^(?:b|bridge)\s*(\d*)\s*([a-z])?$/i);
  if (bridge) {
    const number = Number(bridge[1]) || 0;
    const group = String(bridge[2] || "").toLowerCase();
    const baseKey = number ? `bridge:${number}` : "bridge";
    return { key: group ? `${baseKey}:${group}` : baseKey, type: "bridge", number, ...(group ? { group } : {}) };
  }
  const preChorus = raw.match(/^(?:pc|prechorus|pre-chorus|p-c|p\.c\.)\s*(\d*)\s*([a-z])?$/i);
  if (preChorus) {
    const number = Number(preChorus[1]) || 0;
    const group = String(preChorus[2] || "").toLowerCase();
    const baseKey = number ? `pre-chorus:${number}` : "pre-chorus";
    return { key: group ? `${baseKey}:${group}` : baseKey, type: "pre-chorus", number, ...(group ? { group } : {}) };
  }
  const coda = raw.match(/^(?:coda|ending)\s*(\d*)\s*([a-z])?$/i);
  if (coda) {
    const number = Number(coda[1]) || 0;
    const group = String(coda[2] || "").toLowerCase();
    const baseKey = number ? `coda:${number}` : "coda";
    return { key: group ? `${baseKey}:${group}` : baseKey, type: "coda", number, ...(group ? { group } : {}) };
  }
  const instrumental = raw.match(/^(?:int|간주|interlude|instrumental)\s*[a-z]?$/i);
  if (instrumental) {
    return { key: "instrumental", type: "instrumental" };
  }
  const tags = raw.match(/^(?:tags)$/i);
  if (tags) {
    return { key: "tag", type: "tag", repeat: 2 };
  }
  const tag = raw.match(/^(?:tag)\s*[a-z]?$/i);
  if (tag) {
    return { key: "tag", type: "tag" };
  }
  return { key: compact, type: compact };
}

function songFormPresetDisplayLabel(value = "") {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const target = normalizeSongFormPresetLabel(raw);
  if (target.type === "title") return "T";
  if (target.lastVerse) return "VL";
  const group = String(target.group || "").trim().toUpperCase();
  const suffix = target.variant ? `${target.number ? ` ${target.number}` : ""} @${group ? ` ${group}` : ""}` : target.number ? ` ${target.number}${group ? ` ${group}` : ""}` : group ? ` ${group}` : "";
  if (target.type === "verse") return `Verse${suffix}`;
  if (target.type === "chorus") return `Chorus${suffix}`;
  if (target.type === "bridge") return `Bridge${suffix}`;
  if (target.type === "pre-chorus") return `Pre-Chorus${suffix}`;
  if (target.type === "coda") return `Coda${suffix}`;
  if (target.type === "tag") return target.repeat > 1 ? "Tags" : "Tag";
  if (target.type === "instrumental") return "Instrumental";
  if (target.type === "lyrics") return "L";
  return raw;
}

function normalizeSongMetadataPresenterForm(value) {
  const source = parseObjectPayload(value);
  if (source && Array.isArray(source.sourceForms) && source.sourceForms.length) {
    const sourceForms = normalizeServiceFormPresetForms(source.sourceForms);
    if (sourceForms.length) {
      return normalizeServiceFormPreset(
        {
          ...source,
          forms: sourceForms,
          hint: firstNonBlankString(source.sourceHint, source.source_hint, sourceForms.join("-")),
        },
        sourceForms.join("-"),
        "song-default",
      );
    }
  }
  const preset = normalizeServiceFormPreset(value, "", "song-default");
  // Flags left after clearing metadata are not an authored playback sequence.
  // Preserve an explicit empty title policy, which intentionally suppresses Title.
  return preset?.forms?.length || preset?.titleSequence ? preset : null;
}

function normalizeServiceFormPresetRules(value) {
  const source = Array.isArray(value) ? value : parseObjectPayload(value);
  if (!Array.isArray(source)) return [];
  return source
    .map((rule) => {
      const parsedRule = parseObjectPayload(rule);
      if (!parsedRule) return null;
      const preset = normalizeServiceFormPreset(
        parsedRule.formPreset || parsedRule.form_preset || parsedRule.preset,
        parsedRule.formHint || parsedRule.form_hint,
        parsedRule.strength || parsedRule.defaultStrength || parsedRule.default_strength,
      );
      const when = parseObjectPayload(parsedRule.when || parsedRule.condition || parsedRule.conditions) || {};
      const appendCodaWhenAvailable = Boolean(parsedRule.appendCodaWhenAvailable || parsedRule.append_coda_when_available);
      const omitUnlisted = Boolean(parsedRule.omitUnlisted || parsedRule.omit_unlisted);
      return preset
        ? { when, formPreset: normalizeServiceFormPresetRulePreset(preset, when), ...(appendCodaWhenAvailable ? { appendCodaWhenAvailable } : {}), ...(omitUnlisted ? { omitUnlisted } : {}) }
        : null;
    })
    .filter(Boolean);
}

function normalizeServiceFormPresetRulePreset(preset, when = {}) {
  if (!preset?.forms?.length) return preset;
  const songTypes = normalizePraiseTypes(when.songType || when.song_type || when.praiseType || when.praise_type);
  const isHymnRule = songTypes.includes("hymn");
  if (!isHymnRule) return preset;
  const formsKey = normalizeServiceFormPresetForms(preset.forms).map((item) => compactSearchValue(item)).join("|");
  if (["manual", "forced", "song-default"].includes(String(preset.strength || "").toLowerCase())) return preset;
  const legacy = [LEGACY_PUBLIC_SPECIAL_HYMN_FORM_PRESET_FORMS, PREVIOUS_PUBLIC_SPECIAL_HYMN_FORM_PRESET_FORMS, PRE_TITLE_PUBLIC_SPECIAL_HYMN_FORM_PRESET_FORMS]
    .find((forms) => normalizeServiceFormPresetForms(forms).map((item) => compactSearchValue(item)).join("|") === formsKey);
  if (!legacy) return preset;
  const legacyHint = legacy.join("-");
  const hint = compactSearchValue(normalizeServiceFormHint(preset.hint)) === compactSearchValue(normalizeServiceFormHint(legacyHint))
    ? PUBLIC_SPECIAL_HYMN_FORM_PRESET_HINT
    : firstNonBlankString(preset.hint, PUBLIC_SPECIAL_HYMN_FORM_PRESET_HINT);
  return {
    ...preset,
    forms: [...PUBLIC_SPECIAL_HYMN_FORM_PRESET_FORMS],
    hint,
    omitUnlisted: true,
  };
}

function normalizeServiceMediaPlacement(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const parentItemId = String(value.parentItemId || "").trim();
  const formKey = String(value.formKey || "").trim();
  const signature = String(value.signature || "").trim();
  if (!parentItemId || !formKey || !signature) return null;
  return { parentItemId, formKey, signature };
}

// Lookup-only alias folding. Never use this key as user-visible or stored text.
function resolveDomainAlias(value, aliases) {
  const raw = String(value || "").normalize("NFKC").trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(aliases, raw)) return aliases[raw];
  const compact = raw.replace(/[\s_-]+/g, "");
  const key = Object.keys(aliases).find((candidate) =>
    candidate.normalize("NFKC").toLowerCase().replace(/[\s_-]+/g, "") === compact);
  return key === undefined ? "" : aliases[key];
}

// Concrete column values are authoritative; legacy buckets are adapted only on read.
function canonicalWorshipElementInputMode(element = {}) {
  const primary = normalizeServiceInputMode(element.input_mode);
  if (primary && primary !== "praise_db") return primary;
  const config = element.config || {};
  const content = element.content_state || {};
  const modes = [config.inputMode || config.input_mode || config.contentState?.inputMode || config.content_state?.input_mode,
    content.inputMode || content.input_mode].map(normalizeServiceInputMode);
  for (const explicit of ["audio_praise", "manual_praise"]) if (modes.includes(explicit)) return explicit;
  const precise = modes.find(mode => mode && mode !== "praise_db");
  if (precise === "children_audio") return precise;
  if (["lyrics_db", "score_db"].includes(precise) || primary === "praise_db" || modes.includes("praise_db")) {
    const output = normalizeServiceOutputMode(config.outputMode || config.output_mode || config.renderMode || config.render_mode);
    return output === "score" ? "score_db" : output === "lyrics" ? "lyrics_db" : ["lyrics_db", "score_db"].includes(precise) ? precise : "lyrics_db";
  }
  return precise || serviceInputModeForElementType(element.element_type);
}

// Sort keys live for one pass only. A new pass sees time edits and a new calendar year.
function sortServicesByDate(services, direction = "asc") {
  const weight = direction === "desc" ? -1 : 1;
  const today = new Date(), order = new Map();
  const rank = id => {
    if (!order.has(id)) order.set(id, serviceTypeSortOrder(id));
    return order.get(id);
  };
  const rows = services.map(service => ({ service, date: worshipServicePeriod(service, today).start, minutes: null }));
  rows.sort((a, b) => a.date.localeCompare(b.date) * weight
    || (a.minutes ??= serviceStartSortMinutes(a.service)) - (b.minutes ??= serviceStartSortMinutes(b.service))
    || rank(a.service.type_id) - rank(b.service.type_id));
  return orderDepartmentServiceSlots(rows.map(row => row.service), rank);
}

function serviceStartSortMinutes(service = {}) {
  const typeId = worshipAppServiceTypeId(service?.type_id);
  const time = worshipServiceTimeRange(service, SERVICE_TIME_WINDOWS[typeId])?.start || "";
  const match = String(time).match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return Number.MAX_SAFE_INTEGER;
  return (Number(match[1]) * 60) + Number(match[2]);
}

// Keep date/time placement of other services; only reorder department slots within each date.
function orderDepartmentServiceSlots(services, rank = serviceTypeSortOrder) {
  const result = [...services], dates = new Map();
  services.forEach((service, index) => {
    if (!SERVICE_CATEGORIES.ministry.includes(worshipAppServiceTypeId(service.type_id))) return;
    const date = String(service.date || "");
    if (!dates.has(date)) dates.set(date, []);
    dates.get(date).push(index);
  });
  for (const indices of dates.values()) {
    if (indices.length < 2) continue;
    const ordered = indices.map(index => services[index]).sort((a, b) => rank(a.type_id) - rank(b.type_id));
    indices.forEach((index, position) => { result[index] = ordered[position]; });
  }
  return result;
}

function serviceTypeSortOrder(typeId) {
  const appTypeId = worshipAppServiceTypeId(typeId);
  const storedOrder = (id) => state.serviceTypes.find((type) => type.id === id)?.sort_order;
  const ministryIndex = SERVICE_CATEGORIES.ministry.indexOf(appTypeId);
  if (ministryIndex >= 0) {
    const orders = SERVICE_CATEGORIES.ministry.map(storedOrder).filter(Number.isFinite);
    return (orders.length ? Math.min(...orders) : SERVICE_CATEGORIES.public.length + 1) + ministryIndex / 5;
  }
  const order = storedOrder(appTypeId);
  if (Number.isFinite(order)) return order;
  const group = Object.values(SERVICE_CATEGORIES).find((ids) => ids.includes(appTypeId));
  if (!group) return 999;
  const index = group.indexOf(appTypeId);
  // A type absent from the catalog keeps its place beside registered peers.
  for (let next = index + 1; next < group.length; next += 1) {
    const nextOrder = storedOrder(group[next]);
    if (Number.isFinite(nextOrder)) return nextOrder - (next - index) / (group.length + 1);
  }
  for (let previous = index - 1; previous >= 0; previous -= 1) {
    const previousOrder = storedOrder(group[previous]);
    if (Number.isFinite(previousOrder)) return previousOrder + (index - previous) / (group.length + 1);
  }
  return Object.values(SERVICE_CATEGORIES).flat().indexOf(appTypeId) + 1;
}


function departmentFellowshipStep(meetingName = "반별 모임") {
  return {
    label: "교제", name: "교제", required: false, flex: true, sectionKey: "fellowship",
    elements: [{ label: meetingName, name: meetingName, elementType: "title", default_text: meetingName }],
  };
}

// One free-prayer element; the owning service chooses only its audio source.
function worshipFreePrayerElement() {
  return { label: '자율기도', name: '자율기도', elementType: 'title', default_text: '자율기도', config: { slotKey: 'prayer.meeting.free' } };
}
function worshipServiceHasDawnFreePrayer(service = {}) {
  const type = WORSHIP_SERVICE_TYPE_ALIASES[service.type_id || service.service_type_id] || service.type_id || service.service_type_id;
  const name = [service.title, service.alias, service._worshipSourceRef?.mindexServiceDocument?.serviceAlias, service.source_ref?.mindexServiceDocument?.serviceAlias].filter(Boolean).join(' ').replace(/\s+/g, '');
  return type === 'holy-week-dawn' && name.includes('감사특별새벽기도회');
}
function worshipFreePrayerTemplate(steps, service) {
  if (!service || !worshipServiceHasDawnFreePrayer(service)) return steps;
  return [
    ...steps.filter(step => typeof step === 'string' ? step === '찬양' : ['ready','praise'].includes(step?.sectionKey)),
    publicWorshipPrayerStep(), publicWorshipSpecialSongStep(), publicWorshipAnnouncementsStep(),
    publicWorshipScriptureReadingStep(), publicWorshipSermonStep({ typeId: 'holy-week-dawn', service }),
    { label: '자율기도', name: '자율기도', required: false, sectionKey: 'free_prayer', elements: [worshipFreePrayerElement()] },
  ];
}
function worshipFreePrayerAudioKey(typeId) {
  const service = typeId && typeof typeId === 'object' ? typeId : {};
  const key = (service._worshipSourceRef || service.source_ref || {}).free_prayer_audio_key;
  if (['dawn.free','prayer.meeting.free','prayer.meeting.2026'].includes(key)) return key;
  typeId = service.type_id || service.service_type_id || typeId;
  const type = WORSHIP_SERVICE_TYPE_ALIASES[typeId] || typeId;
  if (type === 'holy-week-dawn') return 'dawn.free';
  if (!['friday', 'monthly'].includes(type)) return '';
  const date = String(service.date || service.service_date || '').slice(0, 10);
  return date && date < '2026-11-27' ? 'prayer.meeting.2026' : 'prayer.meeting.free';
}

// Reuse one persisted worship aggregate across its annual date window.
function worshipServicePeriod(service = {}, baseDate = new Date(), daily = false) {
  service = service || {};
  let start = String(service.date || service.service_date || '').slice(0, 10);
  let end = String(service.date_end || service.service_date_end || start).slice(0, 10);
  const source = service._worshipSourceRef || service.source_ref || {};
  const annual = source.reuse_annually === true && /^\d{4}-\d{2}-\d{2}$/.test(start) && /^\d{4}-\d{2}-\d{2}$/.test(end);
  if (annual) {
    const today = worshipPeriodDateKey(baseDate), year = Number(today.slice(0, 4));
    const startDay = start.slice(5), endDay = end.slice(5), crossesYear = endDay < startDay;
    const firstYear = year - (crossesYear && today.slice(5) <= endDay ? 1 : 0);
    start = `${firstYear}-${startDay}`; end = `${firstYear + Number(crossesYear)}-${endDay}`;
    if (daily && today >= start && today <= end) start = end = today;
  }
  return { start, end, annual };
}

function worshipPeriodDateKey(value) {
  if (typeof value === 'string') return value.slice(0, 10);
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}

function worshipServiceOverlapsDates(service, start, end) {
  const first = worshipPeriodDateKey(start), last = worshipPeriodDateKey(end);
  for (let year = Number(first.slice(0,4)); year <= Number(last.slice(0,4)); year++) {
    const period = worshipServicePeriod(service, `${year}-${first.slice(5)}`);
    if (period.start <= last && period.end >= first) return true;
  }
  return false;
}

function worshipAnnualServiceDateLabel(service, compact = false) {
  const period = worshipServicePeriod(service);
  if (!period.annual) return '';
  const label = value => { const [,month,day] = value.split('-').map(Number); return compact ? `${month}/${day}` : `${month}월 ${day}일`; };
  return `매년 ${label(period.start)}–${label(period.end)}${compact ? '' : ' · 매일 재사용'}`;
}

function worshipServiceDateGroups(services, start, end) {
  const groups = new Map(), first = new Date(`${worshipPeriodDateKey(start)}T00:00:00`), last = worshipPeriodDateKey(end);
  for (const day = first; worshipPeriodDateKey(day) <= last; day.setDate(day.getDate()+1)) {
    const key = worshipPeriodDateKey(day);
    const rows = services.filter(service => worshipServicePeriod(service).annual
      ? worshipServiceOverlapsDates(service, key, key) : service.date === key);
    if (rows.length) groups.set(key, rows);
  }
  return groups;
}

function worshipServiceOutputContext(service = {}) {
  const source = service?._worshipSourceRef || service?.source_ref || {};
  if (['chromakey', 'clean'].includes(source.presenter_output_context)) return source.presenter_output_context;
  // Honor per-service overrides above, including archived recordings.
  const date = service?.date || service?.service_date || '';
  const type = worshipAppServiceTypeId(service?.type_id || service?.service_type_id);
  const plan = typeof worshipPlanFor === "function" ? worshipPlanFor(type, service) : null;
  if (plan?.output) return plan.output;
  if (date >= '2027-01-01' && (type === 'friday' || type === 'monthly' || source.friday_variant)) return 'chromakey';
  return '';
}

function worshipReplacementServiceId(service = {}) {
  const source = service?._worshipSourceRef || service?.source_ref || {};
  const id = source.replacement_service_id || service?.replacement_service_id || '';
  return typeof id === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id) && id.toLowerCase() !== String(service?.id || '').toLowerCase() ? id.toLowerCase() : '';
}

function wednesdayStartTime(date) {
  return String(date || "").slice(0, 10) >= "2027-01-06" ? "19:30" : "";
}

// Explicit meeting times win; dawn variants have distinct published start times.
function worshipServiceTimeRange(service = {}, fallback = null) {
  const source = service._worshipSourceRef || service.source_ref || {};
  const valid = value => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(value || ''));
  const explicit = [service.start_time, service.service_time, source.start_time, source.service_time, source.mindexServiceDocument?.startTime].find(valid);
  const type = WORSHIP_SERVICE_TYPE_ALIASES[service.type_id || service.service_type_id] || service.type_id || service.service_type_id;
  let range = fallback;
  if (type === 'wednesday') {
    const start = wednesdayStartTime(service.date || service.service_date);
    if (start) range = { ...fallback, start, end: fallback?.end || '20:30' };
  }
  if (type === 'holy-week-dawn') {
    const name = [service.title, service.alias, service.service_alias, source.mindexServiceDocument?.serviceAlias].filter(Boolean).join('').replace(/\s+/g, '');
    const start = name.includes('감사특별새벽기도회') ? '04:55' : name.includes('고난주간') ? '04:50' : '05:00';
    range = { start, end: '06:00' };
  }
  if (typeof worshipPlanFor === "function") range = worshipPlanFor(type, service)?.hours || range;
  if (!explicit) return range;
  return { start: explicit, end: valid(source.end_time) ? source.end_time : range?.end || explicit };
}

function presenterReferenceMediaItemSectionKey(item = {}) {
  return String(item?._worshipSectionKey || item?.sectionKey || item?.section_key || "").trim();
}

function isPresenterReferenceMediaItem(item = {}, memo = parseServiceItemMemo(item.memo)) {
  const sectionKey = presenterReferenceMediaItemSectionKey(item);
  return Boolean(sectionKey)
    && ["자료화면", "참고화면"].includes(compactSearchValue(item?.label || ""))
    && serviceMemoInputMode(memo, item) === "asset";
}

function isPresenterPreparationCitationItem(item = {}) {
  const slotKey = serviceItemSlotKey(item);
  if (isSermonCitationSlotKey(slotKey)) return true;
  return String(item._worshipSectionKey || "") === "sermon"
    && /^인용구절\d*$/.test(compactSearchValue(item.label || ""));
}

// Reorder only media and citation positions within the same sermon. Preserve
// unrelated elements, media order and the source indices used by the editor.
function orderSermonMedia(items) {
  const groups = new Map();
  items.forEach((item, index) => {
    if (item._worshipSectionKey !== "sermon") return;
    const media = isPresenterReferenceMediaItem(item);
    if (!media && !isPresenterPreparationCitationItem(item)) return;
    const key = item._worshipSectionId || "sermon";
    if (!groups.has(key)) groups.set(key, { positions: [], media: [], citations: [] });
    const group = groups.get(key);
    group.positions.push(index);
    (media ? group.media : group.citations).push(item);
  });
  let result = items;
  for (const { positions, media, citations } of groups.values()) {
    if (!media.length || !citations.length) continue;
    [...media, ...citations].forEach((item, rank) => {
      const index = positions[rank];
      if (item === items[index]) return;
      if (result === items) result = items.slice();
      result[index] = { ...item, sort_order: index + 1 };
    });
  }
  return result;
}
