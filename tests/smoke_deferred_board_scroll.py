from smoke_app import launch_chromium, start_local_app_server, sync_playwright

server, url = start_local_app_server()
try:
    with sync_playwright() as p:
        for engine, focused in ((engine, focused) for engine in ('chrome', 'webkit') for focused in (False, True)):
            browser = launch_chromium(p) if engine == 'chrome' else p.webkit.launch()
            page = browser.new_page(viewport={'width': 1440, 'height': 900})
            page.route('**/*supabase*/**', lambda route: route.abort())
            page.goto(url, wait_until='domcontentloaded')
            page.wait_for_function("typeof state !== \"undefined\" && typeof compactSearchValue === \"function\" && !document.body.classList.contains('ui-booting') && (typeof mountDeferredPresenterBoardSections === 'function')")
            print(engine, page.evaluate('''async (focused) => {
              const check=(value,label)=>{if(!value)throw Error(label)};
              const service={id:'rapid-scroll',type_id:'sunday'};
              const slides=Array.from({length:140},(_,index)=>({
                id:'slide-'+index,sectionId:'section-'+Math.floor(index/7),
                sectionTitle:'찬양 '+(Math.floor(index/7)+1), elementId:'element-'+Math.floor(index/7),
                type:'lyrics',elementType:'praise',layout:'center-text',title:'찬양',text:'가사 '+index,
              }));
              state.module='presenter';state.selectedServiceId=service.id;state.services=[service];
              state.presenter.serviceId=service.id;state.presenter.slides=slides;state.presenter.index=0;
              presenterSlidesForService=()=>slides;patchPresenterSidebarServiceSummary=()=>{};
              patchPresenterSidebarOutline=()=>{};patchServiceOutlineActiveState=()=>{};updateSaveState=()=>{};
              refs.detailPane.style.cssText='height:500px;overflow:auto';
              refs.detailPane.innerHTML=renderServicePresenterControls(service,slides,true,0);
              const root=document.getElementById('servicePresenterControls');
              presenterFocusView=focused;root.dataset.focusView=String(focused);
              const viewport=focused ? root.querySelector('.svc-slide-board') : refs.detailPane;
              // Mount must not synchronously force layout of the newly inserted
              // board. The initial groups render immediately; IO fills the rest.
              const rect=Element.prototype.getBoundingClientRect;
              let mountReads=0;
              Element.prototype.getBoundingClientRect=function(...args){mountReads++;return rect.apply(this,args)};
              try { mountDeferredPresenterBoardSections(root,service.id,slides); }
              finally { Element.prototype.getBoundingClientRect=rect; }
              check(mountReads===0,'mount forced synchronous layout: '+mountReads);
              check(root.querySelector('.svc-slide-thumb')?.getBoundingClientRect().width>0,'initial board missing');
              check(root.querySelector('[data-presenter-deferred-board-section]'),'fixture did not defer');
              if(focused) viewport.scrollLeft=viewport.scrollWidth;
              else viewport.scrollTop=viewport.scrollHeight;
              viewport.dispatchEvent(new Event('scroll'));
              const immediateVisible=[...root.querySelectorAll('[data-presenter-deferred-board-section]')].filter(node=>{
                const rect=node.getBoundingClientRect(), pane=viewport.getBoundingClientRect();
                return rect.bottom>pane.top && rect.top<pane.bottom && (!focused || (rect.right>pane.left && rect.left<pane.right));
              });
              check(!immediateVisible.length,'visible deferred board blank during scroll '+JSON.stringify(immediateVisible.map(n=>({i:n.dataset.presenterBoardGroupIndex,r:n.getBoundingClientRect().toJSON(),scroll:viewport.scrollLeft,width:viewport.scrollWidth}))));
              await new Promise(resolve=>setTimeout(resolve,180));
              const visibleDeferred=[...root.querySelectorAll('[data-presenter-deferred-board-section]')].filter(node=>{
                const rect=node.getBoundingClientRect(), pane=viewport.getBoundingClientRect();
                return rect.bottom>pane.top && rect.top<pane.bottom && (!focused || (rect.right>pane.left && rect.left<pane.right));
              });
              check(!visibleDeferred.length,'visible deferred board left blank after rapid scroll');
              check(root.querySelectorAll('.svc-slide-thumb').length>10,'deferred slides were not hydrated');
              presenterControllerIsLive=()=>true;
              const zero=findPresenterBoardThumbByIndex(root,service.id,0);
              zero.classList.add('selected');zero.setAttribute('aria-pressed','true');
              zero.closest('.svc-slide-thumb-wrap').classList.add('selected');
              let sizeAudits=0;presenterPreviewScaleNeedsUpdate=()=>{sizeAudits++;return false};
              for(const index of [0,1,0]) {
                state.presenter.index=index;
                renderPresenterControlState(service.id,true);
                const thumb=findPresenterBoardThumbByIndex(root,service.id,index);
                check(root.querySelectorAll('.svc-slide-thumb.active').length===1&&thumb.classList.contains('active')
                  &&thumb.getAttribute('aria-current')==='step','live navigation marks');
              }
              check(zero.getAttribute('aria-pressed')==='false'&&!root.querySelector('.svc-slide-thumb-wrap.selected'),'offline selection stuck');
              state.presenter.safetyBlank=true;renderPresenterControlState(service.id,true);
              check(!root.querySelector('.svc-slide-thumb[aria-current],.svc-slide-thumb.active,.svc-board-section.active'),'blackout left active marks');
              state.presenter.safetyBlank=false;renderPresenterControlState(service.id,true);
              check(zero.classList.contains('active')&&sizeAudits===0,'unchanged board rescaled or did not restore active mark');
              viewport.scrollLeft=0;viewport.scrollTop=0;
              await new Promise(resolve=>requestAnimationFrame(resolve));
              const boardScroll=scrollPresenterBoardToIndex;
              const firstThumb=zero.closest('.svc-slide-thumb-wrap')||zero;
              const viewportRect=viewport.getBoundingClientRect, targetRect=firstThumb.getBoundingClientRect;
              const scrollTo=viewport.scrollTo;
              let requests=0, viewportReads=0, targetReads=0, writes=0, checking=false;
              let x=100,y=350;
              scrollPresenterBoardToIndex=(...args)=>{
                requests++;checking=true;
                try {return boardScroll(...args)} finally {checking=false}
              };
              viewport.getBoundingClientRect=()=>{
                if(!checking)return viewportRect.call(viewport);
                viewportReads++;return new DOMRect(0,0,640,600);
              };
              firstThumb.getBoundingClientRect=()=>{
                if(!checking)return targetRect.call(firstThumb);
                targetReads++;return new DOMRect(x,y,100,80);
              };
              viewport.scrollTo=(...args)=>{if(checking)writes++;else scrollTo.apply(viewport,args)};
              try {
                state.presenter.sourceSignature=presenterSlideBuildSourceSignature(service.id);
                runPresenterAction('jump',service.id,{index:0,scrollOutline:false});
                await new Promise(resolve=>setTimeout(resolve,100));
                check(requests===1,'mounted slide checked again after navigation: '+requests);
                check(viewportReads===1&&targetReads===1&&writes===0,'visible slide geometry '+[viewportReads,targetReads,writes]);
                viewportReads=0; targetReads=0;
                if(focused)x=850;else y=850;
                scrollPresenterBoardToIndex(service.id,0);
                check(viewportReads===1&&targetReads===1,'offscreen slide measured its bounds twice');
                if(!focused)check(writes===1,'offscreen slide did not scroll exactly once');
              } finally {
                scrollPresenterBoardToIndex=boardScroll;
                viewport.getBoundingClientRect=viewportRect;
                firstThumb.getBoundingClientRect=targetRect;
                viewport.scrollTo=scrollTo;
              }
              const deferred=root.querySelector('[data-presenter-deferred-board-section]');
              check(deferred,'expected an unmounted section for the rapid navigation test');
              const anchor=viewport.style.overflowAnchor;
              scrollPresenterBoardToIndex(service.id,Number(deferred.dataset.presenterBoardGroupIndex)*7,{force:true});
              scrollPresenterBoardToIndex(service.id,0,{force:true});
              await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
              const pane=viewport.getBoundingClientRect(), firstRect=firstThumb.getBoundingClientRect();
              check(firstRect.bottom>pane.top&&firstRect.top<pane.bottom&&firstRect.left<pane.right&&firstRect.right>pane.left,
                'superseded deferred scroll moved away from the latest slide');
              check(viewport.style.overflowAnchor===anchor,'overflow anchor not restored');
              // A tab can close without any later scroll event on its old viewport.
              const oldObserver=window.IntersectionObserver, groupSlides=groupPresenterSlidesBySection;
              const prepare=syncPresenterPreparedPreview;
              let callback, passes=0, previews=0;
              const listeners=new Set(), add=viewport.addEventListener, remove=viewport.removeEventListener;
              try {
                viewport.addEventListener=function(k,f,o){if(k==='scroll')listeners.add(f);add.call(this,k,f,o)};
                viewport.removeEventListener=function(k,f,o){if(k==='scroll')listeners.delete(f);remove.call(this,k,f,o)};
                window.IntersectionObserver=class{constructor(fn){callback=fn}observe(){}unobserve(){}disconnect(){}};
                const board=root.querySelector('.svc-slide-board');
                board.innerHTML=new DOMParser().parseFromString(renderPresenterSlideBoard(slides,0,service.id),'text/html').body.firstElementChild.innerHTML;
                mountDeferredPresenterBoardSections(root,service.id,slides);
                const stale=callback;
                mountDeferredPresenterBoardSections(root,service.id,slides);
                const entries=[...board.querySelectorAll('[data-presenter-deferred-board-section]')].slice(0,4).map(target=>({target,isIntersecting:true}));
                check(entries.length===4&&listeners.size===1,'remount duplicated handler');
                groupPresenterSlidesBySection=(...args)=>{passes++;return groupSlides(...args)};
                syncPresenterPreparedPreview=()=>previews++;
                stale(entries);check(!passes,'stale observer ran');
                callback(entries);
                check(passes===1&&!previews&&entries.every(e=>!e.target.isConnected),'deferred batch repeated work');
                root.remove();await Promise.resolve();
                check(!listeners.size&&!root._presenterBoardObserver,'closed board retained listeners');
              } finally {
                groupPresenterSlidesBySection=groupSlides;syncPresenterPreparedPreview=prepare;
                window.IntersectionObserver=oldObserver;viewport.addEventListener=add;viewport.removeEventListener=remove;
              }
              return 'PASS '+(focused?'horizontal':'vertical')+' one-pass scroll, viewport ownership and deferred thumbnails';
            }''', focused), flush=True)
            browser.close()
finally:
    server.shutdown()
