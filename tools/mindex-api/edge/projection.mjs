// No source metadata, relations, storage paths or service overrides leave this boundary.
export const normalize = s => s.normalize('NFC').toLowerCase().replace(/\s/gu,'');
const text = s => typeof s==='string' && s.trim() ? s.trim() : null;
export function checked(snapshot,id) {
  const row=snapshot?.body;
  if (!row || row.id!==id || row.searchOnly || row.metadata?.metadata?.retiredInto ||
      !text(row.metadata?.title) || !row.content || !Number.isSafeInteger(snapshot.revision) ||
      snapshot.revision<1 || String(row.revision)!==String(snapshot.revision))
    throw Error('UNAVAILABLE_SOURCE');
  return row;
}
export function summary(row,{songId,versionId}) {
  const c=row.content;
  const edition=/^SONG-HYMN-([NT])(\d{3})-/.exec(row.id);
  const tags=Array.isArray(c.praise_types)?c.praise_types:row.metadata.praise_types;
  const types=['hymn','ccm'].filter(t=>Array.isArray(tags) &&
    (tags.includes(t)||(t==='ccm'&&tags.includes('children'))));
  return {songId,versionId,title:text(row.metadata.title),
    versionName:text(c.name)||text(c.curated_version_name)||'기본',
    revision:String(row.revision),
    types:types.length?types:[edition || c.hymn_no || row.metadata.hymn_no?'hymn':'ccm'],
    hymnal:edition?{edition:edition[1]==='N'?'new':'unified',number:Number(edition[2])}:null};
}
function tokens(meta) {
  const preset=meta.presenter_form ?? meta.presenterForm ?? meta.presenterFormPreset ??
    meta.presenter_form_preset ?? meta.songForm ?? meta.song_form ?? meta.defaultForm ?? meta.default_form;
  const raw=preset?.forms ?? preset?.form ?? preset?.sequence ?? preset?.labels ?? preset?.items ??
    preset?.hint ?? preset?.formHint ?? preset?.form_hint ?? preset?.label ?? preset;
  const arr=Array.isArray(raw)?raw:typeof raw==='string'
    ?raw.normalize('NFKC').replace(/\bpre\s*[-–—]\s*chorus\b/gi,'PC').replace(/\bp\s*[-–—]\s*c\b/gi,'PC').split(/\s*(?:,|[-–—+>→])\s*/):[];
  if (arr.some(x=>typeof x!=='string')) throw Error('UNSUPPORTED_FORM');
  const clean=arr.map(text).filter(Boolean);
  return clean.length?clean:null;
}
export function detail(row,ids) {
  const c=row.content, meta=row.metadata.metadata||{}, v=c.metadata||{};
  const pick=k=>text(v[k])||text(meta[k]);
  const sections=(c.forms??[]).map((f,i)=>{
    if (!f || typeof f!=='object' || (f.lyrics!=null&&typeof f.lyrics!=='string'))
      throw Error('UNSUPPORTED_SECTION');
    const label=text(f.label)||[f.part_type||'Lyrics',f.part_number,f.part_variant].filter(Boolean).join(' ');
    return {ref:String(i+1),label,lyrics:f.lyrics??''};
  });
  const keys=[v,meta].flatMap(m=>Array.isArray(m.selection_guidance)
    ?m.selection_guidance.map(x=>text(x?.key)).filter(Boolean):[]);
  return {...summary(row,ids),artist:pick('artist'),composer:pick('composer'),lyricist:pick('lyricist'),
    key:null,bpm:null,suggestedKeys:[...new Set(keys)],sections,form:tokens(v)??tokens(meta)};
}
