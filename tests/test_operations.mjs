import assert from 'node:assert/strict';
import {calendarPlan,bulletinDefaults,getSearchCandidate} from '../tools/mindex-edge/operations.mjs';
import {project,summarize} from '../tools/mindex-edge/maintenance.mjs';
import {withEditVersion} from '../tools/mindex-edge/direct.mjs';
import {validatePolicy} from '../tools/mindex-edge/policy-admin.mjs';
const style={ready:{size:5,font:'Paperlogy'},lyrics:{font:'sans-serif',size:4,x:-1,padding:1,color:'#11aabb'}};
const layout={name:'test',from:'2027-01-01',until:'2027-01-31',design:'simple',frames:[{id:'news',x:15,w:100}]};
const rules={styles:style,features:{autoCreate:false},special:[{weekday:5,week:1,friday:'monthly'}],bulletins:{'young-adult':{layouts:[layout]}}};
validatePolicy(2027,rules);
validatePolicy(2027,{styles:{scripture:{headerWeight:600,bodyWeight:700}}});
assert.throws(()=>validatePolicy(2027,{styles:{scripture:{headerWeight:650}}}));
validatePolicy(2027,{closing:{url:'https://example.org/year.png'}});
for(const url of ['http://example.org/a.jpg','javascript:alert(1)','https://example.org/a.html'])
  assert.throws(()=>validatePolicy(2027,{closing:{url}}));
validatePolicy(2027,{themeWeeks:{'2027-01-03':'S3','2027-01-10':'default'}});
assert.throws(()=>validatePolicy(2027,{themeWeeks:{'2027-01-04':'S3'}}));
for(const invalid of [{styles:{lyrics:{x:50}}},{styles:{lyrics:{color:'url(test)'}}},{features:{autoCreate:'false'}},
 {special:[{all:true}]},{special:[{date:'2027-02-29',all:true}]},{bulletins:{children:{layouts:[layout]}}},
 {bulletins:{'young-adult':{layouts:[layout,layout]}}}])assert.throws(()=>validatePolicy(2027,invalid));
const policy={2027:{exclude:['2027-01-06'],events:[{date:'2027-05-02',label:'기념 주일'}],
 bulletins:{'young-adult':{anchors:{'2027-01-03':4},backgrounds:{'2027-01-17':'sample.png'}}}}};
const days=calendarPlan([2027],policy)[2027];
assert.equal(days.find(d=>d.liturgical==='부활주일').date,'2027-03-28');
assert.equal(days.find(d=>d.liturgical==='재의 수요일').date,'2027-02-10');
assert.ok(days.every(d=>d._generatedFeast&&d.date!=='2027-01-06'));
assert.ok(days.find(d=>d.date==='2027-05-02'));
assert.throws(()=>calendarPlan([2027],{2027:{events:[{date:'2027-02-29',label:'bad'}]}}));
const services=['03','10','17'].map(day=>({service_type_id:'young_adult',service_date:'2027-01-'+day,source_ref:{no_gathering:day==='10'}}));
assert.deepEqual(bulletinDefaults(services[2],services,[],policy),{issue:'5',background:'sample.png',common:{},overrides:{},month:'2027-01'});
assert.equal(bulletinDefaults(services[2],services,[{date:'2027-01-03',content:{fields:{issue:'12'}}}],policy).issue,'13');
const token=note=>withEditVersion('mindex_sunday_calendar',{id:'a',note,preacher:'a'})._edit;
assert.equal(token('A').preacher,token('B').preacher);
assert.notEqual(token('A').note,token('B').note);
assert.equal(getSearchCandidate('가 나').initials,'ㄱㄴ');
const paths=['services/test.mp4','services/free.mp4'];
const rows=['a','b','c'].map(id=>({kind:'praise',id,data:JSON.stringify(project('praise',{metadata:{title:'가 나'},relations:{same_song:id==='a'?['b']:[]}},paths))}));
rows.push({kind:'worship',id:'w',data:JSON.stringify(project('worship',{service:{updated_at:'2027-01-01'},elements:[{praise_record_id:'a',url:paths[0]},{praise_record_id:'a'}]},paths))});
const {summary,report}=summarize(rows,paths);
assert.equal(summary.songs,2);
assert.equal(summary.recent[0].id,'w');
assert.deepEqual(report.duplicateCandidates,[['a','c']]);
assert.deepEqual(report.unreferencedInCurrentDocuments,[paths[1]]);
assert.equal(report.servicesPerSong.a,1);
const shared=bulletinDefaults(services[2],services,[{date:'2027-01-03',content:{reuse:{common:{motto:''},months:{'2027-01':'event'}}}}],{2027:{bulletins:{'young-adult':{profile:{motto:'default',brand:'new'}}}}});
assert.equal(shared.common.brand,'new');
assert.equal(shared.overrides.motto,'');
assert.equal(shared.events,'event');
console.log('PASS calendar, bulletin, edit versions, search, grouped counts, usage and media review');

globalThis.window={};
await import('../mindex.manuals.js');
const manuals=Object.fromEntries(window.MINDEX_MANUALS.map(m=>[m.id,m.sections]));
validatePolicy(2027,{manuals});
const major=manuals.versions[0];
for(const invalid of [{...major,released:'2026-02-29'},{...major,title:'1.4.1 Patch'},{...major,items:['a\nb']},{...major,layout:'schedule',groups:[{}]}]){
  assert.throws(()=>validatePolicy(2027,{manuals:{versions:[invalid]}}));
}
assert.throws(()=>validatePolicy(2027,{manuals:{operations:[{...major,layout:'schedule',groups:[{title:'표',rows:[['a']]}]}]}}));
const mp4='https://example.org/video.mp4';
validatePolicy(2027,{waitingVideos:{spring:mp4,S5:mp4,'2027-03-28':mp4}});
for(const waitingVideos of [{'2026-01-01':mp4},{spring:'http://example.org/s.mp4'},{default:'https://example.org/s.jpg'},{S8:mp4}])
  assert.throws(()=>validatePolicy(2027,{waitingVideos}));
