// Explicit lab adapter. A file is never included in the ticket request.
export async function putVideo(path,file,signal){
 const ticket=await fetch('/lab/r2-ticket',{method:'POST',mode:'same-origin',redirect:'error',cache:'no-store',signal,
  headers:{'Content-Type':'application/json'},body:JSON.stringify({path,type:file.type,size:file.size})});
 if(!ticket.ok)throw Error('Ticket refused '+ticket.status);
 const target=new URL((await ticket.json()).url);
 if(target.origin!=='https://b69a97186296f577c292b0cfce481aea.r2.cloudflarestorage.com'||target.username||target.password||
    target.pathname!=='/mindex-contract-lab-141/'+path||!target.searchParams.has('X-Amz-Signature'))throw Error('Invalid R2 target');
 const result=await fetch(target,{method:'PUT',body:file,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal,
  headers:{'Content-Type':file.type,'If-None-Match':'*'}});
 if(!result.ok)throw Error('R2 upload failed '+result.status);
 return {path};
}
