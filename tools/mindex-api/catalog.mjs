// Synthetic source rows and an independent, persisted-in-production identity map.
const identities = [
  {legacy:'demo-piano', storageKey:'row-81', songId:'s_41',versionId:'v_72'},
  {legacy:'demo-choir', storageKey:'row-13', songId:'s_41',versionId:'v_15'},
  {legacy:'demo-other', storageKey:'row-29', songId:'s_53',versionId:'v_23'},
  {legacy:'demo-empty', storageKey:'row-97', songId:'s_64',versionId:'v_37'},
];
const titles = [
  {songId:'s_41',title:'아침의 작은 빛',revision:'4',relatedSongIds:['s_53']},
  {songId:'s_53',title:'아침의 작은 빛',revision:'2',relatedSongIds:[]},
  {songId:'s_64',title:'새벽 연습곡',revision:'1',relatedSongIds:[]},
];
const flat = [
  ['demo-piano','Default','7'],['demo-choir','합창 편곡','3'],
  ['demo-other','동명 이곡','1'],['demo-empty','버전 1','1'],
].map(([id,name,revision])=>({
  id,revision,metadata:{title:id==='demo-empty'?'새벽 연습곡':'아침의 작은 빛'},
  content:{name,praise_types:['ccm'],forms:id==='demo-empty'?[]:[
    {label:'V1',lyrics:'창가에 작은 빛이\n\n우리의 하루를 열고'},
    {label:'C',lyrics:'한 걸음 함께 걸어요'},
  ],order:id==='demo-piano'?['V1','C','C']:null,keys:id==='demo-piano'?['D']:[]},
}));

// Simulate a migration with different storage IDs and reversed variant order.
const nested = titles.map(song=>({
  id:'work-'+song.songId,title:song.title,
  variants:flat.flatMap(r=>{
    const link=identities.find(x=>x.legacy===r.id);
    if (link.songId!==song.songId) return [];
    return [{pk:link.storageKey,revision:r.revision,displayTitle:r.metadata.title,...r.content}];
  }).reverse(),
}));

export function catalog(storage='flat') {
  if (!['flat','nested'].includes(storage)) throw Error('invalid adapter');
  const versions=identities.map(({legacy,storageKey,songId,versionId})=>{
    const row=storage==='flat' ? flat.find(r=>r.id===legacy)
      : nested.flatMap(s=>s.variants).find(v=>v.pk===storageKey);
    if (!row) throw Error('unmapped version');
    const data=storage==='flat'?row.content:row;
    return {songId,versionId,revision:row.revision,
      title:storage==='flat'?row.metadata.title:row.displayTitle,
      versionName:data.name,types:data.praise_types,hymnal:null,
      artist:null,composer:null,lyricist:null,key:null,bpm:null,suggestedKeys:data.keys,
      sections:data.forms.map((f,i)=>({ref:String(i+1),label:f.label,lyrics:f.lyrics})),
      form:data.order};
  });
  return structuredClone({songs:titles,versions});
}

export function resolveLegacy(id) {
  const link=identities.find(x=>x.legacy===id);
  if (link) return {songId:link.songId,versionId:link.versionId};
}
