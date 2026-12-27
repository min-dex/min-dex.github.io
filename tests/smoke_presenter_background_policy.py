"""Service themes are opt-in by rendered slide kind, never a media fallback."""
from smoke_app import launch_chromium, start_local_app_server, sync_playwright


def main():
    server, url = start_local_app_server()
    try:
        with sync_playwright() as p:
            for engine in ('chromium', 'webkit'):
                browser = launch_chromium(p) if engine == 'chromium' else p.webkit.launch()
                page = browser.new_page()
                page.route('**/*supabase*/**', lambda r: r.abort())
                page.goto(url+'?output=presenter', wait_until='domcontentloaded')
                page.wait_for_selector('#presenterOutputRoot', state='attached')
                result = page.evaluate('''async () => {
                  const payload={chromakey:false,backgroundImages:['theme.png'],serviceType:'sunday-main'};
                  const root=document.getElementById('presenterOutputRoot');
                  const allowed=[
                    {type:'title',elementType:'title',layout:'center_text'},
                    {type:'liturgical-body',elementType:'body_text',layout:'center_text'},
                    {type:'lyrics',elementType:'praise',layout:'lower_bar_text'},
                    {type:'blank',elementType:'blank',layout:'blank'},
                    {type:'ready',elementType:'video',layout:'media',videoSrc:'ready.mp4'},
                    {type:'image',elementType:'image',layout:'media',referenceMedia:true,sectionKey:'sermon'},
                  ];
                  const denied=[null,{}, {type:'unknown'},
                    ...['image','video','audio','file'].map(type=>({type,elementType:type,layout:['audio','file'].includes(type)?'file':'media'})),
                    {type:'image',elementType:'image',layout:'media',referenceMedia:true,sectionKey:'announcements'},
                    {type:'image',elementType:'image',layout:'media',scoreBackground:true},
                    {type:'scripture',elementType:'scripture_text',layout:'lower_bar_text',scriptureContext:'reading'},
                    {...allowed[0],suppressBackgroundImage:true},
                    {...allowed[0],noBackgroundImage:true},
                  ];
                  for(const [list,expected] of [[allowed,true],[denied,false]]) for(const slide of list){
                    const frame=presenterOutputFrameStateForSlide(slide,payload);
                    if(frame.showBackground!==expected) throw Error('Policy: '+JSON.stringify(slide));
                    applyPresenterOutputFrameState(root,frame);
                    if(root.classList.contains('has-background')!==expected||document.body.classList.contains('has-background')!==expected) throw Error('Stale background class');
                    if(Boolean(root.style.getPropertyValue('--presenter-bg-image'))!==expected) throw Error('Stale background CSS');
                    if(Boolean(presenterOutputFrameBackgroundStyle(frame))!==expected) throw Error('Preview policy differs');
                  }
                  for(const slide of allowed){
                    if(presenterOutputFrameStateForSlide({...slide,outputContext:'chromakey'},payload).showBackground) throw Error('Chromakey received theme');
                    if(presenterOutputFrameStateForSlide(slide,{...payload,backgroundImages:[]}).showBackground) throw Error('Inferred theme');
                  }
                  const first=new URL('assets/favicon-dawn.png?background-policy',location.href).href;
                  const second=new URL('assets/apple-touch-icon-dawn.png?background-policy',location.href).href;
                  if(!await preloadPresenterOutputImage(first)) throw Error('Initial background failed to decode');
                  const state=presenterOutputFrameStateForSlide(allowed[0],{...payload,backgroundImages:[first,second]});
                  applyPresenterOutputFrameState(root,state);
                  const background=root.querySelector(':scope > .presenter-output-background');
                  const front=background?.firstElementChild;
                  if(front?.src!==first||background.childElementCount!==1)throw Error('Initial decoded fallback missing');
                  const observer=new MutationObserver(()=>{});
                  observer.observe(background,{childList:true});
                  applyPresenterOutputFrameState(root,state);
                  applyPresenterOutputFrameState(root,state);
                  if(observer.takeRecords().length||front.parentNode!==background)throw Error('Same background was detached or reinserted');
                  if(!await preloadPresenterOutputImage(second)) throw Error('Second background failed to decode');
                  applyPresenterOutputFrameState(root,state);
                  if(background.children[0]?.src!==second||background.children[1]!==front)throw Error('Late layer order changed');
                  if(observer.takeRecords().some(record=>[...record.removedNodes].includes(front)))throw Error('Late decode detached the visible layer');
                  const reversed=presenterOutputFrameStateForSlide(allowed[0],{...payload,backgroundImages:[second,first]});
                  applyPresenterOutputFrameState(root,reversed);
                  if(background.children[0]!==front||background.children[1]?.src!==second)throw Error('Changed source order ignored');
                  applyPresenterOutputFrameState(root,presenterOutputFrameStateForSlide({...allowed[0],outputContext:'chromakey'},payload));
                  if(background.isConnected||root.classList.contains('has-decoded-background')||root.style.getPropertyValue('--presenter-bg-image'))
                    throw Error('Background survived a switch to chromakey');
                  observer.disconnect();
                  for(const layout of ['media','file']) {
                    root.innerHTML='<div class="presenter-output-layer is-active"><section data-slide-layout="'+layout+'"></section></div>';
                    if(presenterOutputShouldAnimateFrameTransition(root,{cleanOutput:true})) throw Error('Media exit blends theme');
                    root.firstChild.className='presenter-output-layer is-next';
                    if(presenterOutputShouldAnimateFrameTransition(root,{cleanOutput:true})) throw Error('Media entry blends theme');
                  }
                  return {allowed:allowed.length,denied:denied.length};
                }''')
                page.evaluate('''()=> {
                  const root=document.getElementById('presenterOutputRoot');
                  for(const [type_id,alias,date] of [
                    ['monthly','온세대 월삭예배','2027-01-08'],['friday','삼삼오오예배','2027-01-15'],
                    ['friday','구역연합예배','2027-01-22'],['friday','금요기도회','2027-01-29']
                  ]){
                    const service={id:date,type_id,alias,date};
                    state.services=[service];
                    const payload=presenterStatePayload(service.id);
                    const slide={type:'lyrics',layout:'lower_bar_text',elementType:'praise',text:'테스트'};
                    const mini=document.createElement('div');
                    mini.innerHTML=renderPresenterSlideMiniPreview(slide,service.id);
                    applyPresenterOutputFrameState(root,presenterOutputFrameStateForSlide(slide,payload));
                    if(!payload.chromakey||servicePreparationDefaultRoleForService('',service)!=='waiting_loop')
                      throw Error('Friday default '+alias);
                    for(const el of [root,mini.querySelector('.svc-slide-mini-canvas')])
                      if(el.matches('.has-background,.no-chromakey'))throw Error('Friday preview/output '+alias);
                  }
                }''')
                print('PASS', engine, result, flush=True)
                browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__':
    main()
