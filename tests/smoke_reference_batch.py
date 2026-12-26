from smoke_app import launch_chromium, start_local_app_server, sync_playwright


def main():
    server, url = start_local_app_server()
    try:
        with sync_playwright() as p:
            for engine in ('chrome', 'webkit'):
                browser = launch_chromium(p) if engine == 'chrome' else p.webkit.launch()
                page = browser.new_page()
                page.route('**/*supabase*/**', lambda r: r.abort())
                page.goto(url, wait_until='domcontentloaded')
                page.wait_for_function("typeof presenterReferenceMediaBatchServices !== 'undefined'")
                print(engine, page.evaluate('''async () => {
                  const check=(v,m)=>{if(!v)throw Error(m)};
                  const id='batch-fixture';
                  const service={id,type_id:'fixture'};
                  state.services=[service];state.selectedServiceId=id;
                  const base=normalizeServiceItem({id:'base',service_id:id,label:'광고',_worshipSectionKey:'announcements',memo:''},0);
                  const reset=()=>{state.serviceItems[id]=[{...base}];state.dirty.service=false;};
                  refreshPresenterForService=()=>{};renderCurrentServiceModuleDetail=()=>{};
                  renderServiceList=()=>{};updateSaveState=()=>{};
                  markServiceStructureDirty=()=>{};markServiceElementDirty=()=>{};
                  saveServiceItemMutation=async()=>true;
                  { const sermon={...base,id:'sermon',label:'설교',_worshipSectionKey:'sermon',_worshipSectionId:'section'};
                  const citation={...sermon,id:'cite',label:'인용 구절',_worshipSlotKey:'sermon.citation'};
                  state.serviceItems[id]=[sermon,citation];
                  const add=()=>addPresenterReferenceMedia(id,'sermon',{focus:false,render:false});
                  const first=add(),second=add();
                  check(first.label==='자료 화면' && serviceElementSourceRefForSave({},first,parseServiceItemMemo(first.memo)).label==='참고 화면','compatible label');
                  const expected=['sermon',first.id,second.id,'cite'].join();
                  check(getServiceItems(id).map(i=>i.id).join()===expected,'media before citations');
                  state.serviceItems[id]=[sermon,citation,first,second];
                  const reopened=getServiceItems(id);
                  check(reopened.map(i=>i.id).join()===expected,'existing media order');
                  const edited=presenterPreparationCitationItems(service,reopened,['요 1:1']);
                  check(edited.items.map(i=>i.id).join()===expected,'citation edit order');
                  const sunday={id:crypto.randomUUID(),type_id:'sunday-main',date:'2026-12-27'};
                  state.services.push(sunday); state.serviceItems[sunday.id]=[];
                  getServiceItems(sunday.id);
                  const ids=[];
                  for(let n=0;n<3;n++){
                    ids.push(addPresenterReferenceMedia(sunday.id,'sermon',{focus:false,render:false}).id);
                    const section=getServiceItems(sunday.id).filter(i=>i._worshipSectionKey==='sermon');
                    check(section.filter(i=>i.label==='자료 화면').map(i=>i.id).join()===ids.join(),'Sunday media lost or reordered');
                    check(section.at(-1).label==='인용 구절','Sunday citation before media');
                  }
                  state.services=[service]; }
                  reset();
                  const messages=[];showToast=m=>messages.push(m);
                  let fail='', gate=null;
                  const sent=[], removed=[], stored=new Set();
                  let noUrl=false;
                  state.client={storage:{from:()=>({upload:async(path,file)=>{
                    sent.push(file);
                    if(gate)await gate;
                    if(file.name===fail){getServiceItems(id)[0].raw_title='동시 수정';return {error:new Error('fixture failure')};}
                    stored.add(path);return {};
                  },getPublicUrl:path=>({data:{publicUrl:noUrl?'':'https://example.test/'+path}}),remove:async(paths)=>{removed.push(...paths);paths.forEach(path=>stored.delete(path));return {};}})}};
                  const files=[new File(['original PNG bytes'],'one.png',{type:'image/png'}),
                    new File(['original video bytes'],'two.mp4',{type:'video/mp4'}),
                    new File(['original JPEG bytes'],'three.jpg',{type:'image/jpeg'})];
                  const input=fs=>({files:fs,dataset:{serviceId:id,presenterReferenceMediaSection:'announcements'},disabled:false,value:'chosen'});
                  {
                    const previous=window.mindexElectron;
                    const big=new File([new Uint8Array(20*1024*1024)],'big.mp4',{type:'video/mp4'});
                    let conversions=0;
                    window.mindexElectron={prepareVideoUpload:async f=>{conversions++;return new Uint8Array([1,2,3])}};
                    check(await preparePresenterUpload(files[1])===files[1]&&conversions===0,'small original');
                    reset();await addAndUploadPresenterReferenceMedia(input([big]));
                    check(conversions===1&&sent[0]?.name===big.name&&sent[0].size===3&&sent[0].type===big.type,'prepared upload');
                    window.mindexElectron.prepareVideoUpload=async()=>{throw Error('encoder failed')};
                    check(await preparePresenterUpload(big)===big,'encoder fallback');
                    window.mindexElectron.prepareVideoUpload=async()=>new Uint8Array(18*1024*1024);
                    check(await preparePresenterUpload(big)===big,'insufficient savings');
                    window.mindexElectron=previous;
                    sent.length=0;
                  }
                  reset();const control=input(files);await addAndUploadPresenterReferenceMedia(control);
                  check(getServiceItems(id).length===2,'one reference item for the selected files');
                  check(parseServiceItemMemo(getServiceItems(id)[1].memo).asset.slides.map(s=>s.name).join(',')==='one.png,two.mp4,three.jpg','slide order');
                  check(sent.every((f,i)=>f===files[i]),'file re-encoded or replaced');
                  check(!control.disabled && !control.value,'input not reset');
                  reset();sent.length=0;fail='two.mp4';await addAndUploadPresenterReferenceMedia(input(files));
                  check(getServiceItems(id).length===2,'failed placeholder retained or success removed');
                  check(getServiceItems(id)[0].raw_title==='동시 수정','concurrent edit lost');
                  check(sent.length===2,'continued after failure');
                  check(!presenterReferenceMediaBatchServices.has(id),'lock leaked');
                  reset();sent.length=0;fail='';await addAndUploadPresenterReferenceMedia(input([files[0],new File(['x'],'bad.txt')]));
                  check(sent.length===0 && getServiceItems(id).length===1,'invalid batch mutated');
                  // A failed response may follow a committed DB write. Keep media and
                  // the draft so the existing save/reconciliation path can retry it.
                  const removedBefore=removed.length;
                  let submittedMemo='';
                  saveServiceItemMutation=async(sid,index)=>{submittedMemo=getServiceItems(sid)[index].memo;throw Error('save response lost')};
                  const failedControl=input([files[0]]);
                  await addAndUploadPresenterReferenceMedia(failedControl);
                  check(getServiceItems(id).length===2,'uncertain save discarded draft');
                  const retained=getServiceItems(id)[1];
                  check(retained.memo===submittedMemo && hasServiceAssetContent(parseServiceItemMemo(retained.memo).asset),'uncertain save lost uploaded asset');
                  check(removed.length===removedBefore,'uncertain save deleted possibly committed file');
                  check(state.dirty.service && !failedControl.disabled && !failedControl.value && !presenterReferenceMediaBatchServices.has(id),'failed save cannot retry');
                  // A URL failure occurs before DB save: clean the uploaded object and
                  // remove only the newly created empty placeholder.
                  reset();noUrl=true;const cleanupBefore=removed.length;
                  let saveCalls=0;saveServiceItemMutation=async()=>{saveCalls++;return true};
                  await addAndUploadPresenterReferenceMedia(input([files[0]]));noUrl=false;
                  check(saveCalls===0 && removed.length===cleanupBefore+1 && getServiceItems(id).length===1,'pre-save failure not cleaned');
                  // A first-file upload failure also removes an empty placeholder.
                  reset();fail='one.png';await addAndUploadPresenterReferenceMedia(input([files[0]]));fail='';
                  check(getServiceItems(id).length===1 && !presenterReferenceMediaBatchServices.has(id),'first upload failure retained placeholder');
                  reset();saveServiceItemMutation=async()=>true;sent.length=0;
                  let resolve;gate=new Promise(r=>resolve=r);const first=addAndUploadPresenterReferenceMedia(input([files[0]]));
                  await Promise.resolve();await addAndUploadPresenterReferenceMedia(input([files[1]]));
                  check(sent.length===1,'duplicate batch allowed');resolve();await first;gate=null;
                  check(!presenterReferenceMediaBatchServices.has(id),'lock retained after success');
                  const html=renderPresenterAssetUpload(getServiceItems(id)[1],1,parseServiceItemMemo(getServiceItems(id)[1].memo),id);
                  check(html.includes('multiple'),'existing reference chooser is single');
                  const imagePreview=renderPresenterReferenceMediaPreview({kind:'image',name:'one.png',url:'https://example.test/one.png'},'image');
                  check(imagePreview.includes('<details') && imagePreview.includes('미리보기') && !imagePreview.includes('<details open'),'image preview is not collapsed');
                  const menu=document.createElement('div');menu.innerHTML=renderPresenterReferenceMediaQuickAdd('announcements',id);
                  check(menu.querySelector('[data-presenter-reference-media-direct-file]')?.multiple,'add chooser is single');
                  reset();sent.length=0;
                  const existing=normalizeServiceItem({id:'existing',service_id:id,label:'참고 화면',_worshipSectionKey:'announcements',
                    memo:serializeServiceItemMemo({elementType:'image',inputMode:'asset',asset:{kind:'image',name:'old.png',url:'https://example.test/old.png'}})},1);
                  const tail={...existing,id:'tail'};
                  state.serviceItems[id]=[{...base},existing,tail];
                  const existingInput=input(files);existingInput.dataset.serviceItemIndex='1';
                  await uploadPresenterReferenceMediaFile(existingInput);
                  check(getServiceItems(id).map(i=>i.id).at(-1)==='tail','files not inserted after current reference');
                  check(parseServiceItemMemo(getServiceItems(id)[1].memo).asset.slides.map(s=>s.name).join(',')==='one.png,two.mp4,three.jpg','existing chooser order');
                  check(getServiceItems(id)[1].id==='existing','existing item replaced rather than reused');
                  const originalMemo=getServiceItems(id)[1].memo;
                  const originalUrl=parseServiceItemMemo(originalMemo).asset.url;
                  const removeCount=removed.length;
                  saveServiceItemMutation=async(sid,index)=>{submittedMemo=getServiceItems(sid)[index].memo;getServiceItems(sid)[0].raw_title='저장 중 수정';throw Error('save response lost')};
                  await uploadPresenterReferenceMediaFile(existingInput);
                  check(getServiceItems(id)[1].memo===submittedMemo && getServiceItems(id).length===3,'existing uncertain save discarded draft');
                  check(getServiceItems(id)[0].raw_title==='저장 중 수정','uncertain save erased concurrent edit');
                  check(removed.length===removeCount && stored.has(originalUrl.replace('https://example.test/','')),'replacement deleted existing file');
                  check(!presenterReferenceMediaBatchServices.has(id) && !existingInput.disabled && !existingInput.value,'replacement lock/input leaked');
                  return 'PASS ordered batch, original File identity, pre-save cleanup, uncertain-save draft/file retention, concurrent edits, validation and lock';
                }'''), flush=True)
                browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    main()
