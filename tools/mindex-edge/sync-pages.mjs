// Bind the same APP, HISTORY and private REALTIME service as the gateway.
// Publishing a Pages preview must not expose production data.
import gateway from './edge-gateway.mjs';
const syncRpc=/^\/rest\/v1\/rpc\/(?:get_worship_service(?:_if_changed)?|save_worship_service|mindex_worship_(?:snapshot_)?prepare)_v1$/;
export default {
 fetch(request,env){
  const {origin,pathname,search}=new URL(request.url);
  const socket=pathname==='/notices'&&request.method==='GET'&&request.headers.get('Upgrade')?.toLowerCase()==='websocket';
  const rpc=syncRpc.test(pathname)&&['POST','OPTIONS'].includes(request.method);
  if(origin!==env.SYNC_ORIGIN||search||(!socket&&!rpc))return new Response(null,{status:404});
  if(!env.REALTIME||!env.APP||!env.HISTORY||env.CUTOVER!=='active'||env.ROLLBACK_CAPTURE!=='1')
   return new Response(null,{status:503});
  return gateway.fetch(request,env);
 }
};
