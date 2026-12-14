"""Controller grouping preserves source/order and separates repeated runs and ranges."""
from pathlib import Path
from urllib.parse import urlsplit
from smoke_app import launch_chromium, start_local_app_server, sync_playwright
server,url=start_local_app_server()
try:
 with sync_playwright() as p:
  for engine in ['chromium','webkit']:
   browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch(headless=True)
   page=browser.new_page(viewport={'width':1000,'height':900})
   page.add_init_script('Element.prototype.requestFullscreen=async()=>{};Element.prototype.webkitRequestFullscreen=()=>{};window.open=()=>null')
   page.route('**/*',lambda r:r.continue_() if urlsplit(r.request.url).netloc==urlsplit(url).netloc else r.abort())
   page.goto(url+'?output=presenter',wait_until='domcontentloaded')
   page.wait_for_function("typeof state !== \"undefined\" && typeof compactSearchValue === \"function\" && !document.body.classList.contains('ui-booting') && (typeof presenterBoardSlideBlocks==='function')")
   print(engine,page.evaluate('''()=>{
    const check=(v,m)=>{if(!v)throw Error(m)};
    const lyric=(key,label)=>({elementId:'song',elementType:'praise',layout:'lower_bar_text',type:'lyrics',formKey:key,formLabel:label,text:'주님을 찬양합니다',title:'찬양'});
    const verse=(range,translation='개역개정')=>({elementId:'bible',elementType:'scripture_text',layout:'lower_bar_text',type:'scripture',referenceBook:'요한복음',referenceRange:range,translationLabel:translation,title:'요한복음 '+range,text:'성경 본문'});
    const blank={elementId:'song',elementType:'blank',layout:'blank',type:'blank',title:'빈 화면'};
    const slides=[lyric('v1:0','Verse 1'),lyric('v1:0','Verse 1'),lyric('c:1','Chorus'),lyric('c:2','Chorus'),blank,verse('3:16–18'),verse('3:16–18'),verse('4:1–2'),verse('4:1–2','새번역')];
    const entries=slides.map((slide,slideIndex)=>({slide:{...slide,id:'slide-'+slideIndex},slideIndex}));
    const continuation=[lyric('v1:0','Verse 1'),lyric('v1:0',''),lyric('c:1','Chorus'),lyric('c:1',''),lyric('c:2',''),blank,lyric('c:1',''),{...lyric('v1:0',''),elementId:'other'}].map((slide,slideIndex)=>({slide,slideIndex}));
    const continuationBefore=JSON.stringify(continuation);
    const grouped=annotatePresenterFormStarts(continuation).entries;
    check(presenterBoardSlideBlocks(grouped).map(b=>b.entries.length).join()==='2,2,1,1,1,1','lyric continuation must share block; no inheritance across form/blank/owner');
    check(grouped.map(e=>e.formLabel).join('|')==='Verse 1||Chorus|||||','lyric labels remain only on starts');
    check(JSON.stringify(continuation)===continuationBefore,'lyric continuation changes source data');
    const score=(owner,key,label)=>({slide:{elementId:owner,elementType:'image',layout:'media',sourceType:'score',formKey:key,formLabel:label,title:'악보'},slideIndex:0});
    const scoreEntries=[score('hymn','',''),score('hymn','v1','Verse 1'),score('hymn','',''),score('hymn','v2','Verse 2'),score('hymn','',''),score('other','','')];
    const scoreBefore=JSON.stringify(scoreEntries);
    const annotatedScores=annotatePresenterFormStarts(scoreEntries).entries;
    check(presenterBoardSlideBlocks(annotatedScores).map(b=>b.entries.length).join()==='1,2,2,1','score continuation/owner boundary');
    check(annotatedScores.map(e=>e.formLabel).join('|')==='|Verse 1||Verse 2||','score labels only on starts');
    check(JSON.stringify(scoreEntries)===scoreBefore,'score source mutated');
    const wholeScores=[score('whole','',''),score('whole','raw-page-key',''),score('whole','',''),score('next','',''),score('next','','')];
    const wholeBefore=JSON.stringify(wholeScores);
    const wholeBlocks=presenterBoardSlideBlocks(annotatePresenterFormStarts(wholeScores).entries);
    check(wholeBlocks.map(b=>b.entries.length).join()==='3,2' && wholeBlocks.every(b=>b.key && b.label==='악보'),'unlabelled score whole blocks and owner boundaries');
    check(JSON.stringify(wholeScores)===wholeBefore,'whole score grouping mutated source');
    const wholeHtml=renderPresenterBoardSlideBlocks(annotatePresenterFormStarts(wholeScores).entries,-1,'fixture');
    check((wholeHtml.match(/data-form-color="neutral"/g)||[]).length===2 && !wholeHtml.includes('svc-slide-form-badge'),'whole score gets neutral block without invented form label');
    const noForms=[{slide:{elementId:'direct',elementType:'praise',layout:'lower_bar_text',type:'lyrics',text:'직접 가사'},slideIndex:0}];
    check(!presenterBoardSlideBlocks(noForms)[0].key,'unlabelled direct lyrics must remain unboxed');
    const labels=['Verse 1','Verse 2','Verse 2 A','Verse 2 B','Verse 2 @ A','Pre-Chorus','Chorus','Bridge','Coda','Tag','Tags','Custom'];
    const colors=labels.map((label,i)=>score('hymn','form-'+i,label));
    const colorHtml=renderPresenterBoardSlideBlocks(annotatePresenterFormStarts(colors).entries,-1,'fixture');
    check([...colorHtml.matchAll(/data-form-color="([a-z-]+)"/g)].map(m=>m[1]).join()==='verse,verse,verse,verse,verse,pre-chorus,chorus,bridge,coda,tag,tag,neutral','fixed form colors and variants');
    const crossSections=[verse('3:16'),{...verse('4:1'),elementId:'bible-2',sectionKey:'sermon'}, {...verse('5:1'),elementId:'bible-3',sectionKey:'citation'}];
    const crossBefore=JSON.stringify(crossSections);
    const sections=groupPresenterSlidesBySection(crossSections,'fixture');
    const crossColors=sections.flatMap(g=>g.subgroups).flatMap(g=>[...renderPresenterBoardSlideBlocks(g.slides,-1,'fixture',g.scriptureColorStarts).matchAll(/data-scripture-tone="([a-z-]+)"/g)].map(m=>m[1]));
    check(crossColors.join()==='default,default,default','Bible alternation reset at section/element boundary');
    check(JSON.stringify(crossSections)===crossBefore,'Bible output changed');
    const before=JSON.stringify(entries), blocks=presenterBoardSlideBlocks(entries);
    check(blocks.map(b=>b.entries.length).join()==='2,1,1,1,2,1,1','group boundaries');
    check(!blocks[3].key,'blank grouped');
    check(JSON.stringify(entries)===before,'output data mutated');
    check(blocks.flatMap(b=>b.entries).every((e,i)=>e===entries[i]),'entry identity/order');
    document.body.innerHTML='<div style="padding:20px;width:100%;box-sizing:border-box"><div class="svc-board-grid" id="blocks"></div></div>';
    document.documentElement.className='';document.body.className='';document.body.style.cssText='display:block;margin:0;background:var(--bg)';
    document.getElementById('blocks').innerHTML=renderPresenterBoardSlideBlocks(annotatePresenterFormStarts(entries).entries,1,'fixture');
    const buttons=[...document.querySelectorAll('.svc-slide-thumb')];
    check(buttons.map(b=>b.dataset.presenterIndex).join()==='0,1,2,3,4,5,6,7,8','navigation indexes');
    check(buttons[1].getAttribute('aria-current')==='step','active slide');
    check(document.querySelectorAll('.svc-board-slide-block').length===6,'rendered blocks');
    const plain=document.createElement('div');plain.id='plain-blocks';plain.className='svc-board-grid';
    const mixed=['Title','Verse 1','Int','Chorus'].map((label,i)=>({slide:{...lyric(label+':'+i,label),id:'plain-'+i},slideIndex:20+i}));
    plain.innerHTML=renderPresenterBoardSlideBlocks(annotatePresenterFormStarts(mixed).entries,-1,'fixture');
    document.body.append(plain);
    const groups=[...plain.querySelectorAll('.svc-board-slide-block')];
    check(groups.length===4 && groups[0].dataset.formPlain==='true' && groups[2].dataset.formPlain==='true','Title/Int plain grouping');
    check(groups[0].querySelector('.svc-slide-form-badge').textContent.trim()==='Title','controller Title caption abbreviated');
    check(presenterFormGroupLabel({formLabel:'T'})==='Title' && presenterFormGroupLabel({formLabel:'Title'})==='Title','controller title aliases');
    check(presenterFormPresetDisplayLabel('Title')==='T','canonical input title token changed');
    check(groups[1].dataset.formColor==='verse' && groups[3].dataset.formColor==='chorus','Title/Int consumed lyric colors');
    check(plain.querySelectorAll('.svc-slide-form-badge').length===4,'plain group labels lost');
    check([...plain.querySelectorAll('.svc-slide-thumb')].map(e=>e.dataset.presenterIndex).join()==='20,21,22,23','plain group click targets changed');
    const lyricsEntries=['Lyrics','L','lyrics'].flatMap((label,i)=>[0,1].map(page=>({
      slide:{...lyric('lyrics-'+i,label),id:'lyrics-'+i+'-'+page,text:'실제 가사 '+i+' '+page},slideIndex:30+i*2+page})));
    const lyricsBefore=JSON.stringify(lyricsEntries);
    const outputBefore=lyricsEntries.map(({slide})=>renderPresenterSlideFrame(slide));
    const unlabelled=document.createElement('div');unlabelled.className='svc-board-grid';
    unlabelled.innerHTML=renderPresenterBoardSlideBlocks(annotatePresenterFormStarts(lyricsEntries).entries,-1,'fixture');
    document.body.append(unlabelled);
    check(!unlabelled.querySelector('.svc-slide-form-badge'),'Lyrics badge remained visible');
    check(!unlabelled.querySelector('.has-form-label'),'hidden Lyrics badge retained reserved space');
    check(unlabelled.querySelectorAll('.svc-board-slide-block').length===1,'whole-song Lyrics grouping changed');
    check([...unlabelled.querySelectorAll('.svc-slide-thumb')].map(e=>e.dataset.presenterIndex).join()==='30,31,32,33,34,35','Lyrics click indexes changed');
    check([...unlabelled.querySelectorAll('.svc-slide-thumb-no')].map(e=>e.textContent).join()==='31,32,33,34,35,36','Lyrics numbering changed');
    check(unlabelled.textContent.includes('실제 가사 0 0'),'actual lyrics removed');
    check(JSON.stringify(lyricsEntries)===lyricsBefore&&JSON.stringify(outputBefore)===JSON.stringify(lyricsEntries.map(({slide})=>renderPresenterSlideFrame(slide))),'Lyrics source/output altered');
    check(presenterFormPresetDisplayLabel('Lyrics')==='L'&&normalizePresenterFormPresetLabel('L').type==='lyrics','functional L normalization changed');
    for(const label of ['V1','C','B','T']) {
      const host=document.createElement('div');host.innerHTML=renderPresenterSlideThumb(lyric('real-'+label,label),40,-1,'fixture',label);
      check(host.querySelector('.svc-slide-form-badge'),'real form badge removed '+label);
    }
    const palette=document.createElement('div');palette.id='palette';palette.className='svc-board-grid';
    palette.innerHTML=colorHtml+renderPresenterBoardSlideBlocks(entries.slice(5),-1,'fixture');
    document.body.prepend(palette);
    check([...palette.querySelectorAll('.svc-board-slide-block')].slice(-3).map(e=>e.dataset.scriptureTone).join()==='default,accent,default','Bible reference/translation alternation');
    return 'PASS form boundaries, source/order, grid geometry, plain Title/Int and click targets';
   }'''),flush=True)
   for width in [320,700,1100]:
    page.set_viewport_size({'width':width,'height':900})
    for theme in ['dark','light']:
     page.evaluate('(theme)=>{applyTheme(theme);updatePresenterBoardBlockBackgrounds(document)}',theme)
     page.evaluate('''()=>{
       const observer=new MutationObserver(()=>{});
       observer.observe(document.body,{subtree:true,childList:true,attributes:true});
       updatePresenterBoardBlockBackgrounds(document);
       const writes=observer.takeRecords();
       observer.disconnect();
       if(writes.length)throw Error('Stable block geometry must not rewrite the DOM');
       const plain=document.getElementById('plain-blocks');
       for(const block of plain.querySelectorAll('[data-form-plain]')) {
         if(block.querySelector('.svc-board-block-background'))throw Error('Title/Int background box remains');
         const label=block.querySelector('.svc-slide-form-badge');
         if(!label || getComputedStyle(label).backgroundColor!=='rgba(0, 0, 0, 0)')throw Error('Title/Int label is boxed');
       }
       if(plain.querySelectorAll('.svc-board-block-background').length<2)throw Error('lyric group backgrounds lost');
       const palette=document.getElementById('palette');
       const formBlocks=[...palette.querySelectorAll('.svc-board-slide-block')];
       const scriptureBlocks=[...palette.querySelectorAll('[data-scripture-tone]')];
       const probe=document.createElement('span');palette.append(probe);
       for(const block of scriptureBlocks){
         if(block.querySelector('.svc-board-block-background'))throw Error('scripture background remains');
         probe.style.color=block.dataset.scriptureTone==='accent'?'var(--accent)':'var(--ink-2)';
         if(getComputedStyle(block.querySelector('.svc-slide-form-badge')).color!==getComputedStyle(probe).color)throw Error('scripture text tone');
       }
       probe.remove();
       const color=block=>getComputedStyle(block).getPropertyValue('--form-color').trim();
       const expected=['#d65a62','#248449','#4f65d5','#21a6d2','#b864b5','#c5a12d'];
       if([0,5,6,7,8,9].some((i,j)=>color(formBlocks[i])!==expected[j]))throw Error('form palette');
       if(new Set(formBlocks.slice(0,5).map(color)).size!==1)throw Error('Verse variants differ in color');
       if(color(formBlocks[9])!==color(formBlocks[10]))throw Error('Tag/Tags differ');
       for(let i=1;i<5;i++) {
         const a=formBlocks[i-1].querySelector('.svc-board-block-background').getBoundingClientRect();
         const b=formBlocks[i].querySelector('.svc-board-block-background').getBoundingClientRect();
         if(!(b.left>a.right || b.top>a.bottom))throw Error('same-color blocks joined');
       }
       const grid=document.getElementById('blocks');
       for (const [minWidth, cols] of [[grid.clientWidth, 1], [grid.clientWidth / 2 - 5, 2], [grid.clientWidth / 3 - 7, 3]]) {
         grid.style.setProperty('--svc-thumb-min', minWidth + 'px');
         const origin=grid.getBoundingClientRect();
         const thumbs=[...grid.querySelectorAll('.svc-slide-thumb-wrap')].map(node=>node.getBoundingClientRect());
         const first=thumbs.slice(0, cols);
         if (first.some(rect=>Math.abs(rect.top-first[0].top)>1)
           || (thumbs[cols] && thumbs[cols].top<=first[0].top)) throw Error('column count changed');
         if (Math.abs(first.at(-1).right-origin.right)>1) throw Error('full row leaves unused right space');
         for (const [index, rect] of thumbs.entries()) {
           if (Math.abs(rect.left-first[index%cols].left)>1 || Math.abs(rect.width-first[0].width)>1) {
             throw Error('short row or column alignment changed');
           }
         }
       }
       grid.style.removeProperty('--svc-thumb-min');
       for(const meta of grid.querySelectorAll('.svc-slide-thumb-meta')) {
         const number=meta.querySelector('.svc-slide-thumb-no'), badge=meta.querySelector('.svc-slide-form-badge');
         const nr=number.getBoundingClientRect(), mr=meta.getBoundingClientRect();
         if(Math.abs(nr.right-(mr.right-1))>0.1)throw Error('number not fixed at right edge');
         if(badge && (badge.getBoundingClientRect().right>nr.left || Math.abs(badge.getBoundingClientRect().left-(mr.left+1))>0.1))throw Error('badge not at left edge');
       }
       const baseline=grid.cloneNode(true); baseline.id='baseline';
       for(const block of baseline.querySelectorAll('.svc-board-slide-block')) block.replaceWith(...block.querySelectorAll(':scope > .svc-slide-thumb-wrap'));
       grid.after(baseline);
       const boxes=root=>{const origin=root.getBoundingClientRect();return [...root.querySelectorAll('.svc-slide-thumb-wrap')].map(e=>{const r=e.getBoundingClientRect();return [r.x-origin.x,r.y-origin.y,r.width,r.height]})};
       const actual=boxes(grid), original=boxes(baseline);
       if(actual.some((box,i)=>box.some((v,j)=>Math.abs(v-original[i][j])>0.1)))throw Error('original grid geometry changed');
       baseline.remove();
       const backgrounds=[...grid.querySelectorAll('.svc-board-block-background')];
       if(backgrounds.length<3 || backgrounds.some(e=>getComputedStyle(e).position!=='absolute'||getComputedStyle(e).pointerEvents!=='none'))throw Error('background enters layout or intercepts clicks');
     }''')
     assert page.evaluate('''()=>[...document.querySelectorAll('.svc-board-grid,.svc-board-slide-block')].every(e=>e.scrollWidth<=e.clientWidth+1)'''),(engine,width,theme)
     if width==1100:page.locator('#palette').screenshot(path=f'/tmp/mindex-slide-blocks-{engine}-{theme}.png')
   browser.close()
finally:server.shutdown()
