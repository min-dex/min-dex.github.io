const fs = require('node:fs');
const fsp = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const {createHash, randomUUID} = require('node:crypto');
const {Readable} = require('node:stream');
const {pipeline} = require('node:stream/promises');

const mime = {js:'application/javascript',css:'text/css',json:'application/json',pdf:'application/pdf',
  jpeg:'image/jpeg',jpg:'image/jpeg',png:'image/png',svg:'image/svg+xml',gif:'image/gif',webp:'image/webp',
  mp4:'video/mp4',mov:'video/quicktime',mp3:'audio/mpeg',m4a:'audio/mp4',wav:'audio/wav',woff:'font/woff',woff2:'font/woff2'};
const incomplete = 'Keynote 재생 자료가 누락되거나 손상됐어요. 연결을 확인하고 다시 준비해 주세요.';

async function verifyFile(source, expected) {
  try {
    const stat = await fsp.lstat(source);
    if (!stat.isFile() || stat.size !== expected.size) return false;
    if (!expected.sha256) return true; // Older snapshots recorded size only.
    const hash = createHash('sha256');
    for await (const chunk of fs.createReadStream(source)) hash.update(chunk);
    return hash.digest('hex') === expected.sha256;
  } catch { return false; }
}

async function reuseVerified(source, destination, expected) {
  try {
    if (!expected.sha256 || !await verifyFile(source,expected)) return false;
    await fsp.link(source,destination);
    return true;
  } catch { return false; }
}

async function drainDownloads(jobs) {
  let failure;
  await Promise.all(Array.from({length:Math.min(4,jobs.length)},async()=>{
    while (jobs.length && !failure) {
      try { await jobs.pop()(); } catch (error) { failure = error; }
    }
  }));
  if (failure) throw failure;
}

async function download(url, destination, expected, fetchAsset, old) {
  if (old && await reuseVerified(old.path,destination,{size:old.size,...expected})) return old.size;
  const response = await fetchAsset(url,{redirect:'error',signal:AbortSignal.timeout(120000)});
  if (!response.ok || !response.body) throw Error(incomplete);
  const hash = createHash('sha256');
  let size = 0;
  await pipeline(Readable.fromWeb(response.body), async function* (chunks) {
    for await (const chunk of chunks) {
      size += chunk.length;
      if (size > (expected.size ?? 2 * 1024 ** 2)) throw Error(incomplete);
      hash.update(chunk);
      yield chunk;
    }
  }, fs.createWriteStream(destination,{flags:'wx',mode:0o600}));
  if (hash.digest('hex') !== expected.sha256 || (expected.size !== undefined && size !== expected.size)) throw Error(incomplete);
  return size;
}

// Store the export, never the editable .key. Only numeric names reach the filesystem.
async function prepareKeynotes(payload, target, fetchAsset, publicAsset, previous) {
  const decks = new Map();
  for (const slide of payload.slides) {
    const asset = slide.asset;
    if (!asset?.keynoteHtml && !slide.keynote) {
      if (asset?.original?.format === 'key') {
        if (slide.type !== 'image' || !slide.imageSrc) throw Error(incomplete);
        delete asset.original;
      }
      continue;
    }
    const engine = await import('../mindex.keynote-html-engine.mjs');
    const descriptor = engine.normalizeKeynoteHtml(asset?.keynoteHtml,asset?.original);
    if (!descriptor || asset.original.format !== 'key' || !Number.isInteger(slide.keynote?.page)) throw Error(incomplete);
    const url = publicAsset(descriptor.url);
    const key = descriptor.sha256;
    if (!decks.has(key)) {
      const prior = previous?.keynotes?.[key];
      const reuse = new Map();
      for (const item of Array.isArray(prior) ? prior : []) {
        if (/^k\d+-\d+\.bin$/.test(item?.file)) reuse.set(item.name,{size:item.size,path:path.join(path.dirname(target),previous.generation,item.file)});
      }
      const entries = [];
      const file = () => 'k' + decks.size + '-' + entries.length + '.bin';
      const name = file(), local = path.join(target,name);
      const size = await download(url.href,local,{sha256:key},fetchAsset,reuse.get('manifest.json'));
      entries.push({name:'manifest.json',file:name,size,sha256:key});
      const manifest = engine.validateKeynoteHtmlManifest(JSON.parse(await fsp.readFile(local,'utf8')),descriptor);
      engine.assertKnownKeynoteHtmlRuntime(manifest);
      const jobs = [];
      for (const [resource,entry] of Object.entries(manifest.files)) {
        if (resource === 'index.html') continue;
        for (const part of entry.parts || [{...entry,path:resource}]) {
          const dest = file();
          entries.push({name:part.path,file:dest,size:part.size,sha256:part.sha256});
          jobs.push(async()=>download(publicAsset(new URL(part.path,url).href).href,path.join(target,dest),part,fetchAsset,reuse.get(part.path)));
        }
      }
      // Drain all active writes before the parent removes an unsuccessful generation.
      await drainDownloads(jobs);
      decks.set(key,{manifest,entries});
    }
    const {manifest} = decks.get(key);
    const page = manifest.slides[slide.keynote.page];
    if (!page || descriptor.sourceSha256 !== manifest.sourceSha256 || descriptor.pages !== manifest.pages || descriptor.format !== manifest.format) throw Error(incomplete);
    asset.original = {format:'key',sha256:descriptor.sourceSha256,name:asset.original.name,size:asset.original.size};
    asset.keynoteHtml = {...descriptor,url:'manifest.json',poster:manifest.slides[0].thumbnail};
    asset.url = slide.imageSrc = page.thumbnail;
  }
  return Object.fromEntries([...decks].map(([hash,deck])=>[hash,deck.entries]));
}

// The existing sandboxed HTML player needs an HTTP base for relative requests.
// Expose only this generation's verified export files on an unguessable loopback URL.
function createKeynoteReader() {
  const routes = new Map();
  let listening;
  const server = http.createServer((req,res)=>{
    const fail = code => res.writeHead(code).end();
    if (req.headers.host !== '127.0.0.1:'+server.address().port || !['HEAD','GET'].includes(req.method)) return fail(404);
    let key;
    try { key = decodeURI(req.url.split('?')[0]); } catch { return fail(404); }
    const file = routes.get(key);
    if (!file) return fail(404);
    const {size,location,type} = file;
    let start = 0, end = size-1;
    if (req.headers.range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      if (!match || (!match[1] && !match[2])) return fail(416);
      start = match[1] ? Number(match[1]) : Math.max(0,size-Number(match[2]));
      if (match[1] && match[2]) end = Math.min(end,Number(match[2]));
      if (start > end) return fail(416);
      res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);
    }
    res.writeHead(req.headers.range ? 206 : 200,{'Content-Type':type,'Content-Length':end-start+1,
      'Access-Control-Allow-Origin':'null','Accept-Ranges':'bytes','Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"});
    if (req.method === 'HEAD' || !size) return res.end();
    fs.createReadStream(location,{start,end}).on('error',()=>res.destroy()).pipe(res);
  });
  const open = async (snapshot,dir)=>{
    const decks = snapshot.keynotes;
    if (!decks || !Object.keys(decks).length) return;
    const prefix = '/'+snapshot.generation+'/';
    const entries = new Map();
    for (const [hash,files] of Object.entries(decks)) {
      if (!/^[a-f0-9]{64}$/.test(hash) || !Array.isArray(files)) throw Error(incomplete);
      for (const {file,name,size,sha256} of files) {
        if (!/^k\d+-\d+\.bin$/.test(file)) throw Error(incomplete);
        const location = path.join(dir,file);
        if (!await verifyFile(location,{size,sha256})) throw Error(incomplete);
        const type = mime[path.extname(name).slice(1).toLowerCase()] || 'application/octet-stream';
        entries.set(prefix+hash+'/'+name,{location,size,type});
      }
    }
    listening ||= new Promise((resolve,reject)=>{
      server.once('error',reject);
      server.listen(0,'127.0.0.1',()=>{server.unref();resolve('http://127.0.0.1:'+server.address().port+'/'+randomUUID());});
    });
    const origin = await listening;
    const token = new URL(origin).pathname;

    for (const slide of snapshot.payload.slides) {
      const asset = slide.asset, descriptor = asset?.keynoteHtml;
      if (!descriptor) continue;
      const base = prefix+descriptor.sha256+'/';
      const resolve = name=>{
        if (!entries.has(base+name)) throw Error(incomplete);
        return new URL(origin+base+name).href;
      };
      descriptor.url = resolve('manifest.json');
      descriptor.poster = resolve(descriptor.poster);
      asset.url = slide.imageSrc = resolve(slide.imageSrc);
    }
    for (const [key,value] of entries) routes.set(token+key,value);
  };
  open.forget = generation=>{
    for (const key of routes.keys()) if (key.split('/')[2] === generation) routes.delete(key);
  };
  return open;
}
module.exports = {prepareKeynotes,createKeynoteReader};

module.exports.verifyFile = verifyFile;
module.exports.reuseVerified = reuseVerified;
module.exports.drainDownloads = drainDownloads;
