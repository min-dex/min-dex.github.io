function majorChurchFeastsForYear(year) {
  const easter = easterDate(year);
  return [
    generatedChurchFeast(year, 1, 6, "주현절"),
    generatedRelativeFeast(easter, -46, "재의 수요일"),
    generatedRelativeFeast(easter, -3, "성목요일"),
    generatedRelativeFeast(easter, -2, "성금요일"),
    generatedRelativeFeast(easter, -1, "성토요일"),
    generatedRelativeFeast(easter, 0, "부활주일"),
    generatedRelativeFeast(easter, 39, "주님의 승천일"),
    generatedChurchFeast(year, 12, 25, "성탄절"),
    generatedChurchFeast(year, 12, 31, "송구영신예배"),
  ];
}

function generatedChurchFeast(year, month, day, label) {
  return {
    id: `generated-feast:${year}:${month}:${day}:${label}`,
    date: new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0,10),
    liturgical: label,
    note: "",
    church_schedule: "",
    preacher: "",
    nursery_prayer: "",
    children_prayer: "",
    youth_prayer: "",
    youth_offering_prayer: "",
    young_adult_prayer: "",
    liturgical_color: "",
    first_reading: "",
    psalm: "",
    second_reading: "",
    gospel: "",
    _generatedFeast: true,
  };
}

function generatedRelativeFeast(baseDate, offsetDays, label) {
  const date = new Date(baseDate);
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return generatedChurchFeast(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), label);
}

function easterDate(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

  const archiveIssues={"2025-01-05":"1","2025-01-12":"2","2025-01-26":"3","2025-02-02":"4","2025-02-09":"5","2025-02-16":"6","2025-02-23":"7","2025-03-09":"8","2025-03-16":"9","2025-03-23":"10","2025-03-30":"11","2025-04-13":"12","2025-04-20":"13","2025-04-27":"14","2025-05-04":"15","2025-05-11":"16","2025-05-18":"17","2025-05-25":"18","2025-06-01":"19","2025-06-15":"20","2025-06-22":"21","2025-06-29":"22","2025-07-20":"23","2025-07-27":"24","2025-08-03":"25","2025-08-10":"26","2025-08-17":"27","2025-08-31":"28","2025-09-07":"29","2025-09-14":"30","2025-09-21":"31","2025-09-28":"32","2025-10-12":"33","2025-10-19":"34","2025-10-26":"35","2025-11-02":"36","2025-11-09":"37","2025-11-16":"38","2025-11-30":"39","2025-12-07":"40","2025-12-14":"41","2025-12-21":"42","2026-01-18":"1","2026-01-25":"2","2026-02-08":"3","2026-02-22":"4","2026-03-08":"5","2026-03-22":"6","2026-03-29":"7","2026-04-12":"8","2026-04-19":"9","2026-04-26":"10","2026-05-10":"11","2026-05-17":"12","2026-05-24":"13","2026-05-31":"14","2026-06-07":"15","2026-06-21":"16","2026-06-28":"17","2026-07-05":"18","2026-07-19":"19","2026-07-26":"20","2026-08-02":"21","2026-08-16":"22","2026-08-23":"23","2026-09-06":"24","2026-09-13":"25","2026-09-20":"26"};
  function automaticIssue(date,department,services=[],history=[],rules={}) {
    const year=String(date).slice(0,4);
    const anchors=department==='young-adult'?Object.entries(archiveIssues).map(([date,issue])=>({date,issue})):department==='children'?[{date:'2026-10-04',issue:'29'}]:[];
    for(const [day,issue] of Object.entries(rules.anchors||{})){
      if(validDay(day,year)&&/^[1-9]\d*$/.test(issue))anchors.push({date:day,issue});
    }
    for(const row of history){const issue=String(row.content?.fields?.issue||'').trim();if(/^[1-9]\d*$/.test(issue))anchors.push({date:row.date,issue});}
    const dates=[...new Set([...services.filter(row=>!row.noGathering).map(row=>row.date),date])].filter(d=>d?.slice(0,4)===year).sort();
    const eligible=anchors.filter(row=>row.date?.slice(0,4)===year).sort((a,b)=>a.date.localeCompare(b.date));
    const anchor=eligible.filter(row=>row.date<=date).at(-1)||eligible[0];
    if(!anchor)return String(dates.indexOf(date)+1);
    const delta=date>=anchor.date?dates.filter(d=>d>anchor.date&&d<=date).length:-dates.filter(d=>d>date&&d<=anchor.date).length;
    return String(Math.max(1,Number(anchor.issue)+delta));
  }

function validDay(day,year){
  return typeof day==='string' && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    day.startsWith(year+'-') && Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().slice(0,10)===day;
}
export function adventPlan(years,policy={}){
  return Object.fromEntries(years.map(year=>{
    const day=new Date(Date.UTC(year,10,27));
    day.setUTCDate(27+(7-day.getUTCDay())%7);
    const date=policy[year]?.advent??day.toISOString().slice(0,10);
    if(!validDay(date,year)||new Date(date).getUTCDay()!==0)throw Error('INVALID_ADVENT');
    return [year,date];
  }));
}
export function calendarPlan(years,policy={}){
  if(!Array.isArray(years)||years.length>100||years.some(y=>!Number.isInteger(y)||y<1000||y>9999))throw Error('INVALID_YEARS');
  return Object.fromEntries([...new Set(years)].map(year=>{
    const rules=policy[year]||{};
    const rows=majorChurchFeastsForYear(year).filter(row=>!rules.exclude?.includes(row.date));
    for(const {date,label} of rules.events||[]){
      if(!validDay(date,year)||typeof label!=='string'||!label.trim())throw Error('INVALID_EVENT');
      const [,month,day]=date.split('-').map(Number);
      rows.push(generatedChurchFeast(year,month,day,label));
    }
    return [year,rows];
  }));
}
export function bulletinDefaults(service,rows,history,policy={},month=service.service_date.slice(0,7)){
  const date=service.service_date,department=service.service_type_id.replaceAll('_','-');
  const rules=policy[date.slice(0,4)]?.bulletins?.[department]||{};
  const services=rows.filter(r=>r.service_type_id.replaceAll('_','-')===department).map(r=>{
    const ref=r.source_ref||{};
    const label=[ref.friday_template,r.service_alias,r.title].join('').replace(/\s/g,'');
    return {date:r.service_date,noGathering:!!ref.no_gathering||label.includes('집회없음')};
  });
  const legacy=department==='young-adult'&&date>='2026-07-05'&&date<'2026-09-06'?'26-A3.png':null;
  const background=rules.backgrounds?.[date]??legacy;
  if(background&&!/^[a-zA-Z0-9_-]+\.(png|webp|jpg)$/.test(background))throw Error('INVALID_BACKGROUND');
  const common={},overrides={};
  const fields=['brand','church','notices','staff','motto','verse','website','address','meeting','welcome'];
  for(const key of fields)if(typeof rules.profile?.[key]==='string')common[key]=rules.profile[key];
  let events;
  for(const row of history.filter(r=>r.date<=date).sort((a,b)=>a.date.localeCompare(b.date)||String(a.id||'').localeCompare(String(b.id||'')))){
    const content=row.content||{},shared=content.reuse?.common||content.fields;
    for(const key of fields)if(typeof shared?.[key]==='string')overrides[key]=shared[key];
    const legacyMonth=content.eventsMonth||row.date.slice(0,7);
    const value=content.reuse?.months?.[month]??(!content.reuse&&legacyMonth===month?content.fields?.eventsText:undefined);
    if(typeof value==='string')events=value;
  }
  const layout=policy[date.slice(0,4)]?.features?.layouts===false?null:
    rules.layouts?.find(l=>l.from<=date&&date<=l.until);
  return {...(layout?{layout}:{}),issue:automaticIssue(date,department,services,history,rules),background,common,overrides,month,...(events!==undefined?{events}:{})};

}

const HANGUL_INITIALS = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
export function getSearchCandidate(value) {
  const normalized = normalizeSearchValue(value);
  return {
    normalized,
    compact: compactSearchValue(normalized),
    initials: getHangulInitials(normalized),
  };
}

function normalizeSearchValue(value) {
  return String(value || "")
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function compactSearchValue(value) {
  // Common template labels already consist of normalized Hangul, lowercase
  // ASCII and digits. Preserve the Unicode path for every other input.
  if (typeof value === "string" && /^[가-힣a-z0-9 ]*$/.test(value)) return value.replaceAll(" ", "");
  return Array.from(normalizeSearchValue(value))
    .filter(isSearchCharacter)
    .join("");
}

function getHangulInitials(value) {
  return Array.from(normalizeSearchValue(value))
    .map((char) => {
      const code = char.charCodeAt(0);
      if (code >= 0xac00 && code <= 0xd7a3) return HANGUL_INITIALS[Math.floor((code - 0xac00) / 588)];
      if (code >= 0x1100 && code <= 0x1112) return HANGUL_INITIALS[code - 0x1100];
      if (isAsciiAlphaNumeric(code) || isHangulConsonant(code)) return char;
      return "";
    })
    .join("");
}

function isSearchCharacter(char) {
  const code = char.charCodeAt(0);
  return (
    isAsciiAlphaNumeric(code) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0x1100 && code <= 0x1112) ||
    (code >= 0x3131 && code <= 0x318e) ||
    (code >= 0x4e00 && code <= 0x9fff)
  );
}

function isAsciiAlphaNumeric(code) {
  return (code >= 48 && code <= 57) || (code >= 97 && code <= 122);
}

function isHangulConsonant(code) {
  return code >= 0x3131 && code <= 0x314e;
}
