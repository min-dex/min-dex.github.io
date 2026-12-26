// Opt-in only for the Mindex staging adapter. No traffic until a caller selects it.
const route='/rest/v1/rpc/get_single_praise_records_v1';
export function connectPraise(origin,doc=document) {
  const url=new URL(origin);
  if(url.protocol!=='https:'||url.origin!==origin)throw Error('Invalid adapter origin');
  const link=doc.createElement('link');
  link.rel='preconnect';
  link.crossOrigin='anonymous';
  link.href=origin;
  doc.head.append(link);
}

// Only replay a buffered, read-only lookup once. Never replay writes or an abort.
export async function readPraise(fetcher,url,options) {
  const target=new URL(url);
  if(target.protocol!=='https:'||target.pathname!==route||options.method!=='POST'||
     typeof options.body!=='string'||options.redirect!=='error')throw Error('Invalid read');
  for(let i=0;i<2;i++){
    options.signal?.throwIfAborted();
    try {
      const res=await fetcher(url,options);
      if(i||![500,502,503,504].includes(res.status)||res.headers.has('Retry-After'))return res;
      await res.body?.cancel();
    } catch(error) {
      if(i||error.name!=='TypeError'||options.signal?.aborted)throw error;
    }
    await new Promise(resolve=>setTimeout(resolve,180));
  }
}

// The private HTTPS lab forwards to a loopback preview. Only repeat a transient
// 503 on these buffered reads, under the original deadline and credentials.
const catalogReads=new Set(['storage_status','catalog_index','catalog_brief','catalog_boot']
  .map(name=>'/rest/v1/rpc/get_praise_'+name+'_v1'));
export async function sendLabRequest(send,url,options){
  const target=new URL(url);
  const allowed=options.method==='GET'&&target.pathname==='/rest/v1/mindex_worship_services'&&
    target.searchParams.get('select')==='id,save_revision'&&target.searchParams.get('id')?.startsWith('eq.')||
    options.method==='POST'&&catalogReads.has(target.pathname)&&options.body instanceof Uint8Array;
  const response=await send(url,options);
  if(!allowed||response.status!==503||response.headers.has('Retry-After')||
     response.headers.has('X-Mindex-D1')||options.signal?.aborted)return response;
  await response.body?.cancel();
  await new Promise(resolve=>setTimeout(resolve,180));
  options.signal?.throwIfAborted();
  // A 200-song page can exhaust Worker resources (1102). Keep the
  // caller's final manifest check, and never expose a partial page.
  if(target.pathname==='/rest/v1/rpc/get_praise_catalog_brief_v1'){
    let params;
    try {params=JSON.parse(new TextDecoder().decode(options.body))} catch {}
    const ids=params?.ids;
    if(Array.isArray(ids)&&ids.length>50&&ids.length<=200&&new Set(ids).size===ids.length){
      const rows=[];
      for(let i=0;i<ids.length;i+=50){
        options.signal?.throwIfAborted();
        const chunk=ids.slice(i,i+50);
        const part=await send(url,{...options,body:JSON.stringify({...params,ids:chunk})});
        if(!part.ok)return part;
        const page=await part.json();
        if(!Array.isArray(page)||page.length!==chunk.length||page.some((row,j)=>row?.[0]!==chunk[j]))
          return new Response(null,{status:502});
        rows.push(...page);
      }
      return Response.json(rows);
    }
  }
  return send(url,options);
}
