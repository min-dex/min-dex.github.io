import argparse
from smoke_app import launch_chromium, start_local_app_server, sync_playwright


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--url')
    args = parser.parse_args()
    server, url = (None, args.url) if args.url else start_local_app_server()
    try:
        with sync_playwright() as p:
            browser = launch_chromium(p)
            page = browser.new_page()
            page.route('**/*supabase*/**', lambda route: route.abort())
            page.goto(url + '?output=presenter', wait_until='domcontentloaded')
            page.wait_for_function("typeof state !== \"undefined\" && typeof compactSearchValue === \"function\" && !document.body.classList.contains('ui-booting') && (typeof appendPresenterCitationReference === 'function')")
            result = page.evaluate('''async () => {
              const assert=(value,message)=>{if(!value)throw Error(message)};
              const slide={id:'verse-45',type:'scripture',elementType:'scripture_text',layout:'lower_bar_text',
                title:'마태복음 5:45',marker:'마태복음 5:45',referenceBook:'마태복음',referenceRange:'5:45',text:'45   본문 테스트'};
              const mount=document.createElement('div');
              mount.innerHTML=renderPresenterSlideFrame({...slide,scriptureContext:'citation'},{noChromakey:true});
              assert(mount.querySelector('.presenter-scripture-reading-ref')?.textContent==='마태복음 5:45','fullscreen reference');
              mount.innerHTML=renderPresenterSlideFrame({...slide,scriptureContext:'reading'},{noChromakey:true});
              assert(mount.querySelector('.presenter-citation-tab, .presenter-scripture-reading-ref')?.textContent==='마태복음 5:45','reading changed');
              const inline=presenterCitationScriptureText({number:45,text:'본문',referenceBook:'마태복음',referenceRange:'5:45'},{},'citation-chromakey');
              assert(inline==='마 5:45   본문','chromakey citation');
              assert(slide.title==='마태복음 5:45' && formatServiceScriptureReferenceList('마 5:45')==='마태복음 5:45','stored/display title changed');
              for(const [code,name] of Object.entries(KOREAN_BIBLE_BOOK_NAMES)) {
                assert(presenterCitationBookName(name)===MINDEX_CONSTANTS.KOREAN_BIBLE_BOOK_ABBREVIATIONS[code],code+' abbreviation');
              }
              assert(presenterSlideMatchesScriptureReference(slide,parseBibleReference('마 5:45-48')),'range first verse');
              assert(presenterSlideMatchesScriptureReference({...slide,title:'마태복음 5:45-46'},parseBibleReference('마 5:46')),'combined verse');
              assert(!presenterSlideMatchesScriptureReference(slide,parseBibleReference('마 5:46')),'wrong verse');
              assert(!presenterSlideMatchesScriptureReference(slide,parseBibleReference('막 5:45')),'wrong book');
              const generated=buildPresenterScriptureTextSlides({id:'generated',label:'인용 구절',raw_title:'마 5:45-48',memo:JSON.stringify({
                scriptureReferences:['마 5:45-48'],manualScripture:{reference:'마 5:45-48',verses:[45,46,47,48].map(number=>({number,text:'본문'}))}
              })},{sectionKey:'sermon',elementId:'generated'},0);
              assert(generated.length===4,'generated fixture');
              const citationControl=buildPresenterSlidesForServiceItem({id:'citation-control',label:'인용 구절',raw_title:'마 5:45-48',memo:JSON.stringify({
                elementType:'scripture_body',scriptureReferences:['마 5:45-48'],manualScripture:{reference:'마 5:45-48',verses:[45,46,47,48].map(number=>({number,text:'본문'}))}
              })},{id:'citation-control-service',type_id:'fixture'},0,{allowHydration:false});
              assert(citationControl.length===5 && citationControl.at(-1).liveScriptureControl,'citation control blank missing');
              assert(generated.findIndex(s=>presenterSlideMatchesScriptureReference(s,parseBibleReference('마 5:47')))===2,'range metadata hid individual verse');
              assert(generated.filter(s=>presenterSlideMatchesScriptureReference(s,parseBibleReference('마 5:47'))).length===1,'multiple verses matched');
              const serviceId='citation-fixture',elementId='citation-element';
              const setup=()=>{
                state.selectedServiceId=serviceId;
                state.services=[{id:serviceId,type_id:'fixture'}];
                state.serviceItems[serviceId]=[{id:elementId,service_id:serviceId,label:'인용 구절',memo:''}];
              };
              setup();
              let resolverCalls=0;
              resolveServiceScriptureBodyReference=async()=>{resolverCalls++};
              await resolveServiceScriptureBeforeSave(serviceId,0);
              assert(resolverCalls===1,'citation skipped scripture resolver');
              const projectedCitationId='citation-projected';
              getServiceOutlineItems=()=>[{id:projectedCitationId,_serviceItemIndex:0,label:'인용 구절'}];
              const projectedTarget=resolvePresenterCitationTarget(serviceId,projectedCitationId,'sermon.citation');
              assert(projectedTarget.item?.id===elementId && projectedTarget.index===0,'citation projection did not resolve source item');
              const input=document.createElement('input');
              input.dataset.serviceId=serviceId;input.dataset.presenterCitationElementId=elementId;
              input.dataset.presenterCitationReferenceInput='';
              const status=document.createElement('small');status.dataset.citationStatus='';
              const entry=document.createElement('div');entry.append(input,status);
              document.body.append(entry);
              refs.rightSidebar=document.createElement('aside');
              const nextButton=document.createElement('button');
              nextButton.dataset.presenterAction='next';nextButton.dataset.serviceId=serviceId;
              refs.rightSidebar.append(nextButton);document.body.append(refs.rightSidebar);
              let live=false,actions=[],saves=0,resolutions=0,release,opens=0,scrolls=0,reservations=0,closed=0;
              isPresenterOutputWindowOpen=()=>live;
              window.open=()=>{reservations++;return {closed:false,location:{replace:()=>{}},close(){this.closed=true;closed++}}};
              openPresenterOutput=async()=>{opens++};
              presenterControllerIsLive=()=>live;
              runPresenterAction=(action,id,options)=>{
                assert(options.scroll===false && options.scrollOutline===false,'citation submission requested scrolling');
                actions.push(['live',action,options.index]);
              };
              setPresenterPendingSlide=(id,index)=>actions.push(['pending',index]);
              renderPresenterControlState=()=>{};
              updateSaveState=()=>{};
              scrollPresenterBoardToIndex=()=>{scrolls++};
              // Navigation is isolated from DB validation; shared validator has its own fixture suite.
              validateScriptureReferences=async()=>({valid:true});
              saveServiceItemPatch=async()=>{saves++;return true};
              showToast=()=>{};
              presenterSlidesForService=()=>[{...slide,elementId:'different'}, {...slide,elementId}, {...slide,elementId,title:'마태복음 5:46'}];
              resolveServiceScriptureBeforeSave=()=>{resolutions++;return new Promise(resolve=>{release=resolve})};
              for(const autoOutput of [true,false]) for(const isLive of [false,true]) {
                presenterCitationAutoOutput=autoOutput;
                setup();live=isLive;actions=[];input.value='마 5:45-48';input.focus();
                const before=resolutions,priorOpens=opens,priorScrolls=scrolls,priorReservations=reservations;
                const pending=appendPresenterCitationReference(input);
                await appendPresenterCitationReference(input);
                assert(resolutions===before+1,'duplicate Enter');
                presenterCitationAutoOutput=!autoOutput;
                release();await pending;
                const expected=autoOutput?[['live','jump',1]]:[];
                assert(JSON.stringify(actions)==JSON.stringify(expected),'wrong navigation '+JSON.stringify(actions));
                assert(opens-priorOpens===(autoOutput&&!isLive?1:0),'output opening');
                assert(reservations-priorReservations===(autoOutput&&!isLive?1:0),'gesture window reservation');
                assert(scrolls===priorScrolls,'citation submission scrolled away from input');
                assert(input.value==='' && !pendingPresenterCitationRequests.size,'input or lock not cleared');
                assert(document.activeElement===(autoOutput?nextButton:input),'incorrect keyboard focus after submit');
                assert(status.textContent===(autoOutput?'송출 확인 중…':'추가됨'),'premature output confirmation');
                if(autoOutput){
                  const receipt={serviceId,slideId:slide.id,transportIssuedAt:presenterCitationFeedback.issuedAt};
                  acknowledgePresenterCitationOutput({...receipt,slideId:'other'});
                  acknowledgePresenterCitationOutput({...receipt,transportIssuedAt:receipt.transportIssuedAt-1});
                  assert(status.textContent==='송출 확인 중…','unrelated receipt confirmed output');
                  acknowledgePresenterCitationOutput(receipt);
                  assert(status.textContent==='송출됨','matching frame was not confirmed');
                }
              }
              setup();presenterCitationAutoOutput=true;live=true;input.value='마 5:45';input.focus();
              resolveServiceScriptureBeforeSave=async()=>{};
              let finishSave,saveOptions;
              saveServiceItemPatch=async(id,index,options)=>{saveOptions=options;return new Promise(resolve=>{finishSave=resolve})};
              const saving=appendPresenterCitationReference(input);
              while(!finishSave) await Promise.resolve();
              assert(pendingPresenterCitationRequests.size===1,'lock released before persistence');
              assert(document.activeElement===nextButton,'next control must receive focus before persistence');
              assert(saveOptions._itemId===elementId,'save target is not stable identity');
              finishSave(false);const failedSave=await saving;assert(failedSave?.ok===false&&failedSave.message,'failed save acknowledged success');
              assert(input.value==='마 5:45' && !pendingPresenterCitationRequests.size,'failed save did not retain retry input');
              assert(status.textContent==='저장 실패 · Enter로 재시도','missing inline retry feedback');
              saveServiceItemPatch=async()=>true;
              input.focus();input.value='마 5:45';
              resolveServiceScriptureBeforeSave=()=>new Promise(resolve=>{release=resolve});
              release=null;const typing=appendPresenterCitationReference(input);
              while(!pendingPresenterCitationRequests.size) await Promise.resolve();
              input.value='새 주소';
              while(!release) await Promise.resolve();
              release();await typing;
              assert(input.value==='새 주소' && document.activeElement===input,'new draft lost focus');
              release=null;
              presenterCitationAutoOutput=true;live=false;
              setup();actions=[];input.value='잘못된 성경 주소';
              const before=resolutions;await appendPresenterCitationReference(input);
              assert(resolutions===before && !actions.length && input.value,'invalid reference changed output');
              input.value='마 5:45';resolveServiceScriptureBeforeSave=async()=>{throw Error('offline')};
              await appendPresenterCitationReference(input);
              assert(!actions.length && input.value && !pendingPresenterCitationRequests.size,'failed lookup navigation/lock');
              assert(closed===1,'failed lookup left reserved window');
              const beforeMissingTarget=JSON.stringify(state.serviceItems[serviceId][0]);
              const beforeMissingDirty=state.dirty.service;
              resolveServiceScriptureBeforeSave=async()=>{};
              presenterSlidesForService=()=>[{...slide,elementId:'different'}];
              input.value='마 5:46';await appendPresenterCitationReference(input);
              assert(JSON.stringify(state.serviceItems[serviceId][0])===beforeMissingTarget,'missing target left citation draft behind');
              assert(state.dirty.service===beforeMissingDirty,'missing target changed dirty state');
              setup();live=true;actions=[];presenterCitationAutoOutput=false;
              presenterSlidesForService=()=>[{...slide,elementId}];input.value='마 5:45';
              const stale=await appendPresenterCitationReference(input,{autoOutput:true,canOutput:()=>false});
              assert(stale.ok===false&&!actions.length,'late remote request overwrote PC navigation');
              assert(state.serviceItems[serviceId][0].raw_title.includes('5:45'),'late remote request lost added reference');
              input.value='마 5:45';
              const remote=await appendPresenterCitationReference(input,{autoOutput:true,canOutput:()=>true});
              assert(remote.ok&&actions.length===1&&!presenterCitationAutoOutput,'remote send did not use shared jump or changed PC preference');
              actions=[];live=false;input.value='마 5:45';
              state.presenter.outputPendingAt=Date.now();state.presenter.outputAttemptServiceId=serviceId;
              const openingCount=opens, reservationCount=reservations;
              const pendingOutput=await appendPresenterCitationReference(input,{autoOutput:true});
              assert(pendingOutput.ok&&actions.length===1&&opens===openingCount&&reservations===reservationCount,
                'citation opened a second output during startup');
              state.presenter.outputPendingAt=0;live=true;actions=[];input.value='마 5:45';
              const originalFrozen=MindexPresenterRefresh.frozen;
              MindexPresenterRefresh.frozen=()=>true;
              const held=await appendPresenterCitationReference(input,{autoOutput:true});
              MindexPresenterRefresh.frozen=originalFrozen;
              assert(held.ok&&!actions.length&&status.textContent==='추가됨','citation changed frozen output or waited for a frame');
              actions=[];
              const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.dataset.presenterCitationAutoOutput='';
              document.body.append(checkbox);checkbox.addEventListener('change',handleDetailChange);
              checkbox.checked=false;checkbox.dispatchEvent(new Event('change'));
              assert(presenterCitationAutoOutput===false && !actions.length,'toggle changed output');
              let submitted=0;appendPresenterCitationReference=async()=>{submitted++};
              input.addEventListener('keydown',handleDetailKeydown);
              input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true,cancelable:true}));
              assert(submitted===0,'IME Enter submitted');
              const event=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true});
              input.dispatchEvent(event);
              assert(submitted===1 && event.defaultPrevented,'Enter not handled');
              return {books:66,saves,rangeNavigation:true,liveAndPending:true,duplicateGuard:true,imeGuard:true};
            }''')
            print('PASS citation-only abbreviations and Enter navigation:', result)
            browser.close()
    finally:
        if server:
            server.shutdown()


if __name__ == '__main__':
    main()
