const fs = require("node:fs/promises");
const path = require("node:path");

const PACK_SUFFIX = ".mindex-bible.json";
const PACK_MAX_BYTES = 32 * 1024 * 1024;
const PACK_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const BOOK_CODE = /^[A-Z0-9]{3}$/;
const positiveInt = value => Number.isSafeInteger(value) && value > 0;

function indexPack(pack) {
  const translation = pack?.translation;
  if (pack?.schema !== 1 || !PACK_ID.test(translation?.id || "")
    || typeof translation.name !== "string" || !translation.name.trim()
    || !Array.isArray(pack.books) || !pack.books.length || pack.books.length > 110
    || !Array.isArray(pack.verses) || !pack.verses.length || pack.verses.length > 100000) {
    throw new Error("invalid-scripture-pack");
  }

  const bookCodes = new Set();
  const books = pack.books.map((book, i) => {
    if (!BOOK_CODE.test(book?.code || "") || bookCodes.has(book.code)
      || typeof book.name !== "string" || !book.name.trim()) throw new Error("invalid-scripture-book");
    bookCodes.add(book.code);
    return {
      code: book.code, korean_name: typeof book.korean_name === "string" ? book.korean_name : book.name,
      english_name: book.name, short_name: typeof book.short_name === "string" ? book.short_name : book.code,
      testament: typeof book.testament === "string" ? book.testament : "", sort_order: i + 1,
      aliases: [book.code, book.name], metadata: { chapter_options: [] },
    };
  });
  const chapters = new Map(), addresses = new Set();
  const rows = pack.verses.map((verse) => {
    const { book_code, chapter, verse: number, verse_end, text } = verse || {};
    if (!bookCodes.has(book_code) || !positiveInt(chapter) || chapter > 300
      || !positiveInt(number) || number > 400 || (verse_end != null && (!positiveInt(verse_end) || verse_end < number || verse_end > 400))
      || typeof text !== "string" || text.length > 20000) throw new Error("invalid-scripture-verse");
    const key = `${book_code}:${chapter}`;
    const id = `${translation.id}:${key}:${number}`;
    if (addresses.has(id)) throw new Error("duplicate-scripture-verse");
    addresses.add(id);
    const row = { id, book_code, chapter, verse: number, verse_end: verse_end ?? null, text,
      section_title: typeof verse.section_title === "string" ? verse.section_title : "" };
    if (!chapters.has(key)) chapters.set(key, []);
    chapters.get(key).push(row);
    return row;
  });
  const bookRank = new Map(books.map((book, index) => [book.code, index]));
  rows.sort((a,b) => bookRank.get(a.book_code) - bookRank.get(b.book_code) || a.chapter - b.chapter || a.verse - b.verse);
  for (const book of books) {
    const available = [...chapters.keys()].filter(key => key.startsWith(book.code + ":"))
      .map(key => Number(key.split(":")[1])).sort((a,b) => a-b);
    if (!available.length) throw new Error("empty-scripture-book");
    book.metadata.chapter_options = available.map(key => ({ key, label: String(key) }));
  }
  for (const list of chapters.values()) list.sort((a,b) => a.verse - b.verse);
  return {
    translation: { id: translation.id, name: translation.name.trim(), translation_key: translation.translation_key || translation.id,
      abbreviation: translation.abbreviation || "", language: translation.language || "", source: translation.source || "",
      metadata: { local_pack: true } },
    books, chapters, rows,
  };
}

function createScripturePackReader(directories) {
  let catalogPromise;
  async function installed() {
    if (!catalogPromise) catalogPromise = (async () => {
      const packs = new Map();
      for (const directory of directories) {
        const files = await fs.readdir(directory, { withFileTypes: true }).catch(() => []);
        for (const file of files.sort((a,b) => a.name.localeCompare(b.name))) {
          if (!file.isFile() || !file.name.endsWith(PACK_SUFFIX)) continue;
          const filename = path.join(directory, file.name);
          try {
            const info = await fs.lstat(filename);
            if (!info.isFile() || info.size > PACK_MAX_BYTES) continue;
            const pack = indexPack(JSON.parse(await fs.readFile(filename, "utf8")));
            if (!packs.has(pack.translation.id)) packs.set(pack.translation.id, pack);
          } catch {
            // An invalid sidecar cannot disable reads from another installed pack.
          }
        }
      }
      return packs;
    })();
    return catalogPromise;
  }
  return {
    async catalog() {
      return [...(await installed()).values()].map(({ translation, books }) => ({ translation, books }));
    },
    async chapter(translationId, bookCode, chapter) {
      if (!PACK_ID.test(translationId || "") || !BOOK_CODE.test(bookCode || "") || !positiveInt(chapter)) return [];
      return (await installed()).get(translationId)?.chapters.get(`${bookCode}:${chapter}`) || [];
    },
    async search(translationId, query, page, pageSize) {
      if (!PACK_ID.test(translationId || "") || typeof query !== "string" || query.length > 200
        || !Number.isSafeInteger(page) || page < 0 || !positiveInt(pageSize) || pageSize > 100) {
        return { rows: [], count: 0, page: 0 };
      }
      const target = query.trim().normalize("NFC").toLowerCase();
      const pack = (await installed()).get(translationId);
      const matches = target && pack ? pack.rows.filter(row => row.text.normalize("NFC").toLowerCase().includes(target)) : [];
      const resolved = Math.min(page, Math.max(0, Math.ceil(matches.length / pageSize) - 1));
      return { rows: matches.slice(resolved * pageSize, (resolved + 1) * pageSize), count: matches.length, page: resolved };
    },
  };
}

module.exports = { createScripturePackReader };
