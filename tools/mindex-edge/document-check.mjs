export function checkDocument(a,doc){
 const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
 const fail=msg=>{throw Response.json({message:msg,code:'P0001'},{status:400})};
 if(!object(doc)||typeof doc.sourceText!=='string')fail('INVALID_DOCUMENT');
 const sid=a.service.id;
 if('serviceId' in doc&&doc.serviceId!==sid)fail('DOCUMENT_SERVICE_MISMATCH');
 if('serviceDate' in doc&&doc.serviceDate!==a.service.service_date)fail('DOCUMENT_DATE_MISMATCH');
 const sections=new Set(a.sections.map(s=>s.id)),elements=new Map(a.elements.map(e=>[e.id,e]));
 for(const list of ['sourceRecords','slides','exceptions']){
  if(!(list in doc))continue;
  if(!Array.isArray(doc[list]))fail('INVALID_DOCUMENT_LIST');
  const seen=new Set();
  for(const entry of doc[list]){
   if(!object(entry))fail('INVALID_DOCUMENT_ENTRY');
   const t=list==='exceptions'?('target' in entry?entry.target:{}):entry;
   if(!object(t))fail('INVALID_DOCUMENT_TARGET');
   const ready=list==='slides'&&!t.elementId&&t.sectionId===sid+':ready'&&
    ((t.id===sid+':ready'&&t.type==='ready')||(t.id===sid+':ready:after-blank'&&t.type==='blank'&&t.autoTrailingBlank===true));
   if(!ready&&t.sectionId&&!sections.has(t.sectionId))fail('DOCUMENT_SECTION_OWNERSHIP');
   if(t.elementId){
    const e=elements.get(t.elementId);
    if(!e)fail('DOCUMENT_ELEMENT_OWNERSHIP');
    if(t.sectionId&&t.sectionId!==e.section_id)fail('DOCUMENT_PARENT_MISMATCH');
    const slot=e.source_ref?.slotKey??e.source_ref?.slot_key??e.config?.slotKey??e.config?.slot_key;
    if(t.slotKey&&slot&&t.slotKey!==slot)fail('DOCUMENT_SLOT_MISMATCH');
    if(list==='sourceRecords'){
     if(seen.has(t.elementId))fail('DUPLICATE_DOCUMENT_RECORD');
     seen.add(t.elementId);
     const link='linkedSource' in t?t.linkedSource:{};
     if(!object(link))fail('INVALID_DOCUMENT_LINK');
     if('songId' in link&&link.songId!==e.song_id)fail('DOCUMENT_SONG_MISMATCH');
     if('songVersionId' in link&&link.songVersionId!==e.song_version_id)fail('DOCUMENT_VERSION_MISMATCH');
    }
   }
   if(list==='slides'){
    if(typeof t.id!=='string'||!t.id)fail('INVALID_DOCUMENT_SLIDE_ID');
    if(seen.has(t.id))fail('DUPLICATE_DOCUMENT_SLIDE');
    seen.add(t.id);
   }
  }
 }
}
