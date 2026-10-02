import { describe, expect, it } from 'vitest'

import {
  partItemCrudProbe,
  sqlFunction,
  sqlTrigger,
} from '../../../../test/sql-parity/catalog'

/**
 * B4b de `docs/repuestos-y-flujos.md` §6.2, §6.3, §12: borrar un repuesto y la
 * autoría de sus notas. Cada caso sale de la sonda de comportamiento
 * (`test/sql-parity/part-item-crud-probe.ts`: el owner y dos asesores con un rol
 * aditivo, dentro de un `BEGIN … ROLLBACK`); la forma de las funciones y del
 * trigger se fija contra el catálogo.
 *
 * No necesita una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

const probe = partItemCrudProbe()

const OK = { sqlstate: null, message: null }

describe('delete_part_item: sólo se borra un repuesto que no dejó rastro', () => {
  it('un repuesto sin historial se borra, y deja su auditoría con la descripción', () => {
    expect(probe.deleteClean).toEqual(OK)
    expect(probe.cleanGone).toBe(true)
    expect(probe.cleanAudit).toEqual({
      rows: 1,
      description: 'Sonda B4b limpio',
    })
  })

  it('con un cambio de fase en el historial se rechaza (23514), con la cuenta, y el repuesto sigue', () => {
    expect(probe.deleteWithMove).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar el repuesto «Sonda B4b con movimiento»: ya tiene historial (1 movimiento(s) de fase, 0 nota(s)). Movelo a una fase final para sacarlo del camino.',
    })
    expect(probe.survivors.withMove).toBe(true)
  })

  it('con una nota se rechaza, y una nota ya borrada también cuenta como historial', () => {
    expect(probe.deleteWithNote).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar el repuesto «Sonda B4b con nota»: ya tiene historial (0 movimiento(s) de fase, 1 nota(s)). Movelo a una fase final para sacarlo del camino.',
    })
    expect(probe.deleteWithDeletedNote.sqlstate).toBe('23514')
    expect(probe.deleteWithDeletedNote.message).toContain('1 nota(s)')
    expect(probe.survivors.withNote).toBe(true)
  })

  it('sin parts.project.write da 42501 y el repuesto sigue', () => {
    expect(probe.deleteWithoutKey).toEqual({
      sqlstate: '42501',
      message: 'No tenés permiso para editar repuestos.',
    })
    expect(probe.survivors.withoutKey).toBe(true)
  })

  it('un id que no existe da 23503 con un mensaje legible', () => {
    expect(probe.deleteMissing.sqlstate).toBe('23503')
    expect(probe.deleteMissing.message).toMatch(/no existe/)
  })

  it('no hay otra puerta: un DELETE directo por la API da 42501 (sin GRANT)', () => {
    expect(probe.directDelete.sqlstate).toBe('42501')
  })

  it('la función es SECURITY DEFINER con search_path fijo, con los candados en orden: sesión, bloqueo, la clave, FOR UPDATE y recién después el conteo', () => {
    const { src, securityDefiner, config } = sqlFunction('delete_part_item')
    expect(securityDefiner).toBe(true)
    expect(config).toContain('search_path=public')
    const order = [
      'assert_authenticated',
      'assert_not_blocked',
      "has_permission('parts.project.write')",
      'for update',
      'part_item_state_history',
      'part_item_notes',
      'delete from public.part_items',
    ].map((needle) => src.indexOf(needle))
    for (const index of order) {
      expect(index).toBeGreaterThanOrEqual(0)
    }
    expect([...order].sort((a, b) => a - b)).toEqual(order)
  })

  it('no nombra tablas de la papelera', () => {
    const { src } = sqlFunction('delete_part_item')
    expect(src).not.toMatch(/\bvehicles\b|\bquotes\b/)
  })
})

describe('una nota sólo la modifica quien la escribió', () => {
  it('otra persona no puede reescribirla ni borrarla (42501)', () => {
    const rejected = {
      sqlstate: '42501',
      message: 'Una nota sólo la modifica o la borra quien la escribió.',
    }
    expect(probe.noteByOther).toEqual(rejected)
    expect(probe.noteDeleteByOther).toEqual(rejected)
  })

  it('su autor sí la borra (borrado suave)', () => {
    expect(probe.noteDeleteByAuthor).toEqual(OK)
  })

  it('el ON DELETE SET NULL de un perfil (que sólo cambia created_by) no se frena', () => {
    expect(probe.noteSetNullByOther).toEqual(OK)
  })

  it('sin sesión (service_role, una migración) la guarda no se aplica', () => {
    expect(probe.noteNoSession).toEqual({
      sqlstate: null,
      message: null,
      rows: 1,
    })
  })

  it('BEFORE UPDATE de part_item_notes, sobre enforce_part_item_note_author', () => {
    const t = sqlTrigger('trg_part_item_notes_author')
    expect(t).toMatchObject({
      table: 'part_item_notes',
      timing: 'BEFORE',
      execFunction: 'enforce_part_item_note_author',
      enabled: true,
    })
    expect([...t.events]).toEqual(['UPDATE'])
    expect(probe.trigger.exists).toBe(true)
  })

  it('la función es SECURITY INVOKER (usa la identidad de quien llama), fija el search_path y no mira created_by', () => {
    const fn = sqlFunction('enforce_part_item_note_author')
    expect(fn.securityDefiner).toBe(false)
    expect(probe.trigger.securityDefiner).toBe(false)
    expect(fn.config).toContain('search_path=public')
    // Mirar `new.created_by` frenaría el SET NULL de un perfil borrado.
    expect(fn.src).not.toMatch(/new\.created_by/)
    expect(fn.src).toMatch(/new\.body|new\.deleted_at/)
  })
})
