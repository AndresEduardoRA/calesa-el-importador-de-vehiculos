import { execFileSync, spawn } from 'node:child_process'
import { CONTENEDOR_DB } from './stack'

/**
 * Fixtures de A6 por `psql` dentro del contenedor de la base local — mismo
 * patrón que `test/sql-parity/build-snapshot.ts` (no hay `psql` en el PATH
 * de esta máquina, pero sí en el contenedor que levanta `supabase start`) y
 * mismo espíritu que `../elimportador-web/e2e/portal-db.ts`: armar datos que
 * la propia app no puede crear por UI (acá: una fase y un vehículo de
 * prueba, aislados de la cadena real).
 *
 * Nunca contra algo que no sea el stack local — mismo criterio que
 * `scripts/rbac-smoke.sh`/`auth.setup.ts`.
 */
const CONTAINER = CONTENEDOR_DB

function psql(sql: string): string {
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
    { input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
  ).trim()
}

// ── La configuración sembrada ─────────────────────────────────────────────────
//
// El seed trae la configuración de producción (fases, catálogos, contactos, ajustes…) y
// ningún dato operativo. Un spec que necesita partir de «sin configuración», o que limpia
// con un `delete from <tabla de config>` entero, no puede dejar la base peor de como la
// encontró: el que sigue la espera sembrada. Por eso, al arrancar la corrida (`auth.setup.ts`)
// se guarda una copia de esas tablas en el schema `e2e_stash`, y un fixture que las vacía
// las devuelve con `restoreSeedConfig` / `restoreSeedColumn` al terminar.
//
// La copia se toma UNA vez por base: `create table if not exists`. Vive hasta el próximo
// `supabase db reset` (que borra el schema entero), así que la suite asume una base recién
// reseteada, igual que el resto del repo.

/** Las tablas de configuración del seed, padres primero. */
export const SEED_CONFIG_TABLES = [
  'roles',
  'role_permissions',
  'app_settings',
  'quote_formula_versions',
  'quote_card_template_versions',
  'web_settings',
  'web_article_categories',
  'web_faqs',
  'document_types',
  'expense_categories',
  'lead_origins',
  'ports',
  'contact_categories',
  'contact_companies',
  'contact_company_categories',
  'contact_people',
  'contact_person_categories',
  'tax_vehicle_types',
  'tax_ice_brackets',
  'transport_routes',
  'transport_rates',
  'catalog_categories',
  'help_links',
  'quote_depreciation_factors',
  'china_commission_rates',
  'vehicle_states',
  'vehicle_state_transitions',
  'vehicle_state_requirements',
  'vehicle_state_allowed_roles',
  'vehicle_state_transition_allowed_roles',
  'part_states',
  'part_state_transitions',
  'part_state_requirements',
  'part_state_allowed_roles',
  'part_types',
  'part_box_sizes',
  'part_type_box_rates',
  'part_conditions',
  'part_document_types',
  'part_origin_countries',
  'part_transport_modes',
  'part_logistics_brackets',
  'part_quote_settings',
  'china_document_types',
  'china_unit_states',
  'china_unit_state_transitions',
  'china_unit_state_requirements',
  'china_unit_state_allowed_roles',
  'flow_settings',
  'flow_transport_carriers',
  'flow_transport_ports',
] as const

/** Guarda la copia de la configuración sembrada (si no hay una ya) y las dos funciones que la devuelven. */
export function stashSeedConfig(): void {
  psql(`
    create schema if not exists e2e_stash;
    ${SEED_CONFIG_TABLES.map(
      (t) => `create table if not exists e2e_stash.${t} as table public.${t};`,
    ).join('\n    ')}

    -- Vuelve a poner las filas de la copia que falten (las que un fixture borró). No toca
    -- las que existen ni borra las de más: eso lo limpia cada fixture por su prefijo.
    create or replace function e2e_stash.reinstate(p_table text) returns void
    language plpgsql as $f$
    declare cols text;
    begin
      select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into cols
        from pg_attribute a
       where a.attrelid = format('public.%I', p_table)::regclass
         and a.attnum > 0 and not a.attisdropped and a.attgenerated = '';
      execute format(
        'insert into public.%1$I (%2$s) overriding system value select %2$s from e2e_stash.%1$I on conflict do nothing',
        p_table, cols);
    end $f$;

    -- Devuelve una columna a su valor sembrado (por id) en las filas que la cambiaron.
    create or replace function e2e_stash.revert_column(p_table text, p_col text) returns void
    language plpgsql as $f$
    begin
      execute format(
        'update public.%1$I t set %2$I = s.%2$I from e2e_stash.%1$I s where s.id = t.id and t.%2$I is distinct from s.%2$I',
        p_table, p_col);
    end $f$;
  `)
}

/**
 * Vacía esas tablas de configuración (`tables`, padres primero: se borran al revés) para que un
 * spec parta de «sin configuración». Siempre se devuelven con `restoreSeedConfig`.
 */
export function setAsideSeedConfig(tables: readonly string[]): void {
  psql(
    [...tables]
      .reverse()
      .map((t) => `delete from public.${t};`)
      .join('\n'),
  )
}

/** Devuelve las filas sembradas que falten en esas tablas (`tables`, padres primero). */
export function restoreSeedConfig(tables: readonly string[]): void {
  psql(tables.map((t) => `select e2e_stash.reinstate('${t}');`).join('\n'))
}

/** Devuelve una columna (de una tabla con `id`) a su valor sembrado. */
export function restoreSeedColumn(table: string, column: string): void {
  psql(`select e2e_stash.revert_column('${table}', '${column}');`)
}

/**
 * El seed trae la fase inicial de repuestos de producción; un fixture que crea la suya necesita
 * que haya UNA sola (aceptar una cotización y cargar un repuesto piden una). Desmarca las
 * ajenas; `cleanupPartInitialStates` las devuelve.
 */
function demoteSeedInitialPartStates(ownPrefix: string): void {
  psql(
    `update part_states set is_initial = false where is_initial and name not like '${ownPrefix}%'`,
  )
}

function restoreSeedInitialPartStates(): void {
  restoreSeedColumn('part_states', 'is_initial')
}

/** El flujo de repuestos entero (fases, transiciones, requisitos, permisos por rol), padres primero. */
const PART_FLOW_TABLES = [
  'part_states',
  'part_state_transitions',
  'part_state_requirements',
  'part_state_allowed_roles',
] as const

/**
 * Aparta el flujo de repuestos sembrado para un spec que lo arma desde cero. Los requisitos de
 * ESPERA de USA apuntan a fases de repuestos (`wait_part_state_id`), así que van con él.
 */
export function setAsidePartFlow(): void {
  setAsideUsaWaitsOnParts()
  setAsideSeedConfig(PART_FLOW_TABLES)
}

/**
 * Las esperas de fases de USA hacia fases de Repuestos que trae el seed (una en producción):
 * un spec que cuenta «quién espera a este flujo» las aparta y las devuelve al terminar.
 */
export function setAsideUsaWaitsOnParts(): void {
  psql(
    `delete from vehicle_state_requirements where wait_part_state_id is not null;`,
  )
}

export function restoreUsaWaitsOnParts(): void {
  restoreSeedConfig(['vehicle_state_requirements'])
}

/**
 * La oferta de transporte que trae el seed (puertos de origen y destino y navieras) limita lo que
 * ofrecen los selectores de «Editar transporte»; los specs que eligen un puerto cualquiera la
 * apartan y `restoreTransportOffer` la devuelve.
 */
export function setAsideTransportOffer(): void {
  setAsideSeedConfig(['flow_transport_ports', 'flow_transport_carriers'])
}

export function restoreTransportOffer(): void {
  restoreSeedConfig(['flow_transport_ports', 'flow_transport_carriers'])
}

/** Devuelve el flujo de repuestos sembrado (y las esperas de USA que lo citan). Antes, el spec limpia lo suyo. */
export function restorePartFlow(): void {
  restoreSeedConfig([...PART_FLOW_TABLES, 'vehicle_state_requirements'])
}

/** Los cinco catálogos de la sección Repuestos (y las cajas por tipo, que cuelgan del tipo), padres primero. */
const PARTS_CATALOG_TABLES = [
  'part_types',
  'part_type_box_rates',
  'part_conditions',
  'part_transport_modes',
  'part_origin_countries',
  'part_document_types',
] as const

/** Aparta los cinco catálogos sembrados para un spec que parte de «sin catálogos». */
export function setAsidePartsCatalogs(): void {
  setAsideSeedConfig(PARTS_CATALOG_TABLES)
}

export function restorePartsCatalogs(): void {
  restoreSeedConfig(PARTS_CATALOG_TABLES)
}

/** La configuración del cotizador de repuestos, padres primero. */
const PART_QUOTE_CONFIG_TABLES = [
  'part_types',
  'part_box_sizes',
  'part_quote_settings',
  'part_logistics_brackets',
  'part_type_box_rates',
] as const

/** Un tipo de documento propio de la prueba (el seed trae los de producción, que no incluyen todos los que un spec nombra). */
export function createDocumentTypeNamed(name: string): void {
  psql(
    `insert into document_types (name) select '${name}' where not exists (select 1 from document_types where name = '${name}')`,
  )
}

export function deleteDocumentTypeNamed(name: string): void {
  psql(`delete from document_types where name = '${name}'`)
}

export interface TestPhaseFixture {
  phaseId: string
  phaseName: string
  vehicleId: string
  fromStateId: string
}

/**
 * Una fase de prueba, aislada de la cadena real (sólo una transición de
 * entrada, desde la fase inicial de verdad) + un vehículo de prueba parado
 * en esa fase inicial — nunca se toca un vehículo ni una fase del seed.
 *
 * `phaseName` lleva el timestamp para que dos corridas sin cleanup (un run
 * anterior que falló a mitad de camino) no choquen contra el UNIQUE de
 * `vehicle_states.name`.
 */
export function createTestPhaseFixture(): TestPhaseFixture {
  const phaseName = `E2E A6 ${Date.now()}`
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const fromStateId = psql(
    `select id from vehicle_states where is_initial limit 1`,
  )
  const fromSortOrder = Number(
    psql(`select sort_order from vehicle_states where id = '${fromStateId}'`),
  )

  const phaseId = psql(`
    insert into vehicle_states
      (name, sort_order, is_active, is_final, is_logistics_phase, allowed_roles, created_by)
    values
      ('${phaseName}', ${fromSortOrder + 1}, true, false, true, array['owner','admin']::user_role[], '${ownerId}')
    returning id
  `)

  psql(`
    insert into vehicle_state_transitions (from_state_id, to_state_id, created_by)
    values ('${fromStateId}', '${phaseId}', '${ownerId}')
  `)

  const vehicleId = psql(`
    insert into vehicles (lot, name, current_state_id, created_by)
    values ('E2E-A6-${Date.now()}', 'Vehículo de prueba A6', '${fromStateId}', '${ownerId}')
    returning id
  `)

  return { phaseId, phaseName, vehicleId, fromStateId }
}

/**
 * Borra lo creado, en el orden que las FK exigen: primero el vehículo (sus
 * hijos —documentos, transporte, historial— cascadean con él), después la
 * fase (sus requisitos y su transición cascadean con ella). `vehicles_
 * current_state_fk` no es CASCADE, así que el vehículo tiene que irse
 * primero o el DELETE de la fase falla.
 *
 * Deja huérfanos los objetos de Storage que el test haya subido —no hay
 * refcount para un hard delete por SQL (CLAUDE.md: la purga normal va por
 * la cola de GC, no por aquí). Aceptable: es el bucket local de este dev,
 * no producción.
 */
export function cleanupTestPhaseFixture(fixture: TestPhaseFixture): void {
  psql(`delete from vehicles where id = '${fixture.vehicleId}'`)
  psql(`delete from vehicle_states where id = '${fixture.phaseId}'`)
}

// ── Documentos vencidos (paso 4 de chapería, llegadas y vencimientos) ─────────

export interface DocumentoVencidoFixture extends TestPhaseFixture {
  /** Un tipo propio de la prueba, que la fase de prueba pide: un archivo, bloqueante. */
  documentTypeName: string
}

/**
 * La fase de prueba de siempre (`createTestPhaseFixture`) pidiendo un tipo de documento propio
 * («E2E Seguro …»), de un archivo (mín. 1, máx. 1) y bloqueante. El requisito va por SQL: el spec
 * prueba el vencimiento, no el alta de requisitos (eso lo hace `flujos-requisitos.spec.ts`).
 */
export function createDocumentoVencidoFixture(): DocumentoVencidoFixture {
  const base = createTestPhaseFixture()
  const documentTypeName = `E2E Seguro ${Date.now()}`
  createDocumentTypeNamed(documentTypeName)
  psql(`
    insert into vehicle_state_requirements
      (state_id, kind, document_type_id, is_blocking, min_files, max_files, created_by)
    select '${base.phaseId}', 'document', t.id, true, 1, 1, p.id
      from document_types t, profiles p
     where t.name = '${documentTypeName}' and p.email = 'owner@importadora.bo'
  `)
  return { ...base, documentTypeName }
}

/** El vehículo primero (sus documentos caen con él), la fase, y recién después el tipo. */
export function cleanupDocumentoVencidoFixture(
  fixture: DocumentoVencidoFixture,
): void {
  cleanupTestPhaseFixture(fixture)
  deleteDocumentTypeNamed(fixture.documentTypeName)
}

/** Los documentos vivos de un tipo de un vehículo, con su estado y su vencimiento, del más viejo al más nuevo. */
export function vehicleDocumentExpiries(
  vehicleId: string,
  documentTypeName: string,
): { status: string; expiresOn: string | null }[] {
  const out = psql(`
    select coalesce(json_agg(json_build_object('status', d.status, 'expiresOn', d.expires_on)
                    order by d.created_at), '[]'::json)
      from vehicle_documents d
      join document_types t on t.id = d.document_type_id
     where d.vehicle_id = '${vehicleId}' and t.name = '${documentTypeName}'
       and d.deleted_at is null`)
  return JSON.parse(out) as { status: string; expiresOn: string | null }[]
}

/** La auditoría de los cambios de vencimiento de los documentos de un vehículo (antes → después). */
export function documentExpiryAudits(
  vehicleId: string,
): { before: string | null; after: string | null }[] {
  const out = psql(`
    select coalesce(json_agg(json_build_object('before', a.old_data ->> 'expires_on',
                                               'after', a.new_data ->> 'expires_on')
                    order by a.id), '[]'::json)
      from audit_logs a
     where a.action = 'vehicle_updated' and a.target_table = 'vehicle_documents'
       and a.new_data ->> 'vehicle_id' = '${vehicleId}'`)
  return JSON.parse(out) as { before: string | null; after: string | null }[]
}

/**
 * Pone al vehículo DIRECTO en la fase de prueba con un aprobado ya vencido del tipo que la fase
 * pide (como si hubiera entrado cuando estaba vigente y después pasara el tiempo) y otro del mismo
 * tipo, por revisar, que vence pronto. Es lo que el paso del tiempo deja en la base sin que nadie
 * escriba: sirve para ver la pantalla.
 */
export function placeVehicleWithExpiredDocument(
  fixture: DocumentoVencidoFixture,
  dates: { expired: string; soon: string },
): void {
  psql(`
    insert into vehicle_documents (vehicle_id, document_type_id, status, filename, mime_type, expires_on)
    select '${fixture.vehicleId}', t.id, x.status, x.filename, 'application/pdf', x.expires_on::date
      from document_types t,
           (values ('approved', 'poliza-2025.pdf', '${dates.expired}'),
                   ('uploaded', 'poliza-2026.pdf', '${dates.soon}')) x(status, filename, expires_on)
     where t.name = '${fixture.documentTypeName}';
    update vehicles set current_state_id = '${fixture.phaseId}' where id = '${fixture.vehicleId}';
  `)
}

/**
 * 20261008170000 (el aviso que distingue el vencido): el tipo de la fase de prueba pasa a vencer
 * («Renovar», sin vigencia sugerida) y el vehículo queda DIRECTO en la fase con un único aprobado, ya
 * vencido. Como `placeVehicleWithExpiredDocument`, es lo que el paso del tiempo deja en la base.
 */
export function placeVehicleWithOnlyExpiredDocument(
  fixture: DocumentoVencidoFixture,
  expired: string,
): void {
  psql(`
    update document_types set expiry_mode = 'renew' where name = '${fixture.documentTypeName}';
    insert into vehicle_documents (vehicle_id, document_type_id, status, filename, mime_type, expires_on)
    select '${fixture.vehicleId}', t.id, 'approved', 'poliza-vieja.pdf', 'application/pdf', '${expired}'::date
      from document_types t
     where t.name = '${fixture.documentTypeName}';
    update vehicles set current_state_id = '${fixture.phaseId}' where id = '${fixture.vehicleId}';
  `)
}

// ── Pedir la renovación (paso 5 de chapería, llegadas y vencimientos) ─────────

export interface RenovacionFixture {
  vehicleId: string
  vehicleName: string
  /** Un tipo propio de la prueba; nace sin vencer (lo marca el spec desde la pantalla). */
  documentTypeName: string
  /** Quien registró el vehículo: el destinatario por defecto de «Pedir renovación». */
  creatorEmail: string
  creatorName: string
}

/**
 * Un vehículo de prueba registrado por un asesor del seed (Diego, asesor3: lo ve por haberlo
 * registrado, sin claves de logística) en la fase inicial, y un tipo de documento propio que todavía
 * no vence. Ningún requisito lo pide: el spec prueba qué vence y el pedido, no la regla de la fase.
 */
export function createRenovacionFixture(): RenovacionFixture {
  const ts = Date.now()
  const documentTypeName = `E2E Póliza ${ts}`
  const vehicleName = `Vehículo E2E renovación ${ts}`
  createDocumentTypeNamed(documentTypeName)
  const vehicleId = psql(`
    insert into vehicles (lot, name, current_state_id, created_by)
    select 'E2E-REN-${ts}', '${vehicleName}',
           (select id from vehicle_states where is_initial limit 1), p.id
      from profiles p where p.email = 'asesor3@importadora.bo'
    returning id
  `)
  return {
    vehicleId,
    vehicleName,
    documentTypeName,
    creatorEmail: 'asesor3@importadora.bo',
    creatorName: 'Diego Vargas',
  }
}

/** Las notificaciones del vehículo, el vehículo (sus documentos y notas caen con él) y el tipo. */
export function cleanupRenovacionFixture(fixture: RenovacionFixture): void {
  psql(`delete from notifications where ref_id = '${fixture.vehicleId}'`)
  psql(`delete from vehicles where id = '${fixture.vehicleId}'`)
  deleteDocumentTypeNamed(fixture.documentTypeName)
}

/** Qué dice el catálogo de un tipo, y cuántas veces se auditó su configuración. */
export function documentTypeExpiryOf(name: string): {
  mode: string | null
  validityDays: number | null
  warnDays: number | null
  audits: number
} {
  const out = psql(`
    select json_build_object(
             'mode', t.expiry_mode,
             'validityDays', t.default_validity_days,
             'warnDays', t.expiry_warn_days,
             'audits', (select count(*) from audit_logs a
                         where a.target_id = t.id and a.action = 'document_type_updated'))
      from document_types t where t.name = '${name}'`)
  return JSON.parse(out) as {
    mode: string | null
    validityDays: number | null
    warnDays: number | null
    audits: number
  }
}

/** Los pedidos de renovación de un vehículo: las notificaciones (a quién) y las notas del bloc (de quién). */
export function renewalRequestsOf(vehicleId: string): {
  notifications: { to: string; title: string }[]
  notes: { author: string; body: string }[]
} {
  const out = psql(`
    select json_build_object(
      'notifications', coalesce((
        select json_agg(json_build_object('to', p.email, 'title', n.title) order by n.created_at)
          from notifications n join profiles p on p.id = n.recipient_id
         where n.ref_id = '${vehicleId}' and n.type = 'document_renewal_requested'), '[]'::json),
      'notes', coalesce((
        select json_agg(json_build_object('author', p.email, 'body', vn.body) order by vn.created_at)
          from vehicle_notes vn join profiles p on p.id = vn.created_by
         where vn.vehicle_id = '${vehicleId}' and vn.deleted_at is null), '[]'::json))`)
  return JSON.parse(out) as {
    notifications: { to: string; title: string }[]
    notes: { author: string; body: string }[]
  }
}

/**
 * Para mirar la pantalla: el tipo de la prueba pasa a vencer («Renovar», 365 días, aviso a 30) y el
 * vehículo queda con un aprobado «de antes» sin fecha (Vencimiento sin cargar), uno que vence pronto
 * y uno por revisar. Directo por SQL: el aprobado sin fecha se inserta ANTES de marcar el tipo, como
 * los de producción.
 */
export function placeRenovacionScreen(
  fixture: RenovacionFixture,
  soon: string,
): void {
  psql(`
    insert into vehicle_documents (vehicle_id, document_type_id, status, filename, mime_type)
    select '${fixture.vehicleId}', t.id, 'approved', 'poliza-2024.pdf', 'application/pdf'
      from document_types t where t.name = '${fixture.documentTypeName}';
    update document_types set expiry_mode = 'renew', default_validity_days = 365, expiry_warn_days = 30
     where name = '${fixture.documentTypeName}';
    insert into vehicle_documents (vehicle_id, document_type_id, status, filename, mime_type, expires_on)
    select '${fixture.vehicleId}', t.id, x.status, x.filename, 'application/pdf', x.expires_on::date
      from document_types t,
           (values ('approved', 'poliza-2025.pdf', '${soon}'),
                   ('uploaded', 'poliza-2026.pdf', '${soon}')) x(status, filename, expires_on)
     where t.name = '${fixture.documentTypeName}';
  `)
}

/** Cuántos documentos APROBADOS y vivos de un tipo tiene un vehículo (lo que cuenta la base). */
export function approvedVehicleDocumentCount(
  vehicleId: string,
  documentTypeName: string,
): number {
  return Number(
    psql(`
      select count(*) from vehicle_documents d
        join document_types t on t.id = d.document_type_id
       where d.vehicle_id = '${vehicleId}' and t.name = '${documentTypeName}'
         and d.status = 'approved' and d.deleted_at is null`),
  )
}

/**
 * Espera a que `vehicles.current_state_id` sea la fase pedida y falla con lo que encontró si no
 * llega. Es la comprobación de que un cambio de fase ocurrió DE VERDAD: ver el nombre de la fase
 * en la pantalla se cumple igual con el vehículo sin mover (el selector la lista).
 */
export async function waitForVehicleState(
  vehicleId: string,
  stateId: string,
  timeoutMs = 10_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs
  let current = ''
  while (Date.now() < deadline) {
    current = psql(
      `select current_state_id from vehicles where id = '${vehicleId}'`,
    )
    if (current === stateId) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(
    `El vehículo ${vehicleId} no llegó a la fase ${stateId} en ${timeoutMs} ms: sigue en ${current}`,
  )
}

export interface RoleGrantFixture {
  roleId: string
  roleName: string
  advisorEmail: string
  fromStateId: string
  fromStateName: string
  toStateId: string
  toStateName: string
  transitionId: string
  vehicleId: string
}

/**
 * A7 (`docs/repuestos-y-flujos.md` §4.2, §12): un rol aditivo asignado a un
 * asesor del seed, dos fases propias con una sola transición entre ellas
 * —con lista propia `{owner,admin}`, como todas las sembradas— y un vehículo
 * parado en el origen. Aislado de la cadena real: ninguna fase ni vehículo
 * del seed se toca.
 */
export function createRoleGrantFixture(): RoleGrantFixture {
  const ts = Date.now()
  const advisorEmail = 'asesor1@importadora.bo'
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const advisorId = psql(
    `select id from profiles where email = '${advisorEmail}'`,
  )

  const roleName = `E2E A7 rol ${ts}`
  const roleId = psql(`
    insert into roles (key, name, is_system, sort_order)
    values ('e2e_a7_${ts}', '${roleName}', false, 950)
    returning id
  `)
  psql(`
    insert into user_roles (user_id, role_id, is_primary)
    values ('${advisorId}', '${roleId}', false)
  `)

  const fromStateName = `E2E A7 origen ${ts}`
  const fromStateId = psql(`
    insert into vehicle_states (name, sort_order, allowed_roles, created_by)
    values ('${fromStateName}', 9990, array['owner','admin']::user_role[], '${ownerId}')
    returning id
  `)
  const toStateName = `E2E A7 destino ${ts}`
  const toStateId = psql(`
    insert into vehicle_states (name, sort_order, allowed_roles, created_by)
    values ('${toStateName}', 9991, array['owner','admin']::user_role[], '${ownerId}')
    returning id
  `)
  const transitionId = psql(`
    insert into vehicle_state_transitions (from_state_id, to_state_id, allowed_roles, created_by)
    values ('${fromStateId}', '${toStateId}', array['owner','admin']::user_role[], '${ownerId}')
    returning id
  `)
  const vehicleId = psql(`
    insert into vehicles (lot, name, current_state_id, created_by)
    values ('E2E-A7-${ts}', 'Vehículo de prueba A7', '${fromStateId}', '${ownerId}')
    returning id
  `)

  return {
    roleId,
    roleName,
    advisorEmail,
    fromStateId,
    fromStateName,
    toStateId,
    toStateName,
    transitionId,
    vehicleId,
  }
}

/**
 * Concede el rol en la transición con la RPC real, como el dueño — la misma
 * puerta que usa el inspector (A7b): gate de la clave, dominancia y
 * auditoría incluidos. No hay `psql` con JWT, así que se simula la sesión
 * como lo hacen `rbac-smoke.sql` y las sondas de `test/sql-parity`.
 */
export function grantRoleOnTransition(fixture: RoleGrantFixture): void {
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  psql(`
    select set_config('request.jwt.claims',
      json_build_object('sub', '${ownerId}', 'role', 'authenticated')::text, false);
    set role authenticated;
    select public.set_vehicle_transition_roles(
      '${fixture.transitionId}'::uuid,
      array['owner','admin']::user_role[],
      array['${fixture.roleId}']::uuid[]);
    reset role;
  `)
}

/**
 * R2 (`docs/flujos-por-origen.md` §6.2): le da al rol de la fixture la clave
 * `logistics.state.transition.any` con la RPC real, como el dueño (gate y
 * dominancia incluidos), no con un INSERT.
 */
export function grantTransitionAnyKey(fixture: RoleGrantFixture): void {
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  psql(`
    select set_config('request.jwt.claims',
      json_build_object('sub', '${ownerId}', 'role', 'authenticated')::text, false);
    set role authenticated;
    select public.rbac_set_role_permissions(
      '${fixture.roleId}'::uuid, array['logistics.state.transition.any']::text[]);
    reset role;
  `)
}

/** Un requisito bloqueante de dato (Naviera) sobre una fase: se va con ella. */
export function addBlockingCarrierRequirement(stateId: string): void {
  psql(`
    insert into vehicle_state_requirements (state_id, kind, field_key, is_blocking)
    values ('${stateId}', 'field', 'transport.carrier', true)
  `)
}

export function vehicleStateOf(vehicleId: string): string {
  return psql(`select current_state_id from vehicles where id = '${vehicleId}'`)
}

/**
 * En orden de FK: el vehículo primero (su historial cascadea), después las
 * fases (transición y concesiones cascadean con ellas), y por último el rol
 * (su asignación es ON DELETE RESTRICT, y las concesiones ya no existen).
 */
export function cleanupRoleGrantFixture(fixture: RoleGrantFixture): void {
  psql(`delete from vehicles where id = '${fixture.vehicleId}'`)
  psql(
    `delete from vehicle_states where id in ('${fixture.fromStateId}', '${fixture.toStateId}')`,
  )
  psql(`delete from user_roles where role_id = '${fixture.roleId}'`)
  psql(`delete from roles where id = '${fixture.roleId}'`)
}

export interface PartsReadRoleFixture {
  roleId: string
  roleName: string
  /** El asesor al que se le asigna el rol aditivo. */
  advisorEmail: string
}

/**
 * B1 (`docs/repuestos-y-flujos.md` §5.3, §12): un rol aditivo —no de
 * sistema— que contiene SOLO `parts.project.read`, asignado a `asesor1`. Las
 * claves se le ponen con la RPC real (`rbac_set_role_permissions`, como el
 * dueño: gate y dominancia incluidos), no con un INSERT: la fixture prueba
 * también que el dueño tiene la clave que migró.
 */
export function createPartsReadRoleFixture(): PartsReadRoleFixture {
  const ts = Date.now()
  const advisorEmail = 'asesor1@importadora.bo'
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const advisorId = psql(
    `select id from profiles where email = '${advisorEmail}'`,
  )

  const roleName = `E2E B1 lector ${ts}`
  const roleId = psql(`
    insert into roles (key, name, is_system, sort_order)
    values ('e2e_b1_${ts}', '${roleName}', false, 951)
    returning id
  `)
  psql(`
    select set_config('request.jwt.claims',
      json_build_object('sub', '${ownerId}', 'role', 'authenticated')::text, false);
    set role authenticated;
    select public.rbac_set_role_permissions(
      '${roleId}'::uuid, array['parts.project.read']::text[]);
    reset role;
  `)
  psql(`
    insert into user_roles (user_id, role_id, is_primary)
    values ('${advisorId}', '${roleId}', false)
  `)

  return { roleId, roleName, advisorEmail }
}

/** Asignación primero (la FK del rol es RESTRICT), después el rol; sus claves
 *  caen con él (CASCADE). */
export function cleanupPartsReadRoleFixture(
  fixture: PartsReadRoleFixture,
): void {
  psql(`delete from user_roles where role_id = '${fixture.roleId}'`)
  psql(`delete from roles where id = '${fixture.roleId}'`)
}

/** Los valores de catálogo que creó el spec del dueño (todos llevan el prefijo
 *  en el nombre), por si un run anterior se cortó a mitad de camino. */
export function cleanupPartsCatalogE2e(): void {
  for (const table of [
    'part_conditions',
    'part_transport_modes',
    'part_types',
    'part_origin_countries',
    'part_document_types',
  ]) {
    psql(`delete from ${table} where name like 'E2E B1%'`)
  }
}

export function partsCatalogNames(table: 'part_conditions'): string[] {
  const out = psql(`select name from ${table} order by name`)
  return out ? out.split('\n') : []
}

// ── B2b: el flujo de repuestos ───────────────────────────────────────────────

export interface PartsFlowRoleFixture {
  roleId: string
  roleName: string
  advisorEmail: string
}

/**
 * Un rol aditivo —no de sistema— que contiene SOLO `flows.parts.write`,
 * asignado a `asesor2`. Es el actor de la verificación de B2b: entra a
 * `/configuracion/flujos` por la clave, no por el rol base. Las claves se ponen
 * con la RPC real (`rbac_set_role_permissions`, como el dueño: gate y
 * dominancia incluidos), igual que `createPartsReadRoleFixture`.
 */
export function createPartsFlowRoleFixture(): PartsFlowRoleFixture {
  const ts = Date.now()
  const advisorEmail = 'asesor2@importadora.bo'
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const advisorId = psql(
    `select id from profiles where email = '${advisorEmail}'`,
  )

  const roleName = `E2E B2b flujos ${ts}`
  const roleId = psql(`
    insert into roles (key, name, is_system, sort_order)
    values ('e2e_b2b_${ts}', '${roleName}', false, 952)
    returning id
  `)
  psql(`
    select set_config('request.jwt.claims',
      json_build_object('sub', '${ownerId}', 'role', 'authenticated')::text, false);
    set role authenticated;
    select public.rbac_set_role_permissions(
      '${roleId}'::uuid, array['flows.parts.write']::text[]);
    reset role;
  `)
  psql(`
    insert into user_roles (user_id, role_id, is_primary)
    values ('${advisorId}', '${roleId}', false)
  `)

  return { roleId, roleName, advisorEmail }
}

/** Las concesiones de fase primero (la FK del rol es RESTRICT), después la
 *  asignación y el rol; sus claves caen con él (CASCADE). */
export function cleanupPartsFlowRoleFixture(
  fixture: PartsFlowRoleFixture,
): void {
  psql(
    `delete from part_state_allowed_roles where role_id = '${fixture.roleId}'`,
  )
  psql(`delete from user_roles where role_id = '${fixture.roleId}'`)
  psql(`delete from roles where id = '${fixture.roleId}'`)
}

/**
 * Las fases de repuestos que un spec de B2b creó por la UI. Borrar la fase se
 * lleva sus transiciones y requisitos (`delete_part_state` cascadea desde
 * 20261002150000), así que alcanza con borrar por nombre.
 */
export function cleanupPartStatesByName(names: readonly string[]): void {
  const list = names.map((n) => `'${n.replace(/'/g, "''")}'`).join(', ')
  psql(`delete from part_states where name in (${list})`)
}

export function partStateNames(): string[] {
  const out = psql(`select name from part_states order by sort_order, name`)
  return out ? out.split('\n') : []
}

export function partTransitionCount(): number {
  return Number(psql(`select count(*) from part_state_transitions`))
}

/** Fases y transiciones de vehículos que NO deben moverse por tocar repuestos. */
export function vehicleFlowCounts(): { states: number; transitions: number } {
  return {
    states: Number(psql(`select count(*) from vehicle_states`)),
    transitions: Number(psql(`select count(*) from vehicle_state_transitions`)),
  }
}

/** `[action, target_table]` de lo que el flujo de repuestos dejó en la bitácora. */
export function partFlowAuditCount(action: string): number {
  return Number(
    psql(
      `select count(*) from audit_logs where action = '${action}' and target_table like 'part\\_state%'`,
    ),
  )
}

// ── C1: el flujo China ───────────────────────────────────────────────────────

export interface ChinaFlowRoleFixture {
  roleId: string
  roleName: string
  advisorEmail: string
}

/**
 * Un rol aditivo —no de sistema— que contiene SOLO `flows.china.write`, asignado a `asesor2`:
 * el actor de la verificación de C1 (entra a `/configuracion/flujos` por la clave, no por el
 * rol base). Las claves se ponen con la RPC real (`rbac_set_role_permissions`, como el dueño:
 * gate y dominancia incluidos), igual que `createPartsFlowRoleFixture`.
 */
export function createChinaFlowRoleFixture(): ChinaFlowRoleFixture {
  const ts = Date.now()
  const advisorEmail = 'asesor2@importadora.bo'
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const advisorId = psql(
    `select id from profiles where email = '${advisorEmail}'`,
  )

  const roleName = `E2E C1 flujos ${ts}`
  const roleId = psql(`
    insert into roles (key, name, is_system, sort_order)
    values ('e2e_c1_${ts}', '${roleName}', false, 953)
    returning id
  `)
  psql(`
    select set_config('request.jwt.claims',
      json_build_object('sub', '${ownerId}', 'role', 'authenticated')::text, false);
    set role authenticated;
    select public.rbac_set_role_permissions(
      '${roleId}'::uuid, array['flows.china.write']::text[]);
    reset role;
  `)
  psql(`
    insert into user_roles (user_id, role_id, is_primary)
    values ('${advisorId}', '${roleId}', false)
  `)

  return { roleId, roleName, advisorEmail }
}

/** Las concesiones de fase primero (la FK del rol es RESTRICT), después la asignación y el rol. */
export function cleanupChinaFlowRoleFixture(
  fixture: ChinaFlowRoleFixture,
): void {
  psql(
    `delete from china_unit_state_allowed_roles where role_id = '${fixture.roleId}'`,
  )
  psql(`delete from user_roles where role_id = '${fixture.roleId}'`)
  psql(`delete from roles where id = '${fixture.roleId}'`)
}

/** Las fases de China que un spec de C1 creó por la UI (borrar la fase se lleva sus transiciones). */
export function cleanupChinaStatesByName(names: readonly string[]): void {
  const list = names.map((n) => `'${n.replace(/'/g, "''")}'`).join(', ')
  psql(`delete from china_unit_states where name in (${list})`)
}

export function chinaStateNames(): string[] {
  const out = psql(
    `select name from china_unit_states order by sort_order, name`,
  )
  return out ? out.split('\n') : []
}

export function chinaTransitionCount(): number {
  return Number(psql(`select count(*) from china_unit_state_transitions`))
}

/** Lo que el flujo China dejó en la bitácora para un verbo (sus tres `target_table`). */
export function chinaFlowAuditCount(action: string): number {
  return Number(
    psql(
      `select count(*) from audit_logs where action = '${action}' and target_table like 'china\\_unit\\_state%'`,
    ),
  )
}

/** Las fases y transiciones de Repuestos, que NO deben moverse por tocar China. */
export function partFlowCounts(): { states: number; transitions: number } {
  return {
    states: Number(psql(`select count(*) from part_states`)),
    transitions: Number(psql(`select count(*) from part_state_transitions`)),
  }
}

/**
 * Llama a una RPC de China como `email` por la API (rol `authenticated`, como la app) y devuelve
 * el mensaje con el que se rechazó, o `null` si pasó. Las fixtures de arriba no sirven para esto:
 * `psql` hace `ON_ERROR_STOP` y lanza.
 */
export function chinaRpcError(email: string, call: string): string | null {
  const userId = psql(`select id from profiles where email = '${email}'`)
  try {
    psql(`
      select set_config('request.jwt.claims',
        json_build_object('sub', '${userId}', 'role', 'authenticated')::text, false);
      set role authenticated;
      ${call};
      reset role;
    `)
    return null
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr ?? String(error)
    return /ERROR:\s+(.*)/.exec(stderr)?.[1]?.trim() ?? stderr
  }
}

/** El id de una fase de China por su nombre (para llamar a una RPC con él). */
export function chinaStateIdByName(name: string): string {
  return psql(
    `select id from china_unit_states where name = '${name.replace(/'/g, "''")}'`,
  )
}

// ── B3b: el cambio de fase de un repuesto ────────────────────────────────────

export interface PartMoveFixture {
  ownerId: string
  adminId: string
  projectId: string
  /** Con tracking cargado (cumple un requisito de dato `item.tracking_number`). */
  itemId: string
  /** Sin tracking. */
  itemBareId: string
  states: { init: string; dest: string; other: string }
  names: { init: string; dest: string; other: string }
}

/**
 * Tres fases propias (inicial, destino, otro destino, con una transición de la
 * inicial a cada una), un proyecto externo y dos repuestos parados en la
 * inicial. Aislado del seed: nada de lo que ya existe se toca. Los nombres
 * llevan el timestamp para que un run anterior sin cleanup no choque contra el
 * UNIQUE del nombre de la fase.
 */
export function createPartMoveFixture(): PartMoveFixture {
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const adminId = psql(
    `select id from profiles where email = 'admin@importadora.bo'`,
  )
  const names = {
    init: `E2E B3b inicial ${ts}`,
    dest: `E2E B3b destino ${ts}`,
    other: `E2E B3b otro ${ts}`,
  }
  const init = psql(`
    insert into part_states (name, sort_order, is_initial, created_by)
    values ('${names.init}', 9970, true, '${ownerId}') returning id`)
  const dest = psql(`
    insert into part_states (name, sort_order, created_by)
    values ('${names.dest}', 9971, '${ownerId}') returning id`)
  const other = psql(`
    insert into part_states (name, sort_order, created_by)
    values ('${names.other}', 9972, '${ownerId}') returning id`)
  psql(`
    insert into part_state_transitions (from_state_id, to_state_id, created_by)
    values ('${init}', '${dest}', '${ownerId}'), ('${init}', '${other}', '${ownerId}')`)
  const projectId = psql(`
    insert into part_projects (vehicle_label, client_name, created_by)
    values ('E2E B3b proyecto ${ts}', 'Cliente E2E B3b', '${ownerId}') returning id`)
  const itemId = psql(`
    insert into part_items (project_id, description, current_state_id, tracking_number, created_by)
    values ('${projectId}', 'E2E B3b repuesto ${ts}', '${init}', 'TRK-E2E', '${ownerId}') returning id`)
  const itemBareId = psql(`
    insert into part_items (project_id, description, current_state_id, created_by)
    values ('${projectId}', 'E2E B3b repuesto sin tracking ${ts}', '${init}', '${ownerId}') returning id`)
  return {
    ownerId,
    adminId,
    projectId,
    itemId,
    itemBareId,
    states: { init, dest, other },
    names,
  }
}

/** El destino pasa a pedir el tracking (un requisito de DATO bloqueante). */
export function requireTrackingOnDest(fixture: PartMoveFixture): void {
  psql(`
    insert into part_state_requirements (state_id, kind, field_key, is_blocking, created_by)
    values ('${fixture.states.dest}', 'field', 'item.tracking_number', true, '${fixture.ownerId}')`)
}

/**
 * En orden de FK: los repuestos (su historial cascadea), el proyecto, y las
 * fases (transiciones y requisitos cascadean con ellas). Borra también las filas
 * de auditoría que los movimientos dejaron, para no ensuciar la bitácora local.
 */
export function cleanupPartMoveFixture(fixture: PartMoveFixture): void {
  const items = `'${fixture.itemId}', '${fixture.itemBareId}'`
  psql(
    `delete from audit_logs where target_id in (${items}) and action = 'part_item_state_changed'`,
  )
  psql(`delete from part_items where id in (${items})`)
  psql(`delete from part_projects where id = '${fixture.projectId}'`)
  psql(
    `delete from part_states where id in ('${fixture.states.init}', '${fixture.states.dest}', '${fixture.states.other}')`,
  )
}

export interface PartItemFacts {
  stateName: string
  /** `[from, to, note]` en orden. */
  history: [string, string, string][]
  auditRows: number
}

/** Lo que un repuesto tiene ahora: su fase, su historial y cuántas auditorías dejó. */
export function partItemFacts(itemId: string): PartItemFacts {
  const stateName = psql(
    `select s.name from part_items i join part_states s on s.id = i.current_state_id where i.id = '${itemId}'`,
  )
  const rows = psql(`
    select coalesce(f.name, '') || '|' || t.name || '|' || coalesce(h.note, '')
      from part_item_state_history h
      left join part_states f on f.id = h.from_state_id
      join part_states t on t.id = h.to_state_id
     where h.item_id = '${itemId}' order by h.changed_at`)
  const auditRows = Number(
    psql(
      `select count(*) from audit_logs where target_id = '${itemId}' and action = 'part_item_state_changed'`,
    ),
  )
  return {
    stateName,
    history: rows
      ? rows.split('\n').map((r) => r.split('|') as [string, string, string])
      : [],
    auditRows,
  }
}

// ── Sesiones concurrentes ────────────────────────────────────────────────────

export interface PsqlSession {
  /** Termina cuando psql termina: `code` 0 = el script entero salió bien. */
  done: Promise<{
    code: number | null
    stdout: string
    stderr: string
    ms: number
  }>
}

/**
 * Una conexión REAL a la base, en su propio proceso `psql` dentro del
 * contenedor — la única forma de tener dos transacciones abiertas a la vez (una
 * sonda de `test/sql-parity` es una sola). `VERBOSITY verbose` hace que un error
 * salga con su SQLSTATE: `ERROR:  PT409: …`.
 */
export function startPsqlSession(sql: string): PsqlSession {
  const started = Date.now()
  const child = spawn(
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
    { stdio: ['pipe', 'pipe', 'pipe'] },
  )
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (d: Buffer) => (stdout += d.toString()))
  child.stderr.on('data', (d: Buffer) => (stderr += d.toString()))
  child.stdin.end(`\\set VERBOSITY verbose\n${sql}\n`)
  const done = new Promise<{
    code: number | null
    stdout: string
    stderr: string
    ms: number
  }>((resolve, reject) => {
    child.on('error', reject)
    child.on('close', (code) =>
      resolve({ code, stdout, stderr, ms: Date.now() - started }),
    )
  })
  return { done }
}

/** La sentencia que corre una sesión autenticada como ese usuario. */
export function asUser(userId: string, statements: string): string {
  return `
    select set_config('request.jwt.claims',
      json_build_object('sub', '${userId}', 'role', 'authenticated')::text, true);
    set local role authenticated;
    ${statements}`
}

/** Cuántas sesiones ajenas tienen en ejecución una sentencia que contiene `needle`. */
export function activeSessionsRunning(needle: string): number {
  return Number(
    psql(`
      select count(*) from pg_stat_activity
       where datname = current_database() and pid <> pg_backend_pid()
         and state = 'active' and query like '%${needle}%'`),
  )
}

/** Cuántas de esas sesiones esperan un candado de otra transacción. */
export function sessionsWaitingOnLock(needle: string): number {
  return Number(
    psql(`
      select count(*) from pg_stat_activity
       where datname = current_database() and pid <> pg_backend_pid()
         and wait_event_type = 'Lock' and query like '%${needle}%'`),
  )
}

/** Sondea hasta que `cond` se cumpla; falla con `what` si pasa el tiempo. */
export async function waitFor(
  what: string,
  cond: () => boolean,
  timeoutMs = 15_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (cond()) {
      return
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error(`Se agotó el tiempo esperando: ${what}`)
}

// ── B4a: la hoja de pedidos (`/repuestos`) y el alta de proyecto ─────────────

export interface PedidosFixture {
  ownerId: string
  states: { init: string; dest: string; other: string }
  names: { init: string; dest: string; other: string }
  vehicles: { live: string; trashed: string; free: string }
  vehicleNames: { live: string; trashed: string; free: string }
  /** Lote de cada vehículo de la fixture. */
  lots: { free: string }
  projects: { external: string; linked: string; trashed: string }
  /** Etiquetas y clientes de los tres bloques, tal como la hoja los dibuja. */
  labels: { external: string; linked: string; trashed: string }
  clients: { alfa: string; beta: string; gamma: string }
  vins: { alfa: string; beta: string; gamma: string; free: string }
  items: {
    /** Alfa · en la fase inicial, con tracking (cumple el requisito de dato). */
    a1: string
    /** Alfa · en la fase inicial, SIN tracking (el destino lo exige). */
    a2: string
    /** Alfa · en «otro»: no hay transición desde ahí al destino. */
    a3: string
    /** Beta · en la fase inicial, con tracking. */
    b1: string
    /** Gamma (vehículo en la papelera) · en la fase inicial. */
    c1: string
  }
}

/** Todo lo que un run anterior pudo dejar con el prefijo de B4a, por si se cortó. */
export function cleanupPedidosByPrefix(): void {
  psql(`
    delete from audit_logs where action = 'part_item_state_changed' and target_id in
      (select i.id from part_items i join part_projects p on p.id = i.project_id
        where p.client_name like 'E2E B4a%');
    delete from part_items where project_id in
      (select id from part_projects where client_name like 'E2E B4a%');
    delete from part_projects where client_name like 'E2E B4a%';
    delete from part_states where name like 'E2E B4a%';
    delete from vehicles where lot like 'E2E-B4A-%';
    delete from leads where full_name like 'E2E B4a%';
  `)
}

/**
 * Tres fases propias (inicial, destino, otro; transición inicial → destino e
 * inicial → otro, **ninguna** de «otro» al destino), tres proyectos —uno externo,
 * uno vinculado a un vehículo vivo y uno vinculado a un vehículo en la
 * papelera— y cinco repuestos repartidos entre ellos. Aislado del seed: nada de
 * lo que ya existe se toca.
 */
export function createPedidosFixture(): PedidosFixture {
  cleanupPedidosByPrefix()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const names = {
    init: `E2E B4a inicial ${ts}`,
    dest: `E2E B4a destino ${ts}`,
    other: `E2E B4a otro ${ts}`,
  }
  const init = psql(`
    insert into part_states (name, sort_order, is_initial, created_by)
    values ('${names.init}', 9960, true, '${ownerId}') returning id`)
  const dest = psql(`
    insert into part_states (name, sort_order, created_by)
    values ('${names.dest}', 9961, '${ownerId}') returning id`)
  const other = psql(`
    insert into part_states (name, sort_order, created_by)
    values ('${names.other}', 9962, '${ownerId}') returning id`)
  psql(`
    insert into part_state_transitions (from_state_id, to_state_id, created_by)
    values ('${init}', '${dest}', '${ownerId}'), ('${init}', '${other}', '${ownerId}')`)
  // El destino pide el tracking: el repuesto sin él no se mueve.
  psql(`
    insert into part_state_requirements (state_id, kind, field_key, is_blocking, created_by)
    values ('${dest}', 'field', 'item.tracking_number', true, '${ownerId}')`)

  const vehicleNames = {
    live: `E2E B4a Vehículo vivo ${ts}`,
    trashed: `E2E B4a Vehículo en papelera ${ts}`,
    free: `E2E B4a Vehículo libre ${ts}`,
  }
  const stateForVehicle = psql(
    `select id from vehicle_states where is_initial limit 1`,
  )
  const liveVehicle = psql(`
    insert into vehicles (lot, name, vin, current_state_id, created_by)
    values ('E2E-B4A-L-${ts}', '${vehicleNames.live}', 'E2EB4AVINVIVO${String(ts).slice(-4)}', '${stateForVehicle}', '${ownerId}')
    returning id`)
  const trashedVehicle = psql(`
    insert into vehicles (lot, name, current_state_id, created_by)
    values ('E2E-B4A-T-${ts}', '${vehicleNames.trashed}', '${stateForVehicle}', '${ownerId}')
    returning id`)

  const lots = { free: `E2E-B4A-F-${ts}` }
  const freeVin = `E2EB4AVINLIBRE${String(ts).slice(-3)}`
  const freeVehicle = psql(`
    insert into vehicles (lot, name, vin, current_state_id, created_by)
    values ('${lots.free}', '${vehicleNames.free}', '${freeVin}', '${stateForVehicle}', '${ownerId}')
    returning id`)

  const clients = {
    alfa: 'E2E B4a Cliente Alfa',
    beta: 'E2E B4a Cliente Beta',
    gamma: 'E2E B4a Cliente Gamma',
  }
  const vins = {
    alfa: 'E2EB4AVIN00000001',
    beta: 'E2EB4AVIN00000002',
    gamma: 'E2EB4AVIN00000003',
    free: freeVin,
  }
  const labels = {
    external: `E2E B4a Externo Alfa ${ts}`,
    linked: `E2E B4a foto del vinculado ${ts}`,
    trashed: `E2E B4a foto de la papelera ${ts}`,
  }
  const external = psql(`
    insert into part_projects (vehicle_label, vin, client_name, client_phone, created_by)
    values ('${labels.external}', '${vins.alfa}', '${clients.alfa}', '+591 700 11111', '${ownerId}') returning id`)
  const linked = psql(`
    insert into part_projects (vehicle_id, vehicle_label, vin, client_name, created_by)
    values ('${liveVehicle}', '${labels.linked}', '${vins.beta}', '${clients.beta}', '${ownerId}') returning id`)
  const trashed = psql(`
    insert into part_projects (vehicle_id, vehicle_label, vin, client_name, created_by)
    values ('${trashedVehicle}', '${labels.trashed}', '${vins.gamma}', '${clients.gamma}', '${ownerId}') returning id`)
  // A la papelera por la RPC real (la misma que usa la app), como el owner: un
  // UPDATE de deleted_at no alcanza, el CHECK pide también el lote.
  psql(`
    begin;
    select set_config('request.jwt.claims',
      json_build_object('sub', '${ownerId}', 'role', 'authenticated')::text, true);
    set local role authenticated;
    select public.trash_vehicles(
      jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', '${trashedVehicle}')),
      'single', 'E2E B4a', true, null);
    commit;
  `)

  const item = (
    project: string,
    description: string,
    state: string,
    tracking: string | null = null,
    container: string | null = null,
  ) =>
    psql(`
      insert into part_items
        (project_id, description, current_state_id, tracking_number, container_number, created_by)
      values
        ('${project}', '${description}', '${state}',
         ${tracking ? `'${tracking}'` : 'null'}, ${container ? `'${container}'` : 'null'}, '${ownerId}')
      returning id`)
  const items = {
    a1: item(external, 'E2E B4a Faro delantero', init, 'TRK-A1', 'CONT-E2E-1'),
    a2: item(external, 'E2E B4a Parachoques', init),
    a3: item(external, 'E2E B4a Espejo', other),
    b1: item(linked, 'E2E B4a Capó', init, 'TRK-B1'),
    c1: item(trashed, 'E2E B4a Puerta', init),
  }

  return {
    ownerId,
    states: { init, dest, other },
    names,
    vehicles: { live: liveVehicle, trashed: trashedVehicle, free: freeVehicle },
    vehicleNames,
    lots,
    projects: { external, linked, trashed },
    labels,
    clients,
    vins,
    items,
  }
}

export function cleanupPedidosFixture(fixture: PedidosFixture): void {
  const ids = Object.values(fixture.items)
    .map((id) => `'${id}'`)
    .join(', ')
  psql(`
    delete from audit_logs where target_id in (${ids}) and action = 'part_item_state_changed';
    delete from part_items where project_id in
      (select id from part_projects where client_name like 'E2E B4a%');
    delete from part_projects where client_name like 'E2E B4a%';
    delete from part_states where id in
      ('${fixture.states.init}', '${fixture.states.dest}', '${fixture.states.other}');
    delete from vehicles where id in ('${fixture.vehicles.live}', '${fixture.vehicles.trashed}', '${fixture.vehicles.free}');
  `)
}

/** La fase actual de un repuesto, por nombre. */
export function partItemStateName(itemId: string): string {
  return psql(
    `select s.name from part_items i join part_states s on s.id = i.current_state_id where i.id = '${itemId}'`,
  )
}

/**
 * Mueve un repuesto como el owner, por la RPC real —la que usa la hoja—: es lo
 * que hace «otra persona» entre que alguien carga la hoja y aprieta Mover.
 */
export function moveItemAsOwner(
  fixture: { ownerId: string },
  itemId: string,
  toStateId: string,
): void {
  psql(`
    begin;
    select set_config('request.jwt.claims',
      json_build_object('sub', '${fixture.ownerId}', 'role', 'authenticated')::text, true);
    set local role authenticated;
    select public.change_part_item_state(
      '${itemId}'::uuid, '${toStateId}'::uuid, 'movido por otra persona', null::uuid);
    commit;
  `)
}

export interface PartsKeysRoleFixture {
  roleId: string
  roleName: string
  advisorEmail: string
  advisorId: string
}

/**
 * Un rol aditivo —no de sistema— con EXACTAMENTE esas claves, asignado a un
 * asesor del seed. Las claves se ponen con la RPC real
 * (`rbac_set_role_permissions`, como el dueño: gate y dominancia incluidos).
 */
export function createPartsKeysRoleFixture(
  advisorEmail: string,
  keys: readonly string[],
  tag: string,
): PartsKeysRoleFixture {
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const advisorId = psql(
    `select id from profiles where email = '${advisorEmail}'`,
  )
  const roleName = `E2E B4a ${tag} ${ts}`
  const roleId = psql(`
    insert into roles (key, name, is_system, sort_order)
    values ('e2e_b4a_${tag}_${ts}', '${roleName}', false, 953)
    returning id
  `)
  const list = keys.map((k) => `'${k}'`).join(', ')
  psql(`
    select set_config('request.jwt.claims',
      json_build_object('sub', '${ownerId}', 'role', 'authenticated')::text, false);
    set role authenticated;
    select public.rbac_set_role_permissions(
      '${roleId}'::uuid, array[${list}]::text[]);
    reset role;
  `)
  psql(`
    insert into user_roles (user_id, role_id, is_primary)
    values ('${advisorId}', '${roleId}', false)
  `)
  return { roleId, roleName, advisorEmail, advisorId }
}

export function cleanupPartsKeysRoleFixture(
  fixture: PartsKeysRoleFixture,
): void {
  psql(`delete from user_roles where role_id = '${fixture.roleId}'`)
  psql(`delete from roles where id = '${fixture.roleId}'`)
}

/** Un lead creado por esa persona (lo ve ella, no los demás asesores). */
export function createLeadFor(
  userId: string,
  fullName: string,
  phone: string,
): string {
  return psql(`
    insert into leads (full_name, primary_phone, created_by)
    values ('${fullName}', '${phone}', '${userId}') returning id`)
}

/**
 * Lo que dice la base cuando un asesor intenta vincular un lead por la API:
 * `[sqlstate, message]` o `null` si entró. Una sesión `psql` real, autenticada
 * como esa persona, que deshace lo que haga.
 */
export function tryLinkLead(
  advisorId: string,
  leadId: string,
): { code: string; message: string } | null {
  try {
    psql(
      `begin;
       select set_config('request.jwt.claims',
         json_build_object('sub', '${advisorId}', 'role', 'authenticated')::text, true);
       set local role authenticated;
       \\set VERBOSITY verbose
       insert into public.part_projects (vehicle_label, client_name, lead_id)
       values ('E2E B4a vínculo', 'E2E B4a vínculo', '${leadId}');
       rollback;`,
    )
    return null
  } catch (e) {
    const text = String((e as { stderr?: string }).stderr ?? e)
    const m = text.match(/ERROR:\s+(\w{5}):\s+(.+)/)
    return m
      ? { code: m[1] as string, message: (m[2] as string).trim() }
      : { code: '', message: text }
  }
}

export function partProjectCount(clientLike: string): number {
  return Number(
    psql(
      `select count(*) from part_projects where client_name like '${clientLike}'`,
    ),
  )
}

export function partProjectByClient(clientName: string): {
  vehicleId: string | null
  label: string
  vin: string | null
  phone: string | null
  leadId: string | null
} | null {
  const out = psql(`
    select coalesce(vehicle_id::text,'') || '|' || vehicle_label || '|' || coalesce(vin,'') || '|' ||
           coalesce(client_phone,'') || '|' || coalesce(lead_id::text,'')
      from part_projects where client_name = '${clientName}' limit 1`)
  if (!out) {
    return null
  }
  const [vehicleId = '', label = '', vin = '', phone = '', leadId = ''] =
    out.split('|')
  return {
    vehicleId: vehicleId || null,
    label,
    vin: vin || null,
    phone: phone || null,
    leadId: leadId || null,
  }
}

// ── B4b: el detalle de un proyecto (`/repuestos/proyectos/[id]`) ─────────────

export interface ProyectoFixture {
  ownerId: string
  states: { init: string; dest: string; other: string; final: string }
  names: { init: string; dest: string; other: string; final: string }
  /** Un proyecto con tres repuestos, uno vacío, uno vinculado y uno con el vehículo en la papelera. */
  projects: { main: string; empty: string; linked: string; trashed: string }
  clients: { main: string; empty: string; linked: string; trashed: string }
  labels: { main: string; empty: string; linked: string; trashed: string }
  vehicles: { live: string; trashed: string }
  vehicleNames: { live: string; trashed: string }
  lots: { live: string }
  items: {
    /** main · fase inicial, con tracking. */
    faro: string
    /** main · fase inicial, SIN tracking (el destino lo exige). */
    parachoques: string
    /** main · en una fase FINAL. */
    espejo: string
    /** linked · en una fase final (el único: el proyecto queda «Completo»). */
    capo: string
    /** trashed · fase inicial. */
    puerta: string
  }
  /** Una vía y una empresa compartida para probar los selectores. */
  catalog: { modeName: string; companyName: string }
}

/** Todo lo que un run anterior pudo dejar con el prefijo de B4b, por si se cortó. */
export function cleanupProyectoByPrefix(): void {
  psql(`
    delete from vehicle_state_requirements where kind = 'wait'
      and wait_part_state_id in (select id from part_states where name like 'E2E B4b%');
    delete from audit_logs where action in ('part_item_state_changed', 'part_item_deleted')
      and (target_id in
        (select i.id from part_items i join part_projects p on p.id = i.project_id
          where p.client_name like 'E2E B4b%')
       or old_data->>'description' like 'E2E B4b%');
    delete from part_items where project_id in
      (select id from part_projects where client_name like 'E2E B4b%');
    delete from part_projects where client_name like 'E2E B4b%';
    delete from part_states where name like 'E2E B4b%';
    delete from vehicles where lot like 'E2E-B4B-%';
    delete from part_transport_modes where name like 'E2E B4b%';
    delete from contact_companies where name like 'E2E B4b%';
  `)
}

export function createProyectoFixture(): ProyectoFixture {
  cleanupProyectoByPrefix()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  demoteSeedInitialPartStates('E2E B4b')
  const names = {
    init: `E2E B4b inicial ${ts}`,
    dest: `E2E B4b destino ${ts}`,
    other: `E2E B4b otro ${ts}`,
    final: `E2E B4b final ${ts}`,
  }
  const init = psql(`
    insert into part_states (name, sort_order, is_initial, color, created_by)
    values ('${names.init}', 9940, true, '#2563eb', '${ownerId}') returning id`)
  const dest = psql(`
    insert into part_states (name, sort_order, color, created_by)
    values ('${names.dest}', 9941, '#d97706', '${ownerId}') returning id`)
  const other = psql(`
    insert into part_states (name, sort_order, color, created_by)
    values ('${names.other}', 9942, '#7c3aed', '${ownerId}') returning id`)
  const final = psql(`
    insert into part_states (name, sort_order, is_final, color, created_by)
    values ('${names.final}', 9943, true, '#16a34a', '${ownerId}') returning id`)
  psql(`
    insert into part_state_transitions (from_state_id, to_state_id, created_by)
    values ('${init}', '${dest}', '${ownerId}'), ('${init}', '${other}', '${ownerId}'),
           ('${init}', '${final}', '${ownerId}'), ('${dest}', '${final}', '${ownerId}')`)
  // El destino pide el tracking: el repuesto sin él no se mueve.
  psql(`
    insert into part_state_requirements (state_id, kind, field_key, is_blocking, created_by)
    values ('${dest}', 'field', 'item.tracking_number', true, '${ownerId}')`)

  const catalog = {
    modeName: `E2E B4b Aéreo ${ts}`,
    companyName: `E2E B4b Proveedor ${ts}`,
  }
  // El selector de proveedor ofrece las empresas de la categoría marcada «proveedor_repuestos»
  // (en producción existe): el proveedor de la prueba entra en ella.
  psql(`
    insert into part_transport_modes (name, created_by) values ('${catalog.modeName}', '${ownerId}');
    insert into contact_companies (name, visibility, owner_id)
    values ('${catalog.companyName}', 'shared', '${ownerId}');
    insert into contact_company_categories (company_id, category_id)
      select c.id, k.id from contact_companies c, contact_categories k
       where c.name = '${catalog.companyName}' and k.purpose_key = 'proveedor_repuestos';`)

  const stateForVehicle = psql(
    `select id from vehicle_states where is_initial limit 1`,
  )
  const vehicleNames = {
    live: `E2E B4b Vehículo vivo ${ts}`,
    trashed: `E2E B4b Vehículo en papelera ${ts}`,
  }
  const lots = { live: `E2E-B4B-L-${ts}` }
  const liveVehicle = psql(`
    insert into vehicles (lot, name, vin, current_state_id, created_by)
    values ('${lots.live}', '${vehicleNames.live}', 'E2EB4BVIN00000002', '${stateForVehicle}', '${ownerId}')
    returning id`)
  const trashedVehicle = psql(`
    insert into vehicles (lot, name, current_state_id, created_by)
    values ('E2E-B4B-T-${ts}', '${vehicleNames.trashed}', '${stateForVehicle}', '${ownerId}')
    returning id`)

  const clients = {
    main: 'E2E B4b Cliente Alfa',
    empty: 'E2E B4b Cliente Vacío',
    linked: 'E2E B4b Cliente Beta',
    trashed: 'E2E B4b Cliente Gamma',
  }
  const labels = {
    main: `E2E B4b Externo Alfa ${ts}`,
    empty: `E2E B4b Externo Vacío ${ts}`,
    linked: `E2E B4b foto vieja del vinculado ${ts}`,
    trashed: `E2E B4b foto de la papelera ${ts}`,
  }
  const main = psql(`
    insert into part_projects (vehicle_label, vin, client_name, client_phone, created_by)
    values ('${labels.main}', 'E2EB4BVIN00000001', '${clients.main}', '+591 700 11111', '${ownerId}') returning id`)
  const empty = psql(`
    insert into part_projects (vehicle_label, client_name, created_by)
    values ('${labels.empty}', '${clients.empty}', '${ownerId}') returning id`)
  const linked = psql(`
    insert into part_projects (vehicle_id, vehicle_label, vin, client_name, created_by)
    values ('${liveVehicle}', '${labels.linked}', 'E2EB4BVINVIEJO', '${clients.linked}', '${ownerId}') returning id`)
  const trashed = psql(`
    insert into part_projects (vehicle_id, vehicle_label, vin, client_name, created_by)
    values ('${trashedVehicle}', '${labels.trashed}', 'E2EB4BVIN00000003', '${clients.trashed}', '${ownerId}') returning id`)
  psql(`
    begin;
    select set_config('request.jwt.claims',
      json_build_object('sub', '${ownerId}', 'role', 'authenticated')::text, true);
    set local role authenticated;
    select public.trash_vehicles(
      jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', '${trashedVehicle}')),
      'single', 'E2E B4b', true, null);
    commit;
  `)

  const item = (
    project: string,
    description: string,
    state: string,
    tracking: string | null = null,
  ) =>
    psql(`
      insert into part_items (project_id, description, current_state_id, tracking_number, created_by)
      values ('${project}', '${description}', '${state}',
              ${tracking ? `'${tracking}'` : 'null'}, '${ownerId}')
      returning id`)
  const items = {
    faro: item(main, 'E2E B4b Faro delantero', init, 'TRK-B4B-1'),
    parachoques: item(main, 'E2E B4b Parachoques', init),
    espejo: item(main, 'E2E B4b Espejo', final),
    capo: item(linked, 'E2E B4b Capó', final),
    puerta: item(trashed, 'E2E B4b Puerta', init),
  }

  return {
    ownerId,
    states: { init, dest, other, final },
    names,
    projects: { main, empty, linked, trashed },
    clients,
    labels,
    vehicles: { live: liveVehicle, trashed: trashedVehicle },
    vehicleNames,
    lots,
    items,
    catalog,
  }
}

export function cleanupProyectoFixture(): void {
  cleanupProyectoByPrefix()
  restoreSeedInitialPartStates()
}

export interface PartItemRowFacts {
  id: string
  description: string
  price: string | null
  tracking: string | null
  eta: string | null
  quantity: number
  stateName: string
  mode: string | null
  supplier: string | null
}

/** Los repuestos de un proyecto, tal como están en la base (en orden de alta). */
export function partItemsOfProject(projectId: string): PartItemRowFacts[] {
  const out = psql(`
    select i.id || '|' || i.description || '|' || coalesce(i.price::text, '') || '|' ||
           coalesce(i.tracking_number, '') || '|' || coalesce(i.eta::text, '') || '|' ||
           i.quantity || '|' || s.name || '|' || coalesce(m.name, '') || '|' || coalesce(c.name, '')
      from part_items i
      join part_states s on s.id = i.current_state_id
      left join part_transport_modes m on m.id = i.transport_mode_id
      left join contact_companies c on c.id = i.supplier_company_id
     where i.project_id = '${projectId}'
     order by i.created_at, i.id`)
  if (!out) {
    return []
  }
  return out.split('\n').map((line) => {
    const [
      id = '',
      description = '',
      price = '',
      tracking = '',
      eta = '',
      quantity = '1',
      stateName = '',
      mode = '',
      supplier = '',
    ] = line.split('|')
    return {
      id,
      description,
      price: price || null,
      tracking: tracking || null,
      eta: eta || null,
      quantity: Number(quantity),
      stateName,
      mode: mode || null,
      supplier: supplier || null,
    }
  })
}

export function partItemExists(itemId: string): boolean {
  return (
    Number(psql(`select count(*) from part_items where id = '${itemId}'`)) === 1
  )
}

export function setItemTracking(itemId: string, tracking: string): void {
  psql(
    `update part_items set tracking_number = '${tracking}' where id = '${itemId}'`,
  )
}

/** Las notas de un repuesto: `[texto, fecha, borrada]`, en orden de fecha. */
export function partNotes(itemId: string): [string, string, boolean][] {
  const out = psql(`
    select body || '|' || happened_on || '|' || (deleted_at is not null)
      from part_item_notes where item_id = '${itemId}' order by happened_on, created_at`)
  return out
    ? out.split('\n').map((l) => {
        const [body = '', date = '', deleted = ''] = l.split('|')
        return [body, date, deleted === 'true'] as [string, string, boolean]
      })
    : []
}

/** Una nota escrita por otra persona (por la API, como esa persona). */
export function addNoteAs(
  userId: string,
  itemId: string,
  body: string,
): string {
  const out = psql(`
    begin;
    select set_config('request.jwt.claims',
      json_build_object('sub', '${userId}', 'role', 'authenticated')::text, true);
    set local role authenticated;
    with n as (
      insert into public.part_item_notes (item_id, body, created_by)
      values ('${itemId}', '${body}', '${userId}') returning id)
    select 'NOTE:' || id from n;
    commit;`)
  const m = out.match(/NOTE:([0-9a-f-]{36})/)
  if (!m) {
    throw new Error(`No se pudo crear la nota ajena: ${out}`)
  }
  return m[1] as string
}

/**
 * Lo que dice la base cuando alguien intenta borrar (suavemente) una nota por la
 * API: `null` si pudo, o `[sqlstate, mensaje]`. Una sesión real, deshecha.
 */
export function tryDeleteNoteAs(
  userId: string,
  noteId: string,
): { code: string; message: string } | null {
  try {
    psql(
      `begin;
       select set_config('request.jwt.claims',
         json_build_object('sub', '${userId}', 'role', 'authenticated')::text, true);
       set local role authenticated;
       \\set VERBOSITY verbose
       update public.part_item_notes set deleted_at = now(), deleted_by = '${userId}'
        where id = '${noteId}';
       rollback;`,
    )
    return null
  } catch (e) {
    const text = String((e as { stderr?: string }).stderr ?? e)
    const m = text.match(/ERROR:\s+(\w{5}):\s+(.+)/)
    return m
      ? { code: m[1] as string, message: (m[2] as string).trim() }
      : { code: '', message: text }
  }
}

export function partProjectClosedAt(projectId: string): string | null {
  return (
    psql(
      `select coalesce(closed_at::text, '') from part_projects where id = '${projectId}'`,
    ) || null
  )
}

export function partProjectPhoto(projectId: string): {
  label: string
  vin: string | null
} {
  const [label = '', vin = ''] = psql(
    `select vehicle_label || '|' || coalesce(vin, '') from part_projects where id = '${projectId}'`,
  ).split('|')
  return { label, vin: vin || null }
}

/** Le cambia el nombre al vehículo vivo: la foto del proyecto queda vieja. */
export function renameVehicle(vehicleId: string, name: string): void {
  psql(`update vehicles set name = '${name}' where id = '${vehicleId}'`)
}

/** Una segunda fase inicial (el alta pide elegir cuál). */
export function addSecondInitialState(fixture: ProyectoFixture): string {
  const name = `E2E B4b inicial B ${Date.now()}`
  psql(`
    insert into part_states (name, sort_order, is_initial, created_by)
    values ('${name}', 9939, true, '${fixture.ownerId}')`)
  return name
}

export function partItemHistoryCount(itemId: string): number {
  return Number(
    psql(
      `select count(*) from part_item_state_history where item_id = '${itemId}'`,
    ),
  )
}

/** Otra persona (el admin del seed), para las notas y los movimientos «de otro». */
export function adminUserId(): string {
  return psql(`select id from profiles where email = 'admin@importadora.bo'`)
}

/** Vincula (o desvincula, con `null`) un lead a un proyecto, sin pasar por la app. */
export function setProjectLead(projectId: string, leadId: string | null): void {
  psql(
    `update part_projects set lead_id = ${leadId ? `'${leadId}'` : 'null'} where id = '${projectId}'`,
  )
}

export function deleteLeadsByPrefix(prefix: string): void {
  psql(`delete from leads where full_name like '${prefix}%'`)
}

/** Borra un repuesto por debajo de la app: lo que hace «otra persona» mientras se edita su fila. */
export function deletePartItemBehindTheApp(itemId: string): void {
  psql(`delete from part_items where id = '${itemId}'`)
}

// ── B5: la llegada del vehículo ──────────────────────────────────────────────

export interface LlegadaFixture {
  ownerId: string
  /** Dos fases de vehículos de prueba (A < B) y su transición desde la inicial real. */
  phases: { a: string; b: string }
  phaseNames: { a: string; b: string }
  /** Un vehículo parado en la fase inicial real, con una llegada estimada. */
  vehicle: string
  /** Fase de repuestos que pide `project.vehicle_arrived`, y la inicial. */
  partStates: { init: string; dest: string }
  partNames: { init: string; dest: string }
  projects: { linked: string; external: string; closed: string }
  labels: { linked: string; external: string; closed: string }
  clients: { linked: string; external: string; closed: string }
  items: { linked: string }
}

/** La llegada estimada del vehículo de la fixture, tal como la dibuja la hoja. */
export const LLEGADA_ETA_ISO = '2031-12-31'
export const LLEGADA_ETA_TEXT = '31/12/2031'

/** Todo lo que un run anterior pudo dejar con el prefijo de B5, por si se cortó. */
export function cleanupLlegadaByPrefix(): void {
  psql(`
    delete from audit_logs where action in ('part_item_state_changed', 'state_updated')
      and (target_id in (select id from vehicle_states where name like 'E2E B5%')
        or target_id in
          (select i.id from part_items i join part_projects p on p.id = i.project_id
            where p.client_name like 'E2E B5%'));
    delete from part_items where project_id in
      (select id from part_projects where client_name like 'E2E B5%');
    delete from part_projects where client_name like 'E2E B5%';
    delete from part_states where name like 'E2E B5%';
    delete from vehicles where lot like 'E2E-B5-%';
    delete from vehicle_states where name like 'E2E B5%';
  `)
}

/**
 * Dos fases de vehículos propias (con una transición desde la inicial real a la
 * primera), un vehículo en la inicial con su llegada estimada, y tres proyectos
 * —uno vinculado a ese vehículo, uno externo y uno cerrado— más una fase de
 * repuestos que pide `project.vehicle_arrived`. Nada del seed se toca. NINGUNA
 * fase queda marcada: cada test marca la suya (por la UI o por `markArrivalPhase`).
 */
export function createLlegadaFixture(): LlegadaFixture {
  cleanupLlegadaByPrefix()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const initial = psql(`select id from vehicle_states where is_initial limit 1`)
  const fromSort = Number(
    psql(`select sort_order from vehicle_states where id = '${initial}'`),
  )
  const phaseNames = { a: `E2E B5 fase A ${ts}`, b: `E2E B5 fase B ${ts}` }
  const a = psql(`
    insert into vehicle_states
      (name, sort_order, is_active, is_final, is_logistics_phase, allowed_roles, created_by)
    values ('${phaseNames.a}', ${fromSort + 1}, true, false, true, array['owner','admin']::user_role[], '${ownerId}')
    returning id`)
  const b = psql(`
    insert into vehicle_states
      (name, sort_order, is_active, is_final, is_logistics_phase, allowed_roles, created_by)
    values ('${phaseNames.b}', ${fromSort + 2}, true, false, true, array['owner','admin']::user_role[], '${ownerId}')
    returning id`)
  psql(`
    insert into vehicle_state_transitions (from_state_id, to_state_id, created_by)
    values ('${initial}', '${a}', '${ownerId}')`)

  const vehicle = psql(`
    insert into vehicles (lot, name, current_state_id, created_by)
    values ('E2E-B5-V-${ts}', 'E2E B5 Vehículo ${ts}', '${initial}', '${ownerId}')
    returning id`)
  psql(`
    insert into vehicle_transport (vehicle_id, eta, updated_by)
    values ('${vehicle}', '${LLEGADA_ETA_ISO}', '${ownerId}')`)

  const partNames = {
    init: `E2E B5 inicial ${ts}`,
    dest: `E2E B5 pide llegada ${ts}`,
  }
  const init = psql(`
    insert into part_states (name, sort_order, is_initial, created_by)
    values ('${partNames.init}', 9930, true, '${ownerId}') returning id`)
  const dest = psql(`
    insert into part_states (name, sort_order, created_by)
    values ('${partNames.dest}', 9931, '${ownerId}') returning id`)
  psql(`
    insert into part_state_transitions (from_state_id, to_state_id, created_by)
    values ('${init}', '${dest}', '${ownerId}');
    insert into part_state_requirements (state_id, kind, field_key, is_blocking, created_by)
    values ('${dest}', 'field', 'project.vehicle_arrived', true, '${ownerId}')`)

  const clients = {
    linked: 'E2E B5 Cliente Vinculado',
    external: 'E2E B5 Cliente Externo',
    closed: 'E2E B5 Cliente Cerrado',
  }
  const labels = {
    linked: `E2E B5 foto del vinculado ${ts}`,
    external: `E2E B5 Externo ${ts}`,
    closed: `E2E B5 Cerrado ${ts}`,
  }
  const linked = psql(`
    insert into part_projects (vehicle_id, vehicle_label, client_name, created_by)
    values ('${vehicle}', '${labels.linked}', '${clients.linked}', '${ownerId}') returning id`)
  const external = psql(`
    insert into part_projects (vehicle_label, client_name, created_by)
    values ('${labels.external}', '${clients.external}', '${ownerId}') returning id`)
  const closed = psql(`
    insert into part_projects (vehicle_label, client_name, closed_at, created_by)
    values ('${labels.closed}', '${clients.closed}', now(), '${ownerId}') returning id`)
  const item = psql(`
    insert into part_items (project_id, description, current_state_id, created_by)
    values ('${linked}', 'E2E B5 Repuesto', '${init}', '${ownerId}') returning id`)

  return {
    ownerId,
    phases: { a, b },
    phaseNames,
    vehicle,
    partStates: { init, dest },
    partNames,
    projects: { linked, external, closed },
    labels,
    clients,
    items: { linked: item },
  }
}

/** Las fases de vehículos que hoy cuentan como llegada, por nombre. */
export function markedArrivalPhases(): string[] {
  const out = psql(`
    select name from vehicle_states where counts_as_parts_arrival order by name`)
  return out ? out.split('\n') : []
}

/** Marca una fase como llegada por la RPC real (que desmarca la anterior). */
export function markArrivalPhase(ownerId: string, phaseId: string): void {
  psql(`
    begin;
    ${asUser(
      ownerId,
      `select public.update_vehicle_state('${phaseId}'::uuid, '{"counts_as_parts_arrival": true}'::jsonb);`,
    )}
    commit;
  `)
}

/** Cuántas filas `state_updated` tiene una fase cuyo cambio dejó la marca en `flag`. */
export function arrivalAuditCount(phaseId: string, flag: boolean): number {
  return Number(
    psql(`
      select count(*) from audit_logs
       where action = 'state_updated' and target_id = '${phaseId}'
         and (new_data ->> 'counts_as_parts_arrival')::boolean = ${flag}
         and (old_data ->> 'counts_as_parts_arrival')::boolean = ${!flag}`),
  )
}

/** La fecha de llegada manual de un proyecto (`YYYY-MM-DD`), o `null`. */
export function projectArrivedOn(projectId: string): string | null {
  const out = psql(
    `select coalesce(vehicle_arrived_on::text, '') from part_projects where id = '${projectId}'`,
  )
  return out === '' ? null : out
}

/** Cambia el `sort_order` de una fase (reordenarla, para probar que la fecha no se mueve). */
export function setVehicleStateSort(phaseId: string, sortOrder: number): void {
  psql(
    `update vehicle_states set sort_order = ${sortOrder} where id = '${phaseId}'`,
  )
}

export function vehicleStateSort(phaseId: string): number {
  return Number(
    psql(`select sort_order from vehicle_states where id = '${phaseId}'`),
  )
}

// ── B6: los documentos de un repuesto ────────────────────────────────────────

export interface DocumentosFixture {
  ownerId: string
  projectId: string
  /** El repuesto que se prueba, parado en la fase inicial. */
  itemId: string
  /** Otro repuesto del mismo proyecto (para ver que no se mezclan). */
  itemOtherId: string
  states: { init: string; dest: string }
  names: {
    init: string
    dest: string
    docType: string
    item: string
    itemOther: string
  }
  documentTypeId: string
}

/**
 * Dos fases propias (inicial → destino), un tipo de documento, un requisito
 * bloqueante del destino (**un PDF, mínimo 1**), un proyecto externo y dos
 * repuestos parados en la fase inicial. Aislado del seed: nada de lo que ya existe
 * se toca. Empieza por limpiar lo que dejó un run cortado.
 */
export function createDocumentosFixture(): DocumentosFixture {
  psqlCleanupDocumentosRows()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const names = {
    init: `E2E B6 inicial ${ts}`,
    dest: `E2E B6 destino ${ts}`,
    docType: `E2E B6 Factura ${ts}`,
    item: `E2E B6 repuesto ${ts}`,
    itemOther: `E2E B6 otro repuesto ${ts}`,
  }
  const init = psql(`
    insert into part_states (name, sort_order, is_initial, color, created_by)
    values ('${names.init}', 9930, true, '#2563eb', '${ownerId}') returning id`)
  const dest = psql(`
    insert into part_states (name, sort_order, color, created_by)
    values ('${names.dest}', 9931, '#d97706', '${ownerId}') returning id`)
  psql(`
    insert into part_state_transitions (from_state_id, to_state_id, created_by)
    values ('${init}', '${dest}', '${ownerId}')`)
  const documentTypeId = psql(`
    insert into part_document_types (name, created_by)
    values ('${names.docType}', '${ownerId}') returning id`)
  psql(`
    insert into part_state_requirements
      (state_id, kind, document_type_id, is_blocking, min_files, max_files, allowed_mime_types, created_by)
    values ('${dest}', 'document', '${documentTypeId}', true, 1, 1, array['application/pdf'], '${ownerId}')`)
  const projectId = psql(`
    insert into part_projects (vehicle_label, client_name, created_by)
    values ('E2E B6 proyecto ${ts}', 'Cliente E2E B6', '${ownerId}') returning id`)
  const itemId = psql(`
    insert into part_items (project_id, description, current_state_id, created_by)
    values ('${projectId}', '${names.item}', '${init}', '${ownerId}') returning id`)
  const itemOtherId = psql(`
    insert into part_items (project_id, description, current_state_id, created_by)
    values ('${projectId}', '${names.itemOther}', '${init}', '${ownerId}') returning id`)
  return {
    ownerId,
    projectId,
    itemId,
    itemOtherId,
    states: { init, dest },
    names,
    documentTypeId,
  }
}

/** Un documento ya cargado (sin objeto en Storage: sólo la fila), para armar el estado de la hoja. */
export function seedPartDocument(
  fixture: DocumentosFixture,
  itemId: string,
  status: 'uploaded' | 'approved' | 'rejected',
  filename = 'sembrado.pdf',
): string {
  return psql(`
    insert into part_item_documents
      (item_id, document_type_id, status, storage_path, filename, mime_type, size_bytes)
    values ('${itemId}', '${fixture.documentTypeId}', '${status}',
            'parts/${fixture.projectId}/${itemId}/sembrado-${Date.now()}-${Math.floor(Math.random() * 1e6)}.pdf',
            '${filename}', 'application/pdf', 1234)
    returning id`)
}

export interface PartDocumentFacts {
  filename: string | null
  status: string
  mimeType: string | null
  storagePath: string
  /** El email de quien lo subió / revisó (lo sella la base). */
  uploadedBy: string | null
  reviewedBy: string | null
  deleted: boolean
  /** Hay un objeto en Storage con ese nombre. */
  objectExists: boolean
}

export function partDocumentsOf(itemId: string): PartDocumentFacts[] {
  const out = psql(`
    select coalesce(json_agg(json_build_object(
      'filename', d.filename, 'status', d.status, 'mimeType', d.mime_type,
      'storagePath', d.storage_path,
      'uploadedBy', (select email from profiles where id = d.uploaded_by),
      'reviewedBy', (select email from profiles where id = d.reviewed_by),
      'deleted', d.deleted_at is not null,
      'objectExists', exists (select 1 from storage.objects o where o.bucket_id = 'vehicle-files' and o.name = d.storage_path)
    ) order by d.created_at), '[]'::json)
    from part_item_documents d where d.item_id = '${itemId}'`)
  return JSON.parse(out) as PartDocumentFacts[]
}

/** Los objetos de Storage bajo `parts/{proyecto}/` (para borrarlos por la API, que limpia el archivo). */
export function partsObjectPaths(projectId: string): string[] {
  const out = psql(`
    select coalesce(json_agg(name order by name), '[]'::json)
      from storage.objects
     where bucket_id = 'vehicle-files' and name like 'parts/${projectId}/%'`)
  return JSON.parse(out) as string[]
}

/** Los proyectos de esta fixture (todos llevan el prefijo), por si un run se cortó. */
export function documentosProjectIds(): string[] {
  const out = psql(`
    select coalesce(json_agg(id), '[]'::json) from part_projects where vehicle_label like 'E2E B6 %'`)
  return JSON.parse(out) as string[]
}

/**
 * En orden de FK: los documentos (RESTRICT sobre el repuesto y el tipo), el
 * historial y la auditoría del movimiento, los repuestos, el proyecto, las fases
 * (transiciones y requisitos cascadean) y DESPUÉS el tipo (el requisito lo
 * referencia con RESTRICT). Los OBJETOS de Storage los
 * borra el spec por la API (así se va también el archivo del disco): acá sólo, por
 * si quedó alguno, se saca su fila.
 */
function psqlCleanupDocumentosRows(): void {
  psql(`
    delete from part_item_documents where item_id in (
      select i.id from part_items i join part_projects p on p.id = i.project_id
       where p.vehicle_label like 'E2E B6 %');
    delete from audit_logs where action = 'part_item_state_changed' and target_id in (
      select i.id from part_items i join part_projects p on p.id = i.project_id
       where p.vehicle_label like 'E2E B6 %');
    delete from part_items where project_id in (select id from part_projects where vehicle_label like 'E2E B6 %');
    delete from part_projects where vehicle_label like 'E2E B6 %';
    delete from part_states where name like 'E2E B6 %';
    delete from part_document_types where name like 'E2E B6 %';
    begin;
    select set_config('storage.allow_delete_query', 'true', true);
    delete from storage.objects where bucket_id = 'vehicle-files' and name like 'parts/%'
      and not exists (select 1 from part_item_documents d where d.storage_path = storage.objects.name);
    commit;
  `)
}

export function cleanupDocumentosByPrefix(): void {
  psqlCleanupDocumentosRows()
}

// ── B7: compras y pagos ─────────────────────────────────────────────────────

export interface CostosFixture {
  ownerId: string
  projectId: string
  /** Un repuesto con precio en USD y otro con precio en BOB, parados en la fase inicial. */
  items: { usd: string; bob: string }
  states: { init: string; dest: string }
  names: {
    init: string
    dest: string
    project: string
    itemUsd: string
    itemBob: string
  }
}

/**
 * Dos fases propias (inicial → destino) con un requisito bloqueante del destino
 * (`project.client_paid`: «el cliente pagó»), un proyecto externo y dos repuestos,
 * uno con precio en USD (100) y otro en BOB (700). **Ninguna compra ni pago**: los
 * registra el test por la UI. Aislado del seed; empieza limpiando lo que dejó un run
 * cortado.
 */
export function createCostosFixture(): CostosFixture {
  psqlCleanupCostosRows()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const names = {
    init: `E2E B7 inicial ${ts}`,
    dest: `E2E B7 destino ${ts}`,
    project: `E2E B7 proyecto ${ts}`,
    itemUsd: `E2E B7 repuesto USD ${ts}`,
    itemBob: `E2E B7 repuesto BOB ${ts}`,
  }
  const init = psql(`
    insert into part_states (name, sort_order, is_initial, color, created_by)
    values ('${names.init}', 9940, true, '#2563eb', '${ownerId}') returning id`)
  const dest = psql(`
    insert into part_states (name, sort_order, color, created_by)
    values ('${names.dest}', 9941, '#d97706', '${ownerId}') returning id`)
  psql(`
    insert into part_state_transitions (from_state_id, to_state_id, created_by)
    values ('${init}', '${dest}', '${ownerId}')`)
  psql(`
    insert into part_state_requirements (state_id, kind, field_key, is_blocking, created_by)
    values ('${dest}', 'field', 'project.client_paid', true, '${ownerId}')`)
  const projectId = psql(`
    insert into part_projects (vehicle_label, client_name, created_by)
    values ('${names.project}', 'Cliente E2E B7', '${ownerId}') returning id`)
  const usd = psql(`
    insert into part_items (project_id, description, current_state_id, price, price_currency, created_by)
    values ('${projectId}', '${names.itemUsd}', '${init}', 100, 'USD', '${ownerId}') returning id`)
  const bob = psql(`
    insert into part_items (project_id, description, current_state_id, price, price_currency, created_by)
    values ('${projectId}', '${names.itemBob}', '${init}', 700, 'BOB', '${ownerId}') returning id`)
  return {
    ownerId,
    projectId,
    items: { usd, bob },
    states: { init, dest },
    names,
  }
}

export interface PartPurchaseFacts {
  description: string
  quantity: number
  unitCost: number | null
  total: number | null
  currency: string
  /** El email de quien la registró (lo sella la base). */
  createdBy: string | null
}

export function partPurchasesOf(projectId: string): PartPurchaseFacts[] {
  const out = psql(`
    select coalesce(json_agg(json_build_object(
      'description', p.description, 'quantity', p.quantity,
      'unitCost', p.unit_cost, 'total', p.total, 'currency', p.currency,
      'createdBy', (select email from profiles where id = p.created_by)
    ) order by p.created_at, p.id), '[]'::json)
    from part_purchases p where p.project_id = '${projectId}'`)
  return JSON.parse(out) as PartPurchaseFacts[]
}

export interface PartPaymentFacts {
  amount: number
  currency: string
  createdBy: string | null
}

export function partPaymentsOf(projectId: string): PartPaymentFacts[] {
  const out = psql(`
    select coalesce(json_agg(json_build_object(
      'amount', p.amount, 'currency', p.currency,
      'createdBy', (select email from profiles where id = p.created_by)
    ) order by p.created_at, p.id), '[]'::json)
    from part_project_payments p where p.project_id = '${projectId}'`)
  return JSON.parse(out) as PartPaymentFacts[]
}

/** La tasa «paralelo» configurada (la que usa el total convertido de repuestos), o null. */
export function configuredBlueRate(): number | null {
  const out = psql(
    `select coalesce(quote_blue_dollar::text, '') from app_settings where id = 1`,
  )
  const n = Number(out)
  return Number.isFinite(n) && n > 0 ? n : null
}

/**
 * En orden de FK: las compras y los pagos (RESTRICT sobre el proyecto), el historial
 * y la auditoría del movimiento, los repuestos, el proyecto y las fases (las
 * transiciones y los requisitos cascadean).
 */
function psqlCleanupCostosRows(): void {
  psql(`
    delete from part_purchases where project_id in (select id from part_projects where vehicle_label like 'E2E B7 %');
    delete from part_project_payments where project_id in (select id from part_projects where vehicle_label like 'E2E B7 %');
    delete from audit_logs where action = 'part_item_state_changed' and target_id in (
      select i.id from part_items i join part_projects p on p.id = i.project_id
       where p.vehicle_label like 'E2E B7 %');
    delete from part_items where project_id in (select id from part_projects where vehicle_label like 'E2E B7 %');
    delete from part_projects where vehicle_label like 'E2E B7 %';
    delete from part_states where name like 'E2E B7 %';
  `)
}

export function cleanupCostosByPrefix(): void {
  psqlCleanupCostosRows()
}

// ───────────────────────────── B8: contenedores y stock ─────────────────────────────

export interface StockFixture {
  ownerId: string
  states: { init: string; transit: string; arrived: string }
  projects: { a: string; b: string }
  /** Un contenedor con cuatro repuestos, y los repuestos del stock y del margen. */
  items: {
    /** Llegan: en el contenedor, en tránsito. */
    arrive1: string
    arrive2: string
    /** No llega («no venía»): en el contenedor, en tránsito, de OTRO proyecto. */
    absent: string
    /** En el contenedor pero en una fase sin transición al destino: el lote lo rechaza. */
    blocked: string
    /** Un sobrante en potencia de A: precio USD 100 y una compra ligada de USD 30. */
    stockA: string
    /** Otro repuesto de A: precio USD 50 y una compra SUELTA (sin repuesto) de USD 20. */
    plainA: string
    /** El repuesto de B: precio USD 40 y una compra ligada de USD 10. */
    b1: string
  }
  container: string
  names: {
    init: string
    transit: string
    arrived: string
    projectA: string
    projectB: string
    arrive1: string
    arrive2: string
    absent: string
    blocked: string
    stockA: string
    plainA: string
    b1: string
  }
}

/** Los proyectos que dejan los tests de B8 (incluidas las ventas sueltas que crea la app). */
const B8_PROJECTS = `select id from part_projects where vehicle_label like 'E2E B8 %' or client_name like 'E2E B8 %'`

/**
 * En orden de FK: las compras y los pagos (RESTRICT sobre el proyecto), la
 * auditoría de los movimientos, los repuestos (cascadean historial y notas), los
 * proyectos —también las ventas sueltas que creó la app, que se reconocen por el
 * cliente— y las fases.
 */
function psqlCleanupStockRows(): void {
  psql(`
    delete from part_purchases where project_id in (${B8_PROJECTS});
    delete from part_project_payments where project_id in (${B8_PROJECTS});
    delete from audit_logs
     where action in ('part_item_state_changed', 'part_item_surplus_marked', 'part_item_project_moved')
       and target_id in (select i.id from part_items i where i.project_id in (${B8_PROJECTS}));
    delete from part_items where project_id in (${B8_PROJECTS});
    delete from part_projects where id in (${B8_PROJECTS});
    delete from part_states where name like 'E2E B8 %';
    delete from contact_companies where name like 'E2E B8 %';
  `)
}

export function cleanupStockByPrefix(): void {
  psqlCleanupStockRows()
}

/**
 * Tres fases propias (inicial → en tránsito → llegó) y dos proyectos externos con
 * lo que B8 necesita: un contenedor con cuatro repuestos (dos que llegan, uno que
 * «no venía» y uno parado en la fase inicial, sin transición al destino) y, para
 * el stock, un repuesto de A con una compra ligada, otro de A con una compra suelta
 * y uno de B con la suya. Ningún sobrante: los marca el test por la UI. Aislado del
 * seed; empieza limpiando lo que dejó un run cortado.
 */
export function createStockFixture(): StockFixture {
  psqlCleanupStockRows()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const container = `E2B8-${ts}`
  const names = {
    init: `E2E B8 inicial ${ts}`,
    transit: `E2E B8 en tránsito ${ts}`,
    arrived: `E2E B8 llegó ${ts}`,
    projectA: `E2E B8 vehículo A ${ts}`,
    projectB: `E2E B8 vehículo B ${ts}`,
    arrive1: `E2E B8 filtro ${ts}`,
    arrive2: `E2E B8 pastillas ${ts}`,
    absent: `E2E B8 espejo ${ts}`,
    blocked: `E2E B8 bomba ${ts}`,
    stockA: `E2E B8 sobrante ${ts}`,
    plainA: `E2E B8 radiador ${ts}`,
    b1: `E2E B8 faro ${ts}`,
  }
  const init = psql(`
    insert into part_states (name, sort_order, is_initial, color, created_by)
    values ('${names.init}', 9950, true, '#2563eb', '${ownerId}') returning id`)
  const transit = psql(`
    insert into part_states (name, sort_order, color, created_by)
    values ('${names.transit}', 9951, '#d97706', '${ownerId}') returning id`)
  const arrived = psql(`
    insert into part_states (name, sort_order, color, created_by)
    values ('${names.arrived}', 9952, '#16a34a', '${ownerId}') returning id`)
  psql(`
    insert into part_state_transitions (from_state_id, to_state_id, created_by)
    values ('${init}', '${transit}', '${ownerId}'), ('${transit}', '${arrived}', '${ownerId}')`)

  const a = psql(`
    insert into part_projects (vehicle_label, client_name, created_by)
    values ('${names.projectA}', 'Cliente E2E B8 A', '${ownerId}') returning id`)
  const b = psql(`
    insert into part_projects (vehicle_label, client_name, created_by)
    values ('${names.projectB}', 'Cliente E2E B8 B', '${ownerId}') returning id`)

  const item = (
    project: string,
    description: string,
    state: string,
    extra: string,
  ) =>
    psql(`
      insert into part_items (project_id, description, current_state_id, created_by,
                              container_number, departed_at, eta, price, price_currency)
      values ('${project}', '${description}', '${state}', '${ownerId}', ${extra})
      returning id`)
  const inContainer = `'${container}', '2031-11-01', '2031-12-20', null, 'USD'`
  const arrive1 = item(a, names.arrive1, transit, inContainer)
  const arrive2 = item(a, names.arrive2, transit, inContainer)
  const absent = item(b, names.absent, transit, inContainer)
  const blocked = item(a, names.blocked, init, inContainer)
  const stockA = item(a, names.stockA, init, `null, null, null, 100, 'USD'`)
  const plainA = item(a, names.plainA, init, `null, null, null, 50, 'USD'`)
  const b1 = item(b, names.b1, init, `null, null, null, 40, 'USD'`)

  psql(`
    insert into part_purchases (project_id, item_id, description, total, currency)
    values ('${a}', '${stockA}', 'E2E B8 compra del sobrante', 30, 'USD'),
           ('${a}', null, 'E2E B8 compra suelta de A', 20, 'USD'),
           ('${b}', '${b1}', 'E2E B8 compra del faro', 10, 'USD')`)

  return {
    ownerId,
    states: { init, transit, arrived },
    projects: { a, b },
    items: { arrive1, arrive2, absent, blocked, stockA, plainA, b1 },
    container,
    names,
  }
}

/** Los textos del historial de fases de un repuesto, del más viejo al más nuevo. */
export function partItemHistoryNotes(itemId: string): (string | null)[] {
  const out = psql(`
    select coalesce(json_agg(h.note order by h.changed_at, h.id), '[]'::json)
      from part_item_state_history h where h.item_id = '${itemId}'`)
  return JSON.parse(out) as (string | null)[]
}

export interface StockFacts {
  projectId: string
  stateName: string
  surplusAt: string | null
  surplusNote: string | null
  price: number | null
  currency: string
}

export function stockFacts(itemId: string): StockFacts {
  const out = psql(`
    select json_build_object(
      'projectId', i.project_id, 'stateName', s.name,
      'surplusAt', i.surplus_at, 'surplusNote', i.surplus_note,
      'price', i.price, 'currency', i.price_currency)
      from part_items i join part_states s on s.id = i.current_state_id
     where i.id = '${itemId}'`)
  return JSON.parse(out) as StockFacts
}

/** El proyecto en el que está cada compra ligada a un repuesto, por descripción. */
export function purchaseProjectsOfItem(
  itemId: string,
): { description: string; projectId: string }[] {
  const out = psql(`
    select coalesce(json_agg(json_build_object(
      'description', p.description, 'projectId', p.project_id) order by p.description), '[]'::json)
      from part_purchases p where p.item_id = '${itemId}'`)
  return JSON.parse(out) as { description: string; projectId: string }[]
}

export interface LooseSaleFacts {
  id: string
  kind: string
  label: string
  client: string
  phone: string | null
  vehicleIdNull: boolean
}

/** Las ventas sueltas de un cliente (las crea la app al vender un sobrante). */
export function looseSalesOf(clientName: string): LooseSaleFacts[] {
  const out = psql(`
    select coalesce(json_agg(json_build_object(
      'id', p.id, 'kind', p.kind, 'label', p.vehicle_label, 'client', p.client_name,
      'phone', p.client_phone, 'vehicleIdNull', p.vehicle_id is null) order by p.created_at), '[]'::json)
      from part_projects p where p.kind = 'loose_sale' and p.client_name = '${clientName}'`)
  return JSON.parse(out) as LooseSaleFacts[]
}

/**
 * Pasa un repuesto a stock con la RPC real y la sesión del dueño (la misma ruta que
 * la action), para los tests que no son sobre «pasar a stock».
 */
export function markSurplusAsOwner(
  fixture: { ownerId: string },
  itemId: string,
  note: string,
): void {
  psql(`
    begin;
    select set_config('request.jwt.claims',
      json_build_object('sub', '${fixture.ownerId}', 'role', 'authenticated')::text, true);
    set local role authenticated;
    select public.mark_part_item_surplus('${itemId}'::uuid, '${note.replace(/'/g, "''")}');
    commit;
  `)
}

export interface SupplierFixture {
  companyId: string
  name: string
}

/** Una empresa compartida que es proveedor de dos compras de un proyecto de la fixture. */
export function createSupplierWithPurchases(
  fixture: StockFixture,
): SupplierFixture {
  const name = `E2E B8 proveedor ${Date.now()}`
  const companyId = psql(`
    insert into contact_companies (name, visibility, owner_id)
    values ('${name}', 'shared', '${fixture.ownerId}') returning id`)
  psql(`
    insert into part_purchases (project_id, description, total, currency, supplier_company_id)
    values ('${fixture.projects.a}', 'E2E B8 compra al proveedor 1', 11, 'USD', '${companyId}'),
           ('${fixture.projects.a}', 'E2E B8 compra al proveedor 2', 22, 'BOB', '${companyId}')`)
  return { companyId, name }
}

export function companyExists(companyId: string): boolean {
  return (
    psql(`select count(*) from contact_companies where id = '${companyId}'`) ===
    '1'
  )
}

export function purchaseSupplierIds(projectId: string): (string | null)[] {
  const out = psql(`
    select coalesce(json_agg(p.supplier_company_id order by p.description), '[]'::json)
      from part_purchases p where p.project_id = '${projectId}' and p.description like 'E2E B8 compra al proveedor %'`)
  return JSON.parse(out) as (string | null)[]
}

// ── B9: la configuración del cotizador de repuestos ───────────────────────────

/** Los tipos de pieza propios del spec (el prefijo los limpia, nunca se toca uno del catálogo real). */
const QUOTE_CONFIG_TYPE_PREFIX = 'E2E B9 tipo'

export interface QuoteConfigFixture {
  typeNames: string[]
}

/**
 * La migración de B9 no trae valores, así que el spec arranca con las tres tablas
 * VACÍAS: esta fixture las vacía antes y después (es la base local de pruebas) y crea
 * tres tipos de pieza propios para ponerles caja.
 */
export function createQuoteConfigFixture(): QuoteConfigFixture {
  wipeQuoteConfig()
  const typeNames = [1, 2, 3].map((n) => `${QUOTE_CONFIG_TYPE_PREFIX} ${n}`)
  psql(
    `insert into part_types (name, sort_order) values ${typeNames
      .map((name, i) => `('${name}', ${900 + i})`)
      .join(', ')}`,
  )
  return { typeNames }
}

function wipeQuoteConfig(): void {
  psql(`
    delete from part_quote_lines;
    delete from part_quotes;
    delete from part_type_box_rates;
    delete from part_box_sizes;
    delete from part_logistics_brackets;
    delete from part_quote_settings;
    delete from part_types where name like '${QUOTE_CONFIG_TYPE_PREFIX}%';
  `)
}

/** Limpia y devuelve la configuración del cotizador que trae el seed. */
export function cleanupQuoteConfigFixture(): void {
  wipeQuoteConfig()
  restoreSeedConfig(PART_QUOTE_CONFIG_TABLES)
}

/** Tramos USD ya cargados: [más de, hasta, logística]. */
export function seedQuoteBrackets(
  rows: readonly (readonly [number, number, number])[],
): void {
  psql(
    `insert into part_logistics_brackets (min_cost, max_cost, amount) values ${rows
      .map(([min, max, amount]) => `(${min}, ${max}, ${amount})`)
      .join(', ')}`,
  )
}

export function quoteSettingsInDb(): {
  importFactor: number
  localSurcharge: number
  localRounding: string
}[] {
  const rows = JSON.parse(
    psql(`
      select coalesce(json_agg(json_build_object(
               'importFactor', import_factor, 'localSurcharge', local_surcharge,
               'localRounding', local_rounding)
             order by id), '[]')
        from part_quote_settings
    `),
  ) as { importFactor: number; localSurcharge: number; localRounding: string }[]
  return rows
}

/** Los tamaños de caja estándar, por moneda y monto. */
export function quoteBoxSizesInDb(): {
  amount: number
  currency: string
  isActive: boolean
}[] {
  return JSON.parse(
    psql(`
      select coalesce(json_agg(json_build_object(
               'amount', amount, 'currency', currency, 'isActive', is_active)
             order by currency, amount), '[]')
        from part_box_sizes
    `),
  ) as { amount: number; currency: string; isActive: boolean }[]
}

export interface QuoteBracketFacts {
  minCost: number
  maxCost: number
  amount: number
  currency: string
  isActive: boolean
}

export function quoteBracketsInDb(): QuoteBracketFacts[] {
  return JSON.parse(
    psql(`
      select coalesce(json_agg(json_build_object(
               'minCost', min_cost, 'maxCost', max_cost, 'amount', amount,
               'currency', currency, 'isActive', is_active)
             order by currency, min_cost), '[]')
        from part_logistics_brackets
    `),
  ) as QuoteBracketFacts[]
}

export function quoteBoxesInDb(): {
  typeName: string
  amount: number
  currency: string
}[] {
  return JSON.parse(
    psql(`
      select coalesce(json_agg(json_build_object(
               'typeName', t.name, 'amount', b.amount, 'currency', b.currency)
             order by t.sort_order, b.currency), '[]')
        from part_type_box_rates b
        join part_types t on t.id = b.part_type_id
    `),
  ) as { typeName: string; amount: number; currency: string }[]
}

/**
 * La logística que le toca a un costo en USD: el tramo activo que lo contiene, con el
 * límite superior DENTRO del tramo (`min < costo <= max`). `null` si ninguno.
 */
export function quoteBracketAmountFor(cost: number): number | null {
  const out = psql(`
    select amount from part_logistics_brackets
     where is_active and currency = 'USD'
       and ${cost} > min_cost and ${cost} <= max_cost
  `)
  return out === '' ? null : Number(out)
}

// ── B10b: el cotizador de repuestos (`/cotizaciones-repuestos`) ──────────────

/** Los tipos de pieza van con el sufijo, para que escribir «Parachoque» en un selector salte a ellos. */
const COTIZADOR_SUFFIX = 'E2E B10b'

export interface CotizadorFixture {
  ownerId: string
  /** El proyecto del RAV4, vinculado a un vehículo del inventario. */
  projectId: string
  vehicleId: string
  clientName: string
  /** El nombre de cada fase inicial: la única (nada más en la base) en la que entran los repuestos. */
  stateName: string
  types: {
    parachoque: string
    fender: string
    retrovisor: string
    sinCaja: string
  }
  /**
   * Las bodegas de EEUU de Contactos: dos compartidas (`miami`, `houston`) y una privada que
   * nunca se ofrece, las tres en la categoría «Bodega EEUU» (propósito `bodega_eeuu`).
   */
  warehouses: {
    miami: { id: string; name: string }
    houston: { id: string; name: string }
    privada: { id: string; name: string }
  }
}

/** Los tramos de la planilla: [más de, hasta, logística]. */
export const COTIZADOR_TRAMOS: readonly (readonly [number, number, number])[] =
  [
    [0, 100, 30],
    [100, 300, 40],
    [300, 500, 70],
    [500, 700, 80],
    [700, 1000, 100],
    [1000, 2000, 200],
    [2000, 3000, 300],
    [3000, 4000, 400],
    [4000, 5000, 500],
    [5000, 6000, 600],
  ]

/** Todo lo que un run anterior pudo dejar del cotizador (por si se cortó). */
/** Borra lo del fixture Y la configuración del cotizador entera (el spec arma la suya). */
function wipeCotizadorFixture(): void {
  psql(`
    delete from audit_logs where target_table = 'part_quotes'
      and target_id in (select q.id from part_quotes q
        join part_projects p on p.id = q.project_id where p.client_name like 'E2E B10b%');
    delete from part_quote_lines;
    delete from part_quotes;
    delete from part_type_box_rates;
    delete from part_box_sizes;
    delete from part_logistics_brackets;
    delete from part_quote_settings;
    delete from audit_logs where action = 'part_item_deleted'
      and old_data->>'description' like 'E2E B10b%';
    delete from part_items where project_id in
      (select id from part_projects where client_name like 'E2E B10b%');
    delete from part_projects where client_name like 'E2E B10b%';
    delete from part_states where name like 'E2E B10b%';
    delete from vehicles where lot like 'E2E-B10B-%';
    delete from part_types where name like '% ${COTIZADOR_SUFFIX}';
    delete from contact_companies where name like 'E2E B10c %';
    delete from contact_categories where name like 'E2E B10c %';
  `)
}

/** Limpia el fixture y devuelve lo sembrado que pisó (configuración del cotizador, marca de bodegas, fase inicial). */
export function cleanupCotizadorFixture(): void {
  wipeCotizadorFixture()
  restoreSeedConfig(PART_QUOTE_CONFIG_TABLES)
  restoreSeedColumn('contact_categories', 'purpose_key')
  restoreSeedInitialPartStates()
}

/**
 * El RAV4 de la planilla: un vehículo 2022 TOYOTA RAV4 XLE del inventario con su proyecto
 * y su cliente, UNA fase inicial propia (la base de pruebas no tiene ninguna), y la
 * configuración del cotizador de la planilla: factor ×1,15, recargo 4 % con redondeo al
 * entero, los diez tramos, cajas de 150 (Parachoque), 100 (Fender) y 30 (Retrovisor), un
 * tipo sin caja y los tamaños 20, 40, 50, 60, 100, 150, 200. `configured: false` deja el
 * cotizador sin ninguna versión de factores.
 */
export function createCotizadorFixture(
  options: { configured?: boolean; warehouseCategory?: boolean } = {},
): CotizadorFixture {
  wipeCotizadorFixture()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const stateName = `E2E B10b inicial ${ts}`
  demoteSeedInitialPartStates('E2E B10b')
  psql(`
    insert into part_states (name, sort_order, is_initial, color, created_by)
    values ('${stateName}', 9950, true, '#2563eb', '${ownerId}')`)

  const vehicleState = psql(
    `select id from vehicle_states where is_initial limit 1`,
  )
  const vehicleId = psql(`
    insert into vehicles (lot, name, vin, year, brand, model, current_state_id, created_by)
    values ('E2E-B10B-${ts}', '2022 TOYOTA RAV4 XLE', 'E2EB10BVIN0000001', 2022, 'TOYOTA', 'RAV4',
            '${vehicleState}', '${ownerId}')
    returning id`)
  const clientName = 'E2E B10b Cliente RAV4'
  const projectId = psql(`
    insert into part_projects (vehicle_id, vehicle_label, vin, client_name, created_by)
    values ('${vehicleId}', '2022 TOYOTA RAV4 XLE · E2E-B10B-${ts}', 'E2EB10BVIN0000001',
            '${clientName}', '${ownerId}')
    returning id`)

  const types = {
    parachoque: `Parachoque ${COTIZADOR_SUFFIX}`,
    fender: `Fender ${COTIZADOR_SUFFIX}`,
    retrovisor: `Retrovisor ${COTIZADOR_SUFFIX}`,
    sinCaja: `Sin caja ${COTIZADOR_SUFFIX}`,
  }
  psql(`
    insert into part_types (name, sort_order) values
      ('${types.parachoque}', 9910), ('${types.fender}', 9911),
      ('${types.retrovisor}', 9912), ('${types.sinCaja}', 9913)`)

  if (options.configured !== false) {
    psql(`
      insert into part_quote_settings (import_factor, local_surcharge, local_rounding)
      values (1.15, 0.04, 'integer');
      insert into part_logistics_brackets (min_cost, max_cost, amount) values ${COTIZADOR_TRAMOS.map(
        ([min, max, amount]) => `(${min}, ${max}, ${amount})`,
      ).join(', ')};
      insert into part_type_box_rates (part_type_id, amount)
        select id, 150 from part_types where name = '${types.parachoque}'
        union all select id, 100 from part_types where name = '${types.fender}'
        union all select id, 30 from part_types where name = '${types.retrovisor}';
      insert into part_box_sizes (amount) values (20), (40), (50), (60), (100), (150), (200)`)
  }

  // Las bodegas de Contactos. `warehouseCategory: false` las deja sin categoría marcada: el
  // selector cae a todas las empresas compartidas y avisa.
  const warehouses = {
    miami: { id: '', name: 'E2E B10c Miami' },
    houston: { id: '', name: 'E2E B10c Houston' },
    privada: { id: '', name: 'E2E B10c Privada' },
  }
  // La categoría «Bodega EEUU» de producción ya tiene la marca (es única): se le quita
  // mientras dura el fixture, para que el selector ofrezca sólo las bodegas de la prueba.
  psql(
    `update contact_categories set purpose_key = null where purpose_key = 'bodega_eeuu'`,
  )
  psql(`
    insert into contact_categories (name, sort_order, created_by, purpose_key)
    values ('E2E B10c Bodegas', 9990, '${ownerId}',
            ${options.warehouseCategory === false ? 'null' : "'bodega_eeuu'"});
    insert into contact_companies (name, visibility, owner_id) values
      ('${warehouses.miami.name}', 'shared', '${ownerId}'),
      ('${warehouses.houston.name}', 'shared', '${ownerId}'),
      ('${warehouses.privada.name}', 'private', '${ownerId}');
    insert into contact_company_categories (company_id, category_id)
      select c.id, (select id from contact_categories where name = 'E2E B10c Bodegas')
        from contact_companies c where c.name like 'E2E B10c %'`)
  for (const w of Object.values(warehouses)) {
    w.id = psql(`select id from contact_companies where name = '${w.name}'`)
  }
  return {
    ownerId,
    projectId,
    vehicleId,
    clientName,
    stateName,
    types,
    warehouses,
  }
}

/** La bodega que una cotización guarda, tal como está en la base (`null` = sin elegir). */
export function quoteWarehouseOf(quoteId: string): {
  id: string | null
  name: string | null
} {
  const row = psql(`
    select coalesce(q.warehouse_company_id::text, ''), coalesce(c.name, '')
      from part_quotes q left join contact_companies c on c.id = q.warehouse_company_id
     where q.id = '${quoteId}'`).split('|')
  return { id: row[0] || null, name: row[1] || null }
}

/** Fija la bodega de una cotización sin pasar por la pantalla (como la dejaría el cotizador). */
export function setQuoteWarehouse(quoteId: string, companyId: string): void {
  psql(
    `update part_quotes set warehouse_company_id = '${companyId}' where id = '${quoteId}'`,
  )
}

/** Deja la cotización como si ya se hubiera aceptado (para mirar la pantalla de sólo lectura). */
export function markQuoteAccepted(quoteId: string): void {
  psql(
    `update part_quotes set status = 'accepted', accepted_at = now() where id = '${quoteId}'`,
  )
}

/** La empresa pasa a privada o se borra después de haber sido elegida como bodega. */
export function changeWarehouseCompany(
  companyId: string,
  change: 'private' | 'delete',
): void {
  psql(
    change === 'private'
      ? `update contact_companies set visibility = 'private' where id = '${companyId}'`
      : `delete from contact_companies where id = '${companyId}'`,
  )
}

export interface QuoteLineFacts {
  block: string
  description: string
  cost: number
  logisticsSuggested: number | null
  logisticsUsed: number | null
  boxUsed: number | null
  total: number | null
  hasItem: boolean
}

export interface QuoteFacts {
  id: string
  status: string
  currency: string
  /** El factor de importados que quedó en la foto de la cotización. */
  snapshotFactor: number
  /** La logística del tramo «hasta 700» que quedó en la foto. */
  snapshotBracket700: number | null
  /** La bodega de origen: el nombre de la empresa de Contactos (`null` = sin elegir). */
  warehouse: string | null
  lines: QuoteLineFacts[]
}

/** Las cotizaciones de un proyecto con sus líneas, tal como están en la base. */
export function quotesOfProject(projectId: string): QuoteFacts[] {
  return JSON.parse(
    psql(`
      select coalesce(json_agg(json_build_object(
        'id', q.id, 'status', q.status, 'currency', q.currency,
        'warehouse', (select c.name from contact_companies c where c.id = q.warehouse_company_id),
        'snapshotFactor', (q.config_snapshot->'settings'->>'import_factor')::numeric,
        'snapshotBracket700', (select (b->>'amount')::numeric
            from jsonb_array_elements(q.config_snapshot->'brackets') b
            where (b->>'max_cost')::numeric = 700),
        'lines', (select coalesce(json_agg(json_build_object(
            'block', l.block, 'description', l.description, 'cost', l.cost,
            'logisticsSuggested', l.logistics_suggested, 'logisticsUsed', l.logistics_used,
            'boxUsed', l.box_used, 'total', l.total, 'hasItem', l.part_item_id is not null)
            order by l.position), '[]'::json)
          from part_quote_lines l where l.quote_id = q.id)
      ) order by q.created_at), '[]'::json)
      from part_quotes q where q.project_id = '${projectId}'`),
  ) as QuoteFacts[]
}

/** Cambia el monto de logística del tramo «hasta N» de USD (lo que haría quien configura). */
export function setBracketAmount(maxCost: number, amount: number): void {
  psql(`
    update part_logistics_brackets set amount = ${amount}
     where currency = 'USD' and max_cost = ${maxCost}`)
}

/** Vacía la configuración del cotizador (queda «Falta configurar…»). */
export function clearQuoteSettings(): void {
  psql('delete from part_quote_settings')
}

/** Deja la configuración sólo en USD: borra todo lo de BOB (nada en BOB → «Falta configurar en BOB»). */
export function clearBobConfig(): void {
  psql(`
    delete from part_logistics_brackets where currency = 'BOB';
    delete from part_type_box_rates where currency = 'BOB';
    delete from part_box_sizes where currency = 'BOB'`)
}

/**
 * Una cotización de la planilla ya guardada como borrador, armada con las RPC y las tablas
 * reales **como el dueño** (create_part_quote + las líneas con los montos del motor): importado
 * 600 Parachoque → 920 y 240 Fender con la logística pisada a 80 → 456; local 200 Retrovisor
 * (+ 40 + 30) → 281. Devuelve su id. Es lo que arma la pantalla, sin pasar por ella, para los
 * specs que no son sobre cargarla.
 */
export function seedRavQuote(fx: CotizadorFixture): string {
  const line = (
    position: number,
    block: string,
    description: string,
    typeName: string,
    cost: number,
    logisticsSuggested: number,
    logisticsUsed: number,
    box: number,
    total: number,
  ) => `
    insert into part_quote_lines
      (quote_id, position, block, description, part_type_id, cost,
       logistics_suggested, logistics_used, box_suggested, box_used, total)
    values (:'qid', ${position}, '${block}', '${description}',
            (select id from part_types where name = '${typeName}'), ${cost},
            ${logisticsSuggested}, ${logisticsUsed}, ${box}, ${box}, ${total});`
  const out = psql(`
    begin;
    ${asUser(
      fx.ownerId,
      `select public.create_part_quote('${fx.projectId}', 'USD', null) as qid \\gset
    ${line(0, 'import', 'E2E B10b Parachoque', fx.types.parachoque, 600, 80, 80, 150, 920)}
    ${line(1, 'import', 'E2E B10b Fender', fx.types.fender, 240, 40, 80, 100, 456)}
    ${line(2, 'local', 'E2E B10b Retrovisor', fx.types.retrovisor, 200, 40, 40, 30, 281)}`,
    )}
    commit;
    select id from part_quotes where project_id = '${fx.projectId}' order by created_at desc limit 1;
  `)
  // Las sentencias de la sesión (set_config…) también imprimen una fila: el id es la última.
  return out.split('\n').pop() ?? ''
}

// ── B12: la tarjeta «Repuestos» en la ficha del vehículo ─────────────────────

export interface B12Fixture {
  /** Un vehículo sin proyecto de repuestos (el test de alta le crea uno). */
  empty: { id: string; name: string; lot: string }
  /** Otro, que ningún test llena: para los que sólo miran el «Sin repuestos». */
  bare: { id: string; name: string; lot: string }
  /** Un vehículo con un proyecto CERRADO: 2 repuestos en la fase inicial y 1 en la final. */
  closed: { id: string; name: string; lot: string; projectId: string }
  phases: { init: string; final: string }
}

export function cleanupB12ByPrefix(): void {
  psql(`
    delete from audit_logs where target_id in
      (select id from part_projects where client_name like 'E2E B12%'
         or vehicle_id in (select id from vehicles where lot like 'E2E-B12-%'));
    delete from part_items where project_id in
      (select id from part_projects where client_name like 'E2E B12%'
         or vehicle_id in (select id from vehicles where lot like 'E2E-B12-%'));
    delete from part_projects where client_name like 'E2E B12%'
      or vehicle_id in (select id from vehicles where lot like 'E2E-B12-%');
    delete from part_states where name like 'E2E B12%';
    delete from vehicles where lot like 'E2E-B12-%';
  `)
}

export function createB12Fixture(): B12Fixture {
  cleanupB12ByPrefix()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const phases = {
    init: `E2E B12 inicial ${ts}`,
    final: `E2E B12 final ${ts}`,
  }
  const init = psql(`
    insert into part_states (name, sort_order, is_initial, color, created_by)
    values ('${phases.init}', 9950, true, '#2563eb', '${ownerId}') returning id`)
  const final = psql(`
    insert into part_states (name, sort_order, is_final, color, created_by)
    values ('${phases.final}', 9951, true, '#16a34a', '${ownerId}') returning id`)
  const stateForVehicle = psql(
    `select id from vehicle_states where is_initial limit 1`,
  )
  const vehicle = (kind: string) => {
    const name = `E2E B12 Vehículo ${kind} ${ts}`
    const lot = `E2E-B12-${kind}-${ts}`
    const id = psql(`
      insert into vehicles (lot, name, current_state_id, created_by)
      values ('${lot}', '${name}', '${stateForVehicle}', '${ownerId}') returning id`)
    return { id, name, lot }
  }
  const empty = vehicle('V')
  const bare = vehicle('B')
  const closed = vehicle('C')
  const projectId = psql(`
    insert into part_projects (vehicle_id, vehicle_label, client_name, closed_at, created_by)
    values ('${closed.id}', '${closed.name} · ${closed.lot}', 'E2E B12 Cliente cerrado', now(), '${ownerId}')
    returning id`)
  for (const [description, state] of [
    ['E2E B12 Faro', init],
    ['E2E B12 Espejo', init],
    ['E2E B12 Capó', final],
  ] as const) {
    psql(`
      insert into part_items (project_id, description, current_state_id, created_by)
      values ('${projectId}', '${description}', '${state}', '${ownerId}')`)
  }
  return {
    empty,
    bare,
    closed: { ...closed, projectId },
    phases: { ...phases },
  }
}

/** Cuántos proyectos de repuestos tiene un vehículo (el alta lo limita a uno). */
export function partProjectCountOfVehicle(vehicleId: string): number {
  return Number(
    psql(
      `select count(*) from part_projects where vehicle_id = '${vehicleId}'`,
    ),
  )
}

// ── B11: repuestos en curso en la papelera ───────────────────────────────────

export interface B11Vehicle {
  id: string
  name: string
  lot: string
}

export interface B11Fixture {
  phases: { init: string; final: string }
  /** USA del asesor 1 con dos repuestos en curso: el asesor no puede mandarlo. */
  advisorBlocked: B11Vehicle & { items: string[] }
  /** USA del asesor 1 cuyo único repuesto ya está en la fase final: sí puede. */
  advisorFree: B11Vehicle
  /** USA del owner con cuatro repuestos en curso (se nombran tres y «y 1 más»). */
  ownerWarned: B11Vehicle & { items: string[] }
  /** USA del owner con todos sus repuestos en la fase final: sin aviso. */
  ownerFree: B11Vehicle
  /** Tres candidatos del lote automático (cumplen U1..U8 de la papelera §9.1). */
  bulk: { free: B11Vehicle; late: B11Vehicle; parts: B11Vehicle }
}

/** Todo lo que un run anterior pudo dejar con el prefijo de B11, por si se cortó. */
export function cleanupB11ByPrefix(): void {
  psql(`
    delete from audit_logs where target_id in
      (select id from part_projects where client_name like 'E2E B11%')
      or target_id in (select id from vehicles where lot like 'E2E-B11-%');
    delete from part_items where project_id in
      (select id from part_projects where client_name like 'E2E B11%');
    delete from part_projects where client_name like 'E2E B11%';
    delete from part_states where name like 'E2E B11%';
    delete from vehicles where lot like 'E2E-B11-%';
    delete from trash_batches where summary::text like '%E2E B11%';
  `)
}

/**
 * Dos fases de repuestos propias (la inicial, que no es final, y una final) y siete
 * vehículos de USA con sus proyectos. Aislado del seed: nada de lo que ya existe se
 * toca. Los repuestos llevan su `created_at` a mano: el aviso nombra los primeros por
 * (`created_at`, id) y un `now()` de la transacción los empataría.
 */
export function createB11Fixture(): B11Fixture {
  cleanupB11ByPrefix()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const advisorId = psql(
    `select id from profiles where email = 'asesor1@importadora.bo'`,
  )
  const phases = {
    init: `E2E B11 inicial ${ts}`,
    final: `E2E B11 final ${ts}`,
  }
  const init = psql(`
    insert into part_states (name, sort_order, is_initial, color, created_by)
    values ('${phases.init}', 9970, true, '#2563eb', '${ownerId}') returning id`)
  const final = psql(`
    insert into part_states (name, sort_order, is_final, color, created_by)
    values ('${phases.final}', 9971, true, '#16a34a', '${ownerId}') returning id`)
  const stateForVehicle = psql(
    `select id from vehicle_states where is_initial limit 1`,
  )
  // La fase anterior a la primera de logística: U3 del lote automático.
  const preLogistics = psql(
    `select id from vehicle_states where not is_logistics_phase order by sort_order asc limit 1`,
  )

  const vehicle = (
    kind: string,
    createdBy: string,
    abandoned = false,
  ): B11Vehicle => {
    const name = `E2E B11 Vehículo ${kind} ${ts}`
    const lot = `E2E-B11-${kind}-${ts}`
    const id = abandoned
      ? psql(`
          insert into vehicles
            (lot, name, brand, model, current_state_id, created_by, updated_by,
             auction_end_at, created_at, last_scraped_at)
          values
            ('${lot}', '${name}', 'E2E', 'B11', '${preLogistics}', '${createdBy}', '${createdBy}',
             now() - interval '60 days', now() - interval '90 days', now() - interval '40 days')
          returning id`)
      : psql(`
          insert into vehicles (lot, name, current_state_id, created_by)
          values ('${lot}', '${name}', '${stateForVehicle}', '${createdBy}')
          returning id`)
    return { id, name, lot }
  }
  const project = (v: B11Vehicle, items: [string, string][]): void => {
    const projectId = psql(`
      insert into part_projects (vehicle_id, vehicle_label, client_name, created_by)
      values ('${v.id}', '${v.name}', 'E2E B11 Cliente ${v.lot}', '${ownerId}')
      returning id`)
    items.forEach(([description, state], i) => {
      psql(`
        insert into part_items (project_id, description, current_state_id, created_by, created_at)
        values ('${projectId}', '${description}', '${state}', '${ownerId}',
                now() - interval '10 days' + make_interval(mins => ${i}))`)
    })
  }

  const advisorBlocked = vehicle('A-bloqueado', advisorId)
  const advisorItems = ['E2E B11 Faro', 'E2E B11 Espejo']
  project(
    advisorBlocked,
    advisorItems.map((d) => [d, init] as [string, string]),
  )

  const advisorFree = vehicle('A-libre', advisorId)
  project(advisorFree, [['E2E B11 Parabrisas entregado', final]])

  const ownerWarned = vehicle('O-aviso', ownerId)
  const ownerItems = [
    'E2E B11 Parachoque',
    'E2E B11 Capó',
    'E2E B11 Tapa',
    'E2E B11 Radiador',
  ]
  project(
    ownerWarned,
    ownerItems.map((d) => [d, init] as [string, string]),
  )

  const ownerFree = vehicle('O-libre', ownerId)
  project(ownerFree, [
    ['E2E B11 Alternador entregado', final],
    ['E2E B11 Batería entregada', final],
  ])

  const bulk = {
    free: vehicle('L-libre', ownerId, true),
    late: vehicle('L-tarde', ownerId, true),
    parts: vehicle('L-repuestos', ownerId, true),
  }
  project(bulk.parts, [['E2E B11 Faro del lote', init]])

  return {
    phases,
    advisorBlocked: { ...advisorBlocked, items: advisorItems },
    advisorFree,
    ownerWarned: { ...ownerWarned, items: ownerItems },
    ownerFree,
    bulk,
  }
}

/** Le agrega a un vehículo, por debajo de la app, un repuesto en la fase inicial. */
export function addB11InProgressPart(
  vehicleId: string,
  vehicleName: string,
  description: string,
): void {
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  psql(`
    with p as (
      insert into part_projects (vehicle_id, vehicle_label, client_name, created_by)
      values ('${vehicleId}', '${vehicleName}', 'E2E B11 Cliente tarde', '${ownerId}')
      returning id)
    insert into part_items (project_id, description, current_state_id, created_by)
    select p.id, '${description}', (select id from part_states where name like 'E2E B11 inicial%' limit 1), '${ownerId}'
      from p`)
}

export interface B11Facts {
  trashed: boolean
  projectStillLinked: boolean
  items: number
}

/** Lo que quedó de un vehículo y de su proyecto de repuestos. */
export function b11Facts(vehicleId: string): B11Facts {
  const row = psql(`
    select (select deleted_at is not null from vehicles where id = '${vehicleId}')::text
        || ',' || (select count(*) > 0 from part_projects where vehicle_id = '${vehicleId}')::text
        || ',' || (select count(*) from part_items i join part_projects p on p.id = i.project_id
                    where p.vehicle_id = '${vehicleId}')::text`)
  const [trashed, linked, items] = row.split(',')
  return {
    trashed: trashed === 'true',
    projectStillLinked: linked === 'true',
    items: Number(items),
  }
}

export interface ShowcaseFixture {
  advisorEmail: string
  usaId: string
  chinaId: string
  officeId: string
}

export type ShowcaseTable = 'vehicles' | 'catalog_vehicles' | 'office_vehicles'

/**
 * La vitrina por clave (`vehicles.showcase.write`): un vehículo de cada origen
 * CREADO POR EL DUEÑO, para que `asesor1` —que no los creó— los publique. Los
 * tres nacen fuera del sitio (`is_public = false`) y sin precio público
 * calculado, así que cualquier `public_price_*` que aparezca después lo escribió
 * el recálculo de la action. Aislados del seed: nada de lo que ya existe se toca.
 */
export function createShowcaseFixture(): ShowcaseFixture {
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const stateId = psql(`select id from vehicle_states where is_initial limit 1`)
  const categoryId = psql(
    `select id from catalog_categories order by id limit 1`,
  )
  // El precio público de China es un RANGO sólo si el margen de China es mayor que 0; en
  // producción es 0 (un punto). El spec mide que el rango se recalcula: le da un margen y
  // `cleanupShowcaseFixture` lo devuelve.
  psql(`update web_settings set price_range_slack_china = 0.1 where id = 1`)

  const usaId = psql(`
    insert into vehicles (lot, name, current_state_id, created_by, is_public)
    values ('E2E-VIT-${ts}', 'Vehículo de prueba vitrina USA', '${stateId}', '${ownerId}', false)
    returning id
  `)
  const chinaId = psql(`
    insert into catalog_vehicles (category_id, description, created_by, is_public)
    values ('${categoryId}', 'Vehículo de prueba vitrina China ${ts}', '${ownerId}', false)
    returning id
  `)
  const officeId = psql(`
    insert into office_vehicles (brand, title, created_by, is_public)
    values ('E2E', 'Vehículo de prueba vitrina Oficina ${ts}', '${ownerId}', false)
    returning id
  `)
  return { advisorEmail: 'asesor1@importadora.bo', usaId, chinaId, officeId }
}

export function cleanupShowcaseFixture(fixture: ShowcaseFixture): void {
  psql(`delete from vehicles where id = '${fixture.usaId}'`)
  psql(`delete from catalog_vehicles where id = '${fixture.chinaId}'`)
  psql(`delete from office_vehicles where id = '${fixture.officeId}'`)
  restoreSeedColumn('web_settings', 'price_range_slack_china')
}

export interface ShowcaseRow {
  is_public: boolean
  public_highlight: boolean
  public_price_usd: number | null
  public_price_note: string | null
  public_price_from_usd: number | null
  public_price_to_usd: number | null
  public_price_blue: number | null
  created_by: string | null
  updated_by: string | null
}

/** Las columnas de vitrina y el precio público derivado, leídas como postgres. */
export function showcaseRow(table: ShowcaseTable, id: string): ShowcaseRow {
  // Oficina no tiene override ni nota de precio: su precio público es `price_usd`.
  const override =
    table === 'office_vehicles'
      ? 'null::numeric as public_price_usd, null::text as public_price_note'
      : 'public_price_usd, public_price_note'
  return JSON.parse(
    psql(`
      select row_to_json(t) from (
        select is_public, public_highlight, ${override},
               public_price_from_usd, public_price_to_usd, public_price_blue,
               created_by, updated_by
          from ${table} where id = '${id}'
      ) t
    `),
  ) as ShowcaseRow
}

/** Quita o devuelve `vehicles.showcase.write` al rol de sistema `advisor`. */
export function setAdvisorShowcaseKey(granted: boolean): void {
  if (granted) {
    psql(`
      insert into role_permissions (role_id, permission_key)
      select id, 'vehicles.showcase.write' from roles where key = 'advisor'
      on conflict do nothing
    `)
    return
  }
  psql(`
    delete from role_permissions
     where permission_key = 'vehicles.showcase.write'
       and role_id = (select id from roles where key = 'advisor')
  `)
}

/** Manda el vehículo a la papelera como lo marca la base (el CHECK de par pide la tanda). */
export function trashShowcaseVehicle(table: ShowcaseTable, id: string): void {
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const batchId = psql(`
    insert into trash_batches (kind, created_by, purge_after)
    values ('single', '${ownerId}', now() + interval '30 days')
    returning id
  `)
  psql(`
    update ${table}
       set deleted_at = now(), deleted_by = '${ownerId}', trash_batch_id = '${batchId}'
     where id = '${id}'
  `)
}

// ── F1: las reglas de un flujo y el umbral de demora ─────────────────────────

export interface DemoraFixture {
  /** Cuántos vehículos quedan trabados con el umbral por defecto de la semilla. */
  stalled: number
}

const DEMORA_PREFIX = 'E2E-F1'

/**
 * Crea N vehículos en una fase de logística, entre 20 y 20+N-1 días en su fase actual: con el valor
 * por defecto de la semilla (15 días) quedan los N trabados, y nada más lo está (el seed no trae
 * vehículos). Así el número que deben dar el cron, el dashboard y el panel de Medición es
 * exactamente N. Parte de «USA sin fila en flow_settings» (la alerta nace encendida); el seed trae
 * la suya y `cleanupDemoraFixture` la devuelve.
 */
export function createDemoraFixture(n = 6): DemoraFixture {
  cleanupDemoraFixture()
  psql(`delete from flow_settings where flow_key = 'usa'`)
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  // Una fase de logística activa y no final que use el umbral por defecto (sin umbral propio).
  const phaseId = psql(`
    select id from vehicle_states
     where is_logistics_phase and is_active and not is_final and stale_after_days is null
     order by sort_order limit 1`)
  for (let i = 1; i <= n; i++) {
    const vehicleId = psql(`
      insert into vehicles (lot, name, current_state_id, created_by)
      values ('${DEMORA_PREFIX}-${i}', 'E2E F1 Vehículo ${i}', '${phaseId}', '${ownerId}')
      returning id`)
    psql(`
      delete from vehicle_state_history where vehicle_id = '${vehicleId}';
      insert into vehicle_state_history (vehicle_id, to_state_id, changed_by, changed_at)
      values ('${vehicleId}', '${phaseId}', '${ownerId}', now() - ${19 + i} * interval '1 day')`)
  }
  return { stalled: n }
}

/** Borra los vehículos de la prueba y devuelve la fila de `flow_settings` que trae el seed. */
export function cleanupDemoraFixture(): void {
  psql(`delete from notifications where type = 'vehicle_stalled'`)
  psql(`
    delete from vehicle_state_history
     where vehicle_id in (select id from vehicles where lot like '${DEMORA_PREFIX}-%');
    delete from vehicles where lot like '${DEMORA_PREFIX}-%';
    delete from flow_settings where flow_key = 'usa';
  `)
  restoreSeedConfig(['flow_settings'])
}

/** Los nombres de las fases de USA marcadas para la vitrina del sitio, en el orden de la cadena. */
export function showcaseMarkedPhaseNames(): string[] {
  const out = psql(
    `select name from vehicle_states where is_public_listing order by sort_order, name`,
  )
  return out ? out.split('\n') : []
}

/** Corre el cron de demora y devuelve a cuántos vehículos distintos avisó. */
export function runStalledCron(): number {
  psql(`delete from notifications where type = 'vehicle_stalled'`)
  psql(`select notify_stalled_logistics_vehicles()`)
  return Number(
    psql(
      `select count(distinct ref_id) from notifications where type = 'vehicle_stalled'`,
    ),
  )
}

/** `flow_settings.stale_alert` de USA; `null` = el flujo todavía no tiene fila. */
export function usaStaleAlertInDb(): boolean | null {
  const v = psql(`select stale_alert from flow_settings where flow_key = 'usa'`)
  return v === '' ? null : v === 't'
}

/**
 * R1 de `docs/flujos-por-origen.md`: deja al rol `owner` como único portador de
 * una clave protegida (se la quita a `admin`), para ver que la pantalla de roles
 * deshabilita ese interruptor. Devuelve si `admin` la tenía, para restituirla
 * exacta: `rbac-smoke` se mide sobre una base sin residuo.
 */
export function removeAdminKey(permissionKey: string): boolean {
  const had =
    psql(`
      select count(*) from role_permissions rp join roles r on r.id = rp.role_id
       where r.key = 'admin' and rp.permission_key = '${permissionKey}'
    `) === '1'
  psql(`
    delete from role_permissions rp using roles r
     where r.id = rp.role_id and r.key = 'admin'
       and rp.permission_key = '${permissionKey}'
  `)
  return had
}

export function restoreAdminKey(permissionKey: string, had: boolean): void {
  if (!had) {
    return
  }
  psql(`
    insert into role_permissions (role_id, permission_key)
    select id, '${permissionKey}' from roles where key = 'admin'
    on conflict do nothing
  `)
}

// ── T1: la oferta de transporte de un flujo ──────────────────────────────────

export interface TransporteFixture {
  proyecto: ProyectoFixture
  /** Un vehículo USA con transporte guardado FUERA de toda oferta, y otro sin transporte. */
  vehicles: { withData: string; empty: string }
  /** Puertos propios de la prueba (por nombre): dos disponibles y uno que no lo está. */
  ports: { houston: string; savannah: string; sanAntonio: string }
  /** Dos navieras compartidas propias de la prueba. */
  carriers: { a: string; old: string }
}

const T1_PORTS = {
  houston: 'E2E T1 Port of Houston',
  savannah: 'E2E T1 Port of Savannah',
  sanAntonio: 'E2E T1 Puerto de San Antonio',
}
const T1_FLOW_TABLES = [
  'flow_settings',
  'flow_transport_ports',
  'flow_transport_carriers',
] as const

/** Lo que un run anterior de T1 pudo dejar: la oferta (la de producción incluida: el spec parte de «sin oferta»), sus auditorías, vehículos, puertos y empresas. */
function wipeTransporteByPrefix(): void {
  psql(`
    delete from flow_transport_ports;
    delete from flow_transport_carriers;
    delete from flow_settings where flow_key in ('usa', 'parts', 'china');
    delete from audit_logs where action = 'flow_transport_offer_updated';
    delete from vehicle_transport where vehicle_id in (select id from vehicles where lot like 'E2E-T1-%');
    delete from vehicles where lot like 'E2E-T1-%';
    delete from contact_companies where name like 'E2E T1 %';
    delete from ports where name like 'E2E T1 %';
  `)
}

/** Limpia lo de T1 y devuelve la oferta de transporte que trae el seed. */
export function cleanupTransporteByPrefix(): void {
  wipeTransporteByPrefix()
  restoreSeedConfig(T1_FLOW_TABLES)
}

export function createTransporteFixture(): TransporteFixture {
  wipeTransporteByPrefix()
  const proyecto = createProyectoFixture()
  const ts = Date.now()
  const ownerId = proyecto.ownerId
  const ports = T1_PORTS
  const portIds = {
    houston: psql(`
      insert into ports (name, country, latitude, longitude, is_available, color, created_by)
      values ('${ports.houston}', 'Estados Unidos', 29.7464, -95.2678, true, '#fdba74', '${ownerId}') returning id`),
    savannah: psql(`
      insert into ports (name, country, latitude, longitude, is_available, color, created_by)
      values ('${ports.savannah}', 'Estados Unidos', 32.1306, -81.1478, true, '#fb923c', '${ownerId}') returning id`),
    sanAntonio: psql(`
      insert into ports (name, country, latitude, longitude, is_available, color, created_by)
      values ('${ports.sanAntonio}', 'Chile', -33.5934, -71.6123, false, '#94a3b8', '${ownerId}') returning id`),
  }
  const portId = (name: string) =>
    ({
      [ports.houston]: portIds.houston,
      [ports.savannah]: portIds.savannah,
      [ports.sanAntonio]: portIds.sanAntonio,
    })[name] as string
  const carriers = {
    a: `E2E T1 Naviera A ${ts}`,
    old: `E2E T1 Naviera vieja ${ts}`,
  }
  const carrierA = psql(`
    insert into contact_companies (name, visibility, owner_id)
    values ('${carriers.a}', 'shared', '${ownerId}') returning id`)
  const carrierOld = psql(`
    insert into contact_companies (name, visibility, owner_id)
    values ('${carriers.old}', 'shared', '${ownerId}') returning id`)
  // El editor de la oferta lista las navieras de la categoría marcada «naviera» (en producción
  // existe): las dos navieras de la prueba entran en ella.
  psql(`
    insert into contact_company_categories (company_id, category_id)
    select c.id, k.id from contact_companies c, contact_categories k
     where c.id in ('${carrierA}', '${carrierOld}') and k.purpose_key = 'naviera'`)

  const stateForVehicle = psql(
    `select id from vehicle_states where is_initial limit 1`,
  )
  const withData = psql(`
    insert into vehicles (lot, name, current_state_id, created_by)
    values ('E2E-T1-D-${ts}', 'E2E T1 Vehículo con transporte ${ts}', '${stateForVehicle}', '${ownerId}')
    returning id`)
  const empty = psql(`
    insert into vehicles (lot, name, current_state_id, created_by)
    values ('E2E-T1-E-${ts}', 'E2E T1 Vehículo sin transporte ${ts}', '${stateForVehicle}', '${ownerId}')
    returning id`)
  // Transporte guardado con un puerto de origen NO DISPONIBLE y la naviera «vieja»: lo
  // que la oferta, cuando exista, no va a incluir.
  psql(`
    insert into vehicle_transport (vehicle_id, carrier_company_id, origin_port_id, destination_port_id, updated_by)
    values ('${withData}', '${carrierOld}', '${portId(ports.sanAntonio)}', '${portId(ports.savannah)}', '${ownerId}')`)
  // El repuesto «Faro» del proyecto, con el mismo origen no disponible y la misma naviera.
  psql(`
    update part_items
       set origin_port_id = '${portId(ports.sanAntonio)}', carrier_company_id = '${carrierOld}'
     where id = '${proyecto.items.faro}'`)

  return { proyecto, vehicles: { withData, empty }, ports, carriers }
}

export function cleanupTransporteFixture(): void {
  cleanupTransporteByPrefix()
  cleanupProyectoByPrefix()
}

export interface FlowOfferFacts {
  origin: string[]
  destination: string[]
  carriers: string[]
  shareFrom: string | null
}

/** La oferta de un flujo tal como está en la base (por nombre, ordenada). */
export function flowOfferFacts(flow: 'usa' | 'parts'): FlowOfferFacts {
  const names = (sql: string) => {
    const out = psql(sql)
    return out ? out.split('\n') : []
  }
  const ports = (role: string) =>
    names(`
      select p.name from flow_transport_ports f join ports p on p.id = f.port_id
       where f.flow_key = '${flow}' and f.role = '${role}' order by p.name`)
  return {
    origin: ports('origin'),
    destination: ports('destination'),
    carriers: names(`
      select c.name from flow_transport_carriers f join contact_companies c on c.id = f.company_id
       where f.flow_key = '${flow}' order by c.name`),
    shareFrom:
      psql(
        `select coalesce(transport_offer_from, '') from flow_settings where flow_key = '${flow}'`,
      ) || null,
  }
}

export function flowOfferAuditCount(): number {
  return Number(
    psql(
      `select count(*) from audit_logs where action = 'flow_transport_offer_updated'`,
    ),
  )
}

/** El transporte de un vehículo, por nombre. */
export function vehicleTransportFacts(vehicleId: string): {
  origin: string | null
  destination: string | null
  carrier: string | null
} {
  const out = psql(`
    select coalesce(po.name, '') || '|' || coalesce(pd.name, '') || '|' || coalesce(c.name, '')
      from vehicle_transport t
      left join ports po on po.id = t.origin_port_id
      left join ports pd on pd.id = t.destination_port_id
      left join contact_companies c on c.id = t.carrier_company_id
     where t.vehicle_id = '${vehicleId}'`)
  const [origin = '', destination = '', carrier = ''] = out.split('|')
  return {
    origin: origin || null,
    destination: destination || null,
    carrier: carrier || null,
  }
}

/** El puerto de origen y la naviera de un repuesto, por nombre. */
export function partItemTransportFacts(itemId: string): {
  origin: string | null
  carrier: string | null
} {
  const out = psql(`
    select coalesce(po.name, '') || '|' || coalesce(c.name, '')
      from part_items i
      left join ports po on po.id = i.origin_port_id
      left join contact_companies c on c.id = i.carrier_company_id
     where i.id = '${itemId}'`)
  const [origin = '', carrier = ''] = out.split('|')
  return { origin: origin || null, carrier: carrier || null }
}

// ── T2: un repuesto viaja con su vehículo ────────────────────────────────────

export interface ViajaFixture {
  proyecto: ProyectoFixture
  /** El repuesto del proyecto con vehículo (el que viaja), y el del externo (que no puede). */
  items: { guardabarros: string; faroExterno: string }
  /** El contenedor del vehículo, y la grafía propia del repuesto externo (otra, a propósito). */
  container: string
  ownContainerSpelling: string
  carrierName: string
  /** Los puertos del transporte del vehículo (propios de la prueba). */
  portNames: { origin: string; destination: string }
}

export function cleanupViajaByPrefix(): void {
  psql(`
    delete from vehicle_transport where vehicle_id in (select id from vehicles where lot like 'E2E-B4B-%');
    delete from contact_companies where name like 'E2E T2 %';
    delete from ports where name like 'E2E T2 %';
  `)
}

export function createViajaFixture(): ViajaFixture {
  cleanupViajaByPrefix()
  const proyecto = createProyectoFixture()
  const ts = Date.now()
  const ownerId = proyecto.ownerId
  const carrierName = `E2E T2 Naviera ${ts}`
  const container = 'E2E-T2-CONT1'
  const ownContainerSpelling = ' e2e-t2-cont1'
  const carrierId = psql(`
    insert into contact_companies (name, visibility, owner_id)
    values ('${carrierName}', 'shared', '${ownerId}') returning id`)
  // Puertos propios de la prueba (el seed trae los de producción, con otros nombres).
  const port = (name: string, lat: number, lng: number) =>
    psql(`
      insert into ports (name, country, latitude, longitude, is_available, color, created_by)
      values ('E2E T2 ${name}', 'Estados Unidos', ${lat}, ${lng}, true, '#f97316', '${ownerId}')
      returning id`)
  const originPort = port('Houston', 29.7464, -95.2678)
  const destinationPort = port('Savannah', 32.1306, -81.1478)
  const portNames = { origin: 'E2E T2 Houston', destination: 'E2E T2 Savannah' }
  // Con la configuración real la fase inicial («En subasta») no deja asignar contenedor
  // (`vehicle_container_window`): el vehículo vive en una fase que sí.
  psql(`
    update vehicles
       set current_state_id = (select id from vehicle_states
                                where allows_container_assignment and not is_final
                                order by sort_order limit 1)
     where id = '${proyecto.vehicles.live}'`)
  // El vehículo vivo del proyecto «linked» tiene su transporte cargado.
  psql(`
    insert into vehicle_transport
      (vehicle_id, carrier_company_id, origin_port_id, destination_port_id, container_number, departed_at, eta, updated_by)
    values ('${proyecto.vehicles.live}', '${carrierId}', '${originPort}',
            '${destinationPort}', '${container}', '2031-01-05', '2031-01-20', '${ownerId}')`)
  const guardabarros = psql(`
    insert into part_items (project_id, description, current_state_id, created_by)
    values ('${proyecto.projects.linked}', 'E2E T2 Guardabarros', '${proyecto.states.init}', '${ownerId}')
    returning id`)
  // El repuesto del proyecto externo: propio, con el mismo contenedor escrito distinto.
  psql(`
    update part_items
       set container_number = '${ownContainerSpelling}', eta = '2031-02-01', departed_at = '2031-01-10'
     where id = '${proyecto.items.faro}'`)
  // La fase «otro» pide el contenedor: es lo que mide «se cumple con el heredado».
  psql(`
    insert into part_state_requirements (state_id, kind, field_key, is_blocking, created_by)
    values ('${proyecto.states.other}', 'field', 'item.container_number', true, '${ownerId}')`)
  return {
    proyecto,
    items: { guardabarros, faroExterno: proyecto.items.faro },
    container,
    ownContainerSpelling,
    carrierName,
    portNames,
  }
}

export function cleanupViajaFixture(): void {
  cleanupViajaByPrefix()
  cleanupProyectoByPrefix()
}

/** `transport_follows` y las seis columnas PROPIAS de un repuesto, por nombre. */
export function partItemOwnTransport(itemId: string): {
  follows: string
  carrier: string | null
  origin: string | null
  destination: string | null
  container: string | null
  departed: string | null
  eta: string | null
} {
  const out = psql(`
    select i.transport_follows || '|' || coalesce(c.name, '') || '|' || coalesce(po.name, '') || '|' ||
           coalesce(pd.name, '') || '|' || coalesce(i.container_number, '') || '|' ||
           coalesce(i.departed_at::text, '') || '|' || coalesce(i.eta::text, '')
      from part_items i
      left join contact_companies c on c.id = i.carrier_company_id
      left join ports po on po.id = i.origin_port_id
      left join ports pd on pd.id = i.destination_port_id
     where i.id = '${itemId}'`)
  const [
    follows = '',
    carrier = '',
    origin = '',
    destination = '',
    container = '',
    departed = '',
    eta = '',
  ] = out.split('|')
  return {
    follows,
    carrier: carrier || null,
    origin: origin || null,
    destination: destination || null,
    container: container || null,
    departed: departed || null,
    eta: eta || null,
  }
}

/** Cambia la llegada estimada del transporte de un vehículo (lo que haría su ficha). */
export function setVehicleTransportEta(vehicleId: string, eta: string): void {
  psql(
    `update vehicle_transport set eta = '${eta}' where vehicle_id = '${vehicleId}'`,
  )
}

/**
 * E1 de `docs/flujos-por-origen.md` (§3.2): una espera insertada A MANO —sin la RPC—
 * en todas las fases que se ven en pantalla, bloqueante, para que ningún lector
 * pueda ignorarla por no estar cargada:
 *
 *  · cada fase de USA de la semilla espera a la fase de destino de la fixture de
 *    repuestos (`createProyectoFixture`);
 *  · cada fase de la fixture de repuestos espera a la fase de USA de menor orden.
 *
 * Devuelve cuántas filas escribió de cada lado. Las fases `E2E …` de otros specs
 * quedan afuera: una fase con una espera que la nombra no se borra (es el punto de E1).
 */
export function insertWaitsByHand(fx: ProyectoFixture): {
  vehicleSide: number
  partSide: number
} {
  const out = psql(`
    with v as (
      insert into vehicle_state_requirements (state_id, kind, wait_part_state_id, is_blocking, created_by)
      select id, 'wait', '${fx.states.dest}', true, '${fx.ownerId}'
        from vehicle_states where name not like 'E2E%'
      returning 1),
    p as (
      insert into part_state_requirements (state_id, kind, wait_vehicle_state_id, is_blocking, created_by)
      select s, 'wait', (select id from vehicle_states where name not like 'E2E%' order by sort_order, id limit 1),
             true, '${fx.ownerId}'
        from unnest(array['${fx.states.init}', '${fx.states.dest}', '${fx.states.other}', '${fx.states.final}']::uuid[]) s
      returning 1)
    select (select count(*) from v) || ',' || (select count(*) from p)`)
  const [vehicleSide, partSide] = out.split(',').map(Number)
  return { vehicleSide: vehicleSide ?? 0, partSide: partSide ?? 0 }
}

/** Quita todas las esperas (antes de borrar las fases de la fixture: la FK es RESTRICT). */
export function deleteWaitsByHand(): void {
  psql(`
    delete from vehicle_state_requirements where kind = 'wait';
    delete from part_state_requirements where kind = 'wait';`)
}

export function waitCounts(): { vehicleSide: number; partSide: number } {
  const out = psql(`
    select (select count(*) from vehicle_state_requirements where kind = 'wait')
        || ',' || (select count(*) from part_state_requirements where kind = 'wait')`)
  const [vehicleSide, partSide] = out.split(',').map(Number)
  return { vehicleSide: vehicleSide ?? 0, partSide: partSide ?? 0 }
}

// ── E2: las esperas se evalúan (docs/flujos-por-origen.md §3.2–§3.6) ──────────

export interface EsperasFixture {
  ownerId: string
  adminId: string
  projectId: string
  vehicleId: string
  vehicleName: string
  lot: string
  carrierId: string
  states: {
    vOrigin: string
    vDest: string
    vEntrega: string
    pInit: string
    pInstalado: string
    pListo: string
  }
  names: {
    vOrigin: string
    vDest: string
    vEntrega: string
    pInstalado: string
    pListo: string
  }
  items: { arrived1: string; arrived2: string; pending: string }
  /** Descripción de un repuesto: NO tiene que verla quien no lee repuestos. */
  secretDescription: string
}

/** Todo lo que un run anterior pudo dejar con el prefijo de E2, por si se cortó. */
export function cleanupEsperasByPrefix(): void {
  psql(`
    delete from vehicle_state_requirements where state_id in
      (select id from vehicle_states where name like 'E2E Esp%');
    delete from part_state_requirements where state_id in
      (select id from part_states where name like 'E2E Esp%');
    delete from audit_logs where action in ('part_item_state_changed', 'vehicle_state_changed')
      and (new_data->>'state_name' like 'E2E Esp%' or old_data->>'state_name' like 'E2E Esp%'
        or target_id in (select id from vehicles where lot like 'E2E-ESP-%'));
    delete from part_items where project_id in
      (select id from part_projects where client_name like 'E2E Esp%');
    delete from part_projects where client_name like 'E2E Esp%';
    delete from vehicle_transport where vehicle_id in (select id from vehicles where lot like 'E2E-ESP-%');
    delete from vehicle_state_history where vehicle_id in (select id from vehicles where lot like 'E2E-ESP-%');
    delete from vehicles where lot like 'E2E-ESP-%';
    delete from part_states where name like 'E2E Esp%';
    delete from vehicle_states where name like 'E2E Esp%';
    delete from contact_companies where name like 'E2E Esp%';
  `)
}

/**
 * Una historia con las dos esperas, una en cada sentido:
 *
 *  · un vehículo en «origen» (fase de la cadena) y un proyecto de repuestos vinculado, con
 *    tres repuestos: dos YA en «Instalado» (con historial) y uno todavía en la fase inicial;
 *  · «destino» (USA) espera —bloqueante— a que los repuestos lleguen a «Instalado», y además
 *    pide la naviera (un DATO): el selector tiene que mostrar las dos cosas antes de confirmar;
 *  · «Listo» (Repuestos) espera —bloqueante— a que el vehículo llegue a «destino».
 *
 * No hay deadlock: el repuesto pendiente llega a «Instalado» (sin esperas) y recién después, con
 * el vehículo ya en «destino», pasa a «Listo».
 */
export function createEsperasFixture(): EsperasFixture {
  cleanupEsperasByPrefix()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const adminId = adminUserId()
  const names = {
    vOrigin: `E2E Esp V origen ${ts}`,
    vDest: `E2E Esp V destino ${ts}`,
    vEntrega: `E2E Esp V entrega ${ts}`,
    pInstalado: `E2E Esp Instalado ${ts}`,
    pListo: `E2E Esp Listo ${ts}`,
  }
  const vOrigin = psql(`
    insert into vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase, color)
    values ('${names.vOrigin}', '{owner,admin}', '${ownerId}', 9880, true, '#2563eb') returning id`)
  const vDest = psql(`
    insert into vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase, color)
    values ('${names.vDest}', '{owner,admin}', '${ownerId}', 9881, true, '#16a34a') returning id`)
  psql(`
    insert into vehicle_state_transitions (from_state_id, to_state_id, allowed_roles, created_by)
    values ('${vOrigin}', '${vDest}', null, '${ownerId}')`)
  // Una fase FUERA de la cadena (el explicador sólo deja abrir el detalle de las de fuera) que
  // sólo avisa: espera a «Instalado» sin bloquear.
  const vEntrega = psql(`
    insert into vehicle_states (name, allowed_roles, created_by, sort_order, color)
    values ('${names.vEntrega}', '{owner,admin}', '${ownerId}', 9890, '#7c3aed') returning id`)

  const pInit = psql(`
    insert into part_states (name, sort_order, is_initial, color, created_by)
    values ('E2E Esp P inicial ${ts}', 9880, true, '#2563eb', '${ownerId}') returning id`)
  const pInstalado = psql(`
    insert into part_states (name, sort_order, color, created_by)
    values ('${names.pInstalado}', 9881, '#d97706', '${ownerId}') returning id`)
  const pListo = psql(`
    insert into part_states (name, sort_order, color, created_by)
    values ('${names.pListo}', 9882, '#16a34a', '${ownerId}') returning id`)
  psql(`
    insert into part_state_transitions (from_state_id, to_state_id, created_by)
    values ('${pInit}', '${pInstalado}', '${ownerId}'), ('${pInstalado}', '${pListo}', '${ownerId}')`)

  // Las dos esperas (bloqueantes) y el dato que pide «destino».
  psql(`
    insert into vehicle_state_requirements (state_id, kind, wait_part_state_id, is_blocking, created_by)
    values ('${vDest}', 'wait', '${pInstalado}', true, '${ownerId}');
    insert into vehicle_state_requirements (state_id, kind, field_key, is_blocking, created_by)
    values ('${vDest}', 'field', 'transport.carrier', true, '${ownerId}');
    insert into part_state_requirements (state_id, kind, wait_vehicle_state_id, is_blocking, created_by)
    values ('${pListo}', 'wait', '${vDest}', true, '${ownerId}');
    insert into vehicle_state_requirements (state_id, kind, wait_part_state_id, is_blocking, created_by)
    values ('${vEntrega}', 'wait', '${pInstalado}', false, '${ownerId}')`)

  const carrierId = psql(`
    insert into contact_companies (name, visibility, owner_id)
    values ('E2E Esp Naviera ${ts}', 'shared', '${ownerId}') returning id`)

  const lot = `E2E-ESP-${ts}`
  const vehicleName = `E2E Esp Vehículo ${ts}`
  const vehicleId = psql(`
    insert into vehicles (lot, name, current_state_id, created_by)
    values ('${lot}', '${vehicleName}', '${vOrigin}', '${ownerId}') returning id`)
  // La entrada a «origen» es de hace tres años: la bandeja ordena por antigüedad y muestra sólo
  // las primeras filas de cada grupo; así la del vehículo de la fixture es la primera.
  psql(`
    insert into vehicle_state_history (vehicle_id, from_state_id, to_state_id, changed_by, changed_at)
    values ('${vehicleId}', null, '${vOrigin}', '${ownerId}', now() - interval '3 years')`)
  const projectId = psql(`
    insert into part_projects (vehicle_id, vehicle_label, client_name, created_by)
    values ('${vehicleId}', '${vehicleName}', 'E2E Esp Cliente', '${ownerId}') returning id`)

  const secretDescription = `E2E Esp descripción secreta ${ts}`
  const item = (description: string, state: string) =>
    psql(`
      insert into part_items (project_id, description, current_state_id, created_by)
      values ('${projectId}', '${description}', '${state}', '${ownerId}') returning id`)
  const arrived1 = item(`${secretDescription} A`, pInstalado)
  const arrived2 = item(`${secretDescription} B`, pInstalado)
  const pending = item(`${secretDescription} C`, pInit)
  psql(`
    insert into part_item_state_history (item_id, from_state_id, to_state_id, changed_by)
    values ('${arrived1}', '${pInit}', '${pInstalado}', '${ownerId}'),
           ('${arrived2}', '${pInit}', '${pInstalado}', '${ownerId}')`)

  return {
    ownerId,
    adminId,
    projectId,
    vehicleId,
    vehicleName,
    lot,
    carrierId,
    states: { vOrigin, vDest, vEntrega, pInit, pInstalado, pListo },
    names,
    items: { arrived1, arrived2, pending },
    secretDescription,
  }
}

export function cleanupEsperasFixture(): void {
  cleanupEsperasByPrefix()
}

/** La naviera del vehículo cargada «a mano»: cumple el dato que pide «destino». */
export function setEsperasCarrier(fx: EsperasFixture): void {
  psql(`
    insert into vehicle_transport (vehicle_id, carrier_company_id, updated_by)
    values ('${fx.vehicleId}', '${fx.carrierId}', '${fx.ownerId}')
    on conflict (vehicle_id) do update set carrier_company_id = excluded.carrier_company_id`)
}

/** El repuesto pendiente llega a «Instalado», por la RPC real (como el dueño). */
export function arrivePendingItem(fx: EsperasFixture): void {
  psql(`
    select set_config('request.jwt.claims',
      json_build_object('sub', '${fx.ownerId}', 'role', 'authenticated')::text, false);
    set role authenticated;
    select public.change_part_item_state('${fx.items.pending}', '${fx.states.pInstalado}', 'e2e');
    reset role;`)
}

/** Un repuesto intenta pasar a una fase, por la RPC real (como el dueño): `ok` o el mensaje. */
export function tryMovePartItem(
  fx: EsperasFixture,
  itemId: string,
  toStateId: string,
): string {
  return psql(`
    create function pg_temp.try_move(p_uid uuid, p_item uuid, p_to uuid) returns text
    language plpgsql as $f$
    declare v text;
    begin
      perform set_config('request.jwt.claims',
        json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        perform public.change_part_item_state(p_item, p_to, 'e2e');
        v := 'ok';
      exception when others then
        v := sqlerrm;
      end;
      execute 'reset role';
      return v;
    end $f$;
    select pg_temp.try_move('${fx.ownerId}', '${itemId}', '${toStateId}')`)
}

/**
 * Quita `parts.project.read` al rol de sistema admin (y lo devuelve con `restore`): un admin
 * que no lee repuestos. Dentro del test, no en una transacción: hay que volver a ponerlo.
 */
export function removeAdminPartsRead(): void {
  psql(`
    delete from role_permissions
     where permission_key = 'parts.project.read'
       and role_id = (select id from roles where key = 'admin')`)
}

export function restoreAdminPartsRead(): void {
  psql(`
    insert into role_permissions (role_id, permission_key)
    select id, 'parts.project.read' from roles where key = 'admin'
    on conflict do nothing`)
}

/** El vehículo de la fixture pasa a «destino» por la RPC real (como el dueño): `ok` o el mensaje. */
export function tryMoveEsperasVehicle(
  fx: EsperasFixture,
  toStateId: string,
): string {
  return psql(`
    create function pg_temp.try_move_vehicle(p_uid uuid, p_vehicle uuid, p_to uuid) returns text
    language plpgsql as $f$
    declare v text;
    begin
      perform set_config('request.jwt.claims',
        json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        perform public.change_vehicle_state(p_vehicle, p_to, 'e2e');
        v := 'ok';
      exception when others then
        v := sqlerrm;
      end;
      execute 'reset role';
      return v;
    end $f$;
    select pg_temp.try_move_vehicle('${fx.ownerId}', '${fx.vehicleId}', '${toStateId}')`)
}

// ── E3: la pantalla de las esperas (docs/flujos-por-origen.md §3.7) ───────────

export interface PantallaFixture {
  ownerId: string
  /** Dos fases de USA de la cadena y dos de Repuestos, todas de prueba y sin ningún vehículo. */
  states: { vAlfa: string; vBeta: string; pAlfa: string; pBeta: string }
  names: { vAlfa: string; vBeta: string; pAlfa: string; pBeta: string }
}

/** Todo lo que un run anterior pudo dejar con el prefijo de E3, por si se cortó. */
export function cleanupPantallaByPrefix(): void {
  psql(`
    delete from vehicle_state_requirements where state_id in
      (select id from vehicle_states where name like 'E2E Pant%')
       or wait_part_state_id in (select id from part_states where name like 'E2E Pant%');
    delete from part_state_requirements where state_id in
      (select id from part_states where name like 'E2E Pant%')
       or wait_vehicle_state_id in (select id from vehicle_states where name like 'E2E Pant%');
    delete from audit_logs
     where target_table in ('vehicle_state_requirements', 'part_state_requirements')
       and (new_data->>'name' like '%E2E Pant%' or old_data->>'name' like '%E2E Pant%');
    delete from part_states where name like 'E2E Pant%';
    delete from vehicle_states where name like 'E2E Pant%';
  `)
}

export function createPantallaFixture(): PantallaFixture {
  cleanupPantallaByPrefix()
  // Las pantallas cuentan «quién espera a este flujo»: el seed trae una espera de USA hacia
  // Repuestos; el spec parte de «ninguna» y `cleanupPantallaFixture` la devuelve.
  setAsideUsaWaitsOnParts()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const names = {
    vAlfa: `E2E Pant V alfa ${ts}`,
    vBeta: `E2E Pant V beta ${ts}`,
    pAlfa: `E2E Pant P alfa ${ts}`,
    pBeta: `E2E Pant P beta ${ts}`,
  }
  const vehicleState = (name: string, sort: number, color: string) =>
    psql(`
      insert into vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase, color)
      values ('${name}', '{owner,admin}', '${ownerId}', ${sort}, true, '${color}') returning id`)
  const partState = (name: string, sort: number, color: string) =>
    psql(`
      insert into part_states (name, sort_order, color, created_by)
      values ('${name}', ${sort}, '${color}', '${ownerId}') returning id`)
  const states = {
    vAlfa: vehicleState(names.vAlfa, 9860, '#2563eb'),
    vBeta: vehicleState(names.vBeta, 9861, '#16a34a'),
    pAlfa: partState(names.pAlfa, 9860, '#d97706'),
    pBeta: partState(names.pBeta, 9861, '#7c3aed'),
  }
  return { ownerId, states, names }
}

export function cleanupPantallaFixture(): void {
  cleanupPantallaByPrefix()
  restoreUsaWaitsOnParts()
}

export interface PantallaWait {
  /** La fase que espera y la que espera, por nombre. */
  state: string
  wait: string
  blocking: boolean
}

/** Las esperas de prueba que hay hoy en la base, en cada sentido. */
export function pantallaWaits(): {
  usa: PantallaWait[]
  parts: PantallaWait[]
} {
  const rows = (sql: string): PantallaWait[] =>
    JSON.parse(psql(sql) || '[]') as PantallaWait[]
  return {
    usa: rows(`
      select coalesce(json_agg(json_build_object('state', s.name, 'wait', p.name, 'blocking', r.is_blocking)
                               order by s.name), '[]')
        from vehicle_state_requirements r
        join vehicle_states s on s.id = r.state_id
        join part_states p on p.id = r.wait_part_state_id
       where r.kind = 'wait' and s.name like 'E2E Pant%'`),
    parts: rows(`
      select coalesce(json_agg(json_build_object('state', s.name, 'wait', v.name, 'blocking', r.is_blocking)
                               order by s.name), '[]')
        from part_state_requirements r
        join part_states s on s.id = r.state_id
        join vehicle_states v on v.id = r.wait_vehicle_state_id
       where r.kind = 'wait' and s.name like 'E2E Pant%'`),
  }
}

/** Una espera escrita «a mano» (la que arma un abrazo mortal, o la que ve quien no puede editarla). */
export function insertPantallaWait(
  fx: PantallaFixture,
  side: 'usa' | 'parts',
  stateId: string,
  waitStateId: string,
  blocking: boolean,
): void {
  psql(
    side === 'usa'
      ? `insert into vehicle_state_requirements (state_id, kind, wait_part_state_id, is_blocking, created_by)
         values ('${stateId}', 'wait', '${waitStateId}', ${blocking}, '${fx.ownerId}')`
      : `insert into part_state_requirements (state_id, kind, wait_vehicle_state_id, is_blocking, created_by)
         values ('${stateId}', 'wait', '${waitStateId}', ${blocking}, '${fx.ownerId}')`,
  )
}

/** Jubila una fase de repuestos «por la espalda» (la pantalla de E3 avisa de las esperas que la nombran). */
export function retirePartState(stateId: string): void {
  psql(`update part_states set is_active = false where id = '${stateId}'`)
}

// ── C2: las unidades China ───────────────────────────────────────────────────

const C2_PREFIX = 'E2E C2'

export interface ChinaUnitsFixture {
  ownerId: string
  adminId: string
  /** Tres fases propias: la inicial, un destino y otro. */
  states: { init: string; dest: string; other: string }
  names: { init: string; dest: string; other: string }
  /** El cliente de todas las ventas de la fixture. */
  leadId: string
  /** Una cotización China final por escenario. */
  quotes: {
    /** N = 1 (sin fila en `china_quote_units`). */
    one: string
    /** N = 3, sin unidades: dos sesiones piden dos cada una. */
    twoAndTwo: string
    /** N = 3 con dos unidades ya creadas: dos sesiones piden la última. */
    lastOne: string
    /** N = 1: dos INSERT directos, sin pasar por la RPC. */
    trigger: string
    /** Para las unidades que se mueven. */
    move: string
  }
}

/**
 * Todo lo que un spec de C2 crea, por el prefijo `E2E C2`: las unidades (su historial y su
 * transporte cascadean), las fases, las cotizaciones (la fila de `china_quote_units` cascadea), el
 * lead, el modelo y su categoría, y las filas de auditoría que las RPC dejaron.
 */
export function cleanupChinaUnitsByPrefix(): void {
  psql(`
    delete from audit_logs
     where action::text in ('china_unit_created', 'china_unit_deleted', 'china_quote_units_set', 'china_unit_state_changed')
       and (new_data ->> 'name' like '${C2_PREFIX}%'
            or old_data ->> 'name' like '${C2_PREFIX}%'
            or new_data ->> 'state_name' like '${C2_PREFIX}%'
            or target_id in (select id from quotes where title like '${C2_PREFIX}%')
            or target_id in (select id from china_units where model_label like '${C2_PREFIX}%'));
    delete from china_units where model_label like '${C2_PREFIX}%';
    delete from china_unit_states where name like '${C2_PREFIX}%';
    delete from quotes where title like '${C2_PREFIX}%';
  `)
  deleteLeadsByPrefix(C2_PREFIX)
  psql(`
    delete from catalog_vehicles where description like '${C2_PREFIX}%';
    delete from catalog_categories where name like '${C2_PREFIX}%';
  `)
}

export function createChinaUnitsFixture(): ChinaUnitsFixture {
  cleanupChinaUnitsByPrefix()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const adminId = adminUserId()
  const names = {
    init: `${C2_PREFIX} inicial ${ts}`,
    dest: `${C2_PREFIX} destino ${ts}`,
    other: `${C2_PREFIX} otro ${ts}`,
  }
  const init = psql(`
    insert into china_unit_states (name, sort_order, is_initial, created_by)
    values ('${names.init}', 9970, true, '${ownerId}') returning id`)
  const dest = psql(`
    insert into china_unit_states (name, sort_order, created_by)
    values ('${names.dest}', 9971, '${ownerId}') returning id`)
  const other = psql(`
    insert into china_unit_states (name, sort_order, created_by)
    values ('${names.other}', 9972, '${ownerId}') returning id`)
  psql(`
    insert into china_unit_state_transitions (from_state_id, to_state_id, created_by)
    values ('${init}', '${dest}', '${ownerId}'), ('${init}', '${other}', '${ownerId}')`)

  const leadId = createLeadFor(
    ownerId,
    `${C2_PREFIX} cliente ${ts}`,
    `+5917${String(ts).slice(-7)}`,
  )
  const categoryId = psql(`
    insert into catalog_categories (name, created_by, is_active)
    values ('${C2_PREFIX} categoría ${ts}', '${ownerId}', true) returning id`)
  const catalogId = psql(`
    insert into catalog_vehicles (category_id, description, brand, model, year, created_by)
    values ('${categoryId}', '${C2_PREFIX} descripción ${ts}', 'E2E', 'C2 Modelo', 2031, '${ownerId}')
    returning id`)

  const quote = (tag: string) =>
    psql(`
      insert into quotes (created_by, import_source, kind, status, catalog_vehicle_id, lead_id, title)
      values ('${ownerId}', 'china', 'final', 'active', '${catalogId}', '${leadId}', '${C2_PREFIX} ${tag} ${ts}')
      returning id`)
  const quotes = {
    one: quote('N1'),
    twoAndTwo: quote('dos y dos'),
    lastOne: quote('la última'),
    trigger: quote('trigger'),
    move: quote('mover'),
  }
  setChinaQuoteN(quotes.twoAndTwo, 3)
  setChinaQuoteN(quotes.lastOne, 3)
  return {
    ownerId,
    adminId,
    states: { init, dest, other },
    names,
    leadId,
    quotes,
  }
}

/** Escribe la cantidad de una venta por debajo de la RPC (lo que haría un `psql`). */
export function setChinaQuoteN(quoteId: string, n: number): void {
  psql(`
    insert into china_quote_units (quote_id, units_count) values ('${quoteId}', ${n})
    on conflict (quote_id) do update set units_count = excluded.units_count`)
}

/** Una unidad de esa venta, insertada directo (la cota del INSERT corre igual). */
export function seedChinaUnit(
  fx: ChinaUnitsFixture,
  quoteId: string,
  label: string,
): string {
  return psql(`
    insert into china_units (quote_id, model_label, client_name, current_state_id, created_by)
    values ('${quoteId}', '${C2_PREFIX} ${label}', '${C2_PREFIX} cliente', '${fx.states.init}', '${fx.ownerId}')
    returning id`)
}

export function chinaUnitCount(quoteId: string): number {
  return Number(
    psql(`select count(*) from china_units where quote_id = '${quoteId}'`),
  )
}

export interface ChinaUnitFacts {
  stateName: string
  /** `[from, to, note]` en orden. */
  history: [string, string, string][]
  auditRows: number
}

/** Lo que una unidad tiene ahora: su fase, su historial y cuántas auditorías de movimiento dejó. */
export function chinaUnitFacts(unitId: string): ChinaUnitFacts {
  const stateName = psql(
    `select s.name from china_units u join china_unit_states s on s.id = u.current_state_id where u.id = '${unitId}'`,
  )
  const rows = psql(`
    select coalesce(f.name, '') || '|' || t.name || '|' || coalesce(h.note, '')
      from china_unit_state_history h
      left join china_unit_states f on f.id = h.from_state_id
      join china_unit_states t on t.id = h.to_state_id
     where h.unit_id = '${unitId}' order by h.ctid`)
  const auditRows = Number(
    psql(
      `select count(*) from audit_logs where target_id = '${unitId}' and action::text = 'china_unit_state_changed'`,
    ),
  )
  return {
    stateName,
    history: rows
      ? rows.split('\n').map((r) => r.split('|') as [string, string, string])
      : [],
    auditRows,
  }
}

/** Una unidad creada por la RPC, como el dueño (con su entrada del historial). */
export function createChinaUnitViaRpc(
  fx: ChinaUnitsFixture,
  quoteId: string,
): string {
  return psql(`
    begin;
    select set_config('request.jwt.claims',
      json_build_object('sub', '${fx.ownerId}', 'role', 'authenticated')::text, true);
    set local role authenticated;
    select (public.create_china_units_from_quote('${quoteId}'::uuid, 1, '${fx.states.init}'::uuid))[1];
    commit;`)
    .split('\n')
    .at(-1) as string
}

// ── C3: las pantallas de China ───────────────────────────────────────────────

const C3_PREFIX = 'E2E C3'

export interface ChinaScreensFixture {
  ownerId: string
  /** Tres fases propias: la inicial, «Embarcado» (pide VIN y contenedor) y la final. */
  states: { init: string; boat: string; end: string }
  names: { init: string; boat: string; end: string }
  /** El cliente de las ventas con lead. */
  leadName: string
  /** Cotizaciones China finales activas, clonadas de las del seed (con su `china_snapshot`). */
  quotes: {
    /** Con lead, sin cantidad anotada: la venta de 3 unidades que arma la verificación. */
    main: string
    /** Sin lead: pide el nombre del cliente. */
    noLead: string
    /** Con lead y 3 unidades ya creadas a mano: la que se mira de sólo lectura. */
    readOnly: string
  }
  quoteTitles: { main: string; noLead: string; readOnly: string }
}

/** Todo lo que un spec de C3 crea, por el prefijo `E2E C3`. */
export function cleanupChinaScreens(): void {
  psql(`
    delete from audit_logs
     where action::text in ('china_unit_created', 'china_unit_deleted', 'china_quote_units_set', 'china_unit_state_changed')
       and (new_data ->> 'name' like '${C3_PREFIX}%'
            or old_data ->> 'name' like '${C3_PREFIX}%'
            or new_data ->> 'state_name' like '${C3_PREFIX}%'
            or target_id in (select id from quotes where title like '${C3_PREFIX}%')
            or target_id in (select id from china_units where client_name like '${C3_PREFIX}%' or model_label like '%${C3_PREFIX}%'));
    delete from china_units
     where client_name like '${C3_PREFIX}%'
        or quote_id in (select id from quotes where title like '${C3_PREFIX}%');
    delete from china_unit_states where name like '${C3_PREFIX}%';
    delete from quotes where title like '${C3_PREFIX}%';
  `)
  deleteLeadsByPrefix(C3_PREFIX)
  psql(`
    delete from catalog_vehicles where description like '${C3_PREFIX}%';
    delete from catalog_categories where name like '${C3_PREFIX}%';
  `)
}

/**
 * Las fases, el cliente, el modelo y tres cotizaciones China finales. Las cotizaciones se CLONAN de la
 * primera que trae el seed (para heredar su `china_snapshot` y que el drawer dibuje un total de
 * verdad), con otro id, otro título, su propio modelo y el lead que corresponda.
 */
export function createChinaScreensFixture(): ChinaScreensFixture {
  cleanupChinaScreens()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const names = {
    init: `${C3_PREFIX} Pagado ${ts}`,
    boat: `${C3_PREFIX} Embarcado ${ts}`,
    end: `${C3_PREFIX} Entregado ${ts}`,
  }
  const init = psql(`
    insert into china_unit_states (name, sort_order, is_initial, created_by)
    values ('${names.init}', 9970, true, '${ownerId}') returning id`)
  const boat = psql(`
    insert into china_unit_states (name, sort_order, created_by)
    values ('${names.boat}', 9971, '${ownerId}') returning id`)
  const end = psql(`
    insert into china_unit_states (name, sort_order, is_final, created_by)
    values ('${names.end}', 9972, true, '${ownerId}') returning id`)
  psql(`
    insert into china_unit_state_transitions (from_state_id, to_state_id, created_by)
    values ('${init}', '${boat}', '${ownerId}'), ('${boat}', '${end}', '${ownerId}'), ('${init}', '${end}', '${ownerId}')`)
  // «Embarcado» pide el VIN y el contenedor (los dos bloquean).
  psql(`
    insert into china_unit_state_requirements (state_id, kind, field_key, is_blocking, created_by)
    values ('${boat}', 'field', 'unit.vin', true, '${ownerId}'),
           ('${boat}', 'field', 'unit.container_number', true, '${ownerId}')`)

  const leadName = `${C3_PREFIX} cliente ${ts}`
  const leadId = createLeadFor(
    ownerId,
    leadName,
    `+5917${String(ts).slice(-7)}`,
  )
  const categoryId = psql(`
    insert into catalog_categories (name, created_by, is_active)
    values ('${C3_PREFIX} categoría ${ts}', '${ownerId}', true) returning id`)
  const catalogId = psql(`
    insert into catalog_vehicles (category_id, description, brand, model, year, created_by)
    values ('${categoryId}', '${C3_PREFIX} descripción ${ts}', 'E2E', 'C3 Modelo', 2032, '${ownerId}')
    returning id`)

  const quoteTitles = {
    main: `${C3_PREFIX} venta de tres ${ts}`,
    noLead: `${C3_PREFIX} sin cliente ${ts}`,
    readOnly: `${C3_PREFIX} sólo lectura ${ts}`,
  }
  // Cotizaciones China finales propias, con totales guardados: el spec comprueba que crear
  // unidades no los toca (`quoteTotalsDigest`). El seed no trae cotizaciones que clonar.
  const clone = (title: string, lead: string | null) =>
    psql(`
      insert into quotes (created_by, import_source, kind, status, catalog_vehicle_id, lead_id, title,
                          computed_total_usd, computed_total_bob, computed_cif, computed_fees)
      values ('${ownerId}', 'china', 'final', 'active', '${catalogId}',
              ${lead ? `'${lead}'` : 'null'}, '${title}', 23450.50, 163500, 19800, 1250)
      returning id`)
  const quotes = {
    main: clone(quoteTitles.main, leadId),
    noLead: clone(quoteTitles.noLead, null),
    readOnly: clone(quoteTitles.readOnly, leadId),
  }
  // La de sólo lectura ya tiene sus tres unidades.
  psql(`
    insert into china_quote_units (quote_id, units_count) values ('${quotes.readOnly}', 3);
    insert into china_units (quote_id, catalog_vehicle_id, model_label, lead_id, client_name, current_state_id, created_by)
    select '${quotes.readOnly}', '${catalogId}', 'E2E C3 Sólo lectura 2032', '${leadId}', '${leadName}', '${init}', '${ownerId}'
      from generate_series(1, 3);
    insert into china_unit_state_history (unit_id, from_state_id, to_state_id, changed_by)
    select id, null, '${init}', '${ownerId}' from china_units where quote_id = '${quotes.readOnly}'`)

  return {
    ownerId,
    states: { init, boat, end },
    names,
    leadName,
    quotes,
    quoteTitles,
  }
}

export interface ChinaUnitRowFacts {
  id: string
  clientName: string
  leadLinked: boolean
  clientPhone: string | null
  stateName: string
  vin: string | null
  container: string | null
}

/** Las unidades de una venta, en orden de alta, tal como las dejó la base. */
export function chinaUnitsOfQuote(quoteId: string): ChinaUnitRowFacts[] {
  const rows = psql(`
    select u.id || '|' || u.client_name || '|' || (u.lead_id is not null) || '|' || coalesce(u.client_phone, '')
           || '|' || s.name || '|' || coalesce(u.vin, '') || '|' || coalesce(t.container_number, '')
      from china_units u
      join china_unit_states s on s.id = u.current_state_id
      left join china_unit_transport t on t.unit_id = u.id
     where u.quote_id = '${quoteId}'
     order by u.created_at, u.id`)
  return rows
    ? rows.split('\n').map((r) => {
        const [id, clientName, lead, phone, stateName, vin, container] =
          r.split('|') as [
            string,
            string,
            string,
            string,
            string,
            string,
            string,
          ]
        return {
          id,
          clientName,
          leadLinked: lead === 'true',
          clientPhone: phone || null,
          stateName,
          vin: vin || null,
          container: container || null,
        }
      })
    : []
}

/** Lo que dice la base de la cantidad anotada de una venta (`null` = sin fila, vale 1). */
export function chinaDeclaredUnits(quoteId: string): number | null {
  const n = psql(
    `select units_count from china_quote_units where quote_id = '${quoteId}'`,
  )
  return n ? Number(n) : null
}

/** Los totales guardados de una cotización, para probar que crear unidades no los toca. */
export function quoteTotalsDigest(quoteId: string): string {
  return psql(`
    select md5(row(computed_total_usd, computed_total_bob, computed_total_usd_blue, computed_total_unified,
                   computed_cif, computed_fees, status, kind, lead_id, catalog_vehicle_id, updated_at)::text)
      from quotes where id = '${quoteId}'`)
}

/** Un rol aditivo —no de sistema— con EXACTAMENTE esas claves de China, asignado a un asesor del seed. */
export function createChinaKeysRoleFixture(
  advisorEmail: string,
  keys: readonly string[],
  tag: string,
): PartsKeysRoleFixture {
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const advisorId = psql(
    `select id from profiles where email = '${advisorEmail}'`,
  )
  const roleName = `E2E C3 ${tag} ${ts}`
  const roleId = psql(`
    insert into roles (key, name, is_system, sort_order)
    values ('e2e_c3_${tag}_${ts}', '${roleName}', false, 954)
    returning id
  `)
  const list = keys.map((k) => `'${k}'`).join(', ')
  psql(`
    select set_config('request.jwt.claims',
      json_build_object('sub', '${ownerId}', 'role', 'authenticated')::text, false);
    set role authenticated;
    select public.rbac_set_role_permissions(
      '${roleId}'::uuid, array[${list}]::text[]);
    reset role;
  `)
  psql(`
    insert into user_roles (user_id, role_id, is_primary)
    values ('${advisorId}', '${roleId}', false)
  `)
  return { roleId, roleName, advisorEmail, advisorId }
}

/** Cuántas unidades hay paradas en esas fases (lo que la pestaña China de flujos tiene que contar). */
export function chinaUnitCountInStates(stateIds: readonly string[]): number {
  const list = stateIds.map((id) => `'${id}'`).join(', ')
  return Number(
    psql(
      `select count(*) from china_units where current_state_id in (${list})`,
    ),
  )
}

// ── C4: los contenedores de China ────────────────────────────────────────────

const C4_PREFIX = 'E2E C4'

export interface ChinaContainersFixture {
  ownerId: string
  states: { init: string; boat: string; end: string }
  names: { init: string; boat: string; end: string }
  /** Una naviera compartida propia, para elegirla en el modal. */
  carrier: { id: string; name: string }
  /** Los contenedores del spec: dos números distintos, uno escrito de dos formas. */
  containers: { main: string; other: string }
  /** Las unidades por rol en la prueba. */
  units: {
    /** En curso, con VIN. */
    a: string
    /** En curso, SIN VIN: «Embarcado» la rechaza. El número está escrito en minúsculas y con espacio. */
    b: string
    /** ENTREGADA, con el mismo número que a y b (un contenedor que se reusó). */
    c: string
    /** En otro contenedor. */
    d: string
  }
  labels: { a: string; b: string; c: string; d: string }
}

/** Todo lo que un spec de C4 crea, por el prefijo `E2E C4`. */
export function cleanupChinaContainers(): void {
  psql(`
    delete from audit_logs
     where action::text in ('china_container_transport_updated', 'china_unit_state_changed')
       and target_id in (select id from china_units where client_name like '${C4_PREFIX}%');
    delete from china_units where client_name like '${C4_PREFIX}%';
    delete from china_unit_states where name like '${C4_PREFIX}%';
    delete from contact_companies where name like '${C4_PREFIX}%';
  `)
}

/**
 * Tres fases propias («Embarcado» pide el VIN), una naviera, y cuatro unidades: a, b y c comparten el
 * número de contenedor (c, entregada) y d tiene otro. Las filas de transporte nacen con un
 * `updated_at` de hace una hora para que una edición lo suba de verdad.
 */
export function createChinaContainersFixture(): ChinaContainersFixture {
  cleanupChinaContainers()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const names = {
    init: `${C4_PREFIX} Pagado ${ts}`,
    boat: `${C4_PREFIX} Embarcado ${ts}`,
    end: `${C4_PREFIX} Entregado ${ts}`,
  }
  const init = psql(`
    insert into china_unit_states (name, sort_order, is_initial, created_by)
    values ('${names.init}', 9960, true, '${ownerId}') returning id`)
  const boat = psql(`
    insert into china_unit_states (name, sort_order, created_by)
    values ('${names.boat}', 9961, '${ownerId}') returning id`)
  const end = psql(`
    insert into china_unit_states (name, sort_order, is_final, created_by)
    values ('${names.end}', 9962, true, '${ownerId}') returning id`)
  psql(`
    insert into china_unit_state_transitions (from_state_id, to_state_id, created_by)
    values ('${init}', '${boat}', '${ownerId}'), ('${boat}', '${end}', '${ownerId}'), ('${init}', '${end}', '${ownerId}')`)
  psql(`
    insert into china_unit_state_requirements (state_id, kind, field_key, is_blocking, created_by)
    values ('${boat}', 'field', 'unit.vin', true, '${ownerId}')`)

  const carrierName = `${C4_PREFIX} Naviera ${ts}`
  const carrierId = psql(`
    insert into contact_companies (name, relation, city, address, phone, email, notes, visibility, owner_id)
    values ('${carrierName}', 'company', 'Santa Cruz', 'Calle E2E', '555-0004', 'c4@e2e.invalid', 'nota', 'shared', '${ownerId}')
    returning id`)
  // El selector ofrece las navieras de la categoría marcada «naviera» (en producción existe):
  // la naviera de la prueba entra en ella. Se va con la empresa (la FK es CASCADE).
  psql(`
    insert into contact_company_categories (company_id, category_id)
    select '${carrierId}', id from contact_categories where purpose_key = 'naviera'`)

  const containers = { main: `E2EC4-${ts}-A`, other: `E2EC4-${ts}-B` }
  const labels = {
    a: `${C4_PREFIX} Unidad A ${ts}`,
    b: `${C4_PREFIX} Unidad B ${ts}`,
    c: `${C4_PREFIX} Unidad C ${ts}`,
    d: `${C4_PREFIX} Unidad D ${ts}`,
  }
  const unit = (label: string, vin: string | null, state: string) =>
    psql(`
      insert into china_units (model_label, vin, client_name, current_state_id, created_by)
      values ('${label}', ${vin ? `'${vin}'` : 'null'}, '${C4_PREFIX} cliente ${ts}', '${state}', '${ownerId}')
      returning id`)
  const units = {
    a: unit(labels.a, `E2EC4A${ts}`, init),
    b: unit(labels.b, null, init),
    c: unit(labels.c, `E2EC4C${ts}`, end),
    d: unit(labels.d, `E2EC4D${ts}`, init),
  }
  psql(`
    insert into china_unit_state_history (unit_id, from_state_id, to_state_id, changed_by)
    select id, null, current_state_id, '${ownerId}' from china_units where client_name like '${C4_PREFIX}%';
    insert into china_unit_transport (unit_id, container_number, booking_reference, eta, updated_at) values
      ('${units.a}', '${containers.main}', 'BK-INICIAL', date '2031-06-10', now() - interval '1 hour'),
      ('${units.b}', ' ${containers.main.toLowerCase()} ', 'BK-INICIAL', date '2031-06-12', now() - interval '1 hour'),
      ('${units.c}', '${containers.main}', 'BK-ENTREGADA', date '2031-01-01', now() - interval '1 hour'),
      ('${units.d}', '${containers.other}', 'BK-OTRO', date '2031-07-01', now() - interval '1 hour')`)

  return {
    ownerId,
    states: { init, boat, end },
    names,
    carrier: { id: carrierId, name: carrierName },
    containers,
    units,
    labels,
  }
}

export interface ChinaUnitTransportFacts {
  carrier: string | null
  booking: string | null
  eta: string | null
}

/** Lo que dice la base del transporte de una unidad. */
export function chinaUnitTransportFacts(
  unitId: string,
): ChinaUnitTransportFacts {
  const row = psql(`
    select coalesce(c.name, '') || '|' || coalesce(t.booking_reference, '') || '|' || coalesce(t.eta::text, '')
      from china_unit_transport t
      left join contact_companies c on c.id = t.carrier_company_id
     where t.unit_id = '${unitId}'`)
  const [carrier, booking, eta] = row.split('|') as [string, string, string]
  return {
    carrier: carrier || null,
    booking: booking || null,
    eta: eta || null,
  }
}

/** Cuántas filas de auditoría de «transporte de un contenedor» hay sobre esas unidades. */
export function chinaContainerAuditCount(unitIds: readonly string[]): number {
  const list = unitIds.map((id) => `'${id}'`).join(', ')
  return Number(
    psql(`
      select count(*) from audit_logs
       where action::text = 'china_container_transport_updated' and target_id in (${list})`),
  )
}

/** «Otra persona» toca el transporte de una unidad, por detrás de la app (sube su `updated_at`). */
export function touchChinaUnitTransportBehindTheApp(unitId: string): void {
  psql(`
    update china_unit_transport set booking_reference = 'BK-OTRA-PERSONA'
     where unit_id = '${unitId}'`)
}

/** La clave de la edición de un contenedor, tal como la lee la hoja (`last_updated_at`), en texto. */
export function chinaContainerToken(
  stateIds: readonly string[],
  container: string,
): string {
  const list = stateIds.map((id) => `'${id}'`).join(', ')
  return psql(`
    select set_config('request.jwt.claims',
      json_build_object('sub', (select id from profiles where email = 'owner@importadora.bo'), 'role', 'authenticated')::text, false);
    set role authenticated;
    select g.last_updated_at::text from public.china_container_groups(array[${list}]::uuid[], '%${container}%', 25, 0) g limit 1;
    reset role;`)
    .split('\n')
    .find((l) => /^\d{4}-/.test(l)) as string
}

/** La fase y las notas del historial de una unidad. */
export function chinaUnitStateAndNotes(unitId: string): {
  stateName: string
  notes: string[]
} {
  const stateName = psql(`
    select s.name from china_units u join china_unit_states s on s.id = u.current_state_id
     where u.id = '${unitId}'`)
  const notes = psql(`
    select coalesce(note, '') from china_unit_state_history
     where unit_id = '${unitId}' and note is not null order by changed_at`)
  return { stateName, notes: notes ? notes.split('\n') : [] }
}

// ── C5: los documentos de la unidad China ───────────────────────────────────

const C5_PREFIX = 'E2E C5'

export interface ChinaDocumentosFixture {
  ownerId: string
  /** Tres fases propias: la inicial, «Embarcado» (la que puede pedir el BL) y la final. */
  states: { init: string; boat: string; end: string }
  names: {
    init: string
    boat: string
    end: string
    /** El tipo «BL» (con el sufijo del run, para no chocar con el UNIQUE). */
    typeBl: string
    /** Otro tipo, que ninguna fase pide. */
    typeOther: string
    unit: string
  }
  typeBlId: string
  typeOtherId: string
  unitId: string
}

/**
 * Todo lo que un spec de C5 crea, por el prefijo `E2E C5`. En orden de FK: los documentos (RESTRICT sobre
 * la unidad y el tipo), la auditoría y el historial, la unidad, las fases (transiciones y requisitos
 * cascadean) y DESPUÉS los tipos (el requisito los referencia con RESTRICT). Los OBJETOS de Storage los
 * borra el spec por la API (así se va también el archivo del disco): acá, por si quedó alguno, sólo se
 * sacan los que ya ninguna fila referencia.
 */
export function cleanupChinaDocumentos(): void {
  psql(`
    delete from china_unit_documents where unit_id in (select id from china_units where model_label like '${C5_PREFIX}%');
    delete from audit_logs
     where target_table in ('china_document_types', 'china_unit_state_requirements', 'china_units')
       and (new_data ->> 'name' like '${C5_PREFIX}%'
            or old_data ->> 'name' like '${C5_PREFIX}%'
            or new_data ->> 'state_name' like '${C5_PREFIX}%'
            or new_data ->> 'document_type_name' like '${C5_PREFIX}%'
            or old_data ->> 'document_type_name' like '${C5_PREFIX}%'
            or target_id in (select id from china_units where model_label like '${C5_PREFIX}%'));
    delete from china_units where model_label like '${C5_PREFIX}%';
    delete from china_unit_states where name like '${C5_PREFIX}%';
    delete from china_document_types where name like '${C5_PREFIX}%';
    begin;
    select set_config('storage.allow_delete_query', 'true', true);
    delete from storage.objects where bucket_id = 'vehicle-files' and name like 'china/%'
      and not exists (select 1 from china_unit_documents d where d.storage_path = storage.objects.name);
    commit;
  `)
}

/**
 * Tres fases (inicial → «Embarcado» → final, y una salida directa), dos tipos de documento propios y una
 * unidad parada en la inicial, con su entrada de historial (así «Borrar» se ofrece). Nadie pide el BL
 * todavía: cada test lo pide como quiere (por la pantalla de configuración o por SQL).
 */
export function createChinaDocumentosFixture(): ChinaDocumentosFixture {
  cleanupChinaDocumentos()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const names = {
    init: `${C5_PREFIX} Pagado ${ts}`,
    boat: `${C5_PREFIX} Embarcado ${ts}`,
    end: `${C5_PREFIX} Entregado ${ts}`,
    typeBl: `${C5_PREFIX} BL ${ts}`,
    typeOther: `${C5_PREFIX} Factura ${ts}`,
    unit: `${C5_PREFIX} unidad ${ts}`,
  }
  const init = psql(`
    insert into china_unit_states (name, sort_order, is_initial, created_by)
    values ('${names.init}', 9960, true, '${ownerId}') returning id`)
  const boat = psql(`
    insert into china_unit_states (name, sort_order, created_by)
    values ('${names.boat}', 9961, '${ownerId}') returning id`)
  const end = psql(`
    insert into china_unit_states (name, sort_order, is_final, created_by)
    values ('${names.end}', 9962, true, '${ownerId}') returning id`)
  psql(`
    insert into china_unit_state_transitions (from_state_id, to_state_id, created_by)
    values ('${init}', '${boat}', '${ownerId}'), ('${boat}', '${end}', '${ownerId}')`)
  const typeBlId = psql(`
    insert into china_document_types (name, sort_order, created_by)
    values ('${names.typeBl}', 9960, '${ownerId}') returning id`)
  const typeOtherId = psql(`
    insert into china_document_types (name, sort_order, created_by)
    values ('${names.typeOther}', 9961, '${ownerId}') returning id`)
  const unitId = psql(`
    insert into china_units (model_label, client_name, current_state_id, created_by)
    values ('${names.unit}', '${C5_PREFIX} cliente ${ts}', '${init}', '${ownerId}') returning id`)
  psql(`
    insert into china_unit_state_history (unit_id, from_state_id, to_state_id, changed_by)
    values ('${unitId}', null, '${init}', '${ownerId}')`)
  return {
    ownerId,
    states: { init, boat, end },
    names,
    typeBlId,
    typeOtherId,
    unitId,
  }
}

/** Que «Embarcado» pida el BL: un PDF, mínimo 1, bloqueante (lo que la pantalla de configuración arma). */
export function requireChinaBlPdf(fixture: ChinaDocumentosFixture): void {
  psql(`
    insert into china_unit_state_requirements
      (state_id, kind, document_type_id, is_blocking, min_files, max_files, allowed_mime_types, created_by)
    values ('${fixture.states.boat}', 'document', '${fixture.typeBlId}', true, 1, 1,
            array['application/pdf'], '${fixture.ownerId}')`)
}

export interface ChinaDocumentFacts {
  filename: string | null
  status: string
  mimeType: string | null
  storagePath: string
  /** El email de quien lo subió / revisó (lo sella la base). */
  uploadedBy: string | null
  reviewedBy: string | null
  deleted: boolean
  /** Hay un objeto en Storage con ese nombre. */
  objectExists: boolean
}

export function chinaDocumentsOf(unitId: string): ChinaDocumentFacts[] {
  const out = psql(`
    select coalesce(json_agg(json_build_object(
      'filename', d.filename, 'status', d.status, 'mimeType', d.mime_type,
      'storagePath', d.storage_path,
      'uploadedBy', (select email from profiles where id = d.uploaded_by),
      'reviewedBy', (select email from profiles where id = d.reviewed_by),
      'deleted', d.deleted_at is not null,
      'objectExists', exists (select 1 from storage.objects o where o.bucket_id = 'vehicle-files' and o.name = d.storage_path)
    ) order by d.created_at), '[]'::json)
    from china_unit_documents d where d.unit_id = '${unitId}'`)
  return JSON.parse(out) as ChinaDocumentFacts[]
}

/** Un documento ya cargado (sin objeto en Storage: sólo la fila), para armar el estado de la ficha. */
export function seedChinaDocument(
  fixture: ChinaDocumentosFixture,
  status: 'uploaded' | 'approved' | 'rejected',
  filename = 'sembrado.pdf',
): string {
  return psql(`
    insert into china_unit_documents
      (unit_id, document_type_id, status, storage_path, filename, mime_type, size_bytes)
    values ('${fixture.unitId}', '${fixture.typeBlId}', '${status}',
            'china/${fixture.unitId}/sembrado-${Date.now()}-${Math.floor(Math.random() * 1e6)}.pdf',
            '${filename}', 'application/pdf', 1234)
    returning id`)
}

/** Los objetos de Storage bajo `china/{unidad}/` (para borrarlos por la API, que limpia el archivo). */
export function chinaObjectPaths(): string[] {
  const out = psql(`
    select coalesce(json_agg(name order by name), '[]'::json)
      from storage.objects
     where bucket_id = 'vehicle-files' and name like 'china/%'
       and name in (select storage_path from china_unit_documents
                     where unit_id in (select id from china_units where model_label like '${C5_PREFIX}%'))`)
  return JSON.parse(out) as string[]
}

/** El nombre de la fase en que está una unidad. */
export function chinaUnitStateName(unitId: string): string {
  return psql(`
    select s.name from china_units u join china_unit_states s on s.id = u.current_state_id
     where u.id = '${unitId}'`)
}

/** Cuántas filas de `china_document_types` tienen ese nombre (para el catálogo). */
export function chinaDocumentTypeNames(): string[] {
  const out = psql(`
    select coalesce(json_agg(name order by sort_order, name), '[]'::json)
      from china_document_types where name like '${C5_PREFIX}%'`)
  return JSON.parse(out) as string[]
}

/** Lo que dice la base de cuántos objetos referencia `storage_object_refcount` (la capa 3 de CLAUDE.md). */
export function chinaObjectRefcount(path: string): number {
  return Number(
    psql(
      `select public.storage_object_refcount('vehicle-files', '${path.replace(/'/g, "''")}')`,
    ),
  )
}

/** El id del primer documento VIVO de una unidad (el que la URL firmada y la ficha muestran). */
export function chinaFirstDocumentId(unitId: string): string | null {
  const out = psql(`
    select id from china_unit_documents
     where unit_id = '${unitId}' and deleted_at is null order by created_at limit 1`)
  return out || null
}

// ── H2: lo que la fase actual pide no se vacía ───────────────────────────────

/**
 * Un requisito bloqueante de DATO en una fase de cualquiera de los tres flujos, puesto como el
 * dueño lo pondría desde `/configuracion/flujos` (la fila directa: la RPC de configuración no es
 * lo que se prueba). Las fases de estas fixtures son propias y se borran con ellas: el requisito
 * cae en cascada.
 */
export function addBlockingFieldRequirement(
  flow: 'usa' | 'china' | 'parts',
  stateId: string,
  fieldKey: string,
): void {
  const table = {
    usa: 'vehicle_state_requirements',
    china: 'china_unit_state_requirements',
    parts: 'part_state_requirements',
  }[flow]
  psql(`
    insert into ${table} (state_id, kind, field_key, is_blocking)
    values ('${stateId}', 'field', '${fieldKey}', true)`)
}

export interface PermanenciaUsaFixture {
  vehicleId: string
  phaseName: string
  carrierName: string
  /** Los puertos del transporte del vehículo (propios de la prueba). */
  portNames: { origin: string; destination: string }
}

const H2_PREFIX = 'E2E H2'

export function cleanupPermanenciaUsa(): void {
  psql(`
    delete from vehicles where lot like 'E2E-H2-%';
    delete from vehicle_states where name like '${H2_PREFIX} %';
    delete from contact_companies where name like '${H2_PREFIX} %';
    delete from ports where name like '${H2_PREFIX} %';
  `)
}

/**
 * Un vehículo USA parado en una fase PROPIA que pide la naviera como requisito bloqueante, con su
 * transporte cargado (naviera y puertos). Aislado del seed: ninguna fase ni vehículo de la
 * semilla se toca.
 */
export function createPermanenciaUsaFixture(): PermanenciaUsaFixture {
  cleanupPermanenciaUsa()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const phaseName = `${H2_PREFIX} Embarcado ${ts}`
  const phaseId = psql(`
    insert into vehicle_states (name, sort_order, created_by)
    values ('${phaseName}', 9970, '${ownerId}') returning id`)
  addBlockingFieldRequirement('usa', phaseId, 'transport.carrier')
  const carrierName = `${H2_PREFIX} Naviera ${ts}`
  const carrierId = psql(`
    insert into contact_companies (name, visibility, owner_id)
    values ('${carrierName}', 'shared', '${ownerId}') returning id`)
  const vehicleId = psql(`
    insert into vehicles (lot, name, current_state_id, created_by)
    values ('E2E-H2-${ts}', '${H2_PREFIX} Vehículo ${ts}', '${phaseId}', '${ownerId}')
    returning id`)
  // Puertos propios de la prueba (el seed trae los de producción, con otros nombres).
  const portNames = {
    origin: `${H2_PREFIX} Houston`,
    destination: `${H2_PREFIX} Savannah`,
  }
  psql(`
    insert into ports (name, country, latitude, longitude, is_available, color, created_by)
    values ('${portNames.origin}', 'Estados Unidos', 29.7464, -95.2678, true, '#f97316', '${ownerId}'),
           ('${portNames.destination}', 'Estados Unidos', 32.1306, -81.1478, true, '#fb923c', '${ownerId}');
    insert into vehicle_transport (vehicle_id, carrier_company_id, origin_port_id, destination_port_id, updated_by)
    values ('${vehicleId}', '${carrierId}',
            (select id from ports where name = '${portNames.origin}'),
            (select id from ports where name = '${portNames.destination}'), '${ownerId}')`)
  return { vehicleId, phaseName, carrierName, portNames }
}

/** El tracking de un repuesto, o `null`. */
export function partItemTracking(itemId: string): string | null {
  return (
    psql(
      `select coalesce(tracking_number, '') from part_items where id = '${itemId}'`,
    ) || null
  )
}

/** La fase en que está una unidad China, por nombre. */
export function chinaUnitBooking(unitId: string): string | null {
  return (
    psql(
      `select coalesce(booking_reference, '') from china_unit_transport where unit_id = '${unitId}'`,
    ) || null
  )
}

// ── H3: «fuera de regla» ────────────────────────────────────────────────────

const H3_PREFIX = 'E2E H3'

export interface FueraDeReglaFixture {
  /** Causa 1 (USA): una fase que PIDE la naviera sólo como aviso, con un vehículo adentro sin naviera. */
  usa: {
    phaseId: string
    phaseName: string
    vehicleId: string
    vehicleName: string
    lot: string
  }
  /** Causa 2 (China): una fase que exige un BL; la unidad lo tiene aprobado. */
  china: {
    phaseId: string
    phaseName: string
    unitId: string
    unitLabel: string
    docTypeName: string
    filename: string
  }
  /** Causa 3 (Repuestos): un repuesto que viaja con su vehículo, en una fase que pide la naviera. */
  parts: {
    phaseId: string
    phaseName: string
    projectId: string
    itemId: string
    itemName: string
    vehicleId: string
    vehicleName: string
  }
}

/** Todo lo que crea el spec de H3, por el prefijo `E2E H3` (y el lote `E2E-H3-`). */
export function cleanupFueraDeRegla(): void {
  psql(`
    delete from part_item_documents where item_id in (
      select i.id from part_items i join part_projects p on p.id = i.project_id
       where p.vehicle_label like '${H3_PREFIX} %');
    delete from part_items where project_id in (select id from part_projects where vehicle_label like '${H3_PREFIX} %');
    delete from part_projects where vehicle_label like '${H3_PREFIX} %';
    delete from part_states where name like '${H3_PREFIX} %';
    delete from china_unit_documents where unit_id in (select id from china_units where model_label like '${H3_PREFIX} %');
    delete from china_units where model_label like '${H3_PREFIX} %';
    delete from china_unit_states where name like '${H3_PREFIX} %';
    delete from china_document_types where name like '${H3_PREFIX} %';
    delete from vehicles where lot like 'E2E-H3-%';
    delete from vehicle_states where name like '${H3_PREFIX} %';
    delete from contact_companies where name like '${H3_PREFIX} %';
    delete from audit_logs
     where old_data::text like '%${H3_PREFIX}%' or new_data::text like '%${H3_PREFIX}%';
  `)
}

/**
 * Las tres situaciones de «fuera de regla» (H3), cada una con sus fases propias: ninguna fase,
 * vehículo, unidad ni repuesto del seed se toca.
 *
 *  USA       una fase con la naviera como requisito que SÓLO AVISA y un vehículo sin naviera adentro: al
 *            volverlo bloqueante desde la pantalla, el vehículo queda fuera de regla.
 *  China     una fase que exige un BL y una unidad con el BL aprobado: al rechazarlo en la revisión, queda
 *            fuera de regla.
 *  Repuestos un repuesto que viaja con su vehículo (el de «USA libre», que no pide nada) en una fase que
 *            pide la naviera: al vaciar el transporte del vehículo —otro flujo—, queda fuera de regla.
 */
export function createFueraDeReglaFixture(): FueraDeReglaFixture {
  cleanupFueraDeRegla()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )

  // USA
  const usaPhaseName = `${H3_PREFIX} USA ${ts}`
  const usaPhaseId = psql(`
    insert into vehicle_states (name, sort_order, created_by)
    values ('${usaPhaseName}', 9980, '${ownerId}') returning id`)
  psql(`
    insert into vehicle_state_requirements (state_id, kind, field_key, is_blocking)
    values ('${usaPhaseId}', 'field', 'transport.carrier', false)`)
  const vehicleName = `${H3_PREFIX} Vehículo ${ts}`
  const lot = `E2E-H3-${ts}`
  const vehicleId = psql(`
    insert into vehicles (lot, name, current_state_id, created_by)
    values ('${lot}', '${vehicleName}', '${usaPhaseId}', '${ownerId}') returning id`)

  // China
  const chinaPhaseName = `${H3_PREFIX} China ${ts}`
  const chinaPhaseId = psql(`
    insert into china_unit_states (name, sort_order, created_by)
    values ('${chinaPhaseName}', 9980, '${ownerId}') returning id`)
  const docTypeName = `${H3_PREFIX} BL ${ts}`
  const docTypeId = psql(`
    insert into china_document_types (name, sort_order, created_by)
    values ('${docTypeName}', 9980, '${ownerId}') returning id`)
  psql(`
    insert into china_unit_state_requirements (state_id, kind, document_type_id, is_blocking, min_files, max_files)
    values ('${chinaPhaseId}', 'document', '${docTypeId}', true, 1, 1)`)
  const unitLabel = `${H3_PREFIX} Unidad ${ts}`
  const unitId = psql(`
    insert into china_units (model_label, client_name, current_state_id, created_by)
    values ('${unitLabel}', '${H3_PREFIX} Cliente', '${chinaPhaseId}', '${ownerId}') returning id`)
  const filename = 'bl-h3.pdf'
  psql(`
    insert into china_unit_documents
      (unit_id, document_type_id, status, storage_path, filename, mime_type, size_bytes)
    values ('${unitId}', '${docTypeId}', 'approved', 'china/${unitId}/h3-${ts}.pdf',
            '${filename}', 'application/pdf', 1234)`)

  // Repuestos
  const partPhaseName = `${H3_PREFIX} Repuesto ${ts}`
  const partPhaseId = psql(`
    insert into part_states (name, sort_order, color, created_by)
    values ('${partPhaseName}', 9980, '#2563eb', '${ownerId}') returning id`)
  psql(`
    insert into part_state_requirements (state_id, kind, field_key, is_blocking)
    values ('${partPhaseId}', 'field', 'item.carrier', true)`)
  const freePhaseId = psql(`
    insert into vehicle_states (name, sort_order, created_by)
    values ('${H3_PREFIX} USA libre ${ts}', 9981, '${ownerId}') returning id`)
  const carrierId = psql(`
    insert into contact_companies (name, visibility, owner_id)
    values ('${H3_PREFIX} Naviera ${ts}', 'shared', '${ownerId}') returning id`)
  const partVehicleName = `${H3_PREFIX} Vehículo del repuesto ${ts}`
  const partVehicleId = psql(`
    insert into vehicles (lot, name, current_state_id, created_by)
    values ('E2E-H3-V-${ts}', '${partVehicleName}', '${freePhaseId}', '${ownerId}') returning id`)
  psql(`
    insert into vehicle_transport (vehicle_id, carrier_company_id, updated_by)
    values ('${partVehicleId}', '${carrierId}', '${ownerId}')`)
  const projectId = psql(`
    insert into part_projects (vehicle_id, vehicle_label, client_name, created_by)
    values ('${partVehicleId}', '${H3_PREFIX} Proyecto ${ts}', '${H3_PREFIX} Cliente', '${ownerId}')
    returning id`)
  const itemName = `${H3_PREFIX} repuesto ${ts}`
  const itemId = psql(`
    insert into part_items (project_id, description, current_state_id, created_by)
    values ('${projectId}', '${itemName}', '${partPhaseId}', '${ownerId}') returning id`)
  psql(
    `update part_items set transport_follows = 'vehicle' where id = '${itemId}'`,
  )

  return {
    usa: {
      phaseId: usaPhaseId,
      phaseName: usaPhaseName,
      vehicleId,
      vehicleName,
      lot,
    },
    china: {
      phaseId: chinaPhaseId,
      phaseName: chinaPhaseName,
      unitId,
      unitLabel,
      docTypeName,
      filename,
    },
    parts: {
      phaseId: partPhaseId,
      phaseName: partPhaseName,
      projectId,
      itemId,
      itemName,
      vehicleId: partVehicleId,
      vehicleName: partVehicleName,
    },
  }
}

// ── H9: la ventana de fases del contenedor ──────────────────────────────────

const H9_PREFIX = 'E2E H9'

export interface ContenedorVentanaUsaFixture {
  vehicleId: string
  vehicleName: string
  lot: string
  phaseId: string
  phaseName: string
  /** El contenedor y la referencia con los que nace el transporte del vehículo. */
  container: string
  booking: string
}

/** Todo lo que crea la fixture USA de H9, por el prefijo `E2E H9` (y el lote `E2E-H9-`). */
export function cleanupContenedorVentanaUsa(): void {
  psql(`
    delete from audit_logs
     where action::text = 'state_updated'
       and target_id in (select id from vehicle_states where name like '${H9_PREFIX} %');
    delete from vehicles where lot like 'E2E-H9-%';
    delete from vehicle_states where name like '${H9_PREFIX} %';
  `)
}

/**
 * Un vehículo USA parado en una fase PROPIA, con su transporte cargado (contenedor y referencia). La fase
 * nace con la marca «Se puede asignar contenedor» encendida, como toda fase: el spec la apaga y la
 * enciende desde la pantalla. Aislado del seed: ninguna fase ni vehículo de la semilla se toca.
 */
export function createContenedorVentanaUsa(): ContenedorVentanaUsaFixture {
  cleanupContenedorVentanaUsa()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const phaseName = `${H9_PREFIX} Patio ${ts}`
  const phaseId = psql(`
    insert into vehicle_states (name, sort_order, created_by)
    values ('${phaseName}', 9980, '${ownerId}') returning id`)
  const lot = `E2E-H9-${ts}`
  const vehicleName = `${H9_PREFIX} Vehículo ${ts}`
  const vehicleId = psql(`
    insert into vehicles (lot, name, current_state_id, created_by)
    values ('${lot}', '${vehicleName}', '${phaseId}', '${ownerId}')
    returning id`)
  const container = `E2EH9-${ts}`
  const booking = `BK-H9-${ts}`
  psql(`
    insert into vehicle_transport (vehicle_id, container_number, booking_reference, updated_by)
    values ('${vehicleId}', '${container}', '${booking}', '${ownerId}')`)
  return {
    vehicleId,
    vehicleName,
    lot,
    phaseId,
    phaseName,
    container,
    booking,
  }
}

/** El contenedor y la referencia de un vehículo USA, tal como los guarda la base. */
export function vehicleContainerFacts(vehicleId: string): {
  container: string | null
  booking: string | null
} {
  const out = psql(`
    select coalesce(container_number, '') || '|' || coalesce(booking_reference, '')
      from vehicle_transport where vehicle_id = '${vehicleId}'`)
  const [container = '', booking = ''] = out.split('|')
  return { container: container || null, booking: booking || null }
}

/** El contenedor de una unidad China, o `null`. */
export function chinaUnitContainerOf(unitId: string): string | null {
  return (
    psql(
      `select coalesce(container_number, '') from china_unit_transport where unit_id = '${unitId}'`,
    ) || null
  )
}

/** El contenedor PROPIO de un repuesto, o `null`. */
export function partItemContainerOf(itemId: string): string | null {
  return (
    psql(
      `select coalesce(container_number, '') from part_items where id = '${itemId}'`,
    ) || null
  )
}

/** Le carga un contenedor propio a un repuesto (la fase todavía deja: la marca nace encendida). */
export function setPartItemContainer(itemId: string, container: string): void {
  psql(
    `update part_items set container_number = '${container}' where id = '${itemId}'`,
  )
}

/** La marca «Se puede asignar contenedor» de una fase, tal como está en la base. */
export function phaseContainerWindowOf(
  flow: 'usa' | 'china' | 'parts',
  stateId: string,
): boolean {
  const table = {
    usa: 'vehicle_states',
    china: 'china_unit_states',
    parts: 'part_states',
  }[flow]
  return (
    psql(
      `select allows_container_assignment from ${table} where id = '${stateId}'`,
    ) === 't'
  )
}

/** Cuántas filas `state_updated` dejó la marca de una fase en la bitácora. */
export function phaseContainerWindowAuditCount(stateId: string): number {
  return Number(
    psql(`
      select count(*) from audit_logs
       where action::text = 'state_updated' and target_id = '${stateId}'
         and new_data ? 'allows_container_assignment'`),
  )
}

/**
 * Apaga o enciende la marca de una fase POR DETRÁS de la app (una pantalla abierta no se entera): para
 * probar que, con la pantalla vieja, es la base la que rechaza y el mensaje se lee.
 */
export function setPhaseContainerWindowBehindTheApp(
  flow: 'usa' | 'china' | 'parts',
  stateId: string,
  allows: boolean,
): void {
  const table = {
    usa: 'vehicle_states',
    china: 'china_unit_states',
    parts: 'part_states',
  }[flow]
  psql(
    `update ${table} set allows_container_assignment = ${allows} where id = '${stateId}'`,
  )
}

// ── Paso de Embarques: el embarque es un grupo por referencia ──────────────

const EMB_PREFIX = 'E2E EMB'

export interface EmbarqueGrupoFixture {
  reference: string
  /** Fase con «Se puede asignar contenedor» encendida, de donde sale el embarque. */
  fromPhaseId: string
  fromPhaseName: string
  /** La única fase a la que el grafo deja ir desde la de arriba. */
  toPhaseId: string
  toPhaseName: string
  /** Una fase activa a la que el grafo NO deja ir: «Marcar llegó» no la ofrece. */
  otherPhaseName: string
  /** Los dos vehículos que nacen en el embarque. */
  members: { id: string; name: string; lot: string }[]
  /** El vehículo que el test mete desde la pantalla (sin referencia todavía). */
  outsider: { id: string; name: string; lot: string }
  /** Puerto de destino al que el test cambia el embarque entero (uno disponible, distinto del de la fixture). */
  newDestination: { id: string; name: string }
}

/** Todo lo que crea la fixture de embarques, por el prefijo `E2E EMB` (y el lote `E2E-EMB-`). */
export function cleanupEmbarqueGrupo(): void {
  psql(`
    delete from audit_logs
     where action::text = 'vehicle_shipment_transport_updated'
       and target_id in (select id from vehicles where lot like 'E2E-EMB-%');
    delete from vehicles where lot like 'E2E-EMB-%';
    delete from vehicle_state_transitions
     where from_state_id in (select id from vehicle_states where name like '${EMB_PREFIX} %')
        or to_state_id in (select id from vehicle_states where name like '${EMB_PREFIX} %');
    delete from vehicle_states where name like '${EMB_PREFIX} %';
  `)
  restoreTransportOffer()
}

/**
 * Un embarque PROPIO: dos vehículos parados en una fase propia («Embarcado»), con la misma referencia y
 * el mismo transporte, más un tercero en esa fase sin referencia. El grafo deja ir de «Embarcado» sólo
 * a «Arribado»; hay una tercera fase activa («Otra») a la que no deja ir. Aislado del seed: ninguna fase
 * ni vehículo de la semilla se toca.
 */
export function createEmbarqueGrupo(): EmbarqueGrupoFixture {
  cleanupEmbarqueGrupo()
  setAsideTransportOffer()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const fromPhaseName = `${EMB_PREFIX} Embarcado ${ts}`
  const toPhaseName = `${EMB_PREFIX} Arribado ${ts}`
  const otherPhaseName = `${EMB_PREFIX} Otra ${ts}`
  const fromPhaseId = psql(`
    insert into vehicle_states (name, sort_order, created_by)
    values ('${fromPhaseName}', 9990, '${ownerId}') returning id`)
  const toPhaseId = psql(`
    insert into vehicle_states (name, sort_order, created_by)
    values ('${toPhaseName}', 9991, '${ownerId}') returning id`)
  psql(`
    insert into vehicle_states (name, sort_order, created_by)
    values ('${otherPhaseName}', 9992, '${ownerId}')`)
  psql(`
    insert into vehicle_state_transitions (from_state_id, to_state_id, created_by)
    values ('${fromPhaseId}', '${toPhaseId}', '${ownerId}')`)

  const [originPort, firstDestination, newDestination] = psql(`
    select id || '|' || name from ports where is_available order by name limit 3`)
    .split('\n')
    .map((row) => {
      const [id = '', name = ''] = row.split('|')
      return { id, name }
    })
  const carrierId = psql(
    `select id from contact_companies order by name limit 1`,
  )
  const reference = `E2E-EMB-REF-${ts}`

  const vehicle = (tag: string) => {
    const lot = `E2E-EMB-${tag}-${ts}`
    const name = `${EMB_PREFIX} Vehículo ${tag} ${ts}`
    const id = psql(`
      insert into vehicles (lot, name, current_state_id, created_by)
      values ('${lot}', '${name}', '${fromPhaseId}', '${ownerId}')
      returning id`)
    return { id, name, lot }
  }
  const members = [vehicle('A'), vehicle('B')]
  const outsider = vehicle('C')
  for (const [i, m] of members.entries()) {
    psql(`
      insert into vehicle_transport
        (vehicle_id, carrier_company_id, origin_port_id, destination_port_id, container_number, booking_reference, updated_by)
      values ('${m.id}', '${carrierId}', '${originPort?.id}', '${firstDestination?.id}', 'E2EEMB${i}-${ts}', '${reference}', '${ownerId}')`)
  }
  return {
    reference,
    fromPhaseId,
    fromPhaseName,
    toPhaseId,
    toPhaseName,
    otherPhaseName,
    members,
    outsider,
    newDestination: newDestination ?? { id: '', name: '' },
  }
}

/** La referencia de embarque de un vehículo, o `null`. */
export function vehicleShipmentReferenceOf(vehicleId: string): string | null {
  return (
    psql(
      `select coalesce(booking_reference, '') from vehicle_transport where vehicle_id = '${vehicleId}'`,
    ) || null
  )
}

/** Puerto de destino, contenedor y fase de cada vehículo, como los guarda la base. */
export function embarqueVehicleFacts(vehicleId: string): {
  destinationPortId: string | null
  container: string | null
  stateId: string | null
} {
  const out = psql(`
    select coalesce(t.destination_port_id::text, '') || '|' || coalesce(t.container_number, '') || '|' || coalesce(v.current_state_id::text, '')
      from vehicles v left join vehicle_transport t on t.vehicle_id = v.id
     where v.id = '${vehicleId}'`)
  const [destination = '', container = '', state = ''] = out.split('|')
  return {
    destinationPortId: destination || null,
    container: container || null,
    stateId: state || null,
  }
}

/** La última nota de historial de fase de un vehículo. */
export function lastStateHistoryNote(vehicleId: string): string | null {
  return (
    psql(`
      select coalesce(note, '') from vehicle_state_history
       where vehicle_id = '${vehicleId}' order by changed_at desc limit 1`) ||
    null
  )
}

/** Cuántas filas de auditoría dejó «Editar transporte» del embarque en estos vehículos. */
export function shipmentTransportAuditCount(vehicleIds: string[]): number {
  return Number(
    psql(`
      select count(*) from audit_logs
       where action::text = 'vehicle_shipment_transport_updated'
         and target_id in (${vehicleIds.map((id) => `'${id}'`).join(',')})`),
  )
}

// ── Revocación de la política del 2026-09-23: el menú, «Pertenece a» y los enlaces de ida y vuelta ──

export interface ShipmentLink {
  reference: string
  vehicleId: string
  vehicleName: string
}

export interface DeclarationLink {
  id: string
  duiNumber: string
  vehicleId: string
  vehicleName: string
}

export interface LinksFixture {
  /** Un embarque (la referencia está en `vehicle_transport`) con un vehículo vivo y en curso en la cadena. */
  shipment: ShipmentLink
  /** Una declaración con número y un vehículo vivo, en curso (fase no final), activo en ella. */
  declaration: DeclarationLink
  /** Un embarque congelado (`shipments`) con referencia y un vehículo activo, para el enlace viejo. */
  legacy: { id: string; reference: string }
}

const LINKS_PREFIX = 'E2E-LNK'

export function cleanupLinksFixture(): void {
  psql(`
    delete from shipment_vehicles
     where shipment_id in (select id from shipments where reference like '${LINKS_PREFIX}-%');
    delete from shipments where reference like '${LINKS_PREFIX}-%';
    delete from customs_declaration_vehicles
     where declaration_id in (select id from customs_declarations where dui_number like '${LINKS_PREFIX}-%');
    delete from customs_declarations where dui_number like '${LINKS_PREFIX}-%';
    delete from vehicle_transport
     where vehicle_id in (select id from vehicles where lot like '${LINKS_PREFIX}-%');
    delete from vehicles where lot like '${LINKS_PREFIX}-%';
  `)
}

/**
 * Un vehículo en una fase de la cadena que deja asignar contenedor y armar la declaración, con su
 * referencia de embarque, su DUI con número y un embarque congelado con la misma referencia. El seed
 * no trae logística operativa: los specs de enlaces (menú, «Pertenece a», el 308 del embarque viejo)
 * la crean acá.
 */
export function createLinksFixture(): LinksFixture {
  cleanupLinksFixture()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const phaseId = psql(`
    select s.id from vehicle_states s
     where s.is_logistics_phase and s.is_active and not s.is_final
       and s.allows_container_assignment and s.allows_customs_declaration
     order by s.sort_order limit 1`)
  const reference = `${LINKS_PREFIX}-REF-${ts}`
  const duiNumber = `${LINKS_PREFIX}-DUI-${ts}`
  const vehicleName = `${LINKS_PREFIX} Vehículo ${ts}`
  const vehicleId = psql(`
    insert into vehicles (lot, name, current_state_id, created_by)
    values ('${LINKS_PREFIX}-${ts}', '${vehicleName}', '${phaseId}', '${ownerId}')
    returning id`)
  psql(`
    insert into vehicle_transport (vehicle_id, booking_reference, updated_by)
    values ('${vehicleId}', '${reference}', '${ownerId}')`)
  const declarationId = psql(`
    insert into customs_declarations (dui_number) values ('${duiNumber}') returning id`)
  psql(`
    insert into customs_declaration_vehicles (declaration_id, vehicle_id)
    values ('${declarationId}', '${vehicleId}')`)
  const legacyId = psql(`
    insert into shipments (reference, status, created_by)
    values ('${reference}', 'planned', '${ownerId}') returning id`)
  psql(`
    insert into shipment_vehicles (shipment_id, vehicle_id, added_by)
    values ('${legacyId}', '${vehicleId}', '${ownerId}')`)
  return {
    shipment: { reference, vehicleId, vehicleName },
    declaration: { id: declarationId, duiNumber, vehicleId, vehicleName },
    legacy: { id: legacyId, reference },
  }
}

// ── Paso de Nacionalización (H8, H13) ─────────────────────────────────────────────────────────────

export interface CustomsKeyFixture {
  phaseId: string
  phaseName: string
  vehicleId: string
  declarationId: string
  duiNumber: string
}

/**
 * H8: una fase de prueba aislada (una sola transición de entrada, desde una fase de la cadena que
 * deja armar la declaración) y un vehículo parado en ella, amparado por una declaración propia CON
 * número y SIN tributos pagados. La fase no pide nada: el spec le agrega «Tributos pagados» desde
 * la pantalla. (Con la configuración real la fase inicial no deja meter un vehículo en una DUI.)
 */
export function createCustomsKeyFixture(): CustomsKeyFixture {
  const ts = Date.now()
  const phaseName = `E2E H8 ${ts}`
  const duiNumber = `E2E-H8-${ts}`
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const fromStateId = psql(`
    select id from vehicle_states
     where is_active and not is_final and allows_customs_declaration
     order by sort_order limit 1`)
  const fromSortOrder = Number(
    psql(`select sort_order from vehicle_states where id = '${fromStateId}'`),
  )
  const phaseId = psql(`
    insert into vehicle_states
      (name, sort_order, is_active, is_final, is_logistics_phase, allowed_roles, created_by)
    values
      ('${phaseName}', ${fromSortOrder + 1}, true, false, true, array['owner','admin']::user_role[], '${ownerId}')
    returning id
  `)
  psql(`
    insert into vehicle_state_transitions (from_state_id, to_state_id, created_by)
    values ('${fromStateId}', '${phaseId}', '${ownerId}')
  `)
  const vehicleId = psql(`
    insert into vehicles (lot, name, current_state_id, created_by)
    values ('E2E-H8-${ts}', 'Vehículo de prueba H8', '${fromStateId}', '${ownerId}')
    returning id
  `)
  const declarationId = psql(`
    insert into customs_declarations (dui_number, created_by)
    values ('${duiNumber}', '${ownerId}')
    returning id
  `)
  psql(`
    insert into customs_declaration_vehicles (declaration_id, vehicle_id, added_by)
    values ('${declarationId}', '${vehicleId}', '${ownerId}')
  `)
  return { phaseId, phaseName, vehicleId, declarationId, duiNumber }
}

/** Registra el pago de tributos del vehículo: un gasto de la categoría MARCADA como tributos (H13). */
export function payCustomsTaxes(vehicleId: string): void {
  psql(`
    insert into vehicle_expenses (vehicle_id, expense_category_id, kind, currency, amount)
    select '${vehicleId}', c.id, 'internal', 'usd', 250
      from expense_categories c where c.purpose_key = 'customs_taxes'
  `)
}

/** El veredicto de la DUI tal como lo decide la base. */
export function customsTaxStatus(declarationId: string): string {
  return psql(
    `select status from logistics_customs_tax_status(array['${declarationId}']::uuid[])`,
  )
}

export function cleanupCustomsKeyFixture(fixture: CustomsKeyFixture): void {
  // El vehículo primero (su composición y sus gastos cascadean con él), después la declaración ya
  // vacía y la fase (sus requisitos y su transición cascadean con ella).
  psql(`delete from vehicles where id = '${fixture.vehicleId}'`)
  psql(`delete from customs_declarations where id = '${fixture.declarationId}'`)
  psql(`delete from vehicle_states where id = '${fixture.phaseId}'`)
}

// ── H10: una espera que se apaga desde el otro flujo ────────────────────────

const H10_PREFIX = 'E2E H10'

export interface EsperaDestrabadaEntity {
  /** El vehículo o la unidad. */
  id: string
  /** El nombre que ve la persona: «E2E H10 … · E2E-H10-…» (USA) o «E2E H10 … (E2E H10 Cliente)» (China). */
  label: string
  projectId: string
  itemIds: string[]
}

export interface EsperaDestrabadaFixture {
  ownerName: string
  phases: {
    usa: string
    china: string
    awaited: string
    partWaitsVehicle: string
  }
  /** Cerrar el proyecto con dos repuestos pendientes: destraba al vehículo. */
  usaClose: EsperaDestrabadaEntity
  /** Pasar a stock de a uno: el primero no destraba, el segundo sí. */
  usaStock: EsperaDestrabadaEntity
  /** Ya está en la fase y hoy tiene un repuesto pendiente (D7). */
  usaInside: EsperaDestrabadaEntity
  /** Mandarlo a la papelera apaga la espera de su repuesto al vehículo. */
  usaTrash: EsperaDestrabadaEntity
  /** Su único repuesto ya llegó: cerrar el proyecto no destraba a nadie. */
  usaNoOne: EsperaDestrabadaEntity
  chinaClose: EsperaDestrabadaEntity
}

/** Todo lo que crea el spec de H10, por el prefijo `E2E H10` (y el lote `E2E-H10-`). */
export function cleanupEsperaDestrabada(): void {
  psql(`
    delete from audit_logs
     where target_id in (select id from vehicles where lot like 'E2E-H10-%')
        or target_id in (select id from china_units where model_label like '${H10_PREFIX} %')
        or target_id in (select i.id from part_items i join part_projects p on p.id = i.project_id
                          where p.vehicle_label like '${H10_PREFIX} %')
        or new_data::text like '%${H10_PREFIX}%';
    delete from part_items where project_id in (select id from part_projects where vehicle_label like '${H10_PREFIX} %');
    delete from part_projects where vehicle_label like '${H10_PREFIX} %';
    delete from china_units where model_label like '${H10_PREFIX} %';
    delete from vehicles where lot like 'E2E-H10-%';
    delete from trash_batches where summary::text like '%${H10_PREFIX}%';
    delete from vehicle_state_requirements where state_id in (select id from vehicle_states where name like '${H10_PREFIX} %');
    delete from china_unit_state_requirements where state_id in (select id from china_unit_states where name like '${H10_PREFIX} %');
    delete from part_state_requirements where state_id in (select id from part_states where name like '${H10_PREFIX} %');
    delete from part_states where name like '${H10_PREFIX} %';
    delete from china_unit_states where name like '${H10_PREFIX} %';
    delete from vehicle_states where name like '${H10_PREFIX} %';
  `)
}

/**
 * Tres fases de Repuestos (pedido < instalado < listo), dos de USA (antes < chapería) y dos de China
 * (antes < nacionalización) propias, con las esperas: «Chapería» y «Nacionalización» esperan, bloqueando, a
 * «Instalado»; el repuesto «Listo» espera, bloqueando, al vehículo en «Chapería». Seis entidades con su
 * proyecto, una por situación. Nada del seed se toca.
 */
export function createEsperaDestrabadaFixture(): EsperaDestrabadaFixture {
  cleanupEsperaDestrabada()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const ownerName = psql(
    `select full_name from profiles where id = '${ownerId}'`,
  )

  const pOrdered = psql(`
    insert into part_states (name, sort_order, color, created_by)
    values ('${H10_PREFIX} Pedido ${ts}', 9970, '#2563eb', '${ownerId}') returning id`)
  const awaitedName = `${H10_PREFIX} Instalado ${ts}`
  const pInstalled = psql(`
    insert into part_states (name, sort_order, color, created_by)
    values ('${awaitedName}', 9971, '#16a34a', '${ownerId}') returning id`)
  const pReadyName = `${H10_PREFIX} Listo ${ts}`
  const pReady = psql(`
    insert into part_states (name, sort_order, color, created_by)
    values ('${pReadyName}', 9972, '#16a34a', '${ownerId}') returning id`)

  const vBefore = psql(`
    insert into vehicle_states (name, sort_order, allowed_roles, created_by)
    values ('${H10_PREFIX} USA antes ${ts}', 9970, '{owner,admin}', '${ownerId}') returning id`)
  const usaPhaseName = `${H10_PREFIX} Chapería ${ts}`
  const vQ = psql(`
    insert into vehicle_states (name, sort_order, allowed_roles, created_by)
    values ('${usaPhaseName}', 9971, '{owner,admin}', '${ownerId}') returning id`)
  const cBefore = psql(`
    insert into china_unit_states (name, sort_order, created_by)
    values ('${H10_PREFIX} China antes ${ts}', 9970, '${ownerId}') returning id`)
  const chinaPhaseName = `${H10_PREFIX} Nacionalización ${ts}`
  const cQ = psql(`
    insert into china_unit_states (name, sort_order, created_by)
    values ('${chinaPhaseName}', 9971, '${ownerId}') returning id`)

  psql(`
    insert into vehicle_state_requirements (state_id, kind, wait_part_state_id, is_blocking, created_by)
    values ('${vQ}', 'wait', '${pInstalled}', true, '${ownerId}');
    insert into china_unit_state_requirements (state_id, kind, wait_part_state_id, is_blocking, created_by)
    values ('${cQ}', 'wait', '${pInstalled}', true, '${ownerId}');
    insert into part_state_requirements (state_id, kind, wait_vehicle_state_id, is_blocking, created_by)
    values ('${pReady}', 'wait', '${vQ}', true, '${ownerId}');
  `)

  const vehicle = (
    key: string,
    state: string,
    itemStates: string[],
  ): EsperaDestrabadaEntity => {
    const name = `${H10_PREFIX} ${key} ${ts}`
    const lot = `E2E-H10-${key}-${ts}`
    const id = psql(`
      insert into vehicles (lot, name, current_state_id, created_by)
      values ('${lot}', '${name}', '${state}', '${ownerId}') returning id`)
    const projectId = psql(`
      insert into part_projects (vehicle_id, vehicle_label, client_name, created_by)
      values ('${id}', '${H10_PREFIX} Proyecto ${key} ${ts}', '${H10_PREFIX} Cliente', '${ownerId}')
      returning id`)
    const itemIds = itemStates.map((s, i) =>
      psql(`
        insert into part_items (project_id, description, current_state_id, created_by)
        values ('${projectId}', '${H10_PREFIX} repuesto ${key} ${i + 1} ${ts}', '${s}', '${ownerId}')
        returning id`),
    )
    return { id, label: `${name} · ${lot}`, projectId, itemIds }
  }

  const usaClose = vehicle('Cierre', vBefore, [pOrdered, pOrdered])
  const usaStock = vehicle('Stock', vBefore, [pOrdered, pOrdered])
  const usaInside = vehicle('Adentro', vQ, [pOrdered])
  const usaTrash = vehicle('Papelera', vBefore, [pOrdered])
  const usaNoOne = vehicle('Nadie', vBefore, [pInstalled])

  const unitLabel = `${H10_PREFIX} Unidad ${ts}`
  const unitId = psql(`
    insert into china_units (model_label, client_name, current_state_id, created_by)
    values ('${unitLabel}', '${H10_PREFIX} Cliente', '${cBefore}', '${ownerId}') returning id`)
  const chinaProjectId = psql(`
    insert into part_projects (china_unit_id, vehicle_label, client_name, created_by)
    values ('${unitId}', '${H10_PREFIX} Proyecto China ${ts}', '${H10_PREFIX} Cliente', '${ownerId}')
    returning id`)
  const chinaItems = [1, 2].map((i) =>
    psql(`
      insert into part_items (project_id, description, current_state_id, created_by)
      values ('${chinaProjectId}', '${H10_PREFIX} repuesto China ${i} ${ts}', '${pOrdered}', '${ownerId}')
      returning id`),
  )

  return {
    ownerName,
    phases: {
      usa: usaPhaseName,
      china: chinaPhaseName,
      awaited: awaitedName,
      partWaitsVehicle: pReadyName,
    },
    usaClose,
    usaStock,
    usaInside,
    usaTrash,
    usaNoOne,
    chinaClose: {
      id: unitId,
      label: `${unitLabel} (${H10_PREFIX} Cliente)`,
      projectId: chinaProjectId,
      itemIds: chinaItems,
    },
  }
}

/** Las filas `flow_wait_lifted` de la bitácora de una entidad: la causa, y de quién. */
export function waitLiftAudit(entityId: string): {
  cause: string
  actor: string
  waits: {
    state: string
    waits_for: string
    total?: number
    pending?: number
    items?: number
  }[]
}[] {
  const raw = psql(`
    select coalesce(json_agg(json_build_object(
             'cause', a.new_data ->> 'cause',
             'actor', coalesce(p.full_name, ''),
             'waits', a.new_data -> 'waits') order by a.id), '[]'::json)
      from audit_logs a left join profiles p on p.id = a.actor_id
     where a.action = 'flow_wait_lifted' and a.target_id = '${entityId}'`)
  return JSON.parse(raw)
}

/** La fase de un vehículo y si está en la papelera: la prueba de que cerrar el proyecto no la tocó. */
export function vehiclePhaseAndTrash(vehicleId: string): {
  stateId: string
  trashed: boolean
  history: number
} {
  const raw = psql(`
    select json_build_object(
             'stateId', v.current_state_id,
             'trashed', v.deleted_at is not null,
             'history', (select count(*) from vehicle_state_history h where h.vehicle_id = v.id))
      from vehicles v where v.id = '${vehicleId}'`)
  return JSON.parse(raw)
}

/** Si el repuesto está en stock (`surplus_at`): la prueba de que cancelar la confirmación no lo pasó. */
export function itemSurplusAt(itemId: string): string | null {
  return (
    psql(
      `select coalesce(surplus_at::text, '') from part_items where id = '${itemId}'`,
    ) || null
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// H11 — la sección Logística se abre por clave (`e2e/logistica-por-clave.spec.ts`)
// ─────────────────────────────────────────────────────────────────────────────

const H11_PREFIX = 'E2E H11'
/** El asesor del rol adicional (el spec borra el rol al terminar). */
export const H11_ADVISOR_EMAIL = 'asesor4@importadora.bo'
/** El rol que el spec crea desde `/configuracion/roles`. */
export const H11_ROLE_NAME = 'E2E H11 Encargado de logística'

export interface LogisticsByKeyFixture {
  own: { id: string; name: string; lot: string; reference: string; dui: string }
  other: {
    id: string
    name: string
    lot: string
    reference: string
    dui: string
  }
  destination: { id: string; name: string }
}

/** Borra todo lo del spec: el rol (con sus concesiones), vehículos, DUI, transporte y documentos. */
export function cleanupLogisticsByKey(): void {
  psql(`
    delete from user_roles where role_id in (select id from roles where name = '${H11_ROLE_NAME}');
    delete from role_permissions where role_id in (select id from roles where name = '${H11_ROLE_NAME}');
    delete from roles where name = '${H11_ROLE_NAME}';
    delete from audit_logs
     where action::text = 'vehicle_shipment_transport_updated'
       and target_id in (select id from vehicles where lot like 'E2E-H11-%');
    delete from customs_declaration_vehicles
     where declaration_id in (select id from customs_declarations where dui_number like 'E2E-H11-%');
    delete from customs_declarations where dui_number like 'E2E-H11-%';
    delete from vehicles where lot like 'E2E-H11-%';
  `)
  restoreTransportOffer()
}

/**
 * Dos vehículos en una fase de la cadena (con contenedor y declaración, sin
 * requisitos bloqueantes): uno registrado por el asesor del rol (el PROPIO) y otro por el dueño (el
 * AJENO). Cada uno con su referencia de embarque, su DUI y un documento por revisar, para que aparezca
 * en las cinco pantallas.
 */
export function createLogisticsByKey(): LogisticsByKeyFixture {
  cleanupLogisticsByKey()
  setAsideTransportOffer()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const advisorId = psql(
    `select id from profiles where email = '${H11_ADVISOR_EMAIL}'`,
  )
  // Una fase de la cadena de producción con contenedor y declaración y sin requisitos bloqueantes
  // (así los vehículos entran con sus datos sin que nada los frene).
  const phaseId = psql(`
    select s.id from vehicle_states s
     where s.is_logistics_phase and s.is_active and not s.is_final
       and s.allows_container_assignment and s.allows_customs_declaration
       and not exists (select 1 from vehicle_state_requirements r
                        where r.state_id = s.id and r.is_blocking)
     order by s.sort_order limit 1`)
  const docTypeId = psql(
    `select id from document_types where is_active order by sort_order limit 1`,
  )
  const [origin, destination, otherDestination] = psql(`
    select id || '|' || name from ports where is_available order by name limit 3`)
    .split('\n')
    .map((row) => {
      const [id = '', name = ''] = row.split('|')
      return { id, name }
    })

  const vehicle = (tag: 'PROPIO' | 'AJENO', createdBy: string) => {
    const lot = `E2E-H11-${tag}-${ts}`
    const name = `${H11_PREFIX} ${tag === 'PROPIO' ? 'Propio' : 'Ajeno'} ${ts}`
    const reference = `E2E-H11-REF-${tag}-${ts}`
    const dui = `E2E-H11-DUI-${tag}-${ts}`
    const id = psql(`
      insert into vehicles (lot, name, current_state_id, created_by)
      values ('${lot}', '${name}', '${phaseId}', '${createdBy}')
      returning id`)
    psql(`
      insert into vehicle_transport (vehicle_id, origin_port_id, destination_port_id, booking_reference, updated_by)
      values ('${id}', '${origin?.id}', '${destination?.id}', '${reference}', '${ownerId}');
      insert into vehicle_documents (vehicle_id, document_type_id, filename, status)
      values ('${id}', '${docTypeId}', 'e2e-h11.pdf', 'uploaded');
      with d as (
        insert into customs_declarations (dui_number) values ('${dui}') returning id
      )
      insert into customs_declaration_vehicles (declaration_id, vehicle_id) select d.id, '${id}' from d;`)
    return { id, name, lot, reference, dui }
  }

  return {
    own: vehicle('PROPIO', advisorId),
    other: vehicle('AJENO', ownerId),
    destination: otherDestination ?? { id: '', name: '' },
  }
}

/** Le da al asesor del spec el rol creado desde la pantalla (lo que hace `rbac_grant_role`). */
export function grantH11RoleToAdvisor(): void {
  psql(`
    insert into user_roles (user_id, role_id, granted_by)
    select (select id from profiles where email = '${H11_ADVISOR_EMAIL}'),
           r.id,
           (select id from profiles where email = 'owner@importadora.bo')
      from roles r where r.name = '${H11_ROLE_NAME}'`)
}

/** Las claves que el rol del spec tiene guardadas. */
export function h11RoleKeys(): string[] {
  const out = psql(`
    select rp.permission_key from role_permissions rp
      join roles r on r.id = rp.role_id
     where r.name = '${H11_ROLE_NAME}' order by 1`)
  return out ? out.split('\n') : []
}

/** El puerto de destino guardado en el transporte de un vehículo. */
export function destinationPortOf(vehicleId: string): string {
  return psql(
    `select coalesce(destination_port_id::text, '') from vehicle_transport where vehicle_id = '${vehicleId}'`,
  )
}

// ── La declaración de aduana desde la ficha del vehículo (H8) ────────────────

const DF_PREFIX = 'E2E DF'
const DF_LOT = 'E2E-DF-'

export interface DeclaracionFichaFixture {
  /** Un vehículo en una fase que deja armar la declaración, sin DUI. */
  open: { id: string; name: string; lot: string }
  /** Un vehículo en una fase con «Se puede meter o sacar de una declaración» apagada, sin DUI. */
  closed: { id: string; name: string; lot: string }
  /** Otro vehículo en la fase abierta, ya amparado por `existingDui` (abierta: sin canal de aforo). */
  other: { id: string; name: string; lot: string }
  phases: {
    openId: string
    openName: string
    closedId: string
    closedName: string
  }
  /** El número de la declaración ya existente (del vehículo `other`). */
  existingDui: string
  /** Prefijo de los números de DUI que crean los tests: la limpieza los barre. */
  duiPrefix: string
}

/** Todo lo que crea la fixture, por el prefijo `E2E DF`, el lote `E2E-DF-` y el número `E2E-DF-`. */
export function cleanupDeclaracionFicha(): void {
  // Los vehículos primero (su vínculo con la DUI cascadea), después las declaraciones y las fases.
  psql(`
    delete from vehicles where lot like '${DF_LOT}%';
    delete from customs_declarations where dui_number like '${DF_LOT}%';
    delete from vehicle_states where name like '${DF_PREFIX} %';
  `)
}

/**
 * Dos fases propias —una con la ventana de la declaración encendida (como nace) y otra apagada— y
 * tres vehículos: uno en cada fase sin DUI, y un tercero en la abierta con una DUI propia. Aislado
 * del seed: ninguna fase, vehículo ni declaración de la semilla se toca.
 */
export function createDeclaracionFicha(): DeclaracionFichaFixture {
  cleanupDeclaracionFicha()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const phase = (suffix: string, sort: number, allows: boolean): string =>
    psql(`
      insert into vehicle_states
        (name, sort_order, is_active, is_final, is_logistics_phase, allowed_roles,
         allows_customs_declaration, created_by)
      values
        ('${DF_PREFIX} ${suffix} ${ts}', ${sort}, true, false, true,
         array['owner','admin']::user_role[], ${allows}, '${ownerId}')
      returning id`)
  const openId = phase('Abierta', 9970, true)
  const closedId = phase('Cerrada', 9971, false)
  const vehicle = (label: string, stateId: string) => {
    const lot = `${DF_LOT}${label}-${ts}`
    const name = `${DF_PREFIX} Vehículo ${label} ${ts}`
    const id = psql(`
      insert into vehicles (lot, name, current_state_id, created_by)
      values ('${lot}', '${name}', '${stateId}', '${ownerId}')
      returning id`)
    return { id, name, lot }
  }
  const open = vehicle('A', openId)
  const closed = vehicle('B', closedId)
  const other = vehicle('C', openId)
  const existingDui = `${DF_LOT}EXISTENTE-${ts}`
  const declarationId = psql(`
    insert into customs_declarations (dui_number, created_by)
    values ('${existingDui}', '${ownerId}') returning id`)
  psql(`
    insert into customs_declaration_vehicles (declaration_id, vehicle_id, added_by)
    values ('${declarationId}', '${other.id}', '${ownerId}')`)
  return {
    open,
    closed,
    other,
    phases: {
      openId,
      openName: `${DF_PREFIX} Abierta ${ts}`,
      closedId,
      closedName: `${DF_PREFIX} Cerrada ${ts}`,
    },
    existingDui,
    duiPrefix: `${DF_LOT}${ts}`,
  }
}

/** Enciende o apaga la ventana de la declaración de una fase por detrás de la app (una pantalla vieja no se entera). */
export function setPhaseCustomsWindowBehindTheApp(
  phaseId: string,
  allowed: boolean,
): void {
  psql(
    `update vehicle_states set allows_customs_declaration = ${allowed} where id = '${phaseId}'`,
  )
}

/** La declaración activa de un vehículo, tal como la guarda la base: su número y a cuántos vehículos ampara. */
export function vehicleCustomsFacts(
  vehicleId: string,
): { dui: string | null; vehicles: number; warehouse: string | null } | null {
  const out = psql(`
    select coalesce(d.dui_number, '') || '|' ||
           (select count(*) from customs_declaration_vehicles x
             where x.declaration_id = d.id and x.removed_at is null) || '|' ||
           coalesce(d.customs_warehouse, '')
      from customs_declaration_vehicles c
      join customs_declarations d on d.id = c.declaration_id
     where c.vehicle_id = '${vehicleId}' and c.removed_at is null`)
  if (!out) {
    return null
  }
  const [dui = '', vehicles = '0', warehouse = ''] = out.split('|')
  return {
    dui: dui || null,
    vehicles: Number(vehicles),
    warehouse: warehouse || null,
  }
}

/** Cuántas declaraciones hay con ese número (0 o 1: el número es único). */
export function customsDeclarationCount(duiNumber: string): number {
  return Number(
    psql(
      `select count(*) from customs_declarations where dui_number = '${duiNumber}'`,
    ),
  )
}

/** Si el vínculo del vehículo con alguna declaración quedó dado de baja (sacado, no borrado). */
export function vehicleCustomsRemovedCount(vehicleId: string): number {
  return Number(
    psql(`
      select count(*) from customs_declaration_vehicles
       where vehicle_id = '${vehicleId}' and removed_at is not null`),
  )
}

// ── El bloc de notas del vehículo (S2) ─────────────────────────────────────────────────────────

const BN_PREFIX = 'E2E BN'
const BN_LOT = 'E2E-BN-'

export interface BlocNotasFixture {
  vehicle: { id: string; name: string; lot: string }
  /** Una fase de origen (donde está el vehículo) y una de destino, con la transición configurada. */
  phases: { fromName: string; toName: string }
  /** Otro perfil del seed, autor de las notas "ajenas". */
  otherAuthorId: string
}

/** Todo lo que crea la fixture, por el prefijo `E2E BN` y el lote `E2E-BN-` (las notas se van con el vehículo). */
export function cleanupBlocNotas(): void {
  psql(`
    delete from vehicles where lot like '${BN_LOT}%';
    delete from vehicle_states where name like '${BN_PREFIX} %';
  `)
}

/**
 * Dos fases propias con una transición entre ellas (sin requisitos) y un vehículo del owner en la de
 * origen. Aislado del seed: ninguna fase ni vehículo de la semilla se toca.
 */
export function createBlocNotas({
  withHistory = true,
}: { withHistory?: boolean } = {}): BlocNotasFixture {
  cleanupBlocNotas()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const otherAuthorId = psql(
    `select id from profiles where id <> '${ownerId}' and is_active and not is_blocked order by id limit 1`,
  )
  const phase = (suffix: string, sort: number): string =>
    psql(`
      insert into vehicle_states
        (name, sort_order, is_active, is_final, is_logistics_phase, allowed_roles, created_by)
      values
        ('${BN_PREFIX} ${suffix} ${ts}', ${sort}, true, false, true,
         array['owner','admin']::user_role[], '${ownerId}')
      returning id`)
  const fromId = phase('Origen', 9960)
  const toId = phase('Destino', 9961)
  psql(`
    insert into vehicle_state_transitions (from_state_id, to_state_id, created_by)
    values ('${fromId}', '${toId}', '${ownerId}')`)
  const lot = `${BN_LOT}${ts}`
  const name = `${BN_PREFIX} Vehículo ${ts}`
  const id = psql(`
    insert into vehicles (lot, name, current_state_id, created_by)
    values ('${lot}', '${name}', '${fromId}', '${ownerId}')
    returning id`)
  // Un vehículo real siempre tiene su entrada al flujo en el historial; sin ella no hay «fase en la que estaba».
  if (withHistory) {
    psql(`
      insert into vehicle_state_history (vehicle_id, from_state_id, to_state_id, changed_by, changed_at)
      values ('${id}', null, '${fromId}', '${ownerId}', now() - interval '1 day')`)
  }
  return {
    vehicle: { id, name, lot },
    phases: {
      fromName: `${BN_PREFIX} Origen ${ts}`,
      toName: `${BN_PREFIX} Destino ${ts}`,
    },
    otherAuthorId,
  }
}

/** Una nota de OTRA persona, puesta por detrás de la app (por postgres: el autor lo elige la fixture). */
export function addNoteBehindTheApp(
  vehicleId: string,
  authorId: string,
  body: string,
): string {
  return psql(`
    insert into vehicle_notes (vehicle_id, body, created_by)
    values ('${vehicleId}', '${body}', '${authorId}')
    returning id`)
}

/** Borra suave una nota por detrás de la app: lo que haría OTRA pestaña. */
export function deleteNoteBehindTheApp(noteId: string): void {
  psql(
    `update vehicle_notes set deleted_at = now(), deleted_by = created_by where id = '${noteId}'`,
  )
}

/** Lo que la base guardó del bloc de un vehículo, para comparar con lo que se ve. */
export function blocNotasFacts(vehicleId: string): {
  notes: string[]
  deletedNotes: number
  phaseNotes: number
  historyNotes: string[]
  documents: { filename: string; status: string; type: string }[]
  linkedDocuments: number
} {
  const rows = (sql: string): string[] =>
    psql(sql)
      .split('\n')
      .filter((l) => l !== '')
  return {
    notes: rows(
      `select body from vehicle_notes where vehicle_id = '${vehicleId}' and deleted_at is null order by created_at`,
    ),
    deletedNotes: Number(
      psql(
        `select count(*) from vehicle_notes where vehicle_id = '${vehicleId}' and deleted_at is not null`,
      ),
    ),
    phaseNotes: Number(
      psql(
        `select count(*) from vehicle_notes where vehicle_id = '${vehicleId}' and history_id is not null`,
      ),
    ),
    historyNotes: rows(
      `select coalesce(note, '') from vehicle_state_history where vehicle_id = '${vehicleId}' order by changed_at`,
    ),
    documents: rows(`
      select d.filename || '|' || d.status || '|' || t.name
        from vehicle_documents d join document_types t on t.id = d.document_type_id
       where d.vehicle_id = '${vehicleId}' and d.deleted_at is null
       order by d.created_at`).map((l) => {
      const [filename = '', status = '', type = ''] = l.split('|')
      return { filename, status, type }
    }),
    linkedDocuments: Number(
      psql(`
        select count(*) from vehicle_note_documents l
          join vehicle_notes n on n.id = l.note_id
         where n.vehicle_id = '${vehicleId}'`),
    ),
  }
}

/**
 * Un cambio de fase con nota en `vehicle_state_history` SIN fila en `vehicle_notes`, puesto por detrás
 * de la app: lo que traen los cambios anteriores al bloc y el automático de la subasta (sólo lectura).
 */
export function addHistoryNoteBehindTheApp(
  vehicleId: string,
  note: string,
): void {
  psql(`
    insert into vehicle_state_history (vehicle_id, from_state_id, to_state_id, changed_by, note)
    select '${vehicleId}', null, current_state_id,
           (select id from profiles where email = 'owner@importadora.bo'), '${note}'
      from vehicles where id = '${vehicleId}'`)
}

/** El id de la nota viva MÁS NUEVA del vehículo (para tocarla por detrás de la app). */
export function latestNoteId(vehicleId: string): string {
  return psql(`
    select id from vehicle_notes
     where vehicle_id = '${vehicleId}' and deleted_at is null
     order by created_at desc limit 1`)
}

// ── Llegadas reales (paso 1 de chapería/llegadas/vencimientos) ───────────────────────────────

export interface TransportDates {
  departed: string | null
  chile: string | null
  workshop: string | null
}

/** Las tres fechas de `vehicle_transport` de un vehículo, como las guarda la base (`YYYY-MM-DD`). */
export function vehicleTransportDates(vehicleId: string): TransportDates {
  const [departed = '', chile = '', workshop = ''] = psql(`
    select coalesce(departed_at::text, '') || '|' || coalesce(chile_arrived_at::text, '')
           || '|' || coalesce(workshop_arrived_at::text, '')
      from vehicle_transport where vehicle_id = '${vehicleId}'`).split('|')
  return {
    departed: departed || null,
    chile: chile || null,
    workshop: workshop || null,
  }
}

/** Pone la llegada a Chile de un vehículo POR DETRÁS de la app (el trigger de la base igual la valida). */
export function setChileArrivalBehindTheApp(
  vehicleId: string,
  date: string,
): void {
  psql(
    `update vehicle_transport set chile_arrived_at = '${date}' where vehicle_id = '${vehicleId}'`,
  )
}

// ── Chapería (paso 2 de chapería/llegadas/vencimientos) ──────────────────────────────────────

export interface BodyworkFixture {
  vehicleId: string
  leadId: string
  vehicleName: string
}

/**
 * Un vehículo USA con un cliente (lead del dueño, `current_lead_id`), sin fila de chapería y sin
 * fase: la tarjeta «Chapería» arranca en «Sin presupuesto» y el acordeón «Pagos» de la ficha
 * comercial deja registrar pagos.
 */
export function createBodyworkFixture(): BodyworkFixture {
  const stamp = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const leadId = psql(`
    insert into leads (full_name, primary_phone, created_by)
    values ('E2E Chapería cliente ${stamp}', '+591 6${String(stamp).slice(-7)}', '${ownerId}')
    returning id`)
  const vehicleName = `E2E Chapería ${stamp}`
  const vehicleId = psql(`
    insert into vehicles (lot, name, created_by, current_lead_id)
    values ('E2E-CHAP-${stamp}', '${vehicleName}', '${ownerId}', '${leadId}')
    returning id`)
  return { vehicleId, leadId, vehicleName }
}

/** Borra lo creado: los pagos y el vehículo (la chapería cascadea con él) y después el lead. */
export function cleanupBodyworkFixture(fixture: BodyworkFixture): void {
  psql(`delete from vehicle_payments where vehicle_id = '${fixture.vehicleId}'`)
  psql(`delete from vehicles where id = '${fixture.vehicleId}'`)
  psql(`delete from lead_advisors where lead_id = '${fixture.leadId}'`)
  psql(`delete from leads where id = '${fixture.leadId}'`)
}

/** Un pago CONFIRMADO del vehículo, cargado por detrás de la app (como el que ya existía en producción). */
export function insertConfirmedVehiclePayment(
  fixture: BodyworkFixture,
  concept: string,
  amountUsd: number,
): string {
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  return psql(`
    insert into vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by)
    values ('${fixture.vehicleId}', '${fixture.leadId}', '${concept}', ${amountUsd}, true, '${ownerId}')
    returning id`)
}

/** Un pago PENDIENTE (sin «Confirmado») de chapería, cargado por detrás de la app. Devuelve su id. */
export function insertPendingBodyworkPayment(
  fixture: BodyworkFixture,
  concept: string,
  amountUsd: number,
): string {
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  return psql(`
    insert into vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by, purpose)
    values ('${fixture.vehicleId}', '${fixture.leadId}', '${concept}', ${amountUsd}, false, '${ownerId}', 'bodywork')
    returning id`)
}

/**
 * El sello de confirmación de cada pago del vehículo como lo guarda la base, por concepto:
 * `concepto|confirmado|quién|reciente` (quién = el email de `confirmed_by`, vacío si es NULL;
 * reciente = `confirmed_at` de hace menos de un minuto). Lo estampa el trigger, no la pantalla.
 */
export function paymentConfirmationStamps(vehicleId: string): string[] {
  const out = psql(`
    select string_agg(
      vp.concept || '|' || vp.is_confirmed::text || '|' || coalesce(p.email, '') || '|'
        || coalesce((vp.confirmed_at > now() - interval '1 minute')::text, ''),
      ',' order by vp.concept)
      from vehicle_payments vp left join profiles p on p.id = vp.confirmed_by
     where vp.vehicle_id = '${vehicleId}' and vp.deleted_at is null`)
  return out ? out.split(',') : []
}

/** La fila de `vehicle_bodywork` como la guarda la base: `presupuesto|moneda|taller`. */
export function bodyworkRow(vehicleId: string): string {
  return psql(`
    select coalesce(b.budget_amount::text, '') || '|' || b.budget_currency || '|' || coalesce(c.name, '')
      from vehicle_bodywork b left join contact_companies c on c.id = b.shop_company_id
     where b.vehicle_id = '${vehicleId}'`)
}

/** Los propósitos de los pagos de un vehículo, por concepto: `concepto=propósito`, ordenados. */
export function paymentPurposes(vehicleId: string): string[] {
  const out = psql(`
    select string_agg(concept || '=' || purpose, ',' order by concept)
      from vehicle_payments where vehicle_id = '${vehicleId}' and deleted_at is null`)
  return out ? out.split(',') : []
}

/** El presupuesto de chapería cargado por detrás de la app (la tarjeta tiene su propio spec). */
export function setBodyworkBudget(
  vehicleId: string,
  amount: number,
  currency: 'USD' | 'BOB',
): void {
  psql(`
    insert into vehicle_bodywork (vehicle_id, budget_amount, budget_currency)
    values ('${vehicleId}', ${amount}, '${currency}')`)
}

/**
 * Quién figura en `audit_logs` por cada alta y edición de los pagos del vehículo
 * (`log_payment_changes`): `acción=email`, ordenados.
 */
export function paymentAuditActors(vehicleId: string): string[] {
  const out = psql(`
    select string_agg(a.action::text || '=' || p.email, ',' order by a.action::text, p.email)
      from audit_logs a
      join vehicle_payments vp on vp.id = a.target_id
      join profiles p on p.id = a.actor_id
     where vp.vehicle_id = '${vehicleId}'
       and a.action in ('vehicle_payment_created', 'vehicle_payment_updated')`)
  return out ? out.split(',') : []
}

// ── Chapería como requisito (paso 3b de chapería/llegadas/vencimientos) ──────────────────────

export interface BodyworkRequirementFixture {
  phaseId: string
  phaseName: string
  fromStateId: string
  /** En la fase inicial, con presupuesto USD 2.000 y un pago de chapería confirmado de USD 600 (30 %). */
  vehicleId: string
  leadId: string
  /** Ya adentro de la fase de prueba, sin chapería: es el que «quedaría fuera de regla». */
  insideVehicleId: string
}

/**
 * Una fase de prueba aislada de la cadena real (una sola transición de entrada, desde la fase inicial
 * de verdad, como `createTestPhaseFixture`) y dos vehículos: uno en la inicial con su chapería al 30 %
 * y otro que ya está adentro de la fase, sin chapería. El dueño es quien registra pagos (RLS).
 */
export function createBodyworkRequirementFixture(): BodyworkRequirementFixture {
  const stamp = Date.now()
  const phaseName = `E2E Chapería umbral ${stamp}`
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const fromStateId = psql(
    `select id from vehicle_states where is_initial limit 1`,
  )
  const fromSortOrder = Number(
    psql(`select sort_order from vehicle_states where id = '${fromStateId}'`),
  )
  const phaseId = psql(`
    insert into vehicle_states
      (name, sort_order, is_active, is_final, is_logistics_phase, allowed_roles, created_by)
    values
      ('${phaseName}', ${fromSortOrder + 1}, true, false, true, array['owner','admin']::user_role[], '${ownerId}')
    returning id`)
  psql(`
    insert into vehicle_state_transitions (from_state_id, to_state_id, created_by)
    values ('${fromStateId}', '${phaseId}', '${ownerId}')`)
  const leadId = psql(`
    insert into leads (full_name, primary_phone, created_by)
    values ('E2E Chapería umbral cliente ${stamp}', '+591 7${String(stamp).slice(-7)}', '${ownerId}')
    returning id`)
  const vehicleId = psql(`
    insert into vehicles (lot, name, current_state_id, created_by, current_lead_id)
    values ('E2E-CHU-${stamp}', 'E2E Chapería umbral ${stamp}', '${fromStateId}', '${ownerId}', '${leadId}')
    returning id`)
  const insideVehicleId = psql(`
    insert into vehicles (lot, name, current_state_id, created_by)
    values ('E2E-CHI-${stamp}', 'E2E Chapería adentro ${stamp}', '${phaseId}', '${ownerId}')
    returning id`)
  psql(`
    insert into vehicle_bodywork (vehicle_id, budget_amount, budget_currency)
    values ('${vehicleId}', 2000, 'USD')`)
  psql(`
    insert into vehicle_payments (vehicle_id, lead_id, concept, amount_usd, is_confirmed, created_by, purpose)
    values ('${vehicleId}', '${leadId}', 'Anticipo chapería', 600, true, '${ownerId}', 'bodywork')`)
  return { phaseId, phaseName, fromStateId, vehicleId, leadId, insideVehicleId }
}

/** En orden de FK: pagos, vehículos (chapería e historial cascadean), el lead y la fase. */
export function cleanupBodyworkRequirementFixture(
  fixture: BodyworkRequirementFixture,
): void {
  psql(`delete from vehicle_payments where vehicle_id = '${fixture.vehicleId}'`)
  psql(
    `delete from vehicles where id in ('${fixture.vehicleId}', '${fixture.insideVehicleId}')`,
  )
  psql(`delete from lead_advisors where lead_id = '${fixture.leadId}'`)
  psql(`delete from leads where id = '${fixture.leadId}'`)
  psql(`delete from vehicle_states where id = '${fixture.phaseId}'`)
}

/** El requisito de la fase de prueba como lo guarda la base: `clave|umbral|bloquea`. */
export function phaseRequirementRow(phaseId: string): string {
  return psql(`
    select field_key || '|' || coalesce(threshold_pct::text, '') || '|' || is_blocking
      from vehicle_state_requirements where state_id = '${phaseId}'`)
}

/**
 * Llama a una RPC de USA como `email` (rol `authenticated`, como la app) y devuelve el mensaje con
 * el que la base la rechazó, o `null` si pasó. Para leer el mensaje de la base tal cual, sin la
 * pantalla en el medio.
 */
export function usaRpcError(email: string, call: string): string | null {
  return chinaRpcError(email, call)
}

/** Lo que dice `vehicle_out_of_rule` de un vehículo, como el dueño: sus datos faltantes. */
export function vehicleOutOfRuleFields(vehicleId: string): string {
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  // `set_config` también imprime su valor: la respuesta es la última línea.
  const out = psql(`
    begin;
    ${asUser(ownerId, `select '=' || coalesce(string_agg(f, ',' order by f), '') from public.vehicle_out_of_rule(null, array['${vehicleId}']::uuid[], null) o, unnest(o.missing_fields) f;`)}
    rollback;`)
  return (out.split('\n').at(-1) ?? '').replace(/^=/, '')
}

// ── Documento común de un tipo que vence (embarque y declaración) ─────────────

/** Marca un tipo de documento propio de la prueba como «Vence» (y con qué vigencia sugerida, o ninguna). */
export function setDocumentTypeExpires(
  name: string,
  validityDays: number | null,
): void {
  psql(`
    update document_types
       set expiry_mode = 'renew',
           default_validity_days = ${validityDays ?? 'null'},
           expiry_warn_days = 30
     where name = '${name}'`)
}

/** Las filas vivas de un tipo en un grupo de vehículos: a quién, qué fechas y a qué objeto apuntan. */
export function commonDocumentRows(
  vehicleIds: readonly string[],
  documentTypeName: string,
): {
  vehicleId: string
  status: string
  expiresOn: string | null
  issuedAt: string | null
  storagePath: string
}[] {
  const ids = vehicleIds.map((id) => `'${id}'`).join(',')
  const out = psql(`
    select coalesce(json_agg(json_build_object(
             'vehicleId', d.vehicle_id, 'status', d.status, 'expiresOn', d.expires_on,
             'issuedAt', d.issued_at, 'storagePath', d.storage_path)
           order by d.vehicle_id), '[]'::json)
      from vehicle_documents d
      join document_types t on t.id = d.document_type_id
     where d.vehicle_id in (${ids}) and t.name = '${documentTypeName}'
       and d.deleted_at is null`)
  return JSON.parse(out) as {
    vehicleId: string
    status: string
    expiresOn: string | null
    issuedAt: string | null
    storagePath: string
  }[]
}

/** El id de una declaración por su número de DUI. */
export function declarationIdByDui(dui: string): string {
  return psql(`select id from customs_declarations where dui_number = '${dui}'`)
}

/** Suma un vehículo a una declaración por SQL (la ficha ya está probada en `declaracion-ficha.spec.ts`). */
export function addVehicleToDeclaration(
  declarationId: string,
  vehicleId: string,
): void {
  psql(`
    insert into customs_declaration_vehicles (declaration_id, vehicle_id, added_by)
    values ('${declarationId}', '${vehicleId}',
            (select id from profiles where email = 'owner@importadora.bo'))`)
}

// ── /perfil: la barra de guardado (perfil-guardado.spec.ts) ───────────────────

/** Las columnas de `profiles` que escriben `updateProfile` y `updateSocial`, más `updated_at`. */
const PROFILE_FORM_COLUMNS = [
  'full_name',
  'phone',
  'handle',
  'avatar_url',
  'bio',
  'address',
  'website',
  'social_fb',
  'social_ig',
  'social_x',
  'social_wa',
  'social_yt',
  'social_tiktok',
  'public_whatsapp',
  'is_public_profile',
  'updated_at',
] as const

/** Las filas de `profiles` de esos correos, enteras, para devolverlas tal cual al terminar. */
export function snapshotProfiles(emails: readonly string[]): string {
  const list = emails.map((email) => `'${email}'`).join(',')
  return psql(`
    select coalesce(jsonb_agg(to_jsonb(p)), '[]'::jsonb)
      from profiles p
     where p.email in (${list})`)
}

/**
 * Devuelve las filas de `snapshotProfiles` como estaban, `updated_at` incluido: con
 * `session_replication_role = replica` no corre `set_updated_at` (ni ningún otro trigger).
 */
export function restoreProfiles(snapshot: string): void {
  const columns = PROFILE_FORM_COLUMNS.map((c) => `${c} = s.${c}`).join(', ')
  psql(`
    begin;
    set local session_replication_role = replica;
    update profiles p set ${columns}
      from jsonb_populate_recordset(null::profiles, $snapshot$${snapshot}$snapshot$::jsonb) s
     where p.id = s.id;
    commit;`)
}

export interface ProfileFormFacts {
  fullName: string
  handle: string | null
  avatarUrl: string | null
  address: string | null
  socialFb: string | null
}

/** Lo que guarda la base de un perfil, como postgres. */
export function profileFormFacts(email: string): ProfileFormFacts {
  return JSON.parse(
    psql(`
      select json_build_object('fullName', full_name, 'handle', handle,
                               'avatarUrl', avatar_url, 'address', address,
                               'socialFb', social_fb)
        from profiles where email = '${email}'`),
  ) as ProfileFormFacts
}

export interface ProfileWhatsappFacts {
  publicWhatsapp: string | null
  socialWa: string | null
  isPublicProfile: boolean
}

/** Los dos WhatsApp de un perfil y si está publicado, como postgres. */
export function profileWhatsappFacts(email: string): ProfileWhatsappFacts {
  return JSON.parse(
    psql(`
      select json_build_object('publicWhatsapp', public_whatsapp,
                               'socialWa', social_wa,
                               'isPublicProfile', is_public_profile)
        from profiles where email = '${email}'`),
  ) as ProfileWhatsappFacts
}

/** Deja un perfil con estos dos números y este estado público (los devuelve `restoreProfiles`). */
export function setProfileWhatsapp(
  email: string,
  state: ProfileWhatsappFacts,
): void {
  const literal = (v: string | null) => (v == null ? 'null' : `'${v}'`)
  psql(`
    update profiles
       set public_whatsapp = ${literal(state.publicWhatsapp)},
           social_wa = ${literal(state.socialWa)},
           is_public_profile = ${state.isPublicProfile}
     where email = '${email}'`)
}

// ── Fotos y características de las cotizaciones China y Oficina ──────────────

const OF_PREFIX = 'E2E OF'

/** La portada va con `sort_order` 0 pero se INSERTA segunda: el orden de inserción no es el del catálogo. */
export const OF_COVER_URL = '/img/hero.jpg?e2e=portada'
const OF_OTHER_URLS = [
  '/img/logo_ip.png?e2e=foto2',
  '/img/logo_ip-dark.png?e2e=foto3',
]

/**
 * Montos sembrados de cero distinto, uno por concepto, para que un rótulo mal puesto o una fila de
 * otro origen no pase por casualidad. La suma nominal de China es 20 600 (`chinaNominalTotalUsd`).
 */
export const OF_CHINA_SNAPSHOT = {
  purchase_china: 15000,
  export_docs: 300,
  transfer: 150,
  crane: 200,
  transport: 1800,
  logistics_commission: 500,
  entry_docs: 250,
  policy_usd: 2400,
  total_usd: 21000,
  constants_used: {
    quote_china_ga_percent: 0.1,
    quote_china_iva_percent: 0.14,
    quote_china_ice_percent: 0.18,
  },
}
export const OF_OFFICE_AGREED = 25000
export const OF_OFFICE_DISCOUNT = 1500

export interface OrigenFotosFixture {
  /** China con tres fotos y su ficha técnica sembrada. */
  china: { quoteId: string; title: string }
  /** Oficina con dos fotos y su ficha técnica sembrada. */
  office: { quoteId: string; title: string }
  /** China cuyo modelo no tiene fotos: la card y el drawer pintan el placeholder. */
  chinaNoPhotos: { quoteId: string; title: string }
  /** China cuyo modelo está en la papelera: el vínculo sigue puesto, el embed vuelve null. */
  chinaTrashed: { quoteId: string; title: string }
  /** China sin modelo vinculado. */
  chinaNoVehicle: { quoteId: string; title: string }
  /** El nombre de los vehículos sembrados, para buscarlos en las pantallas. */
  names: { china: string; office: string; noPhotos: string }
  /** Cuántas fotos tiene cada uno. */
  photoCount: { china: number; office: number }
  /** Los ids del modelo China, su categoría y la unidad de Oficina. */
  ids: { chinaVehicle: string; chinaCategory: string; officeVehicle: string }
}

/**
 * `count` cotizaciones China más sobre el modelo con fotos del fixture, más nuevas que las demás
 * (la lista va por `created_at` desc): llenan la primera página de la pestaña de la ficha y
 * empujan la del fixture a la segunda. Se limpian con el resto, por el prefijo `E2E OF`.
 */
export function addChinaQuotesToFixture(
  fx: OrigenFotosFixture,
  count: number,
): void {
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  psql(`
    insert into quotes (created_by, import_source, kind, status, title, catalog_vehicle_id,
                        computed_total_usd, computed_total_usd_blue, computed_total_bob)
    select '${ownerId}', 'china', 'preliminary', 'active', '${OF_PREFIX} extra ' || g || ' ' || ${Date.now()},
           '${fx.ids.chinaVehicle}', 10000 + g, 10000 + g, 70000 + g
      from generate_series(1, ${count}) g`)
}

/** Todo lo que `createOrigenFotosFixture` crea, por el prefijo `E2E OF`. */
export function cleanupOrigenFotos(): void {
  psql(`
    create temp table _of_batches as
      select trash_batch_id as id from catalog_vehicles
       where description like '${OF_PREFIX}%' and trash_batch_id is not null;
    delete from audit_logs where target_id in
      (select id from quotes where title like '${OF_PREFIX}%');
    delete from quotes where title like '${OF_PREFIX}%';
    delete from catalog_vehicles where description like '${OF_PREFIX}%';
    delete from office_vehicles where title like '${OF_PREFIX}%';
    delete from catalog_categories where name like '${OF_PREFIX}%';
    delete from trash_batches where id in (select id from _of_batches);
    drop table _of_batches;
  `)
}

export function createOrigenFotosFixture(): OrigenFotosFixture {
  cleanupOrigenFotos()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const categoryId = psql(`
    insert into catalog_categories (name, created_by, is_active)
    values ('${OF_PREFIX} categoría ${ts}', '${ownerId}', true) returning id`)

  const names = {
    china: `${OF_PREFIX} Song ${ts}`,
    office: `${OF_PREFIX} Hilux ${ts}`,
    noPhotos: `${OF_PREFIX} sin fotos ${ts}`,
  }

  const catalog = (description: string) =>
    psql(`
      insert into catalog_vehicles
        (category_id, description, brand, model, year, condition, mileage_km, fuel_type,
         displacement_cc, drivetrain, transmission, body_style, created_by, fob_usd, purchase_price_china, note)
      values ('${categoryId}', '${description}', 'E2E Marca', 'Modelo OF', 2033, 'used', 12345,
              'plugin_hybrid', 1498, 'delantera', 'automatic', 'crossover', '${ownerId}',
              99111, 88222, 'nota interna que no debe salir')
      returning id`)
  const chinaId = catalog(names.china)
  const noPhotosId = catalog(names.noPhotos)
  const trashedId = catalog(`${OF_PREFIX} papelera ${ts}`)

  // La portada (sort_order 0) se inserta en el medio.
  psql(`
    insert into catalog_vehicle_images (catalog_vehicle_id, url, sort_order) values
      ('${chinaId}', '${OF_OTHER_URLS[1]}', 2),
      ('${chinaId}', '${OF_COVER_URL}', 0),
      ('${chinaId}', '${OF_OTHER_URLS[0]}', 1)`)

  const officeId = psql(`
    insert into office_vehicles
      (title, brand, model, year, color, condition, mileage_km, transmission, fuel_type,
       engine_type, drivetrain, doors, passengers, price_usd, vin, plate, note, created_by)
    values ('${names.office}', 'Toyota', 'Hilux', 2034, 'Blanco OF', 'used', 45678, 'manual',
            'diesel', '2.8 turbo OF', '4x4', 4, 5, 31000, 'VIN-OF-NO-SALE', 'PLACA-OF', 'nota interna oficina',
            '${ownerId}')
    returning id`)
  psql(`
    insert into office_vehicle_images (office_vehicle_id, url, sort_order) values
      ('${officeId}', '${OF_OTHER_URLS[0]}', 1),
      ('${officeId}', '${OF_COVER_URL}', 0)`)

  const quote = (
    source: 'china' | 'office',
    tag: string,
    link: { catalog?: string; office?: string },
    amounts: {
      china_snapshot?: object
      fob_or_msrp?: number
      discount_usd?: number
    } = {},
  ) => {
    const title = `${OF_PREFIX} ${tag} ${ts}`
    const id = psql(`
      insert into quotes (created_by, import_source, kind, status, title,
                          catalog_vehicle_id, office_vehicle_id,
                          computed_total_usd, computed_total_usd_blue, computed_total_bob, computed_cif, computed_fees,
                          fob_or_msrp, discount_usd, china_snapshot)
      values ('${ownerId}', '${source}', 'preliminary', 'active', '${title}',
              ${link.catalog ? `'${link.catalog}'` : 'null'}, ${link.office ? `'${link.office}'` : 'null'},
              23450.50, 23450.50, 163500, 19800, 1250,
              ${amounts.fob_or_msrp ?? 0}, ${amounts.discount_usd ?? 'null'},
              ${amounts.china_snapshot ? `'${JSON.stringify(amounts.china_snapshot)}'::jsonb` : 'null'})
      returning id`)
    return { quoteId: id, title }
  }

  const fx: OrigenFotosFixture = {
    china: quote(
      'china',
      'china con fotos',
      { catalog: chinaId },
      { china_snapshot: OF_CHINA_SNAPSHOT },
    ),
    office: quote(
      'office',
      'oficina con fotos',
      { office: officeId },
      { fob_or_msrp: OF_OFFICE_AGREED, discount_usd: OF_OFFICE_DISCOUNT },
    ),
    chinaNoPhotos: quote('china', 'china sin fotos', { catalog: noPhotosId }),
    chinaTrashed: quote('china', 'china en papelera', { catalog: trashedId }),
    chinaNoVehicle: quote('china', 'china sin vehiculo', {}),
    names,
    photoCount: { china: 3, office: 2 },
    ids: {
      chinaVehicle: chinaId,
      chinaCategory: categoryId,
      officeVehicle: officeId,
    },
  }
  trashShowcaseVehicle('catalog_vehicles', trashedId)
  return fx
}

// ── Compra dealer USA (e2e/cotizacion-compra-directa.spec.ts) ────────────────
//
// El spec crea sus cotizaciones por la UI (es el primero que maneja un cotizador de punta a
// punta); acá sólo se limpian por prefijo de título y se lee la fila guardada para comprobar
// lo que la pantalla no muestra (preventa, sin vehículo, contenedor, impuestos en NULL).

export const COMPRA_DIRECTA_PREFIX = 'E2E compra dealer'

export function cleanupCompraDirecta(): void {
  psql(`
    delete from audit_logs where target_id in
      (select id from quotes where title like '${COMPRA_DIRECTA_PREFIX}%');
    delete from quotes where title like '${COMPRA_DIRECTA_PREFIX}%';
  `)
}

export interface CompraDirectaRow {
  import_source: string
  kind: string
  dealer_container: number | null
  vehicle_id: string | null
  formula_version_id: string | null
  card_template_version_id: string | null
  total_usd_blue: number
  total_usd: number
  total_bob: number
  hybrid_export_cost: number
  computed_tax_total: number | null
  policy_manual: boolean | null
  nationalization_usd: number | null
}

/**
 * La fila guardada de una Compra dealer USA por título. Una pareja 20/40 son DOS filas con el mismo título:
 * `container` elige cuál (sin él, `limit 1` por contenedor ascendente: la de 20 pies, la misma que el listado
 * pone primero).
 */
export function readCompraDirecta(
  title: string,
  container?: 20 | 40,
): CompraDirectaRow | null {
  const out = psql(`
    select row_to_json(q) from (
      select import_source, kind, dealer_container, vehicle_id, formula_version_id,
             card_template_version_id,
             computed_total_usd_blue::float8 as total_usd_blue,
             computed_total_usd::float8 as total_usd,
             computed_total_bob::float8 as total_bob,
             hybrid_export_cost::float8 as hybrid_export_cost,
             computed_tax_total::float8 as computed_tax_total,
             (constants_snapshot->>'policy_manual')::boolean as policy_manual,
             (constants_snapshot->>'nationalization_usd')::float8 as nationalization_usd
        from quotes
       where title = '${title.replace(/'/g, "''")}'
         ${container === undefined ? '' : `and dealer_container = ${container}`}
       order by dealer_container nulls last, id
       limit 1
    ) q
  `)
  return out ? (JSON.parse(out) as CompraDirectaRow) : null
}

// ── La pareja 20/40 de Compra dealer USA, sembrada (e2e/cotizaciones-dealer-pareja-listado.spec.ts) ───────
//
// La pantalla no crea parejas hasta P4 (docs/dealer-pareja.md §11): el listado, el drawer, la ficha del lead y el
// chat se prueban con parejas sembradas por SQL. Una pareja son DOS filas con el mismo `dealer_pair_id`,
// `created_at`, título, lead y estado, insertadas en UNA sentencia (el trigger diferido las valida al commit).
// Cada pareja vive en su propia ventana de fechas (años 2031-2032, lejos de lo real) para que los filtros del
// listado (`creado_desde`/`creado_hasta`) aíslen exactamente lo sembrado.

export const DEALER_PAIR_PREFIX = 'E2E pareja dealer'
const DEALER_PAIR_CHAT = `${DEALER_PAIR_PREFIX} chat`

const OWNER_ID_SQL = `(select id from profiles where email = 'owner@importadora.bo')`

export interface DealerPairFixture {
  pairId: string
  title: string
  id20: string
  id40: string
}

export function seedDealerPair(o: {
  title: string
  /** ISO con zona: `2031-06-10T12:00:00Z`. */
  createdAt: string
  total20: number
  total40: number
  leadId?: string | null
  status?: 'active' | 'invalid'
}): DealerPairFixture {
  const lead = o.leadId ? `'${o.leadId}'` : 'null'
  const row = (container: 20 | 40, total: number) => `(
      ${OWNER_ID_SQL}, '${o.createdAt}', '${o.createdAt}', 'dealer', 'preliminary', '${o.status ?? 'active'}',
      '${o.title.replace(/'/g, "''")}', ${lead}, ${container}, (select pid from p),
      ${total}, ${total}, ${total * 12.3}, 12.3, 6.97)`
  const out = psql(`
    with p as (select gen_random_uuid() as pid),
    ins as (
      insert into quotes
        (created_by, created_at, updated_at, import_source, kind, status, title, lead_id,
         dealer_container, dealer_pair_id, computed_total_usd, computed_total_usd_blue,
         computed_total_bob, blue_dollar, official_dollar)
      values ${row(20, o.total20)}, ${row(40, o.total40)}
      returning id, dealer_container, dealer_pair_id
    )
    select json_build_object(
      'pairId', (select dealer_pair_id from ins limit 1),
      'id20', (select id from ins where dealer_container = 20),
      'id40', (select id from ins where dealer_container = 40))
  `)
  return {
    ...(JSON.parse(out) as Omit<DealerPairFixture, 'title'>),
    title: o.title,
  }
}

/**
 * `count` dealer SUELTAS (20 pies, sin pareja) tituladas `<prefijo> 01`, `02`…, la primera en `firstAt` y cada
 * una `stepSeconds` más vieja que la anterior. Devuelve los títulos, de la más nueva a la más vieja.
 */
export function seedDealerSingles(o: {
  prefix: string
  count: number
  firstAt: string
  stepSeconds?: number
  leadId?: string | null
}): string[] {
  const lead = o.leadId ? `'${o.leadId}'` : 'null'
  psql(`
    insert into quotes
      (created_by, created_at, updated_at, import_source, kind, status, title, lead_id,
       dealer_container, computed_total_usd, computed_total_usd_blue, computed_total_bob, blue_dollar, official_dollar)
    select ${OWNER_ID_SQL},
           timestamptz '${o.firstAt}' - (i * ${o.stepSeconds ?? 1}) * interval '1 second',
           timestamptz '${o.firstAt}', 'dealer', 'preliminary', 'active',
           '${o.prefix} ' || lpad((i + 1)::text, 2, '0'), ${lead}, 20,
           5000 + i, 5000 + i, (5000 + i) * 12.3, 12.3, 6.97
      from generate_series(0, ${o.count - 1}) i
  `)
  return Array.from(
    { length: o.count },
    (_, i) => `${o.prefix} ${String(i + 1).padStart(2, '0')}`,
  )
}

/** Un lead del dueño para colgarle cotizaciones de la sección (se borra con `cleanupDealerPairs`). */
export function seedDealerPairLead(suffix: string): string {
  const phone = `+5917${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`
  return psql(`
    insert into leads (full_name, primary_phone, created_by)
    values ('${DEALER_PAIR_PREFIX} ${suffix}', '${phone}', ${OWNER_ID_SQL})
    returning id`)
}

/**
 * UNA conversación (grupo, con el dueño de miembro: se abre en `/chat?c=<id>`) con un mensaje de ficha por cada
 * cotización, en ese orden. Un mensaje que cita una cotización frena su borrado (FK RESTRICT + el chequeo de
 * `delete_quote`). Devuelve el id de la conversación.
 */
export function seedChatQuoteRefs(quoteIds: readonly string[]): string {
  const rows = quoteIds
    .map(
      (id, i) =>
        `(${OWNER_ID_SQL}, 'quote', '${id}', now() + interval '${i} second')`,
    )
    .join(', ')
  return psql(`
    with c as (
      insert into chat_conversations (kind, name, created_by)
      values ('group', '${DEALER_PAIR_CHAT}', ${OWNER_ID_SQL})
      returning id
    ),
    m as (
      insert into chat_conversation_members (conversation_id, member_id)
      select id, ${OWNER_ID_SQL} from c
    ),
    msg as (
      insert into chat_messages (conversation_id, sender_id, kind, quote_id, created_at)
      select c.id, v.sender, v.kind, v.quote::uuid, v.at
        from c, (values ${rows}) as v(sender, kind, quote, at)
    )
    select id from c
  `)
}

/** Un mensaje de chat que cita la cotización (ver `seedChatQuoteRefs`). */
export function seedChatQuoteRef(quoteId: string): void {
  seedChatQuoteRefs([quoteId])
}

// ── Fichas a 390 px (e2e/fichas-tira-pestanas.spec.ts) ─────────────────────────────────────────────────────────

export const FICHA_PREFIX = 'E2E ficha tira'

/**
 * Un lead (con una pareja dealer, para que la pestaña «Cotizaciones» lleve su conteo) y un vehículo USA, para abrir
 * sus fichas (`/leads/<id>`, `/vehiculos/usa/<id>`). Se limpian con `cleanupFichas`.
 */
export function seedFichas(): { leadId: string; vehicleId: string } {
  const leadId = psql(`
    insert into leads (full_name, primary_phone, created_by)
    values ('${FICHA_PREFIX} lead', '+59170012345', ${OWNER_ID_SQL})
    returning id`)
  const vehicleId = psql(`
    insert into vehicles (lot, name, current_state_id, created_by)
    values ('E2E-FICHA-${Date.now()}', '${FICHA_PREFIX} vehículo',
            (select id from vehicle_states where is_initial limit 1), ${OWNER_ID_SQL})
    returning id`)
  seedDealerPair({
    title: `${DEALER_PAIR_PREFIX} ficha tira`,
    createdAt: '2031-04-10T12:00:00Z',
    total20: 10000,
    total40: 18000,
    leadId,
  })
  return { leadId, vehicleId }
}

export function cleanupFichas(): void {
  psql(`
    delete from audit_logs where target_id in
      (select id from quotes where title like '${DEALER_PAIR_PREFIX} ficha tira%');
    delete from quotes where title like '${DEALER_PAIR_PREFIX} ficha tira%';
    delete from vehicles where name like '${FICHA_PREFIX}%';
    delete from leads where full_name like '${FICHA_PREFIX}%';
  `)
}

// ── Compartir (e2e/compartir-dealer-pareja.spec.ts) ─────────────────────────────────────────────────────────────

export const SHARE_USA_LOT = 'E2E-SHARE-USA'

/**
 * Una cotización USA con su vehículo, para el humo de Compartir (una tarjeta y ningún selector). Titulada con el
 * prefijo de `DEALER_PAIR_PREFIX`, así que `cleanupDealerPairs` borra la cotización; el vehículo, `cleanupShareUsa`
 * (después de aquélla: la cotización lo referencia).
 */
export function seedShareUsaQuote(o: {
  title: string
  /** ISO con zona: `2032-02-10T12:00:00Z`. */
  createdAt: string
}): string {
  return psql(`
    with v as (
      insert into vehicles (lot, name, current_state_id, created_by)
      values ('${SHARE_USA_LOT}', '${o.title.replace(/'/g, "''")}',
              (select id from vehicle_states where is_initial limit 1), ${OWNER_ID_SQL})
      returning id
    )
    insert into quotes
      (created_by, created_at, updated_at, import_source, kind, status, title, vehicle_id,
       computed_total_usd, computed_total_usd_blue, computed_total_bob, blue_dollar, official_dollar)
    select ${OWNER_ID_SQL}, '${o.createdAt}', '${o.createdAt}', 'usa', 'preliminary', 'active',
           '${o.title.replace(/'/g, "''")}', v.id, 21000, 21000, 258300, 12.3, 6.97
      from v
    returning id
  `)
}

export function cleanupShareUsa(): void {
  psql(`
    delete from audit_logs where target_id in
      (select id from vehicles where lot = '${SHARE_USA_LOT}');
    delete from vehicles where lot = '${SHARE_USA_LOT}';
  `)
}

export interface DealerPairRow {
  id: string
  container: number | null
  status: string
}

/** Las filas guardadas de un título (la pareja entera, o ninguna si se borró), la de 20 primero. */
export function readDealerPairRows(title: string): DealerPairRow[] {
  const out = psql(`
    select coalesce(json_agg(row_to_json(q) order by q.container nulls last), '[]'::json) from (
      select id, dealer_container as container, status
        from quotes where title = '${title.replace(/'/g, "''")}'
    ) q
  `)
  return JSON.parse(out) as DealerPairRow[]
}

/** Limpia todo lo de esta sección: mensajes que citan, la conversación, la auditoría, las cotizaciones y los leads. */
export function cleanupDealerPairs(): void {
  psql(`
    delete from chat_messages where quote_id in
      (select id from quotes where title like '${DEALER_PAIR_PREFIX}%');
    delete from chat_conversations where name = '${DEALER_PAIR_CHAT}';
    delete from audit_logs where target_id in
      (select id from quotes where title like '${DEALER_PAIR_PREFIX}%');
    delete from quotes where title like '${DEALER_PAIR_PREFIX}%';
    delete from leads where full_name like '${DEALER_PAIR_PREFIX}%';
  `)
}

// ── El cotizador de la pareja 20/40 de Compra dealer USA (e2e/cotizacion-dealer-pareja.spec.ts) ───────
//
// El spec crea las parejas por la UI y acá lee lo que la pantalla no muestra: las DOS filas con su pareja, su destino,
// sus transportes y su `updated_at` (el token del bloqueo optimista, como texto: un número perdería los
// microsegundos). Una dealer SUELTA (anterior a la pareja) no se puede crear por la UI, así que se siembra.

export const COTIZADOR_PAREJA_PREFIX = 'E2E cotizador pareja'

export function cleanupCotizadorPareja(): void {
  psql(`
    delete from audit_logs where target_id in
      (select id from quotes where title like '${COTIZADOR_PAREJA_PREFIX}%');
    delete from quotes where title like '${COTIZADOR_PAREJA_PREFIX}%';
  `)
}

export interface DealerPairColumns {
  id: string
  container: number | null
  pair_id: string | null
  destination: string | null
  transport: number
  hybrid_export_cost: number
  dealer_price: number
  /** `fob_or_msrp`: el valor tabla (0 con USA → Chile). */
  table_value: number
  documentation: number
  total_usd_blue: number
  /** `constants_snapshot.vehicle_type`: `null` en una dealer anterior al tipo de vehículo. */
  vehicle_type: string | null
  /** El snapshot entero (póliza congelada, bandera del export quitado, tipo…). */
  snapshot: Record<string, unknown> | null
  lead_id: string | null
  updated_at: string
}

/** Las filas de un título —la pareja entera, la de 20 pies primero— con lo que el cotizador de la pareja escribe. */
export function readDealerPairColumns(title: string): DealerPairColumns[] {
  const out = psql(`
    select coalesce(json_agg(row_to_json(q) order by q.container nulls last, q.id), '[]'::json) from (
      select id, dealer_container as container, dealer_pair_id as pair_id, dealer_destination as destination,
             transport::float8 as transport, hybrid_export_cost::float8 as hybrid_export_cost,
             auction::float8 as dealer_price, fob_or_msrp::float8 as table_value,
             documentation::float8 as documentation, computed_total_usd_blue::float8 as total_usd_blue,
             constants_snapshot ->> 'vehicle_type' as vehicle_type, constants_snapshot as snapshot,
             lead_id, updated_at::text as updated_at
        from quotes where title = '${title.replace(/'/g, "''")}'
    ) q
  `)
  return JSON.parse(out) as DealerPairColumns[]
}

/**
 * Deja la pareja de un título como la guardaba el código ANTERIOR al tipo de vehículo: sin `vehicle_type` en el
 * snapshot de las dos filas (una sola sentencia: el trigger diferido compara el snapshot al commit). Todo lo demás
 * —las columnas, la marca del export quitado— queda como lo escribió la pantalla.
 */
export function stripDealerVehicleType(title: string): void {
  psql(`
    update quotes set constants_snapshot = constants_snapshot - 'vehicle_type'
     where import_source = 'dealer' and title = '${title.replace(/'/g, "''")}';
  `)
}

/**
 * Una dealer SUELTA (sin pareja), como las que existían antes de la pareja: el modo suelta del cotizador se sigue
 * usando para editarlas. Con los montos justos para que el editor la abra y se pueda guardar.
 */
export function seedDealerSingle(o: {
  title: string
  container: 20 | 40
  dealerPrice: number
}): string {
  return psql(`
    insert into quotes
      (created_by, import_source, kind, status, title, dealer_container, auction,
       transport, computed_total_usd, computed_total_usd_blue, computed_total_bob, blue_dollar, official_dollar)
    values (${OWNER_ID_SQL}, 'dealer', 'preliminary', 'active', '${o.title.replace(/'/g, "''")}', ${o.container},
            ${o.dealerPrice}, ${o.container === 20 ? 9000 : 5300}, ${o.dealerPrice}, ${o.dealerPrice},
            ${o.dealerPrice * 12.3}, 12.3, 11.84)
    returning id
  `)
}

// ── Tarifas de transporte de dealer (el modal de la celda «Transporte») ──────
//
// La ruta `dealer` la siembra la migración sin tarifas; el spec arma los destinos que necesita
// y los devuelve a como estaban con `restoreDealerTransport` (la ruta vuelve con su id sembrado).

export interface DealerRateSeed {
  category: string
  /** `null` = el destino no tiene precio para ese contenedor. */
  price_20: number | null
  price_40: number | null
}

/** Deja la ruta `dealer` con exactamente estos destinos (la crea si no está). */
export function seedDealerTransport(rates: readonly DealerRateSeed[]): void {
  const n = (v: number | null) => (v === null ? 'null' : String(v))
  psql(`
    insert into public.transport_routes (key, name, sort_order)
    values ('dealer', 'Transporte dealer USA', 4) on conflict (key) do nothing;
    delete from public.transport_rates
     where route_id = (select id from public.transport_routes where key = 'dealer');
    ${rates
      .map(
        (
          r,
          i,
        ) => `insert into public.transport_rates (route_id, category, price_20, price_40, sort_order)
      select id, '${r.category.replace(/'/g, "''")}', ${n(r.price_20)}, ${n(r.price_40)}, ${i}
        from public.transport_routes where key = 'dealer';`,
      )
      .join('\n    ')}
  `)
}

/** Borra la ruta `dealer` (sus tarifas caen en cascada): el estado «la ruta no existe». */
export function removeDealerTransportRoute(): void {
  psql(`delete from public.transport_routes where key = 'dealer';`)
}

/** Devuelve la ruta `dealer` a la sembrada: sin tarifas. */
export function restoreDealerTransport(): void {
  removeDealerTransportRoute()
  restoreSeedConfig(['transport_routes', 'transport_rates'])
}

/** Los precios guardados de un destino de la ruta `dealer`. */
export function readDealerRate(
  category: string,
): { price_20: number | null; price_40: number | null } | null {
  const out = psql(`
    select row_to_json(q) from (
      select r.price_20::float8 as price_20, r.price_40::float8 as price_40
        from public.transport_rates r
        join public.transport_routes t on t.id = r.route_id
       where t.key = 'dealer' and r.category = '${category.replace(/'/g, "''")}'
    ) q
  `)
  return out
    ? (JSON.parse(out) as { price_20: number | null; price_40: number | null })
    : null
}

/** La versión publicada de la fórmula de un origen y el valor de una de sus claves. */
export function readPublishedFormulaParam(
  source: 'usa' | 'china' | 'dealer',
  key: string,
): { version: number; value: number } | null {
  const out = psql(`
    select row_to_json(q) from (
      select version, (params->>'${key.replace(/'/g, "''")}')::float8 as value
        from quote_formula_versions
       where import_source = '${source}' and status = 'published'
    ) q
  `)
  return out ? (JSON.parse(out) as { version: number; value: number }) : null
}

/**
 * Devuelve la fórmula de un origen a la versión `version` (la sembrada): borra lo que publicó un ⚙
 * después (versiones mayores y borradores) y re-publica esa. `restoreSeedConfig` no alcanza: sólo
 * repone filas que faltan, y acá la versión existe, archivada.
 */
export function resetFormulaTo(
  source: 'usa' | 'china' | 'dealer',
  version: number,
): void {
  psql(`
    delete from quote_formula_versions
     where import_source = '${source}' and (version is null or version > ${version});
    update quote_formula_versions
       set status = 'published', superseded_at = null
     where import_source = '${source}' and version = ${version};
  `)
}

// ── Motivos del «actualizar» de un vehículo USA ──────────────────────────────
//
// `e2e/vehiculo-actualizar-motivos.spec.ts`: el UPDATE de un vehículo que afecta 0 filas lo
// provocan la papelera, la policy `"vehicles: editar"` y el perfil bloqueado, y los tres dan lo
// mismo sin error. Cada caso necesita un vehículo propio (creado por un asesor concreto) que la
// propia app no puede armar por UI. Los lotes son de 8 dígitos porque el importador sólo
// acepta 6 a 9; el nombre lleva el prefijo para poder borrarlos sin tocar nada del seed.

export const MOTIVOS_PREFIX = 'E2E Motivos'

export interface MotivosVehicle {
  id: string
  lot: string
  name: string
}

export interface MotivosVehicleInput {
  /** Etiqueta corta, parte del nombre: `E2E Motivos <label>`. */
  label: string
  /** Lote de 8 dígitos. */
  lot: string
  /** Email del asesor que lo creó (`created_by`). */
  createdBy: string
  platform: 'copart' | 'iaai' | null
  vin?: string
  /** Fase propia (de `createMotivosPhase`). */
  phaseId?: string
  /** El enlace del listado, tal cual se guardaría: la base deriva de él `source_key`. */
  sourceUrl?: string
  /**
   * Otras columnas de `vehicles` (color, motor, `image_url_2`, `sale_status`, `sale_flags`…):
   * texto, número o lista de textos. Los nombres de columna los pone el test, no un usuario.
   */
  extra?: Record<string, string | number | string[]>
}

/** Un valor de `MotivosVehicleInput.extra` como literal SQL. */
function sqlLiteral(v: string | number | string[]): string {
  if (typeof v === 'number') {
    return String(v)
  }
  const quote = (t: string) => `'${t.replace(/'/g, "''")}'`
  return Array.isArray(v)
    ? `array[${v.map(quote).join(',')}]::text[]`
    : quote(v)
}

/** Borra todo lo del spec y deja desbloqueados a los asesores que se bloquearon. */
export function cleanupMotivos(): void {
  psql(`
    update profiles set is_blocked = false
     where email in ('asesor5@importadora.bo') and is_blocked;
    delete from quotes where title like '${MOTIVOS_PREFIX} %';
    delete from vehicles where name like '${MOTIVOS_PREFIX} %';
    delete from trash_batches where summary::text like '%${MOTIVOS_PREFIX}%';
    delete from vehicle_state_requirements
     where state_id in (select id from vehicle_states where name like '${MOTIVOS_PREFIX} %');
    delete from vehicle_states where name like '${MOTIVOS_PREFIX} %';
  `)
}

/** Una fase propia que pide el VIN como requisito bloqueante (el H2 de la fase actual). */
export function createMotivosPhase(): { id: string; name: string } {
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const name = `${MOTIVOS_PREFIX} Embarcado ${ts}`
  const id = psql(`
    insert into vehicle_states (name, sort_order, created_by)
    values ('${name}', 9960, '${ownerId}') returning id`)
  addBlockingFieldRequirement('usa', id, 'vehicle.vin')
  return { id, name }
}

export function createMotivosVehicle(i: MotivosVehicleInput): MotivosVehicle {
  const name = `${MOTIVOS_PREFIX} ${i.label}`
  const creator = psql(`select id from profiles where email = '${i.createdBy}'`)
  const platform = i.platform ? `'${i.platform}'::auction_platform` : 'null'
  const extra = Object.entries(i.extra ?? {})
  const id = psql(`
    insert into vehicles (lot, name, created_by, platform, vin, current_state_id, source_url
                          ${extra.map(([c]) => `, ${c}`).join('')})
    values ('${i.lot}', '${name}', '${creator}', ${platform},
            ${i.vin ? `'${i.vin}'` : 'null'},
            ${i.phaseId ? `'${i.phaseId}'` : 'null'},
            ${i.sourceUrl ? `'${i.sourceUrl}'` : 'null'}
            ${extra.map(([, v]) => `, ${sqlLiteral(v)}`).join('')})
    returning id`)
  return { id, lot: i.lot, name }
}

/** Columnas de un vehículo tal como quedaron (lo lee postgres): texto, número o `null`; las listas, como JSON. */
export function motivosVehicleColumns(
  id: string,
  columns: string[],
): Record<string, string | number | string[] | null> {
  const row = psql(`
    select to_jsonb(t) from (select ${columns.join(', ')} from vehicles where id = '${id}') t`)
  return JSON.parse(row) as Record<string, string | number | string[] | null>
}

/** Lo que quedó guardado de un vehículo por nombre (lo lee postgres, papelera incluida), o `null`. */
export function motivosVehicleRow(name: string): {
  lot: string
  platform: string | null
  sourceUrl: string | null
  sourceKey: string | null
} | null {
  const row = psql(`
    select concat_ws('|', lot, coalesce(platform::text, ''),
                     coalesce(source_url, ''), coalesce(source_key, ''))
      from vehicles where name = '${name}'`)
  if (!row) {
    return null
  }
  const [lot = '', platform = '', sourceUrl = '', sourceKey = ''] =
    row.split('|')
  return {
    lot,
    platform: platform || null,
    sourceUrl: sourceUrl || null,
    sourceKey: sourceKey || null,
  }
}

/**
 * A la papelera como lo marca la base (el CHECK de par pide la tanda). `by` es quien
 * crea el lote de la papelera —el dueño por defecto—: decide quién puede restaurarlo
 * (`trash_restore`: admin/owner o el creador del lote). Devuelve el lote.
 */
export function trashMotivosVehicle(
  id: string,
  by = 'owner@importadora.bo',
): string {
  const byId = psql(`select id from profiles where email = '${by}'`)
  const batchId = psql(`
    insert into trash_batches (kind, created_by, purge_after, summary)
    values ('single', '${byId}', now() + interval '30 days',
            '{"e2e": "${MOTIVOS_PREFIX}"}'::jsonb)
    returning id`)
  psql(`
    update vehicles
       set deleted_at = now(), deleted_by = '${byId}', trash_batch_id = '${batchId}'
     where id = '${id}'`)
  return batchId
}

/**
 * Lo que vuelve con un vehículo en la papelera (P4): una cotización del mismo lote de la
 * papelera, un documento, un pago vivo (y uno borrado, que no cuenta) y la publicación en
 * la web (público y en una fase de vitrina). Lo llama quien ya lo mandó a la papelera.
 */
export function seedMotivosRestoreChildren(
  vehicleId: string,
  batchId: string,
): void {
  psql(`
    insert into quotes (created_by, import_source, kind, status, vehicle_id, title,
                        deleted_at, trash_batch_id)
    select id, 'usa', 'preliminary', 'active', '${vehicleId}', '${MOTIVOS_PREFIX} cotización papelera',
           now(), '${batchId}'
      from profiles where email = 'owner@importadora.bo';
    insert into vehicle_documents (vehicle_id, document_type_id)
    select '${vehicleId}', id from document_types order by name limit 1;
    insert into vehicle_payments (vehicle_id, lead_id, concept, created_by, amount_usd, deleted_at)
    select '${vehicleId}', l.id, c.concept, p.id, 100, c.deleted_at
      from (select id from leads where deleted_at is null order by created_at limit 1) l,
           (select id from profiles where email = 'owner@importadora.bo') p,
           (values ('${MOTIVOS_PREFIX} pago', null::timestamptz),
                   ('${MOTIVOS_PREFIX} pago borrado', now())) c(concept, deleted_at);
    update vehicles
       set is_public = true,
           current_state_id = (select id from vehicle_states
                                where is_public_listing and is_active order by name limit 1)
     where id = '${vehicleId}';
  `)
}

/** Si un vehículo sigue en la papelera y en qué estado quedó su lote (lo lee postgres). */
export function motivosTrashState(id: string): {
  inTrash: boolean
  batchStatus: string | null
} {
  const row = psql(`
    select concat_ws('|', (deleted_at is not null)::text,
                     coalesce((select status from trash_batches b where b.id = v.trash_batch_id), ''))
      from vehicles v where v.id = '${id}'`)
  const [inTrash = '', status = ''] = row.split('|')
  return { inTrash: inTrash === 'true', batchStatus: status || null }
}

/** Cuántas filas de `vehicles` (vivas o en la papelera) tienen ese lote: un alta duplicaría. */
export function motivosLotCount(lot: string): number {
  return Number(psql(`select count(*) from vehicles where lot = '${lot}'`))
}

export function setProfileBlocked(email: string, blocked: boolean): void {
  psql(`update profiles set is_blocked = ${blocked} where email = '${email}'`)
}

/** El nombre guardado de un vehículo, o `null` si no se ve (papelera incluida: lo lee postgres). */
export function motivosVehicleName(id: string): string | null {
  return psql(`select name from vehicles where id = '${id}'`) || null
}

/** Le cambia el creador a un vehículo (lo que la app no hace: `created_by` sólo se escribe al alta). */
export function reassignMotivosVehicle(id: string, email: string): void {
  psql(`
    update vehicles
       set created_by = (select id from profiles where email = '${email}')
     where id = '${id}'`)
}

// ── El catálogo dealer (e2e/catalogo-dealer.spec.ts) ─────────────────────────────────────────────────────────
//
// Las fichas se siembran por SQL (la pantalla las crea, pero con 130 fichas, un archivo viejo o una cotización
// que la nombra no se llega por la UI). Todas llevan el prefijo en el título, así `cleanupDealerVehicles` las
// encuentra sin tocar nada que no sea de la prueba. El prefijo de las cotizaciones que las nombran es el de la
// pareja (`DEALER_PAIR_PREFIX`): `cleanupDealerPairs` las borra.

export const DEALER_VEHICLE_PREFIX = 'E2E ficha dealer'

const sqlText = (s: string) => `'${s.replace(/'/g, "''")}'`
const sqlOrNull = (s: string | null | undefined) =>
  s == null ? 'null' : sqlText(s)

export interface SeedDealerVehicle {
  title: string
  brand?: string
  model?: string
  year?: number
  vin?: string
  type?: 'moto' | 'auto' | 'usa_chile' | 'hybrid'
  /** Precio nuevo sugerido (USD). */
  priceNewUsd?: number
  /** Precio usado sugerido (USD). */
  priceUsedUsd?: number
  /** `YYYY-MM-DD`, una para los dos precios; sin él (y con algún precio), el trigger pone hoy. */
  priceAt?: string
  active?: boolean
  dealerName?: string
  /** «Miami, FL»: dato interno que no sale de la ficha (Compartir, el listado de cotizaciones). */
  dealerLocation?: string
  listingUrl?: string
  mileage?: number
  color?: string
  note?: string
  /** ISO con zona; sin él, ahora. */
  createdAt?: string
}

/** Una ficha dealer sembrada (sin fotos); devuelve su id. */
export function seedDealerVehicle(o: SeedDealerVehicle): string {
  return psql(`
    insert into dealer_vehicles
      (title, brand, model, year, vin, vehicle_type, dealer_price_new_usd, dealer_price_used_usd, dealer_price_at,
       is_active, dealer_name, dealer_location, listing_url, mileage_mi, color, note, created_by, created_at)
    values (${sqlText(o.title)}, ${sqlOrNull(o.brand)}, ${sqlOrNull(o.model)}, ${o.year ?? 'null'},
            ${sqlOrNull(o.vin)}, '${o.type ?? 'auto'}', ${o.priceNewUsd ?? 'null'}, ${o.priceUsedUsd ?? 'null'},
            ${sqlOrNull(o.priceAt)},
            ${o.active === false ? 'false' : 'true'}, ${sqlOrNull(o.dealerName)}, ${sqlOrNull(o.dealerLocation)},
            ${sqlOrNull(o.listingUrl)}, ${o.mileage ?? 'null'}, ${sqlOrNull(o.color)}, ${sqlOrNull(o.note)}, ${OWNER_ID_SQL},
            ${o.createdAt ? sqlText(o.createdAt) : 'now()'})
    returning id
  `)
}

/**
 * `count` fichas tituladas `<prefijo> 001`, `002`…, la primera en `firstAt` y cada una `stepSeconds` más vieja
 * que la anterior (la `001` es la más nueva). Para paginar por cursor con volumen.
 */
export function seedDealerVehicles(o: {
  prefix: string
  count: number
  firstAt: string
  stepSeconds?: number
  /** Los tipos que se reparten en vuelta (`n % largo`); sin él, los cuatro. Uno solo = todas de ese tipo. */
  types?: readonly NonNullable<SeedDealerVehicle['type']>[]
}): void {
  const types = o.types ?? ['moto', 'auto', 'usa_chile', 'hybrid']
  psql(`
    insert into dealer_vehicles (title, brand, model, year, vehicle_type, created_by, created_at)
    select ${sqlText(o.prefix)} || ' ' || lpad(n::text, 3, '0'), 'Marca ' || (n % 7), 'Modelo ' || (n % 11),
           2010 + (n % 15), (array[${types.map(sqlText).join(',')}])[1 + (n % ${types.length})], ${OWNER_ID_SQL},
           timestamptz ${sqlText(o.firstAt)} - make_interval(secs => n * ${o.stepSeconds ?? 60})
      from generate_series(1, ${o.count}) n
  `)
}

/**
 * Una foto (sólo la fila) para una ficha sembrada: con `url` ajena el objeto no existe en el bucket (la
 * prueba de volumen no lo necesita); con la URL de una foto subida por la pantalla, dos fichas comparten el objeto.
 */
export function seedDealerImage(
  vehicleId: string,
  url: string,
  sortOrder = 0,
): void {
  psql(`
    insert into dealer_vehicle_images (dealer_vehicle_id, url, sort_order)
    values ('${vehicleId}', ${sqlText(url)}, ${sortOrder})
  `)
}

/**
 * Un cotizador de pareja sembrado con la ficha ya vinculada: `seedDealerPair` + `linkDealerVehicleToPair` en un paso.
 * Devuelve la pareja. La pareja lleva el prefijo de `DEALER_PAIR_PREFIX` (`cleanupDealerPairs`) y la ficha el de
 * `DEALER_VEHICLE_PREFIX` (`cleanupDealerVehicles`, que **también** borra las cotizaciones que la nombran).
 */
export function seedLinkedDealerPair(o: {
  title: string
  createdAt: string
  vehicleId: string | null
  total20?: number
  total40?: number
}): DealerPairFixture {
  const pair = seedDealerPair({
    title: o.title,
    createdAt: o.createdAt,
    total20: o.total20 ?? 109600,
    total40: o.total40 ?? 63460,
  })
  if (o.vehicleId) {
    linkDealerVehicleToPair(pair.pairId, o.vehicleId)
  }
  return pair
}

/** Una suelta (20 pies, sin pareja) que nombra la ficha: para que la pestaña de la ficha mezcle parejas y sueltas. */
export function seedLinkedDealerSingle(o: {
  title: string
  createdAt: string
  vehicleId: string
}): string {
  return psql(`
    insert into quotes
      (created_by, created_at, updated_at, import_source, kind, status, title, dealer_container, dealer_vehicle_id,
       computed_total_usd, computed_total_usd_blue, computed_total_bob, blue_dollar, official_dollar)
    values (${OWNER_ID_SQL}, ${sqlText(o.createdAt)}, ${sqlText(o.createdAt)}, 'dealer', 'preliminary', 'active',
            ${sqlText(o.title)}, 20, '${o.vehicleId}', 5000, 5000, 61500, 12.3, 6.97)
    returning id
  `)
}

export interface DealerVehicleDbRow {
  id: string
  title: string
  vehicle_type: string
  dealer_price_new_usd: number | null
  dealer_price_used_usd: number | null
  dealer_price_at: string | null
  is_active: boolean
  note: string | null
  updated_by: string | null
}

/** La fila guardada de una ficha por título (lo que la base sabe, no lo que la pantalla pinta). */
export function dealerVehicleByTitle(title: string): DealerVehicleDbRow | null {
  const out = psql(`
    select coalesce(json_agg(row_to_json(d)), '[]'::json)
      from (select id, title, vehicle_type, dealer_price_new_usd::float8 as dealer_price_new_usd,
                   dealer_price_used_usd::float8 as dealer_price_used_usd,
                   dealer_price_at::text as dealer_price_at, is_active, note, updated_by
              from dealer_vehicles where title = ${sqlText(title)}) d
  `)
  return (JSON.parse(out) as DealerVehicleDbRow[])[0] ?? null
}

/** Las URL de las fotos de una ficha, en orden. */
export function dealerImageUrls(vehicleId: string): string[] {
  const out = psql(`
    select coalesce(json_agg(url order by sort_order), '[]'::json)
      from dealer_vehicle_images where dealer_vehicle_id = '${vehicleId}'
  `)
  return JSON.parse(out) as string[]
}

/** Cuántos objetos hay en el bucket `dealer` (la prueba de que no quedan huérfanos). */
export function dealerStorageObjectCount(): number {
  return Number(
    psql(`select count(*) from storage.objects where bucket_id = 'dealer'`),
  )
}

/** Cuántos objetos del bucket `dealer` referencia alguna ficha. */
export function dealerStorageReferencedCount(): number {
  return Number(
    psql(`
      select count(*) from storage.objects o
       where o.bucket_id = 'dealer'
         and public.storage_object_refcount('dealer', o.name) > 0
    `),
  )
}

/** La fecha de hoy según la base (`current_date`, UTC): la que pone el trigger del precio. */
export function dbToday(): string {
  return psql(`select current_date::text`)
}

/** Nombra una ficha en una cotización (las dos de una pareja, en una sentencia: el trigger las compara al commit). */
export function linkDealerVehicleToPair(
  pairId: string,
  vehicleId: string,
): void {
  psql(
    `update quotes set dealer_vehicle_id = '${vehicleId}' where dealer_pair_id = '${pairId}'`,
  )
}

/** Lo que una cotización guardó: nada de esto se mueve al editar la ficha. */
export function quoteTitleAndAuction(quoteId: string): {
  title: string
  auction: number | null
} {
  const out = psql(
    `select row_to_json(q) from (select title, auction::float8 as auction from quotes where id = '${quoteId}') q`,
  )
  return JSON.parse(out) as { title: string; auction: number | null }
}

/**
 * Limpia todo lo de esta sección: las cotizaciones que nombran las fichas (la FK `RESTRICT` no deja borrar la ficha
 * antes), las fichas con sus fotos y los objetos del bucket. Los objetos se borran por SQL porque son de una base
 * local descartable (en producción se borran por la API: `CLAUDE.md`, «Las cuatro capas»).
 */
export function cleanupDealerVehicles(): void {
  psql(`
    begin;
    delete from audit_logs where target_id in
      (select id from quotes where dealer_vehicle_id in
        (select id from dealer_vehicles where title like '${DEALER_VEHICLE_PREFIX}%'));
    delete from quotes where dealer_vehicle_id in
      (select id from dealer_vehicles where title like '${DEALER_VEHICLE_PREFIX}%');
    -- Las cotizaciones de D3 toman el título de la ficha y a veces la sueltan (desvincular): sin vínculo, igual se van.
    delete from audit_logs where target_id in
      (select id from quotes where title like '${DEALER_VEHICLE_PREFIX}%');
    delete from quotes where title like '${DEALER_VEHICLE_PREFIX}%';
    delete from dealer_vehicles where title like '${DEALER_VEHICLE_PREFIX}%';
    set local storage.allow_delete_query = 'true';
    delete from storage.objects where bucket_id = 'dealer';
    commit;
  `)
}

// ── El cotizador y el catálogo dealer (e2e/cotizacion-dealer-catalogo.spec.ts) ───────────────────────────────

/** El `dealer_vehicle_id` de cada fila de un título (la pareja entera, la de 20 pies primero; `null` = sin ficha). */
export function dealerVehicleLinks(title: string): (string | null)[] {
  const out = psql(`
    select coalesce(json_agg(dealer_vehicle_id order by dealer_container nulls last, id), '[]'::json)
      from quotes where title = ${sqlText(title)}
  `)
  return JSON.parse(out) as (string | null)[]
}

/** Lo que otro usuario le hace a una ficha mientras se cotiza: otro título, otro precio (sin tocar la cotización). */
export function editDealerVehicle(
  id: string,
  o: { title?: string; priceNewUsd?: number; priceUsedUsd?: number },
): void {
  psql(`
    update dealer_vehicles
       set title = ${o.title ? sqlText(o.title) : 'title'},
           dealer_price_new_usd = ${o.priceNewUsd ?? 'dealer_price_new_usd'},
           dealer_price_used_usd = ${o.priceUsedUsd ?? 'dealer_price_used_usd'}
     where id = '${id}'
  `)
}

/** Cuántas cotizaciones tiene un título (una pareja = 2): para comprobar que un guardado fallido no escribió nada. */
export function quoteCountByTitle(title: string): number {
  return Number(
    psql(`select count(*) from quotes where title = ${sqlText(title)}`),
  )
}

/** Archiva o desarchiva una ficha por SQL (lo que hace un dueño desde `/vehiculos` mientras otro cotiza). */
export function setDealerVehicleActive(id: string, active: boolean): void {
  psql(`update dealer_vehicles set is_active = ${active} where id = '${id}'`)
}

// ── «Cotizar de nuevo» y «Nueva cotización» desde un drawer que vive en la URL ───────────────────────────
//
// El drawer del lead (`/leads?lead=`) y el del vehículo (`/vehiculos?vehiculo=`) guardan su estado en la URL. Un
// enlace de adentro que navega no puede cerrarlo escribiendo esa URL en el mismo clic (docs/DECISIONES.md, 2026-11-05).
// Acá se siembra lo que esos specs necesitan: un lead con una China y una Oficina, y un vehículo de subasta.

export const DRAWER_COTIZAR_PREFIX = 'E2E drawer cotizar'

export interface DrawerCotizarFixture {
  leadId: string
  leadName: string
  china: { title: string }
  office: { title: string }
}

export function cleanupDrawerCotizar(): void {
  psql(`
    delete from audit_logs where target_id in
      (select id from quotes where title like '${DRAWER_COTIZAR_PREFIX}%');
    delete from quotes where title like '${DRAWER_COTIZAR_PREFIX}%';
    delete from leads where full_name like '${DRAWER_COTIZAR_PREFIX}%';
    delete from vehicles where name like '${DRAWER_COTIZAR_PREFIX}%';
  `)
}

/** Un lead del dueño con una cotización China y una Oficina (sin vehículo vinculado: ninguna de las dos lo pide). */
export function seedDrawerCotizarLead(): DrawerCotizarFixture {
  const ts = Date.now()
  const leadName = `${DRAWER_COTIZAR_PREFIX} lead ${ts}`
  const phone = `+5917${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`
  const leadId = psql(`
    insert into leads (full_name, primary_phone, created_by)
    values ('${leadName}', '${phone}', ${OWNER_ID_SQL})
    returning id`)
  const quote = (source: 'china' | 'office', tag: string, at: string) => {
    const title = `${DRAWER_COTIZAR_PREFIX} ${tag} ${ts}`
    psql(`
      insert into quotes (created_by, created_at, updated_at, import_source, kind, status, title, lead_id,
                          computed_total_usd, computed_total_usd_blue, computed_total_bob,
                          blue_dollar, official_dollar)
      values (${OWNER_ID_SQL}, '${at}', '${at}', '${source}', 'preliminary', 'active', '${title}', '${leadId}',
              23450.50, 23450.50, 163500, 12.3, 6.97)`)
    return { title }
  }
  return {
    leadId,
    leadName,
    china: quote('china', 'china', '2031-06-10T12:00:00Z'),
    office: quote('office', 'oficina', '2031-06-09T12:00:00Z'),
  }
}

/** Un vehículo de subasta (inventario USA) sin cotizaciones, para abrir su drawer en `/vehiculos`. */
export function seedDrawerCotizarVehicle(): {
  id: string
  name: string
  lot: string
} {
  const ts = Date.now()
  const name = `${DRAWER_COTIZAR_PREFIX} vehiculo ${ts}`
  const lot = `E2E-DC-${ts}`
  const id = psql(`
    insert into vehicles (lot, name, created_by)
    values ('${lot}', '${name}', ${OWNER_ID_SQL})
    returning id`)
  return { id, name, lot }
}

// ── «USA → Chile» reabierta (e2e/cotizacion-usa-chile-reabrir.spec.ts) ───────

/** Las columnas y el snapshot de una cotización guardada, para compararlos con lo que muestra la pantalla. */
export interface QuoteCells {
  id: string
  import_source: string
  auction: number
  fob_or_msrp: number
  documentation: number
  computed_policy: number | null
  computed_tax_total: number | null
  computed_total_usd: number
  computed_total_usd_blue: number
  snapshot: Record<string, unknown> | null
}

export function readQuoteCells(id: string): QuoteCells {
  return JSON.parse(
    psql(`
      select row_to_json(q) from (
        select id, import_source, auction::float8 as auction, fob_or_msrp::float8 as fob_or_msrp,
               documentation::float8 as documentation, computed_policy::float8 as computed_policy,
               computed_tax_total::float8 as computed_tax_total, computed_total_usd::float8 as computed_total_usd,
               computed_total_usd_blue::float8 as computed_total_usd_blue, constants_snapshot as snapshot
          from quotes where id = '${id}'
      ) q
    `),
  ) as QuoteCells
}

export interface QuoteRatesAndTotals {
  id: string
  container: number | null
  exchange_mode: string | null
  official_dollar: number
  blue_dollar: number
  computed_total_usd: number
  computed_total_usd_blue: number
  computed_total_bob: number
}

/**
 * Los dos dólares guardados, el modo y los totales de una cotización por id; con una dealer, la pareja entera
 * (la de 20 pies primero). Es lo que fija «Unificado = oficial guardado igual al paralelo, total = suma de líneas».
 */
export function readQuoteRatesAndTotals(id: string): QuoteRatesAndTotals[] {
  return JSON.parse(
    psql(`
      select coalesce(json_agg(row_to_json(q) order by q.container nulls last, q.id), '[]'::json) from (
        select id, dealer_container as container, exchange_mode,
               official_dollar::float8 as official_dollar, blue_dollar::float8 as blue_dollar,
               computed_total_usd::float8 as computed_total_usd,
               computed_total_usd_blue::float8 as computed_total_usd_blue,
               computed_total_bob::float8 as computed_total_bob
          from quotes
         where id = '${id}'
            or dealer_pair_id in (select dealer_pair_id from quotes where id = '${id}' and dealer_pair_id is not null)
      ) q
    `),
  ) as QuoteRatesAndTotals[]
}

/** Borra cotizaciones por id (y la otra mitad de su pareja dealer, si la tienen) con su rastro de auditoría. */
export function deleteQuotesById(ids: readonly string[]): void {
  if (ids.length === 0) {
    return
  }
  const list = ids.map((i) => `'${i}'`).join(',')
  const scope = `id in (${list}) or dealer_pair_id in (select dealer_pair_id from quotes where id in (${list}) and dealer_pair_id is not null)`
  psql(`
    delete from audit_logs where target_id in (select id from quotes where ${scope});
    delete from quotes where ${scope};
  `)
}

/**
 * Deja una cotización como la guardaba el código ANTERIOR al arreglo: sin `table_value_input` en el snapshot.
 * Una sola sentencia por título/id: el trigger diferido de la pareja dealer compara el snapshot al commit.
 */
export function stripTableValueInput(
  where: { id: string } | { title: string },
): void {
  const cond =
    'id' in where
      ? `id = '${where.id}'`
      : `title = '${where.title.replace(/'/g, "''")}'`
  psql(`
    update quotes set constants_snapshot = constants_snapshot - 'table_value_input'
     where ${cond};
  `)
}

// ── Bloquear a un usuario cierra sus sesiones (docs/DECISIONES.md, 2026-11-05) ─────────────────────────────────────────

/** Deja a un usuario como estaba antes de un spec que lo bloquea: desbloqueado, sin sesiones ni auditoría de bloqueo. */
export function resetUserBlockState(userId: string): void {
  psql(`
    update public.profiles
       set is_blocked = false, blocked_at = null, blocked_by = null, blocked_reason = null
     where id = '${userId}';
    delete from public.audit_logs
     where target_table = 'profiles' and target_id = '${userId}'
       and action::text in ('user_blocked', 'user_unblocked');
    delete from auth.sessions where user_id = '${userId}';
  `)
}

/** Cuántas sesiones de Auth tiene un usuario (cada una arrastra sus refresh tokens por `ON DELETE CASCADE`). */
export function authSessionCount(userId: string): number {
  return Number(
    psql(`select count(*) from auth.sessions where user_id = '${userId}'`),
  )
}

/**
 * `psql` como `supabase_admin` (superusuario del contenedor LOCAL; la contraseña es la del stack de desarrollo). Sólo para
 * tocar privilegios de objetos del esquema `auth`, que `postgres` no puede cambiar.
 */
function psqlAdmin(sql: string): string {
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
    { input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
  ).trim()
}

/**
 * Le quita o le devuelve a `postgres` (el dueño de `set_user_blocked`, DEFINER) el DELETE sobre `auth.sessions`: simula el
 * Supabase alojado donde ese permiso podría faltar. SIEMPRE se devuelve en un `afterEach`: un spec que lo deja quitado rompe el
 * bloqueo de la base local.
 */
export function setPostgresCanDeleteAuthSessions(can: boolean): void {
  psqlAdmin(
    can
      ? 'grant delete on auth.sessions to postgres;'
      : 'revoke delete on auth.sessions from postgres;',
  )
}

export function isUserBlocked(userId: string): boolean {
  return (
    psql(`select is_blocked from public.profiles where id = '${userId}'`) ===
    't'
  )
}

// ── Cierre de los detalles in-place (e2e/drawers-rapidos-cierre.spec.ts) ─────────────────────────────────────
//
// `LeadQuickDrawerBody` y `VehicleQuickDrawerBody` se montan en cinco sitios sin cascarón propio: tres dentro del cajón
// «Relaciones» de `/logistica/vehiculo/[id]` y dos dentro de los selectores de Cliente y Vehículo del cotizador USA.
// Acá se siembra lo que esos cinco recorridos comparten: un cliente, una unidad suya y una cotización USA de las dos.
// La unidad lleva una subasta abierta (`auction_end_at`): el selector del cotizador sólo lista «vehículos en subasta».

export const DRAWERS_CIERRE_PREFIX = 'E2E drawers cierre'

export interface DrawersCierreFixture {
  leadId: string
  leadName: string
  /** Lo propio de la fila del cliente que el cuerpo muestra: su teléfono, tal como sale en el Resumen. */
  leadPhone: string
  vehicleId: string
  vehicleName: string
  vehicleLot: string
  quoteId: string
  quoteTitle: string
}

/** Borra lo sembrado, en el orden de las FK: cotización, unidad (apunta al cliente) y cliente. */
export function cleanupDrawersCierre(): void {
  psql(`
    delete from audit_logs where target_id in
      (select id from quotes where title like '${DRAWERS_CIERRE_PREFIX}%');
    delete from quotes where title like '${DRAWERS_CIERRE_PREFIX}%';
    delete from vehicles where name like '${DRAWERS_CIERRE_PREFIX}%';
    delete from lead_advisors where lead_id in
      (select id from leads where full_name like '${DRAWERS_CIERRE_PREFIX}%');
    delete from leads where full_name like '${DRAWERS_CIERRE_PREFIX}%';
  `)
}

/** Un cliente del dueño, una unidad suya (`current_lead_id`) y una cotización USA que une a los dos. */
export function seedDrawersCierre(): DrawersCierreFixture {
  const ts = Date.now()
  const leadName = `${DRAWERS_CIERRE_PREFIX} cliente ${ts}`
  const leadPhone = `+5917${String(ts).slice(-7)}`
  const leadId = psql(`
    insert into leads (full_name, primary_phone, created_by)
    values ('${leadName}', '${leadPhone}', ${OWNER_ID_SQL})
    returning id`)
  const vehicleName = `${DRAWERS_CIERRE_PREFIX} unidad ${ts}`
  const vehicleLot = `E2E-DCI-${ts}`
  const vehicleId = psql(`
    insert into vehicles (lot, name, created_by, current_lead_id, auction_end_at)
    values ('${vehicleLot}', '${vehicleName}', ${OWNER_ID_SQL}, '${leadId}', now() + interval '30 days')
    returning id`)
  const quoteTitle = `${DRAWERS_CIERRE_PREFIX} cotizacion ${ts}`
  const quoteId = psql(`
    insert into quotes (created_by, import_source, kind, status, title, lead_id, vehicle_id,
                        computed_total_usd, computed_total_usd_blue, computed_total_bob,
                        blue_dollar, official_dollar)
    values (${OWNER_ID_SQL}, 'usa', 'preliminary', 'active', '${quoteTitle}', '${leadId}', '${vehicleId}',
            31234.50, 31234.50, 217500, 12.3, 6.97)
    returning id`)
  return {
    leadId,
    leadName,
    leadPhone,
    vehicleId,
    vehicleName,
    vehicleLot,
    quoteId,
    quoteTitle,
  }
}

// ── Invitaciones al equipo (alta sólo por invitación, docs/DECISIONES.md 2026-11-06) ──────────────────────────────────

/**
 * Borra todo lo que dejó un spec de invitaciones para los correos que empiezan con `emailPrefix`: las filas de auditoría
 * (`audit_logs.actor_id` no tiene ON DELETE: sin esto el borrado del usuario falla), las invitaciones y el usuario de auth
 * (el perfil, sus roles, su embudo y su lugar en la cola de la web se van en cascada). Va en ese orden. `postgres` puede
 * borrar en `auth.users`.
 */
export function cleanupInvitations(emailPrefix: string): void {
  psql(`
    delete from audit_logs
     where target_id in (select id from team_invitations where email like '${emailPrefix}%')
        or target_id in (select id from profiles where email like '${emailPrefix}%')
        or actor_id  in (select id from profiles where email like '${emailPrefix}%');
    delete from team_invitations where email like '${emailPrefix}%';
    delete from auth.users where email like '${emailPrefix}%';`)
}

/** Estado, envíos y rol (la `key` del rol base) de la invitación más reciente de un correo; `null` si no hay. */
export function invitationFacts(
  email: string,
): { status: string; sendCount: number; role: string } | null {
  const row = psql(`
    select i.status || '|' || i.send_count || '|' || r."key"
      from team_invitations i join roles r on r.id = i.role_id
     where i.email = '${email}'
     order by i.created_at desc limit 1`)
  if (!row) {
    return null
  }
  const [status, sendCount, role] = row.split('|') as [string, string, string]
  return { status, sendCount: Number(sendCount), role }
}

/** El rol base del perfil de un correo, o `null` si no tiene perfil (una invitación pendiente no lo tiene). */
export function profileRoleOf(email: string): string | null {
  return (
    psql(`select role::text from profiles where email = '${email}'`) || null
  )
}

export function authUserExists(email: string): boolean {
  return (
    Number(psql(`select count(*) from auth.users where email = '${email}'`)) > 0
  )
}

/**
 * Envejece una invitación `hours` horas: el último envío (lo que ve Equipo) y el momento en que GoTrue emitió el enlace (lo
 * que vence). El token se emitió dentro de la hora, así que con `hours` ≥ 2 el enlace está vencido para las dos.
 */
export function ageInvitation(email: string, hours: number): void {
  psql(`
    update team_invitations set last_sent_at = last_sent_at - interval '${hours} hours'
     where email = '${email}' and status = 'pending';
    update auth.users set confirmation_sent_at = confirmation_sent_at - interval '${hours} hours'
     where email = '${email}';
    update auth.one_time_tokens set created_at = created_at - interval '${hours} hours'
     where user_id in (select id from auth.users where email = '${email}');`)
}

// ── Recuperar y cambiar la contraseña (parte 4b de `auth`, docs/DECISIONES.md 2026-11-06) ─────────────────────────────

/**
 * Una cuenta con correo, contraseña y perfil, armada como el seed (`supabase/seed/01_base.sql`): `ip.alta_sin_invitacion`
 * salta la segunda pared de `auth.users`, y `handle_new_user` crea el perfil (rol por defecto). Los specs de recuperar NO
 * mutan la contraseña de ningún usuario del seed: crean los suyos (prefijo propio) y los borran con `cleanupInvitations`.
 *
 * `password: ''` = una cuenta que nunca tuvo contraseña (entra sólo con Google, o es un invitado que cerró la pestaña):
 * `encrypted_password` vacío, como la deja GoTrue.
 */
export function createAccount(email: string, password: string): void {
  const hash = password
    ? `extensions.crypt('${password}', extensions.gen_salt('bf', 10))`
    : `''`
  psql(`
    begin;
    set local ip.alta_sin_invitacion = 'on';
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      phone_change, phone_change_token, email_change_token_current, reauthentication_token
    ) values (
      '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
      '${email}', ${hash}, now(),
      '', '', '', '',
      '{"provider":"email","providers":["email"]}', '{"full_name":"E2E Recuperar"}', now(), now(),
      '', '', '', ''
    );
    commit;`)
}

/**
 * Envejece el enlace de recuperación `hours` horas: el momento en que GoTrue lo emitió (`recovery_sent_at`) y su fila en
 * `one_time_tokens`. Con `hours` ≥ 2 el enlace está vencido (`otp_expiry` = 1 hora).
 */
export function ageRecovery(email: string, hours: number): void {
  psql(`
    update auth.users set recovery_sent_at = recovery_sent_at - interval '${hours} hours'
     where email = '${email}';
    update auth.one_time_tokens set created_at = created_at - interval '${hours} hours'
     where user_id in (select id from auth.users where email = '${email}');`)
}

/** Cuántas sesiones de Auth tiene un correo (cada login es una; el cambio de contraseña deja sólo la que lo hizo). */
export function authSessionCountByEmail(email: string): number {
  return Number(
    psql(`
      select count(*) from auth.sessions
       where user_id in (select id from auth.users where email = '${email}')`),
  )
}
