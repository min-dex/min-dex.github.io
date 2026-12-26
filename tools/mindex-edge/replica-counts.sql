-- Read-only source inventory. System schemas, credentials and record bodies are not exported.
select schemaname,tablename,
 ((xpath('/row/n/text()',query_to_xml(format('select count(*) as n from %I.%I',schemaname,tablename),false,true,'')))[1])::text::bigint as records,
 pg_total_relation_size(format('%I.%I',schemaname,tablename)::regclass) as relation_bytes
from pg_tables
where (schemaname='public' and left(tablename,7)='mindex_') or left(schemaname,7)='mindex_'
order by schemaname,tablename;
