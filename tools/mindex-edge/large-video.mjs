import {open} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {promoteMultipart} from './rollback-media.mjs';

const chunkSize=8*1024*1024;
export async function stageVideo(bucket,file,path,progress=()=>{}){
 if(!/^services\/[a-f0-9-]{36}\/[a-f0-9-]{36}\/[a-zA-Z0-9_-]+\.mp4$/.test(path))throw Error('invalid service video path');
 const fd=await open(file,'r');
 try{
  const {size:bytes,mtimeMs}=await fd.stat(),mime='video/mp4';
  if(bytes<12||bytes>500*1024*1024)throw Error('invalid video size');
  const header=Buffer.alloc(12);
  await fd.read(header,0,12,0);
  if(header.toString('ascii',4,8)!=='ftyp')throw Error('expected MP4');
  const digest=createHash('sha256');
  const upload=await bucket.createMultipartUpload(path,{httpMetadata:{contentType:mime}});
  const parts=[];
  try{
   for(let offset=0;offset<bytes;offset+=chunkSize){
    const chunk=Buffer.alloc(Math.min(chunkSize,bytes-offset));
    if((await fd.read(chunk,0,chunk.length,offset)).bytesRead!==chunk.length)throw Error('short read');
    digest.update(chunk);
    for(let attempt=0;;attempt++){
     try{parts.push(await upload.uploadPart(parts.length+1,chunk));break}
     catch(error){if(attempt>=2)throw error;await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)))}
    }
    progress(offset+chunk.length,bytes);
   }
   const end=await fd.stat();
   if(end.size!==bytes||end.mtimeMs!==mtimeMs)throw Error('source changed');
   await upload.complete(parts);
   return {path,bytes,mime,sha256:digest.digest('hex')};
  }catch(error){await upload.abort().catch(()=>{});throw error}
 }finally{await fd.close()}
}
export async function publishVideo({APP,STAGING,VIDEO},manifest){
 const result=await promoteMultipart(APP,STAGING,VIDEO,manifest);
 await STAGING.delete(manifest.path);
 return result;
}
