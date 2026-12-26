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
