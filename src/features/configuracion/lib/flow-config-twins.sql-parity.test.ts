import { describe, expect, it } from 'vitest'

import {
  partFlowConfigProbe,
  sqlFunction,
} from '../../../../test/sql-parity/catalog'

/**
 * B2a de `docs/repuestos-y-flujos.md` (§1.1, §11.4): las RPC de configuración
 * de repuestos son GEMELAS de las de vehículos — «la misma firma y los mismos
 * códigos (`40001`, `23505`, `23514`, `42501`)». Esta red recorre cada par:
 *
 * - FIRMA: los mismos argumentos, en el mismo orden y con los mismos tipos
 *   (`pg_get_function_identity_arguments`), para que `FlujosScreen` pueda
 *   recibir las acciones de uno u otro flujo sin adaptar nada.
 * - COMPORTAMIENTO: cada caso se corre contra las dos RPC con el mismo actor y
 *   fixtures gemelos (`test/sql-parity/part-flow-config-probe.ts`, dentro de un
 *   `BEGIN … ROLLBACK`), y el SQLSTATE tiene que ser el mismo. Los casos que
 *   el pedido nombra —duplicado, conflicto de orden, sin permiso, fase en
 *   uso— están fijados por nombre abajo, además del recorrido general: si un
 *   caso desapareciera de la sonda, el recorrido pasaría en verde sin
 *   comprobarlo.
 * - DIVERGENCIAS: las que son a propósito están nombradas, con las dos salidas
 *   a la vista. Cualquier otra diferencia es un bug.
 *
 * Lo de vehículos no se toca: los casos de abajo se miden contra las RPC de
 * vehículos tal como están. No necesita la base levantada.
 */

const TWINS = [
  ['create_vehicle_state', 'create_part_state'],
  ['update_vehicle_state', 'update_part_state'],
  ['reorder_vehicle_states', 'reorder_part_states'],
  ['delete_vehicle_state', 'delete_part_state'],
  ['add_vehicle_state_transition', 'add_part_state_transition'],
  ['remove_vehicle_state_transition', 'remove_part_state_transition'],
  ['add_state_requirement', 'add_part_state_requirement'],
  ['set_state_requirement_blocking', 'set_part_state_requirement_blocking'],
  ['set_state_requirement_shape', 'set_part_state_requirement_shape'],
  ['remove_state_requirement', 'remove_part_state_requirement'],
  ['set_vehicle_state_allowed_roles', 'set_part_state_allowed_roles'],
] as const

describe.each(TWINS)('%s ↔ %s', (vehicles, parts) => {
  it('tienen exactamente la misma firma', () => {
    expect(sqlFunction(parts).args).toBe(sqlFunction(vehicles).args)
  })
})

describe('mismos códigos para los mismos casos (por comportamiento, con las RPC reales)', () => {
  const { twins } = partFlowConfigProbe()
  const keys = Object.keys(twins).sort()

  it('la sonda midió los once pares, con los casos de cada uno (no un recorrido vacío)', () => {
    expect(keys.length).toBeGreaterThanOrEqual(50)
    const groups = new Set(keys.map((k) => k.split('/')[0]))
    expect([...groups].sort()).toEqual(
      [
        'addRequirement',
        'addTransition',
        'allowedRoles',
        'createState',
        'deleteState',
        'removeRequirement',
        'removeTransition',
        'reorder',
        'setBlocking',
        'setShape',
        'updateState',
      ].sort(),
    )
  })

  it.each(keys)('%s: mismo SQLSTATE en vehículos y en repuestos', (key) => {
    const t = twins[key]
    expect(t).toBeDefined()
    expect(t?.parts.sqlstate).toBe(t?.vehicles.sqlstate)
  })

  it('duplicado → 23505 en las dos, en cada lugar donde una fase, transición o requisito puede repetirse', () => {
    for (const key of [
      'createState/duplicate',
      'updateState/duplicate',
      'addTransition/duplicate',
      'addRequirement/duplicate',
    ]) {
      expect(twins[key]?.vehicles.sqlstate, key).toBe('23505')
      expect(twins[key]?.parts.sqlstate, key).toBe('23505')
    }
  })

  it('conflicto de orden → 40001 en las dos, con la frase que la pantalla busca para ofrecer «Recargar»', () => {
    for (const key of ['updateState/stale', 'reorder/stale']) {
      expect(twins[key]?.vehicles.sqlstate, key).toBe('40001')
      expect(twins[key]?.parts.sqlstate, key).toBe('40001')
      // flujos-screen.tsx: /cambió en otra pestaña/i
      expect(twins[key]?.parts.message, key).toMatch(/cambió en otra pestaña/i)
    }
    // Y el que no es de concurrencia: ids repetidos al reordenar.
    expect(twins['reorder/duplicateIds']?.vehicles.sqlstate).toBe('23514')
    expect(twins['reorder/duplicateIds']?.parts.sqlstate).toBe('23514')
  })

  it('sin permiso → 42501 en las dos, para CADA RPC (un asesor, sin ninguna de las dos claves)', () => {
    const denied = keys.filter((k) => k.endsWith('/noPermission'))
    // Una por cada una de las once RPC.
    expect(denied).toHaveLength(TWINS.length)
    for (const key of denied) {
      expect(twins[key]?.vehicles.sqlstate, key).toBe('42501')
      expect(twins[key]?.parts.sqlstate, key).toBe('42501')
    }
    expect(twins['createState/noPermission']?.parts.message).toBe(
      'No tenés permiso para configurar el flujo de repuestos.',
    )
    expect(twins['addRequirement/noPermission']?.parts.message).toBe(
      'No tenés permiso para configurar los requisitos de una fase de repuestos.',
    )
  })

  it('conceder un rol que no dominás → 42501 en las dos, y el mensaje de repuestos nombra el rol, la fase y la clave que falta', () => {
    const t = twins['allowedRoles/notDominated']
    expect(t?.vehicles.sqlstate).toBe('42501')
    expect(t?.parts).toEqual({
      sqlstate: '42501',
      message:
        'No podés darle a «Sonda B2a no dominado» poder de avance en «Sonda B2a P A»: ese rol tiene permisos que vos no tenés (rbac.role.read).',
    })
  })

  it('fase en uso → 23514 en las dos: en vehículos, con un vehículo parado ahí; en repuestos (todavía sin ítems), con una transición de entrada', () => {
    const t = twins['deleteState/inUse']
    expect(t?.vehicles).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda B2a V en uso»: 1 vehículo(s) están en esta fase ahora mismo.',
    })
    expect(t?.parts.sqlstate).toBe('23514')
    expect(t?.parts.message).toMatch(/^No se puede borrar «Sonda B2a P en uso»/)
    // La fase inicial tampoco se borra, y dice por qué.
    expect(twins['deleteState/initial']?.parts).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda B2a P inicial»: es la fase inicial, todo repuesto nuevo entra por acá.',
    })
  })

  it('un requisito de dato no existe todavía en repuestos: la clave desconocida da 23514 en las dos', () => {
    expect(twins['addRequirement/unknownField']?.vehicles.sqlstate).toBe(
      '23514',
    )
    expect(twins['addRequirement/unknownField']?.parts.sqlstate).toBe('23514')
  })
})

describe('las divergencias deliberadas, con las dos salidas a la vista', () => {
  const { divergences } = partFlowConfigProbe()

  it('borrar una fase con transiciones o requisitos: vehículos cascadea; repuestos da un mensaje legible con los números', () => {
    const d = divergences.deleteWithTransitions
    expect(d?.vehicles).toEqual({ sqlstate: null, message: null })
    expect(d?.parts).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda B2a P A»: tiene 2 transición(es) y 1 requisito(s). Quitalos primero, o jubilá la fase en su lugar: deja de ofrecerse y no toca lo configurado.',
    })
  })

  it('un rol de sistema como concesión: vehículos lo rechaza por trigger; repuestos lo acepta (§4.3)', () => {
    expect(divergences.systemRoleAsGrant?.vehicles.sqlstate).toBe('23514')
    expect(divergences.systemRoleAsGrant?.parts.sqlstate).toBeNull()
  })

  it('allowed_roles en el patch de la fase: vehículos lo edita; repuestos no tiene esa columna (22023)', () => {
    expect(divergences.allowedRolesInPatch?.vehicles.sqlstate).toBeNull()
    expect(divergences.allowedRolesInPatch?.parts).toEqual({
      sqlstate: '22023',
      message: 'Campos no editables en la fase: allowed_roles.',
    })
  })

  it('un requisito de dato: vehículos acepta uno de su catálogo; el de repuestos nace vacío', () => {
    expect(divergences.fieldRequirement?.vehicles.sqlstate).toBeNull()
    expect(divergences.fieldRequirement?.parts).toEqual({
      sqlstate: '23514',
      message:
        'El campo "transport.carrier" no existe en el catálogo de requisitos del flujo de repuestos.',
    })
  })

  it('son exactamente éstas: una divergencia nueva tiene que decidirse acá', () => {
    expect(Object.keys(divergences).sort()).toEqual([
      'allowedRolesInPatch',
      'deleteWithTransitions',
      'fieldRequirement',
      'systemRoleAsGrant',
    ])
  })
})

describe('lo que sólo tiene repuestos', () => {
  const p = partFlowConfigProbe().partsOnly

  it('borrar una fase con SÓLO transiciones, o con SÓLO requisitos, nombra sólo lo que hay', () => {
    expect(p.deleteOnlyTransitions).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda B2a P con transición»: tiene 1 transición(es). Quitalos primero, o jubilá la fase en su lugar: deja de ofrecerse y no toca lo configurado.',
    })
    expect(p.deleteOnlyRequirements).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda B2a P con requisito»: tiene 1 requisito(s). Quitalos primero, o jubilá la fase en su lugar: deja de ofrecerse y no toca lo configurado.',
    })
  })

  it('un DELETE directo de esa fase lo frena la FK RESTRICT (23503): nada se lleva puesta la configuración', () => {
    expect(p.deleteStateRawFk.sqlstate).toBe('23503')
    expect(p.deleteStateRawFk.message).toMatch(
      /part_state_transitions_from_state_id_fkey/,
    )
    expect(p.ownerDeleteStateRaw.sqlstate).toBe('23503')
  })

  it('el nombre duplicado no distingue mayúsculas ni espacios, y avisa en castellano', () => {
    expect(p.duplicateIgnoresCaseAndSpaces).toEqual({
      sqlstate: '23505',
      message: 'Ya existe una fase de repuestos llamada «sonda b2a p a».',
    })
  })

  it('un tipo de documento que un requisito usa no se borra: B1 lo cuenta solo, sin tocar su función', () => {
    expect(p.deleteDocTypeInUse).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda B2a P doc»: está en uso (1 referencia(s)). Podés desactivarlo en su lugar: deja de ofrecerse y no toca lo que ya lo usa.',
    })
    expect(p.deleteDocTypeRawFk.sqlstate).toBe('23503')
  })

  it('borrar un rol concedido en una fase de repuestos da un mensaje claro, no el 23503 de la FK', () => {
    expect(p.deleteRoleRawFk.sqlstate).toBe('23503')
    expect(p.deleteRoleWithGrant).toEqual({
      sqlstate: 'P0001',
      message:
        'El rol "Sonda B2a borrable" puede mover repuestos en el flujo (Sonda B2a P A): quitale esas concesiones antes de borrarlo.',
    })
    expect(p.deleteRoleAfterRemovingGrant.sqlstate).toBeNull()
  })

  it('las escrituras directas por la API: sin la clave no entra nada; las concesiones y las transiciones no se tocan por fuera de la RPC', () => {
    expect(p.advisorInsertState).toEqual({
      sqlstate: '42501',
      message:
        'new row violates row-level security policy for table "part_states"',
    })
    expect(p.ownerInsertAllowedRoles).toEqual({
      sqlstate: '42501',
      message: 'permission denied for table part_state_allowed_roles',
    })
    expect(p.ownerUpdateTransition).toEqual({
      sqlstate: '42501',
      message: 'permission denied for table part_state_transitions',
    })
  })

  it('cada verbo audita con el target_table de repuestos, y el borrado deja los roles que se fueron por nombre', () => {
    expect(p.auditSequence).toEqual([
      ['state_created', 'part_states'],
      ['state_updated', 'part_states'],
      ['state_order_updated', 'part_states'],
      ['transition_created', 'part_state_transitions'],
      ['state_requirement_created', 'part_state_requirements'],
      ['state_requirement_updated', 'part_state_requirements'],
      ['state_requirement_updated', 'part_state_requirements'],
      ['state_updated', 'part_states'],
      ['state_requirement_deleted', 'part_state_requirements'],
      ['transition_deleted', 'part_state_transitions'],
      ['state_deleted', 'part_states'],
    ])
    expect(p.auditDeletedExtraRoles).toEqual(['Sonda B2a concedido'])
    // Repetir el mismo conjunto de roles no agrega ninguna fila.
    expect(p.idempotentNoAudit).toBe(true)
  })
})
