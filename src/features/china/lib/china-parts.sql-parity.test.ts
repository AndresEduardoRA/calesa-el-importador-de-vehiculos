import { describe, expect, it } from 'vitest'

import {
  chinaPartsProbe,
  flowWaitsEvaluationProbe,
  partVehicleArrivalProbe,
  sqlFunction,
  sqlPolicy,
  tablePolicies,
  trashReaders,
} from '../../../../test/sql-parity/catalog'
import { TRASH_READERS } from '../../../../test/sql-parity/trash-readers'

/**
 * C6 de `docs/flujos-por-origen.md` (§2.3, §3.1–§3.6, §5.4, §10.5, §12): China y Repuestos. Una
 * migración, `20261004140000_china_parts.sql`, que conecta los dos flujos:
 *
 *  · `part_projects.china_unit_id` (FK RESTRICT, única, excluyente con el vehículo USA);
 *  · `china_unit_states.counts_as_parts_arrival`, la fase de llegada de China;
 *  · `part_projects_vehicle_status()` con `flow`, y `project.vehicle_arrived` cumplido con ella;
 *  · tres políticas ADITIVAS: quien tiene `parts.project.read` lee la unidad vinculada y ninguna otra;
 *  · `part_state_requirements.wait_china_state_id` y la rama China de las esperas, en los dos sentidos;
 *  · «viajar juntos» con una unidad, y la cuenta de repuestos de `china_container_groups`;
 *  · una unidad con proyecto no se borra.
 *
 * Cada caso sale de la sonda de comportamiento (`test/sql-parity/china-parts-probe.ts`: actores
 * reales, RPC reales, dentro de un `BEGIN … ROLLBACK`); lo que una sonda no puede probar se fija
 * contra el catálogo. **Lo que C6 NO cambia —los proyectos de un vehículo USA— lo fijan los tests
 * que ya existían y no se tocaron** (`part-vehicle-arrival.sql-parity.test.ts`, el golden de B5, y
 * los de E2 y T2): acá sólo se agrega el caso del proyecto USA contra la columna nueva.
 *
 * No necesita una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

const probe = chinaPartsProbe()
const facts = probe.facts as Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

function call(name: string) {
  const outcome = probe.cases[name]
  if (outcome == null) {
    throw new Error(`La sonda no tiene el caso «${name}»`)
  }
  return outcome
}

const OK = { sqlstate: null, message: null }
const P0001 = 'P0001'
const NO_LINK =
  'No podés vincular esa unidad: no existe o no tenés acceso a ella.'
const ONE_PER_UNIT =
  'Esa unidad ya tiene un proyecto de repuestos. Cada unidad tiene uno solo: abrí el que existe en vez de crear otro.'

// ── La estructura ─────────────────────────────────────────────────────────────

describe('C6 — las piezas nuevas', () => {
  const s = facts['structure']

  it('la fase de llegada de China: boolean, no nula, nace en false, y a lo sumo UNA (índice único parcial)', () => {
    expect(s.arrivalColumn).toEqual({
      type: 'boolean',
      nullable: false,
      default: 'false',
    })
    expect(s.arrivalIndex).toBe(
      'CREATE UNIQUE INDEX china_unit_states_parts_arrival_uq ON public.china_unit_states USING btree ((true)) WHERE counts_as_parts_arrival',
    )
  })

  it('part_projects.china_unit_id: uuid nula sin default, FK RESTRICT, única si no es nula', () => {
    expect(s.projectColumn).toEqual({
      type: 'uuid',
      nullable: true,
      default: null,
    })
    expect(s.foreignKeys['part_projects_china_unit_id_fkey']).toBe('RESTRICT')
    expect(s.projectIndex).toBe(
      'CREATE UNIQUE INDEX part_projects_china_unit_id_key ON public.part_projects USING btree (china_unit_id) WHERE (china_unit_id IS NOT NULL)',
    )
  })

  it('dos CHECK nuevos (el de B8 no se toca): excluyente con el vehículo USA y sólo en un proyecto kind = vehicle', () => {
    expect(s.checks).toEqual({
      part_projects_china_unit_kind_chk:
        "CHECK (((kind = 'vehicle'::text) OR (china_unit_id IS NULL)))",
      part_projects_vehicle_or_china_unit_chk:
        'CHECK (((vehicle_id IS NULL) OR (china_unit_id IS NULL)))',
    })
  })

  it('wait_china_state_id: nula, FK RESTRICT, y un índice único parcial por (fase, fase de China)', () => {
    expect(s.waitColumn).toEqual({
      type: 'uuid',
      nullable: true,
      default: null,
    })
    expect(
      s.foreignKeys['part_state_requirements_wait_china_state_id_fkey'],
    ).toBe('RESTRICT')
    expect(s.waitIndex).toBe(
      'CREATE UNIQUE INDEX part_state_requirements_state_wait_china_key ON public.part_state_requirements USING btree (state_id, wait_china_state_id) WHERE (wait_china_state_id IS NOT NULL)',
    )
  })

  it('un solo disparador al vincular, sobre INSERT y sobre UPDATE OF china_unit_id', () => {
    expect(s.trigger.def).toMatch(
      /BEFORE INSERT OR UPDATE OF china_unit_id ON public\.part_projects/,
    )
  })

  it('ninguna clave de permiso nueva: China y Repuestos tienen las mismas de antes', () => {
    expect([...(facts['chinaAndPartsKeys'] as string[])].sort()).toEqual(
      [
        'china.catalog.write',
        'china.document.write',
        'china.unit.advance',
        'china.unit.read',
        'china.unit.write',
        'flows.china.write',
        'flows.parts.write',
        'parts.catalog.write',
        'parts.cost.read',
        'parts.cost.write',
        'parts.document.write',
        'parts.item.advance',
        'parts.project.read',
        'parts.project.write',
        'parts.quote.write',
        'parts.quote_config.write',
      ].sort(),
    )
  })

  it('parts.project.read suma al final de su enforced_at las tres políticas aditivas, sin quitar nada', () => {
    const at = facts['partsReadEnforcedAt'] as string
    expect(at).toMatch(
      /rls:part_projects\(select\).*rls:part_items\(select\).*rls:part_item_state_history\(select\).*rls:part_item_notes\(select\).*fn:parts_contact_options.*fn:parts_contact_names/,
    )
    expect(at).toContain(
      'rls:china_units(select, sólo la unidad que un proyecto vincula)',
    )
    expect(at).toContain('rls:china_unit_transport(select, ídem)')
    expect(at).toContain('rls:china_unit_state_history(select, ídem)')
  })
})

// ── La fase de llegada de China ───────────────────────────────────────────────

describe('marcar la fase de llegada de China: una sola, y marcar otra desmarca la anterior', () => {
  it('marcar una segunda fase desmarca la primera, en la misma llamada', () => {
    expect(facts['mark'].seedMarked).toBe(0)
    expect(call('markFirst')).toEqual(OK)
    expect(facts['markAfterFirst']).toEqual(['Sonda C6 Llegada'])
    expect(call('markSecond')).toEqual(OK)
    expect(facts['markAfterSecond']).toEqual(['Sonda C6 C después'])
  })

  it('la fase que dejó de contar también se audita, con el juego completo de claves en old_data y new_data', () => {
    expect(facts['markAudit'].first).toEqual([
      { old: false, new: true, actor: true, sameKeys: true },
      { old: true, new: false, actor: true, sameKeys: true },
    ])
    expect(facts['markAudit'].second).toEqual([
      { old: false, new: true, actor: true, sameKeys: true },
    ])
  })

  it('la auditoría trae las ocho claves de siempre, la de C6 y, desde D1, el umbral de demora', () => {
    expect(facts['markAudit'].keys).toEqual([
      'color',
      'counts_as_parts_arrival',
      'description',
      'icon',
      'is_active',
      'is_final',
      'is_initial',
      'name',
      'sort_order',
      'stale_after_days',
    ])
  })

  it('repetir la marca no escribe nada (no hay cambio, no hay auditoría)', () => {
    expect(call('markRepeat')).toEqual(OK)
    expect(facts['markRepeatAuditRows']).toBe(1)
  })

  it('el índice único parcial es el respaldo: por SQL directo, dos marcadas dan 23505', () => {
    expect(call('markIndexBackstop')).toEqual({
      sqlstate: '23505',
      message:
        'duplicate key value violates unique constraint "china_unit_states_parts_arrival_uq"',
    })
  })

  it('sin flows.china.write no se marca (42501) y con una versión vieja da PT409; nada cambia', () => {
    expect(call('markNoPermission')).toEqual({
      sqlstate: '42501',
      message: 'No tenés permiso para configurar el flujo China.',
    })
    expect(call('markStale').sqlstate).toBe('PT409')
    expect(facts['markAfterRejected']).toEqual(['Sonda C6 C después'])
  })

  it('el resto de update_china_unit_state sigue igual: otro campo no toca la marca, clave desconocida y nombre vacío', () => {
    expect(call('otherColor')).toEqual(OK)
    expect(facts['otherColorAudit']).toEqual({ old: false, new: false })
    expect(call('otherUnknownKey')).toEqual({
      sqlstate: '22023',
      message: 'Campos no editables en la fase: bogus.',
    })
    expect(call('otherBlankName')).toEqual({
      sqlstate: '23514',
      message: 'El nombre de la fase no puede estar vacío.',
    })
  })
})

// ── «Llegó» ───────────────────────────────────────────────────────────────────

describe('«llegó» para una unidad: la MISMA tabla de casos que USA y Repuestos (§3.3)', () => {
  const china = facts['reached'] as Record<
    string,
    { status: string; reachedOn: string | null; endedIn: string | null } | null
  >
  const evaluation = flowWaitsEvaluationProbe().reached

  it('cada caso de E2 da, para una unidad, el mismo estado y la misma fecha que para un vehículo y un repuesto', () => {
    const shared = Object.keys(evaluation.part)
    expect(shared.length).toBeGreaterThanOrEqual(10)
    for (const label of shared) {
      const expected = evaluation.part[label] ?? null
      const got = china[label] ?? null
      if (expected == null) {
        expect(got, label).toBeNull()
        continue
      }
      expect(got?.status, label).toBe(expected.status)
      expect(got?.reachedOn, label).toBe(expected.reachedOn)
      expect(got?.endedIn != null, label).toBe(expected.endedIn != null)
      expect(evaluation.vehicle[label]?.status, label).toBe(expected.status)
    }
  })

  it('la fecha es la PRIMERA entrada, en el día de Bolivia (10/03 02:00 UTC es el 9/03)', () => {
    expect(china['llegó (en la fase, con historial)']).toEqual({
      status: 'arrived',
      reachedOn: '2026-03-09',
      endedIn: null,
    })
    expect(china['llegó (la primera entrada de dos)']?.reachedOn).toBe(
      '2026-03-09',
    )
  })

  it('terminar en una final sin pasar por la fase NO es llegar, y dice dónde terminó', () => {
    expect(china['terminó sin llegar (final después)']).toEqual({
      status: 'ended',
      reachedOn: null,
      endedIn: 'Sonda C6 C final después',
    })
    expect(china['terminó sin llegar (final antes)']?.endedIn).toBe(
      'Sonda C6 C final antes',
    )
  })

  it('«no aplica» es cero filas: la unidad no existe, la fase no existe, o ninguna (null)', () => {
    expect(china['no existe']).toBeNull()
    expect(china['la fase no existe']).toBeNull()
    expect(china['sin unidad (null)']).toBeNull()
  })

  it('es INVOKER, con search_path fijo; authenticated la ejecuta y anon no', () => {
    for (const name of ['_china_unit_reached_state', '_project_china_wait']) {
      expect(sqlFunction(name).securityDefiner, name).toBe(false)
      expect(sqlFunction(name).config, name).toContain('search_path=public')
      expect(facts['functions'][name], name).toMatchObject({
        authenticatedExecute: true,
        anonExecute: false,
      })
    }
  })
})

// ── La llegada del proyecto ───────────────────────────────────────────────────

describe('part_projects_vehicle_status: la llegada de una unidad, y la de un vehículo USA no cambia', () => {
  const a = facts['arrival'] as Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

  it('un proyecto de una unidad usa la fase de llegada de China y trae `flow: china`', () => {
    expect(a['llegó (en la fase, con historial)']).toEqual({
      status: 'arrived',
      basis: 'history',
      arrivedOn: '2026-03-09',
      eta: '2026-12-01',
      phase: 'Sonda C6 Llegada',
      endedIn: null,
      flow: 'china',
    })
    expect(a['pasó (en la fase, sin historial)']).toMatchObject({
      status: 'passed',
      arrivedOn: null,
      flow: 'china',
    })
    expect(a['pendiente']).toMatchObject({
      status: 'pending',
      flow: 'china',
      phase: 'Sonda C6 Llegada',
    })
    expect(a['terminó sin llegar (final después)']).toMatchObject({
      status: 'ended',
      endedIn: 'Sonda C6 C final después',
    })
  })

  it('la llegada estimada de una unidad sale de china_unit_transport', () => {
    expect(a['llegó (en la fase, con historial)'].eta).toBe('2026-12-01')
    expect(a['pendiente'].eta).toBeNull()
  })

  it('un proyecto de un vehículo USA da lo de siempre —fecha del historial, estimada de vehicle_transport— y flow: usa', () => {
    expect(a['USA vinculado']).toEqual({
      status: 'arrived',
      basis: 'history',
      arrivedOn: '2026-03-09',
      eta: '2026-12-09',
      phase: 'Sonda C6 V llegada',
      endedIn: null,
      flow: 'usa',
    })
  })

  it('un externo conserva la fecha manual, sin flow; una venta suelta no cumple nada y tampoco trae flow', () => {
    expect(a['externo con fecha']).toMatchObject({
      status: 'arrived',
      basis: 'manual',
      arrivedOn: '2026-04-02',
      flow: null,
    })
    expect(a['externo sin fecha']).toMatchObject({
      status: 'pending',
      basis: 'manual',
      flow: null,
    })
    expect(a['Venta suelta']).toMatchObject({ basis: 'manual', flow: null })
  })

  it('sin ninguna fase de China marcada la unidad dice «sin fase de llegada» y nada cambia para USA ni para el externo', () => {
    const u = facts['arrivalUnconfigured']
    expect(u['pendiente']).toMatchObject({
      status: 'unconfigured',
      phase: null,
      flow: 'china',
    })
    expect(u['llegó (en la fase, con historial)'].status).toBe('unconfigured')
    expect(u['USA vinculado']).toMatchObject({
      status: 'arrived',
      arrivedOn: '2026-03-09',
      flow: 'usa',
    })
    expect(u['externo con fecha']).toMatchObject({ status: 'arrived' })
  })

  it('bordes del arreglo: nulo y vacío no devuelven nada, y un subconjunto devuelve sólo lo pedido', () => {
    expect(facts['arrivalEdges']).toEqual({ null: 0, empty: 0, subset: 1 })
  })

  it('quien sólo lee repuestos ve lo mismo que el dueño (la RLS aditiva le deja leer la unidad y su historial)', () => {
    const rows = facts['arrivalAsReadOnly'] as {
      vehicle_label: string
      status: string
      arrived_on: string | null
      eta: string | null
      flow: string
    }[]
    expect(
      rows.map((r) => [r.vehicle_label, r.status, r.arrived_on, r.eta, r.flow]),
    ).toEqual([
      [
        'llegó (en la fase, con historial)',
        'arrived',
        '2026-03-09',
        '2026-12-01',
        'china',
      ],
      ['pasó (en la fase, sin historial)', 'passed', null, null, 'china'],
      ['pendiente', 'pending', null, null, 'china'],
    ])
  })

  it('las columnas: las siete de B5 en su orden, y `flow` al final; una sola firma; INVOKER', () => {
    expect(facts['statusColumns']).toEqual([
      'p_project_ids',
      'project_id',
      'status',
      'basis',
      'arrived_on',
      'eta',
      'phase_name',
      'ended_in',
      'flow',
    ])
    expect(facts['signatures']['part_projects_vehicle_status']).toBe(1)
    expect(sqlFunction('part_projects_vehicle_status').securityDefiner).toBe(
      false,
    )
    expect(facts['functions']['part_projects_vehicle_status']).toMatchObject({
      authenticatedExecute: true,
      anonExecute: false,
    })
  })

  it('el golden de B5 no se tocó: sus fechas y sus estados siguen siendo los de siempre', () => {
    const golden = partVehicleArrivalProbe().status
    expect(golden['Sonda B5 H']).toMatchObject({
      status: 'arrived',
      basis: 'history',
    })
    // Y el proyecto USA de esta sonda da la misma fecha para la misma situación (10/03 02:00 UTC).
    expect(golden['Sonda B5 H']?.arrivedOn).toBe(
      (a['USA vinculado'] as { arrivedOn: string }).arrivedOn,
    )
  })
})

// ── Vincular una unidad ───────────────────────────────────────────────────────

describe('vincular una unidad a un proyecto (§3.1)', () => {
  it('el dueño la vincula; la misma unidad en otro proyecto da un mensaje legible (y el índice único es el respaldo)', () => {
    expect(call('linkOwner')).toEqual(OK)
    expect(call('linkTwice')).toEqual({
      sqlstate: '23505',
      message: ONE_PER_UNIT,
    })
    expect(call('linkTwiceIndex')).toEqual({
      sqlstate: '23505',
      message:
        'duplicate key value violates unique constraint "part_projects_china_unit_id_key"',
    })
  })

  it('excluyente con un vehículo USA y con la venta suelta (CHECK), con el nombre de la restricción', () => {
    expect(call('linkWithVehicle')).toEqual({
      sqlstate: '23514',
      message:
        'new row for relation "part_projects" violates check constraint "part_projects_vehicle_or_china_unit_chk"',
    })
    expect(call('linkLooseSale')).toEqual({
      sqlstate: '23514',
      message:
        'new row for relation "part_projects" violates check constraint "part_projects_china_unit_kind_chk"',
    })
  })

  it('quien escribe proyectos pero NO ve China no vincula: «no existe» y «no la ves» dan el MISMO mensaje y SQLSTATE', () => {
    expect(call('linkCannotSee')).toEqual({
      sqlstate: '42501',
      message: NO_LINK,
    })
    expect(call('linkNonexistent')).toEqual({
      sqlstate: '42501',
      message: NO_LINK,
    })
    expect(call('relinkCannotSee')).toEqual({
      sqlstate: '42501',
      message: NO_LINK,
    })
  })

  it('quien escribe y ve China sí vincula; editar otra cosa o quitar el vínculo no vuelve a mirar la unidad', () => {
    expect(call('linkBoth')).toEqual(OK)
    expect(call('editOtherField')).toEqual(OK)
    expect(call('unlink')).toEqual(OK)
  })

  it('una unidad que un proyecto YA vincula la ve cualquiera que lea repuestos: el rechazo es el legible, sin revelar nada nuevo', () => {
    expect(call('linkAlreadyLinked')).toEqual({
      sqlstate: '23505',
      message: ONE_PER_UNIT,
    })
  })

  it('el disparador es INVOKER (depende de lo que quien escribe lee) y no se ejecuta por la API', () => {
    expect(sqlFunction('enforce_part_project_china_unit').securityDefiner).toBe(
      false,
    )
    expect(facts['functions']['enforce_part_project_china_unit']).toMatchObject(
      {
        authenticatedExecute: false,
        anonExecute: false,
      },
    )
    // Primero la visibilidad, después la unicidad: una unidad que no se ve no confirma ni que tiene proyecto.
    const { src } = sqlFunction('enforce_part_project_china_unit')
    expect(src.indexOf('from public.china_units u')).toBeGreaterThan(-1)
    expect(src.indexOf('from public.part_projects p')).toBeGreaterThan(
      src.indexOf('from public.china_units u'),
    )
  })
})

// ── Lo que lee quien sólo tiene parts.project.read ────────────────────────────

describe('quien sólo tiene parts.project.read lee la unidad vinculada y NINGUNA otra (§3.6)', () => {
  it('sin ningún proyecto que las vincule no lee ninguna fila de las tres tablas', () => {
    expect(facts['readBefore']).toEqual({
      units: [],
      transport: [],
      history: 0,
    })
  })

  it('con proyectos que vinculan L1 y L2 lee ésas —la unidad, su transporte y su historial— y no L3 ni L4', () => {
    const r = facts['readLinked']
    expect(r.units.map((u: { model_label: string }) => u.model_label)).toEqual([
      'Sonda C6 L1',
      'Sonda C6 L2',
    ])
    expect(r.transport).toEqual([
      { container_number: 'SONDAC6-L1' },
      { container_number: 'SONDAC6-L2' },
    ])
    expect(r.history).toBe(2)
  })

  it('al vincular una más la lista crece exactamente en esa, y la que nadie vincula sigue sin verse', () => {
    const r = facts['readLinkedMore']
    expect(r.units.map((u: { model_label: string }) => u.model_label)).toEqual([
      'Sonda C6 L1',
      'Sonda C6 L2',
      'Sonda C6 L3',
    ])
    expect(r.transport).toHaveLength(3)
    expect(JSON.stringify(r)).not.toContain('L4')
  })

  it('quien tiene china.unit.read las ve todas, vinculadas o no (la política de siempre), igual que el dueño', () => {
    const all = [
      { model_label: 'Sonda C6 L1' },
      { model_label: 'Sonda C6 L2' },
      { model_label: 'Sonda C6 L3' },
      { model_label: 'Sonda C6 L4 nunca vinculada' },
    ]
    expect(facts['readChina']).toEqual(all)
    expect(facts['readOwner']).toEqual(all)
  })

  it('lo que se abre es la fila de ESA unidad (modelo, VIN y el cliente que el proyecto ya guarda), nada de otra', () => {
    expect(facts['readLinked'].units[0]).toEqual({
      model_label: 'Sonda C6 L1',
      vin: 'VINC6L1',
      client_name: 'Cliente C6',
    })
  })

  it('las tres políticas aditivas NO escriben: ni UPDATE (0 filas), ni INSERT, ni DELETE', () => {
    const w = facts['writes']
    expect(w.updateUnit).toBe(0)
    expect(w.updateTransport).toBe(0)
    expect(w.insertTransport.sqlstate).toBe('42501')
    expect(w.insertHistory.sqlstate).toBe('42501')
    expect(w.deleteUnit.sqlstate).toBe('42501')
  })

  it('anon no lee nada de las tres tablas', () => {
    for (const k of ['units', 'transport', 'history']) {
      expect(facts['anonReads'][k].sqlstate, k).toBe('42501')
    }
  })

  it('son PERMISIVAS, SELECT, sólo authenticated, y nombran la clave y el vínculo con un proyecto', () => {
    const policies = facts['policies'] as {
      name: string
      cmd: string
      permissive: string
      roles: string[]
      hasKey: boolean
      hasLink: boolean
      withCheck: string | null
    }[]
    expect(policies.map((p) => p.name).sort()).toEqual([
      'china_unit_state_history: leer desde repuestos',
      'china_unit_transport: leer desde repuestos',
      'china_units: leer desde repuestos',
    ])
    for (const p of policies) {
      expect(p, p.name).toMatchObject({
        cmd: 'SELECT',
        permissive: 'PERMISSIVE',
        roles: ['authenticated'],
        hasKey: true,
        hasLink: true,
        withCheck: null,
      })
    }
    const units = sqlPolicy('china_units: leer desde repuestos')
    expect(units.using).toContain("has_permission('parts.project.read'")
    expect(units.using).toMatch(
      /FROM part_projects p\s+WHERE \(p\.china_unit_id = china_units\.id\)/,
    )
    // La lectura de siempre sigue siendo china.unit.read y las tres suman a ella.
    expect(tablePolicies('china_units').map((p) => p.name)).toContain(
      'china_units: leer',
    )
  })
})

// ── Borrar ────────────────────────────────────────────────────────────────────

describe('una unidad con proyecto no se borra (§2.5)', () => {
  it('delete_china_unit lo dice con un mensaje legible; la FK RESTRICT es la red', () => {
    expect(call('deleteWithProject')).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar la unidad «Sonda C6 L1»: tiene un proyecto de repuestos. Las piezas y los pagos del proyecto dependen de ella; seguí su flujo hasta una fase final.',
    })
    expect(call('deleteWithProjectDirect')).toEqual({
      sqlstate: '23503',
      message:
        'update or delete on table "china_units" violates foreign key constraint "part_projects_china_unit_id_fkey" on table "part_projects"',
    })
    expect(facts['deleteL1StillThere']).toBe(true)
  })

  it('una unidad sin proyecto se borra como siempre', () => {
    expect(call('deleteWithoutProject')).toEqual(OK)
  })
})

// ── Un repuesto espera a su unidad ────────────────────────────────────────────

describe('un repuesto espera a SU unidad (§3.3): «Listo» espera a «Llegada» de China', () => {
  const m = facts['partMoves'] as Record<
    string,
    { sqlstate: string | null; message: string | null }
  >

  it('entra si su unidad llegó (con historial) o pasó (en la fase, sin historial)', () => {
    expect(m['llegó (en la fase, con historial)']).toEqual(OK)
    expect(m['pasó (en la fase, sin historial)']).toEqual(OK)
  })

  it('no entra si la unidad no llegó: el motivo nombra la fase esperada', () => {
    expect(m['pendiente']).toEqual({
      sqlstate: P0001,
      message:
        'Faltan esperas obligatorias para "Sonda C6 Listo": Vehículo en «Sonda C6 Llegada»',
    })
  })

  it('no entra si la unidad terminó en una final sin pasar por la fase, y dice dónde terminó', () => {
    expect(m['terminó sin llegar (final después)']).toEqual({
      sqlstate: P0001,
      message:
        'Faltan esperas obligatorias para "Sonda C6 Listo": Vehículo en «Sonda C6 Llegada» (terminó en «Sonda C6 C final después» sin llegar)',
    })
  })

  it('entra —la espera no aplica— si el proyecto es externo, de venta suelta o de un vehículo USA', () => {
    expect(m['externo']).toEqual(OK)
    expect(m['venta suelta']).toEqual(OK)
    expect(m['vehículo USA']).toEqual(OK)
  })

  it('un rechazo no mueve a nadie, y una espera que sólo avisa no frena', () => {
    expect(facts['partMoveStateAfterBlocked']).toBe('Sonda C6 P antes')
    expect(call('partWaitNonBlocking')).toEqual(OK)
  })

  it('el lote da un resultado por repuesto y mueve sólo a los que cumplen', () => {
    expect(facts['partBulk']).toEqual([
      ['C6 externo', true, null, null],
      ['C6 pasó (en la fase, sin historial)', true, null, null],
      [
        'C6 pendiente',
        false,
        P0001,
        'Faltan esperas obligatorias para "Sonda C6 Listo": Vehículo en «Sonda C6 Llegada»',
      ],
    ])
    expect(facts['partBulkStates']).toEqual({
      'C6 externo': 'Sonda C6 Listo',
      'C6 pendiente': 'Sonda C6 P antes',
      'C6 pasó (en la fase, sin historial)': 'Sonda C6 Listo',
    })
  })

  it('cuando la unidad llega DESPUÉS, el mismo repuesto entra', () => {
    expect(call('partAfterArrival')).toEqual(OK)
  })

  it('project.vehicle_arrived se cumple con la fase de llegada de China (y no con una final sin pasar), como en USA', () => {
    const blocked = {
      sqlstate: P0001,
      message:
        'Faltan datos obligatorios para "Sonda C6 Pide llegada": Llegó el vehículo',
    }
    const a = facts['arrivedField']
    expect(a['llegó (en la fase, con historial)']).toEqual(OK)
    expect(a['pasó (en la fase, sin historial)']).toEqual(OK)
    expect(a['pendiente']).toEqual(blocked)
    expect(a['terminó sin llegar (final después)']).toEqual(blocked)
    // Lo de USA y lo del externo no cambió: el vehículo USA llegó; el externo sin fecha manual, no; la suelta, sí.
    expect(a['vehículo USA']).toEqual(OK)
    expect(a['externo']).toEqual(blocked)
    expect(a['venta suelta']).toEqual(OK)
  })

  it('change_part_item_state no nombra vehículos (el evaluador DEFINER no lee tablas de la papelera)', () => {
    expect(sqlFunction('change_part_item_state').src).not.toMatch(/vehicles/)
  })
})

// ── Una unidad espera a sus repuestos ─────────────────────────────────────────

describe('una unidad espera a SUS repuestos (§3.4): «Entregada» espera a «Instalado» de Repuestos', () => {
  const m = facts['unitMoves'] as Record<
    string,
    { sqlstate: string | null; message: string | null }
  >

  it('no entra mientras un repuesto en curso no llegó: el motivo trae sólo números', () => {
    expect(m['sin repuestos llegados']).toEqual({
      sqlstate: P0001,
      message:
        'Faltan esperas obligatorias para "Sonda C6 Entregada": Repuestos en «Sonda C6 Instalado» (llegaron 0 de 3)',
    })
    expect(m['dos de tres']).toEqual({
      sqlstate: P0001,
      message:
        'Faltan esperas obligatorias para "Sonda C6 Entregada": Repuestos en «Sonda C6 Instalado» (llegaron 2 de 3)',
    })
  })

  it('un «PERDIDO» se muestra y no frena; con el proyecto cerrado, sin proyecto, sólo con sobrantes o con todos llegados, entra', () => {
    for (const k of [
      'un PERDIDO',
      'proyecto cerrado',
      'sin proyecto',
      'sólo sobrantes',
      'todos llegaron',
    ]) {
      expect(m[k], k).toEqual(OK)
    }
  })

  it('un rechazo no mueve a nadie', () => {
    expect(facts['unitStateAfterBlocked']).toBe('Sonda C6 C antes')
  })

  it('el lote da un resultado por unidad y mueve sólo a las que cumplen', () => {
    const bulk = facts['unitBulk'] as [
      string,
      boolean,
      string | null,
      string | null,
    ][]
    expect(bulk.map(([label, ok]) => [label, ok])).toEqual([
      ['C6 w1', false],
      ['C6 w2', false],
      ['C6 w3', true],
      ['C6 w4', true],
      ['C6 w5', true],
      ['C6 w6', true],
      ['C6 w7', true],
    ])
    expect(bulk[0]![2]).toBe(P0001)
  })

  it('china_unit_waits devuelve sólo números (nunca descripciones) y no trae fila de la espera que no aplica', () => {
    const w = facts['unitWaits']
    const byModel = (a: { model_label: string }, b: { model_label: string }) =>
      a.model_label.localeCompare(b.model_label)
    expect([...w.owner].sort(byModel)).toEqual([
      {
        model_label: 'C6 w1',
        wait_state_name: 'Sonda C6 Instalado',
        is_blocking: true,
        total: 3,
        arrived: 0,
        ended: 0,
        pending: 3,
        label: 'Repuestos en «Sonda C6 Instalado» (llegaron 0 de 3)',
      },
      {
        model_label: 'C6 w2',
        wait_state_name: 'Sonda C6 Instalado',
        is_blocking: true,
        total: 3,
        arrived: 2,
        ended: 0,
        pending: 1,
        label: 'Repuestos en «Sonda C6 Instalado» (llegaron 2 de 3)',
      },
      {
        model_label: 'C6 w3',
        wait_state_name: 'Sonda C6 Instalado',
        is_blocking: true,
        total: 3,
        arrived: 2,
        ended: 1,
        pending: 0,
        label:
          'Repuestos en «Sonda C6 Instalado» (llegaron 2 de 3; 1 terminó sin llegar)',
      },
      {
        model_label: 'C6 w7',
        wait_state_name: 'Sonda C6 Instalado',
        is_blocking: true,
        total: 2,
        arrived: 2,
        ended: 0,
        pending: 0,
        label: 'Repuestos en «Sonda C6 Instalado» (llegaron 2 de 2)',
      },
    ])
    expect(w.keys).toEqual([
      'arrived',
      'ended',
      'is_blocking',
      'label',
      'pending',
      'requirement_id',
      'state_id',
      'total',
      'unit_id',
      'wait_state_id',
      'wait_state_name',
    ])
  })

  it('el gate de china_unit_waits sigue siendo china.unit.read: quien sólo lee repuestos no ve ninguna fila', () => {
    expect(facts['unitWaits'].readsChina).toBe(4)
    expect(facts['unitWaits'].readsPartsOnly).toBe(0)
  })

  it('la cuenta sin gate sigue sin EXECUTE para authenticated (sólo la llaman las DEFINER)', () => {
    expect(facts['functions']['_china_unit_parts_wait_facts']).toMatchObject({
      authenticatedExecute: false,
      anonExecute: false,
      securityDefiner: true,
    })
  })
})

// ── La configuración ──────────────────────────────────────────────────────────

describe('la configuración de las esperas entre Repuestos y China (§3.2)', () => {
  it('add_part_state_wait resuelve a qué flujo pertenece la fase esperada, con la misma firma de siempre', () => {
    expect(call('addChinaWait')).toEqual(OK)
    expect(call('addUsaWait')).toEqual(OK)
    expect(facts['waitRows']).toEqual([
      { kind: 'wait', china: true, usa: false, blocking: true },
      { kind: 'wait', china: false, usa: true, blocking: false },
    ])
    expect(facts['signatures']['add_part_state_wait']).toBe(1)
    // El trío de §3.2 tiene la MISMA firma (flow-config-twins): C6 no la cambió.
    const args =
      'p_state_id uuid, p_wait_state_id uuid, p_is_blocking boolean, p_notes text'
    expect(sqlFunction('add_part_state_wait').args).toBe(args)
    expect(sqlFunction('add_vehicle_state_wait').args).toBe(args)
    expect(sqlFunction('add_china_unit_state_wait').args).toBe(args)
  })

  it('la misma espera dos veces da 23505 diciendo de qué flujo es; un id que no existe da el rechazo de siempre; sin la clave, 42501', () => {
    expect(call('addChinaWaitTwice')).toEqual({
      sqlstate: '23505',
      message:
        '«Sonda C6 Llegada» de China ya es una espera de «Sonda C6 Nueva».',
    })
    expect(call('addUsaWaitTwice')).toEqual({
      sqlstate: '23505',
      message:
        '«Sonda C6 V llegada» de USA ya es una espera de «Sonda C6 Nueva».',
    })
    expect(call('addUnknownWait')).toEqual({
      sqlstate: '23503',
      message:
        'La fase 00000000-0000-0000-0000-00000000c6fd del flujo USA no existe.',
    })
    expect(call('addWaitNoPermission').sqlstate).toBe('42501')
  })

  it('la bitácora nombra la espera a China («Espera a «X» de China») al crearla, cambiarla y quitarla', () => {
    expect(facts['waitAudit']).toEqual([
      [
        'state_requirement_created',
        'Espera a «Sonda C6 Llegada» de China → Sonda C6 Nueva',
        'China',
      ],
      [
        'state_requirement_created',
        'Espera a «Sonda C6 V llegada» de USA → Sonda C6 Nueva',
        'USA',
      ],
      [
        'state_requirement_updated',
        'Espera a «Sonda C6 Llegada» de China → Sonda C6 Nueva',
        null,
      ],
      [
        'state_requirement_deleted',
        'Espera a «Sonda C6 Llegada» de China → Sonda C6 Nueva',
        null,
      ],
      [
        'state_requirement_updated',
        'Espera a «Sonda C6 V llegada» de USA → Sonda C6 Nueva',
        null,
      ],
    ])
  })

  it('el CHECK pide EXACTAMENTE UNA columna wait_* (mismo nombre), y una espera no trae cantidad ni formato', () => {
    const rejected = (name: string) => ({
      sqlstate: '23514',
      message: `new row for relation "part_state_requirements" violates check constraint "${name}"`,
    })
    expect(call('checkBoth')).toEqual(
      rejected('part_state_requirements_wait_check'),
    )
    expect(call('checkNone')).toEqual(
      rejected('part_state_requirements_wait_check'),
    )
    expect(call('checkFieldWithChina')).toEqual(
      rejected('part_state_requirements_wait_check'),
    )
    expect(call('checkWaitWithQuantity')).toEqual({
      sqlstate: '23514',
      message:
        'Una espera no tiene cantidad ni formato: sólo nombra la fase del otro flujo que hay que esperar.',
    })
    expect(call('uniqueChinaWait')).toEqual({
      sqlstate: '23505',
      message:
        'duplicate key value violates unique constraint "part_state_requirements_state_wait_china_key"',
    })
  })

  it('una fase de China que una de Repuestos espera no se borra: el mensaje dice cuáles, y la FK es la red', () => {
    expect(call('deleteAwaitedByOne')).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda C6 C esperada»: la fase «Sonda C6 P después» del flujo Repuestos espera a ésta. Quitá esa espera o jubilá esta fase.',
    })
    expect(call('deleteAwaitedByTwo')).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda C6 C esperada»: 2 fases del flujo Repuestos esperan a ésta («Sonda C6 P después», «Sonda C6 PERDIDO»). Quitá esas esperas o jubilá esta fase.',
    })
    expect(call('deleteAwaitedFk')).toEqual({
      sqlstate: '23503',
      message:
        'update or delete on table "china_unit_states" violates foreign key constraint "part_state_requirements_wait_china_state_id_fkey" on table "part_state_requirements"',
    })
  })

  it('con unidades en la fase manda el mensaje de C2; una fase que nadie espera se borra como siempre', () => {
    expect(call('deleteStateWithUnits')).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda C6 Llegada»: 3 unidad(es) están en esta fase ahora mismo.',
    })
    expect(call('deleteFreeChinaState')).toEqual(OK)
  })
})

// ── Viajar juntos ─────────────────────────────────────────────────────────────

describe('un repuesto que viaja con la unidad (§5.4)', () => {
  const e = facts['effective'] as Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

  it('usa el transporte de la unidad —naviera, puertos, contenedor, salida y llegada— y dice de dónde sale', () => {
    expect(call('travelOn')).toEqual(OK)
    expect(e['C6 viaja 1']).toEqual({
      source: 'china',
      container: 'SONDAC6-777',
      eta: '2026-11-20',
      departed: '2026-10-01',
      carrier: 'Sonda C6 Naviera',
      origin: 'Sonda C6 Puerto O',
      destination: 'Sonda C6 Puerto D',
    })
    expect(facts['ownColumnsEmpty']['C6 viaja 1']).toBe(true)
  })

  it('un repuesto que no viaja sigue con el suyo, y el de un vehículo USA con el del vehículo (regresión de T2)', () => {
    expect(e['C6 propio']).toMatchObject({
      source: 'own',
      container: 'SONDAC6-777',
      eta: '2026-11-30',
    })
    expect(call('travelUsa')).toEqual(OK)
    expect(e['C6 viaja con el USA']).toMatchObject({
      source: 'usa',
      eta: '2026-12-09',
    })
  })

  it('un proyecto externo no puede marcarlo: no tiene vehículo ni unidad con quien viajar', () => {
    expect(call('travelExternal')).toEqual({
      sqlstate: '23514',
      message: 'Este proyecto no tiene vehículo con el que viajar.',
    })
    expect(e['C6 del externo'].source).toBe('own')
  })

  it('la llegada estimada SIGUE a la de la unidad: se lee, no se copia', () => {
    expect(facts['etaFollows']).toBe('2026-12-24')
  })

  it('aparece en /repuestos/contenedores (junto a lo que se escribió a mano) y /china/contenedores lo cuenta', () => {
    expect(facts['partContainers']).toEqual([
      {
        container: 'SONDAC6-777',
        item_count: 4,
        first_eta: '2026-11-30',
        last_eta: '2026-12-24',
      },
    ])
    const c = facts['chinaContainers']
    // Cuenta los repuestos EN CURSO que viajan: dos (el sobrante, que sigue marcado, no cuenta; el propio no viaja).
    expect(c.owner).toEqual([
      { container: 'sondac6-777', unit_count: 2, part_count: 2 },
    ])
    // Un contenedor sin repuestos que viajen cuenta 0 (no NULL) para quien los puede leer.
    expect(c.zero.map((r: { part_count: number }) => r.part_count)).toEqual([
      0, 0, 0, 0,
    ])
  })

  it('quien tiene china.unit.read pero no lee repuestos ve NULL —no un 0 falso—, y quien sólo lee repuestos no entra a la hoja de China', () => {
    const c = facts['chinaContainers']
    expect(c.chinaOnly).toEqual([
      { container: 'sondac6-777', unit_count: 2, part_count: null },
    ])
    expect(c.partsOnly).toEqual({
      sqlstate: '42501',
      message: 'No tenés permiso para ver las unidades China.',
    })
  })

  it('un requisito item.container_number / item.eta se cumple con el contenedor heredado; un externo no', () => {
    expect(facts['evaluator']).toEqual({
      travelContainer: true,
      travelEta: true,
      externalContainer: false,
    })
  })

  it('la naviera que hereda se nombra para quien lee repuestos, y sólo ésa', () => {
    expect(facts['carrierName']).toEqual([
      { has_id: true, name: 'Sonda C6 Naviera' },
    ])
    expect(facts['carrierNameUnrelated']).toEqual([])
  })

  it('separarlo copia el transporte vigente de la unidad y deja de seguirla; pasar a otro proyecto también lo separa', () => {
    expect(call('separate')).toEqual(OK)
    expect(facts['afterSeparate']).toEqual({
      follows: 'own',
      container: 'SONDAC6-777',
      eta: '2026-12-24',
      carrier: 'Sonda C6 Naviera',
      origin: 'Sonda C6 Puerto O',
    })
    // Cambiar la llegada de la unidad después ya no mueve la del repuesto separado.
    expect(facts['afterSeparateUnitChanges']).toBe('2026-12-24')
    expect(facts['afterMove']).toEqual({
      follows: 'own',
      container: 'SONDAC6-777',
      eta: '2027-01-31',
      carrier: 'Sonda C6 Naviera',
    })
  })

  it('la vista tiene las mismas diez columnas de T2 (sólo se suma el valor `china` a `source`), con anon cerrado', () => {
    expect(facts['viewColumns']).toEqual([
      'item_id',
      'project_id',
      'current_state_id',
      'carrier_company_id',
      'origin_port_id',
      'destination_port_id',
      'container_number',
      'departed_at',
      'eta',
      'source',
    ])
    expect(facts['viewAcl']).toEqual({ anon: false, authenticated: true })
  })

  it('el evaluador de datos NO cambió en C6: lee la vista y part_projects_vehicle_status, que ahora cubren China', () => {
    const { src } = sqlFunction('_part_item_field_is_set')
    expect(src).toContain('part_projects_vehicle_status')
    expect(src).toContain('part_item_transport')
    expect(src).not.toMatch(/china/)
  })
})

// ── El ACL y la naturaleza de cada función ────────────────────────────────────

describe('el ACL y la naturaleza de cada función que C6 toca', () => {
  const f = facts['functions'] as Record<
    string,
    {
      anonExecute: boolean
      authenticatedExecute: boolean
      securityDefiner: boolean
      searchPath: string
    }
  >

  it('anon no ejecuta ninguna, y todas fijan el search_path', () => {
    for (const [name, v] of Object.entries(f)) {
      expect(v.anonExecute, name).toBe(false)
      expect(v.searchPath, name).toBe('public')
    }
  })

  it('las que el cliente llama las ejecuta authenticated; las internas (trigger, cuenta sin gate) no', () => {
    for (const name of [
      '_china_unit_reached_state',
      '_project_china_wait',
      'part_projects_vehicle_status',
      'part_project_waits',
      'china_container_groups',
      'china_unit_waits',
      'update_china_unit_state',
      'add_part_state_wait',
      'change_part_item_state',
      'delete_china_unit',
      'delete_china_unit_state',
      'parts_contact_names',
    ]) {
      expect(f[name]?.authenticatedExecute, name).toBe(true)
    }
    for (const name of [
      '_china_unit_parts_wait_facts',
      'enforce_part_project_china_unit',
      'enforce_part_item_transport_follows',
    ]) {
      expect(f[name]?.authenticatedExecute, name).toBe(false)
    }
  })

  it('INVOKER las que ven sólo lo que la RLS de quien llama deja ver; DEFINER las que escriben o cuentan sin gate', () => {
    for (const name of [
      '_china_unit_reached_state',
      '_project_china_wait',
      'part_projects_vehicle_status',
      'part_project_waits',
      'china_container_groups',
      'enforce_part_project_china_unit',
    ]) {
      expect(f[name]?.securityDefiner, name).toBe(false)
    }
    for (const name of [
      '_china_unit_parts_wait_facts',
      'china_unit_waits',
      'update_china_unit_state',
      'add_part_state_wait',
      'change_part_item_state',
      'delete_china_unit',
      'delete_china_unit_state',
    ]) {
      expect(f[name]?.securityDefiner, name).toBe(true)
    }
  })

  it('una sola firma de cada función que cambió de columnas o de forma (el DROP no dejó dos candidatas)', () => {
    expect(facts['signatures']).toEqual({
      add_part_state_wait: 1,
      china_container_groups: 1,
      part_project_waits: 1,
      part_projects_vehicle_status: 1,
    })
  })

  it('ninguna función nueva lee una raíz de la papelera: nada que clasificar en trash-readers', () => {
    const readers = trashReaders()
    for (const name of [
      'public._china_unit_reached_state',
      'public._project_china_wait',
      'public.enforce_part_project_china_unit',
    ]) {
      expect(readers[name]?.mentionsDeletedAt ?? false, name).toBe(false)
      expect(Object.keys(TRASH_READERS), name).not.toContain(name)
    }
  })
})
