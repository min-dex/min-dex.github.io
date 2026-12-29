from pathlib import Path
import sys
from playwright.sync_api import sync_playwright

origin = sys.argv[1]
synthetic = sys.stdin.read()
assert len(synthetic)==4 and synthetic.isdigit()
assert origin.startswith('http://127.0.0.1:')
root = Path('../..')
modules = ['mindex.' + name + '.mjs' for name in [
    'edge-client', 'device-fetch', 'remote-session', 'remote-core', 'remote-pairing']]

def route(r):
    url = r.request.url.split('?')[0]
    if url == origin + '/':
        return r.fulfill(content_type='text/html', body='<title>Remote test</title>')
    if url==origin+'/remote.html':
        return r.fulfill(content_type='text/html',body=(root/'remote.html').read_text())
    if url==origin+'/mindex.public-config.js':
        return r.fulfill(content_type='application/javascript',body="window.MINDEX_BACKEND='d1';window.MINDEX_SUPABASE={url:location.origin,anonKey:'fixture'};")
    if url.startswith(origin + '/rest/v1/rpc/mindex_remote_'):
        headers = r.request.headers
        assert not {'x-mindex-device', 'authorization', 'apikey'}.intersection(headers)
        return r.continue_()
    for path in modules+['remote.mjs','mindex.icons.js','remote.preview.mjs','remote.screen.mjs','mindex.remote-admin.mjs','mindex.output-pairing.mjs','vendor/supabase-js.min.js']:
        if url == origin + '/' + path:
            return r.fulfill(content_type='application/javascript', body=(root/path).read_text())
    return r.abort()

with sync_playwright() as pw:
    for engine,admin in [(e,a) for e in (pw.chromium,pw.webkit) for a in (False,True)]:
        with engine.launch() as browser:
            host, phone = browser.new_page(), browser.new_page()
            for page in [host, phone]:
                page.route('**/*', route)
                page.goto(origin)
                page.evaluate("""async()=>{
                  const {remoteClient}=await import('/mindex.edge-client.mjs');
                  const {deviceFetch}=await import('/mindex.device-fetch.mjs');
                  const {openRemote}=await import('/mindex.remote-session.mjs');
                  const send=deviceFetch(location.origin);
                  window.rpc=async(method,params)=>(await send(location.origin+'/rest/v1/rpc/mindex_remote_'+method,{
                   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(params)})).json();
                  window.client=remoteClient(path=>new WebSocket('ws://'+location.host+path));
                  window.openRemote=openRemote;
                  window.notices=[];
                  window.channel=client.channel('mindex.department.assignees.v1')
                   .on('broadcast',{event:'content-committed'},m=>notices.push(m.payload))
                   .subscribe(s=>window.ready=s==='SUBSCRIBED');
                }""")
                page.wait_for_function('window.ready',timeout=5000)
            code = host.evaluate("""async()=>{
              const out=await rpc('output',{p_action:'register'});
              window.tick=guestReady=>rpc('output',{p_action:'tick',p_id:out.id,p_token:out.token,p_info:{guestReady,adminReady:guestReady?[guestReady]:[],multiAdmin:true}});
              window.remove=()=>rpc('output',{p_action:'remove',p_id:out.id,p_token:out.token});
              await tick();return out.code;
            }""")
            try:
                ui=browser.new_page()
                ui.set_default_timeout(6500)
                ui.route('**/*',route)
                ui.goto(origin+'/remote.html')
                ui.locator('#outputList button').first.click()
                ui.fill('#code',synthetic if admin else code)
                ui.click('#connect')
                if not host.evaluate('''async admin=>{
                  for(let i=0;i<30;i++){
                    const result=await tick();
                    const link=admin?result.link:result.guest;
                    if(link){window.guest=link;window.admin=admin;return true}
                    await new Promise(resolve=>setTimeout(resolve,100));
                  }
                  return false;
                }''',admin): raise AssertionError('pairing timed out')
                host.evaluate("""async()=>{
                  window.count=0;
                  window.session=await openRemote({client,host:true,registration:{secret:guest.secret,revoke(){}},
                    read:()=>({live:true,index:window.count,allowed:['next'],total:2}),execute:()=>{window.count++}});
                }""")
                host.wait_for_function('session.listening',timeout=5000)
                host.evaluate('()=>tick(guest.id).then(()=>true)')
                ui.locator('[data-action="next"]').first.click()
                host.wait_for_function('window.count===1',timeout=3000)
                for kind in ['song','bulletin']:
                    assert host.evaluate("""kind=>channel.send({type:'broadcast',event:'content-committed',
                    payload:{id:crypto.randomUUID(),project:'fixture',kind,recordId:'fixture'}})""", kind)=='ok'
                phone.wait_for_function('notices.length===2',timeout=3000)
                assert phone.evaluate('notices.map(x=>x.kind)')==['song','bulletin']
                assert host.evaluate('[window.count,notices.length]')==[1,0]
                print(engine.name,'admin' if admin else 'guest','PASS Remote, next once, song and bulletin notification')
            finally:
                host.evaluate('()=>window.remove()')
