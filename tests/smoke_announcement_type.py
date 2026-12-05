"""Announcement stage typography and independent overflow fit, without output windows."""
import os
os.environ['MINDEX_SMOKE_OFFLINE']='1'
from smoke_app import launch_chromium,start_local_app_server,sync_playwright
server,url=start_local_app_server()
try:
 with sync_playwright() as p:
  for engine in ('chromium','webkit'):
   browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
   page=browser.new_page(viewport={'width':1920,'height':1080})
   page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url.rsplit('/',1)[0]+'/') else r.abort())
   page.goto(url+'?mindexSmokeRaw=1')
   page.wait_for_function("typeof renderPresenterSlideFrame==='function'&&!document.body.classList.contains('ui-booting')")
   print(engine,page.evaluate('''async()=>{
    await document.fonts.ready;
    const check=(ok,message)=>{if(!ok)throw Error(message)};
    const regions={welcome:'오늘도 **환영**합니다.',news:'① **이번 주** 모임 안내',footer:'함께 기도해 주세요.'};
    const slide={type:'liturgical-body',layout:'center_text',elementType:'body_text',sectionKey:'announcements',title:'광고',announcementRegions:regions,announcementItems:presenterAnnouncementItems(regions.news)};
    refs.detailPane.innerHTML='<div id="type-stage" class="presenter-output-root no-chromakey" style="position:relative;width:1920px;height:1080px">'+renderPresenterSlideFrame(slide,{noChromakey:true})+'</div>';
    const stage=document.querySelector('#type-stage');
    for(const width of [1920,960]) {
     stage.style.width=width+'px';stage.style.height=(width*9/16)+'px';
     const scale=width/1920;
     const sizes=()=>[...stage.querySelectorAll('.presenter-announcement-region')].map(e=>parseFloat(getComputedStyle(e).fontSize));
     fitPresenterSongTitleText(stage);
     const actual=sizes();
     [50,60,50].forEach((size,i)=>check(Math.abs(actual[i]-size*scale)<.1,'region size '+i+': '+actual));
     for(const region of stage.querySelectorAll('.presenter-announcement-region')) {
      check(getComputedStyle(region).fontWeight==='600','region weight');
      check(region.scrollHeight<=region.clientHeight+1&&region.scrollWidth<=region.clientWidth+1,'region clipped');
     }
     for(const strong of stage.querySelectorAll('strong'))check(getComputedStyle(strong).fontWeight==='800','emphasis weight');
     check(Math.abs(parseFloat(getComputedStyle(stage.querySelector('.presenter-liturgical-body-heading span')).fontSize)-100*scale)<.1,'title size changed');
    }
    stage.style.width='1920px';stage.style.height='1080px';
    const news=stage.querySelector('.presenter-announcement-region--news');
    const footer=stage.querySelector('.presenter-announcement-region--footer');
    const anchor=footer.getBoundingClientRect().bottom;
    news.innerHTML=renderPresenterAnnouncementItems(presenterAnnouncementItems('① '+('긴 광고 내용 '.repeat(100))),slide);
    fitPresenterSongTitleText(stage);
    check(parseFloat(getComputedStyle(news).fontSize)<40,'long news retained former minimum');
    check(!news.dataset.presenterFitOverflow,'long news did not fit');
    check(Math.abs(footer.getBoundingClientRect().bottom-anchor)<1,'footer anchor moved');
    check(Math.abs(parseFloat(getComputedStyle(footer).fontSize)-50)<.1,'news resized footer');
    const authored={welcome:'오늘도 **환영**합니다.',news:'① 첫 번째 모임\\n② 두 번째 행사\\n　 장소 안내\\n③ 세 번째 소식\\n④ 마지막 안내',footer:'함께 기도해 주세요.'};
    const memo={announcementRegions:authored};
    const item={id:'announcement-fixture',label:'청소년부 광고'};
    const before=JSON.stringify(memo);
    const pages=buildPresenterLiturgicalBodySlides(item,{sectionKey:'announcements'},0,{type_id:'youth'},memo,'');
    check(pages.length===4,'numbered announcements not separated: '+pages.length);
    check(pages.every((p,i)=>presenterAnnouncementItems(p.announcementRegions.news)[0].marker===presenterCircledNumber(i)),'numbering changed');
    check(pages[1].announcementRegions.news.includes('장소 안내'),'unmarked continuation lost');
    check(JSON.stringify(memo)===before,'authored memo mutated');
    const long='④ **'+('여름 수련회 준비와 신청 안내 '.repeat(35))+'**\\n　 마지막 설명';
    const longItems=presenterAnnouncementItems(long),chunks=window.MindexInlineText.announcementPages(longItems);
    check(chunks.length>1,'long item not paginated');
    const plain=items=>items.flatMap(i=>i.lines).map(t=>MindexInlineText.plain(t)).join('').replace(/\\s/g,'');
    check(plain(chunks)===plain(longItems),'pagination lost or duplicated words');
    check(chunks.every(c=>c.marker==='④'),'continued page changed number');
    const legacy=presenterAnnouncementRegions(presenterAnnouncementItems('① 첫 줄\\n\\n설명 줄'));
    check(legacy.news[0].lines[1]==='','legacy blank line lost');
    for(const p of [...pages,...buildPresenterLiturgicalBodySlides(item,{sectionKey:'announcements'},0,{type_id:'youth'},{announcementRegions:{...authored,news:long}},'')]) {
      stage.innerHTML=renderPresenterSlideFrame(p,{noChromakey:true});fitPresenterSongTitleText(stage);
      const box=stage.querySelector('.presenter-announcement-region--news');
      check(box&&parseFloat(getComputedStyle(box).fontSize)>=48,'split news still too small');
      check(box.scrollHeight<=box.clientHeight+1,'split page overflow');
      check(stage.textContent.includes('함께 기도해 주세요.'),'footer lost');
    }
    const keyed=buildPresenterLiturgicalBodySlides(item,{sectionKey:'announcements'},0,{type_id:'sunday-second'},memo,'');
    check(keyed.length>=4&&keyed.every(p=>p.type==='lyrics'),'chromakey item boundary lost');
    check(keyed.every(p=>(p.text.match(/[①-④]/g)||[]).length<=1),'chromakey combines numbered items');
    document.body.replaceChildren(stage);stage.style.margin='0';
    stage.innerHTML=renderPresenterSlideFrame(pages[1],{noChromakey:true});fitPresenterSongTitleText(stage);
    return 'PASS50/60/50px,600/800 weights,100px title, stage scaling and independent long-copy fit';
   }'''),flush=True)
   if os.environ.get('ANNOUNCEMENT_IMAGE_DIR'):
    from pathlib import Path
    out=Path(os.environ['ANNOUNCEMENT_IMAGE_DIR']);out.mkdir(parents=True,exist_ok=True)
    page.locator('#type-stage').screenshot(path=str(out/(engine+'-announcement.png')))
   browser.close()
finally:server.shutdown()
