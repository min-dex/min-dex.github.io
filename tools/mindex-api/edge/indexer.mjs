// Trusted migration helper only. Never expose as a client RPC.
// Install one reviewed song + its variants atomically. No automatic identity reassignment.
import {normalize,checked,summary} from './projection.mjs';
const idOK = s=>typeof s==='string' && /^[A-Za-z0-9_-]{1,120}$/.test(s);
export async function indexSong(db,store,{songId,title,revision,versions,relatedSongIds=[]}) {
  if (!idOK(songId)||typeof title!=='string'||!title.trim()||!Number.isSafeInteger(revision)||
      revision<1||!Array.isArray(versions)||!versions.length||
      !Array.isArray(relatedSongIds)||!relatedSongIds.every(idOK)) throw Error('INVALID_SONG');
  const jobs=[db.prepare(`INSERT INTO api_songs VALUES (?,?,?,?)
    ON CONFLICT(song_id) DO UPDATE SET title=excluded.title,search_text=excluded.search_text,
    revision=CASE WHEN excluded.revision>api_songs.revision OR
      (excluded.revision=api_songs.revision AND excluded.title=api_songs.title)
      THEN excluded.revision ELSE NULL END`).bind(songId,title,revision,normalize(title+' '+songId))];
  const seen=new Set();
  for (const {sourceId,versionId,allowLyrics,policyRevision} of versions) {
    if (!Number.isSafeInteger(policyRevision)||policyRevision<1||!idOK(sourceId)||!idOK(versionId)||seen.has(versionId)) throw Error('INVALID_VERSION');
    seen.add(versionId);
    const row=checked(await store.read('praise',sourceId),sourceId);
    const data=summary(row,{songId,versionId});
    const search=[data.title,data.versionName,versionId,songId].map(normalize).join('\n');
    jobs.push(db.prepare(`INSERT INTO api_versions VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(version_id) DO UPDATE SET revision=excluded.revision,
        summary=excluded.summary,search_text=excluded.search_text,
        policy_revision=excluded.policy_revision,lyrics_allowed=excluded.lyrics_allowed,
        source_id=CASE WHEN api_versions.source_id=excluded.source_id AND api_versions.song_id=excluded.song_id
          AND excluded.revision>=api_versions.revision
          AND (excluded.policy_revision>api_versions.policy_revision OR
               (excluded.policy_revision=api_versions.policy_revision AND excluded.lyrics_allowed=api_versions.lyrics_allowed))
          THEN excluded.source_id ELSE NULL END`).bind(versionId,songId,sourceId,
        Number(row.revision),policyRevision,JSON.stringify(data),search,allowLyrics===true?1:0));
  }
  jobs.push(db.prepare('DELETE FROM api_related WHERE song_id=? AND EXISTS (SELECT 1 FROM api_songs WHERE song_id=? AND revision=?)')
    .bind(songId,songId,revision));
  for (const peer of relatedSongIds)
    jobs.push(db.prepare('INSERT INTO api_related SELECT song_id,? FROM api_songs WHERE song_id=? AND revision=?')
      .bind(peer,songId,revision));
  await db.batch(jobs);
}
