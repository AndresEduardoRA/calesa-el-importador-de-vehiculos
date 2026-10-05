import { describe, expect, it } from 'vitest'
import { changedKeys, summarize } from './audit-summary'

describe('changedKeys', () => {
  it('devuelve vacío para una creación (sin old_data)', () => {
    expect(
      changedKeys({
        action: 'lead_created',
        old_data: null,
        new_data: { full_name: 'Ana' },
      }),
    ).toEqual([])
  })

  it('devuelve vacío para un borrado (sin new_data)', () => {
    expect(
      changedKeys({
        action: 'lead_deleted',
        old_data: { full_name: 'Ana' },
        new_data: null,
      }),
    ).toEqual([])
  })

  it('devuelve solo las claves cuyo valor cambió en un update', () => {
    expect(
      changedKeys({
        action: 'lead_updated',
        old_data: { full_name: 'Ana', notes: 'x', status: 'open' },
        new_data: { full_name: 'Ana', notes: 'y', status: 'open' },
      }),
    ).toEqual(['notes'])
  })
})

describe('summarize', () => {
  it('creación: usa la primera clave identificadora presente', () => {
    expect(
      summarize({
        action: 'lead_created',
        old_data: null,
        new_data: { full_name: 'Ana Pérez', origin: 'web' },
      }),
    ).toBe('Ana Pérez')
  })

  it('borrado sin clave identificadora: primeras 3 claves traducidas', () => {
    expect(
      summarize({
        action: 'quote_created',
        old_data: null,
        new_data: { total_usd: 100, kind: 'final', import_source: 'usa' },
      }),
    ).toBe('Total (USD), Tipo, Origen de importación')
  })

  it('update con más de 4 campos cambiados: trunca a 4, traducidos', () => {
    expect(
      summarize({
        action: 'lead_updated',
        old_data: { a: 1, b: 1, c: 1, d: 1, e: 1, notes: 'x' },
        new_data: { a: 2, b: 2, c: 2, d: 2, e: 2, notes: 'y' },
      }),
    ).toBe('a, b, c, d')
  })

  it('sin old_data ni new_data: guion', () => {
    expect(summarize({ action: 'login', old_data: null, new_data: null })).toBe(
      '—',
    )
  })

  it('H9: la marca «Se puede asignar contenedor» de una fase sale en español', () => {
    expect(
      summarize({
        action: 'state_updated',
        old_data: { allows_container_assignment: true },
        new_data: { allows_container_assignment: false },
      }),
    ).toBe('Se puede asignar contenedor')
  })

  it('H10: una espera levantada se resume con el nombre de la entidad (sin diff: no termina en _updated)', () => {
    expect(
      summarize({
        action: 'flow_wait_lifted',
        old_data: null,
        new_data: {
          cause: 'project_closed',
          label: 'Hilux · LOT-1',
          waits: [],
        },
      }),
    ).toBe('Hilux · LOT-1')
  })
})
