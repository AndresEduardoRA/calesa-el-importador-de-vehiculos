/**
 * Cómo se arma el snapshot del catálogo de Postgres. Vive acá y no en
 * `scripts/` porque lo usan DOS: `pnpm gen:sql-snapshot`, que lo escribe a
 * disco, y `snapshot-freshness.test.ts`, que lo regenera en memoria para
 * comprobar que el archivo commiteado sigue siendo lo que la base dice — la
 * segunda capa contra un snapshot rancio. Ver la cabecera de `catalog.ts`.
 *
 * Necesita la base local levantada (docker). El único consumidor que puede
 * correr sin ella es el test, que trata la ausencia como «no verificado contra
 * la base», nunca como «verificado».
 */
import { execFileSync } from 'node:child_process'

import {
  MANIFEST_CHECK_CONSTRAINTS,
  MANIFEST_COLUMN_UPDATE_GRANTS,
  MANIFEST_FUNCTIONS,
  MANIFEST_POLICIES,
  MANIFEST_PROBES,
  MANIFEST_TRIGGERS,
  MANIFEST_VIEW_COLUMN_USAGE,
} from './manifest'
import {
  migrationFiles,
  migrationsDigest,
  type SchemaSnapshot,
  type SqlCheckConstraintSnapshot,
  type SqlFunctionSnapshot,
  type SqlPolicySnapshot,
  type SqlTriggerSnapshot,
  type SqlViewColumnUsage,
} from './catalog'

const CONTAINER = process.env.DB_CONTAINER ?? 'supabase_db_ip'

function psql(query: string): string {
  return execFileSync(
    'docker',
    [
      'exec',
      '-i',
      CONTAINER,
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-At',
    ],
    { input: query, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  ).trim()
}

/** `array['a','b']::text[]`, con las comillas escapadas como manda SQL. */
function sqlTextArray(values: readonly string[]): string {
  const items = values.map((v) => `'${v.replaceAll("'", "''")}'`).join(', ')
  return `array[${items}]::text[]`
}

interface RawSnapshot {
  functions: Record<string, SqlFunctionSnapshot>
  duplicateFunctions: string[]
  policies: Record<string, SqlPolicySnapshot>
  duplicatePolicies: string[]
  columnUpdateGrants: Record<string, string[]>
  triggers: Record<string, SqlTriggerSnapshot>
  duplicateTriggers: string[]
  checkConstraints: Record<string, SqlCheckConstraintSnapshot>
  duplicateCheckConstraints: string[]
  probes: Record<string, string[]>
  viewColumnUsage: Record<string, SqlViewColumnUsage[]>
}

function query(): string {
  return `
with fns as (
  select p.proname as name,
         jsonb_build_object(
           'args',            pg_get_function_identity_arguments(p.oid),
           'src',             p.prosrc,
           'securityDefiner', p.prosecdef,
           'config',          coalesce(to_jsonb(p.proconfig), '[]'::jsonb)
         ) as obj
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = any(${sqlTextArray(MANIFEST_FUNCTIONS)})
),
pols as (
  select policyname as name,
         jsonb_build_object(
           'table',      tablename,
           'command',    cmd,
           'roles',      to_jsonb(roles::text[]),
           'permissive', permissive,
           'using',      qual,
           'withCheck',  with_check
         ) as obj
    from pg_policies
   where schemaname = 'public'
     and policyname = any(${sqlTextArray(MANIFEST_POLICIES)})
),
grants as (
  select cp.table_name::text as name,
         jsonb_agg(cp.column_name::text order by cp.column_name) as cols
    from information_schema.column_privileges cp
   where cp.table_schema    = 'public'
     and cp.privilege_type  = 'UPDATE'
     and cp.grantee         = 'authenticated'
     and cp.table_name::text = any(${sqlTextArray(MANIFEST_COLUMN_UPDATE_GRANTS)})
   group by cp.table_name
),
trgs as (
  select t.tgname as name,
         jsonb_build_object(
           'table',  c.relname,
           'timing', case when (t.tgtype &  64) <> 0 then 'INSTEAD OF'
                          when (t.tgtype &   2) <> 0 then 'BEFORE'
                          else 'AFTER' end,
           'events', (
             select coalesce(jsonb_agg(e), '[]'::jsonb)
               from unnest(array[
                      case when (t.tgtype &  4) <> 0 then 'INSERT'   end,
                      case when (t.tgtype &  8) <> 0 then 'DELETE'   end,
                      case when (t.tgtype & 16) <> 0 then 'UPDATE'   end,
                      case when (t.tgtype & 32) <> 0 then 'TRUNCATE' end
                    ]) e
              where e is not null
           ),
           'execFunction', fp.proname,
           'enabled',      t.tgenabled <> 'D'
         ) as obj
    from pg_trigger t
    join pg_class     c  on c.oid  = t.tgrelid
    join pg_namespace n  on n.oid  = c.relnamespace
    join pg_proc      fp on fp.oid = t.tgfoid
   where n.nspname = 'public'
     and not t.tgisinternal
     and t.tgname = any(${sqlTextArray(MANIFEST_TRIGGERS)})
),
checks as (
  select con.conname as name,
         jsonb_build_object(
           'table',      t.relname,
           'definition', pg_get_constraintdef(con.oid, true)
         ) as obj
    from pg_constraint con
    join pg_class      t on t.oid = con.conrelid
    join pg_namespace   n on n.oid = t.relnamespace
   where n.nspname = 'public'
     and con.contype = 'c'
     and con.conname = any(${sqlTextArray(MANIFEST_CHECK_CONSTRAINTS)})
),
probes as (
  -- position() y no LIKE: '_' es comodín en LIKE y varias sondas son nombres
  -- con guiones bajos, así que LIKE devolvería funciones que no la mencionan.
  select pr as name,
         coalesce((
           select jsonb_agg(p.proname order by p.proname)
             from pg_proc p
             join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public'
              and position(pr in p.prosrc) > 0
         ), '[]'::jsonb) as fns
    from unnest(${sqlTextArray(MANIFEST_PROBES)}) as pr
),
view_cols as (
  select vcu.view_name as name,
         jsonb_agg(jsonb_build_object('table', vcu.table_name, 'column', vcu.column_name)
                   order by vcu.table_name, vcu.column_name) as cols
    from information_schema.view_column_usage vcu
   where vcu.view_schema = 'web'
     and vcu.view_name = any(${sqlTextArray(MANIFEST_VIEW_COLUMN_USAGE)})
   group by vcu.view_name
)
select jsonb_build_object(
  'functions',          (select coalesce(jsonb_object_agg(name, obj), '{}'::jsonb) from fns),
  'duplicateFunctions', (select coalesce(jsonb_agg(name order by name), '[]'::jsonb)
                           from (select name from fns group by name having count(*) > 1) d),
  'policies',           (select coalesce(jsonb_object_agg(name, obj), '{}'::jsonb) from pols),
  'duplicatePolicies',  (select coalesce(jsonb_agg(name order by name), '[]'::jsonb)
                           from (select name from pols group by name having count(*) > 1) d),
  'columnUpdateGrants', (select coalesce(jsonb_object_agg(name, cols), '{}'::jsonb) from grants),
  'triggers',           (select coalesce(jsonb_object_agg(name, obj), '{}'::jsonb) from trgs),
  'duplicateTriggers',  (select coalesce(jsonb_agg(name order by name), '[]'::jsonb)
                           from (select name from trgs group by name having count(*) > 1) d),
  'checkConstraints',           (select coalesce(jsonb_object_agg(name, obj), '{}'::jsonb) from checks),
  'duplicateCheckConstraints',  (select coalesce(jsonb_agg(name order by name), '[]'::jsonb)
                           from (select name from checks group by name having count(*) > 1) d),
  'probes',             (select coalesce(jsonb_object_agg(name, fns), '{}'::jsonb) from probes),
  'viewColumnUsage',    (select coalesce(jsonb_object_agg(name, cols), '{}'::jsonb) from view_cols)
);
`
}

/** Reordena las claves de un objeto: la salida tiene que ser byte-determinista. */
function sortKeys<T>(obj: Record<string, T>): Record<string, T> {
  const out: Record<string, T> = {}
  for (const key of Object.keys(obj).sort()) {
    out[key] = obj[key] as T
  }
  return out
}

function checkComplete(
  kind: string,
  wanted: readonly string[],
  got: Record<string, unknown>,
  duplicates: string[],
): string[] {
  const problems: string[] = []
  for (const name of wanted) {
    if (!(name in got)) {
      problems.push(
        `${kind} "${name}" está en el manifiesto y no existe en la base. ¿Se renombró, se borró, o la base local está atrasada?`,
      )
    }
  }
  for (const name of duplicates) {
    problems.push(
      `${kind} "${name}" es ambiguo: hay más de uno con ese nombre en public. El snapshot indexa por nombre, así que guardaría uno solo en silencio.`,
    )
  }
  return problems
}

/** El snapshot que corresponde a la base viva. Lo usa también el test de frescura. */
export function buildSnapshot(): SchemaSnapshot {
  const raw = JSON.parse(psql(query())) as RawSnapshot

  const problems = [
    ...checkComplete(
      'La función public.',
      MANIFEST_FUNCTIONS,
      raw.functions,
      raw.duplicateFunctions,
    ),
    ...checkComplete(
      'La policy',
      MANIFEST_POLICIES,
      raw.policies,
      raw.duplicatePolicies,
    ),
    ...checkComplete(
      'El GRANT UPDATE por columna sobre public.',
      MANIFEST_COLUMN_UPDATE_GRANTS,
      raw.columnUpdateGrants,
      [],
    ),
    ...checkComplete(
      'El trigger',
      MANIFEST_TRIGGERS,
      raw.triggers,
      raw.duplicateTriggers,
    ),
    ...checkComplete(
      'El CHECK constraint',
      MANIFEST_CHECK_CONSTRAINTS,
      raw.checkConstraints,
      raw.duplicateCheckConstraints,
    ),
    ...checkComplete('La sonda', MANIFEST_PROBES, raw.probes, []),
    ...checkComplete(
      'La vista web.',
      MANIFEST_VIEW_COLUMN_USAGE,
      raw.viewColumnUsage,
      [],
    ),
  ]
  if (problems.length > 0) {
    throw new Error(
      `El manifiesto y la base no coinciden:\n  - ${problems.join('\n  - ')}`,
    )
  }

  return {
    $comment:
      'AUTO-GENERADO por `pnpm gen:sql-snapshot` desde el catálogo de Postgres. No editar a mano. Qué entra acá lo decide test/sql-parity/manifest.ts.',
    migrationsDigest: migrationsDigest(),
    migrationFiles: migrationFiles(),
    functions: sortKeys(raw.functions),
    policies: sortKeys(raw.policies),
    columnUpdateGrants: sortKeys(raw.columnUpdateGrants),
    triggers: sortKeys(raw.triggers),
    checkConstraints: sortKeys(raw.checkConstraints),
    probes: sortKeys(raw.probes),
    viewColumnUsage: sortKeys(raw.viewColumnUsage),
  }
}
