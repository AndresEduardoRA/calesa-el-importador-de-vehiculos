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
