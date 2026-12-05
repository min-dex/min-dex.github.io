import argparse
import os
os.environ['MINDEX_SMOKE_OFFLINE'] = '1'
from smoke_app import launch_chromium, start_local_app_server, sync_playwright, prepare_server_state_fixture


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--url')
    parser.add_argument('--engine', choices=['chromium','webkit'], default='chromium')
    args = parser.parse_args()
    server, url = (None, args.url) if args.url else start_local_app_server()
    try:
        with sync_playwright() as p:
            browser = launch_chromium(p) if args.engine == 'chromium' else p.webkit.launch()
            page = browser.new_page(viewport={'width': 1440, 'height': 900})
            page.add_init_script("window.MINDEX_SUPABASE={url:'',anonKey:''}")
            page.route('**/*supabase*/**', lambda route: route.abort())
            page.goto(url, wait_until='domcontentloaded')
            page.wait_for_function("typeof renderPresenterControlState === 'function' && !document.body.classList.contains('ui-booting')")
            prepare_server_state_fixture(page)
            result = page.evaluate('''() => {
              const service={id:'outline-fixture',type_id:'young-adult',date:'2026-09-06',title:'테스트 예배'};
              const item={id:'praise-fixture',service_id:service.id,label:'찬양 2',raw_title:'250 구주의 십자가 보혈로',
                song_id:'song-fixture',version_id:'old',sort_order:1};
              state.client=state.client||{};state.auth.session={user:{id:'offline-fixture'}};state.connectionError='';
      state.module='presenter'; document.body.dataset.module='presenter'; state.selectedServiceId=service.id;
              state.services=[service]; state.serviceItems={[service.id]:[item]};
              state.loadedWorshipServiceIds.add(service.id);
              state.songs=[]; clearSearchCaches();
              refs.songList.innerHTML=renderServiceCurrentSidebar(service);
              refs.detailPane.innerHTML=renderServicePresenterControls(service,presenterSlidesForService(service.id),false,0);
              const before=refs.songList.textContent;
              const staleMarkup=refs.songList.innerHTML;
              state.songs=[{id:'song-fixture',title:'구주의 십자가 보혈로',hymn_no:'250',versions:[
                {id:'old',name:'통일 182',hymn_no:'통 182',forms:[{id:'v1',part_type:'Verse',part_number:1,lyrics:'첫 줄\\n둘째 줄'}]}
              ]}]; clearSearchCaches();
              refreshPresenterForService(service.id);
              const after=refs.songList.textContent;
              const row=refs.songList.querySelector('.service-outline-row--child[data-service-outline-item-id="praise-fixture"]');
              const slideIndex=Number(row?.dataset.serviceOutlineSlide);
              const slides=presenterSlidesForService(service.id);
              refs.songList.innerHTML=staleMarkup;
              state.serviceError=''; state.serviceTypes=[{id:'young-adult',name:'청년부 예배'}];
              renderPresenterDetail();
              const fullRender=refs.songList.textContent;
              const scrolls=[];
              refs.detailPane.scrollTo=options=>scrolls.push(options);
              handleServiceOutlineSlideClick(refs.songList.querySelector('.service-outline-row--child[data-service-outline-item-id="praise-fixture"]'));
              return {before,after,fullRender,slideIndex,slide:slides[slideIndex]?.title,label:row?.getAttribute('aria-label'),
                immediate:scrolls.length>0 && scrolls.every(options=>options.behavior==='auto')};
            }''')
            assert '250 구주의' in result['before'], result
            assert '통 182 구주의' in result['after'], result
            assert '통 182 구주의' in result['fullRender'], result
            assert '통 182 구주의' in result['label'], result
            assert result['slideIndex'] >= 0 and '구주의' in result['slide'], result
            assert result['immediate'], result
            print('PASS delayed song hydration refreshes outline title and slide target; outline jumps are immediate')
            details = page.evaluate("""() => {
              const service = state.services[0];
              const cases = [
                {label:'설교',raw_title:'하나님의 소원',assignee:'김목사 목사'},
                {label:'특송',raw_title:'말씀 앞에서',assignee:'청년부 찬양팀'},
                {label:'대표기도',raw_title:'정진화 장로',assignee:'정진화 장로'},
                {label:'특송',raw_title:'말씀 앞에서',assignee:''},
                {label:'특송',raw_title:'청년부 찬양팀',assignee:'청년부 찬양팀'},
                {label:'특송',raw_title:'',assignee:'청년부 찬양팀'},
              ];
              const before = JSON.stringify(cases);
              const rows = cases.map((item,index) => {
                const host = document.createElement('div');
                host.innerHTML = renderServiceOutlineChildRow(service,item,index,-1,[]);
                return {text:host.querySelector('strong')?.textContent || '',
                  hint:host.querySelector('button').title,
                  aria:host.querySelector('button').getAttribute('aria-label')};
              });
              return {rows,unchanged:before === JSON.stringify(cases)};
            }""")
            expected = ['하나님의 소원 / 김목사 목사', '말씀 앞에서 / 청년부 찬양팀',
                        '정진화 장로', '말씀 앞에서', '청년부 찬양팀', '청년부 찬양팀']
            assert details['unchanged'], details
            for row, text in zip(details['rows'], expected):
                assert row['text'] == text, details
                assert text in row['hint'] and text in row['aria'], details
            print('PASS outline titles include assignees without duplicate names or source mutations')
            page.bring_to_front()
            page.wait_for_function("document.hasFocus()")
            page.evaluate("""() => {
              state.serviceTypes=[{id:'young-adult',name:'테스트'}];state.serviceError='';
              renderServiceList();
              const current=refs.songList.querySelector('.service-sidebar-section--current');
              if(!current?._presenterOutlineMarkup)throw Error('initial outline signature missing');
              const button=[...current.querySelectorAll('button:not([disabled])')].find(node=>node.getClientRects().length);
              if(!button)throw Error('visible outline button missing');button.focus();
              if(document.activeElement!==button)throw Error('outline fixture cannot receive focus');
              Object.defineProperty(refs.songList,'scrollTop',{configurable:true,get(){throw Error('unchanged outline forced layout')}});
              try { patchPresenterSidebarOutline(state.services[0],presenterSlidesForService(state.services[0].id)); }
              finally {delete refs.songList.scrollTop;}
              if(refs.songList.querySelector('.service-sidebar-section--current')!==current)throw Error('unchanged outline replaced');
              if(button&&document.activeElement!==button)throw Error('focus lost');
            }""")
            print('PASS initial outline reuse avoids scroll/layout reads and retains focus')
            page.evaluate("""() => {
              const sid=state.services[0].id;
              const controls=document.getElementById('servicePresenterControls');
              if(!controls || controls.dataset.serviceId!==sid)throw Error('mounted controls missing');
              const before=refs.songList.textContent;
              presenterServiceHydrationPromises.set(sid,new Promise(()=>{}));
              try {
                if(serviceViewIsLoading(sid))throw Error('ready worship became loading during output preparation');
                if(renderServiceViewLoadingIfNeeded(state.services[0]))throw Error('mounted controls replaced');
                if(document.getElementById('servicePresenterControls')!==controls)throw Error('controls lost');
                if(refs.songList.textContent!==before)throw Error('worship order lost');
                if(!serviceViewIsLoading('never-loaded'))throw Error('initial loading protection removed');
              } finally {presenterServiceHydrationPromises.delete(sid);}
            }""")
            print('PASS output preparation retains mounted worship order and controls; initial loading remains guarded')
            page.evaluate("""async () => {
              const service=state.services[0], id=service.id;
              const items=getServiceOutlineItems(service).filter(item=>item.id);
              const first=items[0];
              const second=items.find(item=>item._worshipSectionId!==first._worshipSectionId);
              if(!second)throw Error('two distinct sections required');
              const slides=[first,first,first,second].map((item,index)=>({
                id:'outline-slide-'+index,elementId:item.id,sectionId:item._worshipSectionId,
                type:index===3?'title-assignee':'lyrics',elementType:index===3?'title_assignee':'praise',
                layout:index===3?'lower-bar-text':'center-text',title:'Test '+index,text:'Test '+index,
              }));
              const presenter=state.presenter;
              Object.assign(presenter,{serviceId:id,index:0,slides,safetyBlank:false,outputWindow:{closed:false,postMessage(){}}});
              refs.songList.innerHTML=renderServiceCurrentSidebar(service,slides);
              refs.detailPane.innerHTML=renderServicePresenterControls(service,slides,true,0);
              presenter.sourceItems=state.serviceItems[id];
              presenter.sourceSignature=presenterSlideBuildSourceSignature(id);
              presenterSlideBuildCache.set(id,{signature:presenter.sourceSignature,slides});
              syncSelectedServiceItemToPresenterSlide(id);
              renderPresenterControlState(id);
              document.activeElement?.blur();
              const render=renderServiceCurrentSidebar;
              const update=updatePresenterNavigationControls, publish=publishPresenterState;
              const settles=()=>new Promise(resolve=>setTimeout(resolve,70));
              let rebuilds=0, updates=0;
              const sent=[];
              renderServiceCurrentSidebar=(...args)=>{rebuilds++;return render(...args)};
              updatePresenterNavigationControls=(...args)=>{updates++;return update(...args)};
              publishPresenterState=(...args)=>{sent.push(presenter.index);return publish(...args)};
              try {
                runPresenterAction('next',id);
                if(sent.join()!=='1'||updates!==0||!pendingPresenterNavigationControls)throw Error('navigation did not publish before controller layout');
                await settles();
                if(updates!==1)throw Error('queued controller did not refresh');
                if(presenter.index!==1 || rebuilds!==0)throw Error('same-item navigation rebuilt the outline: '+rebuilds);
                const rail=refs.songList.querySelector('.service-outline-list');
                const button=rail.querySelector('.service-outline-row--section.active');
                button?.focus();
                if(!button || document.activeElement!==button)throw Error('outline focus fixture missing');
                runPresenterAction('next',id);
                await settles();
                if(presenter.index!==2 || rebuilds!==1 || document.activeElement!==button)throw Error('focused outline refresh lost');
                button.blur();
                const selectedMarks=root=>[...root.querySelectorAll('.service-outline-group.selected,.service-outline-row--child.selected')]
                  .map(node=>node.dataset.outlineItemIndexes||node.dataset.serviceOutlineItemId);
                const checkSelection=()=>{
                  const expected=document.createElement('template');
                  expected.innerHTML=render(service,slides);
                  if(JSON.stringify(selectedMarks(rail))!==JSON.stringify(selectedMarks(expected.content)))throw Error('selected marks differ from full render');
                };
                runPresenterAction('next',id);
                await settles();
                if(presenter.index!==3 || rebuilds!==1 || !rail.isConnected || !rail.contains(button))throw Error('item boundary redrew the outline');
                if(![...rail.querySelectorAll('.service-outline-row.active')].some(row=>row.dataset.serviceOutlineItemId===second.id))throw Error('next item inactive');
                if(!rail.querySelector('.service-outline-row.is-complete[data-service-outline-item-id="'+first.id+'"]'))throw Error('previous item not complete');
                checkSelection();
                runPresenterAction('prev',id);
                await settles();
                if(presenter.index!==2 || rebuilds!==1)throw Error('reverse boundary redrew the outline');
                if(!button.classList.contains('active') || button.classList.contains('is-complete'))throw Error('previous item did not reactivate');
                checkSelection();
                const before=updates;
                runPresenterAction('next',id);
                runPresenterAction('prev',id);
                if(presenter.index!==2 || sent.slice(-2).join()!=='3,2')throw Error('rapid moves not published in order');
                await settles();
                if(updates!==before+1)throw Error('superseded controller update ran');
                runPresenterAction('next',id);
                presenter.outputGeneration++;
                await settles();
                if(updates!==before+1)throw Error('stale output session updated the controller');
              } finally {
                cancelPresenterNavigationControls();
                renderServiceCurrentSidebar=render;
                updatePresenterNavigationControls=update;
                publishPresenterState=publish;
                presenter.outputWindow=null;
              }
            }""")
            print('PASS output published before layout, controller updates coalesce, and focus/selection/progress are preserved')
            browser.close()
    finally:
        if server:
            server.shutdown()


if __name__ == '__main__':
    main()
