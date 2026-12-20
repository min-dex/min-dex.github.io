import os
from pathlib import Path
os.environ["MINDEX_SMOKE_OFFLINE"]="1"
from smoke_app import launch_chromium, start_local_app_server, sync_playwright


def main():
    server, url = start_local_app_server()
    try:
        with sync_playwright() as p:
            for engine in ['chromium', 'webkit']:
                browser = launch_chromium(p) if engine == 'chromium' else p.webkit.launch()
                page = browser.new_page()
                page.route('**/*supabase*/**', lambda r: r.abort())
                page.route("**/app.runtime.js*",lambda r:r.fulfill(path=str(Path(__file__).resolve().parents[1]/"app.js"),content_type="text/javascript"))
                page.goto(url+'?mindexSmokeRaw=1', wait_until='domcontentloaded')
                page.wait_for_function("typeof handleSaveShortcut === 'function' && typeof window.MINDEX_PAGE_TAB_SESSION?.capture === 'function' && typeof window.MINDEX_PAGE_TAB_SESSION?.restore === 'function'")
                print(engine, page.evaluate('''async () => {
                  const check=(v,m)=>{if(!v)throw Error(m)};
                  const original=saveAll;
                  let calls=0;
                  saveAll=async()=>{calls++};
                  const field=document.createElement('textarea');
                  document.body.append(field);
                  field.addEventListener('keydown',e=>e.stopPropagation());
                  field.focus();
                  for(const options of [{key:'s',metaKey:true},{key:'s',ctrlKey:true},{key:'ㄴ',code:'KeyS',metaKey:true}]) {
                    const before=calls;
                    const e=new KeyboardEvent('keydown',{bubbles:true,cancelable:true,...options});
                    field.dispatchEvent(e);
                    check(calls===before+1,'save shortcut lost or duplicated');
                    check(e.defaultPrevented,'browser save not prevented');
                  }
                  for(const options of [{key:'s'},{key:'s',metaKey:true,altKey:true},{key:'s',metaKey:true,shiftKey:true},{key:'s',metaKey:true,repeat:true},{key:'s',metaKey:true,isComposing:true},{key:'s',ctrlKey:true,keyCode:229}]) {
                    const before=calls;
                    field.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,cancelable:true,...options}));
                    check(calls===before,'unintended save');
                  }
                  const dialog=document.createElement('dialog');dialog.append(field);document.body.append(dialog);dialog.showModal();
                  const beforeModal=calls;
                  for(const options of [{key:'s',metaKey:true},{key:'s',ctrlKey:true}])field.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,cancelable:true,...options}));
                  check(calls===beforeModal,'modal saved background editor');dialog.close();dialog.remove();
                  field.remove();
                  let liveCalls=0,jumpCalls=0;
                  runLiveScriptureAction=()=>{liveCalls++};jumpPresenterToSlideInput=()=>{jumpCalls++};clearPresenterJumpDraft=()=>{jumpCalls++};
                  for(const attr of ['data-live-scripture-input','data-presenter-jump-input','data-presenter-citation-reference-input']){
                    const input=document.createElement('input');input.setAttribute(attr,'');input.value='조합 초안';document.body.append(input);input.focus();input.setSelectionRange(1,3);
                    for(const options of [{key:'Enter',isComposing:true},{key:'Escape',isComposing:true},{key:'Enter',keyCode:229},{key:'Escape',keyCode:229}]){
                      const event=new KeyboardEvent('keydown',{bubbles:true,cancelable:true,...options});
                      Object.defineProperty(event,'target',{value:input});handleDetailKeydown(event);
                      check(!event.defaultPrevented&&input.value==='조합 초안'&&input.selectionStart===1,'IME draft/caret changed');
                    }
                    check(liveCalls===0&&jumpCalls===0,'IME output/jump command');input.remove();
                  }
                  const query='조합검색';state.search=query;state.module='praise';let resolves,lookups=0,navigations=0;
                  getScriptureSearchShortcut=()=>{lookups++;return new Promise(r=>resolves=r)};runScriptureSearchShortcut=async()=>{navigations++};
                  await handleSearchKeydown({key:'Enter',isComposing:true});await handleSearchKeydown({key:'Enter',keyCode:229});check(!lookups,'IME search request');
                  const waiting=handleSearchKeydown({key:'Enter',preventDefault(){}});state.search='수정검색';resolves({type:'reference'});await waiting;check(!navigations,'stale query navigation');
                  saveAll=original;
                  state.module='presenter';
                  state.selectedServiceId='shortcut-fixture';
                  state.services=[{id:'shortcut-fixture'}];
                  state.dirty.service=false;
                  state.saving=false;
                  presenterViewServiceId=()=>state.selectedServiceId;
                  const id=state.selectedServiceId;
                  state.serviceItems[id]=[];
                  captureCleanFingerprint('service');
                  const saves=[];
                  saveService=async target=>{saves.push(target);return true};
                  syncSaveButtonChrome();
                  check(refs.saveAllBtn.disabled && await saveAll()===true && !saves.length,'clean editor requested save');
                  state.dirtyServiceElementIds.set('other-worship',new Set(['unsaved-row']));
                  finishServiceSaveDirtyState(true,id);
                  syncSaveButtonChrome();
                  check(state.dirty.service && refs.saveAllBtn.disabled && await saveAll()===true && !saves.length,
                    'unrelated worship draft enabled the current save');
                  check(state.dirtyServiceElementIds.get('other-worship').has('unsaved-row'),'other draft was cleared');
                  pendingSundayEditSync.set('fixture-link',{sourceServiceId:id});
                  syncSaveButtonChrome();
                  check(!refs.saveAllBtn.disabled && refs.saveAllBtn.hasAttribute('data-save-retry')
                    && refs.saveAllBtn.title==='연결 예배 재시도','linked retry indistinguishable from a draft');
                  pendingSundayEditSync.delete('fixture-link');
                  const draft=document.createElement('textarea');
                  Object.assign(draft.dataset,{serviceItemField:'assignee',serviceItemIndex:'0',serviceId:id,initialValue:'기존 담당'});
                  draft.value='수정 담당';refs.detailPane.append(draft);
                  handleDetailInput({target:draft,stopPropagation(){}});
                  check(!refs.saveAllBtn.disabled && !refs.saveAllBtn.hasAttribute('data-save-retry'), 'real pending input did not enable save');
                  check(await saveAll()===true && saves[0]===id,'pending input did not use the existing save');
                  draft.value=draft.dataset.initialValue;
                  handleDetailInput({target:draft,stopPropagation(){}});
                  check(refs.saveAllBtn.disabled && await saveAll()===true && saves.length===1,'reverted input still requested save');
                  const tabSession=window.MINDEX_PAGE_TAB_SESSION,tab=state.pageTabs[state.pageTabIndex];
                  draft.dataset.presenterPreviewValue=draft.dataset.initialValue;
                  draft.value='탭 초안';tabSession.capture(tab);
                  const rebuilt=draft.cloneNode(false);
                  delete rebuilt.dataset.initialValue;delete rebuilt.dataset.presenterPreviewValue;
                  rebuilt.value='기존 담당';draft.replaceWith(rebuilt);
                  const renderBefore=render;render=()=>{};
                  try {
                    tabSession.restore(tab);
                    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r))));
                  } finally { render=renderBefore; }
                  check(rebuilt.value==='탭 초안' && rebuilt.dataset.initialValue==='기존 담당' && !refs.saveAllBtn.disabled
                    && saves.length===1,'remounted field lost its draft, baseline, or save state');
                  rebuilt.remove();
                  state.dirtyServiceElementIds.clear();state.dirty.service=false;
                  const refsForReading=['요한복음 3:16'];
                  const reading={id:'stable-reading',label:'성경봉독',raw_title:formatServiceScriptureReferenceList(refsForReading),
                    _worshipSlotKey:'word.reading',memo:serializeServiceItemMemo({elementType:'scripture_body',scriptureReferences:refsForReading,scriptureReference:refsForReading[0],slides:[]})};
                  state.serviceItems[id]=[reading];
                  serviceItemScriptureReferences=()=>refsForReading;
                  validateScriptureReferences=async()=>({references:[{}]});
                  schedulePresenterRefreshForService=()=>{};renderPresenterControlState=()=>{};
                  updateSaveState=syncSaveButtonChrome;
                  await resolveServiceScriptureBodyReference(id,0,{renderDetail:false});
                  check(!state.dirty.service && refs.saveAllBtn.disabled,'unchanged scripture verification marked the editor dirty');
                  return 'PASS shortcuts, clean/cross-tab no-op, linked retry, restored draft and baseline, unchanged scripture';
                }'''))
                browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__':
    main()
