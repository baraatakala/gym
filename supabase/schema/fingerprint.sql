-- =============================================================================
-- Schema fingerprint
-- -----------------------------------------------------------------------------
-- Produces ONE normalised JSON document describing every database object this
-- application owns (schemas `public` and `private`, and the app's triggers on
-- tables elsewhere, such as auth.users). It is used to prove that
-- the migration files in supabase/migrations rebuild exactly what runs in
-- production, and to detect drift (changes made directly in the dashboard).
--
--   * Production:  run this file with the Supabase MCP `execute_sql` tool (or the
--                  SQL editor) and save the result to supabase/schema/live-fingerprint.json
--   * Local/CI:    tests/db/fingerprint.test.ts rebuilds the database from the
--                  migrations inside PGlite (PostgreSQL 17) and compares.
--
-- Normalisations: function bodies and view definitions are whitespace-collapsed
-- and hashed; ACLs are expanded with acldefault() so NULL ACLs compare equal to
-- their implicit defaults; grantors and owners are ignored; only the API roles
-- (PUBLIC, anon, authenticated, service_role) are reported.
-- =============================================================================
with
  ns as (
    select oid, nspname, nspowner, nspacl
    from pg_namespace
    where nspname in ('public', 'private')
  ),
  api_roles as (
    select 0::oid as oid, 'PUBLIC'::text as rolname
    union all
    select oid, rolname::text from pg_roles where rolname in ('anon', 'authenticated', 'service_role')
  ),
  rels as (
    select c.oid, n.nspname, c.relname, c.relkind, c.relrowsecurity, c.relforcerowsecurity,
           c.reloptions, c.relacl, c.relowner
    from pg_class c
    join ns n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p', 'v', 'm', 'S')
  ),
  fp as (
select json_build_object(
  'schemas', (
    select json_agg(json_build_object(
      'schema', n.nspname,
      'privileges', (
        select json_agg(json_build_object('role', r.rolname, 'privilege', a.privilege_type)
                        order by r.rolname, a.privilege_type)
        from aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
        join api_roles r on r.oid = a.grantee
      )
    ) order by n.nspname)
    from ns n
  ),
  'relations', (
    select json_agg(json_build_object(
      'rel', r.nspname || '.' || r.relname,
      'kind', r.relkind,
      'rls', r.relrowsecurity,
      'force_rls', r.relforcerowsecurity,
      'options', r.reloptions
    ) order by r.nspname, r.relname)
    from rels r
  ),
  'columns', (
    select json_agg(json_build_object(
      'rel', r.nspname || '.' || r.relname,
      'columns', (
        select json_agg(json_build_object(
          'name', a.attname,
          'type', format_type(a.atttypid, a.atttypmod),
          'not_null', a.attnotnull,
          'default', pg_get_expr(d.adbin, d.adrelid),
          'identity', a.attidentity,
          'generated', a.attgenerated
        ) order by a.attnum)
        from pg_attribute a
        left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
        where a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped
      )
    ) order by r.nspname, r.relname)
    from rels r
    where r.relkind in ('r', 'p', 'v', 'm')
  ),
  'constraints', (
    select json_agg(json_build_object(
      'rel', n.nspname || '.' || c.relname,
      'name', k.conname,
      'type', k.contype,
      'deferrable', k.condeferrable,
      'def', pg_get_constraintdef(k.oid)
    ) order by n.nspname, c.relname, k.conname)
    from pg_constraint k
    join pg_class c on c.oid = k.conrelid
    join ns n on n.oid = c.relnamespace
  ),
  'indexes', (
    select json_agg(json_build_object(
      'rel', i.schemaname || '.' || i.tablename,
      'name', i.indexname,
      'def', i.indexdef
    ) order by i.schemaname, i.tablename, i.indexname)
    from pg_indexes i
    where i.schemaname in ('public', 'private')
  ),
  -- Triggers on the app's tables, and the app's triggers on other tables (auth.users).
  'triggers', (
    select json_agg(json_build_object(
      'rel', n.nspname || '.' || c.relname,
      'name', t.tgname,
      'enabled', t.tgenabled,
      'def', pg_get_triggerdef(t.oid)
    ) order by n.nspname, c.relname, t.tgname)
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_proc f on f.oid = t.tgfoid
    where not t.tgisinternal
      and (n.oid in (select oid from ns) or f.pronamespace in (select oid from ns))
  ),
  'functions', (
    select json_agg(json_build_object(
      'fn', n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
      'returns', pg_get_function_result(p.oid),
      'lang', l.lanname,
      'security_definer', p.prosecdef,
      'volatility', p.provolatile,
      'config', p.proconfig,
      'src_md5', md5(regexp_replace(btrim(p.prosrc), '\s+', ' ', 'g')),
      'privileges', (
        select json_agg(r.rolname order by r.rolname)
        from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
        join api_roles r on r.oid = a.grantee
        where a.privilege_type = 'EXECUTE'
      )
    ) order by n.nspname, p.proname, pg_get_function_identity_arguments(p.oid))
    from pg_proc p
    join ns n on n.oid = p.pronamespace
    join pg_language l on l.oid = p.prolang
  ),
  'views', (
    select json_agg(json_build_object(
      'rel', r.nspname || '.' || r.relname,
      'def_md5', md5(regexp_replace(btrim(pg_get_viewdef(r.oid)), '\s+', ' ', 'g'))
    ) order by r.nspname, r.relname)
    from rels r
    where r.relkind in ('v', 'm')
  ),
  'policies', (
    select json_agg(json_build_object(
      'rel', p.schemaname || '.' || p.tablename,
      'name', p.policyname,
      'permissive', p.permissive,
      'roles', p.roles,
      'cmd', p.cmd,
      'using', p.qual,
      'with_check', p.with_check
    ) order by p.schemaname, p.tablename, p.policyname)
    from pg_policies p
    where p.schemaname in ('public', 'private')
  ),
  'table_privileges', (
    select json_agg(json_build_object(
      'rel', x.rel,
      'role', x.rolname,
      'privileges', x.privs
    ) order by x.rel, x.rolname)
    from (
      select r.nspname || '.' || r.relname as rel, ar.rolname,
             string_agg(a.privilege_type, ',' order by a.privilege_type) as privs
      from rels r
      cross join lateral aclexplode(coalesce(r.relacl, acldefault((case when r.relkind = 'S' then 's' else 'r' end)::"char", r.relowner))) a
      join api_roles ar on ar.oid = a.grantee
      group by 1, 2
    ) x
  ),
  'column_privileges', (
    select json_agg(json_build_object(
      'col', x.col,
      'role', x.rolname,
      'privileges', x.privs
    ) order by x.col, x.rolname)
    from (
      select r.nspname || '.' || r.relname || '.' || att.attname as col, ar.rolname,
             string_agg(a.privilege_type, ',' order by a.privilege_type) as privs
      from rels r
      join pg_attribute att on att.attrelid = r.oid and att.attnum > 0 and not att.attisdropped and att.attacl is not null
      cross join lateral aclexplode(att.attacl) a
      join api_roles ar on ar.oid = a.grantee
      group by 1, 2
    ) x
  )
) as fingerprint
  )
-- `hashes` (md5 per section) is what supabase/schema/live-fingerprint.json stores;
-- `fingerprint` is the full document for drilling into a mismatching section.
select
  (select json_object_agg(s.key, md5(s.value::text) order by s.key) from json_each(fp.fingerprint) s) as hashes,
  fp.fingerprint
from fp;
