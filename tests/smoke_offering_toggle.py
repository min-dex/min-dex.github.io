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
      target = getServiceItems(sid).find(x => x.label === '봉헌찬양');
      check(target && serviceItemSlotKey(target) === 'offering.media', 'video lost in projection');
      check(!getServiceItems(sid).some(x => x.label === '봉헌찬송'), 'duplicate hymn');
      check(!sundaySharedContentKey(target, service), 'video linked to shared hymn');
      check(writes.at(-1).document.sourceText.includes('[봉헌찬양]'), 'video source missing');
      target.raw_title = '봉헌 영상 제목';
      target.memo = serializeServiceItemMemo({...parseServiceItemMemo(target.memo), asset:{url:'https://example.test/offering.mp4',type:'video'}});
      Object.assign(state.serviceItems[sid].find(x => x.id === target.id), target);
      const videoMemo = target.memo;
      check(await setServiceOfferingSpecial(sid, target.id, 'special'), 'video to special failed');
      target = getServiceItems(sid).find(x => x.label === '봉헌특송');
      check(parseServiceItemMemo(target.memo).note === parseServiceItemMemo(praiseMemo).note, 'praise memo lost');
      check(await setServiceOfferingSpecial(sid, target.id, 'video'), 'video restore failed');
      target = getServiceItems(sid).find(x => x.label === '봉헌찬양');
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
      const id = 'children-video-test';
      const service = {id, type_id:'children', date:'2026-12-06'};
      const item = {id:'video-slot', service_id:id, label:'봉헌찬양', _worshipSectionKey:'offering',
        _worshipSlotKey:'offering.video', _worshipElementTemplateModified:true,
        memo:serializeServiceItemMemo({elementType:'video',inputMode:'asset',note:'보존할 메모'})};
      state.services=[service];
      state.selectedServiceId=id;
      state.serviceItems={[id]:[item]};
      state.dirty.service=false;
      const makeRow = (name, url, extra = {}) => ({
        asset:{kind:'video', name:name+'.mp4', url},
        source_ref:{slotKey:'offering.video'},
        config:{introSlide:{title:name}},
        mindex_worship_sections:{section_key:'offering',service:{service_date:'2026-11-29'}},
        ...extra,
      });
      const filters = {};
      const query = {
        select:()=>query,
        eq:(key,value)=>{filters[key]=value;return query},
        order:()=>query,
        range:async(from,to)=>{
          if(from!==0 || to!==99 || filters.element_type!=='video' ||
            filters['mindex_worship_sections.section_key']!=='offering' ||
            JSON.stringify(filters['mindex_worship_sections.service.service_type_id'])!=='"children"') throw Error('video query lost its scope');
          return {data:[makeRow('감사 노래','/fixture-1.mp4'),
            makeRow('기쁨 노래','/fixture-2.mp4'),
            makeRow('감사 숨김','/fixture-3.mp4',{content_state:{status:'suppressed'}}),
            makeRow('',CHILDREN_OFFERING_VIDEO_URL,{asset:{kind:'video',name:'-.mp4',url:CHILDREN_OFFERING_VIDEO_URL}})]};
        }
      };
      state.client={from:table=>{if(table!=='mindex_worship_elements')throw Error('wrong table');return query}};
      bindDetailInteractionRoot(refs.detailPane);
      refs.detailPane.innerHTML=renderPresenterServiceAssetInput(item,0,parseServiceItemMemo(item.memo));
    }""")
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.evaluate(r"""() => {
      window.videoPickerEvents = [];
      for (const type of ['keydown','click','submit']) {
        window.addEventListener(type, event => {
          if (event.target.closest('[data-offering-video-search]')) {
            videoPickerEvents.push([event.type, event.key, event.defaultPrevented]);
          }
        });
      }
    }""")
    search = page.get_by_role('searchbox', name='DB: 영상')
    title = page.get_by_role('textbox', name='봉헌찬양 곡명')
    fields = page.locator('.svc-offering-video-fields')
    wide_styles = fields.evaluate("""node => {
      const [title, search] = [...node.querySelectorAll('input')].map(input => input.getBoundingClientRect());
      const action = node.querySelector('button').getBoundingClientRect();
      return {first: title.left < search.left, level: Math.abs(title.top - search.top) < 1,
              sameHeight: title.height === search.height && search.height === action.height};
    }""")
    assert wide_styles == {'first': True, 'level': True, 'sameHeight': True}, wide_styles
    fields.evaluate("node => { node.style.maxWidth = '320px'; }")
    narrow_title, narrow_search = title.bounding_box(), search.bounding_box()
    assert narrow_search['y'] > narrow_title['y'] + narrow_title['height']
    assert narrow_title['x'] == narrow_search['x']
    fields.evaluate("node => { node.style.removeProperty('max-width'); }")
    search.fill('히즈쇼')
    search.press('Enter')
    expected = page.get_by_role('button', name='문들아 머리 들어라 2026-11-29')
    try:
        expected.wait_for(timeout=3000)
    except Exception as error:
        raise AssertionError((page.locator('[data-offering-video-search]').aria_snapshot(), page.evaluate('videoPickerEvents'), errors)) from error
    search.fill('감사')
    search.press('Enter')
    result = page.get_by_role('button', name='감사 노래 2026-11-29')
    result.wait_for()
    assert page.locator('[data-offering-video-choice]:visible').count() == 1
    result.click()
    assert page.get_by_role('textbox', name='봉헌찬양 곡명').input_value() == '감사 노래'
    summary = page.evaluate("""() => {
      const service = state.services[0], item = getServiceItems(service.id)[0];
      const memo = parseServiceItemMemo(item.memo);
      const rows = buildWorshipPersistenceRows(service,[item],{},{},{elementTypedStateColumns:{inputMode:true,contentState:true}});
      const reloaded = groupWorshipElements(rows.sections,rows.elements)[service.id][0];
      const slides = withPresenterElementTrailingBlanks(buildPresenterSlidesForServiceItem(reloaded,service,0,{allowHydration:false}),service);
      const source = MindexBulletin.resolveSource({
        service:{id:service.id,service_type_id:'children',service_date:service.date},
        sections:rows.sections, elements:rows.elements,
      });
      return {label:reloaded.label, mode:serviceMemoInputMode(parseServiceItemMemo(reloaded.memo),reloaded),
        types:slides.map(s=>s.type), title:slides[0].title, url:slides[1].videoSrc,
        note:memo.note, bulletin:source.order.map(row=>[row.label,row.content])};
    }""")
    assert summary == {'label':'봉헌찬양', 'mode':'asset', 'types':['title-content','video','blank'], 'title':'감사 노래',
                       'url':'/fixture-1.mp4', 'note':'보존할 메모', 'bulletin':[['봉헌찬양','감사 노래']]}, summary
    print('PASS DB video search and selection, saved title/video/blank, bulletin title, no implicit write', flush=True)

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
