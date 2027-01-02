(function () {
  "use strict";
  const MM = 72 / 25.4;
  const TOKENS = Object.freeze({width:297, height:210, fold:148.5, inset:5, content:10, grid:2.5, baseline:2.5,
    fontSizes:[7.5,8,9,10,11,11.5,12.5,15,17.5,20,22.5,25,27.5,30,35,40,45]});
  const SVG = "http://www.w3.org/2000/svg";
  // Reuse MINDEX's worship artwork. Legacy theme keys preserve saved drafts.
  const themeArtwork={water:"26-A5.png",aurora:"26-A1.png",lent:"26-A2.png",palm:"26-S4.png",pentecost:"26-S6.png",stars:"26-A3.png"};
  const artworkPath=key=>`assets/worship-backgrounds/${themeArtwork[key]}`;
  const logoPath="assets/bulletin/ria-mark.webp";
  const inkLogoPath="assets/bulletin/ria-mark-ink.svg";
  const childrenLogoPath="assets/bulletin/children-mark-2026-11.png";
  const swissLogoPath="assets/bulletin/ria-mark-orange.svg";
  const assets = [logoPath,inkLogoPath,swissLogoPath];
  const fields = {reflection:"내게 주신 말씀 / 내가 받은 은혜",coverTitle:"표지 제목",brand:"공동체 이름",eventsText:"교회 일정 (주보용)",issue:"호수", church:"교회명", news:"부서 소식", welcome:"환영 문구", notices:"상시 안내", staff:"섬김이 명단",
    motto:"표어", verse:"주제 말씀", website:"웹사이트", address:"주소", meeting:"예배 시간·장소", outline:"설교 요점", leader:"인도자", announcer:"광고 담당", sermonReference:"요약 본문·쪽수", outlineTitle:"요약 표제",monthlyTheme:"이달의 주제",memoryVerse:"새길 말씀",memoryReference:"새길 말씀 출처",readingPlan:"잠잠성경 읽기표"};
  const frameLabels={tovStaffTitle:"임원진 제목",tovArtwork:"표지 그림",tovTitle:"토브 표지 제목",tovTag:"표지 표어",tovChurch:"표지 교회명",tovScriptureTitle:"성경 본문 제목",tovOutlineTitle:"말씀 이해 제목",tovReflectionTitle:"받은 은혜 제목",forestLogo:"어린이부 로고",forestArt:"작은 숲 그림",coverTheme:"표지 주제",cross:"십자가",brand:"공동체 이름",eventsMonth:"일정 월",prayersMonth:"위원표 월",insideChurch:"안쪽 교회명",insideBrand:"안쪽 공동체명",eventsTitle:"교회 일정 제목",events:"교회 일정",newsTitle:"부서 소식 제목",monthlyThemeTitle:"이달의 주제 제목",themeMonth:"주제 월",memoryTitle:"새길 말씀 제목",readingTitle:"잠잠성경 제목",readingHelp:"읽기 안내",readingFooter:"확인 안내",liturgical:"교회력 명칭",
    orderTitle:"예배 순서 제목",order:"예배 순서",leader:"인도자",prayersTitle:"예배 위원 제목",prayers:"예배 위원",
    sermon:"설교 제목·본문",notesTitle:"설교 노트 제목",notes:"노트 줄"};
  const frameLabel=id=>fields[id]||frameLabels[id]||id;
  const clean = value => String(value ?? "").trim();
  const snap = (value, step=2.5) => Math.round(value/step)*step;
  const clone = value => JSON.parse(JSON.stringify(value));
  const escape = value => String(value ?? "").replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const dateLabel = value => { const [y,m,d]=String(value).split("-").map(Number); return y&&m&&d ? `${y}년 ${m}월 ${d}일` : ""; };
  const shortDate = value => { const [,m,d]=String(value).split("-").map(Number); return m&&d ? `${m}월 ${d}일` : ""; };
  function scheduleLine(value) {
    const line=clean(value),pipe=line.indexOf("|");
    const parts=pipe>=0?[line.slice(0,pipe),line.slice(pipe+1)]
      :line.match(/^(.*?)\s{2,}(.+)$/)?.slice(1)||line.match(/^(\d+월 \d+일)\s+(.+)$/)?.slice(1);
    const label=clean(parts?.[0]);
    const time=label.match(/^(.*\((?:월|화|수|목|금|토|일)(?:요일)?\)|.*\(주일\))\s+(.+)$/)
      ||label.match(/^(.*?)\s+((?:오전|오후|새벽|저녁|낮|평일|매일|\d{1,2}:|\d+부\s+예배\s+이후).*)$/);
    return {date:time?.[1]||label,time:time?.[2]||"",title:parts?clean(parts[1]):line,explicit:pipe>=0};
  }

  const departments = Object.freeze({"young-adult":"청년부",children:"어린이부",youth:"청소년부"});
  const supportsDepartment = type => Object.hasOwn(departments,type);
  const departmentName = type => departments[type] || "청년부";
  const profileKeys=["brand","church","notices","staff","motto","verse","website","address","meeting","welcome"];
  // Confirmed archive metadata only; never infer a future issue from week numbers.
  const archiveIssues={"2025-01-05":"1","2025-01-12":"2","2025-01-26":"3","2025-02-02":"4","2025-02-09":"5","2025-02-16":"6","2025-02-23":"7","2025-03-09":"8","2025-03-16":"9","2025-03-23":"10","2025-03-30":"11","2025-04-13":"12","2025-04-20":"13","2025-04-27":"14","2025-05-04":"15","2025-05-11":"16","2025-05-18":"17","2025-05-25":"18","2025-06-01":"19","2025-06-15":"20","2025-06-22":"21","2025-06-29":"22","2025-07-20":"23","2025-07-27":"24","2025-08-03":"25","2025-08-10":"26","2025-08-17":"27","2025-08-31":"28","2025-09-07":"29","2025-09-14":"30","2025-09-21":"31","2025-09-28":"32","2025-10-12":"33","2025-10-19":"34","2025-10-26":"35","2025-11-02":"36","2025-11-09":"37","2025-11-16":"38","2025-11-30":"39","2025-12-07":"40","2025-12-14":"41","2025-12-21":"42","2026-01-18":"1","2026-01-25":"2","2026-02-08":"3","2026-02-22":"4","2026-03-08":"5","2026-03-22":"6","2026-03-29":"7","2026-04-12":"8","2026-04-19":"9","2026-04-26":"10","2026-05-10":"11","2026-05-17":"12","2026-05-24":"13","2026-05-31":"14","2026-06-07":"15","2026-06-21":"16","2026-06-28":"17","2026-07-05":"18","2026-07-19":"19","2026-07-26":"20","2026-08-02":"21","2026-08-16":"22","2026-08-23":"23","2026-09-06":"24","2026-09-13":"25","2026-09-20":"26"};
  function automaticIssue(date,department,services=[],history=[]) {
    const year=String(date).slice(0,4);
    const anchors=department==='young-adult'?Object.entries(archiveIssues).map(([date,issue])=>({date,issue})):department==='children'?[{date:'2026-10-04',issue:'29'}]:[];
    for(const row of history){const issue=String(row.content?.fields?.issue||'').trim();if(/^[1-9]\d*$/.test(issue))anchors.push({date:row.date,issue});}
    const dates=[...new Set([...services.filter(row=>!row.noGathering).map(row=>row.date),date])].filter(d=>d?.slice(0,4)===year).sort();
    const eligible=anchors.filter(row=>row.date?.slice(0,4)===year).sort((a,b)=>a.date.localeCompare(b.date));
    const anchor=eligible.filter(row=>row.date<=date).at(-1)||eligible[0];
    if(!anchor)return String(dates.indexOf(date)+1);
    const delta=date>=anchor.date?dates.filter(d=>d>anchor.date&&d<=date).length:-dates.filter(d=>d>date&&d<=anchor.date).length;
    return String(Math.max(1,Number(anchor.issue)+delta));
  }
  // Legacy keys decode saved drafts; current choices come from the shared registry.
  const backgroundKey=value=>value===undefined?"auto":themeArtwork[value]||value||"";
  function backgroundFor(doc) {
    const key=backgroundKey(doc.settings?.theme);
    if(key==="auto")return doc.source?.autoBackground||null;
    return (doc.backgrounds||[]).find(item=>item.key===key)
      || (Object.hasOwn(themeArtwork,doc.settings?.theme||"")?{key,url:artworkPath(doc.settings.theme)}:null);
  }
  const validMonth=v=>/^\d{4}-(0[1-9]|1[0-2])$/.test(v||"");
  function profileForDate(date,department="young-adult") {
    if(department==="children")return {church:"기독교대한성결교회 검단우리교회",website:"gdwoori.org",
      address:`인천광역시 ${date>="2026-07-05"?"검단구":"서구"} 완정로 178번안길 1`,
      welcome:"오늘도 어린이부 예배에 오신 여러분을\n환영하고 축복합니다 :)",meeting:"주일 오전 10:50 · 2층 교육관",
      motto:"말씀이 기준이 되어 하나님이 함께하심으로\n말씀 안에서 사랑을 실천하는 예배자가 되겠습니다",
      verse:"이 예언의 말씀을 읽는 자와 듣는 자와 그 가운데에 기록한 것을 지키는 자는 복이 있나니 때가 가까움이라\n— 요한계시록 1:3",
      notices:"◈ 잠들기 전, 잠언 읽기! 잠잠성경을 매일 읽고 체크해서 선생님들께 확인 받아요!\n◈ 연말에 잠잠성경과 주보 모으기 시상식이 있습니다!",
      staff:"위임목사 김남영 목사 · 담당 교역자 박소영 전도사\n부장 유기숙 권사 · 총무 박지훈 청년"};
    if(department==="youth")return {church:"기독교대한성결교회 검단우리교회",website:"gdwoori.org",
      address:`인천광역시 ${date>="2026-07-05"?"검단구":"서구"} 완정로 178번안길 1`};
    if(!date||date<"2024-11-24")return {};
    const modern=date>="2025-02-02";
    const hour=date>="2026-10-01"?"오전 10시 30분":date>="2026-05-31"?"오후 3시":date>="2025-09-14"?"오전 11시":"오전 10시";
    return {church:"기독교대한성결교회 검단우리교회",website:"gdwoori.org",
      address:`인천광역시 ${date>="2026-07-05"?"검단구":"서구"} 완정로 178번안길 1`,
      welcome:date>="2026-01-18"?"오늘도 청년부 예배에 오신 여러분을\n환영하고 축복합니다 :)":"청년부 예배에 오신 여러분을 환영합니다.",
      meeting:"주일 오후 1:10 · 1층 베데스다홀",
      motto:modern?"말씀으로 인도받는 RIA 청년 공동체":"하나님의 주 되심을 인정하는 청년들",
      verse:modern?'이는 그들을 긍휼히 여기는 이가 그들을 이끌되 샘물 근원으로 인도할 것임이라\n— 이사야 49:10b':'여호와께서 집을 세우지 아니하시면 세우는 자의 수고가 헛되며\n여호와께서 성을 지키지 아니하시면 파수꾼의 깨어 있음이 헛되도다 — 시편 127:1',
      notices:[date>="2025-04-13"?`◈ 청년부 기도 모임(매주 토요일 ${hour} / 1층 청년부실)에 많은 참여 바랍니다.`:"예배 시작 10분 전에 모여 함께 기도로 준비해 주세요.","◈ 검단우리교회는 신천지 추수꾼 및 각종 이단의 출입을 금지합니다."].join("\n"),
      staff:date>="2025-12-07"?"위임목사 김남영 목사 · 담당 교역자 김석범 목사\n회장 김음파 청년 · 총무 이재희 청년\n서기 박지훈 청년 · 회계 서영윤 청년":""};
  }
  function monthlyView(calendar,date,settings={},services=[],department="young-adult") {
    const selectedEventsMonth=validMonth(settings.eventsMonth);
    const eventsMonth=selectedEventsMonth?settings.eventsMonth:date.slice(0,7);
    const rosterMonth=validMonth(settings.rosterMonth)?settings.rosterMonth:date.slice(0,7);
    const [y,m]=rosterMonth.split("-").map(Number),cursor=new Date(Date.UTC(y,m-1,1));
    cursor.setUTCDate(1+(7-cursor.getUTCDay())%7);
    const next=new Date(`${date}T00:00:00Z`);next.setUTCDate(next.getUTCDate()+(7-next.getUTCDay()||7));
    const nextDate=next.toISOString().slice(0,10),prayers=[];
    do {
      const day=cursor.toISOString().slice(0,10),row=calendar.find(r=>r.date===day)||{};
      const gathering=department==="young-adult"&&String(row.church_schedule||"").match(/청년부\s*(야외예배|(?:자율|연합)\s*셀\s*모임)/);
      const exception=services.find(r=>r.date===day&&r.noGathering)||(gathering?{label:gathering[1].replace(/\s*셀\s*모임/," 셀 모임")}:null);
      prayers.push({date:day,person:exception?`(${exception.label||"집회 없음"})`:clean(row[department==="youth"?"youth_prayer":department==="children"?"children_prayer":"young_adult_prayer"])||"미정",next:day===nextDate});
      cursor.setUTCDate(cursor.getUTCDate()+7);
    } while(prayers[prayers.length-1].date.slice(0,7)===rosterMonth);
    return {eventsMonth,rosterMonth,prayers,events:calendar.filter(r=>r.date.slice(0,7)===eventsMonth&&clean(r.church_schedule))
      .sort((a,b)=>a.date.localeCompare(b.date)).map(r=>`${shortDate(r.date)}  ${clean(r.church_schedule)}`).join("\n")};
  }

  // Monthly panels transcribed from all 26 youth bulletins in 2026.
  const archiveMonthlyEvents = [
  {
    "date": "2026-01-18",
    "events": "2일 (금) 오후 8:00 | 월삭예배\n18일 (주일) 오전 10:50 | 온세대 찬양예배"
  },
  {
    "date": "2026-02-08",
    "events": "6일 (금) 오후 8:00 | 월삭예배\n22일 (주일) 오전 10:50 | 온세대 찬양예배"
  },
  {
    "date": "2026-03-08",
    "events": "6일 (금) 오후 8:00 | 월삭예배\n22일 (주일) 오전 10:50 | 온세대 찬양예배"
  },
  {
    "date": "2026-04-12",
    "events": "3일 (금) 오후 8:00 | 월삭예배\n19일 (주일) 오전 10:50 | 온세대 찬양예배"
  },
  {
    "date": "2026-05-10",
    "events": "1일 (금) – 22일 (금) 평일 오후 8:00 | 오멜세기기도회\n1일 (금) 오후 8:00 | 월삭예배\n17일 (주일) 오전 10:50 | 온세대 찬양예배"
  },
  {
    "date": "2026-06-07",
    "events": "5일 (금) 오후 8:00 | 월삭예배\n21일 (주일) 오전 10:50 | 온세대 찬양예배"
  },
  {
    "date": "2026-07-05",
    "events": "3일 (금) 오후 8:00 | 월삭예배\n19일 (주일) 오전 10:50 | 온세대 찬양예배"
  },
  {
    "date": "2026-08-02",
    "events": "7일 (금) 오후 8:00 | 온세대 월삭예배\n23일 (주일) 오전 10:50 | 온세대 찬양예배"
  },
  {
    "date": "2026-09-06",
    "events": "4일 (금) 오후 8:00 | 온세대 월삭예배\n20일 (주일) 오전 10:50 | 온세대 찬양예배"
  }
];

  // Reuse only explicitly shared content, never last week's worship or news.
  function reusableContent(date,month,history=[],department="young-adult") {
    const common=profileForDate(date,department),commonOverrides={};
    let events=department==="young-adult"?archiveMonthlyEvents.filter(row=>row.date<=date&&row.date.slice(0,7)===month).at(-1)?.events:undefined;

    let eventsOrigin=events!==undefined?"실주보 월간 일정":"교회력 일정";
    const rows=history.filter(row=>row.date<=date).slice().sort((a,b)=>a.date.localeCompare(b.date)||String(a.id||"").localeCompare(String(b.id||"")));
    for(const row of rows) {
      const shared=row.content?.reuse?.common||row.content?.fields;
      for(const key of profileKeys)if(typeof shared?.[key]==="string")common[key]=commonOverrides[key]=shared[key];
      const legacyMonth=row.content?.eventsMonth||row.date.slice(0,7);
      const value=row.content?.reuse?.months?.[month]??(!row.content?.reuse&&legacyMonth===month?row.content?.fields?.eventsText:undefined);
      if(typeof value==="string"){events=value;eventsOrigin="같은 달에 저장한 일정";}
    }
    return {common,commonOverrides,events,eventsOrigin};
  }

  // The printed archive separates the welcome, weekly news and recurring notices.
  // Only recognize explicit paragraphs; unknown wording stays in the news field.
  function announcementParts(raw) {
    const parts={news:[],welcome:[],notices:[]};
    for(const paragraph of raw.split(/\n(?=\s*(?:\*\*)?(?:\d+[.)]|[①-⑳◈◇◆])\s*)|\n\s*\n/)) {
      const lines=paragraph.trim().split("\n");
      if(/^오늘도 (?:청년부|청소년부|어린이부) 예배에 오신 여러분을/.test(window.MindexInlineText.plain(lines[0]))&&/환영.*축복/.test(window.MindexInlineText.plain(lines[0])))parts.welcome.push(lines.shift());
      const text=lines.join("\n").trim();if(!text)continue;
      let skip=window.MindexInlineText.plain(text).match(/^(?:\d+[.)]|[①-⑳◈◇◆])\s*/)?.[0].length||0;
      const body=window.MindexInlineText.runs(text).map(run=>{
        const value=run.text.slice(skip);skip=Math.max(0,skip-run.text.length);
        return value&&run.bold?`**${value}**`:value;
      }).join("");
      const plainBody=window.MindexInlineText.plain(body);
      if(/^(?:청년부\s*기도 모임\s*\(매주|검단우리교회는 신천지|잠들기 전, 잠언 읽기!|연말에 잠잠성경과 주보 모으기)/.test(plainBody))parts.notices.push(`◈ ${body}`);
      else parts.news.push(text);
    }
    return Object.fromEntries(Object.entries(parts).map(([key,lines])=>[key,lines.join("\n")]));
  }

  // Exact printed issue metadata; never extend weekly copy to another date.
  const archiveReference={
  "2026-07-05": {
    "leader": "서영윤 청년",
    "announcer": "박지훈 서기",
    "outline": "① 구원의 틈\n② 시간의 틈\n③ 물질의 틈",
    "sermonReference": "행 24:24–27 (신약 p. 231)",
    "roster": [
      "김음파 청년",
      "(연합예배)",
      "김유리 청년",
      "김윤민 청년",
      "김윤서 청년"
    ],
    "outlineColumns": 1,
    "outlineTitle": "말씀 요약",
    "news": "① 오늘 2부 활동은 셀 모임으로 진행합니다.\n② 다음 주 청년부 예배는 교육사역부 제자헌신예배 관계로,\n오후예배(3층 본당)로 연합하여 드립니다.\n③ 청년부 여름 수련회 – 안흥교회 여름성경학교 공지합니다.\n일시: 8월 2일(주일)–5일(수)\n장소: 충남 태안 안흥교회\n교재: 파이디온선교회 '신나는 성경탐험 구약'"
  },
  "2026-07-19": {
    "leader": "서영윤 청년",
    "announcer": "박지훈 서기",
    "outline": "① 신뢰하는 믿음\n② 때를 기다리는 믿음",
    "sermonReference": "행 27:22–26 (신약 p. 236)",
    "roster": [
      "김음파 청년",
      "(연합예배)",
      "김유리 청년",
      "김윤민 청년",
      "김윤서 청년"
    ],
    "outlineColumns": 1,
    "outlineTitle": "말씀 요약",
    "news": "① 오늘 2부 활동은 셀 모임으로 진행합니다.\n② 청년부 여름 수련회 – 안흥교회 여름성경학교 공지합니다.\n일시: 8월 2일(주일)–5일(수)\n장소: 충남 태안 안흥교회\n교재: 파이디온선교회 '신나는 성경탐험 구약'"
  },
  "2026-07-26": {
    "leader": "서영윤 청년",
    "announcer": "박지훈 서기",
    "outline": "",
    "sermonReference": "행 28:30–31 (신약 p. 238)",
    "roster": [
      "김음파 청년",
      "(연합예배)",
      "김유리 청년",
      "김윤민 청년",
      "김윤서 청년"
    ],
    "outlineColumns": 1,
    "outlineTitle": "",
    "news": "① 오늘 2부 활동은 셀 모임으로 진행합니다.\n② 청년부 여름 수련회 – 안흥교회 여름성경학교가 일주일 후 시작됩니다!\n일시: 8월 2일(주일)–5일(수)\n장소: 충남 태안 안흥교회\n교재: 파이디온선교회 '신나는 성경탐험 구약'"
  },
  "2026-08-02": {
    "leader": "이재희 청년",
    "announcer": "박지훈 서기",
    "outline": "① 순종하는 믿음\n② 성령의 음성에 귀 기울이는 믿음\n③ 은밀한 믿음\n④ 넓게 여는 믿음",
    "sermonReference": "왕하 4:1–7",
    "roster": [
      "김윤서 청년",
      "김하은 청년",
      "박지훈 청년",
      "서영윤 청년",
      "이재희 청년",
      "이지원 청년"
    ],
    "outlineColumns": 2,
    "outlineTitle": "",
    "news": "① 청년부 여름 수련회 – 안흥교회 여름성경학교가 오늘 시작됩니다!\n일시: 8월 2일(주일)–5일(수)\n장소: 충남 태안 안흥교회\n교재: 파이디온선교회 '신나는 성경탐험 구약'\n② 돌아오는 금요일(7일) 저녁에 온세대 월삭예배가 있습니다."
  },
  "2026-08-16": {
    "leader": "이재희 청년",
    "announcer": "박지훈 서기",
    "outline": "① 내면의 강함\n② 형통",
    "sermonReference": "삼상 16:6–13",
    "roster": [
      "김윤서 청년",
      "(연합예배)",
      "김하은 청년",
      "박지훈 청년",
      "서영윤 청년",
      "이재희 청년"
    ],
    "outlineColumns": 1,
    "outlineTitle": "",
    "news": "① 오늘 2부 활동은 셀 모임으로 진행합니다.\n② 교회에서 진행 중인 '업둥이 전도'에 청년들도 많은 신청과 참여 바랍니다!"
  },
  "2026-08-23": {
    "leader": "이재희 청년",
    "announcer": "박지훈 서기",
    "outline": "① 교회의 기도\n② 지속적 기도\n③ 간절한 기도",
    "sermonReference": "행 12:1–5",
    "roster": [
      "김윤서 청년",
      "(연합예배)",
      "김하은 청년",
      "박지훈 청년",
      "(야외예배)",
      "서영윤 청년"
    ],
    "outlineColumns": 1,
    "outlineTitle": "",
    "news": "① 오늘 2부 활동은 셀 모임으로 진행합니다.\n② 다음 주 청년부 예배는 '야외예배'로 드립니다.\n- 일시: 8월 30일 주일 오후 1시 (교회 차량으로 이동)\n- 장소: 더현대 서울 (서울특별시 영등포구)"
  },
  "2026-09-06": {
    "leader": "이재희 청년",
    "announcer": "박지훈 서기",
    "outline": "① 누구와 함께 있는가?\n② 어디에 있는가?",
    "sermonReference": "삼상 18:27–30",
    "roster": [
      "서영윤 청년",
      "이재희 청년",
      "이지원 청년",
      "김음파 청년",
      "김윤민 청년"
    ],
    "outlineColumns": 1,
    "outlineTitle": "",
    "news": "① 오늘 2부 활동은 셀 모임으로 진행합니다."
  },
  "2026-09-13": {
    "leader": "이재희 청년",
    "announcer": "박지훈 서기",
    "outline": "① 무리수\n② 주님이 아십니다",
    "sermonReference": "삼상 21:10–15",
    "roster": [
      "서영윤 청년",
      "이재희 청년",
      "이지원 청년",
      "김음파 청년",
      "김윤민 청년"
    ],
    "outlineColumns": 1,
    "outlineTitle": "",
    "news": "① 오늘 2부 활동은 셀 모임으로 진행합니다."
  },
  "2026-09-20": {
    "leader": "이재희 청년",
    "announcer": "박지훈 서기",
    "outline": "① 길을 잃다\n② 다시 길을 찾다",
    "sermonReference": "삼상 22:1–5",
    "roster": [
      "서영윤 청년",
      "이재희 청년",
      "이지원 청년",
      "김음파 청년",
      "김윤민 청년"
    ],
    "outlineColumns": 1,
    "outlineTitle": "",
    "news": "① 오늘 2부 활동은 셀 모임으로 진행합니다.\n② 추석 이후, 다음 주일부터 셀 구성이 개편됩니다."
  }
};
  const inkLayout=date=>date>="2026-07-05"&&date<"2026-09-06";
  const liturgyOrderLabels = new Set(["사도신경", "신앙고백", "주기도문", "공동체고백", "예배의부름", "묵도", "참회기도", "사죄의선언"]);
  const liturgyOrderSlots = new Set(["faith.creed", "sending.lords_prayer", "community.confession", "prayer.silent", "confession.prayer", "confession.assurance"]);
  const liturgyOrderSections = new Set(["creed", "lords_prayer", "community_confession", "opening", "call", "silent_prayer", "confession"]);
  const liturgyOrderLabel = value => liturgyOrderLabels.has(clean(value).replace(/\s+/g, ""));
  function isLiturgyOrderElement(element, section, type, slot, label) {
    // A shared liturgical heading must not swallow a linked praise or reading.
    if (element.song_id || ["praise", "scripture_body", "scripture"].includes(type) || ["scripture_reading", "announcements"].includes(section.section_key)) return false;
    if (liturgyOrderSlots.has(slot)) return true;
    if (section.section_key === "sermon") return false;
    return liturgyOrderSections.has(section.section_key) || liturgyOrderLabel(label) || liturgyOrderLabel(element.title);
  }
  function orderRowsForDisplay(source) {
    const kinds = source?.orderSummaryOnly || {};
    return (source?.order || []).map(row => {
      const summaryOnly = Object.hasOwn(kinds, row.id) ? kinds[row.id] : liturgyOrderLabel(row.label);
      return summaryOnly ? {...row, content: ""} : row;
    });
  }
  const monthlyScheduleTable="mindex_bulletin_monthly_schedules";
  const monthlyScheduleColumns="month,events,revision";
  function validateMonthlySchedule(row,month) {
    if(row?.month!==month||typeof row.events!=="string"||!Number.isSafeInteger(row.revision)||row.revision<1)
      throw new Error("월별 공통 일정 응답을 확인해 주세요.");
    return row;
  }
  async function readMonthlySchedule(client,month) {
    if(!validMonth(month))throw new Error("교회 일정 표시 월을 확인해 주세요.");
    const {data,error}=await client.from(monthlyScheduleTable).select(monthlyScheduleColumns).eq("month",month).maybeSingle();
    if(["42P01","PGRST205"].includes(error?.code))return null;
    if(error)throw new Error("월별 공통 일정을 불러오지 못했습니다.");
    return data?validateMonthlySchedule(data,month):{month,revision:0};
  }
  async function writeMonthlySchedule(client,month,events,revision) {
    if(!validMonth(month)||typeof events!=="string"||!Number.isSafeInteger(revision)||revision<0)
      throw new Error("월별 공통 일정 저장값을 확인해 주세요.");
    const table=client.from(monthlyScheduleTable);
    const query=revision?table.update({events}).eq("month",month).eq("revision",revision):table.insert({month,events});
    const {data,error}=await query.select(monthlyScheduleColumns).maybeSingle();
    if(error?.code==="23505"||(!error&&!data))throw new Error("다른 곳에서 이 달의 일정을 수정했습니다. 초안을 복사한 뒤 공통 일정을 다시 불러와 주세요.");
    if(error)throw new Error("월별 공통 일정을 저장하지 못했습니다. 입력은 유지됩니다.");
    const saved=validateMonthlySchedule(data,month);
    if(saved.revision!==revision+1||saved.events!==events)throw new Error("월별 공통 일정 저장 결과를 확인해 주세요.");
    return saved;
  }

  async function readLinkedSongs(client, elements) {
    const ids = [...new Set(elements.map(row => row.praise_record_id).filter(Boolean))];
    const legacyIds = [...new Set(elements.filter(row => !row.praise_record_id).map(row => row.song_id).filter(Boolean))];
    const [records, legacy] = await Promise.all([
      ids.length ? window.MindexSingleSong.createRpcRepository(client).read(ids) : [],
      legacyIds.length ? client.from("mindex_songs").select("id,title,hymn_no").in("id", legacyIds) : {data:[]},
    ]);
    if (legacy.error) throw legacy.error;
    return linkedSongMetadata(ids, records, legacy.data || []);
  }

  function linkedSongMetadata(ids, records, legacy) {
    if (!ids.length) return legacy;
    // Bulletin rows use the catalog's alias checks with a metadata-only view.
    const catalog = window.MindexSingleSong.createCatalog(records.map(({id, previousIds, metadata, content}) => ({
      id, previousIds, metadata:metadata && {title:metadata.title, hymn_no:metadata.hymn_no}, content:content && {},
    })));
    return [...legacy, ...ids.map(id => {
      const {title, hymn_no} = catalog.get(id).metadata;
      return {id, title, hymn_no};
    })];
  }

  function mergeLinkedSongDelta(delta, previous) {
    if (!delta || !Object.hasOwn(delta, "revisions")) return delta;
    const invalid = () => Error("주보 연결 찬양 리비전 응답이 올바르지 않습니다.");
    if (!Array.isArray(delta.revisions) || !Array.isArray(delta.native)) throw invalid();
    const cached = new Map(previous?.native.map(record => [record.id, record]) || []);
    const updated = new Map(delta.native.map(record => [record?.id, record]));
    if (updated.size !== delta.native.length) throw invalid();
    const seen = new Set();
    const native = delta.revisions.map(entry => {
      if (!Array.isArray(entry) || entry.length !== 2) throw invalid();
      const [id, revision] = entry;
      if (typeof id !== "string" || !id || seen.has(id) || !Number.isSafeInteger(revision) || revision < 0) throw invalid();
      seen.add(id);
      const record = updated.has(id) ? updated.get(id) : cached.get(id);
      if (!record || record.revision !== revision) throw invalid();
      updated.delete(id);
      return record;
    });
    if (updated.size) throw invalid();
    return {native, legacy:delta.legacy};
  }

  function createSourceLoader(client, projectSource) {
    const rpc = "get_bulletin_source_delta_v1";
    const groups = ["aggregate", "songs", "scriptures", "calendar", "services", "history", "monthly"];
    const cache = new Map();
    let supported = typeof client?.rpc === "function", request = 0;
    const edge = typeof window !== "undefined" && window.MINDEX_BACKEND === "local-d1";
    const load = async (id, settings = {}, editor = null) => {
      if (!supported) return projectSource(id, settings);
      const eventsMonth = settings.eventsMonth || null, rosterMonth = settings.rosterMonth || null;
      const key = JSON.stringify([id, eventsMonth, rosterMonth]);
      const prior = cache.get(key);
      const serial = ++request;
      const reusable = edge && editor?.row?.service_id === id && prior?.dependencies
        && editor.dependencies === prior.dependencies;
      const {data, error} = reusable
        ? {data:{tokens:prior.tokens,changed:{},dependencies:prior.dependencies}}
        : await client.rpc(rpc, {
        ...(edge ? {track_dependencies:true, known_dependencies:prior?.dependencies} : {}),
        service_id: id, events_month: eventsMonth, roster_month: rosterMonth,
        known: {...prior?.tokens, songRevisions:prior?.songRevisions || {}},
      });
      if (error?.code === "PGRST202" && String(error.message).includes(rpc)) {
        supported = false;
        cache.clear();
        return projectSource(id, settings);
      }
      if (error) throw error;
      if (!data) throw Error("저장된 예배 자료를 확인하지 못했습니다.");
      const {tokens, changed} = data;
      const values = {};
      for (const group of groups) {
        const token = tokens?.[group];
        if (typeof token !== "string" || !token || !changed) throw Error("주보 연동 자료 리비전 응답이 올바르지 않습니다.");
        if (Object.hasOwn(changed, group)) values[group] = group === "songs"
          ? mergeLinkedSongDelta(changed.songs, prior?.values.songs) : changed[group];
        else if (token === prior?.tokens[group]) values[group] = prior.values[group];
        else throw Error("변경된 주보 연동 자료가 누락됐습니다.");
      }
      const {aggregate, songs} = values;
      if (aggregate?.service?.id !== id || !Array.isArray(aggregate.sections) || !Array.isArray(aggregate.elements)
          || typeof aggregate.revision !== "string" || !Array.isArray(songs?.native) || !Array.isArray(songs.legacy)
          || !["scriptures", "calendar", "services", "history"].every(group => Array.isArray(values[group]))) {
        throw Error("저장된 주보 연동 자료 응답이 올바르지 않습니다.");
      }
      const ids = prior?.values.aggregate === aggregate ? prior.ids
        : [...new Set(aggregate.elements.map(row => row.praise_record_id).filter(Boolean))];
      const sameSongs = prior?.values.songs === songs;
      const sameIds = prior?.ids === ids || (prior?.ids.length === ids.length && ids.every((id,index)=>id===prior.ids[index]));
      const songMetadata = sameSongs && sameIds
        ? prior.songMetadata : linkedSongMetadata(ids, songs.native, songs.legacy);
      const source = await projectSource(id, settings, {...values, songs: songMetadata,
        monthly: values.monthly === null ? null : validateMonthlySchedule(values.monthly, eventsMonth || aggregate.service.service_date.slice(0, 7))});
      if (supported && serial === request) {
        const songRevisions = sameSongs ? prior.songRevisions
          : Object.fromEntries(songs.native.map(record => [record.id, record.revision]));
        cache.delete(key);
        cache.set(key, {dependencies:data.dependencies, tokens, values, ids, songMetadata, songRevisions});
        if (cache.size > 3) cache.delete(cache.keys().next().value);
      }
      return source;
    };
    if (edge) load.readEditor = async id => {
      const {data,error}=await client.rpc("get_bulletin_editor_v1",{service_id:id});
      if(error?.code==="PGRST202"||error?.code==="PGRST404")return null;
      if(error)throw error;
      if(!data||data.row && data.row.service_id!==id)throw Error("주보 정보를 확인하지 못했습니다.");
      return data;
    };
    return load;
  }
  function memoryPassage({references = [], resolved = []}) {
    const passages = new Map(resolved.map(entry => [entry.normalized, entry.verses]));
    if (references.some(key => !passages.get(key)?.length)) throw new Error("성경 본문을 찾지 못했습니다.");
    const text = references.flatMap(key => passages.get(key)).map(row => row.text).join(" ").replace(/\s+/g, " ").trim();
    if (!text) throw new Error("성경 본문을 찾지 못했습니다.");
    return {reference: references.join(", "), text};
  }

  function resolveSource({service, bulletinDefaults, sections=[], elements=[], songs=[], scriptures=[], calendar=[], settings={}, services=[], allGenerationsDates=[], history=[], linkedWorship=false}) {
    const compactOrder=settings.compactOrder!==false;
    const songById = new Map(songs.map(s=>[s.id,s]));
    const scriptureById = new Map(scriptures.map(s=>[s.id,s]));
    const sectionById = new Map(sections.map(s=>[s.id,s]));
    const date = service.service_date;
    const department=supportsDepartment(service.service_type_id)?service.service_type_id:"young-adult";
    const today = calendar.find(r=>r.date===date) || {};
    const source = {id:service.id, date, department, leader:clean(service.worship_leader), praiseLeader:clean(service.praise_leader), worshipLeader:clean(service.worship_leader)||({children:'박소영 전도사님',youth:'허호범 선생님','young-adult':'이재희 청년'})[department], liturgicalSeason:clean(today.liturgical), commemoration:clean(today.note), liturgical:[clean(today.liturgical),clean(today.note)].filter(Boolean).join(" / "),
      sermon:"", scripture:"", news:"", order:[], orderSummaryOnly:Object.create(null), linkedPraiseTitles:Object.create(null), prayers:[], events:"", loadedAt:new Date().toISOString()};
    source.offeringVideoRows=[];
    source.editTargets={};
    const regions=[];
    const hasReading=elements.some(e=>sectionById.get(e.section_id)?.section_key==="scripture_reading");
    const ordered = elements.filter(e=>sectionById.has(e.section_id)).sort((a,b)=>
      (sectionById.get(a.section_id).sort_order-sectionById.get(b.section_id).sort_order) || (a.sort_order-b.sort_order));
    for (const el of ordered) {
      const section=sectionById.get(el.section_id), config=el.config||{}, ref=el.source_ref||{};
      const type=config.elementType||config.element_type||el.element_type;
      let slot=clean(ref.slotKey||config.slotKey);
      let label=clean(ref.label||section.title);
      const labelKey=label.replace(/\s+/g,"");
      const offeringVideoTitle=section.section_key==="offering"&&type==="video"
        &&!["참고화면","자료화면"].includes(labelKey)
        &&(["offering.media","offering.video"].includes(slot)||["봉헌찬양","봉헌찬송","봉헌특송","봉헌영상","어린이부봉헌영상"].includes(labelKey))
        ?clean(config.introSlide?.title):"";
      if(!slot&&section.section_key==="sermon")slot=({"설교 제목":"sermon.title","설교 본문":"sermon.scripture","인용 구절":"sermon.citation"})[label]||"";
      source.orderSummaryOnly[el.id] = isLiturgyOrderElement(el, section, type, slot, label);
      if(compactOrder&&section.section_key==="prayer"&&label==="기도")label="대표기도";
      if(compactOrder&&section.section_key==="announcements"&&type==="title"&&!clean(el.title)&&!clean(el.body))continue;
      if ((compactOrder && (/^(ready|preparation|closing|fellowship)(\.|$)/.test(slot) || /^sermon\.citation(?:\.|$)/.test(slot)
        || /^(ready|preparation|closing|fellowship)$/.test(section.section_key)
        || /^(준비|폐회|실시간 성구 송출)$/.test(label)))
        || (!offeringVideoTitle && ["blank","image","video","audio","file","ppt","pdf","live_scripture"].includes(type))
        || config.templateSuppressed || config.template_suppressed || config.hiddenInPresentation || config.hidden_in_presentation || el.content_state?.status==="suppressed" || el.content_state?.state==="suppressed") continue;
      if(compactOrder)label=label.replace(/^(찬양|찬송)\s*\d+(?:\s*[–~-]\s*\d+)?$/, "$1");
      const linked = songById.get(el.praise_record_id || el.song_id);
      const scripture = scriptureById.get(el.scripture_id);
      let content = linked ? [linked.hymn_no,linked.title].filter(Boolean).join(" ")
        : clean(["body","plain_text","editable"].includes(type)?el.body||el.title:el.title);
      if(offeringVideoTitle){
        if(!["봉헌찬양","봉헌찬송","봉헌특송"].includes(label))label="봉헌찬양";
        content=offeringVideoTitle;
      }
      if (el.praise_record_id && linked && content) source.linkedPraiseTitles[el.id] = content;
      const configuredReferences = config.scriptureReferences || config.scripture_references || ref.scriptureReferences || ref.scripture_references;
      const completeReferences = Array.isArray(configuredReferences) ? configuredReferences.map(clean).filter(Boolean) : [];
      // The scalar field is the first address for multi-reference worship items.
      const reference = config.scriptureInputCleared ? "" : completeReferences.length > 1 ? completeReferences.join("; ")
        : clean(el.scripture_reference || config.scriptureReference || config.scripture_reference || completeReferences[0] || scripture?.reference);
      if(slot==="sermon.scripture") {
        if(reference){source.scripture=reference;source.editTargets.scripture=el.id;}
        else source.editTargets.scripture||=el.id;
        if(hasReading&&compactOrder)continue;
      }
      if (reference && /scripture|성경|본문/.test([type,slot,label].join(" "))) {
        content=reference;
        if (!source.scripture&&!/^sermon\.citation(?:\.|$)/.test(slot)) {source.scripture=reference;source.editTargets.scripture=el.id;}
        if(compactOrder)label="성경봉독";
      }
      if (slot==="sermon.title" || label==="설교") {source.sermon=content;source.editTargets.sermon=el.id;label="설교";}
      if (/announcements/.test(section.section_key) && ["body","plain_text","editable"].includes(type)) {
        source.editTargets.announcements||=el.id;
        const parts=config.announcementRegions;
        regions.push(parts && typeof parts === "object" && !Array.isArray(parts)
          ? {welcome:clean(parts.welcome),news:clean(parts.news),notices:clean(parts.footer)}
          : announcementParts(clean(el.body||el.title)));
        source.news=[source.news,clean(el.body||el.title)].filter(Boolean).join("\n");
        source.order.push({id:el.id,label:"광고",content:"",person:clean(el.person)});
        continue;
      }
      let person=clean(el.person);
      if (label.replace(/\s/g,"")==="대표기도"||(department==="children"&&label.replace(/\s/g,"")==="봉헌기도")) person=clean(today[department==="children"?"children_prayer":department==="youth"?"youth_prayer":"young_adult_prayer"])||person;
      if(compactOrder&&!person&&["사도신경","주기도문","공동체고백","공동체 고백","찬양","찬송","기도","성경봉독","결단찬양","결단기도","봉헌찬양","봉헌","파송찬양"].includes(label))person="다같이";
      if (content===label||(compactOrder&&["title_person","title_assignee"].includes(type)&&content===person)) content="";
      const summaryOnly = source.orderSummaryOnly[el.id];
      if(compactOrder&&summaryOnly&&["사도신경","주기도문","공동체 고백"].includes(label))content="";
      const last=source.order[source.order.length-1];
      if (compactOrder && last && last.label===label && last.person===person && content && source.orderSummaryOnly[last.id]===summaryOnly) last.content=[last.content,content].filter(Boolean).join("\n");
      else source.order.push({id:el.id,label,content,person});
      if(offeringVideoTitle)source.offeringVideoRows.push({id:el.id,label,content,person});
    }
    source.announcements=source.news;
    Object.assign(source,announcementParts(source.news));
    if(linkedWorship) {
      source.linkedWorship=true;
      source.singleAnnouncement=regions.length===1;
      for(const key of ["welcome","news","notices"])source[key]=regions.map(part=>part[key]||"").filter(Boolean).join("\n");
      source.announcements=[source.welcome,source.news,source.notices].filter(Boolean).join("\n");
    }
    Object.assign(source,monthlyView(calendar,date,settings,services,department));
    if(bulletinDefaults?.layout)source.annualLayout=bulletinDefaults.layout;
    const server=bulletinDefaults?.month===source.eventsMonth?bulletinDefaults:null;
    const reused=reusableContent(date,source.eventsMonth,server?[]:history,department);
    if(server){
      Object.assign(reused.common,server.common,server.overrides);
      reused.commonOverrides=server.overrides;
      if(typeof server.events==="string"){
        reused.events=server.events;
        reused.eventsOrigin="같은 달에 저장한 일정";
      }
    }
    source.common=reused.common;source.commonOverrides=reused.commonOverrides;
    source.calendarEvents=source.events;
    if(reused.events!==undefined){source.events=reused.events;source.eventsOrigin=reused.eventsOrigin;}
    else source.eventsOrigin="교회력 일정";
    const archived=["young_adult","young-adult"].includes(service.service_type_id)?archiveReference[date]:null;
    const reference=settings.archiveReference!==false?archived:null;
    source.hasArchiveReference=!!archived;
    source.archiveReference=!!reference;
    const announcementRow=source.order.find(r=>r.label==="광고");
    source.announcer=announcementRow?.person||"";
    if(reference){
      for(const key of ["outline","sermonReference","outlineTitle","outlineColumns"])source[key]=reference[key];
      if(!source.leader)source.leader=reference.leader;
      if(!source.announcer)source.announcer=reference.announcer;
      if(source.rosterMonth===date.slice(0,7))source.prayers=source.prayers.map((r,i)=>({...r,person:reference.roster[i]||r.person}));
    }
    if (linkedWorship && announcementRow && !source.announcer) {
      source.announcer=worshipAnnouncementDefaultAssignee(service);
      source.announcementAssigneeIsDefault=!!source.announcer;
    }
    // All reviewed 2026 youth issues include prayer between praise and the reading.
    const printPrayer=["young_adult","young-adult"].includes(service.service_type_id)&&date>="2026-01-18";
    const suppressedPrayer=ordered.some(e=>sectionById.get(e.section_id)?.section_key==="praise"&&clean(e.source_ref?.label)==="기도"&&(e.config?.templateSuppressed||e.content_state?.state==="suppressed"||e.content_state?.status==="suppressed"));
    if(compactOrder&&printPrayer&&!suppressedPrayer&&!linkedWorship){
      const lastPraise=source.order.findLastIndex(r=>["찬양","찬송"].includes(r.label));
      if(lastPraise>=0&&source.order[lastPraise+1]?.label==="성경봉독")source.order.splice(lastPraise+1,0,{id:"bulletin-communal-prayer",label:"기도",content:"",person:"다같이"});
    }
    if(department==="children"){
      source.curriculumMonth=date.slice(0,7);
      source.monthlyTheme=({"2026-09":"문화\n빛의 자녀다운 생활\n우리는 세상의 빛","2026-10":"사회질서\n사회질서를 지켜요\n말씀에 따라 사회의 규범을 지켜요","2026-11":"섬김\n가진 것을 먼저 나누어요\n예수님을 본받아 섬겨요"})[date.slice(0,7)]||"";
      for(const row of history.filter(r=>r.date<=date&&r.date.slice(0,7)===date.slice(0,7)).sort((a,b)=>a.date.localeCompare(b.date)))if(typeof row.content?.fields?.monthlyTheme==="string")source.monthlyTheme=row.content.fields.monthlyTheme;
      source.memoryVerse=date==="2026-10-04"?"너희가 이방인 중에서 행실을 선하게 가져\n너희를 악행한다고 비방하는 자들로 하여금\n너희 선한 일을 보고 오시는 날에\n하나님께 영광을 돌리게 하려 함이라":"";
      source.memoryReference=date==="2026-10-04"?"베드로전서 2:12":"";
      source.readingPlan="";
      if(date>="2026-08-30"){
        let days=7;
        const nextSunday=new Date(Date.parse(date+"T00:00:00Z")+7*86400000).toISOString().slice(0,10);
        if(allGenerationsDates.includes(nextSunday)||calendar.some(row=>row.date===nextSunday&&/온세대\s*찬양\s*예배/.test(row.church_schedule)))days=14;
        while(days<28&&services.some(r=>r.noGathering&&r.date===new Date(Date.parse(date+"T00:00:00Z")+days*86400000).toISOString().slice(0,10)))days+=7;
        source.readingPlan=Array.from({length:days},(_,i)=>{
          const day=new Date(Date.parse(date+"T00:00:00Z")+i*86400000),elapsed=Math.round((day-Date.parse("2026-10-04T00:00:00Z"))/86400000);
          return `${shortDate(day.toISOString().slice(0,10))} (${"일월화수목금토"[day.getUTCDay()]}) · 잠언 ${((15+elapsed)%31+31)%31+1}장`;
        }).join("\n");
      }
      if(date==="2026-10-04")source.issue="29";
    }
    return source;
  }

  // Shared print rules; legacy layouts remain readable and keep their authored data.
  const swissDesign = design => /^swiss-(young-adult|children|youth)$/.test(design || '');
  const swissDepartment = design => design.slice(6);
  const swissAccent = department => ({'young-adult':'#B65C24',youth:'#574579',children:'#155436'}[department] || '#24594C');
  function swissFrames(design) {
    const d=swissDepartment(design),frames=[];
    const add=(id,page,x,y,w,h,size,binding,type='text',align='left')=>frames.push({id,page,x,y,w,h,size,binding,type,align,weight:/Title$/.test(id)?700:500,family:'MindexBulletin'});
    add('website',0,10,15,128.5,5,10,'field:website');
    add('eventsTitle',0,10,25,85,10,20,'label:교회 일정');add('eventsMonth',0,100,25,38.5,10,10,'month:eventsMonth','text','right');
    add('events',0,10,38,128.5,25,10,'field:eventsText','events');
    add('newsTitle',0,10,72.5,128.5,10,20,'label:'+departmentName(d)+' 소식');
    add('welcome',0,10,87.5,128.5,15,12.5,'field:welcome');add('news',0,10,107.5,128.5,35,12.5,'field:news','list');
    add('notices',0,10,147.5,128.5,20,12.5,'field:notices','list');add('staff',0,10,170,128.5,15,10,'field:staff','staff');
    add('address',0,10,190,128.5,5,10,'field:address');add('church',0,158.5,15,128.5,5,10,'field:church','text','right');
    add('issue',0,158.5,25,65,5,10,'issue');add('liturgical',0,226,25,61,5,10,'source:liturgical','text','right');
    add('brand',0,158.5,65,128.5,35,40,'field:brand','text','center');add('motto',0,158.5,105,128.5,22.5,12.5,'field:motto','text','center');
    add('verse',0,158.5,150,128.5,32.5,12.5,'field:verse');add('meeting',0,158.5,190,128.5,5,10,'field:meeting','text','right');
    add('orderTitle',1,10,25,85,10,20,'label:예배 순서');add('leader',1,100,25,38.5,10,10,'leader','text','right');
    add('order',1,10,38,128.5,d==='youth'?112:140,12.5,'source:order','order');add('insideChurch',1,10,190,128.5,5,10,'field:church');
    add('insideBrand',1,158.5,15,128.5,5,10,'label:'+departmentName(d),'text','right');
    if(d==='children'){
      add('coverTitle',0,158.5,135,128.5,12.5,15,'field:coverTitle');
      add('monthlyThemeTitle',1,158.5,25,80,10,20,'label:이달의 주제');add('themeMonth',1,248.5,25,38.5,10,10,'month:curriculumMonth','text','right');
      add('monthlyTheme',1,158.5,38,128.5,27.5,15,'field:monthlyTheme');
      add('memoryTitle',1,158.5,80,80,10,20,'label:새길 말씀');add('memoryReference',1,243.5,80,43.5,10,10,'field:memoryReference','text','right');
      add('memoryVerse',1,158.5,93,128.5,30,12.5,'field:memoryVerse');
      add('readingTitle',1,158.5,145,128.5,10,20,'label:잠잠성경');add('readingPlan',1,158.5,158,128.5,27,10,'field:readingPlan','reading');
    }else{
      add('notesTitle',1,158.5,25,128.5,10,20,'label:설교 노트');add('sermon',1,158.5,38,128.5,12.5,15,'sermon');
      add('outline',1,158.5,50,128.5,d==='youth'?135:85,12.5,'field:outline','outline');
      if(d==='youth'){
        add('reflection',1,158.5,135,128.5,50,12.5,'field:reflection');frames.at(-1).hidden=true;
      }else{
        add('prayersTitle',1,158.5,150,85,10,20,'label:예배 위원');add('prayersMonth',1,248.5,150,38.5,10,10,'month:rosterMonth','text','right');add('prayers',1,158.5,163,128.5,22,12.5,'source:prayers','prayers');
      }
    }
    return frames;
  }
  function renderSwiss(doc,mode,selected,{omitNotices=false,omitWelcome=false,compactBack=false}={}) {
    const department=swissDepartment(doc.settings.design),accent=doc.settings.appearance?.palette?.accent||swissAccent(department),issues=new Set(),pages=[];
    const value=k=>String(fieldValue(doc,k)||''),printRules=appearanceFor(doc).rules;
    const sermonTitle=t=>{const v=String(t||'').trim();return v?`「${v.replace(/^[「『]|[」』]$/g,'')}」`:'';};
    const month=k=>{const [y,m]=(doc.source?.[k]||'').split('-');return y&&m?`${y}년 ${+m}월`:'';};
    const groups=new Map();
    const rule=(g,x,y,w=128.5)=>g.append(svg('rect',{x,y,width:w,height:.2,fill:'#808080','data-swiss-rule':'true'}));
    function group(page,id){const g=svg('g',{'data-frame-id':id});pages[page].append(g);groups.set(id,g);return g;}
    function runs(text,size,paren=false){
      const chars=window.MindexInlineText.runs(text).flatMap(r=>Array.from(r.text).map(t=>({text:t,size,weight:r.bold?700:500})));
      if(paren){const stack=[],pairs=[];chars.forEach((c,i)=>{if('（('.includes(c.text))stack.push(i);else if('）)'.includes(c.text)&&stack.length){const start=stack.at(-1);if((chars[start].text==='('&&c.text===')')||(chars[start].text==='（'&&c.text==='）')){stack.pop();pairs.push([start,i]);}}});for(let i=0;i<chars.length;i++)if(pairs.some(([a,b])=>i>=a&&i<=b))chars[i].size=size*.8;}
      return chars;
    }
    function orderContentRuns(value,hymn) {
      return String(value).split('\n').flatMap((line,index)=>{
        const chars=runs(line,12.5,true).map(c=>({...c,size:c.size===10?printRules.orderParenthesisSize:c.size})),plain=chars.map(c=>c.text).join(''),prefix=hymn&&plain.match(/^\s*(?:(통)\s*)?(\d+)(?=\s|$)/);
        if(prefix){
          if(prefix[1]){const start=plain.indexOf('통'),number=plain.indexOf(prefix[2],start+1);chars.splice(start+1,number-start-1,{text:' ',size:10,weight:chars[start].weight});}
          const end=chars.map(c=>c.text).join('').match(/^\s*(?:통 )?\d+/)[0].length;
          chars.slice(0,end).forEach(c=>{c.size=printRules.hymnNumberSize;});
        }
        return [...(index?[{text:'\n',size:12.5,weight:500}]:[]),...chars];
      });
    }
    function text(g,id,t,x,y,w=128.5,size=12.5,align='left',weight=500,paren=false,max=210,exactBaseline=true,linePitch){
      if(!t)return 0;
      const leading=linePitch??(size===10||size===8?5:size===12.5?6.25:size*1.2/MM);
      const h=writeStyled(g,runs(String(t),size,paren).map(r=>({...r,weight:r.weight===700?700:weight})),{x,y,w,h:Math.max(0,max-y),baselineY:exactBaseline?y+size/MM:undefined,size,leading:leading*MM,weight,align,color:'#171717',family:'MindexBulletin'},issues,id);
      return Math.max(leading,h);
    }
    function heading(page,id,t,x,y,right='',rightId=''){
      const g=group(page,id);text(g,id,t,x,y,right?85:128.5,20,'left',700);
      if(right){const r=group(page,rightId||id+'Meta');text(r,rightId||id,right,x+85,y+2.5,43.5,10,'right');}
      return y+13;
    }
    for(let page=0;page<2;page++){
      const root=svg('svg',{viewBox:'0 0 297 210',width:'297mm',height:'210mm','data-bulletin-design':doc.settings.design,role:'img','aria-label':page?'안쪽':'겉면'});
      root.append(svg('rect',{width:297,height:210,fill:'#FFFFFF'}));pages.push(root);
      for(const x of [10,158.5]){
        if(printRules.allPageBars||page===0||x===10)root.append(svg('rect',{x,y:10,width:128.5,height:1.25,fill:accent,'data-swiss-bar':'true'}));
        if(printRules.allPageBars||page===0||x===158.5)root.append(svg('rect',{x,y:198.75,width:128.5,height:1.25,fill:accent,'data-swiss-bar':'true'}));
      }
    }
    for(const [page,id,t,x,y,align] of [[0,'website',value('website'),10,15,'left'],[0,'address',value('address').replace(/로\s+(\d+번)/g,'로$1'),10,190,'left'],[0,'church',value('church'),158.5,15,'right'],[0,'meeting',value('meeting'),158.5,190,'right'],[1,'insideBrand',({'young-adult':'RIA 청년부',youth:'TOV 청소년부',children:'꿈꾸는 어린이부'})[department],10,15,'left'],[1,'insideChurch',value('church').replace(/^기독교대한성결교회\s+/,''),158.5,190,'right']]){
      const g=group(page,id);text(g,id,t,x,y,128.5,10,align);g.querySelectorAll('text').forEach(e=>e.setAttribute('fill',accent));
    }
    text(group(0,'coverDate'),'coverDate',dateLabel(doc.source.date),158.5,25,65,12.5,'left',700);
    if(value('issue'))text(group(0,'issue'),'issue',`제${value('issue').replace(/^제|호$/g,'')}호`,158.5,32.5,65,10,'left',500);
    text(group(0,'liturgical'),'liturgical',doc.source.liturgicalSeason??doc.source.liturgical,226,25,61,12.5,'right',700);
    if(doc.source.commemoration)text(group(0,'commemoration'),'commemoration',doc.source.commemoration,226,32.5,61,10,'right',500);
    const brand=group(0,'brand'),asset=doc.settings.appearance?.assets?.logo;
    const logo=asset||(department==='children'?childrenLogoPath:department==='young-adult'?swissLogoPath:'');
    // Source-space ink bounds remove asset padding without resampling the artwork.
    const logoBounds={
      [swissLogoPath]:[300,210,9.546875,9.7578125,283.12109375,185.9921875],
      [childrenLogoPath]:[1334,773,0,0,1334,773],
      'assets/bulletin/tov-approved.png':[1536,1024,161,103,1213,876]
    };
    if(logo){
      const bounds=logoBounds[logo];
      if(bounds){const [iw,ih,bx,by,bw,bh]=bounds,w=50*bw/bh,viewport=svg('svg',{x:222.75-w/2,y:0,width:w,height:50,viewBox:`${bx} ${by} ${bw} ${bh}`,'data-swiss-logo-height':50});viewport.append(svg('image',{x:0,y:0,width:iw,height:ih,href:new URL(logo,document.baseURI).href}));brand.append(viewport);}
      else brand.append(svg('image',{x:158.5,y:0,width:128.5,height:50,href:new URL(logo,document.baseURI).href,preserveAspectRatio:'xMidYMid meet'}));
    }else {text(brand,'brand',Object.hasOwn(doc.fields,'brand')?value('brand'):'토브\n청소년부',158.5,0,128.5,40,'center',700,false,50);brand.querySelectorAll('text').forEach(e=>e.setAttribute('fill',accent));}
    const motto=group(0,'motto');
    const mottoLines=value('motto')?wrap(value('motto'),128.5,12.5,500):[];
    mottoLines.forEach((line,i)=>text(motto,'motto',line,158.5,55+i*7.5,128.5,12.5,'center',500,false,100,true));
    motto.querySelectorAll('text').forEach(e=>e.setAttribute('fill',accent));
    // 50mm logo + 5mm gap + 7.5mm per line; all placement lies on a 1.25mm grid.
    const identityHeight=50+(mottoLines.length?5+mottoLines.length*7.5:0),identityTop=37.5+(112.5-identityHeight)/2;
    for(const g of [brand,motto])g.setAttribute('transform',`translate(0 ${identityTop})`);
    brand.setAttribute('data-identity-height',identityHeight);motto.setAttribute('data-line-count',mottoLines.length);
    const verse=group(0,'verse'),copy=value('verse').trim(),citation=copy.match(/(?:\n\s*[—–-]?\s*|\s*[（(])((?:[가-힣]+)\s*\d+\s*:\s*[\d–—:a-z,\s-]+)[)）]?$/);
    const body=citation?copy.slice(0,citation.index).trim():copy;
    const end=150+text(verse,'verse',body,158.5,150,100,12.5,'left',700,false,180);
    if(citation){const ref=citation[1].trim().replace(/^창\s/,'창세기 ');text(verse,'verse','— '+ref,158.5,end+2.5,128.5,10,'right',500,false,187.5);}
    // Back page uses measured content and distributes only the remaining space.
    const backPitch=compactBack ? 5.6 : 6.25,detailPitch=compactBack ? 4.5 : 5;
    const rowGap=compactBack ? 0.5 : 1.25,staffGap=compactBack ? 3 : 5;
    let y=heading(0,'eventsTitle','교회 일정',10,25,month('eventsMonth'),'eventsMonth');
    const events=group(0,'events');
    for(const line of value('eventsText').split('\n').filter(Boolean)){
      const {date,time,title}=scheduleLine(line);
      const gap=time?' ':'',breakTime=time&&textWidth(date+gap,12.5,500)+textWidth(time,10,500)>63;
      const left=date?writeStyled(events,[...runs(date+(breakTime?'':gap),12.5),...runs((breakTime?'\n':'')+time,10)],{x:10,y,w:63,h:210-y,baselineY:y+12.5/MM,size:12.5,leading:backPitch*MM,weight:500,align:'left',color:'#171717',family:'MindexBulletin'},issues,'events'):0;
      const h=Math.max(backPitch,left,text(events,'events',title,date?75.5:10,y,date?63:128.5,12.5,date?'right':'left',500,false,210,true,backPitch));y+=h+rowGap;
    }
    const eventsEnd=y-rowGap;
    const newsStart=y+(compactBack?1.5:2.5);let ny=heading(0,'newsTitle',departmentName(department)+' 소식',10,newsStart)-(compactBack?2:0);
    const welcomeText=value('welcome'),welcome=group(0,'welcome');
    if(!omitWelcome)ny+=text(welcome,'welcome',welcomeText,10,ny,128.5,12.5,'left',500,true,210,true,backPitch)+(compactBack?1.5:2.5);
    const news=group(0,'news');let newsItem=false;
    for(const line of value('news')?value('news').split('\n'):[]){
      if(!line.trim()){ny+=compactBack?1.25:2.5;continue;}
      const number=window.MindexInlineText.listLine(line,true);
      if(number){newsItem=true;const label=svg('g');news.append(label);text(label,'news',number.number<=20?String.fromCodePoint(0x245f+number.number):`${number.number}.`,10,ny,8,12.5);label.querySelectorAll('text').forEach(e=>e.setAttribute('fill',accent));}
      const detail=!number&&(newsItem||/^\s*[-–]/.test(line)),indent=number||detail;
      // Shift+Enter's structural prefix is represented by the hanging column.
      // Extra authored whitespace is kept; a hyphen is not required.
      const body=number?number.body:line.replace(/^　 /u,'');
      ny+=text(news,'news',body,indent?18:10,ny,indent?120.5:128.5,detail?10:12.5,'left',500,true,210,true,detail?detailPitch:backPitch)+rowGap;
    }
    const noticeText=value('notices'),notices=group(0,'notices');
    if(!omitNotices){
      ny+=compactBack?(noticeText.trim()?1.5:0):2.5;
      ny+=text(notices,'notices',noticeText,10,ny,128.5,12.5,'left',500,true,210,true,backPitch);
    }
    const staff=group(0,'staff'),roles='설교자|주일학교장|담당\\s*교역자|위임목사|담임목사|부회장|회장|총무|서기|회계|부장';
    const people=value('staff').split(/\n|\s*·\s*/).filter(p=>p.trim()).map(p=>{const first=p.match(new RegExp('^('+roles+')\\s+(.+)$')),last=p.match(new RegExp('^(.+?)\\s+('+roles+')$'));return first?{role:first[1],name:first[2]}:last?{role:last[2],name:last[1]}:{role:'',name:p};});
    if(department==='youth'&&people[0]?.role==='주일학교장'&&people[1]?.role!=='설교자')people.splice(1,0,{role:'',name:''});
    const staffRows=Math.ceil(people.length/2),rowHeights=Array.from({length:staffRows},(_,i)=>Math.max(7.5,...people.slice(i*2,i*2+2).map(p=>Math.max(wrap(p.role,20,10,500).length,wrap(p.name,p.role?39.25:61.75,10,700).length)*5+2.5))),staffY=185-(staffRows?rowHeights.reduce((a,b)=>a+b,0)+5:0);
    rule(staff,10,staffY);
    let staffTop=staffY+5;rowHeights.forEach((height,row)=>{people.slice(row*2,row*2+2).forEach((p,col)=>{const x=10+col*66.75,g=svg('g',{'data-staff-row':row,'data-staff-column':col});staff.append(g);if(p.role)text(g,'staff',p.role,x,staffTop,20,10,'left',500,false,210,true);text(g,'staff',p.name,x+(p.role?22.5:0),staffTop,p.role?39.25:61.75,10,'left',700,false,210,true);});staffTop+=height;});
    const extra=(staffY-ny-staffGap)/2;
    // Reclaim optional copy before tightening the schedule and moving the news heading.
    if(extra<0&&!compactBack){
      if(!omitNotices&&noticeText.trim())return renderSwiss(doc,mode,selected,{omitNotices:true,omitWelcome});
      if(!omitWelcome&&welcomeText.trim())return renderSwiss(doc,mode,selected,{omitNotices,omitWelcome:true});
      return renderSwiss(doc,mode,selected,{omitNotices,omitWelcome,compactBack:true});
    }
    if(extra<0)issues.add('news');else {for(const id of ['newsTitle','welcome','news'])groups.get(id)?.setAttribute('transform',`translate(0 ${extra})`);notices.setAttribute('transform',`translate(0 ${extra*2})`);}
    if(eventsEnd>newsStart)issues.add('events');
    // Linked worship rows: no fabricated post-praise prayer, no liturgical body.
    const leaderParts=[doc.source.praiseLeader,value('leader')].flatMap(v=>String(v||'').replace(/^인도자\s*[·:]?\s*/,'').split(/\s*\/\s*/)).map(v=>v.trim()).filter(Boolean),seenLeaders=new Set();
    const leaderText=leaderParts.filter(v=>{const key=v.replace(/\s+/g,'').replace(/(?:선생님|교사|전도사님|전도사|목사님|목사|청년|학생)$/,'');if(seenLeaders.has(key))return false;seenLeaders.add(key);return true;}).join(' / ');
    y=heading(1,'orderTitle','예배 순서',10,25);if(leaderText){const leaderHeight=text(group(1,'leader'),'leader','인도: '+leaderText,60,27.5,78.5,10,'right');y=Math.max(y,27.5+leaderHeight+2.5);}const order=group(1,'order');
    const rows=orderRowsForDisplay(doc.source).filter(r=>r.id!=='bulletin-communal-prayer').map(r=>department==='children'&&r.label==='공동체고백'?{...r,label:'나래파송',content:'공동체고백'}:r);
    for(const r of rows){
      const creed=['사도신경','신앙고백'].includes(r.label),label=creed?'신앙고백':r.label;
      const content=creed?'사도신경':r.label==='설교'?sermonTitle(r.content):r.content,person=(r.label==='광고'?value('announcer')||r.person:r.person||'').replace(/다같이/g,'다 같이');
      const cells=[{t:label,x:10,w:22.5,size:10},{t:content,x:35,w:76,size:12.5},{t:person,x:113.5,w:25,size:10,align:'right'}];
      const counts=cells.map(c=>wrap(c.t||'',c.w,c.size,500).length),h=Math.max(...counts,1)*6.25+2.5;
      const row=svg('g',{'data-order-row':r.id,'data-row-top':y,'data-row-height':h});order.append(row);
      cells.forEach((c,i)=>{const top=y+1.25+(Math.max(...counts,1)-counts[i])*6.25/2,weight=r.label==='설교'&&i===1?700:500;writeStyled(row,(i===1?orderContentRuns(c.t||'',/찬양|찬송/.test(r.label)||!!doc.source.linkedPraiseTitles?.[r.id]):runs(c.t||'',c.size)).map(run=>({...run,weight:run.weight===700?700:weight})),{x:c.x,y:top,w:c.w,h:y+h-top,size:c.size,baselineY:top+4.5,leading:6.25*MM,weight,align:c.align||'left',color:'#171717',family:'MindexBulletin'},issues,'order');});
      y+=h;rule(order,10,y);
    }
    if(y>(department==='youth'?148:185))issues.add('order');
    const lines=(g,x,top,bottom,w=128.5)=>{for(let yy=top+10;yy<=bottom+.001;yy+=10)rule(g,x,yy,w);};
    function outline(top,bottom){
      const g=group(1,'outline'),items=value('outline').split('\n').filter(l=>l.trim());
      if(!items.length){lines(g,158.5,top,bottom);return;}
      const heights=items.map(t=>Math.max(6.25,wrap(window.MindexInlineText.plain(t),128.5,12.5,500).length*6.25)),space=(bottom-top-heights.reduce((a,b)=>a+b,0)-(items.length-1)*2.5)/items.length;
      if(space<10)issues.add('outline');
      let yy=top;items.forEach((t,i)=>{const row=svg('g',{'data-outline-item':i+1,'data-writing-height':space});g.append(row);const chars=runs(t,12.5),prefix=chars.map(c=>c.text).join('').match(/^\s*(?:\d+[.)]|[①-⑳])(?=\s|$)/);if(prefix)chars.slice(0,prefix[0].length).forEach(c=>{c.size=printRules.outlineNumberSize;});writeStyled(row,chars,{x:158.5,y:yy,w:128.5,h:heights[i]+1,size:12.5,baselineY:yy+12.5/MM,leading:6.25*MM,weight:500,color:'#171717',family:'MindexBulletin'},issues,'outline');lines(row,158.5,yy+heights[i],yy+heights[i]+space);yy+=heights[i]+space+2.5;});
    }
    if(department==='children'){
      let yy=heading(1,'monthlyThemeTitle','이달의 주제',158.5,25,month('curriculumMonth'),'themeMonth');
      const theme=value('monthlyTheme').split('\n'),themeGroup=group(1,'monthlyTheme');
      let themeEnd=yy+text(themeGroup,'monthlyTheme',theme.shift(),158.5,yy,128.5,15,'left',700,false,100);
      if(theme.length)themeEnd+=2.5+text(themeGroup,'monthlyTheme',theme.join('\n'),158.5,themeEnd+2.5,128.5,12.5,'left',500,false,100);
      yy=heading(1,'memoryTitle','새길 말씀',158.5,themeEnd+10,value('memoryReference'),'memoryReference');
      const memoryEnd=yy+text(group(1,'memoryVerse'),'memoryVerse',value('memoryVerse'),158.5,yy,128.5,12.5,'left',500,false,160);
      const reading=value('readingPlan').split('\n').filter(Boolean),count=Math.ceil(reading.length/2),rh=count*6.25,ry=185-rh;
      heading(1,'readingTitle','잠잠성경',158.5,ry-13,'잠들기 전, 잠언 읽기!','readingHelp');
      const extra=(ry-13-memoryEnd-10)/2;if(extra<0)issues.add('readingPlan');else for(const id of ['memoryTitle','memoryReference','memoryVerse'])groups.get(id)?.setAttribute('transform',`translate(0 ${extra})`);
      const g=group(1,'readingPlan');reading.forEach((t,i)=>text(g,'readingPlan','□ '+t,158.5+(i>=count?66.75:0),ry+(i%count)*6.25,61.75,10,'left',500,false,ry+(i%count)*6.25+6.25));
    }else{
      heading(1,'notesTitle','설교 노트',158.5,25);const g=group(1,'sermon');text(g,'sermon',sermonTitle(doc.source.sermon),158.5,38,78.5,15,'left',700,false,50);text(g,'sermon',Object.hasOwn(doc.fields,'sermonReference')?value('sermonReference'):doc.source.scripture,242,39,45,10,'right',500,false,50);
      if(department==='youth'){
        let start=50;
        const notes=doc.frames.find(f=>f.id==='outline'),reflection=doc.frames.find(f=>f.id==='reflection');
        outline(start,reflection?.hidden?Math.min(185,notes?notes.y+notes.h:185):135);
        if(!reflection?.hidden){heading(1,'reflectionTitle','받은 은혜',158.5,142.5);const r=group(1,'reflection');if(value('reflection'))text(r,'reflection',value('reflection'),158.5,155.5,128.5,12.5,'left',500,false,185);else lines(r,158.5,155.5,185);}
      }else{
        outline(50,135);const prayers=doc.source.prayers||[],count=Math.ceil(prayers.length/2),py=185-count*7.5;
        heading(1,'prayersTitle','예배 위원',158.5,py-13,month('rosterMonth'),'prayersMonth');const g=group(1,'prayers');prayers.forEach((r,i)=>{const x=158.5+(i>=count?69.25:0),yy=py+(i%count)*7.5,sub=svg('g');g.append(sub);text(sub,'prayers',shortDate(r.date),x,yy,20,12.5);text(sub,'prayers',r.person==='미정'?'—':r.person,x+21,yy,38.25,12.5,'right',500,true);if(r.date.slice(0,7)!==doc.source.rosterMonth)sub.querySelectorAll('text').forEach(e=>e.setAttribute('fill','#808080'));});
      }
    }
    if(mode==='layout')for(const f of doc.frames){const g=groups.get(f.id);if(!g)continue;g.append(svg('rect',{x:f.x,y:f.y,width:f.w,height:f.h,fill:'transparent',stroke:f.id===selected?accent:'none','data-frame-hit':f.id}));}
    return {pages,issues};
  }

  function defaultFrames(design) {
    if(swissDesign(design))return swissFrames(design);
    if(design==="simple")return simpleFrames();
    if(design==="children")return childrenFrames();
    if(design==="children-forest")return window.MindexBulletinForest.frames();
    if(design==="youth-tov")return window.MindexBulletinForest.tovFrames();
    if(design==="editorial")return editorialFrames();
    const frames=[];
    const text=(id,page,x,y,w,h,size,binding,align="left",weight=500)=>frames.push({id,page,x,y,w,h,size,binding,align,weight,type:"text"});
    text("eventsTitle",0,10,20,90,10,17.5,"label:교회 일정","left",700);
    text("eventsMonth",0,108.5,20,30,12.5,10,"month:eventsMonth","right");
    frames.push({id:"events",page:0,x:10,y:35,w:128.5,h:42.5,size:12.5,type:"events",binding:"field:eventsText"});
    text("newsTitle",0,10,77.5,128.5,10,17.5,"label:청년부 소식","left",700);
    text("welcome",0,10,90,128.5,12.5,12.5,"field:welcome","left");
    frames.push({id:"news",page:0,x:10,y:102.5,w:128.5,h:42.5,size:12.5,type:"list",binding:"field:news"});
    frames.push({id:"notices",page:0,x:10,y:145,w:128.5,h:17.5,size:12.5,type:"list",binding:"field:notices"});
    frames.push({id:"staff",page:0,x:10,y:170,w:128.5,h:25,size:10,type:"staff",binding:"field:staff"});
    text("church",0,158.5,20,128.5,12.5,20,"field:church","center",700);
    text("liturgical",0,158.5,30,128.5,15,15,"source:liturgical","center",500);
    text("motto",0,158.5,170,128.5,10,20,"field:motto","center",700);
    text("verse",0,158.5,180,128.5,15,12.5,"field:verse","center");
    text("website",0,10,2.5,128.5,5,10,"field:website");
    text("issue",0,158.5,2.5,128.5,5,10,"issue","right");
    text("address",0,10,202.5,128.5,5,10,"field:address");
    text("meeting",0,158.5,202.5,128.5,5,10,"field:meeting","right");
    text("orderTitle",1,10,20,75,10,17.5,"label:예배 순서","left",700);
    text("leader",1,108.5,20,30,12.5,10,"leader","right");
    frames.push({id:"order",page:1,x:10,y:37.5,w:128.5,h:150,size:12.5,type:"order",binding:"source:order"});
    text("prayersTitle",1,158.5,20,90,10,17.5,"label:예배 위원","left",700);
    text("prayersMonth",1,257,20,30,12.5,10,"month:rosterMonth","right");
    frames.push({id:"prayers",page:1,x:158.5,y:35,w:128.5,h:35,size:12.5,type:"prayers",binding:"source:prayers"});
    text("sermon",1,158.5,85,128.5,17.5,12.5,"sermon","right",700);
    frames.push({id:"outline",page:1,x:158.5,y:100,w:128.5,h:35,size:12.5,type:"list",binding:"field:outline"});
    text("notesTitle",1,158.5,142.5,128.5,10,17.5,"label:설교 노트","left",700);
    frames.push({id:"notes",page:1,x:158.5,y:160,w:128.5,h:30,size:10,type:"rules",binding:""});
    text("insideChurch",1,10,2.5,128.5,5,10,"field:church");
    text("insideBrand",1,158.5,202.5,128.5,5,10,"label:RIA 청년부","right");
    return frames;
  }

  function legacyChildrenFrames(){
    const frames=defaultFrames().filter(f=>!["prayersTitle","prayersMonth","prayers","sermon","outline","notesTitle","notes"].includes(f.id));
    for(const f of frames){
      if(f.id==="newsTitle")f.binding="label:어린이부 소식";
      if(f.id==="insideBrand")f.binding="label:꿈꾸는 어린이부";
      if(f.id==="leader")Object.assign(f,{x:85,w:53.5});
      if(f.id==="motto")Object.assign(f,{y:167.5,h:15,size:12.5});
      if(f.id==="verse")Object.assign(f,{y:185,h:12.5,size:10});
    }
    const add=(id,x,y,w,h,size,binding,type="text",align="left",weight=500)=>frames.push({id,page:1,x,y,w,h,size,binding,type,align,weight});
    add("monthlyThemeTitle",158.5,20,90,10,17.5,"label:이달의 주제","text","left",700);
    add("themeMonth",257,20,30,12.5,10,"month:curriculumMonth","text","right");
    add("monthlyTheme",158.5,35,128.5,30,15,"field:monthlyTheme","text","center",700);
    add("memoryTitle",158.5,72.5,60,10,17.5,"label:새길 말씀","text","left",700);
    add("memoryReference",221,72.5,66,12.5,10,"field:memoryReference","text","right");
    add("memoryVerse",158.5,87.5,128.5,35,12.5,"field:memoryVerse");
    add("readingTitle",158.5,127.5,75,10,17.5,"label:잠잠성경","text","left",700);
    add("readingHelp",233.5,127.5,53.5,10,10,"label:잠들기 전, 잠언 읽기!","text","right");
    add("readingPlan",158.5,142.5,128.5,52.5,10,"field:readingPlan","reading");
    add("readingFooter",158.5,195,128.5,7.5,10,"label:부모님께 확인받고, 선생님께 달란트 받자!","text","right");
    return frames;
  }

  // Measured from the issued children's bulletin, 2026-10-04 (A4 landscape).
  function childrenFrames(){
    const frames=legacyChildrenFrames();
    const changes={
      verse:{y:180},order:{h:145},
      newsTitle:{y:87.5,w:75},welcome:{x:85,y:87.5,w:53.5,h:10,size:10,align:"right"},
      memoryTitle:{y:62.5},memoryReference:{y:62.5,size:12.5},memoryVerse:{y:75},
      readingPlan:{y:140,h:55,size:12.5},readingFooter:{y:180,h:12.5,size:12.5},
      website:{x:8.5},address:{x:8.5},insideChurch:{x:8.5},
      issue:{w:130},meeting:{w:130},insideBrand:{w:130},
    };
    for(const f of frames)Object.assign(f,changes[f.id]||{});
    return frames;
  }

  function editorialFrames() {
    const positions={
      newsTitle:[0,10,15,128.5,10,20],news:[0,10,30,128.5,47.5,12.5],
      eventsTitle:[0,10,85,90,10,15],eventsMonth:[0,108.5,85,30,10,10],events:[0,10,97.5,128.5,35,10],
      notices:[0,10,137.5,128.5,20,10],prayersTitle:[0,10,162.5,90,7.5,12.5],prayersMonth:[0,108.5,162.5,30,7.5,10],prayers:[0,10,172.5,128.5,22.5,10],
      website:[0,10,200,60,5,7.5],address:[0,70,200,68.5,5,7.5],
      church:[0,158.5,15,128.5,7.5,12.5],issue:[0,158.5,27.5,128.5,7.5,12.5],liturgical:[0,158.5,70,128.5,7.5,10],
      motto:[0,158.5,145,128.5,15,22.5],verse:[0,158.5,165,128.5,17.5,12.5],welcome:[0,158.5,185,128.5,12.5,12.5],meeting:[0,158.5,200,128.5,5,10],
      orderTitle:[1,10,15,128.5,12.5,20],leader:[1,10,30,128.5,7.5,10],order:[1,10,40,128.5,137.5,12.5],staff:[1,10,182.5,128.5,17.5,10],insideChurch:[1,10,202.5,128.5,5,7.5],
      notesTitle:[1,158.5,15,128.5,12.5,20],sermon:[1,158.5,35,128.5,35,25],outline:[1,158.5,77.5,128.5,35,12.5],notes:[1,158.5,122.5,128.5,72.5,10],insideBrand:[1,158.5,202.5,128.5,5,7.5]
    };
    return defaultFrames().map(frame=>{
      const [page,x,y,w,h,size]=positions[frame.id];
      return {...frame,page,x,y,w,h,size,align:["address","eventsMonth","prayersMonth","insideBrand"].includes(frame.id)?"right":"left",
        ...(frame.id==="newsTitle"?{binding:"label:우리의 한 주"}:{}),...(frame.id==="notesTitle"?{binding:"label:말씀과 기록"}:{})};
    });
  }

  // Flow positions are derived for preview/print only; stored frames remain reusable.
  function simpleFrames() {
    const positions={
      newsTitle:[0,10,15,128.5,10,20],news:[0,10,30,128.5,50,11.5],
      notices:[0,10,85,128.5,20,10],eventsTitle:[0,10,110,90,7.5,12.5],eventsMonth:[0,108.5,110,30,7.5,10],events:[0,10,120,128.5,20,10],
      staff:[0,10,165,128.5,25,9],
      church:[0,158.5,12.5,128.5,7.5,10],issue:[0,158.5,23,128.5,7.5,10],
      motto:[0,158.5,37,128.5,12.5,11.5],welcome:[0,158.5,88,128.5,20,12.5],verse:[0,158.5,147,128.5,30,12.5],liturgical:[0,158.5,185,128.5,7.5,9],meeting:[0,158.5,200,128.5,5,8],
      order:[1,10,37.5,128.5,157.5,11],leader:[1,10,29,128.5,7.5,10],
      sermon:[1,158.5,35,128.5,28,25],outline:[1,158.5,70,128.5,40,11.5],notes:[1,158.5,115,128.5,80,10]
    };
    return editorialFrames().map(f=>{
      const p=positions[f.id];
      return {...f,...(p?Object.fromEntries(['page','x','y','w','h','size'].map((k,i)=>[k,p[i]])):{}),
        ...(f.id==='newsTitle'?{binding:'label:청년부 소식'}:{}),
        ...(['prayersTitle','prayersMonth','prayers'].includes(f.id)?{hidden:true}:{})};
    }).concat([{id:'brand',page:0,x:158.5,y:51,w:128.5,h:34,size:40,type:'text',binding:'field:brand',weight:700,align:'left'},{id:'cross',page:0,x:216.25,y:116,w:13,h:23,size:10,type:'cross',binding:'',align:'left'}]);
  }
  function isFlowFrame(doc,id) {return doc.settings?.design==="simple"&&["news","notices","eventsTitle","eventsMonth","events","staff","outline","notes"].includes(id);}
  function simpleFlow(doc) {
    const frames=clone(doc.frames),get=id=>frames.find(f=>f.id===id);
    const height=f=>{
      if(!f||f.hidden)return 0;
      const value=boundText(doc,f);if(!String(value||'').trim()&&!(f.id==='outline'&&fieldValue(doc,'outlineTitle')))return 0;
      const g=svg('g'),check=new Set(),box={...f,h:10000,weight:f.family?f.weight:(/Title$/.test(f.id)?700:500),leading:f.size*(doc.settings.lineHeight||1.55),itemGap:doc.settings.itemGap??3.5};
      if(f.type==='list')return renderEditorialList(g,value,box,check,doc);
      if(f.type==='events')return renderEditorialEvents(g,value,box,check);
      return writeText(g,value,box,check,f.id);
    };
    let y=get('news').y;
    for(const id of ['news','notices','eventsTitle','events','staff']){
      const f=get(id);if(!f)continue;
      f.y=y;const h=height(f);f.h=Math.max(.1,h+2);
      if(id==='eventsTitle'){const month=get('eventsMonth');month.y=y;month.h=f.h;}
      if(h)y+=f.h+(id==='news'?4:2.5);
    }
    const outline=get('outline'),notes=get('notes');
    if(outline&&notes){outline.h=Math.max(.1,height(outline));notes.y=outline.y+outline.h+5;notes.h=Math.max(.1,195-notes.y);}
    return {...doc,frames};
  }

  // Measure and paint through the same path, at the actual baseline origin.
  function renderEditorialEvents(group,value,box,issues,muted="#69746E") {
    let y=box.y;
    for(const text of String(value||"").split("\n").filter(Boolean)){
      const parts=text.split(/ \| |\s{2,}/),date=parts.length>1?parts.shift():"",body=parts.join(" ")||text;
      if(box.w<=72.5){issues.add(box.id);break;}
      if(!box.leading){
        const h=Math.max(7.5,Math.max(wrap(date,57.5,box.size).length,wrap(body,date?box.w-62.5:box.w,box.size,700).length)*snap(box.size*1.3)/MM+1.5);
        if(date)writeText(group,date,{...box,y,w:57.5,h,color:muted},issues,box.id);
        writeText(group,body,{...box,x:date?box.x+62.5:box.x,y,w:date?box.w-62.5:box.w,h,weight:700},issues,box.id);
        y+=h;if(y>box.y+box.h+.01)issues.add(box.id);
        continue;
      }
      const row={...box,y,h:10000};
      const dateHeight=date?writeText(group,date,{...row,w:57.5,color:muted},issues,box.id):0;
      const bodyHeight=writeText(group,body,{...row,x:date?box.x+62.5:box.x,w:date?box.w-62.5:box.w,weight:700},issues,box.id);
      y+=Math.max(7.5,Math.max(dateHeight,bodyHeight)+1.5);
      if(y>box.y+box.h+.01)issues.add(box.id);
    }
    return y-box.y;
  }
  function renderEditorialList(group,value,box,issues,doc) {
    const title=box.id==="outline"?fieldValue(doc,"outlineTitle"):"";
    const offset=title?writeText(group,title,{...box,weight:700},issues,box.id)+2.5:0;
    return offset+renderList(group,value,{...box,y:box.y+offset,h:box.h-offset},issues,
      box.id==="outline"?(doc.settings.outlineColumns||doc.source?.outlineColumns||1):1);
  }

  function renderEditorial(doc,mode,selected) {
    const simple=doc.settings?.design==="simple";
    const pages=[],issues=new Set(),ink="#234C43",muted="#69746E",line="#DCE2DD";
    for(let page=0;page<2;page++){
      const root=svg("svg",{viewBox:"0 0 297 210",class:"bulletin-sheet",role:"img","aria-label":page?"예배 순서 · 말씀과 기록":"우리의 한 주 · 표지"});
      root.append(svg("rect",{width:297,height:210,fill:"#fff"}));
      for(const x of (simple?[]:[10,158.5]))root.append(svg("rect",{x,y:10,width:12.5,height:1,fill:ink}));
      if(!page&&simple){
        root.append(svg('line',{x1:158.5,y1:21,x2:287,y2:21,stroke:ink,'stroke-width':.2}));

      }
      if(!page&&!simple){
        const background=backgroundFor(doc);
        if(background){
          const clip=svg("clipPath",{id:"bulletin-cover-art"});clip.append(svg("rect",{x:158.5,y:85,width:128.5,height:47.5}));
          const defs=svg("defs");defs.append(clip);root.append(defs);
          root.append(svg("image",{href:new URL(background.url,document.baseURI).href,x:158.5,y:85,width:128.5,height:47.5,preserveAspectRatio:"xMidYMid slice","clip-path":"url(#bulletin-cover-art)"}));
        }else root.append(svg("rect",{x:158.5,y:85,width:128.5,height:47.5,fill:"#EDF2EC"}));
        writeText(root,"RIA",{x:158.5,y:42.5,w:70,h:22.5,size:45,weight:800,color:ink},issues,"church");
        writeText(root,"청년부",{x:248.5,y:52.5,w:38.5,h:10,size:17.5,weight:700,align:"right",color:ink},issues,"church");
      }
      for(const f of doc.frames.filter(f=>f.page===page&&(!f.hidden||mode==="layout"))){
        const group=svg("g",{"data-frame-id":f.id}),check=f.hidden?new Set():issues;
        const box={...f,color:simple?"#272C29":ink,...(simple?{weight:f.family?f.weight:(/Title$/.test(f.id)?700:500),leading:f.size*(doc.settings.lineHeight||1.55),itemGap:doc.settings.itemGap??3.5}:{})},value=boundText(doc,f);
        if(simple&&!f.hidden&&f.y+f.h>198&&!["website","address","meeting","insideChurch","insideBrand"].includes(f.id))check.add(f.id);
        if(simple&&["notices","eventsTitle","staff","sermon"].includes(f.id)&&String(value).trim())group.append(svg("line",{x1:f.x,y1:f.y-2,x2:f.x+f.w,y2:f.y-2,stroke:line,"stroke-width":.2}));
        if(f.type==="cross")group.append(svg('path',{d:`M${f.x+f.w/2} ${f.y}v${f.h} M${f.x} ${f.y+f.h*.3}h${f.w}`,stroke:ink,'stroke-width':.25,fill:'none'}));
        else if(f.id==="brand")writeText(group,value,{...box,leading:f.size*1.08,weight:f.weight||700,color:ink},check,f.id);
        else if(f.type==="rules"){
          for(let y=0;y<=f.h;y+=(simple?10:7.5))group.append(svg("line",{x1:f.x,y1:f.y+y,x2:f.x+f.w,y2:f.y+y,stroke:line,"stroke-width":.2}));
        }else if(f.type==="order"){
          let y=f.y;
          for(const row of orderRowsForDisplay(doc.source)){
            const person=personText(row.label==="광고"?fieldValue(doc,"announcer"):row.person);
            const widths=[25,f.w-55,25],texts=[row.label,row.content,person];
            if(widths[1]<15){check.add(f.id);break;}
            const weights=texts.map((_,i)=>simple?(i===0||row.label==="설교"?700:500):i===1?700:500);
            const leading=simple?f.size*(doc.settings.lineHeight||1.55):snap(f.size*1.3),counts=texts.map((t,i)=>wrap(t,widths[i],f.size,weights[i],f.family).length),count=Math.max(...counts);
            const h=Math.max(simple?10:7.5,count*leading/MM+(simple?(doc.settings.orderPadding??3):2.5));
            texts.forEach((text,i)=>writeText(group,text,{...box,x:f.x+[0,27.5,f.w-25][i],y,baselineY:Math.ceil((y*MM+f.size)/TOKENS.baseline)*TOKENS.baseline/MM+(count-counts[i])*leading/MM/2,w:widths[i],h,leading,weight:weights[i],align:i===2?"right":"left",color:simple?(i===2?muted:"#272C29"):i===1?"#222E29":muted},check,f.id));
            if(simple)group.append(svg("line",{x1:f.x,y1:y+h,x2:f.x+f.w,y2:y+h,stroke:line,"stroke-width":.15}));
            y+=h;if(y>f.y+f.h+.01)check.add(f.id);
          }
        }else if(f.type==="prayers"){
          const list=doc.source?.prayers||[],rows=Math.ceil(list.length/2),col=(f.w-7.5)/2;
          if(col<45)check.add(f.id);
          else list.forEach((row,i)=>{
            const x=f.x+Math.floor(i/rows)*(col+7.5),y=f.y+(i%rows)*7.5;
            if(row.next)group.append(svg("rect",{x:x-1,y,width:col+2,height:7.5,fill:"#EDF2EC"}));
            const personOffset=row.next?35:27.5;
            writeText(group,shortDate(row.date),{...box,x,y,w:row.next?20:27.5,h:7.5,size:f.size,color:muted},check,f.id);
            if(row.next)writeText(group,"다음 주",{...box,x:x+20,y,w:12.5,h:7.5,size:10,weight:700},check,f.id);
            writeText(group,personText(row.person),{...box,x:x+personOffset,y,w:col-personOffset,h:7.5,align:"right",weight:row.next?700:500},check,f.id);
            if(y+7.5>f.y+f.h+.01)check.add(f.id);
          });
        }else if(f.type==="events"){
          renderEditorialEvents(group,value,box,check,muted);
        }else if(f.type==="list"){
          renderEditorialList(group,value,{...box,color:f.id==="notices"?muted:"#222E29"},check,doc);
        }
        else if(f.id==="sermon"){
          const h=writeText(group,doc.source?.sermon||"",{...box,h:f.h-10,weight:700},check,f.id);
          writeText(group,Object.hasOwn(doc.fields,"sermonReference")?fieldValue(doc,"sermonReference"):fieldValue(doc,"sermonReference")||doc.source?.scripture||"",{...box,y:f.y+h+2.5,h:f.h-h-2.5,size:12.5,color:muted},check,f.id);
        }else if(f.id==="leader")writeText(group,fieldValue(doc,"leader")?`인도  ${personText(fieldValue(doc,"leader"))}`:"",box,check,f.id);
        else if(f.binding.startsWith("month:"))writeText(group,(doc.source?.[f.binding.split(":")[1]]||"").replace(/^(\d+)-(\d+)$/,(_,y,m)=>`${Number(m)}월`),box,check,f.id);
        else if(f.id==="welcome")writeStyled(group,copyRuns(value,"welcome",f.size),box,check,f.id);
        else writeText(group,value,{...box,color:["address","website","staff","insideBrand","insideChurch","meeting","notices"].includes(f.id)?muted:simple?"#272C29":ink},check,f.id);
        if(mode==="layout"){
          group.append(svg("rect",{x:f.x,y:f.y,width:f.w,height:f.h,fill:"transparent",stroke:selected===f.id?ink:line,"stroke-width":.25,"data-frame-hit":f.id,class:"bulletin-frame-hit"}));
          if(selected===f.id)group.append(svg("rect",{x:f.x+f.w-1.5,y:f.y+f.h-1.5,width:3,height:3,fill:ink,"data-resize":f.id,class:"bulletin-resize"}));
        }
        root.append(group);
      }
      pages.push(root);
    }
    return {pages,issues};
  }

  function svg(tag, attrs={}, value) {
    const node=document.createElementNS(SVG,tag);
    for (const [key,val] of Object.entries(attrs)) node.setAttribute(key,String(val));
    if (value!==undefined) node.textContent=value;
    return node;
  }
  const paperlogyPath="vendor/fonts/paperlogy/Paperlogy-8ExtraBold-5047db061c39ec5e.woff2";
  const bulletinFonts=design=>[["MindexBulletin","Freesentation"],["MindexChildrenTheme","던파 비트비트"],
    ...(design==="youth-tov"?[["Paperlogy","페이퍼로지"]]:[])];
  const frameWeights=family=>family==="Paperlogy"?[800]:family==="MindexChildrenTheme"?[400]:[500,700,800];
  let paperlogyReady;
  function readyPaperlogy(){
    if(!paperlogyReady){
      const face=new FontFace("Paperlogy",`url(${new URL(paperlogyPath,document.baseURI)})`,{weight:"800"});
      paperlogyReady=face.load().then(font=>document.fonts.add(font)).catch(error=>{paperlogyReady=null;throw error;});
    }
    return paperlogyReady;
  }
  let fontReady;
  function readyAssets() {
    if (!fontReady) fontReady=(async()=>{
      const themeFont=new FontFace("MindexChildrenTheme",`url(${new URL("vendor/fonts/dnf-bitbit-v2/DNFBitBitv2.otf",document.baseURI)})`,{weight:"400"});
      document.fonts.add(await themeFont.load());
      await Promise.all([[500,"5Medium"],[700,"7Bold"],[800,"8ExtraBold"]].map(async([weight,name])=>{
        const font=new FontFace("MindexBulletin",`url(${new URL(`vendor/fonts/freesentation/Freesentation-${name}.woff2`,document.baseURI)})`,{weight:String(weight)});
        document.fonts.add(await font.load());
      }));
      await Promise.all(assets.map(path=>new Promise((resolve,reject)=>{
        const image=new Image(); image.onload=resolve; image.onerror=()=>reject(new Error("주보 이미지를 불러오지 못했습니다."));
        image.src=new URL(path,document.baseURI).href;
      })));
      await document.fonts.ready;
    })().catch(error=>{fontReady=null;throw error;});
    return fontReady;
  }
  async function readyBackground(doc) {
    if(swissDesign(doc.settings?.design)){await readyAssets();const src=doc.settings.appearance?.assets?.logo||(swissDepartment(doc.settings.design)==="children"?childrenLogoPath:"");if(src)await new Promise((resolve,reject)=>{const im=new Image();im.onload=resolve;im.onerror=()=>reject(new Error("주보 로고를 불러오지 못했습니다."));im.src=new URL(src,document.baseURI).href;});return;}
    await readyAssets();
    if(doc.settings?.design==="youth-tov")await readyPaperlogy();
    if(!["children-forest","youth-tov"].includes(doc.settings?.design)&&doc.settings?.appearance)await Promise.all(Object.values(appearanceFor(doc).assets).filter(Boolean).map(src=>new Promise((resolve,reject)=>{const image=new Image();image.onload=resolve;image.onerror=()=>reject(new Error("주보 이미지를 불러오지 못했습니다."));image.src=new URL(src,document.baseURI).href;})));
    if(doc.settings?.design==="simple")return;
    if(["children-forest","youth-tov"].includes(doc.settings?.design)){
      const assets=appearanceFor(doc).assets;
      await Promise.all(Object.values(assets).filter(Boolean).map(src=>new Promise((resolve,reject)=>{const image=new Image();image.onload=resolve;image.onerror=()=>reject(new Error("주보 이미지를 불러오지 못했습니다."));image.src=new URL(src,document.baseURI).href;})));
      return;
    }
    if(doc.source?.department==="children")await new Promise((resolve,reject)=>{const image=new Image();image.onload=resolve;image.onerror=()=>reject(new Error("어린이부 로고를 불러오지 못했습니다."));image.src=new URL(childrenLogoPath,document.baseURI).href;});
    const background=backgroundFor(doc);
    if(backgroundKey(doc.settings?.theme)==="auto"&&!background)throw new Error("날짜·부서에 맞는 배경이 없습니다. Mindex 배경에 등록하거나 직접 선택해 주세요.");
    if(doc.settings?.theme&&!background&&!["paper","ink"].includes(doc.settings.theme))throw new Error("이 기기에 선택한 배경이 없습니다. Mindex 배경 목록에 등록해 주세요.");
    if(background)await new Promise((resolve,reject)=>{
      const image=new Image();image.onload=resolve;image.onerror=()=>reject(new Error("선택한 배경을 불러오지 못했습니다. 배경 목록을 확인해 주세요."));
      image.src=new URL(background.url,document.baseURI).href;
    });
  }
  // Measure vector-font advances at an em scale. Linux's small-pixel hinting
  // rounds a 7.56px Hangul advance to 8px and otherwise changes print wrapping.
  function textWidth(text,size,weight=500,family="MindexBulletin") {
    const ctx=wrap.context||(wrap.context=document.createElement("canvas").getContext("2d"));
    ctx.font=`${weight} 1000px ${family}`;ctx.fontKerning="normal";
    return ctx.measureText(text).width*size/1000/MM;
  }
  function wrap(text,width,size,weight=500,family="MindexBulletin") {
    const fits=s=>textWidth(s,size,weight,family)<=width+.001;
    const result=[];
    for (const paragraph of String(text).split("\n")) {
      let line="";
      for (const part of paragraph.match(/\S+\s*|\s+/gu)||[""]) {
        if (fits(line+part)) {line+=part;continue;}
        if (line.trim()) {result.push(line.trimEnd());line="";}
        if (fits(part)) {line=part;continue;}
        for (const char of Array.from(part)) {
          if (line && !fits(line+char)) {result.push(line.trimEnd());line="";}
          line+=char;
        }
      }
      result.push(line.trimEnd());
    }
    return result;
  }
  function writeText(parent,text,box,issues,id) {
    if (!text) return 0;
    if(box.w<=0||box.h<=0){issues.add(id);return 0;}
    const size=box.size||12.5,weight=box.weight||500,family=box.family||"MindexBulletin";
    const leading=box.leading||snap(size*1.2,TOKENS.baseline);
    const lines=wrap(text,box.w,size,weight,family);
    if(lines.some(line=>textWidth(line,size,weight,family)>box.w+.01))issues.add(id);
    const first=Number.isFinite(box.baselineY)?box.baselineY:Math.ceil((box.y*MM+size)/TOKENS.baseline)*TOKENS.baseline/MM;
    const end=first+(lines.length-1)*leading/MM;
    if (end+size*.25/MM>box.y+box.h+.01) issues.add(id);
    const anchor=box.align==="right" ? "end" : box.align==="center" ? "middle" : "start";
    const x=box.x+(anchor==="end"?box.w:anchor==="middle"?box.w/2:0);
    lines.forEach((line,i)=>parent.append(svg("text",{x,y:first+i*leading/MM,"font-size":size/MM,
      "font-family":family,"font-weight":weight,"text-anchor":anchor,fill:box.color||"#231f20"},line)));
    return end-box.y+size*.25/MM;
  }
  // Preserve IDML character ranges through wrapping instead of flattening a frame.
  function writeStyled(parent,runs,box,issues,id) {
    const size=box.size||12.5,weight=box.weight||500;
    const groups=chars=>{
      const result=[];for(const c of chars){const last=result.at(-1);if(last&&last.size===c.size&&last.weight===c.weight&&last.family===c.family)last.text+=c.text;else result.push({...c});}return result;
    };
    const measure=chars=>groups(chars).reduce((sum,r)=>sum+textWidth(r.text,r.size,r.weight,r.family),0);
    if(box.w<=0||box.h<=0){issues.add(id);return 0;}
    const chars=runs.flatMap(r=>Array.from(r.text||"").map(text=>({text,size:r.size||size,weight:r.weight||weight,family:r.family||box.family||"MindexBulletin"})));
    const lines=[];let line=[];
    const flush=()=>{while(line.at(-1)?.text===" ")line.pop();lines.push(line);line=[];};
    for(const c of chars){
      if(c.text==="\n"){flush();continue;}
      if(line.length&&measure([...line,c])>box.w+.001){
        const space=line.map(c=>c.text).lastIndexOf(" ");
        if(space>0){const rest=line.slice(space+1);line=line.slice(0,space);flush();line=rest;}
        if(line.length&&measure([...line,c])>box.w+.001)flush();
        if(c.text===" "&&!line.length)continue;
      }
      line.push(c);
    }
    flush();
    const leading=box.leading||snap(chars.reduce((max,c)=>Math.max(max,c.size),size)*1.2);
    const first=Number.isFinite(box.baselineY)?box.baselineY:Math.ceil((box.y*MM+Math.max(size,...(lines[0]||[]).map(c=>c.size)))/TOKENS.baseline)*TOKENS.baseline/MM;
    let bottom=box.y;
    lines.forEach((chars,i)=>{
      if(measure(chars)>box.w+.01)issues.add(id);
      const y=first+i*leading/MM,anchor=box.align==="right"?"end":box.align==="center"?"middle":"start";
      const node=svg("text",{x:box.x+(anchor==="end"?box.w:anchor==="middle"?box.w/2:0),y,"text-anchor":anchor,"font-family":"MindexBulletin",fill:box.color||"#231f20","xml:space":"preserve"});
      for(const r of groups(chars))node.append(svg("tspan",{"font-size":r.size/MM,"font-weight":r.weight,...(r.family!=="MindexBulletin"?{"font-family":r.family}:{})},r.text));
      parent.append(node);bottom=y+Math.max(size,...chars.map(c=>c.size))*.25/MM;
    });
    if(bottom>box.y+box.h+.01)issues.add(id);
    return bottom-box.y;
  }
  // Format person labels only; retain the saved/source spelling.
  function personText(value) {
    return String(value||"").replace(/(^|[\s/·,])([가-힣]{2,5})[ \t]*(선생님|어린이|청년|(?:목사|전도사|집사|권사|장로|서기)(?:님)?)(?=$|[\s/·,])/gu,
      (all,prefix,name,title)=>["위임","담임","원로","부담임","교육","담당"].includes(name)?all:`${prefix}${name} ${title}`);
  }
  function personRuns(value,size=12.5,roleSize=size) {
    value=personText(value);
    const match=value.match(/^(.+?)( (?:청년|어린이|선생님|(?:목사|전도사|집사|권사|장로|서기)(?:님)?))$/);
    return match?[{text:match[1],weight:700,size},{text:match[2],weight:500,size:roleSize}]:[{text:value,size}];
  }
  function copyRuns(value,kind,size) {
    if(kind==="children-welcome"&&!value.includes("**")&&window.MindexInlineText.plain(value).replace(/\s/g,"")==="오늘도어린이부예배에오신여러분을환영하고축복합니다:)")return [
      {text:"오늘도 ",size},{text:"어린이부 예배",size,weight:700},{text:"에 오신 여러분을\n",size},
      {text:"환영",size:size+2.5,weight:700},{text:"하고 ",size:size+2.5},{text:"축복",size:size+2.5,weight:800},
      {text:"합니다 ",size:size+2.5},{text:":)",size:size+2.5,weight:700}];
    if(kind==="children-notices"){
      const runs=window.MindexInlineText.runs(value),plain=runs.map(r=>r.text).join(""),key=plain.replace(/\s/g,"");
      const expression=key==="◈잠들기전,잠언읽기!잠잠성경을매일읽고체크해서선생님들께확인받아요!"?/잠들기 전, 잠언 읽기!|잠잠성경/g:
        key==="◈연말에잠잠성경과주보모으기시상식이있습니다!"?/잠잠성경과 주보 모으기 시상식/g:null;
      if(expression){
        const ranges=[...plain.matchAll(expression)].map(m=>[m.index,m.index+m[0].length]);let offset=0;
        return runs.flatMap(run=>Array.from(run.text,text=>{const bold=run.bold||ranges.some(([start,end])=>offset>=start&&offset<end);offset++;return {text,...(bold?{weight:700}:{})};}));
      }
    }
    if(kind==="church"&&value.startsWith("기독교대한성결교회 "))return [{text:"기독교대한성결교회 ",weight:500},{text:value.slice("기독교대한성결교회 ".length),weight:700}];
    if(kind==="welcome"&&window.MindexInlineText.plain(value).replace(/\s/g,"")==="오늘도청년부예배에오신여러분을환영하고축복합니다:)")return [
      {text:"오늘도 ",size},{text:"청년부 예배",size,weight:700},{text:"에 오신 여러분을\n",size},
      {text:"환영",size,weight:700},{text:"하고 ",size},{text:"축복",size,weight:800},{text:"합니다 ",size},{text:":)",size,weight:700}];
    if(kind==="verse")return value.split("\n").flatMap((text,i)=>[{text:(i?"\n":"")+text,size:/^—/.test(text)?Math.max(7.5,size-2.5):size}]);
    return window.MindexInlineText.runs(value).map(r=>({text:r.text,...(r.bold?{weight:700}:{})}));
  }

  function recurringNoticeKey(value) {
    const plain=window.MindexInlineText.plain(value).replace(/^\s*(?:[①-⑳◈◇◆]|\d+[.)])\s*/,"").trim();
    if(/^청년부\s*기도 모임\s*\(매주/.test(plain))return "prayer-meeting";
    if(/^검단우리교회는 신천지/.test(plain))return "entry-notice";
    return plain;
  }
  function currentYoungAdultStaff(value) {
    return value.split("\n").map(row=>row.split(/\s*·\s*/).flatMap(entry=>{
      const person=entry.trim();
      if(/^(?:총무\s+이재희(?:\s*청년)?|이재희(?:\s*청년)?\s+총무)$/.test(person))return ["총무 이슬 청년"];
      if(/^(?:회계\s+서영윤(?:\s*청년)?|서영윤(?:\s*청년)?\s+회계)$/.test(person))return ["회계 이재희 청년"];
      if(/^(?:서기\s+박지훈(?:\s*청년)?|박지훈(?:\s*청년)?\s+서기)$/.test(person))return [];
      return [entry];
    }).join(" · ")).filter(row=>row.trim()).join("\n");
  }
  function fieldValue(doc,key) {
    if(key==="staff"&&doc.source?.department==="young-adult"&&doc.source.date>="2026-12-05")return currentYoungAdultStaff(rawFieldValue(doc,key));
    if(key!=="news"&&key!=="notices")return rawFieldValue(doc,key);
    // Saved drafts and source snapshots can still contain the old combined copy.
    const parts=announcementParts(String(rawFieldValue(doc,"news")||""));
    if(key==="news")return [parts.welcome,parts.news].filter(Boolean).join("\n");
    const current=String(rawFieldValue(doc,"notices")||"");
    if(!parts.notices)return current;
    const seen=new Set(current.split("\n").filter(Boolean).map(recurringNoticeKey));
    const extra=parts.notices.split("\n").filter(line=>{const key=recurringNoticeKey(line);if(seen.has(key))return false;seen.add(key);return true;});
    return [current,...extra].filter(Boolean).join("\n");
  }
  const tovCopy = Object.freeze({
    welcome:"토브 청소년부에 오신 여러분을 환영하고 축복합니다 :)",
    motto:"토브 청소년부는\n사랑과 진리의 공동체입니다",
    verse:"하나님이 지으신 그 모든 것을 보시니\n보시기에 심히 좋았더라 (창 1:31a)",
    meeting:"주일 오전 11시 · 1층 베데스다홀"
  });
  const worshipLinkedFields=new Set(["news","welcome","notices","leader","announcer","sermonReference","outlineTitle","coverTitle"]);
  function linkedWorshipField(doc,key){return doc.source?.linkedWorship===true&&worshipLinkedFields.has(key);}
  function rawFieldValue(doc,key) {
    if(key==="issue"&&doc.source?.automaticIssue&&!/^[1-9]\d*$/.test(clean(doc.fields?.issue)))return doc.source.automaticIssue;
    if(linkedWorshipField(doc,key))return key==="leader"?(doc.source.worshipLeader||doc.source.leader||"")
      :key==="sermonReference"?doc.source.scripture||""
      :["outlineTitle","coverTitle"].includes(key)?doc.source.sermon||"":doc.source[key]||"";
    if(key==="brand"&&!Object.hasOwn(doc.fields,key)&&!Object.hasOwn(doc.inherited?.common||{},key))return doc.source?.department==="youth"?departmentName("youth"):"RIA\n청년부";
    if(key==="eventsText") {
      const month=doc.settings.eventsMonth||doc.source?.eventsMonth;
      const shared=doc.source?.monthlySchedule;
      if(shared?.revision>0&&shared.month===month)return shared.events;
      if(Object.hasOwn(doc.months||{},month))return doc.months[month];
      if(Object.hasOwn(doc.inherited?.months||{},month))return doc.inherited.months[month];
    }
    if(Object.hasOwn(doc.fields,key))return doc.fields[key];
    if(Object.hasOwn(doc.sharedCommon||{},key))return doc.sharedCommon[key];
    if(key==='leader'&&swissDesign(doc.settings?.design))return doc.source?.worshipLeader??doc.source?.leader??'';
    if(key==="coverTitle")return doc.source?.sermon||"";
    if(Object.hasOwn(doc.inherited?.common||{},key)){
      const value=doc.inherited.common[key];
      // Legacy youth snapshots stored empty generated common copy. Authored fields
      // above still win, including an explicit empty field.
      if(value!==""||!["youth-tov","swiss-youth"].includes(doc.settings?.design)||!Object.hasOwn(tovCopy,key))return value;
    }
    if(Object.hasOwn(doc.source?.commonOverrides||{},key))return doc.source.commonOverrides[key];
    if(["news","welcome","notices","leader","announcer","outline","sermonReference","outlineTitle","monthlyTheme","memoryVerse","memoryReference","readingPlan","issue"].includes(key)&&doc.source?.[key])return doc.source[key];
    if(key==="eventsText"){
      return doc.source?.events||"";
    }
    if(Object.hasOwn(doc.source?.common||{},key))return doc.source.common[key];
    if(["youth-tov","swiss-youth"].includes(doc.settings?.design)&&Object.hasOwn(tovCopy,key))return tovCopy[key];
    if(key==="issue")return doc.source?.department==="children"||doc.source?.department==="youth"?"":archiveIssues[doc.source?.date]||"";
    return doc.profile?.[key]??"";
  }

  function boundText(doc,frame) {
    const [kind,key]=frame.binding.split(":");
    if(kind==="label"){
      const youthLabels={newsTitle:"청소년부 소식",insideBrand:"청소년부"};
      const label=doc.source?.department==="youth"&&doc.settings?.design!=="youth-tov"?youthLabels[frame.id]||key:key;
      return doc.settings?.appearance?appearanceFor(doc).labels[frame.id]??label:label;
    }
    if(kind==="month"){const [y,m]=(doc.source?.[key]||"").split("-");return y&&m?`${y}년\n${Number(m)}월`:"";}
    if(kind==="field"&&key==="staff")return personText(fieldValue(doc,key));
    if(kind==="field")return frame.id==="insideChurch"?fieldValue(doc,key).replace(/^기독교대한성결교회\s+/,""):fieldValue(doc,key);
    if(kind==="source")return doc.source?.[key]||"";
    if(kind==="leader")return fieldValue(doc,"leader")?`인도자\n${fieldValue(doc,"leader")}`:"";
    if(kind==="sermon")return [doc.source?.sermon,doc.source?.scripture].filter(Boolean).join("\n");
    if(kind==="issue")return [dateLabel(doc.source?.date),fieldValue(doc,"issue")?`제${fieldValue(doc,"issue")}호`:""].filter(Boolean).join(" · ");
    return "";
  }
  function renderList(group,value,f,issues,columns=1) {
    if(!value)return 0;
    const lines=String(value||"").replace(/ +(?=(?:일시|장소|교재):)/g,"\n").split("\n");
    const columnSize=Math.ceil(lines.length/columns),width=(f.w-(columns-1)*7.5)/columns;
    const mainCount=lines.filter(t=>/^(?:[①-⑳]|\d+[.)])/.test(window.MindexInlineText.plain(t).trimStart())).length;
    let y=f.y,bottom=f.y,lastColumn=0,number=0,indented=false;
    lines.forEach((paragraph,index)=>{
      const col=Math.min(columns-1,Math.floor(index/columnSize));
      if(col!==lastColumn){y=f.y;lastColumn=col;indented=false;}
      const plain=window.MindexInlineText.plain(paragraph);
      const marker=plain.match(/^\s*(?:([①-⑳◈])|(\d{1,2})[.)])\s*(.*)$/);
      const detail=f.id==="news"&&/^\s*(?:-\s*)?(?:일시|장소|교재):/.test(plain);
      if(marker&&index>0&&y>f.y)y+=f.itemGap??(f.id==="news"?(mainCount>2?0:5):2.5);
      let skip=marker?plain.length-marker[3].length:0;
      const bodyRuns=copyRuns(marker?paragraph:paragraph.replace(/^　 /u,""),f.childrenReference&&f.id==="notices"?"children-notices":f.id,f.size).flatMap(run=>{
        const text=run.text.slice(skip);skip=Math.max(0,skip-run.text.length);
        return text?[{...run,text}]:[];
      });
      if(marker)indented=true;
      const label=marker?(marker[1]==="◈"?"◈":String.fromCodePoint(0x2460+number++)):"";
      const x=f.x+col*(width+7.5),size=detail?Math.max(7.5,f.size-2.5):f.size;
      if(marker)writeText(group,label,{...f,x,y,w:5,h:f.y+f.h-y,align:"center"},issues,f.id);
      y+=writeStyled(group,bodyRuns,{...f,x:x+(indented?7.5:0),y,w:width-(indented?7.5:0),h:f.y+f.h-y,size},issues,f.id);
      bottom=Math.max(bottom,y);
    });
    return bottom-f.y;
  }
  function appearanceDefaults(doc) {
    if(swissDesign(doc.settings?.design))return {rules:{allPageBars:true,hymnNumberSize:10,orderParenthesisSize:10,outlineNumberSize:10},frames:swissFrames(doc.settings.design),palette:{paper:"#FFFFFF",cover:"#FFFFFF",ink:"#171717",accent:swissAccent(swissDepartment(doc.settings.design)),soft:"#FFFFFF",peach:"#FFFFFF",line:"#808080",muted:"#808080"},assets:{logo:"",artwork:""}};
    if(doc.settings?.design==="children-forest")return undefined;
    if(doc.settings?.design==="youth-tov"){const {tovFrames,tovPalette,tovArtwork}=window.MindexBulletinForest;return {frames:tovFrames(),palette:tovPalette,assets:{logo:"",artwork:tovArtwork}};}
    const simple=doc.settings?.design==="simple",modern=simple||doc.settings?.design==="editorial";
    return {frames:defaultFrames(doc.settings?.design),palette:{paper:'#ffffff',cover:'#ffffff',ink:modern?(simple?'#272c29':'#234c43'):'#231f20',accent:modern?'#234c43':'#477953',soft:'#edf2ec',peach:'#f7eadb',line:'#dce2dd',muted:'#69746e'},assets:{logo:'',artwork:''}};
  }
  const appearanceFor=doc=>window.MindexBulletinForest.normalizeAppearance(doc.settings?.appearance,appearanceDefaults(doc));
  function renderAppearance(doc,result) {
    if(["children-forest","youth-tov"].includes(doc.settings?.design)||!doc.settings?.appearance)return result;
    const value=appearanceFor(doc),defaults=appearanceDefaults(doc),p=value.palette;
    const colors={paper:['#fff','#ffffff','white'],ink:['#231f20','#272c29','#222e29','#234c43'],accent:['#477953'],soft:['#edf2ec'],line:['#dce2dd'],muted:['#69746e']};
    for(const root of result.pages){
      for(const node of root.querySelectorAll('[fill],[stroke]'))for(const attr of ['fill','stroke']){
        const old=node.getAttribute(attr)?.toLowerCase();
        for(const [key,values] of Object.entries(colors))if(p[key].toLowerCase()!==defaults.palette[key]&&values.includes(old))node.setAttribute(attr,p[key]);
      }
      const front=root===result.pages[0],modern=['simple','editorial'].includes(doc.settings.design);
      if(front&&modern){
        const cover=svg('rect',{x:148.5,y:0,width:148.5,height:210,fill:p.cover});root.insertBefore(cover,root.children[1]||null);
        if(value.assets.artwork)root.insertBefore(svg('image',{href:new URL(value.assets.artwork,document.baseURI).href,x:158.5,y:112.5,width:128.5,height:32.5,preserveAspectRatio:'xMidYMid meet'}),root.children[2]||null);
      }
      if(front&&value.assets.logo){
        if(modern){
          const brand=root.querySelector('[data-frame-id="brand"]');
          if(brand){brand.querySelectorAll('text').forEach(n=>n.remove());const f=doc.frames.find(f=>f.id==='brand');brand.insertBefore(svg('image',{href:new URL(value.assets.logo,document.baseURI).href,x:f.x,y:f.y,width:f.w,height:f.h,preserveAspectRatio:'xMidYMid meet'}),brand.firstChild);}
          else {root.querySelectorAll(':scope > text').forEach(n=>n.remove());root.append(svg('image',{href:new URL(value.assets.logo,document.baseURI).href,x:158.5,y:40,width:128.5,height:37.5,preserveAspectRatio:'xMidYMid meet'}));}
        }else {const image=[...root.querySelectorAll('image')].find(n=>[logoPath,inkLogoPath,childrenLogoPath].some(path=>n.getAttribute('href')?.includes(path)));if(image)image.setAttribute('href',new URL(value.assets.logo,document.baseURI).href);}
      }
      if(value.assets.artwork&&!modern){const images=root.querySelectorAll(':scope > image[width="297"]');if(images.length)images.forEach(n=>n.setAttribute('href',new URL(value.assets.artwork,document.baseURI).href));else root.insertBefore(svg('image',{href:new URL(value.assets.artwork,document.baseURI).href,width:297,height:210,preserveAspectRatio:'xMidYMid slice'}),root.children[1]||null);}
    }
    return result;
  }
  function alignFrameContents(doc,result) {
    const frames=doc.frames.filter(f=>["top","middle","bottom"].includes(f.verticalAlign));
    if(!frames.length)return result;
    const measure=document.createElement("div");
    measure.style.cssText="position:fixed;left:-10000px;top:0;width:1123px;height:794px;visibility:hidden;pointer-events:none";
    measure.setAttribute("aria-hidden","true");document.body.append(measure);
    try{
      result.pages.forEach((root,page)=>{
        if(!frames.some(f=>f.page===page))return;
        measure.append(root);
        for(const f of frames.filter(f=>f.page===page)){
          const group=root.querySelector(`[data-frame-id="${f.id}"]`);if(!group)continue;
          const content=svg("g",{"data-frame-content":f.id});
          for(const node of [...group.children]){
            if(node.matches("[data-frame-hit],[data-resize]"))continue;
            // Full frame furniture stays fixed; rows, bullets and their cards move together.
            if(node.tagName.toLowerCase()==="rect"&&Number(node.getAttribute("width"))>=f.w&&Number(node.getAttribute("height"))>=f.h&&f.type!=="news")continue;
            content.append(node);
          }
          group.insertBefore(content,group.querySelector("[data-frame-hit]")||null);
          for(const image of content.querySelectorAll("image"))image.setAttribute("preserveAspectRatio",`x${f.align==="right"?"Max":f.align==="center"?"Mid":"Min"}Y${f.verticalAlign==="top"?"Min":f.verticalAlign==="bottom"?"Max":"Mid"} meet`);
          const box=content.getBBox();if(!box.height)continue;
          if(box.height>f.h+.01){if(!f.hidden)result.issues.add(f.id);continue;}
          const ratio=f.verticalAlign==="bottom"?1:f.verticalAlign==="middle"?.5:0;
          const offset=f.y+(f.h-box.height)*ratio-box.y;
          if(Math.abs(offset)>.0001)content.setAttribute("transform",`translate(0 ${Number(offset.toFixed(4))})`);
        }
        measure.replaceChildren();
      });
    }finally{measure.remove();}
    return result;
  }
  function renderPages(doc,mode,selected) {
    if(swissDesign(doc.settings?.design))return renderSwiss(doc,mode,selected);
    if(doc.settings?.design==="simple")doc=simpleFlow(doc);
    const result=alignFrameContents(doc,renderAppearance(doc,renderPageContent(doc,mode,selected)));
    // Advertising frames must not cover other populated copy on the same page.
    const frames=doc.frames.filter(f=>!f.hidden&&['news','notices','welcome','newsTitle','events','eventsTitle','eventsMonth','staff'].includes(f.id)&&String(boundText(doc,f)).trim());
    for(let i=0;i<frames.length;i++)for(let j=i+1;j<frames.length;j++){
      const a=frames[i],b=frames[j];
      if(a.page!==b.page||!['news','notices','welcome'].some(id=>a.id===id||b.id===id))continue;
      if(Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>.1&&Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>.1){
        result.issues.add(a.id);result.issues.add(b.id);
      }
    }
    return result;
  }
  function renderPageContent(doc,mode,selected) {
    if(["children-forest","youth-tov"].includes(doc.settings?.design))return window.MindexBulletinForest.render(doc,mode,selected,{svg,text:writeText,styled:writeStyled,value:fieldValue,bound:boundText,order:orderRowsForDisplay,person:personText,personRuns,scheduleLine,wrap,MM,list:renderList,runs:value=>window.MindexInlineText.runs(String(value||"")).map(r=>({text:r.text,...(r.bold?{weight:700}:{})}))});
    if(["simple","editorial"].includes(doc.settings?.design))return renderEditorial(doc,mode,selected);
    const issues=new Set(); const pages=[];
    for(let page=0;page<2;page++) {
      const root=svg("svg",{viewBox:"0 0 297 210",class:"bulletin-sheet",role:"img","aria-label":page?"주보 안쪽":"주보 겉면"});
      const theme=doc.settings?.theme||"",background=backgroundFor(doc);
      if(background)root.append(svg("image",{href:new URL(background.url,document.baseURI).href,width:297,height:210,preserveAspectRatio:"xMidYMid slice",...(page?{transform:"translate(297 0) scale(-1 1)"}:{})}));
      else root.append(svg("rect",{width:297,height:210,fill:theme==="ink"?"#202b35":"#fff"}));
      const ink=doc.settings?.design==="ink"||(!doc.settings?.design||doc.settings.design==="auto")&&inkLayout(doc.source?.date);
      for(const x of ink?[0]:[5,153.5])root.append(svg("rect",{x,y:10,width:ink?297:138.5,height:190,fill:"white","fill-opacity":1}));
      if(page===0)root.append(svg("image",{href:new URL(doc.source?.department==="children"?childrenLogoPath:ink?inkLogoPath:logoPath,document.baseURI).href,x:doc.source?.department==="children"?172.75:170,y:doc.source?.department==="children"?53.75:67.5,width:doc.source?.department==="children"?100:105,height:doc.source?.department==="children"?85.89:72.5}));
      for(const f of doc.frames.filter(f=>f.page===page&&(!f.hidden||mode==="layout"))) {
        const group=svg("g",{"data-frame-id":f.id}),frameIssues=f.hidden?new Set():issues;
        if(doc.source?.department==="children"&&["website","address","insideChurch","issue","meeting","insideBrand"].includes(f.id)&&String(boundText(doc,f)||"").trim()){
          const left=["website","address","insideChurch"].includes(f.id),right=["issue","meeting","insideBrand"].includes(f.id);
          const x=left?f.x-2.5:f.x+f.w+2.5,y=f.y+1;
          if((left||right)&&x>=1&&x<=296&&y>=0&&y+3<=210)group.append(svg("path",{
            d:`M${x} ${y}v3 M${x-1} ${y+1}h2`,stroke:"#231f20","stroke-width":.5,fill:"none","data-children-corner":f.id}));
        }
        if(f.type==="reading") {
          const lines=boundText(doc,f).split("\n").filter(Boolean),rows=Math.ceil(lines.length/2),w=(f.w-7.5)/2;
          const step=rows>4?7.5:25/MM;
          lines.forEach((text,i)=>{const x=f.x+Math.floor(i/rows)*(w+7.5),y=f.y+(i%rows)*step;
            group.append(svg("rect",{x,y:y+1,width:3,height:3,fill:"none",stroke:"#333","stroke-width":.2}));
            const parts=text.match(/^(\d+월 \d+일) \(([^)]+)\) [·–-] (.+)$/);
            const runs=parts?[{text:parts[1]+" "},{text:`(${parts[2]==="일"?"주일":parts[2]})`,size:Math.max(7.5,f.size-2.5)},{text:" – "+parts[3],weight:700}]:[{text}];
            writeStyled(group,runs,{...f,x:x+5,y,w:w-5,h:step},frameIssues,f.id);
          });
          if(rows*step>f.h+.01)frameIssues.add(f.id);
        } else if(doc.source?.department==="children"&&f.id==="monthlyTheme"){
          const lines=boundText(doc,f).split("\n");
          writeStyled(group,lines.map((text,i)=>({text:(i?"\n":"")+text,size:i?Math.max(7.5,f.size-2.5):f.size,weight:i?500:400,...(!i?{family:"MindexChildrenTheme"}:{})})),{...f,leading:15},frameIssues,f.id);
        } else if(doc.source?.department==="children"&&f.id==="memoryReference"){
          const value=boundText(doc,f),parts=value.match(/^(.+?)\s+(\d+):(\d+(?:[–-]\d+)?)$/);
          writeStyled(group,parts?[{text:parts[1],weight:700},{text:`\n${parts[2]}장 ${parts[3]}절`,size:Math.max(7.5,f.size-2.5)}]:[{text:value}],{...f,leading:15},frameIssues,f.id);
        } else if(doc.source?.department==="children"&&f.id==="readingHelp"){
          writeStyled(group,[{text:"잠들기 전,\n"},{text:"잠언 읽기!",size:f.size+2.5,weight:700}],{...f,h:12.5,leading:15},frameIssues,f.id);
        } else if(doc.source?.department==="children"&&f.id==="readingFooter"){
          const reading=doc.frames.find(r=>r.id==="readingPlan"),rows=Math.ceil(fieldValue(doc,"readingPlan").split("\n").filter(Boolean).length/2);
          const extended=rows>4&&reading;
          const box=extended?{...f,y:Math.max(f.y,reading.y+rows*7.5),size:10,h:7.5}:f;
          writeText(group,extended?"부모님께 확인받고, 선생님께 달란트 받자!":"부모님께 확인받고,\n선생님께 달란트 받자!",box,frameIssues,f.id);
        } else if(f.type==="rules") {
          for(let y=0;y<=f.h;y+=7.5)group.append(svg("line",{x1:f.x,y1:f.y+y,x2:f.x+f.w,y2:f.y+y,stroke:"#555","stroke-width":.15}));
        } else if(f.binding.startsWith("month:")) {
          const [year,month]=boundText(doc,f).split("\n");
          writeStyled(group,[{text:year||""},{text:month?"\n"+month:"",size:f.size+2.5,weight:700}],f,frameIssues,f.id);
        } else if(f.binding==="leader") {
          const leader=fieldValue(doc,"leader");
          const people=doc.source?.department==="children"?String(leader||"").split(/(\s*\/\s*)/).flatMap(part=>part.includes("/")?[{text:part,size:f.size+2.5}]:personRuns(part,f.size+2.5,f.size)):personRuns(leader,f.size+2.5);
          if(leader)writeStyled(group,[{text:"인도자\n",size:f.size},...people],{...f,leading:15},frameIssues,f.id);
        } else if(["church","welcome","verse"].includes(f.id)) {
          const kind=doc.source?.department==="children"&&f.id==="welcome"?"children-welcome":f.id,runs=copyRuns(boundText(doc,f),kind,f.size);
          writeStyled(group,runs,{...f,...(kind==="children-welcome"&&runs.some(r=>r.size>f.size)?{leading:f.size+2.5}:{})},frameIssues,f.id);
        } else if(f.binding==="sermon") {
          writeText(group,doc.source?.sermon,{...f,h:7.5},frameIssues,f.id);
          writeText(group,Object.hasOwn(doc.fields,"sermonReference")?fieldValue(doc,"sermonReference"):fieldValue(doc,"sermonReference")||doc.source?.scripture,{...f,y:f.y+7.5,h:f.h-7.5,size:Math.max(7.5,f.size-2.5),weight:500},frameIssues,f.id);
        } else if(f.type==="list") {
          if(f.id==="outline"&&fieldValue(doc,"outlineTitle"))writeText(group,fieldValue(doc,"outlineTitle"),{...f,y:f.y-15,w:45,h:10,size:17.5,weight:700},frameIssues,f.id);
          renderList(group,boundText(doc,f),{...f,childrenReference:doc.source?.department==="children"},frameIssues,f.id==="outline"?(doc.settings.outlineColumns||doc.source?.outlineColumns||1):1);
        } else if(f.type==="staff") {
          const value=boundText(doc,f),pairs=value.split(/\n|\s*·\s*/).filter(Boolean);
          const parsed=pairs.map(t=>t.match(/^(위임목사|담당 교역자|회장|총무|서기|회계|부장)\s+(.+)$/));
          if(parsed.every(Boolean)&&(parsed.length===6||(doc.source?.department==="children"&&parsed.length===4)))parsed.forEach((row,i)=>{
            const col=(f.w-7.5)/2,x=f.x+(i%2)*(col+7.5),y=f.y+Math.floor(i/2)*(doc.source?.department==="children"?15:7.5);
            writeText(group,row[1],{...f,x,y,w:col,h:7.5},frameIssues,f.id);
            writeText(group,row[2],{...f,x,y,w:col,h:7.5,align:"right"},frameIssues,f.id);
          });else writeText(group,value,f,frameIssues,f.id);
        } else if(f.type==="events") {
          let y=f.y;
          for(const line of String(boundText(doc,f)).split("\n").filter(Boolean)) {
            const {date,time,title:body,explicit}=scheduleLine(line);
            if(!date){y+=writeText(group,body,{...f,y,h:f.y+f.h-y},frameIssues,f.id)+2.5;continue;}
            const labelWidth=explicit?65:30,bodyX=labelWidth+5,bodyWidth=f.w-bodyX;
            if(bodyWidth<10){frameIssues.add(f.id);continue;}
            const h=Math.max(7.5,Math.max(wrap(body,bodyWidth,f.size).length,wrap([date,time].filter(Boolean).join(" "),labelWidth,f.size).length)*snap(f.size*1.2)/MM+2.5);
            if(time)writeStyled(group,[{text:date+" ",weight:700},{text:time,size:Math.max(7.5,f.size-2.5)}],{...f,y,w:labelWidth,h},frameIssues,f.id);
            else writeText(group,date,{...f,y,w:labelWidth,h},frameIssues,f.id);
            writeText(group,body,{...f,x:f.x+bodyX,y,w:bodyWidth,h,align:"right",weight:700},frameIssues,f.id);y+=h;
            if(y>f.y+f.h+.01)frameIssues.add(f.id);
          }
        } else if(f.type==="order") {
          const list=orderRowsForDisplay(doc.source).map(row=>({...row,person:personText(row.label==="광고"?fieldValue(doc,"announcer"):row.person)})),inner=f.w-60;
          if(inner<10){frameIssues.add(f.id);root.append(group);continue;}
          const leading=snap(f.size*1.2)/MM;
          const cellCounts=list.map(row=>[wrap(row.label,30,f.size,f.weight,f.family).length,wrap(row.content,inner,f.size,700,f.family).length,wrap(row.person,30,f.size,f.weight,f.family).length]);
          const counts=cellCounts.map(cells=>Math.max(...cells));
          const rowLeading=list.map(row=>["찬양","찬송"].includes(row.label)&&row.content.includes("\n")?Math.max(leading,25/MM):leading);
          const used=counts.reduce((sum,n,i)=>sum+n*rowLeading[i],0),gap=list.length>1?Math.max(2.5,(f.h-2.5-used)/(list.length-1)):0;
          let y=f.y;
          list.forEach((row,i)=>{
            const height=counts[i]*rowLeading[i],base={...f,y,h:height+2.5,leading:rowLeading[i]*MM};
            const baseline=cell=>Math.ceil((y*MM+f.size)/TOKENS.baseline)*TOKENS.baseline/MM+(counts[i]-cellCounts[i][cell])*rowLeading[i]/2;
            const printLabel=row.label==="봉헌찬양"?"봉헌":row.label;
            const letters=printLabel.replace(/\s/g,"");
            if(letters.length>1&&letters.length<=5) [...letters].forEach((letter,j)=>writeText(group,letter,{...base,baselineY:baseline(0),x:f.x+j*27.5/(letters.length-1),w:6},frameIssues,f.id));
            else writeText(group,row.label,{...base,baselineY:baseline(0),w:30},frameIssues,f.id);
            const songRuns=row.content.split("\n").flatMap((text,i)=>{
              const hymn=["찬양","찬송"].includes(row.label)?text.match(/^(\d+) (.+)$/):null;
              return hymn?[{text:(i?"\n":"")+hymn[1],size:Math.max(7.5,f.size-2.5),weight:500},{text:" "+hymn[2],weight:700}]:[{text:(i?"\n":"")+text,weight:700}];
            });
            writeStyled(group,songRuns,{...base,baselineY:baseline(1),x:f.x+30,w:inner,align:"center",weight:700},frameIssues,f.id);
            const personLetters=Array.from(row.person.replace(/\s/g,""));
            if(!/\s/.test(row.person)&&personLetters.length>1&&personLetters.length<=6)personLetters.forEach((letter,j)=>writeText(group,letter,{...base,baselineY:baseline(2),x:f.x+f.w-30+j*25/(personLetters.length-1),w:5,align:"right"},frameIssues,f.id));
            else writeText(group,row.person,{...base,baselineY:baseline(2),x:f.x+f.w-30,w:30,align:"right"},frameIssues,f.id);
            y+=height+(i<list.length-1?gap:0);
          });
          if(y>f.y+f.h+.01)frameIssues.add(f.id);
        } else if(f.type==="prayers") {
          const list=doc.source?.prayers||[],left=Math.floor(list.length/2),col=(f.w-5)/2;
          if(col<=38.5){frameIssues.add(f.id);root.append(group);continue;}
          list.forEach((r,i)=>{
            const x=f.x+(i>=left?col+5:0),y=f.y+(i>=left?i-left:i)*10;
            writeText(group,shortDate(r.date),{...f,x,y,w:27.5,h:10},frameIssues,f.id);
            if(r.next){group.append(svg("rect",{x:x+29,y:y+2,width:9,height:4,rx:2,fill:"white",stroke:"#555","stroke-width":.2}));
              writeText(group,"NEXT",{...f,x:x+29,y:y+1,w:9,h:7.5,size:7.5,align:"center"},frameIssues,f.id);}
            writeStyled(group,personRuns(r.person,f.size),{...f,x:x+38.5,y,w:col-38.5,h:10,align:"right"},frameIssues,f.id);
            if(y+10>f.y+f.h+.01)frameIssues.add(f.id);
          });
        } else writeText(group,boundText(doc,f),{...f,color:doc.source?.department!=="children"&&(f.y<10||f.y>=200)&&(background||theme==="ink")?"#fff":"#231f20"},frameIssues,f.id);
        if(mode==="layout") {
          group.append(svg("rect",{class:`bulletin-frame-hit${selected===f.id?" is-selected":""}`,x:f.x,y:f.y,width:f.w,height:f.h,
            fill:"transparent",stroke:selected===f.id?"#477953":"#47795380","stroke-width":.25,"data-frame-hit":f.id}));
          if(selected===f.id)group.append(svg("rect",{class:"bulletin-resize",x:f.x+f.w-1.5,y:f.y+f.h-1.5,width:3,height:3,fill:"#477953","data-resize":f.id}));
        }
        root.append(group);
      }
      pages.push(root);
    }
    return {pages,issues};
  }

  const isRecord=value=>!!value&&typeof value==="object"&&!Array.isArray(value);
  function editorFields(value={}) {
    const result={};
    for(const key of Object.keys(fields)){
      const entry=value?.[key];
      if(!isRecord(entry))continue;
      const config={};
      if(typeof entry.label==="string"&&entry.label.trim()&&entry.label.length<=80)config.label=entry.label.trim();
      if(typeof entry.visible==="boolean")config.visible=entry.visible;
      if(Object.keys(config).length)result[key]=config;
    }
    return result;
  }
  function normalizeSnapshot(value={}) {
    const values={},settings={},frames=defaultFrames(value?.settings?.design),months={},inherited={common:{},months:{}};
    if(!isRecord(value))value={};
    for(const key of Object.keys(fields))if(typeof value.fields?.[key]==="string")values[key]=value.fields[key];

    for(const key of ["eventsMonth","rosterMonth"])if(validMonth(value.settings?.[key]))settings[key]=value.settings[key];
    if(typeof value.settings?.theme==="string")settings.theme=value.settings.theme;
    settings.compactOrder=value.settings?.compactOrder!==false;
    settings.archiveReference=value.settings?.archiveReference!==false;
    if(swissDesign(value.settings?.design)||["auto","ink","panels","editorial","simple","children","children-forest","youth-tov"].includes(value.settings?.design))settings.design=value.settings.design;
    for(const [key,min,max] of [["lineHeight",1.2,1.9],["itemGap",1,8],["orderPadding",1,5]])if(Number.isFinite(value.settings?.[key])&&value.settings[key]>=min&&value.settings[key]<=max)settings[key]=value.settings[key];
    if(Object.values(TEMPLATE_KEYS).includes(value.settings?.templateKey)){settings.templateKey=value.settings.templateKey;settings.templateRevision=Number(value.settings.templateRevision)||0;}
    if(isRecord(value.settings?.appearance))settings.appearance=appearanceFor({settings:value.settings});
    if(settings.design==="youth-tov"&&settings.appearance?.labels.tovOutlineTitle==="말씀 이해"){
      settings.appearance.labels.tovOutlineTitle="설교 요점";
    }
    if(isRecord(value.settings?.editorFields))settings.editorFields=editorFields(value.settings.editorFields);
    if(isRecord(value.settings?.templateBaseline)){
      const base=value.settings.templateBaseline;
      const normalized=normalizeSnapshot({settings:{...base.settings,templateBaseline:null},frames:base.frames});
      settings.templateBaseline={settings:normalized.settings,frames:normalized.frames};
    }
    if([1,2].includes(value.settings?.outlineColumns))settings.outlineColumns=value.settings.outlineColumns;
    for(const f of frames){
      let patch=Array.isArray(value.frames)?value.frames.find(p=>isRecord(p)&&p.id===f.id):null;
      if(patch&&settings.design==="youth-tov"&&(
        f.id==="outline"&&patch.x===224&&patch.y===44&&patch.w===50&&patch.h===112
        ||f.id==="tovOutlineTitle"&&patch.x===224&&patch.y===33&&patch.w===50&&patch.h===8
      ))patch={...patch,x:f.x,w:f.w};
      if(patch&&value.settings?.design==="children"){
        const old=legacyChildrenFrames().find(p=>p.id===f.id);
        // Upgrade only an untouched old default; preserve every custom frame.
        if(old&&["x","y","w","h","size","align"].every(key=>patch[key]===old[key])&&!patch.hidden&&!["top","middle","bottom"].includes(patch.verticalAlign))patch=null;
      }
      // Only migrate the original Tov illustration box. Custom artwork or
      // geometry keeps the placement selected in the saved issue.
      if(patch&&settings.design==="youth-tov"&&f.id==="tovArtwork"
        &&patch.x===181.5&&patch.y===111&&patch.w===82.5&&patch.h===74
        &&!patch.hidden&&!patch.verticalAlign
        &&(!settings.appearance?.assets.artwork||settings.appearance.assets.artwork===window.MindexBulletinForest.tovArtwork)){
        patch={...patch,x:f.x,y:f.y,w:f.w,h:f.h};
      }
      if(!patch)continue;
      for(const key of ["x","y","w","h","size"]){
        const n=patch[key];
        if(typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=297&&(key!=="size"||TOKENS.fontSizes.includes(n)))f[key]=n;
      }
      f.w=Math.max(10,Math.min(297,f.w));f.h=Math.max(5,Math.min(210,f.h));
      f.x=Math.min(f.x,297-f.w);f.y=Math.min(f.y,210-f.h);
      if([400,500,700,800].includes(patch.weight))f.weight=patch.weight;
      if(bulletinFonts(settings.design).some(([family])=>family===patch.family))f.family=patch.family;
      if(f.family==="Paperlogy")f.weight=800;
      else if(f.family==="MindexChildrenTheme")f.weight=400;
      else if(f.weight===400)f.weight=500;
      f.hidden=patch.hidden===true;if(["left","center","right"].includes(patch.align))f.align=patch.align;
      if(["top","middle","bottom"].includes(patch.verticalAlign))f.verticalAlign=patch.verticalAlign;
    }
    for(const [month,text] of Object.entries(isRecord(value.months)?value.months:{}))if(validMonth(month)&&typeof text==="string")months[month]=text;
    for(const key of profileKeys)if(typeof value.inherited?.common?.[key]==="string")inherited.common[key]=value.inherited.common[key];
    for(const [month,text] of Object.entries(isRecord(value.inherited?.months)?value.inherited.months:{}))if(validMonth(month)&&typeof text==="string")inherited.months[month]=text;
    return {fields:values,settings,frames,months,inherited,sourceSnapshot:normalizeSourceSnapshot(value.sourceSnapshot)};
  }
  function readLocal(key) {
    try{return JSON.parse(window.MINDEX_SERVER_STORAGE?.getItem("local",key)||"null");}catch{return null;}
  }
  function bulletinDrafts(key){
    return [key,key+":recovery",...(window.MINDEX_SERVER_STORAGE?.keys?.("local")||[]).filter(k=>k.startsWith(key+":draft:")||k.startsWith(key+":recovery:"))]
      .map(readLocal).filter(v=>isRecord(v)&&[1,2,3].includes(v.version)&&isRecord(v.fields)&&Array.isArray(v.frames))
      .sort((a,b)=>(Number(b.savedAt)||0)-(Number(a.savedAt)||0));
  }
  const draftSignature=value=>JSON.stringify(normalizeSnapshot(value));
  function restore(scope,id) {
    const key=`mindex.bulletin.v1:${scope}:${id}`,saved=bulletinDrafts(key)[0];
    const hasLocal=isRecord(saved)&&[1,2,3].includes(saved.version);
    const value=normalizeSnapshot(hasLocal?saved:{});
    if(saved?.version===1&&!Object.hasOwn(value.settings,"theme"))value.settings.theme="26-A5.png";
    return {key,...value,hasLocal,savedAt:Number(saved?.savedAt)||0,source:null,history:[],future:[],revision:0,dirty:false,saving:false,backupUnavailable:false};
  }
  // Only history and handoff need detached values. Compare live fields synchronously.
  function snapshotFields(doc) {
    return {fields:doc.fields,settings:doc.settings||{},frames:doc.frames,months:doc.months||{},
      inherited:doc.inherited||{common:{},months:{}},sourceSnapshot:doc.sourceSnapshot||null};
  }
  function snapshot(doc){return clone(snapshotFields(doc));}
  function snapshotSignature(doc){return JSON.stringify(snapshotFields(doc));}

  const weeklySourceKeys=["leader","praiseLeader","worshipLeader","announcer","sermon","scripture","news","notices","welcome","outline","outlineTitle","sermonReference","liturgical","liturgicalSeason","commemoration","monthlyTheme","memoryVerse","memoryReference","readingPlan","issue"];
  function normalizeSourceSnapshot(value) {
    if(!isRecord(value)||typeof value.serviceId!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value.date||""))return null;
    const weekly={};for(const key of weeklySourceKeys)if(typeof value.weekly?.[key]==="string")weekly[key]=value.weekly[key];
    if(!Array.isArray(value.weekly?.order)||!value.weekly.order.every(r=>isRecord(r)&&["id","label","content","person"].every(k=>typeof r[k]==="string")))return null;
    weekly.order=value.weekly.order.map(r=>Object.fromEntries(["id","label","content","person"].map(k=>[k,r[k]])));
    weekly.outlineColumns=value.weekly.outlineColumns===2?2:1;
    weekly.archiveReference=value.weekly.archiveReference===true;
    const rosters={};
    for(const [month,rows] of Object.entries(isRecord(value.rosters)?value.rosters:{}))if(validMonth(month)&&Array.isArray(rows)&&rows.every(r=>isRecord(r)&&/^\d{4}-\d{2}-\d{2}$/.test(r.date||"")&&typeof r.person==="string"))rosters[month]=rows.map(r=>({date:r.date,person:r.person,next:r.next===true}));
    return {serviceId:value.serviceId,date:value.date,weekly,rosters};
  }
  function captureSource(doc) {
    if(!doc.source?.id)return null;
    const source=doc.source,weekly=Object.fromEntries(weeklySourceKeys.map(k=>[k,source[k]||""]));
    Object.assign(weekly,{order:clone(source.order||[]),outlineColumns:source.outlineColumns||1,archiveReference:!!source.archiveReference});
    const rosters=clone(doc.sourceSnapshot?.rosters||{});
    if(validMonth(source.rosterMonth))rosters[source.rosterMonth]=clone(source.prayers||[]);
    return normalizeSourceSnapshot({serviceId:source.id,date:source.date,weekly,rosters});
  }
  function applySourceSnapshot(source,value) {
    const saved=normalizeSourceSnapshot(value);
    if(!saved||saved.serviceId!==source.id||saved.date!==source.date)return source;
    if(source.date>="2026-11-22"){
      // Preserve the issued announcement entry when a historical default fills a blank live source.
      if(source.department==="young-adult"&&source.date<"2027-01-01"&&source.announcementAssigneeIsDefault&&Object.hasOwn(saved.weekly,"announcer")){
        return {...source,announcer:saved.weekly.announcer};
      }
      return source;
    }
    const result={...source,...clone(saved.weekly)};
    // Older snapshots kept the order row but missed titles on native praise links.
    result.order = result.order.map(row => !row.content && source.linkedPraiseTitles?.[row.id]
      ? {...row, content:source.linkedPraiseTitles[row.id]} : row);
    if(source.offeringVideoRows?.length){
      const prayerIndex=result.order.findIndex(row=>row.label==="봉헌기도");
      const missing=source.offeringVideoRows.filter(video=>!result.order.some(row=>row.id===video.id||row.label===video.label));
      if(prayerIndex>=0&&missing.length)result.order.splice(prayerIndex,0,...clone(missing));
    }
    if(saved.rosters[source.rosterMonth])result.prayers=clone(saved.rosters[source.rosterMonth]);
    return result;
  }
  const TEMPLATE_KEY="young-adult-2027";
  const TEMPLATE_KEYS=Object.freeze({"young-adult":TEMPLATE_KEY,children:"children-forest",youth:"youth-tov"});
  const templateKeyFor=doc=>TEMPLATE_KEYS[doc?.source?.department]||TEMPLATE_KEY;
  const templateTitle=doc=>({children:"어린이부",youth:"청소년부","young-adult":"청년부"}[doc?.source?.department]||"청년부")+" 공통 양식";
  function templateValue(doc) {
    const layout=storedValue(doc).layout,department=doc.source?.department||"young-adult";
    return {title:templateTitle(doc),department,effective_from:"2026-11-01",
      layout:{...layout,appearance:appearanceFor(doc),compactOrder:doc.settings.compactOrder!==false},
      common:Object.fromEntries(profileKeys.map(key=>[key,key==="staff"?rawFieldValue(doc,key):fieldValue(doc,key)]))};
  }
  function normalizeTemplate(row) {
    if(!row||row.template_key!==TEMPLATE_KEYS[row.department]||!Number.isInteger(row.revision)||row.revision<1||!isRecord(row.layout)||!isRecord(row.common))throw new Error("공통 양식 저장 데이터를 확인해 주세요.");
    const normalized=normalizeSnapshot({fields:row.common,settings:{...row.layout,theme:row.layout.background},frames:row.layout.frames});
    if(swissDesign(normalized.settings.design)&&swissDepartment(normalized.settings.design)!==row.department)throw new Error("부서 공통 양식의 지면을 확인해 주세요.");
    if(row.department==="children"&&!["children","children-forest","swiss-children"].includes(normalized.settings.design)||row.department==="young-adult"&&["children","children-forest","youth-tov"].includes(normalized.settings.design)||row.department==="youth"&&!["youth-tov","simple","swiss-youth"].includes(normalized.settings.design))throw new Error("부서 공통 양식의 지면을 확인해 주세요.");
    return {...row,layout:{...row.layout,...normalized.settings,design:normalized.settings.design||"simple",frames:normalized.frames},common:Object.fromEntries(profileKeys.filter(k=>typeof row.common[k]==="string").map(k=>[k,row.common[k]]))};
  }
  function applyAnnualLayout(target,layout){
    if(target.revision||target.hasLocal)return;
    const same=target.settings.design===layout.design;
    const base=same?target.frames:defaultFrames(layout.design);
    if(!same){
      const logo=target.settings.appearance?.assets?.logo;
      delete target.settings.appearance;
      if(logo)target.settings.appearance={assets:{logo}};
    }
    const frames=base.map(frame=>({...frame,...layout.frames.find(p=>p.id===frame.id)}));
    const normalized=normalizeSnapshot({settings:{...target.settings,design:layout.design},frames});
    target.settings.design=normalized.settings.design;
    target.frames=normalized.frames;
    if(["children-forest","youth-tov"].includes(layout.design)){
      target.settings.appearance=appearanceFor(target);
      for(const patch of layout.frames)if(typeof patch.hidden==="boolean"){
        const frame=target.frames.find(f=>f.id===patch.id);
        if(frame){target.settings.appearance.visible[frame.id]=!patch.hidden;frame.hidden=false;}
      }
    }
  }
  function applyTemplate(doc,row,{common=true}={}) {
    row=normalizeTemplate(row);
    if(doc.source?.department&&doc.source.department!==row.department)throw new Error("다른 부서의 공통 양식은 적용할 수 없습니다.");
    const value=normalizeSnapshot({settings:{...row.layout,theme:row.layout.background},frames:row.layout.frames});
    Object.assign(doc.settings,value.settings,{templateKey:row.template_key,templateRevision:row.revision});
    doc.frames=value.frames;
    doc.settings.editorFields=clone(value.settings.editorFields||{});
    if(common){
      doc.sharedCommon={...row.common};doc.sharedCommonRevision=row.revision;
      doc.inherited.common={...doc.inherited.common,...row.common};
    }
    doc.settings.templateBaseline={settings:clone(value.settings),frames:clone(value.frames)};
  }
  function followTemplate(doc,row) {
    row=normalizeTemplate(row);
    if(doc.source?.department!==row.department)throw Error("다른 부서의 공통 양식은 적용할 수 없습니다.");
    if((doc.sharedCommonRevision||0)>row.revision)return false;
    const incoming=normalizeSnapshot({settings:{...row.layout,theme:row.layout.background},frames:row.layout.frames});
    const sameDesign=doc.settings.design===incoming.settings.design;
    // A date chooses the initial design. Later edits belong to that design,
    // including already-issued weeks, never to a different saved design.
    const canFollowLayout=sameDesign||(!doc.revision&&!doc.hasLocal&&doc.source?.date>=row.effective_from);
    const commonChanged=JSON.stringify(doc.sharedCommon)!==JSON.stringify(row.common);
    if(!canFollowLayout){
      if(doc.source?.date<row.effective_from)return false;
      doc.sharedCommon={...row.common};doc.sharedCommonRevision=row.revision;
      doc.inherited.common={...doc.inherited.common,...row.common};
      return commonChanged;
    }
    const before=JSON.stringify([doc.settings,doc.frames,doc.inherited.common]);
    const next=clone(incoming.settings);
    for(const key of ["eventsMonth","rosterMonth","archiveReference"])delete next[key];
    Object.assign(doc.settings,next,{templateKey:row.template_key,templateRevision:row.revision,
      templateBaseline:{settings:clone(incoming.settings),frames:clone(incoming.frames)}});
    doc.frames=clone(incoming.frames);
    doc.sharedCommon={...row.common};doc.sharedCommonRevision=row.revision;
    doc.inherited.common={...doc.inherited.common,...row.common};
    return commonChanged||before!==JSON.stringify([doc.settings,doc.frames,doc.inherited.common]);
  }
  function storedValue(doc) {
    const {theme,compactOrder,eventsMonth,rosterMonth}=doc.settings;
    const common=Object.fromEntries(profileKeys.filter(key=>Object.hasOwn(doc.fields,key)).map(key=>[key,doc.fields[key]]));
    const months=clone(doc.months||{}),month=eventsMonth||doc.source?.eventsMonth;
    if(validMonth(month)&&Object.hasOwn(doc.fields,"eventsText"))months[month]=doc.fields.eventsText;
    const inherited={common:Object.fromEntries(profileKeys.map(key=>[key,fieldValue(doc,key)])),months:clone(doc.inherited?.months||{})};
    if(validMonth(month)&&!doc.source?.monthlySchedule?.revision)inherited.months[month]=fieldValue(doc,"eventsText");
    return {content:{templateKey:doc.settings.templateKey,templateRevision:doc.settings.templateRevision,templateBaseline:clone(doc.settings.templateBaseline||null),fields:{...clone(doc.fields),...(doc.source?.automaticIssue?{issue:fieldValue(doc,"issue")}:{})},eventsMonth,rosterMonth,compactOrder:compactOrder!==false,archiveReference:doc.settings.archiveReference!==false,sourceSnapshot:captureSource(doc),months,inherited,reuse:{common:doc.settings.templateKey?{}:common,months}},
      layout:{...(doc.settings.editorFields?{editorFields:clone(doc.settings.editorFields)}:{}),...(doc.settings.appearance?{appearance:clone(doc.settings.appearance)}:{}),lineHeight:doc.settings.lineHeight,itemGap:doc.settings.itemGap,orderPadding:doc.settings.orderPadding,background:backgroundKey(theme),frames:clone(doc.frames),outlineColumns:doc.settings.outlineColumns||doc.source?.outlineColumns||1,design:doc.settings.design&&doc.settings.design!=="auto"?doc.settings.design:inkLayout(doc.source?.date)?"ink":"panels"}};
  }
  function applyStored(doc,row) {
    if(!row||!Number.isInteger(row.revision)||row.revision<1||!isRecord(row.content)||!isRecord(row.layout)
      ||(row.layout.frames!==undefined&&!Array.isArray(row.layout.frames)))throw new Error("주보 저장 데이터 형식을 확인해 주세요.");
    const value=normalizeSnapshot({fields:row.content.fields,settings:{...row.content,lineHeight:row.layout.lineHeight,itemGap:row.layout.itemGap,orderPadding:row.layout.orderPadding,theme:row.layout.background,outlineColumns:row.layout.outlineColumns,design:row.layout.design,appearance:row.layout.appearance,editorFields:row.layout.editorFields},frames:row.layout.frames,months:row.content.months,inherited:row.content.inherited,sourceSnapshot:row.content.sourceSnapshot});
    Object.assign(doc,value,{revision:row.revision,dirty:false,history:[],future:[]});
  }

  function mount(host,options) {
    function useCurrentLayout(target){
      const department=target.source?.department;
      if(!options.currentLayouts||!TEMPLATE_KEYS[department]||target.settings.design==="swiss-"+department)return;
      target.settings.design="swiss-"+department;
      target.frames=defaultFrames(target.settings.design);
      delete target.settings.appearance;
      delete target.settings.templateBaseline;
    }
    function editorTemplate(row){
      const value=normalizeTemplate(row);
      if(!options.currentLayouts||swissDesign(value.layout.design))return value;
      const design="swiss-"+value.department;
      return {...value,layout:{design,frames:defaultFrames(design)}};
    }
    const controller=new AbortController(),signal=controller.signal;
    let doc,mode="content",selected="news",loading=false,assetLoaded=false,error="",serial=0,saveError="",printError="",printing=false,issues=new Set();
    const documents=options.documents||new Map(),disclosureState=new Map();
    let templateRow=null,templateError="",sourceRefreshError="",templateSession=null,templateDraft=null;
    const templateDrafts=new Map(),templateKey=()=>templateKeyFor(templateSession?.weekly||doc);
    const on=(target,event,fn,options={})=>target.addEventListener(event,fn,{...options,signal});
    host.innerHTML=`<section class="bulletin-workbench" aria-label="주보 편집">
      <header class="bulletin-toolbar">
      <select aria-label="주보 예배" data-bulletin-service>${options.services.map(s=>`<option value="${escape(s.id)}">${escape(s.label)}</option>`).join("")}</select>
      <button type="button" data-bulletin-template-edit hidden>부서 기본값</button><button type="button" data-bulletin-template-exit hidden>주보로 돌아가기</button><span class="bulletin-spacer"></span><div class="bulletin-history" role="group" aria-label="편집 기록">
      <button type="button" data-bulletin-undo aria-label="주보 실행 취소" title="실행 취소"><i data-lucide="undo-2"></i></button><button type="button" data-bulletin-redo aria-label="주보 다시 실행" title="다시 실행"><i data-lucide="redo-2"></i></button></div>
      <button type="button" data-bulletin-save><span>저장</span></button><button class="bulletin-primary" type="button" data-bulletin-print disabled><span>인쇄 / PDF</span></button></header>
      <div class="bulletin-meta"><div class="bulletin-status" role="status"></div><details class="bulletin-source-actions"><summary>복구</summary><button type="button" data-bulletin-local title="서버에 보관된 복구 초안을 불러옵니다">임시 초안</button><button type="button" data-bulletin-reload title="DB에 저장한 주보 내용과 양식을 다시 불러옵니다">저장본 불러오기</button></details></div>
      <div class="bulletin-body"><aside class="bulletin-inspector" aria-label="주보 편집 도구">
      <div class="bulletin-modes" role="group" aria-label="편집 방식"><button type="button" data-bulletin-mode="content">내용</button><button type="button" data-bulletin-mode="layout">양식</button></div>
      <div class="bulletin-properties"></div></aside><section class="bulletin-preview" aria-label="인쇄 미리보기"><div class="bulletin-preview-head"><div class="bulletin-page-nav" role="group" aria-label="주보 면 이동"><button type="button" data-bulletin-page="0">겉면</button><button type="button" data-bulletin-page="1">안쪽</button></div>
      <div class="bulletin-zoom" role="group" aria-label="미리보기 배율"><button type="button" data-zoom="-10" aria-label="미리보기 축소">−</button><button type="button" data-zoom="0" title="너비에 맞추기" aria-label="너비에 맞추기">90%</button><button type="button" data-zoom="10" aria-label="미리보기 확대">+</button></div></div><div class="bulletin-canvas" tabindex="0" aria-label="주보 페이지"></div></section></div></section>`;
    const root=host.firstElementChild,q=selector=>root.querySelector(selector);
    window.lucide?.createIcons({root});
    function showPage(index){
      const canvas=q(".bulletin-canvas"),page=canvas.querySelectorAll(".bulletin-sheet")[index];
      if(page)canvas.scrollTo({top:canvas.scrollTop+page.getBoundingClientRect().top-canvas.getBoundingClientRect().top-15,behavior:"instant"});
      pageNavigation();
    }
    root.querySelectorAll("[data-bulletin-page]").forEach(button=>on(button,"click",()=>showPage(Number(button.dataset.bulletinPage))));
    let previewWidth=90;
    const zoom=q(".bulletin-zoom");
    on(zoom,"click",event=>{
      const button=event.target.closest("[data-zoom]");
      if(!button)return;
      const step=Number(button.dataset.zoom),canvas=q(".bulletin-canvas");
      const current=q('[data-bulletin-page][aria-current="page"]');
      const page=canvas.querySelectorAll(".bulletin-sheet")[Number(current?.dataset.bulletinPage)||0];
      const offset=()=>page.getBoundingClientRect().top-canvas.getBoundingClientRect().top;
      const top=page?offset():0;
      previewWidth=step?Math.max(50,Math.min(100,previewWidth+step)):100;
      canvas.style.setProperty("--preview-width",previewWidth+"%");
      zoom.children[0].disabled=previewWidth===50;
      zoom.children[1].textContent=previewWidth+"%";
      zoom.children[2].disabled=previewWidth===100;
      if(page)canvas.scrollTop+=offset()-top;
      pageNavigation();
    });
    function pageNavigation(){
      const canvas=q(".bulletin-canvas"),bounds=canvas.getBoundingClientRect();
      const pages=[...canvas.querySelectorAll(".bulletin-sheet")];
      const head=q(".bulletin-page-nav");
      head.style.display=pages.length>1&&canvas.scrollHeight>canvas.clientHeight+1?"":"none";
      const areas=pages.map(page=>{const r=page.getBoundingClientRect();return Math.max(0,Math.min(r.bottom,bounds.bottom)-Math.max(r.top,bounds.top));});
      const current=areas.length?areas.indexOf(Math.max(...areas)):-1;
      root.querySelectorAll("[data-bulletin-page]").forEach((button,i)=>{
        button.disabled=loading||!assetLoaded||!pages[i];
        if(i===current)button.setAttribute("aria-current","page");else button.removeAttribute("aria-current");
      });
    }
    on(q(".bulletin-canvas"),"scroll",pageNavigation);
    const previewResize=new ResizeObserver(pageNavigation);previewResize.observe(q(".bulletin-canvas"));
    function loadProfile(date) {
      let versions=[];try{versions=JSON.parse(window.MINDEX_SERVER_STORAGE?.getItem("local",`mindex.bulletin.profiles:${options.scope}`)||"[]");}catch{}
      const profile={};
      if(Array.isArray(versions))for(const v of versions.filter(v=>v&&typeof v.date==="string"&&v.date<=date).sort((a,b)=>a.date.localeCompare(b.date)))
        for(const k of profileKeys)if(typeof v.fields?.[k]==="string")profile[k]=v.fields[k];
      return profile;
    }
    function remember(before=snapshot(doc)){doc.history.push(before);if(doc.history.length>50)doc.history.shift();doc.future=[];}
    async function writeLocal(target,key,value) {
      target.backupPending=true;status();
      try{
        if(!window.MINDEX_SERVER_STORAGE?.ready)throw Error("서버 보관 연결이 필요합니다.");
        await window.MINDEX_SERVER_STORAGE.setItem("local",key,JSON.stringify(value));
        target.backupUnavailable=false;return true;
      }catch(error){target.backupUnavailable=true;throw error;}
      finally{target.backupPending=false;status();}
    }
    function backup(target=doc){
      const savedAt=Date.now(),value=snapshot(target);
      target.backupSignature=draftSignature(value);target.backupPending=true;
      const accepted=window.MINDEX_SERVER_STORAGE?.queue("local",target.sessionDraftKey||(target.sessionDraftKey=target.key+":draft:"+crypto.randomUUID()),JSON.stringify({version:3,...value,savedAt,...(templateSession&&target===doc?{templateDirty:target.dirty,templateRevision:target.revision}:{})}));
      if(!accepted){target.backupPending=false;target.backupUnavailable=true;}
      if(target.dirty)window.MINDEX_DRAFT_HANDOFF?.publish(templateSession&&target===doc?'bulletin-template':'bulletin',templateSession&&target===doc?templateKey():String(target.id),{schema:1,revision:target.revision,value},target.source?.title||'주보 초안');
      status();
    }
    async function retainRecovery(target,value) {
      const preserved=normalizeSnapshot(value);
      const previous=readLocal(target.key+":recovery");
      if(previous)await writeLocal(target,target.key+":recovery:"+crypto.randomUUID(),previous);
      await writeLocal(target,target.key+":recovery:"+crypto.randomUUID(),{version:3,...preserved,savedAt:Date.now()});
      await writeLocal(target,target.key+":recovery",{version:3,...preserved,savedAt:Date.now()});
      target.localDraft=preserved;
    }
    function recoveryChoices(){
      if(!doc)return [];
      const seen=new Set([draftSignature(doc)]);
      return [...bulletinDrafts(doc.key),...(doc.localDraft?[doc.localDraft]:[])].filter(value=>{
        const signature=draftSignature(value);if(seen.has(signature))return false;seen.add(signature);return true;
      });
    }
    function reviewLocalDraft(){
      const choices=recoveryChoices();if(!choices.length||loading||doc.saving)return;
      const target=doc,request=serial,before=draftSignature(doc);
      const dialog=document.createElement('dialog');dialog.className='editor-draft-review';dialog.setAttribute('aria-label','주보 임시 초안 확인');
      const title=document.createElement('h2');title.textContent='주보 임시 초안 확인';dialog.append(title);
      const note=document.createElement('p');note.textContent='현재 입력과 선택한 초안을 보관한 뒤 편집창에 복구합니다. 저장본은 바뀌지 않습니다.';dialog.append(note);
      const select=document.createElement('select');select.setAttribute('aria-label','복구할 주보 초안');
      choices.forEach((value,i)=>{const option=document.createElement('option');option.value=String(i);option.textContent=value.savedAt?new Date(value.savedAt).toLocaleString('ko-KR'):'기존 초안 · 보관 시각 정보 없음';select.append(option)});dialog.append(select);
      const columns=document.createElement('div');columns.className='editor-draft-preview';dialog.append(columns);
      const previewText=value=>Object.entries(value.fields||{}).map(([key,text])=>`${fields[key]||key}\n${text}`).join('\n\n')+`\n\n배치 ${value.frames?.length||0}개 · 배경 ${value.settings?.theme||'기본'}`;
      const field=(label,value)=>{const l=document.createElement('label');l.textContent=label;const t=document.createElement('textarea');t.readOnly=true;t.setAttribute('aria-label',label);t.value=previewText(value);l.append(t);columns.append(l);return t};
      field('현재 입력',target);const incoming=field('복구할 내용',choices[0]);select.onchange=()=>incoming.value=previewText(choices[Number(select.value)]);
      const message=document.createElement('p');message.setAttribute('role','status');dialog.append(message);
      const actions=document.createElement('div');actions.className='editor-draft-actions';dialog.append(actions);
      const close=document.createElement('button');close.className='btn secondary';close.textContent='닫기';close.onclick=()=>dialog.close();actions.append(close);
      const apply=document.createElement('button');apply.className='btn primary';apply.textContent='편집창에 복구';actions.append(apply);
      const unchanged=()=>dialog.open&&doc===target&&request===serial&&!signal.aborted&&!loading&&!target.saving&&!printing&&!printSession&&!options.remoteBlocked?.()&&draftSignature(target)===before;
      apply.onclick=async()=>{
        if(!unchanged()){message.textContent='현재 입력이나 화면이 바뀌었습니다. 닫고 다시 확인해 주세요.';return}
        apply.disabled=true;select.disabled=true;
        try{
          const selected=normalizeSnapshot(choices[Number(select.value)]);
          await retainRecovery(target,selected);
          if(!unchanged())throw Error('입력이 바뀌어 현재 내용을 유지했습니다.');
          await retainRecovery(target,snapshot(target));
          if(!unchanged())throw Error('입력이 바뀌어 현재 내용을 유지했습니다.');
          remember();Object.assign(target,selected);useCurrentLayout(target);persist();properties();preview();status();dialog.close();
        }catch(e){message.textContent=e.message;}finally{apply.disabled=false;select.disabled=false;}
      };
      dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
    }
    function persist(){doc.dirty=true;doc.saveError="";saveError="";printError="";backup();}
    async function editTemplate(){
      if(loading||doc?.saving||templateSession)return;
      if(!options.loadTemplate||!options.saveTemplate){saveError="공통 양식 DB 연결이 필요합니다.";status();return;}
      const weekly=doc;loading=true;status();
      try{
        const key=templateKey();templateDraft=templateDrafts.get(key)||null;
        const row=await options.loadTemplate(key);if(signal.aborted||doc!==weekly)return;
        templateRow=row?editorTemplate(row):null;
        if(templateDraft&&!templateDraft.dirty)templateDraft=null;
        templateSession={weekly,mode};
        const value=templateRow||{template_key:templateKey(),revision:1,...templateValue(weekly)};
        doc=templateDraft||{...weekly,...normalizeSnapshot(snapshot(weekly)),key:`mindex.bulletin.template:${options.scope}:${templateKey()}`,sessionDraftKey:null,history:[],future:[],dirty:!templateRow,revision:templateRow?.revision||0,saveError:"",saving:false,localDraft:null};
        if(!templateDraft){applyTemplate(doc,value);doc.fields={...value.common};doc.profile={};doc.sourceSnapshot=null;}
        if(!templateDraft){
          const saved=bulletinDrafts(doc.key).find(v=>v.templateDirty!==undefined);
          if(saved?.templateDirty&&saved?.templateRevision===(templateRow?.revision||0)){Object.assign(doc,normalizeSnapshot(saved));doc.dirty=true;}
        }
        doc.source={...weekly.source,linkedWorship:false};doc.backgrounds=weekly.backgrounds;
        useCurrentLayout(doc);
        templateDraft=doc;templateDrafts.set(key,doc);assetLoaded=false;await readyBackground(doc);assetLoaded=true;mode="layout";saveError=doc.saveError||"";templateError="";
      }catch(e){saveError=e.message;}finally{loading=false;properties();preview();status();}
    }
    function exitTemplate(){
      if(!templateSession||loading||doc.saving)return;
      endDrag();templateDraft=doc;templateDrafts.set(templateKey(),doc);doc=templateSession.weekly;mode=templateSession.mode;templateSession=null;saveError=doc.saveError||"";properties();void designImages(doc);status();void refreshTemplateRemote();
    }
    async function saveTemplate(){
      const target=doc;if(!templateSession||target.saving||loading||error)return false;
      endDrag();const value=templateValue(target),before=snapshotSignature(target);target.saving=true;saveError="";status();
      if(templateRow?.effective_from)value.effective_from=templateRow.effective_from;
      try{
        await readyBackground({...target,...JSON.parse(before)});
        const row=normalizeTemplate(await options.saveTemplate(templateKey(),value,target.revision));
        templateRow=row;target.revision=row.revision;target.settings.templateRevision=row.revision;
        // Revision metadata is not an edit; preserve any edits made while saving.
        const current=snapshot(target);current.settings.templateRevision=JSON.parse(before).settings.templateRevision;
        target.dirty=JSON.stringify(current)!==before;target.saveError="";backup(target);
        for(const weekly of documents.values())if(weekly.source?.department===row.department)followTemplate(weekly,row);
        return !target.dirty;
      }catch(e){target.dirty=true;target.saveError=e.message;saveError=e.message;return false;}
      finally{target.saving=false;if(!signal.aborted&&doc===target)status();}
    }
    let memoryRequest=null;
    async function loadMemoryVerse(input){
      const target=doc, raw=input.value, previous=fieldValue(target,"memoryVerse");
      const hint=q("[data-memory-status]");
      if(!hint)return;
      hint.textContent="본문을 불러오는 중…";
      try{
        const {reference,text}=await options.lookupMemoryVerse(raw);
        if(!input.isConnected||target!==doc||input.value!==raw||controller.signal.aborted)return;
        if(previous!==fieldValue(target,"memoryVerse")){
          hint.textContent="직접 수정한 본문을 유지했습니다.";return;
        }
        remember();
        input.value=target.fields.memoryReference=reference;
        const body=q('[data-bulletin-field="memoryVerse"]');
        if(String(previous).replace(/\s+/g,"").normalize()!==text.replace(/\s+/g,"").normalize()){
          target.fields.memoryVerse=text;
          if(body)body.value=text;
        }
        hint.textContent="본문과 줄바꿈을 직접 편집할 수 있습니다.";
        fitInputs();persist();preview();
      }catch(err){
        if(input.value===raw)hint.textContent=err.message||"성구를 확인해 주세요.";
      }
    }
    async function save(){
      if(memoryRequest){
        const current=doc;
        await memoryRequest;
        if(current!==doc||controller.signal.aborted)return false;
      }
      if(templateSession)return saveTemplate();
      const target=doc;if(!target||target.saving||loading||error||!target.dbLoaded)return false;
      endDrag();
      if(!target.dirty&&target.revision)return true;
      const value=storedValue(target),before=snapshotSignature(target);target.saving=true;target.saveError="";saveError="";status();
      try{
        if(!options.saveDraft)throw new Error("주보 DB 저장 연결이 필요합니다.");
        const row=await options.saveDraft(target.id,value,target.revision);
        target.revision=row.revision;target.dirty=snapshotSignature(target)!==before;
        if(!target.dirty){target.sourceSnapshot=value.content.sourceSnapshot;target.settings.outlineColumns=value.layout.outlineColumns;target.settings.design=value.layout.design;}
        backup(target);return !target.dirty;
      }catch(e){target.saveError=e.message;if(doc===target)saveError=e.message;target.dirty=true;return false;}
      finally{target.saving=false;window.dispatchEvent(new CustomEvent("mindex-bulletin-save-settled",{detail:target}));}
    }
    async function saveAnnouncement() {
      const target=doc,draft=target.newsDraft;
      if(!draft||target.newsSaving)return;
      if(projectionBlocked()){target.newsError="다른 작업 또는 송출이 끝난 뒤 광고를 다시 저장해 주세요.";status();return;}
      target.newsSaving=true;target.newsError="";status();
      try{
        const news=await options.saveAnnouncement(target.id,draft.id,draft.before,draft.value.trim());
        target.source={...target.source,news,announcements:[target.source.welcome,news,target.source.notices].filter(Boolean).join("\n")};
        delete target.newsDraft;
      }catch(e){target.newsError=e.message;}
      finally{
        target.newsSaving=false;
        if(doc===target&&!signal.aborted){properties();preview();status();}
      }
    }
    function monthlyScheduleDraft(target=doc) {
      return target?.scheduleDrafts?.get(target.source?.eventsMonth);
    }
    function editMonthlySchedule(events) {
      const month=doc.source.eventsMonth;
      doc.scheduleDrafts??=new Map();
      const existing=monthlyScheduleDraft();
      doc.scheduleDrafts.set(month,{events,revision:existing?.revision??doc.source.monthlySchedule.revision});
      doc.scheduleError="";
      fitInputs();status();
    }
    async function saveMonthlySchedule() {
      const target=doc,draft=monthlyScheduleDraft(target),month=target.source.eventsMonth;
      if(!draft||target.scheduleSaving||loading||projectionBlocked())return;
      target.scheduleSaving=true;target.scheduleError="";status();
      try{
        const row=await options.saveMonthlySchedule(month,draft.events,draft.revision);
        target.scheduleDrafts.delete(month);
        for(const weekly of documents.values()){
          if(weekly.source?.eventsMonth===month&&(weekly.source.monthlySchedule?.revision||0)<=row.revision)
            weekly.source={...weekly.source,monthlySchedule:row};
        }
      }catch(e){target.scheduleError=e.message;}
      finally{
        target.scheduleSaving=false;
        if(doc===target&&!signal.aborted){properties();preview();}
      }
    }
    on(window,"mindex-bulletin-save-settled",event=>{if(event.detail===doc){saveError=doc.saveError||"";status();}});
    on(root,"mindex-bulletin-save",event=>{const result=save();if(event.detail)event.detail.result=result;});
    on(window,"mindex-server-state-settled",()=>{if(!signal.aborted)status()});
    function status(){
      if(doc?.backupPending){
        const confirmed=readLocal(doc.sessionDraftKey||doc.key);
        if(confirmed?.savedAt&&draftSignature(confirmed)===(doc.backupSignature||draftSignature(doc))){doc.savedAt=confirmed.savedAt;doc.backupPending=false;doc.backupUnavailable=false;}
      }

      const text=error||saveError||printError||(loading?"저장된 예배 자료를 불러오는 중…":!assetLoaded?"글꼴과 이미지를 준비하는 중…":
        issues.size?`영역 넘침·겹침: ${[...issues].map(frameLabel).join(", ")}`:"");
      q(".bulletin-status").textContent=[text,`${templateSession?"공통 양식 편집":"이번 주 편집"} · ${doc?.newsSaving?"광고 저장 중…":doc?.newsDraft?"광고 미저장":doc?.saving?"저장 중…":doc?.dirty?"수정 중":doc?.revision?"저장됨":"저장 전"}`,templateSession?"":templateError,sourceRefreshError,doc?.backupUnavailable?"서버 초안 보관 실패":doc?.backupPending?"서버 초안 보관 중":""].filter(Boolean).join(" · ");
      q(".bulletin-status").hidden=!q(".bulletin-status").textContent;
      q(".bulletin-status").dataset.state=error||saveError||printError||doc?.backupUnavailable?"error":issues.size?"warning":loading||!assetLoaded?"loading":"saved";
      q("[data-bulletin-print]").disabled=printing||printSession||loading||!!doc?.newsDraft||!!doc?.newsSaving||!assetLoaded||!!error||!doc?.source?.order.length||issues.size>0;
      q("[data-bulletin-undo]").disabled=loading||!doc?.history.length;
      q("[data-bulletin-redo]").disabled=loading||!doc?.future.length;
      q("[data-bulletin-save]").disabled=loading||!!error||!!doc?.saving||!doc?.dbLoaded||(!doc?.dirty&&!!doc?.revision);
      const saveLabel=q("[data-bulletin-save] span"),saveText=doc?.saving?"저장 중…":templateSession?"공통 양식 저장":"주보 저장";
      if(saveLabel.textContent!==saveText)saveLabel.textContent=saveText;
      q("[data-bulletin-save]").setAttribute("aria-busy",String(!!doc?.saving));
      q("[data-bulletin-print] span").textContent=printing?"인쇄 준비 중…":"인쇄 / PDF";
      q("[data-bulletin-reload]").disabled=loading||!!doc?.saving||!!templateSession;
      q("[data-bulletin-service]").disabled=loading||!!templateSession;
      q("[data-bulletin-template-edit]").hidden=!!templateSession||!TEMPLATE_KEYS[doc?.source?.department]||!options.loadTemplate;
      q("[data-bulletin-template-edit]").disabled=loading||!!doc?.saving;
      q("[data-bulletin-template-exit]").hidden=!templateSession;
      q("[data-bulletin-template-exit]").disabled=loading||!!doc?.saving;
      q(".bulletin-source-actions").hidden=!!templateSession;
      if(error||saveError)q(".bulletin-source-actions").open=true;
      pageNavigation();
      q("[data-bulletin-local]").hidden=!!templateSession||!recoveryChoices().length;
      q("[data-bulletin-local]").disabled=loading||!!doc?.saving;
      root.querySelectorAll(".bulletin-properties input,.bulletin-properties select,.bulletin-properties textarea,.bulletin-properties button").forEach(el=>el.disabled=loading||(!doc?.dbLoaded&&!!error));
      const news=q("[data-bulletin-news]");
      if(news){
        news.disabled=loading||!!doc.newsSaving||!!error;
        q("[data-bulletin-news-save]").disabled=news.disabled||!doc.newsDraft||!!doc.saving;
        q("[data-bulletin-news-reset]").hidden=!doc.newsError||!doc.newsDraft;
        q("[data-bulletin-news-status]").textContent=doc.newsError||(doc.newsSaving?"광고 저장 중…":doc.newsDraft?"광고 수정 중":"이번 주 예배와 주보에 함께 반영됩니다.");
      }
      const scheduleInput=q("[data-bulletin-shared-schedule]"),scheduleSave=q("[data-bulletin-shared-schedule-save]");
      if(scheduleInput){
        scheduleInput.disabled||=!!doc.scheduleSaving;
        scheduleSave.disabled=loading||!!doc.scheduleSaving||!monthlyScheduleDraft();
        q("[data-bulletin-shared-schedule-reset]").disabled=loading||!!doc.scheduleSaving||!monthlyScheduleDraft();
        q("[data-bulletin-shared-schedule-reset]").hidden=!monthlyScheduleDraft();
        q("[data-bulletin-shared-schedule-status]").textContent=doc.scheduleError||(doc.scheduleSaving?"공통 일정 저장 중…":monthlyScheduleDraft()?"공통 일정 수정 중":doc.source?.monthlySchedule?.revision?"공통 일정 저장됨":"공통 일정 미등록");
      }
      options.onStateChange?.();
    }
    function preview(){
      if(!doc||!assetLoaded){status();return;}
      const rendered=renderPages(doc,mode,selected);issues=rendered.issues;
      q(".bulletin-canvas").replaceChildren(...rendered.pages);status();
    }
    function fitInputs(){
      root.querySelectorAll('.bulletin-properties textarea').forEach(input=>{
        if(!input.getClientRects().length)return;
        input.style.height='auto';
        input.style.height=`${input.scrollHeight+2}px`;
      });
    }
    const inputResize=new ResizeObserver(()=>fitInputs());inputResize.observe(q('.bulletin-inspector'));
    root.addEventListener('toggle',fitInputs,{capture:true,signal});
    function properties(){
      const followsLayout=!!(!templateSession&&options.loadTemplate&&doc?.settings.templateKey&&templateRow?.layout.design===doc.settings.design);
      q(".bulletin-modes").hidden=followsLayout;
      if(followsLayout)mode="content";
      root.querySelectorAll("[data-bulletin-mode]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.bulletinMode===mode)));
      const p=q(".bulletin-properties"),sections=[...p.querySelectorAll("details[data-bulletin-section]")];
      if(sections.length&&p.dataset.documentId&&p.dataset.sectionsReady==="true")disclosureState.set(p.dataset.documentId,{...disclosureState.get(p.dataset.documentId),...Object.fromEntries(sections.map(el=>[el.dataset.bulletinSection,el.open]))});
      if(!doc){p.replaceChildren();return;}
      if(mode==="content") {
        const child=doc.source?.department==="children",tov=["youth-tov","swiss-youth"].includes(doc.settings.design);
        const field=key=>key==="issue"?`<div class="bulletin-connected" data-bulletin-auto-issue><span>호수 · 자동 계수</span><strong>${escape(fieldValue(doc,key)||"—")}</strong></div>`:doc.settings.editorFields?.[key]?.visible===false||linkedWorshipField(doc,key)?"":`<label ${["news","outline","notices","welcome"].includes(key)?'data-inline-bold-editor':''}><span class="bulletin-field-label">${escape(doc.settings.editorFields?.[key]?.label||(key==="leader"&&swissDesign(doc.settings.design)?"예배 인도자":tov&&key==="staff"?"섬김이 · 임원진":fields[key]))}</span>${["issue","church","website","memoryReference"].includes(key)?
          `<input data-bulletin-field="${key}" value="${escape(fieldValue(doc,key))}" ${key==="issue"?'inputmode="numeric"':''}>`:
          `${["news","outline","notices","welcome"].includes(key)?'<button type="button" data-inline-bold-button aria-label="선택한 문구 굵게" title="굵게 (⌘B / Ctrl+B)"><b>B</b></button>':''}<textarea ${["news","outline","notices","welcome"].includes(key)?'data-inline-bold':''} data-bulletin-field="${key}" ${key==="news"?'data-announcement-numbered aria-describedby="bulletin-news-help"':''} rows="1">${escape(fieldValue(doc,key))}</textarea>`}${key==='leader'&&swissDesign(doc.settings.design)?`<small class="bulletin-input-help">찬양 인도자: ${escape(doc.source?.praiseLeader||'미입력')} · 운영 탭에서 연동</small>`:''}${key==="memoryReference"&&options.lookupMemoryVerse?'<small class="bulletin-input-help" data-memory-status role="status">성구 입력 후 Enter 또는 다른 칸으로 이동하면 본문을 불러옵니다.</small>':''}${key==="news"?'<small id="bulletin-news-help" class="bulletin-input-help">Enter 다음 번호 · Shift+Enter 이어 쓰기</small>':''}</label>`;
        if(templateSession){
          p.innerHTML=`<section class="bulletin-property-section"><h3>${escape(departmentName(doc.source.department))} 기본 문구</h3><p class="bulletin-help">같은 부서의 주보에 공통으로 적용됩니다.</p>${profileKeys.filter(key=>!linkedWorshipField(templateSession.weekly,key)).map(field).join("")}</section>`;
          fitInputs();return;
        }
        const shared=options.loadTemplate&&TEMPLATE_KEYS[doc.source?.department];
        const linked=doc.source?.linkedWorship;
        const targets=doc.source?.editTargets||{};
        const editor=linked&&doc.source.singleAnnouncement&&targets.announcements&&options.saveAnnouncement
          ?`<label data-inline-bold-editor><span class="bulletin-field-label">이번 주 광고</span><button type="button" data-inline-bold-button aria-label="선택한 광고 굵게"><b>B</b></button>
            <textarea data-inline-bold data-announcement-numbered data-bulletin-news aria-label="이번 주 광고">${escape(doc.newsDraft?.value??doc.source.news??"")}</textarea></label>
            <button type="button" data-bulletin-news-save>광고 저장</button>
            <button type="button" data-bulletin-news-reset hidden>예배 광고 다시 불러오기</button>
            <p role="status" class="bulletin-help" data-bulletin-news-status></p>`:"";
        const linkedRow=(key,label,value)=>`<div class="bulletin-linked-row" data-bulletin-linked="${key}"><div><span>${label}</span><strong>${escape(value||"미입력")}</strong></div>${options.onEditWorship&&targets[key]?`<button type="button" data-bulletin-edit-worship="${key}" aria-label="${label} 예배에서 편집">예배에서 편집</button>`:""}</div>`;
        const detail=(id,label,body)=>body?`<details class="bulletin-property-section" data-bulletin-section="${id}" ${id==="common"?"data-bulletin-common ":""}${window.MindexDisclosure?.attrs(["bulletin",doc.id,id])||""}><summary>${label}</summary>${body}</details>`:"";
        const weekly=(child?["coverTitle","news","monthlyTheme","memoryReference","memoryVerse","readingPlan"]:tov?["news","outline",...(!swissDesign(doc.settings.design)||!doc.frames.find(f=>f.id==="reflection")?.hidden?["reflection"]:[])]:["news","outline"]).map(field).join("");
        const common=profileKeys.filter(key=>(!child||key!=="brand")&&(!shared||Object.hasOwn(doc.fields,key))).map(field).join("");
        p.innerHTML=`<section class="bulletin-property-section" aria-label="이번 주 내용"><h3>이번 주</h3>${doc.source?.hasArchiveReference?`<label><input type="checkbox" data-bulletin-setting="archiveReference" ${doc.settings.archiveReference!==false?"checked":""}> 발행 원본의 담당·요점·위원표 사용</label>`:""}${weekly}${detail("weekly","담당·발행 정보",linked?field("issue")+linkedRow("leader","예배 인도자",fieldValue(doc,"leader")):["leader","issue","announcer",...(!child?["sermonReference","outlineTitle"]:[])].map(field).join(""))}</section>
          ${linked?`<section class="bulletin-property-section bulletin-linked-fields"><h3>예배 연동</h3>${linkedRow("announcements","광고·안내",doc.source.announcer)}${editor}${linkedRow("sermon","설교",doc.source.sermon)}${linkedRow("scripture","성경 본문",doc.source.scripture)}</section>`:""}
          <details class="bulletin-property-section" data-bulletin-section="monthly" ${window.MindexDisclosure?.attrs(["bulletin",doc.id,"monthly"])||""}><summary>${child?"월별 교회 일정":"월별 일정·예배 위원"}</summary>
          ${doc.source?.monthlySchedule&&options.saveMonthlySchedule
            ?`<label><textarea aria-label="월별 교회 일정" data-bulletin-shared-schedule maxlength="12000" placeholder="20일 (주일) 3부 예배 이후 | 제56회 사무총회">${escape(monthlyScheduleDraft()?.events??fieldValue(doc,"eventsText"))}</textarea></label>
              <button type="button" data-bulletin-shared-schedule-save>공통 일정 저장</button>
              <button type="button" data-bulletin-shared-schedule-reset hidden>공통 일정 다시 불러오기</button>
              <p class="bulletin-help" role="status" data-bulletin-shared-schedule-status></p>`
            :field("eventsText")}<div class="bulletin-number-grid">
          <label>교회 일정<input type="month" data-bulletin-setting="eventsMonth" value="${escape(doc.settings.eventsMonth||doc.source?.eventsMonth||"")}"></label>
          ${child?"":`<label>예배 위원<input type="month" data-bulletin-setting="rosterMonth" value="${escape(doc.settings.rosterMonth||doc.source?.rosterMonth||"")}"></label>`}</div></details>
          ${detail("common",shared?"이번 주 별도 문구":"공동체 문구",common&&`${common}${shared?'<button type="button" data-bulletin-common-reset>부서 기본값 사용</button>':""}`)}`;

      } else {
        const editableFrames=doc.frames;
        const f=editableFrames.find(f=>f.id===selected)||editableFrames[0];selected=f.id;
        p.innerHTML=`${templateSession?'<h3>'+escape(templateTitle(doc))+'</h3><p class="bulletin-help">새 주보에 사용할 양식입니다.</p><button type="button" data-bulletin-template-reload>공통 저장본 다시 불러오기</button>':""}${doc.settings.design==="simple"?`<div class="bulletin-number-grid">${[["lineHeight","줄간격",1.55,1.2,1.9,.05],["itemGap","광고 항목 간격 (mm)",3.5,1,8,.5],["orderPadding","예배 행 여백 (mm)",3,1,5,.5]].map(([k,label,fallback,min,max,step])=>`<label>${label}<input type="number" data-bulletin-setting="${k}" value="${doc.settings[k]??fallback}" min="${min}" max="${max}" step="${step}"></label>`).join("")}</div>`:""}<button type="button" data-bulletin-reset-layout title="문구는 유지하고 기본 배치로 되돌립니다.">배치 초기화</button><label>배경<select data-bulletin-setting="theme"><option value="auto" ${backgroundKey(doc.settings.theme)==="auto"?"selected":""}>자동 · 날짜/부서</option><option value="" ${doc.settings.theme===""?"selected":""}>배경 없음</option>${(doc.backgrounds||[]).map(({key})=>`<option value="${escape(key)}" ${backgroundKey(doc.settings.theme)===key?"selected":""}>${escape(key)}</option>`).join("")}${doc.settings.theme&&doc.settings.theme!=="auto"&&!(doc.backgrounds||[]).some(b=>b.key===backgroundKey(doc.settings.theme))?`<option value="${escape(doc.settings.theme)}" selected>기존 초안: ${escape(backgroundKey(doc.settings.theme))}</option>`:""}</select></label><label><input type="checkbox" data-bulletin-setting="compactOrder" ${doc.settings.compactOrder?"checked":""}> 인쇄용 순서로 간추리기</label><label>지면<select data-bulletin-setting="design"><option value="swiss-${doc.source?.department||'young-adult'}" ${swissDesign(doc.settings.design)?'selected':''}>공통 그리드 · ${departmentName(doc.source?.department)}</option>${(doc.source?.department==="children"?[["children-forest","어린이부 · 작은 숲"],["children","어린이부 · 기존 양식"]]:doc.source?.department==="youth"?[["youth-tov","청소년부 · 토브"],["simple","청소년부 · 기본 양식"]]:[["simple","청년부 · 담백한 양식"],["editorial","2026년 10월"],["auto","기존 자동 양식"],["ink","연속 지면 · 검정 로고"],["panels","분리 지면 · 물결 로고"]]).map(([value,label])=>`<option value="${value}" ${(doc.settings.design||"auto")===value?"selected":""}>${label}</option>`).join("")}</select></label>${doc.source?.department==="children"?"":`<label>설교 요점 배치<select data-bulletin-setting="outlineColumns"><option value="1" ${(doc.settings.outlineColumns||doc.source?.outlineColumns||1)===1?"selected":""}>한 열</option><option value="2" ${(doc.settings.outlineColumns||doc.source?.outlineColumns)===2?"selected":""}>두 열</option></select></label>`}<label>편집 영역<select data-bulletin-frame>${editableFrames.map(f=>`<option value="${f.id}" ${f.id===selected?"selected":""}>${escape(frameLabel(f.id))} · ${f.page?"안쪽":"겉면"}</option>`).join("")}</select></label>
          <label><input type="checkbox" data-bulletin-hidden ${f.hidden||(["children-forest","youth-tov"].includes(doc.settings.design)&&appearanceFor(doc).visible[f.id]===false)?"":"checked"}> 출력에 표시</label><div class="bulletin-number-grid">`+
          [["x","가로 위치"],["y","세로 위치"],["w","너비"],["h","높이"]].map(([key,label])=>`<label>${label} (mm)<input type="number" step="2.5" data-bulletin-dimension="${key}" ${isFlowFrame(doc,f.id)&&["y","h"].includes(key)?'readonly title="내용에 따라 자동 계산"':""} value="${isFlowFrame(doc,f.id)?Number(simpleFlow(doc).frames.find(item=>item.id===f.id)[key].toFixed(2)):f[key]}"></label>`).join("")+`</div>
          <label>글자 크기 (pt)<select data-bulletin-dimension="size">${[...new Set([...TOKENS.fontSizes,f.size])].sort((a,b)=>a-b).map(n=>`<option ${f.size===n?"selected":""}>${n}</option>`).join("")}</select></label>
          ${f.type==="text"?`<label>글꼴<select data-bulletin-family>${bulletinFonts(doc.settings.design).map(([key,name])=>`<option value="${key}" ${(f.family||"MindexBulletin")===key?"selected":""}>${name}</option>`).join("")}</select></label><label>굵기<select data-bulletin-dimension="weight">${frameWeights(f.family).map(n=>`<option value="${n}" ${(f.weight||500)===n?"selected":""}>${n===400||n===500?"보통":n===700?"굵게":"아주 굵게"}</option>`).join("")}</select></label>`:""}
          <label>가로 정렬<select data-bulletin-align>${[["left","왼쪽"],["center","가운데"],["right","오른쪽"]].map(([v,t])=>`<option value="${v}" ${f.align===v?"selected":""}>${t}</option>`).join("")}</select></label>
          <label>세로 정렬<select data-bulletin-vertical-align>${[["","기존 배치"],["top","위쪽"],["middle","가운데"],["bottom","아래쪽"]].map(([v,t])=>`<option value="${v}" ${(f.verticalAlign||"")===v?"selected":""}>${t}</option>`).join("")}</select></label>
          <details class="bulletin-property-section" data-bulletin-section="layout-help" ${window.MindexDisclosure?.attrs(["bulletin",doc.id,"layout-help"])||""}><summary>편집 도움말</summary><p class="bulletin-help">드래그로 이동하고 모서리로 크기를 조절합니다. 방향키는 2.5mm씩 이동합니다.</p><p class="bulletin-help">광고·안내·일정·섬김이는 내용에 맞춰 자동 배치됩니다.</p><p class="bulletin-help">순서 간추리기는 준비·마침·교제·보조 성구와 고백 전문을 생략하고 같은 순서를 묶습니다.</p>${templateSession?'<p class="bulletin-help">광고·설교는 예시입니다. 11월부터 새 주보에 적용되며, 저장된 주보는 유지됩니다.</p>':""}</details>`;
      }
      if(mode==="layout"){
        if(swissDesign(doc.settings.design)){
          p.insertAdjacentHTML("afterbegin",'<p class="bulletin-help">공통 그리드 · 좌우 10mm · 제목 20/15pt · 본문 12.5pt · 보조 10pt. 각 부서 내용에 따라 공간을 자동 배분합니다.</p>');
          p.querySelectorAll('[data-bulletin-dimension],[data-bulletin-family],[data-bulletin-align],[data-bulletin-hidden],[data-bulletin-setting="outlineColumns"]').forEach(el=>{const editable=doc.settings.design==='swiss-youth'&&(selected==='reflection'&&el.hasAttribute('data-bulletin-hidden')||selected==='outline'&&el.dataset.bulletinDimension==='h');el.disabled=!editable;el.closest('label').hidden=!editable;});
        }
        const background=p.querySelector('[data-bulletin-setting="theme"]')?.closest('label');if(background)background.hidden=swissDesign(doc.settings.design)||["children-forest","youth-tov"].includes(doc.settings.design);
        p.insertAdjacentHTML("beforeend",window.MindexBulletinForest.controls(doc,selected,escape,appearanceDefaults(doc)));
        if(swissDesign(doc.settings.design))p.querySelectorAll('[data-bulletin-design-color]:not([data-bulletin-design-color="accent"]),[data-bulletin-design-label],[data-bulletin-design-image="artwork"],[data-bulletin-design-image-reset="artwork"]').forEach(el=>{(el.closest('label')||el).hidden=true;});
        const key=doc.frames.find(f=>f.id===selected)?.binding?.split(":")[1];
        const selectedField=Object.hasOwn(fields,key)?key:"outline";
        p.insertAdjacentHTML("beforeend",`<details class="bulletin-property-section" data-bulletin-section="editor-fields"><summary>입력칸 설정</summary><label>입력칸<select data-bulletin-editor-key>${Object.entries(fields).map(([key,label])=>`<option value="${key}" ${key===selectedField?"selected":""}>${escape(label)}</option>`).join("")}</select></label><label>입력칸 이름<input data-bulletin-editor-label maxlength="80" value="${escape(doc.settings.editorFields?.[selectedField]?.label||fields[selectedField])}"></label><label><input type="checkbox" data-bulletin-editor-visible ${doc.settings.editorFields?.[selectedField]?.visible!==false?"checked":""}> 입력칸 표시</label></details>`);

      }
      p.dataset.documentId=doc.id;
      p.dataset.sectionsReady=String(!!doc.source&&assetLoaded);
      const savedSections=disclosureState.get(doc.id);
      if(savedSections)for(const el of p.querySelectorAll("details[data-bulletin-section]"))if(Object.hasOwn(savedSections,el.dataset.bulletinSection))el.open=savedSections[el.dataset.bulletinSection];
      fitInputs();
    }
    async function load(id,force=false) {
      endDrag();
      q(".bulletin-canvas").replaceChildren();
      issues=new Set();
      const request=++serial;loading=true;assetLoaded=false;error="";saveError="";printError="";sourceRefreshError="";drag=null;
      if(!documents.has(id)){
        const fresh=restore(options.scope,id);fresh.id=id;
        if(fresh.hasLocal)fresh.localDraft=snapshot(fresh);
        const recovery=readLocal(fresh.key+":recovery");
        if(isRecord(recovery)&&isRecord(recovery.fields)&&Array.isArray(recovery.frames)
          &&(!fresh.hasLocal||(Number(recovery.savedAt)||0)>fresh.savedAt))fresh.localDraft=normalizeSnapshot(recovery);
        documents.set(id,fresh);
      }
      doc=documents.get(id);saveError=doc.saveError||"";const target=doc;q("[data-bulletin-service]").value=id;properties();status();
      try{
        // Start the independent template read alongside the draft. Only the
        // committed source can authorize applying it. Observe early rejections.
        const department=options.services.find(service=>service.id===id)?.department;
        const hint=TEMPLATE_KEYS[department];
        const pending=hint&&options.loadTemplate
          ? Promise.resolve().then(()=>options.loadTemplate(hint)).then(row=>({row}),error=>({error}))
          : null;
        if(!target.dbLoaded||force){
          if(!options.loadDraft)throw new Error("주보 DB 연결이 필요합니다.");
          const beforeRead=snapshotSignature(target);
          if(force&&target.dirty)await retainRecovery(target,snapshot(target));
          const row=await options.loadDraft(id);if(request!==serial||signal.aborted)return;
          if(snapshotSignature(target)!==beforeRead)throw Error("불러오는 동안 입력이 바뀌어 현재 입력을 유지했습니다.");
          if(row){
            // A draft identical to the canonical row is already safely stored.
            // Do not turn read-only entry into a recovery write or block it on storage.
            const stored={...target};applyStored(stored,row);
            if(target.localDraft&&draftSignature(target.localDraft)!==draftSignature(stored)&&!readLocal(target.key+":recovery"))await retainRecovery(target,target.localDraft);
            if(request!==serial||signal.aborted)return;
            if(snapshotSignature(target)!==beforeRead)throw Error("초안을 보관하는 동안 입력이 바뀌어 현재 입력을 유지했습니다.");
            applyStored(target,row);
          }else{target.dirty=true;target.revision=0;}
          target.dbLoaded=true;target.saveError="";saveError="";
        }
        const source=await options.loadSource(id,target.settings);if(request!==serial||signal.aborted)return;
        target.source=applySourceSnapshot(source,target.sourceSnapshot);
        useCurrentLayout(target);
        if(!target.settings.design&&source.date>="2026-11-22"&&!target.revision&&!target.hasLocal){target.settings.design="swiss-"+source.department;target.frames=defaultFrames(target.settings.design);}
        if(source.department==="children"&&!target.settings.design&&!target.revision&&!target.hasLocal){target.settings.design="children-forest";target.frames=defaultFrames("children-forest");}
        if(source.department==="youth"&&!target.settings.design&&!target.revision&&!target.hasLocal){target.settings.design="youth-tov";target.frames=defaultFrames("youth-tov");}
        if(!target.settings.design&&source.date>="2026-10-01"&&!target.revision&&!target.hasLocal){target.settings.design="simple";target.frames=defaultFrames("simple");}
        if(TEMPLATE_KEYS[source.department]&&options.loadTemplate){
          try{
            const key=templateKey();
            const result=pending&&hint===key ? await pending : {row:await options.loadTemplate(key)};
            if(request!==serial||signal.aborted)return;
            if(Object.hasOwn(result,"error"))throw result.error;
            const row=result.row;
            templateRow=row?editorTemplate(row):null;templateError="";
            if(templateRow&&!target.revision&&!target.hasLocal&&!target.settings.templateKey&&(options.currentLayouts||source.date>=templateRow.effective_from)){applyTemplate(target,templateRow);}
            else if(templateRow)followTemplate(target,templateRow);
          }catch(e){if(request!==serial||signal.aborted)return;templateError=e?.message||"공통 양식을 불러오지 못했습니다.";}
          target.templateChecked=true;
        }
        if(source.annualLayout&&!target.revision&&!target.hasLocal&&!templateError){
          applyAnnualLayout(target,source.annualLayout);
        }
        if(Object.hasOwn(target.fields,"eventsText")){target.months[source.eventsMonth]=target.fields.eventsText;delete target.fields.eventsText;}
        target.profile=target.revision||source.department==="youth"?{}:loadProfile(source.date);
        // Preserve explicitly saved legacy common copy as ordinary content when migrating.
        if(!target.revision&&!target.settings.templateKey&&source.department!=="children")for(const [key,value] of Object.entries(target.profile))if(!Object.hasOwn(target.fields,key))target.fields[key]=value;
        target.backgrounds=options.getBackgrounds?.()||[];await readyBackground(target);if(request!==serial||signal.aborted)return;assetLoaded=true;
      }catch(e){if(request===serial&&!signal.aborted)error=e.message||"자료를 불러오지 못했습니다.";}
      finally{if(request===serial&&!signal.aborted){loading=false;properties();preview();status();}}
    }
    function history(redo=false){
      if(loading||!doc?.dbLoaded)return;
      const from=redo?doc.future:doc.history,to=redo?doc.history:doc.future;
      if(!from.length)return;const sourceState=JSON.stringify([doc.settings,doc.sourceSnapshot]);to.push(snapshot(doc));Object.assign(doc,from.pop());useCurrentLayout(doc);persist();properties();preview();
      if(sourceState!==JSON.stringify([doc.settings,doc.sourceSnapshot])){if(templateSession)void designImages(doc);else void load(q("[data-bulletin-service]").value);}
    }
    function setDimension(f,key,value){
      if(swissDesign(doc.settings.design))return;
      if(isFlowFrame(doc,f.id)&&["y","h"].includes(key))return;
      if(key==="weight"){if([400,500,700,800].includes(value))f.weight=value;return;}
      if(key==="size"){if(TOKENS.fontSizes.includes(value))f.size=value;return;}
      const origin=key==="x"&&f.x>=TOKENS.fold?TOKENS.fold:0;
      value=snap(value-origin)+origin;
      if(key==="x")f.x=Math.max(0,Math.min(TOKENS.width-f.w,value));
      if(key==="y")f.y=Math.max(0,Math.min(TOKENS.height-f.h,value));
      if(key==="w")f.w=Math.max(10,Math.min(TOKENS.width-f.x,value));
      if(key==="h")f.h=Math.max(5,Math.min(TOKENS.height-f.y,value));
    }
    function changeAppearance(change){
      remember();doc.settings.appearance=appearanceFor(doc);
      change(doc.settings.appearance);persist();preview();
    }
    let imageRequest=0;
    async function designImages(target=doc){
      if(error&&!templateSession&&doc===target){await load(target.id);return;}
      const request=++imageRequest,settings=clone(target.settings);
      assetLoaded=false;printError="";status();
      try{await readyBackground({...target,settings});if(doc===target&&request===imageRequest){assetLoaded=true;preview();}}
      catch(e){if(doc===target&&request===imageRequest){printError=e.message;status();}}
    }
    on(root,"input",event=>{
      const t=event.target;
      if(t.matches("[data-bulletin-editor-label]")){
        const key=q("[data-bulletin-editor-key]").value;
        if(!t.value.trim())return;
        remember();doc.settings.editorFields=editorFields({...doc.settings.editorFields,[key]:{...doc.settings.editorFields?.[key],label:t.value}});
        persist();return;
      }
      if(t.dataset.bulletinDesignColor){changeAppearance(value=>{value.palette[t.dataset.bulletinDesignColor]=t.value;});return;}
      if(t.dataset.bulletinDesignLabel){changeAppearance(value=>{value.labels[t.dataset.bulletinDesignLabel]=t.value;});return;}
      if(event.target.hasAttribute("data-bulletin-news")){
        const value=event.target.value;
        const draft=doc.newsDraft||{id:doc.source.editTargets.announcements,before:doc.source.news||""};
        doc.newsDraft=value===draft.before?null:{...draft,value};
        doc.newsError="";fitInputs();status();return;
      }
      if(event.target.hasAttribute("data-bulletin-shared-schedule")){editMonthlySchedule(event.target.value);return;}
      const key=event.target.dataset.bulletinField;if(!key)return;
      remember();
      if(key==="eventsText"){doc.months[doc.source.eventsMonth]=event.target.value;delete doc.fields.eventsText;}
      else doc.fields[key]=event.target.value;
      fitInputs();persist();preview();
    });
    on(root,"keydown",event=>{
      if(event.target.dataset.bulletinField==="memoryReference"&&event.key==="Enter"&&!event.isComposing){
        event.preventDefault();event.target.blur();
      }
    });
    on(root,"change",event=>{
      const t=event.target;
      if(t.dataset.bulletinField==="memoryReference"&&options.lookupMemoryVerse&&t.value.trim()){
        const request=memoryRequest=loadMemoryVerse(t);
        request.finally(()=>{if(memoryRequest===request)memoryRequest=null;});
        return;
      }
      if(t.dataset.bulletinRule){const key=t.dataset.bulletinRule;if(swissDesign(doc.settings.design)&&['allPageBars','hymnNumberSize','orderParenthesisSize','outlineNumberSize'].includes(key))changeAppearance(value=>{value.rules[key]=key==='allPageBars'?t.checked:Number(t.value);});return;}
      if(t.matches("[data-bulletin-editor-key]")){
        q("[data-bulletin-editor-label]").value=doc.settings.editorFields?.[t.value]?.label||fields[t.value];
        q("[data-bulletin-editor-visible]").checked=doc.settings.editorFields?.[t.value]?.visible!==false;return;
      }
      if(t.matches("[data-bulletin-editor-visible]")){
        const key=q("[data-bulletin-editor-key]").value;
        remember();doc.settings.editorFields=editorFields({...doc.settings.editorFields,[key]:{...doc.settings.editorFields?.[key],visible:t.checked}});
        persist();return;
      }
      if(t.dataset.bulletinDesignImage){
        const file=t.files?.[0],target=doc,key=t.dataset.bulletinDesignImage;if(!file)return;
        if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>500000){saveError="PNG·JPEG·WebP 이미지를 500KB 이하로 선택해 주세요.";t.value="";status();return;}
        const reader=new FileReader();reader.onload=()=>{if(doc!==target||signal.aborted)return;changeAppearance(value=>{value.assets[key]=String(reader.result);});void designImages(target);};reader.onerror=()=>{if(doc===target){saveError="이미지를 읽지 못했습니다.";status();}};reader.readAsDataURL(file);return;
      }
      if(t.dataset.bulletinSetting){
        if(["lineHeight","itemGap","orderPadding"].includes(t.dataset.bulletinSetting)){
          if(!t.checkValidity())return;remember();doc.settings[t.dataset.bulletinSetting]=Number(t.value);persist();preview();return;
        }
        const key=t.dataset.bulletinSetting;if(!["theme","design","compactOrder","archiveReference","outlineColumns"].includes(key)&&!validMonth(t.value)){t.value=doc.settings[key]||doc.source?.[key]||"";return;}
        remember();doc.settings[key]=["compactOrder","archiveReference"].includes(key)?t.checked:key==="outlineColumns"?Number(t.value):t.value;
        if(key==="design"){doc.frames=defaultFrames(t.value);if(swissDesign(t.value)){const logo=doc.settings.appearance?.assets?.logo;delete doc.settings.appearance;if(logo)doc.settings.appearance={assets:{logo}};}else if(t.value==="youth-tov")delete doc.settings.appearance;}
        if(["compactOrder","archiveReference"].includes(key))doc.sourceSnapshot=null;
        if(templateSession){persist();properties();preview();return;}
        persist();
        void load(q("[data-bulletin-service]").value);return;
      }
      if(t.matches("[data-bulletin-hidden]")){remember();const f=doc.frames.find(f=>f.id===selected);if(["children-forest","youth-tov"].includes(doc.settings.design)){doc.settings.appearance=appearanceFor(doc);doc.settings.appearance.visible[selected]=t.checked;f.hidden=false;}else f.hidden=!t.checked;persist();preview();return;}
      if(t.matches("[data-bulletin-service]")){if(options.onServiceChange?.(t.value)===false){t.value=doc.id;return;}void load(t.value);return;}
      if(t.matches("[data-bulletin-frame]")){selected=t.value;properties();preview();showPage(doc.frames.find(f=>f.id===selected).page);return;}
      const f=doc.frames.find(f=>f.id===selected);
      if(t.hasAttribute("data-bulletin-family")){if(!bulletinFonts(doc.settings.design).some(([family])=>family===t.value))return;remember();f.family=t.value;f.weight=frameWeights(t.value)[0];persist();properties();preview();return;}
      if(t.dataset.bulletinDimension){const n=Number(t.value);if(!t.value.trim()||!Number.isFinite(n)){t.value=String(f[t.dataset.bulletinDimension]);return;}remember();if(t.dataset.bulletinDimension==="weight")f.family=f.family||"MindexBulletin";setDimension(f,t.dataset.bulletinDimension,n);persist();properties();preview();}
      if(t.matches("[data-bulletin-align]")){remember();f.align=t.value;persist();preview();}
      if(t.matches("[data-bulletin-vertical-align]")){if(!["","top","middle","bottom"].includes(t.value))return;remember();if(t.value)f.verticalAlign=t.value;else delete f.verticalAlign;persist();preview();}
    });
    on(root,"click",async event=>{
      if(mode==="content"){
        const hit=event.target.closest("[data-frame-id]"),frame=hit&&doc?.frames.find(f=>f.id===hit.dataset.frameId);
        if(frame?.binding.startsWith("field:")){
          const input=q(`[data-bulletin-field="${frame.binding.slice(6)}"]`);
          if(input){for(let parent=input.parentElement;parent&&parent!==root;parent=parent.parentElement)if(parent.tagName==="DETAILS")parent.open=true;input.focus({preventScroll:true});input.scrollIntoView({block:"nearest"});}
        }
      }
      const b=event.target.closest("button");if(!b)return;
      if(b.dataset.bulletinEditWorship){
        const key=b.dataset.bulletinEditWorship;
        const itemId=doc.source?.editTargets?.[key];
        if(itemId)await options.onEditWorship?.(doc.id,itemId,key);
        return;
      }
      if(b.hasAttribute("data-bulletin-design-image-reset")){const key=b.dataset.bulletinDesignImageReset;changeAppearance(value=>{value.assets[key]=appearanceFor({...doc,settings:{...doc.settings,appearance:undefined}}).assets[key];});void designImages();return;}
      if(b.hasAttribute("data-bulletin-template-edit")){void editTemplate();return;}
      if(b.hasAttribute("data-bulletin-template-reload")){
        if(templateSession){try{const target=doc,before=snapshotSignature(target);await retainRecovery(target,snapshot(target));if(doc!==target||snapshotSignature(target)!==before)throw Error("입력이 바뀌어 현재 초안을 유지했습니다.");await writeLocal(target,target.key,{version:3,...snapshot(target),templateDirty:false,templateRevision:target.revision,savedAt:Date.now()});if(doc!==target||snapshotSignature(target)!==before)throw Error("입력이 바뀌어 현재 초안을 유지했습니다.");exitTemplate();templateDrafts.delete(templateKey());templateDraft=null;void editTemplate();}catch(e){saveError=e.message;status();}}return;
      }
      if(b.hasAttribute("data-bulletin-template-exit")){exitTemplate();return;}
      if(b.hasAttribute("data-bulletin-reset-layout")){remember();doc.frames=defaultFrames(doc.settings.design);persist();properties();preview();return;}
      if(b.hasAttribute("data-bulletin-news-reset")){
        if(!doc.newsSaving&&doc.newsDraft&&window.confirm("미저장 광고를 버리고 예배에서 다시 불러올까요?")){
          delete doc.newsDraft;doc.newsError="";properties();status();void refreshSourceRemote();
        }
        return;
      }
      if(b.hasAttribute("data-bulletin-news-save")){void saveAnnouncement();return;}
      if(b.hasAttribute("data-bulletin-shared-schedule-save")){void saveMonthlySchedule();return;}
      if(b.hasAttribute("data-bulletin-shared-schedule-reset")){
        if(monthlyScheduleDraft()&&window.confirm("공통 일정의 미저장 입력을 버리고 서버 값을 불러올까요?")){
          doc.scheduleDrafts.delete(doc.source.eventsMonth);doc.scheduleError="";properties();status();void refreshSourceRemote();
        }
        return;
      }
      if(b.hasAttribute("data-bulletin-common-reset")){
        remember();for(const key of profileKeys)if(!linkedWorshipField(doc,key))delete doc.fields[key];
        persist();properties();preview();return;
      }
      if(b.hasAttribute("data-bulletin-save")){void save();return;}
      if(b.hasAttribute("data-bulletin-reload")){void load(doc.id,true);return;}
      if(b.hasAttribute("data-bulletin-local")){
        reviewLocalDraft();return;
      }
      if(b.dataset.bulletinMode){mode=b.dataset.bulletinMode;properties();preview();}
      if(b.hasAttribute("data-bulletin-undo"))history();
      if(b.hasAttribute("data-bulletin-redo"))history(true);
      if(b.hasAttribute("data-bulletin-print"))void print();
    });
    let drag=null;
    on(root,"pointerdown",event=>{
      const hit=event.target.closest("[data-frame-hit],[data-resize]");if(loading||!doc?.dbLoaded||!hit||mode!=="layout"||event.button!==0)return;
      event.preventDefault();selected=hit.dataset.frameHit||hit.dataset.resize;
      if(swissDesign(doc.settings.design)){properties();preview();return;}
      const f=doc.frames.find(f=>f.id===selected),rect=hit.closest("svg").getBoundingClientRect();
      drag={before:snapshot(doc),frame:clone(f),clientX:event.clientX,clientY:event.clientY,scale:297/rect.width,resize:!!hit.dataset.resize};
      properties();preview();q(".bulletin-canvas").focus();
    });
    on(document,"pointermove",event=>{
      if(loading||!drag||!root.isConnected)return;
      const f=doc.frames.find(f=>f.id===selected),dx=(event.clientX-drag.clientX)*drag.scale,dy=(event.clientY-drag.clientY)*drag.scale;
      setDimension(f,drag.resize?"w":"x",drag.frame[drag.resize?"w":"x"]+dx);
      setDimension(f,drag.resize?"h":"y",drag.frame[drag.resize?"h":"y"]+dy);
      preview();
    });
    function endDrag(){if(!drag)return;if(JSON.stringify(drag.before)!==snapshotSignature(doc)){remember(drag.before);persist();}drag=null;properties();preview();}
    on(document,"pointerup",endDrag);on(document,"pointercancel",endDrag);
    on(root,"keydown",event=>{
      if(event.isComposing||event.keyCode===229)return;
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="s"){event.preventDefault();event.stopPropagation();void save();return;}
      if(event.target.matches("input,textarea,select"))return;
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="z"){event.preventDefault();event.stopPropagation();history(event.shiftKey);return;}
      if(!event.target.closest(".bulletin-canvas")||loading||!doc?.dbLoaded||mode!=="layout"||!selected||!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(event.key))return;
      event.preventDefault();event.stopPropagation();remember();const f=doc.frames.find(f=>f.id===selected),step=event.shiftKey?10:2.5;
      if(event.key==="ArrowLeft")setDimension(f,"x",f.x-step);if(event.key==="ArrowRight")setDimension(f,"x",f.x+step);
      if(event.key==="ArrowUp")setDimension(f,"y",f.y-step);if(event.key==="ArrowDown")setDimension(f,"y",f.y+step);
      persist();properties();preview();
    });
    let printFrame,printDocument,printScroll,printSession=false,restorePrintTitle=()=>{};
    const safariPrint=()=>/Safari\//.test(navigator.userAgent)&&!/(?:Chrome|Chromium|CriOS|Edg|Whale)\//.test(navigator.userAgent);
    on(window,"keydown",event=>{
      if(event.defaultPrevented||event.isComposing||event.keyCode===229||event.altKey||event.shiftKey
        ||!(event.ctrlKey||event.metaKey)||event.key.toLowerCase()!=="p"||!root.isConnected||!root.getClientRects().length)return;
      event.preventDefault();
      event.stopPropagation();
      if(!event.repeat)void print();
    },{capture:true});
    function endPrintSession(){
      printSession=false;
      printDocument?.remove();
      printDocument=null;
      if(printScroll){window.scrollTo(printScroll);printScroll=null;}
      restorePrintTitle();
    }
    async function print(){
      if(q("[data-bulletin-print]").disabled)return;
      endDrag();
      printing=true;printError="";status();
      const output={...snapshot(doc),profile:clone(doc.profile),source:clone(doc.source),backgrounds:clone(doc.backgrounds)};
      try{
        await readyBackground(output);
        if(signal.aborted)return;
        const rendered=renderPages(output,"print",null);if(rendered.issues.size)throw new Error("내용이 편집 영역을 넘습니다. 크기나 간격을 조정해 주세요.");
        endPrintSession();printFrame?.remove();printFrame=null;
        const issue=String(fieldValue(output,"issue")??"").trim();
        const printTitle=`${departmentName(output.source.department)} 주보 ${output.source.date}${issue?` (제${issue}호)`:""}`;
        let fontCSS=[[500,"5Medium"],[700,"7Bold"],[800,"8ExtraBold"]].map(([w,n])=>`@font-face{font-family:MindexBulletin;font-weight:${w};src:url('${new URL(`vendor/fonts/freesentation/Freesentation-${n}.woff2`,document.baseURI)}')}`).join("")+`@font-face{font-family:MindexChildrenTheme;font-weight:400;src:url('${new URL("vendor/fonts/dnf-bitbit-v2/DNFBitBitv2.otf",document.baseURI)}')}`;
        const tov=output.settings.design==="youth-tov";
        if(tov)fontCSS+=`@font-face{font-family:Paperlogy;font-weight:800;src:url('${new URL(paperlogyPath,document.baseURI)}')}`;
        const pageCSS="@page{size:297mm 210mm;margin:0}";
        const sheetCSS="display:block;width:297mm;height:210mm;break-after:page;print-color-adjust:exact;-webkit-print-color-adjust:exact";
        let target,mounted;
        if(safariPrint()){
          // Safari prints the top-level A4 sheets independently of the offscreen frame's viewport.
          mounted=printDocument=document.createElement("div");mounted.className="bulletin-print-document";
          const style=document.createElement("style");
          style.textContent=`${fontCSS}@media screen{.bulletin-print-document{display:none}}@media print{${pageCSS}
            html:has(>body>.bulletin-print-document),body:has(>.bulletin-print-document){display:block!important;margin:0!important;padding:0!important;width:auto!important;min-width:0!important;height:auto!important;overflow:visible!important;background:white!important}
            body:has(>.bulletin-print-document)>:not(.bulletin-print-document){display:none!important}
            .bulletin-print-document>svg{${sheetCSS}}.bulletin-print-document>svg:last-child{break-after:auto}}`;
          mounted.append(style,...rendered.pages);document.body.append(mounted);target=window;
        }else{
          const frame=mounted=printFrame=document.createElement("iframe");
          frame.title="주보 인쇄";frame.className="bulletin-print-frame";
          const loaded=new Promise(resolve=>{
            const abort=()=>resolve(false);
            signal.addEventListener("abort",abort,{once:true});
            frame.onload=()=>{signal.removeEventListener("abort",abort);resolve(true);};
          });
          frame.srcdoc=`<!doctype html><html lang="ko"><meta charset="utf-8"><title>${escape(printTitle)}</title><style>${fontCSS}${pageCSS}body{margin:0}svg{${sheetCSS}}svg:last-child{break-after:auto}</style><body>${rendered.pages.map(p=>p.outerHTML).join("")}</body></html>`;
          document.body.append(frame);if(!await loaded||signal.aborted)return;target=frame.contentWindow;
        }
        const fonts=target.document.fonts;
        await Promise.all([500,700,800].map(w=>fonts.load(`${w} 12.5pt MindexBulletin`)));
        await fonts.load("400 15pt MindexChildrenTheme");
        if(tov)await fonts.load("800 35pt Paperlogy","검단우리교회 토브 청소년부");
        await fonts.ready;
        if(signal.aborted||!mounted.isConnected)return;
        const previousTitle=document.title;document.title=printTitle;
        restorePrintTitle=()=>{if(document.title===printTitle)document.title=previousTitle;restorePrintTitle=()=>{};};
        printSession=true;
        target.addEventListener("afterprint",()=>{endPrintSession();if(!signal.aborted)status();},{once:true,signal});
        if(target===window){
          printScroll={left:window.scrollX,top:window.scrollY,behavior:"instant"};
          window.scrollTo({left:0,top:0,behavior:"instant"});
        }else target.focus();
        target.print();
      }catch(e){endPrintSession();if(!signal.aborted)printError=e.message;}
      finally{printing=false;if(!signal.aborted)status();}
    }
    const observer=new MutationObserver(()=>{if(!root.isConnected)destroy();});
    observer.observe(document.body,{childList:true,subtree:true});
    function destroy(){endDrag();endPrintSession();serial++;controller.abort();observer.disconnect();previewResize.disconnect();inputResize.disconnect();printFrame?.remove();}

    // Build the remote document off-screen; recheck every edit/interaction guard before adoption.
    let remoteBusy=null,interactionRevision=0;
    function beginRemoteRead(){
      let release;
      remoteBusy=new Promise(resolve=>{release=resolve;});
      return ()=>{remoteBusy=null;release();};
    }
    for(const event of ["input","change","pointerdown","keydown"])on(root,event,()=>interactionRevision++);
    const remoteBlocked=()=>signal.aborted||!root.isConnected||!doc||loading||printing||printSession||drag||doc.newsDraft||doc.newsSaving||doc.scheduleSaving||doc.scheduleDrafts?.size||doc.dirty||doc.saving||!!doc.saveError||!!error
      ||root.contains(document.activeElement)&&document.activeElement.matches("input,textarea,select,[contenteditable]")||options.remoteBlocked?.();
    const projectionBlocked=()=>signal.aborted||!root.isConnected||!doc||loading||printing||printSession||drag||doc.saving||doc.newsSaving||doc.scheduleSaving||!!error||!!(options.projectionBlocked||options.remoteBlocked)?.();
    async function refreshRemote(kind,id){
      if(kind==="worship"&&id===doc?.id||kind==="calendar"||kind==="praise")return refreshSourceRemote();
      if(kind==="bulletin-monthly")return id===doc?.source?.eventsMonth?refreshSourceRemote():true;
      if(kind==="bulletin-template"&&!templateSession)return refreshTemplateRemote(id);
      // An editor notification can arrive during the periodic template/source read.
      // Resume when it finishes, then recheck identity and all draft guards.
      if(remoteBusy && kind==="bulletin" && options.loadSource?.readEditor)await remoteBusy;
      if(remoteBusy||remoteBlocked())return false;
      const isTemplate=!!templateSession;
      if(kind!== (isTemplate?"bulletin-template":"bulletin")||id!==(isTemplate?templateKey():q("[data-bulletin-service]").value))return false;
      const target=doc,request=serial,edit=interactionRevision,revision=target.revision,before=snapshotSignature(target);
      const finishRead=beginRemoteRead();
      try{
        const editor=!isTemplate && await options.loadSource?.readEditor?.(id);
        const row=editor?editor.row:await (isTemplate?options.loadTemplate(id):options.loadDraft(id));
        const stale=()=>remoteBlocked()||doc!==target||target.revision!==revision||request!==serial||edit!==interactionRevision||snapshotSignature(target)!==before;
        if(stale())return false;
        if(!row)return true; // A deletion never erases the visible document.
        if(Number(row.revision)<=Number(target.revision))return true;
        const next={...target,...normalizeSnapshot(snapshot(target))};
        if(isTemplate){const value=editorTemplate(row);applyTemplate(next,value);next.fields={...value.common};next.revision=value.revision;next.history=[];next.future=[];next.dirty=false;}
        else{applyStored(next,row);useCurrentLayout(next);next.source=applySourceSnapshot(await options.loadSource(id,next.settings,editor),next.sourceSnapshot);next.profile={};if(templateRow)followTemplate(next,templateRow);}
        await readyBackground(next);
        if(stale())return false;
        const positions=[".bulletin-canvas",".bulletin-inspector"].map(selector=>[selector,q(selector).scrollTop,q(selector).scrollLeft]);
        Object.assign(target,next);if(isTemplate)templateRow=editorTemplate(row);
        // Remote adoption is a canonical read, not an authored local draft.
        properties();preview();status();
        for(const [selector,top,left] of positions){q(selector).scrollTop=top;q(selector).scrollLeft=left;}
        return true;
      }finally{finishRead();}
    }
    async function refreshTemplateRemote(id=templateKey()){
      if(templateSession||!options.loadTemplate||!TEMPLATE_KEYS[doc?.source?.department]||id!==templateKey())return true;
      if(remoteBusy||projectionBlocked()||root.contains(document.activeElement)&&document.activeElement.matches("input,textarea,select,[contenteditable]")||document.hidden)return false;
      const target=doc,request=serial,edit=interactionRevision,revision=target.revision,before=snapshotSignature(target);
      const finishRead=beginRemoteRead();
      try{
        const row=await options.loadTemplate(id);
        const stale=()=>projectionBlocked()||root.contains(document.activeElement)&&document.activeElement.matches("input,textarea,select,[contenteditable]")||doc!==target||target.revision!==revision||request!==serial||edit!==interactionRevision||snapshotSignature(target)!==before;
        if(stale())return false;
        if(!row){if(templateError){templateError="";status();}return true;}
        const next={...target,...normalizeSnapshot(snapshot(target))};
        if(!followTemplate(next,editorTemplate(row))){if(templateError){templateError="";status();}return true;}
        await readyBackground(next);
        if(stale())return false;
        const positions=[".bulletin-canvas",".bulletin-inspector"].map(s=>[s,q(s).scrollTop,q(s).scrollLeft]);
        Object.assign(target,next);templateRow=editorTemplate(row);templateError="";
        properties();preview();status();
        for(const [s,top,left] of positions){q(s).scrollTop=top;q(s).scrollLeft=left;}
        return true;
      }catch(e){if(doc===target){templateError=e.message;status();}return false;}
      finally{finishRead();}
    }
    async function refreshSourceRemote(){
      if(templateSession||remoteBusy||projectionBlocked()||doc.newsDraft||q("[data-bulletin-news]:focus")||document.hidden||doc.source?.date<"2026-11-22"&&!doc.source?.monthlySchedule)return false;
      const target=doc,request=serial,settings=JSON.stringify(target.settings);const finishRead=beginRemoteRead();
      try{
        const source=applySourceSnapshot(await options.loadSource(target.id,target.settings),target.sourceSnapshot);
        if(projectionBlocked()||target.newsDraft||q("[data-bulletin-news]:focus")||doc!==target||request!==serial||JSON.stringify(target.settings)!==settings)return false;
        const currentSchedule=target.source?.monthlySchedule;
        if(currentSchedule?.month===source.eventsMonth&&currentSchedule.revision>(source.monthlySchedule?.revision??-1))return false;
        const signature=s=>JSON.stringify({...s,loadedAt:undefined});
        const changed=signature(source)!==signature(target.source);sourceRefreshError="";
        if(changed){const positions=[".bulletin-canvas",".bulletin-inspector"].map(s=>[s,q(s).scrollTop,q(s).scrollLeft]);target.source=source;
          const news=q("[data-bulletin-news]");
          if(news){news.value=source.news||"";fitInputs();}
          if(!root.contains(document.activeElement)||!document.activeElement.matches("input,textarea,select,[contenteditable]"))properties();preview();for(const [s,top,left] of positions){q(s).scrollTop=top;q(s).scrollLeft=left;}}
        status();return true;
      }catch(e){if(doc===target){sourceRefreshError="연동 자료 갱신 실패 · "+e.message;status();}return false;}
      finally{finishRead();}
    }
    const refreshTemplate=()=>void refreshTemplateRemote().then(()=>refreshSourceRemote());
    const templateTimer=setInterval(refreshTemplate,15000);
    on(window,"focus",refreshTemplate);on(window,"online",refreshTemplate);
    on(root,"focusout",event=>{
      if(event.target.hasAttribute("data-bulletin-shared-schedule"))return;
      queueMicrotask(refreshTemplate);
    });
    on(document,"visibilitychange",refreshTemplate);
    signal.addEventListener("abort",()=>clearInterval(templateTimer),{once:true});
    function remoteIdentity(){return doc?{kind:templateSession?"bulletin-template":"bulletin",recordId:templateSession?templateKey():q("[data-bulletin-service]").value}:null;}
    void load(options.serviceId);
    function handoffIdentity(){const id=remoteIdentity();return id?{kind:id.kind,id:id.recordId}:null;}
    async function restoreHandoff(draft){
      if(draft?.schema===1&&draftSignature(draft.value)===draftSignature(doc))return false;
      if(!draft||draft.schema!==1||remoteBlocked()){saveError='현재 입력·저장·인쇄를 마친 뒤 초안을 이어 써 주세요.';status();return false;}
      const changed=draft.revision!==doc.revision;
      if(!window.confirm(changed?'초안을 만든 뒤 저장본이 바뀌었습니다. 현재 내용과 가져올 초안을 각각 보관하고, 가져온 초안으로 편집창을 바꿀까요? 저장본은 바뀌지 않습니다.':'연결된 기기의 주보 초안을 편집창에 불러올까요?'))return false;
      const target=doc,request=serial,edit=interactionRevision,before=snapshotSignature(target);
      try{
        await writeLocal(target,target.key+":handoff-recovery:"+crypto.randomUUID(),{schema:1,current:snapshot(target),incoming:structuredClone(draft),savedAt:Date.now()});
        await retainRecovery(target,snapshot(target));
        if(remoteBlocked()||doc!==target||serial!==request||edit!==interactionRevision||snapshotSignature(target)!==before)return false;
        remember();Object.assign(target,normalizeSnapshot(draft.value));useCurrentLayout(target);persist();properties();preview();status();return true;
      }catch(e){saveError=e.message;status();return false;}
    }
    return {canApplyUpdate:()=>!remoteBusy&&!remoteBlocked()&&![...documents.values()].some(d=>d.newsDraft||d.newsSaving||d.scheduleSaving||d.scheduleDrafts?.size)&&![...templateDrafts.values()].some(d=>d.dirty||d.saving||d.saveError),matchesDraft:draft=>!!doc&&draft?.schema===1&&draftSignature(draft.value)===draftSignature(doc),destroy, refreshRemote, refreshSourceRemote, remoteIdentity,handoffIdentity,restoreHandoff, reload(){return load(q("[data-bulletin-service]").value);}};
  }
  // Saved-ID catalogue owns no worship state or document DOM. Callers supply
  // their client/project identity, paginated reader and presentation callbacks.
  function createSavedList(getContext, readAll, errorMessage, onChange) {
    let cacheState = null;

    function savedState() {
      const [client, project] = getContext();
      if (!cacheState || cacheState.client !== client || cacheState.project !== project) {
        cacheState = {client, project, ids: new Set(), loaded: false, error: "", promise: null, revision: 0};
      }
      return cacheState;
    }

    function remember(serviceId) {
      const cache = savedState();
      cache.ids.add(serviceId);
      cache.revision++;
      cache.error = "";
      onChange();
    }

    async function load({force = false} = {}) {
      if (!getContext()[0]) return false;
      const cache = savedState();
      if (cache.promise) return cache.promise;
      if (cache.loaded && !force) return true;
      const revision = cache.revision;
      const current = () => cacheState === cache && cache.client === getContext()[0] && cache.project === getContext()[1];
      let changed = !cache.loaded || Boolean(cache.error);
      cache.promise = (async () => {
        try {
          const result = await readAll(() => ({async range(from, to) {
            const page = await cache.client.from("mindex_bulletins").select("service_id").order("service_id").range(from, to);
            if (!page?.error && !Array.isArray(page?.data)) throw new Error("Incomplete bulletin list page");
            return page;
          }}));
          if (result.error) throw result.error;
          if (result.data.some(row => !row || typeof row.service_id !== "string" || !row.service_id)) throw new Error("Invalid bulletin list");
          if (!current() || revision !== cache.revision) return false;
          const ids = new Set(result.data.map(row => row.service_id));
          changed ||= JSON.stringify([...ids].sort()) !== JSON.stringify([...cache.ids].sort());
          cache.ids = ids;
          cache.loaded = true;
          cache.error = "";
          return true;
        } catch (error) {
          if (!current() || revision !== cache.revision) return false;
          cache.error = errorMessage(error);
          changed = true;
          return false;
        } finally {
          cache.promise = null;
          if (current() && (changed || !cache.loaded)) onChange();
        }
      })();
      return cache.promise;
    }

    function select(services, query, text) {
      const ids = savedState().ids;
      return services.filter(service => ids.has(service.id) && (!query || text(service).includes(query))).sort((a, b) => b.date.localeCompare(a.date));
    }
    function renderStatus(list, loading, empty) {
      const saved = savedState();
      if (!saved.loaded && !saved.error) {
        void load();
        list.innerHTML = loading();
        return true;
      }
      if (saved.error) {
        list.innerHTML = empty("주보 목록을 불러오지 못했습니다", saved.error)
          + '<button class="btn secondary" type="button" data-bulletin-list-retry>다시 시도</button>';
        list.querySelector("[data-bulletin-list-retry]").addEventListener("click", () => { void load({force: true}); });
        return true;
      }
      return false;
    }
    return {state: savedState, remember, load, select, renderStatus};
  }
  window.MindexBulletin=Object.freeze({layoutFrames:design=>defaultFrames(design).map(f=>f.id),applyAnnualLayout,memoryPassage,automaticIssue,departmentName,supportsDepartment,createSavedList,mount,createSourceLoader,readLinkedSongs,readMonthlySchedule,writeMonthlySchedule,resolveSource,orderRowsForDisplay,reusableContent,fieldValue,defaultFrames,renderPages,readyAssets,TOKENS,wrap,profileForDate,monthlyView,storedValue,applyStored,normalizeSnapshot,applySourceSnapshot,templateValue,normalizeTemplate,applyTemplate,followTemplate,TEMPLATE_KEY,TEMPLATE_KEYS,templateKeyFor});
})();
