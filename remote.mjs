import {obtainOutputPairing} from './mindex.output-pairing.mjs?v=5';
import {adminRpc,relayRegistration,outputDirectorySummary} from './mindex.remote-admin.mjs?v=13';
import {createPreview,createListPreview} from './remote.preview.mjs?v=3';
import {openRemote} from './mindex.remote-session.mjs?v=17';
import {setupPhoneExperience} from './remote.screen.mjs?v=5';
window.lucide?.createIcons();
const screenAwake=setupPhoneExperience();
const $=id=>document.getElementById(id);
// Composition confirmation belongs to the keyboard, never to form actions.
const composingForms=new WeakSet(),committingForms=new WeakSet();
function compositionSubmitBlocked(form){return composingForms.has(form)||committingForms.has(form);}
for(const form of [$('pairForm'),$('slidesSearch'),$('scriptureForm')]){
 const commit=()=>{committingForms.add(form);setTimeout(()=>committingForms.delete(form),0);};
 form.addEventListener('compositionstart',()=>composingForms.add(form));
 form.addEventListener('compositionend',()=>{composingForms.delete(form);commit();});
 form.addEventListener('keydown',event=>{
  if(event.key==='Enter'&&(event.isComposing||event.keyCode===229||compositionSubmitBlocked(form))){event.preventDefault();commit();}
 });
}

const currentPreview=createPreview($('current'),'현재 슬라이드'),nextPreview=createPreview($('next'),'다음 슬라이드');
let session,view=null,opening=false,ending=false,feedbackAction='',scriptureSubmission='';
let client;
if(location.origin==='https://min-dex.github.io')window.MINDEX_BACKEND='d1';
if(window.MINDEX_BACKEND==='d1'){
 if(location.protocol!=='https:'&&location.hostname!=='127.0.0.1')throw Error('D1_GATEWAY_REQUIRED');
 const [{remoteClient,edgeOrigin},{deviceFetch}]=await Promise.all([import('./mindex.edge-client.mjs'),import('./mindex.device-fetch.mjs')]);
 client=window.supabase.createClient(edgeOrigin(),'mindex-edge',{
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:deviceFetch(location.origin)}
 });
 Object.assign(client,remoteClient());
}
let adminToken=null,adminLink=null,listBusy=false,selectedOutput=null;
function getClient(){
 if(!window.supabase||!window.MINDEX_SUPABASE)throw Error('연결 준비에 실패했습니다. 페이지를 새로고침해 주세요.');
 return client ||= window.supabase.createClient(window.MINDEX_SUPABASE.url,window.MINDEX_SUPABASE.anonKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
}
function connectionForms(){
 $('pairForm').hidden=!selectedOutput||!!adminToken||!!session;
 $('adminOutputs').hidden=!!session||!!selectedOutput;
 $('pairSelection').hidden=!selectedOutput||!!session;
 $('pairTitle').textContent=selectedOutput?.title||'';
 $('chooseOutput').disabled=opening||ending;
 for(const b of $('outputList').querySelectorAll('button'))b.disabled=opening||ending;
 $('adminLogout').hidden=!adminToken||!!session;
 $('adminContext').hidden=!adminLink||!view;
 if(adminLink){$('selectedOutputTitle').textContent=view?.serviceTitle||adminLink.title;$('selectedOutputCode').textContent=adminLink.code?'코드 '+adminLink.code:'';}
 $('disconnect').hidden=!session;
 $('adminLogout').disabled=opening||ending||!!session;
}
async function releaseAdminLink(){
 const link=adminLink;adminLink=null;
 if(link)await adminRpc(client,'mindex_remote_admin',{p_action:'disconnect',p_token:link.token,p_output:link.output,p_request:link.request}).catch(()=>{});
}
async function listOutputs(){
 if(document.hidden||listBusy||opening||ending||session)return;listBusy=true;const token=adminToken;
 try{
  const data=token?await adminRpc(getClient(),'mindex_remote_admin',{p_action:'list',p_token:token}):await adminRpc(getClient(),'mindex_remote_outputs',{});
  if(token!==adminToken||opening||session)return;
  if(!Array.isArray(data.outputs))throw Error('예배 목록을 불러오지 못했어요.');
  if(selectedOutput){
   const current=data.outputs.find(o=>o.id===selectedOutput.id);
   if(current)selectedOutput=current;else{selectedOutput=null;$('code').value='';$('status').textContent='선택한 송출이 종료됐어요. 예배를 다시 선택해 주세요.';}
   connectionForms();
  }
  const list=$('outputList');
  const signature=JSON.stringify([!!token,data.outputs]);
  if(list.dataset.signature===signature)return;
  list.dataset.signature=signature;
  const existing=new Map([...list.querySelectorAll('button[data-output-id]')].map(b=>[b.dataset.outputId,b]));
  const active=new Set(data.outputs.map(o=>o.id));
  for(const [id,b] of existing)if(!active.has(id))b.remove();
  list.querySelector('p')?.remove();
  if(!data.outputs.length){const p=document.createElement('p');p.textContent='연결할 예배가 없어요. PC에서 예배 화면을 열어 주세요.';list.append(p);}
  for(const output of data.outputs){
   let button=existing.get(output.id);
   if(!button){
    button=document.createElement('button');button.type='button';button.dataset.outputId=output.id;
    const row=document.createElement('span'),title=document.createElement('span'),code=document.createElement('span'),detail=document.createElement('small');
    row.className='output-row';code.className='output-code';row.append(title,code);button.append(row,detail);
    button.onclick=()=>{if(opening||ending||session)return;const current=button.remoteOutput;if(adminToken){void connectAdmin(current);return;}selectedOutput=current;$('code').value='';$('status').textContent='';paint();$('code').focus();};
    list.append(button);
   }
   button.remoteOutput=output;
   const row=button.querySelector('.output-row'),title=row.firstElementChild,code=row.lastElementChild,detail=button.querySelector('small');
   const summary=outputDirectorySummary(output,!!token);
   title.textContent=summary.title;code.hidden=!token;code.textContent=token?(summary.code?'코드 '+summary.code:'코드 준비 중'):'';
   detail.textContent=summary.detail;
  }

 }catch(e){$('status').textContent=token?e.message:'예배 목록을 불러오지 못했어요. 연결을 확인하면 자동으로 다시 불러와요.';if(e.code==='expired'){adminToken=null;$('outputList').replaceChildren();delete $('outputList').dataset.signature;connectionForms();}}
 finally{listBusy=false;}
}
async function connectAdmin(selected){
 const output=selected.id;
 if(opening||ending||session||!adminToken)return;opening=true;paint();
 const token=adminToken,request=crypto.randomUUID();adminLink={token,output,request,title:selected.title||'예배',code:selected.code||''};
 try{
  $('status').textContent='송출 PC에 연결 중';
  const deadline=performance.now()+15000;let result;
  do{
   result=await adminRpc(client,'mindex_remote_admin',{p_action:'connect',p_token:token,p_output:output,p_request:request});
   if(result.ready)break;
   await new Promise(resolve=>setTimeout(resolve,500));
  }while(performance.now()<deadline&&adminToken===token);
  if(!result.ready||adminToken!==token)throw Error('송출 PC의 응답이 없어요. 다시 선택해 주세요.');
  session=await openRemote({client,registration:relayRegistration(result.secret),onClose:()=>{void releaseAdminLink();reset();},onSlides:renderSlides,onState:state,onStatus:s=>{$('status').textContent=s;paint();},onResult:remoteResult});
  $('disconnect').hidden=false;
 }catch(e){await releaseAdminLink();$('status').textContent=e.message;}
 finally{opening=false;paint();}
}
$('adminLogout').onclick=async()=>{
 if(opening||ending||session)return;const token=adminToken;adminToken=null;$('outputList').replaceChildren();delete $('outputList').dataset.signature;ending=true;paint();
 try{await adminRpc(client,'mindex_remote_admin',{p_action:'logout',p_token:token});$('status').textContent='관리자 접속 종료';}
 catch(e){$('status').textContent=e.message;}finally{ending=false;paint();void listOutputs();}
};
$('chooseOutput').onclick=()=>{if(opening||ending)return;selectedOutput=null;$('code').value='';$('status').textContent='';paint();void listOutputs();};
setInterval(listOutputs,3000);
window.addEventListener('pagehide',event=>{if(event.persisted)return;const token=adminToken;adminToken=null;if(token)void adminRpc(client,'mindex_remote_admin',{p_action:'logout',p_token:token}).catch(()=>{});});
function reset(){closeSlides();clearTimeout(slidesTimer);slidesData=null;jumpPending=false;session=null;selectedOutput=null;state(null);$('disconnect').hidden=true;$('code').value='';$('scriptureQuery').value='';$('scriptureFeedback').textContent='';feedbackAction='';scriptureSubmission='';paint();}
function paint(){
 connectionForms();
 screenAwake.update({active:!!session?.connected,visible:!document.hidden});
 const usable=session?.usable&&!document.hidden;
 if(digits&&!canNumberJump())clearDigits();
 $('allSlidesOpen').disabled=$('slidesOpen').disabled=!usable||!view?.allowed?.includes('jump');
 paintSlides(usable);
 const group=selectedMedia?.key===view?.catalogKey?selectedMedia:null;
 const liveGroup=!group||(view.index>=group.index&&view.index<=group.endIndex);
 const audioActive=view?.audioActive??view?.allowed?.includes('pause');
 const videoActive=view?.video?.status==='playing';
 const audioAvailable=view?.media?.audio??view?.allowed?.includes('play');
 $('audioControls').hidden=!(audioActive||(group?.audio??(liveGroup&&audioAvailable)));
 $('videoControls').hidden=!(videoActive||(group?.video??(liveGroup&&(view?.media?.video||view?.video))));
 $('audioBrowseHint').hidden=liveGroup||audioActive;
 $('videoBrowseHint').hidden=liveGroup||videoActive;
 $('music').hidden=!$('audioBrowseHint').hidden;
 $('videoStatus').hidden=!$('videoBrowseHint').hidden;
 for(const button of document.querySelectorAll('[data-action]')){
  const ownerAvailable=liveGroup||(button.closest('#audioControls')?audioActive:button.closest('#videoControls')?videoActive:true);
  button.disabled=!usable||!ownerAvailable||!view?.allowed?.includes(button.dataset.action);
 }
 const query=$('scriptureQuery').value.trim();
 $('scriptureShow').disabled=!usable||!view?.allowed?.includes('scripture-show')||!query;
 const scriptureAction=view?.scriptureSave==='failed'&&scriptureSubmission===query?'다시 송출':'말씀 송출';
 if($('scriptureShow').textContent!==scriptureAction)$('scriptureShow').textContent=scriptureAction;
 $('connect').disabled=opening||ending||!!session;
 $('code').readOnly=opening||ending||!!session;
 $('disconnect').disabled=ending;
 $('backOutputs').disabled=ending||opening;
}
function state(value){
 if(digits&&(value?.catalogKey!==view?.catalogKey||value?.total!==view?.total||value?.index!==view?.index))clearDigits();
 view=value;$('controller').hidden=!value;
 $('controller').dataset.outputState=value?.outputState||'';
 const saveStatus={saving:'말씀 저장 중…',saved:'말씀 저장됨',failed:'말씀 저장 실패 · 주소를 확인하고 다시 송출해 주세요.'}[value?.scriptureSave]||'';
 if($('scriptureSaveStatus').textContent!==saveStatus)$('scriptureSaveStatus').textContent=saveStatus;
 if(!value){currentPreview('','');nextPreview('','');$('nextPreview').open=false;$('nextTitle').textContent='마지막 슬라이드';return paint();}
 $('pairForm').hidden=true;$('position').textContent=value.outputState==='standby'?'송출 대기':value.outputState==='starting'?'송출 준비 중':`${value.index+1} / ${value.total}`;
 $('phonePosition').textContent=$('position').textContent;
 currentPreview(value.previewCurrent,value.transparent?'투명':value.blank?'암전 중':value.current||'내용 없음');nextPreview(value.previewNext,value.next||'마지막 슬라이드');
 $('nextTitle').textContent=value.nextTitle||String(value.next||'마지막 슬라이드').split('\n')[0].slice(0,200);
 $('music').textContent=value.music;
 $('scriptureStatus').textContent=value.liveReference||'송출 중인 실시간 말씀 없음';
 $('videoStatus').textContent=value.video ? ({playing:'재생 중',paused:'일시정지',ended:'재생 완료',blocked:'PC에서 재생 허용 필요',loading:'영상 준비 중',error:'영상 재생 실패'}[value.video.status]||'영상 상태 확인 중') : '연결된 영상 없음';
 $('outputStop').hidden=!value.allowed?.includes('output-stop')&&!value.allowed?.includes('output-start')&&value.outputState!=='starting';
 $('outputStop').dataset.action=value.outputState==='standby'||value.outputState==='starting'?'output-start':'output-stop';
 $('outputStop').querySelector('span').textContent=value.outputState==='starting'?'송출 준비 중':value.outputState==='standby'?'송출 시작':'송출 종료';
 const launchIcon=$('outputStop').querySelector('svg,i');
 const launchName=value.outputState==='standby'||value.outputState==='starting'?'screen-share':'screen-share-off';
 if(launchIcon&&!launchIcon.classList.contains('lucide-'+launchName)){
  const icon=document.createElement('i');icon.dataset.lucide=launchName;launchIcon.replaceWith(icon);window.lucide?.createIcons({root:$('outputStop')});
 }
 $('outputPin').dataset.action=value.alwaysOnTop?'output-unpin':'output-pin';$('outputPin').setAttribute('aria-pressed',String(!!value.alwaysOnTop));
 $('transparent').dataset.action=value.transparent?'untransparent':'transparent';$('transparent').setAttribute('aria-pressed',String(!!value.transparent));
 $('transparent').querySelector('span').textContent=value.transparent?'투명 해제':'투명';
 $('blank').setAttribute('aria-pressed',String(!!value.blank));
 $('blank').dataset.action=value.blank?'unblank':'blank';$('blank').querySelector('span').textContent=value.blank?'암전 해제':'암전';
 const icon=value.blank?'eye':'eye-off';
 if($('blank').querySelector('[data-lucide]')?.getAttribute('data-lucide')!==icon){
  $('blank').querySelector('[data-lucide]')?.remove();
  const glyph=document.createElement('i');glyph.dataset.lucide=icon;$('blank').prepend(glyph);window.lucide?.createIcons({root:$('blank')});
 }
 paint();
}
const slidePreviews=[];
let slidesData=null,slidesLoading=false,slidesTimer=null,jumpPending=false,slidesMode='groups',selectedGroup=null;
let selectedMedia=null,orderDirectory=null,slideListTrigger=null;
function browseOrder(item,focus=false){
 if(!session?.usable||!item||orderDirectory?.key!==view?.catalogKey)return;
 selectedMedia={...item,endIndex:item.endIndex??item.index,key:orderDirectory.key};
 selectedGroup=item.index;slidesReturnIndex=item.index;slidesFocusRequested=focus;slidesMode='slides';
 $('slidesQuery').value='';void loadSlides();
}
$('orderPicker').onchange=e=>browseOrder(orderDirectory?.items.find(item=>item.index===Number(e.target.value)));
$('orderLive').onclick=()=>browseOrder(orderDirectory?.items.find(item=>item.index<=view.index&&view.index<=(item.endIndex??item.index)),true);
let slidesDraftRevision=0,requestedSlidesDraft=null,slidesBatch=null,slidesFocusRequested=false,slidesReturnIndex=0;
$('slidesQuery').addEventListener('input',()=>{slidesDraftRevision++;slidesBatch=null;slidesData=null;slidesLoading=false;clearTimeout(slidesTimer);$('slidesStatus').textContent='검색을 눌러 새 목록을 받아 주세요.';paint();});
function paintSlides(usable){
 if($('slidesPanel').hidden)return;
 const fullPage=slidesMode==='all'&&slidesData?.mode==='slides';
 $('slidePages').hidden=!fullPage;
 if(fullPage){
  const ready=usable&&!slidesLoading&&!jumpPending&&slidesData.key===view?.catalogKey;
  $('slidePagePrev').disabled=!ready||slidesData.offset<=0;
  $('slidePageNext').disabled=!ready||slidesData.offset+slidesData.items.length>=slidesData.total;
 }
 const directoryReady=!!orderDirectory&&orderDirectory.key===view?.catalogKey;
 $('orderTools').hidden=!directoryReady;
 $('orderPicker').disabled=!usable||jumpPending;
 $('orderLive').disabled=!usable||jumpPending||!directoryReady||!orderDirectory.items.some(item=>item.index<=view.index&&view.index<=(item.endIndex??item.index));
 const current=!!slidesData&&slidesData.key===view?.catalogKey;
 for(const b of $('slidesList').querySelectorAll('button')){
  b.disabled=!usable||!current||slidesLoading||jumpPending;
  b.setAttribute('aria-current',String(slidesData?.mode==='groups'?Number(b.dataset.index)<=view?.index&&view?.index<=Number(b.dataset.endIndex):Number(b.dataset.index)===view?.index));
 }
 if(!usable)$('slidesStatus').textContent='연결 확인 중 · 이동 잠김';
 else if(current&&$('slidesStatus').textContent==='연결 확인 중 · 이동 잠김')$('slidesStatus').textContent=slidesData.mode==='groups'?'예배 순서를 선택하세요.':'원하는 슬라이드를 선택하세요.';
 else if(slidesData&&!current)$('slidesStatus').textContent='슬라이드가 변경됐어요. 검색을 눌러 새 목록을 받아 주세요.';
}
async function loadSlides(offset=0,atCurrent=false){
 if(!session?.usable)return;
 const batch={revision:slidesDraftRevision,query:$('slidesQuery').value,mode:slidesMode,groupIndex:selectedGroup,key:selectedMedia?.key??slidesData?.key,items:[],offset,atCurrent};
 requestedSlidesDraft=batch;slidesBatch=batch;slidesLoading=true;
 $('slidesStatus').textContent='불러오는 중…';paint();void requestSlideBatch(batch);
}
async function requestSlideBatch(batch){
 clearTimeout(slidesTimer);
 const fail=message=>{if(slidesBatch!==batch)return;slidesBatch=null;slidesLoading=false;clearTimeout(slidesTimer);$('slidesStatus').textContent=message;paint();};
 slidesTimer=setTimeout(()=>fail('목록을 받지 못했어요. 검색을 눌러 다시 시도해 주세요.'),5000);
 try{await session.requestSlides({offset:batch.offset,query:batch.query,mode:batch.mode,groupIndex:batch.groupIndex,key:batch.key,atCurrent:batch.atCurrent});}
 catch(e){fail(e.message);}
}
function renderSlides(data){
 if($('slidesPanel').hidden||!data||!Array.isArray(data.items)||requestedSlidesDraft?.revision!==slidesDraftRevision||requestedSlidesDraft?.query!==$('slidesQuery').value)return;
 const batch=slidesBatch;
 if(!batch)return;
 if((!batch.atCurrent&&data.offset!==batch.offset)||(batch.items.length&&(data.key!==batch.key||data.total!==batch.total||data.mode!==batch.responseMode))){
  clearTimeout(slidesTimer);slidesBatch=null;slidesLoading=false;slidesData=null;$('slidesStatus').textContent='목록이 변경됐어요. 검색을 눌러 다시 받아 주세요.';paint();return;
 }
 if(batch.mode!=='all'){
  batch.key=data.key;batch.total=data.total;batch.responseMode=data.mode;batch.items.push(...data.items);
  batch.offset+=data.items.length;
  if(batch.offset<data.total&&data.items.length){$('slidesStatus').textContent=`불러오는 중… ${batch.offset} / ${data.total}`;void requestSlideBatch(batch);return;}
  if(batch.offset!==data.total){clearTimeout(slidesTimer);slidesBatch=null;slidesLoading=false;$('slidesStatus').textContent='목록을 받지 못했어요. 다시 검색해 주세요.';paint();return;}
  data={...data,offset:0,items:batch.items};
 }
 slidesBatch=null;
 if(batch.mode==='all'){
  $('slidePageRange').textContent=data.total?`${data.offset+1}–${data.offset+data.items.length} / ${data.total}`:'0 / 0';
 }
 clearTimeout(slidesTimer);slidesLoading=false;slidesData=data;
 for(const preview of slidePreviews.splice(0))preview.dispose();
 if(data.mode==='groups'){
  orderDirectory=data;
  const prompt=new Option('순서 선택','');prompt.disabled=true;
  $('orderPicker').replaceChildren(prompt,...data.items.map(item=>new Option(item.title,String(item.index))));
 }
 $('orderPicker').value=data.mode==='slides'&&selectedMedia?String(selectedMedia.index):'';
 const list=$('slidesList');
 const restoreFocus=slidesFocusRequested&&(document.activeElement===document.body||list.contains(document.activeElement)||document.activeElement===$('orderLive')||document.activeElement===$('slideGroups'));
 list.replaceChildren();list.classList.toggle('groups',data.mode==='groups');$('slideGroups').hidden=data.mode==='groups'||batch.mode==='all';let group='';
 for(const item of data.items){
  if(data.mode==='groups'){
   const button=document.createElement('button'),label=document.createElement('span'),count=document.createElement('small');
   button.type='button';button.dataset.index=item.index;button.dataset.endIndex=item.endIndex??item.index;label.textContent=item.title;count.textContent=`${item.count}장`;button.append(label,count);list.append(button);
   button.onclick=()=>browseOrder(item,true);continue;
  }
  if((item.groupKey||item.group)!==group){const h=document.createElement('h3');h.textContent=item.group;list.append(h);group=item.groupKey||item.group;}
  const b=document.createElement('button'),mini=document.createElement('div'),label=document.createElement('span');
  b.type='button';b.dataset.index=item.index;mini.className='slide-preview';label.textContent=`${item.index+1}. ${item.title}`;
  b.append(mini,label);list.append(b);if(item.preview){slidePreviews.push(createListPreview(mini,`${item.index+1}번 슬라이드`,item.preview,item.text));}
  else{mini.classList.add('slide-text-preview');const excerpt=document.createElement('span');excerpt.textContent=item.text||item.title;mini.append(excerpt);}
  if(item.matchLine){
   const line=document.createElement('small');
   line.className='match-line';line.textContent=item.matchLine;b.append(line);
  }
  b.onclick=()=>jumpSlide(item.index,data.key,$('slidesStatus'));
 }
 if(restoreFocus){
  const target=data.mode==='groups'?list.querySelector(`[data-index="${slidesReturnIndex}"]`):(list.querySelector('[data-index="'+view.index+'"]')||list.querySelector('button'));
  (target||$('slidesQuery')).focus();
 }
 slidesFocusRequested=false;
 $('slidesStatus').textContent=data.total?(data.mode==='groups'?'예배 순서를 선택하세요.':'원하는 슬라이드를 선택하세요.'):'검색 결과가 없어요.';
 paint();
}
function remoteResult(r){
 const input=$('scriptureQuery');
 if(feedbackAction==='scripture-show'&&r.ok&&document.activeElement===input&&input.value.trim()===scriptureSubmission) input.blur();
 $(['scripture-show','sermon-title'].includes(feedbackAction)?'scriptureFeedback':'result').textContent=feedbackAction==='scripture-show'&&r.ok?'':r.message;
 if(jumpPending){jumpPending=false;$('slidesStatus').textContent=r.message;}
 paint();
}
function closeSlides(){
 selectedMedia=null;orderDirectory=null;$('orderPicker').replaceChildren();
 $('slidesPanel').hidden=true;slideListTrigger?.setAttribute('aria-expanded','false');
 clearTimeout(slidesTimer);slidesLoading=false;slidesData=null;slidesBatch=null;slidesFocusRequested=false;
 for(const preview of slidePreviews.splice(0))preview.dispose();$('slidesList').replaceChildren();
}
function openSlideList(trigger, mode){
 if(!$('slidesPanel').hidden&&slideListTrigger===trigger){closeSlides();paint();return;}
 closeSlides();slideListTrigger=trigger;
 $('slidesPanel').hidden=false;trigger.setAttribute('aria-expanded','true');$('slidesQuery').value='';slidesMode=mode;selectedGroup=null;
 void loadSlides(0,mode==='all');
}
$('allSlidesOpen').onclick=()=>openSlideList($('allSlidesOpen'),'all');
$('slidesOpen').onclick=()=>openSlideList($('slidesOpen'),'groups');
$('slidesClose').onclick=()=>{closeSlides();paint();slideListTrigger?.focus();};
$('slidePagePrev').onclick=()=>void loadSlides(Math.max(0,slidesData.offset-slidesData.pageSize));
$('slidePageNext').onclick=()=>void loadSlides(slidesData.offset+slidesData.pageSize);
$('slideGroups').onclick=()=>{selectedMedia=null;slidesFocusRequested=true;slidesMode='groups';selectedGroup=null;$('slidesQuery').value='';void loadSlides();};
$('slidesSearch').onsubmit=e=>{e.preventDefault();if(compositionSubmitBlocked(e.currentTarget))return;selectedMedia=null;slidesMode=$('slidesQuery').value.trim()?'slides':slideListTrigger===$('allSlidesOpen')?'all':'groups';selectedGroup=null;void loadSlides(0,slidesMode==='all');};
$('pairForm').addEventListener('submit',async e=>{
 e.preventDefault();if(compositionSubmitBlocked(e.currentTarget)||opening||ending||session||!selectedOutput)return;const chosen=selectedOutput,code=$('code').value.trim();opening=true;paint();$('result').textContent='';
 try{
  if(!window.supabase||!window.MINDEX_SUPABASE)throw Error('연결 준비에 실패했습니다. 페이지를 새로고침해 주세요.');
  client=getClient();
  const entry=await adminRpc(client,'mindex_remote_entry',{p_code:code});
  if(entry.kind==='admin'){
   adminToken=entry.token;$('code').value='';
   selectedOutput=null;opening=false;await connectAdmin(chosen);return;
  }
  if(entry.kind!=='guest')throw Error('연결 응답을 확인할 수 없어요.');
  $('disconnect').textContent='원격 연결 종료';
  const registration=await obtainOutputPairing(client,code,chosen.id);
  session=await openRemote({client,registration,onClose:reset,onSlides:renderSlides,onState:state,onStatus:s=>{$('status').textContent=s;paint();},onResult:remoteResult});
  $('disconnect').hidden=false;
 }catch(e){$('status').textContent=e.message;}finally{opening=false;paint();void listOutputs();}
});
async function disconnectController(){
 if(ending||opening)return;ending=true;const old=session;session=null;paint();
 try{await old?.end();await releaseAdminLink();}finally{ending=false;}
 reset();if(adminToken){$('status').textContent='예배를 선택해 주세요.';void listOutputs();}
}
$('disconnect').onclick=disconnectController;
$('backOutputs').onclick=disconnectController;
let digits='',digitTimer;
function clearDigits(){
 clearTimeout(digitTimer);
 digits='';
 $('numberJump').hidden=true;
}
function canNumberJump(){
 return session?.usable&&!document.hidden&&!jumpPending&&view?.catalogKey&&view.total>0&&
  view.allowed?.includes('jump')&&!['standby','starting'].includes(view.outputState);
}
async function jumpSlide(index,key,status){
 if(!session?.usable||jumpPending||key!==view?.catalogKey)return;
 feedbackAction='';jumpPending=true;status.textContent='이동 중…';paint();
 try{await session.command('jump',{index,key});}catch(e){jumpPending=false;status.textContent=e.message;paint();}
}
function numberKey(event){
 const digit=/^[0-9]$/.test(event.key);
 if(!digit&&!(digits&&['Backspace','Escape','Enter'].includes(event.key)))return false;
 if(!canNumberJump()){clearDigits();return false;}
 event.preventDefault();
 if(event.repeat)return true;
 if(event.key==='Escape'){clearDigits();return true;}
 if(digit)digits+=event.key;
 if(event.key==='Backspace')digits=digits.slice(0,-1);
 if(!digits){clearDigits();return true;}
 const n=Number(digits),valid=Number.isSafeInteger(n)&&n>=1&&n<=view.total;
 if(event.key==='Enter'&&valid){
  clearDigits();
  void jumpSlide(n-1,view.catalogKey,$('result'));
  return true;
 }
 const prompt=$('numberJump');
 prompt.textContent=valid?digits+'번 · Enter로 이동 · Esc 취소':'1~'+view.total+' 사이의 번호를 입력하세요';
 prompt.hidden=false;
 prompt.focus({preventScroll:true});
 clearTimeout(digitTimer);
 digitTimer=setTimeout(clearDigits,5000);
 return true;
}
window.addEventListener('blur',clearDigits);
document.addEventListener('pointerdown',clearDigits,true);
$('numberJump').addEventListener('blur',clearDigits);
const stepKeys=new Map([['ArrowLeft','prev'],['PageUp','prev'],['ArrowRight','next'],['PageDown','next']]);
function stepButton(action){
 if(!session?.usable||document.hidden||['standby','starting'].includes(view?.outputState))return;
 const button=document.querySelector('.slide-stepper [data-action="'+action+'"]');
 if(button&&!button.disabled&&button.getClientRects().length)return button;
}
document.addEventListener('keydown',event=>{
 const action=stepKeys.get(event.key);
 if(event.defaultPrevented||event.isComposing||event.keyCode===229||
    event.ctrlKey||event.altKey||event.metaKey||event.shiftKey)return;
 if(event.target.closest?.('input,textarea,select,[role="textbox"],[role="slider"],[role="combobox"],dialog')||
    event.target.isContentEditable||document.querySelector('dialog[open]'))return;
 if(numberKey(event)||!action)return;
 clearDigits();
 const button=stepButton(action);
 if(!button)return;
 event.preventDefault();
 if(!event.repeat)button.click();
});

// Only a deliberate horizontal touch on the live preview can step the output.
const livePreview=$('current');
let swipe=null;
livePreview.addEventListener('pointerdown',event=>{
 swipe=null;
 if(event.pointerType!=='touch'||!event.isPrimary||!session?.usable)return;
 swipe={id:event.pointerId,x:event.clientX,y:event.clientY,time:event.timeStamp,session,index:view?.index,key:view?.catalogKey};
});
livePreview.addEventListener('pointercancel',()=>{swipe=null;});
livePreview.addEventListener('pointerup',event=>{
 const start=swipe;
 swipe=null;
 if(!start||start.id!==event.pointerId||start.session!==session||start.index!==view?.index||
    start.key!==view?.catalogKey||event.timeStamp-start.time>800)return;
 const dx=event.clientX-start.x,dy=event.clientY-start.y;
 if(Math.abs(dx)>=60&&Math.abs(dx)>2*Math.abs(dy))stepButton(dx<0?'next':'prev')?.click();
});
for(const button of document.querySelectorAll('[data-action]'))button.onclick=async()=>{
 if(button.dataset.action==='output-stop'&&!confirm('송출을 종료할까요?'))return;
 feedbackAction=button.dataset.action;const feedback=$(['scripture-show','sermon-title'].includes(feedbackAction)?'scriptureFeedback':'result');
 try{const promise=session.command(button.dataset.action);feedback.textContent='처리 중…';paint();await promise;}catch(e){feedback.textContent=e.message;}paint();
};
$('scriptureQuery').addEventListener('input',paint);
$('scriptureForm').onsubmit=async event=>{
 event.preventDefault();if(compositionSubmitBlocked(event.currentTarget)||$('scriptureShow').disabled)return;
 feedbackAction='scripture-show';
 scriptureSubmission=$('scriptureQuery').value.trim();
 try{const promise=session.command('scripture-show',{query:scriptureSubmission});$('scriptureFeedback').textContent='말씀을 불러오는 중…';paint();await promise;}
 catch(error){$('scriptureFeedback').textContent=error.message;}paint();
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)session?.suspend();else{session?.refresh();void listOutputs();}paint();});
window.addEventListener('offline',()=>{session?.offline();paint();});
window.addEventListener('online',()=>{session?.refresh();paint();void listOutputs();});
window.addEventListener('pagehide',event=>{if(event.persisted)session?.suspend();else session?.close();});
window.addEventListener('pageshow',event=>{if(event.persisted){session?.refresh();paint();}});
setInterval(paint,250);
paint();
void listOutputs();
