"""Fast outline navigation, quiet visibility, warning text, fallback copy and sermon subtitle."""
import os
os.environ["MINDEX_SMOKE_OFFLINE"] = "1"
from smoke_app import launch_chromium, start_local_app_server, sync_playwright

server, url = start_local_app_server()
try:
    with sync_playwright() as p:
        for engine in ("chromium", "webkit"):
            browser = launch_chromium(p) if engine == "chromium" else p.webkit.launch()
            page = browser.new_page(viewport={"width": 1920, "height": 1080})
            page.route("**/*supabase*/**", lambda route: route.abort())
            page.goto(url, wait_until="load")
            page.wait_for_function("typeof renderPresenterServiceTextInputs==='function' && typeof scrollPresenterBoardToServiceItem==='function'")
            result = page.evaluate("""() => {
              const check=(value,message)=>{if(!value)throw Error(message)};
              const sid='navigation-polish';
              const service={id:sid,type_id:'friday',date:'2026-11-27',title:'금요기도회',source_ref:{presenter_output_context:'clean'}};
              const seedItem={id:'sermon-title',service_id:sid,label:'설교',raw_title:'주 제목',assignee:'설교자',
                _worshipSectionKey:'sermon',_worshipSectionTitle:'설교',_serviceItemIndex:0,
                memo:serializeServiceItemMemo({elementType:'title_person',inputMode:'text',sermonSubtitle:'한 줄 부제'})};
              state.services=[service];state.serviceItems={[sid]:[seedItem]};state.loadedWorshipServiceIds=new Set([sid]);
              state.selectedServiceId=sid;state.module='presenter';state.loading=false;
              const itemIndex=getServiceItems(sid).findIndex(candidate=>candidate.id===seedItem.id),item=getServiceItems(sid)[itemIndex];
              check(itemIndex>=0,'sermon fixture missing');
              const memo=parseServiceItemMemo(item.memo);
              check(memo.sermonSubtitle==='한 줄 부제','subtitle parse');
              const controls=document.createElement('div');
              controls.innerHTML=renderPresenterServiceTextInputs(item,itemIndex,serviceItemEditorModel(item,{service}),memo);
              const subtitleField=controls.querySelector('[data-service-item-field="sermon_subtitle"]');
              check(subtitleField?.value==='한 줄 부제','subtitle input');
              subtitleField.value='바뀐 부제';updateServiceItemField(subtitleField,{deferPresenterRefresh:true});
              check(parseServiceItemMemo(getServiceItems(sid)[itemIndex].memo).sermonSubtitle==='바뀐 부제','subtitle update');
              const savedRows=buildWorshipPersistenceRows(service,getServiceItems(sid));
              const savedSermon=savedRows.elements.find(row=>row.config.sermonSubtitle==='바뀐 부제');
              check(savedSermon,'subtitle was not included in persisted element config');
              const reopened=groupWorshipElements(savedRows.sections,savedRows.elements)[sid].find(x=>x.id===savedSermon.id);
              check(parseServiceItemMemo(reopened.memo).sermonSubtitle==='바뀐 부제','subtitle missing after re-open');
              const cleared=serviceElementConfigForSave(savedSermon.config,{...parseServiceItemMemo(reopened.memo),sermonSubtitle:''},{item:reopened,service});
              check(!Object.hasOwn(cleared,'sermonSubtitle'),'cleared subtitle was retained');
              presenterSlideBuildCache.delete(sid);
              const current=getServiceItems(sid)[itemIndex],currentMemo=parseServiceItemMemo(current.memo);
              const sermon=presenterElementSlideFromMemoCore(current,{sectionKey:'sermon',sectionTitle:'설교',sectionHeading:'설교'},itemIndex,currentMemo,current.raw_title,service);
              check(sermon?.sermonSubtitle==='바뀐 부제','fullscreen subtitle missing');
              const frame=document.createElement('div');frame.className='presenter-output-root no-chromakey';
              frame.innerHTML=renderPresenterSlideFrame(sermon,{noChromakey:true});
              check(frame.querySelector('.presenter-sermon-subtitle')?.textContent==='바뀐 부제','subtitle markup');
              document.body.append(frame);
              const subtitle=frame.querySelector('.presenter-sermon-subtitle');
              check(getComputedStyle(subtitle).display==='block' && getComputedStyle(subtitle).whiteSpace==='nowrap','fullscreen subtitle must take one line');
              const title=frame.querySelector('.presenter-title-assignee-content'),person=frame.querySelector('.presenter-title-assignee-person');
              check(title.nextElementSibling===subtitle && subtitle.nextElementSibling===person,'fullscreen order must be title/subtitle/assignee');
              check(title.getBoundingClientRect().top<subtitle.getBoundingClientRect().top &&
                subtitle.getBoundingClientRect().top<person.getBoundingClientRect().top,'fullscreen fields must occupy separate rows');
              check(parseFloat(getComputedStyle(title).fontSize)>parseFloat(getComputedStyle(subtitle).fontSize) &&
                getComputedStyle(subtitle).fontSize!==getComputedStyle(person).fontSize,'subtitle needs its own type scale '+[title,subtitle,person].map(e=>getComputedStyle(e).fontSize).join(','));
              function comparePreview(slide,mode) {
                const original=service.source_ref.presenter_output_context;
                service.source_ref.presenter_output_context=mode;
                const host=document.createElement('div');
                host.style.cssText='width:480px;height:270px;--presenter-preview-scale:0.25';
                host.innerHTML=renderPresenterSlideMiniPreview(slide,sid);
                service.source_ref.presenter_output_context=original;
                document.body.append(host);
                const canvas=host.querySelector('.svc-slide-mini-canvas');
                const visibleText=root=>root.innerText.split(/\\s+/).join('');
                check(visibleText(canvas)===visibleText(frame),mode+' preview/output text mismatch');
                const fields=['.presenter-title-content-title','.presenter-title-content-body','.presenter-fullscreen-order-heading',
                  '.presenter-title-assignee-content','.presenter-title-assignee-person',
                  '.presenter-sermon-subtitle','.presenter-sermon-subtitle-tab'];
                for(const selector of fields) {
                  const actual=canvas.querySelector(selector),expected=frame.querySelector(selector);
                  const label=mode+' '+selector;
                  check(!!actual===!!expected,label+' presence mismatch');
                  if(!expected) continue;
                  check(actual.textContent===expected.textContent && actual.getBoundingClientRect().height>0 &&
                    getComputedStyle(actual).visibility==='visible',label+' hidden or changed');
                  const bounds=(node,root)=>{
                    const r=node.getBoundingClientRect(),base=root.getBoundingClientRect();
                    return [r.left-base.left,r.top-base.top,r.width,r.height].map(x=>x*1920/base.width);
                  };
                  const a=bounds(actual,canvas),b=bounds(expected,frame);
                  check(a.every((v,i)=>Math.abs(v-b[i])<2),label+' preview/output '+a+' / '+b);
                }
                host.remove();
              }
              const [clean]=normalizePresenterSlidesForServiceOutput([sermon],service);
              frame.innerHTML=renderPresenterSlideFrame(clean,{noChromakey:true});
              check(frame.querySelector('.presenter-title-content-title + .presenter-sermon-subtitle')?.textContent==='바뀐 부제','normalized sermon lost subtitle');
              comparePreview(sermon,'clean');
              comparePreview(clean,'clean');
              frame.innerHTML=renderPresenterSlideFrame({...clean,sermonSubtitle:''},{noChromakey:true});
              check(!frame.querySelector('.presenter-sermon-subtitle'),'empty subtitle reserved a row');
              comparePreview({...sermon,sermonSubtitle:''},'clean');
              frame.remove();
              frame.innerHTML=renderPresenterTitleAssigneeSlide({...sermon,assignee:''});
              check(frame.querySelector('.presenter-sermon-subtitle')?.textContent==='바뀐 부제','subtitle depends on assignee');
              const chroma=presenterElementSlideFromMemoCore(current,{sectionKey:'sermon',sectionTitle:'설교'},itemIndex,currentMemo,current.raw_title,{...service,source_ref:{presenter_output_context:'chromakey'}});
              check(chroma?.sermonSubtitle==='바뀐 부제','chromakey subtitle missing from slide');
              frame.className='presenter-output-root';
              frame.innerHTML=renderPresenterSlideFrame(chroma,{noChromakey:false});
              document.body.append(frame);
              const tab=frame.querySelector('.presenter-citation-tab.presenter-sermon-subtitle-tab');
              check(tab?.textContent==='바뀐 부제' && !frame.querySelector('.presenter-sermon-subtitle'),'chromakey subtitle must use citation bar only');
              const bar=getComputedStyle(tab);
              check(bar.position==='absolute' && bar.backgroundColor==='rgb(255, 255, 255)' && bar.whiteSpace==='nowrap','chromakey bar geometry');
              comparePreview(chroma,'chromakey');
              frame.innerHTML=renderPresenterSlideFrame({...chroma,sermonSubtitle:''},{noChromakey:false});
              check(!frame.querySelector('.presenter-sermon-subtitle-tab'),'empty subtitle reserved a bar');
              comparePreview({...chroma,sermonSubtitle:''},'chromakey');
              for(const mode of ['clean','chromakey']) {
                const fixture={...service,source_ref:{presenter_output_context:mode}};
                frame.className='presenter-output-root'+(mode==='clean'?' no-chromakey':'');
                for(const slide of normalizePresenterSlidesForServiceOutput([
                  {type:'lyrics',elementType:'lyrics',layout:'lower_bar_text',text:'첫 줄\\n둘째 줄'},
                  {type:'scripture',elementType:'scripture_text',layout:'lower_bar_text',title:'요 1:1',text:'본문 확인'},
                  {type:'title-content',elementType:'title_content',layout:'center_text',title:'대표기도',bodyText:'인도자'},
                ],fixture)) {
                  frame.innerHTML=renderPresenterSlideFrame(slide,{noChromakey:mode==='clean'});
                  check(frame.innerText.trim(),mode+' empty '+slide.type);
                  comparePreview(slide,mode);
                }
              }
              frame.remove();
              const savedPresenter={serviceId:state.presenter.serviceId,slides:state.presenter.slides};
              const liveSlides=buildServicePresenterSlidesUncached(sid),directSlideIndex=liveSlides.findIndex(slide=>slide.elementId===current.id);
              check(directSlideIndex>=0,'outline slide fixture missing');
              presenterSlideBuildCache.set(sid,{signature:presenterSlideBuildSourceSignature(sid),slides:liveSlides});
              const outline=document.createElement('button');
              Object.assign(outline.dataset,{serviceOutlineService:sid,serviceOutlineItemIndex:String(itemIndex),serviceOutlineItemId:current.id,serviceOutlineSlide:String(directSlideIndex)});
              const oldMap=buildPresenterSlideItemIndexMap;buildPresenterSlideItemIndexMap=()=>{throw Error('outline rebuilt full slide map')};
              try{check(serviceOutlineSlideTarget(outline)?.slideIndex===directSlideIndex,'outline direct target failed')}finally{buildPresenterSlideItemIndexMap=oldMap}
              const outlineList=document.createElement('div');outlineList.className='service-outline-list';outlineList.append(outline);refs.songList.replaceChildren(outlineList);
              const oldSlidesForService=presenterSlidesForService,oldOutlineItems=getServiceOutlineItems,oldItemScroll=scrollPresenterBoardToServiceItem;
              let slideReads=0,outlineReads=0,reusedScrollContext=false;
              presenterSlidesForService=(serviceId)=>{slideReads++;return serviceId===sid?liveSlides:oldSlidesForService(serviceId)};
              getServiceOutlineItems=(candidate)=>{outlineReads++;return oldOutlineItems(candidate)};
              scrollPresenterBoardToServiceItem=(serviceId,index,options={})=>{
                reusedScrollContext=serviceId===sid&&index===itemIndex&&options.item?.id===current.id&&options.slides===liveSlides;
                return true;
              };
              try{
                handleServiceOutlineSlideClick(outline);
                check(slideReads===1&&outlineReads===1,'outline click repeated normalized reads '+JSON.stringify({slideReads,outlineReads}));
                check(reusedScrollContext,'outline click discarded resolved context');
              }finally{
                presenterSlidesForService=oldSlidesForService;getServiceOutlineItems=oldOutlineItems;scrollPresenterBoardToServiceItem=oldItemScroll;
              }
              const root=document.createElement('div');root.id='servicePresenterControls';
              const subgroup=document.createElement('div');subgroup.className='svc-board-subgroup';subgroup.dataset.serviceItemIndex=String(itemIndex);root.append(subgroup);document.body.append(root);
              const viewport=refs.detailPane,oldViewportRect=viewport.getBoundingClientRect.bind(viewport),oldSubgroupRect=subgroup.getBoundingClientRect.bind(subgroup),oldScroll=scrollWithinPresenterViewport;let scrollCalls=0;
              viewport.getBoundingClientRect=()=>({top:0,bottom:600,left:0,right:900,width:900,height:600});
              subgroup.getBoundingClientRect=()=>({top:-20,bottom:80,left:20,right:500,width:480,height:100});
              scrollWithinPresenterViewport=()=>{scrollCalls++;return true};
              try{check(scrollPresenterBoardToServiceItem(sid,itemIndex,{force:false})&&scrollCalls===0,'partially visible item recentered')}finally{viewport.getBoundingClientRect=oldViewportRect;subgroup.getBoundingClientRect=oldSubgroupRect;scrollWithinPresenterViewport=oldScroll;root.remove();state.presenter.serviceId=savedPresenter.serviceId;state.presenter.slides=savedPresenter.slides}
              const warning=document.createElement('span');warning.className='service-outline-badge';warning.textContent='입력 필요';document.body.append(warning);
              const warningCss=getComputedStyle(warning);
              check(warningCss.backgroundColor==='rgba(0, 0, 0, 0)'&&warningCss.paddingLeft==='0px'&&warningCss.borderRadius==='0px','warning still boxed');
              const side=document.createElement('div');side.className='svc-presenter-side-panel';
              side.style.width='220px';
              const screens=state.presenter.screens,selection=state.presenter.selectedScreenId;
              const primary=normalizePresenterScreen({label:'기본 화면',width:1632,height:1024,isPrimary:true});
              const external=normalizePresenterScreen({label:'외부 출력 화면 이름이 긴 모니터',width:3840,height:2160,left:1632},1);
              state.presenter.screens=[primary,external];state.presenter.selectedScreenId=primary.key;
              side.innerHTML='<div class="svc-presenter-output-group"><div class="svc-presenter-display-slot">'+renderPresenterScreenControl()+'</div><button>미디어 관리</button></div>';
              document.body.append(side);
              const select=side.querySelector('select'),name=side.querySelector('[data-presenter-screen-name]'),resolution=side.querySelector('[data-presenter-screen-resolution]');
              check(name.textContent==='기본 화면'&&resolution.textContent==='1632x1024','screen name and resolution must render separately');
              check(name.getBoundingClientRect().bottom<=resolution.getBoundingClientRect().top && name.scrollWidth<=name.clientWidth+1 && resolution.scrollWidth<=resolution.clientWidth+1,'screen caption clipped in narrow rail');
              select.value=external.key;updatePresenterScreenCaption(select);
              check(resolution.textContent==='3840x2160'&&resolution.scrollWidth<=resolution.clientWidth+1&&select.closest('label').title===external.label,'screen selection did not keep the resolution or full label');
              select.focus();check(select.matches(':focus')&&getComputedStyle(select.closest('label')).outlineStyle==='solid','screen selector lost visible keyboard focus');
              select.value='';updatePresenterScreenCaption(select);
              check(name.textContent===uiText('presenter.option.auto')&&!resolution.textContent,'automatic screen caption leaked previous resolution');
              side.remove();state.presenter.screens=screens;state.presenter.selectedScreenId=selection;
              const oldLive=isPresenterOutputWindowOpen;isPresenterOutputWindowOpen=()=>true;
              const screen=document.createElement('div');screen.innerHTML=renderPresenterScreenManagement(sid,[sermon]);isPresenterOutputWindowOpen=oldLive;
              check(!screen.querySelector('[data-presenter-action="emergency"]')&&!screen.textContent.includes('배경 없이'),'retired backgroundless action remains');
              warning.remove();
              return 'PASS single-pass outline target, partial visibility, subtitle, warning and retired backgroundless action';
            }""")
            print(engine, result, flush=True)
            browser.close()
finally:
    server.shutdown()
