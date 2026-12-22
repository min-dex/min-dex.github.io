"""Staged Pages HTML versions boot files by content hash only for its own release."""
import importlib.util
import os
os.environ['MINDEX_SMOKE_OFFLINE'] = '1'
from pathlib import Path
import re
from urllib.parse import urlsplit, parse_qs

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('stage_pages', ROOT / 'cloud/stage_pages.py')
stager = importlib.util.module_from_spec(spec)
spec.loader.exec_module(stager)

source = (ROOT / 'index.html').read_text()
fallback = re.search(r'const fallbackVersion = "([^"]+)"', source)[1]
assets = stager.asset_hashes(ROOT)
staged = stager.embed_asset_map(source, assets)
assert staged.count('const fallbackAssets = {"') == 1

from smoke_app import launch_chromium, start_local_app_server, sync_playwright

server, url = start_local_app_server()
try:
    with sync_playwright() as p:
        for engine in ('chromium', 'webkit'):
            browser = launch_chromium(p) if engine == 'chromium' else p.webkit.launch()
            for release in (fallback, 'test-newer-release'):
                page = browser.new_page()
                requests = []
                page.route('**/*', lambda r: r.continue_() if urlsplit(r.request.url).hostname == '127.0.0.1' else r.abort())
                page.route('**/index.html*', lambda r: r.fulfill(status=200, content_type='text/html', body=staged))
                release_body = {'version': release}
                page.route('**/mindex-release.json*', lambda r: r.fulfill(json=release_body))
                page.on('request', lambda r: requests.append(r.url))
                page.goto(url, wait_until='domcontentloaded')
                page.wait_for_function("typeof state!=='undefined'&&!document.body.classList.contains('ui-booting')")
                executed = page.locator('script[src]').evaluate_all('(nodes)=>nodes.map(n=>n.src)')
                executed += page.locator('link[rel=stylesheet]').evaluate_all('(nodes)=>nodes.map(n=>n.href)')
                local = [u for u in executed if '/vendor/' not in u and urlsplit(u).path.endswith(('.js', '.css'))]
                assert len(local) > 40, local
                for u in local:
                    name = urlsplit(u).path.rsplit('/', 1)[1]
                    tag = parse_qs(urlsplit(u).query).get('v')
                    expected = assets[name] if release == fallback else release
                    assert tag == [expected], (release, u)
                if release == fallback:
                    # Speculative preloads and execution share one URL per file.
                    for u in local:
                        assert sum(r.split('?')[0] == u.split('?')[0] for r in requests if '/vendor/' not in r) == 1, u
                assert page.evaluate('MINDEX_RELEASE') == release
                # Dynamic storage import uses the selected release, even on hash-staged pages.
                state_urls = page.locator('link[rel=modulepreload][href*="mindex.server-state.mjs"]').evaluate_all('(links)=>links.map(link=>link.href)')
                selected = [u for u in state_urls if parse_qs(urlsplit(u).query).get('v') == [release]]
                assert len(selected) == 1, state_urls
                page.evaluate("async url => { await import(url); }", selected[0])
                assert requests.count(selected[0]) == 1, (engine, release, selected)
                page.close()
            print('PASS content-hash boot URLs for own release, version URLs for newer release', engine, flush=True)
            browser.close()
finally:
    server.shutdown()
