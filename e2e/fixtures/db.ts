import { execFileSync } from 'node:child_process'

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
const CONTAINER = process.env['DB_CONTAINER'] ?? 'supabase_db_ip'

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
    { input: sql, encoding: 'utf8' },
  ).trim()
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
