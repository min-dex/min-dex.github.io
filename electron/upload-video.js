// Transcode a private copy before network I/O. The caller keeps the source File
// until the prepared upload has been validated. Only SDR H.264 MP4 is eligible.
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const exec = require('node:util').promisify(require('node:child_process').execFile);
const MiB = 1024 * 1024;
// Bound IPC copies even for long recordings.
const maxCopy = 50 * MiB;
const eligible = size => Number.isSafeInteger(size) && size >= 20 * MiB && size <= 500 * MiB;
async function inspect(ffmpeg, file) {
  // Limit probing to the local MOV demuxer. Never follow playlists or URLs.
  const args = ['-nostdin','-hide_banner','-protocol_whitelist','file','-f','mov','-i',file];
  const {stderr} = await exec(ffmpeg,[...args,'-t','0','-map','0','-c','copy','-f','null','-'],
    {timeout:10000,windowsHide:true,maxBuffer:65536});
  const input = stderr.split(/Stream mapping:|Output #/)[0];
  const streams = input.split('\n').filter(s => /^\s*Stream #0:/.test(s));
  const videos = streams.filter(s => s.includes('Video:'));
  const audio = streams.filter(s => s.includes('Audio:'));
  const v = videos[0] || '';
  const dims = v.match(/, (\d+)x(\d+)\b/);
  const fps = Number(v.match(/([\d.]+) fps/)?.[1]);
  const duration = input.match(/Duration: (\d+):(\d+):([\d.]+)/);
  if (videos.length!==1 || streams.length!==1+audio.length || !v.includes('Video: h264 ') ||
      !/\byuv420p(?:\(|,)/.test(v) || /displaymatrix|bt2020|smpte2084|arib-std|attached pic|interlaced|field first/i.test(input) ||
      !dims || +dims[1]>3840 || +dims[2]>2160 || !fps || fps>60 || !duration) return null;
  const seconds=Number(duration[1])*3600+Number(duration[2])*60+Number(duration[3]);
  return {dims:dims[0],fps,seconds,audio:audio.length};
}
async function prepareVideo(ffmpeg, input, output) {
  const stat=await fs.lstat(input);
  if(!stat.isFile() || !eligible(stat.size) || path.extname(input).toLowerCase()!=='.mp4')return false;
  const before=await inspect(ffmpeg,input);
  if(!before || before.seconds<=0 || stat.size*8/before.seconds<2500000)return false;
  await exec(ffmpeg,['-nostdin','-n','-v','error','-xerror','-protocol_whitelist','file','-f','mov','-i',input,
    '-map','0:v:0','-map','0:a?','-c:v','libx264','-threads','4','-preset','veryfast','-crf','24',
    '-g',String(Math.round(before.fps*2)),'-fps_mode','passthrough','-c:a','copy','-movflags','+faststart',
    '-fs',String(Math.min(maxCopy,Math.floor(stat.size*0.86))),output],{timeout:180000,windowsHide:true,killSignal:'SIGKILL'});
  const bytes=(await fs.stat(output)).size;
  if(!bytes || bytes>maxCopy || bytes>0.85*stat.size)return false;
  const after=await inspect(ffmpeg,output);
  return !!after && after.dims===before.dims && after.fps===before.fps &&
    after.audio===before.audio && Math.abs(after.seconds-before.seconds)<0.05;
}
let busy=false;
async function uploadCopy(ffmpeg,source,size,mtime) {
  if(!Number.isFinite(mtime) || busy || !eligible(size) || typeof source!=='string' || !path.isAbsolute(source) ||
     path.extname(source).toLowerCase()!=='.mp4')return null;
  busy=true;
  let dir;
  try{
    const info=await fs.lstat(source);
    if(!info.isFile() || info.size!==size || Math.abs(info.mtimeMs-mtime)>2)return null;
    dir=await fs.mkdtemp(path.join(os.tmpdir(),'mindex-video-'));
    const dest=path.join(dir,'upload.mp4');
    if(!await prepareVideo(ffmpeg,source,dest))return null;
    const current=await fs.lstat(source);
    if(current.size!==info.size || current.mtimeMs!==info.mtimeMs || current.ino!==info.ino)return null;
    return await fs.readFile(dest);
  }catch{return null}
  finally{
    if(dir)await fs.rm(dir,{recursive:true,force:true}).catch(()=>{});
    busy=false;
  }
}
module.exports={uploadCopy,prepareVideo,eligible};
