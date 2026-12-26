async ([otp,service,element])=>{
 const c=state.client, email='admin@example.invalid';
 const check=(v,m)=>{if(!v)throw Error(m)};
 const post=(path,body,bearer)=>fetch(path,{method:'POST',headers:{apikey:'mindex-local-adapter',authorization:'Bearer '+bearer,'content-type':'application/json'},body:JSON.stringify(body)});
 const read=(token,path='songs',options={})=>fetch('/v1/praise/'+path,{...options,headers:token?{authorization:'Bearer '+token}:{}});
 check((await read()).status===401,'anonymous API');
 check((await post('/lab/grant',{action:'read'},'invalid')).status===401,'no session');
 await requestAdminSignIn(email);
 check(state.auth.message&&!state.auth.error,'login request');
 const verify=token=>c.auth.verifyOtp({email,token,type:'email'});
 check((await verify('0'.repeat(64))).error,'bad OTP');
 const session=(await verify(otp)).data.session;
 check(session&&session.user.email===email,'verify');
 check((await verify(otp)).error,'replay');
 check((await c.auth.getUser()).data.user?.email===email,'user');
 const renewed=(await c.auth.refreshSession()).data.session;
 check(renewed&&session.access_token!==renewed.access_token,'refresh');
 check((await post('/lab/grant',{action:'read'},session.access_token)).status===401,'stale access');
 check((await post('/auth/v1/token',{refresh_token:session.refresh_token},'invalid')).status===401,'stale refresh');
 const grant=async body=>(await post('/lab/grant',body,renewed.access_token)).json();
 const a=await grant({action:'read',lyrics:true});
 for(const path of ['songs','songs/s1','songs/s1/versions','versions','legacy-records/SONG-CONT-0001-0001']){
  const res=await read(a.token,path);check(res.status===200,path+' '+res.status);
  check(!(await res.text()).includes('fixture-lyrics'),'leak');
 }
 check((await read(a.token,'versions/v1')).status===403,'scope');
 check((await read(a.token,'songs',{method:'POST'})).status===405,'write');
 const rotate={action:'renew',id:a.id,expires:a.expires};
 const b=await grant(rotate);
 check(b?.token&&await grant(rotate)===null,'rotation');
 check((await read(a.token)).status===401&&(await read(b.token)).status===200,'old token');
 await grant({action:'revoke'});
 check((await read(b.token)).status===401,'revoked');
 const d=await grant({action:'detail'});
 check((await read(d.token,'versions/v1')).status===200,'detail');
 check((await read(d.token,'versions/v2')).status===403,'version policy');
 window.checkLogout=async()=>{
  await signOutAdmin();
  check(!state.auth.session&&!state.auth.error,'logout');
  check((await read(d.token)).status===401,'logout revoke');
  check((await post('/lab/grant',{action:'read'},renewed.access_token)).status===401,'logged out');
  check((await post('/auth/v1/token',{refresh_token:renewed.refresh_token},'invalid')).status===401,'logout refresh');
  return true;
 };
 const f=document.querySelector('#labFile').files[0];
 const store=c.storage.from('mindex-worship-media');
 const upload=k=>store.upload(k,f,{contentType:f.type,upsert:false});
 const path=presenterReferenceMediaUploadPath(service,{id:element},f);
 const wrong=await upload(path.replace(service,crypto.randomUUID()));
 check(String(wrong.error?.statusCode||wrong.error?.status)==='403','foreign service');
 const saved=await upload(path);
 check(!saved.error,'upload '+saved.error?.message);
 return {path,url:store.getPublicUrl(path).data.publicUrl};
}
