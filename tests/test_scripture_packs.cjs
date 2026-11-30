const assert = require("node:assert/strict");
const { mkdtemp, mkdir, writeFile, rm } = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const test = require("node:test");
const { createScripturePackReader } = require("../electron/scripture-packs");

test("installed packs retain a complete catalogue and support local chapter and paged text reads", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "mindex-scripture-pack-"));
  try {
    const profile = path.join(directory, "persistent");
    const bundled = path.join(directory, "resources");
    await Promise.all([mkdir(profile), mkdir(bundled)]);
    const id = "4c154a4f-b958-4584-be2d-faa52db84041";
    const base = {
      schema: 1,
      translation: { id, name: "Offline fixture" },
      books: [{ code: "GEN", name: "Genesis" }, { code: "REV", name: "Revelation" }],
      verses: [
        { book_code: "REV", chapter: 22, verse: 20, text: "Fixture promise" },
        { book_code: "GEN", chapter: 1, verse: 2, verse_end: 3, text: "Fixture beginning" },
        { book_code: "GEN", chapter: 1, verse: 4, text: "" },
      ],
    };
    await writeFile(path.join(profile, "pack.mindex-bible.json"), JSON.stringify(base));
    await writeFile(path.join(profile, "invalid.mindex-bible.json"), "{");
    await writeFile(path.join(bundled, "pack.mindex-bible.json"), JSON.stringify({ ...base, translation: { id, name: "Previous installer" } }));
    const reader = createScripturePackReader([profile, bundled]);
    const inventory = await reader.catalog();
    assert.equal(inventory.length, 1);
    assert.equal(inventory[0].translation.name, "Offline fixture");
    assert.deepEqual(inventory[0].books[1].metadata.chapter_options, [{ key: 22, label: "22" }]);
    const chapter = await reader.chapter(id, "GEN", 1);
    assert.deepEqual(chapter.map(({ verse, verse_end }) => [verse, verse_end]), [[2, 3], [4, null]]);
    assert.deepEqual(await reader.chapter("../../local.json", "GEN", 1), []);
    const result = await reader.search(id, "FIXTURE", 99, 1);
    assert.equal(result.page, 1);
    assert.equal(result.count, 2);
    assert.equal(result.rows[0].book_code, "REV");
    assert.equal((await reader.search(id, "%", 0, 20)).count, 0);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
