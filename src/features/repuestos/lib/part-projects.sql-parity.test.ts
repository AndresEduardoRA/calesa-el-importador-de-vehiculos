import { describe, expect, it } from 'vitest'

import {
  columnUpdateGrants,
  partProjectsProbe,
  sqlFunction,
  sqlPolicy,
  sqlTrigger,
  tablePoliciesWithoutLock,
  trashForeignKeys,
} from '../../../../test/sql-parity/catalog'
import { TRASH_FOREIGN_KEYS } from '../../../../test/sql-parity/manifest'

/**
 * B3a de `docs/repuestos-y-flujos.md` (§3.4, §5.1, §6.1–§6.3, §6.7, §7, §12):
 * proyectos, ítems, historial y notas de repuestos. Cada caso del pedido sale
 * de la sonda de comportamiento (`test/sql-parity/part-projects-probe.ts`:
 * actores reales, RPC reales, dentro de un `BEGIN … ROLLBACK`); lo que una
 * sonda no puede probar —el texto de una política, la lista de columnas
 * escribibles, que una RPC pida la clave— se fija contra el catálogo.
 *
 * No necesita una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

const probe = partProjectsProbe()

const DENIED = (message: string) => ({
  sqlstate: '42501',
  message,
  rows: null,
})
const RLS = (table: string) =>
  DENIED(`new row violates row-level security policy for table "${table}"`)
const NO_GRANT = (table: string) =>
  DENIED(`permission denied for table ${table}`)
const OK = (rows: number) => ({ sqlstate: null, message: null, rows })
const NO_ROWS = OK(0)

describe('sin parts.project.read no se lee ninguna fila de ninguna de las cuatro tablas', () => {
  it('un asesor sin la clave ve 0 proyectos, 0 repuestos, 0 historial y 0 notas', () => {
    expect(probe.read.advisorNoKey).toEqual({
      projects: 0,
      items: 0,
      history: 0,
      notes: 0,
    })
  })

  it('control positivo: con la clave (owner, o un rol aditivo que sólo la tiene) se ve todo lo sembrado', () => {
    const seeded = { projects: 4, items: 1, history: 2, notes: 1 }
    expect(probe.read.owner).toEqual(seeded)
    expect(probe.read.advisorRead).toEqual(seeded)
  })

  it.each([
    'part_projects',
    'part_items',
    'part_item_state_history',
    'part_item_notes',
  ])(
    '%s: la política de lectura es TO authenticated y pide parts.project.read',
    (table) => {
      const p = sqlPolicy(`${table}: leer`)
      expect(p.command).toBe('SELECT')
      expect(p.roles).toEqual(['authenticated'])
      expect(p.permissive).toBe('PERMISSIVE')
      expect(p.using).toMatch(/has_permission\('parts\.project\.read'/)
      expect(p.using).not.toMatch(/parts\.project\.write/)
    },
  )

  it('ninguna política de lectura mira a vehicles: un vehículo en la papelera no esconde su proyecto (§7)', () => {
    for (const table of [
      'part_projects',
      'part_items',
      'part_item_state_history',
      'part_item_notes',
    ]) {
      expect(sqlPolicy(`${table}: leer`).using).not.toMatch(
        /vehicles|deleted_at/,
      )
    }
  })
})

describe('con read pero sin write no se crea ni se edita', () => {
  const ro = probe.writes.readOnly

  it('el alta de proyecto, de repuesto y de nota choca con la RLS (42501)', () => {
    expect(ro.insertProject).toEqual(RLS('part_projects'))
    expect(ro.insertItem).toEqual(RLS('part_items'))
    expect(ro.insertNote).toEqual(RLS('part_item_notes'))
  })

  it('la edición no toca ninguna fila (la RLS la deja en 0, sin error)', () => {
    expect(ro.updateProject).toEqual(NO_ROWS)
    expect(ro.updateItem).toEqual(NO_ROWS)
    expect(ro.updateNote).toEqual(NO_ROWS)
  })

  it('borrar un proyecto por la RPC también pide parts.project.write', () => {
    expect(ro.deleteProjectRpc).toEqual(
      DENIED('No tenés permiso para editar proyectos de repuestos.'),
    )
  })

  it('control positivo: con parts.project.write se crea y se edita', () => {
    expect(probe.writes.withWrite).toEqual({
      insertProject: OK(1),
      updateProject: OK(1),
      insertItem: OK(1),
      updateItemPrice: OK(1),
      insertNote: OK(1),
      softDeleteNote: OK(1),
    })
  })

  it.each([
    ['part_projects', 'insertar', 'INSERT'],
    ['part_projects', 'editar', 'UPDATE'],
    ['part_items', 'editar', 'UPDATE'],
    ['part_item_notes', 'insertar', 'INSERT'],
    ['part_item_notes', 'editar', 'UPDATE'],
  ])(
    '%s: %s es TO authenticated y pide parts.project.write',
    (table, verb, cmd) => {
      const p = sqlPolicy(`${table}: ${verb}`)
      expect(p.command).toBe(cmd)
      expect(p.roles).toEqual(['authenticated'])
      const text = `${p.using ?? ''} ${p.withCheck ?? ''}`
      expect(text).toMatch(/has_permission\('parts\.project\.write'/)
      expect(text).not.toMatch(/parts\.project\.read/)
    },
  )
})

describe('sin DELETE directo: ni política, ni GRANT, ni siquiera para el owner', () => {
  it('ninguna de las cuatro tablas tiene una política que escriba más de lo previsto', () => {
    const shape = (t: string) =>
      tablePoliciesWithoutLock(t).map((p) => `${p.command} ${p.permissive}`)
    expect(shape('part_projects').sort()).toEqual([
      'INSERT PERMISSIVE',
      'SELECT PERMISSIVE',
      'UPDATE PERMISSIVE',
    ])
    expect(shape('part_items').sort()).toEqual([
      'INSERT PERMISSIVE',
      'SELECT PERMISSIVE',
      'UPDATE PERMISSIVE',
    ])
    expect(shape('part_item_notes').sort()).toEqual([
      'INSERT PERMISSIVE',
      'SELECT PERMISSIVE',
      'UPDATE PERMISSIVE',
    ])
  })

  it('el historial no tiene NINGUNA política de escritura: sólo lo escribe la RPC de cambio de fase (B3b)', () => {
    expect(tablePoliciesWithoutLock('part_item_state_history')).toEqual([
      {
        name: 'part_item_state_history: leer',
        command: 'SELECT',
        permissive: 'PERMISSIVE',
      },
    ])
  })

  it('borrar directo (proyecto, repuesto, nota, historial) da 42501 por falta de GRANT', () => {
    expect(probe.writes.directDelete).toEqual({
      project: NO_GRANT('part_projects'),
      item: NO_GRANT('part_items'),
      note: NO_GRANT('part_item_notes'),
      history: NO_GRANT('part_item_state_history'),
    })
  })
})

describe('parts.item.advance no es decorativa: nadie mueve un repuesto de fase por la API', () => {
  const w = probe.stateGuards.withWrite

  it('current_state_id, project_id y created_by no se actualizan directo (sin GRANT UPDATE de esas columnas)', () => {
    expect(w.updateCurrentState).toEqual(NO_GRANT('part_items'))
    expect(w.updateProjectId).toEqual(NO_GRANT('part_items'))
    expect(w.updateCreatedBy).toEqual(NO_GRANT('part_items'))
    expect(probe.stateGuards.owner.updateCurrentState).toEqual(
      NO_GRANT('part_items'),
    )
  })

  it('el GRANT UPDATE por columna deja fuera esas columnas, y sólo ésas más id y created_at', () => {
    const granted = columnUpdateGrants('part_items')
    for (const column of [
      'current_state_id',
      'project_id',
      'created_by',
      'created_at',
      'id',
    ]) {
      expect(granted).not.toContain(column)
    }
    // Toda columna de la tabla es escribible salvo esas cinco (y updated_at, que
    // pone el trigger, y desde B8 las dos del stock, que escriben sólo las RPC): una columna nueva sin GRANT queda fuera a propósito y
    // este test la nombra.
    const notGranted = probe.itemColumns.filter((c) => !granted.includes(c))
    expect(notGranted.sort()).toEqual(
      [
        'created_at',
        'created_by',
        'current_state_id',
        'id',
        'project_id',
        // B8: el stock sólo lo escriben mark_part_item_surplus y move_part_item_to_project.
        'surplus_at',
        'surplus_note',
        'updated_at',
      ].sort(),
    )
  })

  it('el alta sólo entra a una fase inicial y activa (§6.8): ni intermedia ni inicial retirada', () => {
    expect(w.insertInInitial).toEqual(OK(1))
    expect(w.insertInIntermediate).toEqual(RLS('part_items'))
    expect(w.insertInRetiredInitial).toEqual(RLS('part_items'))
    const insert = sqlPolicy('part_items: insertar')
    expect(insert.withCheck).toMatch(/has_permission\('parts\.project\.write'/)
    expect(insert.withCheck).toMatch(/is_initial/)
    expect(insert.withCheck).toMatch(/is_active/)
  })

  it('el historial no se escribe ni se edita por la API, ni con la clave de escribir ni siendo owner', () => {
    expect(w.insertHistory).toEqual(NO_GRANT('part_item_state_history'))
    expect(probe.stateGuards.owner.insertHistory).toEqual(
      NO_GRANT('part_item_state_history'),
    )
    expect(probe.stateGuards.owner.updateHistory).toEqual(
      NO_GRANT('part_item_state_history'),
    )
  })

  it('las claves entran a owner y admin, nunca al rol asesor; la de avanzar tiene su punto de enforcement real desde B3b', () => {
    expect(probe.holders).toEqual({
      'parts.item.advance': ['admin', 'owner'],
      'parts.project.read': ['admin', 'owner'],
      'parts.project.write': ['admin', 'owner'],
    })
    expect(probe.advisorSystemRoleParts).toBe(0)
    const keys = Object.fromEntries(probe.keys.map((k) => [k.key, k]))
    expect(keys['parts.project.write']).toMatchObject({ module: 'parts' })
    expect(keys['parts.project.write']?.enforcedAt).toMatch(
      /rls:part_projects\(insert,update\).*rls:part_items\(insert,update\).*rls:part_item_notes\(insert,update\).*fn:delete_part_project/,
    )
    expect(keys['parts.item.advance']).toMatchObject({ module: 'parts' })
    // B3a la dejó «pendiente: … llega con B3b»; B3b creó las RPC y la reemplazó
    // (part-item-state.sql-parity.test.ts fija el texto exacto).
    expect(keys['parts.item.advance']?.enforcedAt).not.toMatch(/pendiente/)
    expect(keys['parts.item.advance']?.enforcedAt).toMatch(
      /fn:change_part_item_state.*fn:change_part_items_state/,
    )
    expect(keys['parts.project.read']?.enforcedAt).toMatch(
      /rls:part_projects\(select\).*rls:part_items\(select\).*rls:part_item_state_history\(select\).*rls:part_item_notes\(select\).*fn:parts_contact_options.*fn:parts_contact_names/,
    )
  })
})

describe('un segundo proyecto para el mismo vehículo da un mensaje legible', () => {
  const LEGIBLE =
    'Ese vehículo ya tiene un proyecto de repuestos. Cada vehículo tiene uno solo: abrí el que existe en vez de crear otro.'

  it('al crearlo, al editarlo y aunque quien escribe no pueda leer el otro proyecto: 23505 con el mismo mensaje', () => {
    for (const outcome of [
      probe.vehicleUnique.insertDuplicate,
      probe.vehicleUnique.updateToDuplicate,
      probe.vehicleUnique.writeOnlyInsertDuplicate,
    ]) {
      expect(outcome).toEqual({
        sqlstate: '23505',
        message: LEGIBLE,
        rows: null,
      })
    }
  })

  it('el mensaje no dice cuál es el otro proyecto: no filtra nada', () => {
    expect(LEGIBLE).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/)
  })

  it('respaldo: sin el trigger habla el índice único parcial (dos altas simultáneas)', () => {
    expect(probe.vehicleUnique.indexBackstop).toEqual({
      sqlstate: '23505',
      message:
        'duplicate key value violates unique constraint "part_projects_vehicle_id_key"',
      rows: null,
    })
  })

  it('los externos (sin vehículo) conviven: dos a la vez no chocan', () => {
    expect(probe.vehicleUnique.twoExternals).toEqual(OK(2))
  })

  it('el trigger es BEFORE INSERT OR UPDATE y SECURITY DEFINER con search_path fijo', () => {
    const t = sqlTrigger('trg_part_projects_vehicle_unique')
    expect(t).toMatchObject({
      table: 'part_projects',
      timing: 'BEFORE',
      execFunction: 'enforce_part_project_vehicle_unique',
      enabled: true,
    })
    expect([...t.events].sort()).toEqual(['INSERT', 'UPDATE'])
    const fn = sqlFunction('enforce_part_project_vehicle_unique')
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toContain('search_path=public')
  })
})

describe('borrar un proyecto con repuestos falla legible (RESTRICT)', () => {
  it('por la RPC: 23514 con el nombre del proyecto, cuántos repuestos tiene y qué hacer', () => {
    expect(probe.delete.withItems).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar el proyecto «Sonda B3a con ítems»: tiene 1 repuesto(s). Cerralo para archivarlo.',
      rows: null,
    })
  })

  it('el respaldo es la FK RESTRICT: un DELETE crudo da 23503 y nombra la restricción', () => {
    expect(probe.delete.rawForeignKey).toEqual({
      sqlstate: '23503',
      message:
        'update or delete on table "part_projects" violates foreign key constraint "part_items_project_id_fkey" on table "part_items"',
      rows: null,
    })
    expect(probe.foreignKeys.part_items_project_id_fkey).toBe('RESTRICT')
  })

  it('un proyecto que no existe da un mensaje legible (23503), no un borrado de 0 filas', () => {
    expect(probe.delete.missing).toEqual({
      sqlstate: '23503',
      message:
        'El proyecto 00000000-0000-0000-0000-00000000ffff no existe: puede que ya lo hayan borrado.',
      rows: null,
    })
  })

  it('sin repuestos se borra, y deja UNA fila de auditoría con part_project_deleted', () => {
    expect(probe.delete.empty).toEqual(OK(1))
    expect(probe.delete.emptyGone).toBe(true)
    expect(probe.delete.audit).toEqual([
      [
        'part_project_deleted',
        'part_projects',
        'Sonda B3a vacío',
        'Cliente B3a',
      ],
    ])
  })

  it('la RPC bloquea la fila, cuenta y recién después audita y borra; atrapa el 23503 de los hijos futuros', () => {
    const { src, securityDefiner, config } = sqlFunction('delete_part_project')
    expect(securityDefiner).toBe(true)
    expect(config).toContain('search_path=public')
    const session = src.indexOf('assert_authenticated')
    const permission = src.indexOf("has_permission('parts.project.write')")
    const lock = src.indexOf('for update')
    const count = src.indexOf('from public.part_items')
    const audit = src.indexOf('insert into public.audit_logs')
    const del = src.indexOf('delete from public.part_projects')
    expect(session).toBeGreaterThanOrEqual(0)
    expect(src.indexOf('assert_not_blocked')).toBeLessThan(permission)
    expect(session).toBeLessThan(permission)
    expect(permission).toBeLessThan(lock)
    expect(lock).toBeLessThan(count)
    expect(count).toBeLessThan(audit)
    expect(audit).toBeLessThan(del)
    expect(src).toMatch(/exception when foreign_key_violation/)
    expect(src).toMatch(/'part_project_deleted'/)
  })
})

describe('un vehículo vinculado que va a la papelera no esconde su proyecto', () => {
  it('antes de la papelera, el lector ve el vehículo y el proyecto', () => {
    expect(probe.trash.beforeTrash).toEqual({
      vehicleVisible: true,
      projectVisible: true,
    })
  })

  it('en la papelera el vehículo desaparece para el lector, pero el proyecto sigue y conserva la foto (vehicle_label y vin)', () => {
    expect(probe.trash.inTrash).toEqual({
      vehicleVisible: false,
      projectVisible: true,
      projectKeepsPhoto: true,
      linkKept: true,
    })
  })

  it('restaurar no hay nada que hacer: el vínculo nunca se cortó', () => {
    expect(probe.trash.afterRestore).toEqual({
      vehicleVisible: true,
      linkKept: true,
    })
  })

  it('al purgarlo, vehicle_id pasa a NULL y el proyecto queda con su foto, como un externo', () => {
    expect(probe.trash.purge).toEqual(OK(1))
    expect(probe.trash.afterPurge).toEqual({
      vehicleGone: true,
      projectExists: true,
      vehicleIdNull: true,
      photoKept: true,
    })
  })

  it('la FK es SET NULL y la Red 3 la clasifica «queda», con el motivo escrito', () => {
    expect(probe.foreignKeys.part_projects_vehicle_id_fkey).toBe('SET NULL')
    expect(trashForeignKeys()['part_projects.vehicle_id']).toMatchObject({
      parent: 'vehicles',
      onDelete: 'SET NULL',
    })
    const decision = TRASH_FOREIGN_KEYS['part_projects.vehicle_id']
    expect(decision?.kind).toBe('queda')
    expect(
      decision && 'why' in decision ? decision.why.length : 0,
    ).toBeGreaterThan(40)
  })
})

describe('las RPC de contactos no devuelven teléfono, email ni notas', () => {
  const c = probe.contacts

  it('parts_contact_options devuelve sólo id y name de las compartidas de la categoría marcada', () => {
    expect(c.marked.optionsKeys).toEqual(['hasMarkedCategory', 'options'])
    expect(c.marked.optionElementKeys).toEqual(['id', 'name'])
    expect(c.marked.hasMarkedCategory).toBe(true)
    // La privada de la categoría no se ofrece.
    expect(c.marked.optionNames).toEqual([
      'Sonda B3a Courier A',
      'Sonda B3a Courier B',
    ])
  })

  it('parts_contact_names devuelve sólo id y name, y sólo de empresas que algún repuesto usa (también si pasó a privada)', () => {
    expect(c.marked.namesKeys).toEqual(['id', 'name'])
    expect(c.marked.nameRows).toEqual([
      'Sonda B3a Courier A',
      'Sonda B3a Courier privada',
    ])
  })

  it('ni el teléfono, ni el email, ni las notas, ni la dirección de la fixture aparecen en lo devuelto', () => {
    expect(c.marked.leaksSensitive).toBe(false)
  })

  it('el texto de las dos funciones no menciona esas columnas', () => {
    for (const name of ['parts_contact_options', 'parts_contact_names']) {
      expect(sqlFunction(name).src, name).not.toMatch(
        /\b(phone|email|notes|address|city|relation)\b/,
      )
    }
  })

  it('sin categoría marcada para el propósito: todas las compartidas y el aviso (hasMarkedCategory=false)', () => {
    expect(c.noMarkedCategory).toEqual({
      hasMarkedCategory: false,
      includesShared: true,
      excludesPrivate: true,
    })
  })

  it('sin parts.project.read las dos dan 42501', () => {
    expect(c.advisorNoKey.options).toEqual(
      DENIED('No tenés permiso para ver los repuestos.'),
    )
    expect(c.advisorNoKey.names).toEqual(
      DENIED('No tenés permiso para ver los repuestos.'),
    )
  })

  it('names no vuelca el directorio: sin ids no hay nada, y una empresa sin repuestos tampoco', () => {
    expect(c.namesBounded).toEqual({ emptyArray: 0, unreferenced: 0 })
  })

  it('contact_companies sigue cerrada: la RLS de admin/owner no se abrió, por eso hacen falta las RPC', () => {
    expect(c.directTableRead).toBe(0)
  })

  it.each(['parts_contact_options', 'parts_contact_names'])(
    '%s: candados de sesión, después parts.project.read; SECURITY DEFINER con search_path fijo',
    (name) => {
      const fn = sqlFunction(name)
      const permission = fn.src.indexOf('has_permission')
      expect(fn.src.indexOf('assert_authenticated')).toBeGreaterThanOrEqual(0)
      expect(fn.src.indexOf('assert_authenticated')).toBeLessThan(permission)
      expect(fn.src.indexOf('assert_not_blocked')).toBeLessThan(permission)
      expect(fn.src).toMatch(/has_permission\('parts\.project\.read'\)/)
      expect(fn.securityDefiner).toBe(true)
      expect(fn.config).toContain('search_path=public')
    },
  )
})

describe('el cliente es un dato propio y el lead vinculado se muestra por la RLS de leads', () => {
  it('quien no ve el lead vinculado ve los datos propios del proyecto (nombre y celular)', () => {
    expect(probe.lead.readerSeesOwnData).toBe(true)
    expect(probe.lead.readerSeesLead).toBe(false)
    expect(probe.lead.ownerSeesLead).toBe(true)
  })

  it('ninguna función SECURITY DEFINER lee a la vez repuestos y leads: no hay forma de saltarse la RLS de leads', () => {
    expect(probe.lead.definersReadingPartsAndLeads).toEqual([])
  })

  it('lead_id y vehicle_id son vínculos que se cortan (SET NULL); los hijos del proyecto no', () => {
    expect(probe.foreignKeys.part_projects_lead_id_fkey).toBe('SET NULL')
    expect(probe.foreignKeys.part_items_project_id_fkey).toBe('RESTRICT')
  })
})

describe('ningún costo vive en part_items (§6.2)', () => {
  it('ninguna columna habla de costo, margen o pago: el precio es el del CLIENTE', () => {
    expect(
      probe.itemColumns.filter((c) => /cost|margin|paid|payment/.test(c)),
    ).toEqual([])
    expect(probe.itemColumns).toContain('price')
  })
})

describe('las FK de los repuestos: lo que se corta y lo que se frena', () => {
  it('fases y catálogos RESTRICT (un repuesto nunca se va con ellos); empresas y puertos SET NULL; historial y notas CASCADE con su repuesto', () => {
    const fk = probe.foreignKeys
    for (const name of [
      'part_items_current_state_id_fkey',
      'part_items_part_type_id_fkey',
      'part_items_condition_id_fkey',
      'part_items_transport_mode_id_fkey',
      'part_items_origin_country_id_fkey',
      'part_item_state_history_from_state_id_fkey',
      'part_item_state_history_to_state_id_fkey',
    ]) {
      expect(fk[name], name).toBe('RESTRICT')
    }
    for (const name of [
      'part_items_supplier_company_id_fkey',
      'part_items_us_warehouse_company_id_fkey',
      'part_items_courier_company_id_fkey',
      'part_items_carrier_company_id_fkey',
      'part_items_workshop_company_id_fkey',
      'part_items_origin_port_id_fkey',
      'part_items_destination_port_id_fkey',
    ]) {
      expect(fk[name], name).toBe('SET NULL')
    }
    expect(fk.part_item_state_history_item_id_fkey).toBe('CASCADE')
    expect(fk.part_item_notes_item_id_fkey).toBe('CASCADE')
  })
})

describe('delete_part_state frena una fase con repuestos o con historial', () => {
  it('con un repuesto parado en la fase: 23514, y dice cuántos', () => {
    expect(probe.deleteState.withItems).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda B3a inicial»: 1 repuesto(s) están en esta fase ahora mismo.',
      rows: null,
    })
  })

  it('con un repuesto que la tiene sólo en su historial: 23514, y lo dice', () => {
    expect(probe.deleteState.historyOnly).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda B3a sólo historial»: 1 repuesto(s) la tienen en su historial.',
      rows: null,
    })
  })

  it('los dos chequeos van ANTES del de la fase inicial, como delete_vehicle_state', () => {
    const { src } = sqlFunction('delete_part_state')
    const items = src.indexOf('from public.part_items')
    const history = src.indexOf('from public.part_item_state_history')
    const initial = src.indexOf('v_old.is_initial')
    expect(items).toBeGreaterThanOrEqual(0)
    expect(items).toBeLessThan(history)
    expect(history).toBeLessThan(initial)
  })
})
