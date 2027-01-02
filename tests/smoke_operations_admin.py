"""Only loopback app assets and synthetic annual settings."""
import os
os.environ['MINDEX_SMOKE_OFFLINE']='1'
from smoke_app import start_local_app_server,sync_playwright,launch_chromium
server,url=start_local_app_server()
try:
 with sync_playwright() as p:
  for engine in ('chromium','webkit'):
   browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
   page=browser.new_page(viewport={'width':1280,'height':820})
   page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url.rsplit('/',1)[0]+'/') else r.abort())
   page.on('dialog',lambda d:d.accept())
   page.goto(url+'?mindexSmokeRaw=1')
   page.wait_for_function("typeof openOperationsAdmin==='function'&&!document.body.classList.contains('ui-booting')")
   page.evaluate("""()=>{
     window.MINDEX_BACKEND='local-d1';state.module='home';canUseClientData=()=>false;
     window.versions=[{styles:{lyrics:{size:3}},events:[]}];
     state.client={async rpc(name,p){
       if(name!=='save_operations_policy_v1')throw Error('wrong endpoint');
       if(p.action!=='read'){
        if(p.expected!==versions.length)throw Error('version');
        versions.push(structuredClone(p.action==='restore'?versions[p.revision-1]:p.rules));
       }
       const revision=p.revision||versions.length;
       return {data:{revision,year:p.year,rules:versions[revision-1],history:versions.map((v,i)=>({revision:i+1,saved:1})).reverse()}};
     }};
     renderHomeStart();
   }""")
   page.set_default_timeout(4500)
   page.locator('[data-ops-settings]').click()
   dlg=page.locator('.ops-settings')
   dlg.locator('[data-year]').fill('2027')
   dlg.locator('[data-key]').fill('fixture')
   dlg.locator('[data-load]').click()
   dlg.locator('[data-flag=autoCreate]').uncheck()
   dlg.locator('[data-input=date]').fill('2027-01-10')
   dlg.locator('[data-apply]').click()
   dlg.locator('[data-area]').select_option('styles')
   dlg.locator('[data-input=color]').fill('#116622')
   dlg.locator('[data-apply]').click()
   dlg.locator('[data-input=kind]').select_option('scripture')
   dlg.locator('[data-input=headerWeight]').select_option('600')
   dlg.locator('[data-input=bodyWeight]').select_option('700')
   dlg.locator('[data-apply]').click()
   dlg.locator('[data-area]').select_option('closing')
   dlg.locator('[data-input=url]').fill('https://example.org/2027.png')
   dlg.locator('[data-apply]').click()
   dlg.locator('[data-area]').select_option('bulletins')
   dlg.locator('[data-input=name]').fill('fixture')
   dlg.locator('[data-input=frame]').select_option('news')
   dlg.locator('[data-input=x]').fill('15')
   dlg.locator('[data-apply]').click()
   dlg.locator('[data-area]').select_option('waitingVideos')
   dlg.locator('[data-input=mode]').select_option('spring')
   dlg.locator('[data-input=url]').fill('https://example.org/spring.mp4')
   dlg.locator('[data-apply]').click()
   dlg.locator('[data-area]').select_option('manuals')
   dlg.locator('[data-book]').select_option('versions')
   dlg.locator('[data-released]').fill('2026-12-28')
   dlg.locator('[data-book]').select_option('mindex')
   dlg.locator('[data-copy]').fill('서버 매뉴얼 본문')
   dlg.locator('[data-compare]').click()
   assert 'autoCreate' in dlg.locator('[data-diff]').inner_text()
   dlg.locator('[data-save]').click()
   page.wait_for_function("versions.length===2")
   assert page.evaluate("versions[1].waitingVideos.spring==='https://example.org/spring.mp4'")
   assert page.evaluate("versions[1].manuals.versions[0].released==='2026-12-28'")
   assert page.evaluate("versions[1].manuals.mindex[0].items[0]==='서버 매뉴얼 본문'")
   assert page.evaluate("versions[1].styles.scripture.headerWeight===600&&versions[1].styles.scripture.bodyWeight===700&&versions[1].closing.url==='https://example.org/2027.png'&&versions[1].special[0].all&&versions[1].bulletins['young-adult'].layouts[0].frames[0].x===15&&versions[1].styles.lyrics.color==='#116622'&&versions[1].styles.lyrics.size===3&&!versions[1].features.autoCreate")
   dlg.locator('[data-view]').click()
   dlg.locator('[data-restore]').click()
   page.wait_for_function("versions.length===3")
   assert page.evaluate('JSON.stringify(versions[2])===JSON.stringify(versions[0])')
   page.set_viewport_size({'width':375,'height':720})
   assert dlg.evaluate('d=>d.scrollWidth<=d.clientWidth+1')
   dlg.locator('[data-close]').click()
   page.wait_for_function("!document.querySelector('.ops-settings')")
   assert page.evaluate("""()=>{
     state.annualPlans={2027:{styles:{lyrics:{size:4,color:'#11ff22',font:'serif',x:2}}}};
     const opts={serviceDate:'2027-01-03',noChromakey:true};
     const text={type:'lyrics',text:'fixture'};
     const html=renderPresenterSlideFrame(text,opts);
     const node=document.createElement('div');node.style='container-type:size;width:300px;height:180px';
     node.innerHTML=html;document.body.append(node);
     const result=getComputedStyle(node.querySelector('.presenter-slide-text')).color;
     node.remove();
     if(result!=='rgb(17, 255, 34)')throw Error(result+html.slice(0,380));
     state.annualPlans[2027].features={styles:false};
     if(renderPresenterSlideFrame(text,opts).includes('data-annual'))throw Error('flag');
     const doc={settings:{design:'simple'},frames:[]};
     doc.settings.design='editorial';
     MindexBulletin.applyAnnualLayout(doc,{design:'simple',frames:[{id:'news',x:10,w:90}]});
     const frame=doc.frames.find(f=>f.id==='news');
     doc.revision=1;
     MindexBulletin.applyAnnualLayout(doc,{design:'simple',frames:[{id:'news',x:25}]});
     if(doc.frames.find(f=>f.id==='news').x!==10)return false;
     doc.revision=0;doc.hasLocal=true;
     MindexBulletin.applyAnnualLayout(doc,{design:'simple',frames:[{id:'news',x:25}]});
     return frame.x===10&&frame.w===90&&doc.frames.find(f=>f.id==='news').x===10;
   }""")
   print(engine,'PASS admin save/compare/restore, responsive layout, slide style, feature switch, bulletin frames',flush=True)
   page.evaluate("""async()=>{
     window.MINDEX_BACKEND='local-d1';
     const M=window.MindexManualContent,client={rpc:async name=>{
       if(name!=='get_manuals_v1')throw Error(name);
       return {data:{manuals:versions[1].manuals}};
     }};
     const check=c=>{if(M.read(c).find(m=>m.id==='mindex').sections[0].items[0]!=='서버 매뉴얼 본문')throw Error('manual')};
     await M.refresh(client);check(client);
     const offline={rpc:async()=>{throw Error('offline')}};
     await M.refresh(offline);check(offline);
   }""")
   browser.close()
finally:server.shutdown()
