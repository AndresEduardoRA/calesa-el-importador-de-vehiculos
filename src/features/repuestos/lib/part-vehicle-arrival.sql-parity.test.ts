import { describe, expect, it } from 'vitest'

import {
  partVehicleArrivalProbe,
  sqlFunction,
  sqlPolicy,
  trashReaders,
} from '../../../../test/sql-parity/catalog'
import { TRASH_READERS } from '../../../../test/sql-parity/trash-readers'
import { describeArrival, toVehicleArrival } from './vehicle-arrival'

/**
 * B5 de `docs/repuestos-y-flujos.md` (§2.3, §7, §8, §12): la llegada del
 * vehículo. Cada caso del criterio de terminado sale de la sonda de
 * comportamiento (`test/sql-parity/part-vehicle-arrival-probe.ts`: actores
 * reales, RPC reales, dentro de un `BEGIN … ROLLBACK`); lo que una sonda no
 * puede probar —el filtro de la papelera escrito en el cuerpo, que el espejo TS
 * diga lo mismo que la base— se fija contra el catálogo.
 *
 * No necesita una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

const probe = partVehicleArrivalProbe()

const OK = { sqlstate: null, message: null }
const BLOCKED = {
  sqlstate: 'P0001',
  message:
    'Faltan datos obligatorios para "Sonda B5 pide llegada": Llegó el vehículo',
}

describe('marcar la fase de llegada: una sola, y marcar otra desmarca la anterior', () => {
  it('marcar una segunda fase desmarca la primera, en la misma llamada', () => {
    expect(probe.mark.seedMarked).toBe(0)
    expect(probe.mark.first).toEqual(OK)
    expect(probe.mark.afterFirst).toEqual(['Sonda B5 A'])
    expect(probe.mark.second).toEqual(OK)
    expect(probe.mark.afterSecond).toEqual(['Sonda B5 B'])
  })

  it('la fase que dejó de contar también se audita: marcada y desmarcada, con juegos completos de claves', () => {
    expect(probe.mark.auditFirstPhase).toEqual([
      { old: false, new: true, actor: true, sameKeys: true },
      { old: true, new: false, actor: true, sameKeys: true },
    ])
    expect(probe.mark.auditSecondPhase).toEqual([
      { old: false, new: true, actor: true, sameKeys: true },
    ])
  })

  it('repetir la marca no escribe nada (no hay cambio, no hay auditoría)', () => {
    expect(probe.mark.repeat).toEqual({
      outcome: OK,
      auditRowsOfSecond: 1,
    })
  })

  it('desmarcar deja a ninguna fase contando', () => {
    expect(probe.mark.unmark).toEqual({ outcome: OK, marked: [] })
  })

  it('sin logistics.state_config.write no se marca (42501) y con una versión vieja da PT409; nada cambia', () => {
    expect(probe.mark.noPermission).toEqual({
      outcome: {
        sqlstate: '42501',
        message: 'No tenés permiso para configurar los estados de vehículo.',
      },
      marked: ['Sonda B5 B'],
    })
    expect(probe.mark.stale.outcome.sqlstate).toBe('PT409')
    expect(probe.mark.stale.marked).toEqual(['Sonda B5 B'])
  })

  it('el índice único parcial es el respaldo: por SQL directo, dos marcadas dan 23505', () => {
    expect(probe.mark.indexBackstop).toEqual({
      sqlstate: '23505',
      message:
        'duplicate key value violates unique constraint "vehicle_states_parts_arrival_uq"',
    })
    expect(probe.structure.indexDef).toBe(
      'CREATE UNIQUE INDEX vehicle_states_parts_arrival_uq ON public.vehicle_states USING btree ((true)) WHERE counts_as_parts_arrival',
    )
  })

  it('el resto de update_vehicle_state sigue igual: otro campo, clave desconocida y nombre vacío', () => {
    const o = probe.mark.otherKeys
    expect(o.color).toEqual(OK)
    // Editar el color no toca la marca: queda como estaba.
    expect(o.colorAudit).toEqual([
      { old: false, new: false, actor: true, sameKeys: true },
    ])
    expect(o.unknownKey).toEqual({
      sqlstate: '22023',
      message: 'Campos no editables en la fase: bogus.',
    })
    expect(o.blankName).toEqual({
      sqlstate: '23514',
      message: 'El nombre de la fase no puede estar vacío.',
    })
  })

  it('la auditoría trae las 15 claves de siempre más la nueva', () => {
    expect(probe.mark.otherKeys.auditKeys).toEqual([
      'allowed_roles',
      'client_description',
      'client_label',
      'color',
      'counts_as_parts_arrival',
      'description',
      'icon',
      'is_active',
      'is_client_visible',
      'is_final',
      'is_initial',
      'is_logistics_phase',
      'is_public_listing',
      'name',
      'sort_order',
      'stale_after_days',
    ])
  })

  it('la columna es booleana, no nula y nace en false (sin UPDATE de datos)', () => {
    expect(probe.structure.column).toEqual({
      type: 'boolean',
      nullable: false,
      default: 'false',
    })
  })
})

describe('la fecha de llegada (§8)', () => {
  const s = probe.status

  it('es la PRIMERA entrada del historial a esa fase exacta, en el día de Bolivia', () => {
    // 2026-03-10 02:00 UTC = 2026-03-09 22:00 en Bolivia; el vehículo volvió a
    // entrar a la fase el 20/03 y esa segunda entrada no cuenta.
    expect(s['Sonda B5 H']).toEqual({
      status: 'arrived',
      basis: 'history',
      arrivedOn: '2026-03-09',
      eta: null,
      phase: 'Sonda B5 B',
      endedIn: null,
    })
  })

  it('«pasó, sin fecha registrada»: ya está más adelante sin haber pasado por la fase', () => {
    expect(s['Sonda B5 pasó']).toMatchObject({
      status: 'passed',
      arrivedOn: null,
    })
  })

  it('terminó en una fase FINAL sin pasar por la de llegada: «ended», no «pasó» — esté la final después o antes en el orden', () => {
    // «Sonda B5 E» (Subasta perdida / Cancelado) tiene sort_order MAYOR que la
    // marcada: antes de la corrección se leía «pasó» sólo por eso.
    expect(s['Sonda B5 terminó sin llegar']).toEqual({
      status: 'ended',
      basis: 'history',
      arrivedOn: null,
      eta: null,
      phase: 'Sonda B5 B',
      endedIn: 'Sonda B5 E',
    })
    // «Sonda B5 F» queda ANTES de la marcada: tampoco es «pendiente», terminó.
    expect(s['Sonda B5 final anterior']).toMatchObject({
      status: 'ended',
      endedIn: 'Sonda B5 F',
    })
  })

  it('si pasó por la fase de llegada y DESPUÉS terminó en una final, llegó: la fecha manda', () => {
    expect(s['Sonda B5 llegó y terminó']).toEqual({
      status: 'arrived',
      basis: 'history',
      arrivedOn: '2026-03-09',
      eta: null,
      phase: 'Sonda B5 B',
      endedIn: null,
    })
  })

  it('«pasó, sin fecha» sigue siendo para quien está más adelante en una fase que NO es final', () => {
    // «Sonda B5 pasó» está en D (no final, sort_order mayor) sin entrada a B.
    expect(s['Sonda B5 pasó']).toMatchObject({
      status: 'passed',
      endedIn: null,
    })
  })

  it('pendiente: todavía no llegó, y la estimada sale de vehicle_transport.eta', () => {
    expect(s['Sonda B5 pendiente']).toMatchObject({
      status: 'pending',
      basis: 'history',
      arrivedOn: null,
      eta: '2026-05-20',
    })
  })

  it('una fecha manual NO se usa con un vehículo legible (la del historial manda, aunque no haya)', () => {
    // «Sonda B5 pendiente» tiene vehicle_arrived_on = 2026-01-01 y sigue pendiente.
    expect(s['Sonda B5 pendiente']?.arrivedOn).toBeNull()
  })

  it('un externo usa la fecha manual; sin ella, pendiente', () => {
    expect(s['Sonda B5 externo con fecha']).toMatchObject({
      status: 'arrived',
      basis: 'manual',
      arrivedOn: '2026-02-01',
    })
    expect(s['Sonda B5 externo sin fecha']).toMatchObject({
      status: 'pending',
      basis: 'manual',
      arrivedOn: null,
    })
  })

  it('un vehículo en la papelera usa la manual y IGNORA su historial (que sí tiene la entrada a la fase)', () => {
    expect(s['Sonda B5 papelera con fecha']).toMatchObject({
      status: 'arrived',
      basis: 'manual',
      arrivedOn: '2026-02-02',
      eta: null,
    })
    expect(s['Sonda B5 papelera sin fecha']).toMatchObject({
      status: 'pending',
      basis: 'manual',
      arrivedOn: null,
    })
  })

  it('reordenar las fases no cambia la fecha', () => {
    expect(probe.reorder.afterMovedToEnd).toEqual(probe.reorder.before)
    expect(probe.reorder.before.arrivedOn).toBe('2026-03-09')
  })

  it('…pero «ya está más adelante» sí depende del orden: es lo único que puede depender', () => {
    // Con la fase marcada al final del orden, el vehículo de «pasó» ya no está
    // más adelante que ella. La fecha, en cambio, nunca sale del orden.
    expect(probe.reorder.passedAfterMovedToEnd).toBe('pending')
  })

  it('«terminó sin llegar» NO depende del orden: la final de después y la de antes siguen «ended»', () => {
    expect(probe.reorder.endedAfterMovedToEnd).toEqual({
      after: 'ended',
      before: 'ended',
    })
  })

  it('mover un vehículo a la fase marcada (change_vehicle_state) le da la fecha de hoy en Bolivia', () => {
    expect(probe.move).toEqual({
      before: 'pending',
      outcome: OK,
      after: 'arrived',
      arrivedOnIsBoliviaToday: true,
    })
  })

  it('sin ninguna fase marcada: «unconfigured» para los vinculados; los manuales no cambian', () => {
    const u = probe.unconfigured
    for (const label of [
      'Sonda B5 H',
      'Sonda B5 mover',
      'Sonda B5 pasó',
      'Sonda B5 pendiente',
    ]) {
      expect(u[label], label).toMatchObject({
        status: 'unconfigured',
        basis: 'history',
        arrivedOn: null,
        phase: null,
      })
    }
    expect(u['Sonda B5 externo con fecha']).toMatchObject({
      status: 'arrived',
      arrivedOn: '2026-02-01',
    })
    // La estimada sigue a la vista aunque no haya fase marcada.
    expect(u['Sonda B5 pendiente']?.eta).toBe('2026-05-20')
  })

  it('está acotada a los ids que se le pasan, y un array nulo, vacío o de un id inexistente no devuelve filas', () => {
    expect(probe.bounds.subset).toEqual([
      'Sonda B5 externo con fecha',
      'Sonda B5 H',
    ])
    expect(probe.bounds.nullArray).toBe(0)
    expect(probe.bounds.emptyArray).toBe(0)
    expect(probe.bounds.unknownId).toBe(0)
  })

  it('sin parts.project.read la función no devuelve ninguna fila (la RLS de part_projects)', () => {
    expect(probe.bounds.withoutKey).toBe(0)
  })
})

describe('el requisito project.vehicle_arrived (change_part_item_state)', () => {
  const r = probe.requirement.byProject

  it('bloquea hasta la llegada, con la etiqueta del catálogo', () => {
    expect(r['Sonda B5 pendiente']).toEqual(BLOCKED)
    expect(r['Sonda B5 mover']).toEqual(BLOCKED)
    expect(r['Sonda B5 externo sin fecha']).toEqual(BLOCKED)
  })

  it('se cumple con fecha en el historial, con «pasó, sin fecha» y con la fecha manual de un externo', () => {
    expect(r['Sonda B5 H']).toEqual(OK)
    expect(r['Sonda B5 pasó']).toEqual(OK)
    expect(r['Sonda B5 externo con fecha']).toEqual(OK)
  })

  it('un vehículo que terminó en una fase final sin llegar NO cumple el requisito (antes avanzaban sus repuestos)', () => {
    expect(r['Sonda B5 terminó sin llegar']).toEqual(BLOCKED)
    expect(r['Sonda B5 final anterior']).toEqual(BLOCKED)
  })

  it('…pero uno que llegó y después terminó en esa final sí lo cumple', () => {
    expect(r['Sonda B5 llegó y terminó']).toEqual(OK)
  })

  it('al llegar el vehículo, el mismo ítem que estaba bloqueado se mueve', () => {
    expect(probe.requirement.afterMove).toEqual(OK)
  })

  it('un vehículo en la papelera no cuenta su historial: sólo la fecha manual (el evaluador corre como postgres y no pasa por la RLS)', () => {
    expect(r['Sonda B5 papelera sin fecha']).toEqual(BLOCKED)
    expect(r['Sonda B5 papelera con fecha']).toEqual(OK)
  })

  it('sin ninguna fase marcada, un vehículo vinculado no cumple el requisito', () => {
    expect(probe.requirement.unconfigured).toEqual(BLOCKED)
  })

  it('el evaluador sigue sin EXECUTE para authenticated, y su rama nombra la regla única', () => {
    expect(probe.structure.evaluatorAuthenticatedExecute).toBe(false)
    const { src } = sqlFunction('_part_item_field_is_set')
    expect(src).toContain("WHEN 'project.vehicle_arrived'")
    expect(src).toContain('part_projects_vehicle_status')
    expect(src).toMatch(/s\.status IN \('arrived', 'passed'\)/)
    // 'ended' no está en la lista de lo que cumple.
    expect(src).not.toMatch(/'ended'/)
  })
})

describe('la política aditiva de lectura de vehicle_transport', () => {
  const t = probe.transport

  it('con un proyecto que vincula el vehículo, sí; sin la clave, no', () => {
    // Premisa: antes de que exista el proyecto, quien sólo tiene la clave no lo ve.
    expect(t.premise).toEqual({ advRead: 0, owner: 1 })
    expect(t.withProject).toEqual({ advRead: 1, advNoKey: 0 })
  })

  it('sin proyecto que lo vincule, no: tener la clave no abre todo el transporte', () => {
    expect(t.withoutProject).toEqual({ advRead: 0, owner: 1 })
  })

  it('un vehículo en la papelera no se lee por esta puerta (la RESTRICTIVE sigue mandando), ni el dueño', () => {
    expect(t.trashedWithProject).toEqual({ advRead: 0, owner: 0 })
  })

  it('es sólo de lectura: no abre ni la edición ni el alta', () => {
    expect(t.writes.updateRows).toBe(0)
    expect(t.writes.insert.sqlstate).toBe('42501')
  })

  it('es PERMISIVA, SELECT, sólo authenticated, y nombra la clave y el vínculo con un proyecto', () => {
    expect(t.policy).toEqual({
      permissive: true,
      cmd: 'SELECT',
      roles: ['authenticated'],
    })
    const policy = sqlPolicy('vehicle_transport: leer desde repuestos')
    expect(policy.using).toContain("has_permission('parts.project.read'")
    expect(policy.using).toMatch(
      /FROM part_projects p\s+WHERE \(p\.vehicle_id = vehicle_transport\.vehicle_id\)/,
    )
    expect(policy.withCheck).toBeNull()
  })
})

describe('la función de la regla', () => {
  it('es SECURITY INVOKER, con search_path fijo, authenticated la ejecuta y anon no', () => {
    const fn = sqlFunction('part_projects_vehicle_status')
    expect(fn.securityDefiner).toBe(false)
    expect(fn.config).toContain('search_path=public')
    expect(probe.structure).toMatchObject({
      invoker: true,
      authenticatedExecute: true,
      anonExecute: false,
    })
  })

  it('«ended» se decide por is_final y ANTES del orden; el orden sólo decide el «pasó» de las no finales', () => {
    // Desde E2 la regla vive en _vehicle_reached_state (docs/flujos-por-origen.md §3.3);
    // part_projects_vehicle_status la llama con la fase marcada.
    const { src } = sqlFunction('_vehicle_reached_state')
    const ended = src.indexOf("THEN 'ended'")
    const later = src.indexOf('cs.sort_order > q.sort_order')
    expect(ended).toBeGreaterThan(-1)
    expect(src).toMatch(/COALESCE\(cs\.is_final, false\) THEN 'ended'/)
    expect(later).toBeGreaterThan(ended)
  })

  it('part_projects_vehicle_status le pide la regla a _vehicle_reached_state con la fase marcada', () => {
    const { src } = sqlFunction('part_projects_vehicle_status')
    expect(src).toMatch(
      /LEFT JOIN LATERAL public\._vehicle_reached_state\(b\.vehicle_id, m\.id\)/,
    )
    expect(src).toMatch(/WHERE s\.counts_as_parts_arrival/)
    // Y no la repite: ni el orden ni el historial se leen acá.
    expect(src).not.toMatch(/sort_order/)
    expect(src).not.toMatch(/vehicle_state_history/)
  })

  it('el filtro de la papelera está ESCRITO en el cuerpo (no se delega en la RLS), y la fecha sale de la fase exacta', () => {
    for (const name of [
      'part_projects_vehicle_status',
      '_vehicle_reached_state',
    ]) {
      expect(sqlFunction(name).src, name).toMatch(/v\.deleted_at IS NULL/)
    }
    const { src } = sqlFunction('_vehicle_reached_state')
    expect(src).toContain("AT TIME ZONE 'America/La_Paz'")
    // La fecha es el min() de las entradas a LA fase pedida: ni «o posterior».
    expect(src).toMatch(/hh\.to_state_id = q\.id/)
    const lateral = src.slice(src.indexOf('LEFT JOIN LATERAL'))
    const dateBlock = lateral.slice(0, lateral.indexOf(') h ON true'))
    expect(dateBlock).not.toMatch(/sort_order/)
    expect(src).toMatch(/min\(hh\.changed_at\)/)
  })

  it('al ser INVOKER no entra en trash-readers: la red sólo mira las DEFINER, y el evaluador DEFINER no nombra vehículos', () => {
    // El catálogo la ve (nombra vehicles), pero como INVOKER y con el filtro en el cuerpo.
    expect(trashReaders()['public.part_projects_vehicle_status']).toMatchObject(
      { securityDefiner: false, mentionsDeletedAt: true },
    )
    expect(
      Object.keys(TRASH_READERS).some((k) => k.includes('vehicle_status')),
    ).toBe(false)
    expect(sqlFunction('change_part_item_state').src).not.toMatch(/vehicles/)
  })
})

describe('el espejo TS dice lo mismo que la base', () => {
  it('la llegada de cada caso de la sonda se traduce y se dice sin inventar fechas', () => {
    const labelOf = (key: string) => {
      const row = probe.status[key]!
      return describeArrival(
        toVehicleArrival({
          project_id: 'x',
          status: row.status,
          basis: row.basis,
          arrived_on: row.arrivedOn,
          eta: row.eta,
          phase_name: row.phase,
          ended_in: row.endedIn,
        }),
      )
    }
    expect(labelOf('Sonda B5 H').label).toBe('Llegó 09/03/2026')
    expect(labelOf('Sonda B5 pasó').label).toBe('Pasó, sin fecha registrada')
    expect(labelOf('Sonda B5 terminó sin llegar')).toMatchObject({
      label: 'No llegó (terminó en Sonda B5 E)',
      tone: 'ended',
      arrived: false,
    })
    expect(labelOf('Sonda B5 pendiente')).toMatchObject({
      label: 'Aún no llegó',
      etaLabel: 'Estimada 20/05/2026',
    })
    expect(labelOf('Sonda B5 externo con fecha').label).toBe('Llegó 01/02/2026')
    expect(labelOf('Sonda B5 externo sin fecha').label).toBe(
      'Sin fecha de llegada',
    )
  })
})
