const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const { randomUUID, createHash } = require("node:crypto");
const { pathToFileURL } = require("node:url");
const { Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");

const {prepareKeynotes,createKeynoteReader,verifyFile,reuseVerified,drainDownloads} = require('./offline-keynote');

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const filename = /^\d+\.(mp4|webm|m4v|mov|png|jpe?g|gif|webp|svg|pdf|mp3|m4a|wav|aac|ogg|flac)$/i;
const extensions = new Map(Object.entries({
  "video/mp4":"mp4", "video/webm":"webm", "video/quicktime":"mov",
  "image/png":"png", "image/jpeg":"jpg", "image/gif":"gif", "image/webp":"webp", "image/svg+xml":"svg",
  "audio/mpeg":"mp3", "audio/mp4":"m4a", "audio/wav":"wav", "audio/x-wav":"wav", "audio/aac":"aac",
  "audio/ogg":"ogg", "audio/flac":"flac", "application/pdf":"pdf",
}));
const maxSnapshotLength = 32 * 1024 ** 2;
const unavailable = "오프라인에 저장할 수 없는 미디어가 포함되어 있어요.";

function publicAsset(value) {
  if (!/^https:\/\//i.test(value)) throw Error(unavailable);
  const url = new URL(value);
  if (url.username || url.password || url.port) throw Error(unavailable);
  if (url.hostname === "mindex-gateway.mindex-b69.workers.dev" && url.pathname.startsWith("/storage/v1/object/public/mindex-worship-media/")) return url;
  if (url.hostname === "tdulobbnppmpiqqxbvqy.supabase.co" && url.pathname.startsWith("/storage/v1/object/public/mindex-worship-media/")) {
    url.hostname = "mindex-gateway.mindex-b69.workers.dev";
    return url;
  }
  if (url.hostname === "min-dex.github.io" && url.pathname.startsWith("/assets/")) return url;
  throw Error(unavailable);
}

function walk(value, string) {
  if (typeof value === "string") return string(value);
  if (Array.isArray(value)) return value.map(entry => walk(entry, string));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, walk(entry, string)]));
  return value;
}

function createOfflineWorship(root, appRoot, { fetchAsset = globalThis.fetch } = {}) {
  const readKeynotes = createKeynoteReader();
  let busy = false;
  const prefix = pathToFileURL(path.join(appRoot, "offline-worship") + path.sep).href;
  const indexPath = (id, automatic=false) => path.join(root, id, automatic ? "automatic.json" : "current.json");
  async function current(id, automatic) {
    if (automatic === undefined) {
      const [manual, cached] = await Promise.all([current(id,false), current(id,true)]);
      return cached && (!manual || cached.preparedAt > manual.preparedAt) ? cached : manual;
    }
    if (!uuid.test(id)) return null;
    try {
      const entry = JSON.parse(await fsp.readFile(indexPath(id,automatic), "utf8"));
      return entry.id === id && uuid.test(entry.generation) && typeof entry.title === "string"
        && typeof entry.date === "string" && Number.isFinite(entry.preparedAt) && Array.isArray(entry.media)
        && entry.media.every(asset => filename.test(asset.file) && Number.isSafeInteger(asset.size) && asset.size > 0) && Array.isArray(entry.payload?.slides)
        ? entry : null;
    } catch { return null; }
  }
  async function list() {
    const ids = await fsp.readdir(root).catch(error => { if (error.code !== "ENOENT") throw error; return []; });
    const entries = (await Promise.all(ids.filter(id => uuid.test(id)).map(id=>current(id)))).filter(Boolean);
    return entries.map(({id,title,date,preparedAt})=>({id,title,date,preparedAt})).sort((a,b)=>b.date.localeCompare(a.date));
  }
  async function open(id) {
    const snapshot = await current(id);
    if (!snapshot) return null;
    const dir = path.join(root,id,snapshot.generation);
    try {
      await drainDownloads(snapshot.media.map(asset=>async()=>{
        if (!await verifyFile(path.join(dir,asset.file),asset)) throw Error(unavailable);
      }));
      await readKeynotes(snapshot,dir);
    }
    catch { return null; }
    return snapshot;
  }
  async function prepare({ id, title, date, payload, automatic = false } = {}) {
    if (busy) throw Error("다른 예배를 내려받고 있어요.");
    if (!uuid.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || typeof title !== "string"
      || !Array.isArray(payload?.slides) || !payload.slides.length || payload.serviceId !== id || JSON.stringify(payload).length > maxSnapshotLength) throw Error("예배 자료를 확인하지 못했어요.");
    payload = JSON.parse(JSON.stringify(payload));
    busy = true;
    const generation = randomUUID();
    const target = path.join(root,id,generation);
    const pointer = path.join(root,id,generation + ".json");
    const files = new Map();
    const media = [];
    let committed = false;
    try {
      const previous = await current(id,automatic);
      await fsp.mkdir(target, {recursive:true,mode:0o700});
      const keynotes = await prepareKeynotes(payload,target,fetchAsset,publicAsset,previous);
      const urls = new Set();
      walk(payload, value => {
        if (/^(?:https?:\/\/|blob:|file:)/i.test(value)) urls.add(publicAsset(value).href);
        return value;
      });
      const bySource = new Map(previous?.media.map(asset=>[asset.source,asset]));
      const jobs = [...urls].map((url,index)=>async()=>{
        const source = createHash("sha256").update(url).digest("hex");
        const old = bySource.get(source);
        if (old?.sha256 && /^"[^"]+"$/.test(old.etag)) {
          const head = await fetchAsset(url,{method:"HEAD",redirect:"error",signal:AbortSignal.timeout(12000)}).catch(()=>null);
          const file = index + path.extname(old.file);
          if (head?.ok && head.headers.get("etag") === old.etag && Number(head.headers.get("content-length")) === old.size
              && await reuseVerified(path.join(root,id,previous.generation,old.file),path.join(target,file),old)) {
            files.set(url,'./offline-worship/'+id+'/'+generation+'/'+file);
            media[index] = {...old,file};
            return;
          }
        }
        const response = await fetchAsset(url,{redirect:"error",signal:AbortSignal.timeout(120_000)});
        if (!response.ok || !response.body) throw Error("미디어를 내려받지 못했어요.");
        const extension = extensions.get(response.headers.get("content-type")?.split(";")[0].trim())
          || new URL(url).pathname.match(/\.([a-z0-9]+)$/i)?.[1];
        const file = `${index}.${extension || ""}`;
        if (!filename.test(file)) throw Error(unavailable);
        const targetFile = path.join(target,file);
        const hash = createHash("sha256");
        await pipeline(Readable.fromWeb(response.body),async function* (chunks) {
          for await (const chunk of chunks) { hash.update(chunk); yield chunk; }
        },fs.createWriteStream(targetFile,{flags:"wx",mode:0o600}));
        const { size } = await fsp.stat(targetFile);
        if (!size) throw Error("빈 미디어 파일을 받았어요.");
        if (response.status !== 200 || (!response.headers.get("content-encoding") && response.headers.has("content-length")
            && Number(response.headers.get("content-length")) !== size)) throw Error("미디어가 일부만 내려받아졌어요.");
        files.set(url,`./offline-worship/${id}/${generation}/${file}`);
        media[index] = {file,size,source,etag:response.headers.get("etag"),sha256:hash.digest("hex")};
      });
      await drainDownloads(jobs);
      const stored = walk(payload,value=>/^https:\/\//i.test(value)?files.get(publicAsset(value).href)||value:value);
      const preparedAt=Date.now();
      await fsp.writeFile(pointer,JSON.stringify({id,title,date,generation,preparedAt,media,keynotes,payload:stored}),{flag:"wx",mode:0o600});
      await fsp.rename(pointer,indexPath(id,automatic));
      committed = true;
      if (previous) {
        readKeynotes.forget(previous.generation);
        await fsp.rm(path.join(root,id,previous.generation),{recursive:true,force:true}).catch(()=>{});
      }
      // Rotate only temporary copies. Explicit offline downloads are never pruned.
      if (automatic) {
        const ids = (await fsp.readdir(root).catch(()=>[])).filter(key=>uuid.test(key) && key!==id);
        const old = (await Promise.all(ids.map(key=>current(key,true)))).filter(Boolean).sort((a,b)=>b.preparedAt-a.preparedAt);
        for (const item of old.slice(2)) {
          if (!await fsp.unlink(indexPath(item.id,true)).then(()=>true,()=>false)) continue;
          readKeynotes.forget(item.generation);
          await fsp.rm(path.join(root,item.id,item.generation),{recursive:true,force:true}).catch(()=>{});
        }
      }
      return {id,title,date,preparedAt};
    } finally {
      busy = false;
      if (!committed) {
        await fsp.rm(pointer,{force:true}).catch(()=>{});
        await fsp.rm(target,{recursive:true,force:true}).catch(()=>{});
      }
    }
  }
  function redirect(url) {
    if (!url.startsWith(prefix)) return "";
    const [id,generation,file,...rest] = url.slice(prefix.length).split(/[?#]/,1)[0].split("/");
    if (rest.length || !uuid.test(id) || !uuid.test(generation) || !filename.test(file)) return "";
    const cached = path.join(root,id,generation,file);
    try { return fs.lstatSync(cached,{throwIfNoEntry:false})?.isFile() ? pathToFileURL(cached).href : ""; } catch { return ""; }
  }
  return { list, open, prepare, redirect };
}

module.exports = { createOfflineWorship };
