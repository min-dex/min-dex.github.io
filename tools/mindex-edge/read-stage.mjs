import {WorkerEntrypoint} from 'cloudflare:workers';
import {api} from './api.mjs';

// Private service binding only. Keep all write methods off the replica test service.
export default class MindexReadStage extends WorkerEntrypoint {
  fetch() { return new Response(null,{status:404}); }
  worshipHead(id){return api(this.env).worshipHead(id)}
  praiseIndex(){return api(this.env).praiseIndex()}
  praiseStatus(){return api(this.env).praiseStatus()}
  pollRevisions(sid,ids){return api(this.env).pollRevisions(sid,ids)}
  bulletinEditor(id,includeRow=true) { return api(this.env).bulletinEditor(id,includeRow); }
  revision(kind,id) {
    if(kind!=='worship'&&kind!=='praise')throw Error('INVALID_INPUT');
    return api(this.env).revision(kind,id);
  }
  readMany(...args) { return api(this.env).readMany(...args); }
  chapters(...args) { return api(this.env).chapters(...args); }
  catalog(...args) { return api(this.env).catalog(...args); }
}
