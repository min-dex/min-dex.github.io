"""Offline projection export, including the actual download and container contents."""
import base64
import io
import re
from pathlib import Path
from zipfile import ZipFile
from smoke_app import launch_chromium, start_local_app_server, sync_playwright


def main():
    server, url = start_local_app_server()
    try:
        with sync_playwright() as p:
            for engine in ('chromium', 'webkit'):
                browser = launch_chromium(p) if engine == 'chromium' else p.webkit.launch()
                page = browser.new_page(viewport={'width': 1024, 'height': 768})
                page.route('**/*supabase*/**', lambda r: r.abort())
                page.on("pageerror",lambda e: print(str(e)[:180],flush=True))
                page.goto(url)
                page.wait_for_function("typeof runPresenterAction==='function'&&!document.body.classList.contains('ui-booting')")
                page.evaluate("""() => {
                  const id='export-test';
                  state.services=[{id,type_id:'friday',date:'2026-12-25'}];
                  const lyric={id:'a',type:'lyrics',elementType:'praise',layout:'lower_bar_text',text:'함께 찬양해요',title:'찬양'};
                  const slides=[lyric,{...lyric,id:'b',hidden:true},{...lyric,id:'c',outputContext:'chromakey',text:'다음 화면입니다'}];
                  Object.assign(state.presenter,{serviceId:id,slides,index:2,sourceItems:state.serviceItems[id]||null,
                    sourceSignature:presenterSlideBuildSourceSignature(id),outputWindow:{closed:false}});
                  window.beforeExport=JSON.stringify(slides);
                  window.errors=[];
                  showToast=(text,kind)=>{if(kind==='error')errors.push(text)};
                  refs.detailPane.innerHTML=renderPresenterScreenManagement(id,slides);
                }""")
                images=[]
                for fmt in ('pptx','pdf'):
                    with page.expect_download(timeout=60000) as event:
                        page.locator('[data-presenter-action=export-'+fmt+']').first.click()
                        page.wait_for_function('!presenterExportBusy',timeout=55000)
                        assert not page.evaluate('errors'), page.evaluate('errors')
                    file=event.value
                    assert file.suggested_filename.endswith('.'+fmt)
                    data=file.path().read_bytes()
                    if fmt=='pptx':
                        with ZipFile(io.BytesIO(data)) as deck:
                            assert len([n for n in deck.namelist() if re.fullmatch(r'ppt/slides/slide\d+.xml',n)])==2
                            images=[deck.read(n) for n in deck.namelist() if n.startswith('ppt/media/') and n.endswith(('.jpg','.jpeg'))]
                            assert len(images)==2 and images[0]!=images[1]
                    else:
                        assert data.startswith(b'%PDF-') and data.count(b'/Subtype /Image')==2
                        assert all(image in data for image in images)
                    assert page.evaluate('state.presenter.index===2 && JSON.stringify(state.presenter.slides)===beforeExport && !document.querySelector(".svc-export-progress")')
                    print(engine,fmt,len(data),flush=True)
                # Equal files could still both be missing the Christmas background.
                assert page.evaluate("""async data=>{
                    const img=new Image();img.src='data:image/jpeg;base64,'+data; await img.decode();
                    const ctx=document.createElement('canvas').getContext('2d');
                    ctx.drawImage(img,0,0);
                    const [r,g,b]=ctx.getImageData(20,20,1,1).data;
                    return r>g+30 && b>g+30;
                }""", base64.b64encode(images[0]).decode())
                assert page.evaluate("""async data=>{
                    const img=new Image();img.src='data:image/jpeg;base64,'+data; await img.decode();
                    const canvas=document.createElement('canvas');
                    const ctx=canvas.getContext('2d');
                    ctx.drawImage(img,0,0);
                    const [r,g,b]=ctx.getImageData(5,5,1,1).data;
                    return img.width===1920&&img.height===1080&&r<10&&g>245&&b<10;
                }""", base64.b64encode(images[1]).decode())
                if page.evaluate("!!document.createElement('video').canPlayType('video/mp4')"):
                    page.evaluate("""() => {
                        state.presenter.slides=[{type:'video',elementType:'video',id:'movie',layout:'media',
                          videoSrc:'assets/presenter/chromakey-ready-loop-fast.mp4'}];
                        state.presenter.index=0;
                    }""")
                    with page.expect_download(timeout=60000) as event:
                        page.locator('[data-presenter-action=export-pptx]').first.click()
                        page.wait_for_function('!presenterExportBusy',timeout=55000)
                        assert not page.evaluate('errors'),page.evaluate('errors')
                    with ZipFile(event.value.path()) as deck:
                        movies=[n for n in deck.namelist() if n.endswith('.mp4')]
                        assert len(movies)==1
                        assert deck.read(movies[0])==Path('assets/presenter/chromakey-ready-loop-fast.mp4').read_bytes()
                        assert b'videoFile' in deck.read('ppt/slides/slide1.xml')
                        assert movies[0].split('/')[-1].encode() in deck.read('ppt/slides/_rels/slide1.xml.rels')
                        print(engine,'embedded video PASS',flush=True)
                    with page.expect_download(timeout=60000) as event:
                        page.locator('[data-presenter-action=export-pdf]').first.click()
                        page.wait_for_function('!presenterExportBusy',timeout=55000)
                        assert not page.evaluate('errors'),page.evaluate('errors')
                    static=event.value.path().read_bytes()
                    assert static.count(b'/Subtype /Image')==1 and b'/RichMedia' not in static
                browser.close()
    finally:
        server.shutdown()


if __name__=='__main__':
    main()
