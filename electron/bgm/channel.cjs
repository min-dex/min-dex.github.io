const {createBridge}=require('./bridge.cjs');

module.exports=function bindBgm({ipcMain,shell,allowed}){
  let active, opening=false;
  function close(){
    active?.close();
    active=null;
  }
  ipcMain.handle('mindex:bgm',async(event,action,value)=>{
    if(!allowed(event))return false;
    if(action==='state')return active?.state||'offline';
    if(action==='close'){close();return true}
    if(action!=='open')return active?.command(action,value)??false;
    if(opening||active&&active.state!=='offline')return false;
    opening=true;
    const sender=event.sender;
    try{
      close();
      const bridge=await createBridge(s=>{
        if(bridge===active&&!sender.isDestroyed())sender.send('mindex:bgm-state',s);
      });
      if(sender.isDestroyed()||!allowed(event)){bridge.close();return false}
      active=bridge;
      await shell.openExternal(bridge.url);
      return true;
    }catch{close();return false}
    finally{opening=false}
  });
  return close;
};
