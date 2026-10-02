-- =====================================================================
-- env-guard.sql — ¿la base local salió de un bootstrap sano?
-- =====================================================================
--
-- Lo corren rbac-smoke.sh y leak-guardrails-smoke.sh ANTES de medir nada, y
-- abortan (exit 2) si esto lanza. No mide el repo: mide el ENTORNO.
--
-- Por qué existe (docs/DECISIONES.md, 2026-10-02): `supabase db reset` hace un
-- bootstrap propio de la CLI antes de aplicar las migraciones, y ese bootstrap
-- cambia con la versión. Con la CLI instalada (2.109.1) deja el default ACL de
-- `postgres` en `public` con `anon=Dxtm` (nada de arwd); con
-- `pnpm dlx supabase@2.117.0` (y la última, 2.119.0) deja `anon=arwdDxtm`. Las
-- MISMAS migraciones, la MISMA imagen de Postgres, y `anon` termina con
-- SELECT/INSERT/UPDATE/DELETE de tabla sobre todo lo que se cree (y sobre las
-- tablas del dump). Lo único que lo contiene entonces es la RLS: el assert WEB de
-- verify:leaks da FAIL y 441 filas de rbac-smoke se mueven, sin que el repo
-- haya cambiado. Dos redes que fallan por el entorno se leen como «ruido» y
-- terminan ignoradas; este chequeo las vuelve ruidosas en el lugar correcto.
--
-- Qué exige (lo que dejan las migraciones sobre un bootstrap sano):
--   1. Ningún default ACL GLOBAL (defaclnamespace = 0) le da nada a `anon`.
--   2. El default ACL de `postgres` en `public` no le da a `anon` ni INSERT,
--      SELECT, UPDATE ni DELETE sobre tablas, ni EXECUTE sobre funciones.
--   3. `anon` no tiene INSERT/SELECT/UPDATE/DELETE sobre ninguna tabla ni vista
--      de `public` (la superficie pública vive en el schema `web`).
--
-- Sólo lee el catálogo; no modifica nada.
-- =====================================================================
do $guard$
declare
  v_anon     oid := (select oid from pg_roles where rolname = 'anon');
  v_problems text[] := '{}';
  v_list     text;
begin
  select string_agg(format('%s (%s)', coalesce(nullif(d.defaclnamespace, 0)::regnamespace::text, 'global'), d.defaclobjtype), ', ')
    into v_list
    from pg_default_acl d
   where d.defaclnamespace = 0
     and exists (select 1 from aclexplode(d.defaclacl) a where a.grantee = v_anon);
  if v_list is not null then
    v_problems := v_problems || format('hay default ACL globales que le dan algo a anon: %s', v_list);
  end if;

  select string_agg(distinct format('%s en %s', a.privilege_type,
           case d.defaclobjtype when 'r' then 'tablas' else 'funciones' end), ', ')
    into v_list
    from pg_default_acl d
    cross join lateral aclexplode(d.defaclacl) a
   where d.defaclrole = 'postgres'::regrole
     and d.defaclnamespace = 'public'::regnamespace
     and a.grantee = v_anon
     and ((d.defaclobjtype = 'r' and a.privilege_type in ('INSERT', 'SELECT', 'UPDATE', 'DELETE'))
       or (d.defaclobjtype = 'f' and a.privilege_type = 'EXECUTE'));
  if v_list is not null then
    v_problems := v_problems || format('el default ACL de postgres en public le da a anon: %s', v_list);
  end if;

  select string_agg(c.relname, ', ' order by c.relname)
    into v_list
    from (select c.relname from pg_class c
           where c.relnamespace = 'public'::regnamespace
             and c.relkind in ('r', 'v', 'm', 'p', 'f')
             and has_table_privilege('anon', c.oid, 'INSERT, SELECT, UPDATE, DELETE')
           order by c.relname limit 6) c;
  if v_list is not null then
    v_problems := v_problems || format('anon tiene privilegios de tabla sobre objetos de public (p. ej. %s)', v_list);
  end if;

  if array_length(v_problems, 1) is not null then
    raise exception
      E'entorno contaminado: %\n  Los deja el bootstrap de una CLI de Supabase distinta de la del repo (`pnpm dlx supabase` sin versión resuelve 2.117+; la instalada es la esperada: `supabase --version`).\n  Recreá el stack con la CLI instalada: supabase stop --no-backup && supabase start && supabase db reset\n  Causa probada y detalle: docs/DECISIONES.md, 2026-10-02.',
      array_to_string(v_problems, '; ')
      using errcode = 'P0001';
  end if;
end
$guard$;
