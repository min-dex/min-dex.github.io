const http=require('node:http'), fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const states=new Set(['waiting','ready','playing','paused','ended','buffering','blocked','hidden','error','offline','queued']);
function source(value){
  const url=new URL(value);
  if(url.protocol!=='https:'||!['youtube.com','www.youtube.com','music.youtube.com','m.youtube.com','youtu.be'].includes(url.hostname))throw Error('URL');
  const list=url.searchParams.get('list');
  if(list&&/^[\w-]{10,100}$/.test(list))return {list};
  const video=url.hostname==='youtu.be'?url.pathname.slice(1):url.searchParams.get('v');
  if(!/^[\w-]{11}$/.test(video||''))throw Error('ID');
  return {video};
}
async function createBridge(notify){
  const id='/'+randomUUID()+'/', files=new Map(['player.html','player.js','style.css'].map(f=>[id+f,fs.readFileSync(path.join(__dirname,f))]));
  let origin,peer,state='offline',timer;
  function status(s){state=s;notify(s)}
  function send(data){peer?.write('data: '+JSON.stringify(data)+'\n\n')}
  const server=http.createServer((req,res)=>{
    const fail=()=>{res.writeHead(404);res.end()};
    if(req.headers.host!==new URL(origin).host||req.headers.origin&&req.headers.origin!==origin)return fail();
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
    res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; frame-src https://www.youtube.com; script-src 'self' https://www.youtube.com https://s.ytimg.com; base-uri 'none'");
    if(req.method==='GET'&&files.has(req.url)){
      res.setHeader('Content-Type',req.url.endsWith('.html')?'text/html; charset=utf-8':req.url.endsWith('.css')?'text/css':'text/javascript');
      return res.end(files.get(req.url));
    }
    if(req.method==='GET'&&req.url===id+'events'){
      if(peer){res.writeHead(204);return res.end()}
      res.writeHead(200,{'Content-Type':'text/event-stream'});
      peer=res;status('waiting');send({action:'ping'});
      res.on('close',()=>{if(peer===res){peer=null;status('offline')}});
      return;
    }
    if(req.method==='POST'&&req.headers.origin===origin&&peer&&req.url.startsWith(id+'state/')){
      const s=req.url.slice((id+'state/').length);
      if(states.has(s)){status(s);res.writeHead(204);return res.end()}
    }
    fail();
  });
  await new Promise((ok,no)=>server.once('error',no).listen(0,'127.0.0.1',ok));
  origin='http://127.0.0.1:'+server.address().port;
  timer=setInterval(()=>send({action:'ping'}),3000);
  return {url:origin+id+'player.html',get state(){return state},
    command(action,value){
      if(!peer||state==='waiting'||state==='offline')return false;
      if(action==='play'&&state==='hidden')return false;
      if(action==='cue') {try{send({action,...source(value)})}catch{return false}}
      else if(action==='volume'&&Number.isInteger(value)&&value>=0&&value<=100)send({action,value});
      else if(['play','pause','stop','next','previous'].includes(action))send({action});
      else return false;
      return true;
    },
    close(){clearInterval(timer);send({action:'stop'});peer?.end();server.close();server.closeAllConnections()}
  };
}
module.exports={createBridge,source};
