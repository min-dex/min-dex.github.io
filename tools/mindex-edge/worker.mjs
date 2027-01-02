import {WorkerEntrypoint} from 'cloudflare:workers';
import {uploadForRollback} from './rollback-media.mjs';
import {api} from './api.mjs';

// Only a trusted Worker with a service binding can use this RPC interface.
export default class MindexStage extends WorkerEntrypoint {
  fetch() { return new Response(null,{status:404}); }
  operationsPolicy(){return api(this.env).operationsPolicy()}
  operationsSummary(){return api(this.env).operationsSummary()}
  worshipHead(id){return api(this.env).worshipHead(id)}
  praiseStatus(){return api(this.env).praiseStatus()}
  pollRevisions(sid,ids){return api(this.env).pollRevisions(sid,ids)}
  bulletinEditor(...args) { return api(this.env).bulletinEditor(...args); }
  receipt(...a){return api(this.env).receipt(...a)}
  atomic(...a){return api(this.env).atomic(...a)}
  canRetirePraise(id){return api(this.env).canRetirePraise(id)}
  nextPraise(...a){return api(this.env).nextPraise(...a)}
  praiseIndex(){return api(this.env).praiseIndex()}
  list(...args) { return api(this.env).list(...args); }
  latestPraise(ids){return api(this.env).latestPraise(ids)}
  readMany(...args){return api(this.env).readMany(...args)}
  read(...args) { return api(this.env).read(...args); }
  // Service-binding only. The caller must enforce upload permissions first.
  uploadForRollback(path,bytes,mime){
    if(this.env.ROLLBACK_CAPTURE!=='1')throw Error('capture disabled');
    return uploadForRollback(this.env.APP,this.env.VIDEO,path,bytes,mime);
  }
  save(input) { return api(this.env).save(input); }
  drafts(...args) { return api(this.env).drafts(...args); }
  recover(...args) { return api(this.env).recover(...args); }
  revision(...args){return api(this.env).revision(...args)}
  deviceHeads(...args){return api(this.env).deviceHeads(...args)}
  importedState(...args){return api(this.env).importedState(...args)}
  seedState(...args){return api(this.env).seedState(...args)}
  catalog(...args){return api(this.env).catalog(...args)}
  candidates(ids){return api(this.env).candidates(ids)}
  searchBible(...a){return api(this.env).searchBible(...a)}
  bookRows(){return api(this.env).bookRows()}
  translationRows(){return api(this.env).translationRows()}
  chapters(...args){return api(this.env).chapters(...args)}
  chapter(...args){return api(this.env).chapter(...args)}
  translations(){return api(this.env).translations()}
  scripture(...args) { return api(this.env).scripture(...args); }
}
