// Keep the no-gathering record for old clients and deep links. Hide it only
// while its actual Christmas service is available in the same service list.
function isChristmasReplacementMarker(row, services) {
  if ((row.date || row.service_date) !== '2026-12-25' || !['fri','friday'].includes(row.type_id || row.service_type_id)) return false;
  const ref = row._worshipSourceRef || row.source_ref || row;
  const id = ref.replacement_service_id;
  return !!id && ref.no_gathering === true && services.some(target =>
    target.id === id && (target.date || target.service_date) === '2026-12-25'
    && (target.type_id || target.service_type_id) === 'special');
}

(function(root) {
  const publicSlots = [['sunday-second','주일예배 [2부]'],['sunday-main','주일예배 [3부]'],['sunday-afternoon','주일오후예배'],['wednesday','수요예배'],['friday','금요기도회']];
  const departmentSlots = [['nursery','유치부 예배'],['children','어린이부 예배'],['youth','청소년부 예배'],['young-adult','청년부 예배']];
  const slots = [...publicSlots,...departmentSlots];
  const type = id => ({sun_3rd:'sunday-main',sun_1st:'sunday-first',sun_2nd:'sunday-second',young_adult:'young-adult',wed:'wednesday',fri:'friday',monthly:'friday',kindergarten:'nursery',preschool:'nursery','유치부':'nursery','유치부 예배':'nursery'})[id] || id;
  const date = text => {
    const value = /^\d{4}-\d{2}-\d{2}$/.test(text || '') ? new Date(text+'T00:00:00Z') : new Date(NaN);
    return !Number.isNaN(+value) && value.toISOString().slice(0,10) === text ? value : new Date(NaN);
  };
  const add = (text, days) => { const d=date(text); d.setUTCDate(d.getUTCDate()+days); return d.toISOString().slice(0,10); };
  const week = text => {const d=date(text);return Number.isNaN(+d)?'':add(text,-d.getUTCDay());};
  const aliases = s => [s.source_name,s.title,s.service_alias,...(Array.isArray(s.aliases)?s.aliases:[s.aliases])].filter(Boolean).join(' ');
  const absent = s => s && (s.no_gathering === true || s.no_gathering === 'true' || s.source_ref?.no_gathering === true || s.source_ref?.no_gathering === 'true' || /집회\s*없음/.test(aliases(s)));
  function info(text) {
    const key=week(text);if(!key)return {key:'',title:'날짜 없음',range:''};
    const start=date(key),end=date(add(key,6)),middle=date(add(key,3));
    const label=d=>`${d.getUTCMonth()+1}월 ${d.getUTCDate()}일`;
    const range=start.getUTCFullYear()!==end.getUTCFullYear()
      ? `${start.getUTCFullYear()}년 ${label(start)}–${end.getUTCFullYear()}년 ${label(end)}`
      : start.getUTCMonth()===end.getUTCMonth() ? `${start.getUTCMonth()+1}월 ${start.getUTCDate()}–${end.getUTCDate()}일` : `${label(start)}–${label(end)}`;
    return {key,title:`${middle.getUTCMonth()+1}월 ${Math.ceil(middle.getUTCDate()/7)}주`,range};
  }
  function layout(entries=[]) {
    const known=new Set(slots.map(([id])=>id));
    const position=e=>e.replacementSlot||type(e.source.service_type_id);
    const row=definitions=>definitions.map(([id,name])=>({id,name,entries:entries.filter(e=>position(e)===id)}));
    const special=entries.filter(e=>!known.has(position(e))).slice().sort((a,b)=>String(a.source.service_date||'').localeCompare(String(b.source.service_date||'')));
    return {public:row(publicSlots),departments:row(departmentSlots),special};
  }
  function build(entries = [], services = []) {
    // Index once per build. Keep input order within each week, including across years.
    const weeks=new Map();
    function addRow(day,kind,row) {
      const key=week(day);
      if(!key)return;
      if(!weeks.has(key))weeks.set(key,{actual:[],scheduled:[]});
      weeks.get(key)[kind].push(row);
    }
    // Project replacement cards into weekly slots without changing their service identity.
    const hidden=new Set(), placements=new Map();
    const specials=services.filter(s=>s.id&&s.service_type_id==='special'&&!absent(s));
    const byId=new Map(specials.map(s=>[s.id,s]));
    for(const marker of services){
      const slot=type(marker.service_type_id);
      if(!marker.id||!slots.some(([id])=>id===slot)||!absent(marker))continue;
      const ref=marker.source_ref||marker._worshipSourceRef||marker;
      const id=ref.replacement_service_id||marker.replacement_service_id;
      let target=byId.get(id);
      if(!id){
        const name=String(marker.service_alias||'').match(/^(.+?)\s*대체\s*$/)?.[1].trim();
        const matches=name?specials.filter(s=>s.service_date===marker.service_date&&[s.service_alias,s.title].includes(name)):[];
        if(matches.length===1)target=matches[0];
      }
      if(!target||target.service_date!==marker.service_date)continue;
      hidden.add(marker.id);
      if(!placements.has(target.id))placements.set(target.id,slot);
    }
    for(const entry of entries)if(!hidden.size || !hidden.has(entry.source.service_id || String(entry.source.id || '').replace(/^worship:/,'')))addRow(entry.source.service_date,'actual',entry);
    for(const service of services)if(!hidden.has(service.id)&&type(service.service_type_id)!=='sunday-first')addRow(service.service_date,'scheduled',service);
    const groups=[];
    for(const key of [...weeks.keys()].sort().reverse()) {
      const {actual,scheduled}=weeks.get(key);
      const main=actual.find(e=>type(e.source.service_type_id)==='sunday-main')?.source || scheduled.find(s=>type(s.service_type_id)==='sunday-main');
      const allGeneration=main && /온세대/.test(aliases(main));
      const cells=actual.map(e=>{
        const id=type(e.source.service_type_id),name=e.source.service_type_id==='monthly'?'월삭예배':slots.find(row=>row[0]===id)?.[1];
        if(e.candidates.length)return {...e,slotName:name};
        const saved=scheduled.find(s=>s.id===(e.source.service_id||e.source.id)) || scheduled.find(s=>s.service_date===e.source.service_date&&type(s.service_type_id)===id);
        const noGathering=absent(e.source)||absent(saved);
        return {...e,...(saved?.replacement_service_id ? {source:{...e.source,replacement_service_id:saved.replacement_service_id}} : {}),slotName:name,weeklyStatus:e.source.weekly_status||(noGathering?'집회 없음':'콘티 미등록'),weeklyReason:e.source.weekly_reason||(noGathering?(saved?.service_alias||saved?.title||''):'찬양 목록이 비어 있습니다.')};
      });
      for(const saved of scheduled) {
        if(saved.id&&actual.some(e=>e.source.service_id===saved.id||e.source.id===saved.id||e.source.id==='worship:'+saved.id))continue;
        if(actual.some(e=>!e.source.service_id&&e.source.service_date===saved.service_date&&type(e.source.service_type_id)===type(saved.service_type_id)))continue;
        const id=type(saved.service_type_id),merged=allGeneration&&['children','youth'].includes(id),noGathering=absent(saved);
        cells.push({source:{...saved,service_id:saved.id,aliases:saved.service_alias||''},candidates:[],missing:true,slotName:saved.service_type_id==='monthly'?'월삭예배':slots.find(row=>row[0]===id)?.[1],weeklyStatus:merged||noGathering?'집회 없음':'콘티 미등록',weeklyReason:merged?'온세대 찬양예배':noGathering?(saved.service_alias||saved.title||''):'찬양 목록이 비어 있습니다.'});
      }
      for(const cell of cells){
        const source=cell.source;
        const slot=placements.get(source.service_id||String(source.id||'').replace(/^worship:/,''));
        if(slot&&source.service_type_id==='special'){
          cell.replacementSlot=slot;
          cell.slotName=source.service_alias||source.aliases||source.title||'특별예배';
        }
      }
      if(cells.length)groups.push({...info(key),entries:cells});
    }
    return groups;
  }
  root.MindexWorshipWeek={build,info,layout};
})(typeof window==='undefined'?globalThis:window);

// App navigation labels; stored titles and output/print naming remain independent.
function serviceNavigationDetails(service = {}, names) {
  const typeId = worshipAppServiceTypeId(service.type_id || service.service_type_id || "");
  const base = typeof plannedServiceName === "function" ? plannedServiceName(service, names) : serviceTypeDisplayName(typeId, names);
  const source = service._worshipSourceRef || service.source_ref || {};
  const raw = normalizeServiceDisplayName(serviceAlias(service));
  const reason = String(source.no_gathering_reason || service.no_gathering_reason || service.weekly_reason || "").trim();
  const absent = source.no_gathering === true || source.no_gathering === "true" || service.no_gathering === true || /집회\s*없음/.test(raw);
  let alias = raw.replace(/\s*·\s*정규 집회 없음\s*$/, "").replace(/\s+대체\s*$/, "").trim();
  if (!alias && absent && /(?:으로|로) 대체$/.test(reason)) alias = reason.replace(/(?:으로|로) 대체$/, "").trim();
  const replacement = absent && Boolean(alias) && alias !== base && !/집회\s*없음/.test(alias);
  if (replacement) {
    const department = base.replace(/\s*예배$/, "");
    if (/부$/.test(department) && alias.startsWith(department + " ")) alias = alias.slice(department.length + 1);
  }
  const name = alias || base;
  return {base, name, context:replacement ? `${base} 대체` : name !== base ? base : "", replacement, absent};
}
function serviceNavigationName(service = {}) { return serviceNavigationDetails(service).name; }
// Every upcoming surface uses the service type first, followed by its alias.
function serviceUpcomingNavigationDetails(service = {}, names) {
  const {base, name, absent} = serviceNavigationDetails(service, names);
  if (absent && (service.date || service.service_date) === '2027-01-01'
      && ['monthly','friday'].includes(worshipAppServiceTypeId(service.type_id || service.service_type_id))) {
    return {title:"신정 · 집회 없음", alias:""};
  }
  if (service.date === '2026-12-25' && service.type_id === 'special' && name === '성탄예배') {
    return {title:name, alias:""};
  }
  return {title:base, alias:compactSearchValue(base) !== compactSearchValue(name) ? name : ""};
}
function serviceNavigationTypeName(typeId) { return serviceNavigationName({ type_id: typeId }); }
function worshipSetlistNavigationService(source = {}) {
  const aliases = Array.isArray(source.aliases) ? source.aliases : [source.aliases || source.service_alias || ""];
  return {...source, type_id:worshipAppServiceTypeId(source.service_type_id),
    alias:[...new Set(aliases.map(value => String(value || "").trim()).filter(Boolean))].join(" · ")};
}
function worshipSetlistNavigationName(source = {}) { return serviceNavigationName(worshipSetlistNavigationService(source)); }

function renderWorshipSetlistWeekLayout(entries) {
  const card=entry=>entry.weeklyStatus ? renderWorshipWeekStatus(entry) : renderWorshipSetlistArchiveEntry(entry);
  if(state.worshipSetlistArchiveView==='service')return `<div class="svc-setlist-entry-list">${entries.map(card).join('')}</div>`;
  const layout=window.MindexWorshipWeek.layout(entries);
  const row=(cells,label)=>`<div class="svc-setlist-week-row" aria-label="${label}">${cells.map(cell=>`<div class="svc-setlist-week-slot" data-setlist-slot="${cell.id}">${cell.entries.length?cell.entries.map(card).join(''):`<div class="svc-setlist-slot-empty"><strong>${escapeHtml(cell.name)}</strong><span>등록된 예배 없음</span></div>`}</div>`).join('')}</div>`;
  return `<div class="svc-setlist-week-layout">${row(layout.public,'공예배')}${row(layout.departments,'부서 예배')}${layout.special.length?`<div class="svc-setlist-week-row" aria-label="기타 예배">${layout.special.map(card).join('')}</div>`:''}</div>`;
}

function serviceNavigationTargetId(service = {}, rows = state.services) {
  const explicit = worshipReplacementServiceId(service);
  if (explicit) return explicit;
  if (!serviceIsNoGathering(service)) return service.id || '';
  const name = String(service.alias || service.service_alias || '').split('대체')[0].trim();
  if (!name || !String(service.alias || service.service_alias || '').includes('대체')) return service.id || '';
  const day = service.date || service.service_date || '';
  const targets = rows.filter(candidate => candidate.id !== service.id && !serviceIsNoGathering(candidate)
    && [candidate.alias, candidate.service_alias, candidate.title].some(value => String(value || '').trim() === name)
    && worshipServiceOverlapsDates(candidate, day, day));
  targets.sort((a, b) => serviceStartSortMinutes(a) - serviceStartSortMinutes(b) || String(a.id).localeCompare(String(b.id)));
  return targets[0]?.id || service.id || '';
}
function resolveServiceNavigationId(id) {
  return serviceNavigationTargetId(state.services.find(service => service.id === id) || {id});
}

// Explicit duplicate navigation markers never delete records or rewrite history.
function serviceUpcomingDisplayServices(services, sourceServices = state.services) {
  let all;
  return services.filter(service => {
    const source = service._worshipSourceRef || service.source_ref || {};
    if (isChristmasReplacementMarker(service, sourceServices)) return false;
    if (!source.navigation_duplicate_of) return true;
    all ??= new Map(sourceServices.map(row => [row.id, row]));
    const target = all.get(source.navigation_duplicate_of);
    if (!target || target.id === service.id || target.date !== service.date) return true;
    const types = [service.type_id, target.type_id].map(worshipAppServiceTypeId).sort().join(':');
    if (types !== 'friday:monthly' || !String(service.alias || '').trim() || compactSearchValue(service.alias) !== compactSearchValue(target.alias)) return true;
    const range = row => worshipServiceTimeRange(row, SERVICE_TIME_WINDOWS[worshipAppServiceTypeId(row.type_id)]);
    return JSON.stringify(range(service)) !== JSON.stringify(range(target));
  });
}

function manualWorshipServiceType(typeId, date, alias) {
  const target = autoFridayServiceTarget(date);
  return worshipAppServiceTypeId(typeId) === "friday" && target?.typeId === "monthly"
    && compactSearchValue(alias || "") === compactSearchValue(target.alias)
    ? target.typeId : typeId;
}

function manualWorshipServiceCreation(form) {
  const date = String(form.date || "").trim();
  const typeId = manualWorshipServiceType(form.type_id || state.selectedServiceTypeId, date, form.alias);
  if (!typeId || !date) return {error: "예배 날짜를 입력해 주세요."};
  if (worshipAppServiceTypeId(typeId) === "monthly" && state.services.some(service =>
    service.date === date && worshipAppServiceTypeId(service.type_id) === "monthly")) {
    return {error: "이 날짜에 월삭예배가 이미 있습니다."};
  }
  return {typeId, date};
}

function worshipServiceMatchesAutoTarget(service, target) {
  const actual = worshipAppServiceTypeId(service.type_id), wanted = worshipAppServiceTypeId(target.typeId);
  if (String(service.date || '').trim() !== String(target.date || '').trim()) return false;
  if (actual === wanted && wanted === 'special' && target.alias) {
    return compactSearchValue(service.alias || service.title) === compactSearchValue(target.alias);
  }
  if (actual === wanted) return true;
  if (wanted !== 'monthly' || actual !== 'friday' || !target.alias
    || compactSearchValue(service.alias) !== compactSearchValue(target.alias)) return false;
  const range = worshipServiceTimeRange(service, SERVICE_TIME_WINDOWS.friday);
  return range?.start === SERVICE_TIME_WINDOWS.monthly.start && range?.end === SERVICE_TIME_WINDOWS.monthly.end;
}

function worshipSetlistStatusReason(entry) {
  return entry.weeklyStatus === '콘티 미등록' && entry.weeklyReason === '찬양 목록이 아직 등록되지 않았습니다'
    ? '찬양 목록이 비어 있습니다.' : entry.weeklyReason;
}
