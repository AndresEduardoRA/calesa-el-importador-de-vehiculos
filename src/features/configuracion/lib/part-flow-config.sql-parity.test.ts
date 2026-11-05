import { describe, expect, it } from 'vitest'

import {
  partFlowConfigProbe,
  sqlCheckConstraint,
  sqlFunction,
  sqlPolicy,
  sqlTrigger,
  tablePoliciesWithoutLock,
  trashReaders,
} from '../../../../test/sql-parity/catalog'
import { FLOW_FIELDS, PART_FLOW_FIELDS, flowFieldLabel } from './flow-fields'

/**
 * B2a de `docs/repuestos-y-flujos.md` (§1.1, §4.3, §5.1, §5.4, §11.4): la base
 * del flujo de repuestos — cuatro tablas, once RPC de configuración, el
 * catálogo de campos (nació vacío; B3b lo llenó con las claves `item.*`) y la
 * clave `flows.parts.write`. Fija
 * contra el catálogo congelado lo que un refactor podría aflojar sin que nada
 * falle a la vista:
 *
 * - el catálogo de campos y su espejo TS (el cuerpo y el evaluador de cada clave
 *   los fija `repuestos/lib/part-item-state.sql-parity.test.ts`);
 * - cada RPC: candados de sesión, después la clave, `SECURITY DEFINER` con
 *   `search_path` fijo — y que la clave de repuestos no se mezcle con la de
 *   vehículos;
 * - las políticas: leer abierto, escribir con la clave, siempre
 *   `TO authenticated`, sin UPDATE en transiciones y sin ninguna escritura en
 *   las concesiones de rol (el desvío de A7a);
 * - el trigger de forma (SECURITY DEFINER: lee `storage.buckets`) y los CHECK;
 * - el guardián de claves protegidas, que ahora lleva dos;
 * - que ninguna función nueva sea lectora de la papelera.
 *
 * El comportamiento (los mismos SQLSTATE que las de vehículos, el guardián en
 * vivo) lo mide `flow-config-twins.sql-parity.test.ts` con las RPC reales. No
 * necesita la base levantada: lee `test/sql-parity/schema-snapshot.json`.
 */

const KEY = 'flows.parts.write'
const VEHICLE_KEY = 'logistics.state_config.write'

const PART_RPC = [
  'create_part_state',
  'update_part_state',
  'reorder_part_states',
  'delete_part_state',
  'add_part_state_transition',
  'remove_part_state_transition',
  'add_part_state_requirement',
  'set_part_state_requirement_blocking',
  'set_part_state_requirement_shape',
  'remove_part_state_requirement',
  'set_part_state_allowed_roles',
] as const

const VEHICLE_RPC = [
  'create_vehicle_state',
  'update_vehicle_state',
  'reorder_vehicle_states',
  'delete_vehicle_state',
  'add_vehicle_state_transition',
  'remove_vehicle_state_transition',
  'add_state_requirement',
  'set_state_requirement_blocking',
  'set_state_requirement_shape',
  'remove_state_requirement',
  'set_vehicle_state_allowed_roles',
] as const

describe('el catálogo de campos del flujo de repuestos (las claves item.* desde B3b, project.vehicle_arrived desde B5, project.client_paid desde B7)', () => {
  it('_part_state_requirement_fields() y PART_FLOW_FIELDS son la MISMA lista, par por par y en el mismo orden', () => {
    const { src } = sqlFunction('_part_state_requirement_fields')
    const pairs = [...src.matchAll(/'([a-z_.]+)'\s*,\s*'([^']*)'/g)].map(
      (m) => [m[1], m[2]],
    )
    expect(pairs).toEqual(PART_FLOW_FIELDS.map((f) => [f.fieldKey, f.label]))
    expect(PART_FLOW_FIELDS).toHaveLength(16)
    // …y por comportamiento: la función devuelve esas filas.
    expect(partFlowConfigProbe().partsOnly.catalogRows).toBe(
      PART_FLOW_FIELDS.length,
    )
  })

  it('es un catálogo fijo, sin tablas (no hace falta DEFINER) y sólo la llaman el trigger y la RPC de alta, que sí lo son', () => {
    const catalog = sqlFunction('_part_state_requirement_fields')
    expect(catalog.securityDefiner).toBe(false)
    expect(catalog.config).toContain('search_path=public')
    expect(sqlFunction('enforce_part_state_requirement_shape').src).toMatch(
      /_part_state_requirement_fields/,
    )
    expect(sqlFunction('add_part_state_requirement').src).toMatch(
      /_part_state_requirement_fields/,
    )
  })

  it('los dos vocabularios no se pisan: flowFieldLabel sirve a los dos flujos con un solo lookup', () => {
    const vehicle = new Set(FLOW_FIELDS.map((f) => f.fieldKey))
    for (const f of PART_FLOW_FIELDS) {
      expect(vehicle.has(f.fieldKey)).toBe(false)
    }
    expect(flowFieldLabel('transport.carrier')).toBe('Naviera')
    // Una clave que nadie tradujo cae al valor crudo.
    expect(flowFieldLabel('item.unknown')).toBe('item.unknown')
  })

  it('las dos RPC de requisito de dato rechazan una clave fuera del catálogo con 23514', () => {
    const add = sqlFunction('add_part_state_requirement').src
    expect(add).toMatch(
      /no existe en el catálogo de requisitos del flujo de repuestos/,
    )
    expect(add).toMatch(/errcode = '23514'/)
    const probe = partFlowConfigProbe()
    expect(probe.partsOnly.ownerInsertFieldRequirement.sqlstate).toBe('23514')
  })
})

describe.each(PART_RPC)('SQL: %s', (name) => {
  const fn = sqlFunction(name)

  it('pide los candados de sesión y después la clave de repuestos', () => {
    const permission = fn.src.indexOf('has_permission')
    expect(fn.src.indexOf('assert_authenticated')).toBeGreaterThanOrEqual(0)
    expect(fn.src.indexOf('assert_authenticated')).toBeLessThan(permission)
    expect(fn.src.indexOf('assert_not_blocked')).toBeLessThan(permission)
    expect(fn.src).toMatch(/has_permission\('flows\.parts\.write'\)/)
    expect(fn.src).toMatch(/errcode = '42501'/)
  })

  it('no mezcla la clave de vehículos', () => {
    expect(fn.src).not.toContain(VEHICLE_KEY)
  })

  it('es SECURITY DEFINER con search_path fijo', () => {
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toContain('search_path=public')
  })
})

describe.each(VEHICLE_RPC)('SQL: %s (gemela de vehículos)', (name) => {
  it('sigue pidiendo la clave de vehículos y no la de repuestos', () => {
    const { src } = sqlFunction(name)
    expect(src).toContain(VEHICLE_KEY)
    expect(src).not.toContain(KEY)
  })
})

describe('las concesiones de rol por fase', () => {
  const fn = sqlFunction('set_part_state_allowed_roles')

  it('exigen dominancia sobre cada rol que se agrega o se quita (§4.5)', () => {
    expect(
      fn.src.match(/rbac_role_is_dominated_by_me\(v_role\.id\)/g),
    ).toHaveLength(2)
    expect(fn.src).toMatch(/errcode = '42501'/)
  })

  it('no tienen el trigger de «sólo roles no-sistema» de vehículos: aceptan cualquier rol (§4.3)', () => {
    expect(fn.src).not.toMatch(/is_system/)
    const divergence = partFlowConfigProbe().divergences.systemRoleAsGrant
    expect(divergence?.vehicles.sqlstate).toBe('23514')
    expect(divergence?.parts.sqlstate).toBeNull()
  })

  it('part_state_allowed_roles sólo tiene una política, de lectura: ninguna puerta de escritura saltea la dominancia', () => {
    expect(tablePoliciesWithoutLock('part_state_allowed_roles')).toEqual([
      {
        name: 'part_state_allowed_roles: leer',
        command: 'SELECT',
        permissive: 'PERMISSIVE',
      },
    ])
  })

  it('rbac_delete_role cuenta también las concesiones de repuestos antes de borrar', () => {
    const { src } = sqlFunction('rbac_delete_role')
    expect(src).toMatch(/part_state_allowed_roles/)
    expect(src).toMatch(/puede mover repuestos en el flujo/)
    // Y conserva lo de A7: el bloque de vehículos sigue.
    expect(src).toMatch(/vehicle_state_allowed_roles/)
    expect(src).toMatch(/vehicle_state_transition_allowed_roles/)
  })
})

describe('las políticas del flujo de repuestos', () => {
  const READ_ONLY_OPEN = [
    'part_states: leer',
    'part_state_transitions: leer',
    'part_state_requirements: leer',
    'part_state_allowed_roles: leer',
  ]
  const WRITES = [
    'part_states: insertar',
    'part_states: editar',
    'part_states: eliminar',
    'part_state_transitions: insertar',
    'part_state_transitions: eliminar',
    'part_state_requirements: insertar',
    'part_state_requirements: editar',
    'part_state_requirements: eliminar',
  ]

  it.each(READ_ONLY_OPEN)('%s: SELECT para authenticated, abierta', (name) => {
    const policy = sqlPolicy(name)
    expect(policy.command).toBe('SELECT')
    expect(policy.roles).toEqual(['authenticated'])
    expect(policy.permissive).toBe('PERMISSIVE')
    expect(policy.using).toBe('true')
  })

  it.each(WRITES)(
    '%s: sólo con flows.parts.write, TO authenticated',
    (name) => {
      const policy = sqlPolicy(name)
      expect(policy.roles).toEqual(['authenticated'])
      const text = [policy.using, policy.withCheck].filter(Boolean).join(' ')
      expect(text).toContain(`has_permission('${KEY}'`)
      expect(text).not.toContain(VEHICLE_KEY)
    },
  )

  it('las transiciones de repuestos sólo se dan de alta y de baja: no hay política de UPDATE', () => {
    expect(tablePoliciesWithoutLock('part_state_transitions')).toEqual([
      {
        name: 'part_state_transitions: eliminar',
        command: 'DELETE',
        permissive: 'PERMISSIVE',
      },
      {
        name: 'part_state_transitions: insertar',
        command: 'INSERT',
        permissive: 'PERMISSIVE',
      },
      {
        name: 'part_state_transitions: leer',
        command: 'SELECT',
        permissive: 'PERMISSIVE',
      },
    ])
  })
})

describe('el trigger de forma de los requisitos de repuestos', () => {
  it('es BEFORE INSERT OR UPDATE sobre part_state_requirements y está habilitado', () => {
    const trigger = sqlTrigger('trg_part_state_requirements_shape_guard')
    expect(trigger.table).toBe('part_state_requirements')
    expect(trigger.timing).toBe('BEFORE')
    expect([...trigger.events].sort()).toEqual(['INSERT', 'UPDATE'])
    expect(trigger.execFunction).toBe('enforce_part_state_requirement_shape')
    expect(trigger.enabled).toBe(true)
  })

  it('es SECURITY DEFINER (lee storage.buckets, que authenticated no ve) y valida dato y formatos', () => {
    const fn = sqlFunction('enforce_part_state_requirement_shape')
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toContain('search_path=public')
    expect(fn.src).toMatch(/_part_state_requirement_fields/)
    expect(fn.src).toMatch(/allowed_mime_types/)
    expect(fn.src).toMatch(/vehicle-files/)
    expect(fn.src).toMatch(/raise exception/i)
    // Un bucket sin lista acepta cualquier formato: no compara contra '{}'
    // (lo que A5b arregló en el gemelo de vehículos, desde el día uno).
    expect(fn.src).toMatch(/v_bucket_mimes IS NOT NULL/)
  })

  it('por comportamiento: authenticated inserta un requisito de documento válido y el trigger rechaza dato y formato fuera de lugar', () => {
    const p = partFlowConfigProbe().partsOnly
    expect(p.ownerInsertDocumentRequirement.sqlstate).toBeNull()
    expect(p.ownerInsertFieldRequirement.sqlstate).toBe('23514')
    expect(p.ownerInsertBadMimeRequirement).toEqual({
      sqlstate: '23514',
      message:
        'Los formatos admitidos tienen que ser un subconjunto de los del bucket vehicle-files.',
    })
  })

  it('kind, document_type_id y field_key son mutuamente consistentes por CHECK, como en vehículos', () => {
    expect(
      sqlCheckConstraint('part_state_requirements_kind_check').definition,
    ).toMatch(/kind = ANY/)
    expect(
      sqlCheckConstraint('part_state_requirements_document_type_id_check')
        .definition,
    ).toMatch(/kind = 'document'::text\) = \(document_type_id IS NOT NULL/)
    expect(
      sqlCheckConstraint('part_state_requirements_field_key_check').definition,
    ).toMatch(/kind = 'field'::text\) = \(field_key IS NOT NULL/)
    expect(
      sqlCheckConstraint('part_state_requirements_min_files_check').definition,
    ).toMatch(/min_files >= 1/)
    expect(
      sqlCheckConstraint('part_state_requirements_max_files_check').definition,
    ).toMatch(/max_files IS NULL OR .*max_files >= .*min_files/)
    expect(
      sqlCheckConstraint('part_state_requirements_allowed_mime_types_check')
        .definition,
    ).toMatch(/cardinality\(allowed_mime_types\) > 0/)
    expect(
      sqlCheckConstraint('part_state_transitions_no_self_loop').definition,
    ).toMatch(/from_state_id <> to_state_id/)
  })
})

describe('el guardián de claves protegidas', () => {
  it.each(['rbac_guard_permission_admin_exists', 'rbac_set_role_permissions'])(
    '%s protege las claves de flujo: la de vehículos, la de repuestos y (desde C1) la de China',
    (name) => {
      const { src } = sqlFunction(name)
      expect(src).toMatch(
        /v_protected_keys\s+text\[\] := array\['logistics\.state_config\.write', 'flows\.parts\.write', 'flows\.china\.write'\];/,
      )
    },
  )

  it('el chequeo de claves va antes del retorno anticipado de la reparación (el bug que arregló 20260912120000)', () => {
    const { src } = sqlFunction('rbac_guard_permission_admin_exists')
    expect(src.indexOf('v_orphaned_keys')).toBeGreaterThanOrEqual(0)
    expect(src.indexOf('v_orphaned_keys')).toBeLessThan(
      src.indexOf("rbac.admin_before'"),
    )
  })

  it('por comportamiento: quitarle la clave al último rol que la tiene falla (por la RPC y por el trigger); a otro rol, no', () => {
    const { guard } = partFlowConfigProbe().partsOnly
    const orphan =
      'Esta operación dejaría a todos los roles sin: flows.parts.write (§9.1). Nadie podría volver a otorgar esas claves, porque la dominancia de §4.5 exige tenerlas para poder darlas.'
    expect(guard.removeFromAdmin.sqlstate).toBeNull()
    expect(guard.removeFromLastHolder).toEqual({
      sqlstate: '23514',
      message: orphan,
    })
    expect(guard.triggerOnLastHolder).toEqual({
      sqlstate: '23514',
      message: orphan,
    })
    expect(guard.holdersAfter).toEqual(['owner'])
  })
})

describe('las funciones nuevas no son lectoras de la papelera', () => {
  it('ninguna de las once RPC, ni el trigger, ni el catálogo, nombra una tabla de la papelera', () => {
    const readers = Object.keys(trashReaders())
    for (const name of [
      ...PART_RPC,
      'enforce_part_state_requirement_shape',
      '_part_state_requirement_fields',
    ]) {
      expect(readers).not.toContain(`public.${name}`)
    }
  })
})
