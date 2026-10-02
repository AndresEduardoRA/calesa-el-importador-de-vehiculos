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
