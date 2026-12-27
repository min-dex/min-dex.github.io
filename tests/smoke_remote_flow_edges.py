"""Recent Remote flow edges; fake relay only, no output or operational requests."""
import ast,os
os.environ['MINDEX_SMOKE_OFFLINE']='1'
from pathlib import Path
from urllib.parse import urlsplit
from smoke_app import start_local_app_server,sync_playwright,launch_chromium
source=ast.parse(Path(__file__).with_name('smoke_remote_directory.py').read_text())
fixtures={n.targets[0].id:ast.literal_eval(n.value) for n in source.body if isinstance(n,ast.Assign) and isinstance(n.targets[0],ast.Name) and n.targets[0].id in ('MOCK','SESSION')}
SESSION=fixtures['SESSION'].replace('window.setRemoteState=o.onState;', 'window.remoteSession=s;window.setRemoteResult=o.onResult;window.setRemoteState=o.onState;')
server,url=start_local_app_server();url=url.replace('index.html','remote.html')
try:
 with sync_playwright() as p:
  for engine in ('chromium','webkit'):
   browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
   page=browser.new_page(viewport={'width':390,'height':844},has_touch=True)
   page.route('**/*',lambda r:r.continue_() if urlsplit(r.request.url).netloc==urlsplit(url).netloc and r.request.method in ('GET','HEAD') else r.abort())
   page.route('**/vendor/supabase-js.min.js',lambda r:r.fulfill(body=fixtures['MOCK'],content_type='text/javascript'))
   page.route('**/mindex.remote-session.mjs*',lambda r:r.fulfill(body=SESSION,content_type='text/javascript'))
   page.goto(url);page.locator('#outputList button').first.click();page.fill('#code','0123');page.click('#connect');page.wait_for_function("typeof window.setRemoteState==='function' && !document.querySelector('#controller').hidden")
   page.evaluate("window.currentState={index:0,total:60,current:'현재',next:'다음',catalogKey:'fixture',allowed:['jump','scripture-show','sermon-title']};setRemoteState(currentState)")
   assert page.locator('#audioControls').is_hidden() and page.locator('#videoControls').is_hidden()
   page.click('#slidesOpen')
   page.evaluate("setSlides({key:'fixture',mode:'groups',total:1,offset:0,items:[{index:1,endIndex:59,audio:true,video:false,title:'긴 찬양 제목 '.repeat(20),count:59}]})")
   page.locator('#slidesList button').focus();page.press('#slidesList button','Enter')
   page.evaluate("setSlides({key:'fixture',mode:'slides',total:2,offset:0,items:[0,1].map(index=>({index,title:'긴 제목 '.repeat(30),text:'긴 내용 '.repeat(100),group:'찬양'}))})")
   assert page.evaluate("document.activeElement===document.querySelector('#slidesList button')"),'group replacement lost keyboard focus'
   assert page.locator('#audioControls').is_visible() and page.locator('#audioBrowseHint').is_visible()
   assert page.locator('[data-action=play]').is_disabled()
   page.evaluate("setRemoteState({...currentState,audioActive:true,music:'재생 중',allowed:['jump','pause','stop'],video:{status:'playing',ready:true}})")
   assert page.locator('[data-action=pause]').is_enabled() and page.locator('#videoControls').is_visible()
   assert page.evaluate('commands.length')==0,'browsing or playback notification issued a command'
   page.evaluate("setRemoteState(currentState)")
   page.click('#slideGroups')
   page.evaluate("setSlides({key:'fixture',mode:'groups',total:1,offset:0,items:[{index:1,endIndex:59,title:'찬양',count:59}]})")
   assert page.evaluate("document.activeElement===document.querySelector('#slidesList button')"),'return lost focus'
   page.locator('#slidesList button').click();page.locator('#slidesQuery').focus()
   page.evaluate("setSlides({key:'fixture',mode:'slides',total:1,offset:0,items:[{index:0,title:'찬양',text:'본문',group:'찬양'}]})")
   assert page.evaluate("document.activeElement===document.querySelector('#slidesQuery')"),'late list stole search focus'
   page.click('#slideGroups')
   page.evaluate("setSlides({key:'fixture',mode:'groups',total:2,offset:0,items:[{index:0,endIndex:2,title:'찬양',count:3},{index:3,endIndex:4,title:'설교',count:2}]})")
   page.select_option('#orderPicker','3')
   assert page.evaluate('slideRequests.at(-1).groupIndex')==3
   page.evaluate("setSlides({key:'fixture',mode:'slides',total:1,offset:0,items:[{index:3,title:'설교 제목',group:'설교'}]})")
   page.click('#orderLive')
   assert page.evaluate('slideRequests.at(-1).groupIndex')==0
   page.evaluate("setSlides({key:'fixture',mode:'slides',total:1,offset:0,items:[{index:0,title:'현재 가사',group:'찬양'}]})")
   assert page.locator('#orderPicker').input_value()=='0' and page.evaluate('commands.length')==0
   page.evaluate("setRemoteState({...currentState,catalogKey:'revised'})")
   assert page.locator('#orderTools').is_hidden()
   page.evaluate("setRemoteState(currentState)")
   page.fill('#slidesQuery','찾은 가사');assert page.locator('.slide-stepper').is_hidden()
   page.click('#slidesSearch button')
   page.evaluate("setSlides({key:'fixture',mode:'slides',total:1,offset:0,items:[{index:2,title:'찬양',group:'찬양',matchLine:'찾은 가사 한 줄'}]})")
   assert page.locator('#slidesList .match-line').inner_text()=='찾은 가사 한 줄'
   page.evaluate("setRemoteState({...currentState,index:1,allowed:['prev','next','jump']});window.scrollTo(0,document.body.scrollHeight)")
   assert page.locator('#phonePosition').inner_text()=='2 / 60'
   for action,label in (('prev','이전'),('next','다음')):
    caption=page.locator(f'[data-action={action}] .phone-step-label')
    assert caption.is_visible() and caption.text_content()==label
   for action in ('prev','next'):
    b=page.locator(f'[data-action={action}]');box=b.bounding_box()
    assert 0<=box['y'] and box['y']+box['height']<=845 and box['height']>=44
    b.click()
   assert page.evaluate('commands.length')==2
   for key in ('ArrowRight','ArrowLeft','PageDown','PageUp'):
    page.keyboard.press(key)
   assert page.evaluate('commands.slice(2).map(c=>c.action)')==['next','prev','next','prev']
   page.keyboard.press('Shift+ArrowLeft')
   page.evaluate("""()=>{for(const options of [{repeat:true},{isComposing:true}])document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,...options}))}""")
   page.locator('#slidesQuery').focus()
   page.keyboard.press('ArrowLeft');page.keyboard.press('PageDown')
   page.locator('#slidesQuery').blur()
   assert page.evaluate('commands.length')==6
   page.evaluate("""()=>{window.swipeTest=(dx,dy)=>{
    const fire=(type,x,y)=>document.querySelector('#current').dispatchEvent(new PointerEvent(type,{pointerType:'touch',isPrimary:true,pointerId:1,clientX:x,clientY:y}));
    fire('pointerdown',150,80);fire('pointerup',150+dx,80+dy);
   };swipeTest(-90,5);swipeTest(80,0);swipeTest(20,0);swipeTest(-70,90)}""")
   assert page.evaluate('commands.slice(6).map(c=>c.action)')==['next','prev']
   page.evaluate("setRemoteState({...currentState,allowed:['next']});swipeTest(80,0)")
   page.keyboard.press('ArrowLeft')
   assert page.evaluate('commands.length')==8
   page.evaluate("setRemoteState({...currentState,index:1,allowed:['prev','next','jump']})")
   page.keyboard.press('2');page.keyboard.press('6');page.keyboard.press('Backspace');page.keyboard.press('5')
   assert '25번' in page.locator('#numberJump').inner_text() and page.evaluate('commands.length')==8
   page.keyboard.press('Enter')
   assert page.evaluate('commands[8]')=={'action':'jump','target':{'index':24,'key':'fixture'}}
   page.evaluate("setRemoteResult({ok:true,message:'처리 완료'})")
   for key in ('0','Enter','Escape','6','1','Enter','Escape','5','Escape','Enter'):
    page.keyboard.press(key)
   assert page.evaluate('commands.length')==9 and page.locator('#numberJump').is_hidden()
   page.keyboard.press('3')
   page.evaluate("setRemoteState({...currentState,catalogKey:'new-list'})")
   assert page.locator('#numberJump').is_hidden()
   page.keyboard.press('Enter')
   page.locator('#slidesQuery').focus();page.keyboard.press('2')
   assert page.locator('#numberJump').is_hidden() and page.evaluate('commands.length')==9
   page.locator('#slidesQuery').blur()
   page.evaluate("setRemoteState({...currentState,index:1,allowed:['prev','next','jump']})")
   page.set_viewport_size({'width':900,'height':844});assert page.locator('#phonePosition').is_hidden() and page.locator('#position').is_visible()
   page.set_viewport_size({'width':390,'height':844})
   for output_state in ('standby','starting'):
    page.evaluate('mode=>setRemoteState({...currentState,outputState:mode})',output_state)
    assert page.locator('.slide-stepper').is_hidden() and page.locator('#position').is_visible()
   page.evaluate('setRemoteState(currentState)')
   page.click('#slidesClose');assert page.evaluate("document.activeElement===document.querySelector('#slidesOpen')")
   page.evaluate("setRemoteState({...currentState,index:14,allowed:['prev','next','jump','scripture-show','sermon-title']})")
   page.click('#allSlidesOpen')
   assert page.evaluate("slideRequests.at(-1).mode==='all'&&slideRequests.at(-1).atCurrent")
   page.evaluate("""setSlides({key:'fixture',mode:'slides',pageSize:6,total:60,offset:12,items:Array.from({length:6},(_,i)=>({index:i+12,title:'슬라이드',text:'본문',group:'말씀'}))})""")
   assert page.locator('#slidePageRange').inner_text()=='13–18 / 60'
   assert page.locator('#slidesList button[data-index="14"]').get_attribute('aria-current')=='true'
   page.locator('#slidesList button[data-index="16"]').click()
   assert page.evaluate("commands.at(-1).action==='jump'&&commands.at(-1).target.index===16")
   page.evaluate("setRemoteState({...currentState,index:16});setRemoteResult({ok:true,message:'처리 완료'})")
   assert page.locator('#slidesList button[data-index="16"]').get_attribute('aria-current')=='true'
   page.click('#slidePageNext')
   assert page.evaluate("slideRequests.at(-1).offset===18&&!slideRequests.at(-1).atCurrent")
   page.evaluate("""setSlides({key:'fixture',mode:'slides',pageSize:6,total:60,offset:18,items:Array.from({length:6},(_,i)=>({index:i+18,title:'슬라이드',text:'본문',group:'말씀'}))})""")
   assert page.locator('#slidePageRange').inner_text()=='19–24 / 60'
   page.click('#slidesClose')
   assert page.locator('#allSlidesOpen').evaluate('el=>el===document.activeElement')
   page.evaluate("setRemoteState(currentState)")

   page.fill('#scriptureQuery','시 23:1');page.evaluate("document.querySelector('#scriptureQuery').setSelectionRange(2,2)")
   page.evaluate('setRemoteState({...currentState,liveReference:"요한복음 3:16"})')
   assert page.locator('#scriptureQuery').input_value()=='시 23:1'
   assert page.locator('#scriptureQuery').evaluate('e=>e.selectionStart')==2
   page.click('#scriptureShow');page.evaluate("setRemoteResult({ok:false,message:'성구를 찾을 수 없습니다. 입력을 확인해 주세요.'})")
   assert '입력을 확인' in page.locator('#scriptureFeedback').inner_text()
   assert page.locator('#scriptureQuery').input_value()=='시 23:1'
   page.locator('#scriptureQuery').press('Enter')
   page.evaluate("setRemoteState({...currentState,scriptureSave:'saving',allowed:['prev','next','jump']});setRemoteResult({ok:true,message:'처리 완료'})")
   assert page.locator('.slide-stepper').is_visible() and page.locator('[data-action=next]').is_enabled()
   assert page.locator('#scriptureQuery').input_value()=='시 23:1'
   page.evaluate("setRemoteState({...currentState,scriptureSave:'failed'})")
   assert page.locator('#scriptureShow').inner_text()=='다시 송출'
   page.locator('#scriptureQuery').press('Enter')
   page.fill('#scriptureQuery','요 15:9')
   page.evaluate("setRemoteResult({ok:true,message:'처리 완료'})")
   assert page.locator('#scriptureQuery').evaluate('el=>document.activeElement===el'),'late result dismissed newer draft'
   assert page.locator('#scriptureShow').inner_text()=='말씀 송출'
   page.fill('#scriptureQuery','시 23:1')
   page.evaluate("setRemoteState(currentState)")
   page.click('[data-action=sermon-title]');page.evaluate("setRemoteResult({ok:true,message:'처리 완료'})")
   assert page.locator('#scriptureFeedback').inner_text()=='처리 완료'
   page.click('#scriptureShow');page.evaluate("setRemoteResult({ok:false,message:'성구를 찾을 수 없습니다. 입력을 확인해 주세요.'})")
   for theme in ('light','dark'):
    page.emulate_media(color_scheme=theme)
    for width in (320,390,768):
     page.set_viewport_size({'width':width,'height':844})
     assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
     for selector in ('#scriptureShow','[data-action=sermon-title]','#nextPreview summary'):
      box=page.locator(selector).bounding_box();assert box['height']>=44 and box['width']>=44
     assert page.locator('.screen-management .screen-actions button').evaluate_all(
         'buttons=>[buttons[0].id,buttons[1].id,buttons.at(-1).id]')==['blank','transparent','outputStop']
     page.locator('.remote-scripture').scroll_into_view_if_needed()
     assert page.locator('#scriptureFeedback').is_visible()
     if width<=390:
      page.evaluate('scrollTo(0,document.documentElement.scrollHeight)');page.wait_for_timeout(50)
      gap=page.evaluate("()=>{const action=document.querySelector('#disconnect').getBoundingClientRect(),stepper=document.querySelector('.slide-stepper').getBoundingClientRect();return stepper.top-action.bottom}")
      assert gap>=8,(engine,theme,width,gap)
     page.screenshot(path=f'/tmp/remote-flow-{engine}-{theme}-{width}.png')
   page.evaluate('remoteSession.usable=false');page.wait_for_timeout(300)
   assert page.locator('#scriptureShow').is_disabled() and page.locator('[data-action=sermon-title]').is_disabled()
   assert page.locator('#scriptureQuery').input_value()=='시 23:1'
   browser.close();print('PASS',engine,'group focus, scripture feedback/draft, themes/responsive/disabled',flush=True)
finally:server.shutdown()
