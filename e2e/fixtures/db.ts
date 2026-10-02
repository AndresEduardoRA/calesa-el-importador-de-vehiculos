import { execFileSync, spawn } from 'node:child_process'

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
 * salga con su SQLSTATE: `ERROR:  40001: …`.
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
