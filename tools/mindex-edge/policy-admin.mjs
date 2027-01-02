import {createHash,timingSafeEqual} from 'node:crypto';
import {calendarPlan,adventPlan} from './operations.mjs';

const digest=s=>createHash('sha256').update(s).digest();
const check=(ok,field)=>{if(!ok)throw Error(field)};
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const text=(v,n)=>typeof v==='string'&&v.length<=n;
const range=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
function keys(value,names,path){
  check(obj(value)&&Object.keys(value).every(k=>names.includes(k)),path);
}
const profiles='brand church notices staff motto verse website address meeting welcome'.split(' ');
export function validatePolicy(year,r){
  keys(r,['advent','events','exclude','bulletins','special','styles','features','themeWeeks','closing','waitingVideos','manuals'],'연간 설정');
  const day=s=>text(s,10)&&/^\d{4}-\d\d-\d\d$/.test(s)&&s.startsWith(year+'-')&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().startsWith(s);
  check(JSON.stringify(r).length<=48000,'설정 크기');
  if('manuals' in r){
    keys(r.manuals,['operations','mindex','versions'],'매뉴얼');
    const label=v=>text(v,160)&&v.trim();
    const list=(a,test)=>Array.isArray(a)&&a.length>0&&a.length<=120&&a.every(test);
    const lines=a=>list(a,x=>text(x,2000)&&x.trim());
    const pairs=a=>list(a,x=>Array.isArray(x)&&x.length===2&&lines(x));
    for(const [id,sections] of Object.entries(r.manuals)){
      check(list(sections,s=>obj(s)&&label(s.title)&&label(s.category)),'매뉴얼 제목과 분류');
      const titles=new Set();
      for(const s of sections){
        check(!titles.has(s.title),'중복 제목');titles.add(s.title);
        keys(s,['category','title','layout','items','steps','groups','cameras','note','released'],'매뉴얼 항목');
        if('released' in s){
          const d=s.released;
          check(id==='versions'&&text(d,10)&&/^20\d\d-\d\d(-\d\d)?$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().startsWith(d),'배포일 YYYY-MM-DD 또는 YYYY-MM');
        }
        if('note' in s)check(text(s.note,2000),'안내');
        if('items' in s)check(lines(s.items),'본문');
        if(id==='versions')check(/^\d+\.\d+\.0 [^\s]+/.test(s.title)&&!s.layout&&s.items?.length===1&&!/[\r\n]/.test(s.items[0])&&!s.note,'주요 버전과 한 줄 설명');
        if(s.layout==='order')check(list(s.steps,x=>obj(x)&&label(x.title)&&(!('items' in x)||lines(x.items))),'예배 순서');
        else if(s.layout==='flow')check(lines(s.steps),'진행 단계');
        else if(s.layout==='camera')check(list(s.cameras,x=>obj(x)&&label(x.title)&&pairs(x.positions)),'카메라');
        else if(s.layout==='schedule')check(list(s.groups,x=>obj(x)&&label(x.title)&&pairs(x.rows)),'일정 표');
        else check(!s.layout&&lines(s.items),'본문 목록');
      }
    }
  }
  if('events' in r){
    check(Array.isArray(r.events)&&r.events.length<=366,'행사');
    for(const e of r.events){keys(e,['date','label'],'행사');check(day(e.date)&&text(e.label,120)&&e.label.trim(),'행사 날짜와 이름')}
  }
  if('exclude' in r)check(Array.isArray(r.exclude)&&r.exclude.every(day),'절기 제외일');
  calendarPlan([year],{[year]:r});adventPlan([year],{[year]:r});
  if('waitingVideos' in r){
    check(obj(r.waitingVideos),'대기 영상');
    for(const [key,url] of Object.entries(r.waitingVideos)){
      check(day(key)||/^(default|spring|summer|autumn|winter|S[1-6HT])$/.test(key),'대기 영상 날짜 또는 계절');
      check(text(url,2048)&&/^https:\/\/[^\s]+$/i.test(url),'대기 영상 HTTPS 주소');
      const parsed=new URL(url);
      check(!parsed.username&&!parsed.password&&!parsed.hash&&/\.mp4$/i.test(parsed.pathname),'대기 영상 MP4 형식');
    }
  }
  if('closing' in r){
    keys(r.closing,['url'],'폐회 이미지');
    if('url' in r.closing){
      const url=r.closing.url;
      check(text(url,2048)&&/^https:\/\/[^\s]+$/i.test(url),'폐회 이미지 HTTPS 주소');
      const parsed=new URL(url);
      check(!parsed.username&&!parsed.password&&!parsed.hash&&/\.(png|jpe?g|webp)$/i.test(parsed.pathname),'폐회 이미지 형식');
    }
  }
  if('themeWeeks' in r){
    check(obj(r.themeWeeks),'주간 테마');
    for(const [date,code] of Object.entries(r.themeWeeks))check(day(date)&&new Date(date).getUTCDay()===0&&['default','S1','S2','S3','S4','S5','S6','SH','ST'].includes(code),'주일 날짜 또는 테마 코드');
  }
  if('features' in r){
    keys(r.features,['special','styles','layouts','autoCreate'],'기능');
    check(Object.values(r.features).every(v=>typeof v==='boolean'),'기능 값');
  }
  if('special' in r){
    check(Array.isArray(r.special)&&r.special.length<=150,'예배 규칙');
    for(const rule of r.special){
      keys(rule,['date','from','until','weekday','week','contains','all','skip','friday'],'예배 조건');
      for(const k of ['date','from','until'])if(k in rule)check(day(rule[k]),'예배 날짜');
      check(!(rule.from>rule.until),'예배 기간');
      for(const [k,min,max] of [['week',1,5],['weekday',0,6]])if(k in rule)check(Number.isInteger(rule[k])&&range(rule[k],min,max),k);
      if('contains' in rule)check(text(rule.contains,80)&&rule.contains.trim(),'일정 검색어');
      check(rule.date||rule.from||rule.until||rule.contains||rule.week||'weekday' in rule,'예배 적용 조건');
      check('all' in rule||'skip' in rule||'friday' in rule,'예배 처리 방식');
      if('all' in rule)check(typeof rule.all==='boolean','온세대');
      if('friday' in rule)check(['monthly','culture','3355','district-union','skip','regular'].includes(rule.friday),'금요 유형');
      if('skip' in rule)check(Array.isArray(rule.skip)&&rule.skip.length&&rule.skip.every(t=>['children','nursery','youth','young-adult','sunday-main','sunday-first','sunday-second','sunday-afternoon','wednesday','friday','monthly'].includes(t)),'제외 유형');
    }
  }
  if('styles' in r){
    keys(r.styles,['ready','lyrics','scripture','title','song-title','title-assignee','component','liturgical-body','title-content'],'송출 유형');
    for(const [kind,v] of Object.entries(r.styles)){
      const weights=kind==='scripture'?['headerWeight','bodyWeight']:[];
      keys(v,['font','size','color','x','y','padding','align',...weights],'송출 속성');
      for(const k of weights)if(k in v)check([400,500,600,700,800].includes(v[k]),'말씀 글자 굵기');
      if('font' in v)check(['sans-serif','serif','system-ui','Paperlogy'].includes(v.font),'글꼴');
      if('align' in v)check(['left','center','right'].includes(v.align),'정렬');
      if('color' in v)check(typeof v.color==='string'&&/^#[a-f0-9]{6}$/i.test(v.color),'색상');
      for(const [k,a,b] of [['size',1,10],['x',-20,20],['y',-20,20],['padding',0,20]])if(k in v)check(range(v[k],a,b),k);
    }
  }
  if('bulletins' in r)keys(r.bulletins,['children','young-adult','youth'],'주보 부서');
  for(const [dept,b] of Object.entries(r.bulletins||{})){
    keys(b,['profile','anchors','backgrounds','layouts'],'주보 설정');
    if('profile' in b){keys(b.profile,profiles,'공통 문구');check(Object.values(b.profile).every(v=>text(v,4000)),'공통 문구')}
    for(const k of ['anchors','backgrounds'])if(k in b){
      check(obj(b[k]),k);
      for(const [date,v] of Object.entries(b[k]))check(day(date)&&(k==='anchors'?/^[1-9]\d{0,5}$/.test(String(v)):text(v,150)&&/^[a-zA-Z0-9_-]+\.(png|webp|jpg)$/.test(v)),k);
    }
    if(!('layouts' in b))continue;
    check(Array.isArray(b.layouts)&&b.layouts.length<=30,'지면 목록');
    const designs={children:['children','children-forest','swiss-children'],youth:['youth-tov','simple','swiss-youth'],'young-adult':['simple','editorial','swiss-young-adult']};
    let end='';
    for(const layout of b.layouts){
      keys(layout,['name','from','until','design','frames'],'지면');
      check(text(layout.name,60)&&layout.name.trim()&&day(layout.from)&&day(layout.until)&&layout.from<=layout.until&&layout.from>end,'지면 이름·기간·중복');
      end=layout.until;
      check(designs[dept].includes(layout.design)&&Array.isArray(layout.frames)&&layout.frames.length<=100,'지면 디자인');
      const ids=new Set();
      for(const f of layout.frames){
        keys(f,['id','x','y','w','h','size','weight','align','hidden','verticalAlign'],'지면 요소');
        check(text(f.id,60)&&/^[a-zA-Z][\w-]*$/.test(f.id)&&!ids.has(f.id),'요소 ID');ids.add(f.id);
        for(const [k,min,max] of [['x',0,287],['y',0,205],['w',10,297],['h',5,210]])if(k in f)check(range(f[k],min,max),k);
        check((f.x||0)+(f.w||10)<=297&&(f.y||0)+(f.h||5)<=210,'지면 범위');
        for(const [k,options] of Object.entries({weight:[400,500,700,800],size:[7.5,8,9,10,11,11.5,12.5,15,17.5,20,22.5,25,27.5,30,35,40,45],align:['left','center','right'],hidden:[true,false],verticalAlign:['top','middle','bottom']}))if(k in f)check(options.includes(f[k]),k);
      }
    }
  }
}

export async function managePolicy(db,secret,p){
  const fail=(status,message)=>Response.json({message},{status,headers:{'cache-control':'no-store'}});
  if(!db||typeof secret!=='string'||secret.length<32||!text(p.key,256)||!timingSafeEqual(digest(secret),digest(p.key)))return fail(403,'운영 설정 권한을 확인해 주세요.');
  const {year,action,expected}=p;
  if(!Number.isInteger(year)||!range(year,2000,2199))return fail(400,'연도를 확인해 주세요.');
  const snapshot=async revision=>db.prepare('SELECT revision,rules FROM ops_history WHERE year=? AND revision=?').bind(year,revision).first();
  let committed;
  if(action==='save'||action==='restore'){
    if(!Number.isSafeInteger(expected)||expected<0)return fail(400,'기준 버전 오류');
    let rules=p.rules;
    if(action==='restore'){
      const row=Number.isSafeInteger(p.revision)&&await snapshot(p.revision);
      if(!row)return fail(404,'해당 연도의 기록이 없습니다.');
      rules=JSON.parse(row.rules);
    }
    try{validatePolicy(year,rules)}catch(e){return fail(400,'설정을 확인해 주세요. '+e.message)}
    committed=JSON.stringify(rules);
    const changed=await db.prepare(`INSERT INTO ops_policy(year,rules)
      SELECT ?,? WHERE coalesce((SELECT max(revision) FROM ops_history WHERE year=?),0)=?
      AND EXISTS(SELECT 1 FROM reverse_window WHERE id=1 AND sealed=0)
      ON CONFLICT(year) DO UPDATE SET rules=excluded.rules`).bind(year,committed,year,expected).run();
    if(!changed.meta.changes)return fail(409,'다른 변경이 있거나 저장이 중지됐어요. 입력을 보관하고 다시 조회해 주세요.');
  }else if(action!=='read')return fail(400,'작업 오류');
  const history=(await db.prepare('SELECT revision,saved FROM ops_history WHERE year=? ORDER BY revision DESC').bind(year).all()).results;
  const revision=action==='read'&&Number.isSafeInteger(p.revision)?p.revision:history[0]?.revision;
  const row=revision===undefined?null:await snapshot(revision);
  if(revision!==undefined&&!row)return fail(404,'해당 연도의 기록이 없습니다.');
  if(committed!==undefined&&row?.rules!==committed)return fail(409,'저장 직후 설정이 다시 변경됐어요. 최신 버전을 확인해 주세요.');
  return Response.json({year,revision:revision||0,rules:row?JSON.parse(row.rules):{},history},{headers:{'cache-control':'no-store'}});
}
