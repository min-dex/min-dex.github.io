const line=document.querySelector('#status');
let player,ready=false,connected=false,lastPing=Date.now(),volume=40;
const labels={ready:'민덱스에서 재생목록을 선택하세요.',queued:'재생 준비 완료',playing:'재생 중',paused:'일시 정지',ended:'재생 종료',buffering:'불러오는 중',hidden:'창을 다시 열고 재생하세요.',blocked:'영상의 재생 버튼을 직접 눌러 주세요.',error:'재생할 수 없어요. 연결과 외부 재생 허용 여부를 확인하세요.'};
const stream=new EventSource('events');
function report(s){
  if(!connected)return;
  if(document.hidden)s='hidden';
  line.textContent=labels[s];
  fetch('state/'+s,{method:'POST'}).catch(disconnect);
}
function pause(){if(ready)player.pauseVideo()}
function disconnect(){
  connected=false;pause();line.textContent='민덱스 연결이 끊겨 재생을 멈췄어요.';
  stream.close();
}
stream.onerror=disconnect;
stream.onopen=()=>{connected=true;if(ready)report('ready')};
stream.onmessage=e=>{
  const msg=JSON.parse(e.data);
  if(msg.action==='ping'){lastPing=Date.now();return}
  if(!ready)return;
  if(document.hidden){pause();report('hidden');return}
  switch(msg.action){
    case 'cue':
      player.setVolume(volume);
      if(msg.list)player.cuePlaylist({listType:'playlist',list:msg.list});
      else player.cueVideoById(msg.video);
      break;
    case 'play':player.playVideo();break;
    case 'pause':pause();break;
    case 'stop':player.stopVideo();report('ended');break;
    case 'next':player.nextVideo();break;
    case 'previous':player.previousVideo();break;
    case 'volume':volume=msg.value;player.setVolume(volume);break;
  }
};
setInterval(()=>{if(Date.now()-lastPing>10000)disconnect()},3000);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();if(ready)report(document.hidden?'hidden':'paused')});
window.addEventListener('pagehide',disconnect);
window.onYouTubeIframeAPIReady=()=>{
 player=new YT.Player('video',{width:'100%',height:'100%',playerVars:{origin:location.origin,playsinline:1},events:{
   onReady:()=>{ready=true;player.setVolume(volume);report('ready')},
   onStateChange:e=>{
     if(e.data===1&&(!connected||document.hidden)){pause();return}
     const state=({0:'ended',1:'playing',2:'paused',3:'buffering',5:'queued'})[e.data];
     if(state)report(state);
   },
   onAutoplayBlocked:()=>report('blocked'),
   onError:()=>report('error')
 }});
};
const script=document.createElement('script');
script.src='https://www.youtube.com/iframe_api';
script.onerror=()=>report('error');
document.head.append(script);
