# Print only aggregate counters and the inventory fingerprint, never keys or payloads.
import hashlib, json, subprocess
def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()
sql = "SELECT owner_hash||'|'||scope||'|'||entry_key AS k,revision FROM imported_state"
result = subprocess.run(['sh','cf-mindex','d1','execute','mindex-app','--remote','--config','wrangler.jsonc','--json','--command',sql],stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=120,check=True)
rows = json.loads(result.stdout)[0]['results']
pairs = sorted((digest(r['k']), int(r['revision'])) for r in rows)
assert len(set(k for k,n in pairs)) == len(rows)
print(len(rows),sum(n for k,n in pairs),digest(chr(10).join(f'{k}:{n}' for k,n in pairs)))
