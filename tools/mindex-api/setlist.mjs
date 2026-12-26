// Read-only example for a setlist client. No score access required.
const read = async path => {
  const response = await fetch('http://127.0.0.1:8789/v1'+path);
  if (!response.ok) throw Error(String(response.status));
  return response.json();
};
const {items:events} = await read('/calendar/events');
const event = events.find(e=>e.serviceId);
if (!event) throw Error('No service');
const set = await read('/worship/services/'+encodeURIComponent(event.serviceId)+'/setlist');
for (const item of set.items) {
  if (!item.versionId) {
    console.log(item.title,'· 판본 미연결');
    continue;
  }
  const version = await read('/praise/versions/'+encodeURIComponent(item.versionId));
  console.log(item.title,version.versionName,(item.form ?? version.form ?? []).join('-'));
}
