import assert from 'node:assert/strict';
import bridge from '../tools/mindex-edge/bridge.mjs';
const req = new Request('https://example.invalid/rest/v1/mindex_songs',{method:'HEAD'});
for (const message of ['D1_ERROR: daily read limit exceeded','D1_ERROR: exceeded daily write quota']) {
  const res=await bridge.fetch(req,{API:{list(){throw Error(message)}}});
  assert.equal(res.status,503);
  assert.equal(res.headers.get('x-mindex-d1'),'daily-limit');
  const retry=Number(res.headers.get('retry-after'));
  assert.ok(retry>0 && retry<=86400);
  assert.equal((await res.json()).code,'D1_DAILY_LIMIT');
}
const invalid=await bridge.fetch(req,{API:{list(){throw Error('invalid query')}}});
assert.equal(invalid.headers.get('x-mindex-d1'),null);
console.log('PASS distinguish D1 daily cap from validation errors');
