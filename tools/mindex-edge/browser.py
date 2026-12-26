"""Exercise shipped app methods against an ephemeral local D1 server."""
from playwright.sync_api import sync_playwright
from subprocess import Popen, PIPE
from pathlib import Path

import sys, re
remote=sys.argv[1] if len(sys.argv)>1 else None
if remote and not re.fullmatch(r'https://127[.]0[.]0[.]1:[0-9]{1,5}',remote):
 raise ValueError('Only loopback test gateway allowed')
server=None if remote else Popen(['node','preview.mjs'],cwd=Path(__file__).parent,stdout=PIPE,text=True)
try:
 origin=remote or server.stdout.readline().strip()
 assert remote or origin.startswith('http://127.0.0.1:')
 with sync_playwright() as pw:
  for engine in (pw.chromium,pw.webkit):
   browser=engine.launch()
   page=browser.new_page(ignore_https_errors=bool(remote))
   errors=[]
   page.on('pageerror',lambda e:errors.append(str(e)[:120]))
   page.on('response',lambda r:errors.append((r.status,r.url.split('?')[0].split('/')[-1])) if r.status>=400 else None)
   page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
   page.goto(origin)
   for _ in range(100):
    if page.evaluate('typeof state!=="undefined" && !!state.client && !!window.MindexSingleSong'):break
    page.wait_for_timeout(100)
   page.wait_for_timeout(900)
   print(engine.name,errors)
   print(page.evaluate("""async ()=>{
    const assert=(v,m)=>{if(!v)throw Error(m)};
    const c=state.client, rpc=(name,args)=>c.rpc(name,args);
    assert(c.supabaseUrl===location.origin&&window.MINDEX_BACKEND==='local-d1','origin');
    const uid=()=>crypto.randomUUID(),id=uid(),section=uid(),element=uid();
    const {createWorshipAtomicClient}=await import('/mindex.worship-atomic-client.mjs');
    const client=createWorshipAtomicClient({rpc,journal:sessionStorage});
    const service={id,service_type_id:'fixture',service_date:'2026-12-20',title:'Fixture'};
    const rows={sections:[{id:section,service_id:id,title:'Test'}],elements:[{id:element,section_id:section,config:{text:'one'}}]};
    const document={version:1,slides:Array.from({length:300},(_,i)=>({i}))};
    const first=await client.create({service,rows,document});
    assert(first.revision==='1'&&(await client.readIfChanged(id,'1')).status==='unchanged','create');
    rows.elements[0].config.text='two';
    await client.commit({serviceId:id,rows,document});
    const updated=await client.readIfChanged(id,'1');
    assert(updated.aggregate.elements[0].config.text==='two'&&updated.aggregate.service.source_ref.mindexServiceDocument.slides.length===300,'update');
    if(!window.MindexBulletin)await import('/mindex.bulletin.js');
    const v={layout:{},content:{news:'A'}};
    await saveBulletinDraft(id,v,0);
    await saveBulletinDraft(id,{...v,content:{news:'B'}},1);
    let conflict=false;
    try{await saveBulletinDraft(id,v,1)}catch(e){conflict=e.message.includes('다른')}
    assert(conflict&&(await loadBulletinDraft(id)).content.news==='B','draft');
    const key='children-'+id;
    await saveBulletinTemplate(key,{department:'children',title:'test',layout:{},common:{a:1},effective_from:service.service_date},0);
    assert((await loadBulletinTemplate(key)).common.a===1,'template');
    const youth=await loadBulletinTemplate('youth-tov');
    await saveBulletinTemplate('youth-tov',{department:'youth',title:id,common:{},layout:{}},youth?.revision||0);
    assert((await loadBulletinTemplate('youth-tov')).title===id,'shared state');
    const month='2026-12',old=await MindexBulletin.readMonthlySchedule(c,month);
    await MindexBulletin.writeMonthlySchedule(c,month,id,old.revision);
    assert((await MindexBulletin.readMonthlySchedule(c,month)).events===id,'schedule');
    const repo=MindexSingleSong.createRpcRepository(c),song='ccm-'+Date.now();
    const [prev]=(await rpc("get_single_praise_records_v1",{ids:[song]})).data;
    const n=prev?.revision||0,q={record:{id:song,metadata:{title:'test'},content:{},revision:n},requestId:uid(),expectedRevision:n};
    for(let i=0;i<2;i++)assert(!(await rpc('save_single_praise_record_v1',{req:q})).error,'save');
    await repo.save({...q.record,revision:n+1});
    assert((await repo.read([song]))[0].revision===n+2,'retry');
    rows.elements[0].praise_record_id=song;
    await client.commit({serviceId:id,rows,document});
    const linked=MindexBulletin.createSourceLoader(c,(_id,_settings,values)=>values);
    const source=await linked(id);
    assert(source.songs[0].title==='test'&&source.monthly.events===id,'linked source');
    assert((await linked(id)).aggregate===source.aggregate,'unchanged');
    const live=async()=> (await rpc('get_presenter_live_changes_v1',{sid:id,known_revision:'3',known_praise:{[song]:n+2}})).data;
    assert((await live()).praise.changed.length===0,'unchanged live');
    await repo.save({...q.record,metadata:{title:'updated'},revision:n+2});
    assert((await linked(id)).songs[0].title==='updated'&&(await live()).praise.changed.length===1,'changed song');
    const {data}=await c.from('mindex_bible_verses').select('verse,text').eq('translation_id','test').eq('book_code','JHN').eq('chapter',3).eq('is_active',true).order('verse');
    assert(data.length===2&&data[1].text==='fixture 17','scripture');
    const {createDraftHandoff}=await import('/mindex.draft-handoff.mjs');
    const handoff=token=>createDraftHandoff({rpc,token,project:location.origin,author:uid()});
    const owner=handoff('a'.repeat(64)),paired=handoff('a'.repeat(64)),other=handoff('b'.repeat(64));
    owner.publish('service',id,{title:'local draft'});
    await owner.flush();
    for(const device of [paired,other])await device.select(['service:'+id]);
    assert(paired.list('service',id)[0].draft.title==='local draft'&&!other.list().length,'device isolation');
    await paired.refresh();
    assert(paired.list().length===1,'incremental handoff');
    const call=async(name,args)=>{const {data,error}=await rpc(name,args);if(error)throw Error(name+' '+error.message);return data};
    const create={prefix:'ccm',metadata:{title:'Fixture'},content:{forms:[]}};
    const firstSong=await repo.mutate('create',create);
    const otherSong=await repo.mutate('create',create);
    const one=firstSong.id,two=otherSong.id;
    assert(one!==two,'unique ids');
    const linkedSongs=await repo.mutate('same_song',{id:one,members:[one,two],expectedRevisions:{[one]:1,[two]:1}});
    assert(linkedSongs.records.every(r=>r.revision===2&&r.relations.same_song.length===1),'group');
    const related=await repo.mutate('related',{id:one,members:[two],expectedRevisions:{[one]:2}});
    assert(related.records[0].relations.related[0]===two,'related');
    const rejected=await rpc('mutate_single_praise_v1',{req:{id:two,operation:'delete',requestId:uid(),protocolVersion:1,expectedRevisions:{[one]:3,[two]:2}}});
    assert(rejected.error?.message==='SINGLE_SONG_NOT_EMPTY','protected relationship');
    await repo.mutate('related',{id:one,members:[],expectedRevisions:{[one]:3}});
    const erased=await repo.mutate('delete',{id:two,expectedRevisions:{[one]:4,[two]:2}});
    assert(erased.deleted[0]===two&&erased.records[0].relations.same_song.length===0,'retire');
    const args={p_token:uid().replaceAll('-','').repeat(2),p_latest_key:'mindex.worshipRecoverySnapshot.latest.v1.'+id,
      p_latest_id:uid(),p_latest_value:JSON.stringify({serviceId:id}),p_latest_revision:'0',
      p_pending_key:'mindex.atomic.pending.v2:'+id,p_pending_id:uid(),p_pending_value:JSON.stringify({request:{serviceId:id}}),p_pending_revision:'0',
      p_history_id:null,p_history_value:null,p_history_revision:'receipt-v1'};
    const pair=await call('mindex_worship_snapshot_prepare_v1',args);
    assert(pair.latest.sha256.length===64&&pair.prepare.revision==='1','compact');
    assert((await call('mindex_worship_snapshot_prepare_v1',args)).latest.sha256===pair.latest.sha256,'replay');
    const bad={...args,p_latest_revision:'1',p_latest_id:uid(),p_pending_id:uid()};
    assert((await rpc('mindex_worship_snapshot_prepare_v1',bad)).error,'stale pair');
    const statePage=()=>call('mindex_state_read_page_v1',{p_token:args.p_token,p_scope:'device',p_after:null});
    assert((await statePage()).rows.every(r=>r.revision==='1'),'pair rollback');
    const history=await call('mindex_worship_prepare_v1',{...args,p_pending_id:uid(),p_pending_revision:'1',p_pending_value:null,p_history_id:uid(),p_history_revision:'0',p_history_value:'[]'});
    assert(history.prepare.revision==='2'&&history.history.revision==='1','retire pending');
    const remove=uid();
    await client.create({service:{...service,id:remove},rows:{sections:[],elements:[]},document});
    assert(await client.remove(remove),'remove');
    assert((await call('get_worship_service_if_changed_v1',{sid:remove,known_revision:'1'})).status==='missing','missing');
    {
     const search=await c.from('mindex_bible_verses').select('verse,text',{count:'estimated'}).eq('is_active',true).eq('translation_id','testsearch').ilike('text','%FIXTURE%').order('book_code').order('chapter').order('verse').range(1,1);
     assert(search.count===2&&search.data[0].verse===17,'verse text search');
     const result=await fetchBibleTextSearchRowsViaRpc('FIXTURE','testsearch',123);
     assert(result.count===2&&result.page===0&&result.rows.length===2&&result.rows[1].verse===17,'search RPC page clamp');
     const archive=c.from('mindex_worship_import_sources');
     const sources=await archive.select('id,leader:raw_payload->service->>leader').not('service_date','is',null).order('service_date',{ascending:false}).range(0,10);
     assert(sources.data.some(r=>r.id==='source-test'&&r.leader),'archive');
     const items=await c.from('mindex_worship_import_candidates').select('id').in('import_source_id',['source-test']).eq('candidate_level','element').range(0,10);
     assert(items.data[0].id==='item-test','archive items');
     const src=await archive.select('id,raw_payload,updated_at').eq('id','source-test').single();
     const updated=await archive.update({raw_payload:{service:{leader:uid()}}}).eq('id','source-test').eq('updated_at',src.data.updated_at).select('id').maybeSingle();
     assert(updated.data?.id==='source-test','archive update');
     const context=()=>call('get_department_assignee_context_v1',{calendar_id:'cal-test',field_name:'children_prayer'});
     const current=await context();
     const req={requestId:uid(),calendarId:'cal-test',field:'children_prayer',expected:current.calendar.children_prayer,value:uid(),requests:[]};
     assert((await call('save_calendar_assignee_v1',{req})).calendar.children_prayer===req.value,'calendar write');
     assert((await call('save_calendar_assignee_v1',{req})).replayed&&(await context()).calendar.children_prayer===req.value,'calendar replay');
    }
    return 'PASS mutations, compact recovery, rollback, delete, handoff, linked bulletin delta, presenter delta, worship 300, draft conflict, template, shared month, praise replay, scripture'
   }"""))
   assert errors==[(400,'mutate_single_praise_v1'),(400,'mindex_worship_snapshot_prepare_v1')],errors
   browser.close()
finally:
 if server:
  server.terminate()
  server.wait(timeout=10)
