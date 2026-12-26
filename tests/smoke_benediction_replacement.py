"""Instance-only benediction replacement, persistence, projection and restore."""

from smoke_app import launch_chromium, start_local_app_server, sync_playwright, prepare_server_state_fixture


def run(browser, url):
    context = browser.new_context()
    context.route('**/*supabase*/**', lambda route: route.abort())
    page = context.new_page()
    page.goto(url + '?output=presenter', wait_until='domcontentloaded')
    page.wait_for_function("typeof replaceServiceBenediction === 'function'")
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
        if(fail)throw Error('injected failure');
        return {sections:clone(request.rows.sections),elements:clone(request.rows.elements),
          service:{source_ref:{mindexServiceDocument:clone(request.document)}}};
      }});
      const fixture = type => {
        // 2026-09-13 is a 김석범 Sunday, so the 1부 template has a 축도 (not 주기도문).
        const service = {id:sid, type_id:type, date:'2026-09-13'};
        state.services = [service];
        state.selectedServiceId = sid;
        state.saving = false; activeServiceSavePromise = null;
        state.dirtyServiceElementIds = new Map();
        state.dirtyServiceStructureIds = new Set();
        state.dirtyServiceTypeIds = new Set();
        state.templateElementSuppressions = new Map();
        state.dirty.service = false;
        // Derive the fixture from the real scaffold: a lone 축도 without its sibling
        // template elements is not a shape the app produces and made template
        // projection merge it with the fixed 송영.
        const scaffold = buildWorshipServiceScaffold(sid, type, {service});
        const items = groupWorshipElements(scaffold.sections, scaffold.elements)[sid];
        const item = items.find(x => x.label === '축도');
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
      const roundtrip = service => {
        const rows = buildWorshipPersistenceRows(service, getServiceItems(sid), {}, {}, {elementTypedStateColumns:columns});
        validateWorshipPersistenceRows(rows, {serviceId:sid});
        state.worshipSections = rows.sections; state.worshipElements = rows.elements;
        state.serviceItems[sid] = groupWorshipElements(rows.sections, rows.elements)[sid];
        return rows;
      };
      for (const type of ['wednesday','sunday-first','sunday-second','sunday-main','sunday-afternoon','monthly','young-adult']) {
        const service = fixture(type);
        const original = getServiceItems(sid).find(x => x.label === '축도');
        check(original, type+' missing original');
        const before = clone(original);
        check(parseServiceItemMemo(before.memo).note === '원래 메모', type+' stored note not loaded');
        check(presenterServiceInputControls(original, 0, service).includes('>주기도문</button>'), type+' missing common button');
        check(replaceServiceBenediction(original, true), type+' switch rejected');
        let rows = roundtrip(service);
        let replacement = getServiceItems(sid).find(x => x.label === '주기도문');
        check(replacement?.label === '주기도문' && replacement.assignee === '', type+' replacement lost');
        check(!getServiceItems(sid).some(x => x.label === '축도'), type+' benediction regenerated');
        check(presenterServiceInputControls(replacement, 0, service).includes('>축도</button>'), type+' missing restore');
        state.saving = true;
        check(!presenterServiceInputControls(replacement, 0, service).includes('disabled'), type+' save-time render leaves button locked');
        state.saving = false;
        const slides = buildPresenterSlidesForServiceItem(replacement, service, 0);
        check(JSON.stringify(slides).includes('하늘에 계신'), type+' prayer body missing from slides');
        replacement = getServiceItems(sid).find(x => x.label === '주기도문');
        check(replaceServiceBenediction(replacement, false), type+' restore rejected');
        rows = roundtrip(service);
        const restored = getServiceItems(sid).find(x => x.label === '축도');
        check(restored?.assignee === '' && !restored.raw_title, type+' original content lost '+JSON.stringify({before,restored}));
        check(parseServiceItemMemo(restored.memo).note === parseServiceItemMemo(before.memo).note, type+' original memo lost');
        check(!JSON.stringify(buildPresenterSlidesForServiceItem(restored, service, 0)).includes('하늘에 계신'), type+' prayer remained after restore');
        check(!rows.elements.some(x => x.config.benedictionReplacement), type+' stale override persisted');
        results.push(type+' common control / DB roundtrip / slides / restoration');
      }
      const authored = [{id:'a',label:'축도',raw_title:'사용자 제목',assignee:'담당자',_worshipSectionKey:'sending',_worshipElementTemplateModified:true},
        {id:'b',label:'주기도문',raw_title:'별도 입력 본문',_worshipSectionKey:'sending',_worshipElementTemplateModified:true}];
      const authoredBefore=JSON.stringify(authored);
      check(normalizeSendingConclusionProjectionItems(authored).length===2 && JSON.stringify(authored)===authoredBefore,'authored conclusions removed');
      const storedPrayer={...authored[1],raw_title:PUBLIC_LORDS_PRAYER_TEXT,assignee:'',_worshipElementTemplateModified:false,
        _worshipSlotKey:'sending.lords_prayer',memo:serializeServiceItemMemo({elementType:'body',inputMode:'text'})};
      const projected=mergeTemplateProjectionItem({...authored[0],_worshipSlotKey:'sending.benediction',memo:serializeServiceItemMemo({elementType:'title_person',inputMode:'text'})},storedPrayer);
      check(projected.label==='주기도문' && projected.raw_title===storedPrayer.raw_title && serviceMemoElementType(parseServiceItemMemo(projected.memo))==='body','stored prayer mixed with benediction template');
      check(projected._worshipSlotKey==='sending.lords_prayer','stored prayer lost slot');
      check(serviceElementContentStateForSave(projected).state!=='missing','prayer incorrectly missing');
      const template={...authored[0],raw_title:'',assignee:'기본 목사',_worshipSlotKey:'sending.benediction',
        memo:serializeServiceItemMemo({elementType:'title_person',inputMode:'text'})};
      const placeholder={...storedPrayer,memo:serializeServiceItemMemo({elementType:'body',introSlide:{title:'주기도문'}}),raw_title:'주기도문',assignee:'주기도문',_worshipTemplatePlaceholder:true};
      const generated=mergeTemplateProjectionItem(template,placeholder);
      check(generated.label==='축도' && generated.assignee==='기본 목사' && !generated.raw_title,'prayer placeholder leaked into benediction');
      check(!parseServiceItemMemo(generated.memo).introSlide?.title,'prayer intro leaked into benediction');
      const stale=normalizeServiceItem({...template,assignee:'주 기도문',raw_title:'주기도문'});
      check(!stale.assignee && !stale.raw_title,'legacy benediction retained prayer marker');
      check(serviceItemEditableAssigneeValue(stale,{type_id:'wednesday'})===defaultServiceBenedictionLeader('wednesday'),'default minister missing');
      check(normalizeServiceItem({...template,assignee:'주기도문 담당 목사'}).assignee==='주기도문 담당 목사','real name lost');
      check(publicWorshipBenedictionElement({typeId:'wednesday',person:'주기도문'}).person===defaultServiceBenedictionLeader('wednesday'),'invalid template person');
      const legacy={...authored[1],memo:serializeServiceItemMemo({benedictionReplacement:{version:1,original:{label:'축도',raw_title:'옛 제목',assignee:'옛 담당',memo:'보관 메모'}}})};
      check(replaceServiceBenediction(legacy,false) && legacy.raw_title==='옛 제목' && legacy.assignee==='옛 담당','legacy explicit switch lost');
      check(!parseServiceItemMemo(legacy.memo).benedictionReplacement,'legacy snapshot regenerated');
      const service = fixture('wednesday');
      let target = getServiceItems(sid).find(x => x.label === '축도');
      const contaminated={...target,assignee:'주기도문',raw_title:'주기도문'};
      const sanitized=buildWorshipPersistenceRows(service,[contaminated],{},{},{elementTypedStateColumns:columns});
      check(sanitized.elements.length===1 && !sanitized.elements[0].person && !sanitized.elements[0].title,'prayer marker persisted');
      check(contaminated.assignee==='주기도문','save mutated original input');
      check(!JSON.stringify(buildPresenterSlidesForServiceItem(generated,service,0)).includes('주기도문'),'prayer leaked into output');
      const other = clone(target);
      check(await setServiceBenedictionReplacement(sid, target.id, true), 'save failed');
      check(writes.some(x => x.rows.elements.some(e => e.source_ref.label === '주기도문')), 'selected mode not sent to RPC');
      check(!writes.some(x => x.rows.elements.some(e => e.config.benedictionReplacement)), 'prior-mode snapshot persisted');
      check(other.label === '축도', 'separate instance changed');
      target = getServiceItems(sid).find(x => x.label === '주기도문');
      check(await setServiceBenedictionReplacement(sid, target.id, false), 'restore save failed');
      target = getServiceItems(sid).find(x => x.label === '축도');
      fail = true;
      check(await setServiceBenedictionReplacement(sid, target.id, true) === false, 'failure reported success');
      check(state.dirty.service && getServiceItems(sid).some(x => x.label === '주기도문'), 'failure lost draft');
      results.push('real save path / restore / failure retains draft');
      fail = false;
      target = getServiceItems(sid).find(x => x.label === '주기도문');
      const failedWrites=writes.length;
      check(await setServiceBenedictionReplacement(sid,target.id,true) && writes.length>failedWrites,'retry did not save selected prayer');
      refs.detailPane.innerHTML = presenterServiceInputControls(target, getServiceItems(sid).findIndex(x => x.id === target.id), service);
      refs.detailPane.addEventListener('click', handleDetailClick);
      document.getElementById('presenterOutputRoot')?.remove();
      return results;
    }""")
    for result in results:
        print('PASS', result, flush=True)
    page.get_by_role('button', name='축도', exact=True).click()
    page.wait_for_function("!state.saving && getServiceItems(state.selectedServiceId).some(x => x.label === '축도')")
    print('PASS actual delegated button click', flush=True)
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
