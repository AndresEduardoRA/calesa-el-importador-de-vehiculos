import { withoutBlockLock } from './bloqueo-api-lock'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import type { TrashTable } from './manifest'
import type { TrashBulkCandidatesProbeSnapshot } from './trash-bulk-candidates-probe'
import type { TrashChildrenProbeSnapshot } from './trash-children-probe'
import type { TrashProbeSnapshot } from './trash-probe'
import type { TrashPurgeProbeSnapshot } from './trash-purge-probe'
import type { StateTransitionMatrixProbeSnapshot } from './state-transition-matrix-probe'
import type { VehicleTransitionRolesProbeSnapshot } from './vehicle-transition-roles-probe'
import type { PartFlowConfigProbeSnapshot } from './part-flow-config-probe'
import type { ChinaFlowConfigProbeSnapshot } from './china-flow-config-probe'
import type { ChinaUnitsProbeSnapshot } from './china-units-probe'
import type { ChinaScreensProbeSnapshot } from './china-screens-probe'
import type { ChinaContainersProbeSnapshot } from './china-containers-probe'
import type { ChinaPartsProbeSnapshot } from './china-parts-probe'
import type { PhaseOutOfRuleProbeSnapshot } from './phase-out-of-rule-probe'
import type { PartsWaitLiftProbeSnapshot } from './parts-wait-lift-probe'
import type { ChinaStaleProbeSnapshot } from './china-stale-probe'
import type { CustomsTaxNoticeProbeSnapshot } from './customs-tax-notice-probe'
import type { PortalEmbarqueProbeSnapshot } from './portal-embarque-probe'
import type { PartProjectsProbeSnapshot } from './part-projects-probe'
import type { PartItemStateProbeSnapshot } from './part-item-state-probe'
import type { PartVehicleArrivalProbeSnapshot } from './part-vehicle-arrival-probe'
import type { PartLeadLinkProbeSnapshot } from './part-lead-link-probe'
import type { PartQuoteConfigProbeSnapshot } from './part-quote-config-probe'
import type { VehicleShowcaseProbeSnapshot } from './vehicle-showcase-probe'
import type { SourceKeyProbeSnapshot } from './source-key-probe'
import type { PublicPriceBatchProbeSnapshot } from './public-price-batch-probe'
import type { VehicleFilterFacetsProbeSnapshot } from './vehicle-filter-facets-probe'
import type { VehicleTrashLookupProbeSnapshot } from './vehicle-trash-lookup-probe'
import type { VehicleTransitionAnyProbeSnapshot } from './vehicle-transition-any-probe'
import type { FlowWaitsProbeSnapshot } from './flow-waits-probe'
import type { FlowWaitsEvaluationProbeSnapshot } from './flow-waits-evaluation-probe'
import type { FlowRulesProbeSnapshot } from './flow-rules-probe'
import type { FlowTransportProbeSnapshot } from './flow-transport-probe'
import type { PartItemTransportProbeSnapshot } from './part-item-transport-probe'
import type { DealerPairProbeSnapshot } from './dealer-pair-probe'
import type { DealerCatalogProbeSnapshot } from './dealer-catalog-probe'
import type { CatalogBlockedProbeSnapshot } from './catalog-blocked-probe'
import type { BloqueoApiProbeSnapshot } from './bloqueo-api-probe'
import type { BloqueoSesionesProbeSnapshot } from './bloqueo-sesiones-probe'
import type { InvitacionesProbeSnapshot } from './invitaciones-probe'
import type { PartQuotesProbeSnapshot } from './part-quotes-probe'
import type { PartItemCrudProbeSnapshot } from './part-item-crud-probe'
import type { VehicleNotesProbeSnapshot } from './vehicle-notes-probe'
import type { LlegadasRealesProbeSnapshot } from './llegadas-reales-probe'
import type { ChaperiaProbeSnapshot } from './chaperia-probe'
import type { UmbralPorRequisitoProbeSnapshot } from './umbral-por-requisito-probe'
import type { ChaperiaRequisitoProbeSnapshot } from './chaperia-requisito-probe'
import type { DocumentosVencidosProbeSnapshot } from './documentos-vencidos-probe'
import type { DocumentosRenovacionProbeSnapshot } from './documentos-renovacion-probe'
import type { FueraDeReglaVencidosProbeSnapshot } from './fuera-de-regla-vencidos-probe'
import type { AvisoSinFechaProbeSnapshot } from './aviso-vencimientos-sin-fecha-probe'
import type { PapeleraAuditoriaNotasProbeSnapshot } from './papelera-auditoria-notas-probe'
import type { CerrarPurgaDirectaProbeSnapshot } from './cerrar-purga-directa-probe'
import type { WebRevalidateProfilesProbeSnapshot } from './web-revalidate-profiles-probe'
import type { PagosAdminProbeSnapshot } from './pagos-admin-probe'
import type { PagosConfirmacionProbeSnapshot } from './pagos-confirmacion-probe'
import type { PartCostProbeSnapshot } from './part-cost-probe'
import type { PartStockProbeSnapshot } from './part-stock-probe'
import type { PartItemDocumentsProbeSnapshot } from './part-item-documents-probe'
import type { PartStorageProbeSnapshot } from './part-storage-probe'
import type { ChinaStorageProbeSnapshot } from './china-storage-probe'
import type { ChinaDocumentsProbeSnapshot } from './china-documents-probe'
import type { TrashPartsProbeSnapshot } from './trash-parts-probe'

/**
 * El lector de `sql-parity` — la fuente única de los tests que fijan un
 * TypeScript de permisos contra su RLS real.
 *
 * POR QUÉ EL CATÁLOGO Y NO EL TEXTO DE LAS MIGRACIONES. Hasta el squash del
 * 2026-09-07 estos tests leían `supabase/migrations/*.sql` como texto y
 * buscaban el `CREATE POLICY` / `CREATE TRIGGER` / `GRANT UPDATE` que declaraba
 * cada regla. El squash metió todo eso dentro del dump de `pg_dump`, que
 * escribe `"assignee_id" = "auth"."uid"()` donde la migración a mano decía
 * `assignee_id = auth.uid()`, `CREATE OR REPLACE TRIGGER` donde decía `CREATE
 * TRIGGER`, y un `GRANT UPDATE("col")` por columna donde decía
 * `GRANT UPDATE (a, b, c)`. Ocho asserts se cayeron **sin que ninguna política
 * hubiera cambiado**: se rompió la verificación, no lo verificado. Lo caro de
 * eso es que la red estuvo un mes sin proteger nada.
 *
 * El catálogo de Postgres no tiene ese problema: `pg_policies.qual` viene
 * deparseado por Postgres en una sola forma canónica, y no cambia porque cambie
 * cómo se escribió el SQL. Un squash futuro reescribe los archivos y deja el
 * catálogo igual.
 *
 * CÓMO CORRE SIN BASE. El catálogo se congela en `schema-snapshot.json`, que
 * genera `pnpm gen:sql-snapshot` y viaja commiteado: los tests leen el snapshot
 * y corren siempre, en cualquier máquina, sin docker y **sin skipearse** — un
 * test que se skipea en silencio es una red que no existe. Contra el snapshot
 * rancio hay dos capas, las dos en `snapshot-freshness.test.ts`:
 *
 *   1. El snapshot guarda el sha256 de `supabase/migrations/*.sql`. Si no
 *      coincide con el del disco, ese test falla en ROJO pidiendo regenerar.
 *      O sea: no se puede cambiar el schema y dejar el snapshot atrás.
 *   2. Si además hay una base levantada, se regenera en memoria y se compara
 *      contra el archivo. Con docker arriba la verificación es contra la base
 *      real; sin docker sigue siendo contra un snapshot que el digest ya
 *      garantiza al día respecto de las migraciones.
 *
 * `prosrc` es byte a byte el cuerpo entre `$$…$$` de la migración, así que los
 * asserts sobre cuerpos de función no cambiaron ni una letra al migrar: sólo
 * cambiaron de fuente.
 */

export const MIGRATIONS_DIR = path.resolve(
  import.meta.dirname,
  '../../supabase/migrations',
)

/**
 * El texto de las 145 migraciones que corrieron hasta el aplastado del
 * 2026-10-07 (docs/DECISIONES.md). La CLI ya no las aplica —las reemplazan los
 * tres archivos `SQUASH_FILES`, que dejan el mismo catálogo—, pero son la única
 * fuente de «cómo era una función antes de que la redefinieran»: los tests de
 * cuerpos («sólo inserciones», «nada la redefine después») las leen de acá.
 * Congeladas: no se editan ni se agregan archivos.
 */
export const HISTORY_DIR = path.resolve(
  import.meta.dirname,
  './historial-migraciones',
)

/** Los archivos de `supabase/migrations` que reemplazan a `HISTORY_DIR`. */
export const SQUASH_FILES = [
  '20261007120000_esquema.sql',
  '20261007120001_datos_de_referencia.sql',
  '20261007120002_storage_y_cron.sql',
] as const

export const SNAPSHOT_PATH = path.resolve(
  import.meta.dirname,
  './schema-snapshot.json',
)

export interface SqlFunctionSnapshot {
  /** `pg_get_function_identity_arguments` — para distinguir sobrecargas. */
  args: string
  /** `pg_proc.prosrc`: el cuerpo, idéntico al que va entre `$$…$$`. */
  src: string
  /** `pg_proc.prosecdef`. */
  securityDefiner: boolean
  /** `pg_proc.proconfig`, p. ej. `['search_path=public']`. */
  config: string[]
}

export interface SqlPolicySnapshot {
  table: string
  /** `SELECT` · `INSERT` · `UPDATE` · `DELETE` · `ALL`. */
  command: string
  roles: string[]
  permissive: string
  /** `USING (...)`, ya deparseado. `null` en las policies de INSERT. */
  using: string | null
  /** `WITH CHECK (...)`. `null` cuando la policy no lo declara. */
  withCheck: string | null
}

export interface SqlTriggerSnapshot {
  table: string
  /** `BEFORE` · `AFTER` · `INSTEAD OF`. */
  timing: string
  /** `INSERT` · `UPDATE` · `DELETE` · `TRUNCATE`. */
  events: string[]
  /** La función que ejecuta. */
  execFunction: string
  enabled: boolean
}

export interface SqlCheckConstraintSnapshot {
  table: string
  /** `pg_get_constraintdef(oid, true)` — forma canónica, ej.
   *  `CHECK (col = ANY (ARRAY['a'::text, 'b'::text]))`. */
  definition: string
}

/** Una columna de tabla base leída por el cuerpo de una vista (`information_
 *  schema.view_column_usage`), esté o no en su `SELECT` final. */
export interface SqlViewColumnUsage {
  table: string
  column: string
}

/** Una política de una tabla de `MANIFEST_TABLE_POLICIES`, sin su texto. */
export interface SqlTablePolicy {
  name: string
  command: string
  /** `PERMISSIVE` · `RESTRICTIVE`. */
  permissive: string
}

/**
 * Una función de `public`/`web` cuyo cuerpo nombra una tabla de la papelera
 * (Red 2, docs/papelera-vehiculos.md §1.6). Son hechos derivados del cuerpo,
 * no el cuerpo: la clasificación humana vive en `trash-readers.ts`.
 */
export interface TrashReaderSnapshot {
  securityDefiner: boolean
  /** Tablas de la papelera que nombra, con bordes de palabra, ordenadas. */
  tables: TrashTable[]
  /** Nombra `deleted_at` fuera de un comentario de línea. Cable trampa, no prueba. */
  mentionsDeletedAt: boolean
  /** Relaciones de `web` que nombra (`web.vehiculos` → `vehiculos`). */
  webRelations: string[]
}

/**
 * Una función de `public`/`web` cuyo cuerpo nombra una tabla de costos de
 * repuestos (B7). Son hechos derivados del catálogo; la clasificación humana vive
 * en `cost-readers.ts`.
 */
export interface CostReaderFunctionSnapshot {
  securityDefiner: boolean
  /** Lo que devuelve (`pg_get_function_result`). */
  returns: string
  authenticatedExecute: boolean
  anonExecute: boolean
  /** Nombra `parts.cost.read` fuera de un comentario de línea. Cable trampa, no prueba. */
  gatedByCostRead: boolean
}

/** Todo lo que nombra una tabla de costos de repuestos: funciones, vistas y políticas de otras tablas. */
export interface CostReadersSnapshot {
  functions: Record<string, CostReaderFunctionSnapshot>
  views: string[]
  /** `esquema.tabla: política`, de tablas que NO son las de costos. */
  policies: string[]
}

/**
 * Una FK de `public` hacia una raíz de la papelera (Red 3, etapa 3b). Qué hace
 * la papelera con ella lo decide `TRASH_FOREIGN_KEYS` en `manifest.ts`.
 */
export interface TrashForeignKeySnapshot {
  table: string
  column: string
  /** La raíz a la que apunta. */
  parent: string
  /** Si la columna es NOT NULL: un EXISTS al padre no esconde huérfanos. */
  notNull: boolean
  /** `CASCADE` · `RESTRICT` · `NO ACTION` · `SET NULL` · `SET DEFAULT`. */
  onDelete: string
}

/** Una fila de `storage.buckets`, lo poco que `sql-parity` necesita de ella. */
export interface SqlStorageBucketSnapshot {
  allowedMimeTypes: string[] | null
  fileSizeLimit: number | null
}

export interface SchemaSnapshot {
  $comment: string
  /** sha256 de `supabase/migrations/*.sql`. Ver `migrationsDigest()`. */
  migrationsDigest: string
  migrationFiles: string[]
  functions: Record<string, SqlFunctionSnapshot>
  policies: Record<string, SqlPolicySnapshot>
  /** Por tabla, las columnas con `GRANT UPDATE` a `authenticated`. */
  columnUpdateGrants: Record<string, string[]>
  /** Por tabla, las columnas con `GRANT INSERT` a `authenticated` (sólo las del manifiesto). */
  columnInsertGrants: Record<string, string[]>
  triggers: Record<string, SqlTriggerSnapshot>
  checkConstraints: Record<string, SqlCheckConstraintSnapshot>
  /** Por sonda, las funciones de `public` que la mencionan en su cuerpo. */
  probes: Record<string, string[]>
  /** Por vista de `web`, las columnas de tabla base que su cuerpo lee. */
  viewColumnUsage: Record<string, SqlViewColumnUsage[]>
  /** Por tabla de `MANIFEST_TABLE_POLICIES`, TODAS sus políticas. */
  tablePolicies: Record<string, SqlTablePolicy[]>
  /** Red 2 de la papelera: por `schema.función`, lo que su cuerpo lee. */
  trashReaders: Record<string, TrashReaderSnapshot>
  /** B7: todo lo que nombra las tablas de costos de repuestos. */
  costReaders: CostReadersSnapshot
  /** Red 3 de la papelera: por `tabla.columna`, toda FK hacia una raíz. */
  trashForeignKeys: Record<string, TrashForeignKeySnapshot>
  /** Red 1 de la papelera: el resultado de la sonda de comportamiento. */
  trashProbe: TrashProbeSnapshot
  /** Los hijos de la papelera (etapa 3b): el resultado de su sonda. */
  trashChildrenProbe: TrashChildrenProbeSnapshot
  /** La purga (etapa 7): el resultado de su sonda de comportamiento. */
  trashPurgeProbe: TrashPurgeProbeSnapshot
  /** Candidatos de borrado por lotes (etapa 8): el resultado de su sonda. */
  trashBulkCandidatesProbe: TrashBulkCandidatesProbeSnapshot
  /** A7: la matriz (transición × actor) de change_vehicle_state, con mensaje. */
  stateTransitionMatrixProbe: StateTransitionMatrixProbeSnapshot
  /** A7: los roles adicionales en el flujo de vehículos, por comportamiento. */
  vehicleTransitionRolesProbe: VehicleTransitionRolesProbeSnapshot
  /** B2a: cada RPC de configuración de repuestos contra su gemela de vehículos. */
  partFlowConfigProbe: PartFlowConfigProbeSnapshot
  chinaFlowConfigProbe: ChinaFlowConfigProbeSnapshot
  /** C2: las unidades China (cota, alta, baja, cambio de fase, esperas, papelera), por comportamiento. */
  chinaUnitsProbe: ChinaUnitsProbeSnapshot
  /** C3: el cliente de una venta sin lead y los conteos por fase de la pestaña China. */
  chinaScreensProbe: ChinaScreensProbeSnapshot
  /** C4: los contenedores de China (la hoja, la edición del transporte por lote y «Marcar llegó»), por comportamiento. */
  chinaContainersProbe: ChinaContainersProbeSnapshot
  /** C6: China y Repuestos (el vínculo, la llegada, las esperas y viajar juntos), por comportamiento. */
  chinaPartsProbe: ChinaPartsProbeSnapshot
  /** H3: «fuera de regla» contra lo que rechaza la RPC de cambio de fase (los tres flujos), por comportamiento. */
  phaseOutOfRuleProbe: PhaseOutOfRuleProbeSnapshot
  /** H10: una espera que se apaga desde el otro flujo (la bitácora, la vista previa y el panel de la ficha), por comportamiento. */
  partsWaitLiftProbe: PartsWaitLiftProbeSnapshot
  /** D1: la demora en China (a quién avisa el cron, la ventana de 72 h, el umbral, el parche de la fase), por comportamiento. */
  chinaStaleProbe: ChinaStaleProbeSnapshot
  /** El aviso de plazo de tributos (`notify_customs_tax_due`) y lo retirado con la política del 2026-09-23, por comportamiento. */
  customsTaxNoticeProbe: CustomsTaxNoticeProbeSnapshot
  portalEmbarqueProbe: PortalEmbarqueProbeSnapshot
  /** B3a: proyectos, ítems, historial y notas de repuestos, por comportamiento. */
  partProjectsProbe: PartProjectsProbeSnapshot
  /** B3b: el cambio de fase de un repuesto, por comportamiento. */
  partItemStateProbe: PartItemStateProbeSnapshot
  /** B4a: el vínculo proyecto de repuestos → lead sólo con un lead visible. */
  partLeadLinkProbe: PartLeadLinkProbeSnapshot
  /** B5: la llegada del vehículo (marca, regla de la fecha, requisito, transporte). */
  partVehicleArrivalProbe: PartVehicleArrivalProbeSnapshot
  /** B4b: borrar un repuesto sin historial y la autoría de las notas. */
  partItemCrudProbe: PartItemCrudProbeSnapshot
  /** S1: el bloc de notas de un vehículo USA, por comportamiento. */
  vehicleNotesProbe: VehicleNotesProbeSnapshot
  /** Paso 1 de chapería/llegadas/vencimientos: las llegadas reales de vehicle_transport. */
  llegadasRealesProbe: LlegadasRealesProbeSnapshot
  /** Paso 2 de chapería/llegadas/vencimientos: la chapería, por comportamiento. */
  chaperiaProbe: ChaperiaProbeSnapshot
  /** Paso 3a de chapería/llegadas/vencimientos: el umbral por requisito, por comportamiento. */
  umbralPorRequisitoProbe: UmbralPorRequisitoProbeSnapshot
  /** Paso 3b de chapería/llegadas/vencimientos: la chapería como requisito, por comportamiento. */
  chaperiaRequisitoProbe: ChaperiaRequisitoProbeSnapshot
  /** Paso 4 de chapería/llegadas/vencimientos: un documento vencido no cuenta, por comportamiento. */
  documentosVencidosProbe: DocumentosVencidosProbeSnapshot
  /** Paso 5 de chapería/llegadas/vencimientos: qué vence, avisos y pedir la renovación, por comportamiento. */
  documentosRenovacionProbe: DocumentosRenovacionProbeSnapshot
  /** 20261008170000: el aviso «Fuera de regla» distingue el vencido del faltante, por comportamiento. */
  fueraDeReglaVencidosProbe: FueraDeReglaVencidosProbeSnapshot
  /** 20261008180000: el admin registra y edita pagos de vehículo; eliminar, sólo el owner. */
  pagosAdminProbe: PagosAdminProbeSnapshot
  pagosConfirmacionProbe: PagosConfirmacionProbeSnapshot
  /** 20261008200000: el aviso de vencimiento no se dispara si un aprobado sin fecha cubre el tipo. */
  avisoVencimientosSinFechaProbe: AvisoSinFechaProbeSnapshot
  /** 20261008210000: la auditoría de la purga cuenta las notas y la chapería de cada vehículo USA. */
  papeleraAuditoriaNotasProbe: PapeleraAuditoriaNotasProbeSnapshot
  /** 20261008220000: authenticated ya no ejecuta _trash_purge_one ni los dos ayudantes de la papelera. */
  cerrarPurgaDirectaProbe: CerrarPurgaDirectaProbeSnapshot
  /** 20261009120000: trg_profiles_revalidate sólo salta con las columnas que leen web.asesores y web.guias. */
  webRevalidateProfilesProbe: WebRevalidateProfilesProbeSnapshot
  /** B6: documentos de repuestos — tabla, borrado suave, refcount y evaluador. */
  partItemDocumentsProbe: PartItemDocumentsProbeSnapshot
  /** B6: políticas de storage.objects de vehicle-files por prefijo. */
  partStorageProbe: PartStorageProbeSnapshot
  /** C5: políticas de storage.objects de vehicle-files con los tres prefijos (logística, parts/, china/). */
  chinaStorageProbe: ChinaStorageProbeSnapshot
  /** C5: documentos de la unidad China — tabla, borrado suave, refcount, catálogo propio y evaluador. */
  chinaDocumentsProbe: ChinaDocumentsProbeSnapshot
  /** B7: costos de repuestos — sin parts.cost.read nada devuelve un costo, margen por moneda. */
  partCostProbe: PartCostProbeSnapshot
  /** B8: el stock y los contenedores de repuestos — pasar a stock, las dos salidas, el margen antes y después. */
  partStockProbe: PartStockProbeSnapshot
  /** B9: la configuración del cotizador de repuestos — tramos, cajas, factor, quién escribe. */
  partQuoteConfigProbe: PartQuoteConfigProbeSnapshot
  /** La vitrina de un vehículo: quién publica, qué columnas, papelera, bloqueo y precio derivado. */
  vehicleShowcaseProbe: VehicleShowcaseProbeSnapshot
  /** La clave de origen de los vehículos USA: la función contra la tabla de casos, el trigger, el índice parcial no único y los permisos. */
  sourceKeyProbe: SourceKeyProbeSnapshot
  /** El precio público por lotes: el lote entra entero, la papelera no cuenta, una fila inválida lo rechaza sin escribir, índices de la página por id. */
  publicPriceBatchProbe: PublicPriceBatchProbeSnapshot
  /** Las opciones del filtro de /vehiculos: valores distintos de los vivos por saltos de índice, papelera fuera, permisos. */
  vehicleFilterFacetsProbe: VehicleFilterFacetsProbeSnapshot
  vehicleTrashLookupProbe: VehicleTrashLookupProbeSnapshot
  /** R2: la clave de mover en cualquier fase — quién la trae, qué salta (listas) y qué no (grafo, requisitos). */
  vehicleTransitionAnyProbe: VehicleTransitionAnyProbeSnapshot
  /** E1: las esperas entre flujos — lectores que las ignoran, formas que se rechazan, RPC de alta, auditoría y borrado de una fase esperada. */
  flowWaitsProbe: FlowWaitsProbeSnapshot
  /** E2: las esperas se evalúan — «llegó», los dos cambios de fase, la cadena, la bandeja y los lectores con números. */
  flowWaitsEvaluationProbe: FlowWaitsEvaluationProbeSnapshot
  partQuotesProbe: PartQuotesProbeSnapshot
  /** F1: las reglas de un flujo — soporte, valores por defecto, umbral de demora, cron, set_flow_rule y el trigger. */
  flowRulesProbe: FlowRulesProbeSnapshot
  /** T1: la oferta de transporte de un flujo — lo que ofrecen los selectores, compartida, un solo nivel, puerta de escritura y ACL. */
  flowTransportProbe: FlowTransportProbeSnapshot
  /** T2: un repuesto que viaja con su vehículo — transporte efectivo, evaluador, contenedores, separar, cambiar de proyecto, papelera y ACL. */
  partItemTransportProbe: PartItemTransportProbeSnapshot
  /** La pareja 20/40 de Compra dealer USA: chequeo al commit, RPC con PT409, borrar/invalidar las dos, y los otros orígenes sin cambios. */
  dealerPairProbe: DealerPairProbeSnapshot
  /** El catálogo de vehículos de Compra dealer USA (D1): RLS por rol, storage, fecha del precio, tope de fotos, pareja con ficha, RPC con cursor y refcount. */
  dealerCatalogProbe: DealerCatalogProbeSnapshot
  /** El bloqueo en el catálogo China y Oficina: un admin o dueño bloqueado no escribe tablas ni buckets; lecturas y vitrina sin cambios. */
  catalogBlockedProbe: CatalogBlockedProbeSnapshot
  /** El bloqueo en toda la API: todas las tablas de public, los nueve buckets y diez RPC, por actor. */
  bloqueoApiProbe: BloqueoApiProbeSnapshot
  /** Bloquear cierra las sesiones, y el bloqueo no falla si el cierre falla (sin permiso sobre `auth.sessions`, otro error). */
  bloqueoSesionesProbe: BloqueoSesionesProbeSnapshot
  /** Alta sólo por invitación: el rol sale de la invitación, el dominio de roles, la segunda pared de auth.users y aceptar. */
  invitacionesProbe: InvitacionesProbeSnapshot
  /** B11: el aviso «repuestos en curso» en la papelera — la vista previa, el asesor, el lote y lo que no cambió. */
  trashPartsProbe: TrashPartsProbeSnapshot
  /** §4.2: columnas de `public` que guardan un path o una URL de storage. */
  storageColumns: string[]
  /** Por bucket de `MANIFEST_STORAGE_BUCKETS`, sus formatos/tope admitidos. */
  storageBuckets: Record<string, SqlStorageBucketSnapshot>
}

const REGEN = 'Regenerá el snapshot con `pnpm gen:sql-snapshot`.'

/**
 * Huella de las migraciones del disco. Entra el nombre además del contenido:
 * renombrar un archivo cambia el orden de aplicación, así que cambia el
 * resultado aunque los bytes sean los mismos.
 */
export function migrationsDigest(): string {
  const hash = crypto.createHash('sha256')
  for (const file of migrationFiles()) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file))
    hash.update(file)
    hash.update('\0')
    hash.update(sql)
    hash.update('\0')
  }
  return `sha256:${hash.digest('hex')}`
}

/** Lo que aplica la CLI: `supabase/migrations/*.sql`, en orden. */
export function migrationFiles(): string[] {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort()
}

/**
 * La historia de las migraciones como si no se hubiera aplastado: las de
 * `HISTORY_DIR` y, después, las de `supabase/migrations` posteriores al
 * aplastado. Los `SQUASH_FILES` no entran: son esa misma historia reescrita, y
 * contarlos haría que cada función pareciera redefinida otra vez. Es lo que
 * leen los tests que buscan «quién define esto y nadie lo toca después».
 */
export function historyFiles(): string[] {
  const squashed = new Set<string>(SQUASH_FILES)
  const archived = fs
    .readdirSync(HISTORY_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort()
  return [...archived, ...migrationFiles().filter((f) => !squashed.has(f))]
}

/** El texto de una migración de `historyFiles()`, esté archivada o vigente. */
export function readMigration(file: string): string {
  const archived = path.join(HISTORY_DIR, file)
  return fs.readFileSync(
    fs.existsSync(archived) ? archived : path.join(MIGRATIONS_DIR, file),
    'utf8',
  )
}

let cached: SchemaSnapshot | null = null

export function loadSnapshot(): SchemaSnapshot {
  if (cached == null) {
    if (!fs.existsSync(SNAPSHOT_PATH)) {
      throw new Error(
        `No existe ${SNAPSHOT_PATH}. Es el catálogo congelado que leen los tests de sql-parity. ${REGEN}`,
      )
    }
    cached = JSON.parse(
      fs.readFileSync(SNAPSHOT_PATH, 'utf8'),
    ) as SchemaSnapshot
  }
  return cached
}

/**
 * `null` si el snapshot está al día con las migraciones del disco; si no, el
 * texto del problema. Lo consume `snapshot-freshness.test.ts`, que falla — no
 * skipea — cuando esto devuelve algo.
 */
export function snapshotFreshnessProblem(): string | null {
  const snapshot = loadSnapshot()
  const actual = migrationsDigest()
  if (snapshot.migrationsDigest === actual) {
    return null
  }
  const before = new Set(snapshot.migrationFiles)
  const now = migrationFiles()
  const added = now.filter((f) => !before.has(f))
  const removed = snapshot.migrationFiles.filter((f) => !now.includes(f))
  const detail = [
    added.length > 0 ? `archivos nuevos: ${added.join(', ')}` : null,
    removed.length > 0
      ? `archivos que ya no están: ${removed.join(', ')}`
      : null,
    added.length === 0 && removed.length === 0
      ? 'los mismos archivos, con otro contenido'
      : null,
  ]
    .filter((x) => x != null)
    .join('; ')
  return `El snapshot del catálogo quedó atrás respecto de supabase/migrations (${detail}). Mientras no coincidan, los tests de sql-parity verifican un schema viejo. ${REGEN}`
}

function missing(kind: string, name: string): Error {
  return new Error(
    `No hay ${kind} "${name}" en el snapshot del catálogo. ¿Se renombró, se borró, o falta en test/sql-parity/manifest.ts? ${REGEN}`,
  )
}

export function sqlFunction(name: string): SqlFunctionSnapshot {
  const fn = loadSnapshot().functions[name]
  if (fn == null) {
    throw missing('la función public.', name)
  }
  return fn
}

export function sqlPolicy(name: string): SqlPolicySnapshot {
  const policy = loadSnapshot().policies[name]
  if (policy == null) {
    throw missing('la policy', name)
  }
  return policy
}

/**
 * Las dos mitades de una policy en un solo texto, que es lo que buscan los
 * asserts heredados del lector viejo (ahí la unidad era la sentencia
 * `CREATE POLICY` entera). Un predicado que aparece en las dos mitades aparece
 * dos veces acá, y eso es deliberado: es cómo `task-permissions` comprueba que
 * el `WITH CHECK` no se salteó ninguna rama.
 */
export function policyText(name: string): string {
  const policy = sqlPolicy(name)
  return [policy.using, policy.withCheck].filter((x) => x != null).join('\n')
}

/** Columnas con `GRANT UPDATE` a `authenticated`, ordenadas. */
export function columnUpdateGrants(table: string): string[] {
  const cols = loadSnapshot().columnUpdateGrants[table]
  if (cols == null) {
    throw missing('un GRANT UPDATE por columna sobre public.', table)
  }
  return cols
}

/** Columnas con `GRANT INSERT` a `authenticated`, ordenadas. */
export function columnInsertGrants(table: string): string[] {
  const cols = loadSnapshot().columnInsertGrants[table]
  if (cols == null) {
    throw missing('un GRANT INSERT por columna sobre public.', table)
  }
  return cols
}

export function sqlTrigger(name: string): SqlTriggerSnapshot {
  const trigger = loadSnapshot().triggers[name]
  if (trigger == null) {
    throw missing('el trigger', name)
  }
  return trigger
}

export function sqlCheckConstraint(name: string): SqlCheckConstraintSnapshot {
  const check = loadSnapshot().checkConstraints[name]
  if (check == null) {
    throw missing('el CHECK constraint', name)
  }
  return check
}

/** Funciones de `public` cuyo cuerpo menciona la sonda, ordenadas. */
export function functionsMentioning(probe: string): string[] {
  const fns = loadSnapshot().probes[probe]
  if (fns == null) {
    throw missing('la sonda', probe)
  }
  return fns
}

/** Columnas de tabla base que lee el cuerpo de `web.<viewName>`, ordenadas. */
export function viewColumnUsage(viewName: string): SqlViewColumnUsage[] {
  const cols = loadSnapshot().viewColumnUsage[viewName]
  if (cols == null) {
    throw missing('la vista web.', viewName)
  }
  return cols
}

/** Todas las políticas de una tabla de `MANIFEST_TABLE_POLICIES`. */
export function tablePolicies(table: string): SqlTablePolicy[] {
  const pols = loadSnapshot().tablePolicies[table]
  if (pols == null) {
    throw missing('las políticas de la tabla public.', table)
  }
  return pols
}

/**
 * Las políticas de una tabla SIN su candado del bloqueo (`"<tabla>: no bloqueado…"`, RESTRICTIVE; 20261105140000).
 * Los tests que fijan el conjunto exacto de políticas de negocio de una tabla leen por acá: el candado es de toda la API, no
 * de esa tabla, y lo vigila `bloqueo-api.sql-parity.test.ts` (una puerta abierta, un candado). `isBlockLock` pide el nombre
 * exacto Y que sea RESTRICTIVE, así que no esconde ninguna otra política.
 */
export function tablePoliciesWithoutLock(table: string): SqlTablePolicy[] {
  return withoutBlockLock(tablePolicies(table))
}

/** Red 2: las funciones de `public`/`web` que nombran una tabla de la papelera. */
export function trashReaders(): Record<string, TrashReaderSnapshot> {
  return loadSnapshot().trashReaders
}

/** B7: las funciones, vistas y políticas ajenas que nombran las tablas de costos. */
export function costReaders(): CostReadersSnapshot {
  return loadSnapshot().costReaders
}

/** Red 1: el resultado de la sonda de la papelera. */
export function trashProbe(): TrashProbeSnapshot {
  return loadSnapshot().trashProbe
}

/** Red 3: toda FK de `public` hacia una raíz de la papelera. */
export function trashForeignKeys(): Record<string, TrashForeignKeySnapshot> {
  return loadSnapshot().trashForeignKeys
}

/** Los hijos de la papelera: el resultado de su sonda. */
export function trashChildrenProbe(): TrashChildrenProbeSnapshot {
  return loadSnapshot().trashChildrenProbe
}

/** La purga (etapa 7): el resultado de su sonda de comportamiento. */
export function trashPurgeProbe(): TrashPurgeProbeSnapshot {
  return loadSnapshot().trashPurgeProbe
}

/** Candidatos de borrado por lotes (etapa 8): el resultado de su sonda. */
export function trashBulkCandidatesProbe(): TrashBulkCandidatesProbeSnapshot {
  return loadSnapshot().trashBulkCandidatesProbe
}

/** A7: la matriz (transición × actor) de `change_vehicle_state()`. */
export function stateTransitionMatrixProbe(): StateTransitionMatrixProbeSnapshot {
  return loadSnapshot().stateTransitionMatrixProbe
}

/** A7: los roles adicionales en el flujo de vehículos, por comportamiento. */
export function vehicleTransitionRolesProbe(): VehicleTransitionRolesProbeSnapshot {
  return loadSnapshot().vehicleTransitionRolesProbe
}

/** B2a: las RPC de configuración del flujo de repuestos, por comportamiento. */
export function partFlowConfigProbe(): PartFlowConfigProbeSnapshot {
  return loadSnapshot().partFlowConfigProbe
}

/** La sonda del flujo China (C1): los pares {repuestos, China} de cada RPC de configuración. */
export function chinaFlowConfigProbe(): ChinaFlowConfigProbeSnapshot {
  return loadSnapshot().chinaFlowConfigProbe
}

/** La sonda de las unidades China (C2). */
export function chinaUnitsProbe(): ChinaUnitsProbeSnapshot {
  return loadSnapshot().chinaUnitsProbe
}

/** La sonda de las pantallas de China (C3). */
export function chinaScreensProbe(): ChinaScreensProbeSnapshot {
  return loadSnapshot().chinaScreensProbe
}

/** La sonda de los contenedores de China (C4). */
export function chinaContainersProbe(): ChinaContainersProbeSnapshot {
  return loadSnapshot().chinaContainersProbe
}

/** La sonda de China y Repuestos (C6). */
export function chinaPartsProbe(): ChinaPartsProbeSnapshot {
  return loadSnapshot().chinaPartsProbe
}

/** La sonda de «fuera de regla» (H3). */
export function phaseOutOfRuleProbe(): PhaseOutOfRuleProbeSnapshot {
  return loadSnapshot().phaseOutOfRuleProbe
}

/** La sonda de una espera que se apaga desde el otro flujo (H10). */
export function partsWaitLiftProbe(): PartsWaitLiftProbeSnapshot {
  return loadSnapshot().partsWaitLiftProbe
}

/** La sonda de la demora en China (D1). */
export function chinaStaleProbe(): ChinaStaleProbeSnapshot {
  return loadSnapshot().chinaStaleProbe
}

/** La sonda del aviso de plazo de tributos (revocación de la política del 2026-09-23). */
export function customsTaxNoticeProbe(): CustomsTaxNoticeProbeSnapshot {
  return loadSnapshot().customsTaxNoticeProbe
}

export function portalEmbarqueProbe(): PortalEmbarqueProbeSnapshot {
  return loadSnapshot().portalEmbarqueProbe
}

/** B3a: proyectos, ítems, historial y notas de repuestos, por comportamiento. */
export function partProjectsProbe(): PartProjectsProbeSnapshot {
  return loadSnapshot().partProjectsProbe
}

/** B3b: el cambio de fase de un repuesto (ítem y lote), por comportamiento. */
export function partItemStateProbe(): PartItemStateProbeSnapshot {
  return loadSnapshot().partItemStateProbe
}

/** B4a: el vínculo proyecto de repuestos → lead, por comportamiento. */
export function partLeadLinkProbe(): PartLeadLinkProbeSnapshot {
  return loadSnapshot().partLeadLinkProbe
}

/** B5: la llegada del vehículo, por comportamiento. */
export function partVehicleArrivalProbe(): PartVehicleArrivalProbeSnapshot {
  return loadSnapshot().partVehicleArrivalProbe
}

/** B6: documentos de repuestos, por comportamiento. */
export function partItemDocumentsProbe(): PartItemDocumentsProbeSnapshot {
  return loadSnapshot().partItemDocumentsProbe
}

/** B7: los costos de repuestos (compras, pagos, margen), por comportamiento. */
export function partCostProbe(): PartCostProbeSnapshot {
  return loadSnapshot().partCostProbe
}

/** B8: el stock, las dos salidas, los contenedores y el borrado de un proveedor, por comportamiento. */
export function partStockProbe(): PartStockProbeSnapshot {
  return loadSnapshot().partStockProbe
}

/** B6: las políticas de storage del bucket vehicle-files por prefijo, por comportamiento. */
export function partQuoteConfigProbe(): PartQuoteConfigProbeSnapshot {
  return loadSnapshot().partQuoteConfigProbe
}

/** F1: las reglas de un flujo, por comportamiento. */
export function flowRulesProbe(): FlowRulesProbeSnapshot {
  return loadSnapshot().flowRulesProbe
}

/** T2: viajar juntos, por comportamiento. */
export function partItemTransportProbe(): PartItemTransportProbeSnapshot {
  return loadSnapshot().partItemTransportProbe
}

/** La pareja 20/40 de Compra dealer USA, por comportamiento. */
export function dealerPairProbe(): DealerPairProbeSnapshot {
  return loadSnapshot().dealerPairProbe
}

/** El catálogo de vehículos de Compra dealer USA, por comportamiento. */
export function dealerCatalogProbe(): DealerCatalogProbeSnapshot {
  return loadSnapshot().dealerCatalogProbe
}

/** El bloqueo en el catálogo China y Oficina, por comportamiento. */
export function catalogBlockedProbe(): CatalogBlockedProbeSnapshot {
  return loadSnapshot().catalogBlockedProbe
}

/** El bloqueo en toda la API (tablas, buckets, RPC), por comportamiento. */
export function bloqueoApiProbe(): BloqueoApiProbeSnapshot {
  return loadSnapshot().bloqueoApiProbe
}

/** El cierre de sesiones de `set_user_blocked`, con y sin permiso sobre `auth.sessions`. */
export function bloqueoSesionesProbe(): BloqueoSesionesProbeSnapshot {
  return loadSnapshot().bloqueoSesionesProbe
}

/** El alta sólo por invitación, medida por comportamiento (invitar, aceptar, revocar y la segunda pared de auth.users). */
export function invitacionesProbe(): InvitacionesProbeSnapshot {
  return loadSnapshot().invitacionesProbe
}

/** T1: la oferta de transporte de un flujo, por comportamiento. */
export function flowTransportProbe(): FlowTransportProbeSnapshot {
  return loadSnapshot().flowTransportProbe
}

export function vehicleShowcaseProbe(): VehicleShowcaseProbeSnapshot {
  return loadSnapshot().vehicleShowcaseProbe
}

/** La clave de origen (`vehicles.source_key`), por comportamiento. */
export function sourceKeyProbe(): SourceKeyProbeSnapshot {
  return loadSnapshot().sourceKeyProbe
}

export function publicPriceBatchProbe(): PublicPriceBatchProbeSnapshot {
  return loadSnapshot().publicPriceBatchProbe
}

export function vehicleFilterFacetsProbe(): VehicleFilterFacetsProbeSnapshot {
  return loadSnapshot().vehicleFilterFacetsProbe
}

export function vehicleTrashLookupProbe(): VehicleTrashLookupProbeSnapshot {
  return loadSnapshot().vehicleTrashLookupProbe
}

/** R2: `logistics.state.transition.any` en `change_vehicle_state`, por comportamiento. */
export function vehicleTransitionAnyProbe(): VehicleTransitionAnyProbeSnapshot {
  return loadSnapshot().vehicleTransitionAnyProbe
}

/** E1: las esperas entre flujos (`kind = 'wait'`), por comportamiento. */
export function flowWaitsProbe(): FlowWaitsProbeSnapshot {
  return loadSnapshot().flowWaitsProbe
}

/** E2: la evaluación de las esperas (`kind = 'wait'`) y la regla común de «llegó», por comportamiento. */
export function flowWaitsEvaluationProbe(): FlowWaitsEvaluationProbeSnapshot {
  return loadSnapshot().flowWaitsEvaluationProbe
}

/** B11: los repuestos en curso en la papelera (vista previa, asesor, lote, candidatos), por comportamiento. */
export function trashPartsProbe(): TrashPartsProbeSnapshot {
  return loadSnapshot().trashPartsProbe
}

export function partQuotesProbe(): PartQuotesProbeSnapshot {
  return loadSnapshot().partQuotesProbe
}

export function partStorageProbe(): PartStorageProbeSnapshot {
  return loadSnapshot().partStorageProbe
}

/** C5: las políticas de storage del bucket vehicle-files con los tres prefijos, por comportamiento. */
export function chinaStorageProbe(): ChinaStorageProbeSnapshot {
  return loadSnapshot().chinaStorageProbe
}

/** C5: los documentos de la unidad China, por comportamiento. */
export function chinaDocumentsProbe(): ChinaDocumentsProbeSnapshot {
  return loadSnapshot().chinaDocumentsProbe
}

/** B4b: borrar un repuesto y la autoría de las notas, por comportamiento. */
export function partItemCrudProbe(): PartItemCrudProbeSnapshot {
  return loadSnapshot().partItemCrudProbe
}

/** S1: el bloc de notas de un vehículo USA, por comportamiento. */
export function vehicleNotesProbe(): VehicleNotesProbeSnapshot {
  return loadSnapshot().vehicleNotesProbe
}

export function llegadasRealesProbe(): LlegadasRealesProbeSnapshot {
  return loadSnapshot().llegadasRealesProbe
}

/** Paso 2 de chapería/llegadas/vencimientos: la chapería, por comportamiento. */
export function chaperiaProbe(): ChaperiaProbeSnapshot {
  return loadSnapshot().chaperiaProbe
}

/** Paso 3a de chapería/llegadas/vencimientos: el umbral por requisito, por comportamiento. */
export function umbralPorRequisitoProbe(): UmbralPorRequisitoProbeSnapshot {
  return loadSnapshot().umbralPorRequisitoProbe
}

/** Paso 3b de chapería/llegadas/vencimientos: la chapería como requisito, por comportamiento. */
export function chaperiaRequisitoProbe(): ChaperiaRequisitoProbeSnapshot {
  return loadSnapshot().chaperiaRequisitoProbe
}

/** Paso 4 de chapería/llegadas/vencimientos: un documento vencido no cuenta, por comportamiento. */
export function documentosVencidosProbe(): DocumentosVencidosProbeSnapshot {
  return loadSnapshot().documentosVencidosProbe
}

/** Paso 5 de chapería/llegadas/vencimientos: qué vence, avisos y pedir la renovación, por comportamiento. */
export function documentosRenovacionProbe(): DocumentosRenovacionProbeSnapshot {
  return loadSnapshot().documentosRenovacionProbe
}

/** 20261008170000: el aviso «Fuera de regla» distingue el vencido del faltante, por comportamiento. */
export function fueraDeReglaVencidosProbe(): FueraDeReglaVencidosProbeSnapshot {
  return loadSnapshot().fueraDeReglaVencidosProbe
}

/** 20261008180000: el admin registra y edita pagos de vehículo; eliminar, sólo el owner. */
export function pagosAdminProbe(): PagosAdminProbeSnapshot {
  return loadSnapshot().pagosAdminProbe
}

export function pagosConfirmacionProbe(): PagosConfirmacionProbeSnapshot {
  return loadSnapshot().pagosConfirmacionProbe
}

/** 20261008200000: el aviso de vencimiento no se dispara si un aprobado sin fecha cubre el tipo. */
export function avisoVencimientosSinFechaProbe(): AvisoSinFechaProbeSnapshot {
  return loadSnapshot().avisoVencimientosSinFechaProbe
}

/** 20261008210000: la auditoría de la purga cuenta las notas y la chapería de cada vehículo USA. */
export function papeleraAuditoriaNotasProbe(): PapeleraAuditoriaNotasProbeSnapshot {
  return loadSnapshot().papeleraAuditoriaNotasProbe
}

/** 20261008220000: authenticated ya no ejecuta _trash_purge_one ni los dos ayudantes de la papelera. */
export function cerrarPurgaDirectaProbe(): CerrarPurgaDirectaProbeSnapshot {
  return loadSnapshot().cerrarPurgaDirectaProbe
}

/** 20261009120000: trg_profiles_revalidate sólo salta con las columnas que leen web.asesores y web.guias. */
export function webRevalidateProfilesProbe(): WebRevalidateProfilesProbeSnapshot {
  return loadSnapshot().webRevalidateProfilesProbe
}

/**
 * §4.2: toda columna de `public` que guarda un path o una URL de storage,
 * enumerada del catálogo (`tabla.columna`). Es la población que
 * `STORAGE_REFERENCE_COLUMNS` tiene que clasificar: una columna nueva sin
 * decidir es rojo, no un objeto huérfano en seis meses.
 */
export function storageColumns(): string[] {
  return loadSnapshot().storageColumns
}

/**
 * `allowed_mime_types`/`file_size_limit` de un bucket de
 * `MANIFEST_STORAGE_BUCKETS`, del catálogo de `storage.buckets` — nunca del
 * array literal de la migración que lo crea (mismo motivo que el resto de
 * este archivo: el catálogo no se desincroniza con cómo quedó escrito el SQL).
 */
export function sqlStorageBucket(id: string): SqlStorageBucketSnapshot {
  const bucket = loadSnapshot().storageBuckets[id]
  if (bucket == null) {
    throw missing('el bucket storage.', id)
  }
  return bucket
}
