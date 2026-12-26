// Stage-only, internal service binding. No web route or caller-supplied IDs.
export default {
  async scheduled(event,env) {
    const {API,PROBE:id}=env;
    if(!/^probe-[0-9a-f]{16}$/.test(id)||!(Date.now()<Number(env.EXPIRES))) return;
    if(await API.read("settings",id)) return;
    const marker={kind:'settings',id,device:'test',requestId:crypto.randomUUID(),label:'started',expected:0,body:{}};
    const claim=await API.save(marker);
    if(claim.revision!==1||claim.replayed) return;
    let step='init';
    const check=ok=>{if(!ok)throw Error('unexpected response')};
    try{
      const slides=Array.from({length:300},(_,n)=>({n,title:'합성 예배 🎶 '+n,text:'테스트 본문 '.repeat(36)}));
      const seed={kind:'worship',id,device:'a',requestId:'first',label:'합성',expected:0,body:{slides}};
      step='save';
      check((await API.save(seed)).revision===1);
      step='race';
      const edits=['b','c'].map(device=>({...seed,device,requestId:device,expected:1,body:{slides,device}}));
      const results=await Promise.all(edits.map(input=>API.save(input)));
      const win=results.findIndex(r=>r.revision===2);
      check(win>=0 && results[1-win].error==='REVISION_CONFLICT');
      const loser=edits[1-win];
      const doc=['worship',id];
      step='draft';
      const pending=await API.drafts(loser.device,...doc);
      check(pending.length===1&&pending[0].request_id===loser.requestId);
      const restored=await API.recover(loser.device,...doc,loser.requestId);
      check(JSON.stringify(restored.body)===JSON.stringify(loser.body));
      check(await API.recover(edits[win].device,...doc,loser.requestId)===null);
      step='retry';
      check((await API.save(edits[win])).replayed===true);
      const fixed={...loser,expected:2,requestId:'reviewed',body:restored.body};
      check((await API.save(fixed)).revision===3);
      check((await API.save(seed)).replayed===true);
      step='read';
      check(JSON.stringify((await API.read(...doc)).body)===JSON.stringify(loser.body));
      check((await API.read(...doc,2)).body.device===edits[win].device);
      check((await API.list('worship')).some(x=>x.id===id&&x.revision===3));
      step='archive';
      check(await API.read(...doc,99)===null);
      step='bible';
      check((await API.scripture('synthetic',1,1)).length===0);
      step='PASS';
    }catch{step='failed-'+step}
    await API.save({...marker,expected:1,label:step,requestId:'result',body:{step}});
  }
};
