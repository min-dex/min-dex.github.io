-- Source-only readback. No user identifiers, private values or session material.
WITH groups AS (
 SELECT CASE WHEN scope IN ('device','shared') THEN scope
             WHEN scope LIKE 'session:%' THEN 'session' ELSE 'other' END AS namespace,
        revision
 FROM mindex_state_private.entries
), stats AS (
 SELECT namespace,count(*) AS n,sum(revision) AS revisions,max(revision) AS latest
 FROM groups GROUP BY namespace
), objects(name) AS (
 VALUES ('mindex_monitor_private.settings'),('mindex_single_recovery.state'),
        ('mindex_state_private.entries'),('public.mindex_bulletins')
)
SELECT jsonb_build_object(
 'state', (SELECT jsonb_agg(to_jsonb(s) ORDER BY namespace) FROM stats s),
 'monitor', (SELECT count(*) FROM mindex_monitor_private.settings),
 'recovery', (SELECT count(*) FROM mindex_single_recovery.state),
 'auth_users', (SELECT count(*) FROM auth.users),
 'access', (SELECT jsonb_agg(jsonb_build_object(
    'role',r.rolname,'table',o.name,
    'schema_usage',has_schema_privilege(r.oid,split_part(o.name,'.',1),'USAGE'),
    'table_select',has_table_privilege(r.oid,o.name,'SELECT'),
    'rls',c.relrowsecurity
  ) ORDER BY o.name,r.rolname)
  FROM objects o JOIN pg_class c ON c.oid=to_regclass(o.name)
  CROSS JOIN pg_roles r WHERE r.rolname IN ('anon','authenticated'))
) AS audit;
