// Only the public ordered ID/revision index verified against the upstream snapshot.
// No raw RPC forwarding, credentials, user input in database queries or write binding.
const site = 'https://min-dex.github.io';
const digest = 'c309bb6ffae7208f1f13c7cd6c85f7f86ea2c56c8d495938f919d28170996bb6';
const headers = {'Access-Control-Allow-Origin':site,'Content-Type':'application/json',
  'X-Content-Type-Options':'nosniff','Cache-Control':'public,max-age=86400,immutable'};
let verified;
async function snapshot(source) {
  const entries = (await source.praiseIndex()).map(({id,revision})=>[id,revision]);
  const bytes = new TextEncoder().encode(JSON.stringify(entries));
  const hash = await crypto.subtle.digest('SHA-256',bytes);
  if (Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('') !== digest)
    throw Error('Index drift');
  return bytes;
}
export default {
  async fetch(request,env) {
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.pathname !== '/index/'+digest || url.search ||
        request.headers.get('Origin') !== site || request.headers.has('Authorization') ||
        request.headers.has('Cookie')) return new Response(null,{status:404});
    try {
      verified ??= await snapshot(env.SOURCE);
      return new Response(verified,{headers});
    } catch {
      return new Response(null,{status:503,headers:{...headers,'Cache-Control':'no-store'}});
    }
  }
};
