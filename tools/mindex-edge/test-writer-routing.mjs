import assert from 'node:assert/strict';
import gateway from './edge-gateway.mjs';
import writer from './worship-writer.mjs';

const env={APP:{},HISTORY:{},EDIT_GUARDS:'required',WORSHIP_LIST:'1',CUTOVER:'active',ROLLBACK_CAPTURE:'1'};
const req=(name,method='POST',origin='https://min-dex.github.io')=>new Request('https://isolated/rest/v1/rpc/'+name,{
 method,headers:{origin,'content-type':'application/json'}
});
const save='save_worship_service_v1';
let calls=0;
const wired={...env,WORSHIP_WRITER:{fetch:r=>{calls++;return writer.fetch(r,env)}}};
for(const path of [save,'mindex_worship_prepare_v1','mindex_worship_snapshot_prepare_v1']){
 // Same legacy-write fence on the private entry point.
 assert.equal((await gateway.fetch(req(path),wired)).status,409);
}
assert.equal(calls,3);
assert.equal((await gateway.fetch(req(save,'OPTIONS'),wired)).status,204);
assert.equal((await gateway.fetch(req(save,'POST','https://other.invalid'),wired)).status,403);
assert.equal((await gateway.fetch(req(save),{...wired,CUTOVER:'preflight'})).status,403);
assert.equal((await gateway.fetch(req(save),{...wired,ROLLBACK_CAPTURE:'0'})).status,503);
assert.equal((await gateway.fetch(req(save+'?x=1'),wired)).status,404);
assert.equal((await writer.fetch(req('get_manuals_v1'),env)).status,404);
assert.equal((await writer.fetch(req(save),wired)).status,503);
assert.equal((await writer.fetch(req(save),{...env,HISTORY:null})).status,503);
assert.equal(calls,3);
wired.WORSHIP_WRITER.fetch=()=>{calls++;throw Error('lost')};
assert.equal((await gateway.fetch(req(save),wired)).status,503);
assert.equal(calls,4);
console.log('PASS writer allowlist, old client, preflight, binding failure and no automatic resubmit');
