import { execFileSync } from 'node:child_process'
import { CONTENEDOR_DB } from './stack'

/**
 * Fixtures de C6 (`docs/flujos-por-origen.md` §3, §12): China y Repuestos. Archivo propio —no
 * `db.ts`— con su `psql` por el contenedor de la base local (mismo patrón y misma guardia: nunca
 * contra algo que no sea el stack local).
 *
 * Todo lo que crea lleva el prefijo `E2E C6` (o `E2E-C6-` en el contenedor) y se borra por él.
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

/** La sentencia corre como ese usuario autenticado (dentro de un `BEGIN … COMMIT` del llamador). */
function asUser(userId: string, statements: string): string {
  return `
    select set_config('request.jwt.claims',
      json_build_object('sub', '${userId}', 'role', 'authenticated')::text, true);
    set local role authenticated;
    ${statements}`
}

const PREFIX = 'E2E C6'

export interface ChinaPartsFixture {
  ownerId: string
  /** Las fases de China: inicial, la que cuenta como llegada para repuestos, y una final. */
  chinaStates: { init: string; arrival: string; end: string }
  chinaNames: { init: string; arrival: string; end: string }
  /** Las fases de Repuestos: inicial y una que pide «Llegó el vehículo». */
  partStates: { init: string; dest: string }
  /** `linked` tiene proyecto y transporte; `free` no tiene proyecto (para crearlo desde la ficha). */
  units: { linked: string; free: string }
  labels: { linked: string; free: string }
  clients: { linked: string; free: string }
  /** El contenedor de la unidad vinculada (y el que escribió a mano el repuesto propio). */
  container: string
  ownContainer: string
  project: string
  /** `traveling` viaja con la unidad; `own` tiene su propio contenedor; `gate` espera la llegada. */
  items: { traveling: string; own: string; gate: string }
  itemNames: { traveling: string; own: string; gate: string }
}

/** Todo lo que un run anterior pudo dejar con el prefijo de C6, por si se cortó. */
export function cleanupChinaPartsFixture(): void {
  psql(`
    delete from audit_logs
     where target_id in (
             select i.id from part_items i join part_projects p on p.id = i.project_id
              where p.client_name like '${PREFIX}%')
        or target_id in (select id from part_projects where client_name like '${PREFIX}%')
        or target_id in (select id from china_units where client_name like '${PREFIX}%')
        or target_id in (select id from china_unit_states where name like '${PREFIX}%')
        or old_data->>'description' like '${PREFIX}%';
    delete from part_items where project_id in
      (select id from part_projects where client_name like '${PREFIX}%');
    delete from part_projects where client_name like '${PREFIX}%';
    delete from china_units where client_name like '${PREFIX}%';
    delete from china_unit_states where name like '${PREFIX}%';
    delete from part_states where name like '${PREFIX}%';
    delete from contact_companies where name like '${PREFIX}%';
  `)
}

/**
 * Tres fases de China (la del medio cuenta como llegada, marcada con la RPC real), dos de Repuestos
 * (la segunda pide `project.vehicle_arrived`), y dos unidades: `linked` —con transporte y un
 * proyecto de tres repuestos, uno que viaja con ella— y `free`, sin proyecto.
 */
export function createChinaPartsFixture(): ChinaPartsFixture {
  cleanupChinaPartsFixture()
  const ts = Date.now()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )

  const chinaNames = {
    init: `${PREFIX} Pagado ${ts}`,
    arrival: `${PREFIX} En puerto ${ts}`,
    end: `${PREFIX} Entregado ${ts}`,
  }
  const cInit = psql(`
    insert into china_unit_states (name, sort_order, is_initial, created_by)
    values ('${chinaNames.init}', 9970, true, '${ownerId}') returning id`)
  const cArrival = psql(`
    insert into china_unit_states (name, sort_order, created_by)
    values ('${chinaNames.arrival}', 9971, '${ownerId}') returning id`)
  const cEnd = psql(`
    insert into china_unit_states (name, sort_order, is_final, created_by)
    values ('${chinaNames.end}', 9972, true, '${ownerId}') returning id`)
  psql(`
    insert into china_unit_state_transitions (from_state_id, to_state_id, created_by)
    values ('${cInit}', '${cArrival}', '${ownerId}'), ('${cArrival}', '${cEnd}', '${ownerId}'),
           ('${cInit}', '${cEnd}', '${ownerId}')`)
  psql(`
    begin;
    ${asUser(
      ownerId,
      `select public.update_china_unit_state('${cArrival}'::uuid, '{"counts_as_parts_arrival": true}'::jsonb);`,
    )}
    commit;
  `)

  const pInit = psql(`
    insert into part_states (name, sort_order, is_initial, color, created_by)
    values ('${PREFIX} inicial ${ts}', 9970, true, '#2563eb', '${ownerId}') returning id`)
  const pDest = psql(`
    insert into part_states (name, sort_order, color, created_by)
    values ('${PREFIX} destino ${ts}', 9971, '#d97706', '${ownerId}') returning id`)
  psql(`
    insert into part_state_transitions (from_state_id, to_state_id, created_by)
    values ('${pInit}', '${pDest}', '${ownerId}')`)
  psql(`
    insert into part_state_requirements (state_id, kind, field_key, is_blocking, created_by)
    values ('${pDest}', 'field', 'project.vehicle_arrived', true, '${ownerId}')`)

  const carrierId = psql(`
    insert into contact_companies (name, visibility, owner_id)
    values ('${PREFIX} Naviera ${ts}', 'shared', '${ownerId}') returning id`)

  const labels = {
    linked: `${PREFIX} Camión Alfa ${ts}`,
    free: `${PREFIX} Camión Beta ${ts}`,
  }
  const clients = {
    linked: `${PREFIX} cliente vinculado ${ts}`,
    free: `${PREFIX} cliente libre ${ts}`,
  }
  const unit = (label: string, client: string, vin: string) =>
    psql(`
      insert into china_units (model_label, vin, client_name, current_state_id, created_by)
      values ('${label}', '${vin}', '${client}', '${cInit}', '${ownerId}')
      returning id`)
  const units = {
    linked: unit(labels.linked, clients.linked, `E2EC6L${ts}`),
    free: unit(labels.free, clients.free, `E2EC6F${ts}`),
  }
  psql(`
    insert into china_unit_state_history (unit_id, from_state_id, to_state_id, changed_by)
    select id, null, current_state_id, '${ownerId}' from china_units where client_name like '${PREFIX}%'`)

  const container = `E2E-C6-${ts}-A`
  const ownContainer = `E2E-C6-${ts}-B`
  psql(`
    insert into china_unit_transport (unit_id, container_number, eta, carrier_company_id)
    values ('${units.linked}', '${container}', date '2031-08-20', '${carrierId}')`)

  const project = psql(`
    insert into part_projects (china_unit_id, vehicle_label, vin, client_name, created_by)
    values ('${units.linked}', '${labels.linked}', 'E2EC6L${ts}', '${clients.linked}', '${ownerId}')
    returning id`)

  const itemNames = {
    traveling: `${PREFIX} Retrovisor ${ts}`,
    own: `${PREFIX} Espejo propio ${ts}`,
    gate: `${PREFIX} Faro ${ts}`,
  }
  const item = (description: string, extra = '', value = '') =>
    psql(`
      insert into part_items (project_id, description, current_state_id, created_by${extra})
      values ('${project}', '${description}', '${pInit}', '${ownerId}'${value})
      returning id`)
  const items = {
    traveling: item(itemNames.traveling, ', transport_follows', `, 'vehicle'`),
    own: item(itemNames.own, ', container_number', `, '${ownContainer}'`),
    gate: item(itemNames.gate),
  }

  return {
    ownerId,
    chinaStates: { init: cInit, arrival: cArrival, end: cEnd },
    chinaNames,
    partStates: { init: pInit, dest: pDest },
    units,
    labels,
    clients,
    container,
    ownContainer,
    project,
    items,
    itemNames,
  }
}

/** Mueve una unidad por la RPC real, como el dueño. */
export function moveChinaUnit(
  fx: ChinaPartsFixture,
  unitId: string,
  toStateId: string,
): void {
  psql(`
    begin;
    ${asUser(
      fx.ownerId,
      `select public.change_china_unit_state('${unitId}'::uuid, '${toStateId}'::uuid, null, null);`,
    )}
    commit;
  `)
}

/** Intenta mover un repuesto por la RPC real, como el dueño: `ok` o el mensaje de la base. */
export function tryMovePartItem(
  fx: ChinaPartsFixture,
  itemId: string,
  toStateId: string,
): { ok: boolean; message: string } {
  try {
    psql(`
      begin;
      ${asUser(
        fx.ownerId,
        `select public.change_part_item_state('${itemId}'::uuid, '${toStateId}'::uuid, null, null);`,
      )}
      commit;
    `)
    return { ok: true, message: '' }
  } catch (e) {
    return { ok: false, message: String((e as { stderr?: unknown }).stderr) }
  }
}

/** Intenta borrar una unidad por la RPC real, como el dueño: `ok` o el mensaje de la base. */
export function tryDeleteChinaUnit(
  fx: ChinaPartsFixture,
  unitId: string,
): { ok: boolean; message: string } {
  try {
    psql(`
      begin;
      ${asUser(fx.ownerId, `select public.delete_china_unit('${unitId}'::uuid);`)}
      commit;
    `)
    return { ok: true, message: '' }
  } catch (e) {
    return { ok: false, message: String((e as { stderr?: unknown }).stderr) }
  }
}

/** Los proyectos que apuntan a esa unidad (`china_unit_id`), con su cliente. */
export function projectsOfChinaUnit(unitId: string): string[] {
  const out = psql(
    `select client_name from part_projects where china_unit_id = '${unitId}' order by created_at`,
  )
  return out ? out.split('\n') : []
}

/** ¿Existe la unidad? (para probar que un borrado rechazado no la tocó) */
export function chinaUnitExists(unitId: string): boolean {
  return psql(`select count(*) from china_units where id = '${unitId}'`) === '1'
}

/** El nombre de la fase en que está un repuesto. */
export function partItemStateName(itemId: string): string {
  return psql(`
    select s.name from part_items i join part_states s on s.id = i.current_state_id
     where i.id = '${itemId}'`)
}
