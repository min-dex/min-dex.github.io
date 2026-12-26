"""Presence expiry, error handling and cancellation using only synthetic RPCs."""
import os
os.environ["MINDEX_SMOKE_OFFLINE"] = "1"
from smoke_app import launch_chromium, start_local_app_server, sync_playwright


def exercise(page, url):
    page.route("**/*supabase*/**", lambda route: route.abort())
    page.goto(url, wait_until="networkidle")
    page.wait_for_selector(".monitor-panel", state="attached")
    page.evaluate("""() => {
      const now = Date.now();
      const row = (name, age) => ({id:name, last_seen:new Date(now-age).toISOString(), status:{name}});
      const rows = [null, {id:'invalid', status:null}, row('Active', 0), row('Expired', 181000),
                    {...row('Unknown',0),last_seen:'invalid'}, {...row('Malformed',0),status:[]}];
      window.mode='ok';
      window.reads=0;
      state.client={rpc:(name,args)=>({abortSignal:async signal=>{
        if(name==='mindex_monitor_presence'){
          reads++;
          if(mode==='error') throw Error('private-error-detail');
          if(mode==='pending') return new Promise(resolve=>{
            signal.addEventListener('abort',()=>window.cancelled=true);
            window.finishRead=()=>resolve({data:[row('Late',0)]});
          });
          return {data:rows};
        }
        if(name==='mindex_remote_outputs')return {data:{ok:true,outputs:[{id:'s',title:'Fixture',device:'PC'}]}};
        if(name==='mindex_remote_admin_login')return {data:{ok:true,token:'synthetic'}};
        if(name==='mindex_remote_admin'){
          if(args.p_action==='logout')window.loggedOut=true;
          if(args.p_action==='list'&&mode==='expired')return {data:{error:'expired'}};
          return {data:{ok:true,outputs:[{id:'s',title:'Fixture',device:'PC',code:'0123'}]}};
        }
        if(name==='mindex_monitor_ping')throw Error('private-error-detail');
        return {data:name==='mindex_monitor_register'?'a'.repeat(64):true};
      }})};
      window.dispatchEvent(new Event('online'));
    }""")
    panel = page.locator(".monitor-panel")
    devices = panel.locator("[data-devices]")
    pin = panel.locator("[data-pin]")
    page.click("#monitorPanelBtn")
    devices.get_by_text("Active", exact=True).wait_for()
    assert devices.locator(".monitor-device strong").all_text_contents() == ["Active"]
    page.wait_for_function("document.querySelector('.monitor-share-status').textContent.includes('자동 재시도')")
    page.evaluate("window.firstRow=document.querySelector('[data-devices] .monitor-device')")
    panel.locator("[data-refresh]").click()
    page.wait_for_function("reads>=2 && !document.querySelector('[data-refresh]').disabled")
    assert page.evaluate("firstRow===document.querySelector('[data-devices] .monitor-device')")
    page.evaluate("mode='error'")
    panel.locator("[data-refresh]").click()
    devices.get_by_text("접속 상태를 확인하지 못했습니다.", exact=True).wait_for()
    assert not devices.locator(".monitor-device").count()
    assert "private-error-detail" not in panel.inner_text()
    assert "자동 재시도" in panel.locator(".monitor-share-status").inner_text()
    page.evaluate("mode='ok'")
    panel.locator("[data-refresh]").click()
    devices.get_by_text("Active", exact=True).wait_for()

    panel.locator("[data-show-codes]").click()
    pin.fill("1234")
    panel.locator("[data-check-pin]").click()
    panel.locator("[data-outputs]").get_by_text("0123").wait_for()
    assert pin.input_value() == ""
    page.evaluate("mode='expired'")
    page.wait_for_function("window.loggedOut && !document.querySelector('[data-outputs]').textContent.includes('0123')")
    panel.locator("[data-show-codes]").click()
    pin.fill("4321")
    page.evaluate("mode='pending'")
    panel.locator("[data-refresh]").click()
    page.wait_for_function("typeof window.finishRead==='function'")
    page.evaluate("""() => {
      Object.defineProperty(document,'hidden',{configurable:true,value:true});
      document.dispatchEvent(new Event('visibilitychange'));
      finishRead();
    }""")
    page.wait_for_function("window.cancelled && !document.querySelector('[data-refresh]').disabled")
    assert devices.text_content() == "" and pin.input_value() == ""
    page.evaluate("delete document.hidden;mode='ok';document.dispatchEvent(new Event('visibilitychange'))")
    devices.get_by_text("Active", exact=True).wait_for()
    panel.locator("[data-show-codes]").click()
    pin.fill("4321")
    panel.locator("[data-close]").click()
    page.wait_for_function("document.querySelector('[data-pin]').value===''")
    assert devices.text_content() == ""


if __name__ == "__main__":
    server, url = start_local_app_server()
    try:
        with sync_playwright() as playwright:
            for engine in ("chromium", "webkit"):
                browser = launch_chromium(playwright) if engine == "chromium" else playwright.webkit.launch()
                try:
                    exercise(browser.new_page(), url)
                    print(engine, "PASS presence expiry, redaction, stable rows, cancellation and PIN cleanup", flush=True)
                finally:
                    browser.close()
    finally:
        server.shutdown()
