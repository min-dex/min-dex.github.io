// Use the same pinned parser as app.runtime.js. Only declarations reachable
// from the creation rules enter the private Worker. Never evaluate app startup.
const fs = require('node:fs');
const path = require('node:path');
const terser = require('../builddeps/node_modules/terser');
const root = path.resolve(__dirname, '../..');
const sources = ['mindex.worship-model','mindex.worship-persistence','mindex.presenter',
  'mindex.presenter-praise','mindex.presenter-board','mindex.presenter-media-state',
  'mindex.keynote-html','mindex.presenter-controller','mindex.worship-input',
  'mindex.worship-source','mindex.worship-week','mindex.setlist-links','mindex.bulletin',
  'mindex.praise-storage','mindex.inline-text','app'];
const input = name => fs.readFileSync(path.join(root,name+'.js'),'utf8');
const bindings = ['state','window','ensureWorshipServiceRowsLoadedForPersistence','getServiceItems',
  'getServiceOutputItems','selectedServiceForEditor','findServicePraiseSong','getSelectedSong',
  'selectedPresenterBibleTranslation'];
const allowed = new Set([...bindings,'String','Number','Date','Boolean','Set','Object','Array',
  'URL','JSON','undefined','Map','Math','Error','structuredClone','globalThis','WeakMap','NaN','console']);
const roots = ['SERVICE_CATEGORIES','autoUpcomingPublicServiceTargets','worshipServiceExistsForTarget','autoWorshipServicePayload',
  'normalizeWorshipService','normalizeWorshipServiceType','calendarAssigneeRowsForNewService',
  'worshipCreationRowsForDb','groupWorshipElements','buildServiceDocumentSnapshot',
  'previousDepartmentServiceForNewService','worshipPlanForTarget','parseWorshipPlans'];

async function build() {
  const src = sources.map(input).join('\n;\n');
  const {ast} = await terser.minify(src,{compress:false,mangle:false,format:{ast:true,code:false}});
  ast.figure_out_scope({});
  const nodes = ast.body, owners = new Map(), deps = new Map();
  function statement(pos) {
    let lo=0, hi=nodes.length;
    while (lo+1<hi) {
      const mid=(lo+hi)>>1;
      if (nodes[mid].start.pos<=pos) lo=mid;
      else hi=mid;
    }
    return nodes[lo];
  }
  for (const [name,symbol] of [...ast.variables,...ast.globals]) {
    if (!symbol.undeclared) owners.set(name,statement(symbol.orig[0].start.pos));
    for (const ref of symbol.references) {
      const node=statement(ref.start.pos);
      if (!deps.has(node)) deps.set(node,new Set());
      deps.get(node).add(name);
    }
  }
  const queue=new Set(roots), used=new Set();
  for (const name of queue) {
    if (allowed.has(name)) continue;
    const node=owners.get(name);
    if (!node || !['Const','Let','Var','Defun'].includes(node.TYPE)) throw Error('Unreviewed Worker dependency '+name);
    if (used.has(node)) continue;
    used.add(node);
    for (const dep of deps.get(node)||[]) queue.add(dep);
  }
  const body=nodes.filter(node=>used.has(node)).map(node=>node.print_to_string()).join(';\n');
  const out=path.join(__dirname,'.cache');
  fs.mkdirSync(out,{recursive:true});
  // No account changes, new bindings or public routes. Production enables
  // triggers only through the release owner's reviewed gateway settings.
  const base=JSON.parse(fs.readFileSync(path.join(__dirname,'gateway.jsonc'),'utf8'));
  const prefix='--primary-colo=';
  const hints=process.argv.slice(2).filter(arg=>arg.startsWith('--primary-colo'));
  if(hints.length>1 || (hints.length && !hints[0].startsWith(prefix)))throw Error('Specify one primary location');
  const config=require('./gateway-placement.cjs').withPrimaryPlacement(base,hints[0]?.slice(prefix.length));
  config.main='../scheduled-gateway.mjs';
  config.vars.WORSHIP_AUTOMATION='off';
  config.triggers={crons:['*/30 * * * *']};
  fs.writeFileSync(path.join(out,'gateway-scheduled.jsonc'),JSON.stringify(config,null,2)+'\n');
  fs.writeFileSync(path.join(out,'worship-engine.mjs'),
    'export function rules({'+bindings.join(',')+'}) {\n'+input('mindex.constants')+';'+input('mindex.inline-text')+'\n'+body+';\nreturn {'+roots.join(',')+'};\n}\n');
}
build().catch(error=>{console.error(error);process.exitCode=1});
