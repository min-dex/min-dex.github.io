"""Instance-only offering toggle, persistence, projection and restore."""

import os
from urllib.parse import urlsplit
os.environ['MINDEX_SMOKE_OFFLINE'] = '1'

from smoke_app import launch_chromium, start_local_app_server, sync_playwright
from smoke_app import prepare_server_state_fixture


def run(browser, url):
    context = browser.new_context()
    context.add_init_script("Element.prototype.requestFullscreen=async()=>{};Element.prototype.webkitRequestFullscreen=()=>{};window.open=()=>null")
    context.route('**/*', lambda route: route.continue_() if urlsplit(route.request.url).netloc == urlsplit(url).netloc else route.abort())
    page = context.new_page()
    page.goto(url + '?output=presenter', wait_until='domcontentloaded')
    page.wait_for_function("typeof replaceServiceOfferingSpecial === 'function'")
    prepare_server_state_fixture(page)
    results = page.evaluate("""async () => {
      const check = (ok, msg) => { if (!ok) throw Error(msg); };
      const clone = value => JSON.parse(JSON.stringify(value));
      const sid = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
      const columns = {inputMode:true, contentState:true};
      const results = [];
      refs.detailPane = document.createElement('section');
      document.body.append(refs.detailPane);
      requireClient = () => true;
      ensureWorshipServiceRowsLoadedForPersistence = async () => {};
      worshipElementTypedStateColumns = async () => columns;
      captureWorshipRecoverySnapshot = () => {};
      updateSaveState = () => {};
      refreshPresenterForService = () => {};
      renderServiceList = () => {};
      render = () => {};
      captureCleanFingerprint = () => {};
      let fail = false, writes = [];
      state.client = {from:()=>{throw Error('Direct table write attempted')}};
      worshipAtomicClient = async () => ({commit:async request => {
        writes.push(clone(request));
        if (typeof window.videoSaveCount === "number") window.videoSaveCount++;
        if(fail)throw Error('injected failure');
        return {sections:clone(request.rows.sections),elements:clone(request.rows.elements),
          service:{source_ref:{mindexServiceDocument:clone(request.document)}}};
      }});
      const fixture = type => {
        // Build a real service scaffold for the atomic element-save path.
        const service = {id:sid, type_id:type, date:'2026-09-13'};
        state.services = [service];
        state.selectedServiceId = sid;
        state.saving = false; activeServiceSavePromise = null;
        state.dirtyServiceElementIds = new Map();
        state.dirtyServiceStructureIds = new Set();
        state.dirtyServiceTypeIds = new Set();
        state.templateElementSuppressions = new Map();
        state.dirty.service = false;
        // Keep sibling slots so source replacement exercises normal service shape.
        const scaffold = buildWorshipServiceScaffold(sid, type, {service});
        const items = groupWorshipElements(scaffold.sections, scaffold.elements)[sid];
        const item = items.find(x => x.label === '봉헌찬송');
        if (!item) throw Error(type+' scaffold has no 축도');
        item.assignee = '원래 담당 목사';
        item.memo = serializeServiceItemMemo({...parseServiceItemMemo(item.memo), note:'원래 메모'});
        item._worshipElementTemplateModified = true;
        const rows = buildWorshipPersistenceRows(service, items, {}, {}, {elementTypedStateColumns:columns});
        state.worshipSections = rows.sections; state.worshipElements = rows.elements;
        state.serviceItems = {[sid]:groupWorshipElements(rows.sections, rows.elements)[sid]};
        refs.detailPane.innerHTML = '';
        writes = []; fail = false;
        return service;
      };
      const regular = fixture('sunday-second');
      const special = getServiceItems(sid).find(x=>x.label==='특송');
      check(special._worshipSectionTitle==='특별찬양','special section heading');
      const picker = renderPresenterServiceChoices(special,regular,'praise');
      check(picker.includes('data-special-song-label="칸타타"') && picker.includes('data-special-song-label="특송"'),'special picker');
      special.assignee='찬양대'; special.raw_title='테스트';
      for (const specialLabel of ['칸타타','특송']) {
        check(await setServiceOfferingSpecial(sid,special.id,null,{specialLabel}),'label save');
        const request=writes.at(-1);
        check(request.document.sourceText.includes('[[특별찬양]]') && request.document.sourceText.includes('['+specialLabel+']'),'source heading');
        const projected=projectWorshipServiceItemsFromTemplate(regular,getServiceItems(sid)).filter(x=>x._worshipSectionKey==='special_song');
        check(projected.length===1 && projected[0].label===specialLabel && projected[0].id===special.id,'reopen label');
        check(projected[0].raw_title==='테스트' && projected[0].assignee==='찬양대','reopen content');
      }
      const service = fixture('sunday-second');
      let target = getServiceItems(sid).find(x => x.label === '봉헌찬송');
      const other = clone(target);
      check(await setServiceOfferingSpecial(sid, target.id, true), 'save failed');
      check(writes.some(x => x.rows.elements.some(e => e.source_ref?.slotKey === 'offering.special')), 'replacement not sent to RPC');
      check(other.label === '봉헌찬송', 'separate instance changed');
      check(writes.at(-1).document.sourceText.includes('[봉헌특송]'), 'source label not updated');
      check(!writes.at(-1).document.sourceText.includes('[봉헌찬송]'), 'old source block remained');
      target = getServiceItems(sid).find(x => x.label === '봉헌특송');
      check(await setServiceOfferingSpecial(sid, target.id, false), 'restore save failed');
      check(writes.at(-1).document.sourceText.includes('[봉헌찬송]') && !writes.at(-1).document.sourceText.includes('[봉헌특송]'), 'source reversal failed');
      target = getServiceItems(sid).find(x => x.label === '봉헌찬송');
      const praiseMemo = target.memo;
      check(await setServiceOfferingSpecial(sid, target.id, 'video'), 'video save failed');
      target = getServiceItems(sid).find(x => x.label === '봉헌찬송');
      check(target && serviceItemSlotKey(target) === 'offering.media', 'video lost in projection');
      check(getServiceItems(sid).filter(serviceItemCanToggleOfferingSpecial).length===1, 'duplicate offering');
      check(!sundaySharedContentKey(target, service), 'video linked to shared hymn');
      check(writes.at(-1).document.sourceText.includes('[봉헌찬송]'), 'video source changed the offering label');
      target.raw_title = '봉헌 영상 제목';
      target.memo = serializeServiceItemMemo({...parseServiceItemMemo(target.memo), asset:{url:'https://example.test/offering.mp4',type:'video'}});
      Object.assign(state.serviceItems[sid].find(x => x.id === target.id), target);
      const videoMemo = target.memo;
      check(await setServiceOfferingSpecial(sid, target.id, 'special'), 'video to special failed');
      target = getServiceItems(sid).find(x => x.label === '봉헌특송');
      check(parseServiceItemMemo(target.memo).note === parseServiceItemMemo(praiseMemo).note, 'praise memo lost');
      check(await setServiceOfferingSpecial(sid, target.id, 'video'), 'video restore failed');
      target = getServiceItems(sid).find(x => x.label === '봉헌특송');
      check(!target.raw_title, 'prior video title revived');
      check(!parseServiceItemMemo(target.memo).asset.url, 'prior video asset revived');
      check(!parseServiceItemMemo(target.memo).offeringVariants, 'prior-mode snapshot retained');
      check(await setServiceOfferingSpecial(sid, target.id, 'hymn'), 'hymn restore failed');
      target = getServiceItems(sid).find(x => x.label === '봉헌찬송');
      results.push('three modes / atomic reload / prior-mode removal / shared exclusion');
      fail = true;
      check(await setServiceOfferingSpecial(sid, target.id, true) === false, 'failure reported success');
      check(state.dirty.service && getServiceItems(sid).some(x => x.label === '봉헌특송'), 'failure lost draft');
      results.push('real save path / restore / failure retains draft');
      fail = false;
      target = getServiceItems(sid).find(x => x.label === '봉헌특송');
      refs.detailPane.innerHTML = presenterServiceInputControls(target, getServiceItems(sid).findIndex(x => x.id === target.id), service);
      refs.detailPane.addEventListener('click', handleDetailClick);
      document.getElementById('presenterOutputRoot')?.remove();
      return results;
    }""")
    for result in results:
        print('PASS', result, flush=True)
    page.get_by_role('button', name='봉헌찬송', exact=True).click()
    page.wait_for_function("!state.saving && getServiceItems(state.selectedServiceId).some(x => x.label === '봉헌찬송')")
    print('PASS actual delegated button click', flush=True)
    page.evaluate("""() => {
      const id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
      const service = {id, type_id:'young-adult', date:'2026-12-06'};
      state.services=[service];state.selectedServiceId=id;state.module='presenter';
      state.loadedWorshipServiceIds=new Set([id]);
      const scaffold=buildWorshipServiceScaffold(id,service.type_id,{service});
      const items=groupWorshipElements(scaffold.sections,scaffold.elements)[id];
      const target=items.find(item=>serviceItemCanToggleOfferingSpecial(item));
      target.label='봉헌특송';target.raw_title='기존 곡';
      target.memo=serializeServiceItemMemo({...parseServiceItemMemo(target.memo),note:'보존할 메모'});
      target._worshipElementTemplateModified=true;
      const rows=buildWorshipPersistenceRows(service,items,{},{},{elementTypedStateColumns:{inputMode:true,contentState:true}});
      state.worshipSections=rows.sections;state.worshipElements=rows.elements;
      state.serviceItems={[id]:groupWorshipElements(rows.sections,rows.elements)[id]};
      state.dirty.service=false;state.dirtyServiceElementIds=new Map();state.dirtyServiceStructureIds=new Set();
      window.videoSaveCount=0;window.videoRequests=0;
      window.offeringState=()=>getServiceItems(id).find(item=>serviceItemCanToggleOfferingSpecial(item));
      window.beforeOffering=JSON.stringify(offeringState());
      const result = (title, url) => ({title, asset_name:title+'.mp4', asset_url:url, service_date:'2026-11-29'});
      window.videoQueries=[];
      window.finishSlowVideoSearch=null;
      state.client={
        from:()=>{throw Error('video search must never read the history table')},
        rpc:async(name,args)=>{
          if(name!=='search_offering_videos_v1') throw Error('wrong video endpoint '+name);
          videoRequests++;
          videoQueries.push(args.p_query);
          if(args.p_query==='느린') return new Promise(resolve=>{finishSlowVideoSearch=()=>resolve({data:[result('느린 노래','/old.mp4')]})});
          if(args.p_query==='실패') return {error:{message:'injected lookup failure'}};
          if(args.p_query==='히즈쇼') return {data:[result('문들아 머리 들어라',CHILDREN_OFFERING_VIDEO_URL)]};
          if(args.p_query==='감사') return {data:[result('감사 노래','/fixture-1.mp4')]};
          if(args.p_query==='감사노래') return {data:[result('감사 노래','/wrong.mp3'),result('감사 노래 합창','/other.mp4'),result('감사 노래','/fixture-1.mp4')]};
          if(args.p_query==='두판본') return {data:[result('두 판본','/one.mp4'),result('두 판본','/two.mp4')]};
          return {data:[]};
        }
      };
      bindDetailInteractionRoot(refs.detailPane);
      renderCurrentServiceModuleDetail=()=>{
        const item=offeringState();
        refs.detailPane.innerHTML=presenterServiceInputControls(item,getServiceItems(id).indexOf(item),service);
      };
      renderCurrentServiceModuleDetail();
    }""")
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    mode=page.get_by_role('combobox',name='찬양 출력 유형')
    assert mode.locator('option').all_text_contents().count('DB: 영상')==1
    assert mode.locator('option').all_text_contents().count('DB: 음원')==1
    assert page.get_by_role('button',name='DB: 영상',exact=True).count()==0
    previous_mode=mode.input_value()
    mode.select_option('offering_video')
    mode.select_option(previous_mode)
    assert page.get_by_role('searchbox',name='곡명',exact=True).count()==0
    assert page.evaluate('JSON.stringify(offeringState())===beforeOffering && videoSaveCount===0')
    mode.select_option('offering_video')
    search=page.get_by_role('searchbox',name='곡명',exact=True)
    assert page.evaluate('JSON.stringify(offeringState())===beforeOffering && videoSaveCount===0 && videoRequests===0')
    search.fill('히즈쇼')
    alias_result=page.get_by_role('option',name='문들아 머리 들어라 2026-11-29')
    alias_result.wait_for()
    assert page.evaluate("JSON.stringify(videoQueries)==='[\"히즈쇼\"]'")
    search.fill('느린')
    page.wait_for_function('finishSlowVideoSearch!==null')
    search.evaluate("""field=>{
      field.value='실패';
      field.dispatchEvent(new InputEvent('input',{bubbles:true}));
      field.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    }""")
    page.get_by_text('봉헌찬양 영상을 불러오지 못했어요. 다시 검색해 주세요.').wait_for()
    search.fill('감사')
    search.press('Enter')
    result=page.get_by_role('option',name='감사 노래 2026-11-29')
    result.wait_for()
    page.evaluate('finishSlowVideoSearch()')
    search.press('Enter')
    result.wait_for()
    assert page.locator('[data-offering-video-choice]:visible').count()==1
    assert page.evaluate("videoQueries.join(',')==='히즈쇼,느린,실패,감사' && videoSaveCount===0 && JSON.stringify(offeringState())===beforeOffering"), page.evaluate("({videoQueries,videoSaveCount,before:JSON.stringify(offeringState())===beforeOffering})")
    search.fill('두 판본')
    search.press('Enter')
    page.wait_for_function("document.querySelectorAll('[data-offering-video-choice]').length===2")
    assert page.evaluate('videoSaveCount===0')
    search.fill('감사 노래')
    search.press('Enter')
    page.wait_for_function('videoSaveCount===1 && !state.saving',timeout=5000)
    assert search.input_value()=='감사 노래'
    assert page.locator('[data-service-item-field="asset_name"]').count()==0
    summary=page.evaluate("""() => {
      const service=state.services[0];
      const reloadedItems=groupWorshipElements(state.worshipSections,state.worshipElements)[service.id];
      const reloaded=reloadedItems.find(item=>isOfferingVideoItem(item,parseServiceItemMemo(item.memo)));
      const projected=projectWorshipServiceItemsFromTemplate(service,reloadedItems);
      const slides=withPresenterElementTrailingBlanks(buildPresenterSlidesForServiceItem(reloaded,service,0,{allowHydration:false}),service);
      const source=MindexBulletin.resolveSource({
        service:{id:service.id,service_type_id:service.type_id,service_date:service.date},
        sections:state.worshipSections,elements:state.worshipElements,
      });
      return {label:reloaded.label,id:reloaded.id,originalId:JSON.parse(beforeOffering).id,
        choices:projected.filter(serviceItemCanToggleOfferingSpecial).length,
        types:slides.map(s=>s.type),title:slides[0].songTitleContent.title,url:slides[1].videoSrc,
        note:parseServiceItemMemo(reloaded.memo).note,bulletin:source.order.filter(row=>row.id===reloaded.id).map(row=>[row.label,row.content])};
    }""")
    assert summary['id']==summary.pop('originalId')
    summary.pop('id')
    assert summary=={'label':'봉헌특송','choices':1,'types':['song-title','video','blank'],'title':'감사 노래',
                     'url':'/fixture-1.mp4','note':'보존할 메모','bulletin':[['봉헌특송','감사 노래']]},summary
    undo=page.evaluate("""() => {
      const serviceId=state.selectedServiceId;
      const entry=serviceEditHistory.get(serviceId).at(-1);
      const original=JSON.parse(beforeOffering);
      const restored=reverseServiceEdit(entry,getServiceItems(serviceId))?.find(item=>item.id===original.id);
      return {ok: !entry.pending && restored?.memo===original.memo && restored.raw_title===original.raw_title
        && restored._worshipSlotKey===original._worshipSlotKey && videoSaveCount===1,
        pending:entry.pending, mismatches:entry.changes.filter(change=>serviceEditField(offeringState(),change.field)!==change.after).map(change=>[change.field,change.after,serviceEditField(offeringState(),change.field)])};
    }""")
    assert undo["ok"],undo
    assert mode.input_value()=='offering_video'
    search.fill('다듬은 곡명')
    page.get_by_role('button',name='현재 영상 제목으로 사용').click()
    page.wait_for_function('videoSaveCount===2 && !state.saving')
    assert search.input_value()=='다듬은 곡명'
    assert page.evaluate("parseServiceItemMemo(offeringState().memo).asset.url==='/fixture-1.mp4'")
    page.get_by_role('button',name='봉헌찬송',exact=True).click()
    page.wait_for_function('videoSaveCount===3 && !state.saving')
    assert page.evaluate("offeringState().label==='봉헌찬송' && parseServiceItemMemo(offeringState().memo).asset.url==='/fixture-1.mp4'")
    assert mode.input_value()=='offering_video'
    mode.select_option('lyrics_db')
    page.wait_for_function('videoSaveCount===4 && !state.saving')
    assert page.evaluate("offeringState().label==='봉헌찬송' && servicePraiseInputMode(offeringState())==='lyrics_db'")
    assert page.get_by_role('searchbox',name='곡명',exact=True).count()==0
    mode.select_option('offering_video')
    search.fill('직접 연결할 곡')
    page.get_by_role('button',name='직접 영상 연결').click()
    assert search.input_value()=='직접 연결할 곡'
    assert page.evaluate("parseServiceItemMemo(offeringState().memo).introSlide.title==='직접 연결할 곡' && videoSaveCount===4")
    search.fill('아직 파일이 없는 곡')
    page.get_by_role('button',name='곡명 적용').click()
    assert search.input_value()=='아직 파일이 없는 곡'
    assert page.evaluate("parseServiceItemMemo(offeringState().memo).introSlide.title==='아직 파일이 없는 곡' && videoSaveCount===4")
    assert not errors,errors
    print('PASS non-children video picker, one RPC per term, stale and failed lookups, no preselection write, one atomic save, same slot/title/output/bulletin',flush=True)

    context.close()


def main():
    server, url = start_local_app_server()
    try:
        with sync_playwright() as p:
            for engine in ('chromium', 'webkit'):
                browser = launch_chromium(p) if engine == 'chromium' else p.webkit.launch()
                try:
                    print(engine, flush=True)
                    run(browser, url)
                finally:
                    browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__':
    main()
