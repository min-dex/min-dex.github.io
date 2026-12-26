import {WorkerEntrypoint} from 'cloudflare:workers';
import {api} from './api.mjs';

// Private service binding only. Keep all write methods off the replica test service.
export default class MindexReadStage extends WorkerEntrypoint {
  fetch() { return new Response(null,{status:404}); }
  bulletinEditor(id,includeRow=true) { return api(this.env).bulletinEditor(id,includeRow); }
  readMany(...args) { return api(this.env).readMany(...args); }
  chapters(...args) { return api(this.env).chapters(...args); }
  catalog(...args) { return api(this.env).catalog(...args); }
}
