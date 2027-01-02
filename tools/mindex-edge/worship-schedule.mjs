import {rules} from './.cache/worship-engine.mjs';

// D1 stores the same sparse creation rows as the editor. Projection, media
// playback and rendering stay with the editor. Each run owns all mutable state.
export function createSchedule({types,annualPlans={},calendar,services,readPrevious,now}) {
  const state={annualPlans,serviceTypes:[],services:[],serviceItems:{},songs:[],calendarData:calendar,
    calendarLoaded:true,serviceAliasSupported:true,worshipSections:[],worshipElements:[],bibleTranslations:[],scriptureBooks:[]};
  const unavailable=()=>{throw Error('EDITOR_REQUIRED')};
  const domain=rules({
    state,window:{crypto:globalThis.crypto},
    getServiceItems:unavailable,getServiceOutputItems:unavailable,
    selectedServiceForEditor:()=>null,selectedPresenterBibleTranslation:()=>null,
    getSelectedSong:()=>null,findServicePraiseSong:()=>null,
    async ensureWorshipServiceRowsLoadedForPersistence(id) {
      const prior=await readPrevious(id);
      if(prior?.service?.id!==id)throw Error('PREVIOUS_SERVICE_MISSING');
      state.worshipSections=prior.sections;
      state.worshipElements=prior.elements;
    }
  });
  state.serviceTypes=types.map(domain.normalizeWorshipServiceType);
  state.services=services.map(domain.normalizeWorshipService);
  const ids=new Set(state.serviceTypes.map(t=>t.id));
  if(!types.length||ids.size!==types.length)throw Error('INVALID_TYPES');
  for(const t of state.serviceTypes){
    const plans=t._worshipConfig.worshipPlansV1;
    if(plans!==undefined&&!domain.parseWorshipPlans(plans).length)throw Error('INVALID_PLANS');
  }
  // Convert the instant once to Seoul wall-clock fields, irrespective of host TZ.
  const kst=new Date(now+9*3600000);
  if(!Number.isFinite(kst.getTime()))throw Error('INVALID_CLOCK');
  const local=new Date(kst.getUTCFullYear(),kst.getUTCMonth(),kst.getUTCDate(),kst.getUTCHours(),kst.getUTCMinutes());
  const targets=domain.autoUpcomingPublicServiceTargets(local);
  const missing=targets.filter(target=>!domain.worshipServiceExistsForTarget(target));
  async function build(target,id) {
    if(!missing.includes(target)||!ids.has(target.typeId))throw Error('UNKNOWN_TARGET');
    if(new Date(target.date+'T00:00:00Z').getUTCDay()===0&&!calendar.some(row=>row.date===target.date))
      throw Error('SUNDAY_CALENDAR_MISSING');
    const service=domain.autoWorshipServicePayload(target);
    if(id)service.id=id;
    service.source_ref.scheduler_version=1;
    const normalized=domain.normalizeWorshipService(service);
    const rows=domain.worshipCreationRowsForDb(await domain.calendarAssigneeRowsForNewService(normalized));
    const items=domain.groupWorshipElements(rows.sections,rows.elements)[service.id]||[];
    const document=domain.buildServiceDocumentSnapshot(normalized,items);
    return {service,rows,document};
  }
  const isDepartment=target=>domain.SERVICE_CATEGORIES.ministry.includes(target.typeId);
  const includeEarlier=rows=>state.services.push(...rows.map(domain.normalizeWorshipService));
  const hasPriorSince=boundary=>missing.filter(isDepartment).every(target=>{
    const prior=domain.previousDepartmentServiceForNewService({type_id:target.typeId,date:target.date});
    // Fetch the whole boundary day so creation-time ties remain deterministic.
    return prior?.date>boundary;
  });
  return {targets,missing,build,isDepartment,includeEarlier,hasPriorSince};
}
