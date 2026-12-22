// Disposable committed-read cache. Never stores drafts or authorizes offline reads.
(function(root) {
  'use strict';
  const DB = 'mindex-native-read-cache-v1', STORE = 'snapshots', LIMIT = 64 * 1024 * 1024;
  const generations = new Map();
  const counters = {hits:0,misses:0,writes:0,failures:0};
  const signature = s => s?.protocol === 1 && s.phase === 'native' && s.idFormat === '4-4-4-4'
    && Number.isSafeInteger(s.recordCount) && s.recordCount > 0 && typeof s.epoch === 'string' && typeof s.manifest === 'string'
    ? JSON.stringify([s.protocol,s.idFormat,s.epoch,s.manifest,s.recordCount]) : null;
  async function hash(value) {
    const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
    return Array.from(new Uint8Array(await root.crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
  }
  async function key(client, scope = '') {
    if (!root.indexedDB || !root.crypto?.subtle || typeof client?.supabaseUrl !== 'string' || typeof client.supabaseKey !== 'string') return null;
    const url = new URL(client.supabaseUrl);
    if (!['https:','http:'].includes(url.protocol) || url.username || url.password) return null;
    url.search = ''; url.hash = '';
    // Connection keys are never persisted in plaintext or emitted in diagnostics.
    const accountScope = String(scope || '').trim();
    return hash(url.href.replace(/\/$/,'')+'\n'+client.supabaseKey+(accountScope && accountScope !== 'public' ? `\n${accountScope}` : ''));
  }
  function access(id, mode, action) {
    return new Promise(resolve => {
      let db, finished = false;
      const done = value => { if (finished) return; finished=true; clearTimeout(timer); db?.close(); resolve(value); };
      const timer = setTimeout(()=>done(null),mode === 'readonly' ? 200 : 1000);
      let request;
      try { request=root.indexedDB.open(DB,1); } catch { done(null); return; }
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
      };
      request.onerror = request.onblocked = () => done(null);
      request.onsuccess = () => {
        db=request.result;
        if (finished) { db.close(); return; }
        db.onversionchange = () => db.close();
        try {
          const tx=db.transaction(STORE,mode), query=action(tx.objectStore(STORE),id);
          tx.oncomplete=()=>done({value:query?.result});
          tx.onerror=tx.onabort=()=>done(null);
        } catch { done(null); }
      };
    });
  }
  async function remove(client, options = {}) {
    try {
      const id=await key(client, options.scope); if (!id) return false;
      const token=(generations.get(id)||0)+1; generations.set(id,token);
      return !!await access(id,'readwrite',(store,k)=>{
        if (generations.get(k)!==token) { store.transaction.abort(); return null; }
        return store.delete(k);
      });
    } catch { return false; }
  }
  async function read(client,status,{allowPrevious=false,scope=''}={}) {
    let timer;
    const task=(async()=>{
      try {
        const expected=signature(status),id=await key(client,scope);
        if (!expected || !id) return null;
        const result=await access(id,'readonly',(store,k)=>store.get(k));
        if (!result) { counters.failures++; return null; }
        const entry=result.value;
        if (entry?.schema !== 1 || (!allowPrevious && entry.signature !== expected) || typeof entry.body !== 'string' || entry.body.length > LIMIT) return null;
        const bytes=new TextEncoder().encode(entry.body);
        if (bytes.byteLength > LIMIT) return null;
        if (entry.digest !== await hash(bytes)) { void remove(client,{scope}); return null; }
        const snapshot=JSON.parse(entry.body);
        if (!signature(snapshot.status) || signature(snapshot.status)!==entry.signature || !Array.isArray(snapshot.records) || snapshot.records.length!==snapshot.status.recordCount) { void remove(client,{scope}); return null; }
        return snapshot.status.epoch===status.epoch && (allowPrevious || entry.signature===expected) ? snapshot : null;
      } catch { counters.failures++; return null; }
    })();
    const snapshot=await Promise.race([task,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),250)})]);
    clearTimeout(timer);
    if (snapshot && signature(snapshot.status)===signature(status)) counters.hits++; else counters.misses++;
    return snapshot;
  }
  // Reserve the generation first so a remove or newer write always wins.
  function afterFirstPaint() {
    return new Promise(resolve => {
      if (typeof root.requestAnimationFrame !== 'function') return resolve();
      let frame;
      const finish = () => {
        clearTimeout(timer);
        root.cancelAnimationFrame(frame);
        resolve();
      };
      const timer = setTimeout(finish, 500);
      frame = root.requestAnimationFrame(() => { frame = root.requestAnimationFrame(finish); });
    });
  }
  // Keep large, disposable snapshots from blocking the first interactive frames.
  // Rows are private to the catalog loader and stay immutable during this write.
  async function encodeDeferred(prepared,id,token) {
    const {status,records}=prepared;
    const chunks=[];
    let start=0;
    while (start<records.length) {
      const sliceStart=performance.now();
      do {
        const end=Math.min(start+128,records.length);
        chunks.push(JSON.stringify(records.slice(start,end)).slice(1,-1));
        start=end;
      } while (start<records.length && performance.now()-sliceStart<3);
      if (start<records.length) {
        if (typeof root.scheduler?.yield==='function') await root.scheduler.yield();
        else await new Promise(resolve=>setTimeout(resolve,0));
        if (generations.get(id)!==token) return null;
      }
    }
    return '{"status":'+JSON.stringify(status)+',"records":['+chunks.join(',')+']}';
  }
  async function write(client,prepared,{scope='',defer=false}={}) {
    try {
      const stamp=signature(prepared?.status),id=await key(client,scope);
      if (!stamp || !id || !Array.isArray(prepared.records) || prepared.records.length!==prepared.status.recordCount) return false;
      const token=(generations.get(id)||0)+1; generations.set(id,token);
      if (defer) {
        await afterFirstPaint();
        if (generations.get(id)!==token) return false;
      }
      const body=defer && prepared.records.length>128
        ? await encodeDeferred(prepared,id,token)
        : JSON.stringify({status:prepared.status,records:prepared.records});
      if (body===null || generations.get(id)!==token) return false;
      const bytes=new TextEncoder().encode(body);
      if (bytes.byteLength > LIMIT) return false;
      const digest=await hash(bytes);
      if (generations.get(id)!==token) return false;
      const result=await access(id,'readwrite',(store,k)=>{
        if (generations.get(k)!==token) { store.transaction.abort(); return null; }
        return store.put({schema:1,signature:stamp,body,digest},k);
      });
      if (result) counters.writes++; else counters.failures++;
      return !!result;
    } catch { counters.failures++; return false; }
  }
  // A missing database proves both public scopes are cold. Unknown means normal reads.
  async function isCold() {
    if (!root.indexedDB?.databases) return false;
    let timer;
    try {
      return await Promise.race([
        root.indexedDB.databases().then(list => !list.some(item => item.name === DB)),
        new Promise(resolve => { timer=setTimeout(()=>resolve(false),50); }),
      ]);
    } catch { return false; }
    finally { clearTimeout(timer); }
  }
  const api=Object.freeze({read,write,remove,isCold,stats:()=>({...counters})});
  root.MindexCatalogCache=api;
  if (typeof module!=='undefined' && module.exports) module.exports=api;
})(typeof globalThis!=='undefined' ? globalThis : this);
