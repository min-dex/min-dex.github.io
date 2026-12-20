import os,sys,json
os.environ['MINDEX_SMOKE_OFFLINE']='1'
sys.path.insert(0,'tests')
from smoke_app import start_local_app_server,sync_playwright,launch_chromium
from urllib.parse import urlsplit
from pathlib import Path
s,url=start_local_app_server()
try:
 with sync_playwright() as p:
  for engine in ['chromium','webkit']:
   b=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
   page=b.new_page()
   page.route('**/*',lambda r:r.continue_() if r.request.method=='GET' and urlsplit(r.request.url).netloc==urlsplit(url).netloc else r.abort())
   page.goto(url);page.wait_for_function("typeof state!=='undefined' && window.MindexBulletin && typeof loadServiceBulletinSource==='function'")
   result=page.evaluate(Path(__file__).with_suffix('.js').read_text())
   try:
    page.wait_for_function("document.querySelector('[data-bulletin-edit-worship=announcements]') && document.querySelector('[data-bulletin-print]')?.disabled===false")
   except Exception as error:
    raise AssertionError(page.locator('.bulletin-status').text_content()) from error
   assert page.locator('[data-bulletin-field=news]').count()==0
   assert page.locator('[data-bulletin-linked=scripture] strong').text_content()=='요한복음 1:9; 마가복음 2:1–3'
   assert '마가복음 2:1–3' in page.locator('.bulletin-canvas').text_content()
   for key in ('announcements','sermon','scripture'):
    page.locator(f'[data-bulletin-edit-worship={key}]').click()
   assert page.evaluate('editNavigation.length===3 && editNavigation.every(([id,item,key])=>id===linkSource.id&&item===linkSource.editTargets[key])')
   field=page.locator('[data-bulletin-field=outline]');field.fill('1. 작성 중 대지');field.focus()
   field.evaluate('(el)=>el.setSelectionRange(4,4)')
   page.evaluate("window.linkSource.news='① 변경된 소식';window.linkSource.sermon='자동 갱신 설교';window.dispatchEvent(new Event('focus'))")
   page.wait_for_function("document.querySelector('.bulletin-canvas').textContent.includes('자동 갱신 설교')")
   assert field.input_value()=='1. 작성 중 대지'
   assert field.evaluate('(el)=>el===document.activeElement && el.selectionStart===4')
   assert '변경된 소식' in page.locator('.bulletin-canvas').inner_text()
   news=page.locator('[data-bulletin-news]')
   assert news.input_value()=='① 변경된 소식'
   news.fill('① 새 광고')
   assert page.locator('[data-bulletin-print]').is_disabled()
   page.locator('[data-bulletin-news-save]').click()
   page.wait_for_function("document.querySelector('[data-bulletin-news-status]').textContent==='광고 충돌'",timeout=3000)
   assert news.input_value()=='① 새 광고' and page.locator('[data-bulletin-news-reset]').is_visible()
   page.evaluate('window.allowNews=true')
   page.locator('[data-bulletin-news-save]').click()
   page.wait_for_function("linkSource.news==='① 새 광고' && document.querySelector('.bulletin-canvas').textContent.includes('새 광고')",timeout=3000)
   assert field.input_value()=='1. 작성 중 대지'
   page.locator('[data-bulletin-section=monthly] summary').click()
   assert page.evaluate("linkDocuments.get(linkSource.id).settings.design==='swiss-youth'")
   assert page.locator('.bulletin-preview-head').inner_text().strip().replace('\n','') in ('','겉면안쪽')
   schedule = page.locator('[data-bulletin-shared-schedule]')
   assert schedule.get_attribute('aria-label')=='월별 교회 일정'
   assert '세 부서 공통' not in schedule.locator('..').text_content()
   assert schedule.input_value()=='22일 공통 일정'
   schedule.fill('29일 세 부서 공통 일정')
   page.get_by_role('button',name='공통 일정 저장',exact=True).click()
   page.wait_for_function("window.monthlySchedule.revision===2 && document.querySelector('.bulletin-canvas').textContent.includes('세 부서 공통 일정')")
   assert page.evaluate("linkDocuments.get('same-month').source.monthlySchedule.revision===2 && linkDocuments.get('other-month').source.monthlySchedule.events==='12월 원본'")
   assert field.input_value()=='1. 작성 중 대지'
   schedule.fill('충돌 뒤에도 남는 초안')
   page.evaluate("window.monthlySchedule = {month:'2026-11',events:'29일 다른 기기 수정',revision:3}")
   page.get_by_role('button',name='공통 일정 저장',exact=True).click()
   try:
    page.wait_for_function("""document.querySelector('[data-bulletin-shared-schedule-status]')?.textContent === '공통 일정이 변경되었습니다.'""",timeout=5000)
   except Exception as error:
    raise AssertionError(page.locator('[data-bulletin-shared-schedule-status]').text_content()) from error
   assert schedule.input_value()=='충돌 뒤에도 남는 초안'
   assert page.evaluate("window.monthlySchedule.revision") == 3
   assert result['pass']; print('PASS',engine,'canonical projection, live changes/deletes and authored-input preservation');b.close()
finally:s.shutdown();s.server_close()
