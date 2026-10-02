import { describe, expect, it } from 'vitest'

import {
  partItemStateProbe,
  sqlFunction,
  trashReaders,
} from '../../../../test/sql-parity/catalog'
import { PART_FLOW_FIELDS } from '../../configuracion/lib/flow-fields'

/**
 * B3b de `docs/repuestos-y-flujos.md` (§2.2, §2.3, §4.3, §6.8, §12): el cambio
 * de fase de un repuesto, solo y por lote. Cada caso del criterio de terminado
 * sale de la sonda de comportamiento
 * (`test/sql-parity/part-item-state-probe.ts`: actores reales, RPC reales,
 * dentro de un `BEGIN … ROLLBACK`); lo que una sonda no puede probar —el orden
 * de los candados en el cuerpo, que una RPC nombre su clave, que el evaluador
 * tenga una rama por cada clave del catálogo— se fija contra el catálogo.
 *
 * Lo que NINGUNA sonda de una transacción puede probar —dos movimientos
 * SIMULTÁNEOS— lo prueba `e2e/repuestos-movimiento.spec.ts` con dos conexiones.
 *
 * No necesita una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

const probe = partItemStateProbe()

const OK = { sqlstate: null, message: null }
const NO_ADVANCE = {
  sqlstate: '42501',
  message: 'No tenés permiso para mover repuestos de fase.',
}
const DESTINATION_ROLE = (name: string) => ({
  sqlstate: '42501',
  message: `Tu rol no tiene permiso para mover repuestos hasta "${name}"`,
})
const STALE = {
  sqlstate: 'PT409',
  message:
    'El repuesto cambió en otra pestaña o por otra persona mientras lo movías: ya no está en la fase que veías. Recargá para ver su fase actual.',
}

/** Posición de un fragmento en el cuerpo; falla fuerte si no está. */
function at(src: string, fragment: string): number {
  const i = src.indexOf(fragment)
  expect(i, `«${fragment}» no está en el cuerpo`).toBeGreaterThanOrEqual(0)
  return i
}

describe('sin parts.item.advance no se mueve nada (42501)', () => {
  it('quien lee y escribe repuestos pero no tiene la clave recibe 42501 de las DOS RPC, y el ítem no se mueve', () => {
    const p = probe.permission.noAdvance
    expect(p.single).toEqual(NO_ADVANCE)
    expect(p.batch).toEqual(NO_ADVANCE)
    expect(p.stateAfter).toBe('Sonda B3b inicial')
  })

  it('control positivo: la clave sola alcanza (sin leer repuestos), y el dueño y el admin del seed la tienen', () => {
    expect(probe.permission.advanceOnly.single).toEqual(OK)
    expect(probe.permission.ownerAndAdmin).toEqual({ owner: OK, admin: OK })
    expect(probe.holders).toEqual(['admin', 'owner'])
  })

  it.each(['change_part_item_state', 'change_part_items_state'])(
    '%s: la sesión, el bloqueo y DESPUÉS la clave, con 42501, antes de tocar ninguna tabla',
    (name) => {
      const { src } = sqlFunction(name)
      const permission = at(src, "has_permission('parts.item.advance')")
      expect(at(src, 'assert_authenticated')).toBeLessThan(permission)
      expect(at(src, 'assert_not_blocked')).toBeLessThan(permission)
      expect(src.slice(permission, permission + 220)).toMatch(
        /errcode = '42501'/,
      )
      // Lo primero que lee una tabla viene después de la clave.
      expect(src.search(/\bfrom public\./)).toBeGreaterThan(permission)
    },
  )

  it('no mezcla la clave de vehículos ni la de configurar el flujo', () => {
    for (const name of ['change_part_item_state', 'change_part_items_state']) {
      const { src } = sqlFunction(name)
      expect(src).not.toContain('logistics.')
      expect(src).not.toContain('flows.parts.write')
      expect(src).not.toContain('parts.project.')
    }
  })

  it('son SECURITY DEFINER con search_path fijo (la RLS de part_items no deja escribir current_state_id)', () => {
    for (const name of ['change_part_item_state', 'change_part_items_state']) {
      const fn = sqlFunction(name)
      expect(fn.securityDefiner).toBe(true)
      expect(fn.config).toContain('search_path=public')
    }
  })

  it('parts.item.advance deja de estar «pendiente»: su enforced_at nombra las dos RPC', () => {
    expect(probe.keys).toEqual([
      {
        key: 'parts.item.advance',
        module: 'parts',
        enforcedAt: 'fn:change_part_item_state, fn:change_part_items_state',
      },
    ])
  })
})

describe('los roles de la fase destino (§4.3): sin exención por dueño ni admin', () => {
  it('con filas en part_state_allowed_roles hace falta uno de esos roles: ni el dueño ni el admin ni quien sólo tiene la clave', () => {
    const r = probe.roles.restricted
    const denied = DESTINATION_ROLE('Sonda B3b restringida')
    expect(r.owner).toEqual(denied)
    expect(r.admin).toEqual(denied)
    expect(r.keyWithoutRole).toEqual(denied)
  })

  it('control positivo: quien tiene la clave Y el rol mueve', () => {
    expect(probe.roles.restricted.keyWithRole).toEqual(OK)
  })

  it('un rol de SISTEMA también cuenta: la fase «sólo dueño» la mueve el dueño y no el admin', () => {
    expect(probe.roles.systemOwnerRole.owner).toEqual(OK)
    expect(probe.roles.systemOwnerRole.admin).toEqual(
      DESTINATION_ROLE('Sonda B3b sólo dueño'),
    )
  })

  it('sin filas = cualquiera con la clave', () => {
    expect(probe.roles.unrestricted.advisorWithKey).toEqual(OK)
  })

  it('el rol se mira ANTES que los requisitos: quien no lo tiene no se entera de qué falta', () => {
    expect(probe.roles.roleBeforeRequirements.keyWithoutRole).toEqual(
      DESTINATION_ROLE('Sonda B3b restringida y pide dato'),
    )
    expect(probe.roles.roleBeforeRequirements.keyWithRole).toEqual({
      sqlstate: 'P0001',
      message:
        'Faltan datos obligatorios para "Sonda B3b restringida y pide dato": Naviera',
    })
  })

  it('el cuerpo mira user_roles de auth.uid() (los roles REALES: la perspectiva de la UI no llega a la base) y no get_my_role()', () => {
    const { src } = sqlFunction('change_part_item_state')
    expect(src).toMatch(/part_state_allowed_roles/)
    expect(src).toMatch(/user_roles/)
    expect(src).toMatch(/ur\.user_id = auth\.uid\(\)/)
    expect(src).not.toMatch(/get_my_role/)
    expect(src).not.toMatch(/'owner'|'admin'/)
  })
})

describe('los requisitos bloqueantes del destino', () => {
  const r = probe.requirements

  it('un requisito de DOCUMENTO bloquea, y dice que no hay ninguno («0 de m»): part_item_documents nace en B6', () => {
    expect(r.document.blocking).toEqual({
      sqlstate: 'P0001',
      message:
        'Faltan documentos obligatorios para "Sonda B3b pide documento": Sonda B3b Factura (0 de 1)',
    })
  })

  it('con varios, los lista por nombre y cada uno con su cantidad', () => {
    expect(r.document.twoFilesAndOrder).toEqual({
      sqlstate: 'P0001',
      message:
        'Faltan documentos obligatorios para "Sonda B3b pide dos documentos": Sonda B3b Factura (0 de 1), Sonda B3b Fotos (0 de 2)',
    })
  })

  it('un requisito de DATO bloquea mientras el dato no esté cargado, y deja de bloquear cuando lo está', () => {
    expect(r.field.missing).toEqual({
      sqlstate: 'P0001',
      message: 'Faltan datos obligatorios para "Sonda B3b pide dato": Naviera',
    })
    expect(r.field.set).toEqual(OK)
  })

  it('documento y dato a la vez: los dos en una sola oración, documentos primero', () => {
    expect(r.both).toEqual({
      sqlstate: 'P0001',
      message:
        'Faltan documentos obligatorios para "Sonda B3b pide ambos": Sonda B3b Factura (0 de 1). Faltan datos obligatorios: Naviera',
    })
  })

  it('un texto en blanco no cuenta como dato cargado', () => {
    expect(r.blankText).toEqual({
      sqlstate: 'P0001',
      message:
        'Faltan datos obligatorios para "Sonda B3b pide tracking": Tracking',
    })
    expect(probe.fieldEdge.blankTrackingCounts).toBe(false)
  })

  it('los que sólo avisan (is_blocking = false) no frenan a nadie', () => {
    expect(r.document.nonBlocking).toEqual(OK)
    expect(r.field.softOnly).toEqual(OK)
  })

  it('la rama de documentos es PROVISORIA y lo dice: B6 la reemplaza por la cuenta real de part_item_documents', () => {
    const { src } = sqlFunction('change_part_item_state')
    expect(src).toMatch(/B6 reemplaza/)
    expect(src).toContain("format(' (0 de %s)', req.min_files)")
    // Hoy no hay tabla de documentos de repuestos que consultar (el comentario
    // que explica por qué la nombra; el código, no).
    expect(src.replace(/--.*$/gm, '')).not.toMatch(/part_item_documents/)
  })
})

describe('el candado de fila y el control optimista: PT409, sin escribir nada', () => {
  it('un p_expected_state_id distinto de la fase actual da PT409', () => {
    expect(probe.optimistic.stale).toEqual(STALE)
  })

  it('el PT409 no deja ni cambio de fase, ni historial, ni auditoría', () => {
    expect(probe.optimistic.staleLeavesNothing).toEqual({
      stateAfter: 'Sonda B3b inicial',
      historyRows: 0,
      auditRows: 0,
    })
  })

  it('la fase esperada vigente mueve, y se evalúa ANTES que un destino inexistente (gana el PT409)', () => {
    expect(probe.optimistic.matching).toEqual(OK)
    expect(probe.optimistic.staleBeforeDestination).toEqual(STALE)
  })

  it('un ítem que no existe da su propio mensaje, aun con fase esperada', () => {
    expect(probe.optimistic.itemNotFound).toEqual({
      sqlstate: 'P0001',
      message: 'Repuesto no encontrado',
    })
  })

  it('el cuerpo toma la fila FOR UPDATE ANTES de comparar la fase esperada (es lo que serializa a dos movimientos)', () => {
    const { src } = sqlFunction('change_part_item_state')
    const lock = at(
      src,
      'from public.part_items where id = p_item_id for update',
    )
    const expected = at(src, 'p_expected_state_id is not null')
    expect(lock).toBeLessThan(expected)
    expect(src.slice(expected, expected + 450)).toMatch(/errcode = 'PT409'/)
    // …y la redacción dice que cambió en otra pestaña (el «Recargar» de la pantalla lo decide el código).
    expect(src).toMatch(/cambió en otra pestaña/)
    // Antes de la fase destino, de la transición, del rol y de los requisitos.
    expect(expected).toBeLessThan(
      at(src, 'public.part_states where id = p_to_state_id'),
    )
    expect(expected).toBeLessThan(at(src, 'part_state_transitions'))
    expect(expected).toBeLessThan(at(src, 'part_state_allowed_roles'))
  })
})

describe('cada movimiento escribe su historial (con la nota) y su auditoría', () => {
  it('un movimiento bueno deja UN historial con la nota recortada y quién lo hizo, y UNA auditoría', () => {
    const s = probe.effects.success
    expect(s.outcome).toEqual(OK)
    expect(s.stateAfter).toBe('Sonda B3b destino')
    expect(s.history).toEqual([
      ['Sonda B3b inicial', 'Sonda B3b destino', 'nota de la sonda', true],
    ])
    expect(s.audit).toEqual([
      [
        'part_item_state_changed',
        'part_items',
        'Sonda B3b inicial',
        'Sonda B3b destino',
        'nota de la sonda',
        true,
        true,
      ],
    ])
  })

  it('una nota en blanco queda NULL, no una cadena vacía', () => {
    expect(probe.effects.blankNote.history).toEqual([
      ['Sonda B3b inicial', 'Sonda B3b destino', null, true],
    ])
  })

  it('un movimiento que falla no deja ni historial ni auditoría ni cambio de fase', () => {
    expect(probe.effects.failure).toEqual({
      outcome: {
        sqlstate: 'P0001',
        message:
          'Faltan datos obligatorios para "Sonda B3b pide dato": Naviera',
      },
      stateAfter: 'Sonda B3b inicial',
      historyRows: 0,
      auditRows: 0,
    })
  })

  it('el UPDATE, el historial y la auditoría van en la misma función (una transacción) y en ese orden', () => {
    const { src } = sqlFunction('change_part_item_state')
    const update = at(src, 'update public.part_items')
    const history = at(src, 'insert into public.part_item_state_history')
    const audit = at(src, "'part_item_state_changed'")
    expect(update).toBeLessThan(history)
    expect(history).toBeLessThan(audit)
    expect(src).toMatch(/updated_by = auth\.uid\(\)/)
    expect(src).toMatch(/changed_by[\s\S]*auth\.uid\(\)/)
  })
})

describe('el lote: cada ítem por separado, ok o el motivo POR ÍTEM', () => {
  const b = probe.batch

  it('un lote con un ítem bloqueado mueve los demás y reporta el bloqueado, en el orden de entrada', () => {
    expect(b.mixed.rows).toEqual([
      {
        item: 'Sonda B3b lote 1 con naviera',
        ok: true,
        errorCode: null,
        reason: null,
      },
      {
        item: 'Sonda B3b lote 2 sin naviera',
        ok: false,
        errorCode: 'P0001',
        reason: 'Faltan datos obligatorios para "Sonda B3b pide dato": Naviera',
      },
      {
        item: 'Sonda B3b lote 4 sin camino',
        ok: false,
        errorCode: 'P0001',
        reason: 'Transición no permitida entre esos estados',
      },
      {
        item: '(no existe)',
        ok: false,
        errorCode: 'P0001',
        reason: 'Repuesto no encontrado',
      },
      {
        item: 'Sonda B3b lote 3 con naviera',
        ok: true,
        errorCode: null,
        reason: null,
      },
    ])
  })

  it('los que se movieron quedaron en la fase destino con SU historial y SU auditoría; los que fallaron, intactos', () => {
    expect(b.mixed.statesAfter).toEqual({
      'Sonda B3b lote 1 con naviera': 'Sonda B3b pide dato',
      'Sonda B3b lote 3 con naviera': 'Sonda B3b pide dato',
      'Sonda B3b lote 2 sin naviera': 'Sonda B3b inicial',
      'Sonda B3b lote 4 sin camino': 'Sonda B3b sin transición',
    })
    expect(b.mixed.historyByItem).toEqual({
      'Sonda B3b lote 1 con naviera': 1,
      'Sonda B3b lote 3 con naviera': 1,
      'Sonda B3b lote 2 sin naviera': 0,
      'Sonda B3b lote 4 sin camino': 0,
    })
    expect(b.mixed.auditByItem).toEqual(b.mixed.historyByItem)
  })

  it('la fase esperada es PARALELA a los ítems: el que trae una vieja da PT409 y los demás se mueven', () => {
    expect(b.expectedPerItem.rows).toEqual([
      {
        item: 'Sonda B3b esperado 1 vigente',
        ok: true,
        errorCode: null,
        reason: null,
      },
      {
        item: 'Sonda B3b esperado 2 viejo',
        ok: false,
        errorCode: 'PT409',
        reason: STALE.message,
      },
    ])
    expect(b.expectedPerItem.statesAfter).toEqual({
      'Sonda B3b esperado 1 vigente': 'Sonda B3b destino',
      'Sonda B3b esperado 2 viejo': 'Sonda B3b inicial',
    })
  })

  it('CADA ítem es atómico por sí mismo: si la auditoría del segundo revienta, se deshace su UPDATE y su historial, y los otros dos quedan', () => {
    expect(b.atomic.rows.map((r) => [r.item, r.ok])).toEqual([
      ['Sonda B3b atómico 1', true],
      ['Sonda B3b atómico 2 (auditoría rota)', false],
      ['Sonda B3b atómico 3', true],
    ])
    expect(b.atomic.statesAfter).toEqual({
      'Sonda B3b atómico 1': 'Sonda B3b destino',
      'Sonda B3b atómico 2 (auditoría rota)': 'Sonda B3b inicial',
      'Sonda B3b atómico 3': 'Sonda B3b destino',
    })
    expect(b.atomic.historyByItem).toEqual({
      'Sonda B3b atómico 1': 1,
      'Sonda B3b atómico 2 (auditoría rota)': 0,
      'Sonda B3b atómico 3': 1,
    })
    expect(b.atomic.auditByItem).toEqual(b.atomic.historyByItem)
  })

  it('un id repetido se evalúa dos veces, por separado: la segunda ve la fase nueva', () => {
    expect(b.duplicateId.map((r) => [r.ok, r.reason])).toEqual([
      [true, null],
      [false, 'Transición no permitida entre esos estados'],
    ])
  })

  it('un destino inexistente se informa en CADA ítem (el lote no tiene dos formas de fallar)', () => {
    expect(
      b.destinationMissing.map((r) => [r.ok, r.errorCode, r.reason]),
    ).toEqual([
      [false, 'P0001', 'Estado destino no encontrado'],
      [false, 'P0001', 'Estado destino no encontrado'],
    ])
  })

  it('una lista de fases esperadas de otra longitud es un fallo de LLAMADA (22023), y una lista vacía no devuelve filas', () => {
    expect(b.wrongExpectedLength).toEqual({
      sqlstate: '22023',
      message:
        'La lista de fases esperadas tiene que tener un elemento por cada repuesto, en el mismo orden (o ir vacía).',
    })
    expect(b.emptyList).toBe(0)
  })

  it('el lote llama a change_part_item_state por cada ítem, en su propio sub-bloque: UNA implementación de la secuencia', () => {
    const { src, args } = sqlFunction('change_part_items_state')
    expect(args).toBe(
      'p_item_ids uuid[], p_to_state_id uuid, p_note text, p_expected_state_ids uuid[]',
    )
    expect(src).toMatch(/perform public\.change_part_item_state\(/)
    // Cada ítem en su propio BEGIN … EXCEPTION: el savepoint es lo que lo hace atómico.
    expect(src).toMatch(/begin\s+perform public\.change_part_item_state/)
    expect(src).toMatch(/exception when others then/)
    expect(src).toMatch(/error_code := sqlstate/)
    expect(src).toMatch(/reason := sqlerrm/)
  })

  it('bloquea todos los ítems ANTES, en orden de id (dos lotes con ítems en común no se traban)', () => {
    const { src } = sqlFunction('change_part_items_state')
    const lock = at(src, 'order by i.id')
    expect(src.slice(lock, lock + 40)).toMatch(/for update/)
    expect(lock).toBeLessThan(at(src, 'perform public.change_part_item_state('))
  })
})

describe('mandar el vehículo a la papelera no esconde el proyecto ni impide mover sus ítems', () => {
  it('con el vehículo en la papelera (invisible), el proyecto sigue visible y el ítem se mueve, con su historial', () => {
    expect(probe.trash).toEqual({
      vehicleVisibleToOwner: false,
      projectVisibleToOwner: true,
      move: OK,
      stateAfter: 'Sonda B3b destino',
      historyRows: 1,
    })
  })

  it('ninguna de las tres funciones lee vehículos: no son lectoras de la papelera (no entran a trash-readers)', () => {
    const readers = trashReaders()
    for (const name of [
      'change_part_item_state',
      'change_part_items_state',
      '_part_item_field_is_set',
    ]) {
      expect(readers[name], name).toBeUndefined()
      expect(sqlFunction(name).src).not.toMatch(
        /\b(vehicles|catalog_vehicles|office_vehicles|quotes)\b/,
      )
    }
  })
})

describe('el catálogo de campos y su evaluador', () => {
  it('el catálogo son las 14 claves item.* de §2.3 y project.vehicle_arrived (B5), iguales a PART_FLOW_FIELDS', () => {
    expect(probe.catalog).toEqual(
      PART_FLOW_FIELDS.map((f) => [f.fieldKey, f.label]),
    )
    expect(probe.catalog).toHaveLength(15)
    expect(
      probe.catalog.filter(([key]) => key?.startsWith('item.')),
    ).toHaveLength(14)
    // project.client_paid entra con B7 (depende de los pagos).
    expect(
      probe.catalog.filter(([key]) => key?.startsWith('project.')),
    ).toEqual([['project.vehicle_arrived', 'Llegó el vehículo']])
  })

  it('cada clave del catálogo tiene su rama en el evaluador (el texto), y la rama anda (la sonda)', () => {
    const { src } = sqlFunction('_part_item_field_is_set')
    for (const f of PART_FLOW_FIELDS) {
      expect(src, f.fieldKey).toContain(`WHEN '${f.fieldKey}'`)
    }
    // Ni una rama de más: lo que el evaluador conoce es lo que el catálogo ofrece.
    const branches = [...src.matchAll(/WHEN '([a-z_.]+)'/g)].map((m) => m[1])
    expect(branches).toEqual(PART_FLOW_FIELDS.map((f) => f.fieldKey))
    // Un ítem completo da true en todas y uno vacío da false en todas (las
    // item.*; project.vehicle_arrived la mide la sonda de B5).
    expect(probe.fieldBranches).toEqual(
      PART_FLOW_FIELDS.filter((f) => f.fieldKey.startsWith('item.')).map(
        (f) => ({
          key: f.fieldKey,
          setOnFull: true,
          setOnBare: false,
        }),
      ),
    )
  })

  it('cero cuenta como cargado (el precio en 0), una clave desconocida o un ítem que no existe dan false', () => {
    expect(probe.fieldEdge.zeroPriceCounts).toBe(true)
    expect(probe.fieldEdge.unknownKey).toBe(false)
    expect(probe.fieldEdge.missingItem).toBe(false)
  })

  it('una FK con ON DELETE SET NULL (la empresa borrada) deja el dato sin cargar sola', () => {
    expect(probe.fieldEdge.afterCompanyDeleted).toBe(false)
  })

  it('el evaluador es SECURITY INVOKER y authenticated no ejecuta ni él ni el catálogo (sólo lo llaman las RPC, que son DEFINER)', () => {
    expect(sqlFunction('_part_item_field_is_set').securityDefiner).toBe(false)
    expect(probe.helperExecute).toEqual({
      evaluator: {
        sqlstate: '42501',
        message: 'permission denied for function _part_item_field_is_set',
      },
      catalog: {
        sqlstate: '42501',
        message:
          'permission denied for function _part_state_requirement_fields',
      },
    })
  })
})
