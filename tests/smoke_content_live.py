"""Offline separate-profile realtime: catalog adoption and bulletin draft/print protection."""
import os
os.environ['MINDEX_SMOKE_OFFLINE']='1'
from urllib.parse import urlsplit
from smoke_app import start_local_app_server,sync_playwright,launch_chromium
from smoke_app import prepare_server_state_fixture
server,url=start_local_app_server()
try:
 with sync_playwright() as p:
  for engine in ('chromium','webkit'):
   browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
   contexts=[browser.new_context() for _ in range(2)];pages=[];messages=[]
   for context in contexts:
    context.add_init_script('window.open=()=>null;Element.prototype.requestFullscreen=async()=>{}')
    context.route('**/*',lambda r:r.continue_() if r.request.method=='GET' and urlsplit(r.request.url).netloc==urlsplit(url).netloc else r.abort())
    page=context.new_page();pages.append(page);page.expose_function('remoteSend',lambda message:messages.append(message))
    page.goto(url+'?mindexSmokeRaw=1',wait_until='load');page.wait_for_function('!!window.MINDEX_CONTENT_LIVE')
    prepare_server_state_fixture(page)
    page.evaluate('''()=>{
      window.sid='dddddddd-dddd-4ddd-8ddd-dddddddddddd';window.vid='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
      state.config.url='content-fixture';state.module='praise';state.loading=false;state.saving=false;
      state.presenter.outputPendingAt=0;window.live=false;window.reads=0;window.renders=0;
      isPresenterOutputWindowOpen=()=>live;sundayEditSyncHasLocalDraft=()=>false;canUseClientData=()=>true;
      window.db={song:{id:sid,title:'Original',memo:null},versions:[{id:vid,source_song_id:sid,version_label:'Original version'}],units:[]};
      state.songVersionTablesSupported=true;state.songRelationsSupported=false;
      state.client={channel:()=>({on(event,filter,fn){if(filter.event==='content-committed')window.remoteReceive=fn;return this},subscribe(fn){window.remoteStatus=fn;return this},send:remoteSend}),removeChannel:async()=>{},
        from(table){let limit=Infinity,cursor='';
          const q={select(){return q},eq(){return q},in(){return q},order(){return q},range(){return q},maybeSingle(){return q},
            limit(size){limit=size;return q},gt(column,value){if(column==='id')cursor=value;return q},
            then(resolve,reject){reads++;if(window.onRead){const fn=onRead;onRead=null;fn()};
              const rows=table==='mindex_worship_services'?[]:table==='mindex_bulletins'?[{service_id:'bulletin'}]:table==='mindex_songs'?db.song:table==='mindex_song_versions'?db.versions:db.units;
              const data=Array.isArray(rows)?rows.filter(row=>!cursor||row.id>cursor).slice(0,limit):rows;
              return Promise.resolve({data:structuredClone(data)}).then(resolve,reject)}};return q}};
      state.songs=[normalizeServerSong(db.song)];attachRelationalSongVersionRows(db.versions,[],[sid],state.songs);
      state.selectedSongId=sid;state.selectedVersionId=vid;state.forms=[];state.dirty.song=false;state.dirty.forms=false;captureCleanFingerprint('praise');
      document.body.innerHTML='<div id="pane" style="height:200px;overflow:auto"><div style="height:2000px">editor</div></div><textarea id="draft"></textarea><button id="outside">Outside</button>';
      refs.detailPane=document.getElementById('pane');refs.detailPane.scrollTop=320;
      render=()=>{renders++;refs.detailPane.innerHTML='<div style="height:2000px">'+state.songs[0].title+'</div>';refs.detailPane.scrollTop=0};renderSongList=()=>{};
      connectDepartmentRealtime();
    }''')
   a,b=pages
   def signal(kind='song',record=None):
    a.evaluate('([kind,id])=>MINDEX_CONTENT_LIVE.publish(kind,id||sid)',[kind,record]);a.wait_for_timeout(20)
    packet=messages.pop();assert packet['event']=='content-committed'
    assert set(packet['payload'])=={'id','project','kind','recordId'}
    b.evaluate('(payload)=>remoteReceive({payload})',packet['payload'])
   b.evaluate("db.song.title='Saved';db.versions[0].version_label='New version';db.units=[{id:'unit',version_id:vid,lyrics:'New lyrics',unit_order:1}]")
   signal();b.wait_for_function("state.songs[0].title==='Saved'")
   assert b.evaluate("state.selectedVersionId===vid&&refs.detailPane.scrollTop===320&&JSON.stringify(state.forms).includes('New lyrics')")
   count=b.evaluate('renders');signal();b.wait_for_timeout(300);assert b.evaluate('renders')==count
   # Realtime fetches by ID for stable pagination; IDs are not musical order.
   b.evaluate("db.units=[{id:'a',version_id:vid,curated_unit_type:'Verse',curated_unit_label:'Verse 3',curated_order:3,unit_order:1,text:'Third'},{id:'b',version_id:vid,curated_unit_type:'Verse',curated_unit_label:'Verse 1',curated_order:1,unit_order:2,text:'First'},{id:'c',version_id:vid,curated_unit_type:'Verse',curated_unit_label:'Verse 2',curated_order:2,unit_order:3,text:'Second'}]")
   signal();b.wait_for_function("state.forms.length===3")
   assert b.evaluate("state.forms.map(f=>f.lyrics).join('|')")=='First|Second|Third'
   assert b.evaluate("state.forms.map(f=>f.id).join('|')")=='b|c|a'
   # Save payload preparation and a second refresh keep the same identity/order.
   assert b.evaluate("normalizeForms(state.forms).map(f=>f.id).join('|')")=='b|c|a'
   count=b.evaluate('renders');signal();b.wait_for_timeout(300);assert b.evaluate('renders')==count
   b.evaluate("db.song.title='Deferred';document.getElementById('draft').focus();document.getElementById('draft').value='typing'")
   signal();b.wait_for_timeout(300);assert b.evaluate("state.songs[0].title==='Saved'")
   b.evaluate("document.activeElement.blur();state.dirty.song=true")
   b.wait_for_timeout(2100);assert b.evaluate("state.songs[0].title==='Saved'")
   b.evaluate('state.dirty.song=false');b.wait_for_function("state.songs[0].title==='Deferred'")
   b.evaluate("db.song.title='Race';void(window.onRead=()=>{state.serviceMusic.playing=true})")
   signal();b.wait_for_function('state.serviceMusic.playing');assert b.evaluate("state.songs[0].title==='Deferred'")
   b.wait_for_timeout(150);b.evaluate('state.serviceMusic.playing=false');b.wait_for_function("state.songs[0].title==='Race'")
   b.evaluate("db.song.title='Recovered';remoteStatus('SUBSCRIBED')");b.wait_for_function("state.songs[0].title==='Recovered'")
   # The real workbench uses detached snapshots, preserving drafts, source snapshot and scroll.
   b.evaluate('''async()=>{
      state.module='bulletin';const B=MindexBulletin;
      window.source=B.resolveSource({service:{id:'bulletin',service_type_id:'children',service_date:'2026-10-04'},sections:[{id:'section',section_key:'sermon',title:'설교',sort_order:1}],elements:[{id:'element',section_id:'section',element_type:'title_person',title:'설교 제목',person:'교사'}]});
      window.docMap=new Map();window.row={revision:1,...B.storedValue({...B.normalizeSnapshot({fields:{news:'Original bulletin'},settings:{design:'simple'}}),source})};
      refs.detailPane.innerHTML='<div data-bulletin-owner="bulletin" style="height:600px"></div>';window.host=refs.detailPane.firstElementChild;
      window.workbench=host.bulletinController=B.mount(host,{documents:docMap,serviceId:'bulletin',scope:'fixture',services:[{id:'bulletin',label:'Bulletin'}],remoteBlocked:()=>departmentRefreshBlocked(),loadDraft:async()=>{if(window.onDraft){const fn=onDraft;onDraft=null;fn()}return structuredClone(row)},loadSource:async()=>structuredClone(source),saveDraft:async()=>{throw Error('Unexpected receiver write')}});
   }''')
   b.wait_for_function("docMap.size===1&&docMap.values().next().value.dbLoaded&&document.querySelector('[data-bulletin-field=news]')?.disabled===false")
   b.evaluate("row.revision=2;row.content.fields.news='Remote bulletin';document.querySelector('.bulletin-canvas').scrollTop=100;window.beforeScroll=document.querySelector('.bulletin-canvas').scrollTop")
   # A remote save must not replace a focused editor or navigate the page.
   bulletin_url=b.url
   b.evaluate("window.retainedNews=document.querySelector('[data-bulletin-field=news]');retainedNews.focus();retainedNews.setSelectionRange(2,4)")
   signal('bulletin','bulletin');b.wait_for_timeout(350)
   assert b.evaluate("docMap.values().next().value.revision===1&&document.activeElement===retainedNews&&retainedNews.selectionStart===2&&retainedNews.selectionEnd===4"), b.evaluate("({revision:docMap.values().next().value.revision,active:document.activeElement.outerHTML.slice(0,200),news:retainedNews.outerHTML.slice(0,150),start:retainedNews.selectionStart,end:retainedNews.selectionEnd,rect:retainedNews.getBoundingClientRect().toJSON()})")
   b.evaluate("retainedNews.blur()")
   signal('bulletin','bulletin');b.wait_for_function("docMap.values().next().value.revision===2")
   assert b.url==bulletin_url and b.evaluate("state.module==='bulletin'&&workbench.remoteIdentity().recordId==='bulletin'")
   assert b.evaluate("docMap.values().next().value.fields.news==='Remote bulletin'&&document.querySelector('.bulletin-canvas').scrollTop===beforeScroll")
   b.evaluate("docMap.values().next().value.dirty=true;row.revision=3;row.content.fields.news='Later'")
   signal('bulletin','bulletin');b.wait_for_timeout(350);assert b.evaluate("docMap.values().next().value.revision===2")
   b.evaluate("docMap.values().next().value.dirty=false;void(window.onDraft=()=>document.querySelector('[data-bulletin-field=\"news\"]').dispatchEvent(new Event('input',{bubbles:true})))")
   b.wait_for_timeout(2200);assert b.evaluate("docMap.values().next().value.revision===2")
   b.evaluate("docMap.values().next().value.dirty=false;document.activeElement.blur()");b.wait_for_function("docMap.values().next().value.revision===3")
   # Deleted rows and failed reads leave the existing page, revision and text intact.
   b.evaluate("window.savedRemoteRow=row;row=null")
   assert b.evaluate("async()=>await workbench.refreshRemote('bulletin','bulletin')")
   assert b.evaluate("docMap.values().next().value.revision===3&&docMap.values().next().value.fields.news==='Later'")
   b.evaluate("row=savedRemoteRow;window.onDraft=()=>{throw Error('fixture read disconnected')};void 0")
   assert b.evaluate("async()=>{try{await workbench.refreshRemote('bulletin','bulletin');return false}catch(e){return e.message==='fixture read disconnected'}}")
   assert b.url==bulletin_url and b.evaluate("docMap.values().next().value.revision===3&&docMap.values().next().value.fields.news==='Later'")
   # Stub only the native print call; exercise the real print preparation and afterprint lock.
   b.evaluate("window.print=()=>{window.printCalled=true};document.addEventListener('load',e=>{if(e.target instanceof HTMLIFrameElement)e.target.contentWindow.print=window.print},{capture:true});void 0")
   b.click('[data-bulletin-print]');b.wait_for_function('window.printCalled===true')
   b.evaluate("row.revision=4;row.content.fields.news='After print'");signal('bulletin','bulletin')
   b.wait_for_timeout(2200);assert b.evaluate("docMap.values().next().value.revision===3")
   b.evaluate("(document.querySelector('.bulletin-print-frame')?.contentWindow||window).dispatchEvent(new Event('afterprint'))")
   b.wait_for_function("docMap.values().next().value.revision===4")
   # Template changes refresh only the template editor, keeping the saved weekly document intact.
   b.evaluate("()=>{workbench.destroy();source.department='young-adult';source.date='2026-11-01';const B=MindexBulletin;window.templateRow={template_key:B.TEMPLATE_KEY,...B.templateValue({...docMap.values().next().value,source}),revision:1};templateRow.common.welcome='Original common';workbench=host.bulletinController=B.mount(host,{documents:docMap,serviceId:'bulletin',scope:'fixture',services:[{id:'bulletin',label:'Bulletin'}],remoteBlocked:()=>departmentRefreshBlocked(),loadDraft:async()=>row,loadSource:async()=>structuredClone(source),loadTemplate:async()=>structuredClone(templateRow),saveTemplate:async()=>{throw Error('Unexpected template write')}})}")
   b.wait_for_function("!document.querySelector('[data-bulletin-template-edit]').disabled")
   b.click('[data-bulletin-template-edit]');b.wait_for_function("workbench.remoteIdentity().kind==='bulletin-template'")
   b.evaluate("templateRow.revision=2;templateRow.common.welcome='Remote common'")
   signal('bulletin-template',b.evaluate('MindexBulletin.TEMPLATE_KEY'))
   b.wait_for_function("document.querySelector('.bulletin-canvas').textContent.includes('Remote common')")
   b.click('[data-bulletin-template-exit]')
   assert b.evaluate("docMap.values().next().value.fields.news==='After print'&&docMap.values().next().value.revision===4")
   # Successful saves notify; rejected CAS saves never notify.
   messages.clear()
   a.evaluate("async()=>{const original=state.client;state.client={...original,from(){const q={update(){return q},eq(){return q},select(){return q},maybeSingle:async()=>window.rejectSave?{data:null}:{data:{revision:2}}};return q}};await saveBulletinDraft('bulletin',{},1);window.rejectSave=true;await saveBulletinDraft('bulletin',{},1).catch(()=>{});state.client=original;connectDepartmentRealtime()}")
   a.wait_for_timeout(50);assert len(messages)==1 and messages[0]['payload']['kind']=='bulletin'
   messages.clear()
   a.evaluate("async()=>{saveSongMeta=async()=>{if(window.rejectSong)throw Error('Rejected')};state.dirty.song=true;await saveAll();window.rejectSong=true;state.dirty.song=true;await saveAll()}")
   a.wait_for_timeout(50);assert len(messages)==1 and messages[0]['payload']['kind']=='song'
   assert not b.evaluate("state.dirty.song||state.dirty.forms")
   print('PASS',engine,'catalog versions/lyrics, isolated transport, no-op, selection/scroll, focused/dirty/media guards, read race, reconnect, bulletin draft/race/scroll/print, confirmed save signals, receiver read-only',flush=True)
   for context in contexts:context.close()
   browser.close()
finally:server.shutdown()
