with versions as (
 select encode(sha256(convert_to(owner_hash||'|'||scope||'|'||key,'UTF8')),'hex') k,revision
 from mindex_state_private.entries
)
select count(*) as entries, sum(revision) as revisions,
 encode(sha256(convert_to(string_agg(k||':'||revision,chr(10) order by k collate "C"),'UTF8')),'hex') as inventory
from versions;
