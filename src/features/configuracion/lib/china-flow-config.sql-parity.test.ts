import { describe, expect, it } from 'vitest'

import {
  chinaFlowConfigProbe,
  partFlowConfigProbe,
  sqlCheckConstraint,
  sqlFunction,
  sqlPolicy,
  sqlTrigger,
  tablePoliciesWithoutLock,
  trashReaders,
} from '../../../../test/sql-parity/catalog'
import {
  CHINA_FLOW_FIELDS,
  FLOW_FIELDS,
  PART_FLOW_FIELDS,
  flowFieldLabel,
} from './flow-fields'
import { PROTECTED_PERMISSION_KEYS } from './role-guards'

/**
 * C1 de `docs/flujos-por-origen.md` (§1.1, §3.2, §6.3, §6.6, §10.5): la base del flujo
 * China — cuatro tablas, once RPC de configuración gemelas de las de Repuestos y de USA, la
 * espera, el catálogo de campos (nació vacío; C2 lo llenó con las claves `unit.*`) y la clave `flows.china.write`. **Es la mitad
 * china de `flow-config-twins.sql-parity.test.ts`**: ese archivo cierra el par USA ↔ Repuestos
 * y éste lo extiende a **tríos** (§10.5) sin tocarlo: cada RPC de China tiene la misma firma
 * que sus dos gemelas, y el mismo SQLSTATE que la de Repuestos (que a su vez es el de USA).
 *
 * Fija contra el catálogo congelado lo que un refactor podría aflojar sin que nada falle a la
 * vista: los candados de cada RPC, la clave de China sin mezclarse con las otras dos, las
 * políticas, el trigger de forma, los CHECK, el guardián y que nada de esto lea la papelera. El
 * comportamiento lo mide la sonda `china-flow-config-probe.ts` con las RPC reales. No necesita
 * la base levantada: lee `test/sql-parity/schema-snapshot.json`.
 */

const KEY = 'flows.china.write'
const OTHER_KEYS = ['logistics.state_config.write', 'flows.parts.write']

const TRIOS = [
  ['create_vehicle_state', 'create_part_state', 'create_china_unit_state'],
  ['update_vehicle_state', 'update_part_state', 'update_china_unit_state'],
  [
    'reorder_vehicle_states',
    'reorder_part_states',
    'reorder_china_unit_states',
  ],
  ['delete_vehicle_state', 'delete_part_state', 'delete_china_unit_state'],
  [
    'add_vehicle_state_transition',
    'add_part_state_transition',
    'add_china_unit_state_transition',
  ],
  [
    'remove_vehicle_state_transition',
    'remove_part_state_transition',
    'remove_china_unit_state_transition',
  ],
  [
    'add_state_requirement',
    'add_part_state_requirement',
    'add_china_unit_state_requirement',
  ],
  [
    'set_state_requirement_blocking',
    'set_part_state_requirement_blocking',
    'set_china_unit_state_requirement_blocking',
  ],
  [
    'set_state_requirement_shape',
    'set_part_state_requirement_shape',
    'set_china_unit_state_requirement_shape',
  ],
  [
    'remove_state_requirement',
    'remove_part_state_requirement',
    'remove_china_unit_state_requirement',
  ],
  [
    'set_vehicle_state_allowed_roles',
    'set_part_state_allowed_roles',
    'set_china_unit_state_allowed_roles',
  ],
] as const

const CHINA_RPC = [...TRIOS.map(([, , c]) => c), 'add_china_unit_state_wait']

describe.each(TRIOS)('%s ↔ %s ↔ %s', (vehicles, parts, china) => {
  it('las tres tienen exactamente la misma firma', () => {
    expect(sqlFunction(china).args).toBe(sqlFunction(parts).args)
    expect(sqlFunction(china).args).toBe(sqlFunction(vehicles).args)
  })
})

describe('la espera: add_china_unit_state_wait ↔ add_part_state_wait ↔ add_vehicle_state_wait', () => {
  it('las tres tienen la misma firma, con la fase esperada llamada p_wait_state_id (la pantalla no adapta nada)', () => {
    const china = sqlFunction('add_china_unit_state_wait').args
    expect(china).toBe(sqlFunction('add_part_state_wait').args)
    expect(china).toBe(sqlFunction('add_vehicle_state_wait').args)
    expect(china).toMatch(/p_wait_state_id uuid/)
  })
})

describe('mismos códigos para los mismos casos (por comportamiento, con las RPC reales)', () => {
  const { twins } = chinaFlowConfigProbe()
  const keys = Object.keys(twins).sort()

  it('la sonda midió los casos de cada RPC (no un recorrido vacío)', () => {
    expect(keys.length).toBeGreaterThanOrEqual(50)
    const groups = new Set(keys.map((k) => k.split('/')[0]))
    expect([...groups].sort()).toEqual(
      [
        'addRequirement',
        'addTransition',
        'addWait',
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

  it.each(keys)('%s: mismo SQLSTATE en repuestos y en China', (key) => {
    const t = twins[key]
    expect(t).toBeDefined()
    expect(t?.china.sqlstate).toBe(t?.parts.sqlstate)
  })

  it('con la sonda de B2a el trío queda cerrado: lo que tienen en común las de repuestos con las de USA, lo tienen las de China', () => {
    // La sonda de B2a mide {vehículos, repuestos}; ésta {repuestos, China}. Para que la
    // transitividad valga, los casos de nombre igual tienen que ser los mismos.
    const b2a = Object.keys(partFlowConfigProbe().twins)
    const shared = b2a.filter((k) => keys.includes(k))
    expect(shared.length).toBeGreaterThanOrEqual(35)
    for (const key of shared) {
      const v = partFlowConfigProbe().twins[key]
      expect(twins[key]?.china.sqlstate, key).toBe(v?.vehicles.sqlstate)
    }
  })

  it('duplicado → 23505 en cada lugar donde una fase, transición, requisito o espera puede repetirse', () => {
    for (const key of [
      'createState/duplicate',
      'updateState/duplicate',
      'addTransition/duplicate',
      'addWait/duplicate',
    ]) {
      expect(twins[key]?.china.sqlstate, key).toBe('23505')
    }
  })

  it('conflicto de edición → PT409 (no 40001: PostgREST lo reintentaría 60 s), con la redacción de siempre', () => {
    for (const key of ['updateState/stale', 'reorder/stale']) {
      expect(twins[key]?.china.sqlstate, key).toBe('PT409')
      expect(twins[key]?.china.message, key).toMatch(/cambió en otra pestaña/i)
    }
  })

  it('sin permiso → 42501 para CADA RPC (un asesor, sin ninguna clave de flujo)', () => {
    const denied = keys.filter((k) => k.endsWith('/noPermission'))
    // Una por cada RPC: las once de configuración más la espera.
    expect(denied).toHaveLength(CHINA_RPC.length)
    for (const key of denied) {
      expect(twins[key]?.china.sqlstate, key).toBe('42501')
    }
    expect(twins['createState/noPermission']?.china.message).toBe(
      'No tenés permiso para configurar el flujo China.',
    )
    expect(twins['addRequirement/noPermission']?.china.message).toBe(
      'No tenés permiso para configurar los requisitos de una fase de China.',
    )
  })

  it('conceder un rol que no dominás → 42501, y el mensaje nombra el rol, la fase y la clave que falta', () => {
    expect(twins['allowedRoles/notDominated']?.china).toEqual({
      sqlstate: '42501',
      message:
        'No podés darle a «Sonda C1 no dominado» poder de avance en «Sonda C1 C A»: ese rol tiene permisos que vos no tenés (rbac.role.read).',
    })
  })

  it('un rol de sistema sí se puede conceder (como en repuestos, a diferencia de vehículos: §6.3)', () => {
    expect(twins['allowedRoles/systemRole']?.china.sqlstate).toBeNull()
  })

  it('borrar una fase con dos transiciones y un requisito → sale bien, también por un DELETE directo de la API', () => {
    for (const key of ['deleteState/withConfig', 'deleteState/rawWithConfig']) {
      expect(twins[key]?.china, key).toEqual({ sqlstate: null, message: null })
    }
  })

  it('la fase inicial no se borra, y dice por qué', () => {
    expect(twins['deleteState/initial']?.china).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda C1 C inicial»: es la fase inicial, toda unidad nueva entra por acá.',
    })
  })

  it('un patch con allowed_roles se rechaza como en repuestos: China no tiene la lista del enum (22023)', () => {
    expect(twins['updateState/allowedRolesInPatch']?.china).toEqual({
      sqlstate: '22023',
      message: 'Campos no editables en la fase: allowed_roles.',
    })
  })
})

describe('los documentos de China (C5) se comportan como los de Repuestos: ya no son una divergencia', () => {
  const { twins, divergences } = chinaFlowConfigProbe()

  it('un requisito de documento se crea, también con cantidad y formatos (donde C1 lo rechazaba con 22023)', () => {
    for (const key of [
      'addRequirement/document',
      'addRequirement/documentWithShape',
    ]) {
      expect(twins[key]?.parts, key).toEqual({ sqlstate: null, message: null })
      expect(twins[key]?.china, key).toEqual({ sqlstate: null, message: null })
    }
  })

  it('sin tipo pide el tipo (23502, como repuestos); con un tipo que no existe, 23503; repetido en la misma fase, 23505', () => {
    expect(twins['addRequirement/documentWithoutType']?.china).toEqual({
      sqlstate: '23502',
      message: 'Elegí qué documento pide este requisito.',
    })
    expect(twins['addRequirement/documentMissingType']?.china).toEqual({
      sqlstate: '23503',
      message:
        'El tipo de documento 00000000-0000-0000-0000-00000000ffff no existe.',
    })
    expect(twins['addRequirement/documentDuplicate']?.china).toEqual({
      sqlstate: '23505',
      message: '«Sonda C1 C doc» ya es requisito de «Sonda C1 C A».',
    })
  })

  it('el mínimo, el tope y los formatos se validan igual (23514), y los formatos tienen que ser del bucket', () => {
    expect(twins['addRequirement/documentMinZero']?.china).toEqual({
      sqlstate: '23514',
      message: 'El mínimo tiene que ser 1 o más.',
    })
    expect(twins['addRequirement/documentMaxBelowMin']?.china).toEqual({
      sqlstate: '23514',
      message: 'El máximo no puede ser menor que el mínimo.',
    })
    expect(twins['addRequirement/documentEmptyMimes']?.china.sqlstate).toBe(
      '23514',
    )
    for (const key of [
      'addRequirement/documentMimeOutsideBucket',
      'setShape/mimeOutsideBucket',
    ]) {
      expect(twins[key]?.china, key).toEqual({
        sqlstate: '23514',
        message:
          'Los formatos admitidos tienen que ser un subconjunto de los del bucket vehicle-files.',
      })
    }
  })

  it('cantidad y formatos de un requisito de documento se editan (donde C1 daba 22023), con las mismas validaciones; sin cambio real no pasa nada', () => {
    for (const key of ['setShape/ok', 'setShape/unchanged']) {
      expect(twins[key]?.china, key).toEqual({ sqlstate: null, message: null })
    }
    expect(twins['setShape/minZero']?.china.sqlstate).toBe('23514')
    expect(twins['setShape/maxBelowMin']?.china.sqlstate).toBe('23514')
    expect(twins['setShape/emptyMimes']?.china.sqlstate).toBe('23514')
  })

  it('cantidad y formatos de una ESPERA siguen siendo 22023: no pide un documento', () => {
    expect(twins['setShape/onWait']?.china).toEqual({
      sqlstate: '22023',
      message:
        'Este requisito no pide un documento: no tiene cantidad ni formato para editar.',
    })
  })

  it('el catálogo de datos es lo único que difiere (unit.*): una clave de repuestos válida (item.supplier) se rechaza con 23514', () => {
    expect(divergences.fieldRequirement?.parts.sqlstate).toBeNull()
    expect(divergences.fieldRequirement?.china).toEqual({
      sqlstate: '23514',
      message:
        'El campo "item.supplier" no existe en el catálogo de requisitos del flujo China.',
    })
  })

  it('las divergencias son exactamente ésa: una nueva tiene que decidirse acá', () => {
    expect(Object.keys(divergences).sort()).toEqual(['fieldRequirement'])
  })
})

describe('el catálogo de campos del flujo China (las claves unit.*, que C2 llenó)', () => {
  it('_china_unit_state_requirement_fields() y CHINA_FLOW_FIELDS son la MISMA lista, par por par y en el mismo orden', () => {
    const { src } = sqlFunction('_china_unit_state_requirement_fields')
    const pairs = [...src.matchAll(/'([a-z_.]+)'\s*,\s*'([^']*)'/g)].map(
      (m) => [m[1], m[2]],
    )
    expect(pairs).toEqual(CHINA_FLOW_FIELDS.map((f) => [f.fieldKey, f.label]))
    expect(CHINA_FLOW_FIELDS).toHaveLength(8)
    // …y por comportamiento: la función devuelve esas filas.
    expect(chinaFlowConfigProbe().chinaOnly.catalogRows).toBe(
      CHINA_FLOW_FIELDS.length,
    )
  })

  it('es un catálogo fijo, sin tablas (no hace falta DEFINER) y sin EXECUTE para authenticated: sólo lo llaman el trigger y la RPC de alta, que sí lo son', () => {
    const catalog = sqlFunction('_china_unit_state_requirement_fields')
    expect(catalog.securityDefiner).toBe(false)
    expect(catalog.config).toContain('search_path=public')
    expect(
      sqlFunction('enforce_china_unit_state_requirement_shape').src,
    ).toMatch(/_china_unit_state_requirement_fields/)
    expect(sqlFunction('add_china_unit_state_requirement').src).toMatch(
      /_china_unit_state_requirement_fields/,
    )
  })

  it('los tres vocabularios no se pisan: `unit.*` es sólo de China y flowFieldLabel sirve a los tres flujos con un solo lookup', () => {
    for (const f of CHINA_FLOW_FIELDS) {
      expect(f.fieldKey.startsWith('unit.')).toBe(true)
    }
    const others = new Set(
      [...FLOW_FIELDS, ...PART_FLOW_FIELDS].map((f) => f.fieldKey),
    )
    for (const f of CHINA_FLOW_FIELDS) {
      expect(others.has(f.fieldKey)).toBe(false)
    }
    for (const f of [...FLOW_FIELDS, ...PART_FLOW_FIELDS]) {
      expect(f.fieldKey.startsWith('unit.')).toBe(false)
    }
    expect(flowFieldLabel('unit.carrier')).toBe('Naviera')
    expect(flowFieldLabel('unit.unknown')).toBe('unit.unknown')
  })
})

describe.each(CHINA_RPC)('SQL: %s', (name) => {
  const fn = sqlFunction(name)

  it('pide los candados de sesión y después la clave de China', () => {
    const permission = fn.src.indexOf('has_permission')
    expect(fn.src.indexOf('assert_authenticated')).toBeGreaterThanOrEqual(0)
    expect(fn.src.indexOf('assert_authenticated')).toBeLessThan(permission)
    expect(fn.src.indexOf('assert_not_blocked')).toBeLessThan(permission)
    expect(fn.src).toMatch(/has_permission\('flows\.china\.write'\)/)
    expect(fn.src).toMatch(/errcode = '42501'/)
  })

  it('no mezcla las claves de USA ni de repuestos', () => {
    for (const other of OTHER_KEYS) {
      expect(fn.src).not.toContain(other)
    }
  })

  it('es SECURITY DEFINER con search_path fijo', () => {
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toContain('search_path=public')
  })
})

describe('las dos gemelas anteriores no se enteran de China', () => {
  it.each(TRIOS.flatMap(([v, p]) => [v, p]))(
    '%s sigue sin nombrar la clave de China',
    (name) => {
      expect(sqlFunction(name).src).not.toContain(KEY)
    },
  )
})

describe('las concesiones de rol por fase', () => {
  const fn = sqlFunction('set_china_unit_state_allowed_roles')

  it('exigen dominancia sobre cada rol que se agrega o se quita (§4.5)', () => {
    expect(
      fn.src.match(/rbac_role_is_dominated_by_me\(v_role\.id\)/g),
    ).toHaveLength(2)
  })

  it('aceptan cualquier rol, también los de sistema: no hay enum que los cubra', () => {
    expect(fn.src).not.toMatch(/is_system/)
  })

  it('china_unit_state_allowed_roles sólo tiene una política, de lectura: ninguna puerta de escritura saltea la dominancia', () => {
    expect(tablePoliciesWithoutLock('china_unit_state_allowed_roles')).toEqual([
      {
        name: 'china_unit_state_allowed_roles: leer',
        command: 'SELECT',
        permissive: 'PERMISSIVE',
      },
    ])
  })

  it('rbac_delete_role cuenta también las concesiones de China antes de borrar, y conserva las de USA y de repuestos', () => {
    const { src } = sqlFunction('rbac_delete_role')
    expect(src).toMatch(/china_unit_state_allowed_roles/)
    expect(src).toMatch(/puede mover unidades China en el flujo/)
    expect(src).toMatch(/part_state_allowed_roles/)
    expect(src).toMatch(/vehicle_state_allowed_roles/)
    expect(src).toMatch(/vehicle_state_transition_allowed_roles/)
  })

  it('por comportamiento: borrar un rol concedido en una fase de China da un mensaje claro, no el 23503 de la FK', () => {
    const p = chinaFlowConfigProbe().chinaOnly
    expect(p.deleteRoleRawFk.sqlstate).toBe('23503')
    expect(p.deleteRoleWithGrant).toEqual({
      sqlstate: 'P0001',
      message:
        'El rol "Sonda C1 borrable" puede mover unidades China en el flujo (Sonda C1 C A): quitale esas concesiones antes de borrarlo.',
    })
    expect(p.deleteRoleAfterRemovingGrant.sqlstate).toBeNull()
  })
})

describe('las políticas del flujo China', () => {
  const READ_ONLY_OPEN = [
    'china_unit_states: leer',
    'china_unit_state_transitions: leer',
    'china_unit_state_requirements: leer',
    'china_unit_state_allowed_roles: leer',
  ]
  const WRITES = [
    'china_unit_states: insertar',
    'china_unit_states: editar',
    'china_unit_states: eliminar',
    'china_unit_state_transitions: insertar',
    'china_unit_state_transitions: eliminar',
    'china_unit_state_requirements: insertar',
    'china_unit_state_requirements: editar',
    'china_unit_state_requirements: eliminar',
  ]

  it.each(READ_ONLY_OPEN)('%s: SELECT para authenticated, abierta', (name) => {
    const policy = sqlPolicy(name)
    expect(policy.command).toBe('SELECT')
    expect(policy.roles).toEqual(['authenticated'])
    expect(policy.permissive).toBe('PERMISSIVE')
    expect(policy.using).toBe('true')
  })

  it.each(WRITES)(
    '%s: sólo con flows.china.write, TO authenticated',
    (name) => {
      const policy = sqlPolicy(name)
      expect(policy.roles).toEqual(['authenticated'])
      const text = [policy.using, policy.withCheck].filter(Boolean).join(' ')
      expect(text).toContain(`has_permission('${KEY}'`)
      for (const other of OTHER_KEYS) {
        expect(text).not.toContain(other)
      }
    },
  )

  it('las transiciones de China sólo se dan de alta y de baja: no hay política de UPDATE', () => {
    expect(tablePoliciesWithoutLock('china_unit_state_transitions')).toEqual([
      {
        name: 'china_unit_state_transitions: eliminar',
        command: 'DELETE',
        permissive: 'PERMISSIVE',
      },
      {
        name: 'china_unit_state_transitions: insertar',
        command: 'INSERT',
        permissive: 'PERMISSIVE',
      },
      {
        name: 'china_unit_state_transitions: leer',
        command: 'SELECT',
        permissive: 'PERMISSIVE',
      },
    ])
  })

  it('por comportamiento: sin la clave no entra nada por la API, y las concesiones y las transiciones no se tocan por fuera de la RPC', () => {
    const p = chinaFlowConfigProbe().chinaOnly
    expect(p.advisorInsertState).toEqual({
      sqlstate: '42501',
      message:
        'new row violates row-level security policy for table "china_unit_states"',
    })
    expect(p.ownerInsertAllowedRoles).toEqual({
      sqlstate: '42501',
      message: 'permission denied for table china_unit_state_allowed_roles',
    })
    expect(p.ownerUpdateTransition).toEqual({
      sqlstate: '42501',
      message: 'permission denied for table china_unit_state_transitions',
    })
  })
})

describe('el trigger de forma y los CHECK de los requisitos de China', () => {
  it('es BEFORE INSERT OR UPDATE sobre china_unit_state_requirements y está habilitado', () => {
    const trigger = sqlTrigger('trg_china_unit_state_requirements_shape_guard')
    expect(trigger.table).toBe('china_unit_state_requirements')
    expect(trigger.timing).toBe('BEFORE')
    expect([...trigger.events].sort()).toEqual(['INSERT', 'UPDATE'])
    expect(trigger.execFunction).toBe(
      'enforce_china_unit_state_requirement_shape',
    )
    expect(trigger.enabled).toBe(true)
  })

  it('es SECURITY DEFINER y valida el dato contra el catálogo', () => {
    const fn = sqlFunction('enforce_china_unit_state_requirement_shape')
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toContain('search_path=public')
    expect(fn.src).toMatch(/_china_unit_state_requirement_fields/)
    expect(fn.src).toMatch(/errcode = '23514'/i)
  })

  it('el tipo es de documento, de dato o de espera (el documento llegó con C5) y cada uno va con su columna', () => {
    expect(
      sqlCheckConstraint('china_unit_state_requirements_kind_check').definition,
    ).toMatch(
      /kind = ANY \(ARRAY\['field'::text, 'wait'::text, 'document'::text\]\)/,
    )
    expect(
      sqlCheckConstraint('china_unit_state_requirements_document_type_id_check')
        .definition,
    ).toMatch(/kind = 'document'::text\) = \(document_type_id IS NOT NULL/)
    expect(
      sqlCheckConstraint('china_unit_state_requirements_min_files_check')
        .definition,
    ).toMatch(/min_files >= 1/)
    expect(
      sqlCheckConstraint('china_unit_state_requirements_max_files_check')
        .definition,
    ).toMatch(/max_files IS NULL OR max_files >= min_files/)
    expect(
      sqlCheckConstraint(
        'china_unit_state_requirements_allowed_mime_types_check',
      ).definition,
    ).toMatch(/cardinality\(allowed_mime_types\) > 0/)
    expect(
      sqlCheckConstraint('china_unit_state_requirements_field_key_check')
        .definition,
    ).toMatch(/kind = 'field'::text\) = \(field_key IS NOT NULL/)
    expect(
      sqlCheckConstraint('china_unit_state_requirements_wait_check').definition,
    ).toMatch(/kind = 'wait'::text\) = \(wait_part_state_id IS NOT NULL/)
    expect(
      sqlCheckConstraint('china_unit_state_transitions_no_self_loop')
        .definition,
    ).toMatch(/from_state_id <> to_state_id/)
  })

  it('por comportamiento: un documento sin tipo, un dato fuera de catálogo, una espera sin fase y una espera con cantidad se rechazan por la API, cada uno por lo suyo; uno con tipo entra', () => {
    const p = chinaFlowConfigProbe().chinaOnly
    expect(p.ownerInsertDocumentRequirement.sqlstate).toBe('23514')
    expect(p.ownerInsertDocumentRequirement.message).toMatch(
      /document_type_id_check/,
    )
    expect(p.ownerInsertDocumentWithType).toEqual({
      sqlstate: null,
      message: null,
    })
    expect(p.ownerInsertDocumentBadMime).toEqual({
      sqlstate: '23514',
      message:
        'Los formatos admitidos tienen que ser un subconjunto de los del bucket vehicle-files.',
    })
    expect(p.ownerInsertWaitWithShape).toEqual({
      sqlstate: '23514',
      message:
        'Una espera no tiene cantidad ni formato: sólo nombra la fase del otro flujo que hay que esperar.',
    })
    expect(p.ownerInsertFieldRequirement).toEqual({
      sqlstate: '23514',
      message:
        'El campo "item.supplier" no existe en el catálogo de requisitos del flujo China.',
    })
    expect(p.ownerInsertWaitWithoutTarget.sqlstate).toBe('23514')
    expect(p.ownerInsertWaitWithoutTarget.message).toMatch(/wait_check/)
  })
})

describe('un requisito de documento se audita con su tipo por nombre (C5)', () => {
  it('alta, edición de cantidad y formatos, cambio de bloqueo y baja: cada fila con un nombre legible, nunca un «?»', () => {
    expect(chinaFlowConfigProbe().chinaOnly.documentAudit).toEqual([
      ['state_requirement_created', 'Sonda C1 C doc 2 → Sonda C1 C B'],
      ['state_requirement_updated', 'Sonda C1 C doc 2 → Sonda C1 C B'],
      ['state_requirement_updated', 'Sonda C1 C doc 2 → Sonda C1 C B'],
      ['state_requirement_deleted', 'Sonda C1 C doc 2 → Sonda C1 C B'],
    ])
  })
})

describe('la espera de China nombra una fase de Repuestos (§3.2)', () => {
  it('se audita como state_requirement_created, con target_table de China y un nombre legible', () => {
    expect(chinaFlowConfigProbe().chinaOnly.waitAudit).toEqual({
      action: 'state_requirement_created',
      targetTable: 'china_unit_state_requirements',
      name: 'Espera a «Sonda C1 P B» de Repuestos → Sonda C1 C auditada',
    })
  })

  it('borrar la fase de Repuestos que una fase de China espera: mensaje legible; por la FK, 23503; sin la espera, sale', () => {
    const p = chinaFlowConfigProbe().chinaOnly
    expect(p.deletePartStateWaitedByChina).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda C1 P C»: la fase «Sonda C1 C A» del flujo China espera a ésta. Quitá esa espera o jubilá esta fase.',
    })
    expect(p.deletePartStateWaitedByChinaRawFk.sqlstate).toBe('23503')
    expect(p.deletePartStateAfterRemovingWait.sqlstate).toBeNull()
  })
})

describe('la cascada al borrar una fase y la auditoría de cada verbo', () => {
  const { cascade, chinaOnly } = chinaFlowConfigProbe()

  it('China cascadea exactamente lo mismo que Repuestos: la fase con sus dos transiciones, su requisito y su rol concedido, y los deja contados por nombre', () => {
    expect(cascade.china).toEqual({
      deleteOutcome: { sqlstate: null, message: null },
      stateLeft: 0,
      transitionsLeft: 0,
      requirementsLeft: 0,
      grantsLeft: 0,
      auditTransitionsRemoved: 2,
      auditRequirementsRemoved: 1,
      auditExtraRoles: ['Sonda C1 concedido'],
    })
    expect(cascade.china).toEqual(cascade.parts)
  })

  it('borrar con SÓLO transiciones, o con SÓLO requisitos, también sale bien', () => {
    expect(chinaOnly.deleteOnlyTransitions).toEqual({
      sqlstate: null,
      message: null,
    })
    expect(chinaOnly.deleteOnlyRequirements).toEqual({
      sqlstate: null,
      message: null,
    })
  })

  it('el nombre duplicado no distingue mayúsculas ni espacios, y avisa en castellano', () => {
    expect(chinaOnly.duplicateIgnoresCaseAndSpaces).toEqual({
      sqlstate: '23505',
      message: 'Ya existe una fase de China llamada «sonda c1 c a».',
    })
  })

  it('cada verbo audita con el target_table de China, y repetir el mismo conjunto de roles no agrega fila', () => {
    expect(chinaOnly.auditSequence).toEqual([
      ['state_created', 'china_unit_states'],
      ['state_updated', 'china_unit_states'],
      ['state_order_updated', 'china_unit_states'],
      ['transition_created', 'china_unit_state_transitions'],
      ['state_requirement_created', 'china_unit_state_requirements'],
      ['state_requirement_updated', 'china_unit_state_requirements'],
      ['state_updated', 'china_unit_states'],
      ['state_requirement_deleted', 'china_unit_state_requirements'],
      ['transition_deleted', 'china_unit_state_transitions'],
      ['state_deleted', 'china_unit_states'],
    ])
    expect(chinaOnly.auditDeletedExtraRoles).toEqual(['Sonda C1 concedido'])
    expect(chinaOnly.idempotentNoAudit).toBe(true)
  })
})

describe('la clave flows.china.write y el guardián de claves protegidas', () => {
  it.each(['rbac_guard_permission_admin_exists', 'rbac_set_role_permissions'])(
    '%s protege las TRES claves de flujo: USA, repuestos y China',
    (name) => {
      const { src } = sqlFunction(name)
      expect(src).toMatch(
        /v_protected_keys\s+text\[\] := array\['logistics\.state_config\.write', 'flows\.parts\.write', 'flows\.china\.write'\];/,
      )
    },
  )

  it('la constante de TypeScript lista las tres (role-guards.sql-parity.test.ts la ata al catálogo)', () => {
    expect([...PROTECTED_PERMISSION_KEYS].sort()).toEqual(
      [
        'flows.china.write',
        'flows.parts.write',
        'logistics.state_config.write',
      ].sort(),
    )
  })

  it('por comportamiento: nace en dueño y admin, y no en el asesor (decisión #5, §14)', () => {
    expect(chinaFlowConfigProbe().chinaOnly.guard.holdersAtStart).toEqual([
      'admin',
      'owner',
    ])
  })

  it('por comportamiento: quitarle la clave al último rol que la tiene falla (por la RPC y por el trigger); a otro rol, no', () => {
    const { guard } = chinaFlowConfigProbe().chinaOnly
    const orphan =
      'Esta operación dejaría a todos los roles sin: flows.china.write (§9.1). Nadie podría volver a otorgar esas claves, porque la dominancia de §4.5 exige tenerlas para poder darlas.'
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
  it('ninguna RPC, ni el trigger, ni el catálogo nombra una tabla de la papelera', () => {
    const readers = Object.keys(trashReaders())
    for (const name of [
      ...CHINA_RPC,
      'enforce_china_unit_state_requirement_shape',
      '_china_unit_state_requirement_fields',
    ]) {
      expect(readers).not.toContain(`public.${name}`)
    }
  })
})
