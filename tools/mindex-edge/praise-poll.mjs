// Private staging only. Install once, in one D1 batch, after bulk import.
// One compact map, no titles, lyrics or permission data. Fall back to a scan
// instead of risking a failed save if this catalog outgrows a single row.
export async function installPraisePoll(db){
 const bad=r=>`length(${r}) NOT BETWEEN 1 AND 120 OR ${r} GLOB '*[^a-zA-Z0-9:_-]*'`;
 const triggers=['INSERT','UPDATE','DELETE'].map(op=>{
  const remove=op!=='INSERT',add=op!=='DELETE';
  const match=[remove&&"OLD.kind='praise'",add&&"NEW.kind='praise'"].filter(Boolean).join(' OR ');
  const eligible=op==='UPDATE'? " AND (NEW.kind<>OLD.kind OR NEW.id<>OLD.id OR NEW.revision<>OLD.revision)":'';
  let expr='entries';
  if(remove)expr=`CASE WHEN OLD.kind='praise' THEN json_remove(entries,'$."'||OLD.id||'"') ELSE entries END`;
  if(add)expr=`CASE WHEN NEW.kind='praise' THEN json_set(${expr},'$."'||NEW.id||'"',NEW.revision) ELSE ${expr} END`;
  return `CREATE TRIGGER praise_poll_${op} AFTER ${op} ON heads WHEN (${match})${eligible} BEGIN
   UPDATE praise_poll SET tag=lower(hex(randomblob(16))), entries=CASE
    WHEN length(entries)>400000 ${add?'OR '+bad('NEW.id'):''} THEN NULL ELSE ${expr} END
    WHERE slot=1 AND entries IS NOT NULL;
  END`;
 });
 await db.batch([
  'CREATE TABLE praise_poll(slot INTEGER PRIMARY KEY CHECK(slot=1), tag TEXT NOT NULL, entries TEXT)',
  `INSERT INTO praise_poll SELECT 1,lower(hex(randomblob(16))),CASE WHEN coalesce(sum(length(id)+25),0)<400000 AND count(*) FILTER(WHERE ${bad('id')})=0 THEN json_group_object(id,revision) END FROM heads WHERE kind='praise'`,
  ...triggers
 ].map(sql=>db.prepare(sql)));
}
