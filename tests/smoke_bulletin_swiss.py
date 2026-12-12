"""Shared department print grid, source links, exact metrics and preservation. Offline only."""
import os,json
from pathlib import Path
from urllib.parse import urlsplit
os.environ['MINDEX_SMOKE_OFFLINE']='1'
from smoke_app import start_local_app_server,sync_playwright,launch_chromium
server,url=start_local_app_server()
try:
 with sync_playwright() as p:
  for engine in ('chromium','webkit'):
   browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
   page=browser.new_page(viewport={'width':1500,'height':1100})
   page.route('**/*',lambda r:r.continue_() if r.request.method=='GET' and urlsplit(r.request.url).netloc==urlsplit(url).netloc else r.abort())
   page.route('**/swiss-fixture.html',lambda r:r.fulfill(content_type='text/html',body='<meta charset="utf-8"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/styles.bulletin.css"><script src="/mindex.inline-text.js"></script><script src="/mindex.bulletin-forest.js"></script><script src="/mindex.bulletin.js"></script><div id="host"></div>'))
   page.goto(url.rsplit('/',1)[0]+'/swiss-fixture.html')
   results=page.evaluate(r'''async()=>{
    const B=MindexBulletin;await B.readyAssets();window.samples={};const results=[];
    for(const department of ['young-adult','children','youth']){
     const source=B.resolveSource({service:{id:department,service_type_id:department,service_date:'2026-11-22'},calendar:[{date:'2026-11-22',young_adult_prayer:'청년 담당',children_prayer:'어린이 담당',youth_prayer:'학생 담당'}],sections:[{id:'p',section_key:'prayer',title:'대표기도',sort_order:1},{id:'s',section_key:'sermon',title:'설교',sort_order:2},{id:'a',section_key:'announcements',title:'광고',sort_order:3}],elements:[{id:'p1',section_id:'p',title:'대표기도',person:'원래 담당',element_type:'title_person'},{id:'s1',section_id:'s',title:'말씀을 따라',person:'교역자',element_type:'title',source_ref:{slotKey:'sermon.title'}},{id:'a1',section_id:'a',body:'① **함께** 모입니다.\n - 일시: 주일 (오후)',element_type:'body',person:'광고 담당'}]});
     if(!source.order.find(r=>r.label==='대표기도').person.includes(department==='youth'?'학생':department==='children'?'어린이':'청년'))throw Error('Wrong department prayer');
     source.scripture='요한복음 1:1–5';source.events='1일 (주일) 오후 8:00 | 기도회\n6일 (금) 오후 8:00 | 월삭예배';
     const doc={...B.normalizeSnapshot({settings:{design:'swiss-'+department,theme:''},fields:{outline:'1. 첫 번째 대지\n2. 두 번째 대지\n3. 세 번째 대지',monthlyTheme:'함께 나누어요',memoryVerse:'서로 사랑하라',memoryReference:'요한복음 13:34',reflection:'',worshipPoint:'함께 예배해요',staff:'회장 학생 하나 · 서기 학생 둘'}}),source};
     window.samples[department]=doc;const before=JSON.stringify(doc),r=B.renderPages(doc,'print');
     if(r.issues.size)throw Error(department+' issues '+[...r.issues]);
     const bar=r.pages[0].querySelector('[data-swiss-bar]');if(bar.getAttribute('fill')!==({'young-adult':'#B65C24',youth:'#574579',children:'#155436'}[department]))throw Error('Department accent');if(department==='children'&&r.pages[0].querySelector('[data-frame-id=coverTitle]'))throw Error('Cover sermon title remains');
     for(const id of ['coverDate','liturgical'])for(const n of r.pages[0].querySelectorAll(`[data-frame-id=${id}] tspan`))if(Math.abs(+n.getAttribute('font-size')*72/25.4-12.5)>.01||n.getAttribute('font-weight')!=='700')throw Error('Cover meta size/weight');
     const eventRuns=[...r.pages[0].querySelectorAll('[data-frame-id=events] tspan')];if(!eventRuns.some(n=>n.textContent.includes('오후')&&Math.abs(+n.getAttribute('font-size')*72/25.4-10)<.01)||!eventRuns.some(n=>n.textContent.includes('월삭예배')&&Math.abs(+n.getAttribute('font-size')*72/25.4-12.5)<.01))throw Error('Calendar hierarchy');
     for(const rule of r.pages.flatMap(p=>[...p.querySelectorAll('[data-swiss-rule]')]))if(rule.getAttribute('fill')!=='#808080'||+rule.getAttribute('height')!==.2)throw Error('Shared rule style');
     for(const row of r.pages[1].querySelectorAll('[data-order-row]')){const top=+row.getAttribute('data-row-top'),height=+row.getAttribute('data-row-height');if(Math.abs((height-2.5)/6.25-Math.round((height-2.5)/6.25))>.001)throw Error('Order row slots');for(const t of row.querySelectorAll('text'))if(+t.getAttribute('y')<top+1.25||+t.getAttribute('y')>top+height-1.25)throw Error('Order baseline padding');}
     const orderRuns=[...r.pages[1].querySelectorAll('[data-frame-id=order] tspan')];if(!orderRuns.some(n=>n.textContent==='대표기도'&&Math.abs(+n.getAttribute('font-size')*72/25.4-10)<.01))throw Error('Order label hierarchy');
     if(JSON.stringify(doc)!==before)throw Error('Renderer changed source');
     const restored={};B.applyStored(restored,{revision:1,...B.storedValue(doc)});
     if(JSON.stringify(restored.fields)!==JSON.stringify(doc.fields)||restored.settings.design!==doc.settings.design)throw Error('Persistence lost data');
     const insideBars=[...r.pages[1].querySelectorAll('[data-swiss-bar]')].map(e=>[+e.getAttribute('x'),+e.getAttribute('y')]);if(JSON.stringify(insideBars)!==JSON.stringify([[10,10],[10,198.75],[158.5,10],[158.5,198.75]]))throw Error('Inside bar positions');if(r.pages[1].querySelector('[data-frame-id=insideBrand]').textContent!==({'young-adult':'RIA 청년부',youth:'TOV 청소년부',children:'꿈꾸는 어린이부'}[department]))throw Error('Full department name');
     const widths=r.pages.flatMap(p=>[...p.querySelectorAll('[data-swiss-bar]')].map(e=>+e.getAttribute('width')));if(widths.length!==8||widths.some(w=>w!==128.5))throw Error('Bars');
     const fonts=r.pages.flatMap(p=>[...p.querySelectorAll('tspan')].map(e=>Math.round(+e.getAttribute('font-size')*72/25.4*10)/10));if(fonts.some(n=>![8,10,12.5,15,20,40].includes(n)))throw Error('Font token '+fonts);
     const text=r.pages.map(p=>p.textContent).join(' ');for(const part of ['말씀을 따라','함께','광고 담당'])if(!text.includes(part))throw Error('Missing linked '+part);
     if(department==='children')for(const part of ['이달의 주제','새길 말씀','잠잠성경','잠언'])if(!text.includes(part))throw Error('Child section missing '+part);
     if(department==='youth'&&text.includes('받은 은혜'))throw Error('Removed youth reflection section remains');
     if(department==='youth'&&r.pages[1].querySelector('[data-frame-id=nextPrayer],[data-frame-id=pointTitle],[data-frame-id=worshipPoint]'))throw Error('Retired youth sections');
     results.push({department,issues:[...r.issues]});
    }
    for(const n of [2,3,4]){const d=structuredClone(samples['young-adult']);d.fields.outline=Array.from({length:n},(_,i)=>`${i+1}. 설교 대지`).join('\n');const r=B.renderPages(d,'print');if(r.issues.size)throw Error('Outline overflow '+n);const counts=[...r.pages[1].querySelectorAll('[data-outline-item]')].map(g=>g.querySelectorAll('[data-swiss-rule]').length);if(new Set(counts).size!==1||counts[0]<1)throw Error('Unequal writing lines');results.push({points:n,lines:counts});}
    for(const n of [0,2,3,4])for(const mode of ['preview','print']){const d=structuredClone(samples.youth);d.fields.outline=Array.from({length:n},(_,i)=>`${i+1}. 청소년부 대지`).join('\n');d.fields.reflection='보존할 기존 받은 은혜';const before=JSON.stringify(d);const r=B.renderPages(d,mode);if(r.issues.size)throw Error('Youth outline '+n+' '+[...r.issues]);if(r.pages[1].querySelector('[data-frame-id=reflection],[data-frame-id=reflectionTitle]'))throw Error('Retired reflection visible');if(JSON.stringify(d)!==before)throw Error('Stored reflection changed');const counts=[...r.pages[1].querySelectorAll('[data-outline-item]')].map(g=>g.querySelectorAll('[data-swiss-rule]').length);if(n&&(counts.length!==n||new Set(counts).size!==1||counts[0]<1))throw Error('Youth writing lines');const rules=[...r.pages[1].querySelectorAll('[data-frame-id=outline] [data-swiss-rule]')].map(e=>+e.getAttribute('y'));if(!rules.length||Math.max(...rules)<=175||Math.max(...rules)>185)throw Error('Youth full-page writing bounds');if(n){const peer=structuredClone(samples['young-adult']);peer.fields.outline=d.fields.outline;const peerRules=B.renderPages(peer,'print').pages[1].querySelectorAll('[data-outline-item] [data-swiss-rule]');if(rules.length<=peerRules.length)throw Error('Reclaimed writing space missing');}}

    // Actual SVG baselines must preserve mm row pitch, including small parenthetical runs.
    const roster=structuredClone(samples['young-adult']);roster.source.prayers=Array.from({length:6},(_,i)=>({date:`2026-11-${String(i+1).padStart(2,'0')}`,person:i<3?'(셀 모임)':'담당 청년'}));const rr=B.renderPages(roster,'print').pages[1].querySelector('[data-frame-id=prayers]');const rosterCells=[...rr.children];for(let i=0;i<6;i++){const ts=[...rosterCells[i].querySelectorAll('text')];if(Math.abs(+ts[0].getAttribute('y')-+ts[1].getAttribute('y'))>.00001)throw Error('Roster paired baseline');if(i%3&&Math.abs(+ts[0].getAttribute('y')-+rosterCells[i-1].querySelector('text').getAttribute('y')-7.5)>.00001)throw Error('Roster exact 7.5mm pitch');}
    for(const department of ['young-adult','youth','children']){const d=structuredClone(samples[department]);d.fields.eventsText='1일 오후 8:00 | 첫 일정\n2일 오후 8:00 | 둘 일정\n3일 오후 8:00 | 셋 일정';const ns=[...B.renderPages(d,'print').pages[0].querySelectorAll('[data-frame-id=events] text')];for(let i=0;i<ns.length;i+=2){if(Math.abs(+ns[i].getAttribute('y')-+ns[i+1].getAttribute('y'))>.00001)throw Error('Calendar paired baseline');if(i&&Math.abs(+ns[i].getAttribute('y')-+ns[i-2].getAttribute('y')-7.5)>.00001)throw Error('Calendar row pitch');}}
    for(const [department,design] of [['young-adult','swiss-young-adult'],['children','swiss-children'],['youth','swiss-youth'],['children','children-forest'],['youth','youth-tov']]){
      const d=structuredClone(samples[department]);d.settings.design=design;d.frames=B.defaultFrames(design);
      d.fields.eventsText='20일 (주일) 3부 예배 이후 | 제56회 사무총회';
      for(const mode of ['content','print']){
        const rendered=B.renderPages(d,mode),events=rendered.pages[0].querySelector('[data-frame-id=events]');
        const runs=[...events.querySelectorAll('tspan')],date=runs.find(r=>r.textContent.includes('(주일)')),time=runs.find(r=>r.textContent.includes('3부 예배 이후'));
        if(rendered.issues.has('events')||!date||!time||!(+time.getAttribute('font-size')<+date.getAttribute('font-size'))||!events.textContent.includes('제56회 사무총회')||events.textContent.includes('|'))throw Error('Monthly schedule formatting '+design+' '+mode+': '+events.textContent);
      }
    }
    const readingGrid=structuredClone(samples.children);readingGrid.fields.readingPlan=Array.from({length:8},(_,i)=>`11월 ${i+1}일 잠언 ${i+1}장`).join('\n');const readingNodes=[...B.renderPages(readingGrid,'print').pages[1].querySelectorAll('[data-frame-id=readingPlan] text')];for(let i=1;i<4;i++)if(Math.abs(+readingNodes[i].getAttribute('y')-+readingNodes[i-1].getAttribute('y')-6.25)>.00001)throw Error('Reading exact 6.25mm pitch');
    const fortnight=structuredClone(samples.children);fortnight.fields.monthlyTheme='이달의 주제\n함께 나누어요\n서로 사랑해요';fortnight.fields.memoryVerse='서로 사랑하며\n함께 말씀을 읽어요\n친구와 나누어요';fortnight.fields.readingPlan=Array.from({length:14},(_,i)=>`11월 ${i+1}일 · 잠언 ${i+1}장`).join('\n');if(B.renderPages(fortnight,'print').issues.size)throw Error('Two-week reading plan lost');
    const hierarchy=structuredClone(samples.children);hierarchy.fields.monthlyTheme='주제 제목\n첫 설명\n둘째 설명';const themeNodes=[...B.renderPages(hierarchy,'print').pages[1].querySelectorAll('[data-frame-id=monthlyTheme] tspan')];for(const node of themeNodes){const title=node.textContent.includes('주제 제목'),size=+node.getAttribute('font-size')*72/25.4,weight=node.getAttribute('font-weight');if(Math.abs(size-(title?15:12.5))>.01||weight!==(title?'700':'500'))throw Error('Monthly theme hierarchy');}
    for(const department of ['young-adult','youth','children']){const d=structuredClone(samples[department]);d.fields.staff='위임목사 예시 목사 · 담당 교역자 담당 목사\n가나다 회장 · 라마바 부회장\n서기 기록 청년 · 회계 재정 청년';const staff=B.renderPages(d,'print').pages[0].querySelector('[data-frame-id=staff]');const cells=[...staff.querySelectorAll('[data-staff-row]')];if(cells.length!==6||!cells[2].textContent.startsWith('회장가나다'))throw Error('Shared staff role parsing');const ys=cells.filter((_,i)=>i%2===0).map(g=>+g.querySelector('text').getAttribute('y'));if(Math.abs((ys[1]-ys[0])-7.5)>.01||Math.abs((ys[2]-ys[1])-7.5)>.01)throw Error('Staff row rhythm');}
    const coverMeta=structuredClone(samples.youth);coverMeta.fields.issue='36';coverMeta.source.liturgicalSeason='절기';coverMeta.source.commemoration='기념주일';const metaPage=B.renderPages(coverMeta,'print').pages[0];for(const id of ['issue','commemoration']){const g=metaPage.querySelector(`[data-frame-id=${id}]`);if(!g)throw Error('Missing secondary cover metadata');for(const t of g.querySelectorAll('tspan'))if(Math.abs(+t.getAttribute('font-size')*72/25.4-10)>.01||t.getAttribute('font-weight')!=='500')throw Error('Secondary cover typography');}delete coverMeta.source.commemoration;if(B.renderPages(coverMeta,'print').pages[0].querySelector('[data-frame-id=commemoration]'))throw Error('Empty commemoration placeholder');
    for(const [dept,defaultName] of Object.entries({children:'박소영 전도사님',youth:'허호범 선생님','young-adult':'이재희 청년'})){const d=structuredClone(samples[dept]);d.source=B.resolveSource({service:{id:dept,service_type_id:dept,service_date:'2026-11-22',praise_leader:defaultName}});const header=()=>B.renderPages(d,'print').pages[1].querySelector('[data-frame-id=leader]')?.textContent||'';if(header()!=='인도: '+defaultName)throw Error('Default leader dedup');d.fields.leader='새 인도자';if(!header().includes(defaultName+' / 새 인도자'))throw Error('Leader override');d.source.praiseLeader='다른 찬양 인도자';if(!header().includes('다른 찬양 인도자 / 새 인도자')||d.fields.leader!=='새 인도자')throw Error('Live praise refresh');d.fields.leader='';if(header()!=='인도: 다른 찬양 인도자')throw Error('Explicit blank leader');}
    const named=structuredClone(samples.youth);named.fields.brand='직접 쓴 공동체';if(!B.renderPages(named,'print').pages[0].querySelector('[data-frame-id=brand]').textContent.includes('직접 쓴 공동체'))throw Error('Authored brand lost');
    for(const [dept,logo] of Object.entries({'young-adult':'assets/bulletin/ria-mark-orange.svg',youth:'assets/bulletin/tov-approved.png',children:'assets/bulletin/children-mark-2026-11.png'}))for(const count of [1,2]){const d=structuredClone(samples[dept]);d.settings.appearance={assets:{logo}};d.fields.motto=Array.from({length:count},()=> '함께 말씀을 따라가요').join('\n');const before=JSON.stringify(d),r=B.renderPages(d,'print'),p=r.pages[0],b=p.querySelector('[data-frame-id=brand]'),m=p.querySelector('[data-frame-id=motto]'),im=b.querySelector('[data-swiss-logo-height]');if(!im||+im.getAttribute('height')!==50)throw Error('Logo ink height');const box=im.getAttribute('viewBox').split(' ').map(Number);if(Math.abs(+im.getAttribute('width')/50-box[2]/box[3])>.00001)throw Error('Logo aspect ratio');const top=+b.getAttribute('transform').match(/translate\(0 ([^)]+)/)[1],total=50+5+count*7.5;if(Math.abs((top-37.5)-(150-top-total))>.00001||Math.abs(top/1.25-Math.round(top/1.25))>.00001)throw Error('Identity free-space/grid');const lines=[...m.querySelectorAll('text')];if(lines.length!==count||+m.getAttribute('data-line-count')!==count)throw Error('Motto line count');if(count===2&&Math.abs(+lines[1].getAttribute('y')-+lines[0].getAttribute('y')-7.5)>.00001)throw Error('Motto line pitch');if(JSON.stringify(d)!==before)throw Error('Identity mutated stored content');}
    // Five monthly events plus full youth news/three staff rows must fit without
    // truncating copy or reducing font size. Preview and print share the layout.
    for(const department of ['children','youth','young-adult']){
     const d=structuredClone(samples[department]);
     d.fields.eventsText=Array.from({length:5},(_,i)=>`${i+1}일 (주일) 오후 8:00 | 함께하는 모임 ${i+1}`).join('\n');
     d.fields.welcome='오늘 함께 예배하는 여러분을 환영하고 축복합니다.';
     d.fields.news='① 오늘은 함께 모여 활동합니다.\n② 이번 주 저녁에는 함께 모입니다.\n③ 다음 주에는 함께 예배합니다.\n④ 겨울 모임 일정을 안내합니다.\n - 장소: 함께하는 모임 장소\n - 일정: 다음 달 둘째 주 목요일부터 금요일\n - 함께 참여할 친구들을 초대해 주세요!';
     d.fields.notices='';d.fields.staff='주일학교장 담당 하나 · 설교자 담당 둘\n부장 담당 셋 · 회장 담당 넷\n부회장 담당 다섯 · 서기 담당 여섯';
     const before=JSON.stringify(d),preview=B.renderPages(d,'preview'),print=B.renderPages(d,'print');
     if(preview.issues.size||print.issues.size)throw Error('Dense monthly bulletin overflow '+department+' '+[...print.issues]);
     if(preview.pages.map(p=>p.outerHTML).join('')!==print.pages.map(p=>p.outerHTML).join(''))throw Error('Preview/print spacing differs');
     if(JSON.stringify(d)!==before)throw Error('Dense renderer changed stored content');
     for(const part of ['모임 5','친구들을 초대','담당 여섯'])if(!print.pages[0].textContent.includes(part))throw Error('Dense content lost '+part);
     const surface=document.createElement('div');document.body.append(surface);surface.append(print.pages[0]);
     const box=id=>surface.querySelector(`[data-frame-id=${id}]`).getBoundingClientRect();
     if(box('events').bottom>box('newsTitle').top||box('news').bottom>box('staff').top)throw Error('Dense printed sections overlap');
     surface.remove();
     const tooLong=structuredClone(d);tooLong.fields.news+='\n'+('보존할 긴 소식 '.repeat(500));
     if(!B.renderPages(tooLong,'print').issues.has('news'))throw Error('Dense overflow guard bypassed');
    }
    // Five calendar rows, four numbered items and eight sublines must coexist
    // with the fixed staff block without changing the copy or the type scale.
    const packed=structuredClone(samples.youth);
    packed.fields.eventsText=Array.from({length:5},(_,i)=>`${i+1}일 (주일) 오후 8:00 | 함께하는 모임 ${i+1}`).join('\n');
    packed.fields.welcome='함께 예배하는 여러분을 환영합니다.';
    packed.fields.notices='예배실을 정리해 주세요.';
    packed.fields.staff='주일학교장 담당 하나 · 설교자 담당 둘\n부장 담당 셋 · 회장 담당 넷\n부회장 담당 다섯 · 서기 담당 여섯';
    packed.fields.news=['① 첫 항목입니다.','② 두 번째 항목입니다.',...Array.from({length:4},(_,i)=>`- **준비 안내 ${i+1}**`),'③ 세 번째 항목입니다.','④ 네 번째 항목입니다.',...Array.from({length:4},(_,i)=>`- **마무리 안내 ${i+1}**`)].join('\n');
    const packedBefore=JSON.stringify(packed),packedPreview=B.renderPages(packed,'preview'),packedPrint=B.renderPages(packed,'print');
    if(packedPrint.issues.size||packedPreview.issues.size)throw Error('Packed back page overflow: '+[...packedPrint.issues]);
    if(packedPreview.pages.some((p,i)=>p.outerHTML!==packedPrint.pages[i].outerHTML)||JSON.stringify(packed)!==packedBefore)throw Error('Packing changed preview or source');
    const packedFront=packedPrint.pages[0],packedSurface=document.createElement('div');document.body.append(packedSurface);packedSurface.append(packedFront);
    const hasCopy=(page,id)=>!!page.querySelector(`[data-frame-id=${id}] text`);
    const pitch=page=>{const rows=[...page.querySelectorAll('[data-frame-id=events] text[x="10"]')];return +rows[1].getAttribute('y')-+rows[0].getAttribute('y');};
    if(hasCopy(packedFront,'welcome')||hasCopy(packedFront,'notices')||pitch(packedFront)>=7.5)throw Error('Packed layout did not reclaim optional copy before tightening');
    const packedBounds=id=>packedFront.querySelector(`[data-frame-id=${id}]`).getBoundingClientRect();
    for(const [a,b] of [['events','newsTitle'],['newsTitle','news'],['news','staff'],['staff','address']])if(packedBounds(a).bottom>packedBounds(b).top)throw Error('Packed overlap: '+a+' / '+b);
    const packedNews=packedFront.querySelector('[data-frame-id=news]');
    for(const [label,size] of [['첫 항목입니다.',12.5],['마무리 안내 4',10]]){
     const run=[...packedNews.querySelectorAll('tspan')].find(n=>n.textContent===label);
     if(!run||Math.abs(+run.getAttribute('font-size')*72/25.4-size)>.01)throw Error('Packed copy or font scale changed: '+label);
    }
    packedSurface.remove();
    const roomy=structuredClone(packed);roomy.fields.news='① 첫 항목입니다.\n② 두 번째 항목입니다.';
    const roomyPage=B.renderPages(roomy,'print').pages[0];
    if(!hasCopy(roomyPage,'welcome')||!hasCopy(roomyPage,'notices')||Math.abs(pitch(roomyPage)-7.5)>.01)throw Error('Normal print hid optional copy or tightened layout');
    const footerHeavy=structuredClone(roomy);footerHeavy.fields.notices='상시 안내입니다.\n'.repeat(22).trim();
    const footerBefore=JSON.stringify(footerHeavy),footerPrint=B.renderPages(footerHeavy,'print');
    if(footerPrint.issues.size||hasCopy(footerPrint.pages[0],'notices')||!hasCopy(footerPrint.pages[0],'welcome')||Math.abs(pitch(footerPrint.pages[0])-7.5)>.01||JSON.stringify(footerHeavy)!==footerBefore)throw Error('Footer must be omitted before welcome or heading shift');
    const welcomeHeavy=structuredClone(footerHeavy);welcomeHeavy.fields.welcome='환영 인사입니다.\n'.repeat(22).trim();
    const welcomeBefore=JSON.stringify(welcomeHeavy),welcomePrint=B.renderPages(welcomeHeavy,'print');
    if(welcomePrint.issues.size||hasCopy(welcomePrint.pages[0],'notices')||hasCopy(welcomePrint.pages[0],'welcome')||Math.abs(pitch(welcomePrint.pages[0])-7.5)>.01||JSON.stringify(welcomeHeavy)!==welcomeBefore)throw Error('Welcome must be omitted before heading shift while keeping editable content');
    const long=structuredClone(samples.children);long.fields.news='많은 내용 '.repeat(500);if(!B.renderPages(long,'print').issues.has('news'))throw Error('Overflow not blocked');
    const serverLayout=structuredClone(samples.youth);serverLayout.frames.find(f=>f.id==='reflection').hidden=false;const old=B.renderPages(serverLayout,'print');if(!old.pages[1].querySelector('[data-frame-id=reflectionTitle]'))throw Error('Existing server split layout ignored');serverLayout.frames.find(f=>f.id==='reflection').hidden=true;serverLayout.frames.find(f=>f.id==='outline').h=110;const short=B.renderPages(serverLayout,'print');const ys=[...short.pages[1].querySelectorAll('[data-frame-id=outline] [data-swiss-rule]')].map(e=>+e.getAttribute('y'));if(Math.max(...ys)>160||Math.max(...ys)<=150)throw Error('Server outline height ignored');
    for(const department of ['young-adult','children','youth'])for(const mode of ['preview','print']){
     const d=structuredClone(samples[department]);d.source.order=[{id:'hymns',label:'찬양',content:'123 찬송 제목 (1절)\n통123 **통일 제목** ((후렴))\n통   456 다른 제목',person:'다 같이'},{id:'reading',label:'성경봉독',content:'시편 123:1–3',person:'다 같이'},{id:'ordinary',label:'안내',content:'123 안내 (참고)',person:''}];d.source.linkedPraiseTitles={};const before=JSON.stringify(d),r=B.renderPages(d,mode);if(r.issues.has('order'))throw Error('Auxiliary order overflow');
     const center=id=>[...r.pages[1].querySelectorAll(`[data-order-row=${id}] text[x="35"] tspan`)].flatMap(n=>Array.from(n.textContent).map(c=>({c,size:+n.getAttribute('font-size')*72/25.4,weight:n.getAttribute('font-weight')})));
     const hymn=center('hymns'),plain=hymn.map(c=>c.c).join('');for(const token of ['123','통 123','통 456','(1절)','((후렴))']){const start=plain.indexOf(token);if(start<0||hymn.slice(start,start+token.length).some(c=>Math.abs(c.size-10)>.01))throw Error('Hymn number/parenthesis 80%: '+token);}
     for(const token of ['찬송 제목','통일 제목','다른 제목']){const start=plain.indexOf(token);if(start<0||hymn.slice(start,start+token.length).some(c=>Math.abs(c.size-12.5)>.01))throw Error('Hymn title shrunk');}const boldStart=plain.indexOf('통일 제목');if(hymn.slice(boldStart,boldStart+5).some(c=>c.weight!=='700'))throw Error('Authored hymn bold lost');
     if(center('reading').some(c=>Math.abs(c.size-12.5)>.01)||center('ordinary').slice(0,3).some(c=>Math.abs(c.size-12.5)>.01))throw Error('Non-hymn number shrunk');if(JSON.stringify(d)!==before)throw Error('Order typography mutated source');
    }
    for(const department of ['young-adult','children','youth'])for(const mode of ['preview','print']){
     const d=structuredClone(samples[department]);for(const key of ['website','address','church','meeting'])d.fields[key]='';const before=JSON.stringify(d),r=B.renderPages(d,mode);
     for(const sheet of r.pages){const bars=[...sheet.querySelectorAll('[data-swiss-bar]')];if(bars.length!==4)throw Error('Every A5 page needs top and bottom bars without labels');for(const x of [10,158.5])for(const y of [10,198.75]){const bar=bars.find(b=>+b.getAttribute('x')===x&&+b.getAttribute('y')===y);if(!bar||+bar.getAttribute('width')!==128.5||+bar.getAttribute('height')!==1.25)throw Error('Shared page bar metrics');}}
     if(JSON.stringify(d)!==before)throw Error('Page bars changed authored document');
    }
    for(const department of ['young-adult','children','youth']){
     const d=structuredClone(samples[department]),rules={allPageBars:false,hymnNumberSize:12.5,orderParenthesisSize:12.5,outlineNumberSize:12.5};d.settings.appearance={...d.settings.appearance,rules};const stored=B.templateValue(d),fresh=structuredClone(samples[department]);B.applyTemplate(fresh,{template_key:B.TEMPLATE_KEYS[department],revision:2,...stored},{common:false});if(JSON.stringify(fresh.settings.appearance.rules)!==JSON.stringify(rules))throw Error('Server print rules roundtrip');const before=JSON.stringify(fresh),r=B.renderPages(fresh,'print');if(r.pages.flatMap(p=>[...p.querySelectorAll('[data-swiss-bar]')]).length!==6)throw Error('Server bar selection ignored');if(JSON.stringify(fresh)!==before)throw Error('Server rules mutated source');
     if(department!=='children'){const normal=B.renderPages(samples[department],'print').pages[1].querySelector('[data-outline-item]'),full=r.pages[1].querySelector('[data-outline-item]');const first=n=>n.querySelector('tspan');if(Math.abs(+first(normal).getAttribute('font-size')*72/25.4-10)>.01||Math.abs(+first(full).getAttribute('font-size')*72/25.4-12.5)>.01)throw Error('Server outline number size ignored');if(normal.querySelector('text').getAttribute('y')!==full.querySelector('text').getAttribute('y')||JSON.stringify([...normal.querySelectorAll('[data-swiss-rule]')].map(n=>n.getAttribute('y')))!==JSON.stringify([...full.querySelectorAll('[data-swiss-rule]')].map(n=>n.getAttribute('y'))))throw Error('Outline number changed writing grid');}
    }
    return results;
   }''')
   page.evaluate(r'''()=>{
    const B=MindexBulletin,cache=new Map();window.MINDEX_SERVER_STORAGE={ready:true,getItem:(_,k)=>cache.get(k),keys:()=>[...cache.keys()],setItem:async(_,k,v)=>cache.set(k,v),queue:(_,k,v)=>{cache.set(k,v);return true}};
    window.documents=new Map();window.saved=[];window.templateRows={};
    const original={...B.normalizeSnapshot({settings:{design:'youth-tov',appearance:{assets:{logo:'assets/bulletin/ria-mark.webp'}}},fields:{news:'직접 쓴 광고',outline:'1. 첫 대지\n2. 둘째 대지',reflection:'',welcome:''},months:{'2026-11':'직접 쓴 월 일정'}}),source:structuredClone(samples.youth.source)};
    window.row={revision:3,...B.storedValue(original)};window.preserved=JSON.stringify(row.content);
    window.editor=B.mount(document.querySelector('#host'),{serviceId:'youth',scope:'swiss-fixture',documents,services:[{id:'youth',label:'청소년부'}],loadSource:async()=>{if(window.rejectSource)throw Error('source unavailable');if(window.holdSource)await new Promise(r=>window.releaseSource=r);return structuredClone(samples.youth.source)},loadDraft:async()=>structuredClone(row),saveDraft:async(id,value,revision)=>{if(id!=='youth'||revision!==row.revision)throw Error('CAS mismatch');saved.push(value);return row={revision:revision+1,...structuredClone(value)};}});
   }''')
   page.wait_for_function("documents.get('youth')?.dbLoaded&&!document.querySelector('[data-bulletin-print]').disabled")
   page.locator('[data-bulletin-mode=layout]').click()
   page.locator('[data-bulletin-setting=design]').select_option('swiss-youth')
   page.locator('[data-bulletin-mode=content]').click()
   page.wait_for_function("document.querySelectorAll('[data-bulletin-design=swiss-youth]').length===2&&document.querySelector('[data-bulletin-print]').disabled===false")
   assert page.locator('[data-bulletin-field=reflection]').count()==0
   page.locator('[data-bulletin-mode=layout]').click()
   page.locator('[data-bulletin-frame]').select_option('reflection')
   assert page.locator('[data-bulletin-hidden]').is_visible() and page.locator('[data-bulletin-hidden]').is_enabled()
   page.locator('[data-bulletin-frame]').select_option('outline')
   assert page.locator('[data-bulletin-dimension=h]').is_visible() and page.locator('[data-bulletin-dimension=h]').is_enabled()
   assert not page.locator('[data-bulletin-dimension=x]').is_visible()
   page.locator('[data-bulletin-section=print-rules] summary').click()
   for key in ('hymnNumberSize','orderParenthesisSize','outlineNumberSize'):
    page.locator('[data-bulletin-rule='+key+']').select_option('12.5')
    assert page.evaluate('key=>documents.get("youth").settings.appearance.rules[key]',key)==12.5
    page.locator('[data-bulletin-rule='+key+']').select_option('10')
   page.locator('[data-bulletin-rule=allPageBars]').uncheck()
   assert page.locator('[data-swiss-bar]').count()==6
   page.locator('[data-bulletin-rule=allPageBars]').check()
   assert page.locator('[data-swiss-bar]').count()==8
   page.locator('[data-bulletin-mode=content]').click()

   assert page.evaluate("JSON.stringify(MindexBulletin.storedValue(documents.get('youth')).content)===preserved")
   assert page.evaluate("documents.get('youth').settings.appearance.assets.logo==='assets/bulletin/ria-mark.webp'")
   assert page.locator('[data-bulletin-field=scriptureNote], [data-bulletin-field=nextPrayer], [data-bulletin-field=worshipPoint]').count()==0
   page.locator('[data-bulletin-field=outline]').fill('연결 본문에 대한 노트')
   page.locator('[data-bulletin-save]').click()
   page.wait_for_function('saved.length===1')
   page.evaluate('editor.reload()')
   page.wait_for_function("documents.get('youth').revision===4&&document.querySelector('[data-bulletin-field=outline]')?.value==='연결 본문에 대한 노트'")
   assert page.evaluate("documents.get('youth').fields.welcome===''&&documents.get('youth').fields.reflection===''&&documents.get('youth').months['2026-11']==='직접 쓴 월 일정'")
   # Live linked projections refresh independently of authored fields/revisions.
   page.evaluate("document.activeElement.blur()")
   page.evaluate("samples.youth.source.sermon='갱신된 설교';samples.youth.source.scripture='요한복음 3:16';documents.get('youth').dirty=false")
   assert page.evaluate("editor.refreshSourceRemote()") is True
   assert page.evaluate("documents.get('youth').source.sermon==='갱신된 설교'&&documents.get('youth').fields.news==='직접 쓴 광고'&&documents.get('youth').revision===4&&saved.length===1")
   page.evaluate("samples.youth.source.sermon='편집 중 원본 변경';documents.get('youth').dirty=true")
   assert page.evaluate("editor.refreshSourceRemote()") is True
   assert page.evaluate("documents.get('youth').source.sermon==='편집 중 원본 변경'&&documents.get('youth').dirty")
   page.evaluate("documents.get('youth').dirty=false")
   assert page.evaluate("editor.refreshSourceRemote()") is True
   page.evaluate("window.holdSource=true;window.pendingSource=editor.refreshSourceRemote();void 0")
   page.wait_for_function("typeof releaseSource==='function'")
   page.locator('[data-bulletin-field=outline]').fill('조회 중 새 입력')
   page.evaluate("window.holdSource=false;releaseSource()")
   assert page.evaluate("pendingSource") is True
   assert page.evaluate("documents.get('youth').fields.outline==='조회 중 새 입력'")
   page.evaluate("documents.get('youth').dirty=false;document.activeElement.blur();window.rejectSource=true")
   assert page.evaluate("editor.refreshSourceRemote()") is False
   assert '연동 자료 갱신 실패' in page.locator('.bulletin-status').inner_text()
   page.evaluate("window.rejectSource=false")
   assert page.evaluate("editor.refreshSourceRemote()") is True
   # Old evidence remains stored but cannot mask current linked source values.
   assert page.evaluate("""()=>{const d=documents.get('youth'),stored=MindexBulletin.storedValue(d);const fresh={...d.source,sermon:'최신 원본'};return MindexBulletin.applySourceSnapshot(fresh,stored.content.sourceSnapshot).sermon==='최신 원본'}""")
   page.evaluate("""()=>{window.printCalls=0;
    window.print=()=>{window.printSheet=document.querySelector('.bulletin-print-document');printCalls++;window.dispatchEvent(new Event('afterprint'))};
    const descriptor=Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype,'contentWindow');Object.defineProperty(HTMLIFrameElement.prototype,'contentWindow',{get(){const w=descriptor.get.call(this);if(w)w.print=()=>{printCalls++;w.dispatchEvent(new w.Event('afterprint'))};return w}})}""")
   page.locator('[data-bulletin-print]').click()
   page.wait_for_function('printCalls===1')
   assert page.evaluate("(window.printSheet||document.querySelector('iframe').contentDocument).querySelectorAll('[data-bulletin-design=swiss-youth]').length===2")
   page.evaluate(r'''()=>{
    const B=MindexBulletin;
    for(const department of ['young-adult','children','youth']){
     const d=structuredClone(samples[department]);const content=d=>{const v=B.storedValue(d).content;return JSON.stringify([v.fields,v.months,v.sourceSnapshot,v.inherited])};const before=content(d);
     const row={template_key:B.TEMPLATE_KEYS[department],revision:1,...B.templateValue(d)};
     B.applyTemplate(d,row,{common:false});if(content(d)!==before)throw Error('Template changed weekly content');
     for(const other of ['young-adult','children','youth'].filter(x=>x!==department)){let rejected=false;try{B.normalizeTemplate({...row,layout:{...row.layout,design:'swiss-'+other}})}catch{rejected=true}if(!rejected)throw Error('Cross-department layout accepted');}
    }
   }''')
   page.evaluate('editor.destroy()')
   page.evaluate("""()=>{const B=MindexBulletin,original=structuredClone(samples['young-adult']);
    original.fields.news='청년부 작성 문구';
    window.youngAdultDrafts=new Map();
    editor=B.mount(document.querySelector('#host'),{serviceId:original.source.id,scope:'young-adult-layout',
      documents:youngAdultDrafts,services:[{id:original.source.id,label:'청년부'}],
      loadSource:async()=>original.source,loadDraft:async()=>({revision:3,...B.storedValue(original)})});
   }""")
   page.wait_for_function("[...youngAdultDrafts.values()][0]?.dbLoaded&&document.querySelector('.bulletin-canvas svg')")
   assert page.get_by_role('button',name='새 청년부 양식 적용',exact=True).count()==0
   page.locator('[data-bulletin-mode=layout]').click()
   page.locator('[data-bulletin-setting=design]').select_option('simple')
   assert page.evaluate("""()=>{const [draft]=youngAdultDrafts.values();
     return draft.settings.design==='simple'&&draft.revision===3&&draft.fields.news==='청년부 작성 문구';
   }""")
   page.evaluate('editor.destroy()')
   out=Path('output/bulletin-swiss');out.mkdir(parents=True,exist_ok=True)
   (out/(engine+'-results.json')).write_text(json.dumps(results,ensure_ascii=False,indent=2))
   page.evaluate('''()=>{
    const B=MindexBulletin;
    for(const department of ['young-adult','children','youth'])for(const mode of ['print','preview']) {
     const d=structuredClone(samples[department]);d.fields.news='① **행사 안내**\\n　 일시 안내\\n장소 안내\\n캠프 안내';
     const before=JSON.stringify(d),r=B.renderPages(d,mode),nodes=[...r.pages[0].querySelectorAll('[data-frame-id=news] text')];
     for(const word of ['행사 안내','일시 안내','장소 안내','캠프 안내']){
      const n=nodes.find(n=>n.textContent.includes(word));if(!n||+n.getAttribute('x')!==18)throw Error('Unmarked continuation indentation: '+word);
     }
     if(!r.pages[0].querySelector('[data-frame-id=news] tspan[font-weight="700"]'))throw Error('Numbered bold lost');
     if(JSON.stringify(d)!==before)throw Error('Bulletin original changed');
    }
   }''')
   for department in ('young-adult','children','youth'):
    page.evaluate('''d=>{const host=document.getElementById('host');host.replaceChildren(...MindexBulletin.renderPages(samples[d],'print').pages);host.style.cssText='background:white;width:1123px';host.querySelectorAll('svg').forEach(e=>e.style.cssText='display:block;width:1123px;height:794px')}''',department)
    page.locator('#host').screenshot(path=str(out/(engine+'-'+department+'.png')))
   print(engine,results)
   browser.close()
finally:server.shutdown()
