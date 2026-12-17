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
  MANIFEST_COLUMN_INSERT_GRANTS,
  MANIFEST_COLUMN_UPDATE_GRANTS,
  MANIFEST_FUNCTIONS,
  MANIFEST_POLICIES,
  MANIFEST_PROBES,
  MANIFEST_STORAGE_BUCKETS,
  MANIFEST_TABLE_POLICIES,
  MANIFEST_TRIGGERS,
  MANIFEST_VIEW_COLUMN_USAGE,
  COST_TABLES,
  TRASH_ROOTS,
  TRASH_TABLES_REGEX,
} from './manifest'
import {
  migrationFiles,
  migrationsDigest,
  type CostReadersSnapshot,
  type SchemaSnapshot,
  type SqlCheckConstraintSnapshot,
  type SqlFunctionSnapshot,
  type SqlPolicySnapshot,
  type SqlStorageBucketSnapshot,
  type SqlTablePolicy,
  type SqlTriggerSnapshot,
  type SqlViewColumnUsage,
  type TrashForeignKeySnapshot,
  type TrashReaderSnapshot,
} from './catalog'
import {
  parseTrashBulkCandidatesProbe,
  trashBulkCandidatesProbeSql,
} from './trash-bulk-candidates-probe'
import {
  parseTrashChildrenProbe,
  trashChildrenProbeSql,
} from './trash-children-probe'
import { parseTrashProbe, trashProbeSql } from './trash-probe'
import { parseTrashPurgeProbe, trashPurgeProbeSql } from './trash-purge-probe'
import {
  parseStateTransitionMatrixProbe,
  stateTransitionMatrixProbeSql,
} from './state-transition-matrix-probe'
import {
  parseVehicleTransitionRolesProbe,
  vehicleTransitionRolesProbeSql,
} from './vehicle-transition-roles-probe'
import {
  parsePartFlowConfigProbe,
  partFlowConfigProbeSql,
} from './part-flow-config-probe'
import {
  chinaFlowConfigProbeSql,
  parseChinaFlowConfigProbe,
} from './china-flow-config-probe'
import { chinaUnitsProbeSql, parseChinaUnitsProbe } from './china-units-probe'
import {
  chinaScreensProbeSql,
  parseChinaScreensProbe,
} from './china-screens-probe'
import {
  chinaContainersProbeSql,
  parseChinaContainersProbe,
} from './china-containers-probe'
import { chinaPartsProbeSql, parseChinaPartsProbe } from './china-parts-probe'
import {
  parsePhaseOutOfRuleProbe,
  phaseOutOfRuleProbeSql,
} from './phase-out-of-rule-probe'
import {
  parsePartsWaitLiftProbe,
  partsWaitLiftProbeSql,
} from './parts-wait-lift-probe'
import { chinaStaleProbeSql, parseChinaStaleProbe } from './china-stale-probe'
import {
  customsTaxNoticeProbeSql,
  parseCustomsTaxNoticeProbe,
} from './customs-tax-notice-probe'
import {
  parsePortalEmbarqueProbe,
  portalEmbarqueProbeSql,
} from './portal-embarque-probe'
import {
  parsePartProjectsProbe,
  partProjectsProbeSql,
} from './part-projects-probe'
import {
  parsePartQuoteConfigProbe,
  partQuoteConfigProbeSql,
} from './part-quote-config-probe'
import { parseSourceKeyProbe, sourceKeyProbeSql } from './source-key-probe'
import {
  parsePublicPriceBatchProbe,
  publicPriceBatchProbeSql,
} from './public-price-batch-probe'
import {
  parseVehicleFilterFacetsProbe,
  vehicleFilterFacetsProbeSql,
} from './vehicle-filter-facets-probe'
import {
  parseVehicleTrashLookupProbe,
  vehicleTrashLookupProbeSql,
} from './vehicle-trash-lookup-probe'
import {
  parseVehicleShowcaseProbe,
  vehicleShowcaseProbeSql,
} from './vehicle-showcase-probe'
import {
  parseVehicleTransitionAnyProbe,
  vehicleTransitionAnyProbeSql,
} from './vehicle-transition-any-probe'
import { flowRulesProbeSql, parseFlowRulesProbe } from './flow-rules-probe'
import { flowWaitsProbeSql, parseFlowWaitsProbe } from './flow-waits-probe'
import {
  flowWaitsEvaluationProbeSql,
  parseFlowWaitsEvaluationProbe,
} from './flow-waits-evaluation-probe'
import {
  flowTransportProbeSql,
  parseFlowTransportProbe,
} from './flow-transport-probe'
import {
  parsePartItemTransportProbe,
  partItemTransportProbeSql,
} from './part-item-transport-probe'
import { dealerPairProbeSql, parseDealerPairProbe } from './dealer-pair-probe'
import {
  dealerCatalogProbeSql,
  parseDealerCatalogProbe,
} from './dealer-catalog-probe'
import {
  catalogBlockedProbeSql,
  parseCatalogBlockedProbe,
} from './catalog-blocked-probe'
import { bloqueoApiProbeSql, parseBloqueoApiProbe } from './bloqueo-api-probe'
import {
  bloqueoSesionesProbeSql,
  parseBloqueoSesionesProbe,
} from './bloqueo-sesiones-probe'
import {
  invitacionesProbeSql,
  parseInvitacionesProbe,
} from './invitaciones-probe'
import { parsePartQuotesProbe, partQuotesProbeSql } from './part-quotes-probe'
import {
  parsePartLeadLinkProbe,
  partLeadLinkProbeSql,
} from './part-lead-link-probe'
import {
  parsePartItemCrudProbe,
  partItemCrudProbeSql,
} from './part-item-crud-probe'
import {
  parseVehicleNotesProbe,
  vehicleNotesProbeSql,
} from './vehicle-notes-probe'
import { chaperiaProbeSql, parseChaperiaProbe } from './chaperia-probe'
import {
  parseUmbralPorRequisitoProbe,
  umbralPorRequisitoProbeSql,
} from './umbral-por-requisito-probe'
import {
  chaperiaRequisitoProbeSql,
  parseChaperiaRequisitoProbe,
} from './chaperia-requisito-probe'
import {
  documentosVencidosProbeSql,
  parseDocumentosVencidosProbe,
} from './documentos-vencidos-probe'
import {
  documentosRenovacionProbeSql,
  parseDocumentosRenovacionProbe,
} from './documentos-renovacion-probe'
import {
  fueraDeReglaVencidosProbeSql,
  parseFueraDeReglaVencidosProbe,
} from './fuera-de-regla-vencidos-probe'
import {
  avisoVencimientosSinFechaProbeSql,
  parseAvisoVencimientosSinFechaProbe,
} from './aviso-vencimientos-sin-fecha-probe'
import {
  papeleraAuditoriaNotasProbeSql,
  parsePapeleraAuditoriaNotasProbe,
} from './papelera-auditoria-notas-probe'
import {
  cerrarPurgaDirectaProbeSql,
  parseCerrarPurgaDirectaProbe,
} from './cerrar-purga-directa-probe'
import {
  parseWebRevalidateProfilesProbe,
  webRevalidateProfilesProbeSql,
} from './web-revalidate-profiles-probe'
import { pagosAdminProbeSql, parsePagosAdminProbe } from './pagos-admin-probe'
import {
  pagosConfirmacionProbeSql,
  parsePagosConfirmacionProbe,
} from './pagos-confirmacion-probe'
import {
  llegadasRealesProbeSql,
  parseLlegadasRealesProbe,
} from './llegadas-reales-probe'
import {
  parsePartItemStateProbe,
  partItemStateProbeSql,
} from './part-item-state-probe'
import {
  parsePartVehicleArrivalProbe,
  partVehicleArrivalProbeSql,
} from './part-vehicle-arrival-probe'
import {
  parsePartItemDocumentsProbe,
  partItemDocumentsProbeSql,
} from './part-item-documents-probe'
import { parsePartCostProbe, partCostProbeSql } from './part-cost-probe'
import { parsePartStockProbe, partStockProbeSql } from './part-stock-probe'
import { parseTrashPartsProbe, trashPartsProbeSql } from './trash-parts-probe'
import {
  parsePartStorageProbe,
  partStorageProbeSql,
} from './part-storage-probe'
import {
  chinaStorageProbeSql,
  parseChinaStorageProbe,
} from './china-storage-probe'
import {
  chinaDocumentsProbeSql,
  parseChinaDocumentsProbe,
} from './china-documents-probe'
import { stackLocal } from '../../scripts/lib/stack-local.mjs'

const CONTAINER = process.env.DB_CONTAINER ?? stackLocal().contenedorDb

// Regex de Postgres para la Red 2 de la papelera. `String.raw` porque en un
// template literal común `\m` se come la barra.
/** Un comentario de línea (`-- …`) de SQL/plpgsql. */
const LINE_COMMENT_REGEX = String.raw`--[^\n]*`
/** `deleted_at` como palabra (no `was_deleted_at`, no `deleted_at_x`). */
const DELETED_AT_REGEX = String.raw`\mdeleted_at\M`
/** Una relación del schema `web` nombrada en el cuerpo: `web.vehiculos`. */
const WEB_RELATION_REGEX = String.raw`\mweb\.(\w+)`
/** Las tablas de costos de repuestos (B7) nombradas como palabra. */
const COST_TABLES_REGEX = String.raw`\m(${COST_TABLES.join('|')})\M`

/**
 * `-v ON_ERROR_STOP=1`: un script de varias sentencias (la sonda de la
 * papelera) aborta en el primer error y psql sale con código ≠ 0, así que
 * `execFileSync` tira — nunca se escribe un snapshot a medias.
 */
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
      '-v',
      'ON_ERROR_STOP=1',
      '-qAt',
    ],
    { input: query, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  ).trim()
}

/**
 * Igual que `psql`, pero como `supabase_admin` (superusuario del contenedor LOCAL; la contraseña es la del stack de
 * desarrollo, `postgres`). Sólo para una sonda que necesita un REVOKE sobre un objeto del esquema `auth` dentro de su ROLLBACK.
 */
function psqlAdmin(query: string): string {
  return execFileSync(
    'docker',
    [
      'exec',
      '-i',
      '-e',
      'PGPASSWORD=postgres',
      CONTAINER,
      'psql',
      '-h',
      '127.0.0.1',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
      '-qAt',
    ],
    { input: query, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  ).trim()
}

/** Un literal de texto SQL, con las comillas escapadas. */
function sqlLiteral(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}

/** `array['a','b']::text[]`, con las comillas escapadas como manda SQL. */
function sqlTextArray(values: readonly string[]): string {
  return `array[${values.map(sqlLiteral).join(', ')}]::text[]`
}

interface RawSnapshot {
  functions: Record<string, SqlFunctionSnapshot>
  duplicateFunctions: string[]
  policies: Record<string, SqlPolicySnapshot>
  duplicatePolicies: string[]
  columnUpdateGrants: Record<string, string[]>
  columnInsertGrants: Record<string, string[]>
  triggers: Record<string, SqlTriggerSnapshot>
  duplicateTriggers: string[]
  checkConstraints: Record<string, SqlCheckConstraintSnapshot>
  duplicateCheckConstraints: string[]
  probes: Record<string, string[]>
  viewColumnUsage: Record<string, SqlViewColumnUsage[]>
  tablePolicies: Record<string, SqlTablePolicy[]>
  trashReaders: Record<string, TrashReaderSnapshot>
  duplicateTrashReaders: string[]
  costReaders: CostReadersSnapshot
  trashForeignKeys: Record<string, TrashForeignKeySnapshot>
  duplicateTrashForeignKeys: string[]
  storageColumns: string[]
  storageBuckets: Record<string, SqlStorageBucketSnapshot>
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
insert_grants as (
  select cp.table_name::text as name,
         jsonb_agg(cp.column_name::text order by cp.column_name) as cols
    from information_schema.column_privileges cp
   where cp.table_schema    = 'public'
     and cp.privilege_type  = 'INSERT'
     and cp.grantee         = 'authenticated'
     and cp.table_name::text = any(${sqlTextArray(MANIFEST_COLUMN_INSERT_GRANTS)})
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
),
table_pols as (
  select tablename::text as name,
         jsonb_agg(jsonb_build_object('name', policyname, 'command', cmd, 'permissive', permissive)
                   order by policyname) as pols
    from pg_policies
   where schemaname = 'public'
     and tablename::text = any(${sqlTextArray(MANIFEST_TABLE_POLICIES)})
   group by tablename
),
-- Red 2 de la papelera: toda función de public/web cuyo cuerpo nombra una
-- tabla de la papelera, con bordes de palabra (ver TRASH_TABLES_REGEX).
-- \`tables\` sale del cuerpo crudo, comentarios incluidos (de más es seguro:
-- obliga a clasificar); \`mentionsDeletedAt\`, del cuerpo sin comentarios de
-- línea (un \`deleted_at\` en un comentario no es un filtro).
trash_readers as (
  select n.nspname || '.' || p.proname as name,
         jsonb_build_object(
           'securityDefiner', p.prosecdef,
           'tables', (select jsonb_agg(distinct m[1] order by m[1])
                        from regexp_matches(p.prosrc, ${sqlLiteral(TRASH_TABLES_REGEX)}, 'g') m),
           'mentionsDeletedAt',
             regexp_replace(p.prosrc, ${sqlLiteral(LINE_COMMENT_REGEX)}, '', 'g')
               ~ ${sqlLiteral(DELETED_AT_REGEX)},
           'webRelations', coalesce((select jsonb_agg(distinct m[1] order by m[1])
                                       from regexp_matches(p.prosrc, ${sqlLiteral(WEB_RELATION_REGEX)}, 'g') m),
                                    '[]'::jsonb)
         ) as obj
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'web')
     and p.prosrc ~ ${sqlLiteral(TRASH_TABLES_REGEX)}
),
-- B7: todo lo que NOMBRA una tabla de costos de repuestos (COST_TABLES), del
-- catálogo y no de un manifiesto: una función, una vista o una política nueva
-- que las lea entra sola y el test exige clasificarla (cost-readers.ts).
cost_fns as (
  select n.nspname || '.' || p.proname as name,
         jsonb_build_object(
           'securityDefiner', p.prosecdef,
           'returns', pg_get_function_result(p.oid),
           'authenticatedExecute', has_function_privilege('authenticated', p.oid, 'EXECUTE'),
           'anonExecute', has_function_privilege('anon', p.oid, 'EXECUTE'),
           'gatedByCostRead',
             regexp_replace(p.prosrc, ${sqlLiteral(LINE_COMMENT_REGEX)}, '', 'g') ~ 'parts\.cost\.read'
         ) as obj
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'web')
     and p.prosrc ~ ${sqlLiteral(COST_TABLES_REGEX)}
),
cost_views as (
  select n.nspname || '.' || c.relname as name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('public', 'web')
     and c.relkind in ('v', 'm')
     and pg_get_viewdef(c.oid) ~ ${sqlLiteral(COST_TABLES_REGEX)}
),
cost_policies as (
  select schemaname || '.' || tablename || ': ' || policyname as name
    from pg_policies
   where schemaname in ('public', 'web')
     and tablename::text <> all(${sqlTextArray(COST_TABLES)})
     and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ ${sqlLiteral(COST_TABLES_REGEX)}
),
-- Red 3 de la papelera: toda FK de public hacia una raíz, del catálogo y no
-- de un manifiesto — una tabla nueva con FK a vehicles entra sola y el test
-- exige decidir si se esconde con su padre (TRASH_FOREIGN_KEYS).
trash_fks as (
  select ch.relname || '.' || a.attname as name,
         jsonb_build_object(
           'table',    ch.relname,
           'column',   a.attname,
           'parent',   cf.relname,
           'notNull',  a.attnotnull,
           'onDelete', case c.confdeltype
                         when 'a' then 'NO ACTION' when 'r' then 'RESTRICT'
                         when 'c' then 'CASCADE'   when 'n' then 'SET NULL'
                         when 'd' then 'SET DEFAULT' end
         ) as obj
    from pg_constraint c
    join pg_class     ch on ch.oid = c.conrelid
    join pg_class     cf on cf.oid = c.confrelid
    join pg_attribute a  on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
   where c.contype = 'f'
     and ch.relnamespace = 'public'::regnamespace
     and cf.relnamespace = 'public'::regnamespace
     and cf.relname = any(${sqlTextArray(TRASH_ROOTS)})
),
-- §4.2: toda columna de texto de public cuyo nombre lleva un path o una URL de
-- storage. Sale del CATÁLOGO, no de un manifiesto: una columna nueva entra
-- sola y STORAGE_REFERENCE_COLUMNS la tiene que clasificar.
storage_cols as (
  select c.relname || '.' || a.attname as name
    from pg_attribute a
    join pg_class     c on c.oid = a.attrelid
   where c.relnamespace = 'public'::regnamespace
     and c.relkind = 'r'
     and a.attnum > 0
     and not a.attisdropped
     and a.atttypid in ('text'::regtype, 'varchar'::regtype)
     and (a.attname like '%storage_path%' or a.attname like '%url%')
),
-- configuracion/lib/document-mime-groups.sql-parity.test.ts (A6): formatos y
-- tope admitidos de cada bucket de MANIFEST_STORAGE_BUCKETS, del catálogo de
-- storage.buckets.
storage_buckets as (
  select id as name,
         jsonb_build_object(
           'allowedMimeTypes', to_jsonb(allowed_mime_types),
           'fileSizeLimit',    file_size_limit
         ) as obj
    from storage.buckets
   where id = any(${sqlTextArray(MANIFEST_STORAGE_BUCKETS)})
)
select jsonb_build_object(
  'functions',          (select coalesce(jsonb_object_agg(name, obj), '{}'::jsonb) from fns),
  'duplicateFunctions', (select coalesce(jsonb_agg(name order by name), '[]'::jsonb)
                           from (select name from fns group by name having count(*) > 1) d),
  'policies',           (select coalesce(jsonb_object_agg(name, obj), '{}'::jsonb) from pols),
  'duplicatePolicies',  (select coalesce(jsonb_agg(name order by name), '[]'::jsonb)
                           from (select name from pols group by name having count(*) > 1) d),
  'columnUpdateGrants', (select coalesce(jsonb_object_agg(name, cols), '{}'::jsonb) from grants),
  'columnInsertGrants', (select coalesce(jsonb_object_agg(name, cols), '{}'::jsonb) from insert_grants),
  'triggers',           (select coalesce(jsonb_object_agg(name, obj), '{}'::jsonb) from trgs),
  'duplicateTriggers',  (select coalesce(jsonb_agg(name order by name), '[]'::jsonb)
                           from (select name from trgs group by name having count(*) > 1) d),
  'checkConstraints',           (select coalesce(jsonb_object_agg(name, obj), '{}'::jsonb) from checks),
  'duplicateCheckConstraints',  (select coalesce(jsonb_agg(name order by name), '[]'::jsonb)
                           from (select name from checks group by name having count(*) > 1) d),
  'probes',             (select coalesce(jsonb_object_agg(name, fns), '{}'::jsonb) from probes),
  'viewColumnUsage',    (select coalesce(jsonb_object_agg(name, cols), '{}'::jsonb) from view_cols),
  'tablePolicies',      (select coalesce(jsonb_object_agg(name, pols), '{}'::jsonb) from table_pols),
  'trashReaders',       (select coalesce(jsonb_object_agg(name, obj), '{}'::jsonb) from trash_readers),
  'duplicateTrashReaders', (select coalesce(jsonb_agg(name order by name), '[]'::jsonb)
                           from (select name from trash_readers group by name having count(*) > 1) d),
  'costReaders',        jsonb_build_object(
                          'functions', (select coalesce(jsonb_object_agg(name, obj), '{}'::jsonb) from cost_fns),
                          'views',     (select coalesce(jsonb_agg(name order by name), '[]'::jsonb) from cost_views),
                          'policies',  (select coalesce(jsonb_agg(name order by name), '[]'::jsonb) from cost_policies)),
  'trashForeignKeys',   (select coalesce(jsonb_object_agg(name, obj), '{}'::jsonb) from trash_fks),
  'duplicateTrashForeignKeys', (select coalesce(jsonb_agg(name order by name), '[]'::jsonb)
                           from (select name from trash_fks group by name having count(*) > 1) d),
  'storageColumns',     (select coalesce(jsonb_agg(name order by name), '[]'::jsonb) from storage_cols),
  'storageBuckets',     (select coalesce(jsonb_object_agg(name, obj), '{}'::jsonb) from storage_buckets)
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
      'El GRANT INSERT por columna sobre public.',
      MANIFEST_COLUMN_INSERT_GRANTS,
      raw.columnInsertGrants,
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
    ...checkComplete(
      'Las políticas de la tabla public.',
      MANIFEST_TABLE_POLICIES,
      raw.tablePolicies,
      [],
    ),
    ...checkComplete(
      'La función lectora de la papelera',
      [],
      raw.trashReaders,
      raw.duplicateTrashReaders,
    ),
    ...checkComplete(
      'La FK hacia una raíz de la papelera',
      [],
      raw.trashForeignKeys,
      raw.duplicateTrashForeignKeys,
    ),
    ...checkComplete(
      'El bucket storage.',
      MANIFEST_STORAGE_BUCKETS,
      raw.storageBuckets,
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
    columnInsertGrants: sortKeys(raw.columnInsertGrants),
    triggers: sortKeys(raw.triggers),
    checkConstraints: sortKeys(raw.checkConstraints),
    probes: sortKeys(raw.probes),
    viewColumnUsage: sortKeys(raw.viewColumnUsage),
    tablePolicies: sortKeys(raw.tablePolicies),
    trashReaders: sortKeys(raw.trashReaders),
    costReaders: {
      functions: sortKeys(raw.costReaders.functions),
      views: raw.costReaders.views,
      policies: raw.costReaders.policies,
    },
    trashForeignKeys: sortKeys(raw.trashForeignKeys),
    // Red 1 de la papelera: corre contra la base viva, dentro de un
    // BEGIN … ROLLBACK (ver trash-probe.ts).
    trashProbe: parseTrashProbe(psql(trashProbeSql())),
    // Los hijos (etapa 3b): ídem, en su propia transacción (ver
    // trash-children-probe.ts).
    trashChildrenProbe: parseTrashChildrenProbe(psql(trashChildrenProbeSql())),
    // La purga (etapa 7): ídem, en su propia transacción (ver
    // trash-purge-probe.ts). Es la única sonda que ejercita un DELETE real.
    trashPurgeProbe: parseTrashPurgeProbe(psql(trashPurgeProbeSql())),
    // Candidatos de borrado por lotes (etapa 8): ídem, en su propia
    // transacción (ver trash-bulk-candidates-probe.ts).
    trashBulkCandidatesProbe: parseTrashBulkCandidatesProbe(
      psql(trashBulkCandidatesProbeSql()),
    ),
    // A7 (docs/repuestos-y-flujos.md §4.2): la matriz de change_vehicle_state
    // con mensaje completo —lo que NO tiene que cambiar— y los roles
    // adicionales —lo nuevo—. Cada una en su propia transacción.
    stateTransitionMatrixProbe: parseStateTransitionMatrixProbe(
      psql(stateTransitionMatrixProbeSql()),
    ),
    vehicleTransitionRolesProbe: parseVehicleTransitionRolesProbe(
      psql(vehicleTransitionRolesProbeSql()),
    ),
    // B2a (docs/repuestos-y-flujos.md §1.1, §11.4): cada RPC de configuración
    // de repuestos contra su gemela de vehículos, y el guardián de la clave.
    partFlowConfigProbe: parsePartFlowConfigProbe(
      psql(partFlowConfigProbeSql()),
    ),
    chinaFlowConfigProbe: parseChinaFlowConfigProbe(
      psql(chinaFlowConfigProbeSql()),
    ),
    // C2 (docs/flujos-por-origen.md §2, §3.4, §6.3): las unidades China, por comportamiento.
    chinaUnitsProbe: parseChinaUnitsProbe(psql(chinaUnitsProbeSql())),
    // C3 (docs/flujos-por-origen.md §2.2, §2.4): el cliente de una venta sin lead y los conteos por fase.
    chinaScreensProbe: parseChinaScreensProbe(psql(chinaScreensProbeSql())),
    // C4 (docs/flujos-por-origen.md §2.3): los contenedores de China, su edición por lote y «Marcar llegó».
    chinaContainersProbe: parseChinaContainersProbe(
      psql(chinaContainersProbeSql()),
    ),
    // C6 (docs/flujos-por-origen.md §2.3, §3, §5.4): China y Repuestos — el vínculo, la llegada, las esperas y viajar juntos.
    chinaPartsProbe: parseChinaPartsProbe(psql(chinaPartsProbeSql())),
    // H3 (docs/auditoria-coherencia.md): «fuera de regla» contra lo que rechaza la RPC de cambio de fase, en los tres flujos.
    phaseOutOfRuleProbe: parsePhaseOutOfRuleProbe(
      psql(phaseOutOfRuleProbeSql()),
    ),
    // H10 (docs/auditoria-coherencia.md): una espera que se apaga desde el otro flujo — la bitácora, la vista previa y el panel de la ficha.
    partsWaitLiftProbe: parsePartsWaitLiftProbe(psql(partsWaitLiftProbeSql())),
    // D1 (docs/flujos-por-origen.md §12): la demora en China — a quién avisa el cron, la ventana de 72 h, el umbral y el parche.
    chinaStaleProbe: parseChinaStaleProbe(psql(chinaStaleProbeSql())),
    // Revocación de la política del 2026-09-23: el aviso de plazo de tributos (sin las DUI pagadas, programado) y lo retirado.
    customsTaxNoticeProbe: parseCustomsTaxNoticeProbe(
      psql(customsTaxNoticeProbeSql()),
    ),
    // H19 (docs/auditoria-coherencia.md): el bloque «Embarque» del portal, antes y después, y la regla de llegada.
    portalEmbarqueProbe: parsePortalEmbarqueProbe(
      psql(portalEmbarqueProbeSql()),
    ),
    // B3a (docs/repuestos-y-flujos.md §3.4, §6.7, §7): proyectos, ítems,
    // historial y notas — qué lee y qué escribe cada actor, y qué pasa con el
    // vehículo en la papelera.
    partProjectsProbe: parsePartProjectsProbe(psql(partProjectsProbeSql())),
    // B3b (docs/repuestos-y-flujos.md §2.2, §4.3, §6.8): el cambio de fase de un
    // ítem contra su gemela de vehículos, los roles de la fase, los requisitos,
    // el lote y la papelera.
    partItemStateProbe: parsePartItemStateProbe(psql(partItemStateProbeSql())),
    // B4a (docs/repuestos-y-flujos.md §12): un proyecto sólo vincula un lead que
    // quien escribe puede ver, y la base no confirma si el uuid existe.
    partLeadLinkProbe: parsePartLeadLinkProbe(psql(partLeadLinkProbeSql())),
    // B4b (docs/repuestos-y-flujos.md §6.2, §6.3): borrar un repuesto sólo si no
    // dejó historial, y una nota sólo la modifica quien la escribió.
    partItemCrudProbe: parsePartItemCrudProbe(psql(partItemCrudProbeSql())),
    // S1 (docs/DECISIONES.md, 2026-10-08): el bloc de notas de un vehículo USA — la
    // autoría, la papelera, los documentos de la nota y la nota del cambio de fase.
    vehicleNotesProbe: parseVehicleNotesProbe(psql(vehicleNotesProbeSql())),
    // Paso 1 de chapería/llegadas/vencimientos (docs/DECISIONES.md, 2026-10-08): las llegadas reales
    // de vehicle_transport — el trigger de fechas, la edición en grupo y las dos claves de dato.
    llegadasRealesProbe: parseLlegadasRealesProbe(
      psql(llegadasRealesProbeSql()),
    ),
    // Paso 2 de chapería/llegadas/vencimientos (docs/DECISIONES.md, 2026-10-08): la chapería — la
    // RPC, la definición única de «pagado» con la conversión por el dólar paralelo, y quién ve montos.
    chaperiaProbe: parseChaperiaProbe(psql(chaperiaProbeSql())),
    // Paso 3a de chapería/llegadas/vencimientos (docs/DECISIONES.md, 2026-10-08): el umbral por
    // requisito — con la columna en NULL todo da lo mismo que antes (contra un golden capturado antes de
    // la migración), y el umbral de una clave de prueba llega al evaluador desde cada función.
    umbralPorRequisitoProbe: parseUmbralPorRequisitoProbe(
      psql(umbralPorRequisitoProbeSql()),
    ),
    // Paso 3b de chapería/llegadas/vencimientos (docs/DECISIONES.md, 2026-10-08): la chapería como
    // requisito — las tres claves, el hecho sin oráculo, la permanencia, «fuera de regla» (devolución,
    // presupuesto que sube, dólar paralelo) y la edición del umbral.
    chaperiaRequisitoProbe: parseChaperiaRequisitoProbe(
      psql(chaperiaRequisitoProbeSql()),
    ),
    // Paso 4 de chapería/llegadas/vencimientos (docs/DECISIONES.md, 2026-10-08): un documento vencido
    // no cuenta — con todos los vencimientos en NULL todo da lo mismo que antes (contra un golden capturado
    // antes de la migración), y con fecha: la RPC, «fuera de regla», los lectores, H2 y la auditoría.
    documentosVencidosProbe: parseDocumentosVencidosProbe(
      psql(documentosVencidosProbeSql()),
    ),
    // Paso 5 de chapería/llegadas/vencimientos (docs/DECISIONES.md, 2026-10-08): qué vence
    // (set_document_type_expiry), la fecha obligatoria al aprobar, los avisos de notify_document_expiry
    // con el paso del tiempo simulado, y «Pedir la renovación» (la RPC y su lista de destinatarios).
    documentosRenovacionProbe: parseDocumentosRenovacionProbe(
      psql(documentosRenovacionProbeSql()),
    ),
    // 20261008170000 (docs/DECISIONES.md, 2026-10-08): el aviso «Fuera de regla» distingue el
    // documento que venció del que falta (vehicle_out_of_rule_expired_docs), caso por caso y su gate.
    fueraDeReglaVencidosProbe: parseFueraDeReglaVencidosProbe(
      psql(fueraDeReglaVencidosProbeSql()),
    ),
    // 20261008180000 (docs/DECISIONES.md, 2026-10-08, decisión del dueño): el admin registra y edita
    // pagos de vehículo como el owner; eliminar, sólo el owner; el resto de los roles, como antes.
    pagosAdminProbe: parsePagosAdminProbe(psql(pagosAdminProbeSql())),
    // 20261008190000 (docs/DECISIONES.md, 2026-10-08): quién y cuándo confirmó un pago lo estampa la
    // base — alta confirmada, confirmar un pendiente, falsear el sello por la API, confirmar dos veces,
    // la auditoría y el % de chapería, por rol.
    pagosConfirmacionProbe: parsePagosConfirmacionProbe(
      psql(pagosConfirmacionProbeSql()),
    ),
    // 20261008200000 (docs/DECISIONES.md, 2026-10-08): el aviso de vencimiento no se dispara si un
    // aprobado vivo sin fecha cubre el tipo — caso por caso, con el paso del tiempo simulado.
    avisoVencimientosSinFechaProbe: parseAvisoVencimientosSinFechaProbe(
      psql(avisoVencimientosSinFechaProbeSql()),
    ),
    // 20261008210000 (docs/DECISIONES.md, 2026-10-09): la auditoría de la purga cuenta las notas del
    // bloc (todas, también las borradas) y la chapería de cada vehículo USA — el dueño y el job, USA,
    // China y Oficina, el encolado del documento adjunto a una nota y el CASCADE.
    papeleraAuditoriaNotasProbe: parsePapeleraAuditoriaNotasProbe(
      psql(papeleraAuditoriaNotasProbeSql()),
    ),
    // 20261008220000 (docs/DECISIONES.md, 2026-10-09): authenticated ya no ejecuta _trash_purge_one ni los
    // dos ayudantes de la papelera — la llamada directa por rol (42501), el ACL y lo que sigue andando
    // (trash_preview, trash_vehicles, trash_purge_batch del dueño, trash_purge_due y el job de pg_cron).
    cerrarPurgaDirectaProbe: parseCerrarPurgaDirectaProbe(
      psql(cerrarPurgaDirectaProbeSql()),
    ),
    // 20261009120000: trg_profiles_revalidate encola el aviso al sitio sólo con las columnas que leen
    // web.asesores y web.guias (net.http_request_queue, con secretos de prueba en el vault).
    webRevalidateProfilesProbe: parseWebRevalidateProfilesProbe(
      psql(webRevalidateProfilesProbeSql()),
    ),
    // B5 (docs/repuestos-y-flujos.md §8): la llegada del vehículo — la marca en
    // vehicle_states, la regla de la fecha, el requisito project.vehicle_arrived y
    // la política aditiva de lectura de vehicle_transport.
    partVehicleArrivalProbe: parsePartVehicleArrivalProbe(
      psql(partVehicleArrivalProbeSql()),
    ),
    // B6 (docs/repuestos-y-flujos.md §6.4): los documentos de un repuesto — la
    // tabla, el borrado suave, el refcount y el evaluador de documentos con los
    // mismos casos que el de vehículos — y las políticas de storage por prefijo.
    partItemDocumentsProbe: parsePartItemDocumentsProbe(
      psql(partItemDocumentsProbeSql()),
    ),
    partStorageProbe: parsePartStorageProbe(psql(partStorageProbeSql())),
    // C5 (docs/flujos-por-origen.md §2.6, §6.3): las políticas de storage con los TRES prefijos
    // — logística, repuestos y China —, medidas con cada actor real. Es la red de «subir, bajar
    // y borrar un documento de USA da lo mismo que antes de C5».
    chinaStorageProbe: parseChinaStorageProbe(psql(chinaStorageProbeSql())),
    // C5 (docs/flujos-por-origen.md §2.6, §6.3, §7.3): los documentos de la unidad China — la
    // tabla, el borrado suave, el refcount, el catálogo propio de tipos y el evaluador de documentos
    // con los mismos casos que el de Repuestos.
    chinaDocumentsProbe: parseChinaDocumentsProbe(
      psql(chinaDocumentsProbeSql()),
    ),
    // B7 (docs/repuestos-y-flujos.md §6.5, §6.7): los costos de repuestos — sin
    // parts.cost.read ninguna lectura devuelve un costo (barrido del catálogo,
    // funciones, joins), el margen por moneda y el requisito project.client_paid.
    partCostProbe: parsePartCostProbe(psql(partCostProbeSql())),
    // B8 (docs/repuestos-y-flujos.md §6.2, §10.2, decisión #6 de §14): el stock, las
    // dos salidas (reasignar o vender suelto) con el margen antes y después, los
    // contenedores y el borrado de un proveedor de compras.
    partStockProbe: parsePartStockProbe(psql(partStockProbeSql())),
    // B9 (docs/repuestos-y-flujos.md §9.1): la configuración del cotizador — los
    // bordes del tramo, el solape dicho en castellano, la moneda por fila, la red
    // del EXCLUDE, sólo-se-agrega y quién lee y escribe.
    partQuoteConfigProbe: parsePartQuoteConfigProbe(
      psql(partQuoteConfigProbeSql()),
    ),
    // La vitrina de un vehículo (`vehicles.showcase.write`): un asesor que no creó el
    // vehículo publica los tres orígenes por la RPC y no gana nada más, la lista
    // cerrada de columnas, la papelera, el bloqueo y el precio público derivado.
    vehicleShowcaseProbe: parseVehicleShowcaseProbe(
      psql(vehicleShowcaseProbeSql()),
    ),
    // La clave de origen (`vehicles.source_key`): la función contra la tabla de casos de
    // `source-key.cases.ts`, el trigger, el índice parcial no único que el lookup puede
    // usar y los permisos de la columna.
    sourceKeyProbe: parseSourceKeyProbe(psql(sourceKeyProbeSql())),
    // El precio público por lotes (`apply_vehicle_public_prices`): el lote entra entero
    // para quien no creó los vehículos, la papelera no cuenta, una fila inválida
    // rechaza el lote sin escribir, los índices de la página por id y los permisos.
    publicPriceBatchProbe: parsePublicPriceBatchProbe(
      psql(publicPriceBatchProbeSql()),
    ),
    // Las opciones del panel de filtros de /vehiculos (`vehicle_filter_facets`): los
    // valores distintos de los vivos por saltos sobre el índice, la papelera fuera,
    // lo mismo para el asesor que para el dueño, y los permisos.
    vehicleFilterFacetsProbe: parseVehicleFilterFacetsProbe(
      psql(vehicleFilterFacetsProbeSql()),
    ),
    // P4: ¿el lote pegado en el cotizador está en la papelera? (`vehicle_trash_lookup`):
    // quién ve qué (sólo «existe» para quien no puede restaurar), cómo encuentra, los
    // índices de la papelera, y lo que trash_restore_preview agregó (listado repetido
    // bloqueante y qué vuelve, con la web atada a web.vehiculos_usa).
    vehicleTrashLookupProbe: parseVehicleTrashLookupProbe(
      psql(vehicleTrashLookupProbeSql()),
    ),
    // R2 (docs/flujos-por-origen.md §6.2): `logistics.state.transition.any` — quién la
    // trae, que salta la lista de la fase y la de la transición y NO el grafo ni los
    // requisitos, que dueño y admin siguen exentos por rol y que A7 sigue igual.
    vehicleTransitionAnyProbe: parseVehicleTransitionAnyProbe(
      psql(vehicleTransitionAnyProbeSql()),
    ),
    // B10 (docs/repuestos-y-flujos.md §9.2): las cotizaciones — la foto de la
    // configuración y que no se mueve, aceptar sin duplicar, lo que no se escribe
    // directo y quién lee.
    partQuotesProbe: parsePartQuotesProbe(psql(partQuotesProbeSql())),
    // B11 (docs/repuestos-y-flujos.md §7, docs/papelera-vehiculos.md §7): el aviso
    // «repuestos en curso» — cuándo hay, qué nombra, a quién bloquea, qué dice el lote
    // — y todo lo que _trash_preview y trash_vehicles hacían antes y no tiene que cambiar.
    trashPartsProbe: parseTrashPartsProbe(psql(trashPartsProbeSql())),
    // F1 (docs/flujos-por-origen.md §4): las reglas de un flujo — qué soporta
    // cada uno, el umbral de demora efectivo, que el cron no cambió de conducta y
    // calla con la demora apagada, set_flow_rule y el trigger de vehicle_states.
    flowRulesProbe: parseFlowRulesProbe(psql(flowRulesProbeSql())),
    // E1 (docs/flujos-por-origen.md §3.2): las esperas entre flujos — que ningún lector
    // de requisitos las cuente, qué rechazan el trigger y los CHECK, las dos RPC de alta,
    // la auditoría con nombre y el borrado de una fase que otro flujo espera.
    flowWaitsProbe: parseFlowWaitsProbe(psql(flowWaitsProbeSql())),
    // E2 (docs/flujos-por-origen.md §3.2–§3.6): las esperas se EVALÚAN — la regla común de
    // «llegó» en USA y Repuestos, el cambio de fase de cada flujo, el mensaje con y sin
    // esperas, la cadena y la bandeja, y los lectores que muestran sólo números.
    flowWaitsEvaluationProbe: parseFlowWaitsEvaluationProbe(
      psql(flowWaitsEvaluationProbeSql()),
    ),
    // T1 (docs/flujos-por-origen.md §5): la oferta de transporte de un flujo — qué
    // ofrecen los selectores sin oferta y con ella, la oferta compartida, el límite de
    // un solo nivel, la puerta de escritura, el cascade y el ACL.
    flowTransportProbe: parseFlowTransportProbe(psql(flowTransportProbeSql())),
    // T2 (docs/flujos-por-origen.md §5.4): un repuesto que viaja con su vehículo — el
    // transporte efectivo, el evaluador, la hoja de contenedores, separarlo, cambiar de
    // proyecto, la papelera y el ACL.
    partItemTransportProbe: parsePartItemTransportProbe(
      psql(partItemTransportProbeSql()),
    ),
    // La pareja 20/40 de Compra dealer USA (docs/dealer-pareja.md, P1): el alta en bloque, el
    // chequeo diferido al commit, la RPC con PT409, borrar e invalidar las dos, y que USA, China y
    // Oficina no cambian (salvo que favorito y reporte ya no mueven updated_at).
    dealerPairProbe: parseDealerPairProbe(psql(dealerPairProbeSql())),
    // El catálogo de vehículos dealer (docs/catalogo-dealer.md, D1): RLS por rol (dueño y admin escriben; asesor, bloqueados
    // y anon no), storage, la fecha del precio, el tope de fotos, la ficha en la pareja, la RPC con cursor y el refcount.
    dealerCatalogProbe: parseDealerCatalogProbe(psql(dealerCatalogProbeSql())),
    // El bloqueo en el catálogo China y Oficina (DECISIONES 2026-11-05): un admin o dueño bloqueado no escribe las seis tablas
    // ni los tres buckets; el asesor y anon siguen como antes, y la vitrina lee lo mismo.
    catalogBlockedProbe: parseCatalogBlockedProbe(
      psql(catalogBlockedProbeSql()),
    ),
    // El bloqueo en toda la API (DECISIONES 2026-11-05): todas las tablas de public, los nueve buckets y diez RPC, por actor
    // (dueño, admin, asesor, bloqueados, sin perfil y anon).
    bloqueoApiProbe: parseBloqueoApiProbe(psql(bloqueoApiProbeSql())),
    // Bloquear cierra las sesiones y el bloqueo no falla si el cierre falla: la falta de permiso se simula con un REVOKE sobre
    // `auth.sessions` dentro del ROLLBACK, así que corre como `supabase_admin` (el superusuario local).
    bloqueoSesionesProbe: parseBloqueoSesionesProbe(
      psqlAdmin(bloqueoSesionesProbeSql()),
    ),
    // Alta sólo por invitación (DECISIONES 2026-11-06): el rol sale de la invitación y no del metadata, el dominio de roles,
    // la segunda pared de `auth.users` y la aceptación. Imita a GoTrue con `supabase_auth_admin`, así que corre como
    // `supabase_admin`.
    invitacionesProbe: parseInvitacionesProbe(
      psqlAdmin(invitacionesProbeSql()),
    ),
    storageColumns: raw.storageColumns,
    storageBuckets: sortKeys(raw.storageBuckets),
  }
}
