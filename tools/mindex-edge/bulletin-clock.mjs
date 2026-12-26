// Install once, after bulk import, with writers paused. No remote connection here.
export async function installBulletinClock(db){
 const tracked="('worship','praise','calendar','schedule','bulletin')";
 const triggers=['INSERT','UPDATE','DELETE'].map(op=>{
  const row=op==='DELETE'?'OLD':'NEW';
  const moved=op==='UPDATE'?'(OLD.kind<>NEW.kind OR OLD.id<>NEW.id)':'0';
  const condition=op==='UPDATE'?
   `(NEW.kind IN ${tracked} OR OLD.kind IN ${tracked}) AND (${moved} OR NEW.revision<>OLD.revision)`:
   `${row}.kind IN ${tracked}`;
  const own=`${row}.kind='bulletin' AND NOT ${moved}`;
  // Only the latest consecutive run of edits to this very bulletin is excluded.
  return `CREATE TRIGGER bulletin_clock_${op} AFTER ${op} ON heads WHEN ${condition} BEGIN
    UPDATE bulletin_clock SET tick=tick+1,
     prior=CASE WHEN ${own} AND owner=${row}.id THEN prior ELSE tick END,
     owner=CASE WHEN ${own} THEN ${row}.id ELSE NULL END WHERE slot=1;
    SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'missing bulletin clock') END;
   END`;
 });
 await db.batch([
  'CREATE TABLE bulletin_clock(slot INTEGER PRIMARY KEY CHECK(slot=1), epoch TEXT NOT NULL, tick INTEGER NOT NULL, prior INTEGER NOT NULL, owner TEXT)',
  'INSERT INTO bulletin_clock VALUES(1,lower(hex(randomblob(16))),0,0,NULL)',
  ...triggers
 ].map(sql=>db.prepare(sql)));
}
