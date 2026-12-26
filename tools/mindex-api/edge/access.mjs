const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const digest=async token=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))));
const secret=()=> 'mx_'+hex(crypto.getRandomValues(new Uint8Array(32)));
const valid=value=>typeof value==='string'&&/^[A-Za-z0-9_.:@-]{1,160}$/.test(value);

// Only the private login service supplies these values after checking membership and consent.
export async function issue(env,{subject,client,lyrics=false,origin=''}){
  if(![env.TENANT_ID,subject,client].every(valid)||typeof lyrics!=='boolean'||
    (origin!==''&&(typeof origin!=='string'||!origin.startsWith('https://')||new URL(origin).origin!==origin)))throw Error('INVALID_GRANT');
  const id=crypto.randomUUID(),token=secret(),expires=Date.now()+900000;
  await env.ACCESS.prepare('INSERT INTO external_grants(id,tenant,subject,client,origin,lyrics,digest,expires) VALUES(?,?,?,?,?,?,?,?)')
    .bind(id,env.TENANT_ID,subject,client,origin,Number(lyrics),await digest(token),expires).run();
  return {id,token,expires};
}

// Recheck the authenticated session and approved permissions before rotation.
export async function renew(env,{id,subject,client,expires:previous}){
  const token=secret(),expires=Math.max(Date.now()+900000,previous+1);
  const result=await env.ACCESS.prepare(`UPDATE external_grants SET digest=?,expires=?
    WHERE id=? AND tenant=? AND subject=? AND client=? AND revoked IS NULL AND expires=?`)
    .bind(await digest(token),expires,id,env.TENANT_ID,subject,client,previous).run();
  return result.meta.changes===1?{id,token,expires}:null;
}

export async function revoke(env,{subject,client}){
  return (await env.ACCESS.prepare('UPDATE external_grants SET revoked=? WHERE tenant=? AND subject=? AND client=? AND revoked IS NULL')
    .bind(Date.now(),env.TENANT_ID,subject,client).run()).meta.changes;
}

export async function authenticate(env,request){
  const match=/^Bearer (mx_[0-9a-f]{64})$/i.exec(request.headers.get('Authorization')||'');
  if(!match||!valid(env.TENANT_ID))return null;
  const row=await env.ACCESS.prepare(`SELECT subject,lyrics,origin FROM external_grants
    WHERE tenant=? AND digest=? AND expires>? AND revoked IS NULL`)
    .bind(env.TENANT_ID,await digest(match[1]),Date.now()).first();
  if(!row||row.origin!==(request.headers.get('Origin')??''))return null;
  return {subject:row.subject,tenantId:env.TENANT_ID,scopes:row.lyrics?['catalog.read','lyrics.read']:['catalog.read']};
}
