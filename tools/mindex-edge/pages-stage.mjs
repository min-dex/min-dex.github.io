import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {api} from './api.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const path = '/rest/v1/rpc/get_single_praise_records_v1';

export default {
  async fetch(request, env) {
    const deny = () => new Response(null, {status:404, headers:{'Cache-Control':'no-store'}});
    const url = new URL(request.url);
    const left = Number(env.EXPIRES) - Date.now();
    const same = !!env.SITE && env.SITE === url.origin &&
      /^https:\/\/mindex-kr-route-[a-f0-9]{12}\.pages\.dev$/.test(env.SITE) &&
      request.headers.get('Origin') === env.SITE;
    if (!(left > 0 && left <= 600000) || url.pathname !== path || url.search ||
        !/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(env.ORIGIN) ||
        (!same && request.headers.get('Origin') !== env.ORIGIN)) return deny();
    const headers = {
      'Timing-Allow-Origin':env.ORIGIN,
      'Access-Control-Allow-Origin':env.ORIGIN, 'Access-Control-Allow-Methods':'POST',
      'Access-Control-Allow-Headers':'authorization,content-type,apikey,x-client-info,content-profile,accept-profile',
      'Access-Control-Expose-Headers':'X-Mindex-Route',
      'Cache-Control':'no-store', 'X-Test-Path':'ready', Vary:'Origin'
    };
    if (request.method === 'OPTIONS') return new Response(null,{status:204,headers});
    const auth = request.headers.get('Authorization');
    if (request.method !== 'POST' || request.cf?.country !== 'KR' ||
        !(Number(request.headers.get('Content-Length')) > 0 &&
          Number(request.headers.get('Content-Length')) <= 8192)) return deny();
    // Optional test-only envelope. Bind every byte to the random trial and fixture.
    const direct = !request.headers.has('Authorization') &&
      request.headers.get('Content-Type') === 'text/plain' && !!env.ENVELOPE;
    if (!direct && (!/^Bearer [a-f0-9]{64}$/.test(auth) || hash(auth) !== env.PROOF)) return deny();
    if (env.SITE && (direct || request.headers.has('Cookie') ||
        request.headers.get('apikey') !== auth.slice(7) ||
        request.headers.get('Content-Type') !== 'application/json')) return deny();
    const raw = await request.text();
    if (direct && (request.headers.has('Cookie') || hash(raw) !== env.ENVELOPE ||
        !/^[a-f0-9]{64}\n/.test(raw))) return deny();
    const body = direct ? raw.slice(65) : raw;
    if (hash(body) !== env.BATCH) return deny();
    const {ids} = JSON.parse(body);
    if (!Array.isArray(ids) || ids.length !== 43 || new Set(ids).size !== 43) return deny();
    const stats = {same, direct, entry:request.cf.colo, db:[], calls:0, reads:0, writes:0};
    const APP = {
      prepare(sql) {
        if (!sql.startsWith('SELECT ') || sql.includes(';')) throw Error('read only');
        return env.APP.prepare(sql);
      },
      async batch(stmts) {
        stats.calls++;
        const result = await env.APP.batch(stmts);
        for (const {meta} of result) {
          stats.reads += meta.rows_read;
          stats.writes += meta.rows_written;
          if (meta.served_by_colo && !stats.db.includes(meta.served_by_colo))
            stats.db.push(meta.served_by_colo);
        }
        return result;
      }
    };
    const start = Date.now();
    const rows = await api({APP}).latestPraise(ids);
    const accepted = request.cf.clientAcceptEncoding ?? request.headers.get('Accept-Encoding') ?? '';
    if (request.headers.get('Accept') === 'application/json; profile=packed' &&
        accepted.split(',').some(codec => codec.trim().toLowerCase() === 'gzip')) {
      const data = gzipSync(JSON.stringify(rows), {level:6});
      stats.packed = data.byteLength;
      stats.ms = Date.now() - start;
      headers['X-Mindex-Route'] = JSON.stringify(stats);
      headers['Content-Type'] = 'application/json';
      headers['Content-Encoding'] = 'gzip';
      headers['Cache-Control'] = 'no-store, no-transform';
      return new Response(data, {headers, encodeBody:'manual'});
    }
    stats.ms = Date.now() - start;
    headers['X-Mindex-Route'] = JSON.stringify(stats);
    return Response.json(rows, {headers});
  }
};
