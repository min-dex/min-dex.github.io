import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {normalizeKeynoteHtml} from '../mindex.keynote-html-engine.mjs';

test('KEY replacement confirms first, uploads playback before one save and keeps the previous deck on preparation failure',async()=>{
  for(const mode of ['success','conversion-failure','invalid-folder','upload-failure','save-uncertain','edit','draft','project','cancel','recovery-cancel']) {
    const authored={note:'keep note',lyrics:['keep'],timing:[1,2],offeringVariants:{praise:'keep'}};
    const priorAsset={url:'https://media.example/previous.key',keynoteHtml:{url:'https://media.example/previous/manifest.json'}};
    const previous=JSON.stringify({...authored,asset:priorAsset});
    const item={id:'item',raw_title:'keep title',memo:previous};
    let saves=0, prepared=false, confirmations=0, pendingText=false;
    const completed=[];
    const uploaded=new Set(),removed=[];
    const bucket={
      getPublicUrl:path=>({data:{publicUrl:'https://media.example/'+path}}),
      async upload(path){
        assert.equal(item.memo,previous,'editor changed before all uploads completed');
        if(path.endsWith('slide.png')){
          await Promise.resolve();
          if(mode==='upload-failure')throw Error('upload failed');
          if(mode==='edit')item.memo=JSON.stringify({...authored,note:'edited during upload',asset:priorAsset});
          if(mode==='draft')pendingText=true;
          if(mode==='project')state.config.url='other';
        }
        if(path.endsWith('manifest.json'))assert.ok(completed.some(value=>value.endsWith('slide.png')));
        uploaded.add(path);completed.push(path);return {};
      },
      async remove(paths){removed.push(...paths);for(const path of paths)uploaded.delete(path);},
    };
    const state={selectedServiceId:'service',services:[{id:'service'}],config:{url:'project'},dirty:{service:false},client:{storage:{from:()=>bucket}}};
    const file=new File(['selected KEY'],'slides.key');
    const sha256=Buffer.from(await webcrypto.subtle.digest('SHA-256',await file.arrayBuffer())).toString('hex');
    const manifestFile=new File(['fixture'],'manifest.json');
    const manifest={pages:20,format:'apple-keynote-html-v1',sourceSha256:sha256,slides:[{thumbnail:'assets/slide.png'}]};
    const ctx=vm.createContext({console,File,Blob,URL,Map,Set,Uint8Array,TextDecoder,crypto:webcrypto,Promise,JSON,Number,Error,
      window:{confirm:()=>{confirmations++;assert.equal(prepared,false,'ask before conversion');return mode!=='cancel';}},state,
      input:{files:[file],dataset:{serviceId:'service'},hasAttribute:()=>true,disabled:false,value:'selected'},
      PRESENTER_MEDIA_STORAGE_BUCKET:'media',PRESENTER_MEDIA_CACHE_CONTROL:'3600',
      getServiceItems:()=>[item],parseServiceItemMemo:JSON.parse,serializeServiceItemMemo:JSON.stringify,normalizeServiceAsset:x=>x,
      showToast(){},markServiceElementDirty(){},renderCurrentServiceModuleDetail(){},renderServiceList(){},updateSaveState(){},
      serviceHasPendingTextEdits:()=>pendingText,
      preparePresenterKeynoteWithRecovery:async(_file,_unchanged,expectedHash)=>{
        assert.equal(confirmations,1);assert.equal(expectedHash,sha256);
        if(mode==='conversion-failure')throw Error('conversion failed');
        if(mode==='recovery-cancel')return null;
        prepared=true;return [manifestFile];
      },
      saveServiceItemMutation:async()=>{
        saves++;
        const asset=JSON.parse(item.memo).asset;
        assert.equal(asset.original.sha256,asset.keynoteHtml.sourceSha256);
        assert.equal(asset.keynoteHtml.pages,20);
        assert.ok(completed.at(-1).endsWith('manifest.json'));
        if(mode==='save-uncertain')throw Error('uncertain');
        return true;
      },
    });
    for(const name of ['mindex.pptx.js','mindex.keynote-html.js'])vm.runInContext(fs.readFileSync(new URL('../'+name,import.meta.url),'utf8'),ctx);
    ctx.validateFolder=async(_files,expectedHash)=>{
      assert.equal(expectedHash,sha256);
      if(mode==='invalid-folder')throw Error('invalid export');
      const byName=new Map([['manifest.json',manifestFile],['assets/slide.png',new Blob(['slide'])]]);
      return {module:{normalizeKeynoteHtml,keynoteStoragePlan:async()=>({byName,manifestBytes:new Uint8Array([1]),manifest})},manifest,byName};
    };
    vm.runInContext('validatePresenterKeynoteFolder=validateFolder',ctx);
    ctx.item=item;
    const result=await vm.runInContext('importPresenterPptx(input,item)',ctx);
    assert.equal(result,mode==='success');
    const content=JSON.parse(item.memo);for(const key of Object.keys(authored))assert.deepEqual(content[key],key==='note'&&mode==='edit'?'edited during upload':authored[key]);
    assert.equal(item.raw_title,'keep title');assert.equal(ctx.input.disabled,false);assert.equal(vm.runInContext('presenterPptxImports.size',ctx),0);
    const attempted=['success','save-uncertain'].includes(mode);
    assert.equal(confirmations,1);
    assert.equal(saves,attempted?1:0);
    if(!attempted)assert.deepEqual(content.asset,priorAsset);
    assert.equal(uploaded.size,attempted?3:0,'cleanup must preserve only media that may have committed');
    if(['cancel','conversion-failure','recovery-cancel','invalid-folder'].includes(mode))assert.equal(completed.length,0);
    if(['edit','draft','project','upload-failure'].includes(mode))assert.ok(removed.some(path=>path.endsWith('/source.key')));
  }
});

test('20-slide PPTX upload stays direct and does not contact the Mac companion',async()=>{
  const item={id:'item',memo:JSON.stringify({note:'keep'})};let saves=0,helperCalls=0;const messages=[];
  const bucket={upload:async()=>({}),getPublicUrl:p=>({data:{publicUrl:'https://media.example/'+p}})};
  const state={selectedServiceId:'service',services:[{id:'service'}],config:{url:'project'},dirty:{service:false},client:{storage:{from:()=>bucket}}};
  const ctx=vm.createContext({console,File,Blob,URL,Map,Set,Uint8Array,TextDecoder,crypto:webcrypto,Promise,JSON,Number,Error,
    window:{confirm:()=>true},state,item,PRESENTER_MEDIA_STORAGE_BUCKET:'media',PRESENTER_MEDIA_CACHE_CONTROL:'3600',input:{files:[new File(['pptx fixture'],'slides.pptx')],dataset:{serviceId:'service'},value:'selected',disabled:false},
    getServiceItems:()=>[item],parseServiceItemMemo:JSON.parse,serializeServiceItemMemo:JSON.stringify,normalizeServiceAsset:x=>x,
    showToast:message=>messages.push(message),markServiceElementDirty(){},renderCurrentServiceModuleDetail(){},renderServiceList(){},updateSaveState(){},
    preparePresenterKeynoteWithRecovery:async()=>{helperCalls++;throw Error('PPTX must not need a helper');},
    saveServiceItemMutation:async()=>{saves++;state.dirty.service=false;return true;}
  });
  vm.runInContext(fs.readFileSync(new URL('../mindex.pptx.js',import.meta.url),'utf8'),ctx);
  ctx.parseFixture=async()=>({deck:{width:1920,slides:Array.from({length:20},()=>({animations:[],elements:[]})),dispose(){}},runtime:{slideToPng:async()=>new Blob(['thumb']),groupSteps:()=>[]}});
  vm.runInContext("parsePresenterPptx=parseFixture;uploadPresenterPptxSource=async()=> 'https://media.example/source.pptx'",ctx);
  assert.equal(await vm.runInContext('importPresenterPptx(input,item)',ctx),true,messages.join(';'));
  assert.equal(helperCalls,0);assert.equal(saves,1);
  const memo=JSON.parse(item.memo);assert.equal(memo.note,'keep');assert.equal(memo.asset.slides.length,20);assert.equal(memo.asset.original.format,'pptx');
});
