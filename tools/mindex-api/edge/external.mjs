import {authenticate} from './access.mjs';
import {handlePraiseRequest} from './gateway.mjs';

export default {
  async fetch(request,env){
    const url=new URL(request.url),origin=request.headers.get('Origin');
    const headers=new Headers({'Cache-Control':'private, no-store','Vary':'Origin'});
    const fail=(status,code)=>Response.json({code},{status,headers});
    if(url.protocol!=='https:'||url.origin!==env.API_ORIGIN||!url.pathname.startsWith('/v1/praise/'))return fail(404,'NOT_FOUND');
    if(origin!==null){
      if(!origin.startsWith('https://')||!(env.WEB_ORIGINS||'').split(',').includes(origin))return fail(403,'FORBIDDEN');
      headers.set('Access-Control-Allow-Origin',origin);
      if(request.method==='OPTIONS'&&request.headers.get('Access-Control-Request-Method')==='GET'){
        headers.set('Access-Control-Allow-Methods','GET');
        headers.set('Access-Control-Allow-Headers','Authorization');
        return new Response(null,{status:204,headers});
      }
    }
    for(const key of url.searchParams.keys())if(!['q','limit','cursor'].includes(key))return fail(400,'INVALID_QUERY');
    const result=await handlePraiseRequest(request,env.CATALOG,r=>authenticate(env,r));
    if(result.status===401)headers.set('WWW-Authenticate','Bearer realm="mindex"');
    if(result.status===405)headers.set('Allow','GET');
    headers.set('Content-Type','application/json');
    return new Response(result.body,{status:result.status,headers});
  }
};
