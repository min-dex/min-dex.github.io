"""Compare rendered controller thumbnails against the mounted output layer offline."""
import os
os.environ["MINDEX_SMOKE_OFFLINE"] = "1"
from smoke_app import launch_chromium, start_local_app_server, sync_playwright

COMPARE = r"""async () => {
  const stage=document.createElement('main'), host=document.createElement('div');
  stage.id='presenterOutputRoot';
  stage.className='presenter-output-root';
  host.style.cssText='position:fixed;left:0;top:0;width:320px;height:180px;--presenter-preview-scale:0.166666667';
  document.body.append(stage,host);
  const image=new URL('assets/presenter/church-logo-white.png',location.href).href;
  const video=new URL('tests/fixtures/praise-background.webm',location.href).href;
  const news='① 일정 안내\n- 오후 2시';
  const rows=[
    ['blank','blank','blank',{}],
    ['blackout','blank','blank',presenterSafetyBlankSlide('black')],
    ['transparent','blank','blank',presenterSafetyBlankSlide('transparent')],
    ['instrumental','blank','blank',{type:'blank',songInstrumental:true,praiseTransitionBlank:true}],
    ['title','title','center_text',{title:'예배',text:'예배'}],
    ['plain','plain_text','center_text',{text:'안내 문구'}],
    ['freeform','freeform','center_text',{text:'자유 문구\n두 번째 줄'}],
    ['title-content','title_content','center_text',{title:'대표기도',bodyText:'담당자'}],
    ['title-assignee','title_assignee','lower_bar_text',{orderTitle:'특송',contentTitle:'제목',assignee:'성가대'}],
    ['sermon','title_assignee','lower_bar_text',{type:'title-assignee',sectionKey:'sermon',title:'제목',contentTitle:'제목',sermonSubtitle:'부제',assignee:'설교자'}],
    ['liturgical-body','body_text','center_text',{title:'신앙고백',text:'첫 줄\n둘째 줄'}],
    ['announcement','body_text','center_text',{type:'liturgical-body',sectionKey:'announcements',title:'광고',text:news,
      announcementItems:presenterAnnouncementItems(news),announcementRegions:{welcome:'환영합니다',news,footer:'안내'}}],
    ['lyrics','praise','lower_bar_text',{sectionKey:'praise',text:'첫 번째 줄\n다음 줄',songPosition:{title:'곡명',labels:['V1','C'],index:0}}],
    ['song-title','praise','lower_bar_text',{title:'곡명',text:'곡명',sectionHeading:'찬양',sectionKey:'praise'}],
    ['offering','title_assignee','lower_bar_text',{type:'title-assignee',orderTitle:'봉헌찬양',contentTitle:'곡명',songTitle:'곡명',songDetail:'원제'}],
    ['live','scripture_text','lower_bar_text',{live:true,type:'scripture',title:'요 1:1',text:'실시간 본문',scriptureContext:'citation-chromakey',citationBodyText:'실시간 본문'}],
    ['reading','scripture_reading','center_text',{title:'성경봉독',text:'봉독자'}],
    ['scripture','scripture_text','lower_bar_text',{title:'요 1:1',text:'1 봉독 본문',translationLabel:'역본',scriptureContext:'reading',outputContext:'clean'}],
    ['citation','scripture_text','lower_bar_text',{type:'scripture',title:'요 1:1',text:'요 1:1  인용 본문',scriptureContext:'citation'}],
    ['union-background','praise','lower_bar_text',{type:'lyrics',text:'배경 확인'}],
    ['ready','plain_text','center_text',{presenterRole:'waiting_loop',readyServiceName:'주일예배'}],
    ['image','image','media',{imageSrc:image}],
    ['score','image','media',{sourceType:'score',imageSrc:image}],
    ['video','video','media',{videoSrc:video,playback:{muted:true,autoplay:false}}],
    ['audio','audio','file',{}],
    ['reference','freeform','file',{title:'참고 자료'}],
    ['file','file','file',{title:'자료 화면',asset:{name:'자료.pdf'}}],
  ];
  const tick=()=>new Promise(requestAnimationFrame);
  const failures=[], types=new Set(), layouts=new Set();
  const snapshot=root=>{
    const box=root.getBoundingClientRect();
    return [...root.querySelectorAll('.presenter-slide, .presenter-slide *')].filter(el=>
      !el.matches('.presenter-output-background-video') && (el.matches('img,video,.presenter-slide') ||
       [...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))).map(el=>{
        const r=el.getBoundingClientRect(), s=getComputedStyle(el);
        return [el.className,el.textContent.trim().replace(/\s+/g,' '),s.visibility,s.display,s.color,s.fontWeight,s.fontFamily,s.fontSize,s.textAlign,el.dataset.verseNo,
          (el.getAttribute('src')||'').split('#')[0],
          ...[r.left-box.left,r.top-box.top,r.width,r.height].map(x=>x*1920/box.width)];
      });
  };
  let count=0;
  for(const mode of ['clean','chromakey']){
    const svc={id:'parity-'+mode,type_id:'friday',date:'2027-01-01',source_ref:{presenter_output_context:mode}};
    state.services=[svc];
    const boardKey=slide=>presenterControlBoardKey(svc,[slide],false,mode==='chromakey',false);
    const longText=word=>'가'.repeat(70)+word+'나'.repeat(40);
    if(boardKey({text:longText('전')})===boardKey({text:longText('후')}))throw Error('mid-text edit missed');
    if(boardKey({sermonSubtitle:'전'})===boardKey({sermonSubtitle:'후'}))throw Error('subtitle edit missed');
    for(const [name,elementType,layout,fields] of rows){
      svc.id=name==='union-background'?'99df9e1b-1716-41fb-9ea0-f5ca4c99ee45':'parity-'+mode;
      types.add(elementType); layouts.add(layout);
      if(name==='citation')fields.scriptureContext=mode==='clean'?'citation':'citation-chromakey';
      const [slide]=normalizePresenterSlidesForServiceOutput([{id:mode+name,type:name,elementType,layout,...fields}],svc);
      const compare=async (current,label)=>{
        if(current!==slide && boardKey(current)===boardKey(slide))throw Error('stale board '+label);
        const payload={serviceId:svc.id,serviceType:svc.type_id,serviceDate:svc.date,slides:[current],index:0,
          backgroundImages:presenterBackgroundSourcesForService(svc,{includeChromakeyCleanSlides:true}),chromakey:mode==='chromakey'};
        host.innerHTML=renderPresenterSlideMiniPreview(current,svc.id);
        const canvas=host.querySelector('.svc-slide-mini-canvas');
        canvas.getBoundingClientRect();
        await document.fonts.ready;
        fitPresenterPreviewCanvas(canvas);
        renderPresenterOutput(payload);
        const expectedKey=presenterOutputFrameKey(payload,current,presenterOutputFrameStateForSlide(current,payload));
        for(let i=0;i<90;i++){
          await tick();
          if(stage.querySelector('.is-active')?.dataset.presenterFrameKey===expectedKey)break;
        }
        const output=stage.querySelector('.presenter-output-layer.is-active');
        if(output?.dataset.presenterFrameKey!==expectedKey) throw Error('missing output '+label);
        if(name==='scripture' && mode==='clean'){
          for(const root of [canvas,output]){
            const heads=root.querySelectorAll('.presenter-scripture-reading-ref,.presenter-scripture-reading-version');
            if(heads.length!==2||[...heads].some(h=>getComputedStyle(h).fontWeight!=='600'))throw Error('reading header weights');
            if(getComputedStyle(root.querySelector('.presenter-scripture-reading-text')).fontWeight!=='700')throw Error('reading text');
          }
        }
        if(name==='scripture' && mode==='clean'){
          const sample=document.createElement('div');
          sample.className='presenter-output-root no-chromakey';
          sample.innerHTML=renderPresenterSlideFrame(current,{serviceDate:svc.date,noChromakey:true,annualStyles:{scripture:{headerWeight:500,bodyWeight:600}}});
          host.append(sample);
          if(getComputedStyle(sample.querySelector('.presenter-scripture-reading-ref')).fontWeight!=='500'||getComputedStyle(sample.querySelector('.presenter-scripture-reading-text')).fontWeight!=='600')throw Error('annual reading override');
          sample.remove();
        }
        if(name==='ready' && mode==='clean'){
          for(const root of [canvas,output]){
            const message=root.querySelector('.presenter-slide--fullscreen-2027 .presenter-ready-screen-message');
            if(!message || !message.textContent.includes('잠시 후'))throw Error('missing fullscreen greeting');
          }
          const sample=document.createElement('div');
          sample.innerHTML=renderPresenterSlideFrame(current,{serviceDate:svc.date,noChromakey:true,annualStyles:{ready:{color:'#562211'}}});
          host.append(sample);
          if(getComputedStyle(sample.querySelector('.presenter-ready-screen-message')).color!=='rgb(86, 34, 17)')throw Error('annual greeting');
          sample.remove();
        }
        const a=snapshot(canvas),b=snapshot(output);
        count++;
        if(!a.length||a.length!==b.length||canvas.classList.contains('no-chromakey')!==stage.classList.contains('no-chromakey')){
          failures.push([mode,label,a.length,b.length,canvas.className,stage.className]);return;
        }
        for(let i=0;i<a.length;i++){
          if(a[i].some((v,k)=>k<11?v!==b[i][k]:Math.abs(v-b[i][k])>2)){
            failures.push([mode,label,a[i],b[i]]);break;
          }
        }
      };
      await compare(slide,name);
      if(name==='song-title')await compare({...slide,songTitleContent:{title:'곡명',detail:'새찬송가 38장',detailKind:'hymn'}},'hymn edit');
      if(name==='lyrics')await compare({...slide,formLabel:'V2',songPosition:{...slide.songPosition,index:1}},'verse edit');
      if(name==='scripture')await compare({...slide,translationLabel:'다른 역본',scriptureReadingFinal:true},'reading edit');
      if(name==='ready')await compare({...slide,readyServiceName:'수요예배'},'ready edit');
      if(name==='announcement'&&mode==='clean')await compare({...slide,announcementRegions:{...slide.announcementRegions,footer:'변경된 안내'}},'footer edit');
    }
  }
  for(const type of Object.values(PRESENTER_ELEMENT_TYPES))if(!types.has(type))throw Error('untested type '+type);
  for(const layout of Object.values(PRESENTER_SLIDE_LAYOUTS))if(!layouts.has(layout))throw Error('untested layout '+layout);
  return {count,failures};
}"""
server, url = start_local_app_server()
try:
    with sync_playwright() as p:
        for engine in ("chromium","webkit"):
            browser = launch_chromium(p) if engine=="chromium" else p.webkit.launch()
            page = browser.new_page(viewport={"width":1920,"height":1080},reduced_motion="reduce")
            page.route("**/*",lambda route: route.continue_() if route.request.url.startswith(url.rsplit('/',1)[0]+'/') else route.abort())
            page.goto(url+"?mindexSmokeRaw=1")
            page.wait_for_function("typeof renderPresenterSlideMiniPreview==='function'&&!document.body.classList.contains('ui-booting')")
            result=page.evaluate(COMPARE)
            print(engine,result,flush=True)
            browser.close()
            assert not result["failures"]
finally:
    server.shutdown()
