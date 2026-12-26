"""Explicit staging probe. No automatic deployment or persistent secrets."""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import re
import secrets
import shutil
import statistics
import subprocess
import tempfile
import time

from stage_ready import PATH, wait_ready


def digest(s):
    return hashlib.sha256(s.encode()).hexdigest()


def prepare(folder, origin, ids, proof):
    cfg = json.loads(Path('read-stage.jsonc').read_text())
    app = cfg['d1_databases'][0]
    if (cfg['account_id'] != 'b69a97186296f577c292b0cfce481aea' or
            app['database_name'] != 'mindex-app' or app['binding'] != 'APP' or
            app['database_id'] != '644a04c4-ba37-4bab-88bd-948119ce5af9'):
        raise ValueError('Unexpected replica')
    if len(ids) != 43 or len(set(ids)) != 43 or not all(
            re.fullmatch('[a-zA-Z0-9:_-]{1,120}', x) for x in ids):
        raise ValueError('Expected 43 distinct song IDs')
    if not re.fullmatch(r'http://127\.0\.0\.1:\d{1,5}', origin):
        raise ValueError('Expected local preview')
    name = 'mindex-kr-route-' + secrets.token_hex(6)
    config = dict(name=name, pages_build_output_dir='./dist',
                  compatibility_date=cfg['compatibility_date'],
                  compatibility_flags=cfg['compatibility_flags'], d1_databases=[app],
                  vars=dict(ORIGIN=origin, PROOF=digest(proof),
                            BATCH=digest(json.dumps({'ids': ids}, separators=(',', ':'))),
                            EXPIRES=str(int(time.time()*1000)+600000)))
    (folder/'dist').mkdir()
    for module in ('api.mjs', 'pages-stage.mjs'):
        shutil.copyfile(module, folder/module)
    (folder/'dist/_worker.js').write_text("export {default} from '../pages-stage.mjs';\n")
    (folder/'wrangler.json').write_text(json.dumps(config))
    return name


def measure(origin, url, ids, proof, count, compare=False, compare_body=False, nonce=None, same_site=False):
    from playwright.sync_api import sync_playwright
    compare = same_site or compare or compare_body or bool(nonce)
    fingerprints = set()
    with sync_playwright() as pw:
        for engine in (pw.chromium, pw.webkit):
            browser = engine.launch()
            samples = [[], []]
            for i in range(count * (2 if compare else 1)):
                mode = (i+i//2) % 2 if compare else 0
                direct = bool(nonce and engine.name == 'webkit' and mode)
                packed = bool(same_site or (nonce and not direct) or (compare_body and mode))
                page = browser.new_page(service_workers='block')

                site = url if same_site and mode else origin

                def handle(route):
                    address = route.request.url
                    if address == site + '/':
                        response = route.fetch(url=origin+"/", max_redirects=0)
                        headers = response.headers.copy()
                        headers['content-security-policy'] = headers['content-security-policy'].replace(
                            "connect-src 'self'", "connect-src 'self' " + url)
                        html = response.text().replace('location.hostname === "127.0.0.1"', 'location.origin === '+json.dumps(site))
                        return route.fulfill(response=response, headers=headers, body=html)
                    if site != origin and address.startswith(site+'/') and not (
                            address == url+PATH and route.request.headers.get('authorization') == proof):
                        headers = dict(route.request.headers)
                        headers.update(origin=origin, referer=origin+'/')
                        headers.pop('host', None)
                        return route.fulfill(response=route.fetch(url=origin+address[len(site):],headers=headers,max_redirects=0))
                    if url.startswith("http://127.0.0.1:") and address == origin+PATH and (route.request.headers.get("authorization") == proof or (direct and route.request.post_data and route.request.post_data.startswith(nonce+"\n"))):
                        return route.fulfill(response=route.fetch(url=url+PATH, max_redirects=0))
                    if address.startswith(origin+'/') or address == url+PATH:
                        return route.continue_()
                    return route.abort()

                page.route('**/*', handle)
                page.add_init_script("""(([url,path,proof,origin,packed,nonce,sameSite])=>{
                  if(location.origin!==origin || window!==window.top)return;
                  const original=window.fetch.bind(window);
                  let calls=0;
                  window.fetch=async (u,opt)=>{
                    if(!window.probeEnabled || new URL(u.url||u,location.href).pathname!==path)return original(u,opt);
                    if(++calls!==1)throw Error('duplicate request');
                    const req=new Request(u,opt), body=await req.text();
                    if(sameSite){
                      if(req.headers.get('apikey')!==proof.slice(7)||req.headers.get('authorization')!==proof)
                        throw Error('SDK did not supply anonymous auth headers');
                      window.sendAt=performance.now();
                      const res=await original(u,opt);
                      if(!res.ok)throw Error('HTTP '+res.status);
                      window.firstAt=performance.now();
                      window.routeInfo=JSON.parse(res.headers.get('X-Mindex-Route'));
                      return res;
                    }
                    window.sendAt=performance.now();
                    const res=await original(url+path,{method:'POST',body:nonce?nonce+'\\n'+body:body,credentials:'omit',
                      redirect:'error',signal:AbortSignal.timeout(8000),
                      headers:nonce?{'Content-Type':'text/plain'}:{Accept:packed?'application/json; profile=packed':'application/json',Authorization:proof,'Content-Type':'application/json'}});
                    if(!res.ok)throw Error('HTTP '+res.status);
                    window.firstAt=performance.now();
                    window.routeInfo=JSON.parse(res.headers.get('X-Mindex-Route'));
                    return res;
                  };
                })(%s)""" % json.dumps([origin if url.startswith("http://127.0.0.1:") else url,PATH,None if direct else proof,site,packed,nonce if direct else None,same_site]))
                if (same_site or mode or compare_body or nonce) and url.startswith("https:"):
                    js=Path('praise-transport.mjs').read_text().replace('export ','')
                    page.add_init_script('''(()=>{%s
                      if(location.origin!==%s || window!==window.top)return;
                      const observer=new MutationObserver(()=>{if(document.head){
                        observer.disconnect();connectPraise(%s)
                      }});
                      observer.observe(document,{childList:true,subtree:true});
                    })()'''%(js,json.dumps(site),json.dumps(url)))
                page.goto(site, wait_until='domcontentloaded')
                page.wait_for_function("""() => {try {return typeof state!=='undefined' && state.client &&
                  state.client.supabaseUrl===location.origin && window.MINDEX_BACKEND==='local-d1'
                  && !!window.MindexSingleSong} catch {return false}}""", timeout=12000)
                if same_site:
                    page.evaluate('''([url,key])=>{
                      window.trialClient=window.supabase.createClient(url,key,{
                        auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
                        global:{fetch:(u,opt)=>{const headers=new Headers(opt.headers);
                          headers.set('Accept','application/json; profile=packed');
                          return window.fetch(url+new URL(u).pathname,{...opt,headers,redirect:'error',credentials:'omit',signal:AbortSignal.timeout(8000)})}}
                      })
                    }''',[site if url.startswith("http:") else url,proof[7:]])
                result = page.evaluate("""async ids=>{
                  window.probeEnabled=true;
                  const repo=MindexSingleSong.createRpcRepository(window.trialClient || state.client);
                  const start=performance.now(), rows=await repo.read(ids), ms=performance.now()-start;
                  const bytes=new TextEncoder().encode(JSON.stringify(rows));
                  const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).join('.');
                  const r=performance.getEntriesByType('resource').filter(x=>x.name.endsWith('/get_single_praise_records_v1')).pop();
                  const timing={start,send:window.sendAt,headers:window.firstAt,end:start+ms};
                  if(r)for(const key of ['startTime','fetchStart','domainLookupStart','domainLookupEnd','connectStart','secureConnectionStart','connectEnd','requestStart','responseStart','responseEnd','transferSize','encodedBodySize','decodedBodySize','nextHopProtocol'])timing[key]=r[key];
                  return {meta:{...window.routeInfo,timing},ms,fingerprint,n:rows.length};

                }""", ids)
                if same_site:
                    page.wait_for_load_state("networkidle", timeout=8000)
                page.unroute_all(behavior="wait")
                page.close()
                meta = result['meta']
                fingerprints.add(result['fingerprint'])
                if (len(fingerprints) != 1 or result['n'] != 43 or meta['reads'] != 43
                        or meta['calls'] != 4 or meta['writes'] != 0 or not meta.get('entry')):
                    raise RuntimeError('Unexpected route, results or D1 usage')
                if bool(meta.get('packed')) != packed or meta['direct'] != direct:
                    raise RuntimeError('Unexpected compression variant')
                if same_site:
                    if meta['same'] != bool(mode):
                        raise RuntimeError('Unexpected origin')
                    print('trial',json.dumps([engine.name,mode,result['ms'],meta]),flush=True)
                samples[mode].append((result['ms'], meta))
            browser.close()
            for mode, group in enumerate(samples):
                if group:
                    if not same_site:
                        report(engine.name, mode, group, compare_body, bool(nonce))


def report(engine, mode, group, compare_body=False, webkit_trial=False):
    from collections import Counter
    series = {}
    def add(name, value):
        if value >= 0:
            series.setdefault(name, []).append(value)
    routes = Counter()
    for ms, meta in group:
        routes[(meta['entry'], tuple(meta['db']))] += 1
        t = meta['timing']
        add('total', ms)
        add('navigation_to_result', t['end'])
        add('handler', meta['ms'])
        add('fetch_to_headers', t['headers']-t['send'])
        add('headers_to_result', t['end']-t['headers'])
        if t.get('requestStart') and t.get('responseStart'):
            add('before_request_including_preflight', t['requestStart']-t['send'])
            add('connect_including_tls', t['connectEnd']-t['connectStart'])
            add('first_byte', t['responseStart']-t['requestStart'])
            add('body_transfer', t['responseEnd']-t['responseStart'])
            add('after_transfer', t['end']-t['responseEnd'])
        if ms > 1000:
            print('slow', engine, mode, meta['entry'], meta['ms'], t)
    labels = ('preconnect', 'preconnect+gzip') if compare_body else ('baseline', 'preconnect')
    if webkit_trial:
        labels = ('packed', 'direct' if engine == 'webkit' else 'packed-control')
    print(engine, labels[mode], routes,
          'over 1s', sum(x > 1000 for x in series['total']))
    for name, values in series.items():
        print(name, len(values), 'median', round(statistics.median(values),1),
              'p95', round(sorted(values)[math.ceil(.95*len(values))-1],1), flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--live', action='store_true', required=True)
    parser.add_argument('--profile', required=True)
    experiment = parser.add_mutually_exclusive_group()
    experiment.add_argument('--compare-preconnect', action='store_true')
    experiment.add_argument('--compare-body', action='store_true')
    experiment.add_argument('--compare-webkit', action='store_true')
    experiment.add_argument('--compare-auth', action='store_true')
    parser.add_argument('--count', type=int, choices=range(1,51), default=20)
    args = parser.parse_args()
    if not re.fullmatch('mindex-[a-z0-9-]+', args.profile):
        parser.error('Use a dedicated Mindex staging profile')
    sql = "SELECT id FROM heads WHERE kind='praise' ORDER BY id LIMIT 43 OFFSET 160"
    data = subprocess.check_output(['./cf-mindex','d1','execute','mindex-app','--remote',
                                    '--json','--command',sql], text=True)
    ids = [r['id'] for r in json.loads(data)[0]['results']][::-1]
    server = subprocess.Popen(['node','preview.mjs'], stdout=subprocess.PIPE, text=True)
    try:
        origin = server.stdout.readline().strip()
        proof = 'Bearer '+secrets.token_hex(32)
        with tempfile.TemporaryDirectory(prefix='mindex-pages-') as tmp:
            name = prepare(Path(tmp), origin, ids, proof)
            url = 'https://'+name+'.pages.dev'

            nonce = secrets.token_hex(32) if args.compare_webkit else None
            if args.compare_auth:
                cfg_path = Path(tmp)/'wrangler.json'
                cfg = json.loads(cfg_path.read_text())
                if cfg['vars']['BATCH'] != '99e416bf93a392357ce88adc576506443458ea6d865eddbf865d0953191175aa':
                    raise RuntimeError('Unexpected song selection')
                cfg['vars']['SITE'] = url
                cfg_path.write_text(json.dumps(cfg))
            if nonce:
                cfg_path = Path(tmp)/'wrangler.json'
                cfg = json.loads(cfg_path.read_text())
                cfg['vars']['ENVELOPE'] = digest(nonce+'\n'+json.dumps({'ids':ids}, separators=(',', ':')))
                cfg_path.write_text(json.dumps(cfg))

            def pages(*options):
                return subprocess.check_output(['./cf-mindex','pages',*options,'--cwd',tmp,
                                                '--profile',args.profile], text=True, timeout=90)
            pages('project','create',name,'--force','--production-branch','main')
            print('Temporary project',name,flush=True)
            try:
                pages('deploy','dist','--force','--project-name',name,'--branch','main')
                wait_ready(url, origin)
                measure(origin, url, ids, proof, args.count, args.compare_preconnect, args.compare_body, nonce, args.compare_auth)
            finally:
                pages('project','delete',name,'--yes')
                if name in pages('project','list'):
                    raise RuntimeError('Check temporary project cleanup')
                print('Removed',name)
    finally:
        server.terminate()
        server.wait(timeout=10)


if __name__ == '__main__':
    main()
