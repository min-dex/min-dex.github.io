// Mount in the authenticated caller. No default identity or header-based scope fallback.
export async function handlePraiseRequest(request, catalog, authenticate) {
  const error=(status,code)=>Response.json({code},{status,headers:{'Cache-Control':'no-store'}});
  const url=new URL(request.url);
  if (!url.pathname.startsWith('/v1/praise/')) return error(404,'NOT_FOUND');
  if (request.method!=='GET') return error(405,'METHOD_NOT_ALLOWED');
  if (typeof authenticate!=='function') return error(401,'UNAUTHENTICATED');
  try {
    const principal=await authenticate(request);
    if (!principal?.subject) return error(401,'UNAUTHENTICATED');
    const {subject,tenantId,scopes}=principal;
    return await catalog.read(url.pathname+url.search,{subject,tenantId,scopes});
  } catch { return error(503,'CATALOG_UNAVAILABLE'); }
}
